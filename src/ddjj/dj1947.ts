/**
 * DJ 1947, empresas transparentes (14 D N° 8), según instrucciones AT 2027.
 * La base imponible, el ingreso diferido, los créditos y los PPM se asignan según la participación de cada propietario.
 * Los retiros son informativos: lo que efectivamente recibió cada uno.
 */
import type { Observacion } from './tipos';
import { cuerpoRut, estaLista, montoMalo, normalizarRut, porRut, repartir, rutValido } from './comun';
import { versionDe } from './versiones';

/** Totales de la empresa que se reparten. */
export const COL_1947 = ['C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C11', 'C12', 'C13', 'C14'] as const;
export type Col1947 = (typeof COL_1947)[number];
export type Totales1947 = Record<Exclude<Col1947, 'C5'>, number>;
export const TOTALES_1947_VACIOS: Totales1947 = { C3: 0, C4: 0, C6: 0, C7: 0, C8: 0, C9: 0, C11: 0, C12: 0, C13: 0, C14: 0 };
export interface Propietario1947 { rut: string; nombre?: string; porcentaje?: number }
export interface Retiro1947 { rut: string; monto: number; origen?: string }
export interface Fila1947 { rut: string; nombre: string; porcentaje: number; v: Record<Col1947, number>; certificado: number }
export interface Resultado1947 { at: number; filas: Fila1947[]; totales: Record<Col1947, number>; observaciones: Observacion[]; corresponde: boolean; lista: boolean }

export function calcular1947(propietarios: Propietario1947[], t: Totales1947 | undefined, retiros: Retiro1947[], anio: number, rutDeclarante: string): Resultado1947 {
  const version = versionDe(anio + 1), obs: Observacion[] = [];
  const err = (codigo: string, mensaje: string, rut?: string) => obs.push({ nivel: 'ERROR', codigo, rut, mensaje });
  const pend = (codigo: string, mensaje: string) => obs.push({ nivel: 'PENDIENTE', codigo, mensaje });
  const tot = t || TOTALES_1947_VACIOS, claves = Object.keys(TOTALES_1947_VACIOS) as Exclude<Col1947, 'C5'>[];
  if (!t) pend('TOTALES', 'Faltan la base imponible, los créditos y los PPM de la empresa.');
  if (claves.some(k => montoMalo(tot[k]))) err('TOTALES', 'Los montos de la empresa deben ser enteros y no negativos.');
  if (tot.C4 > tot.C3) err('DIFERIDO', 'El ingreso diferido no puede ser mayor que la base imponible que lo contiene.');
  if (tot.C13 > 0) obs.push({ nivel: 'AVISO', codigo: 'H3285', mensaje: 'El crédito del artículo 33 bis no puede superar la base imponible por la tasa de Primera Categoría (H3285). Revísalo.' });
  const porRutP = new Map<string, Fila1947>();
  const nueva = (rut: string, nombre: string, porcentaje: number): Fila1947 => ({ rut, nombre, porcentaje, v: Object.fromEntries(COL_1947.map(c => [c, 0])) as Record<Col1947, number>, certificado: 0 });
  propietarios.forEach(p => {
    const rut = normalizarRut(p.rut), q = p.nombre || p.rut || 'Propietario sin RUT';
    if (!rut) { pend('PROPIETARIO', `${q}: falta el RUT.`); return; }
    if (porRutP.has(rut)) { err('REPETIDO', `${q}: está repetido. Déjalo una vez con su participación total.`, rut); return; }
    if (!(Number(p.porcentaje) >= 0) || p.porcentaje === undefined) pend('PORCENTAJE', `${q}: falta su porcentaje de participación.`);
    porRutP.set(rut, nueva(rut, p.nombre || '', Number(p.porcentaje) || 0));
  });
  if (!propietarios.length) pend('PROPIETARIO', 'Faltan los propietarios y su participación.');
  const suma = [...porRutP.values()].reduce((a, f) => a + f.porcentaje, 0);
  if (propietarios.length && Math.abs(suma - 100) > 0.0001) pend('SUMA', `Las participaciones suman ${String(Math.round(suma * 10000) / 10000).replace('.', ',')} % y deben sumar 100 %.`);
  let sinRut = 0;
  retiros.forEach(r => {
    const rut = normalizarRut(r.rut);
    if (!rut) { sinRut++; return; }
    if (!porRutP.has(rut)) { obs.push({ nivel: 'PENDIENTE', codigo: 'RETIRO_AJENO', rut, mensaje: `El RUT ${rut} tiene retiros y no está entre los propietarios.` }); porRutP.set(rut, nueva(rut, '', 0)); }
    porRutP.get(rut)!.v.C5 += r.monto;
  });
  if (sinRut) pend('SIN_RUT', `${sinRut} retiro(s) sin RUT del propietario. Indica a quién corresponden.`);
  const todas = [...porRutP.values()].sort(porRut), pesos = todas.map(f => f.porcentaje);
  claves.forEach(k => { if (!montoMalo(tot[k])) repartir(tot[k], pesos).forEach((x, i) => { todas[i].v[k] = x; }); });
  const filas = todas.filter(f => COL_1947.some(c => f.v[c] > 0)); // H2787
  const decl = normalizarRut(rutDeclarante);
  filas.forEach((f, i) => {
    f.certificado = i + 1;
    if (!rutValido(f.rut)) err('H2786', `El RUT ${f.rut} no es válido (H2786).`, f.rut);
    else if (cuerpoRut(f.rut) >= 59999999) err('H2991', `${f.nombre || f.rut}: el titular debe tener un RUT menor a 59.999.999 (H2991).`, f.rut);
    if (decl && cuerpoRut(decl) < 50000000 && f.rut !== decl) err('H2992', `${f.nombre || f.rut}: en un empresario individual, el titular es el mismo declarante (H2992).`, f.rut);
  });
  const corresponde = COL_1947.some(c => filas.some(f => f.v[c] > 0)) || sinRut > 0;
  return { at: anio + 1, filas, totales: Object.fromEntries(COL_1947.map(c => [c, filas.reduce((a, f) => a + f.v[c], 0)])) as Record<Col1947, number>, observaciones: obs, corresponde, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}
export const columnas1947 = (f: Fila1947): (string | number)[] => [f.certificado, f.rut, ...COL_1947.map(c => f.v[c]), f.certificado];
