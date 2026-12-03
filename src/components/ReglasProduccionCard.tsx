import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { auth, ES_BASE_PRUEBAS } from '../lib/firebase';

// Publica en la base de PRODUCCIÓN las reglas de seguridad del repositorio (incluye la que impide guardar claves SII sin cifrar).
// Solo súper administrador y solo en Producción. Deja guardadas las reglas anteriores para volver a ellas.

async function llamar(cuerpo: any) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch('/api/admin/reglas-produccion', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(cuerpo) });
  const d = await r.json().catch(() => null);
  if (!d) throw new Error(`El servidor no respondió (HTTP ${r.status}).`);
  if (!d.success) throw new Error(d.error || 'Error');
  return d;
}

export default function ReglasProduccionCard() {
  const [estado, setEstado] = useState<any>(null);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [confirmar, setConfirmar] = useState<'' | 'publicar' | 'volver'>('');
  const [trabajando, setTrabajando] = useState(false);

  const cargar = () => { setError(''); llamar({ accion: 'estado' }).then(setEstado).catch(e => setError(e.message)); };
  useEffect(() => { if (!ES_BASE_PRUEBAS) cargar(); }, []);

  if (ES_BASE_PRUEBAS) return null;

  const hacer = async (accion: 'publicar' | 'volver') => {
    setTrabajando(true); setError(''); setMensaje('');
    try { const d = await llamar({ accion }); setMensaje(d.mensaje); setConfirmar(''); cargar(); }
    catch (e: any) { setError(e.message); }
    finally { setTrabajando(false); }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-indigo-600" /> Reglas de seguridad de la base de Producción</h4>
      <p className="text-slate-600">Incluyen la protección que impide guardar claves del SII o certificados sin cifrar en la ficha de una empresa. Se publican aquí porque no viajan con la aplicación.</p>
      {estado && (
        <p className={estado.iguales ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
          {estado.iguales ? 'Producción tiene las reglas al día.' : 'Producción tiene reglas distintas a las del sistema (sin la protección de claves).'}
          {estado.publicadoEn ? ` Último cambio: ${new Date(estado.publicadoEn).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}.` : ''}
        </p>
      )}
      {error && <p className="text-rose-700">{error}</p>}
      {mensaje && <p className="text-emerald-700">{mensaje}</p>}
      <div className="flex flex-wrap gap-2 items-center">
        {estado && !estado.iguales && confirmar !== 'publicar' && <button type="button" onClick={() => setConfirmar('publicar')} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold">Publicar reglas en Producción</button>}
        {confirmar === 'publicar' && <>
          <span className="text-slate-700">¿Publicar ahora? Afecta a todos los usuarios de inmediato.</span>
          <button type="button" disabled={trabajando} onClick={() => hacer('publicar')} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold disabled:opacity-50">{trabajando ? 'Publicando…' : 'Sí, publicar'}</button>
          <button type="button" onClick={() => setConfirmar('')} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold">Cancelar</button>
        </>}
        {estado?.anterior && confirmar !== 'volver' && <button type="button" onClick={() => setConfirmar('volver')} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold">Volver a las anteriores</button>}
        {confirmar === 'volver' && <>
          <span className="text-slate-700">¿Volver a las reglas anteriores?</span>
          <button type="button" disabled={trabajando} onClick={() => hacer('volver')} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold disabled:opacity-50">{trabajando ? 'Volviendo…' : 'Sí, volver'}</button>
          <button type="button" onClick={() => setConfirmar('')} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold">Cancelar</button>
        </>}
      </div>
    </div>
  );
}
