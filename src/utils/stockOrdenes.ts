/**
 * Stock y costo de una entrega (Ventas) o recepción (Compras).
 *
 * - Solo mueven stock los productos físicos del catálogo. La entrega sale al costo promedio (PMP); la recepción entra al precio de la orden.
 * - Se calcula con los productos recién leídos de la base, no con los de la pantalla.
 * - Al anular se devuelve la misma cantidad al mismo costo con que se movió.
 */
import type { InventoryMovement, ProductService, Warehouse } from '../types';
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

/** Salidas del mes que aún no tienen comprobante: las entregas de Ventas ya registraron su costo y un traspaso entre bodegas no es costo. */
export const salidasSinComprobante = (movs: InventoryMovement[], periodo: string): InventoryMovement[] =>
  movs.filter(m => (m.type === 'OUT' || m.movementReason === 'MERMA' || m.movementReason === 'CONSUMO_INTERNO') && m.movementReason !== 'TRASPASO_BODEGA' && !m.voucherId && m.date.startsWith(periodo));
