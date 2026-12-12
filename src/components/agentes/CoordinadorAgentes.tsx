import React, { useEffect, useMemo, useState } from 'react';
import { collection, collectionGroup, doc, getDoc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { GraduationCap, X } from 'lucide-react';
import { db } from '../../lib/firebase';
import { EQUIPO } from '../../agentes/equipo';
import { agruparPorTema, type PreguntaAgente } from '../../agentes/nucleo/preguntas';
import type { IdAgente } from '../../agentes/nucleo/tipos';

const nombreAgente = (id: IdAgente) => EQUIPO.find(a => a.id === id)?.nombre || id;
const fechaCL = (iso?: string) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';

interface Props { esSuper: boolean; esAdminEstudio: boolean; studyId?: string | null }

/** Agente Coordinador: junta las preguntas que ningún agente supo responder (de todos los estudios, sin datos),
 *  agrupadas por tema. Lo ve el Súper Admin y el administrador del estudio maestro, en cualquier pantalla. */
export default function CoordinadorAgentes({ esSuper, esAdminEstudio, studyId }: Props) {
  const [maestro, setMaestro] = useState<string | null>(null);
  const [preguntas, setPreguntas] = useState<PreguntaAgente[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [respuestas, setRespuestas] = useState<Record<string, string>>({});
  const [estudios, setEstudios] = useState<{ id: string; nombre: string }[]>([]);
  const [verRespondidas, setVerRespondidas] = useState(false);
  const [msg, setMsg] = useState('');

  const habilitado = esSuper || (esAdminEstudio && !!studyId && studyId === maestro);

  useEffect(() => {
    getDoc(doc(db, 'system_config', 'agentes')).then(d => setMaestro(d.exists() ? (d.data() as any).estudioMaestro || null : null)).catch(() => setMaestro(null));
  }, []);

  async function cargar() {
    try {
      const s = await getDocs(collectionGroup(db, 'agentesPreguntas'));
      setPreguntas(s.docs.map(d => ({ ...(d.data() as PreguntaAgente), id: d.id, ruta: d.ref.path })));
    } catch { setPreguntas([]); }
  }
  useEffect(() => {
    if (!habilitado) return;
    cargar();
    const t = setInterval(cargar, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [habilitado]);

  useEffect(() => {
    if (abierto && esSuper && !estudios.length)
      getDocs(collection(db, 'studies')).then(s => setEstudios(s.docs.map(d => ({ id: d.id, nombre: (d.data() as any).name || d.id })))).catch(() => {});
  }, [abierto, esSuper]);

  const pendientes = useMemo(() => agruparPorTema(preguntas.filter(p => p.estado === 'SIN_RESPUESTA')), [preguntas]);
  const respondidas = useMemo(() => preguntas.filter(p => p.estado !== 'SIN_RESPUESTA').sort((a, b) => String(b.respondidaEn || '').localeCompare(String(a.respondidaEn || ''))).slice(0, 30), [preguntas]);

  if (!habilitado) return null;

  async function cerrarTema(tema: string, estado: 'RESPONDIDA' | 'DESCARTADA', paraHabilidad = false) {
    const g = pendientes.find(x => x.tema === tema);
    if (!g) return;
    const texto = (respuestas[tema] || '').trim();
    if (estado === 'RESPONDIDA' && texto.length < 10) { setMsg('Escribe la respuesta antes de enviarla.'); return; }
    try {
      const b = writeBatch(db);
      const ahora = new Date().toISOString();
      for (const p of g.preguntas) b.update(doc(db, p.ruta!), { estado, respondidaEn: ahora, ...(estado === 'RESPONDIDA' ? { respuesta: texto } : { respuesta: 'El equipo revisó la pregunta y por ahora no se agregará como tarea de los agentes.' }), ...(paraHabilidad ? { paraHabilidad: true } : {}) });
      await b.commit();
      setMsg(estado === 'RESPONDIDA' ? `Respuesta enviada a ${g.preguntas.length} pregunta(s).` : 'Tema cerrado.');
      setRespuestas(r => ({ ...r, [tema]: '' }));
      cargar();
    } catch (e: any) { setMsg(/permission/i.test(String(e?.message)) ? 'Faltan publicar las reglas de seguridad nuevas (Panel Súper Admin › Datos › Publicar reglas en Producción).' : `No se pudo guardar: ${e?.message || e}`); }
  }

  async function guardarMaestro(id: string) {
    try { await setDoc(doc(db, 'system_config', 'agentes'), { estudioMaestro: id || null }, { merge: true }); setMaestro(id || null); setMsg('Estudio maestro guardado.'); }
    catch (e: any) { setMsg(`No se pudo guardar: ${e?.message || e}`); }
  }

  const n = pendientes.length;
  return (
    <>
      {(n > 0 || esSuper) && (
        <button type="button" onClick={() => { setAbierto(true); setMsg(''); }}
          className={`fixed z-[60] bottom-4 right-4 px-3 py-2 rounded-full shadow-lg text-xs font-bold flex items-center gap-1.5 ${n > 0 ? 'bg-amber-500 text-white' : 'bg-white text-slate-700 border border-slate-300'}`}
          style={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
          title="Coordinador de agentes: preguntas que el equipo aún no sabe responder">
          <GraduationCap className="w-4 h-4" /> {n > 0 ? `Coordinador: ${n} tema(s) por enseñar` : 'Coordinador'}
        </button>
      )}
      {abierto && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-3" onClick={() => setAbierto(false)}>
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2"><GraduationCap className="w-5 h-5 text-amber-600" /> Agente Coordinador</h2>
                <p className="text-xs text-slate-500">Preguntas que ningún agente supo responder, de todos los estudios, sin datos de las empresas. Agrupadas por tema, de la más pedida a la menos pedida.</p>
              </div>
              <button type="button" onClick={() => setAbierto(false)} className="p-1 rounded hover:bg-slate-100" aria-label="Cerrar"><X className="w-5 h-5" /></button>
            </div>

            {esSuper && (
              <div className="border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                <label className="font-bold text-slate-800 block">Estudio maestro (donde se enseña a los agentes)</label>
                <select value={maestro || ''} onChange={e => guardarMaestro(e.target.value)} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg">
                  <option value="">(Sin estudio maestro: solo lo ve el Súper Admin)</option>
                  {estudios.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
                <p className="text-slate-500">El administrador de ese estudio verá este aviso en cualquier pantalla y podrá responder.</p>
              </div>
            )}

            {msg && <p className="text-xs font-semibold text-indigo-800 bg-indigo-50 rounded-lg px-3 py-2">{msg}</p>}

            {!pendientes.length && <p className="text-sm text-slate-600">No hay temas por enseñar.</p>}
            {pendientes.map(g => (
              <div key={g.tema} className="border border-amber-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">{g.preguntas.length} pregunta(s) · para {nombreAgente(g.agente)}</p>
                  <span className="text-[10px] text-slate-500">desde {fechaCL(g.preguntas.map(p => p.creadoEn).sort()[0])}</span>
                </div>
                <ul className="list-disc pl-4 text-xs text-slate-700">
                  {[...new Set(g.preguntas.map(p => p.texto))].slice(0, 5).map(t => <li key={t}>{t}</li>)}
                </ul>
                {(() => { const prov = g.preguntas.find(p => p.respuestaProvisoria)?.respuestaProvisoria; return prov ? (
                  <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-2 text-xs">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <p className="font-bold text-indigo-800">Respuesta provisoria de la IA (ya la vio quien preguntó)</p>
                      <button type="button" onClick={() => setRespuestas(r => ({ ...r, [g.tema]: prov }))} className="shrink-0 px-2 py-0.5 rounded border border-indigo-300 bg-white font-bold text-indigo-800">Usarla como base</button>
                    </div>
                    <p className="text-slate-700 whitespace-pre-line">{prov}</p>
                  </div>
                ) : null; })()}
                <textarea value={respuestas[g.tema] || ''} onChange={e => setRespuestas(r => ({ ...r, [g.tema]: e.target.value }))} rows={3}
                  placeholder="Respuesta para quienes preguntaron (criterio general, sin datos de ninguna empresa)"
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => cerrarTema(g.tema, 'RESPONDIDA')} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">Responder a {g.preguntas.length === 1 ? 'quien preguntó' : `los ${g.preguntas.length}`}</button>
                  <button type="button" onClick={() => cerrarTema(g.tema, 'RESPONDIDA', true)} className="px-3 py-1.5 rounded-lg border border-indigo-300 text-indigo-800 text-xs font-bold">Responder y marcar para convertir en habilidad</button>
                  <button type="button" onClick={() => cerrarTema(g.tema, 'DESCARTADA')} className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold">Cerrar sin agregar</button>
                </div>
              </div>
            ))}

            <button type="button" onClick={() => setVerRespondidas(v => !v)} className="text-xs font-bold text-indigo-700 underline">{verRespondidas ? 'Ocultar' : 'Ver'} respondidas ({respondidas.length})</button>
            {verRespondidas && respondidas.map(p => (
              <div key={p.ruta} className="border border-slate-200 rounded-lg px-3 py-2 text-xs">
                <p className="text-slate-800">{p.texto}</p>
                <p className="text-[10px] text-slate-500">{fechaCL(p.respondidaEn)} · {p.estado === 'RESPONDIDA' ? 'Respondida' : 'Cerrada'}{p.paraHabilidad ? ' · marcada para habilidad' : ''}</p>
                {p.respuesta && <p className="mt-1 text-slate-600">{p.respuesta}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
