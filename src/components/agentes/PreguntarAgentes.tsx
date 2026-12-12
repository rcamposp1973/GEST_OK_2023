import React, { useEffect, useState } from 'react';
import { addDoc, collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { MessageSquare, Send } from 'lucide-react';
import { auth, db } from '../../lib/firebase';
import { HABILIDADES, EQUIPO } from '../../agentes/equipo';
import { agenteSugerido, buscarHabilidades, limpiarPregunta, temaDePregunta, type PreguntaAgente } from '../../agentes/nucleo/preguntas';
import type { IdAgente } from '../../agentes/nucleo/tipos';
import { buscarModulos, type ModuloGestOk } from '../../agentes/nucleo/modulosGestOk';

const nombreAgente = (id: IdAgente) => EQUIPO.find(a => a.id === id)?.nombre || id;
const fechaCL = (iso?: string) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';

interface Props { studyId: string; usuario: string; onElegirAgente: (id: IdAgente) => void; onAbrirModulo?: (m: string) => void }

/** Caja para escribirle al equipo de agentes. Sin IA: responde con las habilidades que ya tiene;
 *  si no sabe, registra la pregunta sin datos para que el Coordinador la enseñe. */
export default function PreguntarAgentes({ studyId, usuario, onElegirAgente, onAbrirModulo }: Props) {
  const [texto, setTexto] = useState('');
  const [respuesta, setRespuesta] = useState<null | { tipo: 'SABE' | 'NO_SABE'; coincidencias?: ReturnType<typeof buscarHabilidades>; modulos?: ModuloGestOk[]; limpio?: string; provisoria?: string; motivoSinIA?: string }>(null);
  const [mias, setMias] = useState<PreguntaAgente[]>([]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function cargar() {
    try {
      const s = await getDocs(query(collection(db, 'studies', studyId, 'agentesPreguntas'), orderBy('creadoEn', 'desc'), limit(20)));
      setMias(s.docs.map(d => ({ ...(d.data() as PreguntaAgente), id: d.id })));
    } catch { /* sin reglas publicadas aún: la lista queda vacía */ }
  }
  useEffect(() => { if (studyId) cargar(); }, [studyId]);

  async function registrar(t: string) {
    const limpio = limpiarPregunta(t);
    setGuardando(true); setError('');
    try {
      const agente = agenteSugerido(limpio, HABILIDADES);
      // Respuesta provisoria con IA (solo en el estudio maestro; si no corresponde o falla, se registra igual)
      let provisoria = '', modelo = '', motivoSinIA = '';
      try {
        const token = await auth.currentUser?.getIdToken();
        const r = await fetch('/api/ia/pregunta', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` }, body: JSON.stringify({ texto: limpio, agente }) });
        const j: any = await r.json().catch(() => ({}));
        if (j?.respuesta) { provisoria = String(j.respuesta); modelo = String(j.modelo || ''); } else motivoSinIA = j?.motivo || '';
      } catch { motivoSinIA = 'No se pudo consultar la IA.'; }
      const p: PreguntaAgente = { texto: limpio, tema: temaDePregunta(limpio), agente, estado: 'SIN_RESPUESTA', creadoEn: new Date().toISOString(), creadoPor: usuario, ...(provisoria ? { respuestaProvisoria: provisoria, modeloIA: modelo } : {}) };
      await addDoc(collection(db, 'studies', studyId, 'agentesPreguntas'), p);
      setRespuesta({ tipo: 'NO_SABE', limpio, provisoria, motivoSinIA });
      setTexto('');
      cargar();
    } catch (e: any) {
      setError(/permission/i.test(String(e?.message)) ? 'No se pudo registrar la pregunta: faltan publicar las reglas de seguridad nuevas (Panel Súper Admin › Datos › Publicar reglas en Producción).' : `No se pudo registrar: ${e?.message || e}`);
    } finally { setGuardando(false); }
  }

  function preguntar() {
    const t = texto.trim();
    if (t.length < 8) { setError('Escribe la pregunta con un poco más de detalle.'); return; }
    setError('');
    const c = buscarHabilidades(t, HABILIDADES);
    const m = buscarModulos(t);
    if (c.length || m.length) setRespuesta({ tipo: 'SABE', coincidencias: c, modulos: m });
    else registrar(t);
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-indigo-600" />
        <h3 className="text-sm font-bold text-slate-900">Pregúntale al equipo</h3>
      </div>
      <p className="text-[11px] text-slate-500">Escribe qué quieres que revisen. No pongas nombres, RUT ni montos: si el equipo aún no lo sabe, la pregunta se comparte para que aprenda, y los datos se quitan.</p>
      <div className="flex gap-2">
        <input value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') preguntar(); }}
          placeholder="Ej.: ¿revisan que la retención de honorarios esté bien calculada?"
          className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none" />
        <button type="button" onClick={preguntar} disabled={guardando} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm font-bold flex items-center gap-1 disabled:opacity-50">
          <Send className="w-4 h-4" /> Preguntar
        </button>
      </div>
      {error && <p className="text-xs text-rose-700">{error}</p>}

      {respuesta?.tipo === 'SABE' && (
        <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-3 space-y-2 text-xs">
          {!!respuesta.modulos?.length && <p className="font-bold text-emerald-900">Eso lo encuentras en:</p>}
          {respuesta.modulos?.map(m => (
            <div key={m.id} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{m.nombre}</p>
                <p className="text-slate-600">{m.para}</p>
              </div>
              {onAbrirModulo && <button type="button" onClick={() => onAbrirModulo(m.id)} className="shrink-0 px-2 py-1 rounded-lg border border-emerald-300 bg-white font-bold text-emerald-800">Abrir</button>}
            </div>
          ))}
          {!!respuesta.coincidencias?.length && <p className="font-bold text-emerald-900">{respuesta.modulos?.length ? 'Y lo revisa el equipo:' : 'Esto ya lo revisamos:'}</p>}
          {respuesta.coincidencias!.map(({ habilidad: h }) => (
            <div key={h.id} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{h.nombre} <span className="font-normal text-slate-500">({nombreAgente(h.agente)})</span></p>
                <p className="text-slate-600">{h.descripcion}</p>
              </div>
              <button type="button" onClick={() => onElegirAgente(h.agente)} className="shrink-0 px-2 py-1 rounded-lg border border-emerald-300 bg-white font-bold text-emerald-800">Ir al agente</button>
            </div>
          ))}
          <button type="button" onClick={() => registrar(texto)} className="text-[11px] font-bold text-indigo-700 underline">No era esto: registrar mi pregunta para que el equipo la aprenda</button>
        </div>
      )}
      {respuesta?.tipo === 'NO_SABE' && (
        <div className="border border-amber-200 bg-amber-50 rounded-xl p-3 text-xs space-y-1">
          <p className="font-bold text-amber-900">Aún no sé revisar esto.</p>
          {respuesta.provisoria && (
            <div className="bg-white border border-indigo-200 rounded-lg p-2 my-1">
              <p className="text-[10px] font-bold text-indigo-700 mb-1">Respuesta provisoria (IA, aún no validada por Gest_OK)</p>
              <p className="text-slate-800 whitespace-pre-line">{respuesta.provisoria}</p>
            </div>
          )}
          <p className="text-amber-900">Registré la pregunta, sin datos de tu empresa, para que el equipo la aprenda.{respuesta.provisoria ? ' Cuando se valide, la respuesta definitiva aparecerá aquí abajo.' : ' La respuesta aparecerá aquí abajo.'}</p>
          <p className="text-slate-600">Se registró así: “{respuesta.limpio}”</p>
        </div>
      )}

      {mias.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold text-slate-700">Preguntas del estudio</p>
          {mias.map(p => (
            <div key={p.id} className="border border-slate-200 rounded-lg px-3 py-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <p className="text-slate-800 min-w-0">{p.texto}</p>
                <span className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded ${p.estado === 'RESPONDIDA' ? 'bg-emerald-100 text-emerald-800' : p.estado === 'DESCARTADA' ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'}`}>
                  {p.estado === 'RESPONDIDA' ? 'Respondida' : p.estado === 'DESCARTADA' ? 'Cerrada' : 'Por aprender'}
                </span>
              </div>
              <p className="text-[10px] text-slate-500">{fechaCL(p.creadoEn)} · {nombreAgente(p.agente)}</p>
              {!p.respuesta && p.respuestaProvisoria && <p className="mt-1 text-slate-700 bg-indigo-50/60 rounded p-2 whitespace-pre-line"><span className="font-bold text-indigo-700">Provisoria (IA):</span> {p.respuestaProvisoria}</p>}
              {p.respuesta && <p className="mt-1 text-slate-700 bg-slate-50 rounded p-2"><span className="font-bold">Respuesta de Gest_OK{p.respondidaEn ? ` (${fechaCL(p.respondidaEn)})` : ''}:</span> {p.respuesta}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
