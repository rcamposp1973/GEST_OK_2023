import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, CircleHelp, FileSpreadsheet, Lock, Save } from 'lucide-react';
import { db } from '../lib/firebase';
import type { Company, ConfirmacionesDdjj, Employee, PayrollSlip, RCVDocument } from '../types';
import type { TipoDj } from '../ddjj/versiones';
import { calcular1879, calcular1887, columnas1879, columnas1887, faltaDelDeclarante, csvHabilitado, motivoSinArchivo, versionDe, type Observacion } from '../ddjj';
import { declaranteDe, pagosParaDj, terminosDelAnio, trabajadoresParaDj } from '../utils/ddjjAdaptador';
import { escucharFiniquitos, type FiniquitoGuardado } from '../utils/finiquitosGuardados';
import { formatearRut } from '../utils/rutFormato';
import { factoresCompletos, MESES_DJ, type Factores } from '../utils/ddjjRenta';

export const pesos = (n: number) => Math.round(n || 0).toLocaleString('es-CL');
const fecha = (f: string) => f.split('-').reverse().join('/');
type Cambiar = (f: (c: ConfirmacionesDdjj) => ConfirmacionesDdjj) => void;

/** Un año nuevo parte con la configuración del anterior (cuentas, socios), nunca con sus respuestas ni montos. */
const configuracionHeredada = (a?: ConfirmacionesDdjj): ConfirmacionesDdjj => (a ? { cuentasRetiros: a.cuentasRetiros, cuentasRechazados: a.cuentasRechazados, cuentasExterior: a.cuentasExterior, beneficiarios1946: a.beneficiarios1946, pagadorNatural: a.pagadorNatural, clasif1847: a.clasif1847, ajustes1926: a.ajustes1926, ante1847: a.ante1847 ? { actividad: a.ante1847.actividad, entidad: a.ante1847.entidad, anioIfrs: a.ante1847.anioIfrs } : undefined, cuentasSinBeneficiario: a.cuentasSinBeneficiario, porAcciones: a.porAcciones, rutElaborador: a.rutElaborador, tipoDeclarante1835: a.tipoDeclarante1835, propietarios: a.propietarios?.map(({ acciones: _, ...p }) => p) } : {});

/** Respuestas del contador de un año: se editan en pantalla y se guardan con el botón. */
export function useConfirmaciones(company: Company, anio: number) {
  const [conf, setConf] = useState<ConfirmacionesDdjj>({});
  const [sucio, setSucio] = useState(false);
  const [cargado, setCargado] = useState(false);
  const [msg, setMsg] = useState('');
  // Se leen de la base cada vez: la empresa en memoria puede no traer lo último guardado
  useEffect(() => {
    let vigente = true;
    setConf({}); setSucio(false); setCargado(false); setMsg('');
    getDoc(doc(db, 'studies', company.studyId, 'companies', company.id))
      .then(s => { if (vigente) { const t = (s.data() as Company | undefined)?.ddjjConfirmaciones || {}; setConf(t[String(anio)] || configuracionHeredada(t[String(anio - 1)])); setCargado(true); } })
      .catch(() => { if (vigente) setMsg('No se pudieron leer las respuestas guardadas. Vuelve a abrir esta pestaña.'); });
    return () => { vigente = false; };
  }, [company.studyId, company.id, anio]);
  const cambiar: Cambiar = f => { if (!cargado) return; setConf(f); setSucio(true); setMsg(''); };
  const guardar = async () => {
    try {
      await updateDoc(doc(db, 'studies', company.studyId, 'companies', company.id), { [`ddjjConfirmaciones.${anio}`]: JSON.parse(JSON.stringify(conf)) });
      setSucio(false); setMsg('Respuestas guardadas.');
    } catch (e: any) { setMsg('No se pudo guardar: ' + (e?.message || e)); }
  };
  return { conf, cambiar, guardar, sucio, msg };
}

/** Datos de la empresa que pide el archivo: no afectan los montos, por eso son aviso. */
export const avisoEmpresa = (c: Company): Observacion[] => {
  const f = faltaDelDeclarante(declaranteDe(c));
  return f.length ? [{ nivel: 'AVISO', codigo: 'DECLARANTE', mensaje: `Completa en la ficha de la empresa: ${f.join(', ')}. Los pide el archivo del SII.` }] : [];
};

export const Casilla = ({ marcada, onChange, children }: { marcada?: boolean; onChange: (x: boolean) => void; children: React.ReactNode }) => (
  <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
    <input type="checkbox" checked={!!marcada} onChange={e => onChange(e.target.checked)} className="mt-0.5" /><span>{children}</span>
  </label>
);

export function Estado({ lista, observaciones, at, dj }: { lista: boolean; observaciones: Observacion[]; at: number; dj: TipoDj }) {
  const grupos: [Observacion['nivel'], string, string, React.ReactNode][] = [
    ['ERROR', 'Errores', 'bg-rose-50 border-rose-200 text-rose-900', <AlertTriangle className="w-4 h-4" />],
    ['PENDIENTE', 'Falta confirmar', 'bg-amber-50 border-amber-200 text-amber-900', <CircleHelp className="w-4 h-4" />],
    ['AVISO', 'Para revisar', 'bg-slate-50 border-slate-200 text-slate-700', <CircleHelp className="w-4 h-4" />],
  ];
  return (
    <div className="space-y-2">
      {lista && <p className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Borrador completo: sin errores ni datos pendientes.</p>}
      {grupos.map(([nivel, titulo, clase, icono]) => {
        const xs = observaciones.filter(o => o.nivel === nivel);
        return xs.length ? (
          <details key={nivel} open={nivel !== 'AVISO' || xs.length <= 5} className={`border rounded-xl px-3 py-2 text-xs ${clase}`}>
            <summary className="font-semibold cursor-pointer"><span className="inline-flex items-center gap-1.5 align-middle">{icono} {titulo} ({xs.length})</span></summary>
            <ul className="mt-1 space-y-0.5 list-disc pl-5">{xs.map((o, i) => <li key={i}>{o.mensaje}</li>)}</ul>
          </details>
        ) : null;
      })}
      {motivoSinArchivo(at, dj) && !csvHabilitado(at, dj) && <p className="text-xs text-slate-600 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> {motivoSinArchivo(at, dj)}</p>}
    </div>
  );
}

export const Guardar = ({ c }: { c: ReturnType<typeof useConfirmaciones> }) => (
  <div className="flex items-center gap-2">
    <button onClick={c.guardar} disabled={!c.sucio} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"><Save className="w-3.5 h-3.5" /> Guardar respuestas</button>
    {c.msg && <span className="text-xs text-slate-700">{c.msg}</span>}
    {c.sucio && !c.msg && <span className="text-xs text-amber-800">Hay respuestas sin guardar.</span>}
  </div>
);

export function planilla(nombre: string, filas: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob(['\ufeff' + filas.map(f => f.map(x => (typeof x === 'number' ? x : `"${String(x).replace(/"/g, '""')}"`)).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
/** Descarga el CSV del Importador de Datos tal como lo pide el SII: sin encabezado ni marca de codificación. */
const descargarCsv = (f: { nombre: string; contenido: string }) => {
  const url = URL.createObjectURL(new Blob([f.contenido], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = f.nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
export const CsvSii = ({ at, dj, lista, generar, enPantalla }: { at: number; dj: TipoDj; lista: boolean; generar?: () => { nombre: string; contenido: string }; enPantalla?: string }) => {
  const [msg, setMsg] = useState('');
  if (!csvHabilitado(at, dj) || !generar) return <p className="text-xs text-slate-600">El CSV para el Importador de Datos del SII se habilitará cuando el SII publique el formato {at} de esta declaración. Mientras tanto, los datos se pueden copiar en el formulario en pantalla de sii.cl.</p>;
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-3 space-y-2 text-xs text-slate-700">
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={!lista} onClick={() => { try { descargarCsv(generar()); setMsg('Archivo descargado. No lo abras con Excel antes de subirlo, porque puede cambiar los datos.'); } catch (e: any) { setMsg(e?.message || String(e)); } }}
          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold disabled:opacity-40">Descargar CSV para el SII</button>
        <span>{lista ? 'No requiere certificación. Tú lo subes y confirmas en sii.cl.' : 'Se habilita cuando no queden errores ni datos pendientes.'}</span>
      </div>
      {msg && <p className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{msg}</p>}
      <details><summary className="cursor-pointer font-semibold text-slate-900">Cómo subirlo</summary>
        <ol className="list-decimal ml-5 mt-1 space-y-1">
          <li>En sii.cl entra a Servicios online, Declaraciones juradas, Declaraciones juradas de Renta, "Enviar o corregir por Importador de datos".</li>
          <li>Ingresa con el RUT y la clave de la empresa, elige el año tributario {at} y el formulario {dj}.</li>
          <li>Carga el archivo y completa en pantalla los datos de la empresa{enPantalla ? ` y ${enPantalla}` : ''}.</li>
          <li>Compara los totales del SII con los de esta pantalla. Si no son iguales, no envíes.</li>
        </ol>
        <p className="mt-1">El formato es el del manual vigente del SII y coincide con las columnas {at}. El SII aún no publica el manual {at}: si rechaza el archivo, no lo corrijas a mano y avísanos.</p>
      </details>
    </section>
  );
};
export const Encabezado = ({ titulo, at, dj, n, onPlanilla }: { titulo: string; at: number; dj: TipoDj; n: number; onPlanilla: () => void }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <p className="text-xs text-slate-600">{titulo} · Año tributario {at} · {n} informado(s) · Vence el {fecha(versionDe(at).vencimientos[dj])}</p>
    <button disabled={!n} onClick={onPlanilla} title="Borrador con los códigos del formulario. No es el archivo para subir al SII."
      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"><FileSpreadsheet className="w-3.5 h-3.5" /> Planilla de revisión</button>
  </div>
);
export const Totales = ({ titulo, items }: { titulo: string; items: [string, string, number][] }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-3">
    <p className="font-semibold text-slate-900 text-xs mb-2">{titulo}</p>
    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1 text-xs">
      {items.map(([c, t, v]) => <div key={`${c}${t}`} className="flex justify-between gap-2"><dt className="text-slate-600">{c} {t}</dt><dd className="font-semibold tabular-nums">{pesos(v)}</dd></div>)}
    </dl>
  </div>
);
export const TH = ({ children, der }: { children?: React.ReactNode; der?: boolean }) => <th className={`px-2 py-1.5 ${der ? 'text-right' : 'text-left'}`}>{children}</th>;
export const Num = ({ v }: { v: number }) => <td className="px-2 py-1 text-right tabular-nums">{pesos(v)}</td>;

interface Comun { company: Company; anio: number; factores: Factores; factoresConfirmados: boolean }

export function Dj1887Motor({ company, anio, factores, factoresConfirmados, slips, employees }: Comun & { slips: PayrollSlip[]; employees: Employee[] }) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const [finiquitos, setFiniquitos] = useState<FiniquitoGuardado[]>([]);
  useEffect(() => escucharFiniquitos(company.studyId, company.id, setFiniquitos), [company.studyId, company.id]);
  const terminos = useMemo(() => terminosDelAnio(employees, finiquitos, anio, conf), [employees, finiquitos, anio, conf]);
  const { r, borradores } = useMemo(() => {
    const e = trabajadoresParaDj(slips, employees, terminos, anio, conf);
    return { borradores: e.borradores, r: calcular1887(e.trabajadores, anio, factores, { accesorias: conf.sinAccesorias ? false : undefined, agricolas: conf.sinAgricolas ? false : undefined, factoresConfirmados }) };
  }, [slips, employees, terminos, anio, conf, factores, factoresConfirmados]);
  const obs: Observacion[] = borradores ? [{ nivel: 'PENDIENTE', codigo: 'BORRADORES', mensaje: `${borradores} liquidación(es) están en borrador y no se incluyen. Apruébalas o elimínalas.` }, ...r.observaciones] : r.observaciones;
  const todas = r.filas.length ? [...obs, ...avisoEmpresa(company)] : obs;
  const t = r.totalActualizado, s = r.totalSinActualizar, listo = factoresCompletos(factores);
  const responder = (k: string, x: { finiquitado?: boolean; noGravada?: number; renta?: number }) => cambiar(p => ({ ...p, terminos: { ...p.terminos, [k]: { ...p.terminos?.[k], ...x } } }));
  const monto = (x: string) => (x.replace(/\D/g, '') === '' ? undefined : Number(x.replace(/\D/g, '')));
  return (
    <div className="space-y-3" data-dj="1887">
      <Encabezado titulo="DJ 1887" at={r.at} dj="1887" n={r.filas.length} onPlanilla={() => planilla(`DJ1887_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1887'], ...r.filas.map(f => columnas1887(f, r.at))])} />
      <CsvSii at={r.at} dj="1887" lista={r.lista} />
      <Estado lista={r.lista && !borradores} observaciones={todas} at={r.at} dj="1887" />
      {r.filas.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
          <h4 className="text-xs font-semibold text-slate-900">Confirma estos datos</h4>
          <div className="grid md:grid-cols-2 gap-2">
            <Casilla marcada={conf.sinExentas} onChange={x => cambiar(p => ({ ...p, sinExentas: x }))}>No hubo rentas exentas del impuesto único.</Casilla>
            <Casilla marcada={conf.sinZonaExtrema} onChange={x => cambiar(p => ({ ...p, sinZonaExtrema: x }))}>No hubo rebaja por zonas extremas (D.L. 889).</Casilla>
            <Casilla marcada={conf.sinAgricolas} onChange={x => cambiar(p => ({ ...p, sinAgricolas: x }))}>No hay trabajadores agrícolas.</Casilla>
            <Casilla marcada={conf.sinAccesorias} onChange={x => cambiar(p => ({ ...p, sinAccesorias: x }))}>No se pagaron entre enero y abril de {anio + 1} rentas accesorias de {anio}.</Casilla>
          </div>
          {terminos.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead className="text-slate-600"><tr><TH>Término</TH><TH>Trabajador</TH><TH>¿Finiquito firmado y pagado?</TH><TH>No gravado (C8)</TH><TH>Renta afecta (C3)</TH><TH /></tr></thead>
                <tbody>{terminos.map(x => {
                  const fin = x.respuesta?.finiquitado ?? x.finiquitado;
                  const campo = (k: 'noGravada' | 'renta', et: string) => <input aria-label={`${et} de ${x.nombre}`} inputMode="numeric" disabled={!fin} value={x.respuesta?.[k] === undefined ? '' : pesos(x.respuesta[k]!)} onChange={e => responder(x.clave, { [k]: monto(e.target.value) })} placeholder="falta" className="w-28 px-2 py-1 border border-slate-300 rounded text-right tabular-nums disabled:bg-slate-100" />;
                  return (
                    <tr key={x.clave} className="border-t border-slate-100">
                      <td className="px-2 py-1">{fecha(x.fecha)}</td><td className="px-2 py-1">{x.nombre}</td>
                      <td className="px-2 py-1"><select aria-label={`Finiquito de ${x.nombre}`} value={fin === undefined ? '' : fin ? 'SI' : 'NO'} onChange={e => responder(x.clave, { finiquitado: e.target.value === '' ? undefined : e.target.value === 'SI' })} className="px-2 py-1 border border-slate-300 rounded bg-white"><option value="">Falta indicar</option><option value="SI">Sí</option><option value="NO">No</option></select></td>
                      <td className="px-2 py-1">{campo('noGravada', 'No gravado')}</td><td className="px-2 py-1">{campo('renta', 'Renta afecta')}</td>
                      <td className="px-2 py-1">{fin && x.propuesto !== undefined && (x.respuesta?.noGravada === undefined || x.respuesta?.renta === undefined) && <button onClick={() => responder(x.clave, { noGravada: x.propuesto, renta: 0 })} className="px-2 py-1 border border-slate-300 rounded hover:bg-slate-50">Usar {pesos(x.propuesto)} del finiquito, todo no gravado</button>}</td>
                    </tr>);
                })}</tbody>
              </table>
              <p className="text-xs text-slate-500 mt-1">No incluyas aquí la última liquidación de sueldo: ya está considerada. Es renta afecta la parte de la indemnización que supere el tope legal.</p>
            </div>
          )}
          <Guardar c={c} />
        </section>
      )}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600"><tr>
            <TH>N°</TH><TH>RUT</TH><TH>Nombre</TH><TH der>C3 Renta neta</TH><TH der>C4 Impuesto único</TH><TH der>C5 Mayor ret.</TH><TH der>C8 No gravada</TH><TH der>C33 Exenta</TH><TH der>C9 Zona ext.</TH>
            {MESES_DJ.map(m => <TH key={m}>{m}</TH>)}{MESES_DJ.map(m => <TH key={m} der>{m} $</TH>)}
          </tr></thead>
          <tbody>
            {r.filas.map(f => (
              <tr key={f.rut} className="border-t border-slate-100">
                <td className="px-2 py-1">{f.certificado}</td><td className="px-2 py-1 tabular-nums">{formatearRut(f.rut)}</td><td className="px-2 py-1 truncate max-w-[180px]">{f.nombre}</td>
                {[f.actualizado.rentaNeta, f.actualizado.impuestoUnico, f.actualizado.mayorRetencion, f.actualizado.noGravada, f.actualizado.exenta, f.actualizado.zonaExtrema].map((v, i) => listo ? <Num key={i} v={v} /> : <td key={i} className="px-2 py-1 text-right">—</td>)}
                {f.letras.map((x, i) => <td key={i} className={`px-2 py-1 font-semibold ${x === 'F' ? 'text-rose-700' : ''}`}>{x}</td>)}
                {f.ingresoMensual.map((x, i) => <Num key={i} v={x} />)}
              </tr>))}
            {!r.filas.length && <tr><td colSpan={33} className="px-3 py-6 text-center text-slate-500">No hay liquidaciones aprobadas en {anio}.</td></tr>}
          </tbody>
        </table>
      </div>
      {r.filas.length > 0 && <>
        {listo && <Totales titulo="Cuadro resumen final (actualizado)" items={[['C13', 'Renta neta', t.rentaNeta], ['C14', 'Impuesto único', t.impuestoUnico], ['C15', 'Mayor retención', t.mayorRetencion], ['C16', 'No gravada', t.noGravada], ['C35', 'Exenta', t.exenta], ['C17', 'Zonas extremas', t.zonaExtrema], ['C18', 'Casos', r.filas.length]]} />}
        <Totales titulo="Montos anuales sin actualizar" items={[['C6', 'Renta neta', s.rentaNeta], ['C7', 'Impuesto único del año', s.impuestoUnico], ['C10', 'No gravada', s.noGravada], ['C34', 'Exenta', s.exenta], ['C11', 'Zonas extremas', s.zonaExtrema], ['C36', 'Leyes sociales', r.leyesSociales], ...(listo ? [['C12', 'Imponible actualizada', r.imponibleActualizada] as [string, string, number]] : [])]} />
      </>}
    </div>
  );
}

export function Dj1879Motor({ company, anio, factores, factoresConfirmados, rcv }: Comun & { rcv: RCVDocument[] }) {
  const c = useConfirmaciones(company, anio);
  const { conf, cambiar } = c;
  const r = useMemo(() => calcular1879(pagosParaDj(rcv, anio, conf), anio, factores, { islaPascua: conf.sinIslaPascua ? false : undefined, factoresConfirmados, rutDeclarante: company.rut }), [rcv, anio, conf, factores, factoresConfirmados, company.rut]);
  const t = r.totalActualizado, listo = factoresCompletos(factores);
  const tipo = (rut: string, x: string) => cambiar(p => { const m = { ...p.tipoHonorario }; if (x) m[rut] = x as 'DIRECTOR_10'; else delete m[rut]; return { ...p, tipoHonorario: m }; });
  return (
    <div className="space-y-3" data-dj="1879">
      <Encabezado titulo="DJ 1879" at={r.at} dj="1879" n={r.filas.length} onPlanilla={() => planilla(`DJ1879_revision_AT${r.at}.csv`, [versionDe(r.at).columnas['1879'], ...r.filas.map(f => columnas1879(f, r.at))])} />
      <CsvSii at={r.at} dj="1879" lista={r.lista} />
      <Estado lista={r.lista} observaciones={r.filas.length ? [...r.observaciones, ...avisoEmpresa(company)] : r.observaciones} at={r.at} dj="1879" />
      {r.filas.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <h4 className="text-xs font-semibold text-slate-900">Confirma estos datos</h4>
          <Casilla marcada={conf.restoHonorarios} onChange={x => cambiar(p => ({ ...p, restoHonorarios: x }))}>Todos son honorarios, salvo los que marque como directores en la tabla.</Casilla>
          <Casilla marcada={conf.sinIslaPascua} onChange={x => cambiar(p => ({ ...p, sinIslaPascua: x }))}>No hubo pagos por servicios prestados en Isla de Pascua.</Casilla>
          <Guardar c={c} />
        </section>
      )}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600"><tr><TH>N°</TH><TH>RUT</TH><TH>Nombre</TH><TH>Tipo</TH><TH der>Boletas</TH><TH der>C3 Honorarios</TH><TH der>C4 Directores 10%</TH><TH der>C5 Directores 35%</TH>{MESES_DJ.map(m => <TH key={m}>{m}</TH>)}</tr></thead>
          <tbody>
            {r.filas.map(f => (
              <tr key={f.rut} className="border-t border-slate-100">
                <td className="px-2 py-1">{f.certificado}</td><td className="px-2 py-1 tabular-nums">{formatearRut(f.rut)}</td><td className="px-2 py-1 truncate max-w-[200px]">{f.nombre}</td>
                <td className="px-2 py-1"><select aria-label={`Tipo de ${f.nombre}`} value={conf.tipoHonorario?.[f.rut] || ''} onChange={e => tipo(f.rut, e.target.value)} className="px-1 py-0.5 border border-slate-300 rounded bg-white"><option value="">Honorario</option><option value="DIRECTOR_10">Director 10%</option><option value="DIRECTOR_35">Director 35%</option></select></td>
                <td className="px-2 py-1 text-right">{f.documentos}</td>
                {[f.actualizado.honorarios, f.actualizado.directores10, f.actualizado.directores35].map((v, i) => listo ? <Num key={i} v={v} /> : <td key={i} className="px-2 py-1 text-right">—</td>)}
                {f.meses.map((x, i) => <td key={i} className="px-2 py-1 font-semibold">{x ? 'X' : ''}</td>)}
              </tr>))}
            {!r.filas.length && <tr><td colSpan={20} className="px-3 py-6 text-center text-slate-500">No hay boletas de honorarios con retención en el RCV de {anio}.</td></tr>}
          </tbody>
        </table>
      </div>
      {r.filas.length > 0 && listo && <Totales titulo="Cuadro resumen final" items={[['C7', 'Honorarios', t.honorarios], ['C8', 'Directores 10%', t.directores10], ['C9', 'Directores 35%', t.directores35], ['C27', 'Isla de Pascua', t.islaPascua], ['C10', 'Casos', r.filas.length], ['C28', 'Honorarios sin actualizar', r.honorariosSinActualizar]]} />}
    </div>
  );
}
