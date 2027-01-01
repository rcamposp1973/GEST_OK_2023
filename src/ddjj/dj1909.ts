/**
 * DJ 1909, desembolsos del art. 21 inciso 3° que benefician a propietarios (14 A y 14 D N° 3), según instrucciones AT 2027.
 * Beneficio mínimo por uso de bienes: 20 % del valor tributario en automóviles, 11 % del avalúo fiscal en bienes raíces y 10 % en otros bienes,
 * o la depreciación anual si es mayor (automóviles y otros), en proporción a los meses de uso y menos lo pagado por el beneficiario.
 * Las instrucciones no piden actualizar los montos: se informan tal como se ingresan.
 */
import type { Observacion } from './tipos';
import { estaLista, montoMalo, normalizarRut, porRut, rutValido } from './comun';
import { versionDe } from './versiones';

export type TipoBeneficiario = 'PN' | 'PE' | 'JE' | 'EI' | 'ER' | 'OT';
export const TIPOS_BENEFICIARIO: Record<TipoBeneficiario, string> = { PN: 'Persona natural nacional', PE: 'Persona natural extranjera', JE: 'Persona jurídica extranjera', EI: 'Empresario individual', ER: 'EIRL', OT: 'Otro' };
export interface Beneficiario1909 { rut: string; nombre?: string; tipo?: TipoBeneficiario }
export type ClaseUso = 'AUTO' | 'RAIZ' | 'OTRO' | 'GARANTIA';
export interface Uso1909 { rut: string; clase: ClaseUso; detalle?: string; /** Valor tributario, avalúo fiscal o monto de la garantía */ valor?: number; depreciacion?: number; meses?: number; pagado?: number }
export interface Partida1909 { rut: string; monto: number; origen?: string }
export const COL_1909 = ['C4', 'C5', 'C6', 'C7', 'C8'] as const;
const COLUMNA: Record<ClaseUso, 'C5' | 'C6' | 'C7' | 'C8'> = { AUTO: 'C5', RAIZ: 'C6', OTRO: 'C7', GARANTIA: 'C8' };
const TASA = { AUTO: 20, RAIZ: 11, OTRO: 10 };
export interface Fila1909 { rut: string; nombre: string; tipo: TipoBeneficiario | ''; v: Record<string, number>; certificado: number }
export interface Resultado1909 { at: number; filas: Fila1909[]; totales: Record<string, number>; observaciones: Observacion[]; lista: boolean }

export const beneficioDeUso = (u: Uso1909): number => {
  if (u.clase === 'GARANTIA') return u.valor || 0;
  const minimo = Math.max(((u.valor || 0) * TASA[u.clase]) / 100, u.clase === 'RAIZ' ? 0 : u.depreciacion || 0);
  return Math.max(0, Math.round((minimo * (u.meses || 0)) / 12) - (u.pagado || 0));
};

export function calcular1909(partidas: Partida1909[], usos: Uso1909[], beneficiarios: Beneficiario1909[], anio: number, sinMasBeneficios?: boolean): Resultado1909 {
  const version = versionDe(anio + 1), obs: Observacion[] = [], m = new Map<string, Fila1909>();
  const err = (codigo: string, mensaje: string, rut?: string) => obs.push({ nivel: 'ERROR', codigo, rut, mensaje });
  const pend = (codigo: string, mensaje: string, rut?: string) => obs.push({ nivel: 'PENDIENTE', codigo, rut, mensaje });
  const ficha = new Map(beneficiarios.map(b => [normalizarRut(b.rut), b]));
  const fila = (rut: string) => {
    if (!m.has(rut)) m.set(rut, { rut, nombre: ficha.get(rut)?.nombre || '', tipo: ficha.get(rut)?.tipo || '', v: Object.fromEntries(COL_1909.map(c => [c, 0])), certificado: 0 });
    return m.get(rut)!;
  };
  let sin = 0;
  partidas.forEach(p => {
    if (montoMalo(p.monto) || !p.monto) { err('MONTO', `${p.origen || 'Partida'}: el monto debe ser un entero mayor que cero.`); return; }
    const rut = normalizarRut(p.rut);
    if (rut) fila(rut).v.C4 += p.monto; else sin++;
  });
  if (sin) pend('SIN_BENEFICIARIO', `${sin} gasto(s) sin revisar: indica a qué propietario beneficiaron o que no beneficiaron a ninguno.`);
  usos.forEach((u, i) => {
    const q = u.detalle || `Beneficio ${i + 1}`, rut = normalizarRut(u.rut);
    if (!rut) { pend('USO_SIN_RUT', `${q}: falta el propietario beneficiado.`); return; }
    if (!u.valor) { pend('USO_VALOR', `${q}: falta ${u.clase === 'RAIZ' ? 'el avalúo fiscal' : u.clase === 'GARANTIA' ? 'el monto de la garantía' : 'el valor tributario del bien'}.`); return; }
    if ([u.valor, u.depreciacion || 0, u.pagado || 0].some(montoMalo)) { err('USO_MONTO', `${q}: los montos deben ser enteros y no negativos.`); return; }
    if (u.clase !== 'GARANTIA' && !(Number.isInteger(u.meses) && u.meses! >= 1 && u.meses! <= 12)) { pend('USO_MESES', `${q}: indica los meses de uso, de 1 a 12.`); return; }
    fila(rut).v[COLUMNA[u.clase]] += beneficioDeUso(u);
  });
  const filas = [...m.values()].filter(f => COL_1909.some(c => f.v[c] > 0)).sort(porRut);
  filas.forEach((f, i) => {
    f.certificado = i + 1;
    if (!rutValido(f.rut)) err('RUT', `El RUT ${f.rut} no es válido.`, f.rut);
    if (!f.tipo) pend('H1699', `${f.nombre || f.rut}: falta el tipo de contribuyente (H1699).`, f.rut);
  });
  if (filas.length && !sinMasBeneficios) pend('OTROS_BENEFICIOS', 'Falta confirmar que no hay otros bienes de la empresa usados por propietarios ni garantías ejecutadas por sus deudas.');
  return { at: anio + 1, filas, totales: Object.fromEntries(COL_1909.map(c => [c, filas.reduce((a, f) => a + f.v[c], 0)])), observaciones: obs, lista: filas.length > 0 && version.instruccionesRevisadas && estaLista(obs) };
}
/** Valores en el orden del formulario. C16 y C17 son solo para administradoras de fondos. */
export const columnas1909 = (f: Fila1909): (string | number)[] => ['', f.rut, f.tipo, ...COL_1909.map(c => f.v[c]), 0, f.certificado];
