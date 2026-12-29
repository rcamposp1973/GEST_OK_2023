/**
 * Entregas, recepciones y movimientos manuales de stock: comprobante, stock y orden se graban en UNA operación. Si algo no cumple, no se graba nada.
 * La orden y los productos se leen de nuevo antes de grabar, para no usar una pantalla desactualizada.
 */
import { collection, doc, getDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { ProductService, VoucherLine } from '../types';
import { logAuditEvent } from '../utils/auditLogger';
import type { PlanManual, PlanStock } from '../utils/stockOrdenes';
import { registrarAsiento, type ContextoFinanzas } from './finanzas';

type ComprobanteOrden = { id: string; voucherNumber: number } | undefined;
export interface ComprobanteStock { date: string; gloss: string; lines: VoucherLine[]; origin: 'VENTAS' | 'COMPRAS' | 'KARDEX' }
export interface MovimientoOrden<T> {
  comprobante?: ComprobanteStock;
  stock: PlanStock;
  /** La orden como queda guardada */
  orden: (c: ComprobanteOrden) => T;
}

export async function moverOrden<T extends { id: string; updatedAt?: string }>(ctx: ContextoFinanzas, d: {
  coleccion: 'salesOrders' | 'purchaseOrders'; id: string; updatedAt?: string; productoIds: string[];
  preparar: (productos: ProductService[]) => MovimientoOrden<T>;
}): Promise<{ orden: T; comprobante: ComprobanteOrden; stock: PlanStock }> {
  const empresa = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const refOrden = doc(empresa, d.coleccion, d.id);
  const [actual, ...prods] = await Promise.all([getDoc(refOrden), ...Array.from(new Set(d.productoIds)).map(id => getDoc(doc(empresa, 'products', id)))]);
  if (!actual.exists()) throw new Error('La orden ya no existe.');
  if (((actual.data() as any).updatedAt || '') !== (d.updatedAt || '')) throw new Error('Otra persona cambió esta orden. Ciérrala, vuelve a abrirla y revisa antes de continuar.');
  const m = d.preparar(prods.filter(s => s.exists()).map(s => ({ ...(s.data() as any), id: s.id } as ProductService)));
  if (m.stock.errores.length) throw new Error(m.stock.errores.join('\n'));
  let orden: T | undefined; // se arma una sola vez: lo que se graba es lo mismo que queda en pantalla
  const comprobante = await grabarStock(ctx, m.stock, m.comprobante, { coleccion: d.coleccion, id: d.id, datos: c => (orden = JSON.parse(JSON.stringify(m.orden(c)))) });
  return { orden: orden!, comprobante, stock: m.stock };
}

/** Graba juntos el comprobante (si hay), los movimientos de Kardex, el stock de los productos y el documento que los origina. */
async function grabarStock(ctx: ContextoFinanzas, stock: Pick<PlanStock, 'movimientos' | 'cambios'>, comprobante?: ComprobanteStock,
  documento?: { coleccion: string; id: string; datos: (c: ComprobanteOrden) => unknown }): Promise<ComprobanteOrden> {
  const empresa = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const ids = stock.movimientos.map(() => doc(collection(empresa, 'inventoryMovements')).id);
  const limpio = (x: unknown) => JSON.parse(JSON.stringify(x));
  if (comprobante) {
    const { lines, date, gloss, origin } = comprobante, uid = auth.currentUser?.uid || 'sistema';
    const r = await registrarAsiento(ctx, {
      comprobante: { date, period: date.slice(0, 7), type: 'Traspaso', gloss, lines, status: 'Valido', origin, creationMode: 'SISTEMA', createdBy: uid, createdByUserEmail: auth.currentUser?.email || '' } as any,
      enlaces: stock.cambios.map(c => ({ coleccion: 'products', id: c.id, campos: () => ({ ...c.campos }) })),
      crear: [
        ...stock.movimientos.map((mv, i) => ({ coleccion: 'inventoryMovements', id: ids[i], datos: (voucherId: string) => ({ ...mv, id: ids[i], voucherId }) })),
        ...(documento ? [{ coleccion: documento.coleccion, id: documento.id, datos: (id: string, voucherNumber: number) => documento.datos({ id, voucherNumber }) as any }] : []),
      ],
    });
    return { id: r.id, voucherNumber: r.voucherNumber };
  }
  const lote = writeBatch(db);
  stock.cambios.forEach(c => lote.update(doc(empresa, 'products', c.id), limpio(c.campos)));
  stock.movimientos.forEach((mv, i) => lote.set(doc(empresa, 'inventoryMovements', ids[i]), limpio({ ...mv, id: ids[i] })));
  if (documento) lote.set(doc(empresa, documento.coleccion, documento.id), documento.datos(undefined) as any);
  await lote.commit();
  return undefined;
}

/** Movimiento manual del Kardex, con el producto recién leído de la base. */
export async function registrarMovimientoManual(ctx: ContextoFinanzas, d: { productoId: string; preparar: (p: ProductService) => { plan: PlanManual; comprobante?: ComprobanteStock } }): Promise<{ plan: PlanManual; comprobante: ComprobanteOrden }> {
  const s = await getDoc(doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId, 'products', d.productoId));
  if (!s.exists()) throw new Error('El producto ya no existe en el catálogo.');
  const { plan, comprobante } = d.preparar({ ...(s.data() as any), id: s.id } as ProductService);
  if (plan.errores.length) throw new Error(plan.errores.join('\n'));
  const c = await grabarStock(ctx, plan, comprobante);
  const m = plan.movimientos[0];
  logAuditEvent({ userId: auth.currentUser?.uid || 'anon', userEmail: auth.currentUser?.email || '', studyId: ctx.studyId, companyId: ctx.companyId, action: 'CREAR', module: 'INVENTARIOS',
    details: `Kardex: ${m.documentType} ${m.type === 'IN' ? '+' : '-'}${m.quantity} ${m.productCode} ${m.productName}${c ? `, comprobante N° ${c.voucherNumber}` : ', sin comprobante'}` } as any);
  return { plan, comprobante: c };
}
