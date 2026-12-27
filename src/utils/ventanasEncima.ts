/**
 * Regla de todo el sistema: la última ventana que se abre queda encima de las que ya están abiertas.
 *
 * Cada ventana trae su propio nivel (z-50, z-[90]…), así que una confirmación abierta desde otra ventana podía quedar
 * detrás. Aquí se observa la página y, si la ventana nueva quedaría tapada, se sube sobre la más alta.
 * No se tocan los fondos invisibles que cierran menús (vacíos) ni los avisos de sistema, que ya van arriba de todo.
 */
const NIVEL_VENTANA = 50, NIVEL_SISTEMA = 200;
const SELECTOR = '.fixed.inset-0';
const nivel = (e: Element) => Number(getComputedStyle(e).zIndex) || 0;
const visible = (e: Element) => getComputedStyle(e).display !== 'none';
const esVentana = (e: Element) => e.childElementCount > 0 && nivel(e) >= NIVEL_VENTANA && nivel(e) < NIVEL_SISTEMA;

export function mantenerUltimaVentanaEncima(raiz: HTMLElement = document.body): () => void {
  const obs = new MutationObserver(cambios => {
    const nuevas = new Set<HTMLElement>();
    cambios.forEach(c => c.addedNodes.forEach(n => {
      if (!(n instanceof HTMLElement)) return;
      if (n.matches(SELECTOR)) nuevas.add(n);
      n.querySelectorAll<HTMLElement>(SELECTOR).forEach(x => nuevas.add(x));
    }));
    nuevas.forEach(v => {
      if (!v.isConnected || !esVentana(v)) return;
      const abiertas = [...raiz.querySelectorAll(SELECTOR)].filter(o => o !== v && !nuevas.has(o as HTMLElement) && !o.contains(v) && !v.contains(o) && visible(o) && esVentana(o));
      const tope = Math.max(0, ...abiertas.map(nivel));
      if (tope >= nivel(v)) v.style.zIndex = String(Math.min(tope + 1, NIVEL_SISTEMA - 1));
    });
  });
  obs.observe(raiz, { childList: true, subtree: true });
  return () => obs.disconnect();
}
