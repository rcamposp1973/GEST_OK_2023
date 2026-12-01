// FINANZAS · Solicitud de asiento (base común).
// Es el ÚNICO camino para que un área (RCV, F29, remuneraciones, compras, tesorería…) grabe un comprobante.
// El área arma el comprobante y lo pide; Finanzas:
//   1. lo valida con la plantilla y el plan de cuentas vigentes en la base (no con lo que traiga la pantalla):
//      período abierto, cuentas que existen y son de detalle, pesos enteros, cuadre (utils/capaContable.validarComprobante);
//   2. le da el número correlativo con el contador único de la empresa (si el área no reservó uno del mismo contador);
//   3. lo graba, y en la MISMA operación anula los comprobantes que reemplaza (recontabilizar) y marca los documentos
//      del área que quedan enlazados (p. ej. el documento del RCV). O se hace todo, o no se hace nada.
import { collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { ChartOfAccount, FiscalPeriodYear, Voucher } from '../types';
import { getNextVoucherNumber } from '../utils/voucherCounter';
import { validarComprobante } from '../utils/capaContable';
import { checkIsPeriodClosed } from '../utils/periodUtils';

export class ErrorAsiento extends Error {
  constructor(public problemas: string[]) {
    super(`Finanzas no registró el comprobante:\n• ${problemas.join('\n• ')}`);
    this.name = 'ErrorAsiento';
  }
}

export interface ContextoFinanzas {
  studyId: string;
  companyId: string;
  /** Número más alto ya visto en pantalla (respaldo del contador; nunca retrocede). */
  maxNumeroLocal?: number;
}

export interface PedidoAsiento {
  /** El comprobante armado por el área. Si trae número, debe venir del contador único (reserva previa). */
  comprobante: Omit<Voucher, 'id' | 'voucherNumber' | 'totalDebit' | 'totalCredit'> & { voucherNumber?: number; totalDebit?: number; totalCredit?: number };
  /** Comprobantes que éste reemplaza: se anulan en la misma operación. */
  reemplaza?: { ids: string[]; motivo: string };
  /** Documentos del área que quedan enlazados al comprobante (misma operación). `coleccion` es relativa a la empresa. */
  enlaces?: { coleccion: string; id: string; campos: (voucherId: string, numero: number) => Record<string, any> }[];
}

export interface AsientoRegistrado { id: string; voucherNumber: number; anulados: number[] }

/** Quita los `undefined` (Firestore no los acepta) sin tocar el resto. */
function sinIndefinidos<T>(x: T): T {
  if (Array.isArray(x)) return x.map(sinIndefinidos) as any;
  if (x && typeof x === 'object') {
    const o: any = {};
    for (const [k, v] of Object.entries(x as any)) if (v !== undefined) o[k] = sinIndefinidos(v);
    return o;
  }
  return x;
}

/** Plan de cuentas y períodos vigentes en la base (Finanzas valida con lo guardado, no con lo que tenga la pantalla).
 *  El plan se reutiliza por 30 segundos (para no releerlo en cada documento de una contabilización masiva);
 *  los períodos abiertos o cerrados se leen SIEMPRE de nuevo. */
const PLAN_VIGENCIA_MS = 30_000;
const planesRecientes = new Map<string, { hasta: number; plan: Promise<ChartOfAccount[]> }>();
function leerPlan(companyRef: ReturnType<typeof doc>): Promise<ChartOfAccount[]> {
  const k = companyRef.path, ahora = Date.now();
  const r = planesRecientes.get(k);
  if (r && r.hasta > ahora) return r.plan;
  const plan = getDocs(collection(companyRef, 'chartOfAccounts')).then(sn => sn.docs.map(d => ({ ...(d.data() as any), id: d.id } as ChartOfAccount)));
  planesRecientes.set(k, { hasta: ahora + PLAN_VIGENCIA_MS, plan });
  plan.catch(() => planesRecientes.delete(k));
  return plan;
}
async function leerReglas(companyRef: ReturnType<typeof doc>) {
  const [plan, periodos] = await Promise.all([leerPlan(companyRef), getDocs(collection(companyRef, 'fiscalPeriods'))]);
  const fiscalYears = periodos.docs.map(d => ({ ...(d.data() as any), id: d.id } as FiscalPeriodYear));
  const periodoCerrado = (p: string) => { const r = checkIsPeriodClosed(p, fiscalYears); return r.isClosed ? (r.errorMsg || `El período ${p} está cerrado.`) : null; };
  return { plan, periodoCerrado };
}

/** Valida; si falla por una cuenta "que no existe", relee el plan una vez (pudo crearse hace segundos) y vuelve a validar. */
async function validarConPlanVigente(companyRef: ReturnType<typeof doc>, v: Parameters<typeof validarComprobante>[0]) {
  let reglas = await leerReglas(companyRef);
  let errores = validarComprobante(v, reglas.plan, reglas.periodoCerrado);
  if (errores.some(e => /no existe en el plan de cuentas/.test(e))) {
    planesRecientes.delete(companyRef.path);
    reglas = await leerReglas(companyRef);
    errores = validarComprobante(v, reglas.plan, reglas.periodoCerrado);
  }
  return { errores, periodoCerrado: reglas.periodoCerrado };
}

export async function registrarAsiento(ctx: ContextoFinanzas, pedido: PedidoAsiento): Promise<AsientoRegistrado> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const v = pedido.comprobante;
  const lines = (v.lines || []).filter(l => (Number(l.debit) || 0) !== 0 || (Number(l.credit) || 0) !== 0);
  const { errores, periodoCerrado } = await validarConPlanVigente(companyRef, { ...v, lines });

  // Lo que se reemplaza debe existir, no estar anulado y estar en un período abierto
  const reemplazados: { id: string; numero: number }[] = [];
  for (const id of pedido.reemplaza?.ids || []) {
    const s = await getDoc(doc(companyRef, 'vouchers', id));
    if (!s.exists()) continue;
    const x = s.data() as Voucher;
    if (x.status === 'Anulado') continue;
    const m = periodoCerrado(x.period || String(x.date || '').slice(0, 7));
    if (m) errores.push(`No se puede anular el comprobante N° ${x.voucherNumber}: ${m}`);
    reemplazados.push({ id, numero: x.voucherNumber });
  }
  if (errores.length) throw new ErrorAsiento(errores);

  const numero = Number(v.voucherNumber) > 0 ? Number(v.voucherNumber) : await getNextVoucherNumber(ctx.studyId, ctx.companyId, 0, ctx.maxNumeroLocal || 0);
  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.email || auth.currentUser?.uid || 'sistema';

  const ref = doc(collection(companyRef, 'vouchers'));
  const lote = writeBatch(db);
  lote.set(ref, sinIndefinidos({
    ...v, lines, voucherNumber: numero, period: v.period || String(v.date).slice(0, 7), totalDebit, totalCredit,
    status: v.status || 'Valido', createdAt: v.createdAt || ahora, createdBy: v.createdBy || auth.currentUser?.uid || 'sistema',
    createdByUserEmail: v.createdByUserEmail || auth.currentUser?.email || '', validadoPorFinanzasEn: ahora,
  }));
  for (const r of reemplazados) {
    lote.update(doc(companyRef, 'vouchers', r.id), {
      status: 'Anulado', anuladoAt: ahora, anuladoReason: `${pedido.reemplaza!.motivo} Reemplazado por el comprobante N° ${numero}.`.trim(),
      lastModifiedBy: usuario, lastModifiedAt: ahora,
    });
  }
  for (const e of pedido.enlaces || []) lote.update(doc(companyRef, e.coleccion, e.id), sinIndefinidos(e.campos(ref.id, numero)));
  await lote.commit();
  return { id: ref.id, voucherNumber: numero, anulados: reemplazados.map(r => r.numero) };
}

/**
 * Edición de un comprobante ya grabado (p. ej. desde el Libro Diario): Finanzas valida igual que al crearlo,
 * y además exige que el período ORIGINAL del comprobante siga abierto. El número no cambia.
 */
export async function actualizarAsiento(ctx: ContextoFinanzas, id: string, cambios: PedidoAsiento['comprobante']): Promise<void> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const s = await getDoc(doc(companyRef, 'vouchers', id));
  if (!s.exists()) throw new ErrorAsiento(['El comprobante ya no existe.']);
  const actual = s.data() as Voucher;
  const lines = (cambios.lines || []).filter(l => (Number(l.debit) || 0) !== 0 || (Number(l.credit) || 0) !== 0);
  const { errores, periodoCerrado } = await validarConPlanVigente(companyRef, { ...cambios, lines });
  if (actual.status === 'Anulado') errores.unshift(`El comprobante N° ${actual.voucherNumber} está anulado y no se puede modificar.`);
  const m = periodoCerrado(actual.period || String(actual.date || '').slice(0, 7));
  if (m && !errores.includes(m)) errores.unshift(`El comprobante N° ${actual.voucherNumber} pertenece a un período cerrado: ${m}`);
  if (errores.length) throw new ErrorAsiento(errores);
  const ahora = new Date().toISOString();
  const lote = writeBatch(db);
  lote.update(doc(companyRef, 'vouchers', id), sinIndefinidos({
    ...cambios, lines, voucherNumber: actual.voucherNumber, period: cambios.period || String(cambios.date).slice(0, 7),
    totalDebit: lines.reduce((t, l) => t + (Number(l.debit) || 0), 0), totalCredit: lines.reduce((t, l) => t + (Number(l.credit) || 0), 0),
    lastModifiedBy: auth.currentUser?.uid || 'sistema', lastModifiedAt: ahora, validadoPorFinanzasEn: ahora,
  }));
  await lote.commit();
}

/** Anula un comprobante (queda en el libro como Anulado, con su motivo). Su período debe estar abierto. */
export async function anularAsiento(ctx: ContextoFinanzas, id: string, motivo: string): Promise<void> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const { periodoCerrado } = await leerReglas(companyRef);
  const s = await getDoc(doc(companyRef, 'vouchers', id));
  if (!s.exists()) throw new ErrorAsiento(['El comprobante ya no existe.']);
  const v = s.data() as Voucher;
  if (v.status === 'Anulado') return;
  const m = periodoCerrado(v.period || String(v.date || '').slice(0, 7));
  if (m) throw new ErrorAsiento([`No se puede anular el comprobante N° ${v.voucherNumber}: ${m}`]);
  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.email || auth.currentUser?.uid || 'sistema';
  const lote = writeBatch(db);
  lote.update(doc(companyRef, 'vouchers', id), { status: 'Anulado', anuladoAt: ahora, anuladoReason: motivo, lastModifiedBy: usuario, lastModifiedAt: ahora });
  await lote.commit();
}
