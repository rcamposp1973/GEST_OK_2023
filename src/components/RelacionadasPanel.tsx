import React, { useEffect, useMemo, useState } from 'react';
import type { Auxiliary, ChartOfAccount, RCVDocument, Voucher } from '../types';
import { informePorRut } from '../utils/informeRut';
import { TIPOS_RELACION, cuadrarConRelacionada, transaccionesConRelacionada, type TipoRelacion, type Cuadratura } from '../utils/relacionadas';
import { contabilidadDeOtraEmpresa, empresasDelEstudio, marcarRelacionada } from '../servicios/maestroRut';

// BASE COMÚN · Empresas y personas relacionadas (NIC 24): marca en el maestro, saldos y transacciones del período,
// y cuadratura con la contabilidad de la otra empresa cuando también se lleva en el estudio.

const pesos = (n: number) => (n < 0 ? '−$ ' : '$ ') + Math.abs(Math.round(n || 0)).toLocaleString('es-CL');
const limpiar = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

export default function RelacionadasPanel({ studyId, companyId, companyRut, auxiliares, vouchers, accounts, rcv, onActualizado }: {
  studyId: string; companyId: string; companyRut: string; auxiliares: Auxiliary[]; vouchers: Voucher[]; accounts: ChartOfAccount[]; rcv: RCVDocument[];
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
                const inf = informePorRut(vouchers, accounts, a.rut, hasta);
                const tr = transaccionesConRelacionada(rcv, a.rut, desde, hasta);
                const enEstudio = empresas.find(e => e.id !== companyId && limpiar(e.rut) === limpiar(a.rut));
                const cu = cuadros[a.id];
                return (
                  <tr key={a.id} className="border-b border-slate-100 align-top">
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
                    <td className="p-1.5"><button type="button" onClick={() => marcar(a, null)} className="text-slate-500 hover:text-rose-700">Quitar marca</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
