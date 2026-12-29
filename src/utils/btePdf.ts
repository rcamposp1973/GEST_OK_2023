import { jsPDF } from 'jspdf';
import type { BoletaTerceros } from './boletaHonorariosPdf';

/** Code 39, el código de barras que usa el SII en estas boletas. 1 = ancho; se alternan barra y espacio. */
const CODE39: Record<string, string> = {
  '0': '000110100', '1': '100100001', '2': '001100001', '3': '101100000', '4': '000110001', '5': '100110000', '6': '001110000', '7': '000100101', '8': '100100100', '9': '001100100',
  A: '100001001', B: '001001001', C: '101001000', D: '000011001', E: '100011000', F: '001011000', '*': '010010100',
};
function codigoBarras(d: jsPDF, codigo: string, centro: number, y: number, ancho: number, alto: number) {
  const cs = [...`*${codigo.toUpperCase()}*`];
  if (!cs.every(c => CODE39[c])) return;
  const ANCHA = 2.5, modulo = ancho / (cs.length * (6 + 3 * ANCHA) + cs.length - 1);
  let x = centro - ancho / 2;
  d.setFillColor(0, 0, 0);
  cs.forEach(c => { [...CODE39[c]].forEach((w, i) => { const a = (w === '1' ? ANCHA : 1) * modulo; if (i % 2 === 0) d.rect(x, y, a, alto, 'F'); x += a; }); x += modulo; });
}

/** Boleta de prestación de servicios de terceros en PDF, con el mismo formato y datos con que la muestra el SII (que no entrega PDF de ellas). */
export function pdfBoletaTerceros(b: BoletaTerceros): Blob {
  const d = new jsPDF({ unit: 'mm', format: 'letter' }), $ = (n: number) => n.toLocaleString('es-CL');
  const X = 20, W = 176, D = X + W, col = D - 30;
  const texto = (s: string, x: number, y: number, o: { negrita?: boolean; tam?: number; al?: 'left' | 'center' | 'right'; ancho?: number } = {}) => {
    d.setFont('helvetica', o.negrita ? 'bold' : 'normal').setFontSize(o.tam || 10);
    const ls = d.splitTextToSize(s, o.ancho || W); d.text(ls, x, y, { align: o.al || 'left' }); return ls.length * (o.tam || 10) * 0.42;
  };
  const rotulo = (r: string, v: string, x: number, y: number, ancho: number) => {
    texto(r, x, y, { negrita: true }); const w = d.getTextWidth(`${r} `);
    d.setFont('helvetica', 'normal'); const ls: string[] = d.splitTextToSize(v, ancho - w); d.text(ls[0] || '', x + w, y);
    const resto = v.slice((ls[0] || '').length).trim(); return resto ? 4.5 + texto(resto, x, y + 4.5, { ancho }) : 4.5;
  };
  const arriba = 18; let y = arriba + 8;
  (b.emisor.length ? b.emisor : []).forEach((l, i) => { y += texto(l, X + 58, y, { al: 'center', ancho: 108, negrita: i < 2 }) + 0.3; });
  d.rect(D - 62, arriba + 4, 58, 24);
  texto('BOLETA DE PRESTACION DE SERVICIOS DE TERCEROS ELECTRONICA', D - 33, arriba + 9, { al: 'center', ancho: 52 }); texto(`N° ${b.folio}`, D - 33, arriba + 24, { al: 'center', negrita: true });
  y = Math.max(y, arriba + 32) + 5;
  rotulo('Fecha:', b.fecha.split('-').reverse().join('/'), D - 60, y, 56); y += 6;
  rotulo('Rut:', b.rut, D - 60, y, 56); y += Math.max(6, rotulo('Señores:', b.nombre, X + 3, y, 108) + 1.5);
  if (b.domicilio) y += rotulo('Domicilio:', b.domicilio, X + 3, y, 108) + 1.5;
  y += 6; texto('Por atención profesional:', X + 3, y); y += 3;
  const inicio = y; texto('Prestación', X + (col - X) / 2, y + 4.5, { al: 'center' }); texto('Valor', (col + D - 3) / 2, y + 4.5, { al: 'center' }); y += 6.5; d.line(X + 1, y, D - 3, y);
  const alto = Math.max(6.5, texto(b.servicios || ' ', X + 3, y + 4.5, { ancho: col - X - 6 }) + 2.3); texto($(b.bruto), D - 5, y + 4.5, { al: 'right' }); y += alto;
  d.rect(X + 1, inicio, W - 4, y - inicio); d.line(col, inicio, col, y);
  ([['Total Honorarios:', b.bruto], [`${b.tasa ? `${b.tasa}% ` : ''}Impuesto Retenido:`, b.retencion], ['Total:', b.liquido]] as [string, number][]).forEach(([k, v]) => { d.rect(col, y, D - 3 - col, 6.5); texto(k, col - 2, y + 4.5, { al: 'right', negrita: true }); texto($(v), D - 5, y + 4.5, { al: 'right' }); y += 6.5; });
  const c = X + W / 2; y += 14;
  if (b.emitida) { texto(`Fecha / Hora Emisión: ${b.emitida}`, c, y, { al: 'center' }); y += 4; }
  if (b.codigo) { codigoBarras(d, b.codigo, c, y, 110, 12); y += 16; texto(b.codigo, c, y, { al: 'center', tam: 9 }); y += 6; }
  if (b.resolucion) { texto(b.resolucion, c, y, { al: 'center' }); y += 5.5; }
  texto('Verifique este documento en www.sii.cl', c, y, { al: 'center' }); y += 5;
  d.rect(X, arriba, W, y - arriba);
  texto('Copia en PDF de la boleta publicada por el SII.', c, y + 5, { al: 'center', tam: 7.5 });
  return d.output('blob');
}
