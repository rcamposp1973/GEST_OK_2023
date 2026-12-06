import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { Voucher } from '../types';
import { separarReferencia, unirReferencia, TIPOS_DOCUMENTO } from '../utils/referenciaDocumento';
import { normalizarReferenciasComprobantes } from '../servicios/finanzas';

interface Props {
  studyId: string;
  companyId: string;
  vouchers: Voucher[];
  onClose: () => void;
}

/** Vista previa y aplicación del formato estándar de referencias ("FACTURA N° 323" → "33 #323"). */
export default function NormalizarReferenciasModal({ studyId, companyId, vouchers, onClose }: Props) {
  const plan = useMemo(() => {
    const cambios: { voucherId: string; numero: number; fecha: string; lineas: { idx: number; de: string; a: string }[] }[] = [];
    const porTipo = new Map<string, number>();
    const noReconocidas = new Map<string, number>();
    vouchers.forEach(v => {
      if (v.status === 'Anulado') return;
      const lineas: { idx: number; de: string; a: string }[] = [];
      (v.lines || []).forEach((l, idx) => {
        const de = String(l.documentRef || '').trim();
        if (!de) return;
        const n = separarReferencia(de);
        if (!n.tipo) noReconocidas.set(n.folio, (noReconocidas.get(n.folio) || 0) + 1);
        const a = unirReferencia(n.tipo, n.folio);
        if (a === de) return;
        lineas.push({ idx, de, a });
        const k = n.tipo || 'sin tipo';
        porTipo.set(k, (porTipo.get(k) || 0) + 1);
      });
      if (lineas.length) cambios.push({ voucherId: v.id, numero: v.voucherNumber, fecha: v.date, lineas });
    });
    cambios.sort((a, b) => a.numero - b.numero);
    return { cambios, porTipo: [...porTipo.entries()].sort((a, b) => b[1] - a[1]), noReconocidas: [...noReconocidas.entries()].sort((a, b) => b[1] - a[1]) };
  }, [vouchers]);

  const nLineas = plan.cambios.reduce((s, c) => s + c.lineas.length, 0);
  const [confirmo, setConfirmo] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [resultado, setResultado] = useState<Awaited<ReturnType<typeof normalizarReferenciasComprobantes>> | null>(null);
  const [error, setError] = useState('');

  const aplicar = async () => {
    setTrabajando(true); setError('');
    try {
      setResultado(await normalizarReferenciasComprobantes({ studyId, companyId }, plan.cambios.map(c => ({ voucherId: c.voucherId, lineas: c.lineas }))));
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/40 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between px-4 py-3 border-b border-slate-200">
          <div>
            <div className="font-bold text-slate-800">Ordenar referencias de documentos</div>
            <div className="text-xs text-slate-500">Un solo criterio para todas: documento SII con su código ("FACTURA N° 323" → "33 #323"), lo demás con su tipo y número ("OTRO 2025"), y sin marcas sueltas al inicio (´070-003500100 → 070-003500100). Solo cambia el texto de la referencia; no toca cuentas, montos ni fechas.</div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-4 overflow-y-auto text-xs space-y-3">
          {resultado ? (
            <div className="space-y-2">
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
                Listo: {resultado.lineas.toLocaleString('es-CL')} línea(s) en {resultado.comprobantes.toLocaleString('es-CL')} comprobante(s) quedaron con la referencia estándar.
              </div>
              {resultado.omitidos.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                  No se tocaron {resultado.omitidos.length} comprobante(s) por estar anulados o en un período cerrado: N° {resultado.omitidos.slice(0, 40).map(o => o.numero).join(', ')}{resultado.omitidos.length > 40 ? '…' : ''}
                </div>
              )}
            </div>
          ) : plan.cambios.length === 0 ? (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">Las referencias reconocidas ya están en formato estándar. No hay nada que cambiar.</div>
          ) : (
            <>
              <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900">
                Se cambiarán <b>{nLineas.toLocaleString('es-CL')}</b> línea(s) en <b>{plan.cambios.length.toLocaleString('es-CL')}</b> comprobante(s):{' '}
                {plan.porTipo.map(([t, n]) => `${t} ${TIPOS_DOCUMENTO[t] || ''} (${n.toLocaleString('es-CL')})`).join(' · ')}.
                Los comprobantes de períodos cerrados no se tocan.
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-72">
                <table className="w-full">
                  <thead className="bg-slate-50 sticky top-0"><tr className="text-left text-slate-600"><th className="px-2 py-1">N°</th><th className="px-2 py-1">Fecha</th><th className="px-2 py-1">Hoy dice</th><th className="px-2 py-1">Quedará</th></tr></thead>
                  <tbody>
                    {plan.cambios.slice(0, 300).flatMap(c => c.lineas.map(l => (
                      <tr key={`${c.voucherId}_${l.idx}`} className="border-t border-slate-100">
                        <td className="px-2 py-0.5">{c.numero}</td>
                        <td className="px-2 py-0.5 whitespace-nowrap">{c.fecha}</td>
                        <td className="px-2 py-0.5 font-mono">{l.de}</td>
                        <td className="px-2 py-0.5 font-mono font-semibold text-indigo-800">{l.a}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
              {plan.cambios.length > 300 && <div className="text-slate-500">Se muestran los primeros 300 comprobantes.</div>}
            </>
          )}

          {!resultado && plan.noReconocidas.length > 0 && (
            <details className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <summary className="cursor-pointer font-semibold text-slate-700">{plan.noReconocidas.length.toLocaleString('es-CL')} referencia(s) distintas sin tipo (solo número, código de banco o texto): quedan como están, solo se limpian</summary>
              <div className="mt-2 text-slate-600">{plan.noReconocidas.slice(0, 150).map(([r, n]) => `${r} (${n})`).join(' · ')}{plan.noReconocidas.length > 150 ? ' …' : ''}</div>
            </details>
          )}
          {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900">{error}</div>}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-3">
          {!resultado && plan.cambios.length > 0 && (
            <>
              <label className="flex items-center gap-1.5 text-xs text-slate-700 mr-auto">
                <input type="checkbox" checked={confirmo} onChange={e => setConfirmo(e.target.checked)} className="accent-indigo-600" />
                Revisé la vista previa y quiero aplicar el cambio
              </label>
              <button disabled={!confirmo || trabajando} onClick={aplicar} className="bg-indigo-600 disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-2 rounded-lg">
                {trabajando ? 'Aplicando…' : `Aplicar a ${nLineas.toLocaleString('es-CL')} línea(s)`}
              </button>
            </>
          )}
          <button onClick={onClose} className="text-xs font-semibold px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700">{resultado ? 'Cerrar' : 'Cancelar'}</button>
        </div>
      </div>
    </div>
  );
}
