import React, { useCallback } from 'react';
import { Company } from '../types';
import { EstadoResultadosPDFOptions } from '../utils/estadoResultadosPdfGenerator';
import { filasER, fechaLarga, ultimoDiaMes, nombreArchivoEstado, OpcionesFormato } from '../utils/estadosFinancierosFormato';
import { EstadoFinancieroPrintModal } from './EstadoFinancieroPrintModal';

interface EstadoResultadosPrintModalProps {
  isOpen: boolean;
  /** true (Tributario): sale siempre firmado. false (Finanzas): sin firmas ni sus datos. */
  conFirma?: boolean;
  onClose: () => void;
  company: Company;
  selectedYear: number;
  cutoffMonth: number;
  showAccountDetails: boolean;
  statementData: EstadoResultadosPDFOptions['statementData'];
}

/** Estado de Resultados por Función (NIC 1): vista previa, impresión y PDF con el mismo formato. */
export const EstadoResultadosPrintModal: React.FC<EstadoResultadosPrintModalProps> = ({
  isOpen, onClose, company, selectedYear, cutoffMonth, showAccountDetails, statementData, conFirma,
}) => {
  const construir = useCallback((op: OpcionesFormato) => filasER(statementData as any, op), [statementData]);
  if (!isOpen) return null;
  const mes = cutoffMonth > 0 ? cutoffMonth : 12;
  const desde = `${selectedYear}-01-01`;
  const hasta = ultimoDiaMes(selectedYear, mes);
  return (
    <EstadoFinancieroPrintModal
      modoFirma={conFirma ? 'obligatoria' : 'sin'}
      onClose={onClose}
      company={company}
      titulo="Estado de Resultados por Función"
      subtitulo={`Por el período comprendido entre el ${fechaLarga(desde)} y el ${fechaLarga(hasta)}`}
      construirFilas={construir}
      nombreArchivo={nombreArchivoEstado('Estado_Resultados', company, hasta)}
      detalleInicial={showAccountDetails}
    />
  );
};
