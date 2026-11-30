// Copia empresas desde la base de PRODUCCIÓN hacia la base de PRUEBAS (sólo lectura en producción).
// Función independiente (sin imports relativos). Nunca corre en el despliegue de producción y nunca escribe en la base de producción:
// la base de origen sólo se lee; todas las escrituras van a la base de destino, que debe ser distinta.
import type { IncomingMessage, ServerResponse } from 'http';
import fs from 'fs';
import path from 'path';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, Firestore, FieldPath } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

const PROYECTO = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0478013396';
const BASE_PRODUCCION = 'ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d';
const BASE_DESTINO = (process.env.COPIA_DESTINO_DB || process.env.FIREBASE_DATABASE_ID || '').trim();
const COLECCIONES_GLOBALES = ['previsionalIndicators', 'globalExchangeRates', 'exchangeRates', 'plans', 'superUsers', 'users'];
const PAGINA = 200;
const PRESUPUESTO_MS = 35_000;

function initAdmin() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) { try { return initializeApp({ projectId: PROYECTO, credential: cert(JSON.parse(raw)) }); } catch (e) { console.error('FIREBASE_SERVICE_ACCOUNT inválida:', (e as Error).message); } }
  return initializeApp({ projectId: PROYECTO });
}
const app = initAdmin();

function responder(res: ServerResponse, status: number, cuerpo: any) {
  res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(cuerpo));
}
async function leerCuerpo(req: IncomingMessage): Promise<any> {
  const partes: Buffer[] = []; for await (const p of req) partes.push(p as Buffer);
  try { return JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'); } catch { return {}; }
}

/** Seguro: sólo fuera de producción, con una base de destino configurada y distinta de la de producción. */
export function destinoValido(destino: string, entorno: string | undefined): string | null {
  if (entorno === 'production') return 'La copia a pruebas no corre en el despliegue de producción.';
  if (!destino) return 'Aún no está configurada la base de pruebas (COPIA_DESTINO_DB).';
  if (destino === BASE_PRODUCCION || destino === '(default)') return 'La base de destino no puede ser la de producción.';
  return null;
}

type Tarea = { tipo: 'doc'; ruta: string } | { tipo: 'col'; ruta: string; despues?: string };

async function tokenAcceso(): Promise<string> {
  const t = await (app.options.credential as any).getAccessToken();
  return t.access_token;
}

export default async function handler(req: IncomingMessage & { method?: string; headers: any }, res: ServerResponse) {
  if (req.method !== 'POST') return responder(res, 405, { success: false, error: 'Método no permitido.' });
  const problema = destinoValido(BASE_DESTINO, process.env.VERCEL_ENV);
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let usuario: any;
  try { usuario = await getAuth(app).verifyIdToken(token); } catch { return responder(res, 401, { success: false, error: 'Sesión inválida o vencida.' }); }
  if (usuario.role !== 'SUPER_USER') return responder(res, 403, { success: false, error: 'Sólo el súper administrador puede copiar datos a pruebas.' });
  const b = await leerCuerpo(req);
  if (b.accion === 'estado') return responder(res, 200, { success: true, listo: !problema, problema, destino: BASE_DESTINO || null });
  if (problema) return responder(res, 409, { success: false, error: problema });

  const origen: Firestore = getFirestore(app, BASE_PRODUCCION);
  const destino: Firestore = getFirestore(app, BASE_DESTINO);

  try {
    if (b.accion === 'listar') {
      const estudios = await origen.collection('studies').get();
      const lista = await Promise.all(estudios.docs.map(async e => {
        const cs = await e.ref.collection('companies').get();
        return { id: e.id, nombre: (e.data() as any).name || e.id, empresas: cs.docs.map(c => ({ id: c.id, nombre: (c.data() as any).name || c.id, rut: (c.data() as any).rut || '' })) };
      }));
      return responder(res, 200, { success: true, estudios: lista });
    }

    if (b.accion === 'copiar') {
      let cola: Tarea[] = Array.isArray(b.cola) ? b.cola : [];
      if (!cola.length) {
        // Primera llamada: arma la lista de lo que hay que copiar
        const studyId = String(b.studyId || ''); const empresas: string[] = (Array.isArray(b.companyIds) ? b.companyIds : []).map(String);
        if (!studyId || !empresas.length) return responder(res, 400, { success: false, error: 'Elige un estudio y al menos una empresa.' });
        if (b.globales !== false) for (const g of COLECCIONES_GLOBALES) cola.push({ tipo: 'col', ruta: g });
        cola.push({ tipo: 'doc', ruta: `studies/${studyId}` });
        for (const sc of await origen.doc(`studies/${studyId}`).listCollections()) if (sc.id !== 'companies') cola.push({ tipo: 'col', ruta: sc.path });
        for (const c of empresas) {
          cola.push({ tipo: 'doc', ruta: `studies/${studyId}/companies/${c}` });
          cola.push({ tipo: 'doc', ruta: `companySecrets/${c}` });
          for (const sc of await origen.doc(`studies/${studyId}/companies/${c}`).listCollections()) cola.push({ tipo: 'col', ruta: sc.path });
        }
      }
      const inicio = Date.now(); let copiados = 0;
      console.log(`[copiar-a-pruebas] tanda: ${cola.length} tareas pendientes`);
      while (cola.length && Date.now() - inicio < PRESUPUESTO_MS) {
        const t = cola[0];
        console.log(`[copiar-a-pruebas] +${Date.now() - inicio}ms ${t.tipo} ${t.ruta}${(t as any).despues ? ' desde ' + (t as any).despues : ''}`);
        if (t.tipo === 'doc') {
          const d = await origen.doc(t.ruta).get();
          if (d.exists) { await destino.doc(t.ruta).set(d.data()!); copiados++; }
          cola.shift(); continue;
        }
        let q = origen.collection(t.ruta).orderBy(FieldPath.documentId()).limit(PAGINA);
        if (t.despues) q = q.startAfter(t.despues);
        const pag = await q.get();
        if (pag.empty) { cola.shift(); continue; }
        // BulkWriter respeta los límites de tamaño (los XML de DTE pueden ser grandes)
        const escritor = destino.bulkWriter();
        let fallas = 0;
        escritor.onWriteError(err => { fallas++; if (fallas <= 3) console.error(`[copiar-a-pruebas] no se pudo escribir ${err.documentRef.path}: ${err.message}`); return false; });
        for (const d of pag.docs) escritor.set(destino.doc(d.ref.path), d.data()).catch(() => {});
        await escritor.close();
        console.log(`[copiar-a-pruebas] +${Date.now() - inicio}ms escritos ${pag.size - fallas} de ${pag.size} en ${t.ruta}`);
        if (fallas) throw new Error(`No se pudieron escribir ${fallas} documento(s) en ${t.ruta}.`);
        copiados += pag.size;
        // Subcolecciones bajo documentos del nivel del estudio (las de cada empresa ya se listaron al inicio)
        if (t.ruta.split('/').length === 3) for (const d of pag.docs) for (const sc of await d.ref.listCollections()) cola.push({ tipo: 'col', ruta: sc.path });
        if (pag.size < PAGINA) cola.shift(); else cola[0] = { ...t, despues: pag.docs[pag.size - 1].id };
      }
      return responder(res, 200, { success: true, copiados, cola, terminado: cola.length === 0 });
    }

    if (b.accion === 'reglas_e_indices') {
      // Publica en la base de pruebas las reglas del repositorio y copia los índices compuestos de producción
      const tok = await tokenAcceso(); const auth = { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
      const informe: string[] = [];
      try {
        const reglas = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
        const rs = await fetch(`https://firebaserules.googleapis.com/v1/projects/${PROYECTO}/rulesets`, { method: 'POST', headers: auth, body: JSON.stringify({ source: { files: [{ name: 'firestore.rules', content: reglas }] } }) });
        const rsj: any = await rs.json();
        if (!rs.ok) throw new Error(rsj?.error?.message || `HTTP ${rs.status}`);
        const nombre = `projects/${PROYECTO}/releases/cloud.firestore/${BASE_DESTINO}`;
        let rl = await fetch(`https://firebaserules.googleapis.com/v1/${nombre}`, { method: 'PATCH', headers: auth, body: JSON.stringify({ release: { name: nombre, rulesetName: rsj.name } }) });
        if (rl.status === 404) rl = await fetch(`https://firebaserules.googleapis.com/v1/projects/${PROYECTO}/releases`, { method: 'POST', headers: auth, body: JSON.stringify({ name: nombre, rulesetName: rsj.name }) });
        if (!rl.ok) throw new Error(((await rl.json()) as any)?.error?.message || `HTTP ${rl.status}`);
        informe.push('Reglas publicadas en la base de pruebas.');
      } catch (e: any) { informe.push(`No se pudieron publicar las reglas: ${e?.message || e}`); }
      try {
        const li = await fetch(`https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/${BASE_PRODUCCION}/collectionGroups/-/indexes`, { headers: auth });
        const lij: any = await li.json();
        if (!li.ok) throw new Error(lij?.error?.message || `HTTP ${li.status}`);
        let creados = 0, existentes = 0;
        for (const ix of lij.indexes || []) {
          const grupo = String(ix.name).split('/collectionGroups/')[1].split('/')[0];
          const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROYECTO}/databases/${BASE_DESTINO}/collectionGroups/${grupo}/indexes`, { method: 'POST', headers: auth, body: JSON.stringify({ queryScope: ix.queryScope, fields: ix.fields }) });
          if (r.ok) creados++; else if (r.status === 409) existentes++; else informe.push(`Índice de ${grupo}: ${((await r.json()) as any)?.error?.message || r.status}`);
        }
        informe.push(`Índices compuestos: ${(lij.indexes || []).length} en producción, ${creados} creados en pruebas, ${existentes} ya existían.`);
      } catch (e: any) { informe.push(`No se pudieron copiar los índices: ${e?.message || e}`); }
      return responder(res, 200, { success: true, informe });
    }

    return responder(res, 400, { success: false, error: 'Acción desconocida.' });
  } catch (e: any) {
    console.error('[copiar-a-pruebas]', e?.message);
    return responder(res, 500, { success: false, error: e?.message || 'Error al copiar.' });
  }
}
