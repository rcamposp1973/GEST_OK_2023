/**
 * DJ 1943, art. 14 B) N° 1 (contabilidad simplificada, planillas o contratos) y N° 2 (renta presunta).
 * Estructura y validaciones: formato de registro y set de validaciones AT 2027. Instrucciones: AT 2026, las últimas publicadas.
 * La renta y los créditos se asignan según la participación; los retiros son históricos y van a quien los recibió.
 * Renta presunta (art. 34): 10 % del avalúo fiscal del predio agrícola o del valor corriente en plaza del vehículo. La minería se ingresa determinada.
 */
import type { Observacion } from './tipos';
import { cuerpoRut, estaLista, montoMalo, normalizarRut, porRut, repartir, rutValido } from './comun';
import { versionDe } from './versiones';

export const COL_1943 = ['C14', 'C15', 'C17', 'C19', 'C20', 'C21', 'C32', 'C33'] as const;
export type Col1943 = (typeof COL_1943)[number];
/** Columna del cuadro resumen de cada total. */
export const TOTAL_1943: Record<Col1943, string> = { C14: 'C23', C15: 'C24', C17: 'C26', C19: 'C27', C20: 'C28', C21: 'C29', C32: 'C34', C33: 'C35' };
export type ClaseActividad = 'AGRICOLA' | 'PASAJEROS' | 'CARGA' | 'MINERA';
/** valor: avalúo fiscal o valor en plaza; en minería, la renta ya determinada. */
export interface Actividad1943 { clase: ClaseActividad; detalle?: string; valor?: number }
export const rentaPresunta = (a: Actividad1943): number => (a.clase === 'MINERA' ? a.valor || 0 : Math.round((a.valor || 0) / 10));
/** Totales de la empresa. C15 vacío = se propone la renta presunta por la tasa. */
export interface Totales1943 { C15?: number; C19?: number; C20?: number; C21?: number; C32?: number; C33?: number }
export interface Datos1943 { presunta?: boolean; simplificada?: boolean; actividades?: Actividad1943[]; totales?: Totales1943 }
export interface Propietario1943 { rut: string; nombre?: string; porcentaje?: number }
export interface Fila1943 { rut: string; nombre: string; porcentaje: number; v: Record<Col1943, number>; certificado: number }
export interface Resultado1943 { at: number; filas: Fila1943[]; totales: Record<Col1943, number>; creditoPropuesto: number; observaciones: Observacion[]; persona: boolean; lista: boolean }

export function calcular1943(d: Datos1943, propietarios: Propietario1943[], retiros: { rut: string; monto: number }[], anio: number, rutDeclarante: string): Resultado1943 {
  const version = versionDe(anio + 1), obs: Observacion[] = [], tasa = version.tasas.IDPC_14B;
  const err = (codigo: string, mensaje: string, rut?: string) => obs.push({ nivel: 'ERROR', codigo, rut, mensaje });
  const pend = (codigo: string, mensaje: string, rut?: string) => obs.push({ nivel: 'PENDIENTE', codigo, rut, mensaje });
  const t = d.totales || {}, act = d.presunta ? d.actividades || [] : [];
  if (!d.presunta && !d.simplificada) pend('TIPO', 'Indica si la empresa tributa por renta presunta, por contabilidad simplificada o por ambas.');
  if (d.presunta && !act.length) pend('ACTIVIDAD', 'Agrega los predios, vehículos o la actividad minera de la renta presunta.');
  act.forEach((a, i) => { if (!a.valor) pend('ACTIVIDAD', `${a.detalle || `Actividad ${i + 1}`}: falta ${a.clase === 'AGRICOLA' ? 'el avalúo fiscal' : a.clase === 'MINERA' ? 'la renta presunta determinada' : 'el valor corriente en plaza'}.`); else if (montoMalo(a.valor)) err('ACTIVIDAD', `${a.detalle || `Actividad ${i + 1}`}: el monto debe ser un entero.`); });
  if (d.simplificada && t.C19 === undefined) pend('RENTA', 'Falta la renta de la contabilidad simplificada, planillas o contratos.');
  const C14 = act.reduce((a, x) => a + (montoMalo(x.valor || 0) ? 0 : rentaPresunta(x)), 0), creditoPropuesto = Math.round((C14 * tasa) / 100);
  const s = (x?: number) => (d.simplificada ? x || 0 : 0);
  const tot: Record<Col1943, number> = { C14, C15: d.presunta ? t.C15 ?? creditoPropuesto : 0, C17: 0, C19: s(t.C19), C20: s(t.C20), C21: s(t.C21), C32: s(t.C32), C33: s(t.C33) };
  if (COL_1943.some(k => montoMalo(tot[k]))) err('TOTALES', 'Los montos deben ser enteros y no negativos.');
  if (tot.C15 > creditoPropuesto) err('H2441', `El crédito de la renta presunta no puede superar el ${tasa} % de la renta (H2441).`);
  const creditos = tot.C20 + tot.C21 + tot.C32 + tot.C33;
  if (creditos > tot.C19) err('H2442', 'Los créditos no pueden ser mayores que la renta (H2442).');
  else if (creditos > Math.round((tot.C19 * tasa) / 100) + 1) obs.push({ nivel: 'AVISO', codigo: 'H2442', mensaje: `Los créditos superan el ${tasa} % de la renta. Solo puede ocurrir si incluyen créditos de participaciones en otras empresas (H2442).` });

  const m = new Map<string, Fila1943>();
  const nueva = (rut: string, nombre: string, porcentaje: number): Fila1943 => ({ rut, nombre, porcentaje, v: Object.fromEntries(COL_1943.map(c => [c, 0])) as Record<Col1943, number>, certificado: 0 });
  propietarios.forEach(p => {
    const rut = normalizarRut(p.rut), q = p.nombre || p.rut || 'Propietario sin RUT';
    if (!rut) { pend('PROPIETARIO', `${q}: falta el RUT.`); return; }
    if (m.has(rut)) { err('H2446', `${q}: está repetido. Cada propietario va una sola vez (H2446).`, rut); return; }
    if (p.porcentaje === undefined || !(p.porcentaje >= 0)) pend('PORCENTAJE', `${q}: falta su porcentaje de participación.`, rut);
    m.set(rut, nueva(rut, p.nombre || '', Number(p.porcentaje) || 0));
  });
  if (!propietarios.length) pend('PROPIETARIO', 'Faltan los propietarios y su participación.');
  const suma = [...m.values()].reduce((a, f) => a + f.porcentaje, 0);
  if (propietarios.length && Math.abs(suma - 100) > 0.0001) pend('SUMA', `Las participaciones suman ${String(Math.round(suma * 10000) / 10000).replace('.', ',')} % y deben sumar 100 %.`);
  let sinRut = 0;
  retiros.forEach(r => {
    const rut = normalizarRut(r.rut);
    if (!rut) { sinRut++; return; }
    if (montoMalo(r.monto)) { err('RETIRO', `Retiro de ${rut}: el monto debe ser un entero.`, rut); return; }
    if (!m.has(rut)) { pend('RETIRO_AJENO', `El RUT ${rut} tiene retiros y no está entre los propietarios.`, rut); m.set(rut, nueva(rut, '', 0)); }
    m.get(rut)!.v.C17 += r.monto;
  });
  if (sinRut) pend('SIN_RUT', `${sinRut} retiro(s) sin RUT del propietario. Indica a quién corresponden.`);
  const todas = [...m.values()].sort(porRut), pesos = todas.map(f => f.porcentaje);
  COL_1943.forEach(k => { if (k !== 'C17' && !montoMalo(tot[k])) repartir(tot[k], pesos).forEach((x, i) => { todas[i].v[k] = x; }); });
  const filas = todas.filter(f => COL_1943.some(c => f.v[c] > 0)); // H2438
  const decl = normalizarRut(rutDeclarante), persona = !!decl && cuerpoRut(decl) < 50000000;
  if (persona) err('PERSONA', 'Las personas naturales y los empresarios individuales no presentan la DJ 1943.');
  filas.forEach((f, i) => {
    f.certificado = i + 1;
    if (!rutValido(f.rut)) err('RUT', `El RUT ${f.rut} no es válido.`, f.rut);
    if (!persona && f.rut === decl) err('H2447', 'El propietario no puede ser la misma empresa que declara (H2447).', f.rut);
  });
  if (filas.length) obs.push({ nivel: 'AVISO', codigo: 'INSTRUCCIONES', mensaje: 'La estructura y las validaciones son las de 2027. El texto de las instrucciones se revisó en su versión 2026: compáralo cuando el SII muestre la de 2027.' });
  return { at: anio + 1, filas, totales: Object.fromEntries(COL_1943.map(c => [c, filas.reduce((a, f) => a + f.v[c], 0)])) as Record<Col1943, number>, creditoPropuesto, observaciones: obs, persona, lista: filas.length > 0 && estaLista(obs) };
}
export const columnas1943 = (f: Fila1943): (string | number)[] => [f.certificado, f.rut, ...COL_1943.map(c => f.v[c]), f.certificado];
