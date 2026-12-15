import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { LadoResumen, contrapartes, resumenPorRut, ordenesDeCompra, fechaCl, FilaResumen } from '../utils/resumenPorRut';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  docs: any[];
  studyId: string;
  company: { id: string; name?: string; rut?: string };
  anio: string;
  nombreTipoDoc: (t: string) => string;
}

const fmt = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CL');
const ETIQUETA: Record<LadoResumen, string> = { Venta: 'Clientes', Compra: 'Proveedores', Honorarios: 'Honorarios' };

/** "¿Cuánto llevamos con este RUT?": facturas a un cliente, compras a un proveedor o boletas de honorarios de un prestador. */
const ResumenPorRutModal: React.FC<Props> = ({ isOpen, onClose, docs, studyId, company, anio, nombreTipoDoc }) => {
  const [lado, setLado] = useState<LadoResumen>('Venta');
  const [rut, setRut] = useState('');
  const [buscar, setBuscar] = useState('');
  const [desde, setDesde] = useState(`${anio}-01-01`);
  const [hasta, setHasta] = useState(`${anio}-12-31`);
  const [oc, setOc] = useState<Record<string, string>>({});
  const [cargandoOc, setCargandoOc] = useState(false);

  useEffect(() => { setDesde(`${anio}-01-01`); setHasta(`${anio}-12-31`); }, [anio]);

  const lista = useMemo(() => contrapartes(docs, lado), [docs, lado]);
  const listaFiltrada = useMemo(() => {
    const q = buscar.trim().toLowerCase(); const n = q.replace(/[^0-9k]/g, '');
    return !q ? lista : lista.filter(c => c.nombre.toLowerCase().includes(q) || (n && String(c.rut).replace(/[^0-9kK]/g, '').toLowerCase().includes(n)));
  }, [lista, buscar]);
  const elegido = lista.find(c => c.rut === rut);
  const res = useMemo(() => (rut ? resumenPorRut(docs, lado, rut, desde, hasta) : null), [docs, lado, rut, desde, hasta]);

  const rutCuerpo = (r: string) => String(r || '').replace(/[^0-9kK]/g, '').slice(0, -1);
  const idXml = (f: FilaResumen) => `${rutCuerpo(lado === 'Venta' ? company.rut || '' : rut)}_${f.tipoDoc}_${String(f.folio).replace(/[^0-9]/g, '')}`;

  // Orden de compra: se lee de la referencia 801 del XML del documento (si el XML está en Gest_OK)
  useEffect(() => {
    if (!res || lado === 'Honorarios' || !res.filas.length) return;
    let vivo = true;
    (async () => {
      setCargandoOc(true);
      const nuevos: Record<string, string> = {};
      for (const f of res.filas.slice(0, 300)) {
        const id = idXml(f);
        if (oc[id] !== undefined) continue;
        try {
          const s = await getDoc(doc(db, 'studies', studyId, 'companies', company.id, 'dteXml', id));
          nuevos[id] = s.exists() ? ordenesDeCompra(String((s.data() as any)?.xml || '')).join(', ') : '';
        } catch { nuevos[id] = ''; }
      }
      if (vivo) { setOc(o => ({ ...o, ...nuevos })); setCargandoOc(false); }
    })();
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, lado]);

  if (!isOpen) return null;

  const esHon = lado === 'Honorarios';
  const hayOc = !esHon && res?.filas.some(f => oc[idXml(f)]);

  const exportar = () => {
    if (!res || !elegido) return;
    const enc = esHon
      ? ['Tipo', 'Folio', 'Fecha', 'Bruto', 'Retención', 'Líquido']
      : ['Tipo', 'Folio', 'Fecha', 'Neto', 'Exento', 'IVA', 'Total', ...(hayOc ? ['O/C'] : [])];
    const filas = res.filas.map(f => esHon
      ? [nombreTipoDoc(f.tipoDoc), Number(f.folio) || f.folio, fechaCl(f.fecha), f.bruto, f.retencion, f.liquido]
      : [nombreTipoDoc(f.tipoDoc), Number(f.folio) || f.folio, fechaCl(f.fecha), f.neto, f.exento, f.iva, f.total, ...(hayOc ? [oc[idXml(f)] || ''] : [])]);
    const t = res.totales;
    const tot = esHon ? ['Totales', '', '', t.bruto, t.retencion, t.liquido] : ['Totales', '', '', t.neto, t.exento, t.iva, t.total, ...(hayOc ? [''] : [])];
    const aoa: any[][] = [
      [`${company.name || ''} (RUT ${company.rut || ''})`],
      [`${ETIQUETA[lado]}: ${elegido.nombre} (RUT ${elegido.rut})`],
      [`Desde ${fechaCl(desde)} hasta ${fechaCl(hasta)} · ${t.documentos} documento(s) · Fuente: RCV del SII`],
      [],
      enc, ...filas, [], tot,
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const desdeCol = 3;
    for (let r = 5; r < aoa.length; r++) for (let c = desdeCol; c < desdeCol + (esHon ? 3 : 4); c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === 'number') cell.z = '#,##0;-#,##0';
    }
    ws['!cols'] = [{ wch: 30 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Resumen');
    const nom = elegido.nombre.replace(/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ ]/g, '').trim().slice(0, 40) || elegido.rut;
    XLSX.writeFile(wb, `Resumen ${ETIQUETA[lado]} - ${nom}.xlsx`);
  };

  const input = 'border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white';
  return (
    <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Resumen por RUT</h3>
            <p className="text-xs text-slate-500">Cuánto llevamos con un cliente, proveedor o prestador de honorarios, según el RCV del SII.</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl px-2" aria-label="Cerrar">×</button>
        </div>

        <div className="px-5 py-3 flex flex-wrap gap-3 items-end border-b border-slate-100">
          <div className="flex rounded-lg border border-slate-300 overflow-hidden text-xs font-semibold">
            {(['Venta', 'Compra', 'Honorarios'] as LadoResumen[]).map(l => (
              <button key={l} onClick={() => { setLado(l); setRut(''); }} className={`px-3 py-1.5 ${lado === l ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{ETIQUETA[l]}</button>
            ))}
          </div>
          <label className="text-[11px] font-bold text-slate-600 flex-1 min-w-[14rem]">{lado === 'Venta' ? 'Cliente' : lado === 'Compra' ? 'Proveedor' : 'Prestador'}
            <input type="search" value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Escribe nombre o RUT" className={`${input} block w-full font-normal`} />
            <select value={rut} onChange={e => setRut(e.target.value)} className={`${input} block w-full mt-1 font-normal`}>
              <option value="">— Elige ({listaFiltrada.length}) —</option>
              {listaFiltrada.map(c => <option key={c.rut} value={c.rut}>{c.nombre || 'Sin nombre'} · {c.rut} ({c.documentos})</option>)}
            </select>
          </label>
          <label className="text-[11px] font-bold text-slate-600">Desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} className={`${input} block font-normal`} /></label>
          <label className="text-[11px] font-bold text-slate-600">Hasta<input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className={`${input} block font-normal`} /></label>
          <button onClick={exportar} disabled={!res?.filas.length} className="px-3 py-2 rounded-lg text-xs font-bold bg-emerald-600 text-white disabled:opacity-40">Exportar Excel</button>
        </div>

        <div className="flex-1 overflow-auto px-5 py-3">
          {!rut && <p className="text-sm text-slate-500 py-10 text-center">Elige el {lado === 'Venta' ? 'cliente' : lado === 'Compra' ? 'proveedor' : 'prestador'} para ver sus documentos y totales.</p>}
          {res && res.filas.length === 0 && <p className="text-sm text-slate-500 py-10 text-center">No hay documentos de este RUT entre {fechaCl(desde)} y {fechaCl(hasta)}.</p>}
          {res && res.filas.length > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                {(esHon
                  ? [['Documentos', String(res.totales.documentos)], ['Bruto', fmt(res.totales.bruto)], ['Retención', fmt(res.totales.retencion)], ['Líquido', fmt(res.totales.liquido)]]
                  : [['Documentos', String(res.totales.documentos)], ['Neto', fmt(res.totales.neto)], ['IVA', fmt(res.totales.iva)], ['Total', fmt(res.totales.total)]]
                ).map(([k, v]) => (
                  <div key={k} className="border border-slate-200 rounded-lg px-3 py-2"><div className="text-[10px] font-bold text-slate-500 uppercase">{k}</div><div className="font-mono font-bold text-slate-900">{v}</div></div>
                ))}
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left p-2">Tipo</th><th className="text-right p-2">Folio</th><th className="text-left p-2">Fecha</th>
                    {esHon ? <><th className="text-right p-2">Bruto</th><th className="text-right p-2">Retención</th><th className="text-right p-2">Líquido</th></>
                      : <><th className="text-right p-2">Neto</th><th className="text-right p-2">Exento</th><th className="text-right p-2">IVA</th><th className="text-right p-2">Total</th><th className="text-left p-2">O/C {cargandoOc && <span className="font-normal">(leyendo XML…)</span>}</th></>}
                  </tr>
                </thead>
                <tbody>
                  {res.filas.map((f, i) => (
                    <tr key={i} className={`border-t border-slate-100 ${f.signo < 0 ? 'text-red-700' : ''}`}>
                      <td className="p-2">{nombreTipoDoc(f.tipoDoc)}</td><td className="p-2 text-right font-mono">{f.folio}</td><td className="p-2">{fechaCl(f.fecha)}</td>
                      {esHon ? <><td className="p-2 text-right font-mono">{fmt(f.bruto)}</td><td className="p-2 text-right font-mono">{fmt(f.retencion)}</td><td className="p-2 text-right font-mono">{fmt(f.liquido)}</td></>
                        : <><td className="p-2 text-right font-mono">{fmt(f.neto)}</td><td className="p-2 text-right font-mono">{fmt(f.exento)}</td><td className="p-2 text-right font-mono">{fmt(f.iva)}</td><td className="p-2 text-right font-mono font-semibold">{fmt(f.total)}</td><td className="p-2 font-mono">{oc[idXml(f)] || ''}</td></>}
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-300 font-bold bg-slate-50">
                    <td className="p-2" colSpan={3}>Totales ({res.totales.documentos})</td>
                    {esHon ? <><td className="p-2 text-right font-mono">{fmt(res.totales.bruto)}</td><td className="p-2 text-right font-mono">{fmt(res.totales.retencion)}</td><td className="p-2 text-right font-mono">{fmt(res.totales.liquido)}</td></>
                      : <><td className="p-2 text-right font-mono">{fmt(res.totales.neto)}</td><td className="p-2 text-right font-mono">{fmt(res.totales.exento)}</td><td className="p-2 text-right font-mono">{fmt(res.totales.iva)}</td><td className="p-2 text-right font-mono">{fmt(res.totales.total)}</td><td /></>}
                  </tr>
                </tbody>
              </table>
              <p className="text-[11px] text-slate-500 mt-2">Las notas de crédito (en rojo) restan. La O/C sale de la referencia del XML; si el documento no tiene su XML en Gest_OK, queda en blanco.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ResumenPorRutModal;
