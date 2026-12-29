/**
 * Compensar y deshacer partidas (usa los mismos registros que la pantalla Compensar).
 * Misma cuenta y RUT: solo se marca. Distinto RUT o cuenta: comprobante de Traspaso que revierte cada partida.
 */
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { AccountMatch, ChartOfAccount, FiscalYear, MatchedLineRef, Voucher } from '../types';
import type { LineaAnalisis } from '../utils/analisisCuenta';
import { planCompensacion, type PartidaCompensar } from '../utils/compensacion';
import { repartoParcial } from '../utils/pareoParcial';
import { getAllOpenPeriods } from '../utils/periodUtils';
import { logAuditEvent } from '../utils/auditLogger';
import { anularAsiento, registrarAsiento } from './finanzas';

export interface Empresa { studyId: string; companyId: string }
const NOTA = 'Compensación de partidas';
const hacerId = () => `match_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
const ref = (l: LineaAnalisis, monto?: number): MatchedLineRef => ({
  voucherId: l.voucherId, voucherNumber: l.voucherNumber, voucherDate: l.voucherDate, voucherPeriod: l.voucherPeriod,
  lineIndex: l.lineIndex, accountId: l.accountId, accountCode: l.accountCode,
  debit: l.debit > 0 ? monto ?? l.debit : 0, credit: l.credit > 0 ? monto ?? l.credit : 0,
  gloss: l.gloss || '', documentRef: l.documentRef || '', auxiliaryRut: l.auxiliaryRut || '', auxiliaryName: l.auxiliaryName || '',
});
const partida = (l: LineaAnalisis): PartidaCompensar => ({
  key: l.key, voucherId: l.voucherId, lineIndex: l.lineIndex, voucherNumber: l.voucherNumber, voucherDate: l.voucherDate,
  accountId: l.accountId, accountCode: l.accountCode, accountName: l.accountName, debit: l.debit, credit: l.credit,
  gloss: l.gloss, documentRef: l.documentRef, auxiliaryRut: l.auxiliaryRut, auxiliaryName: l.auxiliaryName,
});
const maxFecha = (ls: { voucherDate: string }[]) => ls.reduce((mx, l) => ((l.voucherDate || '') > mx ? l.voucherDate : mx), '').slice(0, 10);

export type ModoCompensar = 'NADA' | 'MARCAR' | 'PARCIAL' | 'COMPROBANTE' | 'DIFERENCIA';
export interface PlanAuxiliar { modo: ModoCompensar; cargos: number; abonos: number; monto: number; fecha: string }

/** Qué se haría con las partidas marcadas. DIFERENCIA: distinto RUT o cuenta y no cuadra (se registra en Compensar detalle). */
export function planAuxiliar(lineas: LineaAnalisis[], cuentas: ChartOfAccount[]): PlanAuxiliar {
  const cargos = Math.round(lineas.reduce((t, l) => t + l.debit, 0)), abonos = Math.round(lineas.reduce((t, l) => t + l.credit, 0));
  const p = { cargos, abonos, monto: Math.min(cargos, abonos), fecha: maxFecha(lineas) };
  if (!cargos || !abonos) return { ...p, modo: 'NADA' };
  const plan = planCompensacion(lineas.map(partida), cuentas, () => undefined, [], NOTA);
  if (plan.grupos <= 1) return { ...p, modo: cargos === abonos ? 'MARCAR' : 'PARCIAL' };
  return { ...p, modo: plan.falta === 0 ? 'COMPROBANTE' : 'DIFERENCIA' };
}

function calce(id: string, a: ChartOfAccount, lineas: MatchedLineRef[], total: number, notas: string, fecha?: string): AccountMatch {
  return { id, accountId: a.id, accountCode: a.code, accountName: a.name, matchedLines: lineas, totalAmount: total, matchDate: new Date().toISOString(),
    fechaPareo: fecha || maxFecha(lineas), matchedBy: auth.currentUser?.email || 'Usuario Contable', notes: notas, creationMode: 'MANUAL', status: 'CALZADO' };
}
const auditar = (e: Empresa, action: 'CONTABILIZAR' | 'MODIFICAR', details: string) =>
  logAuditEvent({ userId: auth.currentUser?.uid || 'user', userEmail: auth.currentUser?.email || '', studyId: e.studyId, companyId: e.companyId, action, module: 'PLAN_CUENTAS', details } as any);

/** Graba la compensación y devuelve los calces creados (y el N° de comprobante, si se generó). */
export async function compensar(e: Empresa, d: { lineas: LineaAnalisis[]; cuentas: ChartOfAccount[]; vouchers: Voucher[]; fiscalYears?: FiscalYear[]; fecha?: string }): Promise<{ calces: AccountMatch[]; comprobante?: number }> {
  const plan = planAuxiliar(d.lineas, d.cuentas);
  const cuenta = (id: string) => { const a = d.cuentas.find(x => x.id === id); if (!a) throw new Error('No se encontró la cuenta en el plan de cuentas.'); return a; };
  const ruta = (id: string) => doc(db, 'studies', e.studyId, 'companies', e.companyId, 'accountMatches', id);
  if (plan.modo === 'MARCAR' || plan.modo === 'PARCIAL') {
    const a = cuenta(d.lineas[0].accountId), id = hacerId();
    let lineas = d.lineas.map(l => ref(l));
    if (plan.modo === 'PARCIAL') {
      const r = repartoParcial(d.lineas.filter(l => l.debit > 0), d.lineas.filter(l => l.credit > 0));
      const monto = new Map([...r.debitos, ...r.creditos].map(x => [x.key, x.monto] as const));
      lineas = d.lineas.filter(l => monto.has(l.key)).map(l => ref(l, monto.get(l.key)));
    }
    const m = calce(id, a, lineas, plan.monto, plan.modo === 'PARCIAL' ? `Pareo parcial por $${plan.monto.toLocaleString('es-CL')}` : NOTA);
    await setDoc(ruta(id), m);
    auditar(e, 'CONTABILIZAR', `Compensación ${plan.modo === 'PARCIAL' ? 'parcial ' : ''}en ${a.code} ${a.name} por $${plan.monto.toLocaleString('es-CL')} (${lineas.length} líneas)`);
    return { calces: [m] };
  }
  if (plan.modo !== 'COMPROBANTE') throw new Error('Las partidas marcadas no cuadran.');
  const fecha = (d.fecha || plan.fecha).slice(0, 10), periodo = fecha.slice(0, 7);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('Indica la fecha del comprobante.');
  if (fecha < plan.fecha) throw new Error('La fecha del comprobante no puede ser anterior a la última partida marcada.');
  if (d.fiscalYears?.length && !getAllOpenPeriods(d.fiscalYears as any).some(p => p.period === periodo)) throw new Error(`El período ${periodo.slice(5)}/${periodo.slice(0, 4)} está cerrado: ábrelo en Configuraciones o elige otra fecha.`);
  const pl = planCompensacion(d.lineas.map(partida), d.cuentas, p => d.vouchers.find(v => v.id === p.voucherId)?.lines?.[p.lineIndex] as any, [], NOTA);
  const porKey = new Map(d.lineas.map(l => [l.key, l])), base = hacerId(), uid = auth.currentUser?.uid || 'sistema', ahora = new Date().toISOString();
  const armar = (pp: typeof pl.pareos[number], i: number) => (vid: string, numero: number): AccountMatch => {
    const nuevas = pp.indicesNuevas.map(ix => { const n = pl.lineas[ix];
      return { voucherId: vid, voucherNumber: numero, voucherDate: fecha, voucherPeriod: periodo, lineIndex: ix, accountId: n.accountId, accountCode: n.accountCode,
        debit: n.debit, credit: n.credit, gloss: n.gloss, documentRef: n.documentRef || '', auxiliaryRut: n.auxiliaryRut || '', auxiliaryName: n.auxiliaryName || '' } as MatchedLineRef; });
    return calce(`${base}_${i}`, cuenta(pp.accountId), [...pp.partidas.map(p => ref(porKey.get(p.key)!)), ...nuevas],
      pp.partidas.reduce((t, p) => t + p.debit, 0) + nuevas.reduce((t, n) => t + n.debit, 0), NOTA, fecha);
  };
  const reg = await registrarAsiento({ ...e, maxNumeroLocal: d.vouchers.reduce((m, v) => Math.max(m, Number(v.voucherNumber) || 0), 0) }, {
    comprobante: { date: fecha, period: periodo, type: 'Traspaso', gloss: NOTA, lines: pl.lineas as any, status: 'Valido', origin: 'COMPENSACION', creationMode: 'SISTEMA' as any,
      createdBy: uid, createdByUserEmail: auth.currentUser?.email || '', createdAt: ahora, lastModifiedBy: uid, lastModifiedAt: ahora } as any,
    crear: pl.pareos.map((pp, i) => ({ coleccion: 'accountMatches', id: `${base}_${i}`, datos: armar(pp, i) })),
  });
  auditar(e, 'CONTABILIZAR', `Compensación con comprobante #${reg.voucherNumber}: ${d.lineas.length} partidas en ${pl.pareos.length} cuenta(s)`);
  return { calces: pl.pareos.map((pp, i) => armar(pp, i)(reg.id, reg.voucherNumber)), comprobante: reg.voucherNumber };
}

/** Qué implica deshacer: si la compensación generó un comprobante, se anula y se quitan todos sus calces. */
export function alcanceDeshacer(id: string, calces: AccountMatch[], vouchers: Voucher[]): { ids: string[]; comprobante?: Voucher } {
  const g = calces.find(m => m.id === id);
  if (!g) return { ids: [] };
  const usa = new Set(g.matchedLines.map(l => l.voucherId));
  const v = vouchers.find(x => usa.has(x.id) && ((x as any).origin === 'COMPENSACION' || (x as any).origin === 'PAREO_DIFERENCIA') && x.status !== 'Anulado');
  return v ? { ids: calces.filter(m => m.matchedLines.some(l => l.voucherId === v.id)).map(m => m.id), comprobante: v } : { ids: [id] };
}
export async function deshacer(e: Empresa, a: ReturnType<typeof alcanceDeshacer>): Promise<void> {
  if (a.comprobante) await anularAsiento(e, a.comprobante.id, 'Se deshizo la compensación');
  await Promise.all(a.ids.map(id => deleteDoc(doc(db, 'studies', e.studyId, 'companies', e.companyId, 'accountMatches', id))));
  auditar(e, 'MODIFICAR', `Compensación deshecha: ${a.ids.length} calce(s)${a.comprobante ? ` y comprobante #${a.comprobante.voucherNumber} anulado` : ''}`);
}
