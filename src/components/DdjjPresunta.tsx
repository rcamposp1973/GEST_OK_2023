import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import type { ChartOfAccount, Company, ConfirmacionesDdjj, Voucher } from '../types';
import { calcular1943, columnas1943, normalizarRut, rentaPresunta, versionDe, type Actividad1943, type Datos1943 } from '../ddjj';
import { movimientosDeRetiros } from '../utils/retirosContables';
import { formatearRut } from '../utils/rutFormato';
import { Paso, PasoCuentasRetiros } from './DdjjRetiros';
import { PasoPropietarios } from './DdjjTransparente';
import { avisoEmpresa, Casilla, CsvSii, Encabezado, Estado, Guardar, Num, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

const campo = 'px-2 py-1 border border-slate-300 rounded text-xs bg-white';
const num = (x: string) => (x.replace(/\D/g, '') === '' ? undefined : Number(x.replace(/\D/g, '')));
const CLASES: Record<Actividad1943['clase'], [string, string]> = { AGRICOLA: ['Predio agrícola', 'Avalúo fiscal'], PASAJEROS: ['Transporte de pasajeros', 'Valor corriente en plaza'], CARGA: ['Transporte de carga', 'Valor corriente en plaza'], MINERA: ['Minería', 'Renta presunta determinada'] };
const SIMPLE: [keyof NonNullable<Datos1943['totales']>, string][] = [['C19', 'Renta que tributa con impuestos finales'], ['C20', 'Crédito no restituible, con devolución'], ['C21', 'Crédito no restituible, sin devolución'], ['C32', 'Crédito restituible, con devolución'], ['C33', 'Crédito restituible, sin devolución']];
const NOMBRES: Record<string, string> = { C14: 'Renta presunta', C15: 'Crédito', C17: 'Retiros', C19: 'Renta simplificada', C20: 'No rest. con dev.', C21: 'No rest. sin dev.', C32: 'Rest. con dev.', C33: 'Rest. sin dev.' };

export function Dj1943Motor({ company, anio, vouchers, accounts }: { company: Company; anio: number; vouchers: Voucher[]; accounts: ChartOfAccount[] }) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const set = (x: Partial<ConfirmacionesDdjj>) => cambiar(p => ({ ...p, ...x }));
  const d: Datos1943 = conf.datos1943 || {}, act = d.actividades || [], t = d.totales || {};
  const setD = (x: Partial<Datos1943>) => set({ datos1943: { ...d, ...x } });
  const setA = (i: number, x: Partial<Actividad1943>) => setD({ actividades: act.map((a, k) => (k === i ? { ...a, ...x } : a)) });
  const conCuentas = !!conf.cuentasRetiros?.length;
  const mov = useMemo(() => movimientosDeRetiros(vouchers, conf.cuentasRetiros || [], anio, conf.rutPorMovimiento), [vouchers, conf.cuentasRetiros, conf.rutPorMovimiento, anio]);
  const props = conf.propietarios || [];
  // Manda la contabilidad; solo si no hay cuentas de retiros se usa lo que ingresa el contador
  const retiros = useMemo(() => (conCuentas ? mov.retiros : (conf.propietarios || []).map(p => ({ rut: p.rut, monto: conf.retirosManuales?.[normalizarRut(p.rut)] || 0 })).filter(x => x.monto)), [conCuentas, mov, conf.propietarios, conf.retirosManuales]);
  const r = useMemo(() => calcular1943(conf.datos1943 || {}, conf.propietarios || [], retiros, anio, company.rut), [conf.datos1943, conf.propietarios, retiros, anio, company.rut]);
  const faltan = conCuentas ? [] : props.filter(p => normalizarRut(p.rut) && conf.retirosManuales?.[normalizarRut(p.rut)] === undefined);
  const obs = [
    ...r.observaciones,
    ...(faltan.length ? [{ nivel: 'PENDIENTE' as const, codigo: 'RETIROS', mensaje: 'Elige las cuentas de retiros o ingresa el retiro del año de cada propietario (0 si no retiró).' }] : []),
    ...(mov.abonos.length ? [{ nivel: 'AVISO' as const, codigo: 'ABONOS', mensaje: `Hay abonos en las cuentas de retiros que no se restaron: ${mov.abonos.slice(0, 8).map(a => `${a.origen} por $${pesos(a.monto)}`).join(', ')}.` }] : []),
    ...(r.filas.length ? avisoEmpresa(company) : []),
  ];
  const usadas = (['C14', 'C15', 'C17', 'C19', 'C20', 'C21', 'C32', 'C33'] as const).filter(k => r.totales[k] > 0);
  const tasa = versionDe(r.at).tasas.IDPC_14B;
  if (r.persona) return <div className="space-y-3" data-dj="1943"><p className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">Las personas naturales y los empresarios individuales no presentan la DJ 1943. Informan su renta presunta en el F22.</p></div>;
  return (
    <div className="space-y-3" data-dj="1943">
      <Encabezado titulo="DJ 1943 Renta presunta y contabilidad simplificada" at={r.at} dj="1943" n={r.filas.length} onPlanilla={() => planilla(`DJ1943_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1943'], ...r.filas.map(columnas1943)])} />
      <Estado lista={r.lista && !faltan.length} observaciones={obs} at={r.at} dj="1943" />

      <Paso n={1} t="Cómo tributa la empresa">
        <Casilla marcada={d.presunta} onChange={x => setD({ presunta: x })}>Renta presunta: agrícola, transporte o minería (14 B N° 2).</Casilla>
        <Casilla marcada={d.simplificada} onChange={x => setD({ simplificada: x })}>Contabilidad simplificada, planillas o contratos (14 B N° 1).</Casilla>
        {d.presunta && <>
          {act.map((a, i) => <div key={i} className="flex flex-wrap gap-2 items-center text-xs">
            <select aria-label={`Actividad ${i + 1}`} className={campo} value={a.clase} onChange={e => setA(i, { clase: e.target.value as Actividad1943['clase'] })}>{Object.entries(CLASES).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>
            <input aria-label={`Detalle actividad ${i + 1}`} placeholder="Rol, patente o faena" className={`${campo} w-40`} value={a.detalle || ''} onChange={e => setA(i, { detalle: e.target.value })} />
            <label className="flex items-center gap-1">{CLASES[a.clase][1]}<input aria-label={`Valor actividad ${i + 1}`} inputMode="numeric" className={`${campo} w-32 text-right`} value={a.valor === undefined ? '' : pesos(a.valor)} onChange={e => setA(i, { valor: num(e.target.value) })} /></label>
            <span className="font-semibold">Renta: ${pesos(rentaPresunta(a))}</span>
            <button aria-label="Quitar actividad" onClick={() => setD({ actividades: act.filter((_, k) => k !== i) })}><X className="w-4 h-4" /></button></div>)}
          <button onClick={() => setD({ actividades: [...act, { clase: 'AGRICOLA' }] })} className="text-xs text-indigo-700 font-semibold">+ Agregar predio, vehículo o faena</button>
          <p className="text-xs text-slate-500">La renta es el 10 % del avalúo fiscal del predio o del valor en plaza del vehículo, al 01/01/{r.at}. En minería ingresa la renta ya determinada.</p>
          <label className="flex flex-wrap items-center gap-2 text-xs text-slate-700">Crédito por Primera Categoría ({String(tasa).replace('.', ',')} %)<input aria-label="Crédito renta presunta" inputMode="numeric" className={`${campo} w-32 text-right`} placeholder={pesos(r.creditoPropuesto)} value={t.C15 === undefined ? '' : pesos(t.C15)} onChange={e => setD({ totales: { ...t, C15: num(e.target.value) } })} /><span className="text-slate-500">Vacío usa lo propuesto: ${pesos(r.creditoPropuesto)}.</span></label>
        </>}
        {d.simplificada && <div className="grid sm:grid-cols-2 gap-2">{SIMPLE.map(([k, n]) => <label key={k} className="flex items-center justify-between gap-2 text-xs text-slate-700">{n}<input aria-label={n} inputMode="numeric" className={`${campo} w-32 text-right`} value={t[k] === undefined ? '' : pesos(t[k]!)} onChange={e => setD({ totales: { ...t, [k]: num(e.target.value) } })} /></label>)}</div>}
      </Paso>
      <PasoPropietarios n={2} conf={conf} set={set} extra={conCuentas ? undefined : (rut, i) => <label className="text-xs flex items-center gap-1">Retiros<input aria-label={`Retiros ${i + 1}`} disabled={!normalizarRut(rut)} inputMode="numeric" className={`${campo} w-28 text-right`} value={conf.retirosManuales?.[normalizarRut(rut)] === undefined ? '' : pesos(conf.retirosManuales[normalizarRut(rut)])} onChange={e => { const x = { ...conf.retirosManuales }, n = num(e.target.value); if (n === undefined) delete x[normalizarRut(rut)]; else x[normalizarRut(rut)] = n; set({ retirosManuales: x }); }} /></label>} />
      <p className="text-xs text-slate-500">Los retiros van sin reajustar. Si la contabilidad está en el sistema, elige las cuentas y se suman solos.</p>
      <PasoCuentasRetiros conf={conf} set={set} accounts={accounts} movimientos={mov.retiros} n={3} />
      <Guardar c={c} />

      {r.filas.length > 0 && <>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><table className="w-full text-xs whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600"><tr><TH>C13 RUT</TH><TH>Nombre</TH><TH der>%</TH>{usadas.map(k => <TH key={k} der>{k} {NOMBRES[k]}</TH>)}<TH>C22 Cert.</TH></tr></thead>
          <tbody>{r.filas.map(f => <tr key={f.rut} className="border-t border-slate-100"><td className="px-2 py-1">{formatearRut(f.rut)}</td><td className="px-2 py-1">{f.nombre}</td><td className="px-2 py-1 text-right">{String(f.porcentaje).replace('.', ',')}</td>{usadas.map(k => <Num key={k} v={f.v[k]} />)}<td className="px-2 py-1">{f.certificado}</td></tr>)}</tbody></table></div>
        <CsvSii at={r.at} dj="1943" lista={r.lista} />
        <Totales titulo="Cuadro resumen final" items={[['C23', 'Renta presunta', r.totales.C14], ['C24', 'Crédito', r.totales.C15], ['C26', 'Retiros', r.totales.C17], ['C27', 'Renta simplificada', r.totales.C19], ['C30', 'Casos', r.filas.length]]} />
      </>}
    </div>
  );
}
