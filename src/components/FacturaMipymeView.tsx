import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { siiFacturaVistaPrevia, siiFacturaEmitir } from '../servicios/sii';
import { Auxiliary, Company } from '../types';
import { InputNumeroCL, formatoCL } from './ui/NumeroCL';
import { leerDte } from '../utils/dteRepresentacion';

// Factura en el facturador gratuito del SII.
// FASE 1: Gest_OK arma la factura y el SII devuelve su VISTA PREVIA (no emite).
// FASE 2: emisión real, solo si la empresa está habilitada y el usuario confirma ESE documento (escribe EMITIR).
// El servidor vuelve a verificar total y receptor, revisa que no exista ya en el SII y deja huella de cada paso.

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
  const [vista, setVista] = useState<{ url: string; totales: { neto: number; iva: number; total: number }; emisor?: any; firma: string } | null>(null);
  // Fase 2
  const [fase2, setFase2] = useState<{ habilitado: boolean; por?: string; en?: string }>(c.facturadorFase2 || { habilitado: false });
  const [entiendo, setEntiendo] = useState(false);
  const [confirmando, setConfirmando] = useState<{ id: string; permitirDuplicado: boolean } | null>(null);
  const [textoConfirma, setTextoConfirma] = useState('');
  const [emitiendo, setEmitiendo] = useState(false);
  const [resultado, setResultado] = useState<{ tipo: 'ok' | 'dup' | 'incierta' | 'error'; texto: string; folio?: number } | null>(null);
  const [pendientes, setPendientes] = useState<any[]>([]);

  const clientes = useMemo(() => auxiliaries.filter(a => a.estado !== 'Inactivo' && limpiarRut(a.rut).length > 1)
    .sort((a, b) => (a.name || '').localeCompare(b.name || '')), [auxiliaries]);
  const totales = useMemo(() => { const neto = lineas.reduce((a, l) => a + subtotal(l), 0); const iva = Math.round(neto * 0.19); return { neto, iva, total: neto + iva }; }, [lineas]);
  useEffect(() => () => { if (vista) URL.revokeObjectURL(vista.url); }, [vista]);

  const companyRef = doc(db, 'studies', studyId, 'companies', company.id);
  /** Huella de los datos de la factura: la emisión solo vale para la vista previa de ESTOS datos. */
  const firmaDatos = JSON.stringify({ fecha, formaPago, ciudadEmisor, receptor: { ...receptor, rut: rutConGuion(receptor.rut) }, items: lineas.filter(l => l.nombre.trim()) });
  const vistaVigente = !!vista && vista.firma === firmaDatos;

  const cargarPendientes = async () => {
    try {
      const q = query(collection(companyRef, 'emisionesDte'), where('estado', 'in', ['PREPARANDO', 'FIRMANDO', 'ENVIANDO', 'INCIERTA']), limit(10));
      setPendientes((await getDocs(q)).docs.map(d => ({ id: d.id, ...(d.data() as any) })));
    } catch { setPendientes([]); }
  };
  useEffect(() => { cargarPendientes(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.id]);

  const cambiarFase2 = async (habilitado: boolean) => {
    const v = { habilitado, por: auth.currentUser?.email || '', en: new Date().toISOString() };
    try { await setDoc(companyRef, { facturadorFase2: v }, { merge: true }); setFase2(v); setEntiendo(false); }
    catch (e: any) { setError('No se pudo guardar: ' + (e?.message || e)); }
  };

  const emitir = async () => {
    if (!confirmando || !vista || textoConfirma.trim().toUpperCase() !== 'EMITIR') return;
    setEmitiendo(true); setResultado(null); setError('');
    try {
      const items = lineas.filter(l => l.nombre.trim());
      const d = await siiFacturaEmitir({ studyId, companyId: company.id, fecha, formaPago, ciudadEmisor, receptor: { ...receptor, rut: rutConGuion(receptor.rut) }, items,
        idEmision: confirmando.id, confirmacion: { texto: 'EMITIR', total: vista.totales.total, receptorRut: rutConGuion(receptor.rut), permitirDuplicado: confirmando.permitirDuplicado } });
      setAvisos(d.avisos || []);
      if (d.success) {
        setResultado({ tipo: 'ok', folio: d.folio, texto: `Factura emitida en el SII con folio ${d.folio}. Total ${pesos(d.totales?.total || vista.totales.total)}.` });
        setLineas([lineaVacia()]); setVista(null);
      } else if (d.estado === 'DUPLICADO_PROBABLE') setResultado({ tipo: 'dup', texto: d.error });
      else if (d.estado === 'INCIERTA') setResultado({ tipo: 'incierta', texto: d.error });
      else setResultado({ tipo: 'error', texto: d.error || 'No se emitió.' });
    } catch (e: any) {
      setResultado({ tipo: 'incierta', texto: `Se perdió la conexión con el servidor durante la emisión (${e?.message || e}). El documento PUDO emitirse: revisa los emitidos en el SII antes de intentar de nuevo.` });
    } finally {
      setEmitiendo(false); setConfirmando(null); setTextoConfirma(''); cargarPendientes();
    }
  };

  const resolverPendiente = async (id: string, emitida: boolean) => {
    let folio = 0;
    if (emitida) { folio = Number(window.prompt?.('Folio con que quedó emitida en el SII:') || 0); }
    try {
      await updateDoc(doc(companyRef, 'emisionesDte', id), { estado: emitida ? 'EMITIDA' : 'NO_EMITIDA', ...(emitida && folio ? { folio } : {}),
        resueltoPor: auth.currentUser?.email || '', resueltoEn: new Date().toISOString(), resolucion: emitida ? 'Revisado en el SII: quedó emitida' : 'Revisado en el SII: no se emitió' });
      cargarPendientes();
    } catch (e: any) { setError('No se pudo marcar: ' + (e?.message || e)); }
  };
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
      const d = await siiFacturaVistaPrevia({ studyId, companyId: company.id, fecha, formaPago, ciudadEmisor, receptor: { ...receptor, rut: rutConGuion(receptor.rut) }, items });
      setAvisos(d.avisos || []);
      if (!d.success) { setError(d.error || 'El SII no entregó la vista previa.'); return; }
      const bytes = Uint8Array.from(atob(d.pdfBase64), ch => ch.charCodeAt(0));
      setVista({ url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), totales: d.totales, emisor: d.emisor, firma: firmaDatos });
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
        <p className="font-bold">Factura electrónica en el facturador gratuito del SII</p>
        <p className="mt-1 text-xs leading-relaxed">Gest_OK arma la factura y te muestra la <b>vista previa oficial</b> del SII. La <b>emisión real</b> solo funciona si la habilitas para esta empresa,
          y cada factura pide tu confirmación escribiendo EMITIR. Firma el SII con el certificado digital centralizado de la persona autorizada.</p>
      </div>

      {pendientes.length > 0 && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 space-y-2">
          <p className="font-bold">Emisiones sin resolver: revisa en el SII (Documentos emitidos) antes de emitir otra.</p>
          {pendientes.map(p => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 text-xs bg-white/70 rounded-lg px-3 py-2">
              <span className="flex-1 min-w-0">{p.receptor?.razonSocial || p.receptor?.rut || 'Receptor'} · {pesos(Number(p.total || 0))} · {p.estado}{p.folioPropuesto ? ` · folio propuesto ${p.folioPropuesto}` : ''}{p.error ? ` · ${p.error}` : ''}</span>
              <button type="button" onClick={() => resolverPendiente(p.id, true)} className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 font-bold">Quedó emitida</button>
              <button type="button" onClick={() => resolverPendiente(p.id, false)} className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 font-bold">No se emitió</button>
            </div>
          ))}
        </div>
      )}

      {!fase2.habilitado ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700 space-y-2">
          <p className="font-bold text-sm text-slate-900">Emisión real: desactivada para esta empresa</p>
          <p>Para habilitarla: la persona autorizada debe tener su certificado digital <b>centralizado en el SII</b>, y su clave guardada en la configuración de la empresa (clave del certificado). Emitir es irreversible.</p>
          <label className="flex items-center gap-2"><input type="checkbox" checked={entiendo} onChange={e => setEntiendo(e.target.checked)} /> Entiendo que cada factura emitida queda en el SII y no se puede deshacer (solo anular con nota de crédito).</label>
          <button type="button" disabled={!entiendo} onClick={() => cambiarFase2(true)} className="px-4 py-2 rounded-xl bg-slate-900 disabled:bg-slate-300 text-white font-bold">Habilitar emisión real</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span>Emisión real habilitada{fase2.por ? ` por ${fase2.por}` : ''}{fase2.en ? ` el ${fase2.en.slice(0, 10).split('-').reverse().join('-')}` : ''}.</span>
          <button type="button" onClick={() => cambiarFase2(false)} className="px-3 py-1 rounded-lg bg-white border border-emerald-300 font-bold">Deshabilitar</button>
        </div>
      )}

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
        <button type="button" disabled={!fase2.habilitado || !vistaVigente || emitiendo || pendientes.length > 0}
          onClick={() => { setConfirmando({ id: (crypto as any).randomUUID?.() || `${Date.now()}${Math.random().toString(36).slice(2)}`, permitirDuplicado: false }); setTextoConfirma(''); setResultado(null); }}
          title={!fase2.habilitado ? 'Habilita la emisión real para esta empresa' : !vistaVigente ? 'Primero pide la vista previa del SII con estos datos' : pendientes.length ? 'Resuelve antes las emisiones pendientes' : 'Emitir en el SII'}
          className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold">
          Emitir factura en el SII
        </button>
        {faltas.length > 0 && <p className="text-xs text-slate-500 basis-full">Falta: {faltas.join(', ')}.</p>}
      </section>

      {confirmando && vista && (
        <section className="rounded-2xl border-2 border-rose-400 bg-white p-4 space-y-3">
          <p className="text-sm font-bold text-rose-800">Confirmar emisión real en el SII</p>
          <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-slate-500">Receptor</dt><dd className="font-semibold">{receptor.razonSocial} · {rutConPuntos(receptor.rut)}</dd>
            <dt className="text-slate-500">Fecha</dt><dd>{fecha.split('-').reverse().join('-')}</dd>
            <dt className="text-slate-500">Total según el SII</dt><dd className="font-bold">{pesos(vista.totales.total)} (neto {pesos(vista.totales.neto)}, IVA {pesos(vista.totales.iva)})</dd>
          </dl>
          {confirmando.permitirDuplicado && <p className="text-xs font-bold text-amber-800">Vas a emitir aunque ya existe una factura igual hoy en el SII.</p>}
          <p className="text-xs text-slate-600">Se emite y firma en el SII y no se puede deshacer. Escribe <b>EMITIR</b> para confirmar.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input value={textoConfirma} onChange={e => setTextoConfirma(e.target.value)} placeholder="EMITIR" className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-40 font-bold tracking-wide" />
            <button type="button" disabled={emitiendo || textoConfirma.trim().toUpperCase() !== 'EMITIR'} onClick={emitir} className="px-4 py-2 rounded-xl bg-rose-600 disabled:bg-slate-300 text-white text-sm font-bold">
              {emitiendo ? 'Emitiendo en el SII… no cierres esta pantalla' : 'Emitir ahora'}
            </button>
            <button type="button" disabled={emitiendo} onClick={() => setConfirmando(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-bold">Cancelar</button>
          </div>
        </section>
      )}

      {resultado && (
        <div className={`rounded-xl border p-3 text-sm ${resultado.tipo === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : resultado.tipo === 'dup' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-rose-300 bg-rose-50 text-rose-900'}`}>
          <p className="font-bold">{resultado.tipo === 'ok' ? 'Emitida' : resultado.tipo === 'dup' ? 'No se emitió: parece repetida' : resultado.tipo === 'incierta' ? 'Resultado incierto: NO reintentes' : 'No se emitió'}</p>
          <p className="text-xs mt-1">{resultado.texto}</p>
          {resultado.tipo === 'ok' && <p className="text-xs mt-1">Para tener su XML y verla con "Ver" en el RCV: RCV › Documentos emitidos (XML) › Descargar desde el SII.</p>}
          {resultado.tipo === 'dup' && vistaVigente && (
            <button type="button" onClick={() => { setConfirmando({ id: (crypto as any).randomUUID?.() || `${Date.now()}${Math.random().toString(36).slice(2)}`, permitirDuplicado: true }); setTextoConfirma(''); }}
              className="mt-2 px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-xs font-bold">Es otra factura distinta: emitir igual</button>
          )}
        </div>
      )}

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><b>El SII no entregó la vista previa.</b> {error}</div>}
      {avisos.length > 0 && <ul className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 list-disc pl-6 space-y-0.5">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}

      {vista && (
        <section className="rounded-2xl border border-teal-200 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p><b>Vista previa del SII</b> · Total según el SII: <b>{pesos(vista.totales.total)}</b> (neto {pesos(vista.totales.neto)}, IVA {pesos(vista.totales.iva)})</p>
            <a href={vista.url} download={`Vista_previa_factura_${rutConGuion(receptor.rut)}.pdf`} className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold">Descargar PDF</a>
          </div>
          <iframe title="Vista previa del SII" src={vista.url} className="w-full h-[75vh] rounded-lg border border-slate-200" />
          <p className="text-[11px] text-slate-500">Este documento no tiene validez tributaria: es sólo la vista previa. No se emitió nada en el SII.{!vistaVigente && ' Cambiaste datos: pide la vista previa de nuevo antes de emitir.'}</p>
        </section>
      )}
    </div>
  );
}
