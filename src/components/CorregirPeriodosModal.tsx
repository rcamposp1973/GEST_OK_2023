import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { Voucher } from '../types';
import { corregirAsientos } from '../servicios/finanzas';

/** Comprobantes cuyo período no es el mes de su fecha. */
export function comprobantesPeriodoDistinto(vouchers: Voucher[]): Voucher[] {
  return vouchers.filter(v => v.status !== 'Anulado' && v.period && /^\d{4}-\d{2}-\d{2}/.test(String(v.date || '')) && String(v.date).slice(0, 7) !== v.period)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

interface Props { isOpen: boolean; onClose: () => void; studyId: string; companyId: string; vouchers: Voucher[]; isReadOnly?: boolean }

const fCL = (d: string) => String(d || '').slice(0, 10).split('-').reverse().join('/');
const mCL = (p: string) => `${p.slice(5, 7)}/${p.slice(0, 4)}`;

/** Corrige comprobantes con fecha de un mes y período de otro: los deja en el período de su fecha. */
export default function CorregirPeriodosModal({ isOpen, onClose, studyId, companyId, vouchers, isReadOnly }: Props) {
  const lista = useMemo(() => (isOpen ? comprobantesPeriodoDistinto(vouchers) : []), [isOpen, vouchers]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [trabajando, setTrabajando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: number; errores: string[] } | null>(null);
  if (!isOpen) return null;
  const todos = lista.length > 0 && lista.every(v => sel.has(v.id));
  const aplicar = async () => {
    setTrabajando(true); setResultado(null);
    let ok = 0; const errores: string[] = [];
    for (const v of lista.filter(x => sel.has(x.id))) {
      try { ok += await corregirAsientos({ studyId, companyId }, [{ id: v.id, campos: { period: String(v.date).slice(0, 7) } as any }]); }
      catch (e: any) { errores.push(...(e?.problemas || [String(e?.message || e)])); }
    }
    setTrabajando(false); setResultado({ ok, errores }); setSel(new Set());
  };
  return (
    <div className="fixed inset-0 z-[90] bg-slate-900/50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-5 space-y-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Comprobantes con fecha de un mes y período de otro</h2>
            <p className="text-xs text-slate-500">Toda la empresa. La fecha y el período de un comprobante deben ser del mismo mes. Al corregir, el comprobante pasa al período de su fecha; no cambian sus montos ni sus cuentas. Los meses cerrados no se tocan.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-100 text-slate-500" aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>
        {resultado && (
          <div className={`rounded-lg p-3 text-xs ${resultado.errores.length ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>
            <p className="font-bold">{resultado.ok} comprobante(s) corregido(s).</p>
            {resultado.errores.length > 0 && <ul className="list-disc pl-4 mt-1">{resultado.errores.slice(0, 20).map((e, i) => <li key={i}>{e}</li>)}</ul>}
          </div>
        )}
        {!lista.length ? <p className="text-sm text-emerald-700 font-semibold">No hay comprobantes con fecha y período distintos.</p> : (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">{lista.length} comprobante(s)</p>
              <button type="button" disabled={isReadOnly || trabajando || !sel.size} onClick={aplicar} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-50">
                {trabajando ? 'Corrigiendo…' : `Pasar al período de su fecha (${sel.size})`}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600"><tr>
                  <th className="px-2 py-1.5 w-8"><input type="checkbox" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(lista.map(v => v.id)))} /></th>
                  <th className="px-2 py-1.5 text-left">N°</th><th className="px-2 py-1.5 text-left">Fecha</th><th className="px-2 py-1.5 text-left">Período actual</th><th className="px-2 py-1.5 text-left">Queda en</th><th className="px-2 py-1.5 text-left">Glosa</th><th className="px-2 py-1.5 text-right">Total</th>
                </tr></thead>
                <tbody>
                  {lista.map(v => {
                    const tot = (v.lines || []).reduce((s, l) => s + (Number(l.debit) || 0), 0);
                    return (
                      <tr key={v.id} className="border-t border-slate-100">
                        <td className="px-2 py-1"><input type="checkbox" checked={sel.has(v.id)} onChange={() => setSel(s => { const n = new Set(s); n.has(v.id) ? n.delete(v.id) : n.add(v.id); return n; })} /></td>
                        <td className="px-2 py-1 font-mono">{(v as any).voucherNumber}</td>
                        <td className="px-2 py-1">{fCL(String(v.date))}</td>
                        <td className="px-2 py-1 text-rose-700 font-semibold">{mCL(String(v.period))}</td>
                        <td className="px-2 py-1 text-emerald-700 font-semibold">{mCL(String(v.date).slice(0, 7))}</td>
                        <td className="px-2 py-1 max-w-[280px] truncate" title={v.gloss}>{v.gloss}</td>
                        <td className="px-2 py-1 text-right font-mono">${Math.round(tot).toLocaleString('es-CL')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
