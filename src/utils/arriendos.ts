/** Propiedades arrendadas de la empresa (para la DJ 1835). Se guardan una vez y cada año solo se agregan los montos. */
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import type { Voucher } from '../types';
import { normalizarRut, type Propiedad } from '../ddjj';

export interface ArriendoGuardado extends Omit<Propiedad, 'montos' | 'mesFirma'> {
  id: string;
  /** Dónde y cómo se contabiliza este arriendo */
  contable?: ReglaArriendo;
  contrato?: ContratoArriendo;
  anios: Record<string, { montos: (number | null)[]; mesFirma?: number }>;
  updatedAt?: string; usuario?: string;
}
export interface ReglaArriendo {
  cuentaId: string;
  /** Cómo se reconoce en la cuenta: por el RUT del arrendador, por centro de costo, o porque la cuenta es solo de esta propiedad */
  reconoce: 'RUT' | 'CENTRO' | 'CUENTA';
  centro?: string;
  /** Mes del arriendo respecto de la fecha del comprobante: 0 el mismo, -1 el anterior, 1 el siguiente */
  desfase: 0 | -1 | 1;
}
export interface ContratoArriendo { inicio?: string; termino?: string; moneda?: 'CLP' | 'UF'; monto?: number; diaPago?: number; archivoId?: string; archivoNombre?: string }
const col = (s: string, c: string) => collection(db, 'studies', s, 'companies', c, 'arriendos');
export const nuevoArriendoId = (s: string, c: string) => doc(col(s, c)).id;
export const guardarArriendo = (s: string, c: string, a: ArriendoGuardado) =>
  setDoc(doc(col(s, c), a.id), JSON.parse(JSON.stringify({ ...a, updatedAt: new Date().toISOString(), usuario: auth.currentUser?.email || '' })));
export const eliminarArriendo = (s: string, c: string, id: string) => deleteDoc(doc(col(s, c), id));
export const escucharArriendos = (s: string, c: string, cb: (l: ArriendoGuardado[]) => void, error: () => void) =>
  onSnapshot(col(s, c), x => cb(x.docs.map(d => ({ ...(d.data() as ArriendoGuardado), id: d.id })).sort((a, b) => (a.etiqueta || '').localeCompare(b.etiqueta || ''))), error);

export const propiedadDelAnio = (a: ArriendoGuardado, anio: number): Propiedad => ({ ...a, arrendadores: a.arrendadores || [], montos: a.anios?.[String(anio)]?.montos || new Array(12).fill(null), mesFirma: a.anios?.[String(anio)]?.mesFirma });

/**
 * Arriendo de cada mes según la contabilidad: neto de la cuenta, con la regla que definió el contador.
 * Por RUT: si un comprobante tiene más de un RUT y la línea del gasto no lo indica, no se reparte; se informa para revisarlo.
 */
export function arriendoContabilizado(vouchers: Voucher[], regla: ReglaArriendo, rutArrendador: string, anio: number): { montos: (number | null)[]; comprobantes: number[]; conVariosRut: number[] } {
  const rut = normalizarRut(rutArrendador);
  const suma = new Array(12).fill(0), hay = new Array(12).fill(false), comprobantes: number[] = [], conVariosRut: number[] = [];
  vouchers.forEach(v => {
    if (v.status === 'Anulado' || v.origin === 'CIERRE_ANIO' || v.origin === 'APERTURA_ANIO' || !/^\d{4}-\d{2}/.test(v.date || '')) return;
    const n = Number(v.date.slice(0, 4)) * 12 + Number(v.date.slice(5, 7)) - 1 + regla.desfase, m = n - anio * 12;
    if (m < 0 || m > 11) return;
    let lineas = (v.lines || []).filter(l => l.accountId === regla.cuentaId);
    if (regla.reconoce === 'CENTRO') lineas = lineas.filter(l => !!regla.centro && l.costCenter === regla.centro);
    if (!lineas.length) return;
    if (regla.reconoce === 'RUT') {
      if (!rut) return;
      const propias = lineas.filter(l => normalizarRut(l.auxiliaryRut || '') === rut);
      if (propias.length) lineas = propias;
      else {
        const ruts = new Set((v.lines || []).map(l => normalizarRut(l.auxiliaryRut || '')).filter(Boolean));
        if (!ruts.has(rut)) return;
        if (ruts.size > 1) { conVariosRut.push(v.voucherNumber); return; }
      }
    }
    suma[m] += lineas.reduce((t, l) => t + (Number(l.debit) || 0) - (Number(l.credit) || 0), 0); hay[m] = true;
    comprobantes.push(v.voucherNumber);
  });
  return { montos: suma.map((x, i) => (hay[i] && Math.round(x) > 0 ? Math.round(x) : null)), comprobantes, conVariosRut };
}

/** Arriendo de cada mes según el contrato. En UF usa el valor oficial del día de pago; si no está publicado, ese mes queda vacío y se informa. */
export function arriendoPorContrato(c: ContratoArriendo, anio: number, uf: (fecha: string) => number): { montos: (number | null)[]; sinUf: number[] } {
  const sinUf: number[] = [];
  const montos = Array.from({ length: 12 }, (_, i) => {
    const p = `${anio}-${String(i + 1).padStart(2, '0')}`;
    if (!c.inicio || !(Number(c.monto) > 0) || p < c.inicio.slice(0, 7) || (c.termino && p > c.termino.slice(0, 7))) return null;
    if (c.moneda !== 'UF') return Math.round(c.monto!);
    const dia = Math.min(Math.max(1, c.diaPago || 1), new Date(Date.UTC(anio, i + 1, 0)).getUTCDate());
    const v = uf(`${p}-${String(dia).padStart(2, '0')}`);
    if (!v) { sinUf.push(i + 1); return null; }
    return Math.round(c.monto! * v);
  });
  return { montos, sinUf };
}
