import React, { useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import { LayoutGrid, Settings2, Save, Search, ExternalLink, Hash, BarChart3, Table2, Map as MapIcon, Check } from 'lucide-react';
import { db } from '../lib/firebase';
import type { Company, Voucher, ChartOfAccount, RCVDocument, Auxiliary } from '../types';
import {
  CATALOGO_VITRINA, VITRINA_POR_ID, AREAS_VITRINA, AreaVitrina, FormatoVitrina, InformeVitrina, ResultadoVitrina,
  seleccionPorDefecto, prepararContexto, calcularInforme,
} from '../utils/vitrinaInformes';

interface Props {
  company: Company;
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  rcvDocuments?: RCVDocument[];
  auxiliaries?: Auxiliary[];
  /** Contador / administrador: puede elegir qué informes usa la empresa */
  puedeConfigurar?: boolean;
  /** Abre el módulo completo del informe (solo dentro de la contabilidad) */
  onAbrirModulo?: (modulo: string) => void;
  periodo?: string; // AAAA-MM de corte
}

const COLORES = ['#4f46e5', '#0d9488', '#d97706', '#be123c'];
const ICONO_FORMATO: Record<FormatoVitrina, React.ElementType> = { 'Número': Hash, 'Gráfico': BarChart3, 'Tabla': Table2, 'Mapa': MapIcon };
const pesos = (n: number) => { const v = Math.round(Number(n) || 0); const t = '$' + Math.abs(v).toLocaleString('es-CL'); return v < 0 ? `(${t})` : t; };
const compacto = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toLocaleString('es-CL', { maximumFractionDigits: 1 })} MM`;
  if (a >= 1e6) return `${(n / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e3) return `${Math.round(n / 1e3).toLocaleString('es-CL')} mil`;
  return Math.round(n).toLocaleString('es-CL');
};

function Contenido({ r }: { r: ResultadoVitrina }) {
  if (r.tipo === 'sinDatos') return <p className="text-xs text-slate-500 italic py-4">{r.motivo}</p>;
  if (r.tipo === 'numero') {
    const color = r.semaforo === 'alerta' ? 'text-rose-700' : r.semaforo === 'ok' ? 'text-emerald-700' : 'text-slate-900';
    return <p className={`text-2xl font-black tabular-nums py-2 ${color}`}>{r.texto}</p>;
  }
  if (r.tipo === 'tabla') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead><tr className="text-[10px] uppercase text-slate-500 border-b border-slate-200">{r.columnas.map((c, i) => <th key={i} className={`py-1 ${i ? 'text-right pl-2' : 'text-left'}`}>{c}</th>)}</tr></thead>
          <tbody>
            {r.filas.map((f, i) => {
              const est = r.estilos?.[i];
              return (
                <tr key={i} className={`border-b border-slate-100 ${est === 'titulo' ? 'font-bold bg-slate-50' : est === 'subtotal' ? 'font-bold border-t border-slate-300' : ''}`}>
                  {f.map((v, j) => <td key={j} className={`py-1 ${j ? 'text-right tabular-nums whitespace-nowrap pl-2' : `truncate max-w-[260px] ${est === 'cuenta' ? 'pl-3 text-slate-600' : ''}`}`} title={j ? undefined : String(v)}>{typeof v === 'number' ? pesos(v) : v}</td>)}
                </tr>
              );
            })}
          </tbody>
          {r.total !== undefined && <tfoot><tr className="font-bold"><td className="py-1">Total</td><td className="py-1 text-right tabular-nums">{pesos(r.total)}</td>{r.columnas.length > 2 && <td />}</tr></tfoot>}
        </table>
      </div>
    );
  }
  if (r.tipo === 'mapa') {
    const max = Math.max(1, ...r.regiones.map(x => x.valor));
    return (
      <div>
        <p className="text-[10px] text-slate-500 mb-1">De norte a sur</p>
        <div className="space-y-0.5">
          {r.regiones.map(x => (
            <div key={x.nombre} className="flex items-center gap-2 text-[11px]">
              <span className="w-36 truncate text-slate-700" title={x.nombre}>{x.nombre}</span>
              <div className="flex-1 h-3 bg-slate-100 rounded">
                <div className="h-3 rounded bg-indigo-500" style={{ width: `${Math.max(0, (x.valor / max) * 100)}%` }} />
              </div>
              <span className="w-24 text-right tabular-nums">{x.valor ? pesos(x.valor) : '-'}</span>
            </div>
          ))}
        </div>
        {r.sinRegion !== 0 && <p className="text-[10px] text-amber-700 mt-2">{pesos(r.sinRegion)} de ventas de {r.clientesSinRegion} cliente(s) sin región en su ficha.</p>}
      </div>
    );
  }
  const datos = r.etiquetas.map((e, i) => Object.fromEntries([['x', e], ...r.series.map(s => [s.nombre, s.valores[i]])]));
  const Graf = r.estilo === 'linea' ? LineChart : BarChart;
  return (
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%">
        <Graf data={datos} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="x" tick={{ fontSize: 10 }} />
          <YAxis tick={{ fontSize: 10 }} tickFormatter={compacto} width={56} />
          <Tooltip formatter={(v: any) => pesos(Number(v))} />
          {r.series.length > 1 && <Legend wrapperStyle={{ fontSize: 10 }} />}
          {r.series.map((s, i) => r.estilo === 'linea'
            ? <Line key={s.nombre} type="monotone" dataKey={s.nombre} stroke={COLORES[i % 4]} strokeWidth={2} dot={false} />
            : <Bar key={s.nombre} dataKey={s.nombre} fill={COLORES[i % 4]} radius={[3, 3, 0, 0]} />)}
        </Graf>
      </ResponsiveContainer>
    </div>
  );
}

export default function VitrinaInformesView({ company, vouchers, accounts, rcvDocuments = [], auxiliaries = [], puedeConfigurar = false, onAbrirModulo, periodo }: Props) {
  const hoy = new Date();
  const [corte, setCorte] = useState<string>(periodo || `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`);
  const guardada = company.vitrina?.seleccion?.length ? company.vitrina.seleccion : seleccionPorDefecto(company.kpiConfig?.enabled);
  const [seleccion, setSeleccion] = useState<string[]>(guardada);
  const [modo, setModo] = useState<'ver' | 'elegir'>('ver');
  const [area, setArea] = useState<AreaVitrina | ''>('');
  const [formato, setFormato] = useState<FormatoVitrina | ''>('');
  const [buscar, setBuscar] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const year = parseInt(corte.slice(0, 4), 10);
  const mes = parseInt(corte.slice(5, 7), 10);
  const ctx = useMemo(() => prepararContexto({ company, vouchers, accounts, rcv: rcvDocuments, auxiliaries, year, mes, inputs: company.kpiInputs?.[String(year)] }),
    [company, vouchers, accounts, rcvDocuments, auxiliaries, year, mes]);

  const elegidos = seleccion.map(id => VITRINA_POR_ID.get(id)).filter(Boolean) as InformeVitrina[];
  const cambiado = JSON.stringify(seleccion) !== JSON.stringify(guardada);

  const filtrados = CATALOGO_VITRINA.filter(i =>
    (!area || i.area === area) && (!formato || i.formato === formato)
    && (!buscar || (i.nombre + ' ' + i.descripcion).toLowerCase().includes(buscar.toLowerCase())));

  const alternar = (id: string) => setSeleccion(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const guardar = async () => {
    setGuardando(true);
    try {
      await updateDoc(doc(db, 'studies', company.studyId, 'companies', company.id), { vitrina: { seleccion, actualizado: new Date().toISOString() } });
      setAviso(`Guardado: ${seleccion.length} informes en la vitrina de ${company.name}.`);
      setTimeout(() => setAviso(null), 4000);
    } catch (e: any) {
      setAviso('No se pudo guardar: ' + (e?.message || e));
    } finally { setGuardando(false); }
  };

  const periodos = useMemo(() => {
    const set = new Set<string>([corte]);
    vouchers.forEach(v => { if (v.date) set.add(v.date.slice(0, 7)); });
    return [...set].filter(p => /^\d{4}-\d{2}$/.test(p)).sort().reverse();
  }, [vouchers, corte]);

  return (
    <div className="space-y-3">
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><LayoutGrid className="w-4 h-4 text-indigo-600" /> Vitrina de informes</h2>
          <p className="text-xs text-slate-500">
            {modo === 'ver' ? `${elegidos.length} informes elegidos para ${company.name}. Cifras acumuladas del año hasta el mes de corte.` : 'Marca los informes que usará esta empresa. Son los que verá el observador.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600">Corte
            <select value={corte} onChange={e => setCorte(e.target.value)} className="border border-slate-300 rounded-md px-2 py-1 font-semibold">
              {periodos.map(p => <option key={p} value={p}>{p.slice(5)}-{p.slice(0, 4)}</option>)}
            </select>
          </label>
          {puedeConfigurar && (
            <button onClick={() => setModo(m => m === 'ver' ? 'elegir' : 'ver')} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold flex items-center gap-1.5">
              <Settings2 className="w-3.5 h-3.5" /> {modo === 'ver' ? 'Elegir informes' : 'Ver vitrina'}
            </button>
          )}
          {puedeConfigurar && cambiado && (
            <button onClick={guardar} disabled={guardando} className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50">
              <Save className="w-3.5 h-3.5" /> {guardando ? 'Guardando…' : 'Guardar selección'}
            </button>
          )}
        </div>
      </div>
      {aviso && <div className="px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">{aviso}</div>}

      {modo === 'elegir' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar informe…" className="pl-7 pr-2 py-1.5 border border-slate-300 rounded-lg w-56" />
            </div>
            <select value={area} onChange={e => setArea(e.target.value as any)} className="border border-slate-300 rounded-lg px-2 py-1.5">
              <option value="">Todas las áreas</option>
              {AREAS_VITRINA.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            <select value={formato} onChange={e => setFormato(e.target.value as any)} className="border border-slate-300 rounded-lg px-2 py-1.5">
              <option value="">Todos los formatos</option>
              {(['Número', 'Gráfico', 'Tabla', 'Mapa'] as FormatoVitrina[]).map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <span className="text-slate-500">{seleccion.length} elegidos de {CATALOGO_VITRINA.length}</span>
            <button onClick={() => setSeleccion(seleccionPorDefecto(company.kpiConfig?.enabled))} className="ml-auto text-indigo-700 font-semibold hover:underline">Volver a la selección sugerida</button>
          </div>
          {AREAS_VITRINA.filter(a => filtrados.some(i => i.area === a)).map(a => (
            <div key={a}>
              <h3 className="text-xs font-bold text-slate-800 mb-1.5">{a}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {filtrados.filter(i => i.area === a).map(i => {
                  const on = seleccion.includes(i.id);
                  const Icono = ICONO_FORMATO[i.formato];
                  return (
                    <button key={i.id} onClick={() => alternar(i.id)}
                      className={`text-left rounded-lg border px-3 py-2 transition-colors ${on ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><Icono className="w-3.5 h-3.5 text-slate-500" />{i.nombre}</span>
                        <span className={`w-4 h-4 rounded border flex items-center justify-center ${on ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300'}`}>{on && <Check className="w-3 h-3" />}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{i.descripcion}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : elegidos.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center text-sm text-slate-500">
          No hay informes elegidos. {puedeConfigurar ? 'Usa "Elegir informes" para armar la vitrina de esta empresa.' : 'Tu contador aún no ha elegido los informes de esta empresa.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {elegidos.map(i => {
            const r = calcularInforme(i, ctx);
            const ancho = r.tipo === 'tabla' && r.columnas.length > 6 ? 'md:col-span-2 xl:col-span-3' : (r.tipo === 'serie' || r.tipo === 'mapa') ? 'md:col-span-2 xl:col-span-1' : '';
            return (
              <div key={i.id} data-informe={i.nombre} className={`bg-white border border-slate-200 rounded-xl p-3 flex flex-col break-inside-avoid ${ancho}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-slate-400">{i.area}</p>
                    <h4 className="text-xs font-bold text-slate-900">{i.nombre}</h4>
                  </div>
                  {onAbrirModulo && i.modulo && (
                    <button onClick={() => onAbrirModulo(i.modulo!)} title="Abrir el informe completo" className="p-1 text-slate-400 hover:text-indigo-700"><ExternalLink className="w-3.5 h-3.5" /></button>
                  )}
                </div>
                <div className="mt-1 flex-1 min-w-0"><Contenido r={r} /></div>
                <p className="text-[10px] text-slate-400 mt-1">{i.descripcion}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
