/**
 * Contador que firma los balances. Se propone el administrador registrado del estudio, el contador lo confirma o corrige
 * al imprimir y se recuerda en ese navegador. Sin datos no se imprime nada bajo la firma.
 */
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { formatearRut } from './rutFormato';

export interface ContadorFirma { nombre: string; rut: string }
const clave = (studyId?: string) => `gestok_contador_firma_${studyId || ''}`;

export const contadorGuardado = (studyId?: string): ContadorFirma | null => {
  try { const c = JSON.parse(localStorage.getItem(clave(studyId)) || 'null'); return c ? { nombre: String(c.nombre || ''), rut: String(c.rut || '') } : null; } catch { return null; }
};
export const guardarContador = (studyId: string | undefined, c: ContadorFirma) => {
  try { localStorage.setItem(clave(studyId), JSON.stringify(c)); } catch { /* sin almacenamiento: vale solo para esta impresión */ }
};
export const proponerContador = async (studyId?: string): Promise<ContadorFirma> => {
  const g = contadorGuardado(studyId);
  if (g || !studyId) return g || { nombre: '', rut: '' };
  try {
    const e: any = (await getDoc(doc(db, 'studies', studyId))).data() || {};
    return { nombre: String(e.adminName || ''), rut: String(formatearRut(String(e.adminRut || ''))) };
  } catch { return { nombre: '', rut: '' }; }
};

/** Dígito verificador correcto (módulo 11). */
export const rutValido = (rut: string): boolean => {
  const l = String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
  if (!/^\d{6,8}[0-9K]$/.test(l)) return false;
  let s = 0, m = 2;
  for (const d of l.slice(0, -1).split('').reverse()) { s += Number(d) * m; m = m === 7 ? 2 : m + 1; }
  const v = 11 - (s % 11);
  return l.slice(-1) === (v === 11 ? '0' : v === 10 ? 'K' : String(v));
};

export const datosContador = (c?: ContadorFirma | null): string[] => {
  const n = String(c?.nombre || '').trim(), r = String(formatearRut(String(c?.rut || '').trim()));
  return [...(n ? [n.toUpperCase()] : []), ...(r ? [`RUT: ${r}`] : [])];
};
