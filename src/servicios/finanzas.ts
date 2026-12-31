// FINANZAS · Solicitud de asiento (base común).
// Es el ÚNICO camino para que un área (RCV, F29, remuneraciones, compras, tesorería…) grabe un comprobante.
// El área arma el comprobante y lo pide; Finanzas:
//   1. lo valida con la plantilla y el plan de cuentas vigentes en la base (no con lo que traiga la pantalla):
//      período abierto, cuentas que existen y son de detalle, pesos enteros, cuadre (utils/capaContable.validarComprobante);
//   2. le da el número correlativo con el contador único de la empresa (si el área no reservó uno del mismo contador);
//   3. lo graba, y en la MISMA operación anula los comprobantes que reemplaza (recontabilizar) y marca los documentos
//      del área que quedan enlazados (p. ej. el documento del RCV). O se hace todo, o no se hace nada.
import { collection, doc, getDoc, getDocs, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { ChartOfAccount, FiscalPeriodYear, Voucher } from '../types';
import { getNextVoucherNumber, reserveVoucherNumberBatch } from '../utils/voucherCounter';
import { validarComprobante } from '../utils/capaContable';
import { checkIsPeriodClosed } from '../utils/periodUtils';
import { esAnioRegistro, motivoNoRegistrable, periodosDelEstudio } from '../utils/aniosRegistro';
import { logAuditEvent } from '../utils/auditLogger';

/** Auditoría única de todo lo que pasa por Finanzas (no bloquea: si el registro falla, el comprobante ya quedó). */
function auditar(ctx: ContextoFinanzas, action: 'CONTABILIZAR' | 'MODIFICAR' | 'ANULAR' | 'ELIMINAR', details: string, metadata: Record<string, any>) {
  logAuditEvent({ studyId: ctx.studyId, companyId: ctx.companyId, action, module: 'COMPROBANTES', details, metadata: { ...metadata, porFinanzas: true } })
    .catch(() => undefined);
}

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
  /** Id nuevo ya reservado, para que otro comprobante de la misma operación pueda referirse a éste. */
  id?: string;
  /** Comprobantes que éste reemplaza: se anulan en la misma operación. */
  reemplaza?: { ids: string[]; motivo: string };
  /** Documentos del área que quedan enlazados al comprobante (misma operación). `coleccion` es relativa a la empresa. */
  enlaces?: { coleccion: string; id: string; campos: (voucherId: string, numero: number) => Record<string, any> }[];
  /** Documentos NUEVOS del área que nacen con el comprobante (misma operación). `coleccion` es relativa a la empresa. */
  crear?: { coleccion: string; id: string; datos: (voucherId: string, numero: number) => Record<string, any> }[];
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
  let fiscalYears = periodos.docs.map(d => ({ ...(d.data() as any), id: d.id } as FiscalPeriodYear));
  // 2023 y 2024: solo si el estudio está habilitado en este momento
  if (fiscalYears.some(f => esAnioRegistro(f.id))) {
    const estudio = companyRef.parent.parent ? (await getDoc(companyRef.parent.parent)).data() as any : null;
    fiscalYears = periodosDelEstudio(fiscalYears, estudio?.primerAnioContable);
  }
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

/** Reserva el id de un comprobante que todavía no se graba. */
export const nuevoIdAsiento = (ctx: ContextoFinanzas): string => doc(collection(db, 'studies', ctx.studyId, 'companies', ctx.companyId, 'vouchers')).id;

export async function registrarAsiento(ctx: ContextoFinanzas, pedido: PedidoAsiento): Promise<AsientoRegistrado> {
  return (await registrarAsientos(ctx, [pedido]))[0];
}

/**
 * Varios comprobantes en UNA sola operación (p. ej. cierre y apertura del ejercicio, o un bloque de carga masiva):
 * Finanzas valida todos antes de grabar; si uno no cumple, no se graba ninguno y se informan todos los problemas.
 * Los que no traen número lo reciben del contador único, correlativos y en el orden pedido.
 */
export async function registrarAsientos(ctx: ContextoFinanzas, pedidos: PedidoAsiento[]): Promise<AsientoRegistrado[]> {
  if (!pedidos.length) return [];
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const errores: string[] = [];
  const conLineas = pedidos.map(p => ({ p, lines: (p.comprobante.lines || []).filter(l => (Number(l.debit) || 0) !== 0 || (Number(l.credit) || 0) !== 0) }));
  // Las reglas (plan y períodos) se leen una vez para todo el bloque; si falta una cuenta, se relee el plan una vez
  let reglas = await leerReglas(companyRef);
  const validarTodos = () => conLineas.map(({ p, lines }) => validarComprobante({ ...p.comprobante, lines }, reglas.plan, reglas.periodoCerrado));
  let resultados = validarTodos();
  if (resultados.some(r => r.some(e => /no existe en el plan de cuentas/.test(e)))) {
    planesRecientes.delete(companyRef.path);
    reglas = await leerReglas(companyRef);
    resultados = validarTodos();
  }
  const periodoCerrado = reglas.periodoCerrado;
  const preparados: { v: PedidoAsiento['comprobante']; lines: any[]; reemplazados: { id: string; numero: number }[]; p: PedidoAsiento }[] = [];
  for (const [k, { p, lines }] of conLineas.entries()) {
    const v = p.comprobante;
    const r = { errores: resultados[k] };
    const etiqueta = pedidos.length > 1 ? `Comprobante ${v.voucherNumber ? `N° ${v.voucherNumber}` : k + 1} (${String(v.gloss || '').slice(0, 40)}): ` : '';
    errores.push(...r.errores.map(e => etiqueta + e));
    const proceso = motivoNoRegistrable(v, p.enlaces);
    if (proceso) errores.push(etiqueta + proceso);
    // Lo que se reemplaza debe existir, no estar anulado y estar en un período abierto
    const reemplazados: { id: string; numero: number }[] = [];
    for (const id of p.reemplaza?.ids || []) {
      const s = await getDoc(doc(companyRef, 'vouchers', id));
      if (!s.exists()) continue;
      const x = s.data() as Voucher;
      if (x.status === 'Anulado') continue;
      const m = periodoCerrado(x.period || String(x.date || '').slice(0, 7));
      if (m) errores.push(`${etiqueta}No se puede anular el comprobante N° ${x.voucherNumber}: ${m}`);
      reemplazados.push({ id, numero: x.voucherNumber });
    }
    preparados.push({ v, lines, reemplazados, p });
  }
  if (errores.length) throw new ErrorAsiento(errores);

  // Números: los que no traen, del contador único (un bloque correlativo)
  const sinNumero = preparados.filter(x => !(Number(x.v.voucherNumber) > 0)).length;
  let siguiente = 0;
  if (sinNumero === 1) siguiente = await getNextVoucherNumber(ctx.studyId, ctx.companyId, 0, ctx.maxNumeroLocal || 0);
  else if (sinNumero > 1) siguiente = (await reserveVoucherNumberBatch(ctx.studyId, ctx.companyId, 0, sinNumero, ctx.maxNumeroLocal || 0)).startNumber;

  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.email || auth.currentUser?.uid || 'sistema';
  const lote = writeBatch(db);
  const salida: AsientoRegistrado[] = [];
  for (const { v, lines, reemplazados, p } of preparados) {
    const numero = Number(v.voucherNumber) > 0 ? Number(v.voucherNumber) : siguiente++;
    const ref = p.id ? doc(companyRef, 'vouchers', p.id) : doc(collection(companyRef, 'vouchers'));
    lote.set(ref, sinIndefinidos({
      ...v, lines, voucherNumber: numero, period: v.period || String(v.date).slice(0, 7),
      totalDebit: lines.reduce((t, l) => t + (Number(l.debit) || 0), 0), totalCredit: lines.reduce((t, l) => t + (Number(l.credit) || 0), 0),
      status: v.status || 'Valido', createdAt: v.createdAt || ahora, createdBy: v.createdBy || auth.currentUser?.uid || 'sistema',
      createdByUserEmail: v.createdByUserEmail || auth.currentUser?.email || '', validadoPorFinanzasEn: ahora,
    }));
    for (const r of reemplazados) {
      lote.update(doc(companyRef, 'vouchers', r.id), {
        status: 'Anulado', anuladoAt: ahora, anuladoReason: `${p.reemplaza!.motivo} Reemplazado por el comprobante N° ${numero}.`.trim(),
        lastModifiedBy: usuario, lastModifiedAt: ahora,
      });
    }
    for (const e of p.enlaces || []) lote.update(doc(companyRef, e.coleccion, e.id), sinIndefinidos(e.campos(ref.id, numero)));
    for (const c of p.crear || []) lote.set(doc(companyRef, c.coleccion, c.id), sinIndefinidos(c.datos(ref.id, numero)));
    salida.push({ id: ref.id, voucherNumber: numero, anulados: reemplazados.map(r => r.numero) });
  }
  await lote.commit();
  const anulados = salida.flatMap(x => x.anulados);
  auditar(ctx, 'CONTABILIZAR',
    `Finanzas registró ${salida.length === 1 ? `el comprobante N° ${salida[0].voucherNumber}` : `${salida.length} comprobantes (N° ${salida[0].voucherNumber} al ${salida[salida.length - 1].voucherNumber})`}${anulados.length ? `; anuló N° ${anulados.join(', ')}` : ''}.`,
    { voucherIds: salida.map(x => x.id), numeros: salida.map(x => x.voucherNumber), anulados, origen: pedidos[0]?.comprobante?.origin || '' });
  return salida;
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
  const proceso = motivoNoRegistrable({ ...cambios, origin: cambios.origin || actual.origin });
  if (proceso) errores.push(proceso);
  if (errores.length) throw new ErrorAsiento(errores);
  const ahora = new Date().toISOString();
  const lote = writeBatch(db);
  lote.update(doc(companyRef, 'vouchers', id), sinIndefinidos({
    ...cambios, lines, voucherNumber: actual.voucherNumber, period: cambios.period || String(cambios.date).slice(0, 7),
    totalDebit: lines.reduce((t, l) => t + (Number(l.debit) || 0), 0), totalCredit: lines.reduce((t, l) => t + (Number(l.credit) || 0), 0),
    lastModifiedBy: auth.currentUser?.uid || 'sistema', lastModifiedAt: ahora, validadoPorFinanzasEn: ahora,
  }));
  await lote.commit();
  auditar(ctx, 'MODIFICAR', `Finanzas validó la modificación del comprobante N° ${actual.voucherNumber}.`, { voucherId: id, numero: actual.voucherNumber });
  // Si cambiaron cuentas o montos, su conciliación bancaria (si la tenía) ya no vale: queda pendiente para volver a calzar
  const firma = (ls: any[]) => (ls || []).map(l => `${l.accountId}|${Math.round(Number(l.debit) || 0)}|${Math.round(Number(l.credit) || 0)}`).sort().join(';');
  if (firma(actual.lines as any[]) !== firma(lines as any[])) {
    await liberarConciliaciones(ctx, [id], [{ numero: actual.voucherNumber, periodo: actual.period || String(actual.date || '').slice(0, 7) }]);
  }
}

/**
 * Deja como "Pendiente" los movimientos de cartola conciliados con comprobantes que se eliminan o anulan.
 * Así la conciliación nunca queda amarrada a un comprobante que ya no está (eso descuadra la conciliación).
 */
export async function liberarConciliaciones(ctx: ContextoFinanzas, ids: string[], refs: { numero?: number | string; periodo?: string }[] = []): Promise<number> {
  if (!ids.length && !refs.length) return 0;
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const fuera = new Set(ids);
  // Conciliaciones antiguas guardan solo el N° del comprobante (sin su id): se reconocen por N° y período
  const porNumero = new Set(refs.filter(x => x.numero != null && x.numero !== '').map(x => `${Number(x.numero)}_${x.periodo || ''}`));
  const esDelComprobante = (l: any, recPeriod: string) => (l.matchedVoucherId && fuera.has(l.matchedVoucherId))
    || (!l.matchedVoucherId && l.matchedVoucherNumber != null && l.matchedStatus === 'Conciliado'
      && (porNumero.has(`${Number(l.matchedVoucherNumber)}_${l.matchedVoucherPeriod || ''}`) || porNumero.has(`${Number(l.matchedVoucherNumber)}_${recPeriod}`)));
  let liberadas = 0;
  try {
    const recs = await getDocs(collection(companyRef, 'bankReconciliations'));
    for (const r of recs.docs) {
      const lines: any[] = (r.data() as any).lines || [];
      const recPeriod = String((r.data() as any).period || '');
      if (!lines.some(l => esDelComprobante(l, recPeriod))) continue;
      const nuevas = lines.map(l => {
        if (!esDelComprobante(l, recPeriod)) return l;
        liberadas++;
        const x: any = { ...l, matchedStatus: 'Pendiente' };
        delete x.matchedVoucherId; delete x.matchedVoucherNumber; delete x.matchedVoucherPeriod;
        return x;
      });
      await updateDoc(doc(companyRef, 'bankReconciliations', r.id), { lines: JSON.parse(JSON.stringify(nuevas, (_k, v) => (v === undefined ? null : v))) });
    }
    if (liberadas) auditar(ctx, 'MODIFICAR', `Finanzas dejó pendientes ${liberadas} movimiento(s) de cartola conciliados con comprobantes eliminados o anulados.`, { voucherIds: ids });
  } catch (e) { console.warn('No se pudo liberar la conciliación bancaria:', e); }
  return liberadas;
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
  auditar(ctx, 'ANULAR', `Finanzas anuló el comprobante N° ${v.voucherNumber}: ${motivo}`, { voucherId: id, numero: v.voucherNumber, motivo });
  await liberarConciliaciones(ctx, [id], [{ numero: v.voucherNumber, periodo: v.period || String(v.date || '').slice(0, 7) }]);
}

/** Anula varios comprobantes en una sola operación (todos o ninguno). Sus períodos deben estar abiertos. */
export async function anularAsientos(ctx: ContextoFinanzas, ids: string[], motivo: string): Promise<number[]> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const { periodoCerrado } = await leerReglas(companyRef);
  const errores: string[] = [];
  const vivos: { id: string; numero: number }[] = [];
  for (const id of ids) {
    const s = await getDoc(doc(companyRef, 'vouchers', id));
    if (!s.exists()) continue;
    const v = s.data() as Voucher;
    if (v.status === 'Anulado') continue;
    const m = periodoCerrado(v.period || String(v.date || '').slice(0, 7));
    if (m) errores.push(`No se puede anular el comprobante N° ${v.voucherNumber}: ${m}`);
    vivos.push({ id, numero: v.voucherNumber, periodo: v.period || String(v.date || '').slice(0, 7) } as any);
  }
  if (errores.length) throw new ErrorAsiento(errores);
  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.email || auth.currentUser?.uid || 'sistema';
  const lote = writeBatch(db);
  for (const x of vivos) lote.update(doc(companyRef, 'vouchers', x.id), { status: 'Anulado', anuladoAt: ahora, anuladoReason: motivo, lastModifiedBy: usuario, lastModifiedAt: ahora });
  await lote.commit();
  if (vivos.length) auditar(ctx, 'ANULAR', `Finanzas anuló los comprobantes N° ${vivos.map(x => x.numero).join(', ')}: ${motivo}`, { voucherIds: vivos.map(x => x.id), numeros: vivos.map(x => x.numero), motivo });
  await liberarConciliaciones(ctx, vivos.map(x => x.id), vivos.map((x: any) => ({ numero: x.numero, periodo: x.periodo })));
  return vivos.map(x => x.numero);
}

/** Reactiva un comprobante anulado: vuelve a pasar todas las reglas de Finanzas (período abierto, cuentas, cuadre). */
export async function reactivarAsiento(ctx: ContextoFinanzas, id: string): Promise<void> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const s = await getDoc(doc(companyRef, 'vouchers', id));
  if (!s.exists()) throw new ErrorAsiento(['El comprobante ya no existe.']);
  const v = s.data() as Voucher;
  const { errores } = await validarConPlanVigente(companyRef, { ...v, status: 'Valido' });
  if (errores.length) throw new ErrorAsiento(errores);
  const lote = writeBatch(db);
  lote.update(doc(companyRef, 'vouchers', id), {
    status: 'Valido', anuladoAt: null, anuladoReason: null, validadoPorFinanzasEn: new Date().toISOString(),
    lastModifiedBy: auth.currentUser?.email || auth.currentUser?.uid || 'sistema', lastModifiedAt: new Date().toISOString(),
  });
  await lote.commit();
  auditar(ctx, 'MODIFICAR', `Finanzas reactivó el comprobante N° ${v.voucherNumber}.`, { voucherId: id, numero: v.voucherNumber });
}

/**
 * Elimina comprobantes (quien llama ya guardó su respaldo). Finanzas exige que sus períodos estén abiertos:
 * si alguno está en un período cerrado no se elimina ninguno.
 */
export async function eliminarAsientos(ctx: ContextoFinanzas, ids: string[]): Promise<void> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const existentes = await exigirPeriodosAbiertos(ctx, ids, 'eliminar');
  // N° y período de cada uno (para liberar también conciliaciones antiguas guardadas solo con el N°)
  const refs: { numero?: number; periodo?: string }[] = [];
  for (const id of existentes) {
    const s = await getDoc(doc(companyRef, 'vouchers', id));
    if (s.exists()) { const v = s.data() as Voucher; refs.push({ numero: v.voucherNumber, periodo: v.period || String(v.date || '').slice(0, 7) }); }
  }
  for (let i = 0; i < existentes.length; i += 400) {
    const lote = writeBatch(db);
    existentes.slice(i, i + 400).forEach(id => lote.delete(doc(companyRef, 'vouchers', id)));
    await lote.commit();
  }
  if (existentes.length) auditar(ctx, 'ELIMINAR', `Finanzas eliminó ${existentes.length} comprobante(s) (con respaldo previo).`, { voucherIds: existentes });
  await liberarConciliaciones(ctx, existentes, refs);
}

/**
 * Antes de tocar nada relacionado (documentos del RCV, conciliaciones), comprueba que los comprobantes estén en
 * períodos abiertos. Lanza ErrorAsiento si alguno está cerrado; devuelve los que existen.
 */
export async function exigirPeriodosAbiertos(ctx: ContextoFinanzas, ids: string[], accion: 'eliminar' | 'modificar' = 'modificar'): Promise<string[]> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const { periodoCerrado } = await leerReglas(companyRef);
  const errores: string[] = [];
  const existentes: string[] = [];
  for (const id of ids) {
    const s = await getDoc(doc(companyRef, 'vouchers', id));
    if (!s.exists()) continue;
    const v = s.data() as Voucher;
    const m = periodoCerrado(v.period || String(v.date || '').slice(0, 7));
    if (m) errores.push(`No se puede ${accion} el comprobante N° ${v.voucherNumber}: ${m}`);
    existentes.push(id);
  }
  if (errores.length) throw new ErrorAsiento(errores);
  return existentes;
}

/**
 * Correcciones masivas sobre comprobantes ya grabados (moneda extranjera, documentos de las líneas, etc.).
 * Cada comprobante corregido vuelve a pasar todas las reglas de Finanzas con sus cambios aplicados, y su período
 * debe estar abierto. Si uno no cumple, no se corrige ninguno. Se graba en bloques de hasta 400.
 */
export async function corregirAsientos(ctx: ContextoFinanzas, cambios: { id: string; campos: Partial<Voucher> }[]): Promise<number> {
  if (!cambios.length) return 0;
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const reglas = await leerReglas(companyRef);
  const errores: string[] = [];
  const listos: { id: string; datos: Record<string, any> }[] = [];
  for (const c of cambios) {
    const s = await getDoc(doc(companyRef, 'vouchers', c.id));
    if (!s.exists()) continue;
    const actual = s.data() as Voucher;
    const m = reglas.periodoCerrado(actual.period || String(actual.date || '').slice(0, 7));
    if (m) { errores.push(`Comprobante N° ${actual.voucherNumber}: ${m}`); continue; }
    const final = { ...actual, ...c.campos };
    const lines = (final.lines || []).filter(l => (Number(l.debit) || 0) !== 0 || (Number(l.credit) || 0) !== 0);
    errores.push(...validarComprobante({ ...final, lines }, reglas.plan, reglas.periodoCerrado).map(e => `Comprobante N° ${actual.voucherNumber}: ${e}`));
    const ahoraC = new Date().toISOString();
    const datos: Record<string, any> = { ...c.campos, lastModifiedBy: auth.currentUser?.email || auth.currentUser?.uid || 'sistema', lastModifiedAt: ahoraC, validadoPorFinanzasEn: ahoraC };
    if (c.campos.lines) {
      datos.lines = lines;
      datos.totalDebit = lines.reduce((t, l) => t + (Number(l.debit) || 0), 0);
      datos.totalCredit = lines.reduce((t, l) => t + (Number(l.credit) || 0), 0);
    }
    listos.push({ id: c.id, datos: sinIndefinidos(datos) });
  }
  if (errores.length) throw new ErrorAsiento(errores);
  for (let i = 0; i < listos.length; i += 400) {
    const lote = writeBatch(db);
    listos.slice(i, i + 400).forEach(x => lote.update(doc(companyRef, 'vouchers', x.id), x.datos));
    await lote.commit();
  }
  if (listos.length) auditar(ctx, 'MODIFICAR', `Finanzas validó la corrección de ${listos.length} comprobante(s).`, { voucherIds: listos.map(x => x.id) });
  return listos.length;
}

/**
 * Deja las referencias de documento de los comprobantes en formato estándar ("FACTURA N° 323" → "33 #323").
 * Solo cambia el texto de la referencia (nunca cuentas, montos ni fechas). Respeta los períodos cerrados
 * y los comprobantes anulados: esos no se tocan y se informan.
 */
export async function normalizarReferenciasComprobantes(
  ctx: ContextoFinanzas,
  cambios: { voucherId: string; lineas: { idx: number; de: string; a: string }[] }[],
): Promise<{ comprobantes: number; lineas: number; omitidos: { numero: number; motivo: string }[] }> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const { periodoCerrado } = await leerReglas(companyRef);
  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.email || auth.currentUser?.uid || 'sistema';
  const omitidos: { numero: number; motivo: string }[] = [];
  let nComp = 0, nLin = 0;
  for (let i = 0; i < cambios.length; i += 300) {
    const lote = writeBatch(db);
    let enLote = 0;
    for (const c of cambios.slice(i, i + 300)) {
      const s = await getDoc(doc(companyRef, 'vouchers', c.voucherId));
      if (!s.exists()) continue;
      const v = s.data() as Voucher;
      if (v.status === 'Anulado') { omitidos.push({ numero: v.voucherNumber, motivo: 'anulado' }); continue; }
      const m = periodoCerrado(v.period || String(v.date || '').slice(0, 7));
      if (m) { omitidos.push({ numero: v.voucherNumber, motivo: m }); continue; }
      const lines = [...(v.lines || [])];
      let n = 0;
      c.lineas.forEach(l => {
        const actual = lines[l.idx];
        // Solo si la línea sigue teniendo exactamente la referencia que se mostró en la vista previa
        if (actual && String(actual.documentRef || '').trim() === l.de) { lines[l.idx] = { ...actual, documentRef: l.a }; n++; }
      });
      if (!n) continue;
      lote.update(doc(companyRef, 'vouchers', c.voucherId), { lines, lastModifiedBy: usuario, lastModifiedAt: ahora });
      enLote++; nComp++; nLin += n;
    }
    if (enLote) await lote.commit();
  }
  auditar(ctx, 'MODIFICAR', `Referencias de documento en formato estándar: ${nLin} línea(s) en ${nComp} comprobante(s).`, { comprobantes: nComp, lineas: nLin, omitidos: omitidos.length });
  return { comprobantes: nComp, lineas: nLin, omitidos };
}

// ─────────────────────────────────────────────────────────────────────────────
// UPGRADE CONTABLE: corrige cuenta/análisis de líneas ya contabilizadas, en el mismo comprobante.
// Todo o nada: meses abiertos, líneas sin cambios desde que se revisaron, comprobantes válidos según el plan,
// y los calces que tocan esas líneas se deshacen en la misma operación.
// ─────────────────────────────────────────────────────────────────────────────

const CAMPOS_LINEA = ['accountId', 'accountCode', 'debit', 'credit', 'auxiliaryRut', 'documentType', 'documentRef', 'dueDate', 'costCenter', 'expenseItem', 'gloss'];
const mismaLinea = (a: any, b: any) => CAMPOS_LINEA.every(k => String(a?.[k] ?? '') === String(b?.[k] ?? ''));

export interface PedidoUpgrade {
  motivo: string;
  lineas: { voucherId: string; voucherNumber: number; lineIndex: number; antes: any; despues: any }[];
  calces: { tipo: 'COMPENSACION' | 'CONCILIACION_BANCARIA'; id: string; lineaIdx?: number; descripcion: string; periodos: string[] }[];
}

async function aplicarLineasEnComprobantes(companyRef: ReturnType<typeof doc>, lineas: { voucherId: string; lineIndex: number; esperado: any; nuevo: any }[], accion: string) {
  const reglas = await leerReglas(companyRef);
  const errores: string[] = [];
  const porComprobante = new Map<string, typeof lineas>();
  for (const l of lineas) porComprobante.set(l.voucherId, [...(porComprobante.get(l.voucherId) || []), l]);
  const listos: { id: string; lines: any[] }[] = [];
  for (const [id, ls] of porComprobante) {
    const s = await getDoc(doc(companyRef, 'vouchers', id));
    if (!s.exists()) { errores.push(`Un comprobante ya no existe.`); continue; }
    const v = s.data() as Voucher;
    if (v.status === 'Anulado') { errores.push(`El comprobante N° ${v.voucherNumber} está anulado.`); continue; }
    const m = reglas.periodoCerrado(v.period || String(v.date || '').slice(0, 7));
    if (m) { errores.push(`Comprobante N° ${v.voucherNumber}: ${m}`); continue; }
    const nuevas = [...(v.lines || [])];
    for (const l of ls) {
      if (!mismaLinea(nuevas[l.lineIndex], l.esperado)) { errores.push(`Comprobante N° ${v.voucherNumber}, línea ${l.lineIndex + 1}: cambió después de revisarla. Vuelva a cargar y revise.`); continue; }
      nuevas[l.lineIndex] = sinIndefinidos(l.nuevo);
    }
    errores.push(...validarComprobante({ ...v, lines: nuevas }, reglas.plan, reglas.periodoCerrado).map(e => `Comprobante N° ${v.voucherNumber}: ${e}`));
    listos.push({ id, lines: nuevas });
  }
  if (errores.length) throw new ErrorAsiento(errores);
  return { listos, periodoCerrado: reglas.periodoCerrado, accion };
}

/** Aplica un upgrade contable. Devuelve el id del lote (queda en 'upgradesContables' para auditoría y para deshacerlo). */
export async function aplicarUpgradeContable(ctx: ContextoFinanzas, pedido: PedidoUpgrade): Promise<string> {
  if (!pedido.motivo?.trim()) throw new ErrorAsiento(['Indique el motivo del upgrade.']);
  if (!pedido.lineas.length) throw new ErrorAsiento(['No hay líneas que cambiar.']);
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const { listos, periodoCerrado } = await aplicarLineasEnComprobantes(companyRef,
    pedido.lineas.map(l => ({ voucherId: l.voucherId, lineIndex: l.lineIndex, esperado: l.antes, nuevo: l.despues })), 'upgrade');
  // Calces: se revalidan contra los meses (todo o nada) y se guardan completos en el lote
  const bloqueos = pedido.calces.flatMap(c => c.periodos.map(p => periodoCerrado(p)).filter(Boolean).map(m => `${c.descripcion}: ${m}`));
  if (bloqueos.length) throw new ErrorAsiento(bloqueos);
  const respaldoCalces: any[] = [];
  const conciliacionesNuevas = new Map<string, any[]>();
  for (const c of pedido.calces) {
    if (c.tipo === 'COMPENSACION') {
      const s = await getDoc(doc(companyRef, 'accountMatches', c.id));
      if (s.exists()) respaldoCalces.push({ ...c, datos: s.data() });
    } else {
      const rec = (await getDoc(doc(companyRef, 'bankReconciliations', c.id))).data() as any;
      if (!rec) continue;
      if (rec.cerrada) throw new ErrorAsiento([`${c.descripcion}: la cartola está cerrada. Reábrala para continuar.`]);
      const lines = conciliacionesNuevas.get(c.id) || rec.lines;
      if (!lines) continue;
      const bl = lines[c.lineaIdx ?? -1];
      if (!bl) continue;
      respaldoCalces.push({ ...c, datos: bl });
      const x: any = { ...bl, matchedStatus: 'Pendiente' };
      delete x.matchedVoucherId; delete x.matchedVoucherNumber; delete x.matchedVoucherPeriod;
      const copia = [...lines]; copia[c.lineaIdx!] = x;
      conciliacionesNuevas.set(c.id, copia);
    }
  }
  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.email || auth.currentUser?.uid || 'sistema';
  const loteRef = doc(collection(companyRef, 'upgradesContables'));
  const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const x of listos) {
    const totalDebit = x.lines.reduce((t, l) => t + (Number(l.debit) || 0), 0);
    const totalCredit = x.lines.reduce((t, l) => t + (Number(l.credit) || 0), 0);
    ops.push(b => b.update(doc(companyRef, 'vouchers', x.id), { lines: x.lines, totalDebit, totalCredit, lastModifiedBy: usuario, lastModifiedAt: ahora, validadoPorFinanzasEn: ahora, ultimoUpgradeId: loteRef.id }));
  }
  for (const c of pedido.calces) if (c.tipo === 'COMPENSACION') ops.push(b => b.delete(doc(companyRef, 'accountMatches', c.id)));
  for (const [id, lines] of conciliacionesNuevas) ops.push(b => b.update(doc(companyRef, 'bankReconciliations', id), { lines: JSON.parse(JSON.stringify(lines, (_k, v) => (v === undefined ? null : v))) }));
  ops.push(b => b.set(loteRef, sinIndefinidos({
    fecha: ahora, usuario, motivo: pedido.motivo.trim(), estado: 'APLICADO',
    lineas: pedido.lineas.map(l => ({ voucherId: l.voucherId, voucherNumber: l.voucherNumber, lineIndex: l.lineIndex, antes: l.antes, despues: l.despues })),
    calcesDeshechos: respaldoCalces,
  })));
  // Un solo lote si cabe (todo o nada); los lotes muy grandes se parten en bloques de 450 operaciones
  for (let i = 0; i < ops.length; i += 450) { const b = writeBatch(db); ops.slice(i, i + 450).forEach(f => f(b)); await b.commit(); }
  auditar(ctx, 'MODIFICAR', `Upgrade contable: ${pedido.lineas.length} línea(s) en ${listos.length} comprobante(s); ${pedido.calces.length} calce(s) deshecho(s). Motivo: ${pedido.motivo.trim()}`, { upgradeId: loteRef.id });
  return loteRef.id;
}

/** Deshace un lote: devuelve cada línea a como estaba, si nadie la cambió después y su mes sigue abierto. Los calces deshechos no se rehacen. */
export async function deshacerUpgradeContable(ctx: ContextoFinanzas, loteId: string): Promise<number> {
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const s = await getDoc(doc(companyRef, 'upgradesContables', loteId));
  if (!s.exists()) throw new ErrorAsiento(['El lote ya no existe.']);
  const lote = s.data() as any;
  if (lote.estado !== 'APLICADO') throw new ErrorAsiento(['Este lote ya fue deshecho.']);
  const { listos } = await aplicarLineasEnComprobantes(companyRef,
    (lote.lineas || []).map((l: any) => ({ voucherId: l.voucherId, lineIndex: l.lineIndex, esperado: l.despues, nuevo: l.antes })), 'deshacer');
  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.email || auth.currentUser?.uid || 'sistema';
  const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = listos.map(x => (b: ReturnType<typeof writeBatch>) => b.update(doc(companyRef, 'vouchers', x.id), { lines: x.lines, lastModifiedBy: usuario, lastModifiedAt: ahora, validadoPorFinanzasEn: ahora }));
  ops.push(b => b.update(doc(companyRef, 'upgradesContables', loteId), { estado: 'DESHECHO', deshechoEn: ahora, deshechoPor: usuario }));
  for (let i = 0; i < ops.length; i += 450) { const b = writeBatch(db); ops.slice(i, i + 450).forEach(f => f(b)); await b.commit(); }
  auditar(ctx, 'MODIFICAR', `Upgrade contable deshecho: ${(lote.lineas || []).length} línea(s) vuelven a como estaban.`, { upgradeId: loteId });
  return (lote.lineas || []).length;
}
