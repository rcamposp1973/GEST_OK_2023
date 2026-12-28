import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Download, Maximize2, Minimize2, Minus, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import { activarDocumento, cerrarDocumento, cerrarTodos, leerVisor, suscribirVisor } from '../utils/visorDocumentos';

type Caja = { x: number; y: number; w: number; h: number };
const ANCHO_MIN = 340, ALTO_MIN = 260;
const inicial = (): Caja => {
  const w = Math.min(820, window.innerWidth - 24), h = Math.min(760, window.innerHeight - 40);
  return { w, h, x: Math.max(12, window.innerWidth - w - 24), y: Math.max(12, (window.innerHeight - h) / 2) };
};
/** La barra de título nunca queda fuera de la pantalla. */
const dentro = (c: Caja): Caja => {
  const w = Math.min(Math.max(ANCHO_MIN, c.w), window.innerWidth), h = Math.min(Math.max(ALTO_MIN, c.h), window.innerHeight);
  return { w, h, x: Math.min(Math.max(0, c.x), window.innerWidth - w), y: Math.min(Math.max(0, c.y), window.innerHeight - Math.min(h, 160)) };
};

/** Ventana flotante con los documentos abiertos. No bloquea el módulo que está debajo: se mueve, agranda, minimiza o maximiza. */
export const VisorDocumentos: React.FC = () => {
  const { docs, activo } = useSyncExternalStore(suscribirVisor, leerVisor);
  const [caja, setCaja] = useState<Caja>(inicial);
  const [modo, setModo] = useState<'normal' | 'maximo' | 'minimo'>('normal');
  const [moviendo, setMoviendo] = useState(false); // el PDF no debe capturar el mouse mientras se arrastra
  const inicio = useRef<{ px: number; py: number; caja: Caja; accion: 'mover' | 'tamano' } | null>(null);

  // Al abrir un documento la ventana reaparece si estaba minimizada; al cerrar la sesión no queda nada abierto
  useEffect(() => { if (docs.length) setModo(m => (m === 'minimo' ? 'normal' : m)); }, [docs]);
  useEffect(() => onAuthStateChanged(auth, u => { if (!u) cerrarTodos(); }), []);
  useEffect(() => { const f = () => setCaja(dentro); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);

  const doc = docs.find(d => d.id === activo) || docs[0];
  if (!doc) return null;

  const empezar = (accion: 'mover' | 'tamano') => (e: React.PointerEvent) => {
    if (modo !== 'normal' || (e.target as HTMLElement).closest('button, a')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    inicio.current = { px: e.clientX, py: e.clientY, caja, accion }; setMoviendo(true);
  };
  const seguir = (e: React.PointerEvent) => {
    const i = inicio.current; if (!i) return;
    const dx = e.clientX - i.px, dy = e.clientY - i.py;
    setCaja(dentro(i.accion === 'mover' ? { ...i.caja, x: i.caja.x + dx, y: i.caja.y + dy } : { ...i.caja, w: i.caja.w + dx, h: i.caja.h + dy }));
  };
  const terminar = () => { inicio.current = null; setMoviendo(false); };

  if (modo === 'minimo') return (
    <button type="button" data-visor="minimo" onClick={() => setModo('normal')} style={{ zIndex: 190 }} className="fixed bottom-4 left-20 max-w-xs truncate bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-2xl px-4 py-2.5">
      {docs.length === 1 ? doc.titulo : `${docs.length} documentos abiertos`}
    </button>
  );

  const pdf = doc.tipo === 'application/pdf', imagen = doc.tipo.startsWith('image/');
  const boton = 'p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700';
  return (
    <section data-visor="abierto" aria-label="Documentos abiertos" className="fixed flex flex-col bg-white rounded-xl shadow-2xl border border-slate-400 overflow-hidden"
      style={{ zIndex: 190, ...(modo === 'maximo' ? { inset: 8 } : { left: caja.x, top: caja.y, width: caja.w, height: caja.h }) }}>
      <header onPointerDown={empezar('mover')} onPointerMove={seguir} onPointerUp={terminar} onPointerCancel={terminar} onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button, a')) setModo(m => (m === 'maximo' ? 'normal' : 'maximo')); }}
        className={`flex items-center gap-2 bg-slate-900 text-white px-3 py-2 select-none shrink-0 ${modo === 'normal' ? 'cursor-move' : ''}`} style={{ touchAction: 'none' }}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold truncate">{doc.titulo}</p>
          {doc.detalle && <p className="text-[11px] text-slate-300 truncate">{doc.detalle}</p>}
        </div>
        <a href={doc.url} download={doc.nombreArchivo} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold shrink-0"><Download className="w-3.5 h-3.5" />Descargar</a>
        {doc.descargas?.map(x => <a key={x.nombre} href={x.url} download={x.nombre} className="px-2.5 py-1.5 rounded-lg border border-slate-600 hover:bg-slate-700 text-xs font-semibold shrink-0">{x.texto}</a>)}
        <button type="button" aria-label="Minimizar" title="Minimizar" onClick={() => setModo('minimo')} className={boton}><Minus className="w-4 h-4" /></button>
        <button type="button" aria-label={modo === 'maximo' ? 'Restaurar' : 'Maximizar'} title={modo === 'maximo' ? 'Restaurar' : 'Maximizar'} onClick={() => setModo(m => (m === 'maximo' ? 'normal' : 'maximo'))} className={boton}>{modo === 'maximo' ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</button>
        <button type="button" aria-label="Cerrar" title={docs.length > 1 ? 'Cerrar todos' : 'Cerrar'} onClick={cerrarTodos} className={boton}><X className="w-4 h-4" /></button>
      </header>
      {docs.length > 1 && (
        <div role="tablist" className="flex gap-1 overflow-x-auto bg-slate-100 border-b border-slate-200 px-2 pt-1.5 shrink-0">
          {docs.map(d => (
            <div key={d.id} className={`flex items-center rounded-t-lg border border-b-0 text-xs shrink-0 max-w-[220px] ${d.id === doc.id ? 'bg-white border-slate-300 font-bold text-slate-900' : 'border-transparent text-slate-600 hover:bg-slate-200'}`}>
              <button type="button" role="tab" aria-selected={d.id === doc.id} title={[d.titulo, d.detalle].filter(Boolean).join(' · ')} onClick={() => activarDocumento(d.id)} className="truncate pl-3 py-1.5">{d.pestana || d.titulo}</button>
              <button type="button" aria-label={`Cerrar ${d.titulo}`} onClick={() => cerrarDocumento(d.id)} className="px-2 py-1.5 text-slate-400 hover:text-rose-600"><X className="w-3 h-3" /></button>
            </div>
          ))}
        </div>
      )}
      <div className="flex-1 min-h-0 bg-slate-200" style={{ pointerEvents: moviendo ? 'none' : undefined }}>
        {pdf ? <iframe key={doc.url} title={doc.titulo} src={doc.url} className="w-full h-full border-0" />
          : imagen ? <div className="w-full h-full overflow-auto p-3"><img src={doc.url} alt={doc.titulo} className="max-w-full mx-auto" /></div>
          : <p className="p-8 text-center text-sm text-slate-700">Este tipo de archivo no se puede mostrar aquí. Usa Descargar para abrirlo en su programa.</p>}
      </div>
      {modo === 'normal' && <div data-tamano onPointerDown={empezar('tamano')} onPointerMove={seguir} onPointerUp={terminar} onPointerCancel={terminar} title="Cambiar tamaño" className="absolute bottom-0 right-0 w-5 h-5 cursor-se-resize" style={{ touchAction: 'none', background: 'linear-gradient(135deg, transparent 50%, #64748b 50%)' }} />}
    </section>
  );
};
