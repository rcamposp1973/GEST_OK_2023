import React, { useMemo, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { Download, Save, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { db } from '../lib/firebase';
import type { Company, Employee, PayrollSlip, RCVDocument } from '../types';
import { formatearRut } from '../utils/rutFormato';
import { ipcPuntosOficial } from '../utils/ipcOficial';
import { ipcMensualOficial } from '../utils/chileanEconomicIndicators';
import { factoresOficialesSii } from '../utils/factoresActualizacionSii';
import {
  Factores, factoresDesdeIpc, factoresCompletos, calcularDj1887, calcularDj1879, MESES_DJ,
} from '../utils/ddjjRenta';

const pesos = (n: number) => Math.round(n || 0).toLocaleString('es-CL');

function descargar(nombre: string, contenido: string, tipo = 'text/csv;charset=windows-1252') {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Tabla de factores de actualización del año: propuesta con el IPC oficial, editable y guardada por empresa. */
export function useFactores(company: Company, anio: number) {
  // Primero la tabla oficial del SII del año; si aún no se publica, la propuesta con el IPC.
  const oficial = useMemo(() => factoresOficialesSii(anio), [anio]);
  const propuesta = useMemo(() => oficial || factoresDesdeIpc(anio, ipcMensualOficial, ipcPuntosOficial), [anio, oficial]);
  const guardados = company.factoresActualizacion?.[String(anio)];
  const [factores, setFactores] = useState<Factores>(guardados && guardados.length === 12 ? guardados : propuesta);
  const [anioCargado, setAnioCargado] = useState(anio);
  if (anioCargado !== anio) {
    setAnioCargado(anio);
    setFactores(guardados && guardados.length === 12 ? guardados : propuesta);
  }
  return { factores, setFactores, propuesta, guardados: !!guardados, oficial: !!oficial };
}

export function FactoresEditor({ company, anio, factores, setFactores, propuesta, guardados, oficial }: {
  company: Company; anio: number; factores: Factores; setFactores: (f: Factores) => void; propuesta: Factores; guardados: boolean; oficial?: boolean;
}) {
  const [msg, setMsg] = useState('');
  const guardar = async () => {
    try {
      await updateDoc(doc(db, 'studies', company.studyId, 'companies', company.id), { [`factoresActualizacion.${anio}`]: factores });
      setMsg('Factores guardados para esta empresa.');
    } catch (e: any) { setMsg('No se pudo guardar: ' + (e?.message || e)); }
    setTimeout(() => setMsg(''), 4000);
  };
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900">Factores de actualización {anio} (al 30 de noviembre)</h4>
          <p className="text-[11px] text-slate-500">
            {guardados ? 'Usando los factores guardados para esta empresa.' : oficial ? 'Tabla oficial del SII (factores de actualización directos del año).' : 'El SII aún no publica la tabla de este año: propuestos con el IPC oficial. Compáralos cuando se publique.'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button onClick={() => setFactores(propuesta)} className="px-2.5 py-1 rounded-lg border border-slate-300 hover:bg-slate-50">{oficial ? 'Usar tabla del SII' : 'Usar IPC oficial'}</button>
          <button onClick={guardar} disabled={!factoresCompletos(factores)} className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold disabled:opacity-40 flex items-center gap-1"><Save className="w-3.5 h-3.5" /> Guardar</button>
        </div>
      </div>
      <div className="grid grid-cols-6 md:grid-cols-12 gap-1">
        {MESES_DJ.map((m, i) => (
          <label key={m} className="text-[10px] text-slate-500 text-center">
            {m}
            <input
              value={factores[i] ?? ''}
              onChange={e => { const v = e.target.value.replace(',', '.'); const n = [...factores]; n[i] = v === '' ? null : Number(v); setFactores(n); }}
              placeholder="falta"
              className={`w-full mt-0.5 px-1 py-1 text-center text-xs font-mono rounded border ${factores[i] ? 'border-slate-300' : 'border-rose-300 bg-rose-50'}`}
            />
          </label>
        ))}
      </div>
      {!factoresCompletos(factores) && <p className="text-[11px] text-rose-700 font-semibold">Faltan factores: el SII aún no publica la tabla de este año y el IPC no está completo. Se cargan apenas el SII la publique (enero).</p>}
      {msg && <p className="text-[11px] text-emerald-700 font-semibold">{msg}</p>}
    </div>
  );
}

function Avisos({ avisos }: { avisos: string[] }) {
  if (!avisos.length) return null;
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900 space-y-0.5">
      {avisos.map((a, i) => <p key={i} className="flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />{a}</p>)}
    </div>
  );
}

export function Dj1887Panel({ company, anio, slips, employees, factores }: { company: Company; anio: number; slips: PayrollSlip[]; employees: Employee[]; factores: Factores }) {
  const listo = factoresCompletos(factores);
  const r = useMemo(() => calcularDj1887(slips, employees, anio, factores), [slips, employees, anio, factores]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">DJ 1887 · Año tributario {anio + 1} · {r.filas.length} trabajador(es). Montos actualizados al 31 de diciembre de {anio}.</p>
        <button disabled title="Falta confirmar la estructura oficial del SII"
          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 text-slate-500 text-xs font-bold flex items-center gap-1.5 cursor-not-allowed">
          <Download className="w-3.5 h-3.5" /> Archivo para el SII: bloqueado
        </button>
      </div>
      <p className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900">
        <strong>El archivo para el SII está bloqueado.</strong> El formato que se descargaba antes quedó antiguo. Se habilita cuando esté confirmada la estructura oficial del año. Estos montos sirven como borrador: falta marcar el mes de término y revisar finiquitos, rentas exentas y zonas extremas.
      </p>
      <Avisos avisos={r.avisos} />
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-[11px] whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-2 py-1.5 text-left">N°</th><th className="px-2 py-1.5 text-left">RUT</th><th className="px-2 py-1.5 text-left">Nombre</th>
              <th className="px-2 py-1.5 text-right">Renta neta</th><th className="px-2 py-1.5 text-right">IUSC retenido</th><th className="px-2 py-1.5 text-right">Mayor retención</th>
              <th className="px-2 py-1.5 text-right">No gravada</th>
              {MESES_DJ.map(m => <th key={m} className="px-1 py-1.5 text-center">{m}</th>)}
            </tr>
          </thead>
          <tbody>
            {r.filas.map(f => (
              <tr key={f.rut} className="border-t border-slate-100">
                <td className="px-2 py-1">{f.certificado}</td>
                <td className="px-2 py-1 font-mono">{formatearRut(f.rut)}</td>
                <td className="px-2 py-1 truncate max-w-[180px]">{f.nombre}</td>
                <td className="px-2 py-1 text-right tabular-nums">{listo ? pesos(f.rentaNeta) : '—'}</td>
                <td className="px-2 py-1 text-right tabular-nums">{listo ? pesos(f.iusc) : '—'}</td>
                <td className="px-2 py-1 text-right tabular-nums">{listo ? pesos(f.mayorRetencion) : '—'}</td>
                <td className="px-2 py-1 text-right tabular-nums">{listo ? pesos(f.noGravada) : '—'}</td>
                {f.marcas.map((x, i) => <td key={i} className="px-1 py-1 text-center font-bold text-slate-700">{x}</td>)}
              </tr>
            ))}
            {r.filas.length === 0 && <tr><td colSpan={19} className="px-3 py-6 text-center text-slate-400">No hay liquidaciones aprobadas en {anio}.</td></tr>}
          </tbody>
          {r.filas.length > 0 && listo && (
            <tfoot className="bg-slate-50 font-bold">
              <tr>
                <td colSpan={3} className="px-2 py-1.5">Cuadro resumen (actualizado)</td>
                <td className="px-2 py-1.5 text-right">{pesos(r.totales.rentaNeta)}</td>
                <td className="px-2 py-1.5 text-right">{pesos(r.totales.iusc)}</td>
                <td className="px-2 py-1.5 text-right">{pesos(r.totales.mayorRetencion)}</td>
                <td className="px-2 py-1.5 text-right">{pesos(r.totales.noGravada)}</td>
                <td colSpan={12} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {r.filas.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3 text-[11px] grid grid-cols-2 md:grid-cols-3 gap-2">
          <p className="col-span-full font-bold text-slate-800 text-xs">Totales del año sin actualizar (referencia del cuadro del formulario)</p>
          <p>Renta neta: <b>{pesos(r.totales.sinActualizar.rentaNeta)}</b></p>
          <p>IUSC retenido: <b>{pesos(r.totales.sinActualizar.iusc)}</b></p>
          <p>Renta no gravada: <b>{pesos(r.totales.sinActualizar.noGravada)}</b></p>
          <p>Cotizaciones del trabajador: <b>{pesos(r.totales.sinActualizar.cotizacionesTrabajador)}</b></p>
          <p>Aportes del empleador: <b>{pesos(r.totales.sinActualizar.aportesEmpleador)}</b></p>
          <p>Remuneraciones imponibles: <b>{pesos(r.totales.sinActualizar.imponible)}</b></p>
        </div>
      )}
      <p className="text-[10px] text-slate-400">Letra por mes con renta: C jornada completa, P jornada parcial (trabajador no agrícola). Exenta y zonas extremas en cero (el sistema no las registra en la liquidación). Revisa contra las instrucciones del SII del año antes de enviar.</p>
    </div>
  );
}

export function Dj1879Panel({ company, anio, rcv, factores }: { company: Company; anio: number; rcv: RCVDocument[]; factores: Factores }) {
  const listo = factoresCompletos(factores);
  const r = useMemo(() => calcularDj1879(rcv, anio, factores), [rcv, anio, factores]);
  const planilla = () => {
    const cab = ['N° certificado', 'RUT', 'Nombre', 'Boletas', 'Honorarios brutos actualizados', 'Retención actualizada', 'Honorarios sin actualizar', 'Retención sin actualizar', ...MESES_DJ].join(';');
    const filas = r.filas.map(f => [f.certificado, formatearRut(f.rut), `"${f.nombre.replace(/"/g, '')}"`, f.boletas, f.brutoActualizado, f.retencionActualizada, f.brutoSinActualizar, f.retencionSinActualizar, ...f.meses.map(x => (x ? 'X' : ''))].join(';'));
    descargar(`DJ1879_hoja_trabajo_${(company.rut || '').replace(/[^0-9kK]/g, '')}_AT${anio + 1}.csv`, '\ufeff' + [cab, ...filas].join('\r\n'), 'text/csv;charset=utf-8');
  };
  const tot = r.filas.reduce((t, f) => ({ b: t.b + f.brutoActualizado, r: t.r + f.retencionActualizada }), { b: 0, r: 0 });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">DJ 1879 · Año tributario {anio + 1} · {r.filas.length} prestador(es) con retención (boletas recibidas del RCV).</p>
        <button disabled={!listo || r.filas.length === 0} onClick={planilla}
          className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40">
          <FileSpreadsheet className="w-3.5 h-3.5" /> Hoja de trabajo (Excel)
        </button>
      </div>
      <Avisos avisos={r.avisos} />
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-[11px] whitespace-nowrap">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-2 py-1.5 text-left">N°</th><th className="px-2 py-1.5 text-left">RUT</th><th className="px-2 py-1.5 text-left">Nombre</th><th className="px-2 py-1.5 text-right">Boletas</th>
              <th className="px-2 py-1.5 text-right">Honorarios actualizados</th><th className="px-2 py-1.5 text-right">Retención actualizada</th>
              {MESES_DJ.map(m => <th key={m} className="px-1 py-1.5 text-center">{m}</th>)}
            </tr>
          </thead>
          <tbody>
            {r.filas.map(f => (
              <tr key={f.rut} className="border-t border-slate-100">
                <td className="px-2 py-1">{f.certificado}</td>
                <td className="px-2 py-1 font-mono">{formatearRut(f.rut)}</td>
                <td className="px-2 py-1 truncate max-w-[200px]">{f.nombre}</td>
                <td className="px-2 py-1 text-right">{f.boletas}</td>
                <td className="px-2 py-1 text-right tabular-nums">{listo ? pesos(f.brutoActualizado) : '—'}</td>
                <td className="px-2 py-1 text-right tabular-nums">{listo ? pesos(f.retencionActualizada) : '—'}</td>
                {f.meses.map((x, i) => <td key={i} className="px-1 py-1 text-center font-bold">{x ? 'X' : ''}</td>)}
              </tr>
            ))}
            {r.filas.length === 0 && <tr><td colSpan={18} className="px-3 py-6 text-center text-slate-400">No hay boletas de honorarios con retención en el RCV de {anio}.</td></tr>}
          </tbody>
          {r.filas.length > 0 && listo && (
            <tfoot className="bg-slate-50 font-bold"><tr><td colSpan={4} className="px-2 py-1.5">Totales actualizados</td><td className="px-2 py-1.5 text-right">{pesos(tot.b)}</td><td className="px-2 py-1.5 text-right">{pesos(tot.r)}</td><td colSpan={12} /></tr></tfoot>
          )}
        </table>
      </div>
      <p className="text-[10px] text-slate-400">La planilla es una hoja de trabajo con los montos actualizados para traspasar al formulario 1879 del SII (el orden de columnas del importador de la 1879 se debe verificar con el manual del SII del año).</p>
    </div>
  );
}
