import React, { useMemo, useState } from 'react';
import type { ChartOfAccount, CostCenterMaster, ProjectMaster, Voucher } from '../types';
import { rentabilidad, Dimension, FilaRentabilidad } from '../utils/rentabilidad';

// PROYECTOS · Rentabilidad por proyecto o centro de costo, con los movimientos reales del Libro Diario.

const pesos = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CL');

export default function RentabilidadProyectosView({ vouchers, accounts, projects, costCenters, onOpenModule }: {
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  projects: ProjectMaster[];
  costCenters: CostCenterMaster[];
  onOpenModule?: (id: string) => void;
}) {
  const anio = new Date().getFullYear();
  const [dimension, setDimension] = useState<Dimension>('PROYECTO');
  const [desde, setDesde] = useState(`${anio}-01-01`);
  const [hasta, setHasta] = useState(`${anio}-12-31`);

  const informe = useMemo(() => rentabilidad({
    vouchers, accounts, dimension,
    maestro: dimension === 'PROYECTO' ? projects : costCenters,
    desde: desde || undefined, hasta: hasta || undefined,
  }), [vouchers, accounts, dimension, projects, costCenters, desde, hasta]);

  const nombreDim = dimension === 'PROYECTO' ? 'proyecto' : 'centro de costo';
  const asignado = informe.total.lineas - informe.sinAsignar.lineas;

  const Fila = ({ f, clase }: { f: FilaRentabilidad; clase?: string }) => (
    <tr className={clase || 'hover:bg-slate-50'}>
      <td className="p-2.5 font-mono text-xs text-slate-600">{f.codigo}</td>
      <td className="p-2.5 text-sm font-semibold text-slate-900">
        {f.nombre}
        {!f.enMaestro && f.clave && f.clave !== 'TOTAL' && <span className="ml-2 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">No está en el maestro</span>}
      </td>
      <td className="p-2.5 text-right font-mono text-sm">{pesos(f.ingresos)}</td>
      <td className="p-2.5 text-right font-mono text-sm">{pesos(f.costos)}</td>
      <td className={`p-2.5 text-right font-mono text-sm font-bold ${f.margen < 0 ? 'text-rose-700' : 'text-emerald-800'}`}>{pesos(f.margen)}</td>
      <td className="p-2.5 text-right font-mono text-sm">{f.margenPct === null ? '—' : `${f.margenPct.toLocaleString('es-CL')}%`}</td>
    </tr>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">Rentabilidad por {nombreDim}</h3>
          <p className="text-xs text-slate-600">Ingresos menos costos y gastos imputados a cada {nombreDim} en el Libro Diario. Sin anulados ni el comprobante de cierre.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="inline-flex rounded-xl border border-slate-300 overflow-hidden text-xs font-bold">
            {(['PROYECTO', 'CENTRO'] as Dimension[]).map(d => (
              <button key={d} type="button" onClick={() => setDimension(d)}
                className={`px-3 py-1.5 ${dimension === d ? 'bg-teal-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>
                {d === 'PROYECTO' ? 'Proyectos' : 'Centros de costo'}
              </button>
            ))}
          </div>
          <label className="text-[11px] font-bold text-slate-600">Desde
            <input type="date" value={desde} onChange={e => setDesde(e.target.value)} className="block bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs" />
          </label>
          <label className="text-[11px] font-bold text-slate-600">Hasta
            <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="block bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs" />
          </label>
        </div>
      </div>

      {informe.total.lineas === 0 ? (
        <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">No hay movimientos de resultado en el período.</p>
      ) : (
        <>
          {informe.sinAsignar.lineas > 0 && (
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-0">
                {informe.sinAsignar.lineas.toLocaleString('es-CL')} línea(s) de resultado sin {nombreDim} ({asignado.toLocaleString('es-CL')} asignadas). Se muestran aparte; no se reparten por supuesto.
              </span>
              {onOpenModule && <button type="button" onClick={() => onOpenModule('tablasAnalisis')} className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 font-bold">Ver maestro</button>}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-black uppercase text-slate-700 border-b border-slate-300">
                  <th className="p-2.5">Código</th>
                  <th className="p-2.5">{dimension === 'PROYECTO' ? 'Proyecto' : 'Centro de costo'}</th>
                  <th className="p-2.5 text-right">Ingresos</th>
                  <th className="p-2.5 text-right">Costos y gastos</th>
                  <th className="p-2.5 text-right">Margen</th>
                  <th className="p-2.5 text-right">Margen %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {informe.filas.map(f => <Fila key={f.clave} f={f} />)}
                {informe.sinAsignar.lineas > 0 && <Fila f={informe.sinAsignar} clase="bg-amber-50/50 italic" />}
              </tbody>
              <tfoot>
                <Fila f={informe.total} clase="bg-slate-100 border-t-2 border-slate-300" />
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
