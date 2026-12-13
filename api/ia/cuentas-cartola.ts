// Propone con IA la cuenta contrapartida de movimientos de cartola que el clasificador no supo resolver.
// Solo propone: el contador revisa y aprueba en la Bandeja de pendientes. Se envían la glosa (sin RUT ni correos),
// si es cargo o abono, y el plan de cuentas (código y nombre). No se envían montos.
// Solo para el Súper Admin y el estudio maestro. Función independiente (sin imports relativos).
import type { IncomingMessage, ServerResponse } from 'http';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PROYECTO = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0478013396';
const BASE = process.env.FIREBASE_DATABASE_ID || 'ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d';
const MODELO = process.env.IA_MODELO_CARTOLA || 'claude-sonnet-5-5';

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


const SISTEMA = `Eres contador en Chile y clasificas movimientos de una cartola bancaria de una empresa.
Para cada movimiento elige UNA cuenta del plan de cuentas entregado (usa exactamente su código) que sea la contrapartida del banco.
Reglas:
- Usa solo códigos del plan entregado. Si ninguno corresponde con razonable seguridad, deja el código vacío.
- Un CARGO es salida de dinero (pago, comisión, impuesto, transferencia enviada); un ABONO es entrada (cobro, depósito, transferencia recibida).
- Pagos a proveedores y cobros a clientes van a sus cuentas por pagar o por cobrar (no a gasto), salvo que la glosa indique claramente un gasto bancario, impuesto o remuneración.
- Responde SOLO un JSON: [{"id":"...","codigo":"...","motivo":"máximo 12 palabras"}]`;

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
  const movs = (Array.isArray(b.movimientos) ? b.movimientos : []).slice(0, 40)
    .map((m: any) => ({ id: String(m.id || '').slice(0, 80), glosa: limpio(m.glosa).slice(0, 140), tipo: m.tipo === 'ABONO' ? 'ABONO' : 'CARGO' })).filter((m: any) => m.id && m.glosa);
  const cuentas = (Array.isArray(b.cuentas) ? b.cuentas : []).slice(0, 500).map((c: any) => `${String(c.code || '').slice(0, 20)} ${String(c.name || '').slice(0, 70)}`);
  if (!movs.length || !cuentas.length) return responder(res, 400, { error: 'Faltan movimientos o cuentas.' });
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': clave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELO, max_tokens: 2500, system: SISTEMA, messages: [{ role: 'user', content: `PLAN DE CUENTAS:\n${cuentas.join('\n')}\n\nMOVIMIENTOS:\n${JSON.stringify(movs)}` }] }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return responder(res, 200, { sinIA: true, motivo: j?.error?.message ? `La IA no respondió: ${j.error.message}` : `La IA no respondió (HTTP ${r.status}).` });
    const texto = String((j?.content || []).map((c: any) => c?.text || '').join('')).trim();
    const m = texto.match(/\[[\s\S]*\]/);
    let lista: any[] = [];
    try { lista = m ? JSON.parse(m[0]) : []; } catch { lista = []; }
    const propuestas = lista.filter(x => x && x.id).map(x => ({ id: String(x.id), codigo: String(x.codigo || '').trim(), motivo: String(x.motivo || '').slice(0, 120) }));
    return responder(res, 200, { propuestas, modelo: MODELO });
  } catch (e: any) {
    return responder(res, 200, { sinIA: true, motivo: `No se pudo consultar la IA: ${e?.message || e}` });
  }
}
