import React, { useMemo, useState } from 'react';
import { Printer, Download, X } from 'lucide-react';
import { Company } from '../types';
import { triggerIframePrint } from '../utils/printUtils';
import { formatearRut } from '../utils/rutFormato';
import { estiloFirma, lineasFirma } from '../utils/firmantes';
import { useFirmas, type ModoFirma } from './FirmasDocumento';
import {
  FilaEstado, OpcionesFormato, montoEstado, htmlEstado, pdfEstado, ESTILOS_IMPRESION_ESTADO,
} from '../utils/estadosFinancierosFormato';

interface Props {
  onClose: () => void;
  company: Company;
  titulo: string;
  subtitulo: string;
  construirFilas: (op: OpcionesFormato) => FilaEstado[];
  nombreArchivo: string;
  aviso?: string | null;
  detalleInicial?: boolean;
  /** Documentos sin detalle por cuenta (determinaciones de renta). */
  sinOpciones?: boolean;
  /** Botones para elegir entre varios documentos. */
  selector?: React.ReactNode;
  modoFirma?: ModoFirma;
}

/** Vista previa, impresión y PDF de un estado financiero: los tres salen del mismo modelo de filas. */
export function EstadoFinancieroPrintModal({ onClose, company, titulo, subtitulo, construirFilas, nombreArchivo, aviso, detalleInicial = false, sinOpciones, selector, modoFirma = 'opcional' }: Props) {
  const [op, setOp] = useState<OpcionesFormato>({ detalleCuentas: detalleInicial, codigos: false });
  const filas = useMemo(() => construirFilas(op), [construirFilas, op]);
  const { firmas, barra, preparar, registrarUso } = useFirmas(company, true, `${titulo} (${subtitulo})`, modoFirma);
  const enc = { titulo, subtitulo, company };

  const imprimir = () => {
    const p = preparar(); if (!p) return;
    triggerIframePrint({ title: `${titulo} - ${company.name}`, styles: ESTILOS_IMPRESION_ESTADO, htmlContent: htmlEstado({ ...enc, firmas: p.firmas }, filas, op) });
    registrarUso(p.firmas);
  };
  const descargar = () => {
    const p = preparar(); if (!p) return;
    try { pdfEstado({ ...enc, firmas: p.firmas }, filas, op).save(p.firmas?.imagen ? nombreArchivo.replace(/\.pdf$/, '_Firmado.pdf') : nombreArchivo); registrarUso(p.firmas); }
    catch (e: any) { console.error(e); alert('No se pudo generar el PDF: ' + (e?.message || e)); }
  };

  const clase = (t: FilaEstado['tipo']) => ({
    seccion: 'font-bold text-[12px] pt-3 text-slate-900',
    grupo: 'font-bold pt-2 text-slate-900',
    rubro: 'text-slate-800',
    cuenta: 'text-[11px] text-slate-500',
    subtotal: 'font-bold text-slate-900',
    total: 'font-bold text-[12px] text-slate-950',
    resultado: 'font-bold text-[12px] text-slate-950',
    espacio: 'h-3',
  }[t]);
  const claseMonto = (t: FilaEstado['tipo']) =>
    t === 'subtotal' ? 'border-t border-slate-500' : (t === 'total' || t === 'resultado') ? 'border-t border-slate-900 border-b-4 border-double' : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div>
            <h2 className="text-sm font-bold text-slate-900">{titulo}</h2>
            <p className="text-xs text-slate-500">{subtitulo}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {!sinOpciones && <><label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input type="checkbox" checked={op.detalleCuentas} onChange={e => setOp(o => ({ ...o, detalleCuentas: e.target.checked }))} />
              Detalle por cuenta
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
              <input type="checkbox" checked={op.codigos} onChange={e => setOp(o => ({ ...o, codigos: e.target.checked }))} />
              Códigos de cuenta
            </label></>}
            <button onClick={descargar} className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> Descargar PDF
            </button>
            <button onClick={imprimir} className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 font-semibold rounded-lg border border-slate-300 flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Imprimir
            </button>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200" title="Cerrar">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {selector}
        {barra}
        {aviso && <div className="px-5 py-2 text-xs font-semibold bg-rose-50 text-rose-800 border-b border-rose-200">{aviso}</div>}

        <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
          <div className="bg-white mx-auto max-w-[720px] px-12 py-10 shadow-sm border border-slate-200 text-[12px] text-slate-900 font-sans">
            <div className="text-[11px] leading-snug text-slate-600">
              <p className="font-bold text-slate-900 text-[12px]">{(company.name || '').toUpperCase()}</p>
              <p>RUT {formatearRut(company.rut || '')}</p>
              {company.giro && <p>{company.giro}</p>}
              {(company.address || company.comuna) && <p>{[company.address, company.comuna].filter(Boolean).join(', ')}</p>}
            </div>
            <h3 className="text-center font-bold text-[14px] mt-5 tracking-wide">{titulo.toUpperCase()}</h3>
            <p className="text-center text-slate-600">{subtitulo}</p>
            <p className="text-center text-[10px] text-slate-400 mb-4">(Cifras en pesos chilenos)</p>
            <table className="w-full border-collapse">
              <thead>
                <tr><th></th><th className="text-right text-[10px] text-slate-500 font-semibold border-b border-slate-400 px-1 w-36">$</th></tr>
              </thead>
              <tbody>
                {filas.map((f, i) => f.tipo === 'espacio'
                  ? <tr key={i}><td colSpan={2} className="h-3" /></tr>
                  : (
                    <tr key={i}>
                      <td className={`py-0.5 px-1 ${clase(f.tipo)}`} style={{ paddingLeft: f.tipo === 'rubro' ? 16 : f.tipo === 'cuenta' ? 32 : 4 }}>
                        {op.codigos && f.codigo && <span className="font-mono text-[10px] text-slate-400 mr-2">{f.codigo}</span>}
                        {f.texto}
                      </td>
                      <td className={`py-0.5 px-1 text-right tabular-nums whitespace-nowrap ${clase(f.tipo)} ${claseMonto(f.tipo)}`} style={{ paddingLeft: 4 }}>
                        {f.monto === undefined ? '' : montoEstado(f.monto)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {firmas && <div className="grid grid-cols-2 gap-16 mt-28 text-center text-[11px]">
              <div className="border-t border-slate-600 pt-1">
                <p className="font-bold">Representante legal</p>
                {lineasFirma(firmas.representante).map(t => <p key={t} className="text-slate-600">{t}</p>)}
              </div>
              <div className="border-t border-slate-600 pt-1 relative">
                {firmas.imagen && <span style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 0 }}><img src={firmas.imagen} alt="Firma del contador" style={estiloFirma(3.6)} /></span>}
                <p className="font-bold relative">Contador</p>
                {lineasFirma(firmas.contador).map(t => <p key={t} className="text-slate-600 relative">{t}</p>)}
              </div>
            </div>}
          </div>
        </div>
      </div>
    </div>
  );
}
