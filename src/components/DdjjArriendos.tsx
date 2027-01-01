import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import type { ChartOfAccount, Company, Voucher } from '../types';
import { calcular1835, columnas1835, COMUNAS, DESTINOS, versionDe } from '../ddjj';
import { arriendoContabilizado, eliminarArriendo, escucharArriendos, guardarArriendo, nuevoArriendoId, propiedadDelAnio, type ArriendoGuardado } from '../utils/arriendos';
import { formatearRut } from '../utils/rutFormato';
import { factoresCompletos, MESES_DJ, type Factores } from '../utils/ddjjRenta';
import { avisoEmpresa, Casilla, Encabezado, Estado, Guardar, Num, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

const campo = 'w-full px-2 py-1.5 border border-slate-300 rounded text-xs bg-white';
const Et = ({ t, children }: { t: string; children: React.ReactNode }) => <label className="block text-xs text-slate-700 space-y-1"><span>{t}</span>{children}</label>;
const numero = (x: string) => (x.replace(/\D/g, '') === '' ? undefined : Number(x.replace(/\D/g, '')));

interface Props { company: Company; anio: number; factores: Factores; factoresConfirmados: boolean; vouchers: Voucher[]; accounts: ChartOfAccount[] }

export function Dj1835Motor({ company, anio, factores, factoresConfirmados, vouchers, accounts }: Props) {
  const c = useConfirmaciones(company, anio);
  const tipo = c.conf.tipoDeclarante1835;
  const [lista, setLista] = useState<ArriendoGuardado[] | null>(null);
  const [error, setError] = useState('');
  const [edita, setEdita] = useState<ArriendoGuardado | null>(null);
  const [borrar, setBorrar] = useState('');
  useEffect(() => { setLista(null); setError(''); setEdita(null); return escucharArriendos(company.studyId, company.id, setLista, () => setError('No se pudieron leer las propiedades. Vuelve a abrir esta pestaña.')); }, [company.studyId, company.id]);
  const r = useMemo(() => calcular1835((lista || []).map(a => propiedadDelAnio(a, anio)), anio, factores, { tipoDeclarante: tipo, factoresConfirmados, rutDeclarante: company.rut }), [lista, anio, factores, tipo, factoresConfirmados, company.rut]);
  const listo = factoresCompletos(factores);
  const nueva = () => setEdita({ id: nuevoArriendoId(company.studyId, company.id), etiqueta: '', arrendadores: [{ rut: '', nombre: '' }], anios: {} });
  const quitar = async (id: string) => { try { await eliminarArriendo(company.studyId, company.id, id); setBorrar(''); } catch (e: any) { setError('No se pudo eliminar: ' + (e?.message || e)); } };
  return (
    <div className="space-y-3" data-dj="1835">
      <Encabezado titulo="DJ 1835 Bienes raíces arrendados" at={r.at} dj="1835" n={r.filas.length} onPlanilla={() => planilla(`DJ1835_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1835'], ...r.filas.map(f => columnas1835(f, r.at))])} />
      <p className="text-xs text-slate-600">La presenta la empresa que <strong>arrienda</strong> una propiedad para su actividad, o el corredor que la administra o firma el contrato. El dueño no la presenta. El leasing no se informa.</p>
      {error && <p className="text-xs bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-3 py-2">{error}</p>}
      <Estado lista={r.lista} observaciones={r.filas.length ? [...r.observaciones, ...avisoEmpresa(company)] : r.observaciones} at={r.at} dj="1835" />
      <section className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
        <h4 className="text-xs font-semibold text-slate-900">¿Cómo declara la empresa en {anio}?</h4>
        <div className="flex flex-wrap gap-4">
          {([['A', 'Arrendataria: arrienda la propiedad'], ['C', 'Corredora, intermediaria o mandataria']] as const).map(([k, t]) => (
            <label key={k} className="flex items-center gap-2 text-xs cursor-pointer"><input type="radio" name="tipo1835" checked={tipo === k} onChange={() => c.cambiar(p => ({ ...p, tipoDeclarante1835: k }))} />{t}</label>))}
        </div>
        <p className="text-xs text-slate-500">Si tiene las dos calidades, el SII pide declarar como corredora.</p>
        <Guardar c={c} />
      </section>

      {edita
        ? <Formulario key={edita.id} a={edita} otras={(lista || []).filter(x => x.id !== edita.id)} anio={anio} corredor={tipo === 'C'} company={company} vouchers={vouchers} accounts={accounts} onCerrar={() => setEdita(null)} />
        : <button onClick={nueva} disabled={!lista} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"><Plus className="w-3.5 h-3.5" /> Agregar propiedad</button>}

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {lista?.map(a => {
          const p = propiedadDelAnio(a, anio), meses = p.montos.filter(m => m !== null).length;
          return (
            <div key={a.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div><p className="font-semibold text-slate-900">{a.etiqueta || 'Propiedad sin dirección'}</p>
                <p className="text-slate-600">Rol {a.manzana && a.predio ? `${a.manzana}-${a.predio}` : 'pendiente'} · {meses ? `${meses} mes(es) por $${pesos(p.montos.reduce<number>((s, m) => s + (m || 0), 0))} en ${anio}` : `sin arriendo en ${anio}`}</p></div>
              <div className="flex gap-2">
                {borrar === a.id ? <>
                  <button onClick={() => quitar(a.id)} className="px-2 py-1 rounded bg-rose-700 text-white">Eliminar con todos sus años</button>
                  <button onClick={() => setBorrar('')} className="px-2 py-1 rounded border border-slate-300">Cancelar</button>
                </> : <>
                  <button onClick={() => setEdita(a)} className="px-2 py-1 rounded border border-slate-300 flex items-center gap-1"><Pencil className="w-3 h-3" /> Editar</button>
                  <button onClick={() => setBorrar(a.id)} aria-label={`Eliminar ${a.etiqueta}`} className="px-2 py-1 rounded border border-slate-300"><Trash2 className="w-3 h-3" /></button>
                </>}
              </div>
            </div>);
        })}
        {lista && !lista.length && <p className="px-3 py-5 text-center text-xs text-slate-500">Todavía no hay propiedades. Agrega la primera.</p>}
        {!lista && !error && <p className="px-3 py-5 text-center text-xs text-slate-500">Cargando propiedades…</p>}
      </div>

      {r.filas.length > 0 && <>
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600"><tr><TH>C0</TH><TH>C1 Rol</TH><TH>C2 Comuna</TH><TH>C3 Arrendador</TH>{r.tipoDeclarante === 'C' && <TH>C4 Arrendatario</TH>}<TH der>C5 Monto actualizado</TH>{MESES_DJ.map(m => <TH key={m}>{m}</TH>)}<TH>C20</TH><TH>C21 Destino</TH><TH>C22 DFL 2</TH><TH>C23</TH></tr></thead>
            <tbody>{r.filas.map(f => (
              <tr key={f.numero} className="border-t border-slate-100">
                <td className="px-2 py-1">{f.numero}</td><td className="px-2 py-1">{f.manzana ? `${f.manzana}-${f.predio}` : '—'}</td><td className="px-2 py-1">{f.comunaNombre || '—'}</td>
                <td className="px-2 py-1">{f.arrendador ? formatearRut(f.arrendador) : '—'} {f.arrendadorNombre}</td>{r.tipoDeclarante === 'C' && <td className="px-2 py-1">{f.arrendatario ? formatearRut(f.arrendatario) : '—'}</td>}
                {listo ? <Num v={f.monto} /> : <td className="px-2 py-1 text-right">—</td>}
                {f.letras.map((x, i) => <td key={i} className="px-2 py-1 font-semibold">{x}</td>)}
                <td className="px-2 py-1">{f.amoblado || '—'}</td><td className="px-2 py-1">{DESTINOS[f.destino - 1] || '—'}</td><td className="px-2 py-1">{f.dfl2 ? 'X' : ''}</td><td className="px-2 py-1">{f.naturaleza || '—'}</td>
              </tr>))}</tbody>
          </table>
        </div>
        {listo && <Totales titulo="Cuadro resumen final" items={[['C6', 'Casos', r.filas.length], ['C7', 'Total arriendo', r.total]]} />}
      </>}
    </div>
  );
}

function Formulario({ a, otras, anio, corredor, company, vouchers, accounts, onCerrar }: { a: ArriendoGuardado; otras: ArriendoGuardado[]; anio: number; corredor: boolean; company: Company; vouchers: Voucher[]; accounts: ChartOfAccount[]; onCerrar: () => void }) {
  const [f, setF] = useState<ArriendoGuardado>(a);
  const [montos, setMontos] = useState<(number | null)[]>(propiedadDelAnio(a, anio).montos);
  const [mesFirma, setMesFirma] = useState<number | undefined>(propiedadDelAnio(a, anio).mesFirma);
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { const p = propiedadDelAnio(a, anio); setMontos(p.montos); setMesFirma(p.mesFirma); setMsg(''); }, [anio, a]);
  const cuentas = useMemo(() => accounts.filter(x => x.isImputable !== false).sort((x, y) => x.code.localeCompare(y.code)), [accounts]);
  const [cuenta, setCuenta] = useState(() => (accounts.filter(x => x.isImputable !== false && x.type === 'Gasto' && /arriend/i.test(x.name))[0]?.id) || '');
  const set = (x: Partial<ArriendoGuardado>) => setF(p => ({ ...p, ...x }));
  const arr = f.arrendadores.length ? f.arrendadores : [{ rut: '', nombre: '' }];
  const setArr = (i: number, x: { rut?: string; nombre?: string }) => set({ arrendadores: arr.map((y, k) => (k === i ? { ...y, ...x } : y)) });
  const traer = () => {
    const rut = arr[0].rut;
    if (!rut || !cuenta) { setMsg('Ingresa primero el RUT del arrendador y elige la cuenta.'); return; }
    const t = arriendoContabilizado(vouchers, cuenta, rut, anio);
    const partes: string[] = [];
    if (t.comprobantes.length) { setMontos(t.montos); partes.push(`Propuesta desde ${t.comprobantes.length} comprobante(s): N° ${t.comprobantes.slice(0, 15).join(', ')}${t.comprobantes.length > 15 ? '…' : ''}. Revisa cada mes antes de guardar.`); }
    else partes.push(`No hay comprobantes de ${anio} con ese RUT en esa cuenta.`);
    if (t.conVariosRut.length) partes.push(`No se incluyeron, por tener más de un RUT: N° ${t.conVariosRut.join(', ')}.`);
    if (otras.some(o => (o.arrendadores || []).some(x => formatearRut(x.rut) === formatearRut(rut)))) partes.push('Ojo: otra propiedad tiene el mismo arrendador. El monto es de las dos; repártelo.');
    setMsg(partes.join(' '));
  };
  const guardar = async () => {
    setGuardando(true);
    try {
      await guardarArriendo(company.studyId, company.id, { ...f, arrendadores: arr.filter(x => x.rut.trim() || x.nombre?.trim()), anios: { ...f.anios, [String(anio)]: { montos, mesFirma } } });
      onCerrar();
    } catch (e: any) { setMsg('No se pudo guardar: ' + (e?.message || e)); setGuardando(false); }
  };
  const repetir = () => { let u: number | null = null; setMontos(montos.map(m => { if (m !== null) u = m; return m === null ? u : m; })); };
  return (
    <section className="bg-white border border-slate-300 rounded-xl p-3 space-y-3" data-form1835>
      <div className="flex justify-between items-center"><h4 className="text-sm font-semibold text-slate-900">{f.etiqueta || 'Nueva propiedad'}</h4><button onClick={onCerrar} aria-label="Cerrar sin guardar"><X className="w-4 h-4" /></button></div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Et t="Dirección"><input className={campo} value={f.etiqueta} onChange={e => set({ etiqueta: e.target.value })} /></Et>
        <Et t="Rol: manzana"><input className={campo} inputMode="numeric" value={f.manzana ?? ''} onChange={e => set({ manzana: numero(e.target.value) })} /></Et>
        <Et t="Rol: predio"><input className={campo} inputMode="numeric" value={f.predio ?? ''} onChange={e => set({ predio: numero(e.target.value) })} /></Et>
        <Et t="Comuna"><select className={campo} value={f.comuna ?? ''} onChange={e => set({ comuna: numero(e.target.value) })}><option value="">Falta indicar</option>{COMUNAS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Et>
        <Et t="Amoblado"><select className={campo} value={f.amoblado ?? ''} onChange={e => set({ amoblado: numero(e.target.value) as 1 })}><option value="">Falta indicar</option><option value="1">Sin amoblar</option><option value="2">Amoblado o con instalaciones</option></select></Et>
        <Et t="Destino"><select className={campo} value={f.destino ?? ''} onChange={e => set({ destino: numero(e.target.value) as 1 })}><option value="">Falta indicar</option>{DESTINOS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}</select></Et>
        <Et t="Naturaleza"><select className={campo} value={f.naturaleza ?? ''} onChange={e => set({ naturaleza: numero(e.target.value) as 1 })}><option value="">Falta indicar</option><option value="1">Agrícola</option><option value="2">No agrícola</option></select></Et>
        <div className="self-end pb-1.5"><Casilla marcada={f.dfl2} onChange={x => set({ dfl2: x })}>Vivienda acogida al DFL 2</Casilla></div>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-900">Arrendador</p>
        {arr.map((x, i) => (
          <div key={i} className="flex gap-2"><input aria-label={`RUT arrendador ${i + 1}`} placeholder="RUT" className={campo} value={x.rut} onChange={e => setArr(i, { rut: e.target.value })} onBlur={() => x.rut && setArr(i, { rut: formatearRut(x.rut) })} />
            <input aria-label={`Nombre arrendador ${i + 1}`} placeholder="Nombre" className={campo} value={x.nombre || ''} onChange={e => setArr(i, { nombre: e.target.value })} />
            {arr.length > 1 && <button onClick={() => set({ arrendadores: arr.filter((_, k) => k !== i) })} aria-label="Quitar arrendador"><X className="w-4 h-4" /></button>}</div>))}
        <button onClick={() => set({ arrendadores: [...arr, { rut: '', nombre: '' }] })} className="text-xs text-indigo-700 font-semibold">+ Otro arrendador (se informa una línea por cada uno, con el monto completo)</button>
      </div>
      {corredor && <div className="grid sm:grid-cols-3 gap-3">
        <Et t="RUT del arrendatario (extranjero sin RUT: 44.444.446-0)"><input className={campo} value={f.arrendatario || ''} onChange={e => set({ arrendatario: e.target.value })} /></Et>
        <Et t={`Mes en que firmó el contrato en ${anio}`}><select className={campo} value={mesFirma ?? ''} onChange={e => setMesFirma(numero(e.target.value))}><option value="">No firmó este año</option>{MESES_DJ.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Et>
        <div className="self-end pb-1.5"><Casilla marcada={f.administra} onChange={x => set({ administra: x })}>Administra el arriendo</Casilla></div>
      </div>}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-900">Arriendo de cada mes de {anio}, en pesos y sin IVA</p>
        <p className="text-xs text-slate-500">Deja vacío el mes en que no estuvo arrendada. Escribe 0 si estuvo arrendada sin cobro.</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {MESES_DJ.map((m, i) => <Et key={m} t={m}><input aria-label={`Arriendo ${m}`} inputMode="numeric" className={`${campo} text-right tabular-nums`} value={montos[i] === null ? '' : pesos(montos[i]!)} onChange={e => { const n = numero(e.target.value); setMontos(montos.map((x, k) => (k === i ? n ?? null : x))); }} /></Et>)}
        </div>
        <button onClick={repetir} disabled={montos.every(m => m === null)} className="text-xs text-indigo-700 font-semibold disabled:opacity-40">Repetir el monto en los meses vacíos que siguen</button>
        <div className="flex flex-wrap items-end gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">
          <div className="min-w-0 flex-1"><Et t="Traer desde la contabilidad, cuenta de arriendo"><select className={campo} value={cuenta} onChange={e => setCuenta(e.target.value)}><option value="">Elige la cuenta</option>{cuentas.map(x => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Et></div>
          <button onClick={traer} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> Proponer montos</button>
        </div>
      </div>
      {msg && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{msg}</p>}
      <div className="flex gap-2">
        <button onClick={guardar} disabled={guardando} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"><Save className="w-3.5 h-3.5" /> Guardar propiedad</button>
        <button onClick={onCerrar} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs">Cancelar</button>
      </div>
    </section>
  );
}
