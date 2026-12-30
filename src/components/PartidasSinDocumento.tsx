import React from 'react';
import type { OtroCartera } from '../utils/cartera';
import { formatearRut } from '../utils/rutFormato';

const pesos = (n: number) => (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('es-CL');
const fechaCL = (f: string) => (/^\d{4}-\d{2}-\d{2}/.test(f) ? f.slice(0, 10).split('-').reverse().join('/') : f);

/** Cobranza y Nóminas: lo que está en el saldo del mayor y no es un documento cobrable o pagable, con su comprobante para corregirlo. */
export default function PartidasSinDocumento({ partidas, tramos, onOpenVoucher }: { partidas: OtroCartera[]; tramos: Record<string, string>; onOpenVoucher?: (id: string) => void }) {
  if (!partidas.length) return null;
  return (
    <div data-partidas-sin-documento className="border border-amber-300 rounded-lg overflow-hidden">
      <div className="bg-amber-50 px-3 py-2 text-xs text-amber-950">
        <p className="font-bold">Partidas sin documento o con saldo a favor ({partidas.length}): {pesos(partidas.reduce((t, p) => t + p.saldo, 0))}</p>
        <p>Están en el saldo del mayor. Abre el comprobante y completa lo que falta: pasan solas a la lista de documentos. Un saldo a favor se compensa en Auxiliares.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
            <tr><th className="py-2 px-3">Fecha</th><th className="py-2 px-3">Comprobante</th><th className="py-2 px-3">Glosa</th><th className="py-2 px-3">RUT</th><th className="py-2 px-3">Nombre</th><th className="py-2 px-3">Qué pasa</th><th className="py-2 px-3">Antigüedad</th><th className="py-2 px-3 text-right">Saldo ($)</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {[...partidas].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero - b.numero).map(p => (
              <tr key={p.id}>
                <td className="py-1.5 px-3 font-mono whitespace-nowrap">{fechaCL(p.fecha)}</td>
                <td className="py-1.5 px-3 whitespace-nowrap">{p.voucherId && onOpenVoucher
                  ? <button type="button" onClick={() => onOpenVoucher(p.voucherId)} className="text-indigo-700 font-semibold underline">N° {p.numero}</button> : `N° ${p.numero}`}</td>
                <td className="py-1.5 px-3">{p.glosa}</td>
                <td className="py-1.5 px-3 font-mono whitespace-nowrap">{p.rut ? formatearRut(p.rut) : 'Sin RUT'}</td>
                <td className="py-1.5 px-3">{p.nombre}</td>
                <td className="py-1.5 px-3 text-amber-900 font-semibold">{p.motivo}</td>
                <td className="py-1.5 px-3 whitespace-nowrap">{tramos[p.tramo]}</td>
                <td className="py-1.5 px-3 text-right font-mono font-bold whitespace-nowrap">{pesos(p.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
