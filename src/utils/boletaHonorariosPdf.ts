/**
 * Boletas de honorarios electrónicas: identificación del PDF guardado y lectura de su glosa.
 * Sin dependencias: lo usan la pantalla y el servidor.
 */

/** Código SII de la boleta de prestación de servicios de terceros (BTE): la emite la empresa a quien le presta el servicio, y retiene. */
export const TIPO_BTE = '71';

/** Id del documento guardado: RUT del prestador (sin dígito verificador) y folio. Las BTE usan folios de la empresa y van aparte. */
export const idBoletaHonorarios = (rutPrestador: unknown, folio: unknown, tipoDoc?: unknown) =>
  `${String(tipoDoc ?? '') === TIPO_BTE ? 'T_' : ''}${String(rutPrestador || '').replace(/[^0-9kK]/g, '').slice(0, -1)}_${String(folio ?? '').replace(/[^0-9]/g, '')}`;

export interface BoletaTerceros {
  folio: string; fecha: string; rut: string; nombre: string; domicilio: string; servicios: string; bruto: number; retencion: number; liquido: number;
  tasa: string; codigo: string; nula: boolean; emisor: string[];
}
const ENTIDADES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', deg: '°', ordm: 'º', ntilde: 'ñ', Ntilde: 'Ñ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', uuml: 'ü', Uuml: 'Ü' };
/** Texto visible de una página, una línea por celda o bloque. */
export function lineasDeHtml(html: string): string[] {
  return html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(b|strong|font|span|i|u|a|small)\b[^>]*>/gi, '').replace(/[\r\n\t]+/g, ' ').replace(/<[^>]+>/g, '\n')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&(\w+);/g, (m, e) => ENTIDADES[e] ?? m)
    .replace(/\u00a0/g, ' ').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
const pesos = (t?: string) => Number(String(t || '').replace(/\D/g, '')) || 0;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Lee una BTE desde su página del SII. Devuelve null si falta un dato o los montos no cuadran: no se completa nada. */
export function leerBoletaTerceros(html: string, rutEmpresa: string): BoletaTerceros | null {
  const ls = lineasDeHtml(html), t = ls.join('\n');
  const folio = /ELECTR[OÓ]NICA\s*N\s*[°º.]*\s*([\d.]+)/i.exec(t)?.[1]?.replace(/\D/g, '');
  const f = /Fecha\s*:\s*(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:del?\s+)?(\d{4})/i.exec(t);
  const mes = f ? MESES.indexOf(f[2].toLowerCase().replace('setiembre', 'septiembre')) + 1 : 0;
  const limpio = (r: string) => r.replace(/[^0-9kK]/g, '').toUpperCase();
  const rut = [...t.matchAll(/\bRut\s*:\s*([\d.]+\s*-\s*[\dkK])/gi)].map(m => m[1].replace(/[\s.]/g, '').toUpperCase()).filter(r => limpio(r) !== limpio(rutEmpresa)).pop();
  const nombre = /Se(?:ñ|n)or(?:es|\(es\))?\s*:\s*([^\n]+)/i.exec(t)?.[1]?.trim();
  const bruto = pesos(/Total\s+Honorarios\s*:?\s*\$?\s*([\d.]+)/i.exec(t)?.[1]);
  const ret = /([\d.,]+)\s*%\s*Impuesto\s+Retenido\s*:?\s*\$?\s*([\d.]+)/i.exec(t);
  const retencion = pesos(ret?.[2]);
  const liquido = pesos(/Impuesto\s+Retenido[\s\S]*?\bTotal\s*:?\s*\$?\s*([\d.]+)/i.exec(t)?.[1]);
  if (!folio || !f || !mes || !rut || !nombre || !bruto || Math.abs(bruto - retencion - liquido) > 1) return null;
  const titulo = ls.findIndex(l => /BOLETA DE PRESTACI/i.test(l));
  const servicios = glosaDeBoleta(ls.filter(l => !/^(prestaci[oó]n|valor)$/i.test(l)).map(l => (/^\d{1,3}$/.test(l) ? `$ ${l}` : l)));
  const cuerpo = limpio(rutEmpresa).slice(0, -1);
  return {
    folio, fecha: `${f[3]}-${String(mes).padStart(2, '0')}-${f[1].padStart(2, '0')}`, rut, nombre, domicilio: /Domicilio\s*:\s*([^\n]+)/i.exec(t)?.[1]?.trim() || '',
    servicios, bruto, retencion, liquido, tasa: ret?.[1] || '', codigo: new RegExp(`\\b0?${cuerpo}\\d{8,14}\\b`).exec(t)?.[0] || '',
    nula: /\bANULAD[AO]\b|\bNUL[AO]\b/i.test(t), emisor: titulo > 0 ? ls.slice(0, titulo).slice(0, 8) : [],
  };
}

export interface FilaBte { codigo: string; folio: string; nula: boolean; fecha: string; rut: string; nombre: string; bruto: number; retencion: number; liquido: number }
export interface InformeBte { paginas: number; vigentes: number; anuladas: number; filas: FilaBte[]; bruto: number; retencion: number; liquido: number }
/** Informe mensual de BTE emitidas. null si la página no es el informe (o el mes no tiene movimientos). */
export function leerInformeBte(html: string): InformeBte | null {
  const t = lineasDeHtml(html).join('\n'), n = (r: RegExp) => { const m = r.exec(t); return m ? pesos(m[1]) : null; };
  const vigentes = n(/Boletas\s+Vigentes\s*:\s*([\d.]+)/i), anuladas = n(/Boletas\s+Anuladas\s*:\s*([\d.]+)/i);
  if (vigentes === null || anuladas === null) return null;
  const celdas = (fila: string) => fila.split(/<td\b/i).slice(1).map(c => lineasDeHtml(`<td${c}`).join(' '));
  const filas: FilaBte[] = []; let tot = [0, 0, 0];
  html.split(/<tr\b/i).forEach(fila => {
    const c = celdas(fila), codigo = /bte_indiv_cons3\?(C[0-9A-Z]+)/i.exec(fila)?.[1]; // el código puede llevar letras
    if (codigo && c.length >= 12) {
      const [d, m, a] = c[6].split(/[-/]/);
      filas.push({ codigo, folio: c[1].replace(/\D/g, ''), nula: !/^VIG/i.test(c[2]), fecha: `${a}-${m}-${d}`, rut: c[7].replace(/[\s.]/g, '').toUpperCase(), nombre: c[8], bruto: pesos(c[9]), retencion: pesos(c[10]), liquido: pesos(c[11]) });
    } else if (/Totales/i.test(c[0] || '') && c.length >= 4) tot = c.slice(-3).map(pesos);
  });
  return { paginas: Number(/P[^\n]{1,3}gina\s+\d+\s+de\s+(\d+)/i.exec(t)?.[1]) || 1, vigentes, anuladas, filas, bruto: tot[0], retencion: tot[1], liquido: tot[2] };
}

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
