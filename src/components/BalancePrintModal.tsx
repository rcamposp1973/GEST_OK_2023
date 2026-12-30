import { formatearRut } from '../utils/rutFormato';
import React, { useEffect, useState } from 'react';
import { guardarContador, guardarRepresentante, leerRepresentante, lineasFirma, proponerContador, revisarFirmantes, rutValido, type Firmante } from '../utils/firmantes';
import { Company } from '../types';
import { BalancePrintRow, BalanceTotals, BalanceResult, generateBalance8ColumnasPDF } from '../utils/balancePdfGenerator';
import MiFirmaPanel from './MiFirmaPanel';
import { borrarMiFirma, firmaCorresponde, guardarMiFirma, leerMiFirma, type MiFirma } from '../servicios/miFirma';
import { logAuditEvent } from '../utils/auditLogger';
import { Printer, Download, X, CheckCircle2, Scale, AlertCircle } from 'lucide-react';

interface BalancePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: Company;
  rows: BalancePrintRow[];
  subtotals: BalanceTotals;
  result: BalanceResult;
  finalTotals: BalanceTotals;
  periodFilter: string;
  dateFrom?: string;
  dateTo?: string;
  isFullyBalanced: boolean;
}

export const BalancePrintModal: React.FC<BalancePrintModalProps> = ({
  isOpen,
  onClose,
  company,
  rows,
  subtotals,
  result,
  finalTotals,
  periodFilter,
  dateFrom,
  dateTo,
  isFullyBalanced
}) => {
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  const [contador, setContador] = useState<Firmante>({ nombre: '', rut: '' });
  const [representante, setRepresentante] = useState<Firmante>({ nombre: '', rut: '' });
  const [miFirma, setMiFirma] = useState<MiFirma | null>(null);
  const [firmar, setFirmar] = useState(false); // parte siempre apagado: cada documento se firma a propósito
  const [panelFirma, setPanelFirma] = useState(false);
  const studyId = company.studyId;
  useEffect(() => {
    if (!isOpen) return;
    let vigente = true;
    setRepresentante(leerRepresentante(company)); setFirmar(false); setPanelFirma(false);
    leerMiFirma().then(f => { if (vigente) setMiFirma(f); }).catch(() => { if (vigente) setMiFirma(null); });
    proponerContador(studyId).then(c => { if (vigente) setContador(c); });
    return () => { vigente = false; };
  }, [isOpen, studyId, company.id]);
  const cambiarContador = (c: Firmante) => { setContador(c); guardarContador(studyId, c); };
  const cambiarRepresentante = (f: Firmante) => { setRepresentante(f); guardarRepresentante(company, f); };
  const imagenFirma = firmar && firmaCorresponde(miFirma, contador.rut) ? miFirma!.imagen : undefined;
  const abrirPanelFirma = () => {
    if (!contador.nombre.trim() || !rutValido(contador.rut)) { alert('Primero escribe el nombre y el RUT del contador: la firma queda asociada a ese RUT.'); return; }
    setPanelFirma(true);
  };
  const { faltan, malos } = revisarFirmantes(representante, contador);
  const firmantesListos = (): boolean => {
    if (malos.length) { alert(`Revisa antes de generar el balance: ${malos.join(' y ')} no es válido.`); return false; }
    return !faltan.length || window.confirm(`Falta: ${faltan.join(', ')}.\n\nPuedes escribirlo arriba, en "Quiénes firman".\n\n¿Generar el balance igual, con ese espacio en blanco?`);
  };

  if (!isOpen) return null;

  const formatCLP = (num: number): string => {
    if (!num || num === 0) return '-';
    return '$' + Math.round(num).toLocaleString('es-CL');
  };

  const handleDownloadPDF = () => { if (firmantesListos()) generarPDF(); };
  const generarPDF = () => {
    try {
      setIsGenerating(true);
      const { fileName } = generateBalance8ColumnasPDF({
        company,
        rows,
        subtotals,
        result,
        finalTotals,
        periodFilter,
        dateFrom,
        dateTo,
        isFullyBalanced,
        representante,
        contador,
        firmaContador: imagenFirma
      });
      if (imagenFirma) logAuditEvent({ studyId, companyId: company.id, companyName: company.name, action: 'EXPORTAR', module: 'REPORTES_ANALITICOS', details: `Balance de 8 columnas (${periodFilter}) de ${company.name} emitido con la firma de ${contador.nombre}, RUT ${contador.rut}` });

      setDownloadSuccess(`Se descargó exitosamente "${fileName}". Listo para imprimir en cualquier impresora física o guardar en digital.`);
      setTimeout(() => setDownloadSuccess(null), 5000);
    } catch (err: any) {
      console.error('Error generating PDF:', err);
      alert('Error al generar PDF: ' + (err.message || err));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTriggerPrint = () => {
    // Generate PDF first as guaranteed output
    if (!firmantesListos()) return;
    generarPDF();

    // Also attempt print via hidden iframe to bypass browser iframe sandbox limitations
    const printArea = document.getElementById('printable-balance-sheet');
    if (!printArea) return;

    try {
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Balance 8 Columnas - ${company.name}</title>
              <style>
                @page { size: landscape; margin: 8mm; }
                body {
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                  font-size: 8px;
                  color: #0f172a;
                  margin: 0;
                  padding: 8px;
                }
                table { width: 100%; border-collapse: collapse; font-size: 8px; margin-top: 8px; }
                th, td { border: 1px solid #cbd5e1; padding: 3px 5px; }
                th { background-color: #0f172a; color: #ffffff; font-weight: bold; text-align: center; }
                .text-right { text-align: right; }
                .text-left { text-align: left; }
                .font-bold { font-weight: bold; }
                .bg-subtotals { background-color: #f1f5f9; font-weight: bold; }
                .bg-result { background-color: #ecfdf5; font-weight: bold; }
                .bg-totals { background-color: #e2e8f0; font-weight: bold; }
                .header-container { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 6px; }
                .signatures { margin-top: 48px; display: flex; justify-content: space-around; align-items: flex-start; text-align: center; font-size: 8px; page-break-inside: avoid; }
                .sig { width: 40%; text-align: center; }
                .sig div { text-align: center; }
                .sig-line { width: 200px; border-top: 1px solid #0f172a; margin: 0 auto 4px auto; }
              </style>
            </head>
            <body>
              ${printArea.innerHTML}
              <script>
                window.onload = function() { window.print(); }
              </script>
            </body>
          </html>
        `);
        printWindow.document.close();
      } else {
        generarPDF();
      }
    } catch (e) {
      console.warn('Print window error:', e);
      generarPDF();
    }
  };

  const cleanPeriod = periodFilter === 'Todos' ? 'Ejercicio Completo 2026' : `Período ${periodFilter}`;
  const rangeStr = dateFrom && dateTo ? `Desde ${dateFrom} Hasta ${dateTo}` : 'Todo el Ejercicio';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm animate-fadeIn">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-7xl max-h-[94vh] flex flex-col overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm leading-tight text-white flex items-center gap-2">
                <span>Impresión de Balance Tributario de 8 Columnas</span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  isFullyBalanced ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}>
                  {isFullyBalanced ? '✓ Cuadrado' : 'Descuadrado'}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                {cleanPeriod}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPDF}
              disabled={isGenerating}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              title="Descargar archivo PDF oficial listo para imprimir en formato horizontal"
            >
              <Download className="w-4 h-4" />
              <span>{isGenerating ? 'Generando PDF...' : 'Descargar PDF (Horizontal)'}</span>
            </button>

            <button
              onClick={handleTriggerPrint}
              disabled={isGenerating}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              title="Enviar a impresora o guardar mediante el diálogo de impresión"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir / Diálogo</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors ml-2 cursor-pointer"
              title="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {downloadSuccess && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 flex items-center gap-2 text-xs text-emerald-800 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{downloadSuccess}</span>
          </div>
        )}

        <div className="px-6 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">Quiénes firman</span>
          {([['Representante legal', representante, cambiarRepresentante], ['Contador', contador, cambiarContador]] as const).map(([quien, f, cambiar]) => {
            const sinNombre = !f.nombre.trim() || f.nombre.includes('@'), rutMalo = !rutValido(f.rut);
            const borde = (mal: boolean) => (mal ? 'border-amber-400 bg-amber-50' : 'border-slate-300');
            return (
              <div key={quien} className="flex flex-wrap items-center gap-2">
                <span>{quien}</span>
                <input value={f.nombre} onChange={e => cambiar({ ...f, nombre: e.target.value })} placeholder="Escribe el nombre" aria-label={`Nombre: ${quien}`}
                  className={`border rounded-lg px-2.5 py-1.5 w-52 max-w-full ${borde(sinNombre)}`} />
                <input value={f.rut} onChange={e => cambiar({ ...f, rut: e.target.value })} onBlur={() => cambiar({ ...f, rut: String(formatearRut(f.rut.trim())) })}
                  placeholder="Escribe el RUT" aria-label={`RUT: ${quien}`} className={`border rounded-lg px-2.5 py-1.5 w-32 font-mono ${borde(rutMalo)}`} />
                {f.rut.trim() && rutMalo && <span className="text-rose-700">RUT no válido</span>}
              </div>
            );
          })}
        </div>

        <div className="px-6 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center gap-3 text-xs text-slate-700">
          {miFirma ? (<>
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={!!imagenFirma} onChange={e => {
                if (e.target.checked && !firmaCorresponde(miFirma, contador.rut)) { alert(`Tu firma está asociada al RUT ${miFirma.rut} y el contador indicado tiene otro. Solo puedes firmar como tú mismo.`); return; }
                setFirmar(e.target.checked);
              }} />
              Firmar este balance con mi firma
            </label>
            <img src={miFirma.imagen} alt="Mi firma guardada" className="h-7 max-w-[110px] object-contain" />
            <button type="button" onClick={abrirPanelFirma} className="text-indigo-700 hover:underline">Cambiar</button>
            <button type="button" onClick={async () => { if (!window.confirm('¿Eliminar tu firma guardada?')) return; try { await borrarMiFirma(); setMiFirma(null); setFirmar(false); } catch (e: any) { alert('No se pudo eliminar: ' + (e?.message || e)); } }} className="text-rose-700 hover:underline">Eliminar</button>
          </>) : (
            <button type="button" onClick={abrirPanelFirma} className="px-3 py-1.5 border border-indigo-300 text-indigo-700 hover:bg-indigo-50 font-semibold rounded-lg">Agregar mi firma</button>
          )}
        </div>
        {panelFirma && <MiFirmaPanel onCancelar={() => setPanelFirma(false)} onGuardar={async png => { setMiFirma(await guardarMiFirma(png, String(formatearRut(contador.rut)))); setFirmar(false); setPanelFirma(false); }} />}

        {/* Sheet Preview Area */}
        <div className="p-6 overflow-y-auto flex-1 bg-slate-100 flex justify-center items-start">
          <div 
            id="printable-balance-sheet"
            className="w-full max-w-6xl bg-white rounded-xl shadow-md border border-slate-200/90 p-8 text-[11px] text-slate-800 space-y-4"
          >
            {/* Header Documento */}
            <div className="flex flex-col sm:flex-row justify-between items-start border-b-2 border-slate-900 pb-4 gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 uppercase tracking-tight">{company.name}</h2>
                <p className="text-xs font-semibold text-slate-700">RUT: <span className="font-mono">{formatearRut(company.rut)}</span></p>
                <p className="text-[11px] text-slate-500">Giro: {company.giro || 'Comercial'}</p>
                <p className="text-[11px] text-slate-500">Dirección: {company.address || '-'}, {company.comuna || ''}</p>
              </div>

              <div className="text-left sm:text-right space-y-0.5 shrink-0">
                <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">BALANCE TRIBUTARIO DE 8 COLUMNAS</h3>
                <p className="text-xs font-medium text-slate-600">{cleanPeriod}</p>
                <p className="text-[11px] text-slate-500">{rangeStr}</p>
                <p className="text-[11px] text-slate-400">Emisión: {new Date().toLocaleString('es-CL')}</p>
              </div>
            </div>

            {/* Tabla de 8 Columnas */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-slate-300 text-[10px]">
                <thead>
                  <tr className="bg-slate-900 text-white font-bold uppercase text-[9px] tracking-tight">
                    <th rowSpan={2} className="border border-slate-700 p-1.5 text-left w-20">Código</th>
                    <th rowSpan={2} className="border border-slate-700 p-1.5 text-left min-w-[180px]">Cuenta Contable</th>
                    <th colSpan={2} className="border border-slate-700 p-1 text-center bg-slate-800">1. Sumas ($)</th>
                    <th colSpan={2} className="border border-slate-700 p-1 text-center bg-slate-800">2. Saldos ($)</th>
                    <th colSpan={2} className="border border-slate-700 p-1 text-center bg-slate-800">3. Inventario ($)</th>
                    <th colSpan={2} className="border border-slate-700 p-1 text-center bg-slate-800">4. Resultados ($)</th>
                  </tr>
                  <tr className="bg-slate-800 text-slate-200 font-semibold text-[9px]">
                    <th className="border border-slate-700 p-1 text-right w-24">Débito</th>
                    <th className="border border-slate-700 p-1 text-right w-24">Crédito</th>
                    <th className="border border-slate-700 p-1 text-right w-24">Deudor</th>
                    <th className="border border-slate-700 p-1 text-right w-24">Acreedor</th>
                    <th className="border border-slate-700 p-1 text-right w-24">Activo</th>
                    <th className="border border-slate-700 p-1 text-right w-24">Pasivo</th>
                    <th className="border border-slate-700 p-1 text-right w-24">Pérdida</th>
                    <th className="border border-slate-700 p-1 text-right w-24">Ganancia</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rows.map((row, idx) => (
                    <tr key={row.code || idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                      <td className="border border-slate-300 p-1 font-mono text-slate-600 font-medium">{row.code}</td>
                      <td className="border border-slate-300 p-1 text-slate-800 font-medium truncate max-w-[220px]" title={row.name}>{row.name}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.sumDebit > 0 ? formatCLP(row.sumDebit) : '-'}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.sumCredit > 0 ? formatCLP(row.sumCredit) : '-'}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.balDebit > 0 ? formatCLP(row.balDebit) : '-'}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.balCredit > 0 ? formatCLP(row.balCredit) : '-'}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.invAsset > 0 ? formatCLP(row.invAsset) : '-'}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.invLiability > 0 ? formatCLP(row.invLiability) : '-'}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.resLoss > 0 ? formatCLP(row.resLoss) : '-'}</td>
                      <td className="border border-slate-300 p-1 text-right font-mono">{row.resGain > 0 ? formatCLP(row.resGain) : '-'}</td>
                    </tr>
                  ))}

                  {/* Fila Subtotales */}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-400">
                    <td colSpan={2} className="border border-slate-300 p-1.5 text-left uppercase text-slate-900">
                      SUBTOTALES
                    </td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.sumDebit)}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.sumCredit)}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.balDebit)}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.balCredit)}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.invAsset)}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.invLiability)}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.resLoss)}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono text-slate-900">{formatCLP(subtotals.resGain)}</td>
                  </tr>

                  {/* Fila Resultado del Ejercicio */}
                  <tr className={result.isUtilidad ? 'bg-emerald-50/80 font-bold' : 'bg-rose-50/80 font-bold'}>
                    <td colSpan={2} className={`border border-slate-300 p-1.5 text-left uppercase ${result.isUtilidad ? 'text-emerald-800' : 'text-rose-800'}`}>
                      RESULTADO DEL EJERCICIO ({result.isUtilidad ? 'UTILIDAD' : 'PÉRDIDA'})
                    </td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">-</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">-</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">-</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">-</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">{result.invAsset > 0 ? formatCLP(result.invAsset) : '-'}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">{result.invLiability > 0 ? formatCLP(result.invLiability) : '-'}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">{result.resLoss > 0 ? formatCLP(result.resLoss) : '-'}</td>
                    <td className="border border-slate-300 p-1.5 text-right font-mono">{result.resGain > 0 ? formatCLP(result.resGain) : '-'}</td>
                  </tr>

                  {/* Fila Totales Iguales */}
                  <tr className="bg-slate-200 font-extrabold border-t border-b-2 border-slate-500">
                    <td colSpan={2} className="border border-slate-400 p-1.5 text-left uppercase text-slate-900">
                      TOTALES IGUALES
                    </td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.sumDebit)}</td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.sumCredit)}</td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.balDebit)}</td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.balCredit)}</td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.invAsset)}</td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.invLiability)}</td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.resLoss)}</td>
                    <td className="border border-slate-400 p-1.5 text-right font-mono text-slate-900">{formatCLP(finalTotals.resGain)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Firmas Oficiales */}
            <div className="signatures pt-4 flex flex-col sm:flex-row justify-around items-center sm:items-start text-center gap-6 text-[10px] text-slate-600">
              <div className="sig space-y-1 text-center">
                <div style={{ height: 48, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}></div>
                <div className="sig-line w-48 border-t border-slate-800 mx-auto"></div>
                <div className="font-bold text-slate-900 uppercase">FIRMA REPRESENTANTE LEGAL</div>
                {lineasFirma(representante).map(t => <div key={t}>{t}</div>)}
              </div>

              <div className="sig space-y-1 text-center">
                <div style={{ height: 48, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>{imagenFirma && <img src={imagenFirma} alt="Firma del contador" style={{ maxHeight: 48, maxWidth: 180 }} />}</div>
                <div className="sig-line w-48 border-t border-slate-800 mx-auto"></div>
                <div className="font-bold text-slate-900 uppercase">FIRMA CONTADOR GENERAL</div>
                {lineasFirma(contador).map(t => <div key={t}>{t}</div>)}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <div>
            Mostrando <strong>{rows.length}</strong> cuentas contables con saldos procesados.
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPDF}
              disabled={isGenerating}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PDF</span>
            </button>
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
