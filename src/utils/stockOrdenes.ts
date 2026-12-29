/**
 * Stock y costo de una entrega (Ventas) o recepción (Compras).
 *
 * - Solo mueven stock los productos físicos del catálogo. La entrega sale al costo promedio (PMP); la recepción entra al precio de la orden.
 * - Se calcula con los productos recién leídos de la base, no con los de la pantalla.
 * - Al anular se devuelve la misma cantidad al mismo costo con que se movió.
 */
import type { ChartOfAccount, InventoryMovement, ProductService, VoucherLine, Warehouse } from '../types';
import { nuevoPmp } from './costoVentas';

export interface ItemStock { lineId: string; productId?: string; cantidad: number; /** Costo unitario; en una entrega se usa el PMP */ costo?: number }
export interface CambioProducto { id: string; campos: Pick<ProductService, 'currentStock' | 'stocksByWarehouse' | 'purchaseCost' | 'updatedAt'> }
export interface PlanStock {
  movimientos: Omit<InventoryMovement, 'id'>[];
  cambios: CambioProducto[];
  /** Costo unitario con que se movió cada línea */
  costoPorLinea: Record<string, number>;
  errores: string[];
  /** Productos que quedan en o bajo su mínimo */
  avisos: string[];
  /** Productos entregados sin costo: no llevan costo de venta */
  sinCosto: string[];
}

const r4 = (n: number) => Math.round((Number(n) || 0) * 10000) / 10000;
const cl = (n: number) => r4(n).toLocaleString('es-CL', { maximumFractionDigits: 4 });
const tieneBodegas = (p: Pick<ProductService, 'stocksByWarehouse'>) => Object.keys(p.stocksByWarehouse || {}).length > 0;

/** Stock en la bodega; si el producto no lleva desglose por bodega, su stock total. */
export const stockEn = (p: Pick<ProductService, 'stocksByWarehouse' | 'currentStock'>, bodegaId?: string): number =>
  (tieneBodegas(p) && bodegaId ? Number(p.stocksByWarehouse![bodegaId]) || 0 : Number(p.currentStock) || 0);

export function planStock(d: {
  sentido: 'IN' | 'OUT'; anulacion?: boolean; items: ItemStock[]; productos: ProductService[]; bodega?: Pick<Warehouse, 'id' | 'name'>;
  companyId: string; fecha: string; documento: string; tipoDocumento: 'ENTREGA' | 'RECEPCION'; rut: string; nombre: string; usuario?: string; ahora: string;
}): PlanStock {
  const vivos = new Map(d.productos.map(p => [p.id, { ...p, stocksByWarehouse: { ...(p.stocksByWarehouse || {}) } }]));
  const out: PlanStock = { movimientos: [], cambios: [], costoPorLinea: {}, errores: [], avisos: [], sinCosto: [] };
  const tocados = new Set<string>();
  const entrega = d.tipoDocumento === 'ENTREGA';
  for (const it of d.items) {
    const q = r4(it.cantidad);
    if (!it.productId || q <= 0) continue;
    const p = vivos.get(it.productId);
    if (!p) { out.errores.push('Un producto de la orden ya no existe en el catálogo.'); continue; }
    if (p.type !== 'PRODUCT') continue;
    const antes = Number(p.currentStock) || 0, enBodega = stockEn(p, d.bodega?.id), pmp = Number(p.purchaseCost) || 0;
    const costo = entrega && !d.anulacion ? pmp : Number(it.costo) || 0;
    if (d.sentido === 'OUT' && !p.allowNegativeStock && Math.min(antes, enBodega) < q)
      out.errores.push(`${p.name}: hay ${cl(Math.min(antes, enBodega))} ${p.unitOfMeasure || 'UN'}${d.bodega ? ` en ${d.bodega.name}` : ''} y se necesitan ${cl(q)}.`);
    const signo = d.sentido === 'IN' ? 1 : -1, despues = r4(antes + signo * q);
    if (d.sentido === 'IN') { if (costo > 0) p.purchaseCost = nuevoPmp(antes, pmp, q, costo); }
    // Anular una recepción: sale lo que entró, a su costo, y el promedio vuelve al del resto
    else if (d.anulacion && costo > 0 && despues > 0) p.purchaseCost = Math.max(0, Math.round(((antes * pmp - q * costo) / despues) * 100) / 100);
    const clave = d.bodega?.id || p.defaultWarehouseId || 'wh-central';
    // Sin desglose previo, el stock total queda en la bodega del movimiento
    p.stocksByWarehouse[clave] = r4((tieneBodegas(p) ? Number(p.stocksByWarehouse[clave]) || 0 : antes) + signo * q);
    p.currentStock = despues;
    out.costoPorLinea[it.lineId] = costo;
    if (entrega && !d.anulacion && costo <= 0) out.sinCosto.push(p.name);
    out.movimientos.push({
      companyId: d.companyId, productId: p.id, productCode: p.code, productName: p.name, date: d.fecha, type: d.sentido,
      movementReason: d.anulacion ? 'DEVOLUCION' : entrega ? 'VENTA' : 'COMPRA', quantity: q, unitCost: costo, totalCost: Math.round(q * costo),
      previousStock: antes, resultingStock: despues, warehouseId: d.bodega?.id, warehouseName: d.bodega?.name,
      documentNumber: d.documento, documentType: d.tipoDocumento, rutContraparte: d.rut, razonSocialContraparte: d.nombre,
      observations: `${d.anulacion ? 'Anulación de ' : ''}${entrega ? 'entrega' : 'recepción'} ${d.documento} - ${d.nombre}`, createdAt: d.ahora, createdBy: d.usuario,
    });
    tocados.add(p.id);
  }
  tocados.forEach(id => {
    const p = vivos.get(id)!;
    out.cambios.push({ id, campos: { currentStock: p.currentStock, stocksByWarehouse: p.stocksByWarehouse, purchaseCost: p.purchaseCost, updatedAt: d.ahora } });
    if (d.sentido === 'OUT' && (Number(p.minStock) || 0) > 0 && p.currentStock <= Number(p.minStock)) out.avisos.push(`${p.name}: quedan ${cl(p.currentStock)} (mínimo ${cl(p.minStock)})`);
  });
  return out;
}

// ─── Movimientos manuales del Kardex ───────────────────────────────────────────────────────────────────────────────
export type MotivoManual = 'CONTEO' | 'MERMA' | 'CONSUMO_INTERNO' | 'TRASPASO_BODEGA' | 'APERTURA' | 'COMPRA' | 'DEVOLUCION_CLIENTE' | 'DEVOLUCION_PROVEEDOR';
type Tipo = ChartOfAccount['type'];
/** `contra`: tipos de cuenta que puede llevar la contrapartida. Sin `contra`, el movimiento no hace comprobante. */
export const MOTIVOS_MANUALES: Record<MotivoManual, { nombre: string; motivo: InventoryMovement['movementReason']; contra?: Tipo[]; comprobantePorDefecto?: boolean; nota: string }> = {
  CONTEO: { nombre: 'Toma física: ajustar a lo contado', motivo: 'AJUSTE_INVENTARIO', contra: ['Gasto', 'Ingreso'], comprobantePorDefecto: true, nota: 'Escribe lo que contaste en la bodega. El sistema calcula si sobra o falta.' },
  MERMA: { nombre: 'Merma, daño o vencimiento', motivo: 'MERMA', contra: ['Gasto'], comprobantePorDefecto: true, nota: 'Sale del stock al costo promedio.' },
  CONSUMO_INTERNO: { nombre: 'Consumo interno', motivo: 'CONSUMO_INTERNO', contra: ['Gasto'], comprobantePorDefecto: true, nota: 'Sale del stock al costo promedio.' },
  TRASPASO_BODEGA: { nombre: 'Traspaso entre bodegas', motivo: 'TRASPASO_BODEGA', nota: 'No cambia el stock total ni la contabilidad.' },
  APERTURA: { nombre: 'Inventario inicial', motivo: 'APERTURA', contra: ['Activo', 'Pasivo', 'Patrimonio', 'Ingreso', 'Gasto'], nota: 'Haz el comprobante solo si estas existencias aún no están en la contabilidad.' },
  COMPRA: { nombre: 'Ingreso por compra', motivo: 'COMPRA', nota: 'No hace comprobante: la compra se contabiliza con su factura del RCV.' },
  DEVOLUCION_CLIENTE: { nombre: 'Devolución de un cliente (entra)', motivo: 'DEVOLUCION', contra: ['Gasto'], comprobantePorDefecto: true, nota: 'El comprobante devuelve el costo de venta. La venta se rebaja con la nota de crédito del RCV.' },
  DEVOLUCION_PROVEEDOR: { nombre: 'Devolución a un proveedor (sale)', motivo: 'DEVOLUCION', nota: 'No hace comprobante: la compra se rebaja con la nota de crédito del RCV.' },
};

export interface PlanManual { movimientos: Omit<InventoryMovement, 'id'>[]; cambios: CambioProducto[]; errores: string[]; sentido: 'IN' | 'OUT'; cantidad: number; costo: number; valor: number }

/** `cantidad`: lo que se mueve o, en una toma física, lo contado en la bodega. */
export function planManual(d: {
  motivo: MotivoManual; producto: ProductService; cantidad: number; costo?: number; bodega?: Pick<Warehouse, 'id' | 'name'>; destino?: Pick<Warehouse, 'id' | 'name'>;
  companyId: string; fecha: string; documento?: string; observaciones?: string; usuario?: string; ahora: string; contraAccountId?: string;
}): PlanManual {
  const p = { ...d.producto, stocksByWarehouse: { ...(d.producto.stocksByWarehouse || {}) } }, um = p.unitOfMeasure || 'UN';
  const total = Number(p.currentStock) || 0, enBodega = stockEn(p, d.bodega?.id), pmp = Number(p.purchaseCost) || 0, dif = r4(d.cantidad - enBodega);
  const conteo = d.motivo === 'CONTEO', traspaso = d.motivo === 'TRASPASO_BODEGA';
  const sentido: 'IN' | 'OUT' = conteo ? (dif >= 0 ? 'IN' : 'OUT') : ['APERTURA', 'COMPRA', 'DEVOLUCION_CLIENTE'].includes(d.motivo) ? 'IN' : 'OUT';
  const cantidad = conteo ? Math.abs(dif) : r4(d.cantidad);
  // Lo que sale, y lo que aparece en un conteo, va al costo promedio; una entrada trae su costo
  const costo = sentido === 'IN' && !conteo ? Number(d.costo) || 0 : pmp;
  const errores: string[] = [];
  if (p.type !== 'PRODUCT') errores.push(`${p.name} es un servicio: no lleva stock.`);
  if (conteo && d.cantidad < 0) errores.push('Lo contado no puede ser negativo.');
  if (cantidad <= 0) errores.push(conteo ? 'Lo contado es igual al stock: no hay nada que ajustar.' : 'La cantidad debe ser mayor que cero.');
  if (sentido === 'IN' && !conteo && costo <= 0) errores.push('Indica el costo unitario: sin él, el costo promedio quedaría mal.');
  if (sentido === 'OUT' && (traspaso || !p.allowNegativeStock) && enBodega < cantidad) errores.push(`${p.name}: hay ${cl(enBodega)} ${um}${d.bodega ? ` en ${d.bodega.name}` : ''} y se necesitan ${cl(cantidad)}.`);
  if (traspaso && (!d.bodega || !d.destino || d.bodega.id === d.destino.id)) errores.push('Elige una bodega de origen y otra de destino.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) errores.push('Indica la fecha.');
  const signo = sentido === 'IN' ? 1 : -1, despues = traspaso ? total : r4(total + signo * cantidad);
  const clave = d.bodega?.id || p.defaultWarehouseId || 'wh-central', habia = tieneBodegas(p) ? Number(p.stocksByWarehouse[clave]) || 0 : total;
  p.stocksByWarehouse[clave] = r4(habia + signo * cantidad);
  if (traspaso && d.destino) p.stocksByWarehouse[d.destino.id] = r4((Number(p.stocksByWarehouse[d.destino.id]) || 0) + cantidad);
  const valor = Math.round(cantidad * costo);
  const base = {
    companyId: d.companyId, productId: p.id, productCode: p.code, productName: p.name, date: d.fecha, movementReason: MOTIVOS_MANUALES[d.motivo].motivo, quantity: cantidad, unitCost: costo, totalCost: valor,
    previousStock: total, resultingStock: despues, documentNumber: d.documento || '', documentType: d.motivo, observations: d.observaciones || MOTIVOS_MANUALES[d.motivo].nombre, createdAt: d.ahora, createdBy: d.usuario,
  };
  const movimientos: PlanManual['movimientos'] = [{ ...base, type: sentido, warehouseId: d.bodega?.id, warehouseName: d.bodega?.name, ...(traspaso ? { targetWarehouseId: d.destino?.id, targetWarehouseName: d.destino?.name } : {}), ...(d.contraAccountId ? { contraAccountId: d.contraAccountId } : {}) }];
  if (traspaso) movimientos.push({ ...base, type: 'IN', warehouseId: d.destino?.id, warehouseName: d.destino?.name });
  return { movimientos, errores, sentido, cantidad, costo, valor,
    cambios: [{ id: p.id, campos: { currentStock: despues, stocksByWarehouse: p.stocksByWarehouse, purchaseCost: sentido === 'IN' && !conteo ? nuevoPmp(total, pmp, cantidad, costo) : pmp, updatedAt: d.ahora } }] };
}

/** Comprobante de un movimiento manual: existencias contra la cuenta que eligió el usuario. */
export function lineasMovimientoManual(d: { sentido: 'IN' | 'OUT'; valor: number; existencias: ChartOfAccount; contra: ChartOfAccount; glosa: string; costCenter?: string; expenseItem?: string }): VoucherLine[] {
  const l = (a: ChartOfAccount, debe: boolean, x: Partial<VoucherLine> = {}): VoucherLine => ({ accountId: a.id, accountCode: a.code, accountName: a.name, debit: debe ? d.valor : 0, credit: debe ? 0 : d.valor, gloss: d.glosa, ...x });
  const x = { ...(d.costCenter ? { costCenter: d.costCenter } : {}), ...(d.expenseItem ? { expenseItem: d.expenseItem } : {}) };
  return d.sentido === 'IN' ? [l(d.existencias, true), l(d.contra, false, x)] : [l(d.contra, true, x), l(d.existencias, false)];
}

/** Salidas del mes por contabilizar: sin las que ya tienen comprobante, los traspasos ni las devoluciones a proveedores (van con la nota de crédito). */
export const salidasSinComprobante = (movs: InventoryMovement[], periodo: string): InventoryMovement[] =>
  movs.filter(m => m.type === 'OUT' && m.movementReason !== 'TRASPASO_BODEGA' && m.movementReason !== 'DEVOLUCION' && !m.voucherId && m.date.startsWith(periodo));
