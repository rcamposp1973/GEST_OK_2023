import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ChartOfAccount, CostCenterMaster, ExpenseItemMaster } from '../types';
import { SearchableAccountSelect } from './SearchableAccountSelect';
import { COLUMNAS_AF, CuentasActivo, FilaImportada, leerPlanillaActivos } from '../utils/activoFijoContable';

interface Props {
  accounts: ChartOfAccount[];
  costCenters: CostCenterMaster[];
  expenseItems: ExpenseItemMaster[];
  codigosExistentes: string[];
  anioCierreInicial: number;
  /** Saldo contable de la cuenta al 1 de enero siguiente al cierre (deudor positivo). */
  saldoApertura: (accountId: string, anioCierre: number) => number;
  onCargar: (filas: FilaImportada[], cuentasPorGrupo: Record<string, CuentasActivo>, anioCierre: number) => Promise<void>;
  onClose: () => void;
}
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;

export const ImportarActivosModal: React.FC<Props> = ({ accounts, costCenters, expenseItems, codigosExistentes, anioCierreInicial, saldoApertura, onCargar, onClose }) => {
  const [anio, setAnio] = useState(anioCierreInicial);
  const [celdas, setCeldas] = useState<unknown[][] | null>(null);
  const [cuentas, setCuentas] = useState<Record<string, CuentasActivo>>({});
  const [cargando, setCargando] = useState(false);
  const [errorLectura, setErrorLectura] = useState('');
  const lectura = useMemo(() => (celdas ? leerPlanillaActivos(celdas, codigosExistentes, anio) : null), [celdas, codigosExistentes, anio]);
  const filas = lectura?.filas || [];
  const malas = filas.filter(f => f.errores.length);
  const grupos = useMemo(() => {
    const m = new Map<string, FilaImportada[]>();
    filas.forEach(f => m.set(f.grupo || '(sin grupo)', [...(m.get(f.grupo || '(sin grupo)') || []), f]));
    return [...m.entries()].map(([g, fs]) => ({ g, fs, valor: fs.reduce((t, f) => t + (f.valor || 0), 0), dep: fs.reduce((t, f) => t + (f.depAcumulada || 0), 0), terreno: fs.every(f => f.category === 'TERRENOS') }));
  }, [filas]);
  const cta = (id?: string) => accounts.find(a => a.id === id);
  const completo = (x: typeof grupos[number]) => {
    const c = cuentas[x.g] || {}; const gasto = cta(c.accountExpenseId);
    return !!c.accountAssetId && (x.terreno || (!!c.accountDepreciationId && !!gasto && (!gasto.requiereCentroCosto || !!c.costCenter) && (!gasto.requiereItemGasto || !!c.expenseItem)));
  };
  const listo = filas.length > 0 && !malas.length && grupos.every(completo);
  const poner = (g: string, c: Partial<CuentasActivo>) => setCuentas(p => ({ ...p, [g]: { ...p[g], ...c } }));

  // Comparación con los libros por cuenta (varios grupos pueden compartir cuenta)
  const comparacion = useMemo(() => {
    const m = new Map<string, { id: string; tipo: string; planilla: number }>();
    const sumar = (id: string | undefined, tipo: string, n: number) => { if (!id) return; const k = id + tipo; const x = m.get(k) || { id, tipo, planilla: 0 }; x.planilla += n; m.set(k, x); };
    grupos.forEach(x => { sumar(cuentas[x.g]?.accountAssetId, 'Activo', x.valor); sumar(cuentas[x.g]?.accountDepreciationId, 'Dep. acumulada', x.dep); });
    return [...m.values()].map(x => { const s = saldoApertura(x.id, anio); const libros = x.tipo === 'Activo' ? s : -s; return { ...x, libros, dif: x.planilla - libros }; });
  }, [grupos, cuentas, anio, saldoApertura]);

  const leer = async (f?: File) => {
    if (!f) return;
    setErrorLectura('');
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      setCeldas(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true }) as unknown[][]);
    } catch (e: any) { setErrorLectura(`No se pudo leer el archivo: ${e?.message || e}`); }
  };
  const plantilla = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([COLUMNAS_AF]), 'Activos'); XLSX.writeFile(wb, 'Plantilla_Activo_Fijo.xlsx'); };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col text-xs">
        <div className="bg-slate-900 p-4 text-white flex justify-between items-center rounded-t-2xl">
          <h3 className="font-bold text-sm">Cargar activos con sus saldos anteriores</h3>
          <button onClick={onClose} aria-label="Cerrar" className="text-slate-400 hover:text-white">✕</button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex flex-wrap items-end gap-3">
            <label className="font-bold text-slate-700">Saldos al 31 de diciembre de
              <input type="number" value={anio} onChange={e => setAnio(Number(e.target.value))} className="ml-2 w-20 border rounded-lg p-1.5 font-mono" />
            </label>
            <input type="file" accept=".xlsx,.xls" aria-label="Planilla de activos" onChange={e => leer(e.target.files?.[0])} className="text-xs" />
            <button onClick={plantilla} className="px-3 py-1.5 border rounded-lg font-semibold text-slate-700 hover:bg-slate-50">Descargar plantilla</button>
          </div>
          <p className="text-slate-500">No genera ningún comprobante: la contabilidad ya tiene la apertura. Solo registra el detalle de cada bien.</p>
          {(errorLectura || lectura?.error) && <p className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">{errorLectura || lectura?.error}</p>}
          {malas.length > 0 && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              <p className="font-bold">Corrige estas filas en la planilla y vuelve a cargarla:</p>
              {malas.slice(0, 15).map(f => <p key={f.fila}>Fila {f.fila} {f.nombre}: {f.errores.join(', ')}</p>)}
              {malas.length > 15 && <p>…y {malas.length - 15} más.</p>}
            </div>
          )}
          {grupos.map(x => {
            const c = cuentas[x.g] || {}; const gasto = cta(c.accountExpenseId);
            return (
              <div key={x.g} className={`rounded-xl border p-3 space-y-2 ${completo(x) ? 'border-emerald-300' : 'border-amber-300'}`}>
                <p className="font-bold text-slate-900">{x.g} <span className="font-normal text-slate-500">· {x.fs.length} bienes · valor {pesos(x.valor)} · dep. acumulada {pesos(x.dep)} · neto {pesos(x.valor - x.dep)}</span></p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <div><p className="font-semibold text-slate-600 mb-1">Cuenta de balance del activo</p><SearchableAccountSelect size="sm" accounts={accounts} filterImputableOnly valueAccountId={c.accountAssetId || ''} onSelectAccount={a => poner(x.g, { accountAssetId: a.id })} /></div>
                  {!x.terreno && <>
                    <div><p className="font-semibold text-slate-600 mb-1">Depreciación acumulada</p><SearchableAccountSelect size="sm" accounts={accounts} filterImputableOnly valueAccountId={c.accountDepreciationId || ''} onSelectAccount={a => poner(x.g, { accountDepreciationId: a.id })} /></div>
                    <div><p className="font-semibold text-slate-600 mb-1">Gasto por depreciación</p><SearchableAccountSelect size="sm" accounts={accounts} filterImputableOnly valueAccountId={c.accountExpenseId || ''} onSelectAccount={a => poner(x.g, { accountExpenseId: a.id })} /></div>
                  </>}
                  {gasto?.requiereCentroCosto && <select aria-label="Centro de costo" value={c.costCenter || ''} onChange={e => poner(x.g, { costCenter: e.target.value })} className="border rounded-lg p-2"><option value="">Centro de costo…</option>{costCenters.map(cc => <option key={cc.id} value={cc.code}>{cc.code} {cc.name}</option>)}</select>}
                  {gasto?.requiereItemGasto && <select aria-label="Ítem de gasto" value={c.expenseItem || ''} onChange={e => poner(x.g, { expenseItem: e.target.value })} className="border rounded-lg p-2"><option value="">Ítem de gasto…</option>{expenseItems.map(it => <option key={it.id} value={it.code}>{it.code} {it.name}</option>)}</select>}
                </div>
              </div>
            );
          })}
          {comparacion.length > 0 && (
            <table className="w-full">
              <thead><tr className="text-left text-slate-600 border-b"><th className="py-1">Cuenta</th><th className="text-right">Planilla</th><th className="text-right">Contabilidad (apertura)</th><th className="text-right">Diferencia</th></tr></thead>
              <tbody>{comparacion.map(x => { const a = cta(x.id); return (
                <tr key={x.id + x.tipo} className="border-b border-slate-100"><td className="py-1">{a?.code} {a?.name} <span className="text-slate-400">({x.tipo})</span></td><td className="text-right font-mono">{pesos(x.planilla)}</td><td className="text-right font-mono">{pesos(x.libros)}</td><td className={`text-right font-mono font-bold ${Math.abs(x.dif) <= 5 ? 'text-emerald-700' : 'text-rose-700'}`}>{pesos(x.dif)}</td></tr>
              ); })}</tbody>
            </table>
          )}
        </div>
        <div className="p-4 bg-slate-50 border-t flex justify-end items-center gap-3 rounded-b-2xl">
          {filas.length > 0 && !listo && <span className="text-amber-700 font-semibold">{malas.length ? 'Hay filas por corregir.' : 'Elige las cuentas de cada grupo.'}</span>}
          <button onClick={onClose} className="px-4 py-2 border rounded-lg text-slate-700">Cancelar</button>
          <button disabled={!listo || cargando} onClick={async () => {
            if (comparacion.some(x => Math.abs(x.dif) > 5) && !window.confirm('Hay cuentas que no cuadran con la contabilidad. ¿Cargar los activos de todas formas?')) return;
            setCargando(true); try { await onCargar(filas, cuentas, anio); } catch (e: any) { alert(`No se pudieron cargar: ${e?.message || e}`); } finally { setCargando(false); }
          }} className="px-5 py-2 bg-indigo-600 text-white font-bold rounded-lg disabled:opacity-50">{cargando ? 'Cargando…' : `Cargar ${filas.length} activos`}</button>
        </div>
      </div>
    </div>
  );
};
