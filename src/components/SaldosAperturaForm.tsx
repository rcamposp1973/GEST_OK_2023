import React, { useEffect, useState } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import type { SaldosApertura } from '../utils/gestRta/apertura';

/** Monto con signo (los ajustes pueden ser negativos). */
export const MontoConSigno: React.FC<{ value: number; onChange: (n: number) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const [txt, setTxt] = useState(value ? value.toLocaleString('es-CL') : '');
  const [foco, setFoco] = useState(false);
  useEffect(() => { if (!foco) setTxt(value ? value.toLocaleString('es-CL') : ''); }, [value, foco]);
  return (
    <input
      type="text" inputMode="numeric" disabled={disabled} value={txt} placeholder="0"
      onFocus={() => setFoco(true)}
      onBlur={() => setFoco(false)}
      onChange={e => {
        const neg = e.target.value.trim().startsWith('-');
        const dig = e.target.value.replace(/\D/g, '');
        const n = dig ? parseInt(dig, 10) * (neg ? -1 : 1) : 0;
        setTxt(dig ? (neg ? '-' : '') + parseInt(dig, 10).toLocaleString('es-CL') : (neg ? '-' : ''));
        onChange(n);
      }}
      className="w-32 border border-slate-300 rounded-md px-2 py-1 text-right font-mono text-xs disabled:bg-slate-50"
    />
  );
};

export const SaldosAperturaForm: React.FC<{ saldos: SaldosApertura | null; anio: number; disabled?: boolean; onGuardar: (s: SaldosApertura) => void; general?: boolean; regimen?: '14_D8' | '14_D3' | '14_A' }> = ({ saldos, anio, disabled, onGuardar, general, regimen }) => {
  const [s, setS] = useState<SaldosApertura>(saldos || { anioInicio: anio, cptInicial: 0, perdidaArrastre: 0, notas: '' });
  useEffect(() => { if (saldos) setS(saldos); }, [saldos]);
  return (
    <div className="border border-slate-200 rounded-xl bg-white p-4 max-w-xl space-y-3 text-sm">
      <p className="text-slate-600">Determinaciones del año anterior, según el último F22 presentado antes de usar el sistema.</p>
      <label className="flex items-center justify-between gap-3"><span>Primer año comercial en el sistema</span>
        <input disabled={disabled} type="number" value={s.anioInicio} onChange={e => setS({ ...s, anioInicio: Number(e.target.value) || anio })} className="w-24 border border-slate-300 rounded-md px-2 py-1 text-right" /></label>
      <label className="flex items-center justify-between gap-3"><span>CPT inicial (F22 anterior, cód. 1545/1581)</span>
        <MontoConSigno value={s.cptInicial} disabled={disabled} onChange={n => setS({ ...s, cptInicial: n })} /></label>
      <label className="flex items-center justify-between gap-3"><span>Pérdida tributaria de arrastre</span>
        <MontoConSigno value={s.perdidaArrastre} disabled={disabled} onChange={n => setS({ ...s, perdidaArrastre: Math.abs(n) })} /></label>
      <label className="flex items-center justify-between gap-3"><span>RLI del año anterior (0 si hubo pérdida)</span>
        <MontoConSigno value={Number(s.rliAnterior) || 0} disabled={disabled} onChange={n => setS({ ...s, rliAnterior: Math.abs(n) })} /></label>
      <label className="flex items-center justify-between gap-3"><span>Impuesto de Primera Categoría del año anterior</span>
        <MontoConSigno value={Number(s.idpcAnterior) || 0} disabled={disabled} onChange={n => setS({ ...s, idpcAnterior: Math.abs(n) })} /></label>
      {general && (
        <div className="border-t border-slate-200 pt-2 space-y-2">
          <p className="text-xs font-semibold text-slate-700">Ajustes temporales de la RLI anterior que se revierten este año</p>
          <p className="text-xs text-slate-500">Como se declararon el año anterior; por ejemplo, una provisión de vacaciones agregada. El sistema propone el ajuste contrario. La depreciación no va aquí: sale de Activo Fijo.</p>
          {(s.ajustesTemporales || []).map(a => { const poner = (c: Partial<typeof a>) => setS({ ...s, ajustesTemporales: (s.ajustesTemporales || []).map(x => x.id === a.id ? { ...x, ...c } : x) }); return (
            <div key={a.id} className="flex flex-wrap items-center gap-2">
              <select aria-label="Tipo de ajuste" disabled={disabled} value={a.tipo} onChange={e => poner({ tipo: e.target.value as any })} className="border border-slate-300 rounded-md px-2 py-1 text-xs"><option value="AGREGADO">Se agregó</option><option value="DEDUCCION">Se dedujo</option></select>
              <input aria-label="Concepto" disabled={disabled} value={a.concepto} placeholder="Concepto" onChange={e => poner({ concepto: e.target.value })} className="flex-1 min-w-[10rem] border border-slate-300 rounded-md px-2 py-1 text-xs" />
              <MontoConSigno value={a.monto} disabled={disabled} onChange={n => poner({ monto: Math.abs(n) })} />
              {!disabled && <button type="button" onClick={() => setS({ ...s, ajustesTemporales: (s.ajustesTemporales || []).filter(x => x.id !== a.id) })} className="text-xs text-rose-700 underline">Quitar</button>}
            </div>); })}
          {!disabled && <button type="button" onClick={() => setS({ ...s, ajustesTemporales: [...(s.ajustesTemporales || []), { id: Math.random().toString(36).slice(2, 10), concepto: '', tipo: 'AGREGADO', monto: 0 }] })} className="text-xs text-indigo-700 underline">Agregar ajuste</button>}
        </div>
      )}
      {general && (
        <div className="border-t border-slate-200 pt-2 space-y-2">
          <p className="text-xs font-semibold text-slate-700">Registros empresariales al 31-12 del año anterior (F22 / DJ 1948)</p>
          {([['RAI', 'rai'], ...(regimen === '14_A' ? [['DDAN', 'ddan']] : []), ['REX', 'rex'], ['SAC con derecho a devolución', 'sacConDevolucion'], ['SAC sin derecho a devolución', 'sacSinDevolucion'], ['Capital aportado (reajustado al 31-12)', 'capitalAportado']] as [string, keyof SaldosApertura][]).map(([t, k]) => (
            <label key={k} className="flex items-center justify-between gap-3"><span>{t}</span>
              <MontoConSigno value={Number(s[k]) || 0} disabled={disabled} onChange={n => setS({ ...s, [k]: Math.abs(n) })} /></label>
          ))}
        </div>
      )}
      <textarea disabled={disabled} value={s.notas || ''} onChange={e => setS({ ...s, notas: e.target.value })} placeholder="Notas / respaldo" className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs" rows={2} />
      {!disabled && <button onClick={() => { if ((s.ajustesTemporales || []).some(a => Number(a.monto) && !a.concepto.trim())) { alert('Falta el concepto de un ajuste temporal.'); return; } onGuardar({ ...s, empresaNueva: false }); }} className="inline-flex items-center gap-1.5 bg-slate-900 text-white rounded-lg px-3 py-1.5 text-sm"><Save className="w-4 h-4" /> Guardar saldos</button>}
      <p className="text-[11px] text-slate-400">Desde el año siguiente, el CPT, la pérdida y los registros se arrastran solos desde Gest_Rta.</p>
    </div>
  );
};

/** Pide las determinaciones del año anterior cuando el sistema no las tiene. */
export const PedirAnioAnterior: React.FC<{ anio: number; saldos: SaldosApertura | null; soloLectura?: boolean; onIngresar: () => void; onEmpresaNueva: (s: SaldosApertura) => void }> = ({ anio, saldos, soloLectura, onIngresar, onEmpresaNueva }) => (
  <div data-pedir-anterior className="border border-amber-300 bg-amber-50 rounded-xl p-3 text-sm text-amber-900 space-y-2">
    <p className="flex gap-2 font-semibold"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />Faltan las determinaciones de {anio - 1}: RLI o pérdida, capital propio tributario y registros.</p>
    <p>{saldos && saldos.anioInicio < anio ? `Guarda primero la renta de ${anio - 1} en Gest_Rta, o corrige el primer año en los saldos de apertura.` : `Si la empresa viene de otro sistema, ingrésalas desde su F22. Sin ellas, la renta de ${anio} queda incompleta.`}</p>
    {!soloLectura && <div className="flex flex-wrap gap-2">
      <button type="button" onClick={onIngresar} className="bg-slate-900 text-white rounded-lg px-3 py-1.5">Ingresar datos de {anio - 1}</button>
      {!saldos && <button type="button" onClick={() => { if (window.confirm(`¿La empresa inició actividades en ${anio} y no tiene renta anterior?`)) onEmpresaNueva({ anioInicio: anio, cptInicial: 0, perdidaArrastre: 0, notas: '', empresaNueva: true }); }} className="border border-amber-400 rounded-lg px-3 py-1.5">Es una empresa nueva</button>}
    </div>}
  </div>
);
