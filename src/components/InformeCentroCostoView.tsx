import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ChevronDown, ChevronRight, FileSpreadsheet } from 'lucide-react';
import type { ChartOfAccount, Company, CostCenterMaster, ExpenseItemMaster, Voucher } from '../types';
import { calcularInforme, opcionesInforme, type ModoInforme } from '../utils/informeCentroCosto';

interface Props {
  company: Company;
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  costCenters: CostCenterMaster[];
  expenseItems: ExpenseItemMaster[];
  defaultYear?: number | string;
}

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const pesos = (n: number) => (n ? Math.round(n).toLocaleString('es-CL') : '–');

const MODOS: { id: ModoInforme; texto: string; ayuda: string }[] = [
  { id: 'CUENTA', texto: 'Cuenta contable', ayuda: 'Filas por centro de costo, abiertas por ítem de gasto' },
  { id: 'CC', texto: 'Centro de costo', ayuda: 'Filas por cuenta, abiertas por ítem de gasto' },
  { id: 'ITEM', texto: 'Ítem de gasto', ayuda: 'Filas por cuenta, abiertas por centro de costo' },
];

/** Tabla dinámica de gastos por centro de costo, ítem de gasto y cuenta, con los meses en columnas. */
export const InformeCentroCostoView: React.FC<Props> = ({ company, vouchers, accounts, costCenters, expenseItems, defaultYear }) => {
  const anioActual = new Date().getFullYear();
  const [anio, setAnio] = useState<number>(Number(defaultYear) || anioActual);
  const [modo, setModo] = useState<ModoInforme>('CC');
  const [seleccion, setSeleccion] = useState('');
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [todoAbierto, setTodoAbierto] = useState(true);

  const anios = useMemo(() => {
    const s = new Set<number>([anioActual]);
    vouchers.forEach(v => { const a = Number(String(v.date || '').slice(0, 4)); if (a > 1990) s.add(a); });
    return [...s].sort((a, b) => b - a);
  }, [vouchers, anioActual]);

  const opciones = useMemo(() => opcionesInforme(vouchers as any, accounts as any, costCenters, expenseItems, anio), [vouchers, accounts, costCenters, expenseItems, anio]);
  const res = useMemo(() => calcularInforme(vouchers as any, accounts as any, costCenters, expenseItems, anio, modo, seleccion), [vouchers, accounts, costCenters, expenseItems, anio, modo, seleccion]);
  const mesesConDatos = res.totalMeses.map((t, i) => ({ t, i })).filter(x => x.t !== 0).map(x => x.i);
  const ultimoMes = mesesConDatos.length ? Math.max(...mesesConDatos) : 11;
  const meses = MESES.map((m, i) => ({ m, i })).filter(x => x.i <= ultimoMes);
  const estaAbierto = (k: string) => abiertos[k] ?? todoAbierto;

  const cambiarModo = (m: ModoInforme) => { setModo(m); setSeleccion(''); setAbiertos({}); };
  const nombreSel = seleccion ? (opciones[modo].find(o => o.code === seleccion)?.name || '') : '';

  const exportar = () => {
    const titulo = `${MODOS.find(x => x.id === modo)!.texto}: ${seleccion ? `${seleccion}${nombreSel ? ` · ${nombreSel}` : ''}` : 'Todos'}`;
    const filas: (string | number)[][] = [
      [company.name], [`Gastos por centro de costo e ítem · Año ${anio}`], [titulo], [],
      [`${res.etiquetaGrupo} / ${res.etiquetaApertura}`, ...meses.map(x => x.m), 'Total'],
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
    XLSX.writeFile(wb, `Gastos_CC_Item_${anio}_${(company.rut || '').replace(/[^0-9kK]/g, '')}.xlsx`);
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Gastos por centro de costo e ítem</h2>
            <p className="text-xs text-slate-500 max-w-3xl">
              Suma, mes a mes, todas las cuentas de gasto y costo que tienen centro de costo o ítem de gasto. El monto es debe menos haber: un abono rebaja el gasto.
            </p>
          </div>
          <button onClick={exportar} disabled={!res.grupos.length}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 disabled:opacity-40">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Exportar Excel
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-600 space-y-1">
            <div className="font-semibold">Año</div>
            <select value={anio} onChange={e => { setAnio(Number(e.target.value)); setSeleccion(''); }} className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-xs">
              {anios.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <div className="text-xs text-slate-600 space-y-1">
            <div className="font-semibold">Ver por</div>
            <div className="flex flex-wrap gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200">
              {MODOS.map(m => (
                <button key={m.id} onClick={() => cambiarModo(m.id)} title={m.ayuda}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${modo === m.id ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-white'}`}>
                  {m.texto}
                </button>
              ))}
            </div>
          </div>
          <label className="text-xs text-slate-600 space-y-1 min-w-[16rem] flex-1">
            <div className="font-semibold">{MODOS.find(x => x.id === modo)!.texto}</div>
            <select value={seleccion} onChange={e => setSeleccion(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-xs w-full">
              <option value="">Todos</option>
              {opciones[modo].map(o => <option key={o.code} value={o.code}>{o.code}{o.name ? ` · ${o.name}` : ''}</option>)}
            </select>
          </label>
        </div>
        <p className="text-[11px] text-slate-500">{MODOS.find(x => x.id === modo)!.ayuda}.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        {res.grupos.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center">
            No hay gastos con centro de costo o ítem de gasto en {anio}{seleccion ? ' para lo seleccionado' : ''}.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-2 text-xs">
              <span className="text-slate-500">{res.grupos.length} {res.etiquetaGrupo.toLowerCase()}(s) · {res.lineas.toLocaleString('es-CL')} línea(s) de comprobante</span>
              <button className="text-indigo-700 font-semibold" onClick={() => { setTodoAbierto(!todoAbierto); setAbiertos({}); }}>
                {todoAbierto ? 'Cerrar todo' : 'Abrir todo'}
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="text-left px-3 py-2 sticky left-0 bg-slate-50 min-w-[16rem]">{res.etiquetaGrupo} / {res.etiquetaApertura}</th>
                    {meses.map(x => <th key={x.i} className="text-right px-3 py-2 whitespace-nowrap">{x.m}</th>)}
                    <th className="text-right px-3 py-2 bg-slate-100">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {res.grupos.map(g => (
                    <React.Fragment key={g.clave}>
                      <tr className="border-t border-slate-200 bg-indigo-50/40 font-semibold text-slate-800 cursor-pointer" onClick={() => setAbiertos(a => ({ ...a, [g.clave]: !estaAbierto(g.clave) }))}>
                        <td className="px-3 py-1.5 sticky left-0 bg-indigo-50/90">
                          <span className="inline-flex items-center gap-1">
                            {estaAbierto(g.clave) ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            {g.nombre}
                          </span>
                        </td>
                        {meses.map(x => <td key={x.i} className="px-3 py-1.5 text-right font-mono">{pesos(g.meses[x.i])}</td>)}
                        <td className="px-3 py-1.5 text-right font-mono bg-indigo-50">{pesos(g.total)}</td>
                      </tr>
                      {estaAbierto(g.clave) && g.aperturas.map(a => (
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
