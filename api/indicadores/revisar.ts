/**
 * Agente diario de indicadores económicos para TODO el sistema.
 * Lee las tablas oficiales del SII (UF, dólar observado, UTM e IPC del año) y el euro del Banco Central (vía mindicador.cl),
 * las compara con lo guardado en `globalExchangeRates/{AAAA-MM-DD}` y corrige lo que falte o difiera.
 * - GET /api/indicadores/revisar            → revisa y corrige (cron diario).
 * - GET /api/indicadores/revisar?soloVer=1  → sólo informa lo leído (no guarda).
 * Nunca inventa: si una página no se puede interpretar, esa serie no se toca y queda informada como error.
 * Autocontenido (sin imports relativos) como las demás funciones de /api.
 */
import type { IncomingMessage, ServerResponse } from 'http';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const firebaseConfig = {
  projectId: process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0478013396',
  firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || 'ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d',
};
function initAdmin() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    try { return initializeApp({ projectId: firebaseConfig.projectId, credential: cert(JSON.parse(raw)) }); }
    catch (e) { console.error('FIREBASE_SERVICE_ACCOUNT invalida:', (e as Error).message); }
  }
  return initializeApp({ projectId: firebaseConfig.projectId });
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export type Serie = Record<string, number>; // 'AAAA-MM-DD' → valor
type Ind = 'uf' | 'dolar' | 'euro' | 'utm' | 'ipc';
const IND: Ind[] = ['uf', 'dolar', 'euro', 'utm', 'ipc'];
const RANGO: Record<Ind, [number, number]> = { uf: [20000, 150000], dolar: [300, 3000], euro: [300, 4000], utm: [30000, 300000], ipc: [-5, 10] };
const dos = (n: number) => String(n).padStart(2, '0');

/** "41.439,89" → 41439.89 · "1033.62" → 1033.62 · "72.440" → 72440 · "-0,2" → -0.2 · vacío → NaN */
export function numero(t: string): number {
  const s = String(t || '').replace(/<[^>]+>/g, '').replace(/&nbsp;|\s|\$|%/g, '').replace(/[−–]/g, '-');
  if (!s || !/^-?[\d.,]+$/.test(s)) return NaN;
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return Number(s);
}
const celdas = (html: string) => [...html.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(m => m[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim());

/** Tablas diarias del SII (UF y dólar): una sección por mes (id="mes_enero"…) con pares día / valor. */
export function leerDiarioSii(html: string, anio: number): Serie {
  const out: Serie = {};
  const partes = String(html || '').split(/id\s*=\s*["']mes_/i).slice(1);
  for (const parte of partes) {
    const mes = MESES.findIndex(m => parte.toLowerCase().startsWith(m)) + 1;
    if (!mes) continue; // la tabla resumen (mes_all) no se usa
    const c = celdas(parte);
    for (let i = 0; i + 1 < c.length; i += 1) {
      if (!/^\d{1,2}$/.test(c[i])) continue;
      const dia = Number(c[i]);
      const v = numero(c[i + 1]);
      if (dia >= 1 && dia <= new Date(Date.UTC(anio, mes, 0)).getUTCDate() && Number.isFinite(v) && v > 31) out[`${anio}-${dos(mes)}-${dos(dia)}`] = v;
    }
  }
  return out;
}

/** Tabla UTM-UTA-IPC del SII: Mes | UTM | UTA | IPC puntos | variación mensual | acumulada | 12 meses. */
export function leerUtmIpcSii(html: string, anio: number): { utm: Serie; ipc: Serie } {
  const utm: Serie = {}, ipc: Serie = {};
  for (const fila of String(html || '').split(/<tr[^>]*>/i)) {
    const c = celdas(fila);
    const mes = MESES.indexOf((c[0] || '').toLowerCase()) + 1;
    if (!mes) continue;
    const f = `${anio}-${dos(mes)}-01`;
    const u = numero(c[1]), ut = numero(c[2]), v = numero(c[4]);
    if (u > 0 && Math.abs(ut - u * 12) < 1) utm[f] = u; // la UTA debe ser 12 UTM: comprueba que se leyó la columna correcta
    if (Number.isFinite(numero(c[3])) && Number.isFinite(v)) ipc[f] = v;
  }
  return { utm, ipc };
}

export function leerMindicador(json: any): Serie {
  const out: Serie = {};
  for (const x of json?.serie || []) { const f = String(x?.fecha || '').slice(0, 10); if (/^\d{4}-\d\d-\d\d$/.test(f) && Number.isFinite(x?.valor)) out[f] = Number(x.valor); }
  return out;
}

/** Última fecha que la fuente pudo haber publicado (misma regla que src/utils/limitesIndicadores.ts). */
export function fechaMaxima(ind: Ind, hoy: string): string {
  const [y, m, d] = hoy.split('-').map(Number);
  const iso = (a: number, b: number, c: number) => new Date(Date.UTC(a, b - 1, c)).toISOString().slice(0, 10);
  if (ind === 'uf') return d >= 8 ? iso(y, m + 1, 9) : iso(y, m, 9);
  if (ind === 'utm') return iso(y, m + 1, 1);
  if (ind === 'ipc') return iso(y, m - 1, 1);
  return iso(y, m, d + 4); // el dólar del viernes en la tarde rige el lunes siguiente
}

/** Una serie es confiable si todos sus valores están en rango y la UF no da saltos de un día a otro. */
export function serieConfiable(ind: Ind, s: Serie): boolean {
  const f = Object.keys(s).sort();
  if (!f.length || f.some(k => s[k] < RANGO[ind][0] || s[k] > RANGO[ind][1])) return false;
  if (ind !== 'uf') return true;
  return f.every((k, i) => !i || Math.abs(s[k] / s[f[i - 1]] - 1) < 0.002 * Math.max(1, (Date.parse(k) - Date.parse(f[i - 1])) / 86400000));
}

export interface Cambio { fecha: string; indicador: Ind; antes: number | null; oficial: number }
/** Compara lo oficial con lo guardado: qué falta y qué difiere. */
export function comparar(oficial: Partial<Record<Ind, Serie>>, guardado: Record<string, any>, hoy: string): Cambio[] {
  const out: Cambio[] = [];
  for (const ind of IND) for (const [fecha, v] of Object.entries(oficial[ind] || {})) {
    if (fecha > fechaMaxima(ind, hoy)) continue;
    const g = guardado[fecha]?.[ind];
    if (typeof g === 'number' && Math.abs(g - v) < 0.005) continue;
    out.push({ fecha, indicador: ind, antes: typeof g === 'number' && (ind === 'ipc' || g !== 0) ? g : null, oficial: v });
  }
  return out;
}

async function bajar(url: string, tipo: 'texto' | 'json'): Promise<any> {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Gest_OK indicadores)', Accept: '*/*' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`respondió ${r.status}`);
  return tipo === 'json' ? r.json() : r.text();
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const responder = (code: number, payload: any) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(payload)); };
  if (req.method !== 'GET' && req.method !== 'POST') return responder(405, { ok: false, error: 'Método no permitido' });
  const soloVer = /[?&]soloVer=1/.test(req.url || '');
  const partesHoy = new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const pt = (t: string) => partesHoy.find(x => x.type === t)?.value || '';
  const hoy = `${pt('year')}-${pt('month')}-${pt('day')}`;
  const anio = Number(hoy.slice(0, 4)), mes = Number(hoy.slice(5, 7));
  try {
    const db = soloVer ? null : getFirestore(initAdmin(), firebaseConfig.firestoreDatabaseId as any);
    const col = db?.collection('globalExchangeRates');
    if (col) {
      const u: any = (await col.doc('_revision').get()).data();
      if (u?.revisadoEn && Date.now() - Date.parse(u.revisadoEn) < 10 * 60000) return responder(200, { ok: true, reciente: true, ...u });
    }
    const anios = [anio, ...(mes === 12 ? [anio + 1] : []), ...(mes <= 2 ? [anio - 1] : [])];
    const oficial: Record<Ind, Serie> = { uf: {}, dolar: {}, euro: {}, utm: {}, ipc: {} };
    const errores: string[] = [];
    const base = 'https://www.sii.cl/valores_y_fechas';
    const sumar = (ind: Ind, a: number, s: Serie) => {
      // En el año siguiente es normal que la tabla aún esté vacía; en enero, que el IPC no exista todavía
      if (!Object.keys(s).length) { if (a <= anio && !(a === anio && mes <= 2)) errores.push(`${ind} ${a}: la página no trae valores que se puedan leer`); return; }
      if (!serieConfiable(ind, s)) { errores.push(`${ind} ${a}: valores fuera de lo normal, no se usaron`); return; }
      Object.assign(oficial[ind], s);
    };
    await Promise.all(anios.flatMap(a => {
      const intento = (nombre: string, f: () => Promise<void>) => f().catch(e => { if (a <= anio) errores.push(`${nombre} ${a}: ${e?.message || e}`); });
      return [
        intento('uf', async () => sumar('uf', a, leerDiarioSii(await bajar(`${base}/uf/uf${a}.htm`, 'texto'), a))),
        intento('dolar', async () => sumar('dolar', a, leerDiarioSii(await bajar(`${base}/dolar/dolar${a}.htm`, 'texto'), a))),
        intento('utm/ipc', async () => { const x = leerUtmIpcSii(await bajar(`${base}/utm/utm${a}.htm`, 'texto'), a); sumar('utm', a, x.utm); sumar('ipc', a, x.ipc); }),
        intento('euro', async () => sumar('euro', a, leerMindicador(await bajar(`https://mindicador.cl/api/euro/${a}`, 'json')))),
      ];
    }));
    const resumen = Object.fromEntries(IND.map(i => { const f = Object.keys(oficial[i]).sort(); const u = f[f.length - 1]; return [i, { valores: f.length, ultimaFecha: u || null, ultimoValor: u ? oficial[i][u] : null }]; }));
    if (!col || !db) return responder(200, { ok: errores.length === 0, guardado: false, hoy, resumen, errores });

    const desde = `${Math.min(...anios)}-01-01`, hasta = `${Math.max(...anios)}-12-31`;
    const snap = await col.where('date', '>=', desde).where('date', '<=', hasta).get();
    const guardado: Record<string, any> = {};
    snap.docs.forEach(d => { guardado[d.id] = d.data(); });
    const cambios = comparar(oficial, guardado, hoy);
    const porFecha: Record<string, any> = {};
    cambios.forEach(c => { (porFecha[c.fecha] ||= { id: c.fecha, date: c.fecha })[c.indicador] = c.oficial; });
    const fechas = Object.keys(porFecha);
    for (let i = 0; i < fechas.length; i += 400) {
      const b = db.batch();
      fechas.slice(i, i + 400).forEach(f => b.set(col.doc(f), porFecha[f], { merge: true }));
      await b.commit();
    }
    const corregidos = cambios.filter(c => c.antes !== null);
    const revision = { revisadoEn: new Date().toISOString(), agregados: cambios.length - corregidos.length, corregidos: corregidos.length, detalleCorregidos: corregidos.slice(0, 50), errores, resumen };
    await col.doc('_revision').set(revision);
    return responder(200, { ok: errores.length === 0, guardado: true, ...revision });
  } catch (e: any) {
    return responder(500, { ok: false, error: e?.message || String(e) });
  }
}
