import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ChartOfAccount, CostCenterMaster, ExpenseItemMaster } from '../types';
import { SearchableAccountSelect } from './SearchableAccountSelect';
import { pesosAF as pesos, esCuentaActivoFijo, CATEGORIAS_AF, COLUMNAS_AF, COLUMNAS_CUENTAS_AF, COLUMNAS_TRIB_AF, CuentasActivo, FilaImportada, leerPlanillaActivos, resolverCuentasPlanilla } from '../utils/activoFijoContable';

interface Props {
  accounts: ChartOfAccount[];
  costCenters: CostCenterMaster[];
  expenseItems: ExpenseItemMaster[];
  codigosExistentes: string[];
  anioCierreInicial: number;
  /** Saldo contable de la cuenta al 1 de enero siguiente al cierre (deudor positivo). */
  saldoApertura: (accountId: string, anioCierre: number) => number;
  onCargar: (filas: FilaImportada[], cuentasPorActivo: Record<string, CuentasActivo>, anioCierre: number) => Promise<void>;
  onClose: () => void;
}

export const ImportarActivosModal: React.FC<Props> = ({ accounts, costCenters, expenseItems, codigosExistentes, anioCierreInicial, saldoApertura, onCargar, onClose }) => {
  const [anio, setAnio] = useState(anioCierreInicial);
  const [celdas, setCeldas] = useState<unknown[][] | null>(null);
  const [erroresCuentas, setErroresCuentas] = useState<string[]>([]);
  // Cuentas de cada bien. El gasto depende de quién lo usa (costo de venta, administración…), no del grupo
  const [gastos, setGastos] = useState<Record<string, CuentasActivo>>({});
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const [paraMarcados, setParaMarcados] = useState<Record<string, CuentasActivo>>({});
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
  const cuentasAF = useMemo(() => accounts.filter(esCuentaActivoFijo), [accounts]);
  const cta = (id?: string) => accounts.find(a => a.id === id);
  /** Deja solo los análisis que la cuenta de gasto exige. */
  const limpiar = (c: CuentasActivo): CuentasActivo => {
    const g = cta(c.accountExpenseId);
    return { ...(c.accountAssetId ? { accountAssetId: c.accountAssetId } : {}), ...(c.accountDepreciationId ? { accountDepreciationId: c.accountDepreciationId } : {}), ...(c.accountExpenseId ? { accountExpenseId: c.accountExpenseId } : {}), ...(g?.requiereCentroCosto && c.costCenter ? { costCenter: c.costCenter } : {}), ...(g?.requiereItemGasto && c.expenseItem ? { expenseItem: c.expenseItem } : {}) };
  };
  /** Un bien ya depreciado no genera gasto: no se le exige la cuenta. */
  const llevaGasto = (f: FilaImportada) => f.category !== 'TERRENOS' && f.mesesRestantes > 0;
  const gastoListo = (f: FilaImportada) => {
    const c = gastos[f.codigo] || {}; const g = cta(c.accountExpenseId);
    if (!g) return !llevaGasto(f);
    return (!g.requiereCentroCosto || !!c.costCenter) && (!g.requiereItemGasto || !!c.expenseItem);
  };
  const completo = (x: typeof grupos[number]) => {
    return x.fs.every(f => { const c = gastos[f.codigo] || {}; return !!c.accountAssetId && (f.category === 'TERRENOS' || !!c.accountDepreciationId) && gastoListo(f); });
  };
  const ponerGasto = (codigo: string, c: Partial<CuentasActivo>) => setGastos(p => ({ ...p, [codigo]: limpiar({ ...p[codigo], ...c }) }));
  const selectorAnalisis = (c: CuentasActivo, poner: (x: Partial<CuentasActivo>) => void, de: string) => {
    const g = cta(c.accountExpenseId);
    return <>
      {g?.requiereCentroCosto ? <select aria-label={`Centro de costo ${de}`} value={c.costCenter || ''} onChange={e => poner({ costCenter: e.target.value })} className="w-full border rounded-lg p-1.5 bg-white"><option value="">Centro de costo…</option>{costCenters.map(cc => <option key={cc.id} value={cc.code}>{cc.code} {cc.name}</option>)}</select> : <span />}
      {g?.requiereItemGasto ? <select aria-label={`Ítem de gasto ${de}`} value={c.expenseItem || ''} onChange={e => poner({ expenseItem: e.target.value })} className="w-full border rounded-lg p-1.5 bg-white"><option value="">Ítem de gasto…</option>{expenseItems.map(it => <option key={it.id} value={it.code}>{it.code} {it.name}</option>)}</select> : <span />}
    </>;
  };
  const listo = filas.length > 0 && !malas.length && grupos.every(completo);
  const ponerGrupo = (fs: FilaImportada[], c: Partial<CuentasActivo>) => setGastos(p => ({ ...p, ...Object.fromEntries(fs.map(f => [f.codigo, { ...p[f.codigo], ...c }])) }));
  /** Cuenta común del grupo: '' si falta, null si los bienes tienen cuentas distintas. */
  const comun = (fs: FilaImportada[], k: 'accountAssetId' | 'accountDepreciationId'): string | null => { const v = [...new Set(fs.map(f => gastos[f.codigo]?.[k] || ''))]; return v.length === 1 ? v[0] : null; };

  // Comparación con los libros por cuenta (varios grupos pueden compartir cuenta)
  const comparacion = useMemo(() => {
    const m = new Map<string, { id: string; tipo: string; planilla: number }>();
    const sumar = (id: string | undefined, tipo: string, n: number) => { if (!id) return; const k = id + tipo; const x = m.get(k) || { id, tipo, planilla: 0 }; x.planilla += n; m.set(k, x); };
    filas.forEach(f => { sumar(gastos[f.codigo]?.accountAssetId, 'Activo', f.valor || 0); sumar(gastos[f.codigo]?.accountDepreciationId, 'Dep. acumulada', -(f.depAcumulada || 0)); });
    return [...m.values()].map(x => { const libros = saldoApertura(x.id, anio); return { ...x, libros, dif: x.planilla - libros }; });
  }, [filas, gastos, anio, saldoApertura]);

  const leer = async (f?: File) => {
    if (!f) return;
    setErrorLectura('');
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const datos = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true }) as unknown[][];
      const x = resolverCuentasPlanilla(leerPlanillaActivos(datos, codigosExistentes, anio).filas, accounts, costCenters, expenseItems);
      setGastos(x.porActivo); setErroresCuentas(x.errores); setMarcados({}); setParaMarcados({});
      setCeldas(datos);
    } catch (e: any) { setErrorLectura(`No se pudo leer el archivo: ${e?.message || e}`); }
  };
  /** Plantilla con todas las columnas y las listas de la empresa. Si ya hay activos leídos, los incluye con lo avanzado. */
  const plantilla = () => {
    const wb = XLSX.utils.book_new();
    const cab = [...COLUMNAS_AF, ...COLUMNAS_CUENTAS_AF, ...COLUMNAS_TRIB_AF];
    const hoja = (nombre: string, m: unknown[][], anchos: number[]) => { const ws = XLSX.utils.aoa_to_sheet(m); ws['!cols'] = anchos.map(wch => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, nombre); };
    hoja('Activos', [cab, ...filas.map(f => {
      const c = gastos[f.codigo] || {};
      return [f.codigo, f.nombre, f.grupo, f.fecha.split('-').reverse().join('/'), f.valor, f.depAcumulada, f.mesesRestantes, cta(c.accountAssetId)?.code || f.cuentas.activo, cta(c.accountDepreciationId)?.code || f.cuentas.depreciacion, cta(c.accountExpenseId)?.code || f.cuentas.gasto, c.costCenter || f.cuentas.centro, c.expenseItem || f.cuentas.item, f.valorTrib ?? '', f.depTrib ?? '', f.mesesTrib ?? ''];
    })], [10, 44, 42, 13, 16, 24, 20, 15, 22, 14, 16, 14, 16, 24, 30]);
    const sino = (v?: boolean) => (v ? 'SI' : '');
    hoja('Plan de cuentas', [['Código', 'Cuenta', 'Tipo', 'Activo fijo', 'Pide centro de costo', 'Pide ítem'], ...accounts.filter(a => a.isImputable !== false).slice().sort((a, b) => a.code.localeCompare(b.code)).map(a => [a.code, a.name, a.type, sino(a.esActivoFijo), sino(a.requiereCentroCosto), sino(a.requiereItemGasto)])], [14, 46, 12, 12, 20, 12]);
    hoja('Centros de costo', [['Código', 'Centro de costo'], ...costCenters.filter(c => c.estado !== 'Inactivo').map(c => [c.code, c.name])], [14, 46]);
    hoja('Ítems de gasto', [['Código', 'Ítem de gasto'], ...expenseItems.filter(c => c.estado !== 'Inactivo').map(c => [c.code, c.name])], [14, 46]);
    hoja('Grupos', [['Grupo'], ...Object.values(CATEGORIAS_AF).map(g => [g])], [46]);
    XLSX.writeFile(wb, 'Plantilla_Activo_Fijo.xlsx');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col text-xs">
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
            <button onClick={plantilla} className="px-3 py-1.5 border rounded-lg font-semibold text-slate-700 hover:bg-slate-50">{filas.length ? 'Descargar planilla con lo avanzado' : 'Descargar plantilla'}</button>
          </div>
          <p className="text-slate-500">No genera ningún comprobante: la contabilidad ya tiene la apertura. Solo registra el detalle de cada bien. Las columnas tributarias se llenan solo si difieren de los libros.</p>
          {!cuentasAF.length && <p className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 font-semibold">Ninguna cuenta está marcada como activo fijo. Márcalas en Plan de Cuentas, columna “Activo fijo”.</p>}
          {(errorLectura || lectura?.error) && <p className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">{errorLectura || lectura?.error}</p>}
          {malas.length > 0 && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              <p className="font-bold">Corrige estas filas en la planilla y vuelve a cargarla:</p>
              {malas.slice(0, 15).map(f => <p key={f.fila}>Fila {f.fila} {f.nombre}: {f.errores.join(', ')}</p>)}
              {malas.length > 15 && <p>…y {malas.length - 15} más.</p>}
            </div>
          )}
          {erroresCuentas.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900">
              <p className="font-bold">Estos códigos de la planilla no se pudieron usar. Corrígelos en Excel o elige la cuenta aquí:</p>
              {erroresCuentas.slice(0, 15).map(t => <p key={t}>{t}</p>)}
              {erroresCuentas.length > 15 && <p>…y {erroresCuentas.length - 15} más.</p>}
            </div>
          )}
          {grupos.map(x => {
            const cBien = comun(x.fs, 'accountAssetId'), cDep = comun(x.fs, 'accountDepreciationId');
            const deGasto = x.fs.filter(f => f.category !== 'TERRENOS');
            const sel = deGasto.filter(f => marcados[f.codigo]);
            const pend = x.fs.filter(f => !gastoListo(f)).length;
            const pm = paraMarcados[x.g] || {};
            return (
              <div key={x.g} className={`rounded-xl border p-3 space-y-2 ${completo(x) ? 'border-emerald-300' : 'border-amber-300'}`}>
                <p className="font-bold text-slate-900">{x.g} <span className="font-normal text-slate-500">· {x.fs.length} bienes · valor {pesos(x.valor)} · dep. acumulada {pesos(-x.dep)} · neto {pesos(x.valor - x.dep)}</span></p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div><p className="font-semibold text-slate-600 mb-1">Cuenta de balance del activo</p><SearchableAccountSelect size="sm" accounts={cuentasAF} filterImputableOnly valueAccountId={cBien || ''} placeholder={cBien === null ? 'Varias cuentas (según la planilla)' : undefined} onSelectAccount={a => ponerGrupo(x.fs, { accountAssetId: a.id })} /></div>
                  {!x.terreno && <>
                    <div><p className="font-semibold text-slate-600 mb-1">Depreciación acumulada</p><SearchableAccountSelect size="sm" accounts={cuentasAF} filterImputableOnly valueAccountId={cDep || ''} placeholder={cDep === null ? 'Varias cuentas (según la planilla)' : undefined} onSelectAccount={a => ponerGrupo(x.fs, { accountDepreciationId: a.id })} /></div>
                  </>}
                </div>
                {deGasto.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-slate-600">Gasto por depreciación de cada activo {pend > 0 ? <span className="text-amber-700">· faltan {pend}</span> : <span className="text-emerald-700">· completo</span>}</p>
                    {deGasto.length > 1 && (
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 items-center bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1.5 font-semibold text-slate-700"><input type="checkbox" checked={sel.length === deGasto.length} onChange={e => setMarcados(p => ({ ...p, ...Object.fromEntries(deGasto.map(f => [f.codigo, e.target.checked])) }))} />Todos</label>
                          <button type="button" disabled={!sel.length || !pm.accountExpenseId} onClick={() => { setGastos(p => ({ ...p, ...Object.fromEntries(sel.map(f => [f.codigo, limpiar({ accountAssetId: p[f.codigo]?.accountAssetId, accountDepreciationId: p[f.codigo]?.accountDepreciationId, ...pm })])) })); setMarcados(p => ({ ...p, ...Object.fromEntries(sel.map(f => [f.codigo, false])) })); }} className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white font-bold disabled:opacity-40">Aplicar a {sel.length} marcados</button>
                        </div>
                        <SearchableAccountSelect size="sm" accounts={accounts} filterImputableOnly valueAccountId={pm.accountExpenseId || ''} onSelectAccount={a => setParaMarcados(p => ({ ...p, [x.g]: limpiar({ ...p[x.g], accountExpenseId: a.id }) }))} />
                        {selectorAnalisis(pm, y => setParaMarcados(p => ({ ...p, [x.g]: { ...p[x.g], ...y } })), 'para los marcados')}
                      </div>
                    )}
                    {deGasto.map(f => (
                      <div key={f.codigo} data-activo={f.codigo} className="grid grid-cols-1 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 items-center border-b border-slate-100 pb-1.5">
                        <label className="flex items-start gap-1.5 min-w-0">
                          {deGasto.length > 1 && <input type="checkbox" className="mt-0.5" checked={!!marcados[f.codigo]} onChange={e => setMarcados(p => ({ ...p, [f.codigo]: e.target.checked }))} />}
                          <span className="min-w-0"><span className={`block truncate font-semibold ${gastoListo(f) ? 'text-slate-800' : 'text-amber-800'}`} title={f.nombre}>{f.codigo} {f.nombre}</span>
                            <span className="text-slate-500">{f.fecha.split('-').reverse().join('/')} · {llevaGasto(f) ? `por depreciar ${pesos(f.valor - f.depAcumulada)}` : 'ya depreciado, sin gasto'}</span></span>
                        </label>
                        <SearchableAccountSelect size="sm" accounts={accounts} filterImputableOnly valueAccountId={gastos[f.codigo]?.accountExpenseId || ''} onSelectAccount={a => ponerGasto(f.codigo, { accountExpenseId: a.id })} />
                        {selectorAnalisis(gastos[f.codigo] || {}, y => ponerGasto(f.codigo, y), f.codigo)}
                      </div>
                    ))}
                  </div>
                )}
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
          {filas.length > 0 && !listo && <span className="text-amber-700 font-semibold">{malas.length ? 'Hay filas por corregir.' : 'Completa las cuentas de los activos en amarillo.'}</span>}
          <button onClick={onClose} className="px-4 py-2 border rounded-lg text-slate-700">Cancelar</button>
          <button disabled={!listo || cargando} onClick={async () => {
            if (comparacion.some(x => Math.abs(x.dif) > 5) && !window.confirm('Hay cuentas que no cuadran con la contabilidad. ¿Cargar los activos de todas formas?')) return;
            setCargando(true); try { await onCargar(filas, gastos, anio); } catch (e: any) { alert(`No se pudieron cargar: ${e?.message || e}`); } finally { setCargando(false); }
          }} className="px-5 py-2 bg-indigo-600 text-white font-bold rounded-lg disabled:opacity-50">{cargando ? 'Cargando…' : `Cargar ${filas.length} activos`}</button>
        </div>
      </div>
    </div>
  );
};
