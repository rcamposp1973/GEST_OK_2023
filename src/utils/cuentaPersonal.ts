// PERSONAS · Cuenta corriente del personal con análisis por documento.
// Una sola cuenta de control ("Deudores del personal") guarda préstamos, anticipos, sobregiros y otros pagos al trabajador.
// Cada otorgamiento es un DOCUMENTO: tipo, número correlativo, fecha y vencimiento (uno por cuota). Cada descuento
// (liquidación, finiquito o pago) abona al documento que rebaja. Así se obtiene el saldo por trabajador, por documento
// y su antigüedad. Todo sale de las líneas de los comprobantes: la contabilidad manda.
import type { Voucher } from '../types';
import { comprobantesVigentes } from './analisisCuenta';

export type TipoDocPersonal = 'PRE' | 'ANT' | 'SOB' | 'OTR';
export const TIPOS_DOC_PERSONAL: Record<TipoDocPersonal, string> = { PRE: 'Préstamo', ANT: 'Anticipo', SOB: 'Sobregiro', OTR: 'Otro pago' };
export const esTipoDocPersonal = (t: any): t is TipoDocPersonal => typeof t === 'string' && t in TIPOS_DOC_PERSONAL;
/** Referencia del documento en las líneas del comprobante: "PRE-12". */
export const refDocPersonal = (tipo: TipoDocPersonal, numero: number) => `${tipo}-${numero}`;

const limpiarRut = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

/** Suma meses a una fecha AAAA-MM-DD; si el día no existe en ese mes, usa el último día del mes. */
export function sumarMeses(fecha: string, meses: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(d, ultimo));
  return base.toISOString().slice(0, 10);
}

/** Divide el monto en cuotas mensuales en pesos enteros; la última absorbe la diferencia. */
export function armarCuotas(monto: number, cuotas: number, primerVencimiento: string): { n: number; vencimiento: string; monto: number }[] {
  const total = Math.round(monto), n = Math.max(1, Math.floor(cuotas || 1));
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => ({ n: i + 1, vencimiento: sumarMeses(primerVencimiento, i), monto: i === n - 1 ? total - base * (n - 1) : base }));
}

const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10)) - Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10))) / 86400000);

export interface MovimientoPersonal { voucherId: string; voucherNumber: number; fecha: string; glosa: string; cargo: number; abono: number; vencimiento?: string }
export interface DocumentoPersonal {
  rut: string; nombre: string; tipo: TipoDocPersonal; ref: string; fecha: string;
  cargos: number; abonos: number; saldo: number;
  /** Próximo vencimiento con saldo pendiente (las cuotas se pagan en orden). */
  vencimiento: string; diasVencido: number; movimientos: MovimientoPersonal[];
}
export interface TrabajadorCuenta { rut: string; nombre: string; saldo: number; vencido: number; documentos: DocumentoPersonal[]; sinDocumento: number }

/**
 * Cuenta corriente del personal desde los comprobantes válidos: por trabajador y por documento.
 * Los movimientos de la cuenta que no indican documento (de antes de esta regla) quedan como "sin documento".
 * `excluir`: ids de comprobantes que no se consideran (p. ej. la centralización que se está reemplazando).
 */
export function cuentaCorrientePersonal(vouchers: Voucher[], cuentaId: string, hoy: string, excluir: string[] = []): TrabajadorCuenta[] {
  const fuera = new Set(excluir);
  const docs = new Map<string, DocumentoPersonal & { cuotas: { vencimiento: string; monto: number }[] }>();
  const trab = new Map<string, TrabajadorCuenta>();
  const trabajador = (rut: string, nombre: string) => {
    const k = limpiarRut(rut);
    let t = trab.get(k);
    if (!t) { t = { rut, nombre, saldo: 0, vencido: 0, documentos: [], sinDocumento: 0 }; trab.set(k, t); }
    if (!t.nombre && nombre) t.nombre = nombre;
    return t;
  };
  // Desde la última apertura: lo anterior ya viene arrastrado en ella
  for (const v of comprobantesVigentes(vouchers)) {
    if (v.status === 'Anulado' || fuera.has(v.id)) continue;
    for (const l of v.lines || []) {
      if (l.accountId !== cuentaId) continue;
      const cargo = Number(l.debit) || 0, abono = Number(l.credit) || 0;
      if (!cargo && !abono) continue;
      const rut = String(l.auxiliaryRut || ''), nombre = String(l.auxiliaryName || '');
      const t = trabajador(rut, nombre);
      const ref = String(l.documentRef || '');
      const tipo = ref.split('-')[0];
      if (!esTipoDocPersonal(l.documentType) || !esTipoDocPersonal(tipo)) { t.sinDocumento += cargo - abono; continue; }
      const k = `${limpiarRut(rut)}|${ref}`;
      let d = docs.get(k);
      if (!d) { d = { rut, nombre, tipo, ref, fecha: v.date, cargos: 0, abonos: 0, saldo: 0, vencimiento: '', diasVencido: 0, movimientos: [], cuotas: [] }; docs.set(k, d); }
      if (v.date < d.fecha) d.fecha = v.date;
      d.cargos += cargo; d.abonos += abono;
      if (cargo) d.cuotas.push({ vencimiento: String(l.dueDate || v.date).slice(0, 10), monto: cargo });
      d.movimientos.push({ voucherId: v.id, voucherNumber: v.voucherNumber, fecha: v.date, glosa: String(l.gloss || v.gloss || ''), cargo, abono, vencimiento: l.dueDate });
    }
  }
  for (const [k, d] of docs) {
    d.saldo = d.cargos - d.abonos;
    // Abonos a las cuotas en orden de vencimiento: la primera cuota con saldo da el próximo vencimiento
    let pagado = d.abonos;
    const cuotas = d.cuotas.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
    const pendiente = cuotas.find(c => { if (pagado >= c.monto) { pagado -= c.monto; return false; } return true; });
    d.vencimiento = d.saldo > 0 ? (pendiente?.vencimiento || cuotas[cuotas.length - 1]?.vencimiento || d.fecha) : '';
    d.diasVencido = d.vencimiento && d.vencimiento < hoy ? diasEntre(d.vencimiento, hoy) : 0;
    d.movimientos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.voucherNumber - b.voucherNumber);
    const t = trab.get(k.split('|')[0])!;
    const { cuotas: _c, ...doc } = d;
    t.documentos.push(doc);
  }
  for (const t of trab.values()) {
    t.documentos.sort((a, b) => (a.vencimiento || '9999').localeCompare(b.vencimiento || '9999') || a.ref.localeCompare(b.ref));
    t.saldo = t.documentos.reduce((s, d) => s + d.saldo, 0) + t.sinDocumento;
    t.vencido = t.documentos.filter(d => d.saldo > 0 && d.diasVencido > 0).reduce((s, d) => s + d.saldo, 0);
  }
  return [...trab.values()].filter(t => t.saldo !== 0 || t.documentos.some(d => d.saldo !== 0)).sort((a, b) => b.saldo - a.saldo);
}

/**
 * Reparte un descuento entre los documentos con saldo del trabajador: primero los que vencen antes.
 * Lo que sobra (no hay documentos con saldo suficiente) se devuelve aparte, para abonarlo sin documento.
 */
export function imputarDescuento(documentos: DocumentoPersonal[], monto: number): { imputaciones: { ref: string; tipo: TipoDocPersonal; monto: number }[]; sobrante: number } {
  let resto = Math.round(monto);
  const imputaciones: { ref: string; tipo: TipoDocPersonal; monto: number }[] = [];
  const conSaldo = documentos.filter(d => d.saldo > 0).sort((a, b) => (a.vencimiento || '9999').localeCompare(b.vencimiento || '9999') || a.ref.localeCompare(b.ref));
  for (const d of conSaldo) {
    if (resto <= 0) break;
    const m = Math.min(resto, d.saldo);
    imputaciones.push({ ref: d.ref, tipo: d.tipo, monto: m });
    resto -= m;
  }
  return { imputaciones, sobrante: resto };
}
