import React, { useCallback, useState } from 'react';
import type { Company } from '../types';
import type { DocumentoRenta } from '../utils/determinacionesRenta';
import { EstadoFinancieroPrintModal } from './EstadoFinancieroPrintModal';

/** Vista previa, PDF, impresión y firma de las determinaciones de renta. Cada documento se autoriza y firma por separado. */
export default function DeterminacionRentaPrintModal({ company, documentos, inicial, aviso, onClose }: { company: Company; documentos: DocumentoRenta[]; inicial?: string; aviso?: string | null; onClose: () => void }) {
  const [id, setId] = useState(inicial && documentos.some(d => d.id === inicial) ? inicial : documentos[0]?.id);
  const d = documentos.find(x => x.id === id) || documentos[0];
  const filas = d?.filas;
  const construir = useCallback(() => filas || [], [filas]);
  if (!d) return null;
  return (
    <EstadoFinancieroPrintModal key={d.id} onClose={onClose} company={company} titulo={d.titulo} subtitulo={d.subtitulo} construirFilas={construir} nombreArchivo={d.archivo} aviso={aviso} sinOpciones
      selector={documentos.length > 1 ? (
        <div className="px-6 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-900">Documento</span>
          {documentos.map(x => <button key={x.id} type="button" aria-pressed={x.id === d.id} onClick={() => setId(x.id)} className={`px-3 py-1.5 rounded-lg border font-semibold ${x.id === d.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}>{x.boton}</button>)}
        </div>) : undefined} />
  );
}
