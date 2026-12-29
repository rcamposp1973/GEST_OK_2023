import React, { useMemo, useState } from 'react';
import type { ChartOfAccount, CostCenterMaster, ExpenseItemMaster, InventoryMovement, ProductService, Warehouse } from '../types';
import { registrarMovimientoManual } from '../servicios/ordenes';
import { auth } from '../lib/firebase';
import { lineasMovimientoManual, MOTIVOS_MANUALES, planManual, stockEn, type MotivoManual } from '../utils/stockOrdenes';
import { hoyISO } from '../utils/observerReports';
import { sanitizeVoucherLines } from '../utils/voucherValidation';
import { SearchableAccountSelect } from './SearchableAccountSelect';
import { InputNumeroEvento } from './ui/NumeroCL';

// Movimiento manual del Kardex. La contrapartida la elige el usuario: el sistema propone la última que usó y nunca la busca por nombre.

const campo = 'block w-full mt-0.5 border border-slate-300 rounded-lg px-2.5 py-2 text-sm bg-white';
const pesos = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CL')}`;
const num = (n: number) => (Number(n) || 0).toLocaleString('es-CL', { maximumFractionDigits: 4 });

export default function MovimientoKardexModal(p: {
  studyId: string; companyId: string; productos: ProductService[]; bodegas: Warehouse[]; cuentas: ChartOfAccount[]; movimientos: InventoryMovement[];
  centrosCosto: CostCenterMaster[]; items: ExpenseItemMaster[]; parametros?: { inventarioAccountId?: string; costoVentasAccountId?: string } | null;
  maxNumeroLocal: number; productoInicial?: string; onCerrar: () => void; onRegistrado: (texto: string) => void;
}) {
  const bodegas = p.bodegas.filter(b => b.estado !== 'Inactivo');
  const [motivo, setMotivo] = useState<MotivoManual>('CONTEO');
  const [productoId, setProductoId] = useState(p.productoInicial || '');
  const [bodegaId, setBodegaId] = useState((bodegas.find(b => b.isDefault) || bodegas[0])?.id || '');
  const [destinoId, setDestinoId] = useState('');
  const [cantidad, setCantidad] = useState<number | ''>('');
  const [costo, setCosto] = useState<number | ''>('');
  const [fecha, setFecha] = useState(hoyISO());
  const [documento, setDocumento] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [conComprobante, setConComprobante] = useState(true);
  const [elegida, setElegida] = useState<Partial<Record<MotivoManual, string>>>({});
  const [cc, setCc] = useState('');
  const [item, setItem] = useState('');
  const [grabando, setGrabando] = useState(false);
  const [error, setError] = useState('');

  const def = MOTIVOS_MANUALES[motivo];
  const producto = p.productos.find(x => x.id === productoId);
  const existenciasId = producto?.inventoryAssetAccountId || p.parametros?.inventarioAccountId;
  const existencias = p.cuentas.find(a => a.id === existenciasId);
  const posibles = useMemo(() => p.cuentas.filter(a => a.isImputable !== false && def.contra?.includes(a.type) && a.id !== existenciasId && !a.requiereAuxiliarRUT && !a.requiereConciliacionBancaria), [p.cuentas, def, existenciasId]);
  // Propuesta: la última contrapartida usada con este motivo; en una devolución de cliente, el costo de ventas configurado
  const ultima = useMemo(() => [...p.movimientos].filter(m => m.documentType === motivo && m.contraAccountId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0]?.contraAccountId, [p.movimientos, motivo]);
  const propuesta = ultima || (motivo === 'DEVOLUCION_CLIENTE' ? producto?.costOfGoodsAccountId || p.parametros?.costoVentasAccountId : undefined);
  const contra = posibles.find(a => a.id === (elegida[motivo] ?? propuesta));
  const bodega = bodegas.find(b => b.id === bodegaId), destino = bodegas.find(b => b.id === destinoId);
  const entraConCosto = ['APERTURA', 'COMPRA', 'DEVOLUCION_CLIENTE'].includes(motivo);
  const centro = cc || producto?.defaultCostCenterId || '', clasif = item || producto?.defaultItemGastoId || '';
  const datos = () => ({ motivo, cantidad: Number(cantidad) || 0, costo: entraConCosto ? Number(costo === '' ? producto?.purchaseCost : costo) || 0 : undefined, bodega, destino, companyId: p.companyId, fecha,
    documento: documento.trim(), observaciones: observaciones.trim(), usuario: auth.currentUser?.email || '', ahora: new Date().toISOString(), contraAccountId: conComprobante && contra ? contra.id : undefined });
  const vista = producto && cantidad !== '' ? planManual({ ...datos(), producto }) : null;
  const hace = !!def.contra && conComprobante;

  const cambiarMotivo = (m: MotivoManual) => { setMotivo(m); setConComprobante(!!MOTIVOS_MANUALES[m].comprobantePorDefecto); setCantidad(''); setCosto(''); setError(''); };

  const registrar = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (!producto) return setError('Elige el producto.');
    if (cantidad === '') return setError(motivo === 'CONTEO' ? 'Escribe lo que contaste.' : 'Escribe la cantidad.');
    if (hace && !existencias) return setError('Falta la cuenta de Existencias: elígela en el producto o en Centralizaciones › Parametrización Maestra.');
    if (hace && !contra) return setError('Elige la cuenta contra la que se contabiliza.');
    if (hace && contra?.requiereCentroCosto && !centro) return setError(`La cuenta ${contra.code} exige centro de costo.`);
    if (hace && contra?.requiereItemGasto && !clasif) return setError(`La cuenta ${contra.code} exige ítem de gasto.`);
    setGrabando(true);
    try {
      const r = await registrarMovimientoManual({ studyId: p.studyId, companyId: p.companyId, maxNumeroLocal: p.maxNumeroLocal }, {
        productoId: producto.id,
        preparar: fresco => {
          const plan = planManual({ ...datos(), producto: fresco });
          if (!hace || plan.errores.length || plan.valor <= 0) return { plan };
          const glosa = `${def.nombre} · ${fresco.code} ${fresco.name} (${num(plan.cantidad)} ${fresco.unitOfMeasure})${documento.trim() ? ` · ${documento.trim()}` : ''}`;
          return { plan, comprobante: { date: fecha, gloss: glosa, origin: 'KARDEX' as const,
            lines: sanitizeVoucherLines(lineasMovimientoManual({ sentido: plan.sentido, valor: plan.valor, existencias: existencias!, contra: contra!, glosa, costCenter: centro, expenseItem: clasif }), p.cuentas) } };
        },
      });
      p.onRegistrado(`${def.nombre}: ${r.plan.sentido === 'IN' ? 'entraron' : motivo === 'TRASPASO_BODEGA' ? 'se movieron' : 'salieron'} ${num(r.plan.cantidad)} ${producto.unitOfMeasure} de ${producto.name}${r.comprobante ? `, comprobante N° ${r.comprobante.voucherNumber}` : hace ? '. Sin comprobante, porque su costo es cero' : ', sin comprobante'}.`);
    } catch (err: any) { setError(err?.message || String(err)); } finally { setGrabando(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <form onSubmit={registrar} data-kardex-manual className="bg-white rounded-2xl w-full max-w-xl p-5 space-y-3 text-xs text-slate-700">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Movimiento de inventario</h2>
          <button type="button" onClick={p.onCerrar} aria-label="Cerrar" className="px-2 py-1 text-slate-500 hover:text-slate-900">✕</button>
        </div>
        <label className="block font-semibold">Motivo
          <select className={campo} value={motivo} onChange={e => cambiarMotivo(e.target.value as MotivoManual)}>
            {(Object.keys(MOTIVOS_MANUALES) as MotivoManual[]).map(m => <option key={m} value={m}>{MOTIVOS_MANUALES[m].nombre}</option>)}
          </select>
        </label>
        <p className="text-slate-600">{def.nota}</p>
        <label className="block font-semibold">Producto
          <select className={campo} value={productoId} onChange={e => { setProductoId(e.target.value); setCosto(''); }}>
            <option value="">Elegir…</option>
            {p.productos.map(x => <option key={x.id} value={x.id}>{x.code} · {x.name} (stock {num(x.currentStock)} {x.unitOfMeasure}, costo {pesos(x.purchaseCost)})</option>)}
          </select>
        </label>
        <div className="grid sm:grid-cols-2 gap-3">
          {bodegas.length > 0 && <label className="block font-semibold">{motivo === 'TRASPASO_BODEGA' ? 'Desde la bodega' : 'Bodega'}
            <select className={campo} value={bodegaId} onChange={e => setBodegaId(e.target.value)}>{bodegas.map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select>
            {producto && <span className="font-normal text-slate-500">Hay {num(stockEn(producto, bodegaId))} {producto.unitOfMeasure}</span>}
          </label>}
          {motivo === 'TRASPASO_BODEGA' && <label className="block font-semibold">Hacia la bodega
            <select className={campo} value={destinoId} onChange={e => setDestinoId(e.target.value)}><option value="">Elegir…</option>{bodegas.filter(b => b.id !== bodegaId).map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select>
          </label>}
          <label className="block font-semibold">{motivo === 'CONTEO' ? 'Cantidad contada' : 'Cantidad'}
            <InputNumeroEvento className={campo + ' text-right'} min={0} decimales={4} value={cantidad} onChange={e => setCantidad(e.target.value === '' ? '' : Number(e.target.value))} />
          </label>
          {entraConCosto && <label className="block font-semibold">Costo unitario neto
            <InputNumeroEvento className={campo + ' text-right'} min={0} decimales={2} value={costo === '' ? producto?.purchaseCost ?? '' : costo} onChange={e => setCosto(e.target.value === '' ? '' : Number(e.target.value))} />
          </label>}
          <label className="block font-semibold">Fecha<input type="date" className={campo} value={fecha} onChange={e => setFecha(e.target.value)} /></label>
          <label className="block font-semibold">Documento de respaldo<input className={campo} value={documento} onChange={e => setDocumento(e.target.value)} placeholder="Acta, guía…" /></label>
        </div>
        <label className="block font-semibold">Observaciones<input className={campo} value={observaciones} onChange={e => setObservaciones(e.target.value)} /></label>

        {def.contra && (
          <div className="border border-slate-200 rounded-xl p-3 space-y-2">
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={conComprobante} onChange={e => setConComprobante(e.target.checked)} /> Hacer el comprobante</label>
            {conComprobante && <>
              <p>Existencias: {existencias ? <b>{existencias.code} {existencias.name}</b> : <span className="text-rose-700">sin definir. Elígela en el producto o en Centralizaciones › Parametrización Maestra.</span>}</p>
              <div className="font-semibold">Contra la cuenta{ultima && contra?.id === ultima ? <span className="font-normal text-slate-500"> (la última que usaste)</span> : null}
                <SearchableAccountSelect accounts={posibles} valueAccountId={contra?.id || ''} onSelectAccount={a => setElegida(x => ({ ...x, [motivo]: a.id }))} placeholder="Buscar cuenta…" />
              </div>
              {(contra?.requiereCentroCosto || contra?.requiereItemGasto) && <div className="grid sm:grid-cols-2 gap-3">
                {contra.requiereCentroCosto && <label className="block font-semibold">Centro de costo<select className={campo} value={centro} onChange={e => setCc(e.target.value)}><option value="">Elegir…</option>{p.centrosCosto.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</select></label>}
                {contra.requiereItemGasto && <label className="block font-semibold">Ítem de gasto<select className={campo} value={clasif} onChange={e => setItem(e.target.value)}><option value="">Elegir…</option>{p.items.map(c => <option key={c.id} value={c.code}>{c.code} · {c.name}</option>)}</select></label>}
              </div>}
            </>}
          </div>
        )}

        {vista && producto && (vista.errores.length
          ? <p className="rounded-lg px-3 py-2 bg-amber-50 border border-amber-200 text-amber-900 whitespace-pre-line" data-vista>{vista.errores.join('\n')}</p>
          : <p className="rounded-lg px-3 py-2 bg-slate-50 border border-slate-200" data-vista>
              {motivo === 'TRASPASO_BODEGA' ? `Se mueven ${num(vista.cantidad)} ${producto.unitOfMeasure}. El stock total no cambia.`
                : `${motivo === 'CONTEO' ? (vista.sentido === 'IN' ? 'Sobran' : 'Faltan') : vista.sentido === 'IN' ? 'Entran' : 'Salen'} ${num(vista.cantidad)} ${producto.unitOfMeasure} por ${pesos(vista.valor)}. Stock total: ${num(producto.currentStock)} → ${num(vista.cambios[0].campos.currentStock)}.`}
              {hace && existencias && contra && vista.valor > 0 && <><br />Comprobante: Debe {vista.sentido === 'IN' ? existencias.name : contra.name}, Haber {vista.sentido === 'IN' ? contra.name : existencias.name}.</>}
            </p>)}
        {error && <p className="rounded-lg px-3 py-2 bg-rose-50 border border-rose-200 text-rose-800 whitespace-pre-line" data-error>{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={p.onCerrar} className="px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-semibold">Cancelar</button>
          <button type="submit" disabled={grabando || !!vista?.errores.length} className="px-3.5 py-2 rounded-lg bg-blue-600 disabled:bg-slate-400 text-white text-sm font-semibold">{grabando ? 'Grabando…' : 'Registrar'}</button>
        </div>
      </form>
    </div>
  );
}
