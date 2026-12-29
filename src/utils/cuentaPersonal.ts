// PERSONAS · Cuenta corriente del personal con análisis por documento.
// Una sola cuenta de control ("Deudores del personal") guarda préstamos, anticipos, sobregiros y otros pagos al trabajador.
// Cada otorgamiento es un DOCUMENTO: tipo, número correlativo, fecha y vencimiento (uno por cuota). Cada descuento
// (liquidación, finiquito o pago) abona al documento que rebaja. Así se obtiene el saldo por trabajador, por documento
// y su antigüedad. Todo sale de las líneas de los comprobantes: la contabilidad manda.
import type { AccountMatch, ChartOfAccount, Voucher } from '../types';
import { documentosDeCuenta } from './auxiliarUnico';
import { TIPOS_DOC_PERSONAL, type TipoDocPersonal } from './tiposDocPersonal';
export { TIPOS_DOC_PERSONAL, type TipoDocPersonal };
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
 * Cuenta corriente del personal: el auxiliar único de la cuenta de control, por trabajador y documento.
 * Lo que no indica documento queda como "sin documento". `matches`: compensaciones hechas a mano entre documentos.
 * `excluir`: ids de comprobantes que no se consideran (p. ej. la centralización que se está reemplazando).
 */
export function cuentaCorrientePersonal(vouchers: Voucher[], cuentaId: string, hoy: string, excluir: string[] = [], matches: AccountMatch[] = []): TrabajadorCuenta[] {
  const fuera = new Set(excluir);
  const cuenta = { id: cuentaId, code: `id:${cuentaId}`, name: 'Cuenta del personal', type: 'Activo' } as ChartOfAccount;
  const trab = new Map<string, TrabajadorCuenta>();
  for (const x of documentosDeCuenta({ vouchers: vouchers.filter(v => !fuera.has(v.id)), matches, cuenta, porDocumento: true })) {
    const k = limpiarRut(x.rut);
    let t = trab.get(k);
    if (!t) { t = { rut: x.rutTexto || x.rut, nombre: x.nombre, saldo: 0, vencido: 0, documentos: [], sinDocumento: 0 }; trab.set(k, t); }
    if (!t.nombre && x.nombre) t.nombre = x.nombre;
    const tipo = x.clave.split('|')[2];
    if (!esTipoDocPersonal(tipo)) { t.sinDocumento += x.neto; continue; }
    // Lo rebajado paga las cuotas en orden de vencimiento: la primera con saldo da el próximo vencimiento
    let pagado = x.cargos - x.neto;
    const cuotas = x.movimientos.filter(m => m.debe).map(m => ({ vencimiento: (m.vence || m.fecha).slice(0, 10), monto: m.debe })).sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
    const pendiente = cuotas.find(c => { if (pagado >= c.monto) { pagado -= c.monto; return false; } return true; });
    const vencimiento = x.neto > 0 ? (pendiente?.vencimiento || cuotas[cuotas.length - 1]?.vencimiento || x.fecha) : '';
    t.documentos.push({
      rut: x.rutTexto || x.rut, nombre: x.nombre, tipo, ref: refDocPersonal(tipo, Number(x.numero)), fecha: x.fecha, cargos: x.cargos, abonos: x.cargos - x.neto, saldo: x.neto,
      vencimiento, diasVencido: vencimiento && vencimiento < hoy ? diasEntre(vencimiento, hoy) : 0,
      movimientos: x.movimientos.map(m => ({ voucherId: m.voucherId, voucherNumber: m.numero, fecha: m.fecha, glosa: m.glosa, cargo: m.debe, abono: m.haber, vencimiento: m.vence || undefined })),
    });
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
