import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { FiscalPeriodYear, Voucher } from '../types';
import { checkIsPeriodClosed } from '../utils/periodUtils';
import { formatearRut } from '../utils/rutFormato';
import {
  armarLineas, bloqueosDelLote, calcesAfectados, lineasCandidatas,
  type CalceAfectado, type CambiosUpgrade, type CuentaPlan, type FiltroUpgrade, type LineaUpgrade,
} from '../utils/upgradeContable';
import { aplicarUpgradeContable, deshacerUpgradeContable } from '../servicios/finanzas';

interface Props {
  studyId: string;
  company: { id: string; name?: string };
  accounts: CuentaPlan[];
  vouchers: Voucher[];
  auxiliaries: { id: string; rut: string; name: string }[];
  costCenters?: { id: string; code: string; name: string }[];
  expenseItems?: { id: string; code: string; name: string }[];
  fiscalYears: FiscalPeriodYear[];
  esAdministrador: boolean;
  onRefresh: () => Promise<void> | void;
}

const clp = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CL')}`;
const fecha = (s?: string) => String(s || '').slice(0, 10).split('-').reverse().join('/');
const TIPOS_DOC = ['33', '34', '61', '56', '46', 'BHE', '30', '35', '39', '41', '48', '110', '112', 'ANTICIPO', 'PRESTAMO', 'SOBREGIRO', 'CREDITO', 'OTRO'];
type Modo = 'igual' | 'cambiar' | 'quitar';

export default function UpgradeContableView({ studyId, company, accounts, vouchers, auxiliaries, costCenters = [], expenseItems = [], fiscalYears, esAdministrador, onRefresh }: Props) {
  const [asignada, setAsignada] = useState<boolean | null>(null);
  const [pestana, setPestana] = useState<'nuevo' | 'historial'>('nuevo');
  const hoy = new Date().toISOString().slice(0, 7);
  const [filtro, setFiltro] = useState<FiltroUpgrade>({ cuentaId: '', desde: hoy, hasta: hoy });
  const [excluidas, setExcluidas] = useState<Set<string>>(new Set());
  // Cambios: cada campo con su modo (no cambiar / cambiar a / quitar)
  const [modo, setModo] = useState<Record<string, Modo>>({});
  const [valor, setValor] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState<{ lineas: LineaUpgrade[]; calces: CalceAfectado[]; bloqueos: string[] } | null>(null);
  const [motivo, setMotivo] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [historial, setHistorial] = useState<any[]>([]);

  const uid = auth.currentUser?.uid || '';
  const companyPath = ['studies', studyId, 'companies', company.id] as const;
  const periodoCerrado = (p: string) => { const r = checkIsPeriodClosed(p, fiscalYears); return r.isClosed ? (r.errorMsg || `El período ${p} está cerrado.`) : null; };

  // Requisito: administrador del estudio con la empresa asignada
  useEffect(() => {
    if (!esAdministrador || !uid) { setAsignada(false); return; }
    getDocs(query(collection(db, 'studies', studyId, 'assignments'), where('userId', '==', uid), where('companyId', '==', company.id)))
      .then(s => setAsignada(!s.empty)).catch(() => setAsignada(false));
  }, [esAdministrador, uid, studyId, company.id]);

  const cargarHistorial = async () => {
    try {
      const s = await getDocs(collection(db, ...companyPath, 'upgradesContables'));
      setHistorial(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))));
    } catch { setHistorial([]); }
  };
  useEffect(() => { if (pestana === 'historial' && asignada) cargarHistorial(); }, [pestana, asignada]);

  const imputables = useMemo(() => accounts.filter(a => a.isImputable !== false).sort((a, b) => a.code.localeCompare(b.code)), [accounts]);
  const candidatas = useMemo(() => (filtro.cuentaId ? lineasCandidatas(vouchers as any[], filtro) : []), [vouchers, filtro]);
  useEffect(() => { setExcluidas(new Set()); setRevision(null); }, [filtro]);

  const cambios: CambiosUpgrade = useMemo(() => {
    const c: CambiosUpgrade = {};
    const tomar = (k: keyof CambiosUpgrade) => { if (modo[k] === 'cambiar' && valor[k]) (c as any)[k] = valor[k]; else if (modo[k] === 'quitar') (c as any)[k] = ''; };
    (['cuentaId', 'auxiliaryRut', 'documentType', 'documentRef', 'dueDate', 'costCenter', 'expenseItem', 'gloss'] as (keyof CambiosUpgrade)[]).forEach(tomar);
    if (c.auxiliaryRut) c.auxiliaryName = auxiliaries.find(a => a.rut === c.auxiliaryRut)?.name || '';
    return c;
  }, [modo, valor, auxiliaries]);
  const hayCambios = Object.keys(cambios).some(k => k !== 'auxiliaryName');
  useEffect(() => { setRevision(null); }, [cambios, excluidas]);

  const seleccionadas = candidatas.filter(x => !excluidas.has(`${x.v.id}_${x.i}`));

  const revisar = async () => {
    setMensaje(null); setTrabajando(true);
    try {
      const lineas = armarLineas(seleccionadas, cambios, accounts);
      const [m, r] = await Promise.all([
        getDocs(collection(db, ...companyPath, 'accountMatches')),
        getDocs(collection(db, ...companyPath, 'bankReconciliations')),
      ]);
      const matches = m.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(x => x.status !== 'DESCALZADO');
      const recs = r.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      const calces = calcesAfectados(lineas, matches, recs, vouchers as any[], periodoCerrado);
      setRevision({ lineas, calces, bloqueos: bloqueosDelLote(lineas, calces, periodoCerrado) });
    } catch (e: any) {
      setMensaje({ tipo: 'error', texto: `No pude revisar: ${e?.message || e}` });
    } finally { setTrabajando(false); }
  };

  const aplicar = async () => {
    if (!revision || revision.bloqueos.length || !motivo.trim() || !revision.lineas.length) return;
    const otroMes = revision.calces.filter(c => c.otroMes);
    const aviso = `Se corregirán ${revision.lineas.length} línea(s) en ${new Set(revision.lineas.map(l => l.voucherId)).size} comprobante(s).`
      + (revision.calces.length ? `\n\nSe deshacen ${revision.calces.length} calce(s)${otroMes.length ? `, ${otroMes.length} de ellos en otro mes` : ''}. Habrá que volver a hacerlos si corresponde.` : '')
      + `\n\nMontos y fechas no cambian. ¿Aplicar el upgrade?`;
    if (!window.confirm(aviso)) return;
    setTrabajando(true); setMensaje(null);
    try {
      await aplicarUpgradeContable({ studyId, companyId: company.id }, {
        motivo,
        lineas: revision.lineas.map(l => ({ voucherId: l.voucherId, voucherNumber: l.voucherNumber, lineIndex: l.lineIndex, antes: l.antes, despues: l.despues })),
        calces: revision.calces.map(c => ({ tipo: c.tipo, id: c.id, lineaIdx: c.lineaIdx, descripcion: c.descripcion, periodos: c.periodos })),
      });
      setMensaje({ tipo: 'ok', texto: `Upgrade aplicado: ${revision.lineas.length} línea(s) corregidas${revision.calces.length ? ` y ${revision.calces.length} calce(s) deshechos` : ''}. Balance, mayor y auxiliares ya están actualizados.` });
      setRevision(null); setMotivo(''); setModo({}); setValor({});
      await onRefresh();
    } catch (e: any) {
      setMensaje({ tipo: 'error', texto: e?.problemas ? `No se aplicó:\n• ${e.problemas.join('\n• ')}` : `No se aplicó: ${e?.message || e}` });
    } finally { setTrabajando(false); }
  };

  const deshacer = async (lote: any) => {
    if (!window.confirm(`Deshacer el upgrade del ${fecha(lote.fecha)} ("${lote.motivo}"): las ${lote.lineas?.length || 0} línea(s) vuelven a como estaban.\n\nLos calces que se deshicieron al aplicarlo NO se rehacen solos.\n\n¿Continuar?`)) return;
    setTrabajando(true); setMensaje(null);
    try {
      const n = await deshacerUpgradeContable({ studyId, companyId: company.id }, lote.id);
      setMensaje({ tipo: 'ok', texto: `Upgrade deshecho: ${n} línea(s) volvieron a como estaban.` });
      await cargarHistorial(); await onRefresh();
    } catch (e: any) {
      setMensaje({ tipo: 'error', texto: e?.problemas ? `No se deshizo:\n• ${e.problemas.join('\n• ')}` : `No se deshizo: ${e?.message || e}` });
    } finally { setTrabajando(false); }
  };

  if (asignada === null) return <div className="p-6 text-sm text-slate-500">Revisando permisos…</div>;
  if (!esAdministrador || !asignada) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-700">
        <b>Upgrade contable</b> está disponible solo para el <b>administrador del estudio</b> que tiene <b>asignada esta empresa</b>.
        {esAdministrador && ' Asígnese la empresa en el panel del estudio para usarlo.'}
      </div>
    );
  }

  const campo = (k: string, etiqueta: string, control: React.ReactNode, permiteQuitar = true) => (
    <div className="flex flex-wrap items-center gap-2 py-1.5 border-b border-slate-100 last:border-0">
      <span className="w-36 text-xs font-semibold text-slate-700">{etiqueta}</span>
      <select value={modo[k] || 'igual'} onChange={e => setModo(p => ({ ...p, [k]: e.target.value as Modo }))} className="border border-slate-300 rounded-md text-xs px-2 py-1">
        <option value="igual">No cambiar</option>
        <option value="cambiar">Cambiar a…</option>
        {permiteQuitar && <option value="quitar">Quitar</option>}
      </select>
      {modo[k] === 'cambiar' && control}
    </div>
  );
  const sel = (k: string, opciones: { v: string; t: string }[], vacio: string) => (
    <select value={valor[k] || ''} onChange={e => setValor(p => ({ ...p, [k]: e.target.value }))} className="border border-slate-300 rounded-md text-xs px-2 py-1 max-w-[360px]">
      <option value="">{vacio}</option>
      {opciones.map(o => <option key={o.v} value={o.v}>{o.t}</option>)}
    </select>
  );
  const txt = (k: string, ph: string, type = 'text') => (
    <input type={type} value={valor[k] || ''} onChange={e => setValor(p => ({ ...p, [k]: type === 'text' && k !== 'gloss' ? e.target.value.toUpperCase() : e.target.value }))} placeholder={ph} className="border border-slate-300 rounded-md text-xs px-2 py-1 w-56" />
  );
  const desc = (l: any) => [l.accountCode, l.auxiliaryRut ? formatearRut(l.auxiliaryRut) : '', l.documentType ? `${l.documentType} ${l.documentRef || ''}` : (l.documentRef || ''), l.costCenter ? `CC ${l.costCenter}` : '', l.expenseItem ? `Ít ${l.expenseItem}` : ''].filter(Boolean).join(' · ');

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <h2 className="text-base font-bold text-slate-900">Upgrade contable</h2>
        <p className="text-xs text-slate-600 mt-1">Corrige la cuenta o el análisis de movimientos ya contabilizados, en el mismo comprobante (sin anularlo ni crear otro). Montos y fechas no cambian; la contabilidad queda actualizada al aplicar. Los calces de esas líneas (compensaciones, conciliación bancaria) se deshacen; si alguno está en un mes cerrado, no se aplica nada hasta abrirlo.</p>
        <div className="flex gap-2 mt-3">
          {(['nuevo', 'historial'] as const).map(p => (
            <button key={p} type="button" onClick={() => setPestana(p)} className={`px-3 py-1.5 rounded-md text-xs font-bold ${pestana === p ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{p === 'nuevo' ? 'Nuevo upgrade' : 'Historial y deshacer'}</button>
          ))}
        </div>
      </div>

      {mensaje && <div className={`whitespace-pre-line rounded-xl p-3 text-sm ${mensaje.tipo === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-900' : 'bg-red-50 border border-red-200 text-red-900'}`}>{mensaje.texto}</div>}

      {pestana === 'nuevo' ? (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-800">1. Movimientos a corregir</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <label className="flex flex-col gap-1 md:col-span-3">Cuenta
                <select value={filtro.cuentaId} onChange={e => setFiltro(f => ({ ...f, cuentaId: e.target.value }))} className="border border-slate-300 rounded-md px-2 py-1.5">
                  <option value="">— Elija la cuenta donde está registrado —</option>
                  {imputables.map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">Desde (mes)<input type="month" value={filtro.desde} onChange={e => setFiltro(f => ({ ...f, desde: e.target.value }))} className="border border-slate-300 rounded-md px-2 py-1" /></label>
              <label className="flex flex-col gap-1">Hasta (mes)<input type="month" value={filtro.hasta} onChange={e => setFiltro(f => ({ ...f, hasta: e.target.value }))} className="border border-slate-300 rounded-md px-2 py-1" /></label>
              <label className="flex flex-col gap-1">RUT
                <select value={filtro.rut || ''} onChange={e => setFiltro(f => ({ ...f, rut: e.target.value || undefined }))} className="border border-slate-300 rounded-md px-2 py-1">
                  <option value="">Todos</option>
                  {auxiliaries.slice().sort((a, b) => a.name.localeCompare(b.name)).map(a => <option key={a.id} value={a.rut}>{formatearRut(a.rut)} {a.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">Documento<input value={filtro.documento || ''} onChange={e => setFiltro(f => ({ ...f, documento: e.target.value || undefined }))} className="border border-slate-300 rounded-md px-2 py-1" /></label>
              <label className="flex flex-col gap-1">Glosa contiene<input value={filtro.glosa || ''} onChange={e => setFiltro(f => ({ ...f, glosa: e.target.value || undefined }))} className="border border-slate-300 rounded-md px-2 py-1" /></label>
              <label className="flex flex-col gap-1">Centro de costo
                <select value={filtro.centroCosto || ''} onChange={e => setFiltro(f => ({ ...f, centroCosto: e.target.value || undefined }))} className="border border-slate-300 rounded-md px-2 py-1">
                  <option value="">Todos</option>
                  {costCenters.map(c => <option key={c.id} value={c.code}>{c.code} {c.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">Monto exacto<input inputMode="numeric" value={filtro.monto || ''} onChange={e => setFiltro(f => ({ ...f, monto: e.target.value || undefined }))} className="border border-slate-300 rounded-md px-2 py-1" /></label>
              <label className="flex flex-col gap-1">N° comprobante<input inputMode="numeric" value={filtro.numeroComprobante || ''} onChange={e => setFiltro(f => ({ ...f, numeroComprobante: e.target.value || undefined }))} className="border border-slate-300 rounded-md px-2 py-1" /></label>
              <label className="flex flex-col gap-1">Tipo de comprobante
                <select value={filtro.tipoComprobante || ''} onChange={e => setFiltro(f => ({ ...f, tipoComprobante: e.target.value || undefined }))} className="border border-slate-300 rounded-md px-2 py-1">
                  <option value="">Todos</option><option>Ingreso</option><option>Egreso</option><option>Traspaso</option>
                </select>
              </label>
            </div>
            {filtro.cuentaId && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="flex items-center gap-3 px-3 py-2 bg-slate-50 text-xs">
                  <b>{seleccionadas.length} de {candidatas.length} movimiento(s) marcados</b>
                  <button type="button" className="text-indigo-700 hover:underline" onClick={() => setExcluidas(new Set())}>Marcar todos</button>
                  <button type="button" className="text-indigo-700 hover:underline" onClick={() => setExcluidas(new Set(candidatas.map(x => `${x.v.id}_${x.i}`)))}>Desmarcar todos</button>
                </div>
                <div className="max-h-80 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-white sticky top-0 text-slate-500"><tr><th className="p-1.5 w-8"></th><th className="p-1.5 text-left">Fecha</th><th className="p-1.5 text-left">Comp.</th><th className="p-1.5 text-left">RUT</th><th className="p-1.5 text-left">Documento</th><th className="p-1.5 text-left">CC / Ítem</th><th className="p-1.5 text-left">Glosa</th><th className="p-1.5 text-right">Debe</th><th className="p-1.5 text-right">Haber</th></tr></thead>
                    <tbody>
                      {candidatas.length === 0 && <tr><td colSpan={9} className="p-4 text-center text-slate-400">No hay movimientos con esos filtros.</td></tr>}
                      {candidatas.map(({ v, l, i }) => {
                        const k = `${v.id}_${i}`; const on = !excluidas.has(k);
                        return (
                          <tr key={k} className={`border-t border-slate-100 cursor-pointer ${on ? 'bg-amber-50/60' : ''}`} onClick={() => setExcluidas(p => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })}>
                            <td className="p-1.5 text-center"><input type="checkbox" readOnly checked={on} /></td>
                            <td className="p-1.5 whitespace-nowrap">{fecha(v.date)}</td>
                            <td className="p-1.5">#{v.voucherNumber} {v.type}</td>
                            <td className="p-1.5">{l.auxiliaryRut ? `${formatearRut(l.auxiliaryRut)} ${l.auxiliaryName || ''}` : '—'}</td>
                            <td className="p-1.5">{[l.documentType, l.documentRef].filter(Boolean).join(' ') || '—'}</td>
                            <td className="p-1.5">{[l.costCenter, l.expenseItem].filter(Boolean).join(' / ') || '—'}</td>
                            <td className="p-1.5 truncate max-w-[260px]">{l.gloss || v.gloss}</td>
                            <td className="p-1.5 text-right font-mono">{l.debit ? clp(l.debit) : ''}</td>
                            <td className="p-1.5 text-right font-mono">{l.credit ? clp(l.credit) : ''}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {filtro.cuentaId && seleccionadas.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h3 className="text-sm font-bold text-slate-800 mb-1">2. Qué se cambia</h3>
              <p className="text-[11px] text-slate-500 mb-2">Manda el plan de cuentas: si la cuenta final no exige un análisis, se quita; si lo exige y falta, hay que indicarlo aquí.</p>
              {campo('cuentaId', 'Cuenta', sel('cuentaId', imputables.filter(a => a.id !== filtro.cuentaId).map(a => ({ v: a.id, t: `${a.code} ${a.name}` })), '— Cuenta nueva —'), false)}
              {campo('auxiliaryRut', 'RUT / auxiliar', sel('auxiliaryRut', auxiliaries.slice().sort((a, b) => a.name.localeCompare(b.name)).map(a => ({ v: a.rut, t: `${formatearRut(a.rut)} ${a.name}` })), '— RUT —'))}
              {campo('documentType', 'Tipo de documento', sel('documentType', TIPOS_DOC.map(t => ({ v: t, t })), '— Tipo —'))}
              {campo('documentRef', 'N° de documento', txt('documentRef', 'Ej. 1234'))}
              {campo('dueDate', 'Vencimiento', txt('dueDate', '', 'date'))}
              {campo('costCenter', 'Centro de costo', sel('costCenter', costCenters.map(c => ({ v: c.code, t: `${c.code} ${c.name}` })), '— Centro —'))}
              {campo('expenseItem', 'Ítem', sel('expenseItem', expenseItems.map(c => ({ v: c.code, t: `${c.code} ${c.name}` })), '— Ítem —'))}
              {campo('gloss', 'Glosa de la línea', txt('gloss', 'Nueva glosa'), false)}
              <button type="button" disabled={!hayCambios || trabajando} onClick={revisar} className="mt-3 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-md text-xs font-bold">{trabajando ? 'Revisando…' : 'Revisar antes de aplicar'}</button>
            </div>
          )}

          {revision && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-800">3. Revisión</h3>
              {revision.lineas.length === 0 && <p className="text-xs text-slate-500">Con esos cambios ninguna línea cambia.</p>}
              {revision.bloqueos.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-900">
                  <b>No se puede aplicar (todo o nada):</b>
                  <ul className="list-disc ml-5 mt-1">{revision.bloqueos.map((b, i) => <li key={i}>{b}</li>)}</ul>
                </div>
              )}
              {revision.calces.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
                  <b>Se deshacen {revision.calces.length} calce(s):</b>
                  <ul className="list-disc ml-5 mt-1">{revision.calces.map((c, i) => <li key={i}>{c.descripcion} — {c.periodos.join(', ')}{c.otroMes ? ' (otro mes)' : ''}{c.bloqueo ? ` — BLOQUEA: ${c.bloqueo}` : ''}</li>)}</ul>
                </div>
              )}
              {revision.lineas.length > 0 && (
                <div className="max-h-80 overflow-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 sticky top-0 text-slate-500"><tr><th className="p-1.5 text-left">Comp.</th><th className="p-1.5 text-left">Antes</th><th className="p-1.5 text-left">Después</th><th className="p-1.5 text-right">Monto</th></tr></thead>
                    <tbody>{revision.lineas.map(l => (
                      <tr key={`${l.voucherId}_${l.lineIndex}`} className={`border-t border-slate-100 ${l.faltan.length ? 'bg-red-50' : ''}`}>
                        <td className="p-1.5 whitespace-nowrap">#{l.voucherNumber} · {fecha(l.date)}{l.origin ? <span className="block text-[10px] text-slate-400">{l.origin}</span> : null}</td>
                        <td className="p-1.5 text-slate-500">{desc(l.antes)}</td>
                        <td className="p-1.5 font-semibold">{desc(l.despues)}{l.faltan.length ? <span className="block text-red-700">Falta: {l.faltan.join(', ')}</span> : null}</td>
                        <td className="p-1.5 text-right font-mono">{clp((l.antes.debit || 0) + (l.antes.credit || 0))} {l.antes.debit ? 'D' : 'H'}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Motivo del upgrade (obligatorio, queda en la auditoría)" className="border border-slate-300 rounded-md text-xs px-2 py-1.5 flex-1 min-w-[240px]" />
                <button type="button" disabled={trabajando || revision.bloqueos.length > 0 || !motivo.trim() || !revision.lineas.length} onClick={aplicar} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-md text-xs font-bold">{trabajando ? 'Aplicando…' : 'Aplicar upgrade'}</button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-sm font-bold text-slate-800 mb-2">Historial</h3>
          <p className="text-[11px] text-slate-500 mb-3">"Deshacer" devuelve las líneas del upgrade a como estaban, si nadie las cambió después y su mes sigue abierto. Los calces que se deshicieron no se rehacen solos.</p>
          {historial.length === 0 && <p className="text-xs text-slate-400">Aún no hay upgrades en esta empresa.</p>}
          <div className="divide-y divide-slate-100">
            {historial.map(h => (
              <div key={h.id} className="py-2 flex flex-wrap items-center gap-3 text-xs">
                <span className="font-mono">{fecha(h.fecha)}</span>
                <span className="font-semibold">{h.motivo}</span>
                <span className="text-slate-500">{h.lineas?.length || 0} línea(s) · {h.calcesDeshechos?.length || 0} calce(s) deshechos · {h.usuario}</span>
                {h.estado === 'APLICADO'
                  ? <button type="button" disabled={trabajando} onClick={() => deshacer(h)} className="ml-auto px-3 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded font-semibold">Deshacer</button>
                  : <span className="ml-auto text-slate-400">Deshecho el {fecha(h.deshechoEn)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
