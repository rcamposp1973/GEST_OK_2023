import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { consultarSiiDirecto } from '../utils/siiRcvClient';
import { leerDte, NOMBRE_DTE } from '../utils/dteRepresentacion';
import { pdfDeDte } from './DteEmitidosView';
import { formatoCL } from './ui/NumeroCL';

// Histórico anual de documentos EMITIDOS: los XML reales del facturador gratuito del SII guardados en Gest_OK (dteXml).
// Nada se inventa: lo que no está en el SII no aparece. Incluye exportaciones (110/111/112) con su moneda y su equivalente en pesos.

interface DteGuardado { id: string; tipo: string; folio: string; fecha: string; rutEmisor?: string; rutReceptor: string; razonReceptor: string; total: number; xml: string; nroResol?: string; fchResol?: string; lado?: 'EMITIDO' | 'RECIBIDO' }
type Grupo = 'facturas' | 'exportacion' | 'notas' | 'otros';
const EXPORTACION = ['110', '111', '112'];
const RESTAN = ['61', '112'];
const grupoDe = (t: string): Grupo => (['33', '34'].includes(t) ? 'facturas' : EXPORTACION.includes(t) ? 'exportacion' : ['56', '61'].includes(t) ? 'notas' : 'otros');
const nombre = (t: string) => { const n = NOMBRE_DTE[t] || `Documento ${t}`; return n.charAt(0) + n.slice(1).toLowerCase(); };
const dos = (v: number) => (Number.isFinite(v) ? v : 0).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

/** Montos del documento: en pesos, o para exportación en su moneda más el equivalente en pesos si el XML lo trae. */
export function montosDte(g: { tipo: string; total: number; xml: string }) {
  if (!EXPORTACION.includes(g.tipo)) return { exportacion: false, moneda: '$', totalMoneda: Math.round(g.total || 0), pesos: Math.round(g.total || 0) as number | null };
  try {
    const d = leerDte(g.xml);
    const pesos = d.otraMoneda && /PESO/i.test(d.otraMoneda.moneda) ? Math.round(d.otraMoneda.total) : null;
    return { exportacion: true, moneda: d.totales.moneda || 'MONEDA EXTRANJERA', totalMoneda: d.totales.total || g.total || 0, pesos };
  } catch { return { exportacion: true, moneda: 'MONEDA EXTRANJERA', totalMoneda: g.total || 0, pesos: null }; }
}

export default function HistoricoDteView({ studyId, companyId, unidadSii }: { studyId: string; companyId: string; unidadSii?: string }) {
  const anioActual = Number(hoy().slice(0, 4));
  const [anio, setAnio] = useState(anioActual);
  const [docs, setDocs] = useState<DteGuardado[]>([]);
  const [contables, setContables] = useState<Record<string, { contabilizado: boolean; voucherNumber?: number }>>({});
  const [filtro, setFiltro] = useState<'todos' | Grupo>('todos');
  const [descargando, setDescargando] = useState('');
  const [aviso, setAviso] = useState('');
  const [viendo, setViendo] = useState<{ g: DteGuardado; url: string } | null>(null);
  const compRef = ['studies', studyId, 'companies', companyId] as const;

  useEffect(() => {
    const q = query(collection(db, ...compRef, 'dteXml'), where('period', '>=', `${anio}-01`), where('period', '<=', `${anio}-12`));
    return onSnapshot(q, s => setDocs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) } as DteGuardado))
      .filter(d => d.lado !== 'RECIBIDO')
      .sort((a, b) => (b.fecha + b.tipo + b.folio.padStart(10, '0')).localeCompare(a.fecha + a.tipo + a.folio.padStart(10, '0')))), () => setDocs([]));
  }, [studyId, companyId, anio]);

  // Estado contable según el RCV de Gest_OK (la contabilidad manda)
  useEffect(() => {
    getDocs(query(collection(db, ...compRef, 'rcvDocuments'), where('tipoRegistro', '==', 'Venta'))).then(s => {
      const m: Record<string, { contabilizado: boolean; voucherNumber?: number }> = {};
      s.docs.forEach(x => { const d: any = x.data(); m[`${d.tipoDoc}_${String(d.folio).replace(/\D/g, '')}`] = { contabilizado: !!d.estadoContabilizado, voucherNumber: d.voucherNumber }; });
      setContables(m);
    }).catch(() => setContables({}));
  }, [studyId, companyId, anio, docs.length]);

  const filas = useMemo(() => docs.map(g => ({ g, m: montosDte(g), grupo: grupoDe(g.tipo) })), [docs]);
  const resumen = useMemo(() => {
    const r: Record<Grupo, { n: number; pesos: number; sinPesos: number; monedas: Record<string, number> }> = {
      facturas: { n: 0, pesos: 0, sinPesos: 0, monedas: {} }, exportacion: { n: 0, pesos: 0, sinPesos: 0, monedas: {} }, notas: { n: 0, pesos: 0, sinPesos: 0, monedas: {} }, otros: { n: 0, pesos: 0, sinPesos: 0, monedas: {} } };
    for (const { g, m, grupo } of filas) {
      const signo = RESTAN.includes(g.tipo) && grupo === 'exportacion' ? -1 : 1;
      const x = r[grupo]; x.n++;
      if (m.pesos === null) x.sinPesos++; else x.pesos += signo * m.pesos;
      if (m.exportacion) x.monedas[m.moneda] = (x.monedas[m.moneda] || 0) + signo * m.totalMoneda;
    }
    return r;
  }, [filas]);
  const visibles = filas.filter(f => filtro === 'todos' || f.grupo === filtro);

  /** Descarga desde el SII los XML emitidos de cada mes del año (hasta el mes en curso). */
  const descargarAnio = async () => {
    const ultimo = anio < anioActual ? 12 : anio === anioActual ? Number(hoy().slice(5, 7)) : 0;
    if (!ultimo) { setAviso(`El año ${anio} aún no comienza.`); return; }
    setAviso(''); let total = 0; const fallas: string[] = [];
    for (let m = 1; m <= ultimo; m++) {
      const per = `${anio}-${String(m).padStart(2, '0')}`;
      setDescargando(`Descargando ${per} (${m} de ${ultimo})…`);
      try {
        const r = await consultarSiiDirecto({ studyId, companyId, accion: 'xml', year: anio, month: m, origen: 'emitidos' });
        if (r?.success) { total += Number(r.cantidad) || 0; if ((r.pendientes || []).length) fallas.push(`${per} (incompleto)`); }
        else { fallas.push(per); if (m === 1 && /autorizad|clave|contraseña|credencial/i.test(r?.error || '')) { setAviso(r.error); break; } }
      } catch { fallas.push(per); }
    }
    setDescargando('');
    setAviso(a => a || `Listo: ${total} documento(s) emitidos de ${anio} descargados desde el SII.${fallas.length ? ` No se pudo en: ${fallas.join(', ')}. Vuelve a intentar.` : ''}`);
  };

  const ver = (g: DteGuardado) => { if (viendo) URL.revokeObjectURL(viendo.url); setViendo({ g, url: URL.createObjectURL(pdfDeDte(g as any, unidadSii).output('blob')) }); };
  const bajarXml = (g: DteGuardado) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`<?xml version="1.0" encoding="ISO-8859-1"?>\n${g.xml}`], { type: 'application/xml' }));
    a.download = `DTE_${g.tipo}_${g.folio}.xml`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const monedasTexto = (mm: Record<string, number>) => Object.entries(mm).map(([mon, v]) => `${mon} ${dos(v)}`).join(' · ');
  const tarjetas: { id: Grupo; titulo: string; nota: string; color: string }[] = [
    { id: 'facturas', titulo: 'Facturas (33/34)', nota: 'Afectas y exentas', color: 'border-indigo-200 bg-indigo-50/60' },
    { id: 'exportacion', titulo: 'Exportación (110/111/112)', nota: 'En su moneda y en pesos', color: 'border-teal-200 bg-teal-50/60' },
    { id: 'notas', titulo: 'Notas de crédito y débito (61/56)', nota: 'Montos sin signo', color: 'border-amber-200 bg-amber-50/60' },
    { id: 'otros', titulo: 'Otros (guías, compras…)', nota: 'Guías de despacho, facturas de compra', color: 'border-slate-200 bg-slate-50' },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
      <div className="flex flex-wrap justify-between items-start gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Documentos emitidos en el SII</h3>
          <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">Los XML reales del facturador gratuito del SII guardados en Gest_OK, con su versión impresa. Las boletas no aparecen aquí: el SII las informa como resumen en el RCV.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={anio} onChange={e => setAnio(Number(e.target.value))} className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold">
            {[anioActual, anioActual - 1, anioActual - 2, anioActual - 3].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <button type="button" disabled={!!descargando} onClick={descargarAnio} className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white text-xs font-bold">
            {descargando || `Descargar del SII (${anio})`}
          </button>
        </div>
      </div>
      {aviso && <p className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">{aviso}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {tarjetas.map(t => {
          const r = resumen[t.id];
          return (
            <button key={t.id} type="button" onClick={() => setFiltro(filtro === t.id ? 'todos' : t.id)}
              className={`text-left rounded-xl border p-3 space-y-0.5 ${t.color} ${filtro === t.id ? 'ring-2 ring-indigo-400' : ''}`}>
              <div className="flex justify-between text-xs font-semibold text-slate-800"><span>{t.titulo}</span><span className="font-mono">{r.n}</span></div>
              <div className="text-base font-black text-slate-900">$ {formatoCL(r.pesos)}</div>
              {t.id === 'exportacion' && r.n > 0 && <div className="text-[11px] font-semibold text-teal-900">{monedasTexto(r.monedas)}</div>}
              <div className="text-[10px] text-slate-500">{r.sinPesos ? `${r.sinPesos} sin equivalente en pesos en el XML` : t.nota}</div>
            </button>
          );
        })}
      </div>

      {viendo ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2 items-center">
            <button onClick={() => { URL.revokeObjectURL(viendo.url); setViendo(null); }} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold">← Volver a la lista</button>
            <span className="text-xs font-semibold text-slate-700">{nombre(viendo.g.tipo)} N° {viendo.g.folio}</span>
            <button onClick={() => pdfDeDte(viendo.g as any, unidadSii).save(`DTE_${viendo.g.tipo}_${viendo.g.folio}.pdf`)} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold">Descargar PDF</button>
            <button onClick={() => bajarXml(viendo.g)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold">Descargar XML</button>
          </div>
          <iframe title="Representación impresa" src={viendo.url} className="w-full h-[75vh] border border-slate-200 rounded-lg" />
        </div>
      ) : visibles.length === 0 ? (
        <div className="text-center py-10 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-xs text-slate-600">
          {docs.length === 0 ? <>No hay documentos emitidos de {anio} guardados. Presiona <b>Descargar del SII ({anio})</b>.</> : 'No hay documentos de este tipo.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[760px]">
            <thead><tr className="text-left text-slate-500 border-b border-slate-200">
              <th className="p-2">Fecha</th><th className="p-2">Documento</th><th className="p-2">Folio</th><th className="p-2">Receptor</th>
              <th className="p-2 text-right">Total</th><th className="p-2 text-center">Contabilidad</th><th className="p-2" />
            </tr></thead>
            <tbody>
              {visibles.map(({ g, m }) => {
                const c = contables[`${g.tipo}_${String(g.folio).replace(/\D/g, '')}`];
                return (
                  <tr key={g.id} className="border-b border-slate-100">
                    <td className="p-2 font-mono">{g.fecha}</td>
                    <td className="p-2">{nombre(g.tipo)}</td>
                    <td className="p-2 font-mono">{g.folio}</td>
                    <td className="p-2">{g.razonReceptor}<span className="block text-[10px] text-slate-500">{g.rutReceptor}</span></td>
                    <td className="p-2 text-right font-mono whitespace-nowrap">
                      {m.exportacion ? <>{m.moneda} {dos(m.totalMoneda)}{m.pesos !== null && <span className="block text-[10px] text-slate-500">$ {formatoCL(m.pesos)}</span>}</> : <>$ {formatoCL(m.pesos || 0)}</>}
                    </td>
                    <td className="p-2 text-center">
                      {!c ? <span className="text-[10px] text-slate-500">No está en el RCV de Gest_OK</span>
                        : c.contabilizado ? <span className="text-[10px] font-bold text-emerald-700">Contabilizado{c.voucherNumber ? ` (N° ${c.voucherNumber})` : ''}</span>
                        : <span className="text-[10px] font-bold text-amber-700">Pendiente en el RCV</span>}
                    </td>
                    <td className="p-2 whitespace-nowrap text-right">
                      <button onClick={() => ver(g)} className="px-2 py-1 rounded-md bg-indigo-600 text-white font-semibold mr-1">Ver</button>
                      <button onClick={() => bajarXml(g)} className="px-2 py-1 rounded-md border border-slate-300 font-semibold">XML</button>
                    </td>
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
