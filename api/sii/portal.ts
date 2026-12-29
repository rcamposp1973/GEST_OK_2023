// API propia de Gest_OK para el SII (sin intermediarios): entra al portal del SII con el RUT y la clave
// tributaria de la empresa (guardada cifrada) y lee:
//   - datos: los datos de la empresa en Mi SII (razón social, inicio de actividades, régimen, direcciones)
//   - rcv:   Registro de Compras y Ventas del mes (resumen + detalle) y boletas de honorarios recibidas
//   - f29:   F29 presentados del año (folio, fecha, monto, estado)
//
// Contratos del portal tomados de proyectos de código abierto con licencia MIT que los observaron en vivo:
// albertomarturelo/sii (docs/sii-contract: auth-login, rcv, bte, f29, dte-mipyme) y crilam/mcp-sii. Lectura, salvo la
// emisión de facturas (fase 2), que solo ocurre con la empresa habilitada y la confirmación expresa del usuario.
//   - factura_preview: arma una factura en el facturador gratuito y trae la VISTA PREVIA del SII (fase 1, sin emitir).
//   - factura_emitir: EMITE la factura confirmada (fase 2). Ver emitirFacturaMipyme.
//   - acuse: compras por aceptar o reclamar (plazo de 8 días) y estado de las ventas, leídos del RCV (solo lectura).
import type { IncomingMessage, ServerResponse } from 'http';
import crypto from 'crypto';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { BoletaTerceros, FilaBte, TIPO_BTE, formaDePagina, glosaDeBoleta, idBoletaHonorarios, leerBoletaTerceros, leerInformeBte, lineasDeHtml, lineasDePdf } from '../../src/utils/boletaHonorariosPdf.js';

// ─────────────────────────── Firebase (igual que rescatar-rcv) ───────────────────────────
const firebaseConfig = {
  projectId: process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0478013396',
  firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || 'ai-studio-gestor-0fa27d4a-5ce2-4999-afdb-eb28b01c6d8d'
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
const adminApp = initAdmin();
const adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId as any);
const adminAuth = getAuth(adminApp);

function getEncryptionKey(): Buffer {
  const rawKey = process.env.SECRETS_ENCRYPTION_KEY;
  if (rawKey) return crypto.createHash('sha256').update(rawKey).digest();
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
  if (sa.private_key) return crypto.createHash('sha256').update('gest_ok/secretos-empresa/v1|' + sa.private_key).digest();
  throw new Error('Falta configurar SECRETS_ENCRYPTION_KEY en el servidor.');
}
function decryptSecret(payload: string): string {
  if (!payload) return '';
  try {
    const { iv, data, tag } = JSON.parse(payload);
    const d = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return d.update(data, 'base64', 'utf8') + d.final('utf8');
  } catch { return ''; }
}
function encryptSecret(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const data = c.update(plain, 'utf8', 'base64') + c.final('base64');
  return JSON.stringify({ iv: iv.toString('base64'), data, tag: c.getAuthTag().toString('base64') });
}

// ─────────────────────────── Bóveda de credenciales (base común) ───────────────────────────
// Las claves del SII, el certificado y su clave viven solo cifrados en `companySecrets`, que el navegador no puede leer.
// Si una empresa antigua todavía tiene alguna en claro en su ficha, el servidor la pasa a la bóveda la primera vez que la usa:
// cifra solo lo que falte en la bóveda, comprueba que se puede descifrar y recién entonces borra la copia en claro.
const MASCARA = '••••••••';
const CLARO_EMPRESA = ['claveSii', 'claveTributaria', 'claveRepresentante', 'claveCertificadoDigital', 'certificadoB64'];
const CLARO_DTE = ['claveSii', 'claveRepresentante', 'claveCertificadoDigital', 'certificadoB64', 'claveRepLegalSii', 'claveEmpresaSii', 'siiApiKey'];

/** Credenciales que versiones anteriores dejaron sin cifrar en la ficha de la empresa (mismos campos que api/index.ts). */
export function secretosEnClaroEmpresa(c: any) {
  const d = c?.dteConfig || {};
  const v = (x: any) => (typeof x === 'string' && x.trim() && x !== MASCARA ? x.trim() : '');
  return {
    claveRepresentante: v(d.claveRepLegalSii) || v(d.claveRepresentante) || v(c?.claveRepresentante),
    claveSii: v(d.claveEmpresaSii) || v(d.claveSii) || v(c?.claveSii) || v(c?.claveTributaria),
    claveCertificadoDigital: v(d.claveCertificadoDigital) || v(c?.claveCertificadoDigital),
    certificadoB64: (v(d.certificadoB64) || v(c?.certificadoB64)).replace(/^data:[^;]+;base64,/, ''),
    siiApiKey: v(d.siiApiKey),
    rutRepresentante: v(d.rutRepresentante) || v(c?.legalRepRut),
  };
}

/** Indica si la ficha de la empresa conserva algún campo de credencial en claro (aunque esté vacío). */
export function fichaTieneCamposEnClaro(c: any): boolean {
  const d = c?.dteConfig || {};
  return CLARO_EMPRESA.some(k => k in (c || {})) || CLARO_DTE.some(k => k in d);
}

/** Lo que falta cifrar: solo las credenciales en claro que la bóveda aún no tiene (nunca pisa una clave más nueva). */
export function porCifrar(e: ReturnType<typeof secretosEnClaroEmpresa>, sec: any) {
  return {
    claveRepresentante: !sec.claveRepresentanteEncrypted ? e.claveRepresentante : '',
    claveSii: !sec.claveSiiEncrypted ? e.claveSii : '',
    claveCertificadoDigital: !sec.claveCertificadoEncrypted ? e.claveCertificadoDigital : '',
    certificadoB64: !sec.certificadoB64Encrypted ? e.certificadoB64 : '',
    siiApiKey: !sec.siiApiKeyEncrypted ? e.siiApiKey : '',
  };
}

/** Borrar de la ficha las claves en claro después de cifrarlas (se activa cuando se decida; hoy no). */
const BORRAR_CLAVES_EN_CLARO = false;

async function pasarABoveda(compRef: any, companyId: string, studyId: string, c: any, sec: any): Promise<any> {
  if (!fichaTieneCamposEnClaro(c)) return sec;
  const f = porCifrar(secretosEnClaroEmpresa(c), sec);
  const enc: any = {};
  if (f.claveRepresentante) enc.claveRepresentanteEncrypted = encryptSecret(f.claveRepresentante);
  if (f.claveSii) enc.claveSiiEncrypted = encryptSecret(f.claveSii);
  if (f.claveCertificadoDigital) enc.claveCertificadoEncrypted = encryptSecret(f.claveCertificadoDigital);
  if (f.certificadoB64) { enc.certificadoB64Encrypted = encryptSecret(f.certificadoB64); enc.hasCertificadoDigital = true; }
  if (f.siiApiKey) enc.siiApiKeyEncrypted = encryptSecret(f.siiApiKey);
  for (const k of Object.keys(enc)) {
    if (k.endsWith('Encrypted') && !decryptSecret(enc[k])) throw new Error('La verificación del cifrado falló; no se borró nada.');
  }
  const rutRep = secretosEnClaroEmpresa(c).rutRepresentante;
  if (Object.keys(enc).length) {
    if (!sec.rutRepresentante && rutRep) enc.rutRepresentante = rutRep;
    await adminDb.collection('companySecrets').doc(companyId).set({ ...enc, companyId, studyId, updatedAt: new Date().toISOString() }, { merge: true });
  }
  const boveda = { ...sec, ...enc };
  // Primera etapa en producción: las claves se copian cifradas a la bóveda, pero NO se borran de la ficha.
  // Así, si hay que volver a la versión anterior, la conexión al SII sigue funcionando. El borrado se activa aparte.
  if (!BORRAR_CLAVES_EN_CLARO) return boveda;
  const upd: any = {};
  for (const k of CLARO_EMPRESA) upd[k] = FieldValue.delete();
  for (const k of CLARO_DTE) upd[`dteConfig.${k}`] = FieldValue.delete();
  if (boveda.claveRepresentanteEncrypted) { upd['dteConfig.claveRepLegalSiiMasked'] = MASCARA; upd['dteConfig.claveSiiMasked'] = MASCARA; }
  if (boveda.claveSiiEncrypted) upd['dteConfig.claveEmpresaSiiMasked'] = MASCARA;
  if (boveda.claveCertificadoEncrypted) upd['dteConfig.claveCertificadoMasked'] = MASCARA;
  if (boveda.certificadoB64Encrypted) upd['dteConfig.hasCertificadoDigital'] = true;
  if (boveda.siiApiKeyEncrypted) upd['dteConfig.siiApiKeyMasked'] = MASCARA;
  await compRef.update(upd);
  console.log(`[sii-portal] credenciales en claro pasadas a la bóveda (empresa ${companyId}): ${Object.keys(enc).filter(k => k.endsWith('Encrypted')).join(', ') || 'solo limpieza'}`);
  return boveda;
}

// ─────────────────────────── Utilidades RUT ───────────────────────────
export function partirRut(rut: string): { cuerpo: string; dv: string; conPuntos: string; conGuion: string } {
  const limpio = (rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
  const cuerpo = limpio.slice(0, -1).replace(/^0+/, '');
  const dv = limpio.slice(-1);
  const conPuntos = cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv;
  return { cuerpo, dv, conPuntos, conGuion: `${cuerpo}-${dv}` };
}

// ─────────────────────────── Cookies ───────────────────────────
interface Galleta { nombre: string; valor: string; dominio: string; soloHost: boolean; ruta: string; expira: number }
export class Frasco {
  private g = new Map<string, Galleta>();
  aplicar(url: string, lineas: string[]) {
    const u = new URL(url);
    for (const linea of lineas) {
      const [par, ...attrs] = linea.split(';');
      const eq = par.indexOf('=');
      if (eq < 1) continue;
      const nombre = par.slice(0, eq).trim(), valor = par.slice(eq + 1).trim();
      let dominio = u.hostname.toLowerCase(), soloHost = true, ruta = '/', expira = -1, borrar = false;
      for (const a of attrs) {
        const i = a.indexOf('='); const k = (i < 0 ? a : a.slice(0, i)).trim().toLowerCase(); const v = i < 0 ? '' : a.slice(i + 1).trim();
        if (k === 'domain' && v) { dominio = v.replace(/^\./, '').toLowerCase(); soloHost = false; }
        else if (k === 'path' && v.startsWith('/')) ruta = v;
        else if (k === 'max-age') { const s = Number(v); if (Number.isFinite(s)) { if (s <= 0) borrar = true; else expira = Date.now() + s * 1000; } }
        else if (k === 'expires') { const ms = Date.parse(v); if (!Number.isNaN(ms)) { if (ms <= Date.now()) borrar = true; else expira = ms; } }
      }
      const id = `${nombre}|${dominio}|${ruta}`;
      if (!valor || borrar) { this.g.delete(id); continue; }
      this.g.set(id, { nombre, valor, dominio, soloHost, ruta, expira });
    }
  }
  cabecera(url: string): string {
    const u = new URL(url); const host = u.hostname.toLowerCase();
    return [...this.g.values()].filter(c =>
      (c.expira < 0 || c.expira > Date.now())
      && (c.soloHost ? host === c.dominio : (host === c.dominio || host.endsWith('.' + c.dominio)))
      && u.pathname.startsWith(c.ruta)
    ).map(c => `${c.nombre}=${c.valor}`).join('; ');
  }
  valor(nombre: string): string { for (const c of this.g.values()) if (c.nombre === nombre) return c.valor; return ''; }
}

// ─────────────────────────── Sesión HTTP con el SII ───────────────────────────
const NAVEGADOR = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  'accept-language': 'es-CL,es;q=0.9',
};
const LOGIN_HOST = 'zeusr.sii.cl';
const MI_SII = 'https://misiir.sii.cl/cgi_misii/siihome.cgi';
const LOGIN_PAGINA = `https://${LOGIN_HOST}/AUT2000/InicioAutenticacion/IngresoRutClave.html`;
/** "Cerrar sesión" del SII. El SII permite pocas sesiones simultáneas por RUT y pide cerrarlas en el acceso automatizado. */
const CIERRE_SESION = `https://${LOGIN_HOST}/cgi_AUT2000/autTermino.cgi`;
export const MENSAJE_MAX_SESIONES = 'El SII tiene demasiadas sesiones abiertas con este RUT y no deja entrar por ahora. Gest_OK ya cierra cada sesión al terminar; las que quedaron abiertas antes vencen solas en el SII. Intenta de nuevo más tarde.';
const LOGIN_POST = `https://${LOGIN_HOST}/cgi_AUT2000/CAutInicio.cgi`;

export class ErrorSii extends Error { constructor(msg: string, public tipo: 'CLAVE' | 'SESION' | 'SESIONES' | 'ESPERA' | 'PORTAL' = 'PORTAL') { super(msg); } }

interface Respuesta { url: string; status: number; tipo: string; texto: string; bytes: Uint8Array }

/** FASE 1 del facturador: estas páginas del SII firman, emiten o graban documentos. Gest_OK NO las llama nunca
 *  (ni siquiera si el SII redirige a ellas): emitir es irreversible y requiere autorización expresa (fase 2). */
const URL_PROHIBIDA = /mipeGenXMLFirma|mipeGrabaBorrador|mipeEliminaBorrador|mipeEnvia|mipeFirma|GenXMLFirma|postFirmaDigital|mipeSendXML/i;
/** FASE 2: únicas páginas que se habilitan, y solo dentro de emitirFacturaMipyme, después de la confirmación expresa del usuario. */
const URL_EMISION = /\/(mipeGenXMLFirma|postFirmaDigital|mipeSendXML)\.cgi/i;

function decodificar(buf: ArrayBuffer, tipo: string): string {
  const bytes = new Uint8Array(buf);
  let charset = /charset=([\w-]+)/i.exec(tipo)?.[1];
  if (!charset) {
    const cabeza = new TextDecoder('latin1').decode(bytes.slice(0, 2048));
    charset = /<meta[^>]+charset=["']?([\w-]+)/i.exec(cabeza)?.[1] || /<\?xml[^>]+encoding=["']([\w-]+)/i.exec(cabeza)?.[1] || 'utf-8';
  }
  // Páginas antiguas del SII sin declarar su codificación: si no es UTF-8 válido, son windows-1252 (tildes y ñ)
  if (charset.toLowerCase() === 'utf-8') { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); } }
  try { return new TextDecoder(charset.toLowerCase()).decode(bytes); } catch { return new TextDecoder('utf-8').decode(bytes); }
}

export class SesionSii {
  frasco = new Frasco();
  private cerrada = false;
  /** RUT de la persona que inició esta sesión (dueña del certificado con que firma el SII). */
  rutIngreso = '';
  /** Solo emitirFacturaMipyme lo activa, y solo mientras emite el documento confirmado. */
  permisoEmision = false;
  /** `registro`: sesiones abiertas en esta consulta; todas se cierran antes de responder. */
  constructor(public registro: SesionSii[] = []) {}
  async pedir(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Respuesta> {
    let actual = url, metodo = init.method || 'GET', cuerpo = init.body, cab = { ...(init.headers || {}) };
    for (let salto = 0; salto <= 10; salto++) {
      if (URL_PROHIBIDA.test(actual) && !(this.permisoEmision && URL_EMISION.test(actual))) throw new ErrorSii('Bloqueado: Gest_OK no firma ni emite documentos en el SII sin la confirmación expresa del usuario.');
      const h = new Headers();
      for (const [k, v] of Object.entries({ ...NAVEGADOR, ...cab })) h.set(k, v);
      const galletas = this.frasco.cabecera(actual);
      if (galletas) h.set('cookie', galletas);
      const llamar = () => fetch(actual, { method: metodo, headers: h, body: cuerpo, redirect: 'manual', signal: AbortSignal.timeout(45000) });
      let r: Response;
      try { r = await llamar(); }
      catch (e: any) {
        // Corte de red en una consulta (GET): se intenta una vez más. Los envíos nunca se repiten
        if (metodo !== 'GET' || e?.name === 'TimeoutError') throw e;
        await new Promise(x => setTimeout(x, 1500)); r = await llamar();
      }
      this.frasco.aplicar(actual, (r.headers as any).getSetCookie?.() || []);
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) {
        const sig = new URL(loc, actual).toString();
        if (r.status === 303 || ((r.status === 301 || r.status === 302) && metodo === 'POST')) {
          metodo = 'GET'; cuerpo = undefined;
          cab = Object.fromEntries(Object.entries(cab).filter(([k]) => k.toLowerCase() !== 'content-type'));
        }
        actual = sig;
        continue;
      }
      const tipo = r.headers.get('content-type') || '';
      const buf = await r.arrayBuffer();
      // Sólo el PDF se deja como bytes: el XML del SII llega como application/octet-stream y debe leerse como texto
      const texto = /application\/pdf/i.test(tipo) ? '' : decodificar(buf, tipo);
      // Sesión vencida: el SII responde una página chica que solo redirige por JS al login
      const stub = texto.length < 1500 && /location\.(replace|href)\s*\(?\s*['"]https?:\/\/zeusr\.sii\.cl/i.test(texto);
      return { url: stub ? LOGIN_PAGINA : actual, status: r.status, tipo, texto, bytes: new Uint8Array(buf) };
    }
    throw new ErrorSii('Demasiadas redirecciones del SII.');
  }
  private exigirSesion(r: Respuesta) {
    const h = new URL(r.url).hostname;
    if (h === LOGIN_HOST) throw new ErrorSii('La sesión del SII no quedó abierta (el SII pidió volver a ingresar).', 'SESION');
    if (h === 'salaespera.sii.cl') throw new ErrorSii('El SII está con alta demanda (sala de espera). Intenta en unos minutos.', 'ESPERA');
  }
  async json(url: string, body: any, referer: string): Promise<any> {
    const r = await this.pedir(url, { method: 'POST', body: JSON.stringify(body), headers: {
      'content-type': 'application/json', accept: 'application/json, text/plain, */*', origin: 'https://www4.sii.cl', referer } });
    this.exigirSesion(r);
    try { return JSON.parse(r.texto); }
    catch { throw new ErrorSii(`El SII respondió algo inesperado (${r.status}) en ${new URL(url).pathname.split('/').pop()}.`); }
  }
  async html(url: string): Promise<string> {
    const r = await this.pedir(url);
    this.exigirSesion(r);
    return r.texto;
  }
  /** Descarga un PDF. El SII responde 200 también cuando se niega: solo vale si el contenido es de verdad un PDF. */
  async pdf(url: string): Promise<Uint8Array> {
    const r = await this.pedir(url);
    this.exigirSesion(r);
    if (String.fromCharCode(...r.bytes.slice(0, 5)) !== '%PDF-') {
      const aviso = /Sr\. Contribuyente:([\s\S]*?)<\/table>/i.exec(r.texto)?.[1]?.replace(/<[^>]+>|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      throw new ErrorSii(`El SII no entregó el PDF${aviso ? `: ${aviso.slice(0, 200)}` : '.'}`);
    }
    return r.bytes;
  }
  get token() { return this.frasco.valor('TOKEN'); }

  /** Ingreso con RUT + clave tributaria (formulario clásico del SII, sin captcha). Un solo intento. */
  async ingresar(rut: string, clave: string): Promise<void> {
    const p = partirRut(rut);
    this.rutIngreso = p.conGuion;
    const destino = MI_SII;
    await this.pedir(`${LOGIN_PAGINA}?${destino}`);
    const form = new URLSearchParams({ rut: p.cuerpo, dv: p.dv, referencia: destino, '411': '', rutcntr: p.conPuntos, clave });
    const r = await this.pedir(LOGIN_POST, { method: 'POST', body: form.toString(), headers: {
      'content-type': 'application/x-www-form-urlencoded', origin: `https://${LOGIN_HOST}`, referer: `${LOGIN_PAGINA}?${destino}` } });
    if (new URL(r.url).hostname === 'salaespera.sii.cl') throw new ErrorSii('El SII está con alta demanda (sala de espera). Intenta en unos minutos.', 'ESPERA');
    const plano = r.texto.replace(/<[^>]+>/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
    const i = plano.findIndex(l => /El c[oó]digo de este mensaje/i.test(l));
    if (i > 0) {
      if (/m[aá]ximo de sesiones/i.test(plano[i - 1])) throw new ErrorSii(MENSAJE_MAX_SESIONES, 'SESIONES');
      throw new ErrorSii(`El SII rechazó el ingreso: ${plano[i - 1]}`, 'CLAVE');
    }
    if (!this.token) throw new ErrorSii('El SII no abrió la sesión (no entregó el TOKEN). Revisa el RUT y la clave tributaria de la empresa.', 'CLAVE');
    this.registro.push(this);
  }

  /** Cierra la sesión en el SII (lo mismo que el botón "Cerrar sesión"). Nunca lanza: si falla, la sesión vence sola. */
  async cerrar(): Promise<void> {
    if (this.cerrada || !this.token) return;
    this.cerrada = true;
    try {
      const h = new Headers();
      for (const [k, v] of Object.entries(NAVEGADOR)) h.set(k, v);
      const g = this.frasco.cabecera(CIERRE_SESION);
      if (g) h.set('cookie', g);
      await fetch(CIERRE_SESION, { headers: h, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    } catch { /* la sesión vence sola en el SII */ }
  }
}

/** Cierra todas las sesiones abiertas en una consulta. */
export async function cerrarSesiones(lista: SesionSii[]): Promise<void> {
  await Promise.all(lista.splice(0).map(x => x.cerrar()));
}

// ─────────────────────────── Lectores ───────────────────────────
/** Extrae un objeto literal JS (`nombre = {...}`) del HTML, respetando llaves dentro de strings. */
export function extraerObjeto(html: string, nombre: string): any | null {
  const i = html.indexOf(nombre);
  if (i < 0) return null;
  const ini = html.indexOf('{', html.indexOf('=', i));
  if (ini < 0) return null;
  let prof = 0, enStr: string | null = null;
  for (let j = ini; j < html.length; j++) {
    const c = html[j];
    if (enStr) { if (c === '\\') j++; else if (c === enStr) enStr = null; continue; }
    if (c === '"' || c === "'") enStr = c;
    else if (c === '{') prof++;
    else if (c === '}' && --prof === 0) { try { return JSON.parse(html.slice(ini, j + 1)); } catch { return null; } }
  }
  return null;
}

/** Lee mapas JS en línea de las páginas antiguas del SII (`arr['k'] = "v";`, `formatMiles('123','.')`, `+= n`). */
export function leerMapa(html: string, nombre: string): Record<string, string> | null {
  const declarado = new RegExp(`\\b${nombre}\\s*=\\s*new\\s+Array\\s*\\(`).test(html);
  const re = new RegExp(`\\b${nombre}\\s*\\[\\s*(['"])([^'"]*)\\1\\s*\\]\\s*(\\+?)=(?!=)\\s*`, 'g');
  const fin = String.raw`[ \t]*(?:;|\r?\n|$)`;
  const COMILLAS = new RegExp(String.raw`^(['"])((?:\\.|(?!\1)[^\\])*)\1` + fin);
  const MILES = new RegExp(String.raw`^formatMiles\(\s*(['"])(-?\d+)\1\s*(?:,[^()]*)?\)` + fin);
  const NUM = new RegExp(String.raw`^(-?\d+(?:\.\d+)?)` + fin);
  const out: Record<string, string> = {}; let asignado = false;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    asignado = true;
    const resto = html.slice(re.lastIndex, re.lastIndex + 2048);
    const v = COMILLAS.exec(resto)?.[2]?.replace(/\\(.)/g, '$1') ?? MILES.exec(resto)?.[2] ?? NUM.exec(resto)?.[1];
    const k = m[2];
    if (m[3] !== '+') { if (v === undefined) delete out[k]; else out[k] = v; continue; }
    if (/^-?\d+$/.test(out[k] || '') && /^-?\d+$/.test(v || '')) out[k] = String(Number(out[k]) + Number(v)); else delete out[k];
  }
  return declarado || asignado ? out : null;
}

const fechaIso = (s: string) => { const m = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : (s || '').slice(0, 10); };
const num = (v: any) => { const n = Number(String(v ?? '0').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const uuid = () => crypto.randomUUID();
const NOMBRE_DTE: Record<string, string> = { '33': 'Factura Electrónica', '34': 'Factura Exenta Electrónica', '39': 'Boleta Electrónica', '41': 'Boleta Exenta Electrónica', '46': 'Factura de Compra Electrónica', '52': 'Guía de Despacho', '56': 'Nota de Débito Electrónica', '61': 'Nota de Crédito Electrónica', '110': 'Factura de Exportación', '914': 'Declaración de Ingreso (DIN)' };

/** Datos de la empresa desde Mi SII. */
export async function leerDatosEmpresa(s: SesionSii) {
  const html = await s.html(MI_SII);
  const d = extraerObjeto(html, 'DatosCntrNow');
  if (!d?.contribuyente) throw new ErrorSii('Mi SII no entregó los datos del contribuyente.');
  const c = d.contribuyente;
  return {
    rut: `${c.rut}-${c.dv}`,
    razonSocial: c.razonSocial || [c.nombres, c.apellidoPaterno, c.apellidoMaterno].filter(Boolean).join(' '),
    email: c.eMail || '',
    inicioActividades: (c.fechaInicioActividades || '').slice(0, 10),
    terminoGiro: c.fechaTerminoGiro ? String(c.fechaTerminoGiro).slice(0, 10) : '',
    fechaConstitucion: c.fechaConstitucion ? String(c.fechaConstitucion).slice(0, 10) : '',
    tipoContribuyente: c.tipoContribuyenteDescripcion || '',
    glosaActividad: c.glosaActividad || '',
    unidadOperativa: c.unidadOperativaDescripcion || '',
    f29Dia20: c.autorizadoDeclararDia20 === 'S',
    direcciones: (d.direcciones || []).map((x: any) => [x.calle, x.numero, x.bloque, x.departamento, x.villaPoblacion, x.comunaDescripcion, x.regionDescripcion].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean),
    atributos: (d.atributos || []).filter((a: any) => !a.fechaTermino && !a.eliminado && a.atrCodigo !== 'NOTI')
      .map((a: any) => ({ codigo: a.atrCodigo, descripcion: a.descAtrCodigo || '', desde: a.fechaInicio || '' })),
  };
}

const RCV_BASE = 'https://www4.sii.cl/consdcvinternetui/services/data/facadeService';
const RCV_NS = 'cl.sii.sdi.lob.diii.consdcv.data.api.interfaces.FacadeService';
const RCV_REF = 'https://www4.sii.cl/consdcvinternetui/';

async function rcvPedir(s: SesionSii, op: string, data: any) {
  const r = await s.json(`${RCV_BASE}/${op}`, { metaData: { namespace: `${RCV_NS}/${op}`, conversationId: s.token, transactionId: uuid(), page: null }, data }, RCV_REF);
  const cod = r?.respEstado?.codRespuesta;
  if (cod === 3) return [];                     // consulta válida sin movimientos
  if (cod !== undefined && cod !== 0) throw new ErrorSii(`El SII rechazó la consulta del RCV: ${r?.respEstado?.msgeRespuesta || r?.respEstado?.codError || cod}`);
  return Array.isArray(r?.data) ? r.data : Array.isArray(r?.datos) ? r.datos : [];
}

const CODIGOS_IMP: Record<string, string> = {
  '23': 'Impuesto adicional Art. 37 letras a, b, c (oro, joyas, pieles...)',
  '44': 'Impuesto adicional Art. 37 letras e, h, i, l (alfombras, casas rodantes, caviar, armas)',
  '45': 'Impuesto adicional Art. 37 letra j (pirotecnia)',
  '24': 'ILA licores, piscos, whisky, aguardientes y destilados', '25': 'ILA vinos', '26': 'ILA cervezas y bebidas alcohólicas',
  '27': 'ILA bebidas analcohólicas y aguas minerales', '271': 'ILA bebidas analcohólicas con elevado contenido de azúcar',
  '28': 'Impuesto específico al petróleo diésel', '35': 'Impuesto específico a la gasolina',
};
const nombreImp = (c: string) => CODIGOS_IMP[c] || (c ? `Impuesto código ${c} (sin catalogar)` : 'Impuesto sin código');
const normCol = (x: string) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export type ImpuestoRcv = { codigo: string; nombre: string; valor: number; tasa: number | null; sinDerecho?: boolean };

/**
 * Lee el CSV del Registro de Compras (getDetalleCompraExport) y devuelve, por documento, los otros impuestos tal como
 * los informa el SII: código, valor y tasa ("Codigo/Valor/Tasa Otro Impuesto"), el "Impto. Sin Derecho a Credito" y
 * los impuestos a los tabacos. Un documento con varios impuestos ocupa varias filas. Clave: `tipo|rutSinDv|folio`.
 */
export function leerImpuestosExportCompras(lineas: string[]): Map<string, ImpuestoRcv[]> {
  const out = new Map<string, ImpuestoRcv[]>();
  const filas = lineas.flatMap(l => String(l || '').split(/\r?\n/)).filter(l => l.trim());
  if (filas.length < 2) return out;
  const h = filas[0].split(';').map(normCol);
  const col = (f: (c: string) => boolean) => h.findIndex(f);
  const iTipo = col(c => c === 'tipo doc' || c === 'tipo docto');
  const iRut = col(c => c.startsWith('rut'));
  const iFolio = col(c => c === 'folio');
  const iCod = col(c => c.includes('otro impuesto') && c.startsWith('cod'));
  const iVal = col(c => c.includes('otro impuesto') && (c.startsWith('valor') || c.startsWith('monto')));
  const iTasa = col(c => c.includes('otro impuesto') && c.startsWith('tasa'));
  const iSd = col(c => (c.startsWith('impto') || c.startsWith('impuesto')) && c.includes('sin derecho'));
  const tabacos: [number, string, string][] = [
    [col(c => c.includes('tabaco') && c.includes('puro')), 'TAB-PUROS', 'Impuesto tabacos: puros'],
    [col(c => c.includes('tabaco') && c.includes('cigarr')), 'TAB-CIG', 'Impuesto tabacos: cigarrillos'],
    [col(c => c.includes('tabaco') && c.includes('elabor')), 'TAB-ELAB', 'Impuesto tabacos: tabaco elaborado'],
  ];
  if (iTipo < 0 || iRut < 0 || iFolio < 0) return out;
  const v = (cols: string[], i: number) => (i >= 0 ? num(cols[i]) : 0);
  for (const linea of filas.slice(1)) {
    const c = linea.split(';');
    const clave = `${String(c[iTipo] || '').trim()}|${String(c[iRut] || '').split('-')[0].replace(/\D/g, '')}|${String(c[iFolio] || '').replace(/\D/g, '')}`;
    const lista = out.get(clave) || [];
    const poner = (x: ImpuestoRcv) => {
      if (!(x.valor > 0)) return;
      if (lista.some(y => y.codigo === x.codigo && Boolean(y.sinDerecho) === Boolean(x.sinDerecho))) return;
      lista.push(x);
    };
    const codigo = iCod >= 0 ? String(c[iCod] || '').trim() : '';
    poner({ codigo, nombre: nombreImp(codigo), valor: v(c, iVal), tasa: iTasa >= 0 && String(c[iTasa] || '').trim() ? num(c[iTasa]) : null });
    poner({ codigo: 'SD', nombre: 'Impuesto sin derecho a crédito (informado por el SII)', valor: v(c, iSd), tasa: null, sinDerecho: true });
    for (const [i, cod, nom] of tabacos) poner({ codigo: cod, nombre: nom, valor: v(c, i), tasa: null, sinDerecho: true });
    if (lista.length) out.set(clave, lista);
  }
  return out;
}

/** RCV de un mes (compras y ventas) en el mismo formato que usa la importación de Gest_OK. */
export async function leerRcv(s: SesionSii, rutEmpresa: string, nombreEmpresa: string, anio: number, mes: number, lado: 'COMPRA' | 'VENTA') {
  const p = partirRut(rutEmpresa);
  const periodo = `${anio}-${String(mes).padStart(2, '0')}`;
  const base = { rutEmisor: p.cuerpo, dvEmisor: p.dv, ptributario: `${anio}${String(mes).padStart(2, '0')}`, estadoContab: 'REGISTRO', operacion: lado, busquedaInicial: true };
  const resumen = await rcvPedir(s, 'getResumen', base);
  const docs: any[] = [];
  for (const fila of resumen) {
    const tipo = String(fila.rsmnTipoDocInteger ?? fila.codTipoDoc ?? fila.tipoDoc ?? '');
    const totalDocs = num(fila.rsmnTotDoc ?? fila.totDoctos);
    if (!tipo || totalDocs === 0) continue;
    let detalle: any[] = [];
    // Boletas (39/41) y algunos resúmenes no tienen detalle por documento: se registran como resumen del mes
    if (!['39', '41', '48'].includes(tipo)) {
      detalle = await rcvPedir(s, lado === 'COMPRA' ? 'getDetalleCompra' : 'getDetalleVenta',
        { ...base, codTipoDoc: Number(tipo), accionRecaptcha: lado === 'COMPRA' ? 'RCV_DETC' : 'RCV_DETV', tokenRecaptcha: 't-o-k-e-n-web' });
    }
    // Otros impuestos con código, valor y tasa: sólo vienen en el CSV del registro. Se pide únicamente si algún
    // documento del tipo trae otros impuestos (para no cargar al SII con consultas innecesarias).
    let impuestosExport: Map<string, ImpuestoRcv[]> | null = null;
    if (lado === 'COMPRA' && detalle.some(d => num(d.totalDtoiMontoImp) > 0 || num(d.detMntSinCredito) > 0 || num(d.detTabPuros) + num(d.detTabCigarrillos) + num(d.detTabElaborado) > 0)) {
      try {
        const lineas = await rcvPedir(s, 'getDetalleCompraExport', { ...base, codTipoDoc: Number(tipo), accionRecaptcha: 'RCV_DETC', tokenRecaptcha: 't-o-k-e-n-web' });
        impuestosExport = leerImpuestosExportCompras(lineas.map((x: any) => (typeof x === 'string' ? x : '')));
        console.log('[sii-portal] otros impuestos', JSON.stringify({ tipo, filas: lineas.length, documentos: impuestosExport.size }));
      } catch (e: any) {
        console.log('[sii-portal] otros impuestos no disponibles', JSON.stringify({ tipo, error: String(e?.message || e).slice(0, 160) }));
      }
    }
    if (detalle.length) {
      for (const d of detalle) {
        const contra = d.detRutDoc ? `${d.detRutDoc}-${d.detDvDoc}` : '';
        const neto = num(d.detMntNeto), iva = num(d.detMntIVA), exe = num(d.detMntExe);
        docs.push({
          tipoRegistro: lado === 'COMPRA' ? 'Compra' : 'Venta',
          tipoDocumento: tipo, tipoDoc: tipo, nombreTipoDoc: fila.dcvNombreTipoDoc || NOMBRE_DTE[tipo] || `DTE ${tipo}`,
          folio: String(d.detNroDoc ?? d.nroDoc ?? ''),
          rutEmisor: lado === 'COMPRA' ? contra : p.conGuion,
          razonSocialEmisor: lado === 'COMPRA' ? (d.detRznSoc || '') : nombreEmpresa,
          rutReceptor: lado === 'COMPRA' ? p.conGuion : contra,
          razonSocialReceptor: lado === 'COMPRA' ? nombreEmpresa : (d.detRznSoc || ''),
          fechaEmision: fechaIso(d.detFchDoc), montoNeto: neto, montoIva: iva, montoExento: exe,
          montoTotal: num(d.detMntTotal) || neto + iva + exe, period: periodo, origenDocumento: 'RCV_SII_PROPIO',
          // Cada monto en su casillero, tal como lo informa el SII
          ...(lado === 'COMPRA' ? (() => {
            const detalleImp = impuestosExport?.get(`${tipo}|${String(d.detRutDoc ?? '').replace(/\D/g, '')}|${String(d.detNroDoc ?? '').replace(/\D/g, '')}`);
            const ivaNoRec = num(d.detMntIVANoRec);
            const resto = num(d.detMntTotal) - neto - exe - iva - ivaNoRec;
            return {
              tipoCompra: String(d.descTipoTransaccion || '') || 'Del Giro',
              montoIvaNoRecuperable: ivaNoRec, codigoIvaNoRec: num(d.detMntCodNoRec) ? String(d.detMntCodNoRec) : null,
              montoIvaActivoFijo: num(d.detMntIVAActFijo), montoIvaUsoComun: num(d.detIVAUsoComun),
              montoIvaNoRetenido: num(d.detIVANoRetenido),
              ...(detalleImp?.length
                ? { otrosImpuestos: detalleImp, montoOtrosImpuestos: detalleImp.reduce((a, x) => a + x.valor, 0) }
                : { montoOtrosImpuestos: num(d.totalDtoiMontoImp) || (resto > 0 ? resto : 0) }),
            };
          })() : {}),
        });
      }
    } else {
      const neto = num(fila.rsmnMntNeto), iva = num(fila.rsmnMntIVA), exe = num(fila.rsmnMntExe);
      docs.push({
        tipoRegistro: lado === 'COMPRA' ? 'Compra' : 'Venta',
        tipoDocumento: tipo, tipoDoc: tipo, nombreTipoDoc: `${fila.dcvNombreTipoDoc || NOMBRE_DTE[tipo] || 'DTE'} (resumen mensual)`,
        folio: `RESUMEN-${totalDocs}DOCS`,
        rutEmisor: lado === 'VENTA' ? p.conGuion : '66666666-6', razonSocialEmisor: lado === 'VENTA' ? nombreEmpresa : 'Varios',
        rutReceptor: lado === 'VENTA' ? '66666666-6' : p.conGuion, razonSocialReceptor: lado === 'VENTA' ? `Clientes varios (${totalDocs} documentos)` : nombreEmpresa,
        fechaEmision: `${periodo}-${new Date(anio, mes, 0).getDate()}`, montoNeto: neto, montoIva: iva, montoExento: exe,
        montoTotal: num(fila.rsmnMntTotal) || neto + iva + exe, period: periodo, origenDocumento: 'RCV_SII_PROPIO',
      });
    }
  }
  return docs;
}

// ─────────────────────────── Acuse de recibo y estado de las ventas (SOLO LECTURA) ───────────────────────────
// Ley 19.983: el receptor de una factura tiene 8 días corridos desde que la recibe para aceptarla o reclamarla;
// si no hace nada, se entiende aceptada. Aquí sólo se LEE el RCV: no se acepta ni se reclama nada en el SII.
export const PLAZO_ACUSE_DIAS = 8;
/** Facturas a las que aplica el acuse o reclamo. */
export const TIPOS_CON_ACUSE = ['33', '34', '43'];

/** Primer campo que traiga una fecha, como AAAA-MM-DD (el SII cambia nombres según la consulta). */
export function primeraFecha(d: any, campos: string[]): string {
  for (const k of campos) {
    const f = fechaIso(String(d?.[k] ?? '').trim());
    if (/^\d{4}-\d{2}-\d{2}$/.test(f)) return f;
  }
  return '';
}
/** Días corridos de `desde` a `hasta` (AAAA-MM-DD). */
export function diasEntre(desde: string, hasta: string): number {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10));
  const b = Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10));
  return Math.round((b - a) / 86400000);
}
/** Hoy en Chile, AAAA-MM-DD. */
export const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const CAMPOS_RECEPCION = ['detFecRecepcion', 'fecRecepcion', 'detFchRecepcion'];
const CAMPOS_ACUSE = ['detFecAcuse', 'fecAcuse', 'detFchAcuse'];
const CAMPOS_RECLAMO = ['detFecReclamado', 'fecReclamado', 'detFchReclamo'];

/** Plazo de una compra pendiente: cuándo vence y cuántos días le quedan. Sin fecha de recepción usa la de emisión (aproximado). */
export function plazoCompra(d: any, hoy: string) {
  const emision = fechaIso(String(d?.detFchDoc ?? ''));
  const recepcion = primeraFecha(d, CAMPOS_RECEPCION);
  const desde = recepcion || emision;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return { recepcion: '', vence: '', diasRestantes: null as number | null, aproximado: true };
  const v = new Date(Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10) + PLAZO_ACUSE_DIAS));
  const vence = v.toISOString().slice(0, 10);
  return { recepcion, vence, diasRestantes: diasEntre(hoy, vence), aproximado: !recepcion };
}

export type EstadoVenta = 'RECLAMADA' | 'ACEPTADA' | 'ACEPTADA_POR_PLAZO' | 'EN_PLAZO';
/** Estado de una factura emitida según lo que informa el RCV del receptor. */
export function estadoVenta(d: any, hoy: string): { estado: EstadoVenta; fecha: string; leyenda: string; diasRestantes: number | null } {
  const leyenda = String(d?.detEventoReceptorLeyenda ?? d?.eventoReceptorLeyenda ?? '').trim();
  const reclamo = primeraFecha(d, CAMPOS_RECLAMO);
  if (reclamo || /reclam|rechaz/i.test(leyenda)) return { estado: 'RECLAMADA', fecha: reclamo, leyenda, diasRestantes: null };
  const acuse = primeraFecha(d, CAMPOS_ACUSE);
  if (acuse || /acuse|acept|recibo/i.test(leyenda)) return { estado: 'ACEPTADA', fecha: acuse, leyenda, diasRestantes: null };
  const p = plazoCompra(d, hoy);
  if (p.diasRestantes !== null && p.diasRestantes < 0) return { estado: 'ACEPTADA_POR_PLAZO', fecha: p.vence, leyenda, diasRestantes: null };
  return { estado: 'EN_PLAZO', fecha: p.vence, leyenda, diasRestantes: p.diasRestantes };
}

const periodoAnterior = (anio: number, mes: number) => (mes === 1 ? { anio: anio - 1, mes: 12 } : { anio, mes: mes - 1 });

/**
 * Lee del RCV, sin tocar nada en el SII:
 *  - compras PENDIENTES de acuse de hoy (mes actual y anterior, porque el plazo cruza meses), con su vencimiento;
 *  - compras RECLAMADAS del período elegido;
 *  - estado de las facturas EMITIDAS del período elegido (aceptada, reclamada, aceptada por plazo o aún en plazo).
 */
export async function leerAcuse(s: SesionSii, rutEmpresa: string, anio: number, mes: number, hoy: string) {
  const p = partirRut(rutEmpresa);
  const camposSii: Record<string, string[]> = {};
  const detalle = async (a: number, m: number, estado: string, lado: 'COMPRA' | 'VENTA', soloAcuse: boolean) => {
    const base = { rutEmisor: p.cuerpo, dvEmisor: p.dv, ptributario: `${a}${String(m).padStart(2, '0')}`, estadoContab: estado, operacion: lado, busquedaInicial: true };
    const out: any[] = [];
    for (const fila of await rcvPedir(s, 'getResumen', base)) {
      const tipo = String(fila.rsmnTipoDocInteger ?? fila.codTipoDoc ?? fila.tipoDoc ?? '');
      if (!tipo || num(fila.rsmnTotDoc ?? fila.totDoctos) === 0 || ['39', '41', '48'].includes(tipo)) continue;
      if (soloAcuse && !TIPOS_CON_ACUSE.includes(tipo)) continue;
      const det = await rcvPedir(s, lado === 'COMPRA' ? 'getDetalleCompra' : 'getDetalleVenta',
        { ...base, codTipoDoc: Number(tipo), accionRecaptcha: lado === 'COMPRA' ? 'RCV_DETC' : 'RCV_DETV', tokenRecaptcha: 't-o-k-e-n-web' });
      const clave = `${lado}_${estado}`;
      if (det[0] && !camposSii[clave]) camposSii[clave] = Object.keys(det[0]);
      for (const d of det) out.push({ tipo, nombreTipo: fila.dcvNombreTipoDoc || NOMBRE_DTE[tipo] || `DTE ${tipo}`, d });
    }
    return out;
  };
  const doc = (x: any) => ({
    tipo: x.tipo, nombreTipo: x.nombreTipo, folio: String(x.d.detNroDoc ?? ''),
    rut: x.d.detRutDoc ? `${x.d.detRutDoc}-${x.d.detDvDoc}` : '', razonSocial: String(x.d.detRznSoc || ''),
    fechaEmision: fechaIso(String(x.d.detFchDoc ?? '')), montoTotal: num(x.d.detMntTotal),
  });

  // Compras por aceptar o reclamar, al día de hoy
  const hA = +hoy.slice(0, 4), hM = +hoy.slice(5, 7);
  const ant = periodoAnterior(hA, hM);
  const pendientesCrudas = [...await detalle(ant.anio, ant.mes, 'PENDIENTE', 'COMPRA', false), ...await detalle(hA, hM, 'PENDIENTE', 'COMPRA', false)];
  const vistos = new Set<string>();
  const pendientes = pendientesCrudas.map(x => ({ ...doc(x), ...plazoCompra(x.d, hoy) }))
    .filter(x => { const k = `${x.tipo}|${x.rut}|${x.folio}`; if (vistos.has(k)) return false; vistos.add(k); return true; })
    .sort((a, b) => (a.diasRestantes ?? 99) - (b.diasRestantes ?? 99));

  // Período elegido: compras reclamadas y estado de las ventas
  const reclamadas = (await detalle(anio, mes, 'RECLAMADO', 'COMPRA', false)).map(x => ({ ...doc(x), fechaReclamo: primeraFecha(x.d, CAMPOS_RECLAMO) }));
  const ventas = (await detalle(anio, mes, 'REGISTRO', 'VENTA', true)).map(x => ({ ...doc(x), ...estadoVenta(x.d, hoy) }));
  const cuenta = (e: EstadoVenta) => ventas.filter(v => v.estado === e).length;
  console.log('[sii-portal] acuse', JSON.stringify({ pendientes: pendientes.length, reclamadas: reclamadas.length, ventas: ventas.length, camposSii }));
  return {
    hoy, periodo: `${anio}-${String(mes).padStart(2, '0')}`, plazoDias: PLAZO_ACUSE_DIAS,
    compras: { pendientes, reclamadas },
    ventas,
    resumen: {
      pendientes: pendientes.length, vencenEn2Dias: pendientes.filter(x => x.diasRestantes !== null && x.diasRestantes <= 2).length, reclamadas: reclamadas.length,
      ventasAceptadas: cuenta('ACEPTADA'), ventasAceptadasPorPlazo: cuenta('ACEPTADA_POR_PLAZO'), ventasReclamadas: cuenta('RECLAMADA'), ventasEnPlazo: cuenta('EN_PLAZO'),
    },
    camposSii,
  };
}

/** Boletas de honorarios recibidas del mes (requiere sesión de la propia empresa). */
export async function leerHonorariosRecibidos(s: SesionSii, rutEmpresa: string, nombreEmpresa: string, anio: number, mes: number, anuladas: { folio: string; rutEmisor: string }[] = []) {
  const p = partirRut(rutEmpresa);
  const mm = String(mes).padStart(2, '0');
  const docs: any[] = []; const vistos = new Set<string>();
  for (let pagina = 0; pagina < 30; pagina++) {
    const html = await s.html(`https://loa.sii.cl/cgi_IMT/TMBCOC_InformeMensualBheRec.cgi?cbanoinformemensual=${anio}&cbmesinformemensual=${mm}&rut_arrastre=${p.cuerpo}&dv_arrastre=${p.dv}&pagina_solicitada=${pagina}`);
    const filas = leerMapa(html, 'arr_informe_mensual');
    const meta = leerMapa(html, 'xml_values');
    if (!filas && !meta) throw new ErrorSii('El SII no entregó el informe de boletas de honorarios recibidas.');
    const porIndice: Record<string, Record<string, string>> = {};
    for (const [k, v] of Object.entries(filas || {})) {
      const m = /^(.*)_(\d+)$/.exec(k); if (!m) continue;
      (porIndice[m[2]] ||= {})[m[1]] = v;
    }
    let nuevos = 0;
    for (const f of Object.values(porIndice)) {
      const rut = f.rutemisor ? `${f.rutemisor}-${f.dvemisor}` : '';
      const clave = `${f.nroboleta}|${rut}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave); nuevos++;
      if (f.estado === 'S') { anuladas.push({ folio: String(f.nroboleta || ''), rutEmisor: rut }); continue; }
      const bruto = num(f.totalhonorarios), ret = num(f.retencion_receptor), liq = num(f.honorariosliquidos) || bruto - ret;
      docs.push({
        tipoRegistro: 'Honorarios', tipoDocumento: 'BH', tipoDoc: 'BH', nombreTipoDoc: 'Boleta de Honorarios Electrónica',
        folio: String(f.nroboleta || ''), rutEmisor: rut, razonSocialEmisor: f.nombre_emisor || '',
        rutReceptor: p.conGuion, razonSocialReceptor: nombreEmpresa, fechaEmision: fechaIso(f.fecha_boleta),
        // Convención de Gest_OK para honorarios: neto = bruto, IVA = retención, total = líquido
        montoNeto: bruto, montoIva: ret, montoExento: 0, montoTotal: liq, montoBruto: bruto, montoRetencion: ret, montoLiquido: liq,
        period: `${anio}-${mm}`, origenDocumento: 'BHE_SII_PROPIO', ...(f.codigobarras ? { codigoBarras: String(f.codigobarras) } : {}),
      });
    }
    const total = num(meta?.total_boletas);
    console.log(`[sii-portal] honorarios ${p.conGuion} ${anio}-${mm} página ${pagina}: informe=${meta ? 'sí' : 'no'} total_boletas=${meta?.total_boletas ?? '-'} filas=${Object.keys(porIndice).length}`);
    if (nuevos === 0 || vistos.size >= total) break;
  }
  return docs;
}

const BTE = 'https://zeus.sii.cl/cvc_cgi/bte';
const pesosCL = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/**
 * Boletas de prestación de servicios de terceros (BTE) que la empresa EMITIÓ en el mes; ella misma retiene.
 * Se registran como honorarios: el prestador va como emisor. Las nulas se informan aparte.
 * Solo se devuelven si cantidad y montos cuadran con los totales del informe del SII. `bte` trae la boleta completa
 * (glosa, domicilio) y falta si ya estaba guardada (`yaEstan`) o si su página no se pudo leer.
 */
export async function leerBteEmitidas(s: SesionSii, rutEmpresa: string, nombreEmpresa: string, anio: number, mes: number, anuladas: any[] = [], yaEstan: Set<string> = new Set()): Promise<{ doc: any; bte?: BoletaTerceros; html?: string }[]> {
  const mm = String(mes).padStart(2, '0'), per = `${mm}/${anio}`, period = `${anio}-${mm}`;
  const filas = new Map<string, FilaBte>(); let inf: ReturnType<typeof leerInformeBte> = null, paginas = 1;
  for (let pagina = 1; pagina <= Math.min(paginas, 60); pagina++) {
    const html = await s.html(`${BTE}/bte_indiv_cons2?DIA=1&MESM=${mm}&ANOM=${anio}&TIPO=mensual&AUTEN=RUTCLAVE&CNTR=1&PAGINA=${pagina}`);
    const x = leerInformeBte(html);
    if (!x) {
      const t = lineasDeHtml(html).join(' ');
      if (pagina === 1 && /NO\s+(SE\s+)?(REGISTRA|EXISTE|HAY|ENCONTR)|INFORME BTE/i.test(t)) return [];
      console.warn('[sii-portal] bte sin informe', JSON.stringify({ anio, mes, pagina, largo: html.length }));
      throw new ErrorSii(`el SII no entregó el informe de boletas de terceros de ${per}; no se registró ninguna.`);
    }
    inf = x; paginas = x.paginas; x.filas.forEach(f => filas.set(f.codigo, f));
  }
  const todas = [...filas.values()], vig = todas.filter(f => !f.nula);
  const suma = (k: 'bruto' | 'retencion' | 'liquido') => vig.reduce((t, f) => t + f[k], 0);
  if (vig.length !== inf!.vigentes || todas.length - vig.length !== inf!.anuladas || suma('bruto') !== inf!.bruto || suma('retencion') !== inf!.retencion || suma('liquido') !== inf!.liquido)
    throw new ErrorSii(`las boletas de terceros de ${per} no cuadran con el informe del SII (leídas: ${vig.length} por $${pesosCL(suma('bruto'))}, retención $${pesosCL(suma('retencion'))}; informe: ${inf!.vigentes} por $${pesosCL(inf!.bruto)}, retención $${pesosCL(inf!.retencion)}); no se registró ninguna.`);
  todas.filter(f => f.nula).forEach(f => anuladas.push({ folio: f.folio, rutEmisor: f.rut, tipoDoc: TIPO_BTE, period }));
  const p = partirRut(rutEmpresa), out: { doc: any; bte?: BoletaTerceros; html?: string }[] = [];
  for (const f of vig) {
    let bte: BoletaTerceros | undefined, original = '';
    if (!yaEstan.has(idBoletaHonorarios(f.rut, f.folio, TIPO_BTE))) {
      try {
        const html = await s.html(`${BTE}/bte_indiv_cons3?${f.codigo}`), b = leerBoletaTerceros(html, f);
        if (b) { bte = b; original = html; }
        if (!b?.servicios) console.warn('[sii-portal] bte sin leer', JSON.stringify({ leida: !!b, forma: formaDePagina(html) })); // sin datos: solo la forma
      } catch (e: any) { if (e instanceof ErrorSii && (e.tipo === 'SESION' || e.tipo === 'ESPERA')) throw e; console.warn('[sii-portal] bte no abierta:', e?.message || e); }
      await new Promise(x => setTimeout(x, 200));
    }
    out.push({ bte, html: original, doc: {
      tipoRegistro: 'Honorarios', tipoDocumento: TIPO_BTE, tipoDoc: TIPO_BTE, nombreTipoDoc: 'Boleta de Prestación de Servicios de Terceros Electrónica',
      folio: f.folio, rutEmisor: f.rut, razonSocialEmisor: f.nombre, rutReceptor: p.conGuion, razonSocialReceptor: nombreEmpresa, fechaEmision: f.fecha,
      montoNeto: f.bruto, montoIva: f.retencion, montoExento: 0, montoTotal: f.liquido, montoBruto: f.bruto, montoRetencion: f.retencion, montoLiquido: f.liquido,
      period, origenDocumento: 'BTE_SII_PROPIO',
    } });
  }
  return out;
}

/** Guarda las BTE leídas (para verlas en PDF) y su glosa en el índice que usa la grilla del RCV. */
async function guardarBte(empresa: FirebaseFirestore.DocumentReference, leidas: { doc: any; bte?: BoletaTerceros; html?: string }[]) {
  const xs = leidas.filter((x): x is { doc: any; bte: BoletaTerceros; html?: string } => !!x.bte);
  if (!xs.length) return 0;
  const lote = adminDb.batch(), ids: Record<string, any> = {};
  xs.forEach(({ doc, bte, html }) => {
    const id = idBoletaHonorarios(bte.rut, bte.folio, TIPO_BTE);
    ids[id] = { p: doc.period, g: bte.servicios };
    lote.set(empresa.collection('bhePdf').doc(id), { tipoDoc: TIPO_BTE, folio: bte.folio, rutEmisor: bte.rut, razonSocialEmisor: bte.nombre, fecha: bte.fecha, period: doc.period, glosa: bte.servicios, bte, htmlSii: String(html || '').slice(0, 200000), descargadoEn: new Date().toISOString() });
  });
  lote.set(empresa.collection('indices').doc('bhePdf'), { ids }, { merge: true });
  await lote.commit();
  return xs.length;
}
/** Glosa escrita en el PDF de la boleta; '' si no se puede leer (el PDF se guarda igual). */
async function leerGlosaPdf(bytes: Uint8Array): Promise<string> {
  try {
    const { getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(bytes)); // copia: el lector se queda con los bytes
    const pagina = await pdf.getPage(1);
    return glosaDeBoleta(lineasDePdf((await pagina.getTextContent()).items as any));
  } catch (e: any) { console.warn('[sii-portal] glosa de boleta no leída:', e?.message || e); return ''; }
}

/**
 * PDF de las boletas de honorarios recibidas, mes por mes y con una sola sesión. Las nulas no se bajan y las que ya están
 * guardadas (`yaEstan`) se saltan. Si se acaba el tiempo, `seguirEn` dice desde qué mes continuar.
 */
export async function bajarPdfHonorarios(s: SesionSii, rut: string, nombre: string, anio: number, desde: number, hasta: number, yaEstan: Set<string>,
  guardar: (id: string, d: any) => Promise<void>, limiteMs = 150000) {
  const inicio = Date.now(), fallas: string[] = [], anuladas: any[] = [];
  let bajadas = 0, sinGlosa = 0, vigentes = 0, seguirEn = 0;
  for (let mes = desde; mes <= hasta && !seguirEn; mes++) {
    const nulas: { folio: string; rutEmisor: string }[] = [];
    const docs = await leerHonorariosRecibidos(s, rut, nombre, anio, mes, nulas);
    nulas.forEach(n => anuladas.push({ ...n, period: `${anio}-${String(mes).padStart(2, '0')}` }));
    vigentes += docs.length;
    for (const d of docs) {
      const id = idBoletaHonorarios(d.rutEmisor, d.folio);
      if (yaEstan.has(id)) continue;
      if (Date.now() - inicio > limiteMs) { seguirEn = mes; break; }
      try {
        if (!d.codigoBarras) throw new ErrorSii('el informe del SII no trae su código');
        const bytes = await s.pdf(`https://loa.sii.cl/cgi_IMT/TMBCOT_ConsultaBoletaPdf.cgi?txt_codigobarras=${encodeURIComponent(d.codigoBarras)}&veroriginal=si&origen=RECIBIDOS`);
        const pdfBase64 = Buffer.from(bytes).toString('base64');
        if (pdfBase64.length > 900000) throw new ErrorSii('el PDF es demasiado grande para guardarlo');
        const glosa = await leerGlosaPdf(bytes);
        await guardar(id, { folio: d.folio, rutEmisor: d.rutEmisor, razonSocialEmisor: d.razonSocialEmisor, fecha: d.fechaEmision, period: d.period, glosa, pdfBase64 });
        yaEstan.add(id); bajadas++; if (!glosa) sinGlosa++;
      } catch (e: any) {
        if (e instanceof ErrorSii && (e.tipo === 'SESION' || e.tipo === 'ESPERA')) throw e;
        fallas.push(`N° ${d.folio} ${d.razonSocialEmisor}: ${e?.message || e}`);
      }
      await new Promise(r => setTimeout(r, 300)); // sin apurar al SII
    }
  }
  return { bajadas, vigentes, sinGlosa, anuladas, fallas, seguirEn: seguirEn || undefined };
}

const F29_BASE = 'https://www4.sii.cl/propuestaf29ui/services/data/facadeAdapterService';
const F29_NS = 'cl.sii.sdi.lob.iva.propuestaf29.data.api.interfaces.FacadeAdapterService';
const ESTADO_F29: Record<string, string> = { '1': 'Vigente', '10': 'Guardada (no presentada)', '70': 'Rechazada por pago inconcluso' };

/** F29 presentados de un año (por mes: folio, fecha, monto a pagar, estado). Requiere sesión de la propia empresa. */
export async function leerF29Anio(s: SesionSii, rutEmpresa: string, anio: number, hastaMes = 12) {
  const p = partirRut(rutEmpresa);
  const meses = Array.from({ length: hastaMes }, (_, i) => i + 1);
  const out: any[] = [];
  for (const mes of meses) {
    const op = 'getDeclaracionConEstados';
    const r = await s.json(`${F29_BASE}/${op}`, { metaData: { namespace: `${F29_NS}/${op}`, conversationId: s.token, transactionId: uuid() },
      data: { rut: p.cuerpo, dv: p.dv, formId: '2', mes: String(mes).padStart(2, '0'), anno: String(anio) } }, 'https://www4.sii.cl/propuestaf29ui/');
    const errores = r?.metaData?.errors;
    if (Array.isArray(errores) && errores.length) {
      out.push({ periodo: `${anio}-${String(mes).padStart(2, '0')}`, error: errores.map((e: any) => e.descripcion || e.id).join('; ') });
      continue;
    }
    for (const d of (Array.isArray(r?.data) ? r.data : [])) {
      out.push({
        periodo: `${anio}-${String(mes).padStart(2, '0')}`, folio: String(d.folio ?? ''), fecha: String(d.declFechaCreacion ?? '').slice(0, 10),
        total: num(d.monto), estadoCodigo: String(d.estadoDeclaracionId ?? d.estado ?? ''),
        estado: ESTADO_F29[String(d.estadoDeclaracionId ?? '')] || String(d.estado ?? ''),
      });
    }
  }
  return out;
}

/** Un F29 por mes: el vigente si existe; si no, el último rechazado por pago inconcluso; si no hay nada y el
 *  mes ya venció (día 12 o 20 del mes siguiente), PENDIENTE. Meses sin vencer o fuera de actividades no se muestran. */
export function consolidarF29(todos: any[], anio: number, hastaMes: number, o: { dia20: boolean; inicio: string; termino: string; hoy?: Date }) {
  const hoy = o.hoy || new Date(Date.now() - 3 * 3600 * 1000);
  const hoyIso = hoy.toISOString().slice(0, 10);
  const out: any[] = [];
  for (let mes = 1; mes <= hastaMes; mes++) {
    const periodo = `${anio}-${String(mes).padStart(2, '0')}`;
    const delMes = todos.filter(f => f.periodo === periodo && !f.error);
    const orden = (a: any, b: any) => (a.fecha || '').localeCompare(b.fecha || '') || (a.folio || '').localeCompare(b.folio || '');
    const vigentes = delMes.filter(f => f.estadoCodigo === '1').sort(orden);
    if (vigentes.length) { out.push(vigentes[vigentes.length - 1]); continue; }
    const otros = delMes.sort(orden);
    if (otros.length) { out.push(otros[otros.length - 1]); continue; }
    const vence = new Date(Date.UTC(anio, mes, o.dia20 ? 20 : 12)).toISOString().slice(0, 10);
    const finMes = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
    if (o.inicio && finMes < o.inicio) continue;            // antes del inicio de actividades
    if (o.termino && `${periodo}-01` > o.termino) continue;  // después del término de giro
    if (vence >= hoyIso) continue;                           // aún no vence
    const error = todos.find(f => f.periodo === periodo && f.error)?.error;
    out.push({ periodo, folio: '', fecha: '', total: 0, estadoCodigo: 'PENDIENTE', estado: 'PENDIENTE', vence, ...(error ? { error } : {}) });
  }
  return out;
}

// ─────────────────────────── XML de ventas del facturador gratuito (Portal MIPYME) ───────────────────────────
// Respaldo de DTE: auth.cgi → lista_documentos.cgi → download.cgi. El SII entrega como máximo 20 documentos por descarga
// y trunca sin avisar en rangos anchos: se pide de a 7 días como máximo y se parte por día y por tipo si se excede.
const MIPE = 'https://www1.sii.cl/cgi-bin/Portal001';
const TIPOS_DTE_VENTA = ['33', '34', '39', '41', '43', '46', '52', '56', '61', '110', '111', '112'];
// Lo que una empresa puede RECIBIR en el facturador gratuito (facturas, liquidaciones, guías y notas)
const TIPOS_DTE_COMPRA = ['33', '34', '43', '46', '52', '56', '61'];
/** ENV = documentos emitidos por la empresa; RCP = documentos recibidos de proveedores. */
export type OrigenXml = 'ENV' | 'RCP';

/** Selecciona la empresa en el portal de facturación gratuita. Devuelve false si la cuenta no está autorizada para ella. */
export async function seleccionarEmpresaMipyme(s: SesionSii, rutEmpresa: string): Promise<boolean> {
  const html = await s.html(`${MIPE}/mipeSelEmpresa.cgi?DESDE_DONDE_URL=OPCION%3D33%26TIPO%3D4`);
  const opciones = [...html.matchAll(/<option value="([^"]+)"[^>]*>/g)].map(m => m[1].trim()).filter(r => /^\d{5,}-[\dkK]$/.test(r));
  const objetivo = partirRut(rutEmpresa).conGuion.toUpperCase();
  if (!/<select[^>]+RUT_EMP/i.test(html)) return true;                 // una sola empresa: el portal ya quedó en ella
  if (!opciones.some(o => o.toUpperCase() === objetivo)) return false;  // la cuenta no opera esta empresa
  await s.pedir(`${MIPE}/mipeSelEmpresa.cgi`, { method: 'POST', body: new URLSearchParams({ DESDE_DONDE_URL: 'OPCION=33&TIPO=4', RUT_EMP: objetivo }).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://www1.sii.cl', referer: `${MIPE}/mipeSelEmpresa.cgi` } });
  return true;
}

/** Separa un SetDTE en documentos individuales y lee la resolución del SII de la carátula. */
export function separarSetDte(xml: string) {
  const nroResol = /<NroResol>\s*(\d+)\s*<\/NroResol>/.exec(xml)?.[1] || '';
  const fchResol = /<FchResol>\s*([\d-]+)\s*<\/FchResol>/.exec(xml)?.[1] || '';
  const dtes = xml.match(/<DTE\b[\s\S]*?<\/DTE>/g) || [];
  return dtes.map(d => {
    const t = (n: string) => new RegExp(`<${n}>([\\s\\S]*?)</${n}>`).exec(d)?.[1]?.trim() || '';
    return { xml: d, tipo: t('TipoDTE'), folio: t('Folio'), fecha: t('FchEmis'), rutEmisor: t('RUTEmisor'), rutReceptor: t('RUTRecep'),
      razonEmisor: t('RznSoc') || t('RznSocEmisor'), razonReceptor: t('RznSocRecep'), total: Number(t('MntTotal')) || 0, nroResol, fchResol };
  }).filter(d => d.tipo && d.folio);
}

const isoDia = (d: Date) => d.toISOString().slice(0, 10);
function partirEnTramos(desde: string, hasta: string, maxDias: number): [string, string][] {
  const out: [string, string][] = [];
  let a = new Date(`${desde}T00:00:00Z`); const fin = new Date(`${hasta}T00:00:00Z`);
  while (a <= fin) {
    const b = new Date(Math.min(fin.getTime(), a.getTime() + (maxDias - 1) * 86400000));
    out.push([isoDia(a), isoDia(b)]);
    a = new Date(b.getTime() + 86400000);
  }
  return out;
}

/** Cantidad de documentos que informa el listado del portal (campo oculto cant_reg, o el aviso "No hay resultados"). */
export function cantidadListado(html: string): number | null {
  const input = /<input\b[^>]*\bcant_reg\b[^>]*>/i.exec(html)?.[0];
  const v = input ? /\bvalue\s*=\s*["']?(\d+)/i.exec(input)?.[1] : undefined;
  if (v !== undefined) return Number(v);
  if (/No hay resultados/i.test(html)) return 0;
  return null;
}

async function descargarTramoXml(s: SesionSii, rut: { cuerpo: string; dv: string }, desde: string, hasta: string, tipo = '', origen: OrigenXml = 'ENV') {
  const comunes: Record<string, string> = { RUT_EMP: rut.cuerpo, DV_EMP: rut.dv, RUT_RECP: '', FOLIO: '', RZN_SOC: '', FEC_DESDE: desde, FEC_HASTA: hasta,
    TPO_DOC: tipo, ESTADO: '', ORDEN: '', FOLIOHASTA: '' };
  const listado = await s.pedir(`${MIPE}/lista_documentos.cgi`, { method: 'POST', body: new URLSearchParams({ ...comunes, TPO_ARCHIVO: 'dte', ORIGEN: origen, NUM_PAG: '1' }).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://www1.sii.cl', referer: `${MIPE}/auth.cgi` } });
  const cant = cantidadListado(listado.texto);
  const r = await s.pedir(`${MIPE}/download.cgi?${new URLSearchParams({ ...comunes, ORIGEN: origen, DOWNLOAD: 'XML' }).toString()}`);
  if (new URL(r.url).hostname === LOGIN_HOST) throw new ErrorSii('La sesión del SII se cerró durante la descarga de XML.', 'SESION');
  // El SII responde "demasiados documentos" también cuando el filtro no trae nada: se mira el listado para distinguir
  if (/demasiados Documentos electr/i.test(r.texto)) {
    if (cant === null) console.warn(`[sii-portal] xml ${desde}..${hasta} tipo=${tipo || '-'}: listado sin conteo legible`);
    return cant === 0 || (cant === null && !!tipo) ? { vacio: true as const } : { excede: true as const };
  }
  if (!/<SetDTE/i.test(r.texto)) {
    if (cant === 0) return { vacio: true as const };
    const cod = /CODIGO:\s*([\d.\-]+)/.exec(r.texto)?.[1];
    throw new ErrorSii(`El SII no entregó el XML del ${desde} al ${hasta}${cod ? ` (código ${cod})` : ''}.`);
  }
  return { xml: r.texto };
}

/** XML de los documentos del mes en el facturador gratuito: emitidos (ENV) o recibidos de proveedores (RCP). */
export async function leerXmlEmitidos(s: SesionSii, rutEmpresa: string, anio: number, mes: number, limiteMs = 240000, origen: OrigenXml = 'ENV') {
  const t0 = Date.now();
  await s.pedir(`${MIPE}/auth.cgi`);
  const rut = partirRut(rutEmpresa);
  const desde = `${anio}-${String(mes).padStart(2, '0')}-01`;
  const hasta = isoDia(new Date(Date.UTC(anio, mes, 0)));
  const documentos: ReturnType<typeof separarSetDte> = [];
  const pendientes: string[] = [];
  const procesar = async (a: string, b: string, tipo = ''): Promise<void> => {
    if (Date.now() - t0 > limiteMs) { pendientes.push(`${a}${a !== b ? ` al ${b}` : ''}${tipo ? ` (tipo ${tipo})` : ''}: falta tiempo, vuelve a descargar`); return; }
    const r = await descargarTramoXml(s, rut, a, b, tipo, origen);
    if ('xml' in r) { documentos.push(...separarSetDte(r.xml as string)); return; }
    if ('vacio' in r) return;
    if (a !== b) { for (const [x, y] of partirEnTramos(a, b, 1)) await procesar(x, y, tipo); return; }
    if (!tipo) { for (const t of (origen === 'RCP' ? TIPOS_DTE_COMPRA : TIPOS_DTE_VENTA)) await procesar(a, b, t); return; }
    pendientes.push(`${a} tipo ${tipo}`);
  };
  for (const [a, b] of partirEnTramos(desde, hasta, 7)) await procesar(a, b);
  const unicos = new Map(documentos.map(d => [`${d.rutEmisor}_${d.tipo}_${d.folio}`, d]));
  return { documentos: [...unicos.values()], pendientes };
}

// ─────────────────────────── Factura en el facturador gratuito (Portal MIPYME) — FASE 1 ───────────────────────────
// Sólo arma el documento y pide al SII su VISTA PREVIA (PDF timbrado "VISTA PREVIA / DOCUMENTO NO VALIDO", sin folio).
// Nunca firma, graba ni emite: las páginas que lo hacen están bloqueadas en SesionSii.pedir (URL_PROHIBIDA).
// Contrato observado en vivo y documentado con licencia MIT en albertomarturelo/sii (docs/sii-contract/dte-mipyme.md).
const MIPE_STATIC = 'https://www1.sii.cl/Portal001';
const FORM_FACTURA = `${MIPE}/mipeGenFacEx.cgi`;
const CAMPOS_EMISOR = ['EFXP_RZN_SOC', 'EFXP_GIRO_EMIS', 'EFXP_ACTECO', 'EFXP_DIR_ORIGEN', 'EFXP_CMNA_ORIGEN', 'EFXP_CIUDAD_ORIGEN', 'EFXP_CDG_SII_SUCUR', 'EFXP_EMAIL_EMISOR', 'EFXP_FONO_EMISOR'];

export interface FacturaItem { nombre: string; descripcion?: string; cantidad: number; unidad?: string; precio: number; descuentoPct?: number }
export interface FacturaEntrada {
  tipo: '33'; fecha: string; formaPago: '1' | '2' | '3'; ciudadEmisor: string;
  receptor: { rut: string; razonSocial: string; giro: string; direccion: string; comuna: string; ciudad: string; contacto?: string };
  items: FacturaItem[];
}

/** Cuenta los montos igual que el formulario del SII: subtotal por línea redondeado, IVA = round(neto × 19%). */
export function totalesFactura(items: FacturaItem[]) {
  const lineas = items.map(it => {
    const bruto = (Number(it.cantidad) || 0) * (Number(it.precio) || 0);
    return Math.round(bruto - bruto * (Number(it.descuentoPct) || 0) / 100);
  });
  const neto = lineas.reduce((a, b) => a + b, 0);
  const iva = Math.round(neto * 0.19);
  return { lineas, neto, iva, total: neto + iva };
}

/** Valida lo que el SII exigiría, con sus mismas palabras cuando se conocen. Devuelve la lista de faltas. */
export function validarFactura(f: FacturaEntrada): string[] {
  const e: string[] = [];
  const r = f.receptor || ({} as any);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha || '')) e.push('Falta la fecha de emisión.');
  if (!String(f.ciudadEmisor || '').trim()) e.push('Debe ingresar Ciudad del contribuyente emisor.');
  const pr = partirRut(r.rut || '');
  if (!pr.cuerpo || !pr.dv || dvRut(pr.cuerpo) !== pr.dv) e.push('El RUT del receptor no es válido.');
  if (!String(r.razonSocial || '').trim()) e.push('Debe ingresar la razón social del receptor.');
  if (!String(r.giro || '').trim()) e.push('Debe ingresar el campo : Giro del contribuyente receptor.');
  if (!String(r.direccion || '').trim()) e.push('Debe ingresar la dirección del receptor.');
  if (!String(r.comuna || '').trim()) e.push('Debe ingresar la comuna del receptor.');
  if (!String(r.ciudad || '').trim()) e.push('Debe ingresar la ciudad del receptor.');
  if (!Array.isArray(f.items) || !f.items.length) e.push('Debe ingresar nombre del primer item del detalle.');
  if ((f.items || []).length > 10) e.push('El facturador gratuito admite hasta 10 líneas de detalle.');
  (f.items || []).forEach((it, i) => {
    if (!String(it.nombre || '').trim()) e.push(`Línea ${i + 1}: falta el nombre del producto o servicio.`);
    if (!(Number(it.cantidad) > 0)) e.push(`Línea ${i + 1}: la cantidad debe ser mayor que cero.`);
    if (!(Number(it.precio) > 0)) e.push(`Línea ${i + 1}: el precio debe ser mayor que cero.`);
    const d = Number(it.descuentoPct) || 0; if (d < 0 || d >= 100) e.push(`Línea ${i + 1}: el descuento debe estar entre 0 y 99%.`);
  });
  return e;
}

export function dvRut(cuerpo: string): string {
  let suma = 0, m = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * m; m = m === 7 ? 2 : m + 1; }
  const r = 11 - (suma % 11);
  return r === 11 ? '0' : r === 10 ? 'K' : String(r);
}

const desEscapar = (v: string) => v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
const atributo = (tag: string, nombre: string): string | undefined => {
  const m = new RegExp(`\\s${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? desEscapar(m[1] ?? m[2] ?? m[3] ?? '') : undefined;
};
const tieneAtributo = (tag: string, nombre: string) => new RegExp(`\\s${nombre}(?:\\s|=|>|/)`, 'i').test(tag);

/** HTML de un formulario por nombre (el SII a veces no lo cierra: se toma hasta el próximo <form o el final). */
export function htmlFormulario(html: string, nombre: string): string {
  const ini = new RegExp(`<form[^>]*name\\s*=\\s*["']?${nombre}["']?[^>]*>`, 'i').exec(html);
  if (!ini) return '';
  const resto = html.slice(ini.index);
  const fin = resto.search(/<\/form>/i);
  return fin > 0 ? resto.slice(0, fin) : resto;
}

/** Campos de un formulario tal como los enviaría un navegador (inputs, selects y textareas; casillas sólo si están marcadas). */
export function camposFormulario(form: string): { nombre: string; valor: string; tipo: string }[] {
  const out: { nombre: string; valor: string; tipo: string }[] = [];
  const re = /<input\b[^>]*>|<select\b[^>]*>[\s\S]*?<\/select>|<textarea\b[^>]*>[\s\S]*?<\/textarea>/gi;
  for (let m = re.exec(form); m; m = re.exec(form)) {
    const t = m[0];
    const tag = /^<[^>]*>/.exec(t)![0];
    const nombre = atributo(tag, 'name');
    if (!nombre) continue;
    if (/^<input/i.test(t)) {
      const tipo = (atributo(tag, 'type') || 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image', 'file'].includes(tipo)) continue;
      if ((tipo === 'checkbox' || tipo === 'radio') && !tieneAtributo(tag, 'checked')) continue;
      out.push({ nombre, valor: atributo(tag, 'value') ?? (tipo === 'checkbox' ? 'on' : ''), tipo });
    } else if (/^<select/i.test(t)) {
      const ops = [...t.matchAll(/<option\b([^>]*)>([^<]*)/gi)];
      const elegido = ops.find(o => /\sselected/i.test(' ' + o[1])) || ops[0];
      const valor = elegido ? (atributo('<x ' + elegido[1] + '>', 'value') ?? elegido[2].trim()) : '';
      out.push({ nombre, valor, tipo: 'select' });
    } else {
      out.push({ nombre, valor: desEscapar(t.replace(/^<[^>]*>/, '').replace(/<\/textarea>$/i, '')), tipo: 'textarea' });
    }
  }
  return out;
}

/** Mensaje de rechazo del SII: página "Redireccionando" con alert('…') y history.go(-1). */
export function alertaSii(html: string): string | null {
  if (!/Redireccionando|history\.go\(-1\)|history\.back/i.test(html)) return null;
  const raw = /alert\(\s*['"]([\s\S]*?)['"]\s*\)/.exec(html)?.[1];
  return raw ? raw.replace(/\\n/g, ' | ').replace(/\s*\|\s*$/, '').replace(/\s+/g, ' ').trim() : null;
}

/** Cuerpo x-www-form-urlencoded en windows-1252, el juego de caracteres de las páginas del portal (si no, "Diseño" llega como "DiseÃ±o"). */
const CP1252: Record<number, number> = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89,
  0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
export function cuerpoLatin1(campos: Iterable<readonly [string, string]>): string {
  const enc = (raw: string) => {
    let o = '';
    for (const ch of raw) {
      const c = ch.codePointAt(0) ?? 0;
      if (/[A-Za-z0-9*\-._]/.test(ch)) o += ch;
      else if (ch === ' ') o += '+';
      else { const b = c <= 0xff ? c : CP1252[c]; o += b === undefined ? encodeURIComponent(`&#${c};`) : `%${b.toString(16).toUpperCase().padStart(2, '0')}`; }
    }
    return o;
  };
  return [...campos].map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
}

/** Registro de diagnóstico en los logs del servidor, en trozos (los logs cortan líneas largas). Nunca incluye claves ni cookies. */
function diag(etiqueta: string, texto: string, max = 12) {
  const t = String(texto || '');
  const n = Math.min(max, Math.ceil(t.length / 3000) || 1);
  for (let i = 0; i < n; i++) console.log(`[mipe-diag] ${etiqueta} ${i + 1}/${n}: ${t.slice(i * 3000, (i + 1) * 3000)}`);
}
/** Trozos del HTML/JS alrededor de cada palabra buscada. */
function contextos(texto: string, palabras: string[], radio = 400, porPalabra = 3): string {
  const out: string[] = [];
  for (const p of palabras) {
    let desde = 0;
    for (let k = 0; k < porPalabra; k++) {
      const i = texto.indexOf(p, desde);
      if (i < 0) break;
      out.push(`«${p}» …${texto.slice(Math.max(0, i - radio), i + radio).replace(/\s+/g, ' ')}…`);
      desde = i + p.length;
    }
  }
  return out.join('\n');
}

/** Valores del emisor que el JavaScript de la página asigna a los campos (`campo.value = "…"`, `["campo"].value='…'`). */
export function valoresAsignadosPorJs(js: string, campos: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of campos) {
    const re = new RegExp(`(?:\\b${c}\\b|['"]${c}['"]\\s*\\])\\s*(?:\\)\\s*)?\\.value\\s*=\\s*(['"])((?:\\\\.|(?!\\1)[^\\\\])*)\\1`, 'g');
    for (let m = re.exec(js); m; m = re.exec(js)) { const v = m[2].replace(/\\(.)/g, '$1').trim(); if (v) { out[c] = v; break; } }
  }
  return out;
}

/** RUT del emisor del recuadro del documento (`<strong>Rut 76192083-9</strong> FACTURA ELECTRÓNICA`). */
export function rutEmisorDelFormulario(html: string): string {
  const m = /<strong>\s*Rut\s+([\d.]{7,12}-[\dkK])\s*<\/strong>/i.exec(html);
  return m ? partirRut(m[1]).conGuion : '';
}

/** Abre el facturador gratuito con la empresa elegida: primero con la cuenta de la empresa y, si no está autorizada, con su representante. */
async function abrirMipyme(s: SesionSii, c: any, sec: any): Promise<{ s: SesionSii; cuenta: 'empresa' | 'representante' } | { error: string }> {
  if (await seleccionarEmpresaMipyme(s, c.rut)) return { s, cuenta: 'empresa' };
  const rutRep = sec.rutRepresentante || c.dteConfig?.rutRepresentante || c.legalRepRut || '';
  const claveRep = decryptSecret(sec.claveRepresentanteEncrypted || '');
  if (!rutRep || !claveRep) return { error: 'La cuenta SII de la empresa no está autorizada en el facturador gratuito. Guarda el RUT y la clave tributaria del representante (usuario autorizado) en la configuración de la empresa.' };
  const s2 = new SesionSii(s.registro);
  await s2.ingresar(rutRep, claveRep);
  if (!(await seleccionarEmpresaMipyme(s2, c.rut))) return { error: 'Ni la empresa ni su representante están autorizados para esta empresa en el facturador gratuito del SII.' };
  return { s: s2, cuenta: 'representante' };
}

/** Arma la factura en el formulario del SII y pide su revisión (mipeDisplayPreView). No firma, no graba, no emite. */
async function prepararDocumentoMipyme(s: SesionSii, c: any, f: FacturaEntrada, fallbackEmisor: Record<string, string>, diagnostico: boolean) {
  const avisos: string[] = [];
  const urlForm = `${FORM_FACTURA}?PTDC_CODIGO=${f.tipo}`;
  const rForm = await s.pedir(urlForm);
  if (new URL(rForm.url).hostname === LOGIN_HOST) throw new ErrorSii('La sesión del SII se cerró antes de abrir el formulario de factura.', 'SESION');
  const html = rForm.texto;
  const form = htmlFormulario(html, 'VIEW_EFXP');
  if (!form) throw new ErrorSii('El SII no entregó el formulario de factura (VIEW_EFXP). Puede que la cuenta no esté habilitada para emitir facturas en el facturador gratuito.');
  const rutForm = rutEmisorDelFormulario(html);
  if (rutForm && rutForm.toUpperCase() !== partirRut(c.rut).conGuion.toUpperCase()) {
    throw new ErrorSii(`El facturador del SII quedó en otra empresa (${rutForm}). Se detuvo por seguridad.`);
  }
  const base = camposFormulario(form);

  // JavaScript que llena los datos del emisor: el de la página y el de sus archivos .js del portal
  const scripts = [...html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']([^"']+)["']/gi)].map(m => new URL(m[1], rForm.url).toString())
    .filter(u => /sii\.cl\/Portal001\//i.test(u)).slice(0, 12);
  let js = [...html.matchAll(/<script\b(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  const jsArchivos: Record<string, string> = {};
  for (const u of scripts) { try { const t = (await s.pedir(u)).texto; jsArchivos[u] = t; } catch { /* no indispensable */ } }
  const desdeJs = valoresAsignadosPorJs(js, CAMPOS_EMISOR);

  // Campos del marco de la vista previa: dicen el nombre exacto de cada columna del detalle
  const marco = (await s.pedir(`${MIPE_STATIC}/PreViewFrame.html`)).texto;
  const formMarco = htmlFormulario(marco, 'VIEW');
  const camposMarco = camposFormulario(formMarco).length ? camposFormulario(formMarco) : [...formMarco.matchAll(/<input\b[^>]*>/gi)].map(m => ({ nombre: atributo(m[0], 'name') || '', valor: atributo(m[0], 'value') ?? '', tipo: 'hidden' })).filter(x => x.nombre);
  const columnasDetalle = [...new Set(camposMarco.map(x => /^(.*)_01$/.exec(x.nombre)?.[1]).filter(Boolean) as string[])];

  if (diagnostico) {
    diag('form-campos', base.map(x => `${x.nombre}[${x.tipo}]=${x.valor.slice(0, 50)}`).join(' | '));
    diag('form-rut', `rutForm=${rutForm} url=${rForm.url} largo=${html.length}`);
    diag('form-scripts', scripts.join(' , '));
    diag('form-js-emisor', contextos(html, ['datosArray', 'EFXP_GIRO_EMIS', 'EFXP_DIR_ORIGEN', 'EFXP_ACTECO', 'EFXP_CDG_SII_SUCUR', 'EFXP_RUT_RECEP', 'dibujaDetalles', 'cantTotCol']), 8);
    for (const [u, t] of Object.entries(jsArchivos)) {
      const cx = contextos(t, ['datosArray', 'EFXP_GIRO_EMIS', 'EFXP_DIR_ORIGEN', 'EFXP_CDG_SII_SUCUR', 'function dibujaDetalles', 'EFXP_SUBT_', 'EFXP_MNT_NETO', 'EFXP_RUT_RECEP'], 350, 2);
      if (cx) diag(`js ${u.split('/').pop()}`, cx, 6);
    }
    diag('js-asignado', JSON.stringify(desdeJs));
    diag('marco-campos', camposMarco.map(x => `${x.nombre}=${x.valor.slice(0, 20)}`).join(' | '));
    diag('marco-columnas', columnasDetalle.join(','));
  }

  // Cuerpo del formulario: valores del SII + los del emisor que pone su JS + lo que el usuario armó en Gest_OK
  const campos = new Map<string, string>();
  for (const x of base) if (!/^(EFXP_(NMB|QTY|UNMD|PRC|PCTD|SUBT|DSC_ITEM)|DESCRIP)_\d\d$/.test(x.nombre)) campos.set(x.nombre, x.valor);
  for (const [k, v] of Object.entries(desdeJs)) if (!String(campos.get(k) || '').trim()) campos.set(k, v);
  for (const [k, v] of Object.entries(fallbackEmisor)) {
    if (v && !String(campos.get(k) || '').trim()) { campos.set(k, v); avisos.push(`${k.replace('EFXP_', '')} del emisor tomado de Mi SII / Gest_OK.`); }
  }
  const pr = partirRut(f.receptor.rut);
  const t = totalesFactura(f.items);
  const fijar: Record<string, string> = {
    PTDC_CODIGO: f.tipo, ES_BORR: 'FALSE', EFXP_CIUDAD_ORIGEN: f.ciudadEmisor.trim(), EFXP_FCH_EMIS: f.fecha, EFXP_FMA_PAGO: f.formaPago,
    EFXP_RUT_RECEP: pr.cuerpo, EFXP_DV_RECEP: pr.dv, EFXP_RZN_SOC_RECEP: f.receptor.razonSocial.trim(), EFXP_DIR_RECEP: f.receptor.direccion.trim(),
    EFXP_CMNA_RECEP: f.receptor.comuna.trim(), EFXP_CIUDAD_RECEP: f.receptor.ciudad.trim(), EFXP_GIRO_RECEP: f.receptor.giro.trim(),
    EFXP_CONTACTO: (f.receptor.contacto || '').trim(), CANT_DET: String(f.items.length),
    EFXP_MNT_NETO: String(t.neto), EFXP_TASA_IVA: '19', EFXP_IVA: String(t.iva), EFXP_MNT_TOTAL: String(t.total),
  };
  for (const [k, v] of Object.entries(fijar)) campos.set(k, v);
  const columnas = columnasDetalle.length ? columnasDetalle : ['EFXP_NMB', 'EFXP_QTY', 'EFXP_UNMD', 'EFXP_PRC', 'EFXP_PCTD', 'EFXP_SUBT'];
  f.items.forEach((it, i) => {
    const n = String(i + 1).padStart(2, '0');
    const val: Record<string, string> = { EFXP_NMB: it.nombre.trim(), EFXP_QTY: String(it.cantidad), EFXP_UNMD: (it.unidad || '').trim(), EFXP_PRC: String(it.precio),
      EFXP_PCTD: it.descuentoPct ? String(it.descuentoPct) : '', EFXP_SUBT: String(t.lineas[i]), EFXP_DSC_ITEM: (it.descripcion || '').trim() };
    for (const col of new Set([...columnas, 'EFXP_NMB', 'EFXP_QTY', 'EFXP_UNMD', 'EFXP_PRC', 'EFXP_PCTD', 'EFXP_SUBT'])) campos.set(`${col}_${n}`, val[col] ?? '');
    if (it.descripcion) { campos.set(`DESCRIP_${n}`, 'on'); campos.set(`EFXP_DSC_ITEM_${n}`, val.EFXP_DSC_ITEM); }
  });
  const faltanEmisor = ['EFXP_RZN_SOC', 'EFXP_GIRO_EMIS', 'EFXP_DIR_ORIGEN'].filter(k => !String(campos.get(k) || '').trim());
  if (diagnostico) diag('cuerpo-enviado', [...campos].map(([k, v]) => `${k}=${v.slice(0, 40)}`).join(' | '));
  if (faltanEmisor.length) avisos.push(`El formulario del SII no trajo: ${faltanEmisor.join(', ')}.`);

  // 1) Revisión: mipeDisplayPreView.cgi devuelve la página "Validar y visualizar" con el documento en campos ocultos
  const rev = await s.pedir(`${MIPE}/mipeDisplayPreView.cgi`, { method: 'POST', body: cuerpoLatin1(campos),
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://www1.sii.cl', referer: urlForm } });
  const rechazo = alertaSii(rev.texto);
  if (diagnostico) diag('revision', `status=${rev.status} url=${rev.url} rechazo=${rechazo || '-'} :: ${rev.texto.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 2500)}`, 2);
  if (rechazo) return { ok: false as const, error: `El SII rechazó el documento: ${rechazo}`, avisos, totales: t };
  const ocultos: Record<string, string> = {};
  for (const x of camposFormulario(htmlFormulario(rev.texto, 'PreViewDTE'))) ocultos[x.nombre] = x.valor;
  if (!Object.keys(ocultos).length) return { ok: false as const, error: 'El SII no entregó la vista previa del documento (no llegó el formulario PreViewDTE). Puede que haya rechazado algún dato.', avisos, totales: t };
  if (diagnostico) diag('revision-ocultos', Object.entries(ocultos).filter(([, v]) => v).map(([k, v]) => `${k}=${v.slice(0, 40)}`).join(' | '));

  return { ok: true as const, ocultos, campos, camposMarco, avisos, t };
}

/** Arma la factura en el formulario del SII y pide su VISTA PREVIA en PDF. No firma, no graba, no emite. */
export async function vistaPreviaFactura(s: SesionSii, c: any, f: FacturaEntrada, fallbackEmisor: Record<string, string>, diagnostico: boolean) {
  const prep = await prepararDocumentoMipyme(s, c, f, fallbackEmisor, diagnostico);
  if (prep.ok !== true) return { ok: false as const, error: String((prep as any).error || ''), avisos: prep.avisos, totales: (prep as any).totales as ReturnType<typeof totalesFactura> };
  const { ocultos, campos, camposMarco, avisos, t } = prep as Extract<typeof prep, { ok: true }>;
  // 2) PDF: el marco PreViewFrame.html copia los campos de la revisión a su propio formulario y lo envía a mipePreView.cgi
  if (!camposMarco.length) return { ok: false as const, error: 'El SII cambió la página de vista previa (PreViewFrame.html sin campos).', avisos, totales: t };
  const cuerpoPdf = cuerpoLatin1(camposMarco.map(x => [x.nombre, ocultos[x.nombre] ?? x.valor] as const));
  const pdf = await s.pedir(`${MIPE}/mipePreView.cgi`, { method: 'POST', body: cuerpoPdf, headers: {
    'content-type': 'application/x-www-form-urlencoded', referer: `${MIPE_STATIC}/PreViewFrame.html`, origin: 'https://www1.sii.cl',
    'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin', 'upgrade-insecure-requests': '1',
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' } });
  const esPdf = pdf.bytes.length > 4 && String.fromCharCode(...pdf.bytes.slice(0, 4)) === '%PDF';
  if (!esPdf) {
    const txt = pdf.texto || new TextDecoder('latin1').decode(pdf.bytes.slice(0, 4000));
    const msg = /alert\('([\s\S]*?)'\)/.exec(txt)?.[1]?.replace(/\\n/g, ' ').trim() || (/Error al contribuyente/i.test(txt) ? 'Error al contribuyente' : '');
    if (diagnostico) diag('pdf-no', `tipo=${pdf.tipo} status=${pdf.status} :: ${txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 1500)}`, 1);
    return { ok: false as const, error: `El SII no generó la vista previa${msg ? `: ${msg}` : ` (respondió ${pdf.tipo || 'otra cosa'})`}.`, avisos, totales: t };
  }
  const emisor = { razonSocial: ocultos.EFXP_RZN_SOC || campos.get('EFXP_RZN_SOC') || '', giro: ocultos.EFXP_GIRO_EMIS || campos.get('EFXP_GIRO_EMIS') || '',
    direccion: ocultos.EFXP_DIR_ORIGEN || campos.get('EFXP_DIR_ORIGEN') || '', comuna: ocultos.EFXP_CMNA_ORIGEN || campos.get('EFXP_CMNA_ORIGEN') || '',
    ciudad: ocultos.EFXP_CIUDAD_ORIGEN || f.ciudadEmisor, sucursal: ocultos.EFXP_CDG_SII_SUCUR || campos.get('EFXP_CDG_SII_SUCUR') || '' };
  const totalesSii = { neto: Number(ocultos.EFXP_MNT_NETO) || t.neto, iva: Number(ocultos.EFXP_IVA) || t.iva, total: Number(ocultos.EFXP_MNT_TOTAL) || t.total };
  if (totalesSii.total !== t.total) avisos.push(`El SII calculó un total de $${totalesSii.total.toLocaleString('es-CL')} y Gest_OK $${t.total.toLocaleString('es-CL')}. Manda el del SII.`);
  return { ok: true as const, pdfBase64: Buffer.from(pdf.bytes).toString('base64'), avisos, totales: totalesSii, emisor };
}

// ─────────────────────────── FASE 2: emisión real (solo con confirmación expresa) ───────────────────────────
// Flujo del facturador gratuito con certificado centralizado en el SII (el SII firma en su servidor con la clave del
// certificado). Relevado del proyecto abierto mcp-sii (MIT) y del portal:
//   mipeDisplayPreView (revisión) → mipeGenXMLFirma (arma XML y propone folio; NO emite) → getCertDigital (certificado
//   centralizado de la persona) → postFirmaDigital (el SII firma; NO emite) → mipeSendXML (EMITE) → historial (folio real).
// Reglas: se verifica antes que el documento no exista ya en el historial; desde el POST a mipeSendXML nada puede decir
// "no se emitió" salvo un rechazo conocido; si no aparece en el historial queda INCIERTA y no se reintenta.

const HISTORIAL_EMITIDOS = `${MIPE}/mipeAdminDocsEmi.cgi`;
const CERT_DIGITAL = `${MIPE}/getCertDigital.cgi`;
const NODO_FIRMA_DTE = { nodo: 'dte:DTE', nodoId: 'dte:Documento', nameSpace: 'http://www.sii.cl/SiiDte' };
const COMENTARIO_FIRMA_CENTRAL = '<!-- O MacIntel Chrome 158 central VERSION: v20190409 -->';
const RECHAZOS_ENVIO = /firma no reconocida|error al enviar/i;
const NOMBRE_TIPO_HISTORIAL: Record<string, string> = { 'factura electronica': '33', 'factura no afecta o exenta': '34', 'factura exenta electronica': '34',
  'nota de credito': '61', 'nota de credito electronica': '61', 'nota de debito': '56', 'nota de debito electronica': '56' };

export interface FilaEmitido { receptorRut: string; tipo: string; folio: number; fecha: string; monto: number; estado: string; codigo: string }

const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const decEnt = (t: string) => desEscapar(t.replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í').replace(/&oacute;/g, 'ó')
  .replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ').replace(/&Ntilde;/g, 'Ñ').replace(/&nbsp;/g, ' ')).replace(/\s+/g, ' ');

/** Filas del historial de documentos emitidos. Si hay filas de datos que no se entienden, falla (nunca "no hay nada"). */
export function leerHistorialEmitidos(html: string): FilaEmitido[] {
  const out: FilaEmitido[] = [];
  let noLeidas = 0;
  for (const fila of html.matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
    const bruto = fila[0];
    const esDatos = /mipeGesDocEmi\.cgi/i.test(bruto);
    const celdas = [...bruto.matchAll(/<td[^>]*>([\s\S]*?)(?=<\/td>|<td)/gi)].map(c => decEnt(c[1].replace(/<[^>]*>/g, ' ')).trim());
    const codigo = /[?&]CODIGO=(\d+)/.exec(bruto)?.[1];
    if (celdas.length < 8 || !/^\d+$/.test(celdas[4]) || !codigo) { if (esDatos) noLeidas++; continue; }
    out.push({ receptorRut: celdas[1], tipo: NOMBRE_TIPO_HISTORIAL[sinTildes(celdas[3]).toLowerCase()] || '', folio: parseInt(celdas[4], 10),
      fecha: celdas[5], monto: parseInt(celdas[6].replace(/\./g, ''), 10) || 0, estado: celdas[7], codigo });
  }
  if (noLeidas) throw new ErrorSii(`El historial de emitidos del SII trajo ${noLeidas} fila(s) que no se pudieron leer: no se puede confirmar nada. No se emitió.`);
  return out;
}

async function emitidosDelDia(s: SesionSii, tipo: string, fecha: string): Promise<FilaEmitido[]> {
  const docs: FilaEmitido[] = [];
  for (let pag = 1; pag <= 5; pag++) {
    const q = new URLSearchParams({ RUT_RECP: '', FOLIO: '', RZN_SOC: '', FEC_DESDE: fecha, FEC_HASTA: fecha, TPO_DOC: tipo, ESTADO: '', ORDEN: '', NUM_PAG: String(pag) });
    const html = (await s.pedir(`${HISTORIAL_EMITIDOS}?${q.toString()}`)).texto;
    if (/no ha seleccionado una Empresa/i.test(html)) throw new ErrorSii('El facturador del SII perdió la empresa seleccionada al leer el historial. No se emitió nada.');
    docs.push(...leerHistorialEmitidos(html));
    const paginas = [...html.matchAll(/[?&]NUM_PAG=(\d+)/g)].map(m => parseInt(m[1], 10));
    if (!paginas.length || pag >= Math.max(...paginas)) break;
  }
  return docs;
}

const rutComparable = (r: string) => (r || '').replace(/[^0-9kK]/g, '').toUpperCase().replace(/^0+/, '');
const esMismoDocumento = (d: FilaEmitido, tipo: string, receptor: string, total: number, fecha: string) =>
  d.tipo === tipo && rutComparable(d.receptorRut) === rutComparable(receptor) && d.monto === total && d.fecha === fecha;

export function conComentarioFirma(xml: string): string {
  if (xml.includes('<!-- O ') || !xml.includes('<Documento ')) return xml;
  return xml.replace('<Documento ', `${COMENTARIO_FIRMA_CENTRAL}\n<Documento `);
}

export type ResultadoEmision =
  | { estado: 'NO_EMITIDA'; error: string; avisos: string[] }
  | { estado: 'DUPLICADO_PROBABLE'; error: string; folioExistente: number; avisos: string[] }
  | { estado: 'EMITIDA'; folio: number; codigo: string; folioPropuesto: number; totales: { neto: number; iva: number; total: number }; avisos: string[] }
  | { estado: 'INCIERTA'; error: string; folioPropuesto: number; avisos: string[] };

/**
 * EMITE una factura en el facturador gratuito del SII. Irreversible: el llamador ya verificó la autorización de la empresa
 * y la confirmación expresa del usuario para ESTE documento (total y receptor). `alAvanzar` deja la huella en Firestore
 * antes de cada paso crítico, para que un corte nunca permita un reintento a ciegas.
 */
export async function emitirFacturaMipyme(
  s: SesionSii, c: any, f: FacturaEntrada, fallbackEmisor: Record<string, string>, claveCertificado: string,
  confirmado: { total: number; receptorRut: string; permitirDuplicado?: boolean },
  alAvanzar: (estado: 'FIRMANDO' | 'ENVIANDO', datos: Record<string, any>) => Promise<void>,
): Promise<ResultadoEmision> {
  // 1) Revisión del SII (igual que la vista previa)
  const prep = await prepararDocumentoMipyme(s, c, f, fallbackEmisor, false);
  if (prep.ok !== true) return { estado: 'NO_EMITIDA', error: String((prep as any).error || 'El SII rechazó el documento.'), avisos: prep.avisos };
  const { ocultos, avisos } = prep as Extract<typeof prep, { ok: true }>;
  const totales = { neto: Number(ocultos.EFXP_MNT_NETO) || 0, iva: Number(ocultos.EFXP_IVA) || 0, total: Number(ocultos.EFXP_MNT_TOTAL) || 0 };
  const receptorSii = `${ocultos.EFXP_RUT_RECEP || ''}-${ocultos.EFXP_DV_RECEP || ''}`;
  const fecha = ocultos.EFXP_FCH_EMIS || f.fecha;
  if (!totales.total || totales.total !== Math.round(confirmado.total)) {
    return { estado: 'NO_EMITIDA', error: `El total que calcula el SII ($${totales.total.toLocaleString('es-CL')}) no es el que confirmaste ($${Math.round(confirmado.total).toLocaleString('es-CL')}). No se emitió nada: revisa y confirma de nuevo.`, avisos };
  }
  if (rutComparable(receptorSii) !== rutComparable(confirmado.receptorRut)) {
    return { estado: 'NO_EMITIDA', error: 'El receptor que devolvió el SII no es el que confirmaste. No se emitió nada.', avisos };
  }
  for (let i = 0; i < f.items.length; i++) {
    const desc = (f.items[i].descripcion || '').replace(/\s+/g, ' ').trim();
    if (!desc) continue;
    const vuelta = (ocultos[`EFXP_DSC_ITEM_${String(i + 1).padStart(2, '0')}`] || '').replace(/\s+/g, ' ').trim();
    if (vuelta !== desc) return { estado: 'NO_EMITIDA', error: `El SII no conservó la descripción del ítem ${i + 1}. No se emitió nada (quita la descripción o avísanos).`, avisos };
  }

  // 2) ¿Ya existe? (un reintento de algo que sí salió)
  const previos = await emitidosDelDia(s, f.tipo, fecha);
  const iguales = previos.filter(d => esMismoDocumento(d, f.tipo, confirmado.receptorRut, totales.total, fecha));
  if (iguales.length && !confirmado.permitirDuplicado) {
    return { estado: 'DUPLICADO_PROBABLE', folioExistente: iguales[0].folio, avisos,
      error: `Ya hay en el SII una factura de hoy para ese receptor por $${totales.total.toLocaleString('es-CL')} (folio ${iguales[0].folio}). No se emitió nada: parece un reintento.` };
  }
  const codigosPrevios = new Set(previos.map(d => d.codigo));

  if (!claveCertificado) return { estado: 'NO_EMITIDA', error: 'Falta la clave del certificado digital (centralizado en el SII) en la configuración de la empresa. No se emitió nada.', avisos };
  const pr = partirRut(s.rutIngreso || '');
  if (!pr.cuerpo) return { estado: 'NO_EMITIDA', error: 'No se sabe con qué persona se ingresó al SII. No se emitió nada.', avisos };

  let folioProp = 0;
  s.permisoEmision = true;
  try {
    // 3) El portal arma el XML y propone folio (no emite)
    await alAvanzar('FIRMANDO', { totales, fecha });
    const firmaHtml = (await s.pedir(`${MIPE}/mipeGenXMLFirma.cgi`, { method: 'POST', body: cuerpoLatin1(Object.entries(ocultos)),
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://www1.sii.cl', referer: `${MIPE}/mipeDisplayPreView.cgi` } })).texto;
    const frm: Record<string, string> = {};
    for (const x of camposFormulario(htmlFormulario(firmaHtml, 'frmSign'))) frm[x.nombre] = x.valor;
    const xml = frm.txtPlainText;
    folioProp = parseInt(frm.EFXP_FOLIO || '', 10) || 0;
    if (!xml || !folioProp) {
      const al = alertaSii(firmaHtml) || /alert\(\s*'([^']*)'/.exec(firmaHtml)?.[1] || '';
      return { estado: 'NO_EMITIDA', error: `El SII no entregó el documento para firmar${al ? `: ${al}` : ''}. No se emitió nada.`, avisos };
    }

    // 4) Certificado centralizado de la persona que ingresó
    const rc = await s.pedir(`${CERT_DIGITAL}?${new URLSearchParams({ rut: pr.cuerpo, dv: pr.dv }).toString()}`);
    let certId = '';
    try { certId = (JSON.parse(rc.texto) || [])[0]?.nombre || ''; } catch { /* no es JSON */ }
    if (!certId) return { estado: 'NO_EMITIDA', error: `La persona ${pr.conGuion} no tiene su certificado digital centralizado en el SII (necesario para firmar desde Gest_OK). No se emitió nada.`, avisos };

    // 5) El SII firma (no emite). UTF-8, como lo hace el navegador del portal.
    const dato = conComentarioFirma(xml);
    const firmado = (await s.pedir(`${MIPE}/postFirmaDigital.cgi`, { method: 'POST',
      body: new URLSearchParams({ nombre: certId, dato, rut: pr.cuerpo, dv: pr.dv, clave: claveCertificado, ...NODO_FIRMA_DTE }).toString(),
      headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', origin: 'https://www1.sii.cl', referer: `${MIPE}/mipeGenXMLFirma.cgi` } })).texto;
    const noAscii = (t: string) => (t.match(/[^\x00-\x7F]/g) || []).join('');
    const pareceFirmado = /<Signature|<DTE/i.test(firmado);
    const conserva = noAscii(xml) === noAscii(firmado.replace(/<Signature[\s\S]*<\/Signature>/i, ''));
    if (!pareceFirmado || !conserva) {
      return { estado: 'NO_EMITIDA', avisos, error: pareceFirmado ? 'El SII firmó un texto distinto (tildes o ñ). No se emitió nada.'
        : `El SII no firmó el documento (suele ser la clave del certificado). No se emitió nada. Respuesta: ${firmado.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160)}` };
    }

    // 6) ENVÍO: desde aquí el documento puede haberse emitido
    await alAvanzar('ENVIANDO', { folioPropuesto: folioProp, totales, fecha });
    let envio = '';
    try {
      envio = (await s.pedir(`${MIPE}/mipeSendXML.cgi`, { method: 'POST',
        body: cuerpoLatin1(Object.entries({ ...frm, nombre: certId, clave: claveCertificado, ...NODO_FIRMA_DTE, txtSignText: firmado })),
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://www1.sii.cl', referer: `${MIPE}/mipeGenXMLFirma.cgi` } })).texto;
    } catch (e: any) {
      return { estado: 'INCIERTA', folioPropuesto: folioProp, avisos, error: `El envío al SII se cortó (${e?.message || e}). El documento PUDO emitirse (folio propuesto ${folioProp}). No reintentes: revisa los emitidos en el SII.` };
    }
    const alerta = /alert\s*\(\s*'((?:[^'\\]|\\.)*)'\s*\)/i.exec(envio)?.[1] || '';
    if (alerta && RECHAZOS_ENVIO.test(alerta)) return { estado: 'NO_EMITIDA', avisos, error: `El SII rechazó el envío: ${decEnt(alerta.replace(/\\n/g, ' '))}. No se emitió.` };
    if (/name=["']frmSign["']/i.test(envio)) return { estado: 'NO_EMITIDA', avisos, error: 'El SII volvió a pedir la firma: el documento no se emitió. Revisa la clave del certificado.' };
  } finally {
    s.permisoEmision = false;
  }

  // 7) Prueba de emisión: la fila nueva en el historial (folio real)
  let ultimo = '';
  for (let intento = 1; intento <= 4; intento++) {
    try {
      const ahora = await emitidosDelDia(s, f.tipo, fecha);
      const nuevos = ahora.filter(d => !codigosPrevios.has(d.codigo) && esMismoDocumento(d, f.tipo, confirmado.receptorRut, totales.total, fecha));
      if (nuevos.length) return { estado: 'EMITIDA', folio: nuevos[0].folio, codigo: nuevos[0].codigo, folioPropuesto: nuevos[0].folio, totales, avisos };
      ultimo = 'el historial aún no muestra el documento';
    } catch (e: any) { ultimo = e?.message || String(e); }
    if (intento < 4) await new Promise(r => setTimeout(r, 3000));
  }
  return { estado: 'INCIERTA', folioPropuesto: folioProp, avisos, error: `El SII recibió el envío pero el documento no aparece todavía en los emitidos (${ultimo}). Folio propuesto ${folioProp}. No reintentes: revisa los emitidos en el SII.` };
}

// ─────────────────────────── Endpoint ───────────────────────────
async function leerCuerpo(req: IncomingMessage): Promise<any> {
  return new Promise(resolve => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch { resolve({}); } }); });
}

/** Respaldo del RCV: SimpleAPI, llamado desde el servidor (nunca desde la pantalla). Una sola puerta al SII para el navegador. */
async function respaldoSimpleApi(req: IncomingMessage, token: string, b: any, motivo: string): Promise<any> {
  const host = String(req.headers['x-forwarded-host'] || req.headers['host'] || '');
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  if (!host) return { success: false, error: motivo };
  try {
    const r = await fetch(`${proto}://${host}/api/sii/rescatar-rcv`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ studyId: b.studyId, companyId: b.companyId, year: Number(b.year), month: String(b.month).padStart(2, '0'), tipo: 'ALL' }),
    });
    const d: any = await r.json().catch(() => null);
    if (!d) return { success: false, error: `${motivo} (el respaldo SimpleAPI no respondió, HTTP ${r.status})` };
    // El respaldo exige certificado digital. Si la empresa no lo tiene, el problema real es la conexión directa
    // (clave tributaria): se informa eso, no "falta el certificado", que confunde.
    if (d.needsCertificate) {
      const sinClave = /no tiene guardada su clave tributaria/i.test(motivo);
      return { success: false, error: sinClave
        ? `${motivo} Guárdala en la configuración de la empresa para rescatar el RCV.`
        : `Esta vez el SII no respondió a la conexión directa (${motivo}).\n\nNo se usó el respaldo porque la empresa no tiene certificado digital, y no lo necesita: normalmente basta con intentar de nuevo en unos segundos.` };
    }
    return { ...d, respaldo: 'SimpleAPI', motivoRespaldo: motivo };
  } catch (e: any) {
    return { success: false, error: `${motivo} (respaldo SimpleAPI: ${e?.message || e})` };
  }
}

/** Factura armada en Gest_OK (cuerpo de la solicitud) en el formato del formulario del SII. */
export function facturaDesdeCuerpo(b: any): FacturaEntrada {
  const f: FacturaEntrada = { tipo: '33', fecha: String(b.fecha || ''), formaPago: (['1', '2', '3'].includes(String(b.formaPago)) ? String(b.formaPago) : '1') as any,
    ciudadEmisor: String(b.ciudadEmisor || ''), receptor: { ...(b.receptor || {}) }, items: (Array.isArray(b.items) ? b.items : []).map((it: any) => ({
      nombre: String(it?.nombre || ''), descripcion: String(it?.descripcion || ''), cantidad: Number(it?.cantidad) || 0, unidad: String(it?.unidad || ''),
      precio: Math.round(Number(it?.precio) || 0), descuentoPct: Number(it?.descuentoPct) || 0 })) };
  for (const k of ['rut', 'razonSocial', 'giro', 'direccion', 'comuna', 'ciudad', 'contacto']) (f.receptor as any)[k] = String((f.receptor as any)[k] || '');
  return f;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const sesiones: SesionSii[] = [];
  let accionUso = '';
  const responder = async (code: number, payload: any) => {
    await cerrarSesiones(sesiones);
    // Contador mensual de qué camino respondió cada consulta (lo ve el Super Admin en Sistema › SII)
    if (accionUso) {
      const via = payload?.respaldo === 'SimpleAPI' ? (payload?.success === false ? 'simpleapiError' : 'simpleapi') : payload?.success ? 'directo' : 'error';
      const mes = new Date().toISOString().slice(0, 7);
      try { await adminDb.collection('systemUsage').doc(`siiConector_${mes}`).set({ mes, [accionUso]: { [via]: FieldValue.increment(1) }, actualizado: new Date().toISOString() }, { merge: true }); }
      catch { /* el contador no puede impedir la respuesta */ }
    }
    if (!payload?.success) console.warn(`[sii-portal] respuesta ${code}: ${payload?.error || ''}`);
    res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(payload));
  };
  console.log('[sii-portal] solicitud recibida');
  if (req.method !== 'POST') return responder(405, { error: 'Method Not Allowed' });
  const token = String(req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
  if (!token) return responder(401, { success: false, error: 'Falta iniciar sesión.' });
  let usuario: any;
  try { usuario = await adminAuth.verifyIdToken(token); } catch { return responder(401, { success: false, error: 'Sesión inválida o vencida.' }); }

  const inicio = Date.now();
  const b: any = await leerCuerpo(req);
  const { accion, studyId, companyId } = b;
  let refEmision: FirebaseFirestore.DocumentReference | null = null;
  try {
    if (!['datos', 'rcv', 'f29', 'xml', 'bhe_pdf', 'factura_preview', 'factura_emitir', 'acuse'].includes(accion)) return responder(400, { success: false, error: 'Acción no reconocida.' });
    accionUso = accion;
    if (!studyId || !companyId) return responder(400, { success: false, error: 'Falta indicar el estudio y la empresa.' });
    if (usuario.role !== 'SUPER_USER' && usuario.studyId !== studyId) return responder(403, { success: false, error: 'No tienes permisos sobre esta empresa.' });
    const comp = await adminDb.collection('studies').doc(String(studyId)).collection('companies').doc(String(companyId)).get();
    if (!comp.exists) return responder(404, { success: false, error: 'Empresa no encontrada.' });
    const c: any = comp.data() || {};
    let sec: any = (await adminDb.collection('companySecrets').doc(String(companyId)).get()).data() || {};
    if (sec.studyId && sec.studyId !== studyId) return responder(403, { success: false, error: 'No tienes permisos sobre las credenciales de esta empresa.' });
    try { sec = await pasarABoveda(comp.ref, String(companyId), String(studyId), c, sec); }
    catch (e: any) { console.error('[sii-portal] no se pudieron pasar las credenciales a la bóveda:', e?.message || e); }
    // FASE 2: emitir exige empresa habilitada por un usuario, rol con permiso, confirmación de ESTE documento y ninguna emisión sin resolver.
    if (accion === 'factura_emitir') {
      if (!['SUPER_USER', 'STUDY_ADMIN', 'ACCOUNTANT'].includes(String(usuario.role || ''))) return responder(403, { success: false, error: 'Tu perfil no puede emitir documentos.' });
      if (c.facturadorFase2?.habilitado !== true) return responder(200, { success: false, error: 'La emisión real no está habilitada para esta empresa (Facturador › Habilitar emisión real).' });
      const conf = b.confirmacion || {};
      const idEm = String(b.idEmision || '').replace(/[^A-Za-z0-9_-]/g, '');
      if (conf.texto !== 'EMITIR' || !Number(conf.total) || !conf.receptorRut || idEm.length < 12) return responder(400, { success: false, error: 'Falta la confirmación expresa del documento. No se emitió nada.' });
      const abiertas = await comp.ref.collection('emisionesDte').where('estado', 'in', ['PREPARANDO', 'FIRMANDO', 'ENVIANDO', 'INCIERTA']).limit(1).get();
      if (!abiertas.empty) {
        const a = abiertas.docs[0].data();
        return responder(200, { success: false, error: `Hay una emisión sin resolver (${a.estado}, ${a.receptor?.razonSocial || ''}, $${Number(a.total || 0).toLocaleString('es-CL')}). Revísala en el SII y márcala como resuelta antes de emitir otra.` });
      }
      refEmision = comp.ref.collection('emisionesDte').doc(idEm);
      try {
        await refEmision.create({ estado: 'PREPARANDO', tipo: '33', receptor: b.receptor || {}, items: b.items || [], fecha: b.fecha || '', total: Number(conf.total),
          confirmadoPor: usuario.email || usuario.uid, confirmadoEn: new Date().toISOString() });
      } catch {
        return responder(200, { success: false, error: 'Este documento ya se intentó emitir (misma confirmación). No se emitió nada de nuevo.' });
      }
    }
    const clave = decryptSecret(sec.claveSiiEncrypted || '');
    if (!c.rut || !clave) {
      if (refEmision) await refEmision.update({ estado: 'NO_EMITIDA', error: 'Sin clave tributaria' });
      const motivo = 'La empresa no tiene guardada su clave tributaria del SII (Configuración de la empresa).';
      if (accion === 'rcv') return responder(200, await respaldoSimpleApi(req, token, b, motivo));
      return responder(200, { success: false, error: motivo });
    }

    let s = new SesionSii(sesiones);
    await s.ingresar(c.rut, clave);
    const nombre = c.name || '';
    let resultado: any;
    if (accion === 'datos') {
      resultado = { datos: await leerDatosEmpresa(s) };
    } else if (accion === 'rcv') {
      const anio = Number(b.year), mes = Number(b.month);
      if (!anio || !mes) return responder(400, { success: false, error: 'Falta el período.' });
      // Mes cerrado: no se vuelve a descargar (misma regla que la sincronización actual)
      const fy: any = (await comp.ref.collection('fiscalPeriods').doc(String(anio)).get()).data();
      if (fy?.months?.[mes] !== 'Abierto' && !b.ignorarCierre) {
        return responder(200, { success: false, periodoCerrado: true, error: `El período ${anio}-${String(mes).padStart(2, '0')} está cerrado. Para actualizarlo, ábrelo en Configuraciones > Períodos Contables.` });
      }
      const guardadas = new Set(Object.keys(((await comp.ref.collection('indices').doc('bhePdf').get()).data() as any)?.ids || {}));
      const errores: string[] = [];
      const intento = async (nombreParte: string, f: () => Promise<any[]>) => { try { return await f(); } catch (e: any) { errores.push(`${nombreParte}: ${e?.message || e}`); return []; } };
      const [ventas, compras, recibidas, terceros] = await Promise.all([
        intento('Ventas', () => leerRcv(s, c.rut, nombre, anio, mes, 'VENTA')),
        intento('Compras', () => leerRcv(s, c.rut, nombre, anio, mes, 'COMPRA')),
        intento('Honorarios', () => leerHonorariosRecibidos(s, c.rut, nombre, anio, mes)),
        intento('Boletas de terceros (BTE)', () => leerBteEmitidas(s, c.rut, nombre, anio, mes, [], guardadas)),
      ]);
      await guardarBte(comp.ref, terceros);
      const honorarios = [...recibidas, ...terceros.map((x: any) => x.doc)];
      const documents = [...ventas, ...compras, ...honorarios];
      if (!documents.length && errores.length >= 3) return responder(200, await respaldoSimpleApi(req, token, b, `El SII no respondió: ${errores.join(' | ')}`));
      resultado = { documents, count: documents.length, source: 'SII_DIRECTO', period: `${anio}-${String(mes).padStart(2, '0')}`,
        resumen: { ventas: ventas.length, compras: compras.length, honorarios: honorarios.length }, apiErrors: errores.length ? errores : undefined };
    } else if (accion === 'xml') {
      const anio = Number(b.year), mes = Number(b.month);
      if (!anio || !mes) return responder(400, { success: false, error: 'Falta el período.' });
      // Unidad del SII de la empresa (va bajo el recuadro de la representación impresa)
      try {
        const de = await leerDatosEmpresa(s);
        if (de.unidadOperativa) await comp.ref.set({ siiUnidadOperativa: de.unidadOperativa }, { merge: true });
      } catch { /* no es indispensable */ }
      // El portal de facturación gratuita lo opera normalmente la persona autorizada, no la cuenta de la empresa
      const ab = await abrirMipyme(s, c, sec);
      if ('error' in ab) return responder(200, { success: false, error: ab.error });
      s = ab.s;
      const cuenta = ab.cuenta;
      const origen: OrigenXml = b.origen === 'recibidos' ? 'RCP' : 'ENV';
      const { documentos, pendientes } = await leerXmlEmitidos(s, c.rut, anio, mes, 240000, origen);
      const col = comp.ref.collection('dteXml');
      let nuevos = 0;
      const indice: Record<string, string> = {};
      for (let i = 0; i < documentos.length; i += 400) {
        const lote = adminDb.batch();
        for (const d of documentos.slice(i, i + 400)) {
          const id = `${partirRut(d.rutEmisor || c.rut).cuerpo}_${d.tipo}_${d.folio}`;
          indice[id] = d.fecha.slice(0, 7);
          lote.set(col.doc(id), { ...d, period: d.fecha.slice(0, 7), origen: 'SII_FACTURADOR_GRATUITO', lado: origen === 'RCP' ? 'RECIBIDO' : 'EMITIDO', descargadoEn: new Date().toISOString() }, { merge: true });
          nuevos++;
        }
        await lote.commit();
      }
      // Índice liviano: la grilla del RCV muestra "Ver" solo en los documentos con XML
      if (Object.keys(indice).length) await comp.ref.collection('indices').doc('dteXml').set({ ids: indice }, { merge: true });
      resultado = { cantidad: nuevos, pendientes, cuenta, lado: origen === 'RCP' ? 'RECIBIDO' : 'EMITIDO', period: `${anio}-${String(mes).padStart(2, '0')}` };
      console.log('[sii-portal] xml', JSON.stringify({ origen, cantidad: nuevos, pendientes: pendientes.length }));
    } else if (accion === 'bhe_pdf') {
      const anio = Number(b.year), desde = Number(b.month), hasta = Number(b.monthHasta) || desde;
      if (!anio || !(desde >= 1 && hasta <= 12 && desde <= hasta)) return responder(400, { success: false, error: 'Falta el período.' });
      const refIndice = comp.ref.collection('indices').doc('bhePdf');
      const yaEstan = new Set(Object.keys(((await refIndice.get()).data() as any)?.ids || {}));
      // Boletas de terceros (BTE) emitidas por la empresa
      const nulasBte: any[] = [], fallasBte: string[] = []; let bajadasBte = 0, vigentesBte = 0;
      for (let mes = desde; mes <= hasta; mes++) {
        try {
          const x = await leerBteEmitidas(s, c.rut, nombre, anio, mes, nulasBte, yaEstan);
          vigentesBte += x.length; bajadasBte += await guardarBte(comp.ref, x);
          x.forEach(({ doc, bte }) => { const id = idBoletaHonorarios(doc.rutEmisor, doc.folio, TIPO_BTE); if (!bte && !yaEstan.has(id)) fallasBte.push(`Terceros N° ${doc.folio}: no se pudo abrir su detalle`); });
        } catch (e: any) { fallasBte.push(`Terceros: ${e?.message || e}`); if (e instanceof ErrorSii && (e.tipo === 'SESION' || e.tipo === 'ESPERA')) break; }
      }
      const r = await bajarPdfHonorarios(s, c.rut, nombre, anio, desde, hasta, yaEstan, async (id, d) => {
        const lote = adminDb.batch();
        lote.set(comp.ref.collection('bhePdf').doc(id), { ...d, descargadoEn: new Date().toISOString() });
        // Índice liviano: la grilla del RCV muestra "Ver" y la glosa sin leer los PDF
        lote.set(refIndice, { ids: { [id]: { p: d.period, g: d.glosa } } }, { merge: true });
        await lote.commit();
      });
      r.bajadas += bajadasBte; r.vigentes += vigentesBte; r.anuladas.push(...nulasBte); r.fallas.push(...fallasBte);
      resultado = r;
      console.log('[sii-portal] bhe_pdf', JSON.stringify({ anio, desde, hasta, bajadas: r.bajadas, vigentes: r.vigentes, sinGlosa: r.sinGlosa, anuladas: r.anuladas.length, fallas: r.fallas.length, seguirEn: r.seguirEn }));
    } else if (accion === 'acuse') {
      // Solo lectura: compras por aceptar o reclamar y estado de las ventas. No acepta ni reclama nada en el SII.
      const anio = Number(b.year), mes = Number(b.month);
      if (!anio || !mes) return responder(400, { success: false, error: 'Falta el período.' });
      resultado = await leerAcuse(s, c.rut, anio, mes, hoyChile());
    } else if (accion === 'factura_emitir') {
      // FASE 2: EMISIÓN REAL, confirmada por el usuario para este documento (validado arriba).
      const f = facturaDesdeCuerpo(b);
      const faltas = validarFactura(f);
      if (faltas.length) { await refEmision!.update({ estado: 'NO_EMITIDA', error: faltas.join(' ') }); return responder(200, { success: false, error: faltas.join(' '), faltas }); }
      let de: any = null;
      try { de = await leerDatosEmpresa(s); } catch { /* opcional */ }
      // Firma el SII con el certificado centralizado de la persona que ingresa: si hay representante, se ingresa con él.
      const rutRep = sec.rutRepresentante || c.dteConfig?.rutRepresentante || c.legalRepRut || '';
      const claveRep = decryptSecret(sec.claveRepresentanteEncrypted || '');
      let cuenta: 'empresa' | 'representante' = 'empresa';
      if (rutRep && claveRep) {
        const s2 = new SesionSii(sesiones);
        await s2.ingresar(rutRep, claveRep);
        if (await seleccionarEmpresaMipyme(s2, c.rut)) { s = s2; cuenta = 'representante'; }
      }
      if (cuenta === 'empresa') {
        const ab = await abrirMipyme(s, c, sec);
        if ('error' in ab) { await refEmision!.update({ estado: 'NO_EMITIDA', error: ab.error }); return responder(200, { success: false, error: ab.error }); }
        s = ab.s; cuenta = ab.cuenta;
      }
      const fallback: Record<string, string> = {
        EFXP_RZN_SOC: de?.razonSocial || c.name || '', EFXP_GIRO_EMIS: c.giro || de?.glosaActividad || '',
        EFXP_DIR_ORIGEN: c.address || c.direccion || (de?.direcciones || [])[0] || '', EFXP_CMNA_ORIGEN: c.comuna || '', EFXP_EMAIL_EMISOR: c.email || de?.email || '',
      };
      const claveCert = decryptSecret(sec.claveCertificadoEncrypted || '');
      let r: ResultadoEmision;
      try {
        r = await emitirFacturaMipyme(s, c, f, fallback, claveCert,
          { total: Number(b.confirmacion.total), receptorRut: String(b.confirmacion.receptorRut), permitirDuplicado: b.confirmacion.permitirDuplicado === true },
          async (estado, datos) => { await refEmision!.update({ estado, ...datos, actualizadoEn: new Date().toISOString() }); });
      } catch (e: any) {
        // Un error antes del envío no emite; si ya se estaba enviando, queda INCIERTA (lo dice la huella).
        const huella = (await refEmision!.get()).data()?.estado;
        r = huella === 'ENVIANDO'
          ? { estado: 'INCIERTA', folioPropuesto: (await refEmision!.get()).data()?.folioPropuesto || 0, avisos: [], error: `Falló a mitad del envío (${e?.message || e}). El documento PUDO emitirse: revisa los emitidos en el SII.` }
          : { estado: 'NO_EMITIDA', avisos: [], error: e?.message || String(e) };
      }
      const fin: Record<string, any> = { estado: r.estado, cuenta, avisos: r.avisos, actualizadoEn: new Date().toISOString() };
      if (r.estado === 'EMITIDA') Object.assign(fin, { folio: r.folio, codigoSii: r.codigo, totales: r.totales, error: '' });
      else Object.assign(fin, { error: (r as any).error || '', folioPropuesto: (r as any).folioPropuesto || 0, folioExistente: (r as any).folioExistente || 0 });
      await refEmision!.update(fin);
      try {
        await comp.ref.collection('facturasSii').add({ estado: r.estado === 'EMITIDA' ? 'EMITIDA' : r.estado, tipo: f.tipo, fecha: f.fecha, formaPago: f.formaPago, ciudadEmisor: f.ciudadEmisor,
          receptor: f.receptor, items: f.items, totales: (r as any).totales || null, folio: (r as any).folio || null, avisos: r.avisos, error: (r as any).error || '',
          idEmision: refEmision!.id, cuenta, creadoPor: usuario.email || usuario.uid, creadoEn: new Date().toISOString() });
      } catch (e: any) { console.warn('[sii-portal] emisión: no se pudo guardar el registro', e?.message); }
      console.log('[sii-portal] factura_emitir', JSON.stringify({ empresa: companyId, estado: r.estado, folio: (r as any).folio || null }));
      if (r.estado !== 'EMITIDA') return responder(200, { success: false, estado: r.estado, error: (r as any).error, avisos: r.avisos, folioPropuesto: (r as any).folioPropuesto || 0 });
      resultado = { estado: 'EMITIDA', folio: r.folio, totales: r.totales, avisos: r.avisos, cuenta };
    } else if (accion === 'factura_preview') {
      // FASE 1: sólo vista previa. No se firma, no se graba borrador y no se emite (URL_PROHIBIDA en SesionSii.pedir).
      const f: FacturaEntrada = { tipo: '33', fecha: String(b.fecha || ''), formaPago: (['1', '2', '3'].includes(String(b.formaPago)) ? String(b.formaPago) : '1') as any,
        ciudadEmisor: String(b.ciudadEmisor || ''), receptor: { ...(b.receptor || {}) }, items: (Array.isArray(b.items) ? b.items : []).map((it: any) => ({
          nombre: String(it?.nombre || ''), descripcion: String(it?.descripcion || ''), cantidad: Number(it?.cantidad) || 0, unidad: String(it?.unidad || ''),
          precio: Math.round(Number(it?.precio) || 0), descuentoPct: Number(it?.descuentoPct) || 0 })) };
      for (const k of ['rut', 'razonSocial', 'giro', 'direccion', 'comuna', 'ciudad', 'contacto']) (f.receptor as any)[k] = String((f.receptor as any)[k] || '');
      const faltas = validarFactura(f);
      if (faltas.length) return responder(200, { success: false, error: faltas.join(' '), faltas });
      let de: any = null;
      try { de = await leerDatosEmpresa(s); } catch { /* sólo para completar datos del emisor si el formulario no los trae */ }
      const ab = await abrirMipyme(s, c, sec);
      if ('error' in ab) return responder(200, { success: false, error: ab.error });
      s = ab.s;
      const fallback: Record<string, string> = {
        EFXP_RZN_SOC: de?.razonSocial || c.name || '', EFXP_GIRO_EMIS: c.giro || de?.glosaActividad || '',
        EFXP_DIR_ORIGEN: c.address || c.direccion || (de?.direcciones || [])[0] || '', EFXP_CMNA_ORIGEN: c.comuna || '', EFXP_EMAIL_EMISOR: c.email || de?.email || '',
      };
      const r = await vistaPreviaFactura(s, c, f, fallback, b.diagnostico !== false);
      try {
        await comp.ref.collection('facturasSii').add({ estado: r.ok ? 'VISTA_PREVIA' : 'RECHAZADA_EN_VISTA_PREVIA', tipo: f.tipo, fecha: f.fecha, formaPago: f.formaPago,
          ciudadEmisor: f.ciudadEmisor, receptor: f.receptor, items: f.items, totales: r.totales, avisos: r.avisos, error: r.ok ? '' : r.error,
          cuenta: ab.cuenta, creadoPor: usuario.email || usuario.uid, creadoEn: new Date().toISOString() });
      } catch (e: any) { console.warn('[sii-portal] factura: no se pudo guardar el registro', e?.message); }
      if (!r.ok) return responder(200, { success: false, error: r.error, avisos: r.avisos, totales: r.totales });
      resultado = { pdfBase64: r.pdfBase64, totales: r.totales, avisos: r.avisos, emisor: r.emisor, cuenta: ab.cuenta };
    } else {
      const anio = Number(b.year) || new Date().getFullYear();
      const hasta = anio === new Date().getFullYear() ? new Date().getMonth() + 1 : 12;
      const todos = await leerF29Anio(s, c.rut, anio, hasta);
      let datos: any = null;
      try { datos = await leerDatosEmpresa(s); } catch { /* sin datos: se asume día 20 */ }
      resultado = { f29: consolidarF29(todos, anio, hasta, { dia20: datos ? datos.f29Dia20 : true, inicio: datos?.inicioActividades || '', termino: datos?.terminoGiro || '' }), todos, anio };
    }
    console.log(`[sii-portal] ${accion} empresa=${companyId} ok en ${Date.now() - inicio} ms`);
    return responder(200, { success: true, ...resultado });
  } catch (e: any) {
    console.warn(`[sii-portal] ${accion} empresa=${companyId} error en ${Date.now() - inicio} ms: ${e?.message}`);
    if (refEmision) {
      // Antes de firmar nada salió al SII: se libera. Si ya estaba firmando o enviando, queda para revisar.
      try {
        const est = (await refEmision.get()).data()?.estado;
        if (est === 'PREPARANDO' || est === 'FIRMANDO') await refEmision.update({ estado: 'NO_EMITIDA', error: e?.message || String(e) });
        else if (est === 'ENVIANDO') await refEmision.update({ estado: 'INCIERTA', error: `Error a mitad de la emisión: ${e?.message || e}` });
      } catch { /* sin base */ }
    }
    if (accion === 'rcv' && studyId && companyId) return responder(200, await respaldoSimpleApi(req, token, b, e?.message || String(e)));
    return responder(200, { success: false, tipoError: e instanceof ErrorSii ? e.tipo : 'INTERNO', error: e?.message || String(e) });
  }
}
