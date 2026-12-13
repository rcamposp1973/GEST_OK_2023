// CAPA CONTABLE ÚNICA (etapa 2 del orden técnico).
// Todo comprobante nuevo que nace de un módulo (compras, ventas, kardex, activo fijo, rendición...) debe pasar por aquí:
// valida que cuadre, calcula totales y período, y pide el número al contador único. Así existe UNA sola regla
// que también cumplirán los agentes de IA de la 2.0.0.
// Parte pura (sin Firestore) = `armarComprobante`, `reversarLineas`; parte con base de datos = `crearComprobante`.
import type { Voucher, VoucherLine } from '../types';

export interface EntradaComprobante {
  date: string;                       // AAAA-MM-DD
  gloss: string;
  lines: VoucherLine[];
  type?: Voucher['type'];
  origin?: string;
  /** Campos adicionales propios del módulo (se conservan tal cual; los de la capa contable prevalecen). */
  extra?: Partial<Voucher>;
}
export interface UsuarioComprobante { uid: string; email?: string; }

const TOLERANCIA = 0.01; // diferencia máxima aceptada entre Debe y Haber (redondeo)
const r2 = (n: number) => Math.round(n * 100) / 100;

export function sumasComprobante(lines: VoucherLine[]) {
  const totalDebit = r2(lines.reduce((s, l) => s + (Number(l.debit) || 0), 0));
  const totalCredit = r2(lines.reduce((s, l) => s + (Number(l.credit) || 0), 0));
  return { totalDebit, totalCredit };
}

/** Para módulos que aún arman su propio comprobante: exige que cuadre antes de guardar. */
export function exigirCuadre(lines: VoucherLine[]): void {
  const { totalDebit, totalCredit } = sumasComprobante(lines);
  if (Math.abs(totalDebit - totalCredit) >= TOLERANCIA) throw new Error(`El comprobante no cuadra: Debe ${totalDebit} y Haber ${totalCredit}.`);
}

// ─────────────────────────── FINANZAS: validación de toda solicitud de asiento ───────────────────────────
// La contabilidad manda: ningún comprobante entra a los libros sin pasar por aquí (servicios/finanzas.ts → registrarAsiento).
export interface CuentaPlan { id?: string; code?: string; name?: string; isImputable?: boolean }

const pesos = (n: number) => n.toLocaleString('es-CL');

/**
 * Revisa un comprobante antes de grabarlo y devuelve los problemas en palabras simples (vacío = puede grabarse):
 * fecha válida y período abierto; glosa; al menos dos líneas con monto; cada cuenta existe en el plan de la empresa
 * y es de detalle; montos en pesos enteros, sin negativos y a un solo lado; y que cuadre. Un comprobante marcado
 * "Descuadrado" (p. ej. del RCV, para revisión) se admite sin cuadrar, pero cumple todo lo demás.
 */
export function validarComprobante(
  v: { date?: string; period?: string; gloss?: string; lines?: VoucherLine[]; status?: string },
  plan: CuentaPlan[],
  periodoCerrado: (periodo: string) => string | null,
): string[] {
  const errores: string[] = [];
  const fecha = String(v.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) errores.push('El comprobante necesita una fecha válida (AAAA-MM-DD).');
  else {
    const m = periodoCerrado(fecha.slice(0, 7));
    if (m) errores.push(m);
  }
  if (v.period && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && v.period !== fecha.slice(0, 7)) {
    // Regla: la fecha y el período del comprobante son del mismo mes. Un comprobante con fecha de mayo y período
    // de abril se cuenta en abril en la contabilidad y en mayo en el banco: descuadra la conciliación.
    errores.push(`La fecha (${fecha.split('-').reverse().join('/')}) y el período (${v.period.slice(5, 7)}/${v.period.slice(0, 4)}) del comprobante deben ser del mismo mes.`);
  }
  if (!String(v.gloss || '').trim()) errores.push('El comprobante necesita una glosa.');
  const lineas = (v.lines || []).filter(l => (Number(l.debit) || 0) !== 0 || (Number(l.credit) || 0) !== 0);
  if (lineas.length < 2) errores.push('El comprobante necesita al menos dos líneas con monto.');
  const cuentas = new Map<string, CuentaPlan>();
  for (const a of plan) { if (a.id) cuentas.set(a.id, a); if (a.code) cuentas.set(a.code, a); }
  lineas.forEach((l, i) => {
    const n = i + 1;
    const d = Number(l.debit) || 0, c = Number(l.credit) || 0;
    const cta = cuentas.get(l.accountId) || cuentas.get(l.accountCode);
    const nombre = `${l.accountCode || ''} ${l.accountName || ''}`.trim() || l.accountId || '(sin cuenta)';
    if (!cta) errores.push(`Línea ${n}: la cuenta ${nombre} no existe en el plan de cuentas de la empresa.`);
    else if (cta.isImputable === false) errores.push(`Línea ${n}: la cuenta ${nombre} es de agrupación; usa una cuenta de detalle.`);
    if (d < 0 || c < 0) errores.push(`Línea ${n}: no se permiten montos negativos.`);
    if (d > 0 && c > 0) errores.push(`Línea ${n}: una línea va al Debe o al Haber, no a ambos.`);
    if (!Number.isInteger(d) || !Number.isInteger(c)) errores.push(`Línea ${n}: la contabilidad va en pesos, sin decimales.`);
  });
  const td = lineas.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const tc = lineas.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  if (td <= 0 && lineas.length) errores.push('El comprobante no tiene montos en el Debe.');
  if (td !== tc && v.status !== 'Descuadrado') errores.push(`El comprobante no cuadra: Debe $${pesos(td)} y Haber $${pesos(tc)}.`);
  return errores;
}

/** Valida y arma el comprobante listo para guardar. Lanza Error en español si no cumple. */
export function armarComprobante(
  e: EntradaComprobante, numero: number, usuario: UsuarioComprobante, ahoraIso: string = new Date().toISOString()
): Omit<Voucher, 'id'> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) throw new Error('El comprobante necesita una fecha válida (AAAA-MM-DD).');
  if (!e.lines || e.lines.length === 0) throw new Error('El comprobante no tiene líneas.');
  if (!(numero > 0)) throw new Error('El comprobante no tiene número asignado.');
  const { totalDebit, totalCredit } = sumasComprobante(e.lines);
  if (totalDebit <= 0) throw new Error('El comprobante no tiene montos.');
  if (Math.abs(totalDebit - totalCredit) >= TOLERANCIA) {
    throw new Error(`El comprobante no cuadra: Debe ${totalDebit} y Haber ${totalCredit}.`);
  }
  return {
    ...(e.extra || {}),
    voucherNumber: numero, date: e.date, period: e.date.slice(0, 7), type: e.type || 'Traspaso', gloss: e.gloss,
    lines: e.lines, totalDebit, totalCredit, status: 'Valido', origin: e.origin as any,
    createdBy: usuario.uid, createdByUserEmail: usuario.email || '', creationMode: 'SISTEMA',
    createdAt: ahoraIso, lastModifiedBy: usuario.uid, lastModifiedAt: ahoraIso,
  } as Omit<Voucher, 'id'>;
}

/** Líneas de un reverso: Debe y Haber invertidos. */
export function reversarLineas(lines: VoucherLine[]): VoucherLine[] {
  return lines.map(l => ({ ...l, debit: l.credit || 0, credit: l.debit || 0, gloss: `Reverso: ${l.gloss || ''}` }));
}

export interface ContextoContable {
  /** Falla (lanza) si el período está cerrado. */
  verificarPeriodo: (periodo: string) => void;
  /** Contador único de la empresa. */
  siguienteNumero: () => Promise<number>;
  /** Escribe el comprobante y devuelve su id. */
  guardar: (v: Omit<Voucher, 'id'>) => Promise<string>;
  usuario: () => UsuarioComprobante;
}

export async function crearComprobante(ctx: ContextoContable, e: EntradaComprobante): Promise<{ id: string; voucherNumber: number }> {
  ctx.verificarPeriodo(e.date.slice(0, 7));
  const numero = await ctx.siguienteNumero();
  const v = armarComprobante(e, numero, ctx.usuario());
  const id = await ctx.guardar(v);
  return { id, voucherNumber: numero };
}
