import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import type { Company } from '../types';
import {
  evaluarRegistrosRes19, preguntasDelRegimen, regimenRes19, NOMBRE_REGIMEN_RES19, RESPUESTAS_VACIAS,
  type RespuestasRes19, type EstadoRegistro,
} from '../utils/res19/exigibilidad';

interface Props {
  studyId: string;
  company: Company;
  soloLectura?: boolean;
}

const ESTILO: Record<EstadoRegistro, { texto: string; clase: string }> = {
  EXIGIBLE: { texto: 'Exigible', clase: 'bg-rose-50 text-rose-800 border-rose-200' },
  PROPUESTO: { texto: 'Propuesto', clase: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  LIBERADO: { texto: 'Liberado', clase: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  NO_APLICA: { texto: 'No aplica', clase: 'bg-slate-50 text-slate-600 border-slate-200' },
};

const FORMATO: Record<string, string> = {
  OBLIGATORIO: 'Formato SII obligatorio',
  OPCIONAL: 'Formato SII opcional',
  SIN_FORMATO: 'Sin formato SII',
};

/** Registros tributarios de rentas empresariales (Res. Ex. SII N°19/2021): qué exige el año a esta empresa. */
export const RegistrosRes19View: React.FC<Props> = ({ studyId, company, soloLectura }) => {
  const anioDefecto = new Date().getMonth() >= 9 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const [anio, setAnio] = useState(anioDefecto);
  const [resp, setResp] = useState<RespuestasRes19>(RESPUESTAS_VACIAS);
  const [meta, setMeta] = useState<{ por?: string; en?: string } | null>(null);
  const [aviso, setAviso] = useState('');
  const regimen = regimenRes19(company.regimenTributario);
  const ref = useMemo(() => doc(db, 'studies', studyId, 'companies', company.id, 'res19', `AT${anio + 1}`), [studyId, company.id, anio]);

  useEffect(() => {
    let vivo = true;
    setResp(RESPUESTAS_VACIAS); setMeta(null);
    getDoc(ref).then(s => {
      if (!vivo || !s.exists()) return;
      const d = s.data() as any;
      setResp({ ...RESPUESTAS_VACIAS, ...(d.respuestas || {}) });
      setMeta({ por: d.por, en: d.en });
    }).catch(() => {});
    return () => { vivo = false; };
  }, [ref]);

  const evaluacion = useMemo(() => evaluarRegistrosRes19(regimen, resp), [regimen, resp]);
  const preguntas = preguntasDelRegimen(regimen);
  const exigibles = evaluacion.filter(e => e.estado === 'EXIGIBLE').length;
  const sinResponder = preguntas.filter(p => resp[p.id] === null).length;

  const responder = async (id: keyof RespuestasRes19, valor: boolean) => {
    const nuevas = { ...resp, [id]: valor };
    setResp(nuevas);
    try {
      const m = { por: auth.currentUser?.email || 'desconocido', en: new Date().toISOString() };
      await setDoc(ref, { respuestas: nuevas, regimen, anioComercial: anio, ...m }, { merge: true });
      setMeta(m); setAviso('');
    } catch (e: any) {
      setAviso(`No se pudo guardar la respuesta: ${e?.message || e}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">Registros tributarios de rentas empresariales</h3>
            <p className="text-xs text-slate-600 max-w-3xl">
              Qué registros se le exigen a esta empresa al cierre del año comercial, según su régimen (Res. Ex. SII N°19/2021, modificada por la N°90/2022; Pro Pyme general: Res. N°37/2021).
              Se confeccionan antes de presentar el F22 y llevan nombre, RUT y firma del representante y del contador, con fecha.
            </p>
          </div>
          <label className="text-xs text-slate-600 flex items-center gap-2">
            Año comercial
            <select value={anio} onChange={e => setAnio(Number(e.target.value))} className="border border-slate-300 rounded-lg px-2 py-1 bg-white">
              {[anioDefecto + 1, anioDefecto, anioDefecto - 1, anioDefecto - 2].map(a => <option key={a} value={a}>{a} (AT {a + 1})</option>)}
            </select>
          </label>
        </div>
        <div className="text-xs">
          Régimen: <b>{NOMBRE_REGIMEN_RES19[regimen]}</b>
          {regimen === 'SIN_DEFINIR' && <span className="text-rose-700"> · Define el régimen en los datos de la empresa para saber qué se exige.</span>}
        </div>
        {regimen !== 'SIN_DEFINIR' && regimen !== 'PRESUNTA' && regimen !== '14D8' && (
          <div className={`text-xs p-2 rounded-lg border ${exigibles ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
            {exigibles} registro(s) exigible(s) para el AT {anio + 1}.{sinResponder ? ` Faltan ${sinResponder} pregunta(s) por responder; algunos estados son provisorios.` : ''} Esto avisa; no bloquea el cierre.
          </div>
        )}
      </div>

      {preguntas.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900">Preguntas del año {anio}</h4>
            {meta?.en && <span className="text-[11px] text-slate-500">Respondido por {meta.por} el {new Date(meta.en).toLocaleDateString('es-CL')}</span>}
          </div>
          <ul className="space-y-2.5">
            {preguntas.map(p => (
              <li key={p.id} className="flex flex-wrap items-start gap-2">
                <div className="flex-1 min-w-[14rem]">
                  <div className="text-xs text-slate-800">{p.texto}</div>
                  <div className="text-[11px] text-slate-500">{p.ayuda}</div>
                </div>
                <div className="flex gap-1">
                  {[true, false].map(v => (
                    <button key={String(v)} type="button" disabled={soloLectura} onClick={() => responder(p.id, v)}
                      className={`px-3 py-1 rounded-lg border text-xs font-semibold ${resp[p.id] === v ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'} disabled:opacity-50`}>
                      {v ? 'Sí' : 'No'}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {aviso && <div className="text-xs text-rose-700">{aviso}</div>}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        <h4 className="text-xs font-bold text-slate-900 mb-2">Registros del año {anio}</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-1.5 pr-3">Registro</th><th className="py-1.5 pr-3">Norma</th><th className="py-1.5 pr-3">Estado</th><th className="py-1.5">Por qué</th>
              </tr>
            </thead>
            <tbody>
              {evaluacion.map(e => (
                <tr key={e.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-3 font-semibold text-slate-800">{e.nombre}</td>
                  <td className="py-2 pr-3 text-slate-600 whitespace-nowrap">{e.anexo}<br /><span className="text-[10px] text-slate-400">{FORMATO[e.formato]}</span></td>
                  <td className="py-2 pr-3">
                    <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${ESTILO[e.estado].clase}`}>{ESTILO[e.estado].texto}{e.faltaResponder ? ' *' : ''}</span>
                  </td>
                  <td className="py-2 text-slate-600">{e.motivo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-500 mt-2">* Provisorio: depende de una pregunta sin responder.</p>
      </div>
    </div>
  );
};
