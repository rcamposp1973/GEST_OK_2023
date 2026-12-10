// Instala el formato chileno de fechas en pantalla y PDF (ver fechasChile.ts).
import { jsPDF } from 'jspdf';
import { fechasAChile } from './fechasChile';

const NO_TOCAR = new Set(['INPUT', 'TEXTAREA', 'SCRIPT', 'STYLE', 'NOSCRIPT']);

function dentroDeEditable(n: Node | null): boolean {
  for (let e = n instanceof Element ? n : n?.parentElement; e; e = e.parentElement) {
    if (NO_TOCAR.has(e.tagName) || (e as HTMLElement).isContentEditable || e.hasAttribute('data-sin-fecha-cl')) return true;
  }
  return false;
}

function arreglarNodo(t: Text) {
  const v = t.nodeValue || '';
  if (v.length < 10 || v.indexOf('-') < 0) return;
  const nuevo = fechasAChile(v);
  if (nuevo !== v && !dentroDeEditable(t)) t.nodeValue = nuevo;
}

function recorrer(raiz: Node) {
  if (raiz.nodeType === Node.TEXT_NODE) { arreglarNodo(raiz as Text); return; }
  if (!(raiz instanceof Element) || NO_TOCAR.has(raiz.tagName)) return;
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) arreglarNodo(n as Text);
}

let pdfInstalado = false;
/** PDF: todo texto que se escribe en un PDF (incluidas las tablas) sale con fechas dd/mm/aaaa.
 *  jsPDF define text() en cada documento (no en jsPDF.API): se envuelve al crear cada documento.
 *  (La v1.42.3 lo ponía en jsPDF.API y eso dejaba a todos los PDF sin poder escribir texto.) */
export function instalarFechasEnPdf() {
  if (pdfInstalado) return;
  pdfInstalado = true;
  const conv = (texto: any) => typeof texto === 'string' ? fechasAChile(texto)
    : Array.isArray(texto) ? texto.map(x => (typeof x === 'string' ? fechasAChile(x) : x)) : texto;
  try {
    const api: any = (jsPDF as any).API;
    if (!api || !Array.isArray(api.events)) return;
    api.events.push(['initialized', function (this: any) {
      const original = this.text;
      if (typeof original !== 'function' || original.__fechasCL) return;
      const envuelto = function (this: any, texto: any, ...resto: any[]) {
        let t = texto;
        try { t = conv(texto); } catch { /* si falla la conversión, se escribe tal cual */ }
        return original.call(this, t, ...resto);
      };
      (envuelto as any).__fechasCL = true;
      this.text = envuelto;
    }]);
  } catch { /* sin PDF no pasa nada */ }
}

let instalado = false;
/** Muestra todas las fechas de la pantalla y de los PDF como dd/mm/aaaa. Se llama una vez al iniciar. */
export function instalarFechasChile() {
  if (instalado || typeof document === 'undefined') return;
  instalado = true;

  instalarFechasEnPdf();

  // Pantalla
  const raiz = document.getElementById('root') || document.body;
  recorrer(raiz);
  const obs = new MutationObserver(cambios => {
    for (const c of cambios) {
      if (c.type === 'characterData') arreglarNodo(c.target as Text);
      else c.addedNodes.forEach(n => recorrer(n));
    }
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
}
