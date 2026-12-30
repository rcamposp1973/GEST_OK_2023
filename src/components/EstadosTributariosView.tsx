import React, { useState } from 'react';

type Id = 'balance8' | 'balanceIFRS' | 'estadoResultados';
const ESTADOS: { id: Id; nombre: string }[] = [{ id: 'balance8', nombre: 'Balance 8 columnas' }, { id: 'balanceIFRS', nombre: 'Balance IFRS' }, { id: 'estadoResultados', nombre: 'Estado de resultados' }];

/**
 * Tributario: los mismos tres estados financieros de Finanzas (mismas pantallas y cálculos), que aquí salen siempre firmados.
 * Cada uno se abre al elegirlo y conserva su período y filtros al cambiar entre ellos.
 */
export default function EstadosTributariosView({ mostrar }: { mostrar: (id: Id) => React.ReactNode }) {
  const [activo, setActivo] = useState<Id>('balance8');
  const [abiertos, setAbiertos] = useState<Id[]>(['balance8']);
  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Estados financieros firmados</h2>
          <p className="text-sm text-slate-500">Las mismas cifras de Finanzas, con los datos del representante legal y la firma del contador.</p>
        </div>
        <div className="flex flex-wrap gap-1">
          {ESTADOS.map(e => (
            <button key={e.id} type="button" aria-pressed={activo === e.id} onClick={() => { setActivo(e.id); setAbiertos(a => (a.includes(e.id) ? a : [...a, e.id])); }}
              className={`px-3 py-1.5 text-sm rounded-md font-semibold ${activo === e.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{e.nombre}</button>
          ))}
        </div>
      </div>
      {ESTADOS.filter(e => abiertos.includes(e.id)).map(e => <div key={e.id} style={{ display: activo === e.id ? 'block' : 'none' }}>{mostrar(e.id)}</div>)}
    </div>
  );
}
