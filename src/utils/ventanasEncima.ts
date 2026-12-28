/**
 * Reglas de todo el sistema para las ventanas.
 *
 * 1. Ninguna ventana se sale de la pantalla: si su contenido es más alto, se desplaza por dentro y su cabecera (título y
 *    botón Cerrar) queda siempre a la vista. Ver `ajustarVentana`.
 * 2. La última ventana que se abre queda encima de las que ya están abiertas.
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

/** Cuadro de la ventana: el primer hijo con forma de tarjeta (fondo propio y bordes redondeados), directo o un nivel adentro. */
function cuadroDe(ventana: HTMLElement): HTMLElement | null {
  const esCuadro = (e: HTMLElement) => { const c = getComputedStyle(e); return !['absolute', 'fixed'].includes(c.position) && parseFloat(c.borderTopLeftRadius) > 0 && c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.backgroundColor !== 'transparent'; };
  const hijos = [...ventana.children].filter((e): e is HTMLElement => e instanceof HTMLElement);
  return hijos.find(esCuadro) || hijos.flatMap(h => [...h.children].filter((e): e is HTMLElement => e instanceof HTMLElement)).find(esCuadro) || null;
}
const seDesplaza = (e: Element) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowY);

/** Limita el alto de la ventana a la pantalla y fija su cabecera arriba cuando hay que desplazarse. */
export function ajustarVentana(ventana: HTMLElement): void {
  const cuadro = cuadroDe(ventana);
  if (!cuadro) return;
  if (!cuadro.dataset.altoAjustado) {
    const m = getComputedStyle(cuadro), v = getComputedStyle(ventana);
    const disponible = window.innerHeight - parseFloat(v.paddingTop) - parseFloat(v.paddingBottom);
    if (cuadro.offsetHeight + (parseFloat(m.marginTop) || 0) + (parseFloat(m.marginBottom) || 0) <= disponible + 1 && cuadro.scrollHeight <= cuadro.clientHeight + 1) return;
    // Las que ya limitan su alto por dentro se respetan
    if (cuadro.offsetHeight > disponible + 1 || (!seDesplaza(cuadro) && m.maxHeight === 'none')) {
      cuadro.style.maxHeight = `calc(100dvh - ${Math.ceil(parseFloat(v.paddingTop) + parseFloat(v.paddingBottom))}px)`;
      cuadro.style.marginTop = cuadro.style.marginBottom = '0px';
      cuadro.style.overflowY = 'auto';
      cuadro.dataset.altoAjustado = 'si';
    } else if (!seDesplaza(cuadro)) return;
  }
  if (!seDesplaza(cuadro) || cuadro.scrollHeight <= cuadro.clientHeight + 1) return;
  const cabecera = [...cuadro.children].find((e): e is HTMLElement => e instanceof HTMLElement && !['absolute', 'fixed'].includes(getComputedStyle(e).position));
  if (!cabecera || cabecera === cuadro.lastElementChild || cabecera.offsetHeight > window.innerHeight * 0.35 || cabecera.dataset.cabeceraFija) return;
  const c = getComputedStyle(cabecera);
  cabecera.style.position = 'sticky'; cabecera.style.top = '0px'; cabecera.style.zIndex = '30'; cabecera.style.flexShrink = '0';
  if (['rgba(0, 0, 0, 0)', 'transparent'].includes(c.backgroundColor)) {
    // Sin fondo propio: toma el del cuadro y tapa también el margen interior, para que el contenido no asome por los lados
    const p = getComputedStyle(cuadro), lado = parseFloat(p.paddingLeft), alto = parseFloat(p.paddingTop), fondo = p.backgroundColor;
    cabecera.style.backgroundColor = fondo;
    cabecera.style.boxShadow = [[-lado, 0], [lado, 0], [0, 8], [0, -alto], [-lado, -alto], [lado, -alto]].map(([x, y]) => `${x}px ${y}px 0 ${fondo}`).join(', ');
  }
  cabecera.dataset.cabeceraFija = 'si';
  // Los títulos de tabla que ya se fijaban arriba quedan debajo de la cabecera
  cuadro.querySelectorAll<HTMLElement>('.sticky.top-0').forEach(t => {
    let d = t.parentElement; while (d && d !== cuadro && !seDesplaza(d)) d = d.parentElement;
    if (d === cuadro && !cabecera.contains(t)) t.style.top = `${cabecera.offsetHeight}px`;
  });
}

export function mantenerUltimaVentanaEncima(raiz: HTMLElement = document.body): () => void {
  let pendiente = 0;
  const ajustar = () => { pendiente = 0; raiz.querySelectorAll<HTMLElement>(SELECTOR).forEach(v => { if (esVentana(v) && visible(v)) ajustarVentana(v); }); };
  const pedirAjuste = () => { if (!pendiente) pendiente = requestAnimationFrame(ajustar); };
  window.addEventListener('resize', pedirAjuste);
  const obs = new MutationObserver(cambios => {
    pedirAjuste();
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
  return () => { obs.disconnect(); window.removeEventListener('resize', pedirAjuste); cancelAnimationFrame(pendiente); };
}
