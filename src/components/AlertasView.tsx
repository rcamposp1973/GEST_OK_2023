import React from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Download } from 'lucide-react';
import type { Alerta } from '../utils/alertas';
import { formatearRut } from '../utils/rutFormato';

// BASE COMÚN · Alertas de la empresa: lo pendiente, ordenado por urgencia, con acceso directo al módulo que lo resuelve.

const ESTILO: Record<Alerta['gravedad'], string> = {
  ALTA: 'border-rose-200 bg-rose-50 text-rose-900',
  MEDIA: 'border-amber-200 bg-amber-50 text-amber-900',
  INFO: 'border-slate-200 bg-slate-50 text-slate-800',
};
const ETIQUETA: Record<Alerta['gravedad'], string> = { ALTA: 'Urgente', MEDIA: 'Pendiente', INFO: 'Para revisar' };

/** PDF de alertas: para enviar al cliente o dejar respaldo de lo pendiente a una fecha. */
export function pdfAlertas(alertas: Alerta[], empresa: { name?: string; rut?: string }): jsPDF {
  const docu = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const W = docu.internal.pageSize.getWidth(), H = docu.internal.pageSize.getHeight();
  const hoy = new Date();
  const fecha = `${hoy.getDate()} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][hoy.getMonth()]} de ${hoy.getFullYear()}`;
  docu.setFont('helvetica', 'bold'); docu.setFontSize(10); docu.text((empresa.name || '').toUpperCase(), 18, 16);
  docu.setFont('helvetica', 'normal'); docu.setFontSize(8.5); docu.text(`RUT ${formatearRut(empresa.rut || '')}`, 18, 20.5);
  docu.setFont('helvetica', 'bold'); docu.setFontSize(12); docu.text('ALERTAS Y PENDIENTES', W / 2, 32, { align: 'center' });
  docu.setFont('helvetica', 'normal'); docu.setFontSize(9); docu.text(`Al ${fecha}`, W / 2, 37, { align: 'center' });
  autoTable(docu, {
    startY: 42,
    head: [['Prioridad', 'Pendiente', 'Detalle']],
    body: alertas.length ? alertas.map(a => [ETIQUETA[a.gravedad], a.titulo, a.detalle]) : [['', 'Sin pendientes', '']],
    theme: 'grid',
    margin: { left: 18, right: 18, bottom: 18 },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.8, valign: 'top' },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    columnStyles: { 0: { cellWidth: 24, fontStyle: 'bold' }, 1: { cellWidth: 60, fontStyle: 'bold' } },
    didParseCell: d => {
      if (d.section !== 'body' || d.column.index !== 0) return;
      const g = alertas[d.row.index]?.gravedad;
      if (g === 'ALTA') d.cell.styles.textColor = [190, 18, 60];
      else if (g === 'MEDIA') d.cell.styles.textColor = [180, 83, 9];
    },
  });
  const n = docu.getNumberOfPages();
  for (let i = 1; i <= n; i++) { docu.setPage(i); docu.setFontSize(7); docu.setTextColor(150); docu.text(`Página ${i} de ${n} · Gest_OK`, W / 2, H - 8, { align: 'center' }); }
  return docu;
}

export default function AlertasView({ alertas, onOpenModule, empresa }: { alertas: Alerta[]; onOpenModule: (id: string) => void; empresa?: { name?: string; rut?: string } }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Alertas</h3>
        <p className="text-xs text-slate-600">Lo pendiente de la empresa, calculado con sus propios datos: RCV y F29 del mes anterior, remuneraciones y Previred, comprobantes descuadrados, documentos del personal vencidos y el maestro de RUT.</p>
      </div>
        <button type="button" onClick={() => {
          const rut = (empresa?.rut || '').replace(/[^0-9kK]/g, '');
          pdfAlertas(alertas, empresa || {}).save(`Alertas_${rut}_${new Date().toISOString().slice(0, 10)}.pdf`);
        }} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 shrink-0">
          <Download className="w-3.5 h-3.5" /> Descargar PDF
        </button>
      </div>
      {alertas.length === 0 ? <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">Sin pendientes.</p> : (
        <ul className="space-y-2">
          {alertas.map(a => (
            <li key={a.id} className={`flex flex-wrap items-center gap-3 border rounded-xl px-3 py-2 ${ESTILO[a.gravedad]}`}>
              <span className="text-[10px] font-bold uppercase tracking-wide w-20 shrink-0">{ETIQUETA[a.gravedad]}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold">{a.titulo}</span>
                <span className="block text-xs opacity-80">{a.detalle}</span>
              </span>
              <button type="button" onClick={() => onOpenModule(a.modulo)} className="px-3 py-1.5 rounded-lg bg-white border border-current/20 text-xs font-bold hover:bg-white/70">Ir</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
