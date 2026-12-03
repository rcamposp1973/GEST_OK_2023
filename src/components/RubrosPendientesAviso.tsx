import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ChartOfAccount, Voucher } from '../types';
import { cuentasSinRubro, opcionRubro, rubroSugerido } from '../utils/ifrsClassification';

/**
 * Aviso (solo en pantalla, no se imprime): cuentas con movimientos que aún no tienen su rubro IFRS asignado.
 * Mientras no se asigne, el informe las presenta con el rubro sugerido por el sistema.
 */
export function RubrosPendientesAviso({ accounts, vouchers, estado }: { accounts: ChartOfAccount[]; vouchers: Voucher[]; estado: 'ESF' | 'ER' }) {
  const [abierto, setAbierto] = useState(false);
  const pendientes = useMemo(() => {
    const usadas = new Set<string>();
    vouchers.forEach(v => {
      if (v.status === 'Anulado') return;
      (v.lines || []).forEach(l => {
        if (!(Number(l.debit) || 0) && !(Number(l.credit) || 0)) return;
        if (l.accountId) usadas.add(l.accountId);
        if (l.accountCode) usadas.add(l.accountCode);
      });
    });
    return cuentasSinRubro(accounts)
      .filter(a => usadas.has(a.id) || usadas.has(a.code))
      .map(a => ({ a, sugerido: opcionRubro(rubroSugerido(a)) }))
      .filter(x => x.sugerido && x.sugerido.estado === estado);
  }, [accounts, vouchers, estado]);

  if (pendientes.length === 0) return null;
  return (
    <div data-solo-trabajo className="bg-sky-50 border border-sky-200 rounded-xl text-xs">
      <button type="button" onClick={() => setAbierto(v => !v)} className="w-full flex items-center justify-between px-3 py-1.5 font-bold text-sky-900 cursor-pointer">
        <span className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          {pendientes.length} {pendientes.length === 1 ? 'cuenta con movimientos no tiene' : 'cuentas con movimientos no tienen'} rubro IFRS asignado; se presentan con el rubro sugerido.
        </span>
        <span className="text-[11px] font-semibold">{abierto ? 'Ocultar' : 'Ver cuáles'}</span>
      </button>
      {abierto && (
        <div className="px-3.5 pb-3 overflow-x-auto">
          <p className="text-[11px] text-sky-800 mb-2">
            Asígnalos en Plan de Cuentas: columna RUBRO IFRS o botón "Rubros sugeridos". Una vez asignado, el rubro manda sobre el código.
          </p>
          <table className="w-full text-left">
            <thead>
              <tr className="text-[10px] uppercase text-sky-900 border-b border-sky-200">
                <th className="py-1 pr-3">Código</th>
                <th className="py-1 pr-3">Cuenta</th>
                <th className="py-1">Rubro sugerido</th>
              </tr>
            </thead>
            <tbody>
              {pendientes.slice(0, 300).map(({ a, sugerido }) => (
                <tr key={a.id || a.code} className="border-b border-sky-100">
                  <td className="py-1 pr-3 font-mono">{a.code}</td>
                  <td className="py-1 pr-3">{a.name}</td>
                  <td className="py-1">{sugerido?.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
