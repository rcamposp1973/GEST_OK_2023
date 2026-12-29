/**
 * Entregas y recepciones: comprobante, stock y orden se graban en UNA operación. Si algo no cumple, no se graba nada.
 * La orden y los productos se leen de nuevo antes de grabar, para no usar una pantalla desactualizada.
 */
import { collection, doc, getDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { ProductService, VoucherLine } from '../types';
import type { PlanStock } from '../utils/stockOrdenes';
import { registrarAsiento, type ContextoFinanzas } from './finanzas';

type ComprobanteOrden = { id: string; voucherNumber: number } | undefined;
export interface MovimientoOrden<T> {
  comprobante?: { date: string; gloss: string; lines: VoucherLine[]; origin: 'VENTAS' | 'COMPRAS' };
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
  const ids = m.stock.movimientos.map(() => doc(collection(empresa, 'inventoryMovements')).id);
  const limpio = (x: unknown) => JSON.parse(JSON.stringify(x));
  let orden: T | undefined; // se arma una sola vez: lo que se graba es lo mismo que queda en pantalla
  if (m.comprobante) {
    const { lines, date, gloss, origin } = m.comprobante, uid = auth.currentUser?.uid || 'sistema';
    const r = await registrarAsiento(ctx, {
      comprobante: { date, period: date.slice(0, 7), type: 'Traspaso', gloss, lines, status: 'Valido', origin, creationMode: 'SISTEMA', createdBy: uid, createdByUserEmail: auth.currentUser?.email || '' } as any,
      enlaces: m.stock.cambios.map(c => ({ coleccion: 'products', id: c.id, campos: () => ({ ...c.campos }) })),
      crear: [
        ...m.stock.movimientos.map((mv, i) => ({ coleccion: 'inventoryMovements', id: ids[i], datos: (voucherId: string) => ({ ...mv, id: ids[i], voucherId }) })),
        { coleccion: d.coleccion, id: d.id, datos: (id: string, voucherNumber: number) => (orden = limpio(m.orden({ id, voucherNumber }))) as any },
      ],
    });
    return { orden: orden!, comprobante: { id: r.id, voucherNumber: r.voucherNumber }, stock: m.stock };
  }
  orden = limpio(m.orden(undefined)) as T;
  const lote = writeBatch(db);
  m.stock.cambios.forEach(c => lote.update(doc(empresa, 'products', c.id), limpio(c.campos)));
  m.stock.movimientos.forEach((mv, i) => lote.set(doc(empresa, 'inventoryMovements', ids[i]), limpio({ ...mv, id: ids[i] })));
  lote.set(refOrden, orden as any);
  await lote.commit();
  return { orden, comprobante: undefined, stock: m.stock };
}
