import React, { useEffect, useMemo, useState } from 'react';
import { InputNumeroEvento } from './ui/NumeroCL';
import { collection, doc, getDoc, getDocs, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { Plus, Printer, X, CheckCircle2, XCircle, PackageCheck, FileText, Settings, Trash2, Send, Link2, Undo2 } from 'lucide-react';
import { db } from '../lib/firebase';
import type {
  Auxiliary, ChartOfAccount, Company, ProductService, SalesOrder, SalesOrderLine,
  SalesDelivery, SalesConfig, RCVDocument, VoucherLine, Warehouse, CostCenterMaster, ExpenseItemMaster, Voucher
} from '../types';
import {
  CONFIG_VENTAS_INICIAL, ESTADOS_OV, armarAsientoEntrega, calcularTotales, cantidadPendiente,
  estadoAlEnviar, nivelesAprobacion, estadoSegunEntrega, estadoTrasAprobar, fxeAbierto, fxeContabilizado, fxeFacturado,
  importeLinea, montoEntregaLinea, puedeAprobar, referenciaDe, referenciaOV, sugerirFxeNeto
} from '../utils/ventas';
import { imprimirOrdenVenta } from '../utils/ordenVentaImpresion';
import { moverOrden } from '../servicios/ordenes';
import { planStock, stockEn, type ItemStock } from '../utils/stockOrdenes';
import { lineasCostoVentas } from '../utils/costoVentas';
import { sanitizeVoucherLines } from '../utils/voucherValidation';
import { reversarLineas } from '../utils/capaContable';
import { fechaCL } from '../utils/fechasChile';
import { hoyISO } from '../utils/observerReports';
import { formatearRut } from '../utils/rutFormato';

interface Props {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  auxiliaries: Auxiliary[];
  products: ProductService[];
  rcvDocuments: RCVDocument[];
  currentUserEmail?: string | null;
  isAdmin: boolean;
  isReadOnly: boolean;
  warehouses: Warehouse[];
  costCenters: CostCenterMaster[];
  expenseItems: ExpenseItemMaster[];
  /** Parámetros RCV: cuentas de costo de ventas y existencias por defecto */
  masterParams?: { costoVentasAccountId?: string; inventarioAccountId?: string } | null;
  /** Mayor N° de comprobante en pantalla (respaldo del contador) */
  maxNumeroLocal: number;
  onRefresh: () => void;
}

const clp = (n: number) => '$' + Math.round(n || 0).toLocaleString('es-CL');
const hoy = hoyISO;
const nuevoId = () => Math.random().toString(36).slice(2, 10);
const inputCls = 'border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm w-full focus:ring-2 focus:ring-blue-500 focus:outline-none';
const btnPri = 'inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-3.5 py-2 rounded-lg disabled:opacity-50';
const btnSec = 'inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold px-3.5 py-2 rounded-lg disabled:opacity-50';

const porNumero = (a: SalesOrder, b: SalesOrder) => (b.number || 0) - (a.number || 0) || (b.quoteNumber || 0) - (a.quoteNumber || 0);

function lineaVacia(): SalesOrderLine {
  return { id: nuevoId(), code: '', name: '', type: 'SERVICE', unit: 'UN', quantity: 1, unitPriceNeto: 0, contabilizaEnEntrega: true, deliveredQty: 0 };
}

export default function VentasView({
  studyId, company, accounts, auxiliaries, products, rcvDocuments, currentUserEmail, isAdmin, isReadOnly,
  warehouses, costCenters, expenseItems, masterParams, maxNumeroLocal, onRefresh
}: Props) {
  const companyRef = useMemo(() => doc(db, 'studies', studyId, 'companies', company.id), [studyId, company.id]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [cfg, setCfg] = useState<SalesConfig>({ ...CONFIG_VENTAS_INICIAL, ...(company.salesConfig || {}) });
  const [cargando, setCargando] = useState(true);
  const [vista, setVista] = useState<'lista' | 'config'>('lista');
  const [abierta, setAbierta] = useState<SalesOrder | null>(null);
  const [esNueva, setEsNueva] = useState(false);
  const [filtro, setFiltro] = useState<'TODAS' | 'COTIZACIONES' | 'PENDIENTES' | 'POR_RECIBIR' | 'FXR_ABIERTO'>('TODAS');
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  const email = (currentUserEmail || '').toLowerCase();

  const cargar = async () => {
    setCargando(true);
    try {
      const [snap, empresaSnap] = await Promise.all([
        getDocs(collection(companyRef, 'salesOrders')),
        getDoc(companyRef)
      ]);
      const lista = snap.docs.map(d => ({ ...(d.data() as any), id: d.id } as SalesOrder))
        .map(o => ({ ...o, lines: o.lines || [], approvals: o.approvals || [], deliveries: o.deliveries || [], invoices: o.invoices || [] }));
      lista.sort(porNumero);
      setOrders(lista);
      const c = (empresaSnap.data() as any)?.salesConfig;
      if (c) setCfg({ ...CONFIG_VENTAS_INICIAL, ...c });
    } catch (e: any) {
      setAviso({ tipo: 'error', texto: 'No se pudieron cargar las órdenes de venta: ' + (e?.message || e) });
    } finally {
      setCargando(false);
    }
  };
  useEffect(() => { cargar(); /* eslint-disable-next-line */ }, [studyId, company.id]);

  const ponerOrden = (o: SalesOrder) => { setOrders(prev => [o, ...prev.filter(x => x.id !== o.id)].sort(porNumero)); setAbierta(o); };

  const guardarOrden = async (o: SalesOrder) => {
    const t = calcularTotales(o.lines);
    const limpia: SalesOrder = { ...o, ...t, updatedAt: new Date().toISOString() };
    await setDoc(doc(companyRef, 'salesOrders', limpia.id), JSON.parse(JSON.stringify(limpia, (_k, v) => (v === undefined ? null : v))));
    ponerOrden(limpia);
    return limpia;
  };

  const siguienteNumero = async (contador: 'salesOrders' | 'salesQuotes'): Promise<number> => {
    const ref = doc(companyRef, 'counters', contador);
    const maxLocal = orders.reduce((m, o) => Math.max(m, (contador === 'salesOrders' ? o.number : o.quoteNumber) || 0), 0);
    return runTransaction(db, async tx => {
      const s = await tx.get(ref);
      const ultimo = s.exists() ? Number((s.data() as any).lastNumber) || 0 : 0;
      const n = Math.max(ultimo, maxLocal) + 1;
      tx.set(ref, { lastNumber: n, updatedAt: new Date().toISOString() }, { merge: true });
      return n;
    });
  };

  const nuevaOC = (status: 'COTIZACION' | 'BORRADOR') => {
    setEsNueva(true);
    setAbierta({
      id: '', number: 0, date: hoy(), customerRut: '', customerName: '',
      paymentTerms: cfg.defaultPaymentTerms || '', deliveryPlace: cfg.defaultDeliveryPlace || '',
      lines: [lineaVacia()], neto: 0, exento: 0, iva: 0, total: 0,
      status, approvals: [], deliveries: [], invoices: [],
      createdBy: currentUserEmail || '', createdAt: new Date().toISOString()
    });
  };

  const visibles = orders.filter(o => {
    if (filtro === 'COTIZACIONES') return o.status === 'COTIZACION';
    if (filtro === 'PENDIENTES') return o.status === 'PENDIENTE_N1' || o.status === 'PENDIENTE_N2';
    if (filtro === 'POR_RECIBIR') return o.status === 'APROBADA' || o.status === 'ENTREGADA_PARCIAL';
    if (filtro === 'FXR_ABIERTO') return Math.abs(fxeAbierto(o)) > 0 && o.status !== 'ANULADA';
    return true;
  });

  const fxrTotalAbierto = orders.filter(o => o.status !== 'ANULADA').reduce((s, o) => s + fxeAbierto(o), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900" title="Cotización → orden de venta → entrega → factura. Lo entregado sin facturar queda en Facturas por Emitir. La factura electrónica se emite fuera del sistema y aquí solo se asocia.">Ventas · Órdenes de Venta</h2>
        </div>
        <div className="flex gap-2">
          <button className={btnSec} onClick={() => setVista(vista === 'config' ? 'lista' : 'config')}>
            <Settings size={15} /> {vista === 'config' ? 'Volver a órdenes' : 'Configuración'}
          </button>
          {vista === 'lista' && !isReadOnly && <button className={btnSec} onClick={() => nuevaOC('COTIZACION')}><Plus size={15} /> Nueva cotización</button>}
          {vista === 'lista' && !isReadOnly && <button className={btnPri} onClick={() => nuevaOC('BORRADOR')}><Plus size={15} /> Nueva O/V</button>}
        </div>
      </div>

      {aviso && (
        <div className={`rounded-lg px-3 py-2 text-sm flex justify-between items-start gap-3 ${aviso.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
          <span>{aviso.texto}</span>
          <button onClick={() => setAviso(null)}><X size={14} /></button>
        </div>
      )}

      {!cfg.facturasPorEmitirAccountId && (
        <div className="rounded-lg px-3 py-2 text-sm bg-amber-50 border border-amber-200 text-amber-900">
          Falta elegir la cuenta <b>Facturas por Emitir</b> (en Configuración). Sin ella se pueden hacer órdenes, pero no entregas contables.
        </div>
      )}

      {vista === 'config' && (
        <ConfigPanel
          cfg={cfg} accounts={accounts} disabled={isReadOnly || !isAdmin}
          onSave={async (c) => {
            try {
              await updateDoc(companyRef, { salesConfig: JSON.parse(JSON.stringify(c)) });
              setCfg(c);
              setAviso({ tipo: 'ok', texto: 'Configuración de ventas guardada.' });
              onRefresh();
            } catch (e: any) {
              setAviso({ tipo: 'error', texto: 'No se pudo guardar: ' + (e?.message || e) });
            }
          }}
        />
      )}

      {vista === 'lista' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {([['TODAS', 'Todas'], ['COTIZACIONES', 'Cotizaciones'], ['PENDIENTES', 'Por aprobar'], ['POR_RECIBIR', 'Por entregar'], ['FXR_ABIERTO', 'Con saldo en Fact. por Emitir']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setFiltro(k)}
                className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${filtro === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300'}`}>{l}</button>
            ))}
            <span className="ml-auto text-sm text-slate-600">Saldo abierto en Facturas por Emitir: <b className={fxrTotalAbierto === 0 ? 'text-slate-700' : 'text-amber-700'}>{clp(fxrTotalAbierto)}</b></span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs">
                <tr>
                  <th className="text-left px-3 py-2">N°</th><th className="text-left px-3 py-2">Fecha</th>
                  <th className="text-left px-3 py-2">Cliente</th><th className="text-right px-3 py-2">Total</th>
                  <th className="text-left px-3 py-2">Estado</th><th className="text-right px-3 py-2">Fact. por Emitir abierto</th>
                </tr>
              </thead>
              <tbody>
                {cargando && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">Cargando…</td></tr>}
                {!cargando && visibles.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No hay órdenes de venta en esta vista.</td></tr>}
                {visibles.map(o => (
                  <tr key={o.id} className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => { setEsNueva(false); setAbierta(o); }}>
                    <td className="px-3 py-2 font-semibold">{referenciaDe(o)}</td>
                    <td className="px-3 py-2">{fechaCL(o.date)}</td>
                    <td className="px-3 py-2">{o.customerName}<div className="text-xs text-slate-400">{formatearRut(o.customerRut)}</div></td>
                    <td className="px-3 py-2 text-right">{clp(o.total)}</td>
                    <td className="px-3 py-2"><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${ESTADOS_OV[o.status].tono}`}>{ESTADOS_OV[o.status].label}</span></td>
                    <td className="px-3 py-2 text-right">{fxeContabilizado(o) || fxeFacturado(o) ? clp(fxeAbierto(o)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {abierta && (
        <OrdenModal
          key={abierta.id || 'nueva'}
          oc={abierta} esNueva={esNueva} cfg={cfg} company={company} accounts={accounts} auxiliaries={auxiliaries}
          products={products} rcvDocuments={rcvDocuments} email={email} isAdmin={isAdmin} isReadOnly={isReadOnly}
          onClose={() => { setAbierta(null); setEsNueva(false); }}
          onSave={async (o) => {
            let obj = o;
            // La cotización lleva su propio número; el de la orden se asigna cuando el cliente acepta
            if (obj.status === 'COTIZACION') {
              if (!obj.id) { const n = await siguienteNumero('salesQuotes'); obj = { ...obj, id: `cot-${n}`, quoteNumber: n }; }
            } else if (!obj.number && obj.status !== 'ANULADA') {
              const n = await siguienteNumero('salesOrders');
              obj = { ...obj, id: obj.id || `oc-${n}`, number: n };
            }
            setEsNueva(false);
            return guardarOrden(obj);
          }}
          warehouses={warehouses} costCenters={costCenters} expenseItems={expenseItems} masterParams={masterParams} maxNumeroLocal={maxNumeroLocal}
          onGuardada={ponerOrden}
          onRefresh={onRefresh}
          onMensaje={(tipo, texto) => setAviso({ tipo, texto })}
        />
      )}
    </div>
  );
}

/* ───────────── Configuración ───────────── */
function ConfigPanel({ cfg, accounts, disabled, onSave }: { cfg: SalesConfig; accounts: ChartOfAccount[]; disabled: boolean; onSave: (c: SalesConfig) => Promise<void> }) {
  const [c, setC] = useState<SalesConfig>(cfg);
  const [n1, setN1] = useState((cfg.level1Emails || []).join(', '));
  const [n2, setN2] = useState((cfg.level2Emails || []).join(', '));
  const [guardando, setGuardando] = useState(false);
  const niveles = nivelesAprobacion(c);
  const lista = (t: string) => t.split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  const faltanAprobadores = niveles > 0 && (lista(n1).length === 0 || (niveles === 2 && lista(n2).length === 0));
  const imputables = accounts.filter(a => a.isImputable !== false);
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 max-w-3xl">
      {disabled && <p className="text-xs text-amber-700">Solo un administrador del estudio puede cambiar esta configuración.</p>}
      <div>
        <label className="text-sm font-semibold text-slate-700">Cuenta “Facturas por Emitir”</label>
        <p className="text-xs text-slate-500 mb-1">Elige una cuenta que ya exista en el plan de cuentas (el sistema no la crea). Aquí se registra lo entregado al cliente antes de emitir la factura.</p>
        <select disabled={disabled} className={inputCls} value={c.facturasPorEmitirAccountId || ''} onChange={e => setC({ ...c, facturasPorEmitirAccountId: e.target.value || undefined })}>
          <option value="">— Seleccionar cuenta —</option>
          {imputables.map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
        </select>
        {(() => {
          const sel = accounts.find(a => a.id === c.facturasPorEmitirAccountId);
          if (!sel) return null;
          const ok = sel.requiereAuxiliarRUT && sel.requiereDocumento;
          return ok ? null : <p className="text-xs text-amber-700 mt-1">Recomendado: marca esta cuenta con “Requiere auxiliar RUT” y “Requiere documento” en el plan de cuentas, para que la entrega y la factura se neteen por cliente y O/V en Auxiliares.</p>;
        })()}
      </div>
      <div>
        <label className="text-sm font-semibold text-slate-700">Aprobación de las órdenes de venta</label>
        <p className="text-xs text-slate-500 mb-1">Por defecto no necesitan aprobación. Si eliges 1 o 2 niveles, la orden queda esperando a los aprobadores antes de poder usarse.</p>
        <select disabled={disabled} className={inputCls + ' max-w-xs'} value={niveles} onChange={e => setC({ ...c, approvalLevels: Number(e.target.value) as 0 | 1 | 2, approvalRequired: Number(e.target.value) > 0 })}>
          <option value={0}>Sin aprobación</option>
          <option value={1}>1 nivel de aprobación</option>
          <option value={2}>2 niveles de aprobación</option>
        </select>
      </div>
      {niveles > 0 && (
        <div className="grid md:grid-cols-2 gap-3">
          <div>
            <label className="text-sm font-semibold text-slate-700">Aprobadores nivel 1 (correos)</label>
            <textarea disabled={disabled} rows={2} className={inputCls} value={n1} onChange={e => setN1(e.target.value)} placeholder="jefe@empresa.cl, otro@empresa.cl" />
          </div>
          {niveles === 2 && (
            <div>
              <label className="text-sm font-semibold text-slate-700">Aprobadores nivel 2 (correos)</label>
              <textarea disabled={disabled} rows={2} className={inputCls} value={n2} onChange={e => setN2(e.target.value)} placeholder="gerente@empresa.cl" />
            </div>
          )}
          {faltanAprobadores && <p className="md:col-span-2 text-xs text-rose-700">Falta indicar al menos un correo por cada nivel elegido. Un administrador del estudio siempre puede aprobar.</p>}
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        <div><label className="text-sm font-semibold text-slate-700">Condición de pago por defecto</label>
          <input disabled={disabled} className={inputCls} value={c.defaultPaymentTerms || ''} onChange={e => setC({ ...c, defaultPaymentTerms: e.target.value })} placeholder="30 días" /></div>
        <div><label className="text-sm font-semibold text-slate-700">Lugar de entrega por defecto</label>
          <input disabled={disabled} className={inputCls} value={c.defaultDeliveryPlace || ''} onChange={e => setC({ ...c, defaultDeliveryPlace: e.target.value })} /></div>
      </div>
      <div><label className="text-sm font-semibold text-slate-700">Texto al pie de la O/V impresa</label>
        <textarea disabled={disabled} rows={2} className={inputCls} value={c.footerNotes || ''} onChange={e => setC({ ...c, footerNotes: e.target.value })} placeholder="Indicar N° de O/V en la factura. Despachar con guía de despacho." /></div>
      <button className={btnPri} disabled={disabled || guardando || faltanAprobadores} onClick={async () => {
        setGuardando(true);
        try { await onSave({ ...c, approvalLevels: niveles, approvalRequired: niveles > 0, level1Emails: lista(n1), level2Emails: niveles === 2 ? lista(n2) : [], level2MinAmount: 0 }); } finally { setGuardando(false); }
      }}>Guardar configuración</button>
    </div>
  );
}

/* ───────────── Detalle / edición de una O/V ───────────── */
interface ModalProps {
  oc: SalesOrder; esNueva: boolean; cfg: SalesConfig; company: Company; accounts: ChartOfAccount[];
  auxiliaries: Auxiliary[]; products: ProductService[]; rcvDocuments: RCVDocument[]; email: string;
  isAdmin: boolean; isReadOnly: boolean;
  onClose: () => void;
  onSave: (o: SalesOrder) => Promise<SalesOrder>;
  warehouses: Warehouse[]; costCenters: CostCenterMaster[]; expenseItems: ExpenseItemMaster[]; masterParams?: Props['masterParams']; maxNumeroLocal: number;
  /** La orden ya se grabó junto con su comprobante y su stock: solo se actualiza la lista */
  onGuardada: (o: SalesOrder) => void;
  onRefresh: () => void;
  onMensaje: (tipo: 'ok' | 'error', texto: string) => void;
}

function OrdenModal(p: ModalProps) {
  const { cfg, accounts, products, auxiliaries, rcvDocuments, company, email, isAdmin, isReadOnly } = p;
  const [oc, setOc] = useState<SalesOrder>(p.oc);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState('');
  const [comentario, setComentario] = useState('');
  const editable = !isReadOnly && (oc.status === 'COTIZACION' || oc.status === 'BORRADOR' || oc.status === 'RECHAZADA');
  const totales = calcularTotales(oc.lines);

  const clientes = useMemo(() => auxiliaries.filter(a => a.rut), [auxiliaries]);
  const cuentaFxe = cfg.facturasPorEmitirAccountId ? accounts.find(a => a.id === cfg.facturasPorEmitirAccountId) : undefined;

  const run = async (fn: () => Promise<void>) => {
    setTrabajando(true); setError('');
    try { await fn(); } catch (e: any) { setError(e?.message || String(e)); } finally { setTrabajando(false); }
  };

  const setLinea = (id: string, cambios: Partial<SalesOrderLine>) =>
    setOc(prev => ({ ...prev, lines: prev.lines.map(l => (l.id === id ? { ...l, ...cambios } : l)) }));

  const elegirProducto = (lineId: string, productId: string) => {
    const pr = products.find(x => x.id === productId);
    if (!pr) { setLinea(lineId, { productId: undefined }); return; }
    setLinea(lineId, {
      productId: pr.id, code: pr.code, name: pr.name, type: pr.type, unit: pr.unitOfMeasure || 'UN',
      unitPriceNeto: pr.salesPrice || 0, exento: !!pr.taxExempt,
      contabilizaEnEntrega: pr.contabilizaEnEntrega !== false,
      costCenter: pr.defaultCostCenterId || undefined, expenseItem: pr.defaultItemGastoId || undefined,
      accountId: pr.salesAccountId || undefined
    });
  };

  const validar = (): string | null => {
    if (!oc.customerRut.trim() || !oc.customerName.trim()) return 'Falta el cliente (RUT y nombre).';
    const util = oc.lines.filter(l => l.name.trim() && l.quantity > 0);
    if (util.length === 0) return 'Agrega al menos una línea con descripción y cantidad.';
    return null;
  };

  const guardar = async (siguienteEstado?: SalesOrder['status']) => {
    const v = validar(); if (v) { setError(v); return; }
    await run(async () => {
      const lines = oc.lines.filter(l => l.name.trim() && l.quantity > 0);
      const guardada = await p.onSave({
        ...oc, lines, customerRut: formatearRut(oc.customerRut),
        status: siguienteEstado ? siguienteEstado : (oc.status === 'RECHAZADA' ? 'BORRADOR' : oc.status)
      });
      setOc(guardada);
      p.onMensaje('ok', `${guardada.number ? 'Orden' : 'Cotización'} ${referenciaDe(guardada)} guardada (${ESTADOS_OV[guardada.status].label}).`);
    });
  };

  const enviar = () => guardar(estadoAlEnviar(cfg));

  const decidir = (level: 1 | 2, decision: 'APROBADA' | 'RECHAZADA') => run(async () => {
    const aprob = { level, decision, by: email, at: new Date().toISOString(), comment: comentario.trim() || undefined };
    const status = decision === 'APROBADA' ? estadoTrasAprobar(level, oc.total, cfg) : 'RECHAZADA';
    const g = await p.onSave({ ...oc, status, approvals: [...oc.approvals, aprob] });
    setOc(g); setComentario('');
    p.onMensaje('ok', `Orden ${referenciaOV(g.number)}: ${decision === 'APROBADA' ? 'aprobada' : 'rechazada'} (nivel ${level}).`);
  });

  const anularOC = () => run(async () => {
    if (oc.deliveries.some(r => !r.anulada)) throw new Error('Tiene entregas vigentes. Anúlalas primero.');
    if (oc.invoices.length) throw new Error('Tiene facturas asociadas. Quítalas primero.');
    const g = await p.onSave({ ...oc, status: 'ANULADA' });
    setOc(g);
  });

  /* ── Entrega ── */
  const [recFecha, setRecFecha] = useState(hoy());
  const [recNotas, setRecNotas] = useState('');
  const [recQty, setRecQty] = useState<Record<string, number>>({});
  const bodegas = p.warehouses.filter(w => w.estado !== 'Inactivo');
  const [bodegaId, setBodegaId] = useState(() => (bodegas.find(w => w.isDefault) || bodegas[0])?.id || '');
  const bodega = bodegas.find(w => w.id === bodegaId);
  const producto = (l: SalesOrderLine) => (l.productId ? products.find(x => x.id === l.productId && x.type === 'PRODUCT') : undefined);
  const mueveStock = oc.lines.some(l => producto(l));
  const ctx = { studyId: company.studyId || '', companyId: company.id, maxNumeroLocal: p.maxNumeroLocal };
  const aLinea = (accountId: string, x: Partial<VoucherLine>): VoucherLine => {
    const a = accounts.find(c => c.id === accountId)!;
    return { accountId: a.id, accountCode: a.code, accountName: a.name, debit: 0, credit: 0, ...x };
  };
  const terminar = (o: SalesOrder): SalesOrder => ({ ...o, ...calcularTotales(o.lines), updatedAt: new Date().toISOString() });

  /** Comprobante, stock y orden se graban en una sola operación */
  const registrarRecepcion = () => run(async () => {
    if (!cuentaFxe) throw new Error('Primero elige la cuenta Facturas por Emitir en Configuración.');
    const sel = oc.lines.filter(l => (recQty[l.id] || 0) > 0);
    if (!sel.length) throw new Error('Indica la cantidad entregada de al menos una línea.');
    for (const l of sel) {
      if ((recQty[l.id] || 0) > cantidadPendiente(l) + 1e-9) throw new Error(`“${l.name}”: entregas más de lo pendiente (${cantidadPendiente(l)}).`);
    }
    const ref = referenciaDe(oc), numero = `${ref}-E${oc.deliveries.length + 1}`, ahora = new Date().toISOString();
    const items: ItemStock[] = sel.map(l => ({ lineId: l.id, productId: producto(l)?.id, cantidad: recQty[l.id] }));
    const r = await moverOrden<SalesOrder>(ctx, {
      coleccion: 'salesOrders', id: oc.id, updatedAt: oc.updatedAt, productoIds: items.flatMap(i => (i.productId ? [i.productId] : [])),
      preparar: frescos => {
        const stock = planStock({ sentido: 'OUT', items, productos: frescos, bodega, companyId: company.id, fecha: recFecha, documento: numero, tipoDocumento: 'ENTREGA', rut: formatearRut(oc.customerRut), nombre: oc.customerName, usuario: email, ahora });
        const lineasRec = sel.map(l => ({ lineId: l.id, quantity: recQty[l.id], amountNeto: montoEntregaLinea(l, recQty[l.id]), unitCost: stock.costoPorLinea[l.id] }));
        const asiento = armarAsientoEntrega(oc, lineasRec, l => l.accountId, cuentaFxe.id);
        if (asiento.sinCuenta.length) throw new Error('Falta la cuenta de ingreso (en el producto o en la línea) de: ' + asiento.sinCuenta.join(', '));
        const lines: VoucherLine[] = asiento.lines.map(({ accountId, conAuxiliar, ...x }) => aLinea(accountId, { ...x, ...(conAuxiliar ? { auxiliaryRut: formatearRut(oc.customerRut), auxiliaryName: oc.customerName, documentRef: ref, documentType: 'OV' } : {}) }));
        if (!stock.errores.length) lines.push(...lineasCostoVentas(sel.filter(l => stock.costoPorLinea[l.id] > 0).map(l => ({ productId: l.productId!, productName: l.name, quantity: recQty[l.id], unitCostNeto: stock.costoPorLinea[l.id], type: 'PRODUCT' as const, costCenter: l.costCenter, expenseItem: l.expenseItem })), frescos, p.masterParams, accounts, numero));
        const nuevas = oc.lines.map(l => ({ ...l, deliveredQty: (l.deliveredQty || 0) + (recQty[l.id] || 0) }));
        return {
          stock,
          ...(lines.length ? { comprobante: { date: recFecha, gloss: `Entrega ${numero} - ${oc.customerName}`, lines: sanitizeVoucherLines(lines, accounts), origin: 'VENTAS' as const } } : {}),
          orden: c => {
            const mov: SalesDelivery = { id: nuevoId(), number: numero, date: recFecha, notes: recNotas.trim() || undefined, lines: lineasRec, totalNeto: asiento.total, moveStock: stock.movimientos.length > 0,
              warehouseId: stock.movimientos.length ? bodega?.id : undefined, warehouseName: stock.movimientos.length ? bodega?.name : undefined,
              ...(c ? { voucherId: c.id, voucherNumber: c.voucherNumber } : {}), createdBy: email, createdAt: ahora };
            return terminar({ ...oc, lines: nuevas, deliveries: [...oc.deliveries, mov], status: estadoSegunEntrega(nuevas) });
          },
        };
      },
    });
    setOc(r.orden); p.onGuardada(r.orden); setRecQty({}); setRecNotas('');
    p.onRefresh();
    p.onMensaje('ok', [
      `Entrega ${numero} registrada${r.comprobante ? `, comprobante N° ${r.comprobante.voucherNumber}` : ' sin comprobante: se contabiliza con la factura'}.`,
      r.stock.movimientos.length ? `Stock actualizado en ${r.stock.movimientos.length} producto(s).` : '',
      r.stock.sinCosto.length ? `Sin costo de venta, porque su costo promedio es cero: ${r.stock.sinCosto.join(', ')}.` : '',
      r.stock.avisos.length ? `En o bajo el stock mínimo: ${r.stock.avisos.join('; ')}.` : '',
    ].filter(Boolean).join(' '));
  });

  const anularRecepcion = (r: SalesDelivery) => run(async () => {
    if (oc.invoices.length) throw new Error('Esta orden ya tiene facturas asociadas; quita la factura antes de anular la entrega.');
    if (!window.confirm(`¿Anular la entrega ${r.number}?${r.voucherId ? '\nSe hará un comprobante de reverso con fecha de hoy.' : ''}${r.moveStock ? '\nEl stock vuelve a como estaba.' : ''}`)) return;
    let original: Voucher | undefined;
    if (r.voucherId) {
      const s = await getDoc(doc(db, 'studies', ctx.studyId, 'companies', ctx.companyId, 'vouchers', r.voucherId));
      if (!s.exists()) throw new Error('No se encontró el comprobante original.');
      original = s.data() as Voucher;
    }
    const items: ItemStock[] = r.moveStock ? r.lines.filter(x => x.unitCost !== undefined).map(x => ({ lineId: x.lineId, productId: oc.lines.find(l => l.id === x.lineId)?.productId, cantidad: x.quantity, costo: x.unitCost })) : [];
    const g = await moverOrden<SalesOrder>(ctx, {
      coleccion: 'salesOrders', id: oc.id, updatedAt: oc.updatedAt, productoIds: items.flatMap(i => (i.productId ? [i.productId] : [])),
      preparar: frescos => ({
        stock: planStock({ sentido: 'IN', anulacion: true, items, productos: frescos, bodega: r.warehouseId ? { id: r.warehouseId, name: r.warehouseName || '' } : undefined, companyId: company.id, fecha: hoy(), documento: r.number, tipoDocumento: 'ENTREGA', rut: formatearRut(oc.customerRut), nombre: oc.customerName, usuario: email, ahora: new Date().toISOString() }),
        // Si el comprobante ya estaba anulado, no hay nada que reversar
        ...(original && original.status !== 'Anulado' ? { comprobante: { date: hoy(), gloss: `Anulación entrega ${r.number} - ${oc.customerName}`, lines: reversarLineas(original.lines || []), origin: 'VENTAS' as const } } : {}),
        orden: c => {
          const lines = oc.lines.map(l => { const rl = r.lines.find(x => x.lineId === l.id); return rl ? { ...l, deliveredQty: Math.max(0, (l.deliveredQty || 0) - rl.quantity) } : l; });
          return terminar({ ...oc, lines, deliveries: oc.deliveries.map(x => (x.id === r.id ? { ...x, anulada: true, reversalVoucherId: c?.id } : x)), status: estadoSegunEntrega(lines) });
        },
      }),
    });
    setOc(g.orden); p.onGuardada(g.orden); p.onRefresh();
    p.onMensaje('ok', `Entrega ${r.number} anulada${g.comprobante ? `, comprobante de reverso N° ${g.comprobante.voucherNumber}` : ''}${g.stock.movimientos.length ? '; stock devuelto' : ''}.`);
  });

  /* ── Facturas ── */
  const rutLimpio = (s: string) => (s || '').replace(/[^0-9kK]/g, '').toUpperCase();
  const facturasDisponibles = rcvDocuments.filter(d =>
    d.tipoRegistro === 'Venta' && !d.estadoContabilizado && !d.salesOrderId &&
    rutLimpio(d.rutReceptor) === rutLimpio(oc.customerRut) && d.tipoDoc !== '61'
  );
  const [facSel, setFacSel] = useState('');
  const [facFxr, setFacFxr] = useState<number | ''>('');
  const facElegida = facturasDisponibles.find(d => d.id === facSel);
  useEffect(() => {
    if (facElegida) setFacFxr(sugerirFxeNeto(oc, Number(facElegida.montoNeto) || 0));
  }, [facSel]); // eslint-disable-line

  const asociarFactura = () => run(async () => {
    if (!facElegida) throw new Error('Elige una factura.');
    if (!cuentaFxe) throw new Error('Primero elige la cuenta Facturas por Emitir en Configuración.');
    const fxr = Math.min(Math.max(0, Number(facFxr) || 0), Number(facElegida.montoNeto) || 0);
    await updateDoc(doc(db, 'studies', company.studyId || '', 'companies', company.id, 'rcvDocuments', facElegida.id), {
      salesOrderId: oc.id, salesOrderNumber: oc.number, salesFxeNeto: fxr, salesFxeAccountId: cuentaFxe.id
    });
    const g = await p.onSave({
      ...oc,
      invoices: [...oc.invoices, { rcvId: facElegida.id, tipoDoc: facElegida.tipoDoc, folio: facElegida.folio, date: facElegida.fechaEmision, montoNeto: Number(facElegida.montoNeto) || 0, fxeNeto: fxr }]
    });
    setOc(g); setFacSel(''); setFacFxr(''); p.onRefresh();
    p.onMensaje('ok', `Factura ${facElegida.folio} asociada a ${referenciaOV(oc.number)}. Al contabilizarla en RCV, ${clp(fxr)} netea Facturas por Emitir.`);
  });

  const quitarFactura = (rcvId: string) => run(async () => {
    const doc0 = rcvDocuments.find(d => d.id === rcvId);
    if (doc0?.estadoContabilizado) throw new Error('La factura ya está contabilizada; descontabilízala antes de quitar la referencia.');
    await updateDoc(doc(db, 'studies', company.studyId || '', 'companies', company.id, 'rcvDocuments', rcvId), {
      salesOrderId: null, salesOrderNumber: null, salesFxeNeto: null, salesFxeAccountId: null
    });
    const g = await p.onSave({ ...oc, invoices: oc.invoices.filter(i => i.rcvId !== rcvId) });
    setOc(g); p.onRefresh();
  });

  const puedeDecidir = puedeAprobar(email, oc.status, cfg, isAdmin);
  const nivelDecision: 1 | 2 = oc.status === 'PENDIENTE_N2' ? 2 : 1;
  const recibible = !isReadOnly && (oc.status === 'APROBADA' || oc.status === 'ENTREGADA_PARCIAL');
  const hayFxr = oc.deliveries.length > 0 || oc.invoices.length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-5xl">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <FileText size={18} className="text-blue-600" />
            <h3 className="font-bold text-slate-900">{oc.number ? `Orden de Venta ${referenciaOV(oc.number)}` : oc.quoteNumber ? `Cotización ${referenciaDe(oc)}` : oc.status === 'COTIZACION' ? 'Nueva cotización' : 'Nueva Orden de Venta'}</h3>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${ESTADOS_OV[oc.status].tono}`}>{ESTADOS_OV[oc.status].label}</span>
          </div>
          <div className="flex items-center gap-2">
            {oc.id && <button className={btnSec} onClick={() => imprimirOrdenVenta(oc, company, cfg, accounts)}><Printer size={15} /> Imprimir / PDF</button>}
            <button onClick={p.onClose} className="p-1.5 rounded-lg hover:bg-slate-100"><X size={18} /></button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {error && <div className="rounded-lg px-3 py-2 text-sm bg-rose-50 border border-rose-200 text-rose-800 whitespace-pre-line">{error}</div>}

          {/* Cliente y condiciones */}
          <div className="grid md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="text-xs font-semibold text-slate-600">Cliente (busca por nombre o RUT)</label>
              <input disabled={!editable} list="ventas-clientes" className={inputCls} value={oc.customerName}
                onChange={e => {
                  const v = e.target.value;
                  const a = clientes.find(x => x.name === v || formatearRut(x.rut) === v);
                  setOc(prev => a ? { ...prev, customerName: a.name, customerRut: formatearRut(a.rut), customerEmail: (a as any).email || prev.customerEmail, customerAddress: (a as any).address || prev.customerAddress } : { ...prev, customerName: v });
                }} placeholder="Razón social del cliente" />
              <datalist id="ventas-clientes">
                {clientes.map(a => <option key={a.id} value={a.name}>{formatearRut(a.rut)}</option>)}
              </datalist>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">RUT</label>
              <input disabled={!editable} className={inputCls} value={oc.customerRut} onChange={e => setOc({ ...oc, customerRut: e.target.value })} onBlur={() => setOc(prev => ({ ...prev, customerRut: formatearRut(prev.customerRut) }))} placeholder="11.111.111-1" />
            </div>
            <div><label className="text-xs font-semibold text-slate-600">Fecha</label>
              <input disabled={!editable} type="date" className={inputCls} value={oc.date} onChange={e => setOc({ ...oc, date: e.target.value })} /></div>
            {!oc.number && oc.status === 'COTIZACION' && <div><label className="text-xs font-semibold text-slate-600">Válida hasta</label>
              <input disabled={!editable} type="date" className={inputCls} value={oc.validUntil || ''} onChange={e => setOc({ ...oc, validUntil: e.target.value || undefined })} /></div>}
            <div><label className="text-xs font-semibold text-slate-600">Condición de pago</label>
              <input disabled={!editable} className={inputCls} value={oc.paymentTerms || ''} onChange={e => setOc({ ...oc, paymentTerms: e.target.value })} /></div>
            <div><label className="text-xs font-semibold text-slate-600">Fecha de entrega</label>
              <input disabled={!editable} type="date" className={inputCls} value={oc.deliveryDate || ''} onChange={e => setOc({ ...oc, deliveryDate: e.target.value })} /></div>
            <div className="md:col-span-3"><label className="text-xs font-semibold text-slate-600">Lugar de entrega y observaciones</label>
              <input disabled={!editable} className={inputCls} value={oc.deliveryPlace || ''} onChange={e => setOc({ ...oc, deliveryPlace: e.target.value })} placeholder="Dirección de entrega" />
              <textarea disabled={!editable} rows={2} className={inputCls + ' mt-2'} value={oc.notes || ''} onChange={e => setOc({ ...oc, notes: e.target.value })} placeholder="Observaciones para el cliente" /></div>
          </div>

          {/* Líneas */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-sm min-w-[860px]">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-2 py-2 text-left w-48">Producto / Servicio</th>
                  <th className="px-2 py-2 text-left">Descripción</th>
                  <th className="px-2 py-2 text-right w-20">Cant.</th>
                  <th className="px-2 py-2 text-right w-28">Precio neto</th>
                  <th className="px-2 py-2 text-right w-28">Importe</th>
                  {!editable && <th className="px-2 py-2 text-right w-24">Entregado</th>}
                  {editable && <th className="px-2 py-2 w-10" />}
                </tr>
              </thead>
              <tbody>
                {oc.lines.map(l => (
                  <tr key={l.id} className="border-t border-slate-100 align-top">
                    <td className="px-2 py-1.5">
                      {editable ? (
                        <select className={inputCls} value={l.productId || ''} onChange={e => elegirProducto(l.id, e.target.value)}>
                          <option value="">Línea libre</option>
                          {products.filter(x => x.estado !== 'Inactivo').map(x => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}
                        </select>
                      ) : <span className="text-xs text-slate-500">{l.code || 'Libre'}</span>}
                      {editable && !l.productId && (
                        <select className={inputCls + ' mt-1'} value={l.accountId || ''} onChange={e => setLinea(l.id, { accountId: e.target.value || undefined })}>
                          <option value="">Cuenta de ingreso…</option>
                          {accounts.filter(a => a.isImputable !== false && a.type === 'Ingreso').map(a => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <input disabled={!editable} className={inputCls} value={l.name} onChange={e => setLinea(l.id, { name: e.target.value })} placeholder="Descripción" />
                      {(p.costCenters.length > 0 || p.expenseItems.length > 0) && (editable ? (
                        <div className="flex gap-1 mt-1">
                          {p.costCenters.length > 0 && <select aria-label="Centro de costo" className={inputCls + ' text-xs'} value={l.costCenter || ''} onChange={e => setLinea(l.id, { costCenter: e.target.value || undefined })}>
                            <option value="">Centro de costo…</option>{p.costCenters.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</select>}
                          {p.expenseItems.length > 0 && <select aria-label="Ítem de gasto" className={inputCls + ' text-xs'} value={l.expenseItem || ''} onChange={e => setLinea(l.id, { expenseItem: e.target.value || undefined })}>
                            <option value="">Ítem…</option>{p.expenseItems.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</select>}
                        </div>
                      ) : (l.costCenter || l.expenseItem) ? <div className="text-[11px] text-slate-500 mt-0.5">{[l.costCenter && `CC ${l.costCenter}`, l.expenseItem && `Ítem ${l.expenseItem}`].filter(Boolean).join(' · ')}</div> : null)}
                      {editable && (
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                          <input type="checkbox" className="accent-blue-600" checked={l.contabilizaEnEntrega} onChange={e => setLinea(l.id, { contabilizaEnEntrega: e.target.checked })} />
                          Devenga ingreso al entregar (si no, solo con la factura)
                        </label>
                      )}
                      {!editable && !l.contabilizaEnEntrega && <div className="text-[11px] text-slate-400 mt-0.5">Se contabiliza con la factura</div>}
                    </td>
                    <td className="px-2 py-1.5"><InputNumeroEvento disabled={!editable} min={0} className={inputCls + ' text-right'} value={l.quantity} onChange={e => setLinea(l.id, { quantity: Number(e.target.value) || 0 })} decimales={4} /></td>
                    <td className="px-2 py-1.5"><InputNumeroEvento disabled={!editable} min={0} className={inputCls + ' text-right'} value={l.unitPriceNeto} onChange={e => setLinea(l.id, { unitPriceNeto: Number(e.target.value) || 0 })} decimales={4} /></td>
                    <td className="px-2 py-1.5 text-right pt-3">{clp(importeLinea(l))}{l.exento && <div className="text-[10px] text-slate-400">exento</div>}</td>
                    {!editable && <td className="px-2 py-1.5 text-right pt-3">{l.deliveredQty || 0} / {l.quantity}</td>}
                    {editable && <td className="px-2 py-1.5"><button className="p-1.5 text-slate-400 hover:text-rose-600" onClick={() => setOc(prev => ({ ...prev, lines: prev.lines.filter(x => x.id !== l.id) }))}><Trash2 size={15} /></button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            {editable ? <button className={btnSec} onClick={() => setOc(prev => ({ ...prev, lines: [...prev.lines, lineaVacia()] }))}><Plus size={15} /> Agregar línea</button> : <span />}
            <div className="text-sm space-y-0.5 text-right min-w-[220px]">
              <div className="flex justify-between gap-6"><span className="text-slate-500">Neto</span><span>{clp(totales.neto)}</span></div>
              {totales.exento > 0 && <div className="flex justify-between gap-6"><span className="text-slate-500">Exento</span><span>{clp(totales.exento)}</span></div>}
              <div className="flex justify-between gap-6"><span className="text-slate-500">IVA 19%</span><span>{clp(totales.iva)}</span></div>
              <div className="flex justify-between gap-6 font-bold text-base border-t border-slate-200 pt-1"><span>Total</span><span>{clp(totales.total)}</span></div>
            </div>
          </div>

          {/* Acciones de borrador */}
          {editable && (
            <div className="flex flex-wrap gap-2">
              <button className={btnSec} disabled={trabajando} onClick={() => guardar()}>{oc.status === 'COTIZACION' ? 'Guardar cotización' : 'Guardar borrador'}</button>
              <button className={btnPri} disabled={trabajando} onClick={enviar}>
                <Send size={15} /> {oc.status === 'COTIZACION' ? 'Cliente aceptó: pasar a orden' : estadoAlEnviar(cfg) === 'APROBADA' ? 'Aprobar y emitir' : 'Enviar a aprobación'}
              </button>
              {oc.id && <button className={btnSec} disabled={trabajando} onClick={anularOC}>{oc.number ? 'Anular O/V' : 'Anular cotización'}</button>}
            </div>
          )}

          {/* Historial de aprobación */}
          {oc.approvals.length > 0 && (
            <div className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3 space-y-1">
              {oc.approvals.map((a, i) => (
                <div key={i}>Nivel {a.level}: <b>{a.decision === 'APROBADA' ? 'aprobada' : 'rechazada'}</b> por {a.by} · {fechaCL(a.at)}{a.comment ? ` — “${a.comment}”` : ''}</div>
              ))}
            </div>
          )}

          {(oc.status === 'PENDIENTE_N1' || oc.status === 'PENDIENTE_N2') && (
            <div className="border border-amber-200 bg-amber-50 rounded-xl p-3 space-y-2">
              <div className="text-sm font-semibold text-amber-900">Esperando aprobación de nivel {nivelDecision}</div>
              {puedeDecidir ? (
                <>
                  <input className={inputCls} value={comentario} onChange={e => setComentario(e.target.value)} placeholder="Comentario (opcional)" />
                  <div className="flex gap-2">
                    <button className={btnPri} disabled={trabajando} onClick={() => decidir(nivelDecision, 'APROBADA')}><CheckCircle2 size={15} /> Aprobar</button>
                    <button className={btnSec} disabled={trabajando} onClick={() => decidir(nivelDecision, 'RECHAZADA')}><XCircle size={15} /> Rechazar</button>
                  </div>
                </>
              ) : <p className="text-xs text-amber-800">Tu usuario no figura como aprobador de nivel {nivelDecision}. Los aprobadores se definen en Configuración.</p>}
            </div>
          )}

          {/* Entrega */}
          {recibible && (
            <div className="border border-slate-200 rounded-xl p-3 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm"><PackageCheck size={16} className="text-emerald-600" /> Registrar entrega (total o parcial)</div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500"><tr><th className="text-left py-1">Línea</th><th className="text-right">Pendiente</th>{mueveStock && <th className="text-right">Stock</th>}<th className="text-right w-28">Entrego ahora</th><th className="text-right w-28">Contabiliza</th></tr></thead>
                  <tbody>
                    {oc.lines.filter(l => cantidadPendiente(l) > 0).map(l => (
                      <tr key={l.id} className="border-t border-slate-100">
                        <td className="py-1">{l.name}</td>
                        <td className="text-right">{cantidadPendiente(l)}</td>
                        {mueveStock && <td className="text-right">{producto(l) ? stockEn(producto(l)!, bodegaId).toLocaleString('es-CL') : '—'}</td>}
                        <td className="text-right"><InputNumeroEvento min={0} max={cantidadPendiente(l)} className={inputCls + ' text-right'} value={recQty[l.id] ?? ''} onChange={e => setRecQty({ ...recQty, [l.id]: Number(e.target.value) || 0 })} decimales={4} /></td>
                        <td className="text-right text-slate-500">{l.contabilizaEnEntrega ? clp(montoEntregaLinea(l, recQty[l.id] || 0)) : 'con factura'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {mueveStock && (bodegas.length > 0 ? (
                <label className="block text-xs font-semibold text-slate-600 max-w-xs">Bodega
                  <select className={inputCls} value={bodegaId} onChange={e => setBodegaId(e.target.value)}>{bodegas.map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select>
                </label>
              ) : <p className="text-xs text-slate-600">La empresa no tiene bodegas creadas: el stock se mueve en el total del producto.</p>)}
              <div className="grid md:grid-cols-3 gap-2">
                <div><label className="text-xs font-semibold text-slate-600">Fecha de entrega</label><input type="date" className={inputCls} value={recFecha} onChange={e => setRecFecha(e.target.value)} /></div>
                <div className="md:col-span-2"><label className="text-xs font-semibold text-slate-600">Guía de despacho / observaciones</label><input className={inputCls} value={recNotas} onChange={e => setRecNotas(e.target.value)} /></div>
              </div>
              <button className={btnPri} disabled={trabajando} onClick={registrarRecepcion}>Registrar entrega</button>
            </div>
          )}

          {/* Entregas realizadas */}
          {oc.deliveries.length > 0 && (
            <div>
              <div className="text-sm font-semibold text-slate-800 mb-1">Entregas</div>
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {oc.deliveries.map(r => (
                  <div key={r.id} className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm ${r.anulada ? 'opacity-50' : ''}`}>
                    <div>
                      <b>{r.number}</b> · {fechaCL(r.date)} {r.anulada && <span className="text-rose-600 text-xs font-semibold">ANULADA</span>}
                      <div className="text-xs text-slate-500">{r.lines.length} línea(s) · {r.totalNeto ? `${clp(r.totalNeto)} en Facturas por Emitir (comprobante N° ${r.voucherNumber})` : 'sin contabilización'}{r.moveStock ? ` · stock ${r.warehouseName ? `en ${r.warehouseName}` : 'actualizado'}` : ''}{r.notes ? ` · ${r.notes}` : ''}</div>
                    </div>
                    {!r.anulada && !isReadOnly && <button className={btnSec} disabled={trabajando} onClick={() => anularRecepcion(r)}><Undo2 size={14} /> Anular</button>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Facturas */}
          {(oc.deliveries.length > 0 || oc.invoices.length > 0 || oc.status === 'APROBADA') && oc.status !== 'ANULADA' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Link2 size={15} className="text-blue-600" /> Facturas emitidas al cliente</div>
              {oc.invoices.map(i => (
                <div key={i.rcvId} className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2 text-sm">
                  <span>Doc {i.tipoDoc} N° {i.folio} · {fechaCL(i.date)} · neto {clp(i.montoNeto)} · contra Fact. por Emitir <b>{clp(i.fxeNeto)}</b>
                    {rcvDocuments.find(d => d.id === i.rcvId)?.estadoContabilizado ? <span className="ml-2 text-emerald-700 text-xs font-semibold">contabilizada</span> : <span className="ml-2 text-amber-700 text-xs font-semibold">pendiente de contabilizar en RCV</span>}</span>
                  {!isReadOnly && <button className="text-slate-400 hover:text-rose-600" disabled={trabajando} onClick={() => quitarFactura(i.rcvId)}><X size={15} /></button>}
                </div>
              ))}
              {!isReadOnly && (
                <div className="grid md:grid-cols-[1fr_180px_auto] gap-2 items-end">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Asociar factura de venta (cargada en RCV de ventas, aún no contabilizada)</label>
                    <select className={inputCls} value={facSel} onChange={e => setFacSel(e.target.value)}>
                      <option value="">{facturasDisponibles.length ? 'Seleccionar factura…' : 'No hay facturas disponibles de este cliente'}</option>
                      {facturasDisponibles.map(d => <option key={d.id} value={d.id}>Doc {d.tipoDoc} N° {d.folio} · {fechaCL(d.fechaEmision)} · neto {clp(Number(d.montoNeto) || 0)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Neto contra Fact. por Emitir</label>
                    <InputNumeroEvento min={0} className={inputCls + ' text-right'} value={facFxr} onChange={e => setFacFxr(e.target.value === '' ? '' : Number(e.target.value))} decimales={4} />
                  </div>
                  <button className={btnPri} disabled={trabajando || !facSel} onClick={asociarFactura}>Asociar</button>
                </div>
              )}
              {hayFxr && (
                <div className="text-sm bg-slate-50 rounded-lg px-3 py-2 flex flex-wrap gap-x-6 gap-y-1">
                  <span>Entregado contabilizado: <b>{clp(fxeContabilizado(oc))}</b></span>
                  <span>Facturado contra la cuenta: <b>{clp(fxeFacturado(oc))}</b></span>
                  <span>Saldo abierto: <b className={fxeAbierto(oc) === 0 ? 'text-emerald-700' : 'text-amber-700'}>{clp(fxeAbierto(oc))}</b></span>
                  {fxeAbierto(oc) !== 0 && <span className="text-xs text-slate-500 basis-full">La diferencia queda abierta en Facturas por Emitir hasta que llegue la factura o la nota de crédito que la cierre.</span>}
                </div>
              )}
            </div>
          )}

          {(oc.status === 'ENTREGADA' || oc.status === 'ENTREGADA_PARCIAL') && !isReadOnly && (
            <div className="flex gap-2">
              <button className={btnSec} disabled={trabajando} onClick={() => run(async () => { const g = await p.onSave({ ...oc, status: 'CERRADA' }); setOc(g); })}>Cerrar O/V</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
