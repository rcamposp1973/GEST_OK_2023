// Sugiere el CONCEPTO de la glosa de un auxiliar (ej.: "ARTS DE ASEO") con IA (Claude, modelo económico).
// Solo propone: el contador acepta o corrige. Sin clave ANTHROPIC_API_KEY responde { sinIA: true } y la pantalla usa
// su propia sugerencia (detalle de los XML o nombre de la cuenta). Por ahora solo para el Súper Admin y el estudio
// maestro (escenario 3: la IA se usa en el estudio que enseña). No se envían montos, folios ni RUT: solo el nombre del
// auxiliar, la descripción de lo comprado/vendido y el nombre de la cuenta.
// Función independiente (sin imports relativos).
import type { IncomingMessage, ServerResponse } from 'http';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROYECTO = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0478013396';
const BASE = process.env.FIREBASE_DATABASE_ID || 'ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d';
const MODELO = process.env.IA_MODELO_GLOSA || 'claude-haiku-5-5';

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
const corto = (t: unknown, n: number) => String(t ?? '').replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, '').replace(/\$?\s?\d[\d.,]{3,}/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

export default async function handler(req: IncomingMessage & { method?: string; headers: any }, res: ServerResponse) {
  if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido.' });
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let u: any;
  try { u = await getAuth(app).verifyIdToken(token); } catch { return responder(res, 401, { error: 'Sesión inválida o vencida.' }); }
  if (u.role !== 'SUPER_USER') {
    let maestro = '';
    try { const d = await getFirestore(app, BASE).doc('system_config/agentes').get(); maestro = d.exists ? String(d.data()?.estudioMaestro || '') : ''; } catch { /* sin config */ }
    if (!maestro || u.studyId !== maestro) return responder(res, 200, { sinIA: true, motivo: 'La IA está activa solo en el estudio maestro.' });
  }
  const clave = process.env.ANTHROPIC_API_KEY;
  if (!clave) return responder(res, 200, { sinIA: true, motivo: 'Falta conectar la clave de la API.' });

  const b = await leerCuerpo(req);
  const nombre = corto(b.nombre, 120);
  const lado = b.lado === 'Venta' ? 'lo que la empresa le VENDE a este cliente' : b.lado === 'Honorarios' ? 'los servicios a honorarios que presta esta persona' : 'lo que la empresa le COMPRA a este proveedor';
  const items = (Array.isArray(b.items) ? b.items : []).map((x: unknown) => corto(x, 80)).filter(Boolean).slice(0, 12);
  const cuenta = corto(b.cuenta, 80);
  const prompt = `Auxiliar: ${nombre || '(sin nombre)'}\nSe describe: ${lado}.\n${items.length ? `Detalle de sus documentos:\n- ${items.join('\n- ')}\n` : ''}${cuenta ? `Cuenta contable asignada: ${cuenta}\n` : ''}`;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': clave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODELO, max_tokens: 40,
        system: 'Eres contador en Chile. Escribe SOLO el concepto de la glosa contable para los documentos de este auxiliar: 2 a 5 palabras, en MAYÚSCULAS, en español de Chile, sin el nombre de la empresa, sin números, sin comillas ni punto final. Ejemplos: ARTS DE ASEO, SERVICIOS TELEFONIA E INTERNET, ARRIENDO OFICINA, ASESORIA CONTABLE. Si no hay datos suficientes, deduce el concepto del nombre del auxiliar.',
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return responder(res, 200, { sinIA: true, motivo: j?.error?.message ? `La IA no respondió: ${j.error.message}` : `La IA no respondió (HTTP ${r.status}).` });
    const texto = String(j?.content?.[0]?.text || '').replace(/["'«»“”.]/g, '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 60);
    if (!texto) return responder(res, 200, { sinIA: true, motivo: 'La IA no propuso un concepto.' });
    return responder(res, 200, { concepto: texto, modelo: MODELO });
  } catch (e: any) {
    return responder(res, 200, { sinIA: true, motivo: `No se pudo consultar la IA: ${e?.message || e}` });
  }
}
