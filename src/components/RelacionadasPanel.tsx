import React, { useEffect, useMemo, useState } from 'react';
import type { Auxiliary, ChartOfAccount, RCVDocument, Voucher } from '../types';
import { informePorRut } from '../utils/informeRut';
import { TIPOS_RELACION, cuadrarConRelacionada, transaccionesConRelacionada, documentosSinEspejo, movimientosSinEspejo, lineasEspejo, type TipoRelacion, type Cuadratura, type DocSinEspejo, type MovimientoSinEspejo } from '../utils/relacionadas';
import { registrarAsiento } from '../servicios/finanzas';
import { contabilidadDeOtraEmpresa, empresasDelEstudio, marcarRelacionada } from '../servicios/maestroRut';

// BASE COMÚN · Empresas y personas relacionadas (NIC 24): marca en el maestro, saldos y transacciones del período,
// y cuadratura con la contabilidad de la otra empresa cuando también se lleva en el estudio.

const pesos = (n: number) => (n < 0 ? '−$ ' : '$ ') + Math.abs(Math.round(n || 0)).toLocaleString('es-CL');
const NOMBRES_DTE: Record<string, string> = { '33': 'Factura', '34': 'Factura exenta', '46': 'Factura de compra', '56': 'Nota de débito', '61': 'Nota de crédito', '110': 'Factura de exportación', '111': 'Nota de débito de exportación', '112': 'Nota de crédito de exportación' };
const formatChileanDteType = (t: string) => NOMBRES_DTE[String(t)] || `Tipo ${t}`;
const limpiar = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

export default function RelacionadasPanel({ studyId, companyId, companyRut, companyName = '', auxiliares, vouchers, accounts, rcv, onActualizado }: {
  studyId: string; companyId: string; companyRut: string; companyName?: string; auxiliares: Auxiliary[]; vouchers: Voucher[]; accounts: ChartOfAccount[]; rcv: RCVDocument[];
  onActualizado?: () => void;
}) {
  const anio = new Date().getFullYear();
  const [desde, setDesde] = useState(`${anio}-01-01`);
  const [hasta, setHasta] = useState(`${anio}-12-31`);
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState<TipoRelacion>('MISMA_CONTROLADORA');
  const [empresas, setEmpresas] = useState<{ id: string; name: string; rut: string }[]>([]);
  const [cuadros, setCuadros] = useState<Record<string, Cuadratura | string>>({});
  const [msg, setMsg] = useState('');
  const ctx = { studyId, companyId };
  // Espejo con la otra empresa: lo que tengo con ella y no está en su contabilidad
  type Espejo = { otraId: string; otraNombre: string; docs: DocSinEspejo[]; movs: MovimientoSinEspejo[]; cuentas: ChartOfAccount[]; susVouchers: Voucher[] };
  const [espejos, setEspejos] = useState<Record<string, Espejo | string>>({});
  const [eleccion, setEleccion] = useState<Record<string, { rel: string; contra: string }>>({});
  const [grabando, setGrabando] = useState('');

  const verEspejo = async (a: Auxiliary) => {
    const otra = empresas.find(e => e.id !== companyId && limpiar(e.rut) === limpiar(a.rut));
    if (!otra) return;
    setEspejos(x => ({ ...x, [a.id]: 'Leyendo la contabilidad de la otra empresa…' }));
    try {
      const su = await contabilidadDeOtraEmpresa(studyId, otra.id);
      const docs = documentosSinEspejo(rcv, su.rcv as any, a.rut, companyRut, desde, hasta);
      const movs = movimientosSinEspejo(vouchers, su.vouchers as any, a.rut, companyRut, desde, hasta);
      setEspejos(x => ({ ...x, [a.id]: { otraId: otra.id, otraNombre: otra.name, docs, movs, cuentas: (su.accounts as ChartOfAccount[]).filter(c => c.isImputable !== false).sort((p, q) => p.code.localeCompare(q.code)), susVouchers: su.vouchers as any } }));
    } catch (e: any) {
      setEspejos(x => ({ ...x, [a.id]: `No se pudo leer la contabilidad de ${otra.name}: ${e?.message || e}` }));
    }
  };

  const registrarEspejo = async (a: Auxiliary, e: Espejo, m: MovimientoSinEspejo) => {
    const k = `${m.voucherId}_${m.accountId}_${m.monto}`;
    const el = eleccion[k] || { rel: '', contra: '' };
    // Por defecto, su cuenta con el mismo código que la nuestra
    const relId = el.rel || e.cuentas.find(c => c.code === m.accountCode)?.id || '';
    const rel = e.cuentas.find(c => c.id === relId), contra = e.cuentas.find(c => c.id === el.contra);
    if (!rel || !contra) { alert('Elige en la otra empresa la cuenta con la relacionada y la contrapartida (por ejemplo, su banco).'); return; }
    const monto = Math.abs(m.monto);
    if (!window.confirm(`Se registrará en ${e.otraNombre} el espejo del comprobante N° ${m.voucherNumber} (${m.fecha.split('-').reverse().join('-')}) por $${monto.toLocaleString('es-CL')}:\n\n• ${rel.code} ${rel.name} (con RUT ${companyRut})\n• ${contra.code} ${contra.name}\n\n¿Continuar?`)) return;
    try {
      setGrabando(k);
      const lineas = lineasEspejo(m, rel, contra, companyRut, companyName, companyName || 'la relacionada');
      const r = await registrarAsiento({ studyId, companyId: e.otraId, maxNumeroLocal: e.susVouchers.reduce((mx, v) => Math.max(mx, v.voucherNumber || 0), 0) }, {
        comprobante: { date: m.fecha, period: m.fecha.slice(0, 7), type: 'Traspaso', gloss: `Espejo de ${companyName || 'relacionada'} N° ${m.voucherNumber}`, lines: lineas, totalDebit: monto, totalCredit: monto, status: 'Valido', origin: 'ESPEJO_RELACIONADA', creationMode: 'AUTOMATICO' } as any,
      });
      setEspejos(x => ({ ...x, [a.id]: { ...e, movs: e.movs.filter(y => y !== m) } }));
      setMsg(`Registrado en ${e.otraNombre}: comprobante N° ${r.voucherNumber}.`);
    } catch (err: any) {
      alert(`No se registró el espejo: ${err?.message || err}`);
    } finally {
      setGrabando('');
    }
  };

  useEffect(() => { empresasDelEstudio(studyId).then(setEmpresas).catch(() => setEmpresas([])); }, [studyId]);

  const relacionadas = auxiliares.filter(a => a.relacionada);
  const candidatos = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const k = limpiar(t);
    return auxiliares.filter(a => !a.relacionada && (String(a.name || '').toLowerCase().includes(t) || (k.length >= 3 && limpiar(a.rut).includes(k)))).slice(0, 8);
  }, [q, auxiliares]);
  // Empresas del estudio que aparecen en el maestro y aún no están marcadas: sugerencia
  const sugeridas = useMemo(() => auxiliares.filter(a => !a.relacionada && empresas.some(e => e.id !== companyId && limpiar(e.rut) === limpiar(a.rut))), [auxiliares, empresas, companyId]);

  const marcar = async (a: Auxiliary, t: TipoRelacion | null) => {
    setMsg('');
    try {
      await marcarRelacionada(ctx, a.id, t ? { tipo: t, desde: new Date().toISOString().slice(0, 10) } : null);
      setMsg(t ? `${a.name} quedó marcada como relacionada (${TIPOS_RELACION[t]}).` : `${a.name} ya no está marcada como relacionada.`);
      setQ('');
      onActualizado?.();
    } catch (e: any) { setMsg(`No se pudo guardar: ${e?.message || e}`); }
  };

  const cuadrar = async (a: Auxiliary) => {
    const otra = empresas.find(e => e.id !== companyId && limpiar(e.rut) === limpiar(a.rut));
    if (!otra) return;
    setCuadros(c => ({ ...c, [a.id]: 'Leyendo la contabilidad de la otra empresa…' }));
    try {
      const su = await contabilidadDeOtraEmpresa(studyId, otra.id);
      const nuestro = informePorRut(vouchers, accounts, a.rut, hasta);
      const suyo = informePorRut(su.vouchers as any, su.accounts as any, companyRut, hasta);
      setCuadros(c => ({ ...c, [a.id]: cuadrarConRelacionada(nuestro, suyo) }));
    } catch (e: any) {
      setCuadros(c => ({ ...c, [a.id]: `No se pudo leer la contabilidad de ${otra.name}: ${e?.message || e}` }));
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Partes relacionadas</h3>
        <p className="text-xs text-slate-600">Marca en el maestro las empresas y personas relacionadas (NIC 24). Para cada una ves sus saldos y lo que se les vendió y compró en el período; si la otra empresa también está en tu estudio, puedes cuadrar los saldos con su contabilidad (lo que una tiene por cobrar, la otra debe tenerlo por pagar).</p>
      </div>

      <div className="flex flex-wrap items-end gap-2 text-xs">
        <div className="relative w-full sm:w-72">
          <label>Agregar relacionada (RUT o nombre del maestro)
            <input value={q} onChange={e => setQ(e.target.value)} className="block w-full mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" />
          </label>
          {candidatos.length > 0 && (
            <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg">
              {candidatos.map(a => (
                <button key={a.id} type="button" onClick={() => marcar(a, tipo)} className="block w-full text-left px-2.5 py-1.5 hover:bg-sky-50">
                  <span className="font-mono">{a.rut}</span> · {a.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <label>Tipo de relación
          <select value={tipo} onChange={e => setTipo(e.target.value as TipoRelacion)} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 bg-white">
            {(Object.keys(TIPOS_RELACION) as TipoRelacion[]).map(t => <option key={t} value={t}>{TIPOS_RELACION[t]}</option>)}
          </select>
        </label>
        <label>Período desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" /></label>
        <label>hasta<input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5" /></label>
      </div>
      {msg && <p className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">{msg}</p>}

      {sugeridas.length > 0 && (
        <div className="text-xs bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
          <p className="text-sky-900 mb-1">Estas empresas de tu estudio aparecen en el maestro y no están marcadas como relacionadas:</p>
          {sugeridas.map(a => (
            <span key={a.id} className="inline-flex items-center gap-1 mr-2 mb-1">
              <span className="font-mono">{a.rut}</span> {a.name}
              <button type="button" onClick={() => marcar(a, tipo)} className="px-2 py-0.5 rounded bg-sky-600 text-white font-semibold">Marcar como {TIPOS_RELACION[tipo].toLowerCase()}</button>
            </span>
          ))}
        </div>
      )}

      {relacionadas.length === 0 ? <p className="text-xs text-slate-500">No hay partes relacionadas marcadas.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500 border-b border-slate-200">
              <th className="p-1.5">Relacionada</th><th className="p-1.5 text-right">Por cobrar</th><th className="p-1.5 text-right">Por pagar</th><th className="p-1.5 text-right">Ventas del período</th><th className="p-1.5 text-right">Compras del período</th><th className="p-1.5">Cuadratura con su contabilidad</th><th className="p-1.5"></th>
            </tr></thead>
            <tbody>
              {relacionadas.map(a => {
                const inf = informePorRut(vouchers, accounts, a.rut, hasta, '', { soloSaldos: true });
                const tr = transaccionesConRelacionada(rcv, a.rut, desde, hasta);
                const enEstudio = empresas.find(e => e.id !== companyId && limpiar(e.rut) === limpiar(a.rut));
                const cu = cuadros[a.id];
                return (
                  <React.Fragment key={a.id}>
                  <tr className="border-b border-slate-100 align-top">
                    <td className="p-1.5"><span className="font-semibold">{a.name}</span><span className="block font-mono text-[10px] text-slate-500">{a.rut} · {TIPOS_RELACION[a.relacionada!.tipo]}</span></td>
                    <td className="p-1.5 text-right font-mono">{pesos(inf.porCobrar)}</td>
                    <td className="p-1.5 text-right font-mono">{pesos(inf.porPagar)}</td>
                    <td className="p-1.5 text-right font-mono">{pesos(tr.ventas - tr.notasVentas)}</td>
                    <td className="p-1.5 text-right font-mono">{pesos(tr.compras - tr.notasCompras)}</td>
                    <td className="p-1.5">
                      {!enEstudio ? <span className="text-slate-400">No está en tu estudio</span>
                        : !cu ? <button type="button" onClick={() => cuadrar(a)} className="text-sky-700 font-semibold hover:underline">Cuadrar con {enEstudio.name}</button>
                        : typeof cu === 'string' ? <span className="text-slate-600">{cu}</span>
                        : cu.cuadra ? <span className="text-emerald-700 font-semibold">Cuadra al {hasta.split('-').reverse().join('-')}</span>
                        : <span className="text-rose-700">
                            {cu.difCobrar !== 0 && <span className="block">Por cobrar {pesos(cu.nuestroPorCobrar)} vs. por pagar en ella {pesos(cu.suyoPorPagar)} (dif. {pesos(cu.difCobrar)})</span>}
                            {cu.difPagar !== 0 && <span className="block">Por pagar {pesos(cu.nuestroPorPagar)} vs. por cobrar en ella {pesos(cu.suyoPorCobrar)} (dif. {pesos(cu.difPagar)})</span>}
                          </span>}
                    </td>
                    <td className="p-1.5 whitespace-nowrap">
                      {enEstudio && <button type="button" onClick={() => verEspejo(a)} className="block text-sky-700 font-semibold hover:underline mb-1">Ver espejo</button>}
                      <button type="button" onClick={() => marcar(a, null)} className="text-slate-500 hover:text-rose-700">Quitar marca</button>
                    </td>
                  </tr>
                  {espejos[a.id] && (
                    <tr className="border-b border-slate-200 bg-slate-50/60">
                      <td colSpan={7} className="p-2">
                        {typeof espejos[a.id] === 'string' ? <span className="text-slate-600">{espejos[a.id] as string}</span> : (() => {
                          const e = espejos[a.id] as Espejo;
                          return (
                            <div className="space-y-2">
                              <p className="font-semibold text-slate-800">Lo que tengo con {a.name} y no está en la contabilidad de {e.otraNombre} ({desde.split('-').reverse().join('-')} al {hasta.split('-').reverse().join('-')})</p>
                              {e.docs.length === 0 && e.movs.length === 0 && <p className="text-emerald-700 font-semibold">Todo tiene su espejo.</p>}
                              {e.docs.length > 0 && (
                                <div>
                                  <p className="text-slate-700">Documentos que faltan en su RCV ({e.docs.length}). Se arreglan sincronizando el RCV de {e.otraNombre}; si siguen faltando, revisa el documento en el SII:</p>
                                  <ul className="list-disc pl-5">
                                    {e.docs.slice(0, 20).map(d => <li key={`${d.lado}_${d.tipoDoc}_${d.folio}`}>{d.lado === 'Venta' ? 'Mi venta (su compra)' : 'Mi compra (su venta)'}: {formatChileanDteType(d.tipoDoc)} folio {d.folio} del {d.fecha.split('-').reverse().join('-')} por ${d.monto.toLocaleString('es-CL')}</li>)}
                                  </ul>
                                </div>
                              )}
                              {e.movs.length > 0 && (
                                <div className="space-y-1.5">
                                  <p className="text-slate-700">Movimientos sin espejo en {e.otraNombre} ({e.movs.length}): traspasos, préstamos o cuenta corriente.</p>
                                  {e.movs.map(m => {
                                    const k = `${m.voucherId}_${m.accountId}_${m.monto}`;
                                    const el = eleccion[k] || { rel: e.cuentas.find(c => c.code === m.accountCode)?.id || '', contra: '' };
                                    return (
                                      <div key={k} className="flex flex-wrap items-end gap-2 bg-white border border-slate-200 rounded-lg p-2">
                                        <div className="min-w-[14rem] flex-1">
                                          <span className="font-mono">N° {m.voucherNumber}</span> · {m.fecha.split('-').reverse().join('-')} · {m.accountCode} {m.accountName}
                                          <span className="block text-slate-500">{m.glosa}</span>
                                          <span className={`font-mono font-bold ${m.monto > 0 ? 'text-slate-900' : 'text-rose-700'}`}>{m.monto > 0 ? 'Cargo' : 'Abono'} ${Math.abs(m.monto).toLocaleString('es-CL')}</span>
                                        </div>
                                        <label>En {e.otraNombre}: cuenta con {companyName || 'nosotros'}
                                          <select value={el.rel} onChange={ev => setEleccion(x => ({ ...x, [k]: { ...el, rel: ev.target.value } }))} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1 bg-white max-w-[16rem]">
                                            <option value="">Elegir</option>
                                            {e.cuentas.map(c => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
                                          </select>
                                        </label>
                                        <label>Contrapartida
                                          <select value={el.contra} onChange={ev => setEleccion(x => ({ ...x, [k]: { ...el, contra: ev.target.value } }))} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1 bg-white max-w-[16rem]">
                                            <option value="">Elegir (p. ej. su banco)</option>
                                            {e.cuentas.map(c => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
                                          </select>
                                        </label>
                                        <button type="button" disabled={grabando === k || !el.rel || !el.contra} onClick={() => { setEleccion(x => ({ ...x, [k]: el })); registrarEspejo(a, e, m); }}
                                          className="px-3 py-1.5 rounded-lg bg-sky-700 text-white font-bold disabled:opacity-50">{grabando === k ? 'Registrando…' : `Registrar en ${e.otraNombre}`}</button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
