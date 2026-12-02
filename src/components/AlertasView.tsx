import React from 'react';
import type { Alerta } from '../utils/alertas';

// BASE COMÚN · Alertas de la empresa: lo pendiente, ordenado por urgencia, con acceso directo al módulo que lo resuelve.

const ESTILO: Record<Alerta['gravedad'], string> = {
  ALTA: 'border-rose-200 bg-rose-50 text-rose-900',
  MEDIA: 'border-amber-200 bg-amber-50 text-amber-900',
  INFO: 'border-slate-200 bg-slate-50 text-slate-800',
};
const ETIQUETA: Record<Alerta['gravedad'], string> = { ALTA: 'Urgente', MEDIA: 'Pendiente', INFO: 'Para revisar' };

export default function AlertasView({ alertas, onOpenModule }: { alertas: Alerta[]; onOpenModule: (id: string) => void }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Alertas</h3>
        <p className="text-xs text-slate-600">Lo pendiente de la empresa, calculado con sus propios datos: RCV y F29 del mes anterior, remuneraciones y Previred, comprobantes descuadrados, documentos del personal vencidos y el maestro de RUT.</p>
      </div>
      {alertas.length === 0 ? <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">Sin pendientes.</p> : (
        <ul className="space-y-2">
          {alertas.map(a => (
            <li key={a.id} className={`flex flex-wrap items-center gap-3 border rounded-xl px-3 py-2 ${ESTILO[a.gravedad]}`}>
              <span className="text-[10px] font-bold uppercase tracking-wide w-20 shrink-0">{ETIQUETA[a.gravedad]}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold">{a.titulo}</span>
                <span className="block text-xs opacity-80">{a.detalle}</span>
              </span>
              <button type="button" onClick={() => onOpenModule(a.modulo)} className="px-3 py-1.5 rounded-lg bg-white border border-current/20 text-xs font-bold hover:bg-white/70">Ir</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
