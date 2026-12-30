/**
 * Firma personal (imagen) del usuario. Se guarda en su espacio privado (userPreferences/{uid}): solo él la lee y la cambia.
 * No es una firma electrónica avanzada: es la imagen de la firma, puesta por su dueño y con registro de cada uso.
 */
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export interface MiFirma { imagen: string; rut: string; guardadaEl: string }
const ref = () => { const u = auth.currentUser?.uid; if (!u) throw new Error('Inicia sesión otra vez.'); return doc(db, 'userPreferences', u); };

export const leerMiFirma = async (): Promise<MiFirma | null> => {
  const f = (await getDoc(ref())).data()?.firma;
  return f?.imagen ? { imagen: String(f.imagen), rut: String(f.rut || ''), guardadaEl: String(f.guardadaEl || '') } : null;
};
export const guardarMiFirma = async (imagen: string, rut: string): Promise<MiFirma> => {
  const firma: MiFirma = { imagen, rut, guardadaEl: new Date().toISOString() };
  await setDoc(ref(), { userId: auth.currentUser?.uid, firma }, { merge: true });
  return firma;
};
export const borrarMiFirma = async () => { await setDoc(ref(), { firma: { imagen: '', rut: '', guardadaEl: '' } }, { merge: true }); };

const soloRut = (r: string) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
/** La firma solo se pone si el contador que firma es su dueño. */
export const firmaCorresponde = (f: MiFirma | null, rutContador: string): boolean => !!f?.imagen && !!soloRut(f.rut) && soloRut(f.rut) === soloRut(rutContador);

/** Deja solo el trazo: lo claro pasa a transparente, lo oscuro a tinta, y recorta los bordes. Devuelve null si no hay trazo. */
export const limpiarTrazo = (px: Uint8ClampedArray, w: number, h: number): { px: Uint8ClampedArray; x: number; y: number; w: number; h: number } | null => {
  const luz = new Float32Array(w * h), out = new Uint8ClampedArray(px.length);
  let suma = 0;
  for (let i = 0; i < w * h; i++) { const a = px[i * 4 + 3] / 255; luz[i] = 255 * (1 - a) + a * (0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2]); suma += luz[i]; }
  const papel = suma / (w * h), corte = papel * 0.78, lleno = papel * 0.5;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) {
    if (luz[i] >= corte) continue;
    out[i * 4] = 12; out[i * 4 + 1] = 35; out[i * 4 + 2] = 120; out[i * 4 + 3] = Math.min(255, 255 * (corte - luz[i]) / (corte - lleno));
    if (out[i * 4 + 3] < 60) continue;
    const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 - x0 < 8 ? null : { px: out, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
};
