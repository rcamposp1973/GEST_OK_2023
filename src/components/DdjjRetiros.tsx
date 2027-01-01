import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { ChartOfAccount, Company, ConfirmacionesDdjj, Voucher } from '../types';
import { calcular1948, columnas1948, csv1948, rutValido, SALDOS_VACIOS, versionDe, type Saldos1948 } from '../ddjj';
import { movimientosDeRetiros, type MovimientoRetiro, saldosDesdeGestRta } from '../utils/retirosContables';
import { formatearRut } from '../utils/rutFormato';
import { factoresCompletos, type Factores } from '../utils/ddjjRenta';
import { avisoEmpresa, Casilla, CsvSii, Encabezado, Estado, Guardar, Num, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

const campo = 'px-2 py-1 border border-slate-300 rounded text-xs bg-white';
const num = (x: string) => (x.replace(/\D/g, '') === '' ? undefined : Number(x.replace(/\D/g, '')));
const fecha = (f: string) => f.split('-').reverse().join('/');
const SALDOS: [keyof Saldos1948, string, boolean?][] = [
  ['rai', 'RAI, rentas afectas'], ['ddan', 'DDAN, depreciación acelerada', true], ['C16', 'REX, ingresos no renta (C16)'], ['C15', 'REX, rentas exentas (C15)'],
  ['sacSin', 'SAC sin derecho a devolución'], ['sacCon', 'SAC con derecho a devolución'], ['C9', 'RAP o diferencia ex 14 ter (C9)'], ['C12', 'ISFUT Ley 20.780 (C12)'],
  ['C13', 'ISFUT Ley 21.210 o ISIF (C13)'], ['C10', 'Otras con tributación cumplida (C10)'], ['C11', 'Distribuciones desproporcionadas (C11)'], ['C32', 'Devolución formal de capital (C32)'],
];
export const Paso = ({ n, t, children }: { n: number; t: string; children: React.ReactNode }) => <section className="bg-white border border-slate-200 rounded-xl p-3 space-y-2"><h4 className="text-xs font-semibold text-slate-900">{n}. {t}</h4>{children}</section>;

/** Elige las cuentas de retiros y completa el RUT de los movimientos que no lo traen. Lo usan la DJ 1948 y la DJ 1947. */
export function PasoCuentasRetiros({ conf, set, accounts, movimientos, n = 1 }: { conf: ConfirmacionesDdjj; set: (x: Partial<ConfirmacionesDdjj>) => void; accounts: ChartOfAccount[]; movimientos: MovimientoRetiro[]; n?: number }) {
  const elegidas = conf.cuentasRetiros || [];
  const imputables = useMemo(() => accounts.filter(x => x.isImputable !== false).sort((a, b) => a.code.localeCompare(b.code)), [accounts]);
  const sugeridas = imputables.filter(x => !elegidas.includes(x.id) && /retiro|dividendo|remesa/i.test(x.name));
  const sinRut = movimientos.filter(m => !m.rutEnLinea);
  return (
    <Paso n={n} t="Cuentas donde se registran los retiros">
      <div className="flex flex-wrap gap-2">{elegidas.map(id => { const a = accounts.find(x => x.id === id); return <span key={id} className="text-xs bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 flex items-center gap-1.5">{a ? `${a.code} ${a.name}` : 'Cuenta eliminada'}{a && <em className="not-italic text-slate-500">{a.requiereAuxiliarRUT ? 'exige RUT' : 'no exige RUT'}</em>}<button aria-label={`Quitar ${a?.name || 'cuenta'}`} onClick={() => set({ cuentasRetiros: elegidas.filter(x => x !== id) })}><X className="w-3 h-3" /></button></span>; })}</div>
      {sugeridas.length > 0 && <p className="text-xs text-slate-600 flex flex-wrap gap-2 items-center">Sugeridas por su nombre: {sugeridas.map(a => <button key={a.id} onClick={() => set({ cuentasRetiros: [...elegidas, a.id] })} className="px-2 py-1 border border-indigo-200 text-indigo-800 rounded-lg">+ {a.code} {a.name}</button>)}</p>}
      <select aria-label="Agregar cuenta de retiros" className={campo} value="" onChange={e => e.target.value && set({ cuentasRetiros: [...elegidas, e.target.value] })}><option value="">Agregar otra cuenta…</option>{imputables.filter(a => !elegidas.includes(a.id)).map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
      {sinRut.length > 0 && <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="text-slate-600"><tr><TH>Fecha</TH><TH>Comprobante</TH><TH>Glosa</TH><TH der>Monto</TH><TH>RUT del socio</TH></tr></thead>
        <tbody>{sinRut.map(m => <tr key={m.clave} className="border-t border-slate-100"><td className="px-2 py-1">{fecha(m.fecha)}</td><td className="px-2 py-1">{m.comprobante}</td><td className="px-2 py-1">{m.glosa}</td><Num v={m.monto} /><td className="px-2 py-1"><input aria-label={`RUT del comprobante ${m.comprobante}`} defaultValue={conf.rutPorMovimiento?.[m.clave] ? formatearRut(conf.rutPorMovimiento[m.clave]) : ''} onBlur={e => { const x = { ...conf.rutPorMovimiento }; if (e.target.value.trim()) x[m.clave] = formatearRut(e.target.value); else delete x[m.clave]; set({ rutPorMovimiento: x }); }} className={`${campo} w-32`} /></td></tr>)}</tbody></table>
        <p className="text-xs text-slate-500 mt-1">Esto completa solo la declaración. Lo correcto es corregir el comprobante con el RUT del socio.</p></div>}
    </Paso>
  );
}

interface Props { company: Company; anio: number; regimen: '14A' | '14D3'; factores: Factores; factoresConfirmados: boolean; vouchers: Voucher[]; accounts: ChartOfAccount[] }

export function Dj1948Motor({ company, anio, regimen, factores, factoresConfirmados, vouchers, accounts }: Props) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const set = (x: Partial<ConfirmacionesDdjj>) => cambiar(p => ({ ...p, ...x }));
  const [msg, setMsg] = useState('');
  const elegidas = conf.cuentasRetiros || [];
  const mov = useMemo(() => movimientosDeRetiros(vouchers, conf.cuentasRetiros || [], anio, conf.rutPorMovimiento), [vouchers, conf.cuentasRetiros, conf.rutPorMovimiento, anio]);
  const r = useMemo(() => calcular1948(mov.retiros, conf.propietarios || [], anio, factores, { regimen, saldos: conf.saldos1948, porAcciones: conf.porAcciones, sinCreditos2016: conf.sinCreditos2016, sinExcesosPrevios: conf.sinExcesosPrevios, factoresConfirmados }), [mov, conf, anio, factores, regimen, factoresConfirmados]);
  const listo = factoresCompletos(factores);
  const noVaDeclaracion = elegidas.length > 0 && conf.porAcciones === false && !mov.retiros.length;
  const extra = [
    ...(elegidas.length ? [] : [{ nivel: 'PENDIENTE' as const, codigo: 'CUENTAS', mensaje: 'Indica en qué cuentas se registran los retiros, dividendos y remesas.' }]),
    ...elegidas.map(id => accounts.find(a => a.id === id)).filter(a => a && !a.requiereAuxiliarRUT).map(a => ({ nivel: 'AVISO' as const, codigo: 'CUENTA_SIN_ANALISIS', mensaje: `La cuenta ${a!.code} ${a!.name} no exige RUT. Actívalo en el Plan de Cuentas para que cada retiro quede con su socio.` })),
    ...(mov.abonos.length ? [{ nivel: 'AVISO' as const, codigo: 'ABONOS', mensaje: `Hay abonos en esas cuentas que no se restaron: ${mov.abonos.slice(0, 8).map(a => `${a.origen} por $${pesos(a.monto)}`).join(', ')}${mov.abonos.length > 8 ? '…' : ''}. Revisa si son devoluciones o traspasos.` }] : []),
  ];
  const props = conf.propietarios || [];
  const setProp = (i: number, x: Partial<NonNullable<ConfirmacionesDdjj['propietarios']>[number]>) => set({ propietarios: props.map((p, k) => (k === i ? { ...p, ...x } : p)) });
  const saldos = conf.saldos1948;
  const traer = async () => {
    setMsg('');
    try {
      const x = await saldosDesdeGestRta(company.studyId, company.id, regimen, anio);
      if (!x) { setMsg(`No hay registros guardados en Gest_Rta para el AT ${anio + 1} con este régimen. Complétalos ahí o ingrésalos a mano.`); return; }
      set({ saldos1948: x.saldos });
      const total = r.filas.reduce((s, f) => s + f.actualizado, 0);
      setMsg(`Saldos propuestos desde ${x.origen}. El REX quedó completo como ingreso no renta: sepáralo si tiene rentas exentas.${Math.abs(x.retirosEnRegistros - total) > 1 ? ` Ojo: en los registros los retiros suman $${pesos(x.retirosEnRegistros)} y aquí, actualizados, $${pesos(total)}. Corrígelo en Gest_Rta y vuelve a traer los saldos.` : ''}`);
    } catch (e: any) { setMsg('No se pudieron leer: ' + (e?.message || e)); }
  };
  const colsUsadas = [...Array.from({ length: 28 }, (_, i) => `C${5 + i}`)].filter(k => r.totales[k] > 0);
  return (
    <div className="space-y-3" data-dj="1948">
      <Encabezado titulo="DJ 1948 Retiros, remesas y dividendos" at={r.at} dj="1948" n={r.filas.length} onPlanilla={() => planilla(`DJ1948_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1948'], ...r.filas.map(f => columnas1948(f, r.at))])} />
      <p className="text-xs text-slate-600">El plazo del 29/03 es para sociedades con socios personas naturales. Con socios personas jurídicas vence el 24/03; las S.A. abiertas, el 16/03; el empresario individual, con el F22.</p>
      {noVaDeclaracion ? <p className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">Sin retiros en {anio} y sin ser sociedad por acciones, la empresa no presenta la DJ 1948, salvo que tenga retiros en exceso pendientes de años anteriores.</p>
        : <Estado lista={r.lista && elegidas.length > 0} observaciones={[...extra, ...r.observaciones, ...(r.filas.length ? avisoEmpresa(company) : [])]} at={r.at} dj="1948" />}

      <PasoCuentasRetiros conf={conf} set={set} accounts={accounts} movimientos={mov.retiros} />

      <Paso n={2} t="Sociedad y propietarios">
        <div className="flex flex-wrap gap-4">{([[true, 'Es sociedad por acciones (SpA, S.A. o en comandita por acciones)'], [false, 'No es por acciones']] as const).map(([v, t]) => <label key={t} className="flex items-center gap-2 text-xs cursor-pointer"><input type="radio" name="acc1948" checked={conf.porAcciones === v} onChange={() => set({ porAcciones: v })} />{t}</label>)}</div>
        {conf.porAcciones && <>
          {props.map((p, i) => <div key={i} className="flex flex-wrap gap-2 items-center">
            <input aria-label={`RUT accionista ${i + 1}`} placeholder="RUT" className={`${campo} w-32 ${p.rut && !rutValido(p.rut) ? 'border-rose-400' : ''}`} value={p.rut} onChange={e => setProp(i, { rut: e.target.value })} onBlur={() => p.rut && setProp(i, { rut: formatearRut(p.rut) })} />
            <input aria-label={`Nombre accionista ${i + 1}`} placeholder="Nombre" className={`${campo} flex-1 min-w-[140px]`} value={p.nombre || ''} onChange={e => setProp(i, { nombre: e.target.value })} />
            <input aria-label={`Acciones ${i + 1}`} placeholder={`Acciones al 31/12/${anio}`} inputMode="numeric" className={`${campo} w-40 text-right`} value={p.acciones === undefined ? '' : pesos(p.acciones)} onChange={e => setProp(i, { acciones: num(e.target.value) })} />
            <select aria-label={`Calidad ${i + 1}`} className={campo} value={p.calidad || ''} onChange={e => setProp(i, { calidad: num(e.target.value) as 1 | undefined })}><option value="">Pleno propietario</option><option value="1">Usufructuario</option><option value="2">Nudo propietario</option></select>
            <button aria-label="Quitar accionista" onClick={() => set({ propietarios: props.filter((_, k) => k !== i) })}><X className="w-4 h-4" /></button></div>)}
          <button onClick={() => set({ propietarios: [...props, { rut: '', nombre: '' }] })} className="text-xs text-indigo-700 font-semibold">+ Agregar accionista</button>
        </>}
      </Paso>

      {mov.retiros.length > 0 && <Paso n={3} t={`Saldos para imputar, actualizados al 31/12/${anio}`}>
        <div className="flex flex-wrap gap-2 items-center"><button onClick={traer} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold">Traer de Gest_Rta</button>
          {!saldos && <button onClick={() => set({ saldos1948: { ...SALDOS_VACIOS } })} className="text-xs text-indigo-700 font-semibold">Ingresar a mano</button>}</div>
        {msg && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{msg}</p>}
        {saldos && <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {SALDOS.filter(([, , solo14A]) => !solo14A || regimen === '14A').map(([k, t]) => <label key={k} className="flex items-center justify-between gap-2 text-xs text-slate-700">{t}<input aria-label={t} inputMode="numeric" className={`${campo} w-32 text-right tabular-nums`} value={pesos(saldos[k])} onChange={e => set({ saldos1948: { ...saldos, [k]: num(e.target.value) || 0 } })} /></label>)}
          <label className="flex items-center justify-between gap-2 text-xs text-slate-700">Tasa de Primera Categoría %<input aria-label="Tasa IDPC" inputMode="decimal" key={saldos.tasaIdpc} className={`${campo} w-32 text-right`} defaultValue={saldos.tasaIdpc ? String(saldos.tasaIdpc).replace('.', ',') : ''} onBlur={e => { const x = Number(e.target.value.replace(',', '.')); set({ saldos1948: { ...saldos, tasaIdpc: x > 0 && x < 100 ? x : 0 } }); }} /></label>
        </div>}
        <p className="text-xs text-slate-500">Se imputa por fecha y en este orden: C9, C12, C13, RAI, {regimen === '14A' ? 'DDAN, ' : ''}C10, C11, C15, C16 y C32. Lo que sobra queda afecto.</p>
      </Paso>}

      {r.corresponde && <Paso n={mov.retiros.length ? 4 : 3} t="Confirma estos datos">
        {mov.retiros.length > 0 && <Casilla marcada={conf.sinCreditos2016} onChange={x => set({ sinCreditos2016: x })}>No hay créditos ni rentas acumuladas hasta 2016, impuestos pagados en el exterior, IDPC voluntario ni rentas del artículo 11 de la Ley 18.401.</Casilla>}
        <Casilla marcada={conf.sinExcesosPrevios} onChange={x => set({ sinExcesosPrevios: x })}>No hay retiros en exceso pendientes de años anteriores.</Casilla>
        <label className="text-xs text-slate-700 flex flex-wrap items-center gap-2">RUT del profesional que elaboró los registros<input aria-label="RUT del profesional" className={`${campo} w-36 ${conf.rutElaborador && !rutValido(conf.rutElaborador) ? 'border-rose-400' : ''}`} value={conf.rutElaborador || ''} onChange={e => set({ rutElaborador: e.target.value })} onBlur={() => conf.rutElaborador && set({ rutElaborador: formatearRut(conf.rutElaborador) })} /><span className="text-slate-500">Lo pide el archivo del SII.</span></label>
      </Paso>}
      <Guardar c={c} />

      {r.filas.length > 0 && <>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><table className="w-full text-xs whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600"><tr><TH>C1 Fecha</TH><TH>C2 RUT</TH><TH>Nombre</TH><TH>Comprobante</TH>{conf.porAcciones && <TH der>C4 Acciones</TH>}<TH der>Monto</TH><TH der>Actualizado</TH>{colsUsadas.map(k => <TH key={k} der>{k}</TH>)}<TH>C33 Cert.</TH></tr></thead>
          <tbody>{r.filas.map((f, i) => <tr key={i} className="border-t border-slate-100"><td className="px-2 py-1">{f.fecha ? fecha(f.fecha) : ''}</td><td className="px-2 py-1">{formatearRut(f.rut)}</td><td className="px-2 py-1">{f.nombre}</td><td className="px-2 py-1">{f.origen.replace(/comprobante /g, 'N° ')}</td>{conf.porAcciones && <Num v={f.acciones} />}<Num v={f.monto} />{listo ? <Num v={f.actualizado} /> : <td className="px-2 py-1 text-right">—</td>}{colsUsadas.map(k => <Num key={k} v={f.v[k]} />)}<td className="px-2 py-1">{f.certificado}</td></tr>)}</tbody>
        </table></div>
        <CsvSii at={r.at} dj="1948" lista={r.lista && elegidas.length > 0} generar={() => csv1948(r)} enPantalla="el RUT del profesional que elaboró los registros" />
        {listo && saldos && <Totales titulo="Totales" items={[['', 'Afectos con crédito (C5)', r.totales.C5], ['', 'Afectos sin crédito (C8)', r.totales.C8], ['', 'No renta (C16)', r.totales.C16], ['', 'Crédito sin devolución', r.totales.C19 + r.totales.C21], ['', 'Crédito con devolución', r.totales.C20 + r.totales.C22], ['', 'Líneas', r.filas.length]]} />}
      </>}
    </div>
  );
}
