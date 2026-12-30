/**
 * Quiénes firman los balances: representante legal y contador, cada uno con nombre y RUT.
 * El representante sale de la ficha de la empresa y el contador, del administrador del estudio. Lo que falte se pregunta en la
 * ventana de impresión y se recuerda en ese navegador. Nunca se usa el RUT de la empresa ni un correo como nombre.
 */
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Company } from '../types';
import { formatearRut } from './rutFormato';

export interface Firmante { nombre: string; rut: string }
const nombreLimpio = (x: any) => { const n = String(x || '').trim(); return n.includes('@') ? '' : n; };
const rutLimpio = (x: any) => String(formatearRut(String(x || '').trim()));

const leer = (clave: string): Firmante => {
  try { const c = JSON.parse(localStorage.getItem(clave) || 'null') || {}; return { nombre: nombreLimpio(c.nombre), rut: rutLimpio(c.rut) }; } catch { return { nombre: '', rut: '' }; }
};
const guardar = (clave: string, f: Firmante) => { try { localStorage.setItem(clave, JSON.stringify(f)); } catch { /* vale solo para esta impresión */ } };
const claveContador = (studyId?: string) => `gestok_contador_firma_${studyId || ''}`;
const claveRep = (c: Company) => `gestok_representante_firma_${c.studyId || ''}_${c.id}`;

/** Lo que dice la ficha de la empresa. Un RUT igual al de la empresa no es el del representante. */
export const representanteDeFicha = (c: Company): Firmante => {
  const propio = rutLimpio(c.rut);
  return {
    nombre: nombreLimpio(c.legalRepName) || nombreLimpio(c.dteConfig?.nombreRepresentante),
    rut: [c.legalRepRut, c.dteConfig?.rutRepresentante].map(rutLimpio).find(r => r && r !== propio) || '',
  };
};
/** La ficha manda; lo que no tenga se completa con lo respondido antes al imprimir. */
export const leerRepresentante = (c: Company): Firmante => {
  const f = representanteDeFicha(c), g = leer(claveRep(c));
  return { nombre: f.nombre || g.nombre, rut: f.rut || g.rut };
};
export const guardarRepresentante = (c: Company, f: Firmante) => guardar(claveRep(c), f);

export const leerContador = (studyId?: string): Firmante => leer(claveContador(studyId));
export const guardarContador = (studyId: string | undefined, f: Firmante) => guardar(claveContador(studyId), f);
export const proponerContador = async (studyId?: string): Promise<Firmante> => {
  const g = leerContador(studyId);
  if ((g.nombre && g.rut) || !studyId) return g;
  try {
    const e: any = (await getDoc(doc(db, 'studies', studyId))).data() || {};
    return { nombre: g.nombre || nombreLimpio(e.adminName), rut: g.rut || rutLimpio(e.adminRut) };
  } catch { return g; }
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

/** Líneas que van bajo la firma. */
export const lineasFirma = (f?: Firmante | null): string[] => {
  const n = nombreLimpio(f?.nombre), r = rutLimpio(f?.rut);
  return [...(n ? [n.toUpperCase()] : []), ...(r ? [`RUT: ${r}`] : [])];
};

/** Qué falta o está mal, para preguntarlo antes de generar el documento. */
export const revisarFirmantes = (representante: Firmante, contador: Firmante) => {
  const faltan: string[] = [], malos: string[] = [];
  ([['representante legal', representante], ['contador', contador]] as const).forEach(([quien, f]) => {
    if (!nombreLimpio(f.nombre)) faltan.push(`nombre del ${quien}`);
    if (!f.rut.trim()) faltan.push(`RUT del ${quien}`);
    else if (!rutValido(f.rut)) malos.push(`RUT del ${quien}`);
  });
  return { faltan, malos };
};

/** Tamaño de la firma en el PDF (mm): llena el espacio sobre la línea y la cruza un poco, como al firmar a mano. */
export const FIRMA_MM = { ancho: 62, alto: 32, cruce: 3 };
export const ALTO_SOBRE_LINEA = FIRMA_MM.alto - FIRMA_MM.cruce;
/** Dibuja la firma centrada en `x` con su línea en `y`. Va antes de los textos, para que el nombre quede siempre legible. */
export const dibujarFirma = (doc: { getImageProperties: (i: string) => any; addImage: (...a: any[]) => any }, imagen: string | undefined, x: number, y: number) => {
  if (!imagen) return;
  const p = doc.getImageProperties(imagen), k = Math.min(FIRMA_MM.ancho / p.width, FIRMA_MM.alto / p.height), w = p.width * k, h = p.height * k;
  doc.addImage(imagen, 'PNG', x - w / 2, y + FIRMA_MM.cruce - h, w, h);
};
/** Misma proporción en pantalla e impresión: px por mm según el ancho de la línea. */
export const estiloFirma = (pxPorMm: number) => ({ position: 'absolute' as const, left: '50%', transform: 'translateX(-50%)', bottom: -FIRMA_MM.cruce * pxPorMm, maxWidth: FIRMA_MM.ancho * pxPorMm, maxHeight: FIRMA_MM.alto * pxPorMm });
