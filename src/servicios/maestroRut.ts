// BASE COMÚN · Maestro de RUT.
// Clientes, proveedores, trabajadores y socios de la empresa viven en UN solo registro: la colección `auxiliaries`
// (el "Maestro de Auxiliares" que ya usan todas las áreas). Este servicio es la ÚNICA puerta para crear o completar
// una ficha: busca por RUT (sin importar cómo venga escrito), no duplica, guarda el RUT con formato 11.111.111-1,
// combina los roles (si era proveedor y ahora es cliente queda "Ambos") y nunca pisa datos que el usuario ya cargó.
// Las fichas nuevas usan como id "aux_" + el RUT limpio (igual que las cargas masivas), así no se duplica la misma ficha.
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { Auxiliary, AuxiliaryRole } from '../types';
import { formatearRut } from '../utils/rutFormato';
import { rutLimpio, dvCorrecto, rolCombinado } from './maestroRutPuro';
export { rutLimpio, RUT_GENERICOS, dvCorrecto, rolCombinado, revisarMaestro, type RevisionMaestro } from './maestroRutPuro';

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
  const [v, a, r] = await Promise.all([getDocs(collection(base, 'vouchers')), getDocs(collection(base, 'chartOfAccounts')), getDocs(collection(base, 'rcvDocuments'))]);
  return {
    vouchers: v.docs.map(d => ({ ...(d.data() as any), id: d.id })),
    accounts: a.docs.map(d => ({ ...(d.data() as any), id: d.id })),
    rcv: r.docs.map(d => ({ ...(d.data() as any), id: d.id })),
  };
}
