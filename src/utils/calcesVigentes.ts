import type { AccountMatch, MatchedLineRef, Voucher, VoucherLine } from '../types';
import { normRut, numeroDoc } from './compensacionGlobal';

/**
 * Compensaciones que valen hoy, con cada partida apuntando a su línea real.
 *
 * Una compensación guarda el comprobante y la POSICIÓN de cada línea. Si después se modifica el comprobante (p. ej. el de
 * apertura), las líneas se corren y la compensación rebajaría otro documento. Aquí cada partida se verifica contra la línea
 * (cuenta, RUT, documento, lado y monto); si no es la misma, se busca la correcta en ese comprobante, o en el que lo
 * reemplazó con igual número y fecha. Si una partida no aparece, la compensación completa no cuenta: rebajar un solo lado
 * dejaría documentos pagados como pendientes. No modifica nada guardado.
 */
export interface ResultadoCalces { vigentes: AccountMatch[]; reubicados: number; rotos: AccountMatch[] }

const cache = new WeakMap<object, { vouchers: Voucher[]; r: ResultadoCalces }>();
const T = 0.5; // tolerancia de redondeo

export function revisarCalces(matches: AccountMatch[], vouchers: Voucher[]): ResultadoCalces {
  const previo = cache.get(matches);
  if (previo && previo.vouchers === vouchers) return previo.r;

  const vivos = new Map<string, Voucher>(), porNumero = new Map<string, Voucher[]>();
  vouchers.forEach(v => {
    if (v.status === 'Anulado') return;
    vivos.set(v.id, v);
    const k = `${v.voucherNumber}|${v.date || ''}`; porNumero.set(k, [...(porNumero.get(k) || []), v]);
  });

  type Lado = 'debit' | 'credit';
  const usado = new Map<string, number>();
  const ladoDe = (r: MatchedLineRef): Lado => ((r.debit || 0) > 0 ? 'debit' : 'credit');
  // Las compensaciones antiguas no guardan la cuenta en cada partida: ahí no hay con qué comparar
  const cuenta = (l: VoucherLine, r: MatchedLineRef) => (!r.accountId && !r.accountCode) || (!!r.accountId && l.accountId === r.accountId) || (!!r.accountCode && l.accountCode === r.accountCode);
  const rut = (l: VoucherLine, r: MatchedLineRef) => !r.auxiliaryRut || normRut(l.auxiliaryRut) === normRut(r.auxiliaryRut);
  const documento = (l: VoucherLine, r: MatchedLineRef) => !r.documentRef || numeroDoc(l.documentRef) === numeroDoc(r.documentRef);
  const libre = (v: Voucher, i: number, lado: Lado) => (Number(v.lines[i][lado]) || 0) - (usado.get(`${v.id}_${i}`) || 0);
  const alcanza = (v: Voucher, i: number, r: MatchedLineRef) => libre(v, i, ladoDe(r)) >= (r[ladoDe(r)] || 0) - T;

  const enSuLugar = (r: MatchedLineRef) => {
    const v = vivos.get(r.voucherId), l = v?.lines?.[r.lineIndex];
    return !!v && !!l && cuenta(l, r) && rut(l, r) && documento(l, r) && alcanza(v, r.lineIndex, r) ? { v, i: r.lineIndex } : null;
  };
  const buscar = (r: MatchedLineRef) => {
    const v0 = vivos.get(r.voucherId), lado = ladoDe(r), monto = r[lado] || 0;
    for (const v of v0 ? [v0] : porNumero.get(`${r.voucherNumber}|${r.voucherDate || ''}`) || []) {
      const c = (v.lines || []).map((l, i) => ({ l, i })).filter(x => cuenta(x.l, r) && rut(x.l, r) && documento(x.l, r) && alcanza(v, x.i, r));
      const exacta = c.find(x => Math.abs((Number(x.l[lado]) || 0) - monto) <= T) || c[0];
      if (exacta) return { v, i: exacta.i };
    }
    // Misma línea a la que se le corrigió el RUT o el documento: sigue en su posición, con la misma cuenta y el mismo monto
    const l = v0?.lines?.[r.lineIndex];
    return v0 && l && cuenta(l, r) && Math.abs((Number(l[lado]) || 0) - monto) <= T && alcanza(v0, r.lineIndex, r) ? { v: v0, i: r.lineIndex } : null;
  };

  const r: ResultadoCalces = { vigentes: [], reubicados: 0, rotos: [] };
  const aplicar = (m: AccountMatch, lineas: MatchedLineRef[], donde: (x: MatchedLineRef) => { v: Voucher; i: number } | null): boolean => {
    const nuevas: MatchedLineRef[] = [], tomadas: [string, number][] = [];
    let movida = false;
    for (const x of lineas) {
      const d = donde(x);
      if (!d) { tomadas.forEach(([k, n]) => usado.set(k, (usado.get(k) || 0) - n)); return false; }
      const k = `${d.v.id}_${d.i}`, n = x[ladoDe(x)] || 0;
      usado.set(k, (usado.get(k) || 0) + n); tomadas.push([k, n]);
      if (d.v.id !== x.voucherId || d.i !== x.lineIndex) { movida = true; nuevas.push({ ...x, voucherId: d.v.id, lineIndex: d.i, voucherNumber: Number(d.v.voucherNumber || 0), voucherDate: d.v.date, voucherPeriod: d.v.period || (d.v.date || '').slice(0, 7) }); }
      else nuevas.push(x);
    }
    r.vigentes.push(movida ? { ...m, matchedLines: nuevas } : m); if (movida) r.reubicados++;
    return true;
  };
  // Primero las que están en su lugar; después se reubican las demás en lo que queda libre
  const pendientes: AccountMatch[] = [];
  matches.forEach(m => { if (m.status === 'DESCALZADO' || !m.matchedLines?.length) return; if (!aplicar(m, m.matchedLines, enSuLugar)) pendientes.push(m); });
  pendientes.forEach(m => { if (!aplicar(m, m.matchedLines, x => enSuLugar(x) || buscar(x))) r.rotos.push(m); });
  cache.set(matches, { vouchers, r });
  return r;
}
export const calcesVigentes = (matches: AccountMatch[], vouchers: Voucher[]) => revisarCalces(matches, vouchers).vigentes;

/**
 * Lo que cada documento cerró con OTROS documentos. Devuelve por documento el monto que se suma a (cargos − abonos).
 *
 * El saldo de un documento es cargos − abonos: uno cuadrado sigue en cero aunque su abono se haya usado contra otro.
 * Una compensación solo traspasa saldo de un documento deudor a uno acreedor, por el mismo monto en ambos: la suma de los
 * saldos es siempre la de la cuenta.
 * @param neto documento → cargos − abonos, con todas sus líneas a la vista
 * @param docDe línea (`voucherId_lineIndex`) → documento; las que no están a la vista no participan
 */
export function crucesEntreDocumentos(vigentes: AccountMatch[], neto: Map<string, number>, docDe: Map<string, string>): Map<string, number> {
  const cruce = new Map<string, number>();
  const queda = (k: string) => (neto.get(k) || 0) + (cruce.get(k) || 0);
  for (const m of vigentes) {
    const pide = new Map<string, number>(); // cargo − abono que este documento aporta a la compensación
    m.matchedLines.forEach(l => {
      const k = docDe.get(`${l.voucherId}_${l.lineIndex}`);
      if (k) pide.set(k, (pide.get(k) || 0) + (l.debit || 0) - (l.credit || 0));
    });
    const deudores: [string, number][] = [], acreedores: [string, number][] = [];
    pide.forEach((n, k) => {
      const q = queda(k);
      if (n > 0 && q > 0) deudores.push([k, Math.min(n, q)]);
      if (n < 0 && q < 0) acreedores.push([k, Math.min(-n, -q)]);
    });
    const suma = (xs: [string, number][]) => xs.reduce((t, x) => t + x[1], 0);
    const monto = Math.min(suma(deudores), suma(acreedores));
    if (monto <= 0.004) continue;
    const repartir = (xs: [string, number][], signo: 1 | -1) => {
      let falta = monto;
      for (const [k, n] of xs) { const u = Math.min(n, falta); if (u <= 0) break; cruce.set(k, (cruce.get(k) || 0) + signo * u); falta -= u; }
    };
    repartir(deudores, -1); repartir(acreedores, 1);
  }
  return cruce;
}
