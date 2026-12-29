/**
 * Archivo de una nómina para el banco. No se genera con datos supuestos: si a un proveedor le falta el banco o la cuenta, se
 * informa y no sale el archivo. Las notas de crédito rebajan el pago de su proveedor (nunca salen como un pago más).
 */
import type { Auxiliary, PaymentItem } from '../types';
import { normRut } from './compensacionGlobal';

export interface PagoBanco { rut: string; nombre: string; banco: string; tipoCuenta: string; cuenta: string; email: string; monto: number; detalle: string; folios: string[] }
const esNC = (t: unknown) => /^(61|112)$/.test(String(t ?? '').trim()) || /cr[eé]dito/i.test(String(t ?? ''));

export function pagosParaBanco(items: PaymentItem[], auxiliares: Auxiliary[]): { pagos: PagoBanco[]; faltan: string[]; sinPago: string[]; total: number } {
  const maestro = new Map(auxiliares.filter(a => a.rut).map(a => [normRut(a.rut), a as any]));
  const grupos = new Map<string, PaymentItem[]>();
  items.forEach(i => { const k = normRut(i.rut); grupos.set(k, [...(grupos.get(k) || []), i]); });
  const pagos: PagoBanco[] = [], faltan: string[] = [], sinPago: string[] = [];
  grupos.forEach((xs, k) => {
    const a = maestro.get(k);
    const monto = (i: PaymentItem) => Math.round(Math.abs(Number(i.montoPagar) || 0));
    const facturas = xs.filter(i => !esNC(i.tipoDoc) && monto(i) > 0), notas = xs.filter(i => esNC(i.tipoDoc) && monto(i) > 0);
    const neto = facturas.reduce((t, i) => t + monto(i), 0) - notas.reduce((t, i) => t + monto(i), 0);
    const nombre = xs[0].razonSocial;
    if (neto <= 0) { sinPago.push(nombre); return; }
    // La cuenta va siempre junto a su banco: los de la nómina si trae cuenta; si no, los del maestro
    const conCuenta = xs.find(i => String(i.numeroCuentaDestino || '').replace(/[\s0-]/g, ''));
    const cuenta = String((conCuenta ? conCuenta.numeroCuentaDestino : a?.numeroCuenta) || '').trim();
    const banco = String((conCuenta ? conCuenta.bancoDestino : a?.banco) || '').trim();
    const tipoCuenta = String((conCuenta ? conCuenta.tipoCuentaDestino : a?.tipoCuenta) || '').trim();
    if (!cuenta.replace(/[\s0-]/g, '') || !banco || !tipoCuenta) { faltan.push(`${nombre}: falta ${[!banco && 'banco', !tipoCuenta && 'tipo de cuenta', !cuenta.replace(/[\s0-]/g, '') && 'N° de cuenta'].filter(Boolean).join(', ')}`); return; }
    const datos = { rut: xs[0].rut, nombre, banco, tipoCuenta, cuenta, email: String(xs.find(i => i.emailAviso)?.emailAviso || a?.email || '') };
    if (notas.length) pagos.push({ ...datos, monto: neto, folios: facturas.map(i => i.folio), detalle: `PAGO ${facturas.map(i => i.folio).join(' ')} NC ${notas.map(i => i.folio).join(' ')}` });
    else facturas.forEach(i => pagos.push({ ...datos, monto: monto(i), folios: [i.folio], detalle: `PAGO FACTURA ${i.folio}` }));
  });
  return { pagos, faltan, sinPago, total: pagos.reduce((t, p) => t + p.monto, 0) };
}
