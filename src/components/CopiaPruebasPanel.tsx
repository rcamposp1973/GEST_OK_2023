import React, { useEffect, useState } from 'react';
import { auth, ES_BASE_PRUEBAS, BASE_DATOS } from '../lib/firebase';

// Copia empresas de Producción a la base de Pruebas (sólo súper administrador, sólo fuera de Producción).
// Producción sólo se lee: el servidor rechaza cualquier destino que sea la base de producción.

interface Estudio { id: string; nombre: string; empresas: { id: string; nombre: string; rut: string }[] }

async function llamar(cuerpo: any) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch('/api/admin/copiar-a-pruebas', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(cuerpo) });
  const d = await r.json().catch(() => null);
  if (!d) throw new Error(`El servidor no respondió (HTTP ${r.status}).`);
  if (!d.success) throw new Error(d.error || 'Error');
  return d;
}

export default function CopiaPruebasPanel() {
  const [estado, setEstado] = useState<{ listo: boolean; problema?: string; destino?: string } | null>(null);
  const [estudios, setEstudios] = useState<Estudio[] | null>(null);
  const [estudioId, setEstudioId] = useState('');
  const [marcadas, setMarcadas] = useState<Record<string, boolean>>({});
  const [trabajando, setTrabajando] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [informe, setInforme] = useState<string[]>([]);

  useEffect(() => { llamar({ accion: 'estado' }).then(setEstado).catch(e => setEstado({ listo: false, problema: e.message })); }, []);

  const listar = async () => {
    setTrabajando('Leyendo estudios de Producción…'); setMensaje('');
    try { setEstudios((await llamar({ accion: 'listar' })).estudios); } catch (e: any) { setMensaje(e.message); } finally { setTrabajando(''); }
  };

  const copiar = async () => {
    const companyIds = Object.keys(marcadas).filter(k => marcadas[k]);
    if (!estudioId || !companyIds.length) { setMensaje('Elige un estudio y al menos una empresa.'); return; }
    setMensaje(''); let cola: any[] = []; let total = 0; let vuelta = 0;
    try {
      do {
        vuelta++;
        setTrabajando(`Copiando… ${total.toLocaleString('es-CL')} documentos (tanda ${vuelta})`);
        const r = await llamar({ accion: 'copiar', studyId: estudioId, companyIds, cola });
        total += r.copiados; cola = r.cola;
      } while (cola.length);
      setMensaje(`Listo: ${total.toLocaleString('es-CL')} documentos copiados a la base de pruebas (${estado?.destino}). Producción no se modificó.`);
    } catch (e: any) { setMensaje(`Se detuvo: ${e.message}. Puedes volver a presionar Copiar; lo ya copiado se sobrescribe sin duplicar.`); }
    finally { setTrabajando(''); }
  };

  const reglas = async () => {
    setTrabajando('Publicando reglas e índices en la base de pruebas…'); setInforme([]);
    try { setInforme((await llamar({ accion: 'reglas_e_indices' })).informe); } catch (e: any) { setInforme([e.message]); } finally { setTrabajando(''); }
  };

  const est = estudios?.find(e => e.id === estudioId);
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-sm">
      <h3 className="text-sm font-extrabold text-slate-900">Base de datos de Pruebas</h3>
      <p className="text-xs text-slate-600">Esta instancia usa la base <b>{BASE_DATOS}</b>{ES_BASE_PRUEBAS ? ' (pruebas).' : ' (la de Producción).'} La copia sólo lee Producción y escribe en la base de pruebas.</p>
      {!estado ? <p className="text-xs text-slate-500">Revisando…</p> : !estado.listo ? (
        <p className="text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-amber-900">{estado.problema}</p>
      ) : (
        <>
          <p className="text-xs text-emerald-800">Base de destino: <b>{estado.destino}</b></p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!trabajando} onClick={reglas} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold disabled:opacity-50">1. Publicar reglas e índices</button>
            <button type="button" disabled={!!trabajando} onClick={listar} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold disabled:opacity-50">2. Ver estudios de Producción</button>
          </div>
          {informe.length > 0 && <ul className="text-xs list-disc pl-5 text-slate-700">{informe.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          {estudios && (
            <div className="space-y-2">
              <select value={estudioId} onChange={e => { setEstudioId(e.target.value); setMarcadas({}); }} className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs">
                <option value="">Elegir estudio…</option>
                {estudios.map(e => <option key={e.id} value={e.id}>{e.nombre} ({e.empresas.length} empresas)</option>)}
              </select>
              {est && (
                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1">
                  {est.empresas.map(c => (
                    <label key={c.id} className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={!!marcadas[c.id]} onChange={e => setMarcadas(m => ({ ...m, [c.id]: e.target.checked }))} />
                      {c.nombre} <span className="text-slate-500">{c.rut}</span>
                    </label>
                  ))}
                </div>
              )}
              <button type="button" disabled={!!trabajando || !est} onClick={copiar} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:bg-slate-300">3. Copiar empresas marcadas a Pruebas</button>
            </div>
          )}
        </>
      )}
      {trabajando && <p className="text-xs text-indigo-700 font-semibold">{trabajando}</p>}
      {mensaje && <p className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">{mensaje}</p>}
    </div>
  );
}
