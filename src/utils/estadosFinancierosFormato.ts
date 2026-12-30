/**
 * Formato de presentación de los estados financieros (NIC 1): un único modelo de filas que usan
 * la vista previa en pantalla, la impresión y el PDF, para que los tres muestren exactamente lo mismo.
 *
 * Reglas de presentación (práctica chilena):
 *  - Cifras en pesos, sin decimales, con punto de miles; negativos entre paréntesis; cero como "-".
 *  - Estado de situación: Activos (corrientes, no corrientes, total) y luego Patrimonio y pasivos
 *    (pasivos corrientes, no corrientes, total pasivos, patrimonio, total patrimonio, total patrimonio y pasivos).
 *  - Estado de resultados por función: ingresos, costo de ventas, ganancia bruta, gastos, resultado
 *    operacional, resultados financieros y otros, ganancia antes de impuestos, impuesto, ganancia (pérdida).
 *  - Los rubros sin saldo no se muestran. El detalle por cuenta es opcional.
 */
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Company } from '../types';
import { formatearRut } from './rutFormato';
import { ALTO_SOBRE_LINEA, FIRMA_MM, dibujarFirma, lineasFirma, type Firmante } from './firmantes';

export type TipoFila = 'seccion' | 'grupo' | 'rubro' | 'cuenta' | 'subtotal' | 'total' | 'resultado' | 'espacio';
export interface FilaEstado { tipo: TipoFila; texto: string; monto?: number; codigo?: string }

export interface EncabezadoEstado {
  titulo: string;
  subtitulo: string;           // "Al 31 de marzo de 2026" / "Por el período comprendido entre…"
  company: Company;
  /** Quiénes firman y, si el contador lo autorizó en este documento, la imagen de su firma. */
  firmas?: { representante: Firmante; contador: Firmante; imagen?: string };
}

export interface OpcionesFormato { detalleCuentas: boolean; codigos: boolean }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** 1234567 → "1.234.567"; -1234 → "(1.234)"; 0 → "-" */
export function montoEstado(n: number | undefined): string {
  const v = Math.round(Number(n) || 0);
  if (v === 0) return '-';
  const s = Math.abs(v).toLocaleString('es-CL');
  return v < 0 ? `(${s})` : s;
}

/** "2026-03-31" → "31 de marzo de 2026" */
export function fechaLarga(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return iso || '';
  return `${parseInt(m[3], 10)} de ${MESES[parseInt(m[2], 10) - 1]} de ${m[1]}`;
}

export function ultimoDiaMes(anio: number, mes: number): string {
  const d = new Date(anio, mes, 0).getDate();
  return `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// ─────────────────────────── Estado de situación financiera ───────────────────────────

export interface RubroPresentacion { code: string; name: string; total: number; accounts: { code: string; name: string; balance: number }[] }

export interface DatosESF {
  activosCorrientes: RubroPresentacion[];
  activosNoCorrientes: RubroPresentacion[];
  totalActivosCorrientes: number;
  totalActivosNoCorrientes: number;
  totalActivos: number;
  pasivosCorrientes: RubroPresentacion[];
  pasivosNoCorrientes: RubroPresentacion[];
  totalPasivosCorrientes: number;
  totalPasivosNoCorrientes: number;
  totalPasivos: number;
  patrimonioRubros: RubroPresentacion[];
  resultadoEjercicio: number;
  totalPatrimonioNeto: number;
  totalPasivoMasPatrimonio: number;
}

function agregarRubros(filas: FilaEstado[], rubros: RubroPresentacion[], op: OpcionesFormato) {
  rubros.forEach(r => {
    const conSaldo = r.accounts.filter(a => Math.round(a.balance) !== 0);
    if (Math.round(r.total) === 0 && conSaldo.length === 0) return;
    filas.push({ tipo: 'rubro', texto: r.name, monto: r.total, codigo: r.code });
    if (op.detalleCuentas) conSaldo.forEach(a => filas.push({ tipo: 'cuenta', texto: a.name, monto: a.balance, codigo: a.code }));
  });
}

export function filasESF(d: DatosESF, op: OpcionesFormato): FilaEstado[] {
  const f: FilaEstado[] = [];
  f.push({ tipo: 'seccion', texto: 'ACTIVOS' });
  f.push({ tipo: 'grupo', texto: 'Activos corrientes' });
  agregarRubros(f, d.activosCorrientes, op);
  f.push({ tipo: 'subtotal', texto: 'Total activos corrientes', monto: d.totalActivosCorrientes });
  f.push({ tipo: 'grupo', texto: 'Activos no corrientes' });
  agregarRubros(f, d.activosNoCorrientes, op);
  f.push({ tipo: 'subtotal', texto: 'Total activos no corrientes', monto: d.totalActivosNoCorrientes });
  f.push({ tipo: 'total', texto: 'TOTAL ACTIVOS', monto: d.totalActivos });
  f.push({ tipo: 'espacio', texto: '' });
  f.push({ tipo: 'seccion', texto: 'PATRIMONIO Y PASIVOS' });
  f.push({ tipo: 'grupo', texto: 'Pasivos corrientes' });
  agregarRubros(f, d.pasivosCorrientes, op);
  f.push({ tipo: 'subtotal', texto: 'Total pasivos corrientes', monto: d.totalPasivosCorrientes });
  f.push({ tipo: 'grupo', texto: 'Pasivos no corrientes' });
  agregarRubros(f, d.pasivosNoCorrientes, op);
  f.push({ tipo: 'subtotal', texto: 'Total pasivos no corrientes', monto: d.totalPasivosNoCorrientes });
  f.push({ tipo: 'subtotal', texto: 'Total pasivos', monto: d.totalPasivos });
  f.push({ tipo: 'grupo', texto: 'Patrimonio' });
  agregarRubros(f, d.patrimonioRubros, op);
  f.push({ tipo: 'rubro', texto: d.resultadoEjercicio < 0 ? 'Pérdida del ejercicio' : 'Ganancia del ejercicio', monto: d.resultadoEjercicio });
  f.push({ tipo: 'subtotal', texto: 'Total patrimonio', monto: d.totalPatrimonioNeto });
  f.push({ tipo: 'total', texto: 'TOTAL PATRIMONIO Y PASIVOS', monto: d.totalPasivoMasPatrimonio });
  return f;
}

// ─────────────────────────── Estado de resultados por función ───────────────────────────

export interface RubroER { name?: string; total: number; accounts: { account: { code: string; name: string }; total: number }[] }
export interface DatosER {
  rubros: {
    ingresosOperacionales: RubroER; costosVentas: RubroER; gastosRemuneraciones: RubroER; gastosAdministracion: RubroER;
    depreciacionAmort: RubroER; ingresosFinancieros: RubroER; costosFinancieros: RubroER; otrosIngresosOp: RubroER;
    otrosGastosNoOp: RubroER; impuestoRenta: RubroER;
  };
  totals: { grossMargin: number; operatingResult: number; profitBeforeTax: number; netIncome: number };
}

/** signo: +1 suma al resultado (ingresos), -1 resta (costos y gastos: se muestran entre paréntesis). */
function lineaER(f: FilaEstado[], texto: string, r: RubroER, signo: 1 | -1, op: OpcionesFormato, siempre = false) {
  const conSaldo = (r.accounts || []).filter(a => Math.round(a.total) !== 0);
  if (!siempre && Math.round(r.total) === 0 && conSaldo.length === 0) return;
  f.push({ tipo: 'rubro', texto, monto: signo * r.total });
  if (op.detalleCuentas) conSaldo.forEach(a => f.push({ tipo: 'cuenta', texto: a.account.name, codigo: a.account.code, monto: signo * a.total }));
}

export function filasER(d: DatosER, op: OpcionesFormato): FilaEstado[] {
  const r = d.rubros; const t = d.totals;
  const f: FilaEstado[] = [];
  lineaER(f, 'Ingresos de actividades ordinarias', r.ingresosOperacionales, 1, op, true);
  lineaER(f, 'Costo de ventas', r.costosVentas, -1, op);
  f.push({ tipo: 'subtotal', texto: t.grossMargin < 0 ? 'Pérdida bruta' : 'Ganancia bruta', monto: t.grossMargin });
  lineaER(f, 'Gastos por beneficios a los empleados', r.gastosRemuneraciones, -1, op);
  lineaER(f, 'Gastos de administración y distribución', r.gastosAdministracion, -1, op);
  lineaER(f, 'Depreciación y amortización', r.depreciacionAmort, -1, op);
  f.push({ tipo: 'subtotal', texto: 'Resultado operacional', monto: t.operatingResult });
  lineaER(f, 'Otros ingresos', r.otrosIngresosOp, 1, op);
  lineaER(f, 'Otros gastos', r.otrosGastosNoOp, -1, op);
  lineaER(f, 'Ingresos financieros', r.ingresosFinancieros, 1, op);
  lineaER(f, 'Costos financieros', r.costosFinancieros, -1, op);
  f.push({ tipo: 'subtotal', texto: t.profitBeforeTax < 0 ? 'Pérdida antes de impuestos' : 'Ganancia antes de impuestos', monto: t.profitBeforeTax });
  lineaER(f, 'Gasto por impuesto a las ganancias', r.impuestoRenta, -1, op);
  f.push({ tipo: 'resultado', texto: t.netIncome < 0 ? 'PÉRDIDA DEL EJERCICIO' : 'GANANCIA DEL EJERCICIO', monto: t.netIncome });
  return f;
}

// ─────────────────────────── Salidas: HTML (imprimir) y PDF ───────────────────────────

const esc = (s: string) => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function datosEmpresa(c: Company) {
  return {
    nombre: (c.name || '').toUpperCase(),
    rut: formatearRut(c.rut || ''),
    giro: c.giro || '',
    direccion: [c.address, c.comuna].filter(Boolean).join(', '),
  };
}

export const ESTILOS_IMPRESION_ESTADO = `
  @page { size: letter portrait; margin: 16mm 16mm 18mm 16mm; }
  body { font-family: "Helvetica Neue", Arial, sans-serif; color: #111827; font-size: 10.5px; margin: 0; }
  .ef-emp { font-size: 10px; color: #374151; line-height: 1.45; }
  .ef-emp b { color: #111827; font-size: 11px; }
  .ef-tit { text-align: center; margin: 14px 0 2px; font-size: 13px; font-weight: 700; letter-spacing: .02em; }
  .ef-sub { text-align: center; font-size: 10.5px; color: #374151; }
  .ef-cif { text-align: center; font-size: 9px; color: #6b7280; margin-bottom: 12px; }
  table.ef { width: 100%; border-collapse: collapse; }
  table.ef td { padding: 2.5px 4px; border: none; vertical-align: top; }
  table.ef td.m { text-align: right; width: 120px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  table.ef th { text-align: right; font-size: 9px; color: #6b7280; font-weight: 600; border-bottom: 1px solid #9ca3af; padding: 2px 4px; }
  tr.seccion td { font-weight: 700; padding-top: 8px; font-size: 11px; }
  tr.grupo td { font-weight: 700; padding-top: 6px; }
  tr.rubro td:first-child { padding-left: 14px; }
  tr.cuenta td { color: #4b5563; font-size: 9.5px; }
  tr.cuenta td:first-child { padding-left: 30px; }
  tr.subtotal td { font-weight: 700; }
  tr.subtotal td.m { border-top: 1px solid #6b7280; }
  tr.total td, tr.resultado td { font-weight: 700; font-size: 11px; }
  tr.total td.m, tr.resultado td.m { border-top: 1px solid #111827; border-bottom: 3px double #111827; }
  tr.espacio td { height: 8px; }
  .ef-cod { color: #6b7280; font-size: 9px; margin-right: 6px; }
  .ef-firmas { display: flex; justify-content: space-around; margin-top: 32mm; text-align: center; font-size: 9.5px; break-inside: avoid; }
  .ef-firmas > div { width: 38%; border-top: 1px solid #374151; padding-top: 5px; position: relative; }
  .ef-firmas img { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(100% - ${FIRMA_MM.cruce}mm); max-width: ${FIRMA_MM.ancho}mm; max-height: ${FIRMA_MM.alto}mm; }
  .ef-pie { margin-top: 18px; font-size: 8px; color: #9ca3af; text-align: center; }
`;

export function htmlEstado(enc: EncabezadoEstado, filas: FilaEstado[], op: OpcionesFormato): string {
  const e = datosEmpresa(enc.company);
  const cuerpo = filas.map(f => {
    if (f.tipo === 'espacio') return '<tr class="espacio"><td colspan="2"></td></tr>';
    const cod = op.codigos && f.codigo ? `<span class="ef-cod">${esc(f.codigo)}</span>` : '';
    const monto = f.monto === undefined ? '' : montoEstado(f.monto);
    return `<tr class="${f.tipo}"><td>${cod}${esc(f.texto)}</td><td class="m">${monto}</td></tr>`;
  }).join('');
  return `
    <div class="ef-emp"><b>${esc(e.nombre)}</b><br>RUT ${esc(e.rut)}${e.giro ? `<br>${esc(e.giro)}` : ''}${e.direccion ? `<br>${esc(e.direccion)}` : ''}</div>
    <div class="ef-tit">${esc(enc.titulo.toUpperCase())}</div>
    <div class="ef-sub">${esc(enc.subtitulo)}</div>
    <div class="ef-cif">(Cifras en pesos chilenos)</div>
    <table class="ef"><thead><tr><th></th><th>$</th></tr></thead><tbody>${cuerpo}</tbody></table>
    ${enc.firmas ? `<div class="ef-firmas">
      <div><b>Representante legal</b>${lineasFirma(enc.firmas?.representante).map(t => `<br>${esc(t)}`).join('')}</div>
      <div>${enc.firmas?.imagen ? `<img src="${enc.firmas.imagen}" alt="">` : ''}<b>Contador</b>${lineasFirma(enc.firmas?.contador).map(t => `<br>${esc(t)}`).join('')}</div>
    </div>` : ''}
    <div class="ef-pie">Emitido el ${esc(fechaLarga(new Date().toISOString().slice(0, 10)))} · Gest_OK</div>`;
}

export function pdfEstado(enc: EncabezadoEstado, filas: FilaEstado[], op: OpcionesFormato): jsPDF {
  const e = datosEmpresa(enc.company);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 18;

  let y = 16;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(17, 24, 39);
  doc.text(doc.splitTextToSize(e.nombre, W - 2 * M), M, y); y += 4.5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(55, 65, 81);
  doc.text(`RUT ${e.rut}`, M, y); y += 3.8;
  if (e.giro) { const g = doc.splitTextToSize(e.giro, W - 2 * M); doc.text(g, M, y); y += 3.8 * g.length; }
  if (e.direccion) { doc.text(e.direccion, M, y); y += 3.8; }

  y += 5;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(17, 24, 39);
  doc.text(enc.titulo.toUpperCase(), W / 2, y, { align: 'center' }); y += 5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(55, 65, 81);
  doc.text(enc.subtitulo, W / 2, y, { align: 'center' }); y += 4;
  doc.setFontSize(8); doc.setTextColor(107, 114, 128);
  doc.text('(Cifras en pesos chilenos)', W / 2, y, { align: 'center' }); y += 4;

  const body = filas.map(f => {
    const cod = op.codigos && f.codigo ? `${f.codigo}  ` : '';
    const sangria = f.tipo === 'rubro' ? '   ' : f.tipo === 'cuenta' ? '        ' : '';
    return [sangria + cod + f.texto, f.monto === undefined ? '' : montoEstado(f.monto)];
  });

  // Se prueba en una hoja de borrador para que las firmas queden siempre junto a los totales, nunca solas en otra hoja
  const dibujar = (doc: jsPDF, aire: number, bottom: number) => {
  autoTable(doc, {
    startY: y + 1,
    head: [['', '$']],
    body,
    theme: 'plain',
    margin: { left: M, right: M, bottom },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: aire, bottom: aire, left: 1, right: 1 }, textColor: [17, 24, 39] },
    headStyles: { halign: 'right', fontSize: 8, textColor: [107, 114, 128], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 'auto' }, 1: { cellWidth: 38, halign: 'right' } },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const f = filas[data.row.index];
      if (!f) return;
      if (['seccion', 'grupo', 'subtotal', 'total', 'resultado'].includes(f.tipo)) data.cell.styles.fontStyle = 'bold';
      if (f.tipo === 'seccion' || f.tipo === 'total' || f.tipo === 'resultado') data.cell.styles.fontSize = 9.8;
      if (f.tipo === 'seccion' || f.tipo === 'grupo') data.cell.styles.cellPadding = { top: aire * 2.9, bottom: aire, left: 1, right: 1 };
      if (f.tipo === 'cuenta') { data.cell.styles.fontSize = 8.2; data.cell.styles.textColor = [75, 85, 99]; }
      if (f.tipo === 'espacio') data.cell.styles.minCellHeight = 3;
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 1) return;
      const f = filas[data.row.index];
      if (!f) return;
      const x1 = data.cell.x + 4, x2 = data.cell.x + data.cell.width;
      if (f.tipo === 'subtotal') { doc.setDrawColor(107, 114, 128); doc.setLineWidth(0.2); doc.line(x1, data.cell.y, x2, data.cell.y); }
      if (f.tipo === 'total' || f.tipo === 'resultado') {
        doc.setDrawColor(17, 24, 39); doc.setLineWidth(0.3);
        doc.line(x1, data.cell.y, x2, data.cell.y);
        const yb = data.cell.y + data.cell.height;
        doc.line(x1, yb, x2, yb); doc.line(x1, yb + 0.8, x2, yb + 0.8);
      }
    },
  });

  return { fin: Number((doc as any).lastAutoTable?.finalY || y), hojas: doc.getNumberOfPages() };
  };
  const BAJO_LINEA = enc.firmas ? 26 : 15, sobre = enc.firmas ? ALTO_SOBRE_LINEA + 1 : 5; // mm bajo la línea (nombre, RUT y pie) y sobre ella (la firma)
  const probar = (aire: number, bottom: number) => dibujar(new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' }), aire, bottom);
  const cabe = (r: { fin: number }) => r.fin <= H - BAJO_LINEA - sobre;
  const unaHoja = [0.9, 0.7, 0.5, 0.3].find(a => { const r = probar(a, 20); return r.hojas === 1 && cabe(r); });
  const { fin } = unaHoja !== undefined ? dibujar(doc, unaHoja, 20) : dibujar(doc, 0.9, cabe(probar(0.9, 20)) ? 20 : BAJO_LINEA + sobre);

  if (enc.firmas) {
  const fy = fin + sobre;
  doc.setDrawColor(55, 65, 81); doc.setLineWidth(0.3);
  const c1 = W * 0.28, c2 = W * 0.72;
  dibujarFirma(doc, enc.firmas?.imagen, c2, fy);
  doc.line(c1 - 32, fy, c1 + 32, fy); doc.line(c2 - 32, fy, c2 + 32, fy);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(17, 24, 39);
  doc.text('Representante legal', c1, fy + 4, { align: 'center' });
  doc.text('Contador', c2, fy + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(75, 85, 99);
  lineasFirma(enc.firmas?.representante).forEach((t, i) => doc.text(t, c1, fy + 8 + 4 * i, { align: 'center' }));
  lineasFirma(enc.firmas?.contador).forEach((t, i) => doc.text(t, c2, fy + 8 + 4 * i, { align: 'center' }));
  }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7); doc.setTextColor(156, 163, 175);
    doc.text(`${e.nombre} · ${enc.titulo} · Página ${i} de ${n}`, W / 2, H - 8, { align: 'center' });
  }
  return doc;
}

export function nombreArchivoEstado(prefijo: string, company: Company, sufijo: string): string {
  const rut = (company.rut || '').replace(/[^0-9kK]/g, '');
  return `${prefijo}_${rut}_${sufijo}.pdf`;
}
