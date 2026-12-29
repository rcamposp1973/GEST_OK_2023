import React, { useMemo, useState } from 'react';
import type { Auxiliary, ChartOfAccount, Voucher } from '../types';
import { useCalces } from '../hooks/useCalces';
import { informePorRut, rutsConDosLados } from '../utils/informeRut';

// BASE COMÚN · Estado de cuenta por RUT: todas las cuentas de un RUT juntas (por cobrar y por pagar por separado).

const pesos = (n: number) => (n < 0 ? '−$ ' : '$ ') + Math.abs(Math.round(n || 0)).toLocaleString('es-CL');
const fecha = (f: string) => (/^\d{4}-\d{2}-\d{2}/.test(f || '') ? `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}` : '—');
const limpiar = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

export default function EstadoCuentaRutPanel({ studyId, companyId, vouchers, accounts, auxiliares }: { studyId: string; companyId: string; vouchers: Voucher[]; accounts: ChartOfAccount[]; auxiliares: Auxiliary[] }) {
  const { calces, error } = useCalces(studyId, companyId, vouchers);
  const [q, setQ] = useState('');
  const [rut, setRut] = useState('');
  const [hasta, setHasta] = useState('');
  const dos = useMemo(() => rutsConDosLados(vouchers, accounts), [vouchers, accounts]);
  const opciones = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const k = limpiar(t);
    return auxiliares.filter(a => String(a.name || '').toLowerCase().includes(t) || (k.length >= 3 && limpiar(a.rut).includes(k))).slice(0, 8);
  }, [q, auxiliares]);
  const ficha = auxiliares.find(a => limpiar(a.rut) === limpiar(rut));
  const inf = useMemo(() => (rut && calces ? informePorRut(vouchers, accounts, rut, hasta || '9999-12-31', ficha?.name || '', { matches: calces }) : null), [calces, vouchers, accounts, rut, hasta, ficha]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Estado de cuenta por RUT</h3>
        <p className="text-xs text-slate-600">Todas las cuentas de un RUT juntas: lo que te debe (cliente) y lo que le debes (proveedor), cada una con su saldo y documentos pendientes. No se compensan entre sí; el neto es solo informativo.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <div className="relative w-full sm:w-80">
          <label>Buscar RUT o nombre
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="76.123.456-7 o razón social" className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
          </label>
          {opciones.length > 0 && (
            <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg">
              {opciones.map(a => (
                <button key={a.id} type="button" onClick={() => { setRut(a.rut); setQ(''); }} className="block w-full text-left px-2.5 py-1.5 hover:bg-sky-50">
                  <span className="font-mono">{a.rut}</span> · {a.name} <span className="text-slate-500">[{a.role}]</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <label>Saldos al
          <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
        </label>
      </div>

      {!inf && dos.length > 0 && (
        <div className="text-xs">
          <p className="text-slate-600 mb-1">RUT que hoy son cliente y proveedor a la vez ({dos.length}):</p>
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
            {dos.map(d => (
              <li key={d.rut}>
                <button type="button" onClick={() => setRut(d.rut)} className="w-full text-left px-3 py-1.5 hover:bg-slate-50">
                  <span className="font-mono font-semibold">{d.rut}</span> · {d.nombre || '(sin nombre)'} · por cobrar {pesos(d.porCobrar)} · por pagar {pesos(d.porPagar)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rut && !calces && <p className="text-xs text-slate-600">{error ? `No se pudieron leer las compensaciones (${error}). Actualiza la página.` : 'Leyendo las compensaciones…'}</p>}
      {inf && (
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold">{inf.rut}</span><span className="font-semibold text-slate-900">{inf.nombre || ficha?.name || ''}</span>
            {ficha && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{ficha.role}</span>}
            <button type="button" onClick={() => setRut('')} className="ml-auto text-sky-700 hover:underline">Cerrar</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold">Por cobrar: {pesos(inf.porCobrar)}</span>
            <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 font-semibold">Por pagar: {pesos(inf.porPagar)}</span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">Neto (informativo, no se compensa): {pesos(inf.netoInformativo)}</span>
          </div>
          {inf.cuentas.length === 0 && <p className="text-slate-500">Este RUT no tiene movimientos.</p>}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="p-1.5">Cuenta</th><th className="p-1.5 text-right">Cargos</th><th className="p-1.5 text-right">Abonos</th><th className="p-1.5 text-right">Saldo</th><th className="p-1.5">Documentos pendientes</th>
              </tr></thead>
              <tbody>
                {inf.cuentas.map(c => (
                  <tr key={c.accountId} className="border-b border-slate-100 align-top">
                    <td className="p-1.5"><span className="font-mono">{c.code}</span> {c.name}<span className="block text-[10px] text-slate-500">{c.lado === 'POR_COBRAR' ? 'por cobrar' : c.lado === 'POR_PAGAR' ? 'por pagar' : c.type === 'Ingreso' || c.type === 'Gasto' ? 'resultado' : 'saldada'}</span></td>
                    <td className="p-1.5 text-right font-mono">{pesos(c.cargos)}</td>
                    <td className="p-1.5 text-right font-mono">{pesos(c.abonos)}</td>
                    <td className={`p-1.5 text-right font-mono font-semibold ${c.lado === 'POR_COBRAR' ? 'text-emerald-800' : c.lado === 'POR_PAGAR' ? 'text-rose-800' : ''}`}>{pesos(c.saldo)}</td>
                    <td className="p-1.5">
                      {c.documentos.length === 0 ? <span className="text-slate-400">—</span> : c.documentos.slice(0, 12).map(d => (
                        <span key={`${d.tipo}|${d.ref}|${d.fecha}`} className="block font-mono text-[11px]">{d.tipo ? `${d.tipo} ` : ''}{d.ref} · {fecha(d.fecha)}{d.vencimiento ? ` · vence ${fecha(d.vencimiento)}` : ''} · {pesos(d.saldo)}</span>
                      ))}
                      {c.documentos.length > 12 && <span className="text-slate-500">y {c.documentos.length - 12} más</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
