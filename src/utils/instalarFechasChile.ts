// Instala el formato chileno de fechas en pantalla y PDF (ver fechasChile.ts).
import jsPDF from 'jspdf';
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

let instalado = false;
/** Muestra todas las fechas de la pantalla y de los PDF como dd/mm/aaaa. Se llama una vez al iniciar. */
export function instalarFechasChile() {
  if (instalado || typeof document === 'undefined') return;
  instalado = true;

  // PDF: todo texto que se escribe en un PDF (incluidas las tablas) pasa por aquí
  try {
    const api: any = (jsPDF as any).API;
    const original = api.text;
    api.text = function (texto: any, ...resto: any[]) {
      const conv = typeof texto === 'string' ? fechasAChile(texto)
        : Array.isArray(texto) ? texto.map(x => (typeof x === 'string' ? fechasAChile(x) : x)) : texto;
      return original.call(this, conv, ...resto);
    };
  } catch { /* sin PDF no pasa nada */ }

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
