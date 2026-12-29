import { calcesVigentes } from '../utils/calcesVigentes';
import { formatearRut } from '../utils/rutFormato';
import { fechaCL } from '../utils/fechasChile';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { logAuditEvent } from '../utils/auditLogger';
import type { AccountMatch, ChartOfAccount, MatchedLineRef, Voucher } from '../types';
import { pareadoPorLinea, repartoParcial } from '../utils/pareoParcial';

interface Props {
  account: ChartOfAccount;
  /** Varias cuentas a la vez (p. ej. un rubro completo); si no se indica, solo `account`. */
  cuentasExtra?: ChartOfAccount[];
  /** Solo las líneas de este auxiliar ('' = líneas sin auxiliar). */
  soloRut?: string;
  vouchers: Voucher[];
  desde?: string;   // YYYY-MM-DD (incluido)
  hasta?: string;   // YYYY-MM-DD (incluido)
  titulo?: string;
  onClose: () => void;
  onOpenVoucher?: (voucherRef: Voucher | string | number) => void;
  /** Si se entrega, los documentos abiertos descuentan lo pareado en Análisis de Cuentas (a la fecha de corte). */
  empresa?: { studyId: string; id: string };
  /** Permite compensar partidas desde la pestaña Documentos abiertos (requiere `empresa`). */
  puedeCompensar?: boolean;
  onCompensado?: () => void;
}

type Linea = {
  key: string; voucherId: string; lineIdx: number; accountId: string; accountCode: string;
  fecha: string; numero: number; voucher: Voucher; glosa: string; debe: number; haber: number;
  rut: string; auxiliar: string; doc: string; cc: string; item: string; proyecto: string; producto: string;
  debeAb: number; haberAb: number; // lo que sigue abierto después de descontar pareos
};

const fmt = (n: number) => Math.round(n).toLocaleString('es-CL');
const SIN = '(sin dato)';
const SIN_DOC = '__sin_documento__';

export default function DetalleCuentaModal({ account, cuentasExtra, soloRut, vouchers, desde, hasta, titulo, onClose, onOpenVoucher, empresa, puedeCompensar, onCompensado }: Props) {
  // Pareos de Análisis de Cuentas (solo si se conoce la empresa)
  const [matchesGuardados, setMatches] = useState<AccountMatch[]>([]);
  const matches = useMemo(() => calcesVigentes(matchesGuardados, vouchers), [matchesGuardados, vouchers]);
  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    getDocs(collection(db, 'studies', empresa.studyId, 'companies', empresa.id, 'accountMatches'))
      .then(snap => { if (vivo) setMatches(snap.docs.map(d => ({ ...(d.data() as AccountMatch), id: d.id }))); })
      .catch(() => { /* sin pareos: se muestran los documentos por tipo y número */ });
    return () => { vivo = false; };
  }, [empresa?.studyId, empresa?.id]);
  // Un pareo cuenta solo si su fecha de pareo (la del movimiento más nuevo del grupo) es anterior o igual al corte
  const pareado = useMemo(() => pareadoPorLinea(matches.filter(m => {
    const fp = m.fechaPareo || m.matchedLines.reduce((mx, l) => ((l.voucherDate || '') > mx ? (l.voucherDate || '') : mx), '');
    return !hasta || fp <= hasta;
  })), [matches, hasta]);
  const pareadoTotal = useMemo(() => pareadoPorLinea(matches), [matches]);
  const pareosCruzanRef = useRef(0);
  const lineas = useMemo<Linea[]>(() => {
    const out: Linea[] = [];
    vouchers.forEach(v => {
      if (v.status === 'Anulado' || v.origin === 'CIERRE_ANIO') return;
      const f = v.date || '';
      if (desde && f < desde) return;
      if (hasta && f > hasta) return;
      (v.lines || []).forEach((l, idx) => {
        const enCuentas = cuentasExtra && cuentasExtra.length
          ? cuentasExtra.some(c => c.id === l.accountId || c.code === l.accountCode)
          : (l.accountId === account.id || l.accountCode === account.code);
        if (!enCuentas) return;
        if (soloRut !== undefined && (l.auxiliaryRut || '').trim() !== soloRut) return;
        out.push({
          key: `${v.id}_${idx}`, voucherId: v.id, lineIdx: idx, accountId: l.accountId, accountCode: l.accountCode,
          fecha: f, numero: Number(v.voucherNumber || 0), voucher: v, glosa: l.gloss || v.gloss || '',
          debe: l.debit || 0, haber: l.credit || 0,
          debeAb: l.debit || 0, haberAb: l.credit || 0,
          rut: (l.auxiliaryRut || '').trim(), auxiliar: (l.auxiliaryName || '').trim(),
          doc: [l.documentType, l.documentRef].filter(Boolean).join(' ').trim(),
          cc: (l.costCenter || '').trim(), item: (l.expenseItem || '').trim(),
          proyecto: (l.project || '').trim(), producto: (l.product || '').trim(),
        });
      });
    });
    out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero - b.numero);
    // Descontar pareos SOLO con las partidas que están dentro del rango y de esta cuenta.
    // Si un pareo une un abono de este rango con una factura fuera de él (p. ej. de un año anterior,
    // que en este rango viene dentro de la apertura), descontar solo el abono descuadraría el total.
    // Por eso, de cada pareo se descuenta lo que calza entre sus partidas del rango (lo menor entre
    // cargos y abonos del rango), repartido de la más antigua a la más nueva.
    const porKey = new Map(out.map(l => [l.key, l]));
    let cruzan = 0;
    matches.forEach(m => {
      if (m.status === 'DESCALZADO') return;
      const fp = m.fechaPareo || m.matchedLines.reduce((mx, r) => ((r.voucherDate || '') > mx ? (r.voucherDate || '') : mx), '');
      if (hasta && fp > hasta) return;
      const deb: { l: Linea; v: number }[] = []; const cre: { l: Linea; v: number }[] = [];
      let fuera = false;
      m.matchedLines.forEach(r => {
        const l = porKey.get(`${r.voucherId}_${r.lineIndex}`);
        // La partida debe existir en el rango y seguir siendo la misma (cuenta y montos coherentes)
        if (!l || (r.accountId && r.accountId !== l.accountId && r.accountCode !== l.accountCode)
          || (r.debit || 0) > l.debe + 0.5 || (r.credit || 0) > l.haber + 0.5) { fuera = true; return; }
        if ((r.debit || 0) > 0) deb.push({ l, v: r.debit });
        if ((r.credit || 0) > 0) cre.push({ l, v: r.credit });
      });
      const sumD = deb.reduce((s, x) => s + x.v, 0), sumC = cre.reduce((s, x) => s + x.v, 0);
      const monto = Math.min(sumD, sumC);
      if (fuera && (deb.length || cre.length)) cruzan += 1;
      if (monto <= 0.004) return;
      const consumir = (xs: { l: Linea; v: number }[], lado: 'debeAb' | 'haberAb') => {
        let falta = monto;
        xs.sort((a, b) => a.l.fecha.localeCompare(b.l.fecha) || a.l.numero - b.l.numero).forEach(x => {
          if (falta <= 0.004) return;
          const usar = Math.min(x.v, x.l[lado], falta);
          x.l[lado] = Math.max(0, x.l[lado] - usar); falta -= usar;
        });
      };
      consumir(deb, 'debeAb'); consumir(cre, 'haberAb');
    });
    pareosCruzanRef.current = cruzan;
    return out;
  }, [vouchers, account, cuentasExtra, soloRut, desde, hasta, matches]);

  const agrupar = (clave: (l: Linea) => string, etiqueta?: (l: Linea) => string) => {
    const m = new Map<string, { clave: string; etiqueta: string; debe: number; haber: number; n: number }>();
    lineas.forEach(l => {
      const k = clave(l) || SIN;
      const g = m.get(k) || { clave: k, etiqueta: (etiqueta ? etiqueta(l) : k) || k, debe: 0, haber: 0, n: 0 };
      g.debe += l.debe; g.haber += l.haber; g.n += 1;
      m.set(k, g);
    });
    return Array.from(m.values()).sort((a, b) => Math.abs(b.debe - b.haber) - Math.abs(a.debe - a.haber));
  };

  const porAux = useMemo(() => agrupar(l => l.rut, l => (l.rut ? `${formatearRut(l.rut)} ${l.auxiliar}` : SIN)), [lineas]);
  const porCC = useMemo(() => agrupar(l => l.cc), [lineas]);
  const porItem = useMemo(() => agrupar(l => l.item), [lineas]);
  const porProy = useMemo(() => agrupar(l => l.proyecto), [lineas]);
  const porProd = useMemo(() => agrupar(l => l.producto), [lineas]);
  // Documentos abiertos agrupados por auxiliar. El documento se reconoce por tipo (dígitos) + número,
  // así "33 #2540" y "DTE 33 N° 33 #2540" se compensan como el mismo documento.
  const abiertosPorAux = useMemo(() => {
    type Doc = { clave: string; etiqueta: string; debe: number; haber: number; n: number; partidas: Linea[] };
    type Aux = { rut: string; nombre: string; debe: number; haber: number; docs: Doc[] };
    const auxs = new Map<string, Aux>();
    lineas.forEach(l => {
      // Las partidas sin documento (típicamente pagos o abonos sin referencia) también se muestran, en su propio
      // grupo: si se dejaran fuera, los documentos abiertos sumarían solo los cargos y no cuadrarían con el saldo.
      const numero = l.doc ? (l.doc.match(/#\s*(\d+)/)?.[1] ?? l.doc.match(/(\d+)\s*$/)?.[1] ?? '') : '';
      const tipo = l.doc ? (l.doc.match(/\d+/) || [''])[0] : '';
      const clave = !l.doc ? SIN_DOC : numero ? `${tipo}|${numero}` : l.doc;
      const etiqueta = !l.doc ? 'Sin documento (pagos, abonos o ajustes sin referencia)' : numero ? `${tipo ? tipo + ' ' : ''}#${numero}` : l.doc;
      const kAux = l.rut || SIN;
      const a = auxs.get(kAux) || { rut: kAux, nombre: l.auxiliar, debe: 0, haber: 0, docs: [] };
      let d = a.docs.find(x => x.clave === clave);
      if (!d) { d = { clave, etiqueta, debe: 0, haber: 0, n: 0, partidas: [] }; a.docs.push(d); }
      d.debe += l.debeAb; d.haber += l.haberAb; d.n += 1;
      if (l.debeAb + l.haberAb > 0.004) d.partidas.push(l);
      a.debe += l.debeAb; a.haber += l.haberAb;
      auxs.set(kAux, a);
    });
    return Array.from(auxs.values())
      .map(a => ({ ...a, docs: a.docs.filter(d => Math.round(d.debe - d.haber) !== 0).sort((x, y) => Math.abs(y.debe - y.haber) - Math.abs(x.debe - x.haber)) }))
      .filter(a => a.docs.length > 0)
      .sort((x, y) => Math.abs(y.debe - y.haber) - Math.abs(x.debe - x.haber));
  }, [lineas]);
  const nDocsAbiertos = abiertosPorAux.reduce((s, a) => s + a.docs.filter(d => d.clave !== SIN_DOC).length, 0);
  // Cuadratura: lo abierto (cargos − abonos no pareados) debe ser igual al saldo de la cuenta en el rango
  const totalAbierto = Math.round(abiertosPorAux.reduce((s, a) => s + a.docs.reduce((t, d) => t + d.debe - d.haber, 0), 0));
  const saldoRango = Math.round(lineas.reduce((s, l) => s + l.debe - l.haber, 0));
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});
  const [docsAbiertos, setDocsAbiertos] = useState<Record<string, boolean>>({});

  // ── Compensar desde aquí ──
  const compensable = !!(puedeCompensar && empresa);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const porKey = useMemo(() => {
    const m = new Map<string, Linea>();
    abiertosPorAux.forEach(a => a.docs.forEach(d => d.partidas.forEach(l => m.set(l.key, l))));
    return m;
  }, [abiertosPorAux]);
  const selLineas = Array.from(sel).map(k => porKey.get(k)).filter((l): l is Linea => !!l);
  const selDebe = selLineas.reduce((s, l) => s + l.debeAb, 0);
  const selHaber = selLineas.reduce((s, l) => s + l.haberAb, 0);
  const selDif = Math.round((selDebe - selHaber) * 100) / 100;
  const selRuts = new Set(selLineas.map(l => l.rut || SIN));
  const reparto = useMemo(() => repartoParcial(
    selLineas.filter(l => l.debeAb > 0).map(l => ({ key: l.key, voucherDate: l.fecha, voucherNumber: l.numero, debit: l.debeAb, credit: 0 })),
    selLineas.filter(l => l.haberAb > 0).map(l => ({ key: l.key, voucherDate: l.fecha, voucherNumber: l.numero, debit: 0, credit: l.haberAb }))
  ), [sel, porKey]); // eslint-disable-line
  const alternar = (keys: string[]) => setSel(prev => {
    const n = new Set(prev);
    const todas = keys.every(k => n.has(k));
    keys.forEach(k => (todas ? n.delete(k) : n.add(k)));
    return n;
  });
  const motivoBloqueo = (): string => {
    if (selLineas.length === 0) return 'Marca las partidas a compensar.';
    if (selDebe <= 0 || selHaber <= 0) return 'Marca al menos un cargo (Debe) y un abono (Haber).';
    if (selRuts.size > 1) return 'Las partidas son de auxiliares distintos. Compensa de a un auxiliar.';
    return '';
  };
  const compensar = async () => {
    if (!empresa) return;
    const bloqueo = motivoBloqueo();
    if (bloqueo) { setMsg({ tipo: 'error', texto: bloqueo }); return; }
    // una partida pareada con fecha posterior al corte se ve abierta aquí, pero ya está compensada
    const yaPareada = selLineas.find(l => {
      const tot = pareadoTotal.get(l.key); const cor = pareado.get(l.key);
      return ((tot?.debit || 0) - (cor?.debit || 0)) > 0.004 || ((tot?.credit || 0) - (cor?.credit || 0)) > 0.004;
    });
    if (yaPareada) { setMsg({ tipo: 'error', texto: `La partida del comprobante N° ${yaPareada.numero} ya fue compensada con una fecha posterior al corte. Descompénsala primero en Análisis de Cuentas.` }); return; }
    setGuardando(true); setMsg(null);
    try {
      const montoPor = new Map<string, number>();
      [...reparto.debitos, ...reparto.creditos].forEach(a => montoPor.set(a.key, a.monto));
      const refs: MatchedLineRef[] = selLineas.filter(l => montoPor.has(l.key)).map(l => ({
        voucherId: l.voucherId, voucherNumber: l.numero, voucherDate: l.fecha, voucherPeriod: l.voucher.period,
        lineIndex: l.lineIdx, accountId: l.accountId, accountCode: l.accountCode,
        debit: l.debeAb > 0 ? montoPor.get(l.key)! : 0, credit: l.haberAb > 0 ? montoPor.get(l.key)! : 0,
        gloss: l.glosa, documentRef: l.doc || undefined, auxiliaryRut: l.rut || undefined, auxiliaryName: l.auxiliar || undefined,
      }));
      const matchId = `match_det_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const ahora = new Date().toISOString();
      const parcial = Math.abs(selDif) > 0.004;
      const nuevo: AccountMatch = {
        id: matchId, accountId: account.id, accountCode: account.code, accountName: account.name,
        matchedLines: JSON.parse(JSON.stringify(refs)), totalAmount: reparto.monto, matchDate: ahora,
        fechaPareo: refs.reduce((mx, l) => ((l.voucherDate || '') > mx ? (l.voucherDate || '') : mx), ''),
        matchedBy: auth.currentUser?.email || 'Usuario Contable',
        notes: notas.trim() || (parcial ? `Pareo parcial por $${Math.round(reparto.monto).toLocaleString('es-CL')} desde detalle de cuenta` : 'Compensación desde detalle de cuenta'),
        creationMode: 'MANUAL', status: 'CALZADO',
      };
      await setDoc(doc(db, 'studies', empresa.studyId, 'companies', empresa.id, 'accountMatches', matchId), nuevo);
      setMatches(prev => [...prev, nuevo]);
      setSel(new Set()); setNotas('');
      setMsg({ tipo: 'ok', texto: parcial
        ? `Compensado por $${fmt(reparto.monto)}. Quedan abiertos $${fmt(Math.abs(selDif))} del lado mayor.`
        : `Compensado por $${fmt(reparto.monto)}. Las partidas salieron de la lista.` });
      logAuditEvent({
        userId: auth.currentUser?.uid || 'user', userEmail: auth.currentUser?.email || '', studyId: empresa.studyId, companyId: empresa.id,
        action: 'CONTABILIZAR', module: 'PLAN_CUENTAS',
        details: `Compensación desde detalle de cuenta en ${account.code} por $${Math.round(reparto.monto)} (${refs.length} líneas)`,
      } as any);
      onCompensado?.();
    } catch (e: any) {
      setMsg({ tipo: 'error', texto: 'No se pudo guardar la compensación: ' + (e?.message || e) });
    } finally { setGuardando(false); }
  };

  const hay = (arr: { clave: string }[]) => arr.some(g => g.clave !== SIN);
  const tabs = [
    { id: 'mov', t: `Movimientos (${lineas.length})`, ok: true },
    { id: 'aux', t: 'Auxiliares', ok: hay(porAux) },
    { id: 'abiertos', t: `Documentos abiertos (${nDocsAbiertos})`, ok: nDocsAbiertos > 0 },
    { id: 'cc', t: 'Centros de costo', ok: hay(porCC) },
    { id: 'item', t: 'Ítems', ok: hay(porItem) },
    { id: 'proy', t: 'Proyectos', ok: hay(porProy) },
    { id: 'prod', t: 'Productos', ok: hay(porProd) },
  ].filter(t => t.ok);
  const [tab, setTab] = useState('mov');
  const activa = tabs.some(t => t.id === tab) ? tab : 'mov';

  const totalDebe = lineas.reduce((a, l) => a + l.debe, 0);
  const totalHaber = lineas.reduce((a, l) => a + l.haber, 0);

  const tablaGrupo = (g: { clave: string; etiqueta: string; debe: number; haber: number; n: number }[], cab: string) => (
    <table className="w-full text-xs">
      <thead className="bg-slate-50 text-slate-500 sticky top-0">
        <tr><th className="text-left p-1.5">{cab}</th><th className="text-right p-1.5">Mov.</th><th className="text-right p-1.5">Debe</th><th className="text-right p-1.5">Haber</th><th className="text-right p-1.5">Saldo</th></tr>
      </thead>
      <tbody>
        {g.map(x => (
          <tr key={x.clave} className="border-t border-slate-100">
            <td className="px-1.5 py-0.5">{x.etiqueta}</td>
            <td className="px-1.5 py-0.5 text-right">{x.n}</td>
            <td className="px-1.5 py-0.5 text-right font-mono">{x.debe ? fmt(x.debe) : ''}</td>
            <td className="px-1.5 py-0.5 text-right font-mono">{x.haber ? fmt(x.haber) : ''}</td>
            <td className="px-1.5 py-0.5 text-right font-mono font-bold">{fmt(x.debe - x.haber)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex justify-end" onClick={onClose}>
      <div className="bg-white w-full max-w-3xl h-full shadow-2xl flex flex-col text-slate-800" onClick={e => e.stopPropagation()}>
        <div className="px-4 py-2 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold text-slate-500">{titulo || 'Detalle de cuenta'}</div>
            <div className="text-sm font-bold">{account.code} · {account.name}</div>
            <div className="text-[11px] text-slate-500">
              {desde ? `Desde ${fechaCL(desde)}` : 'Desde el inicio'} {hasta ? `hasta ${fechaCL(hasta)}` : ''} · Debe {fmt(totalDebe)} · Haber {fmt(totalHaber)} · Saldo <b>{fmt(totalDebe - totalHaber)}</b>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-100" aria-label="Cerrar"><X size={18} /></button>
        </div>

        <div className="px-3 pt-2 flex gap-1 flex-wrap border-b border-slate-100">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-t-md ${activa === t.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
              {t.t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-3">
          {activa === 'mov' && (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 sticky top-0">
                <tr><th className="text-left p-1.5">Fecha</th><th className="text-left p-1.5">Vch</th><th className="text-left p-1.5">Glosa</th><th className="text-left p-1.5">Auxiliar / Doc.</th><th className="text-right p-1.5">Debe</th><th className="text-right p-1.5">Haber</th></tr>
              </thead>
              <tbody>
                {lineas.map((l, i) => (
                  <tr key={i} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-1.5 py-0.5 font-mono whitespace-nowrap">{l.fecha}</td>
                    <td className="px-1.5 py-0.5">
                      {onOpenVoucher
                        ? <button className="text-indigo-600 hover:underline" onClick={() => onOpenVoucher(l.voucher)}>#{l.numero}</button>
                        : <>#{l.numero}</>}
                    </td>
                    <td className="px-1.5 py-0.5 max-w-[240px] truncate" title={l.glosa}>{l.glosa}</td>
                    <td className="px-1.5 py-0.5 text-slate-500">{[l.rut, l.doc].filter(Boolean).join(' · ')}</td>
                    <td className="px-1.5 py-0.5 text-right font-mono">{l.debe ? fmt(l.debe) : ''}</td>
                    <td className="px-1.5 py-0.5 text-right font-mono">{l.haber ? fmt(l.haber) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {activa === 'aux' && tablaGrupo(porAux, 'Auxiliar')}
          {activa === 'abiertos' && (
            <>
            {empresa && (
              <p className="text-[10px] text-slate-500 mb-1.5">
                Descuenta los pareos de Análisis de Cuentas vigentes a la fecha de corte ({pareado.size} partida(s) con pareo total o parcial).
              </p>
            )}
            {compensable && <p className="text-[10px] text-indigo-700 mb-1.5">Para compensar: abre un documento (▸), marca los cargos y abonos que se anulan entre sí y pulsa “Compensar”. Casilla del auxiliar o del documento = marcar todas sus partidas.</p>}
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 sticky top-0">
                <tr>{compensable && <th className="w-6" />}<th className="text-left p-1.5">Auxiliar / Documento</th><th className="text-right p-1.5">Docs</th><th className="text-right p-1.5">Debe</th><th className="text-right p-1.5">Haber</th><th className="text-right p-1.5">Saldo abierto</th></tr>
              </thead>
              <tbody>
                {abiertosPorAux.map(a => {
                  const abierto = expandidos[a.rut] ?? abiertosPorAux.length === 1;
                  const keysAux = a.docs.flatMap(d => d.partidas.map(l => l.key));
                  return (
                    <React.Fragment key={a.rut}>
                      <tr className="border-t border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100" onClick={() => setExpandidos(p => ({ ...p, [a.rut]: !abierto }))}>
                        {compensable && <td className="pl-1.5" onClick={e => e.stopPropagation()}><input type="checkbox" className="accent-indigo-600" checked={keysAux.length > 0 && keysAux.every(k => sel.has(k))} onChange={() => alternar(keysAux)} /></td>}
                        <td className="px-1.5 py-1 font-bold">{abierto ? '▾' : '▸'} {a.rut === SIN ? SIN : `${formatearRut(a.rut)} ${a.nombre}`}</td>
                        <td className="px-1.5 py-1 text-right">{a.docs.length}</td>
                        <td className="px-1.5 py-1 text-right font-mono">{fmt(a.docs.reduce((s, d) => s + d.debe, 0))}</td>
                        <td className="px-1.5 py-1 text-right font-mono">{fmt(a.docs.reduce((s, d) => s + d.haber, 0))}</td>
                        <td className="px-1.5 py-1 text-right font-mono font-bold">{fmt(a.docs.reduce((s, d) => s + d.debe - d.haber, 0))}</td>
                      </tr>
                      {abierto && a.docs.map(d => {
                        const kDoc = `${a.rut}|${d.clave}`;
                        const docAb = !!docsAbiertos[kDoc];
                        const keysDoc = d.partidas.map(l => l.key);
                        return (
                          <React.Fragment key={d.clave}>
                            <tr className="border-t border-slate-100">
                              {compensable && <td className="pl-1.5"><input type="checkbox" className="accent-indigo-600" checked={keysDoc.length > 0 && keysDoc.every(k => sel.has(k))} onChange={() => alternar(keysDoc)} /></td>}
                              <td className="pl-6 pr-1.5 py-0.5">
                                {compensable
                                  ? <button className="hover:underline" onClick={() => setDocsAbiertos(p => ({ ...p, [kDoc]: !docAb }))}>{docAb ? '▾' : '▸'} {d.etiqueta}</button>
                                  : d.etiqueta}
                              </td>
                              <td className="px-1.5 py-0.5 text-right">{d.n}</td>
                              <td className="px-1.5 py-0.5 text-right font-mono">{d.debe ? fmt(d.debe) : ''}</td>
                              <td className="px-1.5 py-0.5 text-right font-mono">{d.haber ? fmt(d.haber) : ''}</td>
                              <td className="px-1.5 py-0.5 text-right font-mono">{fmt(d.debe - d.haber)}</td>
                            </tr>
                            {compensable && docAb && d.partidas.map(l => (
                              <tr key={l.key} className="bg-indigo-50/40 text-[11px]">
                                <td className="pl-3"><input type="checkbox" className="accent-indigo-600" checked={sel.has(l.key)} onChange={() => alternar([l.key])} /></td>
                                <td className="pl-10 pr-1.5 py-0.5 text-slate-600" colSpan={2}>{l.fecha} · <span className="text-indigo-700">#{l.numero}</span> · <span title={l.glosa}>{l.glosa.slice(0, 40)}</span></td>
                                <td className="px-1.5 py-0.5 text-right font-mono">{l.debeAb ? fmt(l.debeAb) : ''}</td>
                                <td className="px-1.5 py-0.5 text-right font-mono">{l.haberAb ? fmt(l.haberAb) : ''}</td>
                                <td />
                              </tr>
                            ))}
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-bold">
                  {compensable && <td />}
                  <td className="px-1.5 py-1" colSpan={4}>Total abierto</td>
                  <td className="px-1.5 py-1 text-right font-mono">{fmt(totalAbierto)}</td>
                </tr>
              </tfoot>
            </table>
            <p className={`text-[11px] mt-1.5 ${Math.abs(totalAbierto - saldoRango) <= 1 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {Math.abs(totalAbierto - saldoRango) <= 1
                ? `Cuadra con el saldo de la cuenta (${fmt(saldoRango)}).`
                : `No cuadra con el saldo de la cuenta (${fmt(saldoRango)}): diferencia ${fmt(totalAbierto - saldoRango)}. Revisa los movimientos de la cuenta.`}
            </p>
            {pareosCruzanRef.current > 0 && (
              <p className="text-[11px] mt-0.5 text-slate-500">
                {pareosCruzanRef.current} pareo(s) unen partidas de este rango con partidas fuera de él (por ejemplo, facturas de un año anterior que aquí vienen en la apertura). De esos pareos solo se descuenta lo que calza dentro del rango.
              </p>
            )}
            </>
          )}
          {activa === 'cc' && tablaGrupo(porCC, 'Centro de costo')}
          {activa === 'item' && tablaGrupo(porItem, 'Ítem de gasto')}
          {activa === 'proy' && tablaGrupo(porProy, 'Proyecto')}
          {activa === 'prod' && tablaGrupo(porProd, 'Producto')}
        </div>

        {compensable && activa === 'abiertos' && (msg || sel.size > 0) && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 space-y-1.5">
            {msg && <div className={`text-xs rounded px-2 py-1 ${msg.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>{msg.texto}</div>}
            {sel.size > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span>Marcadas: <b>{sel.size}</b></span>
                <span>Debe <b className="font-mono">{fmt(selDebe)}</b></span>
                <span>Haber <b className="font-mono">{fmt(selHaber)}</b></span>
                <span className={Math.abs(selDif) < 0.005 ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                  {Math.abs(selDif) < 0.005 ? 'Cuadra en $0' : `Diferencia ${fmt(Math.abs(selDif))} (${selDif > 0 ? 'sobra Debe' : 'sobra Haber'})`}
                </span>
                <input className="border border-slate-300 rounded px-2 py-1 flex-1 min-w-[140px]" placeholder="Nota (opcional)" value={notas} onChange={e => setNotas(e.target.value)} />
                <button className="text-slate-500 hover:underline" onClick={() => { setSel(new Set()); setMsg(null); }}>Limpiar</button>
                <button disabled={guardando || !!motivoBloqueo()} title={motivoBloqueo()} onClick={compensar}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold px-3 py-1.5 rounded-lg">
                  {Math.abs(selDif) < 0.005 ? 'Compensar' : `Compensar parcial por ${fmt(reparto.monto)}`}
                </button>
              </div>
            )}
            {sel.size > 0 && motivoBloqueo() && <div className="text-[11px] text-slate-500">{motivoBloqueo()}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
