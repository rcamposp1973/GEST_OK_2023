/**
 * Operaciones: costo de ventas automático (NIC 2) y aviso de compra.
 *
 * - El costo de cada venta es cantidad × costo promedio ponderado (PMP) del producto.
 * - El PMP se recalcula con cada compra: (stock anterior × PMP anterior + cantidad × costo) / stock nuevo.
 * - Las cuentas salen del producto o de los Parámetros Maestros; si faltan, no se contabiliza (no se inventan).
 * - Los montos del comprobante van en pesos enteros.
 */
import type { ChartOfAccount, ProductService, VoucherLine } from '../types';
import { faltaCuenta } from './voucherValidation';

export interface LineaVendida {
  productId: string;
  productName?: string;
  quantity: number;
  unitCostNeto: number;
  type: 'PRODUCT' | 'SERVICE';
  costCenter?: string;
  expenseItem?: string;
}

export interface CuentasInventario {
  costoVentasAccountId?: string;
  inventarioAccountId?: string;
}

/** Nuevo costo promedio ponderado tras una entrada. Con stock anterior en cero o negativo, manda el costo de la compra. */
export function nuevoPmp(stockAnterior: number, pmpAnterior: number, cantidad: number, costoUnitario: number): number {
  const s = Number(stockAnterior) || 0;
  const q = Number(cantidad) || 0;
  const c = Number(costoUnitario) || 0;
  if (q <= 0) return Number(pmpAnterior) || 0;
  if (s <= 0) return c;
  const pmp = (s * (Number(pmpAnterior) || 0) + q * c) / (s + q);
  return Math.round(pmp * 100) / 100;
}

/** Costo total en pesos de las líneas físicas (sin decimales). */
export function costoTotal(lineas: LineaVendida[]): number {
  return lineas.filter(l => l.type === 'PRODUCT').reduce((s, l) => s + Math.round((Number(l.quantity) || 0) * (Number(l.unitCostNeto) || 0)), 0);
}

/**
 * Líneas del asiento de costo de ventas, agrupadas por par de cuentas (costo / existencias).
 * Lanza un error claro si un producto no tiene cuenta y los parámetros tampoco.
 */
export function lineasCostoVentas(
  lineas: LineaVendida[],
  productos: Pick<ProductService, 'id' | 'name' | 'costOfGoodsAccountId' | 'inventoryAssetAccountId'>[],
  params: CuentasInventario | null | undefined,
  accounts: Pick<ChartOfAccount, 'id' | 'code' | 'name'>[],
  referencia: string,
): VoucherLine[] {
  const grupos = new Map<string, { costo: string; existencias: string; costCenter?: string; expenseItem?: string; monto: number }>();
  for (const l of lineas) {
    if (l.type !== 'PRODUCT') continue;
    const monto = Math.round((Number(l.quantity) || 0) * (Number(l.unitCostNeto) || 0));
    if (monto <= 0) continue;
    const p = productos.find(x => x.id === l.productId);
    const costo = p?.costOfGoodsAccountId || params?.costoVentasAccountId;
    const existencias = p?.inventoryAssetAccountId || params?.inventarioAccountId;
    if (!costo || !accounts.some(a => a.id === costo)) faltaCuenta(`COSTO DE VENTAS (en el producto ${p?.name || l.productName || l.productId} o en Centralizaciones › Parametrización Maestra)`);
    if (!existencias || !accounts.some(a => a.id === existencias)) faltaCuenta(`EXISTENCIAS (en el producto ${p?.name || l.productName || l.productId} o en Centralizaciones › Parametrización Maestra)`);
    const k = `${costo}|${existencias}|${l.costCenter || ''}|${l.expenseItem || ''}`;
    const g = grupos.get(k) || { costo: costo!, existencias: existencias!, costCenter: l.costCenter, expenseItem: l.expenseItem, monto: 0 };
    g.monto += monto;
    grupos.set(k, g);
  }
  const out: VoucherLine[] = [];
  let i = 0;
  for (const g of grupos.values()) {
    const ac = accounts.find(a => a.id === g.costo)!;
    const ae = accounts.find(a => a.id === g.existencias)!;
    i++;
    out.push({ id: `cv-d${i}`, accountId: ac.id, accountCode: ac.code, accountName: ac.name, debit: g.monto, credit: 0, gloss: `Costo de ventas (PMP) ${referencia}`, ...(g.costCenter ? { costCenter: g.costCenter } : {}), ...(g.expenseItem ? { expenseItem: g.expenseItem } : {}) } as VoucherLine);
    out.push({ id: `cv-c${i}`, accountId: ae.id, accountCode: ae.code, accountName: ae.name, debit: 0, credit: g.monto, gloss: `Salida de existencias ${referencia}` } as VoucherLine);
  }
  return out;
}

export interface AvisoCompra { id: string; code?: string; name: string; stock: number; minimo: number; unidad?: string }

/** Productos físicos con stock igual o bajo el mínimo definido (mínimo mayor que cero). */
export function productosBajoMinimo(productos: Pick<ProductService, 'id' | 'code' | 'name' | 'type' | 'currentStock' | 'minStock' | 'unitOfMeasure'>[]): AvisoCompra[] {
  return productos
    .filter(p => p.type === 'PRODUCT' && (Number(p.minStock) || 0) > 0 && (Number(p.currentStock) || 0) <= Number(p.minStock))
    .map(p => ({ id: p.id, code: p.code, name: p.name, stock: Number(p.currentStock) || 0, minimo: Number(p.minStock), unidad: p.unitOfMeasure }))
    .sort((a, b) => (a.stock - a.minimo) - (b.stock - b.minimo));
}
