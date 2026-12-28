/**
 * Boletas de honorarios electrónicas: identificación del PDF guardado y lectura de su glosa.
 * Sin dependencias: lo usan la pantalla y el servidor.
 */

/** Id del PDF guardado: RUT del emisor (sin dígito verificador) y folio. */
export const idBoletaHonorarios = (rutEmisor: unknown, folio: unknown) =>
  `${String(rutEmisor || '').replace(/[^0-9kK]/g, '').slice(0, -1)}_${String(folio ?? '').replace(/[^0-9]/g, '')}`;

/** Texto del PDF en líneas: une los trozos que están a la misma altura, de izquierda a derecha. */
export function lineasDePdf(items: { str?: string; transform?: number[] }[]): string[] {
  const filas: { y: number; t: { x: number; s: string }[] }[] = [];
  items.forEach(i => {
    if (!i.str?.trim() || !i.transform) return;
    const x = i.transform[4], y = i.transform[5];
    const f = filas.find(r => Math.abs(r.y - y) <= 3);
    if (f) f.t.push({ x, s: i.str }); else filas.push({ y, t: [{ x, s: i.str }] });
  });
  return filas.sort((a, b) => b.y - a.y).map(f => f.t.sort((a, b) => a.x - b.x).map(t => t.s).join(' ').replace(/\s+/g, ' ').trim());
}

/**
 * Glosa de la boleta: lo escrito entre "Por atención profesional" y "Total honorarios", sin los montos.
 * Una línea sin monto continúa la siguiente. Si el PDF no trae esas marcas devuelve '': no se inventa.
 */
export function glosaDeBoleta(lineas: string[]): string {
  const desde = lineas.findIndex(l => /atenci[oó]n\s+profesional/i.test(l));
  const hasta = lineas.findIndex((l, i) => i > desde && /total\s+(de\s+)?honorarios/i.test(l));
  if (desde < 0 || hasta < 0) return '';
  const cuerpo = [lineas[desde].replace(/^.*atenci[oó]n\s+profesional\s*:?/i, ''), ...lineas.slice(desde + 1, hasta)];
  const MONTO = /\s*(?:\$\s*\d[\d.]*|\b\d{1,3}(?:\.\d{3})+)\s*$/;
  const servicios: string[] = []; let parcial = '';
  cuerpo.forEach(l => {
    const texto = l.replace(MONTO, '').replace(/\$\s*$/, '').trim();
    parcial = `${parcial} ${texto}`.trim();
    if (MONTO.test(l) && parcial) { servicios.push(parcial); parcial = ''; }
  });
  if (parcial) servicios.push(parcial);
  return [...new Set(servicios)].join('; ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Concepto para la glosa del comprobante, en mayúsculas como el resto y sin cortar palabras. */
export function conceptoDeBoleta(glosa: string, max = 80): string {
  const g = String(glosa || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (g.length <= max) return g;
  const corte = g.slice(0, max + 1).lastIndexOf(' ');
  return g.slice(0, corte > max / 2 ? corte : max).trim();
}
