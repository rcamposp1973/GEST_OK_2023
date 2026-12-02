// BASE COMÚN · Maestro de RUT.
// Clientes, proveedores, trabajadores y socios de la empresa viven en UN solo registro: la colección `auxiliaries`
// (el "Maestro de Auxiliares" que ya usan todas las áreas). Este servicio es la ÚNICA puerta para crear o completar
// una ficha: busca por RUT (sin importar cómo venga escrito), no duplica, guarda el RUT con formato 11.111.111-1,
// combina los roles (si era proveedor y ahora es cliente queda "Ambos") y nunca pisa datos que el usuario ya cargó.
// Las fichas nuevas usan como id "aux_" + el RUT limpio (igual que las cargas masivas), así no se duplica la misma ficha.
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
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

export interface ContextoMaestro { studyId: string; companyId: string }
export interface FichaAsegurada { id: string; creada: boolean; ficha: Auxiliary }

/**
 * Busca el RUT en el maestro; si no está, crea la ficha. Si está, sólo combina el rol y completa el nombre si estaba vacío.
 * `conocidas` (opcional) es la lista que la pantalla ya tiene cargada: evita releer el maestro en cargas masivas.
 * Un RUT con dígito verificador incorrecto igual se registra (viene así del documento), pero queda marcado para revisión.
 */
export async function asegurarEnMaestro(
  ctx: ContextoMaestro,
  datos: Partial<Omit<Auxiliary, 'id'>> & { rut: string; name: string; role: AuxiliaryRole },
  conocidas?: Auxiliary[],
): Promise<FichaAsegurada> {
  const limpio = rutLimpio(datos.rut);
  if (limpio.length < 7) throw new Error(`El RUT "${datos.rut}" está incompleto: no se agregó al maestro.`);
  const companyRef = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId);
  const formateado = formatearRut(datos.rut);
  const ahora = new Date().toISOString();
  const usuario = auth.currentUser?.uid || 'sistema';

  // 1. Ya existe (en lo cargado, con su id determinista o con el RUT escrito con formato)
  let existente: Auxiliary | undefined = conocidas?.find(a => rutLimpio(a.rut) === limpio);
  if (!existente) {
    for (const id of new Set([`aux_${limpio}`, `aux_${limpio.toLowerCase()}`])) {
      const porId = await getDoc(doc(companyRef, 'auxiliaries', id));
      if (porId.exists()) { existente = { ...(porId.data() as any), id: porId.id }; break; }
    }
  }
  if (!existente) {
    const q = await getDocs(query(collection(companyRef, 'auxiliaries'), where('rut', '==', formateado)));
    if (!q.empty) existente = { ...(q.docs[0].data() as any), id: q.docs[0].id };
  }
  if (existente) {
    const cambios: Record<string, any> = {};
    const rol = rolCombinado(existente.role, datos.role);
    if (rol !== existente.role) cambios.role = rol;
    if (!String(existente.name || '').trim() && String(datos.name || '').trim()) cambios.name = datos.name.trim();
    if (Object.keys(cambios).length) {
      await setDoc(doc(companyRef, 'auxiliaries', existente.id), { ...cambios, lastModifiedBy: usuario, lastModifiedAt: ahora }, { merge: true });
      Object.assign(existente, cambios);
    }
    return { id: existente.id, creada: false, ficha: existente };
  }

  // 2. Ficha nueva
  const id = `aux_${limpio}`; // mismo id que usan las cargas masivas de auxiliares
  const ficha: Omit<Auxiliary, 'id'> & Record<string, any> = {
    defaultDebtorAccountIds: [], defaultCreditorAccountIds: [], estado: 'Activo',
    ...Object.fromEntries(Object.entries(datos).filter(([, v]) => v !== undefined)),
    rut: formateado, name: String(datos.name || '').trim() || formateado, role: datos.role,
    createdBy: datos.createdBy || usuario, createdByUserEmail: datos.createdByUserEmail || auth.currentUser?.email || '',
    createdAt: datos.createdAt || ahora, lastModifiedBy: usuario, lastModifiedAt: ahora,
    ...(dvCorrecto(limpio) ? {} : { rutDvInvalido: true }),
  };
  await setDoc(doc(companyRef, 'auxiliaries', id), ficha);
  const creada = { ...ficha, id } as Auxiliary;
  conocidas?.push(creada);
  return { id, creada: true, ficha: creada };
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

/** Marca (o desmarca, con null) una ficha del maestro como parte relacionada. */
export async function marcarRelacionada(ctx: ContextoMaestro, auxiliarId: string, relacion: Auxiliary['relacionada']): Promise<void> {
  const ref = doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId, 'auxiliaries', auxiliarId);
  await setDoc(ref, { relacionada: relacion || null, lastModifiedBy: auth.currentUser?.uid || 'sistema', lastModifiedAt: new Date().toISOString() }, { merge: true });
}

/** Empresas del mismo estudio (para enlazar una relacionada con su propia contabilidad en Gest_OK). */
export async function empresasDelEstudio(studyId: string): Promise<{ id: string; name: string; rut: string }[]> {
  const sn = await getDocs(collection(db, 'studies', studyId, 'companies'));
  return sn.docs.map(d => ({ id: d.id, name: String((d.data() as any).name || (d.data() as any).razonSocial || ''), rut: String((d.data() as any).rut || '') }));
}

/** Comprobantes y plan de cuentas de otra empresa del estudio (sólo lectura), para cuadrar saldos con ella. */
export async function contabilidadDeOtraEmpresa(studyId: string, companyId: string) {
  const base = doc(db, 'studies', studyId, 'companies', companyId);
  const [v, a] = await Promise.all([getDocs(collection(base, 'vouchers')), getDocs(collection(base, 'chartOfAccounts'))]);
  return {
    vouchers: v.docs.map(d => ({ ...(d.data() as any), id: d.id })),
    accounts: a.docs.map(d => ({ ...(d.data() as any), id: d.id })),
  };
}
