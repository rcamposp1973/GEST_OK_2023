// Maestro de RUT: funciones puras (sin base de datos), usadas por el servicio, las alertas y las pruebas.
import type { Auxiliary, AuxiliaryRole, Employee, RCVDocument } from '../types';
import { formatearRut } from '../utils/rutFormato';

/** Sólo dígitos y K, en mayúscula: la forma de comparar RUT escritos de distinta manera. */
export const rutLimpio = (rut: any) => String(rut ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

/** RUT que el SII usa para "sin RUT" (extranjeros, consumidor final) y que no corresponden a una persona. */
export const RUT_GENERICOS = new Set(['666666666', '111111111', '555555555', '777777777', '888888888', '999999999']);

/** Dígito verificador (módulo 11). */
export function dvCorrecto(rut: any): boolean {
  const l = rutLimpio(rut);
  if (l.length < 2) return false;
  const cuerpo = l.slice(0, -1), dv = l.slice(-1);
  if (!/^\d+$/.test(cuerpo)) return false;
  let suma = 0, mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mult; mult = mult === 7 ? 2 : mult + 1; }
  const r = 11 - (suma % 11);
  return dv === (r === 11 ? '0' : r === 10 ? 'K' : String(r));
}

/** Rol resultante al aparecer el mismo RUT con otro rol. Cliente + proveedor = Ambos; los demás roles no se reemplazan. */
export function rolCombinado(actual: AuxiliaryRole | undefined, nuevo: AuxiliaryRole): AuxiliaryRole {
  if (!actual) return nuevo;
  if (actual === nuevo || actual === 'Ambos') return actual;
  const par = new Set([actual, nuevo]);
  if (par.has('Deudor') && par.has('Acreedor')) return 'Ambos';
  return actual;
}

// ─────────────────────────── Revisión del maestro (solo lectura) ───────────────────────────
export interface RevisionMaestro {
  fichas: number;
  duplicados: { rut: string; fichas: { id: string; name: string; role: string }[] }[];
  dvInvalidos: { id: string; rut: string; name: string }[];
  trabajadoresFuera: { rut: string; name: string; employeeId: string }[];
  contrapartesFuera: { rut: string; name: string; role: 'Deudor' | 'Acreedor' | 'Ambos'; documentos: number }[];
}

/** Compara el maestro con lo que usan las áreas: duplicados, RUT mal escritos, trabajadores y contrapartes del RCV sin ficha. */
export function revisarMaestro(auxiliares: Auxiliary[], empleados: Employee[], rcv: RCVDocument[], rutEmpresa: string): RevisionMaestro {
  const propia = rutLimpio(rutEmpresa);
  const porRut = new Map<string, Auxiliary[]>();
  for (const a of auxiliares) {
    const l = rutLimpio(a.rut);
    if (!l) continue;
    porRut.set(l, [...(porRut.get(l) || []), a]);
  }
  const duplicados = [...porRut.entries()].filter(([, v]) => v.length > 1)
    .map(([l, v]) => ({ rut: formatearRut(l), fichas: v.map(a => ({ id: a.id, name: a.name, role: String(a.role || '') })) }));
  const dvInvalidos = auxiliares.filter(a => rutLimpio(a.rut).length >= 7 && !RUT_GENERICOS.has(rutLimpio(a.rut)) && !dvCorrecto(a.rut))
    .map(a => ({ id: a.id, rut: String(a.rut), name: a.name }));
  const trabajadoresFuera = empleados.filter(e => rutLimpio(e.rut).length >= 7 && !porRut.has(rutLimpio(e.rut)))
    .map(e => ({ rut: formatearRut(e.rut), name: e.name, employeeId: e.id }));
  const faltan = new Map<string, { rut: string; name: string; role: 'Deudor' | 'Acreedor' | 'Ambos'; documentos: number }>();
  for (const d of rcv as any[]) {
    const esVenta = d.tipoRegistro === 'Venta';
    if (d.tipoRegistro !== 'Venta' && d.tipoRegistro !== 'Compra') continue;
    const rut = esVenta ? (d.rutReceptor || d.rutEmisor) : (d.rutEmisor || d.rutReceptor);
    const l = rutLimpio(rut);
    if (l.length < 7 || l === propia || RUT_GENERICOS.has(l) || porRut.has(l)) continue;
    const f = faltan.get(l);
    const rol = esVenta ? 'Deudor' : 'Acreedor';
    if (f) { f.documentos++; if (f.role !== rol) f.role = 'Ambos'; continue; }
    faltan.set(l, { rut: formatearRut(l), name: String((esVenta ? (d.razonSocialReceptor || d.razonSocialEmisor) : d.razonSocialEmisor) || '').trim(), role: rol, documentos: 1 });
  }
  return { fichas: auxiliares.length, duplicados, dvInvalidos, trabajadoresFuera, contrapartesFuera: [...faltan.values()].sort((a, b) => b.documentos - a.documentos) };
}

