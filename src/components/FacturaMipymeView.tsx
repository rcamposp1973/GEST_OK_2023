import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Auxiliary, Company } from '../types';
import { InputNumeroCL, formatoCL } from './ui/NumeroCL';
import { leerDte } from '../utils/dteRepresentacion';

// Factura en el facturador gratuito del SII — FASE 1: Gest_OK arma la factura y el SII devuelve su VISTA PREVIA.
// No se firma, no se graba borrador y no se emite nada. La emisión real (fase 2) necesita autorización expresa.

interface Linea { nombre: string; descripcion: string; cantidad: number; unidad: string; precio: number; descuentoPct: number }
interface Receptor { rut: string; razonSocial: string; giro: string; direccion: string; comuna: string; ciudad: string; contacto: string }

const lineaVacia = (): Linea => ({ nombre: '', descripcion: '', cantidad: 1, unidad: '', precio: 0, descuentoPct: 0 });
const receptorVacio = (): Receptor => ({ rut: '', razonSocial: '', giro: '', direccion: '', comuna: '', ciudad: '', contacto: '' });
const hoySantiago = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
const pesos = (n: number) => `$${formatoCL(Math.round(n))}`;
const limpiarRut = (r: string) => (r || '').replace(/[^0-9kK]/g, '').toUpperCase();
const rutConGuion = (r: string) => { const l = limpiarRut(r); return l.length > 1 ? `${l.slice(0, -1).replace(/^0+/, '')}-${l.slice(-1)}` : ''; };
const rutConPuntos = (r: string) => { const g = rutConGuion(r); if (!g) return r; const [c, d] = g.split('-'); return `${c.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${d}`; };
function dvValido(r: string) {
  const g = rutConGuion(r); if (!g) return false;
  const [c, d] = g.split('-'); let s = 0, m = 2;
  for (let i = c.length - 1; i >= 0; i--) { s += Number(c[i]) * m; m = m === 7 ? 2 : m + 1; }
  const x = 11 - (s % 11);
  return (x === 11 ? '0' : x === 10 ? 'K' : String(x)) === d;
}
function subtotal(l: Linea) { const b = (l.cantidad || 0) * (l.precio || 0); return Math.round(b - b * (l.descuentoPct || 0) / 100); }

export default function FacturaMipymeView({ studyId, company, auxiliaries }: { studyId: string; company: Company; auxiliaries: Auxiliary[] }) {
  const c: any = company;
  const [fecha, setFecha] = useState(hoySantiago());
  const [formaPago, setFormaPago] = useState<'1' | '2' | '3'>('1');
  const [ciudadEmisor, setCiudadEmisor] = useState<string>(c.dteConfig?.defaultCiudadEmisor || c.ciudad || '');
  const [receptor, setReceptor] = useState<Receptor>(receptorVacio());
  const [lineas, setLineas] = useState<Linea[]>([lineaVacia()]);
  const [buscandoRut, setBuscandoRut] = useState(false);
  const [origenReceptor, setOrigenReceptor] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [avisos, setAvisos] = useState<string[]>([]);
  const [vista, setVista] = useState<{ url: string; totales: { neto: number; iva: number; total: number }; emisor?: any } | null>(null);

  const clientes = useMemo(() => auxiliaries.filter(a => a.estado !== 'Inactivo' && limpiarRut(a.rut).length > 1)
    .sort((a, b) => (a.name || '').localeCompare(b.name || '')), [auxiliaries]);
  const totales = useMemo(() => { const neto = lineas.reduce((a, l) => a + subtotal(l), 0); const iva = Math.round(neto * 0.19); return { neto, iva, total: neto + iva }; }, [lineas]);
  useEffect(() => () => { if (vista) URL.revokeObjectURL(vista.url); }, [vista]);

  const companyRef = doc(db, 'studies', studyId, 'companies', company.id);
  const set = (k: keyof Receptor, v: string) => setReceptor(r => ({ ...r, [k]: v }));

  /** Trae los datos del receptor: primero los usados la última vez en Gest_OK y si no, los de una factura ya emitida a ese RUT (XML del SII). */
  const buscarReceptor = async (rut: string) => {
    const g = rutConGuion(rut);
    if (!g || !dvValido(g)) return;
    setBuscandoRut(true); setOrigenReceptor('');
    try {
      const guardado = await getDoc(doc(companyRef, 'facturaReceptores', g));
      if (guardado.exists()) {
        const d: any = guardado.data();
        setReceptor(r => ({ ...r, rut: rutConPuntos(g), razonSocial: d.razonSocial || r.razonSocial, giro: d.giro || r.giro, direccion: d.direccion || r.direccion, comuna: d.comuna || r.comuna, ciudad: d.ciudad || r.ciudad, contacto: d.contacto || r.contacto }));
        setOrigenReceptor('Datos usados en la factura anterior a este cliente.');
        return;
      }
      const qs = await getDocs(query(collection(companyRef, 'dteXml'), where('rutReceptor', '==', g), limit(5)));
      const emitido = qs.docs.map(x => x.data() as any).filter(x => x.lado !== 'RECIBIDO' && x.xml).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
      if (emitido) {
        const re = leerDte(emitido.xml).receptor;
        setReceptor(r => ({ ...r, rut: rutConPuntos(g), razonSocial: re.razon || r.razonSocial, giro: re.giro || r.giro, direccion: re.direccion || r.direccion, comuna: re.comuna || r.comuna, ciudad: re.ciudad || r.ciudad, contacto: re.contacto || r.contacto }));
        setOrigenReceptor(`Datos tomados de la factura N° ${emitido.folio} del ${emitido.fecha} (XML del SII). Revísalos.`);
        return;
      }
      const aux = clientes.find(a => rutConGuion(a.rut) === g);
      if (aux) setReceptor(r => ({ ...r, rut: rutConPuntos(g), razonSocial: r.razonSocial || aux.name || '' }));
      setOrigenReceptor('No hay facturas anteriores a este RUT: completa giro, dirección, comuna y ciudad.');
    } catch { /* sin datos previos */ } finally { setBuscandoRut(false); }
  };

  const elegirCliente = (id: string) => {
    const a = clientes.find(x => x.id === id);
    if (!a) return;
    setReceptor({ ...receptorVacio(), rut: rutConPuntos(a.rut), razonSocial: a.name || '' });
    buscarReceptor(a.rut);
  };

  const cambiarLinea = (i: number, p: Partial<Linea>) => setLineas(ls => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  const faltas = useMemo(() => {
    const f: string[] = [];
    if (!ciudadEmisor.trim()) f.push('Ciudad del emisor');
    if (!dvValido(receptor.rut)) f.push('RUT del receptor válido');
    (['razonSocial', 'giro', 'direccion', 'comuna', 'ciudad'] as const).forEach(k => { if (!receptor[k].trim()) f.push({ razonSocial: 'Razón social', giro: 'Giro', direccion: 'Dirección', comuna: 'Comuna', ciudad: 'Ciudad' }[k] + ' del receptor'); });
    if (!lineas.some(l => l.nombre.trim())) f.push('Al menos un producto o servicio');
    lineas.forEach((l, i) => { if (l.nombre.trim() && (!(l.cantidad > 0) || !(l.precio > 0))) f.push(`Cantidad y precio de la línea ${i + 1}`); });
    return f;
  }, [ciudadEmisor, receptor, lineas]);

  const pedirVistaPrevia = async () => {
    setError(''); setAvisos([]);
    if (vista) { URL.revokeObjectURL(vista.url); setVista(null); }
    const items = lineas.filter(l => l.nombre.trim());
    setEnviando(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) { setError('Sesión expirada. Vuelve a iniciar sesión.'); return; }
      const r = await fetch('/api/sii/portal', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accion: 'factura_preview', studyId, companyId: company.id, fecha, formaPago, ciudadEmisor, receptor: { ...receptor, rut: rutConGuion(receptor.rut) }, items }) });
      const d = await r.json().catch(() => null);
      if (!d) { setError(`El servidor no respondió correctamente (HTTP ${r.status}).`); return; }
      setAvisos(d.avisos || []);
      if (!d.success) { setError(d.error || 'El SII no entregó la vista previa.'); return; }
      const bytes = Uint8Array.from(atob(d.pdfBase64), ch => ch.charCodeAt(0));
      setVista({ url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), totales: d.totales, emisor: d.emisor });
      // Se recuerda el receptor para la próxima factura a este cliente
      const g = rutConGuion(receptor.rut);
      setDoc(doc(companyRef, 'facturaReceptores', g), { ...receptor, rut: g, actualizadoEn: new Date().toISOString() }, { merge: true }).catch(() => {});
      if (ciudadEmisor.trim() && ciudadEmisor.trim() !== (c.dteConfig?.defaultCiudadEmisor || '')) {
        setDoc(companyRef, { dteConfig: { defaultCiudadEmisor: ciudadEmisor.trim() } }, { merge: true }).catch(() => {});
      }
    } catch (e: any) {
      setError(`No se pudo conectar con el servidor: ${e?.message || e}`);
    } finally { setEnviando(false); }
  };

  const campo = 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400';
  const etiqueta = 'block text-[11px] font-semibold text-slate-600 mb-1';

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-900">
        <p className="font-bold">Factura electrónica en el facturador gratuito del SII · etapa de prueba</p>
        <p className="mt-1 text-xs leading-relaxed">Gest_OK arma la factura, la entrega al SII y te muestra la <b>vista previa oficial</b> del SII (sin folio, con la marca “VISTA PREVIA”).
          <b> No se emite ni se firma ningún documento.</b> La emisión real se habilitará más adelante y siempre pedirá tu confirmación.</p>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <div><label className={etiqueta}>Fecha de emisión</label><input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={campo} /></div>
        <div><label className={etiqueta}>Forma de pago</label>
          <select value={formaPago} onChange={e => setFormaPago(e.target.value as any)} className={campo}>
            <option value="1">Contado</option><option value="2">Crédito</option><option value="3">Sin costo (entrega gratuita)</option>
          </select></div>
        <div><label className={etiqueta}>Ciudad del emisor (el SII la exige)</label><input value={ciudadEmisor} onChange={e => setCiudadEmisor(e.target.value)} className={campo} placeholder="Ej: Santiago" /></div>
      </section>

      <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <h4 className="font-bold text-slate-800 text-sm mr-auto">Cliente (receptor)</h4>
          {clientes.length > 0 && (
            <select defaultValue="" onChange={e => { elegirCliente(e.target.value); e.target.value = ''; }} className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs max-w-xs">
              <option value="">Elegir de los auxiliares…</option>
              {clientes.map(a => <option key={a.id} value={a.id}>{a.name} · {rutConPuntos(a.rut)}</option>)}
            </select>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className={etiqueta}>RUT</label>
            <input value={receptor.rut} onChange={e => set('rut', e.target.value)} onBlur={e => { set('rut', rutConPuntos(e.target.value)); buscarReceptor(e.target.value); }}
              className={`${campo} ${receptor.rut && !dvValido(receptor.rut) ? 'border-rose-400' : ''}`} placeholder="76.123.456-7" />
            {receptor.rut && !dvValido(receptor.rut) && <p className="text-[11px] text-rose-600 mt-1">El dígito verificador no corresponde.</p>}
          </div>
          <div className="sm:col-span-2"><label className={etiqueta}>Razón social</label><input value={receptor.razonSocial} onChange={e => set('razonSocial', e.target.value)} className={campo} /></div>
          <div className="sm:col-span-3"><label className={etiqueta}>Giro</label><input value={receptor.giro} onChange={e => set('giro', e.target.value)} className={campo} /></div>
          <div><label className={etiqueta}>Dirección</label><input value={receptor.direccion} onChange={e => set('direccion', e.target.value)} className={campo} /></div>
          <div><label className={etiqueta}>Comuna</label><input value={receptor.comuna} onChange={e => set('comuna', e.target.value)} className={campo} /></div>
          <div><label className={etiqueta}>Ciudad</label><input value={receptor.ciudad} onChange={e => set('ciudad', e.target.value)} className={campo} /></div>
          <div className="sm:col-span-3"><label className={etiqueta}>Contacto (opcional)</label><input value={receptor.contacto} onChange={e => set('contacto', e.target.value)} className={campo} /></div>
        </div>
        {(buscandoRut || origenReceptor) && <p className="text-[11px] text-slate-500">{buscandoRut ? 'Buscando datos del cliente…' : origenReceptor}</p>}
      </section>

      <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
        <h4 className="font-bold text-slate-800 text-sm">Detalle</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead><tr className="text-[11px] text-slate-500 text-left">
              <th className="pb-1 pr-2">Producto o servicio</th><th className="pb-1 pr-2 w-24 text-right">Cantidad</th><th className="pb-1 pr-2 w-20">Unidad</th>
              <th className="pb-1 pr-2 w-32 text-right">Precio unitario</th><th className="pb-1 pr-2 w-20 text-right">Desc. %</th><th className="pb-1 pr-2 w-32 text-right">Subtotal</th><th className="w-8" />
            </tr></thead>
            <tbody>
              {lineas.map((l, i) => (
                <tr key={i} className="align-top border-t border-slate-100">
                  <td className="py-1.5 pr-2">
                    <input value={l.nombre} onChange={e => cambiarLinea(i, { nombre: e.target.value })} className={campo} placeholder="Ej: Asesoría contable noviembre" />
                    <input value={l.descripcion} onChange={e => cambiarLinea(i, { descripcion: e.target.value })} className={`${campo} mt-1 text-xs`} placeholder="Descripción adicional (opcional)" />
                  </td>
                  <td className="py-1.5 pr-2 text-right"><InputNumeroCL value={l.cantidad} onChange={n => cambiarLinea(i, { cantidad: n })} decimales={2} className={`${campo} text-right`} /></td>
                  <td className="py-1.5 pr-2"><input value={l.unidad} onChange={e => cambiarLinea(i, { unidad: e.target.value })} className={campo} placeholder="UN" maxLength={4} /></td>
                  <td className="py-1.5 pr-2 text-right"><InputNumeroCL value={l.precio} onChange={n => cambiarLinea(i, { precio: Math.round(n) })} className={`${campo} text-right`} /></td>
                  <td className="py-1.5 pr-2 text-right"><InputNumeroCL value={l.descuentoPct} onChange={n => cambiarLinea(i, { descuentoPct: n })} decimales={2} max={99} className={`${campo} text-right`} /></td>
                  <td className="py-1.5 pr-2 text-right font-semibold tabular-nums pt-3">{pesos(subtotal(l))}</td>
                  <td className="py-1.5 pt-2.5">{lineas.length > 1 && <button type="button" onClick={() => setLineas(ls => ls.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-600 text-lg leading-none" title="Quitar línea">×</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <button type="button" disabled={lineas.length >= 10} onClick={() => setLineas(ls => [...ls, lineaVacia()])}
            className="px-3 py-1.5 rounded-lg border border-teal-300 text-teal-800 text-xs font-bold disabled:opacity-40">Agregar línea {lineas.length >= 10 ? '(máximo 10 en el facturador gratuito)' : ''}</button>
          <dl className="text-sm tabular-nums min-w-[220px]">
            <div className="flex justify-between gap-6"><dt className="text-slate-500">Neto</dt><dd>{pesos(totales.neto)}</dd></div>
            <div className="flex justify-between gap-6"><dt className="text-slate-500">IVA 19%</dt><dd>{pesos(totales.iva)}</dd></div>
            <div className="flex justify-between gap-6 border-t border-slate-200 mt-1 pt-1 font-bold"><dt>Total</dt><dd>{pesos(totales.total)}</dd></div>
          </dl>
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={enviando || faltas.length > 0} onClick={pedirVistaPrevia}
          className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white text-sm font-bold">
          {enviando ? 'Consultando al SII… (puede tardar hasta un minuto)' : 'Ver vista previa del SII'}
        </button>
        <button type="button" disabled className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-400 text-sm font-bold cursor-not-allowed" title="Se habilitará en la etapa 2, con tu autorización">
          Emitir factura (próximamente)
        </button>
        {faltas.length > 0 && <p className="text-xs text-slate-500 basis-full">Falta: {faltas.join(', ')}.</p>}
      </section>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><b>El SII no entregó la vista previa.</b> {error}</div>}
      {avisos.length > 0 && <ul className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 list-disc pl-6 space-y-0.5">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}

      {vista && (
        <section className="rounded-2xl border border-teal-200 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p><b>Vista previa del SII</b> · Total según el SII: <b>{pesos(vista.totales.total)}</b> (neto {pesos(vista.totales.neto)}, IVA {pesos(vista.totales.iva)})</p>
            <a href={vista.url} download={`Vista_previa_factura_${rutConGuion(receptor.rut)}.pdf`} className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold">Descargar PDF</a>
          </div>
          <iframe title="Vista previa del SII" src={vista.url} className="w-full h-[75vh] rounded-lg border border-slate-200" />
          <p className="text-[11px] text-slate-500">Este documento no tiene validez tributaria: es sólo la vista previa. No se emitió nada en el SII.</p>
        </section>
      )}
    </div>
  );
}
