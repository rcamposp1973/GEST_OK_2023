import React, { useEffect, useRef, useState } from 'react';
import { limpiarTrazo } from '../servicios/miFirma';

/** Dibuja la firma (dedo o mouse) o la toma de una foto en papel blanco; entrega un PNG transparente recortado. */
export default function MiFirmaPanel({ onGuardar, onCancelar }: { onGuardar: (png: string) => Promise<void>; onCancelar: () => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const trazando = useRef(false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const limpiar = () => { const c = lienzo.current; c?.getContext('2d')?.clearRect(0, 0, c.width, c.height); setError(''); };
  useEffect(limpiar, []);

  const punto = (e: React.PointerEvent) => { const c = lienzo.current!, r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height] as const; };
  const partir = (e: React.PointerEvent) => {
    const x = lienzo.current!.getContext('2d')!; e.preventDefault(); lienzo.current!.setPointerCapture(e.pointerId);
    trazando.current = true; x.strokeStyle = '#0c2378'; x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
    const [a, b] = punto(e); x.beginPath(); x.moveTo(a, b); x.lineTo(a + 0.1, b); x.stroke();
  };
  const seguir = (e: React.PointerEvent) => { if (!trazando.current) return; const x = lienzo.current!.getContext('2d')!, [a, b] = punto(e); x.lineTo(a, b); x.stroke(); };
  const foto = (f?: File) => {
    if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => { limpiar(); const c = lienzo.current!, k = Math.min(c.width / img.width, c.height / img.height); c.getContext('2d')!.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k); URL.revokeObjectURL(url); };
    img.onerror = () => { setError('No se pudo abrir esa imagen. Usa una foto JPG o PNG.'); URL.revokeObjectURL(url); };
    img.src = url;
  };
  const guardar = async () => {
    const c = lienzo.current!, t = limpiarTrazo(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (!t) { setError('Primero firma en el recuadro o carga una foto de tu firma.'); return; }
    const todo = document.createElement('canvas'); todo.width = c.width; todo.height = c.height;
    todo.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(t.px), c.width, c.height), 0, 0);
    const corte = document.createElement('canvas'); corte.width = t.w; corte.height = t.h;
    corte.getContext('2d')!.drawImage(todo, -t.x, -t.y);
    setGuardando(true);
    try { await onGuardar(corte.toDataURL('image/png')); } catch (e: any) { setError('No se pudo guardar: ' + (e?.message || e)); } finally { setGuardando(false); }
  };

  return (
    <div className="px-6 py-3 border-b border-slate-200 bg-slate-50 text-xs text-slate-700 space-y-2">
      <p>Firma en el recuadro o carga una foto de tu firma en papel blanco. Queda guardada solo para tu usuario.</p>
      <canvas ref={lienzo} width={900} height={300} aria-label="Recuadro para firmar" onPointerDown={partir} onPointerMove={seguir} onPointerUp={() => { trazando.current = false; }} onPointerCancel={() => { trazando.current = false; }}
        className="block w-full max-w-[540px] bg-white border border-slate-300 rounded-lg" style={{ aspectRatio: '3 / 1', touchAction: 'none' }} />
      {error && <p className="text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={guardar} disabled={guardando} className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg">{guardando ? 'Guardando…' : 'Guardar mi firma'}</button>
        <label className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg cursor-pointer">Cargar foto<input type="file" accept="image/png,image/jpeg" className="hidden" onChange={e => { foto(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <button type="button" onClick={limpiar} className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg">Borrar</button>
        <button type="button" onClick={onCancelar} className="px-3 py-1.5 hover:bg-slate-200 rounded-lg">Cancelar</button>
      </div>
    </div>
  );
}
