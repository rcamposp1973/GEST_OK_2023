import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import type { ChartOfAccount, Company, ConfirmacionesDdjj, Voucher } from '../types';
import { beneficioDeUso, calcular1909, columnas1909, csv1909, normalizarRut, rutValido, TIPOS_BENEFICIARIO, versionDe, type TipoBeneficiario, type Uso1909 } from '../ddjj';
import { movimientosDeRetiros } from '../utils/retirosContables';
import { formatearRut } from '../utils/rutFormato';
import { Paso } from './DdjjRetiros';
import { avisoEmpresa, Casilla, CsvSii, Encabezado, Estado, Guardar, Num, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

const campo = 'px-2 py-1 border border-slate-300 rounded text-xs bg-white';
const num = (x: string) => (x.replace(/\D/g, '') === '' ? undefined : Number(x.replace(/\D/g, '')));
const fecha = (f: string) => f.split('-').reverse().join('/');
const CLASES: Record<Uso1909['clase'], string> = { AUTO: 'Automóvil o similar', RAIZ: 'Bien raíz', OTRO: 'Otro bien', GARANTIA: 'Garantía ejecutada' };

export function Dj1909Motor({ company, anio, vouchers, accounts }: { company: Company; anio: number; vouchers: Voucher[]; accounts: ChartOfAccount[] }) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const set = (x: Partial<ConfirmacionesDdjj>) => cambiar(p => ({ ...p, ...x }));
  const elegidas = conf.cuentasRechazados || [], sinBen = conf.cuentasSinBeneficiario || [], props = conf.propietarios || [], usos = conf.usos1909 || [];
  const imputables = useMemo(() => accounts.filter(x => x.isImputable !== false).sort((a, b) => a.code.localeCompare(b.code)), [accounts]);
  const sugeridas = imputables.filter(x => !elegidas.includes(x.id) && /rechazad|no aceptad|no deducib/i.test(x.name));
  const mov = useMemo(() => movimientosDeRetiros(vouchers, conf.cuentasRechazados || [], anio), [vouchers, conf.cuentasRechazados, anio]);
  // El RUT del comprobante es el del proveedor, no el del propietario beneficiado: siempre lo indica el contador
  const destino = (m: { clave: string; cuentaId: string }) => conf.beneficiarioPorMovimiento?.[m.clave] ?? (sinBen.includes(m.cuentaId) ? 'NO' : '');
  const r = useMemo(() => calcular1909(mov.retiros.filter(m => destino(m) !== 'NO').map(m => ({ rut: destino(m), monto: m.monto, origen: `Comprobante ${m.comprobante}` })), conf.usos1909 || [], conf.propietarios || [], anio, conf.sinMasBeneficios), [mov, conf, anio]); // eslint-disable-line react-hooks/exhaustive-deps
  const conRut = props.filter(p => normalizarRut(p.rut));
  const setProp = (i: number, x: Partial<(typeof props)[number]>) => set({ propietarios: props.map((p, k) => (k === i ? { ...p, ...x } : p)) });
  const setUso = (i: number, x: Partial<Uso1909>) => set({ usos1909: usos.map((u, k) => (k === i ? { ...u, ...x } : u)) });
  const asignar = (clave: string, v: string) => { const x = { ...conf.beneficiarioPorMovimiento }; if (v) x[clave] = v; else delete x[clave]; set({ beneficiarioPorMovimiento: x }); };
  const opciones = conRut.map(p => <option key={p.rut} value={normalizarRut(p.rut)}>{p.nombre || p.rut}</option>);
  const revisado = (elegidas.length > 0 || conf.sinBeneficios1909) && !r.filas.length && !r.observaciones.length;
  const obs = [
    ...(elegidas.length || conf.sinBeneficios1909 ? [] : [{ nivel: 'PENDIENTE' as const, codigo: 'CUENTAS', mensaje: 'Indica en qué cuentas se registran los gastos rechazados, o confirma que no hubo.' }]),
    ...r.observaciones,
    ...(mov.abonos.length ? [{ nivel: 'AVISO' as const, codigo: 'ABONOS', mensaje: `Hay abonos que no se restaron: ${mov.abonos.slice(0, 8).map(a => `comprobante ${a.comprobante} por $${pesos(a.monto)}`).join(', ')}${mov.abonos.length > 8 ? '…' : ''}.` }] : []),
    ...(r.filas.length ? [{ nivel: 'AVISO' as const, codigo: 'REAJUSTE', mensaje: 'Los montos van sin reajustar, porque las instrucciones de esta declaración no lo indican.' }, ...avisoEmpresa(company)] : []),
  ];
  const lista = r.lista && elegidas.length > 0;
  return (
    <div className="space-y-3" data-dj="1909">
      <Encabezado titulo="DJ 1909 Gastos rechazados del artículo 21" at={r.at} dj="1909" n={r.filas.length} onPlanilla={() => planilla(`DJ1909_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1909'], ...r.filas.map(columnas1909)])} />
      <p className="text-xs text-slate-600">Solo se informan los gastos que <strong>beneficiaron a un propietario</strong>, su familia o sus relacionados, y el uso de bienes de la empresa. Los demás gastos rechazados no van aquí.</p>
      {revisado ? <p className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">Sin beneficios a propietarios en {anio}: la empresa no presenta la DJ 1909.</p> : <Estado lista={lista} observaciones={obs} at={r.at} dj="1909" />}

      <Paso n={1} t="Propietarios">
        {props.map((p, i) => <div key={i} className="flex flex-wrap gap-2 items-center">
          <input aria-label={`RUT propietario ${i + 1}`} placeholder="RUT" className={`${campo} w-32 ${p.rut && !rutValido(p.rut) ? 'border-rose-400' : ''}`} value={p.rut} onChange={e => setProp(i, { rut: e.target.value })} onBlur={() => p.rut && setProp(i, { rut: formatearRut(p.rut) })} />
          <input aria-label={`Nombre propietario ${i + 1}`} placeholder="Nombre" className={`${campo} flex-1 min-w-[140px]`} value={p.nombre || ''} onChange={e => setProp(i, { nombre: e.target.value })} />
          <select aria-label={`Tipo propietario ${i + 1}`} className={campo} value={p.tipo || ''} onChange={e => setProp(i, { tipo: (e.target.value || undefined) as TipoBeneficiario })}><option value="">Tipo de contribuyente</option>{Object.entries(TIPOS_BENEFICIARIO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          <button aria-label="Quitar propietario" onClick={() => set({ propietarios: props.filter((_, k) => k !== i) })}><X className="w-4 h-4" /></button></div>)}
        <button onClick={() => set({ propietarios: [...props, { rut: '', nombre: '' }] })} className="text-xs text-indigo-700 font-semibold">+ Agregar propietario</button>
        <p className="text-xs text-slate-500">Es la misma lista de la DJ 1948.</p>
      </Paso>

      <Paso n={2} t="Gastos rechazados en la contabilidad">
        {elegidas.map(id => { const a = accounts.find(x => x.id === id); return <div key={id} className="flex flex-wrap items-center gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2 py-1"><span>{a ? `${a.code} ${a.name}` : 'Cuenta eliminada'}</span>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={sinBen.includes(id)} onChange={e => set({ cuentasSinBeneficiario: e.target.checked ? [...sinBen, id] : sinBen.filter(x => x !== id) })} />Normalmente no beneficia a propietarios</label>
          <button aria-label={`Quitar ${a?.name || 'cuenta'}`} onClick={() => set({ cuentasRechazados: elegidas.filter(x => x !== id), cuentasSinBeneficiario: sinBen.filter(x => x !== id) })}><X className="w-3 h-3" /></button></div>; })}
        {sugeridas.length > 0 && <p className="text-xs text-slate-600 flex flex-wrap gap-2 items-center">Sugeridas por su nombre: {sugeridas.map(a => <button key={a.id} onClick={() => set({ cuentasRechazados: [...elegidas, a.id] })} className="px-2 py-1 border border-indigo-200 text-indigo-800 rounded-lg">+ {a.code} {a.name}</button>)}</p>}
        <select aria-label="Agregar cuenta de gastos rechazados" className={campo} value="" onChange={e => e.target.value && set({ cuentasRechazados: [...elegidas, e.target.value] })}><option value="">Agregar otra cuenta…</option>{imputables.filter(a => !elegidas.includes(a.id)).map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
        {!elegidas.length && <Casilla marcada={conf.sinBeneficios1909} onChange={x => set({ sinBeneficios1909: x })}>No hubo gastos rechazados en {anio}.</Casilla>}
        {mov.retiros.length > 0 && <div className="overflow-auto max-h-96"><table className="w-full text-xs"><thead className="text-slate-600"><tr><TH>Fecha</TH><TH>Comprobante</TH><TH>Glosa</TH><TH der>Monto</TH><TH>A quién benefició</TH></tr></thead>
          <tbody>{mov.retiros.map(m => <tr key={m.clave} className="border-t border-slate-100"><td className="px-2 py-1">{fecha(m.fecha)}</td><td className="px-2 py-1">{m.comprobante}</td><td className="px-2 py-1">{m.glosa}</td><Num v={m.monto} /><td className="px-2 py-1"><select aria-label={`Beneficiario del comprobante ${m.comprobante}`} className={campo} value={destino(m)} onChange={e => asignar(m.clave, e.target.value)}><option value="">Falta indicar</option><option value="NO">A ningún propietario</option>{opciones}</select></td></tr>)}</tbody></table></div>}
      </Paso>

      <Paso n={3} t="Uso de bienes de la empresa y garantías">
        {usos.map((u, i) => <div key={i} className="grid grid-cols-2 lg:grid-cols-4 gap-2 border border-slate-200 rounded-lg p-2 text-xs">
          <label>Tipo<select aria-label={`Clase ${i + 1}`} className={`${campo} w-full`} value={u.clase} onChange={e => setUso(i, { clase: e.target.value as Uso1909['clase'] })}>{Object.entries(CLASES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Descripción<input aria-label={`Detalle ${i + 1}`} className={`${campo} w-full`} value={u.detalle || ''} onChange={e => setUso(i, { detalle: e.target.value })} /></label>
          <label>Propietario<select aria-label={`Propietario del uso ${i + 1}`} className={`${campo} w-full`} value={normalizarRut(u.rut)} onChange={e => setUso(i, { rut: e.target.value })}><option value="">Falta indicar</option>{opciones}</select></label>
          <label>{u.clase === 'RAIZ' ? 'Avalúo fiscal' : u.clase === 'GARANTIA' ? 'Monto de la garantía' : 'Valor tributario'}<input aria-label={`Valor ${i + 1}`} inputMode="numeric" className={`${campo} w-full text-right`} value={u.valor === undefined ? '' : pesos(u.valor)} onChange={e => setUso(i, { valor: num(e.target.value) })} /></label>
          {(u.clase === 'AUTO' || u.clase === 'OTRO') && <label>Depreciación anual<input aria-label={`Depreciación ${i + 1}`} inputMode="numeric" className={`${campo} w-full text-right`} value={u.depreciacion === undefined ? '' : pesos(u.depreciacion)} onChange={e => setUso(i, { depreciacion: num(e.target.value) })} /></label>}
          {u.clase !== 'GARANTIA' && <><label>Meses de uso<input aria-label={`Meses ${i + 1}`} inputMode="numeric" className={`${campo} w-full text-right`} value={u.meses ?? ''} onChange={e => setUso(i, { meses: num(e.target.value) })} /></label>
            <label>Pagado por el propietario<input aria-label={`Pagado ${i + 1}`} inputMode="numeric" className={`${campo} w-full text-right`} value={u.pagado === undefined ? '' : pesos(u.pagado)} onChange={e => setUso(i, { pagado: num(e.target.value) })} /></label></>}
          <p className="flex items-end justify-between font-semibold">Beneficio: ${pesos(beneficioDeUso(u))}<button aria-label="Quitar beneficio" onClick={() => set({ usos1909: usos.filter((_, k) => k !== i) })}><X className="w-4 h-4" /></button></p></div>)}
        <button onClick={() => set({ usos1909: [...usos, { rut: '', clase: 'AUTO', meses: 12 }] })} className="text-xs text-indigo-700 font-semibold">+ Agregar uso o garantía</button>
        <p className="text-xs text-slate-500">Es el mínimo anual: automóviles 20 %, bienes raíces 11 % del avalúo y otros bienes 10 %, o la depreciación si es mayor.</p>
        {r.filas.length > 0 && <Casilla marcada={conf.sinMasBeneficios} onChange={x => set({ sinMasBeneficios: x })}>No hay otros bienes de la empresa usados por propietarios ni garantías ejecutadas por sus deudas.</Casilla>}
      </Paso>
      <Guardar c={c} />

      {r.filas.length > 0 && <>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><table className="w-full text-xs whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600"><tr><TH>C2 RUT</TH><TH>Nombre</TH><TH>C3 Tipo</TH><TH der>C4 Gastos</TH><TH der>C5 Automóviles</TH><TH der>C6 Bienes raíces</TH><TH der>C7 Otros</TH><TH der>C8 Garantías</TH><TH>C9 Cert.</TH></tr></thead>
          <tbody>{r.filas.map(f => <tr key={f.rut} className="border-t border-slate-100"><td className="px-2 py-1">{formatearRut(f.rut)}</td><td className="px-2 py-1">{f.nombre}</td><td className="px-2 py-1">{f.tipo}</td>{['C4', 'C5', 'C6', 'C7', 'C8'].map(k => <Num key={k} v={f.v[k]} />)}<td className="px-2 py-1">{f.certificado}</td></tr>)}</tbody></table></div>
        <CsvSii at={r.at} dj="1909" lista={lista} generar={() => csv1909(r)} />
        <Totales titulo="Cuadro resumen final" items={[['C10', 'Gastos', r.totales.C4], ['C11', 'Automóviles', r.totales.C5], ['C12', 'Bienes raíces', r.totales.C6], ['C13', 'Otros bienes', r.totales.C7], ['C14', 'Garantías', r.totales.C8], ['C15', 'Casos', r.filas.length]]} />
      </>}
    </div>
  );
}
