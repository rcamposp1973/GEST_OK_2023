import React, { useState } from 'react';
import { siiAcuse } from '../servicios/sii';

// Comercial · Acuse de recibo y estado de las ventas (paso 1: SOLO LECTURA).
// Lee el RCV del SII: no acepta ni reclama ningún documento.

type Doc = { tipo: string; nombreTipo: string; folio: string; rut: string; razonSocial: string; fechaEmision: string; montoTotal: number };
type Pendiente = Doc & { recepcion: string; vence: string; diasRestantes: number | null; aproximado: boolean };
type Venta = Doc & { estado: 'RECLAMADA' | 'ACEPTADA' | 'ACEPTADA_POR_PLAZO' | 'EN_PLAZO'; fecha: string; leyenda: string; diasRestantes: number | null };
interface Resultado {
  hoy: string; periodo: string; plazoDias: number;
  compras: { pendientes: Pendiente[]; reclamadas: (Doc & { fechaReclamo: string })[] };
  ventas: Venta[];
  resumen: { pendientes: number; vencenEn2Dias: number; reclamadas: number; ventasAceptadas: number; ventasAceptadasPorPlazo: number; ventasReclamadas: number; ventasEnPlazo: number };
}

const pesos = (n: number) => '$ ' + Math.round(n || 0).toLocaleString('es-CL');
const fecha = (f: string) => (/^\d{4}-\d{2}-\d{2}$/.test(f) ? `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}` : '—');

export function textoPlazo(dias: number | null): string {
  if (dias === null) return 'Sin fecha';
  if (dias < 0) return 'Plazo vencido';
  if (dias === 0) return 'Vence hoy';
  return dias === 1 ? 'Queda 1 día' : `Quedan ${dias} días`;
}
const colorPlazo = (dias: number | null) =>
  dias === null ? 'bg-slate-100 text-slate-600' : dias <= 2 ? 'bg-rose-100 text-rose-800' : dias <= 4 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700';

export const ETIQUETA_VENTA: Record<Venta['estado'], string> = {
  RECLAMADA: 'Reclamada', ACEPTADA: 'Aceptada', ACEPTADA_POR_PLAZO: 'Aceptada por plazo', EN_PLAZO: 'Sin respuesta (en plazo)',
};
const COLOR_VENTA: Record<Venta['estado'], string> = {
  RECLAMADA: 'bg-rose-100 text-rose-800', ACEPTADA: 'bg-emerald-100 text-emerald-800', ACEPTADA_POR_PLAZO: 'bg-emerald-50 text-emerald-700', EN_PLAZO: 'bg-amber-100 text-amber-800',
};
const ORDEN_VENTA: Venta['estado'][] = ['RECLAMADA', 'EN_PLAZO', 'ACEPTADA', 'ACEPTADA_POR_PLAZO'];

export default function AcuseReciboView({ studyId, companyId, periodo, onClose }: { studyId: string; companyId: string; periodo: string; onClose: () => void }) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [r, setR] = useState<Resultado | null>(null);

  const consultar = async () => {
    const [y, m] = periodo.split('-').map(Number);
    setCargando(true); setError('');
    const res = await siiAcuse({ studyId, companyId, year: y, month: m });
    setCargando(false);
    if (!res.success) { setError(res.error || 'No se pudo consultar el SII.'); return; }
    setR(res as Resultado);
  };

  const ventas = r ? [...r.ventas].sort((a, b) => ORDEN_VENTA.indexOf(a.estado) - ORDEN_VENTA.indexOf(b.estado) || a.fechaEmision.localeCompare(b.fechaEmision)) : [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-5xl p-5 space-y-5 my-8">
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div className="max-w-2xl">
            <h3 className="font-bold text-slate-900">Acuse de recibo y estado de ventas</h3>
            <p className="text-xs text-slate-500">
              Quien recibe una factura tiene {r?.plazoDias ?? 8} días corridos desde que la recibe para aceptarla o reclamarla; si no hace nada, queda aceptada.
              Esta pantalla solo consulta el Registro de Compras y Ventas del SII: no acepta ni reclama ningún documento.
            </p>
          </div>
          <div className="flex gap-2">
            <button disabled={cargando} onClick={consultar} className="px-3 py-2 rounded-lg bg-indigo-600 disabled:bg-slate-400 text-white text-xs font-bold">
              {cargando ? 'Consultando el SII…' : r ? 'Volver a consultar' : 'Consultar en el SII'}
            </button>
            <button onClick={onClose} className="px-3 py-2 rounded-lg bg-slate-100 text-xs font-bold">Cerrar</button>
          </div>
        </div>
        {error && <p className="text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3 py-2">{error}</p>}
        {!r && !error && <p className="text-xs text-slate-500">Presiona "Consultar en el SII" para ver las compras por aceptar o reclamar hoy y el estado de tus ventas de {periodo}.</p>}

        {r && (
          <>
            <section className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="font-semibold text-slate-900 text-sm">Compras por aceptar o reclamar (al {fecha(r.hoy)})</h4>
                <span className="text-xs text-slate-600">{r.resumen.pendientes} pendiente(s){r.resumen.vencenEn2Dias ? ` · ${r.resumen.vencenEn2Dias} vencen en 2 días o menos` : ''}</span>
              </div>
              {r.compras.pendientes.length === 0 ? (
                <p className="text-xs text-slate-500">No hay facturas de proveedores esperando tu respuesta.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="p-2">Plazo</th><th className="p-2">Vence</th><th className="p-2">Documento</th><th className="p-2">Folio</th><th className="p-2">Proveedor</th><th className="p-2 text-right">Total</th>
                    </tr></thead>
                    <tbody>
                      {r.compras.pendientes.map(p => (
                        <tr key={`${p.tipo}|${p.rut}|${p.folio}`} className="border-b border-slate-100">
                          <td className="p-2"><span className={`px-2 py-0.5 rounded-full font-semibold whitespace-nowrap ${colorPlazo(p.diasRestantes)}`}>{textoPlazo(p.diasRestantes)}</span></td>
                          <td className="p-2 font-mono whitespace-nowrap">{fecha(p.vence)}{p.aproximado ? ' *' : ''}</td>
                          <td className="p-2">{p.nombreTipo}</td>
                          <td className="p-2 font-mono">{p.folio}</td>
                          <td className="p-2">{p.razonSocial}<span className="block text-[10px] text-slate-500">{p.rut}</span></td>
                          <td className="p-2 text-right font-mono">{pesos(p.montoTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {r.compras.pendientes.some(p => p.aproximado) && <p className="text-[11px] text-slate-500 mt-1">* El SII no informó la fecha de recepción: el plazo se cuenta desde la fecha de emisión.</p>}
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h4 className="font-semibold text-slate-900 text-sm">Tus facturas emitidas en {r.periodo}</h4>
              <div className="flex flex-wrap gap-2 text-xs">
                {ORDEN_VENTA.map(e => {
                  const n = e === 'RECLAMADA' ? r.resumen.ventasReclamadas : e === 'EN_PLAZO' ? r.resumen.ventasEnPlazo : e === 'ACEPTADA' ? r.resumen.ventasAceptadas : r.resumen.ventasAceptadasPorPlazo;
                  return <span key={e} className={`px-2.5 py-1 rounded-lg font-semibold ${COLOR_VENTA[e]}`}>{ETIQUETA_VENTA[e]}: {n}</span>;
                })}
              </div>
              {ventas.length === 0 ? (
                <p className="text-xs text-slate-500">No hay facturas emitidas en {r.periodo}.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="p-2">Estado</th><th className="p-2">Fecha</th><th className="p-2">Documento</th><th className="p-2">Folio</th><th className="p-2">Cliente</th><th className="p-2 text-right">Total</th>
                    </tr></thead>
                    <tbody>
                      {ventas.map(v => (
                        <tr key={`${v.tipo}|${v.folio}`} className="border-b border-slate-100">
                          <td className="p-2">
                            <span className={`px-2 py-0.5 rounded-full font-semibold whitespace-nowrap ${COLOR_VENTA[v.estado]}`}>{ETIQUETA_VENTA[v.estado]}</span>
                            {v.estado === 'EN_PLAZO' && <span className="block text-[10px] text-slate-500 mt-0.5">{textoPlazo(v.diasRestantes)} al cliente</span>}
                            {v.leyenda && <span className="block text-[10px] text-slate-500 mt-0.5">{v.leyenda}</span>}
                          </td>
                          <td className="p-2 font-mono whitespace-nowrap">{fecha(v.fechaEmision)}</td>
                          <td className="p-2">{v.nombreTipo}</td>
                          <td className="p-2 font-mono">{v.folio}</td>
                          <td className="p-2">{v.razonSocial}<span className="block text-[10px] text-slate-500">{v.rut}</span></td>
                          <td className="p-2 text-right font-mono">{pesos(v.montoTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {r.compras.reclamadas.length > 0 && (
              <section className="space-y-2">
                <h4 className="font-semibold text-slate-900 text-sm">Compras reclamadas en {r.periodo}</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="p-2">Reclamada el</th><th className="p-2">Documento</th><th className="p-2">Folio</th><th className="p-2">Proveedor</th><th className="p-2 text-right">Total</th>
                    </tr></thead>
                    <tbody>
                      {r.compras.reclamadas.map(c => (
                        <tr key={`${c.tipo}|${c.rut}|${c.folio}`} className="border-b border-slate-100">
                          <td className="p-2 font-mono">{fecha(c.fechaReclamo)}</td>
                          <td className="p-2">{c.nombreTipo}</td>
                          <td className="p-2 font-mono">{c.folio}</td>
                          <td className="p-2">{c.razonSocial}<span className="block text-[10px] text-slate-500">{c.rut}</span></td>
                          <td className="p-2 text-right font-mono">{pesos(c.montoTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
