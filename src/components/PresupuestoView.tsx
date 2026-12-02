import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import type { ChartOfAccount, Voucher } from '../types';
import { presupuestoVsReal, realPorCuentaYMes, repartirAnual, Meses } from '../utils/presupuesto';
import { InputNumeroCL } from './ui/NumeroCL';
import { logAuditEvent } from '../utils/auditLogger';

// GESTIÓN · Presupuesto contra real por cuenta de resultado, acumulado al mes elegido.

const pesos = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CL');
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export default function PresupuestoView({ studyId, companyId, vouchers, accounts }: {
  studyId: string;
  companyId: string;
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
}) {
  const hoy = new Date();
  const [anio, setAnio] = useState(hoy.getFullYear());
  const [hastaMes, setHastaMes] = useState(hoy.getMonth() + 1);
  const [pres, setPres] = useState<Record<string, Meses>>({});
  const [cargado, setCargado] = useState(false);
  const [cambios, setCambios] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [nuevaCuenta, setNuevaCuenta] = useState('');

  const ref = useMemo(() => doc(db, 'studies', studyId, 'companies', companyId, 'presupuestos', String(anio)), [studyId, companyId, anio]);

  useEffect(() => {
    let vivo = true;
    setCargado(false);
    getDoc(ref).then(snap => {
      if (!vivo) return;
      setPres((snap.exists() ? (snap.data().meses || {}) : {}) as Record<string, Meses>);
      setCambios(false);
      setCargado(true);
    }).catch(() => { if (vivo) { setPres({}); setCargado(true); } });
    return () => { vivo = false; };
  }, [ref]);

  const informe = useMemo(() => presupuestoVsReal({ vouchers, accounts, anio, hastaMes, presupuesto: pres }), [vouchers, accounts, anio, hastaMes, pres]);
  const cuentasResultado = useMemo(() => accounts.filter(a => a.isImputable !== false && (a.type === 'Ingreso' || a.type === 'Gasto')).sort((a, b) => a.code.localeCompare(b.code)), [accounts]);
  const sinFila = cuentasResultado.filter(a => !informe.filas.some(f => f.accountId === a.id) && !(pres[a.id] || []).some(x => x));
  // Cuentas presupuestadas en cero que siguen en pantalla mientras se editan
  const filasEditables = useMemo(() => {
    const extra = Object.keys(pres).filter(id => !informe.filas.some(f => f.accountId === id)).map(id => accounts.find(a => a.id === id)).filter(Boolean) as ChartOfAccount[];
    return [...informe.filas, ...extra.map(a => ({ accountId: a.id, code: a.code, name: a.name, tipo: a.type as 'Ingreso' | 'Gasto', presupuesto: 0, real: 0, variacion: 0, variacionPct: null, favorable: null, presupuestoAnual: 0 }))];
  }, [informe.filas, pres, accounts]);

  const fijarAnual = (id: string, anual: number) => { setPres(p => ({ ...p, [id]: repartirAnual(anual) })); setCambios(true); };

  const copiarAnioAnterior = () => {
    const previo = realPorCuentaYMes(vouchers, accounts, anio - 1);
    if (previo.size === 0) { alert(`No hay movimientos de resultado en ${anio - 1}.`); return; }
    if (Object.keys(pres).length && !confirm(`Se reemplazará el presupuesto ${anio} por el real de ${anio - 1}, mes a mes. ¿Continuar?`)) return;
    const nuevo: Record<string, Meses> = {};
    previo.forEach((m, id) => { if (m.some(x => x)) nuevo[id] = [...m]; });
    setPres(nuevo);
    setCambios(true);
  };

  const guardar = async () => {
    try {
      setGuardando(true);
      const limpio: Record<string, Meses> = {};
      Object.entries(pres).forEach(([id, m]) => { if ((m || []).some(x => Number(x))) limpio[id] = m.map(x => Math.round(Number(x) || 0)); });
      await setDoc(ref, { anio, meses: limpio, actualizadoEn: new Date().toISOString(), actualizadoPor: auth.currentUser?.email || '' });
      setPres(limpio);
      setCambios(false);
      logAuditEvent({ userId: auth.currentUser?.uid || 'anon', userEmail: auth.currentUser?.email || '', studyId, companyId, action: 'ACTUALIZAR', module: 'PRESUPUESTO', details: `Presupuesto ${anio} guardado (${Object.keys(limpio).length} cuentas)` } as any);
    } catch (err: any) {
      alert('No se guardó el presupuesto: ' + (err?.message || err));
    } finally {
      setGuardando(false);
    }
  };

  const Totales = ({ titulo, p, r, ingreso }: { titulo: string; p: number; r: number; ingreso: boolean }) => {
    const v = r - p;
    const bien = v === 0 ? null : ingreso ? v > 0 : v < 0;
    return (
      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 min-w-[12rem] flex-1">
        <p className="text-[11px] font-bold text-slate-600">{titulo}</p>
        <p className="text-xs"><span className="text-slate-500">Presupuesto </span><span className="font-mono font-bold">{pesos(p)}</span></p>
        <p className="text-xs"><span className="text-slate-500">Real </span><span className="font-mono font-bold">{pesos(r)}</span></p>
        <p className={`text-xs font-bold ${bien === null ? 'text-slate-600' : bien ? 'text-emerald-700' : 'text-rose-700'}`}>Variación {pesos(v)}</p>
      </div>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">Presupuesto contra real</h3>
          <p className="text-xs text-slate-600">Por cuenta de resultado, acumulado de enero al mes elegido. El monto anual se reparte en 12 meses iguales.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] font-bold text-slate-600">Año
            <select value={anio} onChange={e => { if (cambios && !confirm('Hay cambios sin guardar. ¿Cambiar de año igual?')) return; setAnio(Number(e.target.value)); }} className="block bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs">
              {[hoy.getFullYear() + 1, hoy.getFullYear(), hoy.getFullYear() - 1, hoy.getFullYear() - 2].map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label className="text-[11px] font-bold text-slate-600">Hasta
            <select value={hastaMes} onChange={e => setHastaMes(Number(e.target.value))} className="block bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs">
              {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </label>
          <button type="button" onClick={copiarAnioAnterior} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50">Usar el real de {anio - 1} como base</button>
          <button type="button" onClick={guardar} disabled={!cambios || guardando} className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-bold disabled:opacity-50">
            {guardando ? 'Guardando…' : cambios ? 'Guardar presupuesto' : 'Guardado'}
          </button>
        </div>
      </div>

      {!cargado ? <p className="text-xs text-slate-500">Cargando…</p> : (
        <>
          <div className="flex flex-wrap gap-2">
            <Totales titulo="Ingresos" p={informe.ingresos.presupuesto} r={informe.ingresos.real} ingreso />
            <Totales titulo="Costos y gastos" p={informe.gastos.presupuesto} r={informe.gastos.real} ingreso={false} />
            <Totales titulo="Resultado" p={informe.resultado.presupuesto} r={informe.resultado.real} ingreso />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-black uppercase text-slate-700 border-b border-slate-300">
                  <th className="p-2">Cuenta</th>
                  <th className="p-2 text-right">Presupuesto anual</th>
                  <th className="p-2 text-right">Presupuesto a {MESES[hastaMes - 1].toLowerCase()}</th>
                  <th className="p-2 text-right">Real</th>
                  <th className="p-2 text-right">Variación</th>
                  <th className="p-2 text-right">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filasEditables.map(f => (
                  <tr key={f.accountId} className="hover:bg-slate-50">
                    <td className="p-2 text-sm">
                      <span className="font-mono text-xs text-slate-500 mr-2">{f.code}</span>
                      <span className="font-semibold text-slate-900">{f.name}</span>
                      <span className="ml-2 text-[10px] text-slate-500">{f.tipo === 'Ingreso' ? 'ingreso' : 'gasto'}</span>
                    </td>
                    <td className="p-2 text-right">
                      <InputNumeroCL
                        value={(pres[f.accountId] || []).reduce((t, x) => t + (Number(x) || 0), 0)}
                        onChange={n => fijarAnual(f.accountId, n)}
                        className="w-32 text-right bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-mono"
                        title="Monto anual; se reparte en 12 meses iguales"
                      />
                    </td>
                    <td className="p-2 text-right font-mono text-sm">{pesos(f.presupuesto)}</td>
                    <td className="p-2 text-right font-mono text-sm">{pesos(f.real)}</td>
                    <td className={`p-2 text-right font-mono text-sm font-bold ${f.favorable === null ? 'text-slate-600' : f.favorable ? 'text-emerald-700' : 'text-rose-700'}`}>{pesos(f.variacion)}</td>
                    <td className="p-2 text-right font-mono text-xs">{f.variacionPct === null ? '—' : `${f.variacionPct.toLocaleString('es-CL')}%`}</td>
                  </tr>
                ))}
                {filasEditables.length === 0 && (
                  <tr><td colSpan={6} className="p-3 text-xs text-slate-600">Sin movimientos ni presupuesto en {anio}. Agrega una cuenta o usa el real del año anterior como base.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[11px] font-bold text-slate-600">Agregar cuenta al presupuesto
              <select value={nuevaCuenta} onChange={e => setNuevaCuenta(e.target.value)} className="block bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs min-w-[16rem]">
                <option value="">Elige una cuenta de resultado</option>
                {sinFila.map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
              </select>
            </label>
            <button type="button" disabled={!nuevaCuenta} onClick={() => { setPres(p => ({ ...p, [nuevaCuenta]: Array(12).fill(0) })); setNuevaCuenta(''); }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Agregar</button>
          </div>
        </>
      )}
    </div>
  );
}
