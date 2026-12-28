import { jsPDF } from 'jspdf';
import type { BoletaTerceros } from './boletaHonorariosPdf';

/** Versión en PDF de una boleta de prestación de servicios de terceros, con los datos leídos de su página en el SII (el SII no entrega PDF de ellas). */
export function pdfBoletaTerceros(b: BoletaTerceros): Blob {
  const d = new jsPDF({ unit: 'mm', format: 'letter' }), $ = (n: number) => n.toLocaleString('es-CL');
  const texto = (s: string, x: number, y: number, o: { negrita?: boolean; tam?: number; al?: 'left' | 'center' | 'right'; ancho?: number } = {}) => {
    d.setFont('helvetica', o.negrita ? 'bold' : 'normal').setFontSize(o.tam || 9);
    const ls = d.splitTextToSize(s, o.ancho || 180); d.text(ls, x, y, { align: o.al || 'left' }); return ls.length * (o.tam || 9) * 0.42;
  };
  let y = 26;
  b.emisor.forEach((l, i) => { y += texto(l, 75, y, { al: 'center', ancho: 105, negrita: i < 2 }); });
  d.rect(136, 20, 58, 24); texto('BOLETA DE PRESTACION DE SERVICIOS DE TERCEROS ELECTRONICA', 165, 26, { al: 'center', ancho: 52, negrita: true }); texto(`N° ${b.folio}`, 165, 40, { al: 'center', negrita: true, tam: 11 });
  y = Math.max(y, 50) + 6;
  texto(`Fecha: ${b.fecha.split('-').reverse().join('/')}`, 136, y); y += 6;
  texto(`Señores: ${b.nombre}`, 18, y, { ancho: 112 }); texto(`Rut: ${b.rut}`, 136, y); y += 6;
  if (b.domicilio) { texto(`Domicilio: ${b.domicilio}`, 18, y); y += 6; }
  y += 6; texto('Por atención profesional:', 18, y); y += 3;
  const inicio = y; texto('Prestación', 85, y + 5, { al: 'center', negrita: true }); texto('Valor', 176, y + 5, { al: 'center', negrita: true }); d.line(18, y + 7, 194, y + 7); y += 12;
  const alto = texto(b.servicios || '-', 20, y, { ancho: 132 }); texto($(b.bruto), 192, y, { al: 'right' }); y += alto + 2;
  d.rect(18, inicio, 176, y - inicio); d.line(158, inicio, 158, y); y += 6;
  ([['Total Honorarios:', b.bruto], [`${b.tasa ? `${b.tasa}% ` : ''}Impuesto Retenido:`, b.retencion], ['Total:', b.liquido]] as [string, number][]).forEach(([k, v]) => { texto(k, 156, y, { al: 'right', negrita: true }); texto($(v), 192, y, { al: 'right' }); y += 6; });
  y += 10; if (b.codigo) { texto(`Código de verificación: ${b.codigo}`, 105, y, { al: 'center' }); y += 6; }
  texto('Representación hecha por el sistema con los datos de la boleta en el SII. Verifique este documento en www.sii.cl', 105, y, { al: 'center', tam: 8 });
  return d.output('blob');
}
