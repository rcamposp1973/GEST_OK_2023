import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, FileText, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import type { ChartOfAccount, Company, Voucher } from '../types';
import { calcular1835, csv1835, columnas1835, COMUNAS, DESTINOS, versionDe } from '../ddjj';
import { abrirArchivo, eliminarArchivo, subirArchivo } from '../utils/archivosEmpresa';
import { getOfficialUF } from '../utils/chileanEconomicIndicators';
import { arriendoContabilizado, arriendoPorContrato, type ContratoArriendo, type ReglaArriendo, eliminarArriendo, escucharArriendos, guardarArriendo, nuevoArriendoId, propiedadDelAnio, type ArriendoGuardado } from '../utils/arriendos';
import { formatearRut } from '../utils/rutFormato';
import { factoresCompletos, MESES_DJ, type Factores } from '../utils/ddjjRenta';
import { avisoEmpresa, Casilla, CsvSii, Encabezado, Estado, Guardar, Num, pesos, planilla, TH, Totales, useConfirmaciones } from './DdjjMotorPaneles';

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
  // Lo que falta configurar y lo que no calza con la contabilidad
  const avisos = useMemo(() => (lista || []).flatMap(x => {
    const q = x.etiqueta || 'Propiedad sin dirección', m = propiedadDelAnio(x, anio).montos, aviso = (codigo: string, t: string) => ({ nivel: 'AVISO' as const, codigo, mensaje: `${q}: ${t}` });
    const vacio = m.every(y => y === null), contratoVigente = !!x.contrato?.inicio && x.contrato.inicio.slice(0, 4) <= String(anio) && (!x.contrato.termino || x.contrato.termino.slice(0, 4) >= String(anio));
    if (vacio && contratoVigente) return [aviso('SIN_MONTOS', `tiene contrato vigente, pero no tiene montos en ${anio}. No se está informando.`)];
    if (!x.contable?.cuentaId) return x.contrato?.monto ? [] : [aviso('CONTABLE', 'indica en qué cuenta se contabiliza o ingresa los datos del contrato.')];
    const t = arriendoContabilizado(vouchers, x.contable, x.arrendadores?.[0]?.rut || '', anio).montos;
    const dif = MESES_DJ.filter((_, i) => (t[i] || 0) !== (m[i] || 0));
    if (vacio && t.some(y => y)) return [aviso('SIN_MONTOS', `la contabilidad tiene arriendos en ${anio}, pero la propiedad no tiene montos. No se está informando.`)];
    return dif.length && m.some(y => y !== null) ? [aviso('DIFERENCIA', `los montos no son iguales a la contabilidad en ${dif.join(', ')}.`)] : [];
  }), [lista, vouchers, anio]);
  const nueva = () => setEdita({ id: nuevoArriendoId(company.studyId, company.id), etiqueta: '', arrendadores: [{ rut: '', nombre: '' }], anios: {} });
  const quitar = async (id: string) => { try { const arch = lista?.find(x => x.id === id)?.contrato?.archivoId; await eliminarArriendo(company.studyId, company.id, id); if (arch) await eliminarArchivo(company.studyId, company.id, arch).catch(() => {}); setBorrar(''); } catch (e: any) { setError('No se pudo eliminar: ' + (e?.message || e)); } };
  return (
    <div className="space-y-3" data-dj="1835">
      <Encabezado titulo="DJ 1835 Bienes raíces arrendados" at={r.at} dj="1835" n={r.filas.length} onPlanilla={() => planilla(`DJ1835_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1835'], ...r.filas.map(f => columnas1835(f, r.at))])} />
      <p className="text-xs text-slate-600">La presenta la empresa que <strong>arrienda</strong> una propiedad para su actividad, o el corredor que la administra o firma el contrato. El dueño no la presenta. El leasing no se informa.</p>
      {error && <p className="text-xs bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-3 py-2">{error}</p>}
      <Estado lista={r.lista} observaciones={r.filas.length ? [...r.observaciones, ...avisos, ...avisoEmpresa(company)] : [...r.observaciones, ...avisos]} at={r.at} dj="1835" />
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
        <CsvSii at={r.at} dj="1835" lista={r.lista} generar={() => csv1835(r)} enPantalla="si declara como arrendataria o corredora" />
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
  const centros = useMemo(() => [...new Set(vouchers.flatMap(v => (v.lines || []).map(l => l.costCenter || '')).filter(Boolean))].sort(), [vouchers]);
  const regla: ReglaArriendo = f.contable || { cuentaId: '', reconoce: 'RUT', desfase: 0 };
  const ctr: ContratoArriendo = f.contrato || {};
  const setRegla = (x: Partial<ReglaArriendo>) => setF(p => ({ ...p, contable: { ...(p.contable || { cuentaId: '', reconoce: 'RUT', desfase: 0 }), ...x } }));
  const setCtr = (x: Partial<ContratoArriendo>) => setF(p => ({ ...p, contrato: { ...p.contrato, ...x } }));
  const set = (x: Partial<ArriendoGuardado>) => setF(p => ({ ...p, ...x }));
  const arr = f.arrendadores.length ? f.arrendadores : [{ rut: '', nombre: '' }];
  const setArr = (i: number, x: { rut?: string; nombre?: string }) => set({ arrendadores: arr.map((y, k) => (k === i ? { ...y, ...x } : y)) });
  const traer = () => {
    const rut = arr[0].rut;
    if (!regla.cuentaId) { setMsg('Elige primero la cuenta donde se contabiliza el arriendo.'); return; }
    if (regla.reconoce === 'RUT' && !rut) { setMsg('Ingresa primero el RUT del arrendador.'); return; }
    if (regla.reconoce === 'CENTRO' && !regla.centro) { setMsg('Elige el centro de costo de esta propiedad.'); return; }
    const t = arriendoContabilizado(vouchers, regla, rut, anio), partes: string[] = [];
    if (t.comprobantes.length) { setMontos(t.montos); partes.push(`Propuesta desde ${t.comprobantes.length} comprobante(s): N° ${t.comprobantes.slice(0, 15).join(', ')}${t.comprobantes.length > 15 ? '…' : ''}. Revisa cada mes antes de guardar.`); }
    else partes.push(`No hay comprobantes de ${anio} que cumplan esa regla.`);
    if (t.conVariosRut.length) partes.push(`No se incluyeron, por tener más de un RUT: N° ${t.conVariosRut.join(', ')}.`);
    const igual = (o: ArriendoGuardado) => o.contable?.cuentaId === regla.cuentaId && o.contable.reconoce === regla.reconoce && (regla.reconoce === 'CUENTA' || (regla.reconoce === 'CENTRO' ? o.contable.centro === regla.centro : (o.arrendadores || []).some(x => formatearRut(x.rut) === formatearRut(rut))));
    if (otras.some(igual)) partes.push('Ojo: otra propiedad usa la misma regla, así que el monto es de las dos. Repártelo o sepáralas por centro de costo.');
    setMsg(partes.join(' '));
  };
  const desdeContrato = () => {
    if (!ctr.inicio || !ctr.monto) { setMsg('Ingresa la fecha de inicio y el arriendo mensual del contrato.'); return; }
    const t = arriendoPorContrato(ctr, anio, getOfficialUF);
    setMontos(t.montos);
    setMsg(`Propuesta según el contrato. Revisa reajustes y meses de gracia.${t.sinUf.length ? ` Sin UF publicada para: ${t.sinUf.map(m => MESES_DJ[m - 1]).join(', ')}; ingrésalos a mano.` : ''}`);
  };
  const subir = async (file?: File) => {
    if (!file) return;
    setGuardando(true); setMsg('Subiendo el contrato…');
    try { const x = await subirArchivo(company.studyId, company.id, file, `arriendo ${f.id}`); setCtr({ archivoId: x.id, archivoNombre: x.nombre }); setMsg('Contrato cargado. Guarda la propiedad para dejarlo asociado.'); }
    catch (e: any) { setMsg(e?.message || String(e)); }
    setGuardando(false);
  };
  const guardar = async () => {
    setGuardando(true);
    try {
      const previo = a.contrato?.archivoId;
      await guardarArriendo(company.studyId, company.id, { ...f, arrendadores: arr.filter(x => x.rut.trim() || x.nombre?.trim()), anios: { ...f.anios, [String(anio)]: { montos, mesFirma } } });
      if (previo && previo !== ctr.archivoId) await eliminarArchivo(company.studyId, company.id, previo).catch(() => {});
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
      </div>
      <div className="grid lg:grid-cols-2 gap-3">
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
          <p className="text-xs font-semibold text-slate-900">¿Dónde y cómo se contabiliza este arriendo?</p>
          <Et t="Cuenta donde queda el gasto"><select className={campo} value={regla.cuentaId} onChange={e => setRegla({ cuentaId: e.target.value })}><option value="">Falta indicar</option>{cuentas.map(x => <option key={x.id} value={x.id}>{x.code} {x.name}{/arriend/i.test(x.name) ? ' (sugerida)' : ''}</option>)}</select></Et>
          <Et t="Cómo se reconoce esta propiedad en la cuenta"><select className={campo} value={regla.reconoce} onChange={e => setRegla({ reconoce: e.target.value as 'RUT' })}><option value="RUT">Por el RUT del arrendador</option><option value="CENTRO">Por centro de costo</option><option value="CUENTA">La cuenta es solo de esta propiedad</option></select></Et>
          {regla.reconoce === 'CENTRO' && <Et t="Centro de costo"><select className={campo} value={regla.centro || ''} onChange={e => setRegla({ centro: e.target.value })}><option value="">Falta indicar</option>{centros.map(x => <option key={x}>{x}</option>)}</select></Et>}
          <Et t="El comprobante corresponde al arriendo de"><select className={campo} value={regla.desfase} onChange={e => setRegla({ desfase: Number(e.target.value) as 0 })}><option value={0}>El mismo mes de su fecha</option><option value={-1}>El mes anterior (se contabiliza después)</option><option value={1}>El mes siguiente (se contabiliza por anticipado)</option></select></Et>
          <button onClick={traer} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> Traer montos de la contabilidad</button>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
          <p className="text-xs font-semibold text-slate-900">Contrato</p>
          <div className="grid grid-cols-2 gap-2">
            <Et t="Inicio"><input type="date" className={campo} value={ctr.inicio || ''} onChange={e => setCtr({ inicio: e.target.value })} /></Et>
            <Et t="Término (vacío si sigue vigente)"><input type="date" className={campo} value={ctr.termino || ''} onChange={e => setCtr({ termino: e.target.value })} /></Et>
            <Et t="Moneda"><select className={campo} value={ctr.moneda || 'CLP'} onChange={e => setCtr({ moneda: e.target.value as 'UF' })}><option value="CLP">Pesos</option><option value="UF">UF</option></select></Et>
            <Et t="Arriendo mensual sin IVA"><input aria-label="Arriendo mensual del contrato" inputMode="decimal" className={`${campo} text-right`} defaultValue={ctr.monto ? String(ctr.monto).replace('.', ',') : ''} onBlur={e => { const n = Number(e.target.value.replace(/\./g, '').replace(',', '.')); setCtr({ monto: n > 0 ? n : undefined }); }} /></Et>
            {ctr.moneda === 'UF' && <Et t="Día de pago (para la UF)"><input inputMode="numeric" className={campo} value={ctr.diaPago ?? ''} onChange={e => setCtr({ diaPago: numero(e.target.value) })} /></Et>}
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <button onClick={desdeContrato} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold">Calcular montos del contrato</button>
            <label className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer">{ctr.archivoId ? 'Cambiar archivo' : 'Subir contrato (PDF o foto)'}<input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={guardando} onChange={e => { subir(e.target.files?.[0]); e.target.value = ''; }} /></label>
            {ctr.archivoId && <button onClick={() => abrirArchivo(company.studyId, company.id, ctr.archivoId!).catch(e => setMsg(e?.message || String(e)))} className="text-xs text-indigo-700 font-semibold flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> {ctr.archivoNombre || 'Ver contrato'}</button>}
          </div>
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
