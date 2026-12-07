import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ChevronDown, ChevronRight, FileSpreadsheet, X } from 'lucide-react';
import type { ChartOfAccount, Company, Voucher } from '../types';
import {
  calcularInforme, dimensionesDisponibles, textoDimension, valoresDimension, VISTAS_RAPIDAS,
  type Alcance, type ConfigInforme, type Maestro,
} from '../utils/informeCentroCosto';

interface Props {
  company: Company;
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  costCenters: Maestro[];
  expenseItems: Maestro[];
  projects?: Maestro[];
  products?: Maestro[];
  defaultYear?: number | string;
}

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const pesos = (n: number) => (n ? Math.round(n).toLocaleString('es-CL') : '–');
const sel = 'border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-xs';

/** Tabla dinámica de cuentas de resultado por cualquier análisis (incluidos los propios de la empresa), mes a mes. */
export const InformeCentroCostoView: React.FC<Props> = ({ company, vouchers, accounts, costCenters, expenseItems, projects, products, defaultYear }) => {
  const anioActual = new Date().getFullYear();
  const propias = useMemo(() => company.customAccountColumns || [], [company.customAccountColumns]);
  const dims = useMemo(() => dimensionesDisponibles(propias), [propias]);
  const maestros = useMemo(() => ({ centros: costCenters, items: expenseItems, proyectos: projects || [], productos: products || [] }), [costCenters, expenseItems, projects, products]);

  const [cfg, setCfg] = useState<ConfigInforme>({
    anio: Number(defaultYear) || anioActual, alcance: 'GASTO', filas: 'CUENTA', apertura: 'ITEM', filtroDim: 'CC', filtroValores: [], soloClasificadas: true,
  });
  const set = (p: Partial<ConfigInforme>) => setCfg(c => ({ ...c, ...p }));
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [todoAbierto, setTodoAbierto] = useState(true);

  const anios = useMemo(() => {
    const s = new Set<number>([anioActual]);
    vouchers.forEach(v => { const a = Number(String(v.date || '').slice(0, 4)); if (a > 1990) s.add(a); });
    return [...s].sort((a, b) => b - a);
  }, [vouchers, anioActual]);

  const valoresFiltro = useMemo(
    () => (cfg.filtroDim ? valoresDimension(vouchers as any, accounts as any, maestros, cfg.anio, cfg.alcance, cfg.filtroDim) : []),
    [vouchers, accounts, maestros, cfg.anio, cfg.alcance, cfg.filtroDim],
  );
  const res = useMemo(() => calcularInforme(vouchers as any, accounts as any, maestros, cfg, propias), [vouchers, accounts, maestros, cfg, propias]);

  const mesesConDatos = res.totalMeses.map((t, i) => ({ t, i })).filter(x => x.t !== 0).map(x => x.i);
  const ultimoMes = mesesConDatos.length ? Math.max(...mesesConDatos) : 11;
  const meses = MESES.map((m, i) => ({ m, i })).filter(x => x.i <= ultimoMes);
  const estaAbierto = (k: string) => abiertos[k] ?? todoAbierto;
  const txt = (d: string) => textoDimension(d, propias);
  const vistaActiva = VISTAS_RAPIDAS.find(v => v.filas === cfg.filas && v.apertura === cfg.apertura && v.filtroDim === cfg.filtroDim)?.id;
  const encabezado = `${txt(cfg.filas)}${cfg.apertura ? ` / ${txt(cfg.apertura)}` : ''}`;
  const etiquetaValor = (k: string) => valoresFiltro.find(v => v.code === k)?.name || k;

  const exportar = () => {
    const filtro = cfg.filtroDim && cfg.filtroValores.length ? `${txt(cfg.filtroDim)}: ${cfg.filtroValores.map(etiquetaValor).join(', ')}` : 'Sin filtro';
    const filas: (string | number)[][] = [
      [company.name], [`${cfg.alcance === 'GASTO' ? 'Gastos y costos' : 'Ingresos y ventas'} · Año ${cfg.anio}`], [filtro], [],
      [encabezado, ...meses.map(x => x.m), 'Total'],
    ];
    res.grupos.forEach(g => {
      filas.push([g.nombre, ...meses.map(x => Math.round(g.meses[x.i])), Math.round(g.total)]);
      g.aperturas.forEach(a => filas.push([`    ${a.nombre}`, ...meses.map(x => Math.round(a.meses[x.i])), Math.round(a.total)]));
    });
    filas.push(['Total', ...meses.map(x => Math.round(res.totalMeses[x.i])), Math.round(res.total)]);
    const ws = XLSX.utils.aoa_to_sheet(filas);
    ws['!cols'] = [{ wch: 48 }, ...meses.map(() => ({ wch: 14 })), { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Informe');
    XLSX.writeFile(wb, `Tabla_dinamica_${cfg.anio}_${(company.rut || '').replace(/[^0-9kK]/g, '')}.xlsx`);
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Tabla dinámica por análisis</h2>
            <p className="text-xs text-slate-500 max-w-3xl">
              Gastos o ventas mes a mes, por cuenta, centro de costo, ítem de gasto, proyecto, producto, cliente o proveedor, o por los análisis propios de la empresa{propias.length ? ` (${propias.join(', ')})` : ''}. Un análisis nuevo aparece aquí solo.
            </p>
          </div>
          <button onClick={exportar} disabled={!res.grupos.length}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 disabled:opacity-40">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Exportar Excel
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">Vistas rápidas:</span>
          {VISTAS_RAPIDAS.map(v => (
            <button key={v.id} onClick={() => { set({ alcance: 'GASTO', filas: v.filas, apertura: v.apertura, filtroDim: v.filtroDim, filtroValores: [] }); setAbiertos({}); }}
              className={`px-3 py-1.5 rounded-lg font-bold border ${vistaActiva === v.id && cfg.alcance === 'GASTO' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}>
              {v.texto}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <label className="text-xs text-slate-600 space-y-1">
            <div className="font-semibold">Año</div>
            <select value={cfg.anio} onChange={e => set({ anio: Number(e.target.value), filtroValores: [] })} className={`${sel} w-full`}>
              {anios.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600 space-y-1">
            <div className="font-semibold">Cuentas</div>
            <select value={cfg.alcance} onChange={e => set({ alcance: e.target.value as Alcance, filtroValores: [] })} className={`${sel} w-full`}>
              <option value="GASTO">Gastos y costos</option>
              <option value="INGRESO">Ingresos y ventas</option>
            </select>
          </label>
          <label className="text-xs text-slate-600 space-y-1">
            <div className="font-semibold">Filas</div>
            <select value={cfg.filas} onChange={e => { set({ filas: e.target.value }); setAbiertos({}); }} className={`${sel} w-full`}>
              {dims.map(d => <option key={d.id} value={d.id}>{d.texto}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600 space-y-1">
            <div className="font-semibold">Abrir cada fila por</div>
            <select value={cfg.apertura} onChange={e => set({ apertura: e.target.value })} className={`${sel} w-full`}>
              <option value="">Sin apertura</option>
              {dims.filter(d => d.id !== cfg.filas).map(d => <option key={d.id} value={d.id}>{d.texto}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600 space-y-1">
            <div className="font-semibold">Filtrar por</div>
            <select value={cfg.filtroDim} onChange={e => set({ filtroDim: e.target.value, filtroValores: [] })} className={`${sel} w-full`}>
              <option value="">Sin filtro</option>
              {dims.map(d => <option key={d.id} value={d.id}>{d.texto}</option>)}
            </select>
          </label>
        </div>

        {cfg.filtroDim && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value="" onChange={e => e.target.value && set({ filtroValores: [...cfg.filtroValores, e.target.value] })} className={`${sel} min-w-[14rem]`}>
              <option value="">{cfg.filtroValores.length ? `Agregar otro ${txt(cfg.filtroDim).toLowerCase()}…` : `Todos (elige uno o varios ${txt(cfg.filtroDim).toLowerCase()})`}</option>
              {valoresFiltro.filter(v => !cfg.filtroValores.includes(v.code)).map(v => <option key={v.code} value={v.code}>{v.name || v.code}</option>)}
            </select>
            {cfg.filtroValores.map(k => (
              <span key={k} className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-full pl-2.5 pr-1 py-0.5 font-semibold">
                {etiquetaValor(k)}
                <button onClick={() => set({ filtroValores: cfg.filtroValores.filter(x => x !== k) })} className="p-0.5 hover:bg-indigo-100 rounded-full" title="Quitar"><X className="w-3 h-3" /></button>
              </span>
            ))}
          </div>
        )}

        <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
          <input type="checkbox" checked={cfg.soloClasificadas} onChange={e => set({ soloClasificadas: e.target.checked })} />
          Solo líneas que tienen {[cfg.filas, cfg.apertura].filter(d => d && d !== 'CUENTA').map(d => txt(d).toLowerCase()).join(' o ') || 'el análisis elegido'} (si lo desmarcas, lo que falta clasificar aparece como "Sin …")
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        {res.grupos.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center">No hay movimientos en {cfg.anio} con lo seleccionado.</div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-2 text-xs">
              <span className="text-slate-500">{res.grupos.length} fila(s) · {res.lineas.toLocaleString('es-CL')} línea(s) de comprobante</span>
              {cfg.apertura && (
                <button className="text-indigo-700 font-semibold" onClick={() => { setTodoAbierto(!todoAbierto); setAbiertos({}); }}>
                  {todoAbierto ? 'Cerrar todo' : 'Abrir todo'}
                </button>
              )}
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2 sticky left-0 bg-slate-50 min-w-[16rem]">{encabezado}</th>
                    {meses.map(x => <th key={x.i} className="text-right px-3 py-2 whitespace-nowrap">{x.m}</th>)}
                    <th className="text-right px-3 py-2 bg-slate-100">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {res.grupos.map(g => (
                    <React.Fragment key={g.clave}>
                      <tr className={`border-t border-slate-200 bg-indigo-50/40 font-semibold text-slate-800 ${cfg.apertura ? 'cursor-pointer' : ''}`}
                        onClick={() => cfg.apertura && setAbiertos(a => ({ ...a, [g.clave]: !estaAbierto(g.clave) }))}>
                        <td className="px-3 py-1.5 sticky left-0 bg-indigo-50/90">
                          <span className="inline-flex items-center gap-1">
                            {cfg.apertura && (estaAbierto(g.clave) ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />)}
                            {g.nombre}
                          </span>
                        </td>
                        {meses.map(x => <td key={x.i} className="px-3 py-1.5 text-right font-mono">{pesos(g.meses[x.i])}</td>)}
                        <td className="px-3 py-1.5 text-right font-mono bg-indigo-50">{pesos(g.total)}</td>
                      </tr>
                      {cfg.apertura && estaAbierto(g.clave) && g.aperturas.map(a => (
                        <tr key={`${g.clave}|${a.clave}`} className="border-t border-slate-100 text-slate-600">
                          <td className="pl-9 pr-3 py-1 sticky left-0 bg-white">{a.nombre}</td>
                          {meses.map(x => <td key={x.i} className="px-3 py-1 text-right font-mono">{pesos(a.meses[x.i])}</td>)}
                          <td className="px-3 py-1 text-right font-mono bg-slate-50">{pesos(a.total)}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                    <td className="px-3 py-2 sticky left-0 bg-slate-100">Total</td>
                    {meses.map(x => <td key={x.i} className="px-3 py-2 text-right font-mono">{pesos(res.totalMeses[x.i])}</td>)}
                    <td className="px-3 py-2 text-right font-mono">{pesos(res.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
