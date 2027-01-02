import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { ChartOfAccount, Company, ConfirmacionesDdjj, Voucher } from '../types';
import { AJUSTES_1926, calcular1847, calcular1926, columnas1847, columnas1926, CONCEPTOS_1847, csv1847, csv1926, CUENTAS_1847, llevaValorTributario, PARTIDAS_AGREGADO, PARTIDAS_DEDUCCION, proponerAjuste, proponerCuenta, proponerVt, versionDe } from '../ddjj';
import { claveAjuste, cuentasDelBalance, rentaParaDdjj } from '../utils/balanceDdjj';
import { getOfficialUF } from '../utils/chileanEconomicIndicators';
import { Paso } from './DdjjRetiros';
import { avisoEmpresa, Casilla, CsvSii, Encabezado, Estado, Guardar, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

const campo = 'px-2 py-1 border border-slate-300 rounded text-xs bg-white';
const num = (x: string) => (x.replace(/\D/g, '') === '' ? undefined : Number(x.replace(/\D/g, '')));
const conSigno = (n: number) => (n < 0 ? `-${pesos(-n)}` : pesos(n));
const leerConSigno = (x: string) => { const n = num(x); return n === undefined ? undefined : /^\s*[-(]/.test(x) ? -n : n; };
const esResultado = (n: string) => n === 'INGRESO' || n === 'GASTO';
interface Props { company: Company; anio: number; vouchers: Voucher[]; accounts: ChartOfAccount[] }
type Renta = Awaited<ReturnType<typeof rentaParaDdjj>>;
function useRenta(company: Company, anio: number) {
  const [r, setR] = useState<{ clave: string; x: Renta } | null>(null);
  const clave = `${company.id}/${anio}`;
  useEffect(() => { let vivo = true; rentaParaDdjj(company.studyId, company.id, anio).then(x => vivo && setR({ clave, x })).catch(() => vivo && setR({ clave, x: { datos: null } })); return () => { vivo = false; }; }, [company.studyId, company.id, anio, clave]);
  return r?.clave === clave ? r.x : null;
}
const Opciones = ({ mapa, filtro }: { mapa: Record<string, string>; filtro?: (k: string) => boolean }) => <>{Object.entries(mapa).filter(([k]) => !filtro || filtro(k)).map(([k, t]) => <option key={k} value={k}>{k} {t}</option>)}</>;
const Folios = ({ v, onChange }: { v: { folioInicio?: number; folioFinal?: number }; onChange: (x: { folioInicio?: number; folioFinal?: number }) => void }) => <>
  <label className="text-xs">Folio inicial<input aria-label="Folio inicial" inputMode="numeric" className={`${campo} w-full`} value={v.folioInicio ?? ''} onChange={e => onChange({ folioInicio: num(e.target.value) })} /></label>
  <label className="text-xs">Folio final<input aria-label="Folio final" inputMode="numeric" className={`${campo} w-full`} value={v.folioFinal ?? ''} onChange={e => onChange({ folioFinal: num(e.target.value) })} /></label></>;

export function Dj1847Motor({ company, anio, vouchers, accounts }: Props) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const set = (x: Partial<ConfirmacionesDdjj>) => cambiar(p => ({ ...p, ...x }));
  const renta = useRenta(company, anio);
  const [editando, setEditando] = useState(''), [solo, setSolo] = useState(false);
  const bal = useMemo(() => cuentasDelBalance(vouchers, accounts, anio), [vouchers, accounts, anio]);
  const mapa = conf.clasif1847 || {}, vts = conf.vt1847 || {}, ante = conf.ante1847 || {}, extras = conf.extras1847 || [];
  const r = useMemo(() => calcular1847(bal.cuentas.map(x => ({ ...x, clasif: conf.clasif1847?.[x.id]?.c, concepto: conf.clasif1847?.[x.id]?.p, vt: conf.vt1847?.[x.id] })), anio, { ...conf.ante1847, extras: conf.extras1847, vtRevisados: conf.vtRevisados, cpt: renta?.cpt }), [bal, conf, anio, renta]);
  // Propuesta: lo confirmado manda; lo demás se propone por el nombre de la cuenta
  const propuestas = useMemo(() => new Map(bal.cuentas.map(x => [x.id, proponerCuenta(x.nombre, x.naturaleza)])), [bal]);
  const porConfirmar = bal.cuentas.filter(x => !mapa[x.id]?.c), conPropuesta = porConfirmar.filter(x => propuestas.get(x.id));
  const fijar = (id: string, x: { c: string; p?: number }) => set({ clasif1847: { ...mapa, [id]: { c: x.c, ...(x.p ? { p: x.p } : {}) } } });
  const confirmarTodas = () => set({ clasif1847: { ...mapa, ...Object.fromEntries(conPropuesta.map(x => { const p = propuestas.get(x.id)!; return [x.id, { c: p.clasif, ...(p.concepto ? { p: p.concepto } : {}) }]; })) } });
  const setAnte = (x: Partial<NonNullable<typeof conf.ante1847>>) => set({ ante1847: { ...ante, ...x } });
  const setExtra = (i: number, x: Partial<(typeof extras)[number]>) => set({ extras1847: extras.map((e, k) => (k === i ? { ...e, ...x } : e)) });
  const obs = [
    ...r.observaciones,
    ...(bal.descuadrados.length ? [{ nivel: 'ERROR' as const, codigo: 'DESCUADRADOS', mensaje: `Comprobantes descuadrados que no entran al balance: N° ${bal.descuadrados.slice(0, 12).join(', ')}.` }] : []),
    ...(bal.sinPlan.length ? [{ nivel: 'ERROR' as const, codigo: 'SIN_PLAN', mensaje: `Cuentas usadas que no están en el Plan de Cuentas: ${bal.sinPlan.slice(0, 8).join(', ')}.` }] : []),
    ...(r.filas.length ? avisoEmpresa(company) : []),
  ];
  const lista = r.lista && !bal.descuadrados.length && !bal.sinPlan.length;
  const visibles = solo ? porConfirmar : bal.cuentas;
  return (
    <div className="space-y-3" data-dj="1847">
      <Encabezado titulo="DJ 1847 Balance de 8 columnas" at={r.at} dj="1847" n={r.filas.length} onPlanilla={() => planilla(`DJ1847_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1847'], ...r.filas.map(columnas1847)])} />
      <Estado lista={lista} observaciones={obs} at={r.at} dj="1847" />
      <Paso n={1} t="Antecedentes">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
          <label className="text-xs">Código de actividad económica<input aria-label="Actividad económica" inputMode="numeric" className={`${campo} w-full`} value={ante.actividad ?? ''} onChange={e => setAnte({ actividad: num(e.target.value) })} /></label>
          <label className="text-xs">Entidad supervisora<select aria-label="Entidad supervisora" className={`${campo} w-full`} value={ante.entidad || ''} onChange={e => setAnte({ entidad: (e.target.value || undefined) as 'CMF' })}><option value="">Falta indicar</option><option>NO APLICA</option><option>CMF</option><option>OTRA</option></select></label>
          <label className="text-xs">Año de adopción IFRS (vacío si no usa)<input aria-label="Año IFRS" inputMode="numeric" className={`${campo} w-full`} value={ante.anioIfrs ?? ''} onChange={e => setAnte({ anioIfrs: num(e.target.value) })} /></label>
          <Folios v={ante} onChange={setAnte} />
          <label className="text-xs">¿Hay ajustes para determinar la renta líquida?<select aria-label="Ajustes RLI" className={`${campo} w-full`} value={ante.ajustesRli === undefined ? '' : ante.ajustesRli ? '1' : '2'} onChange={e => setAnte({ ajustesRli: e.target.value === '' ? undefined : e.target.value === '1' })}><option value="">Falta indicar</option><option value="1">Sí</option><option value="2">No</option></select></label>
        </div>
      </Paso>
      <Paso n={2} t="Cuentas y código del SII">
        <p className="text-xs text-slate-600">El sistema propone un código por el nombre de cada cuenta. Revísalo y confírmalo una vez: queda guardado para los años siguientes.</p>
        <div className="flex flex-wrap gap-3 items-center text-xs">
          <button disabled={!conPropuesta.length} onClick={confirmarTodas} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold disabled:opacity-40">Confirmar las {conPropuesta.length} propuestas</button>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={solo} onChange={e => setSolo(e.target.checked)} />Ver solo las {porConfirmar.length} sin confirmar</label>
        </div>
        <div className="overflow-auto max-h-[32rem]"><table className="w-full text-xs"><thead className="text-slate-600 bg-slate-50 sticky top-0"><tr><TH>Cuenta</TH><TH der>Saldo</TH><TH>Código del SII</TH><TH>Concepto de resultado</TH><TH der>Valor tributario</TH></tr></thead>
          <tbody>{visibles.map(x => {
            const ok = mapa[x.id], p = propuestas.get(x.id), clasif = ok?.c || p?.clasif || '', conc = ok ? ok.p : p?.concepto, saldo = x.debitos - x.creditos, res = esResultado(x.naturaleza), ed = editando === x.id;
            return <tr key={x.id} className={`border-t border-slate-100 ${ok?.c ? '' : 'bg-amber-50'}`}>
              <td className="px-2 py-1">{x.codigo} {x.nombre}</td><td className="px-2 py-1 text-right tabular-nums">{conSigno(saldo)}</td>
              <td className="px-2 py-1">{ed ? <select autoFocus aria-label={`Código de ${x.nombre}`} className={`${campo} max-w-[260px]`} value={clasif} onChange={e => fijar(x.id, { c: e.target.value, p: res ? conc : undefined })}><option value="">Elige un código</option><Opciones mapa={CUENTAS_1847} filtro={k => k.startsWith('3') === res} /></select>
                : <span>{clasif ? `${clasif} ${CUENTAS_1847[clasif] || ''}` : 'Sin propuesta'}{!ok?.c && clasif && <em className="not-italic text-amber-800"> (propuesta)</em>} </span>}
                <span className="whitespace-nowrap">{!ok?.c && clasif && <button onClick={() => fijar(x.id, { c: clasif, p: conc })} className="ml-1 text-indigo-700 font-semibold">Confirmar</button>}<button aria-label={`Cambiar ${x.nombre}`} onClick={() => setEditando(ed ? '' : x.id)} className="ml-2 text-slate-600 underline">{ed ? 'Listo' : 'Cambiar'}</button></span></td>
              <td className="px-2 py-1">{!res ? '' : ed ? <select aria-label={`Concepto de ${x.nombre}`} className={`${campo} max-w-[200px]`} value={conc || ''} onChange={e => fijar(x.id, { c: clasif, p: num(e.target.value) })}><option value="">Falta indicar</option><Opciones mapa={CONCEPTOS_1847} /></select> : conc ? `${conc} ${CONCEPTOS_1847[conc]}` : <span className="text-rose-700">Falta</span>}</td>
              <td className="px-2 py-1 text-right">{ok?.c && llevaValorTributario(clasif) ? <input key={`${x.id}-${vts[x.id]}-${clasif}`} aria-label={`Valor tributario de ${x.nombre}`} className={`${campo} w-28 text-right tabular-nums`} defaultValue={conSigno(vts[x.id] ?? proponerVt(saldo, clasif))} onBlur={e => { const n = leerConSigno(e.target.value), y = { ...vts }; if (n === undefined || n === proponerVt(saldo, clasif)) delete y[x.id]; else y[x.id] = n; set({ vt1847: y }); }} /> : ''}</td></tr>;
          })}</tbody></table></div>
      </Paso>
      <Paso n={3} t="Valores tributarios">
        <p className="text-xs text-slate-600">Se propone el valor contable, con los pasivos en negativo. Las provisiones y los impuestos diferidos se proponen en 0. Cambia los que tengan otro valor tributario, como el activo fijo.</p>
        {extras.map((e, i) => <div key={i} className="flex flex-wrap gap-2 items-center">
          <input aria-label={`Nombre extra ${i + 1}`} placeholder="Bien o deuda" className={`${campo} flex-1 min-w-[140px]`} value={e.nombre} onChange={x => setExtra(i, { nombre: x.target.value })} />
          <select aria-label={`Código extra ${i + 1}`} className={`${campo} max-w-[240px]`} value={e.clasif || ''} onChange={x => setExtra(i, { clasif: x.target.value || undefined })}><option value="">Código del SII</option><Opciones mapa={CUENTAS_1847} filtro={llevaValorTributario} /></select>
          <input aria-label={`Valor extra ${i + 1}`} placeholder="Valor tributario" className={`${campo} w-32 text-right`} defaultValue={e.vt === undefined ? '' : conSigno(e.vt)} onBlur={x => setExtra(i, { vt: leerConSigno(x.target.value) })} />
          <button aria-label="Quitar" onClick={() => set({ extras1847: extras.filter((_, k) => k !== i) })}><X className="w-4 h-4" /></button></div>)}
        <button onClick={() => set({ extras1847: [...extras, { nombre: '' }] })} className="text-xs text-indigo-700 font-semibold">+ Agregar bien o deuda que no está en la contabilidad</button>
        <p className="text-xs">Total valores tributarios: <strong>${conSigno(r.totalVt)}</strong>{renta?.cpt !== undefined && <>. Capital propio tributario en Gest_Rta: <strong>${conSigno(renta.cpt)}</strong></>}</p>
        <Casilla marcada={conf.vtRevisados} onChange={x => set({ vtRevisados: x })}>Revisé los valores tributarios.</Casilla>
      </Paso>
      <Guardar c={c} />
      {r.filas.length > 0 && <>
        <CsvSii at={r.at} dj="1847" lista={lista} generar={() => csv1847(r)} />
        <Totales titulo="Cuadro resumen final" items={[['', 'Débitos', r.totales[0]], ['', 'Créditos', r.totales[1]], ['', 'Activo', r.totales[4]], ['', 'Pasivo', r.totales[5]], ['', 'Pérdidas', r.totales[6]], ['', 'Ganancias', r.totales[7]], ['', 'Resultado', r.resultado], ['', 'Cuentas', r.filas.length]]} />
      </>}
    </div>
  );
}

export function Dj1926Motor({ company, anio, vouchers, accounts }: Props) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const set = (x: Partial<ConfirmacionesDdjj>) => cambiar(p => ({ ...p, ...x }));
  const renta = useRenta(company, anio);
  const resultadoBalance = useMemo(() => cuentasDelBalance(vouchers, accounts, anio).cuentas.reduce((a, x) => a + (esResultado(x.naturaleza) ? x.creditos - x.debitos : 0), 0), [vouchers, accounts, anio]);
  const mapa = conf.ajustes1926 || {}, ajustes = renta?.datos?.ajustes || [];
  const r = useMemo(() => calcular1926(renta?.datos ? { ...renta.datos, ajustes: renta.datos.ajustes.map(a => { const m = conf.ajustes1926?.[claveAjuste(a)]; return { ...a, partida: m?.p, cuenta: m?.c }; }) } : null, anio, { ...conf.folios1926, sinAjustesPatrimonio: conf.sinAjustesPatrimonio, uf: getOfficialUF(`${anio}-12-31`) || undefined, resultadoBalance }), [renta, conf, anio, resultadoBalance]);
  const fijar = (k: string, x: { p: number; c: string }) => set({ ajustes1926: { ...mapa, [k]: x } });
  const pendientes = ajustes.filter(a => { const m = mapa[claveAjuste(a)]; return !(m?.p && m?.c) && proponerAjuste(a.concepto, a.tipo); });
  const signo = { 1: '+', 2: '-', 4: '-', 9: '' } as const;
  return (
    <div className="space-y-3" data-dj="1926">
      <Encabezado titulo="DJ 1926 Base imponible de Primera Categoría" at={r.at} dj="1926" n={r.filas.length} onPlanilla={() => planilla(`DJ1926_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1926'], ...r.filas.map(columnas1926)])} />
      {renta === null ? <p className="text-xs text-slate-600">Leyendo la renta del año…</p> : <Estado lista={r.lista} observaciones={[...r.observaciones, ...(r.filas.length ? avisoEmpresa(company) : [])]} at={r.at} dj="1926" />}
      <Paso n={1} t="Folios de la renta líquida imponible"><div className="grid grid-cols-2 gap-2 max-w-sm"><Folios v={conf.folios1926 || {}} onChange={x => set({ folios1926: { ...conf.folios1926, ...x } })} /></div></Paso>
      <Paso n={2} t="Ajustes de la renta y código del SII">
        <p className="text-xs text-slate-600">Los ajustes y montos vienen de Gest_Rta. Aquí solo confirmas sus códigos, una vez por concepto.</p>
        <button disabled={!pendientes.length} onClick={() => set({ ajustes1926: { ...mapa, ...Object.fromEntries(pendientes.map(a => { const p = proponerAjuste(a.concepto, a.tipo)!; return [claveAjuste(a), { p: p.partida, c: p.cuenta }]; })) } })} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-40">Confirmar las {pendientes.length} propuestas</button>
        {ajustes.map((a, i) => {
          const k = claveAjuste(a), m = mapa[k], p = proponerAjuste(a.concepto, a.tipo), x = { p: m?.p || p?.partida || 0, c: m?.c || p?.cuenta || '' };
          return <div key={`${k}-${i}`} className={`border rounded-lg p-2 text-xs space-y-1 ${m?.p && m?.c ? 'border-slate-200' : 'border-amber-300 bg-amber-50'}`}>
            <p className="flex justify-between gap-3"><span>{a.concepto}</span><strong className="whitespace-nowrap">{a.tipo === 'AGREGADO' ? '+' : '-'} ${pesos(a.monto)}</strong></p>
            <div className="flex flex-wrap gap-2 items-center">
              <select aria-label={`Partida de ${a.concepto}`} className={`${campo} max-w-full sm:max-w-[280px]`} value={x.p || ''} onChange={e => fijar(k, { ...x, p: num(e.target.value) || 0 })}><option value="">Partida de la RLI</option><Opciones mapa={a.tipo === 'AGREGADO' ? PARTIDAS_AGREGADO : PARTIDAS_DEDUCCION} /></select>
              <select aria-label={`Código de ${a.concepto}`} className={`${campo} max-w-full sm:max-w-[280px]`} value={x.c} onChange={e => fijar(k, { ...x, c: e.target.value })}><option value="">Código del anexo</option><Opciones mapa={AJUSTES_1926} /></select>
              {!(m?.p && m?.c) && x.p > 0 && x.c && <button onClick={() => fijar(k, x)} className="text-indigo-700 font-semibold">Confirmar</button>}
            </div></div>;
        })}
        {renta?.datos && !ajustes.length && <p className="text-xs">La renta guardada no tiene ajustes.</p>}
      </Paso>
      <Paso n={3} t="Ajustes al patrimonio"><Casilla marcada={conf.sinAjustesPatrimonio} onChange={x => set({ sinAjustesPatrimonio: x })}>No hubo ajustes IFRS contra patrimonio en el año (Sección C).</Casilla></Paso>
      <Guardar c={c} />
      {r.filas.length > 0 && <>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><table className="w-full text-xs"><thead className="bg-slate-50 text-slate-600"><tr><TH>C2 Partida</TH><TH>C3 Código</TH><TH>C4 Descripción</TH><TH der>C5 Monto</TH><TH>C6 Tipo</TH></tr></thead>
          <tbody>{r.filas.map((f, i) => <tr key={i} className="border-t border-slate-100"><td className="px-2 py-1">{f.partida || ''}</td><td className="px-2 py-1">{f.cuenta}</td><td className="px-2 py-1">{f.tipo === 9 ? 'Resultado financiero' : f.descripcion}</td><td className="px-2 py-1 text-right tabular-nums whitespace-nowrap">{signo[f.tipo]} {conSigno(f.monto)}</td><td className="px-2 py-1">{f.tipo}</td></tr>)}</tbody></table></div>
        <CsvSii at={r.at} dj="1926" lista={r.lista} generar={() => csv1926(r)} />
        <Totales titulo="Cuadro resumen" items={[['C27', 'Resultado financiero', r.financiero], ['C16', 'Agregados', r.agregados], ['C17', 'Deducciones', r.deducciones], ['C25', 'Beneficio 14 E', r.ahorro], ['C28', r.rli < 0 ? 'Pérdida tributaria' : 'Renta líquida', r.rli], ['C15', 'Casos', r.filas.length]]} />
      </>}
    </div>
  );
}
