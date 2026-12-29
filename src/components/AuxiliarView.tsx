import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, deleteField, doc, getDocs, updateDoc } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { ChevronDown, ChevronRight, FileSpreadsheet, Printer, RefreshCw, Search, Settings2, Sparkles, X } from 'lucide-react';
import { db } from '../lib/firebase';
import type { AccountMatch, Auxiliary, ChartOfAccount, Company, FiscalPeriodYear, RCVDocument, Voucher } from '../types';
import { agruparAuxiliar, claseAuxiliar, CLASES_AUXILIAR, documentosDeCuenta, esCalceManual, esCuentaAuxiliar, letraAuxiliar, sePuedeCompensar, type ClaseAuxiliar, type DocumentoAux, type GrupoAux, type OrdenAux } from '../utils/auxiliarUnico';
import { comprobantesVigentes, type LineaAnalisis } from '../utils/analisisCuenta';
import { calcesVigentes } from '../utils/calcesVigentes';
import { normRut, proponerCompensaciones, type PropuestaCompensacion } from '../utils/compensacionGlobal';
import { contraparteDe } from '../utils/resumenPorRut';
import { fechaCL } from '../utils/fechasChile';
import { formatearRut } from '../utils/rutFormato';
import { tipoDocNormalizado } from '../utils/rcvDuplicados';
import { triggerIframePrint } from '../utils/printUtils';
import { alcanceDeshacer, compensar, deshacer, planAuxiliar } from '../servicios/compensar';
import AnalisisAuxiliaresView from './AnalisisAuxiliaresView';
import MarcaCompensada from './MarcaCompensada';

// Auxiliar único: la misma información vista por Clientes, Proveedores, Honorarios, Personal u Otros,
// en un formato simple (cuenta → auxiliar → documento → vencimiento) y con la compensación en el mismo lugar.

interface Props {
  studyId: string; company: Company; accounts: ChartOfAccount[]; vouchers: Voucher[]; auxiliaries: Auxiliary[]; rcvDocuments: RCVDocument[];
  fiscalYears: FiscalPeriodYear[]; activa: boolean; soloLectura?: boolean;
  onOpenVoucher?: (v: any) => void; onVouchersUpdated?: () => void; onCompensarDetalle?: (clase: ClaseAuxiliar) => void;
}
type Estado = 'PENDIENTES' | 'COMPENSADOS' | 'TODOS';
const hoyChile = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
const pesos = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('es-CL')}`;
const esc = (s: string) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const CLASE_CUENTA: Record<ClaseAuxiliar, string> = { CLIENTES: 'CLIENTE', PROVEEDORES: 'PROVEEDOR', HONORARIOS: 'HONORARIO', PERSONAL: 'EMPLEADO', OTROS: 'OTROS' };
const boton = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const saldoGrupo = (g: GrupoAux) => (g.mixto ? `${pesos(Math.abs(g.neto))}${g.neto ? (g.neto > 0 ? ' nos debe' : ' debemos') : ''}` : pesos(g.neto * g.signo));

export default function AuxiliarView({ studyId, company, accounts: cuentasPlan, vouchers, auxiliaries, rcvDocuments, fiscalYears, activa, soloLectura, onOpenVoucher, onVouchersUpdated, onCompensarDetalle }: Props) {
  const [clase, setClase] = useState<ClaseAuxiliar>('CLIENTES');
  const [orden, setOrden] = useState<OrdenAux>('CUENTA');
  const [estado, setEstado] = useState<Estado>('PENDIENTES');
  const [corte, setCorte] = useState(hoyChile);
  const [cuentaSel, setCuentaSel] = useState('');
  const [texto, setTexto] = useState('');
  const [soloVencidos, setSoloVencidos] = useState(false);
  const [cerrados, setCerrados] = useState<Record<string, boolean>>({});
  const [conMovs, setConMovs] = useState(true); // los movimientos se ven de entrada, sin abrir nada
  const [marcados, setMarcados] = useState<string[]>([]);
  const [fechaComp, setFechaComp] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [verClases, setVerClases] = useState(false);
  const [verPropuestas, setVerPropuestas] = useState(false);
  const [propSel, setPropSel] = useState<string[]>([]);
  const [anterior, setAnterior] = useState(false);
  const [claseLocal, setClaseLocal] = useState<Record<string, string>>({});
  const [calces, setCalces] = useState<AccountMatch[] | null>(null);
  const [errorCalces, setErrorCalces] = useState('');

  const cargarCalces = useCallback(async () => {
    try {
      const snap = await getDocs(collection(db, 'studies', studyId, 'companies', company.id, 'accountMatches'));
      setCalces(snap.docs.map(d => ({ ...(d.data() as AccountMatch), id: d.id })).filter(m => m.status !== 'DESCALZADO'));
      setErrorCalces('');
    } catch (e: any) { setErrorCalces(e?.message || 'No se pudieron leer las compensaciones.'); }
  }, [studyId, company.id]);
  // Al volver a la pestaña se releen: pudieron cambiar en Compensar, Cobranza o Nóminas
  useEffect(() => { if (activa) cargarCalces(); }, [activa, cargarCalces, vouchers]);
  useEffect(() => { setMarcados([]); setCuentaSel(''); setPropSel([]); }, [clase]);
  useEffect(() => { setMarcados([]); }, [corte, estado]);

  const accounts = useMemo(() => cuentasPlan.map(a => (claseLocal[a.id] !== undefined ? { ...a, auxiliaryClass: (claseLocal[a.id] || undefined) as any } : a)), [cuentasPlan, claseLocal]);
  const auxiliares = useMemo(() => accounts.filter(esCuentaAuxiliar).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })), [accounts]);
  const cuentas = useMemo(() => auxiliares.filter(a => claseAuxiliar(a) === clase), [auxiliares, clase]);
  const cuentaDe = useMemo(() => new Map(cuentas.map(a => [a.id, a])), [cuentas]);
  const maestro = useMemo(() => new Map(auxiliaries.filter(a => a.rut).map(a => [normRut(a.rut), a])), [auxiliaries]);
  const tipoRcv = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const d of rcvDocuments || []) {
      const k = `${normRut(String(contraparteDe(d).rut || ''))}|${String((d as any).folio || '').replace(/^0+/, '')}`;
      m.set(k, (m.get(k) || new Set()).add(tipoDocNormalizado((d as any).tipoDoc || (d as any).tipoDocumento)));
    }
    return m;
  }, [rcvDocuments]);

  const nombreDe = useCallback((rut: string, propio: string) => maestro.get(rut)?.name || propio || rut, [maestro]);
  const rutDe = useCallback((rut: string, propio: string) => formatearRut(maestro.get(rut)?.rut || propio || rut), [maestro]);

  const docs = useMemo(() => (calces === null ? [] : cuentas.flatMap(cuenta => documentosDeCuenta({ vouchers, matches: calces, cuenta, corte: corte || undefined,
    tipoSegunRcv: (r, f) => { const t = tipoRcv.get(`${r}|${f}`); return t && t.size === 1 ? Array.from(t)[0] : undefined; } }))), [vouchers, calces, cuentas, corte, tipoRcv]);
  const vencido = useCallback((d: DocumentoAux) => !!d.vence && d.saldo > 0 && d.vence < (corte || hoyChile()), [corte]);

  const visibles = useMemo(() => {
    const limpio = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const palabras = limpio(texto).split(/\s+/).filter(Boolean);
    return docs.filter(d => {
      if (estado === 'PENDIENTES' ? d.neto === 0 : estado === 'COMPENSADOS' ? d.neto !== 0 : false) return false;
      if (cuentaSel && d.cuentaId !== cuentaSel) return false;
      if (soloVencidos && !vencido(d)) return false;
      if (!palabras.length) return true;
      const donde = limpio(`${nombreDe(d.rut, d.nombre)} ${rutDe(d.rut, d.rutTexto)} ${d.rut} ${d.etiqueta} ${d.cuenta} ${d.cuentaNombre} ${Math.abs(d.saldo)} ${Math.abs(d.saldo).toLocaleString('es-CL')} ${d.cargos} ${d.abonos}`);
      return palabras.every(p => donde.includes(p));
    });
  }, [docs, estado, cuentaSel, soloVencidos, vencido, texto, nombreDe, rutDe]);
  const grupos = useMemo(() => agruparAuxiliar(visibles, orden, nombreDe, rutDe), [visibles, orden, nombreDe, rutDe]);

  const muestraVence = cuentas.some(a => a.requiereVencimiento);
  const enPlural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  const total: GrupoAux = { clave: '', titulo: '', detalle: '', documentos: [], hijos: [], docs: visibles.length, neto: visibles.reduce((t, d) => t + d.neto, 0), signo: cuentas.length && cuentas.every(a => a.type !== 'Activo') ? -1 : 1, mixto: cuentas.some(a => a.type === 'Activo') && cuentas.some(a => a.type !== 'Activo') };
  const totalVencido = visibles.filter(vencido);

  // --- Compensar lo marcado ---
  const seleccion = useMemo(() => docs.filter(d => marcados.includes(d.id) && sePuedeCompensar(d)), [docs, marcados]);
  const lineasSel = useMemo(() => seleccion.flatMap(d => d.abiertas), [seleccion]);
  const plan = useMemo(() => planAuxiliar(lineasSel, accounts), [lineasSel, accounts]);
  useEffect(() => { setFechaComp(plan.fecha); }, [plan.fecha]);
  const ejecutar = async (f: () => Promise<string>) => {
    if (trabajando) return;
    setTrabajando(true); setMsg(null);
    try { setMsg({ ok: true, texto: await f() }); }
    catch (e: any) { setMsg({ ok: false, texto: `No se completó: ${e?.message || e}` }); }
    finally { await cargarCalces(); setTrabajando(false); }
  };
  const empresa = { studyId, companyId: company.id };
  const compensarSeleccion = () => {
    if (plan.modo === 'COMPROBANTE' && !window.confirm(`Son RUT o cuentas distintas: el sistema generará un comprobante de Traspaso con fecha ${fechaCL(fechaComp)} por ${pesos(plan.monto)}, que cierra las partidas marcadas.\n\n¿Continuar?`)) return;
    if (plan.modo === 'PARCIAL' && !window.confirm(`Cargos ${pesos(plan.cargos)} y abonos ${pesos(plan.abonos)}: se compensan ${pesos(plan.monto)} y quedan pendientes ${pesos(Math.abs(plan.cargos - plan.abonos))}.\n\n¿Continuar?`)) return;
    ejecutar(async () => {
      const r = await compensar(empresa, { lineas: lineasSel, cuentas: accounts, vouchers, fiscalYears: fiscalYears as any, fecha: fechaComp });
      setMarcados([]);
      if (r.comprobante) onVouchersUpdated?.();
      return `Compensado: ${pesos(plan.monto)}${r.comprobante ? `, comprobante N° ${r.comprobante}` : ''}.`;
    });
  };
  const deshacerCalce = (id: string) => {
    const a = alcanceDeshacer(id, calces || [], vouchers);
    if (!a.ids.length) return;
    if (!window.confirm(a.comprobante ? `Esta compensación generó el comprobante N° ${a.comprobante.voucherNumber}. Para deshacerla se ANULA ese comprobante y las partidas vuelven a quedar pendientes.\n\n¿Continuar?` : 'Las partidas volverán a quedar pendientes. ¿Deshacer esta compensación?')) return;
    ejecutar(async () => { await deshacer(empresa, a); if (a.comprobante) onVouchersUpdated?.(); return 'Compensación deshecha: las partidas quedaron pendientes.'; });
  };

  // --- Propuestas del sistema: solo de las cuentas de esta vista y con partidas que hoy están abiertas ---
  const propuestas = useMemo(() => {
    if (!verPropuestas || calces === null) return [] as { p: PropuestaCompensacion; lineas: LineaAnalisis[] }[];
    const abiertas = new Map(cuentas.flatMap(cuenta => documentosDeCuenta({ vouchers, matches: calces, cuenta })).filter(sePuedeCompensar).flatMap(d => d.abiertas).map(l => [`${l.voucherId}_${l.lineIndex}`, l]));
    return proponerCompensaciones(comprobantesVigentes(vouchers), cuentas, calcesVigentes(calces, vouchers)).filter(p => !p.entreCuentas).flatMap(p => {
      const lineas = [...p.debitLines, ...p.creditLines].map(l => { const a = abiertas.get(l.key); return a && Math.abs(a.debit - l.debit) < 1 && Math.abs(a.credit - l.credit) < 1 ? a : null; });
      return lineas.every(Boolean) ? [{ p, lineas: lineas as LineaAnalisis[] }] : [];
    });
  }, [verPropuestas, calces, cuentas, vouchers]);
  const clavePropuesta = (x: { lineas: LineaAnalisis[] }) => x.lineas.map(l => l.key).join(',');
  const compensarPropuestas = () => ejecutar(async () => {
    const xs = propuestas.filter(x => propSel.includes(clavePropuesta(x)));
    let n = 0;
    try { for (const x of xs) { await compensar(empresa, { lineas: x.lineas, cuentas: accounts, vouchers }); n++; } }
    catch (e: any) { throw new Error(`se compensaron ${n} de ${xs.length}. ${e?.message || e}`); }
    setPropSel([]);
    return `${enPlural(n, 'propuesta compensada', 'propuestas compensadas')}.`;
  });

  // --- Informes ---
  const nombreClase = CLASES_AUXILIAR.find(c => c.id === clase)!.nombre;
  const tituloInforme = `Auxiliar de ${nombreClase.toLowerCase()}`;
  const alCorte = `Al ${fechaCL(corte || hoyChile())}`;
  const pdf = () => {
    const medias = (conMovs ? 5 : 0) + (muestraVence ? 1 : 0);
    const titulo = (cls: string, a: string, c: string) => `<tr class="${cls}"><td colspan="${1 + medias}">${a}</td><td class="n">${c}</td></tr>`;
    const doc = (d: DocumentoAux) => (!conMovs ? `<tr class="d"><td>${esc(d.etiqueta)}</td>${muestraVence ? `<td>${fechaCL(d.vence)}</td>` : ''}<td class="n">${pesos(d.saldo)}</td></tr>`
      : d.movimientos.map((m, i) => `<tr class="d"><td>${i ? '' : esc(d.numero ? d.etiqueta : d.etiqueta.replace(/ · comprobante \d+$/, ''))}</td><td>${fechaCL(m.fecha)}</td><td>${m.numero}</td><td>${esc(m.glosa.slice(0, 60))}</td>${muestraVence ? `<td>${i ? '' : fechaCL(d.vence)}</td>` : ''}<td class="n">${m.debe ? pesos(m.debe) : ''}</td><td class="n">${m.haber ? pesos(m.haber) : ''}</td><td class="n">${i === d.movimientos.length - 1 ? pesos(d.saldo) : ''}</td></tr>`).join(''));
    const cuerpo = grupos.map(g => titulo('g1', `${esc(g.detalle)} ${esc(g.titulo)}`, saldoGrupo(g)) + g.hijos.map(h =>
      (h.clave ? titulo('g2', `${esc(h.titulo)} <span>${esc(h.detalle)}</span>`, saldoGrupo(h)) : '') + h.documentos.filter(d => conMovs || cuentaDe.get(d.cuentaId)?.requiereDocumento).map(doc).join('')).join('')).join('');
    triggerIframePrint({ title: `${tituloInforme} - ${company.name}`, styles: 'table{border-collapse:collapse;width:100%}th,td{border:0;padding:3px 4px}th{border-bottom:1px solid #334155;background:none}.n{text-align:right;white-space:nowrap}.g1 td{font-weight:bold;border-top:1px solid #334155;padding-top:9px}.g2 td{padding-left:14px;border-top:1px solid #e2e8f0}.g2 td.n,.d td.n{padding-left:4px}.g2 span{color:#64748b}.d td{color:#334155;vertical-align:top}.d td:first-child{padding-left:30px}.t td{font-weight:bold;border-top:2px solid #0f172a}',
      htmlContent: `<h2>${tituloInforme}</h2><p>${esc(company.name)} · RUT ${esc(formatearRut(company.rut))}<br>${alCorte} · ${estado === 'PENDIENTES' ? 'Documentos pendientes' : estado === 'COMPENSADOS' ? 'Documentos compensados' : 'Todos los documentos'}</p><table><thead><tr><th>${orden === 'CUENTA' ? 'Cuenta / auxiliar / documento' : 'Auxiliar / cuenta / documento'}</th>${conMovs ? '<th>Fecha</th><th>Comprob.</th><th>Glosa</th>' : ''}${muestraVence ? '<th>Vence</th>' : ''}${conMovs ? '<th class="n">Cargo</th><th class="n">Abono</th>' : ''}<th class="n">Saldo</th></tr></thead><tbody>${cuerpo}${titulo('t', 'Total', saldoGrupo(total))}</tbody></table>` });
  };
  const excel = () => {
    const filas: (string | number)[][] = [[tituloInforme], [`${company.name} · RUT ${formatearRut(company.rut)}`], [alCorte], [],
      ['Cuenta', 'Nombre cuenta', 'RUT', 'Auxiliar', 'Tipo', 'N° documento', 'Fecha', 'Vence', 'Cargos', 'Abonos', 'Compensado con otro doc.', 'Saldo', 'Compensado']];
    grupos.forEach(g => g.hijos.forEach(h => h.documentos.forEach(d => filas.push([d.cuenta, d.cuentaNombre, d.rut ? rutDe(d.rut, d.rutTexto) : '', d.rut ? nombreDe(d.rut, d.nombre) : '', d.numero ? d.etiqueta.replace(` ${d.numero}`, '') : d.etiqueta, d.numero,
      fechaCL(d.fecha), fechaCL(d.vence), d.cargos, d.abonos, d.cruce * (d.activo ? 1 : -1) || 0, d.saldo, d.neto === 0 ? `${letraAuxiliar(clase, d.automatica)} ${fechaCL(d.cerrado)}` : d.despues ? `Después: ${fechaCL(d.despues.fecha)}` : '']))));
    const ws = XLSX.utils.aoa_to_sheet(filas);
    ws['!cols'] = [10, 28, 13, 32, 16, 12, 11, 11, 14, 14, 14, 14, 18].map(wch => ({ wch }));
    ws['!autofilter'] = { ref: `A5:M${filas.length}` };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, nombreClase);
    // Segunda hoja: un renglón por movimiento
    const movs: (string | number)[][] = [['Cuenta', 'Nombre cuenta', 'RUT', 'Auxiliar', 'Documento', 'Vence', 'Fecha', 'Comprobante', 'Glosa', 'Cargo', 'Abono']];
    grupos.forEach(g => g.hijos.forEach(h => h.documentos.forEach(d => d.movimientos.forEach(m => movs.push([d.cuenta, d.cuentaNombre, d.rut ? rutDe(d.rut, d.rutTexto) : '', d.rut ? nombreDe(d.rut, d.nombre) : '', d.etiqueta, fechaCL(d.vence), fechaCL(m.fecha), m.numero, m.glosa, Math.round(m.debe), Math.round(m.haber)])))));
    const wm = XLSX.utils.aoa_to_sheet(movs);
    wm['!cols'] = [10, 28, 13, 32, 18, 11, 11, 12, 50, 14, 14].map(wch => ({ wch })); wm['!autofilter'] = { ref: `A1:K${movs.length}` };
    XLSX.utils.book_append_sheet(wb, wm, 'Movimientos');
    XLSX.writeFile(wb, `Auxiliar_${nombreClase}_${corte || hoyChile()}.xlsx`);
  };
  const guardarClase = async (a: ChartOfAccount, v: string) => {
    try {
      await updateDoc(doc(db, 'studies', studyId, 'companies', company.id, 'chartOfAccounts', a.id), { auxiliaryClass: v || deleteField() });
      setClaseLocal(p => ({ ...p, [a.id]: v }));
    } catch (e: any) { window.alert('No se guardó la vista de la cuenta: ' + (e?.message || e)); }
  };

  if (anterior) return (
    <div className="space-y-2">
      <button type="button" className={boton} onClick={() => setAnterior(false)}>← Volver al auxiliar nuevo</button>
      <AnalisisAuxiliaresView studyId={studyId} company={company} accounts={cuentasPlan} auxiliaries={auxiliaries} rcvDocuments={rcvDocuments} vouchers={vouchers} fiscalYears={fiscalYears} onOpenVoucher={onOpenVoucher as any} />
    </div>
  );

  const cols = (muestraVence ? 5 : 4) + (conMovs ? 5 : 0);
  const marca = (d: DocumentoAux) => {
    if (d.neto === 0) return <MarcaCompensada letra={letraAuxiliar(clase, d.automatica)} tenue={d.cerrado.slice(0, 7) !== d.fecha.slice(0, 7)} titulo={`Compensado el ${fechaCL(d.cerrado)}${d.automatica ? ' (automático)' : ''}`} />;
    if (d.despues) return <MarcaCompensada letra={letraAuxiliar(clase, d.despues.automatica)} tenue={d.despues.fecha.slice(0, 7) !== d.fecha.slice(0, 7)} texto={`${d.despues.completa ? '' : 'parte '}${fechaCL(d.despues.fecha)}`}
      titulo={`Pendiente a la fecha consultada. Se compensó después, el ${fechaCL(d.despues.fecha)}${d.despues.comprobantes.length ? `, comprobante N° ${d.despues.comprobantes.join(', ')}` : ''}`} />;
    return null;
  };

  const calcesDeMov = (m: DocumentoAux['movimientos'][number], conLetra: boolean) => m.calces.map(c => (
    <span key={c.id} className="inline-flex items-center gap-1.5 mr-1.5">
      {conLetra && <MarcaCompensada letra={letraAuxiliar(clase, c.automatica)} tenue={c.fecha.slice(0, 7) !== m.fecha.slice(0, 7)} titulo={`Compensado el ${fechaCL(c.fecha)}`} texto={c.con ? `con N° ${c.con}` : ''} />}
      {!soloLectura && esCalceManual(c.id) && <button type="button" disabled={trabajando} className="text-[11px] text-red-700 font-semibold hover:underline" onClick={() => deshacerCalce(c.id)}>Deshacer</button>}
    </span>
  ));
  // Una línea por movimiento: el documento y su vencimiento van solo en la primera, y el saldo en la última
  const filaDocumento = (d: DocumentoAux) => {
    const puede = !soloLectura && sePuedeCompensar(d);
    const casilla = puede && <input type="checkbox" aria-label={`Marcar ${d.etiqueta}`} checked={marcados.includes(d.id)} onChange={e => setMarcados(p => (e.target.checked ? [...p, d.id] : p.filter(x => x !== d.id)))} />;
    const vence = <td className={`py-1 px-2 whitespace-nowrap ${vencido(d) ? 'text-red-700 font-semibold' : ''}`} title={vencido(d) ? 'Vencido' : undefined}>{fechaCL(d.vence)}</td>;
    const cerradoODespues = d.neto === 0 || !!d.despues;
    if (!conMovs) return (
      <tr key={d.id} className="hover:bg-slate-50 text-slate-700" data-doc={d.etiqueta}>
        <td className="py-1 pl-2 w-8">{casilla}</td><td className="py-1 pl-8">{d.etiqueta}</td>{muestraVence && vence}
        <td className="py-1 px-2">{marca(d)}</td><td className="py-1 px-3 text-right tabular-nums">{pesos(d.saldo)}</td>
      </tr>);
    const usado = d.neto !== 0 && !d.despues && !sePuedeCompensar(d);
    return (
      <React.Fragment key={d.id}>
        {d.movimientos.map((m, i) => { const ultimo = i === d.movimientos.length - 1; return (
          <tr key={`${m.voucherId}_${m.lineIndex}`} className={`hover:bg-slate-50 text-slate-700 ${i === 0 ? 'border-t border-slate-100' : ''}`} data-doc={i === 0 ? d.etiqueta : undefined} data-mov>
            <td className="py-1 pl-2 w-8">{i === 0 && casilla}</td>
            <td className="py-1 pl-8 whitespace-nowrap font-medium">{i === 0 ? (d.numero ? d.etiqueta : d.etiqueta.replace(/ · comprobante \d+$/, '')) : ''}</td>
            <td className="py-1 px-2 whitespace-nowrap">{fechaCL(m.fecha)}</td>
            <td className="py-1 px-2 whitespace-nowrap"><button type="button" className="text-indigo-700 font-semibold hover:underline" title="Abrir comprobante" onClick={() => onOpenVoucher?.(m.voucherId)}>{m.numero}</button></td>
            <td className="py-1 px-2 max-w-[340px] truncate" title={m.glosa}>{m.glosa}</td>
            {muestraVence && (i === 0 ? vence : <td />)}
            <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">{m.debe ? pesos(m.debe) : ''}</td>
            <td className="py-1 px-2 text-right tabular-nums whitespace-nowrap">{m.haber ? pesos(m.haber) : ''}</td>
            <td className="py-1 px-2 whitespace-nowrap">{cerradoODespues && i === 0 && <span className="mr-1.5">{marca(d)}</span>}{calcesDeMov(m, !cerradoODespues)}</td>
            <td className="py-1 px-3 text-right tabular-nums whitespace-nowrap font-semibold">{ultimo ? pesos(d.saldo) : ''}</td>
          </tr>); })}
        {usado && <tr><td /><td colSpan={cols - 1} className="pb-1 pl-8 text-[11px] text-slate-600">Una de sus partidas se usó en otra compensación: deshazla antes de compensar este documento.</td></tr>}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-3 text-sm text-slate-800">
      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold mr-2">Auxiliares</h2>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Vista">
            {CLASES_AUXILIAR.map(c => <button key={c.id} type="button" aria-pressed={clase === c.id} onClick={() => setClase(c.id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${clase === c.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{c.nombre}</button>)}
          </div>
          <div className="flex flex-wrap gap-1.5 ml-auto">
            <button type="button" className={boton} onClick={pdf} disabled={!visibles.length}><Printer className="w-3.5 h-3.5" />PDF</button>
            <button type="button" className={boton} onClick={excel} disabled={!visibles.length}><FileSpreadsheet className="w-3.5 h-3.5" />Excel</button>
            <button type="button" className={boton} onClick={() => setVerClases(true)}><Settings2 className="w-3.5 h-3.5" />Cuentas de cada vista</button>
            <button type="button" className={boton} aria-label="Actualizar" onClick={cargarCalces}><RefreshCw className="w-3.5 h-3.5" /></button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5">Al <input type="date" aria-label="Fecha de corte" value={corte} onChange={e => setCorte(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1" /></label>
          <select aria-label="Orden" value={orden} onChange={e => setOrden(e.target.value as OrdenAux)} className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white"><option value="CUENTA">Partir por cuenta</option><option value="AUXILIAR">Partir por auxiliar</option></select>
          <select aria-label="Estado" value={estado} onChange={e => setEstado(e.target.value as Estado)} className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white"><option value="PENDIENTES">Pendientes</option><option value="COMPENSADOS">Compensados</option><option value="TODOS">Todos</option></select>
          <select aria-label="Cuenta" value={cuentaSel} onChange={e => setCuentaSel(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white max-w-[260px]"><option value="">Todas las cuentas ({cuentas.length})</option>{cuentas.map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
          <span className="relative flex-1 min-w-[180px]"><Search className="w-3.5 h-3.5 absolute left-2 top-2 text-slate-400" /><input aria-label="Buscar" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Nombre, RUT, documento o monto" className="w-full border border-slate-300 rounded-lg pl-7 pr-2 py-1.5" /></span>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={conMovs} onChange={e => setConMovs(e.target.checked)} />Ver movimientos</label>
          {muestraVence && <label className="flex items-center gap-1.5"><input type="checkbox" checked={soloVencidos} onChange={e => setSoloVencidos(e.target.checked)} />Solo vencidos</label>}
          {!soloLectura && <button type="button" className={boton} onClick={() => setVerPropuestas(v => !v)} aria-expanded={verPropuestas}><Sparkles className="w-3.5 h-3.5" />Proponer compensaciones</button>}
        </div>
      </div>

      <div aria-live="polite">
        {msg && <p className={`text-xs rounded-lg border p-2.5 ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}>{msg.texto}</p>}
        {errorCalces && <p className="text-xs rounded-lg border p-2.5 bg-red-50 border-red-200 text-red-900">No se pudieron leer las compensaciones: {errorCalces} <button type="button" className="font-bold underline" onClick={cargarCalces}>Reintentar</button></p>}
      </div>

      {verPropuestas && (
        <div className="bg-white border border-slate-200 rounded-xl p-3 text-xs" data-propuestas>
          <div className="flex items-center gap-2 mb-2">
            <p className="font-bold">{propuestas.length ? enPlural(propuestas.length, 'propuesta', 'propuestas') + ': marca las que correspondan' : 'No hay compensaciones que proponer en esta vista.'}</p>
            {propuestas.length > 0 && <>
              <button type="button" className={boton} onClick={() => setPropSel(propSel.length === propuestas.length ? [] : propuestas.map(clavePropuesta))}>{propSel.length === propuestas.length ? 'Desmarcar todas' : 'Marcar todas'}</button>
              <button type="button" disabled={!propSel.length || trabajando} className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-bold disabled:opacity-50" onClick={compensarPropuestas}>Compensar {propSel.length || ''}</button></>}
          </div>
          {propuestas.map(x => { const k = clavePropuesta(x), l = x.lineas[0], docsDe = (lado: 'debit' | 'credit') => x.lineas.filter(q => q[lado] > 0).map(q => `${q.documentRef || 'sin documento'} (N° ${q.voucherNumber}, ${fechaCL(q.voucherDate)})`).join(' + ');
            return <label key={k} className="flex items-start gap-2 py-1.5 border-t border-slate-100">
              <input type="checkbox" checked={propSel.includes(k)} onChange={e => setPropSel(p => (e.target.checked ? [...p, k] : p.filter(z => z !== k)))} />
              <span className="flex-1"><b>{nombreDe(normRut(l.auxiliaryRut), l.auxiliaryName || '')}</b> · {l.accountName}<br /><span className="text-slate-600">Cargo {docsDe('debit')} con abono {docsDe('credit')} · {x.p.regla}</span></span>
              <span className="tabular-nums font-semibold">{pesos(x.p.totalAmount)}</span>
            </label>; })}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs" data-auxiliar>
          <thead className="text-slate-500 border-b border-slate-300"><tr>
            <th className="w-8" /><th className="text-left font-semibold p-2">{orden === 'CUENTA' ? 'Cuenta, auxiliar y documento' : 'Auxiliar, cuenta y documento'}</th>
            {conMovs && <><th className="text-left font-semibold p-2">Fecha</th><th className="text-left font-semibold p-2">Comprob.</th><th className="text-left font-semibold p-2">Glosa</th></>}
            {muestraVence && <th className="text-left font-semibold p-2">Vence</th>}
            {conMovs && <><th className="text-right font-semibold p-2">Cargo</th><th className="text-right font-semibold p-2">Abono</th></>}
            <th className="text-left font-semibold p-2" title="D clientes, A proveedores, H honorarios: compensado automáticamente. C: el resto o hecho a mano. Más tenue: en otro mes. Con fecha: se compensó después de la fecha consultada.">Comp.</th>
            <th className="text-right font-semibold p-2 pr-3">Saldo</th></tr></thead>
          <tbody>
            {grupos.map(g => { const c1 = !!cerrados[g.clave]; return (
              <React.Fragment key={g.clave}>
                <tr className="border-t border-slate-300 bg-slate-50 font-bold" data-grupo={g.clave}>
                  <td /><td colSpan={cols - 2} className="py-2"><button type="button" aria-expanded={!c1} className="inline-flex items-center gap-1 text-left" onClick={() => setCerrados(p => ({ ...p, [g.clave]: !c1 }))}>{c1 ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}<span className="font-mono font-normal text-slate-500">{g.detalle}</span>{g.titulo}</button></td>
                  <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">{saldoGrupo(g)}</td>
                </tr>
                {!c1 && g.hijos.map(h => {
                  const k = `${g.clave}|${h.clave}`, detalla = !!cuentaDe.get(h.documentos[0].cuentaId)?.requiereDocumento;
                  const cerrado = cerrados[k] ?? (!detalla && !conMovs);
                  return <React.Fragment key={k}>
                    {(h.clave || orden === 'CUENTA') && <tr className="border-t border-slate-100" data-hijo={h.titulo}>
                      <td /><td colSpan={cols - 2} className="py-1.5 pl-4"><button type="button" aria-expanded={!cerrado} className="inline-flex items-center gap-1 text-left font-semibold" onClick={() => setCerrados(p => ({ ...p, [k]: !cerrado }))}>{cerrado ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}{h.titulo}<span className="font-mono font-normal text-slate-500 ml-1">{h.detalle}</span></button></td>
                      <td className="py-1.5 px-3 text-right tabular-nums font-semibold whitespace-nowrap">{saldoGrupo(h)}</td>
                    </tr>}
                    {!cerrado && h.documentos.map(filaDocumento)}
                  </React.Fragment>;
                })}
              </React.Fragment>); })}
            {!grupos.length && <tr><td colSpan={cols} className="p-6 text-center text-slate-500">{calces === null ? 'Leyendo compensaciones…' : !cuentas.length ? `Ninguna cuenta del plan que exija RUT o documento está en ${nombreClase}. Revísalo en "Cuentas de cada vista".` : 'No hay documentos con estos filtros.'}</td></tr>}
          </tbody>
          {grupos.length > 0 && <tfoot><tr className="border-t-2 border-slate-900 font-bold" data-total><td /><td colSpan={cols - 2} className="p-2">Total: {enPlural(visibles.length, 'documento', 'documentos')}{totalVencido.length > 0 && <span className="font-normal text-red-700 ml-2">{enPlural(totalVencido.length, 'vencido', 'vencidos')}</span>}</td><td className="p-2 px-3 text-right tabular-nums whitespace-nowrap">{saldoGrupo(total)}</td></tr></tfoot>}
        </table>
      </div>

      {seleccion.length > 0 && (
        <div className="sticky bottom-2 z-20 bg-slate-900 text-white rounded-xl p-3 flex flex-wrap items-center gap-3 text-xs" data-barra>
          <span>{enPlural(seleccion.length, 'marcado', 'marcados')}</span><span>Cargos <b>{pesos(plan.cargos)}</b></span><span>Abonos <b>{pesos(plan.abonos)}</b></span><span>Diferencia <b>{pesos(Math.abs(plan.cargos - plan.abonos))}</b></span>
          {plan.modo === 'COMPROBANTE' && <label className="flex items-center gap-1.5">Fecha del comprobante <input type="date" value={fechaComp} onChange={e => setFechaComp(e.target.value)} className="rounded px-1.5 py-1 bg-white text-slate-900" /></label>}
          <span className="flex-1 text-slate-300">{plan.modo === 'NADA' ? 'Marca al menos un cargo y un abono.' : plan.modo === 'DIFERENCIA' ? 'RUT o cuentas distintas que no cuadran: la diferencia se registra en Compensar detalle.' : ''}</span>
          {plan.modo === 'DIFERENCIA' && onCompensarDetalle && <button type="button" className={boton} onClick={() => onCompensarDetalle(clase)}>Compensar detalle</button>}
          {plan.modo !== 'NADA' && plan.modo !== 'DIFERENCIA' && <button type="button" disabled={trabajando} onClick={compensarSeleccion} className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold disabled:opacity-50">{trabajando ? 'Grabando…' : plan.modo === 'PARCIAL' ? `Compensar ${pesos(plan.monto)}` : 'Compensar'}</button>}
          <button type="button" aria-label="Quitar marcas" onClick={() => setMarcados([])}><X className="w-4 h-4" /></button>
        </div>
      )}

      <p className="text-xs text-slate-500">
        {onCompensarDetalle && <button type="button" className="underline mr-4" onClick={() => onCompensarDetalle(clase)}>Compensar detalle (pantalla anterior)</button>}
        <button type="button" className="underline" onClick={() => setAnterior(true)}>Auxiliares (pantalla anterior)</button>
      </p>

      {verClases && (
        <div className="fixed inset-0 z-[300] bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setVerClases(false)}>
          <div role="dialog" aria-label="Cuentas de cada vista" className="bg-white rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-200 flex justify-between gap-3"><div><h3 className="font-bold">Cuentas de cada vista</h3><p className="text-xs text-slate-600 mt-1">Aparecen las cuentas que en el plan exigen RUT o documento. En automático, el sistema la ubica por su nombre.</p></div><button type="button" aria-label="Cerrar" onClick={() => setVerClases(false)}><X className="w-4 h-4" /></button></div>
            <div className="overflow-y-auto p-4"><table className="w-full text-xs"><tbody>{auxiliares.map(a => (
              <tr key={a.id} className="border-b border-slate-100"><td className="py-1.5 pr-2"><span className="font-mono text-slate-500">{a.code}</span> {a.name}</td><td className="py-1.5 text-right">
                <select aria-label={`Vista de ${a.code}`} disabled={soloLectura} value={a.auxiliaryClass || ''} onChange={e => guardarClase(a, e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1 bg-white">
                  <option value="">Automático: {CLASES_AUXILIAR.find(c => c.id === claseAuxiliar({ ...a, auxiliaryClass: undefined }))!.nombre}</option>
                  {CLASES_AUXILIAR.filter(c => c.id !== 'OTROS').map(c => <option key={c.id} value={CLASE_CUENTA[c.id]}>{c.nombre}</option>)}
                  <option value="DEUDOR_VARIO">Otros (deudor)</option><option value="ACREEDOR_VARIO">Otros (acreedor)</option>
                </select></td></tr>))}</tbody></table></div>
          </div>
        </div>
      )}
    </div>
  );
}
