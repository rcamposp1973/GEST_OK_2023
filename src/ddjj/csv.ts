/**
 * CSV para el Importador de Datos del SII (no requiere certificación de casa de software).
 * Fuente: manual del importador, alerce.sii.cl/dior/dej/html/manual/DJ_Manual/01.html (revisado el 01/01/2027).
 *  - Separador ";", sin encabezados ni totales, sin separador de miles; RUT y DV en columnas separadas; fechas DDMMAAAA.
 *  - Celdas en blanco con cero, excepto los meses del año.
 *  - Formato múltiple: primero el tipo de sección y todas las columnas; las de otras secciones quedan vacías.
 * El manual publicado todavía es el del año anterior. Solo se habilitan las DJ cuyas columnas coinciden, campo a campo y largo a largo,
 * con el formato de registro AT 2027: 1835, 1909, 1947 y 1948. La 1887 y la 1879 cambiaron (ya no llevan el préstamo del 3 %) y esperan el manual 2027.
 * La 1943 también espera: el manual pide secciones B y C que el formato 2027 ya no tiene.
 */
import type { Fila1835, Resultado1835 } from './dj1835';
import type { Fila1948, Resultado1948 } from './dj1948';
import { COL_1909, type Resultado1909 } from './dj1909';
import { COL_1947, type Resultado1947 } from './dj1947';
import { normalizarRut } from './comun';
import { limpio } from './archivo';
import type { TipoDj } from './versiones';

const CSV_HABILITADO: Record<number, TipoDj[]> = { 2027: ['1835', '1909', '1947', '1948'] };
export const csvHabilitado = (at: number, dj: TipoDj): boolean => !!CSV_HABILITADO[at]?.includes(dj);
type Celda = string | number;
const rut = (x?: string): Celda[] => { const r = normalizarRut(x || ''); return r ? r.split('-') : [0, 0]; };
const armar = (dj: TipoDj, at: number, lista: boolean, filas: Celda[][], largo: number) => {
  if (!csvHabilitado(at, dj)) throw new Error(`El SII todavía no publica el formato CSV ${at} de la DJ ${dj}.`);
  if (!lista) throw new Error('La declaración todavía tiene errores o datos pendientes.');
  if (filas.some(f => f.length !== largo)) throw new Error('El archivo no tiene la cantidad de columnas del formato.');
  return { nombre: `F${dj}_AT${at}.csv`, contenido: filas.map(f => f.join(';')).join('\r\n') + '\r\n' };
};
const fila1835 = (f: Fila1835): Celda[] => [f.manzana || 0, f.predio || 0, f.comuna || 0, limpio(f.comunaNombre).slice(0, 15).trim(), ...rut(f.arrendador), ...rut(f.arrendatario), f.monto, ...f.letras, f.amoblado || 0, f.destino || 0, f.dfl2 ? 'X' : 0, f.naturaleza || 0];
export const csv1835 = (r: Resultado1835) => armar('1835', r.at, r.lista, r.filas.map(fila1835), 25);
/** Sección B (tipo 1): 35 columnas; la sección C (retiros en exceso) no se informa y deja sus 3 columnas vacías. */
const fila1948 = (f: Fila1948): Celda[] => [1, f.fecha ? f.fecha.split('-').reverse().join('') : 0, ...rut(f.rut), f.calidad || 0, f.acciones, ...Array.from({ length: 28 }, (_, i) => f.v[`C${5 + i}`] || 0), f.certificado, '', '', ''];
export const csv1948 = (r: Resultado1948) => armar('1948', r.at, r.lista, r.filas.map(fila1948), 38);
/** El manual pone primero el RUT del beneficiario y después el del fondo de inversión, que una empresa no usa. */
export const csv1909 = (r: Resultado1909) => armar('1909', r.at, r.lista, r.filas.map(f => [...rut(f.rut), 0, 0, f.tipo, ...COL_1909.map(c => f.v[c]), 0, f.certificado]), 12);
export const csv1947 = (r: Resultado1947) => armar('1947', r.at, r.lista, r.filas.map(f => [...rut(f.rut), ...COL_1947.map(c => f.v[c]), f.certificado]), 14);
