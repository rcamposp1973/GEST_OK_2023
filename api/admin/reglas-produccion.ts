// Publica las reglas de seguridad del repositorio (firestore.rules) en la base de PRODUCCIÓN.
// Solo el súper administrador y solo desde el despliegue de producción. Antes de publicar muestra si las reglas vigentes
// son distintas, y guarda el nombre de las reglas anteriores para poder volver a ellas con un botón.
// Función independiente (sin imports relativos), igual que copiar-a-pruebas.
import type { IncomingMessage, ServerResponse } from 'http';
import fs from 'fs';
import path from 'path';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROYECTO = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0478013396';
const BASE_PRODUCCION = 'ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d';
const RELEASE = `projects/${PROYECTO}/releases/cloud.firestore/${BASE_PRODUCCION}`;
const API = 'https://firebaserules.googleapis.com/v1';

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
async function cabeceras() {
  const t = await (app.options.credential as any).getAccessToken();
  return { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' };
}
async function json(r: Response) { const j: any = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`); return j; }

/** Reglas vigentes en producción: nombre del conjunto y su texto. */
async function vigentes(h: Record<string, string>): Promise<{ ruleset: string | null; texto: string }> {
  const r = await fetch(`${API}/${RELEASE}`, { headers: h });
  if (r.status === 404) return { ruleset: null, texto: '' };
  const rel = await json(r);
  const rs = await json(await fetch(`${API}/${rel.rulesetName}`, { headers: h }));
  return { ruleset: rel.rulesetName, texto: rs?.source?.files?.[0]?.content || '' };
}
async function liberar(h: Record<string, string>, rulesetName: string) {
  const r = await fetch(`${API}/${RELEASE}`, { method: 'PATCH', headers: h, body: JSON.stringify({ release: { name: RELEASE, rulesetName } }) });
  if (r.status === 404) return json(await fetch(`${API}/projects/${PROYECTO}/releases`, { method: 'POST', headers: h, body: JSON.stringify({ name: RELEASE, rulesetName }) }));
  return json(r);
}
const normal = (s: string) => s.replace(/\r/g, '').trim();

export default async function handler(req: IncomingMessage & { method?: string; headers: any }, res: ServerResponse) {
  if (req.method !== 'POST') return responder(res, 405, { success: false, error: 'Método no permitido.' });
  if (process.env.VERCEL_ENV !== 'production' || process.env.FIREBASE_DATABASE_ID) return responder(res, 409, { success: false, error: 'Esto se hace solo desde Producción (app.pulsocontable.cl).' });
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let usuario: any;
  try { usuario = await getAuth(app).verifyIdToken(token); } catch { return responder(res, 401, { success: false, error: 'Sesión inválida o vencida.' }); }
  if (usuario.role !== 'SUPER_USER') return responder(res, 403, { success: false, error: 'Solo el súper administrador puede cambiar las reglas de seguridad.' });
  const b = await leerCuerpo(req);
  const db = getFirestore(app, BASE_PRODUCCION);
  const bitacora = db.collection('system_config').doc('reglasProduccion');
  try {
    const h = await cabeceras();
    const repo = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
    const actual = await vigentes(h);
    const previo = ((await bitacora.get()).data() as any) || {};
    if (b.accion === 'estado') {
      return responder(res, 200, { success: true, iguales: normal(actual.texto) === normal(repo), conBoveda: actual.texto.includes('sinClavesEnClaro'), anterior: previo.anterior || null, publicadoEn: previo.en || null });
    }
    if (b.accion === 'publicar') {
      if (normal(actual.texto) === normal(repo)) return responder(res, 200, { success: true, mensaje: 'Producción ya tiene estas reglas. No se cambió nada.' });
      const nuevo = await json(await fetch(`${API}/projects/${PROYECTO}/rulesets`, { method: 'POST', headers: h, body: JSON.stringify({ source: { files: [{ name: 'firestore.rules', content: repo }] } }) }));
      await liberar(h, nuevo.name);
      await bitacora.set({ anterior: actual.ruleset, vigente: nuevo.name, en: new Date().toISOString(), por: usuario.email || usuario.uid }, { merge: true });
      console.log(`[reglas-produccion] publicadas ${nuevo.name} (antes ${actual.ruleset}) por ${usuario.email || usuario.uid}`);
      return responder(res, 200, { success: true, mensaje: 'Reglas publicadas en Producción. Si algo deja de guardarse, usa "Volver a las anteriores".' });
    }
    if (b.accion === 'volver') {
      if (!previo.anterior) return responder(res, 409, { success: false, error: 'No hay reglas anteriores registradas.' });
      await liberar(h, previo.anterior);
      await bitacora.set({ anterior: null, vigente: previo.anterior, en: new Date().toISOString(), por: usuario.email || usuario.uid, restauradas: true }, { merge: true });
      console.log(`[reglas-produccion] vuelta a ${previo.anterior} por ${usuario.email || usuario.uid}`);
      return responder(res, 200, { success: true, mensaje: 'Producción volvió a las reglas anteriores.' });
    }
    return responder(res, 400, { success: false, error: 'Acción desconocida.' });
  } catch (e: any) {
    console.error('[reglas-produccion]', e?.message);
    return responder(res, 500, { success: false, error: e?.message || 'Error con las reglas.' });
  }
}
