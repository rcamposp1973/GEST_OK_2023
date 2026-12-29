import React, { useMemo, useState } from 'react';
import type { ChartOfAccount, Employee, Voucher } from '../types';
import { useCalces } from '../hooks/useCalces';
import { cuentaCorrientePersonal, TIPOS_DOC_PERSONAL, armarCuotas, sumarMeses, type TipoDocPersonal } from '../utils/cuentaPersonal';
import { otorgarDocumentoPersonal } from '../servicios/personal';

// PERSONAS · Cuenta corriente del personal: saldo por trabajador y por documento (préstamo, anticipo, sobregiro u otro pago),
// con su vencimiento. Los descuentos de la liquidación abonan solos al documento que vence primero (centralización).

const pesos = (n: number) => '$ ' + Math.round(n || 0).toLocaleString('es-CL');
const fecha = (f: string) => (/^\d{4}-\d{2}-\d{2}/.test(f || '') ? `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}` : '—');
const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function CuentaPersonalView({ studyId, companyId, vouchers, accounts, employees, cuentaControlId, onElegirCuentaControl, onActualizado, onOpenVoucher }: {
  studyId: string; companyId: string; vouchers: Voucher[]; accounts: ChartOfAccount[]; employees: Employee[];
  cuentaControlId?: string; onElegirCuentaControl: (id: string) => Promise<void> | void;
  onActualizado?: () => void; onOpenVoucher?: (id: string) => void;
}) {
  const hoy = hoyChile();
  const movibles = useMemo(() => accounts.filter(a => (a as any).isImputable !== false && (a as any).allowsMovement !== false && !(a as any).isGroup)
    .sort((a, b) => String(a.code).localeCompare(String(b.code))), [accounts]);
  const control = accounts.find(a => a.id === cuentaControlId);
  const { calces, error: errorCalces } = useCalces(studyId, companyId, vouchers);
  const cuenta = useMemo(() => (control && calces ? cuentaCorrientePersonal(vouchers, control.id, hoy, [], calces) : []), [vouchers, control, hoy, calces]);
  const [abierto, setAbierto] = useState<string>('');
  const [form, setForm] = useState<null | { rut: string; tipo: TipoDocPersonal; monto: string; fecha: string; cuotas: string; primerVencimiento: string; cuentaPagoId: string; glosa: string }>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const total = cuenta.reduce((s, t) => s + t.saldo, 0);
  const vencido = cuenta.reduce((s, t) => s + t.vencido, 0);

  const nuevo = () => {
    const sugerida = movibles.find(a => /banco/i.test(a.name)) || movibles.find(a => /caja/i.test(a.name));
    setForm({ rut: '', tipo: 'ANT', monto: '', fecha: hoy, cuotas: '1', primerVencimiento: sumarMeses(hoy, 1), cuentaPagoId: sugerida?.id || '', glosa: '' });
    setMsg(null);
  };

  const otorgar = async () => {
    if (!form || !control) return;
    const emp = employees.find(e => e.rut === form.rut);
    const pago = accounts.find(a => a.id === form.cuentaPagoId);
    const monto = Math.round(Number(String(form.monto).replace(/\./g, '').replace(',', '.')) || 0);
    if (!emp) return setMsg({ ok: false, texto: 'Elige el trabajador.' });
    if (!pago) return setMsg({ ok: false, texto: 'Elige la cuenta con que se paga (banco o caja).' });
    if (monto <= 0) return setMsg({ ok: false, texto: 'Indica un monto mayor que cero, en pesos.' });
    const cuotas = armarCuotas(monto, Number(form.cuotas) || 1, form.primerVencimiento);
    const detalle = cuotas.length > 1 ? `${cuotas.length} cuotas desde el ${fecha(form.primerVencimiento)}` : `vence el ${fecha(form.primerVencimiento)}`;
    if (!window.confirm(`Se registrará ${TIPOS_DOC_PERSONAL[form.tipo].toLowerCase()} a ${emp.name} por ${pesos(monto)} (${detalle}).\nComprobante: cargo a ${control.code} ${control.name} y abono a ${pago.code} ${pago.name}. ¿Continuar?`)) return;
    setTrabajando(true); setMsg(null);
    try {
      const r = await otorgarDocumentoPersonal({ studyId, companyId }, {
        rut: emp.rut, nombre: emp.name, tipo: form.tipo, monto, fecha: form.fecha, cuotas: Number(form.cuotas) || 1,
        primerVencimiento: form.primerVencimiento, glosa: form.glosa,
        cuentaControl: { id: control.id, code: control.code, name: control.name }, cuentaPago: { id: pago.id, code: pago.code, name: pago.name },
      });
      setMsg({ ok: true, texto: `Registrado: ${TIPOS_DOC_PERSONAL[form.tipo]} ${r.ref}, comprobante N° ${r.voucherNumber}.` });
      setForm(null);
      onActualizado?.();
    } catch (e: any) {
      setMsg({ ok: false, texto: e?.message || String(e) });
    } finally { setTrabajando(false); }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h3 className="text-sm font-bold text-slate-900">Cuenta corriente del personal</h3>
            <p className="text-xs text-slate-600">
              Préstamos, anticipos, sobregiros y otros pagos al trabajador en una sola cuenta, cada uno como documento con número y vencimiento.
              Al centralizar las remuneraciones, cada descuento abona al documento del trabajador que vence primero.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-600">
              Cuenta de control
              <select value={cuentaControlId || ''} onChange={e => onElegirCuentaControl(e.target.value)}
                className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white max-w-[18rem]">
                <option value="">Elegir cuenta…</option>
                {movibles.map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
              </select>
            </label>
            <button type="button" disabled={!control} onClick={nuevo} className="px-3 py-2 rounded-lg bg-blue-600 disabled:bg-slate-400 text-white text-xs font-bold">Nuevo documento</button>
          </div>
        </div>
        {!control && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">Elige la cuenta de control (por ejemplo, "Deudores del personal" o "Anticipos al personal"). Es la misma que usa la centralización de remuneraciones para los descuentos.</p>}
        {control && !calces && <p className="text-xs text-slate-600">{errorCalces ? `No se pudieron leer las compensaciones (${errorCalces}). Actualiza la página.` : 'Leyendo las compensaciones…'}</p>}
        {msg && <p className={`text-xs rounded-lg px-3 py-2 border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`} style={{ whiteSpace: 'pre-line' }}>{msg.texto}</p>}

        {form && (
          <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            <label className="lg:col-span-2">Trabajador
              <select value={form.rut} onChange={e => setForm({ ...form, rut: e.target.value })} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 bg-white">
                <option value="">Elegir…</option>
                {employees.filter(e => e.rut).sort((a, b) => a.name.localeCompare(b.name)).map(e => <option key={e.id} value={e.rut}>{e.name} · {e.rut}</option>)}
              </select>
            </label>
            <label>Tipo
              <select value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value as TipoDocPersonal })} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 bg-white">
                {(Object.keys(TIPOS_DOC_PERSONAL) as TipoDocPersonal[]).map(t => <option key={t} value={t}>{TIPOS_DOC_PERSONAL[t]}</option>)}
              </select>
            </label>
            <label>Monto ($)
              <input inputMode="numeric" value={form.monto} onChange={e => setForm({ ...form, monto: e.target.value })} placeholder="150.000" className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
            </label>
            <label>Fecha
              <input type="date" value={form.fecha} onChange={e => setForm({ ...form, fecha: e.target.value })} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
            </label>
            <label>N° de cuotas
              <input type="number" min={1} max={60} value={form.cuotas} onChange={e => setForm({ ...form, cuotas: e.target.value })} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
            </label>
            <label>Primer vencimiento
              <input type="date" value={form.primerVencimiento} onChange={e => setForm({ ...form, primerVencimiento: e.target.value })} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
            </label>
            <label>Se paga con
              <select value={form.cuentaPagoId} onChange={e => setForm({ ...form, cuentaPagoId: e.target.value })} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 bg-white">
                <option value="">Elegir cuenta…</option>
                {movibles.filter(a => a.id !== control?.id).map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
              </select>
            </label>
            <label className="sm:col-span-2 lg:col-span-3">Glosa (opcional)
              <input value={form.glosa} onChange={e => setForm({ ...form, glosa: e.target.value })} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
            </label>
            <div className="flex items-end gap-2">
              <button type="button" disabled={trabajando} onClick={otorgar} className="px-3 py-2 rounded-lg bg-blue-600 disabled:bg-slate-400 text-white font-bold">{trabajando ? 'Registrando…' : 'Registrar'}</button>
              <button type="button" onClick={() => setForm(null)} className="px-3 py-2 rounded-lg bg-white border border-slate-300 font-bold">Cancelar</button>
            </div>
          </div>
        )}

        {control && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold">Saldo de la cuenta: {pesos(total)}</span>
            <span className={`px-2.5 py-1 rounded-lg font-semibold ${vencido ? 'bg-rose-100 text-rose-800' : 'bg-slate-100'}`}>Vencido: {pesos(vencido)}</span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold">{cuenta.length} trabajador(es) con saldo</span>
          </div>
        )}
      </div>

      {control && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500 border-b border-slate-200">
              <th className="p-2">Trabajador</th><th className="p-2 text-right">Saldo</th><th className="p-2 text-right">Vencido</th><th className="p-2 text-right">Sin documento</th><th className="p-2">Documentos</th>
            </tr></thead>
            <tbody>
              {cuenta.length === 0 && <tr><td colSpan={5} className="p-3 text-slate-500">No hay saldos en la cuenta de control.</td></tr>}
              {cuenta.map(t => (
                <React.Fragment key={t.rut || t.nombre}>
                  <tr className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => setAbierto(abierto === t.rut ? '' : t.rut)}>
                    <td className="p-2"><span className="font-semibold text-slate-900">{t.nombre || '(sin nombre)'}</span><span className="block text-[10px] text-slate-500 font-mono">{t.rut || 'sin RUT'}</span></td>
                    <td className="p-2 text-right font-mono">{pesos(t.saldo)}</td>
                    <td className={`p-2 text-right font-mono ${t.vencido ? 'text-rose-700 font-semibold' : ''}`}>{pesos(t.vencido)}</td>
                    <td className="p-2 text-right font-mono text-slate-500">{t.sinDocumento ? pesos(t.sinDocumento) : '—'}</td>
                    <td className="p-2">{t.documentos.filter(d => d.saldo > 0).length} con saldo {abierto === t.rut ? '▲' : '▼'}</td>
                  </tr>
                  {abierto === t.rut && (
                    <tr className="bg-slate-50/60"><td colSpan={5} className="p-2">
                      <table className="w-full text-[11px]">
                        <thead><tr className="text-left text-slate-500">
                          <th className="p-1.5">Documento</th><th className="p-1.5">Fecha</th><th className="p-1.5 text-right">Otorgado</th><th className="p-1.5 text-right">Descontado</th><th className="p-1.5 text-right">Saldo</th><th className="p-1.5">Próximo vencimiento</th><th className="p-1.5">Movimientos</th>
                        </tr></thead>
                        <tbody>
                          {t.documentos.map(d => (
                            <tr key={d.ref} className="border-t border-slate-200 align-top">
                              <td className="p-1.5 font-semibold">{TIPOS_DOC_PERSONAL[d.tipo]} <span className="font-mono">{d.ref}</span></td>
                              <td className="p-1.5 font-mono">{fecha(d.fecha)}</td>
                              <td className="p-1.5 text-right font-mono">{pesos(d.cargos)}</td>
                              <td className="p-1.5 text-right font-mono">{pesos(d.abonos)}</td>
                              <td className="p-1.5 text-right font-mono font-semibold">{pesos(d.saldo)}</td>
                              <td className="p-1.5">{d.saldo > 0 ? <span className={d.diasVencido ? 'text-rose-700 font-semibold' : ''}>{fecha(d.vencimiento)}{d.diasVencido ? ` · vencido hace ${d.diasVencido} día(s)` : ''}</span> : <span className="text-emerald-700">Pagado</span>}</td>
                              <td className="p-1.5">
                                {d.movimientos.map((m, i) => (
                                  <button key={i} type="button" onClick={() => onOpenVoucher?.(m.voucherId)} className="block text-left text-blue-700 hover:underline">
                                    N° {m.voucherNumber} · {fecha(m.fecha)} · {m.cargo ? `+${pesos(m.cargo)}` : `−${pesos(m.abono)}`}
                                  </button>
                                ))}
                              </td>
                            </tr>
                          ))}
                          {t.sinDocumento !== 0 && (
                            <tr className="border-t border-slate-200"><td colSpan={7} className="p-1.5 text-slate-600">Movimientos sin documento (anteriores a esta regla): {pesos(t.sinDocumento)}</td></tr>
                          )}
                        </tbody>
                      </table>
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
