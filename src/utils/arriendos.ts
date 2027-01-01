/** Propiedades arrendadas de la empresa (para la DJ 1835). Se guardan una vez y cada año solo se agregan los montos. */
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import type { Voucher } from '../types';
import { normalizarRut, type Propiedad } from '../ddjj';

export interface ArriendoGuardado extends Omit<Propiedad, 'montos' | 'mesFirma'> {
  id: string;
  anios: Record<string, { montos: (number | null)[]; mesFirma?: number }>;
  updatedAt?: string; usuario?: string;
}
const col = (s: string, c: string) => collection(db, 'studies', s, 'companies', c, 'arriendos');
export const nuevoArriendoId = (s: string, c: string) => doc(col(s, c)).id;
export const guardarArriendo = (s: string, c: string, a: ArriendoGuardado) =>
  setDoc(doc(col(s, c), a.id), JSON.parse(JSON.stringify({ ...a, updatedAt: new Date().toISOString(), usuario: auth.currentUser?.email || '' })));
export const eliminarArriendo = (s: string, c: string, id: string) => deleteDoc(doc(col(s, c), id));
export const escucharArriendos = (s: string, c: string, cb: (l: ArriendoGuardado[]) => void, error: () => void) =>
  onSnapshot(col(s, c), x => cb(x.docs.map(d => ({ ...(d.data() as ArriendoGuardado), id: d.id })).sort((a, b) => (a.etiqueta || '').localeCompare(b.etiqueta || ''))), error);

export const propiedadDelAnio = (a: ArriendoGuardado, anio: number): Propiedad => ({ ...a, arrendadores: a.arrendadores || [], montos: a.anios?.[String(anio)]?.montos || new Array(12).fill(null), mesFirma: a.anios?.[String(anio)]?.mesFirma });

/**
 * Arriendo de cada mes según la contabilidad: neto de la cuenta elegida en los comprobantes donde aparece el RUT del arrendador.
 * Un comprobante con más de un RUT no se reparte: se informa para revisarlo a mano.
 */
export function arriendoContabilizado(vouchers: Voucher[], accountId: string, rutArrendador: string, anio: number): { montos: (number | null)[]; comprobantes: number[]; conVariosRut: number[] } {
  const rut = normalizarRut(rutArrendador);
  const suma = new Array(12).fill(0), hay = new Array(12).fill(false), comprobantes: number[] = [], conVariosRut: number[] = [];
  if (rut) vouchers.forEach(v => {
    if (v.status === 'Anulado' || v.origin === 'CIERRE_ANIO' || v.origin === 'APERTURA_ANIO' || !(v.date || '').startsWith(`${anio}-`)) return;
    const lineas = (v.lines || []).filter(l => l.accountId === accountId);
    if (!lineas.length) return;
    const propias = lineas.filter(l => normalizarRut(l.auxiliaryRut || '') === rut);
    let usar = propias;
    if (!propias.length) {
      const ruts = new Set((v.lines || []).map(l => normalizarRut(l.auxiliaryRut || '')).filter(Boolean));
      if (!ruts.has(rut)) return;
      if (ruts.size > 1) { conVariosRut.push(v.voucherNumber); return; }
      usar = lineas;
    }
    const m = Number(v.date.slice(5, 7)) - 1;
    suma[m] += usar.reduce((s, l) => s + (Number(l.debit) || 0) - (Number(l.credit) || 0), 0); hay[m] = true;
    comprobantes.push(v.voucherNumber);
  });
  return { montos: suma.map((x, i) => (hay[i] && Math.round(x) > 0 ? Math.round(x) : null)), comprobantes, conVariosRut };
}
