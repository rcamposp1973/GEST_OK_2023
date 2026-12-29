import React, { useMemo, useState } from 'react';
import type { ChartOfAccount, Company, Voucher, VoucherLine } from '../types';
import { useCalces } from '../hooks/useCalces';
import { saldosDocumentos } from '../utils/saldoDocumentos';
import { getOrganizedPaymentAccounts } from '../utils/paymentAccountUtils';
import { registrarAsiento } from '../servicios/finanzas';
import { formatearRut } from '../utils/rutFormato';

// TESORERÍA · Pago de remuneraciones: lo que se debe a cada trabajador según la centralización (líquido por
// trabajador y mes) menos lo ya pagado. Registrar el pago genera un egreso por Finanzas que rebaja a cada uno.

const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-CL');

interface Pendiente { clave: string; rut: string; nombre: string; ref: string; periodo: string; saldo: number }

export default function PagoRemuneracionesView({ studyId, company, vouchers, accounts, sueldosPorPagarAccountId, onRegistrado, onOpenVoucher }: {
  studyId: string;
  company: Company;
  vouchers: Voucher[];
  accounts: ChartOfAccount[];
  sueldosPorPagarAccountId?: string;
  onRegistrado?: () => void;
  onOpenVoucher?: (id: string) => void;
}) {
  const cuenta = accounts.find(a => a.id === sueldosPorPagarAccountId);
  const bancos = useMemo(() => getOrganizedPaymentAccounts(accounts, company.customPaymentAccountIds || []).availableForSelection, [accounts, company.customPaymentAccountIds]);
  const [bancoId, setBancoId] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }));
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [grabando, setGrabando] = useState(false);
  const [ultimo, setUltimo] = useState<{ id: string; numero: number } | null>(null);

  const { calces, error: errorCalces } = useCalces(studyId, company.id, vouchers);
  const pendientes: Pendiente[] = useMemo(() => {
    if (!cuenta || !calces) return [];
    const nombres = new Map<string, string>();
    vouchers.forEach(v => v.lines?.forEach(l => { if (l.accountId === cuenta.id && l.auxiliaryRut && l.auxiliaryName) nombres.set(String(l.auxiliaryRut).replace(/[^0-9kK]/g, '').toUpperCase().replace(/^0+/, ''), l.auxiliaryName); }));
    const refs = new Map<string, string>();
    vouchers.forEach(v => v.lines?.forEach(l => { if (l.accountId === cuenta.id && l.documentRef) refs.set(String(l.documentRef).replace(/\D/g, ''), String(l.documentRef)); }));
    const saldos = saldosDocumentos({ vouchers, accounts, matches: calces, lado: 'PAGAR', cuentaIds: [cuenta.id] });
    return [...saldos.values()]
      .filter(s => s.saldo > 0)
      .map(s => {
        const ref = refs.get(s.numero) || s.numero;
        const periodo = /^\d{6}$/.test(s.numero) ? `${s.numero.slice(4)}-${s.numero.slice(0, 4)}` : ref;
        return { clave: `${s.rut}|${s.numero}`, rut: s.rut, nombre: nombres.get(s.rut) || '', ref, periodo, saldo: s.saldo };
      })
      .sort((a, b) => a.ref.localeCompare(b.ref) || a.nombre.localeCompare(b.nombre));
  }, [vouchers, accounts, cuenta, calces]);

  const elegidos = pendientes.filter(p => sel[p.clave]);
  const total = elegidos.reduce((t, p) => t + p.saldo, 0);
  const banco = bancos.find(b => b.id === bancoId);

  const registrar = async () => {
    if (!cuenta || !banco || elegidos.length === 0) return;
    if (!confirm(`Se registrará el pago de ${elegidos.length} remuneración(es) por ${pesos(total)} desde ${banco.code} ${banco.name}, con fecha ${fecha.split('-').reverse().join('-')}.\n\n¿Continuar?`)) return;
    try {
      setGrabando(true);
      const lineas: VoucherLine[] = elegidos.map((p, i) => ({
        id: `pr-${i + 1}`, accountId: cuenta.id, accountCode: cuenta.code, accountName: cuenta.name,
        debit: p.saldo, credit: 0, gloss: `Pago remuneración ${p.periodo} · ${p.nombre}`.trim(),
        auxiliaryRut: formatearRut(p.rut), auxiliaryName: p.nombre, documentType: 'REMUNERACIONES', documentRef: p.ref,
      }));
      lineas.push({ id: 'pr-banco', accountId: banco.id, accountCode: banco.code, accountName: banco.name, debit: 0, credit: total, gloss: `Pago de remuneraciones (${elegidos.length})` });
      const r = await registrarAsiento({ studyId, companyId: company.id, maxNumeroLocal: vouchers.reduce((m, v) => Math.max(m, v.voucherNumber || 0), 0) }, {
        comprobante: {
          date: fecha, period: fecha.slice(0, 7), type: 'Egreso', gloss: `Pago de remuneraciones ${[...new Set(elegidos.map(p => p.periodo))].join(', ')}`,
          lines: lineas, totalDebit: total, totalCredit: total, status: 'Valido', origin: 'PAGO_REMUNERACIONES', creationMode: 'AUTOMATICO',
        } as any,
      });
      setUltimo({ id: r.id, numero: r.voucherNumber });
      setSel({});
      onRegistrado?.();
    } catch (err: any) {
      alert('No se registró el pago: ' + (err?.message || err));
    } finally {
      setGrabando(false);
    }
  };

  if (!cuenta) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
        <h3 className="text-sm font-bold text-slate-900">Pago de remuneraciones</h3>
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Falta definir la cuenta de remuneraciones por pagar en los Parámetros Maestros (la misma que usa la centralización de sueldos).
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Pago de remuneraciones</h3>
        <p className="text-xs text-slate-600">Líquidos por pagar a cada trabajador según la centralización, menos lo ya pagado. Cuenta {cuenta.code} {cuenta.name}.</p>
      </div>

      {ultimo && (
        <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-2">
          <span className="flex-1 min-w-0">Pago registrado en el comprobante N° {ultimo.numero}.</span>
          {onOpenVoucher && <button type="button" onClick={() => onOpenVoucher(ultimo.id)} className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 font-bold">Ver</button>}
        </div>
      )}

      {cuenta && !calces ? (
        <p className="text-xs text-slate-600">{errorCalces ? `No se pudieron leer las compensaciones (${errorCalces}). Actualiza la página.` : 'Leyendo las compensaciones…'}</p>
      ) : pendientes.length === 0 ? (
        <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">No hay remuneraciones pendientes de pago por trabajador. Las nóminas centralizadas antes de este cambio quedaron en una sola línea y se pagan como siempre.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-black uppercase text-slate-700 border-b border-slate-300">
                  <th className="p-2 w-8">
                    <input type="checkbox" aria-label="Elegir todos"
                      checked={elegidos.length === pendientes.length}
                      onChange={e => setSel(e.target.checked ? Object.fromEntries(pendientes.map(p => [p.clave, true])) : {})} />
                  </th>
                  <th className="p-2">Mes</th>
                  <th className="p-2">RUT</th>
                  <th className="p-2">Trabajador</th>
                  <th className="p-2 text-right">Por pagar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pendientes.map(p => (
                  <tr key={p.clave} className="hover:bg-slate-50">
                    <td className="p-2"><input type="checkbox" checked={!!sel[p.clave]} onChange={e => setSel(s => ({ ...s, [p.clave]: e.target.checked }))} aria-label={`Elegir ${p.nombre}`} /></td>
                    <td className="p-2 text-xs font-mono">{p.periodo}</td>
                    <td className="p-2 text-xs font-mono">{formatearRut(p.rut)}</td>
                    <td className="p-2 text-sm font-semibold text-slate-900">{p.nombre}</td>
                    <td className="p-2 text-right font-mono text-sm">{pesos(p.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-3">
            <label className="text-[11px] font-bold text-slate-600">Pagar desde
              <select value={bancoId} onChange={e => setBancoId(e.target.value)} className="block bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs min-w-[14rem]">
                <option value="">Elige la cuenta</option>
                {bancos.map(b => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}
              </select>
            </label>
            <label className="text-[11px] font-bold text-slate-600">Fecha del pago
              <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className="block bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs" />
            </label>
            <div className="text-xs flex-1 min-w-[10rem]">
              <span className="text-slate-500 font-semibold">{elegidos.length} elegido(s) · </span>
              <span className="font-mono font-bold text-slate-900">{pesos(total)}</span>
            </div>
            <button type="button" onClick={registrar} disabled={grabando || !banco || elegidos.length === 0 || !fecha}
              className="px-4 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-bold disabled:opacity-50">
              {grabando ? 'Registrando…' : 'Registrar pago'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
