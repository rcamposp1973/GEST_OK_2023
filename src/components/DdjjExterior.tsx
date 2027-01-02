import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { ChartOfAccount, Company, ConfirmacionesDdjj, Voucher } from '../types';
import { calcular1946, CODIGOS_F50, csv1946, esAfecta, MONEDAS_1946, OPERACIONES_1946, PAISES_1946, RELACIONES, rutValido, TIPOS_JURIDICOS, TIPOS_RENTA_1946, valores1946, versionDe, type Beneficiario1946, type Pago1946 } from '../ddjj';
import { declaranteDe } from '../utils/ddjjAdaptador';
import { movimientosDeRetiros } from '../utils/retirosContables';
import { formatearRut } from '../utils/rutFormato';
import { Paso } from './DdjjRetiros';
import { avisoEmpresa, Casilla, CsvSii, Encabezado, Estado, Guardar, Num, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

const campo = 'px-2 py-1 border border-slate-300 rounded text-xs bg-white w-full';
const num = (x: string) => (x.replace(/\D/g, '') === '' ? undefined : Number(x.replace(/\D/g, '')));
const Et = ({ t, children }: { t: string; children: React.ReactNode }) => <label className="text-xs text-slate-700 block min-w-0">{t}{children}</label>;
const Txt = ({ t, v, on, tipo = 'text' }: { t: string; v?: string; on: (x?: string) => void; tipo?: string }) => <Et t={t}><input type={tipo} className={campo} value={v || ''} onChange={e => on(e.target.value || undefined)} /></Et>;
const Sel = ({ t, v, on, mapa, sinCodigo }: { t: string; v?: string | number; on: (x?: string) => void; mapa: Record<string, string>; sinCodigo?: boolean }) => <Et t={t}><select className={campo} value={v ?? ''} onChange={e => on(e.target.value || undefined)}><option value="">Falta indicar</option>{Object.entries(mapa).map(([k, x]) => <option key={k} value={k}>{sinCodigo ? x : `${k} ${x}`}</option>)}</select></Et>;
const Monto = ({ t, v, on }: { t: string; v?: number; on: (x?: number) => void }) => <Et t={t}><input inputMode="numeric" className={`${campo} text-right`} value={v === undefined ? '' : pesos(v)} onChange={e => on(num(e.target.value))} /></Et>;
const Dec = ({ t, v, on }: { t: string; v?: number; on: (x?: number) => void }) => <Et t={t}><input key={String(v)} inputMode="decimal" className={`${campo} text-right`} defaultValue={v === undefined ? '' : String(v).replace('.', ',')} onBlur={e => { const x = e.target.value.trim(), n = Math.round(Number((x.includes(',') ? x.replace(/\./g, '') : x).replace(',', '.')) * 100) / 100; on(x && n >= 0 ? n : undefined); }} /></Et>;
const Quitar = ({ t, on }: { t: string; on: () => void }) => <button aria-label={t} onClick={on}><X className="w-4 h-4" /></button>;
const aNum = (x?: string) => (x ? Number(x) : undefined);
const MONEDAS = Object.fromEntries(Object.entries({ CLP: MONEDAS_1946.CLP, USD: MONEDAS_1946.USD, EUR: MONEDAS_1946.EUR, ...MONEDAS_1946 }));

export function Dj1946Motor({ company, anio, vouchers, accounts }: { company: Company; anio: number; vouchers: Voucher[]; accounts: ChartOfAccount[] }) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const set = (x: Partial<ConfirmacionesDdjj>) => cambiar(p => ({ ...p, ...x }));
  const [abierta, setAbierta] = useState('');
  const bens = conf.beneficiarios1946 || [], pagos = conf.pagos1946 || [], cuentas = conf.cuentasExterior || [];
  const declarante = useMemo(() => declaranteDe(company), [company]), natural = Number((company.rut || '').split('-')[0].replace(/\D/g, '')) < 50000000;
  const r = useMemo(() => calcular1946(conf.pagos1946 || [], conf.beneficiarios1946 || [], anio, { ...declarante, ...conf.pagadorNatural }), [conf, anio, declarante]);
  const imputables = useMemo(() => accounts.filter(x => x.isImputable !== false).sort((a, b) => a.code.localeCompare(b.code)), [accounts]);
  const mov = useMemo(() => movimientosDeRetiros(vouchers, conf.cuentasExterior || [], anio).retiros, [vouchers, conf.cuentasExterior, anio]);
  const sinInformar = mov.filter(m => !pagos.some(p => p.clave === m.clave));
  const setB = (i: number, x: Partial<Beneficiario1946>) => set({ beneficiarios1946: bens.map((b, k) => (k === i ? { ...b, ...x } : b)) });
  const setP = (i: number, x: Partial<Pago1946>) => set({ pagos1946: pagos.map((p, k) => (k === i ? { ...p, ...x } : p)) });
  const nombres = Object.fromEntries(bens.map(b => [b.id, [b.nombre, b.razon].filter(Boolean).join(' ') || 'Sin nombre']));
  const nada = conf.sinPagosExterior && !pagos.length && !mov.length;
  const obs = [
    ...(pagos.length || conf.sinPagosExterior ? [] : [{ nivel: 'PENDIENTE' as const, codigo: 'PAGOS', mensaje: 'Agrega los pagos al exterior del año, o confirma que no hubo.' }]),
    ...r.observaciones,
    ...(sinInformar.length ? [{ nivel: 'AVISO' as const, codigo: 'CONTABILIDAD', mensaje: `${sinInformar.length} movimiento(s) de las cuentas elegidas no están en la declaración.` }] : []),
    ...(pagos.length ? avisoEmpresa(company) : []),
  ];
  return (
    <div className="space-y-3" data-dj="1946">
      <Encabezado titulo="DJ 1946 Pagos a personas sin residencia en Chile" at={r.at} dj="1946" n={r.filas.length} onPlanilla={() => planilla(`DJ1946_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1946'], ...r.filas.map(f => valores1946(f, r))])} />
      {nada ? <p className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">Sin pagos al exterior en {anio}: la empresa no presenta la DJ 1946.</p> : <Estado lista={r.lista} observaciones={obs} at={r.at} dj="1946" />}
      {!pagos.length && <Casilla marcada={conf.sinPagosExterior} onChange={x => set({ sinPagosExterior: x })}>No hubo pagos, remesas ni dividendos a personas sin residencia en Chile en {anio}.</Casilla>}

      <Paso n={1} t="Beneficiarios en el exterior">
        {bens.map((b, i) => <details key={b.id} open={abierta === b.id} className="border border-slate-200 rounded-lg p-2"><summary onClick={e => { e.preventDefault(); setAbierta(abierta === b.id ? '' : b.id); }} className="cursor-pointer text-xs font-semibold">{nombres[b.id]}{b.pais ? `, ${PAISES_1946[b.pais]}` : ''}</summary>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-2">
            <Sel t="Tipo jurídico" v={b.tipo} on={x => setB(i, { tipo: aNum(x) })} mapa={TIPOS_JURIDICOS} /><Sel t="País de residencia" v={b.pais} on={x => setB(i, { pais: x, paisDomicilio: b.paisDomicilio || x })} mapa={PAISES_1946} sinCodigo />
            <Txt t={b.tipo === 1 ? 'Apellidos' : 'Razón social'} v={b.razon} on={x => setB(i, { razon: x })} />{b.tipo === 1 && <><Txt t="Nombre" v={b.nombre} on={x => setB(i, { nombre: x })} /><Txt t="Fecha de nacimiento" tipo="date" v={b.nacimiento} on={x => setB(i, { nacimiento: x })} /></>}
            <Txt t="N° tributario en su país" v={b.nit} on={x => setB(i, { nit: x })} /><Et t="RUT chileno, si tiene"><input className={`${campo} ${b.rut && !rutValido(b.rut) ? 'border-rose-400' : ''}`} value={b.rut || ''} onChange={e => setB(i, { rut: e.target.value || undefined })} onBlur={() => b.rut && setB(i, { rut: formatearRut(b.rut) })} /></Et>
            <Sel t="Tipo de domicilio" v={b.tipoDomicilio} on={x => setB(i, { tipoDomicilio: aNum(x) })} mapa={{ 1: 'Residencial', 2: 'Comercial', 3: 'Otro o desconocido' }} /><Txt t="Domicilio" v={b.domicilio} on={x => setB(i, { domicilio: x })} /><Txt t="Ciudad" v={b.ciudad} on={x => setB(i, { ciudad: x })} /><Sel t="País del domicilio" v={b.paisDomicilio} on={x => setB(i, { paisDomicilio: x })} mapa={PAISES_1946} sinCodigo />
            <Sel t="Relación con la empresa" v={b.relacion} on={x => setB(i, { relacion: aNum(x) })} mapa={RELACIONES} /><Txt t="Grupo empresarial, si tiene" v={b.grupo} on={x => setB(i, { grupo: x })} />
          </div>
          <div className="mt-2"><Casilla marcada={!!b.agente} onChange={x => setB(i, { agente: x ? {} : undefined })}>El dinero lo recibió un agente o intermediario, no el beneficiario.</Casilla></div>
          {b.agente && <div className="grid grid-cols-2 lg:grid-cols-4 gap-2"><Sel t="Intermediario: tipo" v={b.agente.tipo} on={x => setB(i, { agente: { ...b.agente, tipo: aNum(x) } })} mapa={TIPOS_JURIDICOS} /><Sel t="Intermediario: país" v={b.agente.pais} on={x => setB(i, { agente: { ...b.agente, pais: x } })} mapa={PAISES_1946} sinCodigo /><Txt t="Intermediario: razón social o apellidos" v={b.agente.razon} on={x => setB(i, { agente: { ...b.agente, razon: x } })} />{b.agente.tipo === 1 && <Txt t="Intermediario: nombre" v={b.agente.nombre} on={x => setB(i, { agente: { ...b.agente, nombre: x } })} />}<Txt t="Intermediario: N° tributario" v={b.agente.nit} on={x => setB(i, { agente: { ...b.agente, nit: x } })} /></div>}
          {!pagos.some(p => p.beneficiario === b.id) && <button onClick={() => set({ beneficiarios1946: bens.filter(x => x.id !== b.id) })} className="text-xs text-rose-700 font-semibold mt-1">Quitar beneficiario</button>}
        </details>)}
        <button onClick={() => { const id = `b${Date.now()}`; set({ beneficiarios1946: [...bens, { id }] }); setAbierta(id); }} className="text-xs text-indigo-700 font-semibold">+ Agregar beneficiario</button>
        {natural && <div className="grid grid-cols-2 gap-2"><Txt t="Apellidos del pagador" v={conf.pagadorNatural?.apellidos} on={x => set({ pagadorNatural: { ...conf.pagadorNatural, apellidos: x } })} /><Txt t="Nombre del pagador" v={conf.pagadorNatural?.nombre} on={x => set({ pagadorNatural: { ...conf.pagadorNatural, nombre: x } })} /></div>}
      </Paso>

      <Paso n={2} t="Cuentas donde se contabilizan (opcional)">
        <div className="flex flex-wrap gap-2">{cuentas.map(id => { const a = accounts.find(x => x.id === id); return <span key={id} className="text-xs bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 flex items-center gap-1.5">{a ? `${a.code} ${a.name}` : 'Cuenta eliminada'}<Quitar t={`Quitar ${a?.name || 'cuenta'}`} on={() => set({ cuentasExterior: cuentas.filter(x => x !== id) })} /></span>; })}</div>
        <select aria-label="Agregar cuenta de pagos al exterior" className={`${campo} max-w-sm`} value="" onChange={e => e.target.value && set({ cuentasExterior: [...cuentas, e.target.value] })}><option value="">Agregar cuenta…</option>{imputables.filter(a => !cuentas.includes(a.id)).map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
        {sinInformar.length > 0 && <div className="overflow-auto max-h-72"><table className="w-full text-xs"><thead className="text-slate-600"><tr><TH>Fecha</TH><TH>Comprobante</TH><TH>Glosa</TH><TH der>Monto</TH><TH></TH></tr></thead><tbody>{sinInformar.map(m => <tr key={m.clave} className="border-t border-slate-100"><td className="px-2 py-1">{m.fecha.split('-').reverse().join('/')}</td><td className="px-2 py-1">{m.comprobante}</td><td className="px-2 py-1">{m.glosa}</td><Num v={m.monto} /><td className="px-2 py-1"><button onClick={() => set({ pagos1946: [...pagos, { clave: m.clave, origen: m.origen, fecha: m.fecha, bruta: m.monto, moneda: undefined }], sinPagosExterior: undefined })} className="text-indigo-700 font-semibold">Informar</button></td></tr>)}</tbody></table></div>}
      </Paso>

      <Paso n={3} t="Pagos del año, uno por fecha">
        {pagos.map((p, i) => { const af = esAfecta(p.renta), ganancia = !!p.renta && p.renta >= 10 && p.renta <= 14; return <div key={i} className="border border-slate-200 rounded-lg p-2 space-y-2">
          <p className="text-xs font-semibold flex justify-between">Pago {i + 1}{p.origen ? `, ${p.origen}` : ''}<Quitar t={`Quitar pago ${i + 1}`} on={() => set({ pagos1946: pagos.filter((_, k) => k !== i) })} /></p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Sel t="Beneficiario" v={p.beneficiario} on={x => setP(i, { beneficiario: x })} mapa={nombres} sinCodigo /><Sel t="Operación" v={p.operacion} on={x => setP(i, { operacion: aNum(x), codigoF50: undefined })} mapa={OPERACIONES_1946} />
            <Sel t="Tipo de renta" v={p.renta} on={x => { const n = aNum(x); setP(i, { renta: n, ...(n && !esAfecta(n) && !(n >= 10 && n <= 14) ? { tasa: undefined, impuesto: undefined, codigoF50: undefined, folioF50: undefined, creditoIdpc: undefined, otrosCreditos: undefined } : {}) }); }} mapa={TIPOS_RENTA_1946} />
            <Txt t="Fecha del pago" tipo="date" v={p.fecha} on={x => setP(i, { fecha: x })} /><Sel t="Moneda" v={p.moneda} on={x => setP(i, { moneda: x, ...(x === 'CLP' ? { tipoCambio: undefined } : {}) })} mapa={MONEDAS} />
            {p.moneda && p.moneda !== 'CLP' && <Dec t="Tipo de cambio del día" v={p.tipoCambio} on={x => setP(i, { tipoCambio: x })} />}
            <Monto t="Renta bruta en pesos" v={p.bruta} on={x => setP(i, { bruta: x })} />
            {(af || ganancia) && <><Dec t="Tasa de retención %" v={p.tasa} on={x => setP(i, { tasa: x })} /><Monto t="Impuesto pagado" v={p.impuesto} on={x => setP(i, { impuesto: x })} /><Monto t="Crédito Primera Categoría" v={p.creditoIdpc} on={x => setP(i, { creditoIdpc: x })} /><Monto t="Otros créditos" v={p.otrosCreditos} on={x => setP(i, { otrosCreditos: x })} />
              <Et t="Código del F50"><select className={campo} value={p.codigoF50 ?? ''} onChange={e => setP(i, { codigoF50: aNum(e.target.value) })}><option value="">Falta indicar</option>{(CODIGOS_F50[p.operacion || 0] || []).map(k => <option key={k}>{k}</option>)}</select></Et><Et t="Folio del F50"><input inputMode="numeric" className={campo} value={p.folioF50 ?? ''} onChange={e => setP(i, { folioF50: num(e.target.value) })} /></Et></>}
          </div><p className="text-xs">Renta líquida: <strong>${pesos((p.bruta || 0) - (p.impuesto || 0))}</strong></p></div>; })}
        <button disabled={!bens.length} onClick={() => set({ pagos1946: [...pagos, { beneficiario: bens.length === 1 ? bens[0].id : undefined }], sinPagosExterior: undefined })} className="text-xs text-indigo-700 font-semibold disabled:opacity-40">+ Agregar pago</button>
        {!bens.length && <p className="text-xs text-slate-500">Agrega primero el beneficiario.</p>}
      </Paso>
      <Guardar c={c} />
      {r.filas.length > 0 && <>
        <CsvSii at={r.at} dj="1946" lista={r.lista} generar={() => csv1946(r)} />
        <Totales titulo="Cuadro resumen" items={[['C46', 'Rentas brutas', r.totales.bruta], ['C47', 'Impuesto', r.totales.impuesto], ['C48', 'Créditos', r.totales.creditos], ['C49', 'Rentas líquidas', r.totales.liquida], ['C50', 'Casos', r.filas.length]]} />
      </>}
    </div>
  );
}
