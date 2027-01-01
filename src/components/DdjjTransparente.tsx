import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { ChartOfAccount, Company, ConfirmacionesDdjj, Voucher } from '../types';
import { calcular1947, columnas1947, csv1947, rutValido, TOTALES_1947_VACIOS, versionDe, type Totales1947 } from '../ddjj';
import { movimientosDeRetiros, totales1947DesdeGestRta } from '../utils/retirosContables';
import { formatearRut } from '../utils/rutFormato';
import { Paso, PasoCuentasRetiros } from './DdjjRetiros';
import { avisoEmpresa, CsvSii, Encabezado, Estado, Guardar, Num, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

const campo = 'px-2 py-1 border border-slate-300 rounded text-xs bg-white';
const num = (x: string) => Number(x.replace(/\D/g, '')) || 0;
const TITULOS: Record<keyof Totales1947, string> = {
  C3: 'Base imponible', C4: 'Ingreso diferido incluido en la base', C6: 'Crédito no restituible, sin devolución', C7: 'Crédito no restituible, con devolución', C8: 'Crédito restituible, sin devolución', C9: 'Crédito restituible, con devolución',
  C11: 'Crédito ingreso diferido, no restituible', C12: 'Crédito ingreso diferido, restituible (65 %)', C13: 'Crédito artículo 33 bis', C14: 'PPM',
};
const CLAVES = Object.keys(TITULOS) as (keyof Totales1947)[];

/** Propietarios con su participación. Lo usan la DJ 1947 y la DJ 1943. */
export function PasoPropietarios({ n, conf, set, extra }: { n: number; conf: ConfirmacionesDdjj; set: (x: Partial<ConfirmacionesDdjj>) => void; extra?: (rut: string, i: number) => React.ReactNode }) {
  const props = conf.propietarios || [];
  const setProp = (i: number, x: Partial<(typeof props)[number]>) => set({ propietarios: props.map((p, k) => (k === i ? { ...p, ...x } : p)) });
  return (
    <Paso n={n} t="Propietarios y participación">
      {props.map((p, i) => <div key={i} className="flex flex-wrap gap-2 items-center">
        <input aria-label={`RUT propietario ${i + 1}`} placeholder="RUT" className={`${campo} w-32 ${p.rut && !rutValido(p.rut) ? 'border-rose-400' : ''}`} value={p.rut} onChange={e => setProp(i, { rut: e.target.value })} onBlur={() => p.rut && setProp(i, { rut: formatearRut(p.rut) })} />
        <input aria-label={`Nombre propietario ${i + 1}`} placeholder="Nombre" className={`${campo} flex-1 min-w-[140px]`} value={p.nombre || ''} onChange={e => setProp(i, { nombre: e.target.value })} />
        <label className="text-xs flex items-center gap-1"><input aria-label={`Participación ${i + 1}`} key={`${i}-${p.porcentaje}`} inputMode="decimal" className={`${campo} w-20 text-right`} defaultValue={p.porcentaje === undefined ? '' : String(p.porcentaje).replace('.', ',')} onBlur={e => { const x = e.target.value.trim(), n = Number(x.replace(',', '.')); setProp(i, { porcentaje: x && n >= 0 && n <= 100 ? n : undefined }); }} />%</label>
        {extra?.(p.rut, i)}
        <button aria-label="Quitar propietario" onClick={() => set({ propietarios: props.filter((_, k) => k !== i) })}><X className="w-4 h-4" /></button></div>)}
      <button onClick={() => set({ propietarios: [...props, { rut: '', nombre: '' }] })} className="text-xs text-indigo-700 font-semibold">+ Agregar propietario</button>
    </Paso>
  );
}

export function Dj1947Motor({ company, anio, vouchers, accounts }: { company: Company; anio: number; vouchers: Voucher[]; accounts: ChartOfAccount[] }) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const set = (x: Partial<ConfirmacionesDdjj>) => cambiar(p => ({ ...p, ...x }));
  const [msg, setMsg] = useState('');
  const props = conf.propietarios || [], t = conf.totales1947;
  const mov = useMemo(() => movimientosDeRetiros(vouchers, conf.cuentasRetiros || [], anio, conf.rutPorMovimiento), [vouchers, conf.cuentasRetiros, conf.rutPorMovimiento, anio]);
  const r = useMemo(() => calcular1947(conf.propietarios || [], conf.totales1947, mov.retiros, anio, company.rut), [conf, mov, anio, company.rut]);
  const traer = async () => {
    setMsg('');
    try {
      const x = await totales1947DesdeGestRta(company.studyId, company.id, anio);
      if (!x) { setMsg(`No hay una renta guardada en Gest_Rta para el AT ${anio + 1} con este régimen. Guárdala ahí o ingresa los datos a mano.`); return; }
      set({ totales1947: { ...(t || TOTALES_1947_VACIOS), C3: x.base, C14: x.ppm }, ...(x.propietarios.length ? { propietarios: x.propietarios.map(p => ({ ...props.find(q => formatearRut(q.rut) === formatearRut(p.rut)), ...p, rut: formatearRut(p.rut) })) } : {}) });
      setMsg(`Se trajeron la base imponible, los PPM${x.propietarios.length ? ' y los propietarios' : ''}. Los créditos y el ingreso diferido, si existen, se ingresan a mano.`);
    } catch (e: any) { setMsg('No se pudieron leer: ' + (e?.message || e)); }
  };
  const obs = [
    ...(conf.cuentasRetiros?.length ? [] : [{ nivel: 'PENDIENTE' as const, codigo: 'CUENTAS', mensaje: 'Indica en qué cuentas se registran los retiros.' }]),
    ...r.observaciones,
    ...(mov.abonos.length ? [{ nivel: 'AVISO' as const, codigo: 'ABONOS', mensaje: `Hay abonos en las cuentas de retiros que no se restaron: ${mov.abonos.slice(0, 8).map(a => `${a.origen} por $${pesos(a.monto)}`).join(', ')}.` }] : []),
    ...(r.filas.length ? avisoEmpresa(company) : []),
  ];
  const lista = r.lista && !!conf.cuentasRetiros?.length;
  const usadas = (['C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C11', 'C12', 'C13', 'C14'] as const).filter(k => r.totales[k] > 0);
  return (
    <div className="space-y-3" data-dj="1947">
      <Encabezado titulo="DJ 1947 Base imponible por propietario" at={r.at} dj="1947" n={r.filas.length} onPlanilla={() => planilla(`DJ1947_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1947'], ...r.filas.map(columnas1947)])} />
      <p className="text-xs text-slate-600">El empresario individual la presenta junto con el F22.</p>
      {t && !r.corresponde && !r.observaciones.length ? <p className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">Sin base imponible, créditos, PPM ni retiros: la empresa no presenta la DJ 1947.</p> : <Estado lista={lista} observaciones={obs} at={r.at} dj="1947" />}

      <PasoCuentasRetiros conf={conf} set={set} accounts={accounts} movimientos={mov.retiros} />
      <Paso n={2} t="Datos de la empresa por asignar">
        <div className="flex flex-wrap gap-2 items-center"><button onClick={traer} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold">Traer de Gest_Rta</button>{!t && <button onClick={() => set({ totales1947: { ...TOTALES_1947_VACIOS } })} className="text-xs text-indigo-700 font-semibold">Ingresar a mano</button>}</div>
        {msg && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{msg}</p>}
        {t && <div className="grid sm:grid-cols-2 gap-2">{CLAVES.map(k => <label key={k} className="flex items-center justify-between gap-2 text-xs text-slate-700">{TITULOS[k]}<input aria-label={TITULOS[k]} inputMode="numeric" className={`${campo} w-32 text-right tabular-nums`} value={pesos(t[k])} onChange={e => set({ totales1947: { ...t, [k]: num(e.target.value) } })} /></label>)}</div>}
      </Paso>
      <PasoPropietarios n={3} conf={conf} set={set} />
      <Guardar c={c} />

      {r.filas.length > 0 && <>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><table className="w-full text-xs whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600"><tr><TH>C2 RUT</TH><TH>Nombre</TH><TH der>%</TH>{usadas.map(k => <TH key={k} der>{k} {k === 'C5' ? 'Retiros' : k === 'C3' ? 'Base' : k === 'C14' ? 'PPM' : ''}</TH>)}<TH>C15 Cert.</TH></tr></thead>
          <tbody>{r.filas.map(f => <tr key={f.rut} className="border-t border-slate-100"><td className="px-2 py-1">{formatearRut(f.rut)}</td><td className="px-2 py-1">{f.nombre}</td><td className="px-2 py-1 text-right">{String(f.porcentaje).replace('.', ',')}</td>{usadas.map(k => <Num key={k} v={f.v[k]} />)}<td className="px-2 py-1">{f.certificado}</td></tr>)}</tbody></table></div>
        <CsvSii at={r.at} dj="1947" lista={lista} generar={() => csv1947(r)} />
        <Totales titulo="Cuadro resumen final" items={[['C16', 'Casos', r.filas.length], ['C17', 'Base imponible', r.totales.C3], ['C19', 'Retiros', r.totales.C5], ['C28', 'PPM', r.totales.C14]]} />
      </>}
    </div>
  );
}
