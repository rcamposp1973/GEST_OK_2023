// Respuesta provisoria con IA para "Pregúntale al equipo", cuando ninguna habilidad ni módulo responde.
// Solo para el Súper Admin y el estudio maestro (escenario 3). La pregunta llega ya limpia (sin RUT, montos, folios ni
// correos). La respuesta es un criterio general, marcada como provisoria: no toca la contabilidad ni calcula cifras de la
// empresa. El Coordinador la revisa antes de que se convierta en respuesta validada o en habilidad.
// Función independiente (sin imports relativos).
import type { IncomingMessage, ServerResponse } from 'http';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROYECTO = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0478013396';
const BASE = process.env.FIREBASE_DATABASE_ID || 'ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d';
const MODELO = process.env.IA_MODELO_PREGUNTAS || 'claude-sonnet-5-5';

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
const limpio = (t: unknown) => String(t ?? '').replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, '[RUT]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[correo]').replace(/\$\s?[\d.,]+/g, '[monto]').replace(/\s+/g, ' ').trim().slice(0, 500);

const SISTEMA = `Eres el equipo de agentes contables de Gest_OK, un sistema de contabilidad para estudios contables en Chile.
Responde la pregunta de un contador con un criterio GENERAL, en español de Chile, claro y breve (máximo 150 palabras).
Reglas:
- No tienes acceso a los datos de la empresa: no inventes cifras, saldos ni documentos de ella.
- Si mencionas una norma (ley, artículo, circular o resolución del SII, dictamen de la DT), cítala solo si estás seguro, y recomienda verificarla en la fuente oficial.
- Si la pregunta depende de datos de la empresa o del caso concreto, dilo y explica qué habría que revisar.
- Si no sabes, dilo. Nunca inventes.
- En contabilidad manda la partida doble y, en tributario, lo que informa el SII (RCV).
- No uses formato markdown con títulos; puedes usar guiones para listas cortas.`;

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
  const pregunta = limpio(b.texto);
  if (pregunta.length < 8) return responder(res, 400, { error: 'Pregunta muy corta.' });
  const agente = String(b.agente || '').slice(0, 30);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': clave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELO, max_tokens: 450, system: SISTEMA, messages: [{ role: 'user', content: `${agente ? `(Área: ${agente})\n` : ''}${pregunta}` }] }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return responder(res, 200, { sinIA: true, motivo: j?.error?.message ? `La IA no respondió: ${j.error.message}` : `La IA no respondió (HTTP ${r.status}).` });
    const texto = String((j?.content || []).map((c: any) => c?.text || '').join('\n')).trim().slice(0, 2000);
    if (!texto) return responder(res, 200, { sinIA: true, motivo: 'La IA no entregó respuesta.' });
    return responder(res, 200, { respuesta: texto, modelo: MODELO });
  } catch (e: any) {
    return responder(res, 200, { sinIA: true, motivo: `No se pudo consultar la IA: ${e?.message || e}` });
  }
}
