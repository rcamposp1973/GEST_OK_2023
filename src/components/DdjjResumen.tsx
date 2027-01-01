import React, { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Company } from '../types';
import { ddjjDelRegimen, type RegimenDj } from '../ddjj';

export const NOMBRE_REGIMEN: Record<RegimenDj, string> = { '14A': 'Régimen General (14 A)', '14D3': 'Pro Pyme General (14 D N° 3)', '14D8': 'Pro Pyme Transparente (14 D N° 8)', PRESUNTA: 'Renta presunta o contabilidad simplificada (14 B)' };
const VALOR: Record<RegimenDj, string> = { '14A': '14_A_SEMI_INTEGRADO', '14D3': '14_D3_PROPYME_GENERAL', '14D8': '14_D8_PROPYME_TRANSPARENTE', PRESUNTA: 'RENTA_PRESUNTA' };

/** DDJJ que le tocan a la empresa según su régimen. Si no está definido, lo pregunta. */
export function DdjjResumen({ company, regimen, onRegimen, onAbrir }: { company: Company; regimen: RegimenDj | null; onRegimen: (r: RegimenDj) => void; onAbrir: (dj: string) => void }) {
  const [elige, setElige] = useState<RegimenDj | ''>('');
  const [cambia, setCambia] = useState(false);
  const [msg, setMsg] = useState('');
  const guardar = async () => {
    if (!elige) return;
    try { await updateDoc(doc(db, 'studies', company.studyId, 'companies', company.id), { regimenTributario: VALOR[elige] }); onRegimen(elige); setCambia(false); setElige(''); setMsg(''); }
    catch (e: any) { setMsg('No se pudo guardar: ' + (e?.message || e)); }
  };
  return (
    <div className="space-y-3" data-dj="resumen">
      {regimen && !cambia
        ? <p className="text-xs text-slate-700 flex flex-wrap items-center gap-2"><span>Régimen tributario: <strong>{NOMBRE_REGIMEN[regimen]}</strong></span><button onClick={() => setCambia(true)} className="text-indigo-700 font-semibold">Cambiar</button></p>
        : <section className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2 text-xs text-amber-950">
          <p className="font-semibold">{regimen ? 'Cambiar el régimen tributario' : 'Indica el régimen tributario de la empresa para mostrar sus declaraciones'}</p>
          <p>Confírmalo en el sitio del SII, en Mis Datos. Este dato también lo usan Renta, Activo fijo y Registros.</p>
          <div className="flex flex-wrap gap-2"><select aria-label="Régimen tributario" value={elige} onChange={e => setElige(e.target.value as RegimenDj)} className="px-2 py-1.5 border border-slate-300 rounded bg-white"><option value="">Elige el régimen</option>{(Object.keys(NOMBRE_REGIMEN) as RegimenDj[]).map(k => <option key={k} value={k}>{NOMBRE_REGIMEN[k]}</option>)}</select>
            <button onClick={guardar} disabled={!elige} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold disabled:opacity-40">Guardar régimen</button>{regimen && <button onClick={() => setCambia(false)} className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white">Cancelar</button>}</div>
          {msg && <p>{msg}</p>}
        </section>}
      {regimen && <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto"><table className="w-full text-xs">
        <thead className="bg-slate-50 text-slate-600 text-left"><tr><th className="px-3 py-2">DJ</th><th className="px-3 py-2">Qué informa</th><th className="px-3 py-2">Cuándo le toca</th><th className="px-3 py-2">Vence</th><th className="px-3 py-2"></th></tr></thead>
        <tbody>{ddjjDelRegimen(regimen).map(d => <tr key={d.dj} className="border-t border-slate-100"><td className="px-3 py-2 font-semibold">{d.dj}</td><td className="px-3 py-2">{d.nombre}</td><td className="px-3 py-2 text-slate-600">{d.cuando}</td><td className="px-3 py-2">{d.vence}</td><td className="px-3 py-2 text-right whitespace-nowrap">{d.lista ? <button onClick={() => onAbrir(d.dj)} className="px-2.5 py-1 rounded-lg border border-slate-300 font-semibold">Abrir</button> : <span className="text-slate-500">En preparación</span>}</td></tr>)}</tbody>
      </table></div>}
    </div>
  );
}
