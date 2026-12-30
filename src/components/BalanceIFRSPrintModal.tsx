import React, { useCallback } from 'react';
import { Company } from '../types';
import { IFRSPrintParentRubro } from '../utils/balanceIfrsPdfGenerator';
import { filasESF, fechaLarga, ultimoDiaMes, nombreArchivoEstado, OpcionesFormato } from '../utils/estadosFinancierosFormato';
import { EstadoFinancieroPrintModal } from './EstadoFinancieroPrintModal';

interface BalanceIFRSPrintModalProps {
  isOpen: boolean;
  /** true (Tributario): sale siempre firmado. false (Finanzas): sin firmas ni sus datos. */
  conFirma?: boolean;
  onClose: () => void;
  company: Company;
  activosCorrientes: IFRSPrintParentRubro[];
  activosNoCorrientes: IFRSPrintParentRubro[];
  totalActivosCorrientes: number;
  totalActivosNoCorrientes: number;
  totalActivos: number;
  pasivosCorrientes: IFRSPrintParentRubro[];
  pasivosNoCorrientes: IFRSPrintParentRubro[];
  totalPasivosCorrientes: number;
  totalPasivosNoCorrientes: number;
  totalPasivos: number;
  patrimonioRubros: IFRSPrintParentRubro[];
  resultadoEjercicio: number;
  totalPatrimonioNeto: number;
  totalPasivoMasPatrimonio: number;
  periodFilter: string;
  dateFrom?: string;
  dateTo?: string;
  isBalanced: boolean;
}

/** Estado de Situación Financiera Clasificado (NIC 1): vista previa, impresión y PDF con el mismo formato. */
export const BalanceIFRSPrintModal: React.FC<BalanceIFRSPrintModalProps> = (p) => {
  const construir = useCallback((op: OpcionesFormato) => filasESF(p, op),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.activosCorrientes, p.activosNoCorrientes, p.pasivosCorrientes, p.pasivosNoCorrientes, p.patrimonioRubros, p.resultadoEjercicio, p.totalPasivoMasPatrimonio]);
  if (!p.isOpen) return null;

  // Fecha de corte: fin del rango elegido; si no hay, fin del período; en "Todos", fecha de hoy.
  const corte = p.dateTo
    || (p.periodFilter !== 'Todos' ? ultimoDiaMes(parseInt(p.periodFilter.slice(0, 4), 10), parseInt(p.periodFilter.slice(5, 7), 10)) : new Date().toISOString().slice(0, 10));
  const diferencia = Math.round(p.totalActivos - p.totalPasivoMasPatrimonio);

  return (
    <EstadoFinancieroPrintModal
      modoFirma={p.conFirma ? 'obligatoria' : 'sin'}
      onClose={p.onClose}
      company={p.company}
      titulo="Estado de Situación Financiera Clasificado"
      subtitulo={`Al ${fechaLarga(corte)}`}
      construirFilas={construir}
      nombreArchivo={nombreArchivoEstado('Estado_Situacion_Financiera', p.company, corte)}
      aviso={p.isBalanced ? null : `Atención: el total de activos no es igual al total de patrimonio y pasivos (diferencia ${diferencia.toLocaleString('es-CL')}). Revisa los comprobantes descuadrados antes de emitir.`}
    />
  );
};
