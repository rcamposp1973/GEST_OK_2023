import React, { useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, setDoc, addDoc } from 'firebase/firestore';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ShieldCheck, Play, Download, ChevronDown, ChevronRight, Check, X, Users } from 'lucide-react';
import { db } from '../../lib/firebase';
import type { Company } from '../../types';
import { EQUIPO, HABILIDADES, habilidadesDe } from '../../agentes/equipo';
import { idAgente, type Cifra, type EstadoHallazgo, type IdAgente } from '../../agentes/nucleo/tipos';
import { aplicarVeredictos, claveDescarte, firmaHallazgo, idDescarte, idVeredicto, precisionPorHabilidad, type HallazgoRevisado, type Veredicto } from '../../agentes/nucleo/aprendizaje';
import type { Descarte, Evidencia } from '../../agentes/nucleo/tipos';
import { loadJuniorGlossRules } from '../../utils/juniorGlossEngine';
import { razonadorDeterminista, resumirVerificado } from '../../agentes/nucleo/razonador';
import { conteo, ejecutarRevisor, semaforo, type ResultadoRevision, type Semaforo } from '../../agentes/revisor/revisor';
import { nombreMes } from '../../agentes/revisor/controles';
import { formatearRut } from '../../utils/rutFormato';
import PreguntarAgentes from './PreguntarAgentes';

// EQUIPO DE AGENTES · Pantalla del equipo. Cada agente activo tiene su panel con el mismo motor y la misma verificación.
// Guardián: corre controles fijos, entrega un informe con semáforo y devuelve cada observación
// a quien preparó ese trabajo. No corrige, no aprueba y no oculta nada.

interface Props {
  studyId: string;
  company: Company;
  vouchers: any[];
  accounts: any[];
  rcvDocuments: any[];
  payrollSlips: any[];
  rcvParams: Record<string, any> | null;
  auxiliaries?: any[];
  employees?: any[];
  puedeRevisar: boolean;
  usuario: string;
  onAbrirModulo: (m: string) => void;
}

const hoySantiago = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mesAnterior = (hoy: string) => { const y = +hoy.slice(0, 4), m = +hoy.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const valorCifra = (c: Cifra) => c.cantidad ? Math.round(c.valor).toLocaleString('es-CL') : (c.valor < 0 ? '-$' : '$') + Math.abs(Math.round(c.valor)).toLocaleString('es-CL');
const fechaHora = (iso: string, conHora = true) => { try { return new Date(iso).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', ...(conHora ? { hour: '2-digit', minute: '2-digit' } : {}) }); } catch { return iso; } };
const PANEL: Partial<Record<Seleccion, { boton: string; corriendo: string; desc: string; pdf: string; archivo: string }>> = {
  guardian: { boton: 'Revisar el mes', corriendo: 'Revisando…', pdf: 'INFORME DE REVISIÓN', archivo: 'Guardian', desc: 'Revisa el mes con controles fijos. Solo lee: no cambia ningún dato. Lo que falte lo informa como "sin datos" en vez de suponer.' },
  todos: { boton: 'Revisar todo el mes', corriendo: 'Revisando…', pdf: 'EQUIPO DE AGENTES: INFORME DEL MES', archivo: 'Equipo', desc: 'Corre los agentes activos de una vez y entrega un solo informe, agrupado por quien debe resolver cada punto.' },
  recolector: { boton: 'Revisar documentos', corriendo: 'Revisando…', pdf: 'RECOLECTOR: DOCUMENTOS DEL MES', archivo: 'Recolector', desc: 'Revisa que los documentos del mes estén completos: XML contra RCV y duplicados. Solo lee: no cambia ningún dato.' },
  registrador: { boton: 'Preparar el mes', corriendo: 'Preparando…', pdf: 'REGISTRADOR: PENDIENTES Y PROPUESTAS', archivo: 'Registrador', desc: 'Prepara el registro del mes: cuenta propuesta para las compras pendientes, duplicados, comprobantes en otro mes y cruce XML contra RCV. Propone; contabilizar lo hace una persona desde el RCV.' },
  fiscal: { boton: 'Preparar el mes', corriendo: 'Preparando…', pdf: 'FISCAL: PENDIENTES', archivo: 'Fiscal', desc: 'Ordena lo tributario del mes: estado y vencimiento del F29, cuadratura del año para las DJ 1887 y 1879, y depreciación al cierre. Nunca presenta al SII ni a Previred.' },
  cuadrador: { boton: 'Preparar el mes', corriendo: 'Preparando…', pdf: 'CUADRADOR: PENDIENTES Y PROPUESTAS', archivo: 'Cuadrador', desc: 'Prepara el trabajo de tesorería: movimientos de cartola sin explicar, saldos de clientes y proveedores, y calces sugeridos. Propone; los calces y conciliaciones los confirma una persona en su módulo.' },
};
type Seleccion = IdAgente | 'todos';
const NOMBRE_AGENTE: Record<Seleccion, string> = { recolector: 'Recolector', registrador: 'Registrador', cuadrador: 'Cuadrador', fiscal: 'Fiscal', guardian: 'Guardián', enlace: 'Enlace', todos: 'Todo el equipo' };

const ESTILO_ESTADO: Record<EstadoHallazgo, { txt: string; cls: string }> = {
  OK: { txt: 'Bien', cls: 'bg-emerald-100 text-emerald-800' },
  OBSERVACION: { txt: 'Observación', cls: 'bg-amber-100 text-amber-900' },
  DIFERENCIA: { txt: 'Diferencia', cls: 'bg-rose-100 text-rose-800' },
  SIN_DATOS: { txt: 'Sin datos', cls: 'bg-slate-200 text-slate-700' },
};
const ESTILO_SEMAFORO: Record<Semaforo, { txt: string; cls: string }> = {
  VERDE: { txt: 'Todo en verde', cls: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
  AMARILLO: { txt: 'Hay observaciones para mirar', cls: 'bg-amber-50 border-amber-200 text-amber-900' },
  ROJO: { txt: 'Hay diferencias que corregir antes de aprobar', cls: 'bg-rose-50 border-rose-200 text-rose-900' },
};

function periodosDisponibles(hoy: string): string[] {
  const out: string[] = [];
  let y = +hoy.slice(0, 4), m = +hoy.slice(5, 7);
  for (let i = 0; i < 24; i++) { out.push(`${y}-${String(m).padStart(2, '0')}`); m--; if (!m) { m = 12; y--; } }
  return out;
}

export function pdfRevision(r: ResultadoRevision, hs: HallazgoRevisado[], resumen: string, empresa: { name?: string; rut?: string }, titulo = 'INFORME DE REVISIÓN', agenteNombre = 'Guardián'): jsPDF {
  const d = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
  d.setFont('helvetica', 'bold'); d.setFontSize(10); d.text((empresa.name || '').toUpperCase(), 18, 16);
  d.setFont('helvetica', 'normal'); d.setFontSize(8.5); d.text(`RUT ${formatearRut(empresa.rut || '')}`, 18, 20.5);
  d.setFont('helvetica', 'bold'); d.setFontSize(12); d.text(titulo, W / 2, 32, { align: 'center' });
  d.setFont('helvetica', 'normal'); d.setFontSize(9); d.text(`Período ${nombreMes(r.periodo)}`, W / 2, 37, { align: 'center' });
  const lineas = d.splitTextToSize(resumen, W - 36);
  d.text(lineas, 18, 45);
  // Filas: cada hallazgo, y una fila "No aplica este mes" por cada tarea que no tuvo nada que revisar (no se omite ninguna).
  const filas: (HallazgoRevisado | { noAplica: string; descripcion: string })[] = [];
  r.controles.forEach(c => {
    const propios = hs.filter(h => h.habilidadId === c.habilidad.id);
    if (propios.length) filas.push(...propios); else filas.push({ noAplica: c.habilidad.nombre, descripcion: c.habilidad.descripcion });
  });
  autoTable(d, {
    startY: 47 + lineas.length * 4,
    head: [['Estado', 'Control', 'Cifras', 'Devuelto a']],
    body: filas.map(h => 'noAplica' in h ? ['No aplica', `${h.noAplica}\n${h.descripcion}`, '', ''] : [
      ESTILO_ESTADO[h.estado].txt + (h.veredicto ? `\n(${h.veredicto.veredicto === 'CORRECTO' ? 'confirmada' : 'no corresponde'})` : ''),
      `${h.titulo}\n${h.detalle}${h.evidencia.length ? '\n' + h.evidencia.slice(0, 12).map(e => '• ' + e.ref).join('\n') + (h.evidencia.length > 12 ? `\n… y ${h.evidencia.length - 12} más (ver en pantalla)` : '') : ''}`,
      h.cifras.map(c => `${c.etiqueta}: ${valorCifra(c)}`).join('\n'),
      h.devolverA ? NOMBRE_AGENTE[h.devolverA] : '',
    ]),
    theme: 'grid', margin: { left: 18, right: 18, bottom: 18 },
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 1.6, valign: 'top' },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    columnStyles: { 0: { cellWidth: 22, fontStyle: 'bold' }, 2: { cellWidth: 52 }, 3: { cellWidth: 24 } },
    didParseCell: x => {
      if (x.section !== 'body' || x.column.index !== 0) return;
      const f = filas[x.row.index];
      const e = f && !('noAplica' in f) ? f.estado : undefined;
      if (!e) x.cell.styles.textColor = [100, 116, 139];
      if (e === 'DIFERENCIA') x.cell.styles.textColor = [190, 18, 60];
      else if (e === 'OBSERVACION') x.cell.styles.textColor = [180, 83, 9];
      else if (e === 'OK') x.cell.styles.textColor = [4, 120, 87];
    },
  });
  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) { d.setPage(i); d.setFontSize(7); d.setTextColor(150); d.text(`Página ${i} de ${n} · ${agenteNombre} de Gest_OK · Las cifras salen de los datos de la empresa; el contador aprueba.`, W / 2, H - 8, { align: 'center' }); }
  return d;
}

export default function EquipoAgentesView(p: Props) {
  const hoy = useMemo(hoySantiago, []);
  const periodos = useMemo(() => periodosDisponibles(hoy), [hoy]);
  const [periodo, setPeriodo] = useState(() => mesAnterior(hoy));
  // Vencimientos y cuentas por pagar: hasta qué fecha (por defecto, una semana desde hoy)
  const [fechaVenc, setFechaVenc] = useState(() => { const d = new Date(hoy + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 7); return d.toISOString().slice(0, 10); });
  const [corriendo, setCorriendo] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<ResultadoRevision | null>(null);
  const [resumen, setResumen] = useState('');
  const [veredictos, setVeredictos] = useState<Veredicto[]>([]);
  const [bitacora, setBitacora] = useState<any[]>([]);
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [motivo, setMotivo] = useState<Record<string, string>>({});
  const [descartes, setDescartes] = useState<Descarte[]>([]);
  const [descartando, setDescartando] = useState<{ h: string; clave: string; texto: string; estudio?: boolean } | null>(null);
  // Alcance del "No corresponde" de una observación: solo esta empresa o todas las del estudio
  const [alcanceEstudio, setAlcanceEstudio] = useState<Record<string, boolean>>({});
  const [verTodas, setVerTodas] = useState<Record<string, boolean>>({});
  const [verEquipo, setVerEquipo] = useState(false);
  const [agenteSel, setAgenteSel] = useState<Seleccion>('guardian');
  const habilidadesSel = agenteSel === 'todos' ? HABILIDADES : habilidadesDe(agenteSel);
  const panel = PANEL[agenteSel] || PANEL.guardian!;

  const base = useMemo(() => p.studyId ? ['studies', p.studyId, 'companies', p.company.id] as const : null, [p.studyId, p.company.id]);

  // Aprendizaje: lo de esta empresa + lo que el contador decidió aplicar a todas las empresas del estudio.
  // Si la misma observación tiene ambos, manda lo de la empresa.
  const baseEstudio = useMemo(() => p.studyId ? ['studies', p.studyId, 'agentesAprendizajeEstudio'] as const : null, [p.studyId]);
  async function leerAprendizaje(): Promise<{ vs: Veredicto[]; ds: Descarte[] }> {
    if (!base) return { vs: [], ds: [] };
    const [emp, est] = await Promise.all([
      getDocs(collection(db, ...base, 'agentesAprendizaje')),
      baseEstudio ? getDocs(collection(db, ...baseEstudio)).catch(() => null) : Promise.resolve(null),
    ]);
    const deEmpresa = emp.docs.map(x => ({ ...(x.data() as any), alcance: 'EMPRESA' }));
    const deEstudio = est ? est.docs.map(x => ({ ...(x.data() as any), alcance: 'ESTUDIO' })) : [];
    const llave = (x: any) => x.tipo === 'DESCARTE' ? `D|${x.habilidadId}|${x.clave}` : `V|${x.clave}`;
    const mapa = new Map<string, any>();
    deEstudio.forEach(x => mapa.set(llave(x), x));
    deEmpresa.forEach(x => mapa.set(llave(x), x));
    const todos = [...mapa.values()];
    return { vs: todos.filter(x => x.tipo !== 'DESCARTE') as Veredicto[], ds: todos.filter(x => x.tipo === 'DESCARTE') as Descarte[] };
  }

  useEffect(() => {
    if (!base) return;
    let vivo = true;
    Promise.all([
      leerAprendizaje(),
      getDocs(query(collection(db, ...base, 'agentesBitacora'), orderBy('en', 'desc'), limit(12))),
    ]).then(([a, b]) => {
      if (!vivo) return;
      setVeredictos(a.vs); setDescartes(a.ds);
      setBitacora(b.docs.map(x => x.data()));
    }).catch(() => {});
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, baseEstudio]);

  const hallazgos: HallazgoRevisado[] = useMemo(
    () => resultado ? aplicarVeredictos(resultado.controles.flatMap(c => c.hallazgos), veredictos) : [],
    [resultado, veredictos]);
  const sem = resultado ? semaforo(hallazgos) : null;
  const cnt = resultado ? conteo(hallazgos) : null;
  const precision = useMemo(() => precisionPorHabilidad(veredictos), [veredictos]);

  async function revisar() {
    if (!base) { setError('No hay estudio seleccionado.'); return; }
    setCorriendo(true); setError('');
    try {
      const [f29, pareos, cierres, ver, bancos, idx, activos, res19] = await Promise.all([
        getDocs(collection(db, ...base, 'f29Declarations')),
        getDocs(collection(db, ...base, 'accountMatches')),
        getDocs(collection(db, ...base, 'analisisMensual')),
        leerAprendizaje(),
        getDocs(collection(db, ...base, 'bankReconciliations')),
        getDoc(doc(db, ...base, 'indices', 'dteXml')).catch(() => null),
        getDocs(collection(db, ...base, 'fixedAssets')).catch(() => null),
        getDocs(collection(db, ...base, 'res19')).catch(() => null),
      ]);
      const res19PorAnio: Record<number, Record<string, boolean | null>> = {};
      res19?.docs.forEach(d => { const a = Number((d.data() as any).anioComercial) || Number(d.id.replace('AT', '')) - 1; res19PorAnio[a] = (d.data() as any).respuestas || {}; });
      const { vs, ds } = ver;
      setVeredictos(vs); setDescartes(ds);
      const reglas = agenteSel === 'cuadrador' || agenteSel === 'todos' ? await loadJuniorGlossRules(p.studyId, p.company.id).catch(() => []) : [];
      const r = ejecutarRevisor({
        periodo, hoy,
        vouchers: p.vouchers, accounts: p.accounts, rcv: p.rcvDocuments, liquidaciones: p.payrollSlips,
        f29: f29.docs.map(x => x.data()),
        parametrosRcv: p.rcvParams, parametrosF29: (p.company as any).f29AccountParams || null,
        pareos: pareos.docs.map(x => ({ ...(x.data() as any), id: x.id })).filter(m => m.status !== 'DESCALZADO'),
        cierresAnalisis: cierres.docs.map(x => ({ ...(x.data() as any), id: x.id })),
        conciliaciones: bancos.docs.map(x => ({ ...(x.data() as any), id: x.id })),
        empresaRut: p.company.rut,
        activosFijos: activos ? activos.docs.map(x => x.data()) : undefined,
        xmlIndice: idx && idx.exists() ? ((idx.data() as any).ids || null) : null,
        reglasGlosa: reglas, auxiliares: p.auxiliaries || [],
        regimenTributario: (p.company as any).regimenTributario, res19PorAnio,
        columnasPropias: (p.company as any).customAccountColumns || [],
        trabajadores: p.employees,
        fechaVencimientos: fechaVenc,
        descartados: new Map(ds.map(d => [claveDescarte(d.habilidadId, d.clave), d])),
      }, habilidadesSel);
      const hs = aplicarVeredictos(r.controles.flatMap(c => c.hallazgos), vs);
      const res = await resumirVerificado(razonadorDeterminista, hs, agenteSel === 'guardian' ? `Revisión de ${nombreMes(periodo)}` : `${NOMBRE_AGENTE[agenteSel]}, ${nombreMes(periodo)}`);
      setResultado(r); setResumen(res.texto);
      setAbiertos(Object.fromEntries(r.controles.map(c => [c.habilidad.id, c.hallazgos.some(h => h.estado !== 'OK')])));
      if (p.puedeRevisar) {
        const registro = {
          agente: agenteSel, periodo, en: new Date().toISOString(), por: p.usuario, razonador: res.razonador,
          semaforo: semaforo(hs), conteo: conteo(hs),
          controles: r.controles.map(c => ({ id: c.habilidad.id, version: c.habilidad.version, estados: c.hallazgos.map(h => h.estado) })),
        };
        addDoc(collection(db, ...base, 'agentesBitacora'), registro).then(() => setBitacora(b => [registro, ...b].slice(0, 12))).catch(() => {});
      }
    } catch (e: any) {
      setError(`No se pudo completar la revisión: ${e?.message || e}`);
    } finally { setCorriendo(false); }
  }

  async function marcar(h: HallazgoRevisado, tipo: Veredicto['veredicto']) {
    if (!base) return;
    const m = (motivo[h.clave] || '').trim();
    if (tipo === 'NO_CORRESPONDE' && m.length < 5) { setError('Para marcar "No corresponde" escribe el motivo (lo verá quien revise después).'); return; }
    const estudio = tipo === 'NO_CORRESPONDE' && !!alcanceEstudio[h.clave] && !!baseEstudio;
    const v: Veredicto = { clave: h.clave, habilidadId: h.habilidadId, habilidadVersion: h.habilidadVersion, firma: firmaHallazgo(h), veredicto: tipo, motivo: m, periodo, por: p.usuario, en: new Date().toISOString() };
    const guardado: any = estudio ? { ...v, alcance: 'ESTUDIO', empresaOrigen: p.company.name || p.company.id } : v;
    try {
      if (estudio) {
        await setDoc(doc(db, ...baseEstudio!, idVeredicto(h.clave)), guardado);
        // Lo de la empresa manda sobre lo del estudio: se quita un veredicto anterior solo de esta empresa
        await deleteDoc(doc(db, ...base, 'agentesAprendizaje', idVeredicto(h.clave))).catch(() => {});
      } else {
        await setDoc(doc(db, ...base, 'agentesAprendizaje', idVeredicto(h.clave)), v);
      }
      setVeredictos(prev => [...prev.filter(x => x.clave !== v.clave), guardado]);
      setError('');
    } catch (e: any) { setError(/permission/i.test(String(e?.message)) && estudio ? 'No se pudo guardar para todo el estudio: faltan publicar las reglas de seguridad nuevas (Panel Súper Admin › Datos › Publicar reglas en Producción). Mientras tanto, guárdalo solo para esta empresa.' : `No se pudo guardar: ${e?.message || e}`); }
  }

  /** Descartar un elemento: el agente lo aprende y no lo vuelve a contar (en ningún mes). */
  async function descartar(h: HallazgoRevisado, e: Evidencia, texto: string) {
    if (!base || !e.clave) return;
    if (texto.trim().length < 5) { setError('Escribe el motivo (al menos 5 letras): queda registrado y lo ve quien revise después.'); return; }
    const estudio = !!descartando?.estudio && !!baseEstudio;
    const d: Descarte & { tipo: 'DESCARTE'; alcance?: string; empresaOrigen?: string } = { tipo: 'DESCARTE', habilidadId: h.habilidadId, clave: e.clave, motivo: texto.trim(), por: p.usuario, en: new Date().toISOString(), ref: e.ref,
      ...(estudio ? { alcance: 'ESTUDIO', empresaOrigen: p.company.name || p.company.id } : {}) };
    try {
      if (estudio) {
        await setDoc(doc(db, ...baseEstudio!, idDescarte(h.habilidadId, e.clave)), d);
        await deleteDoc(doc(db, ...base, 'agentesAprendizaje', idDescarte(h.habilidadId, e.clave))).catch(() => {});
      } else {
        await setDoc(doc(db, ...base, 'agentesAprendizaje', idDescarte(h.habilidadId, e.clave)), d);
      }
      setDescartes(prev => [...prev.filter(x => !(x.habilidadId === d.habilidadId && x.clave === d.clave)), d]);
      setDescartando(null); setError('');
      await revisar();
    } catch (err: any) { setError(/permission/i.test(String(err?.message)) && estudio ? 'No se pudo guardar para todo el estudio: faltan publicar las reglas de seguridad nuevas (Panel Súper Admin › Datos › Publicar reglas en Producción). Mientras tanto, guárdalo solo para esta empresa.' : `No se pudo guardar: ${err?.message || err}`); }
  }
  async function reconsiderar(d: Descarte) {
    if (!base) return;
    try {
      if ((d as any).alcance === 'ESTUDIO' && baseEstudio) {
        if (!window.confirm('Este descarte aplica a TODAS las empresas del estudio. Si lo quitas, el agente lo vuelve a considerar en todas. ¿Continuar?')) return;
        await deleteDoc(doc(db, ...baseEstudio, idDescarte(d.habilidadId, d.clave)));
      } else {
        await deleteDoc(doc(db, ...base, 'agentesAprendizaje', idDescarte(d.habilidadId, d.clave)));
      }
      const a = await leerAprendizaje();
      setDescartes(a.ds); setVeredictos(a.vs);
    } catch (err: any) { setError(`No se pudo quitar: ${err?.message || err}`); }
  }

  // (después de todos los hooks) Los agentes trabajan para el equipo contable; el cliente ve los informes en la Vitrina.
  if (!p.puedeRevisar) return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs text-slate-600">
      El equipo de agentes lo usa el equipo contable. Los informes habilitados para ti están en la Vitrina.
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2"><Users className="w-4 h-4" /> Equipo de agentes</h3>
            <p className="text-xs text-slate-600 max-w-3xl">Seis agentes, cada uno con un resultado que entregar. Preparan y revisan; el contador aprueba. Ninguno contabiliza, declara, emite ni paga. Cada cifra sale de los datos de la empresa y lleva su respaldo.</p>
          </div>
          <button type="button" onClick={() => setVerEquipo(v => !v)} className="text-xs font-bold text-slate-700 flex items-center gap-1">
            {verEquipo ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />} {verEquipo ? 'Ocultar cargos' : 'Ver cargos'}
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {EQUIPO.map(a => (
            <div key={a.id}
              role={a.estado === 'ACTIVO' ? 'button' : undefined}
              tabIndex={a.estado === 'ACTIVO' ? 0 : undefined}
              onClick={() => { if (a.estado === 'ACTIVO' && a.id !== agenteSel) { setAgenteSel(a.id); setResultado(null); setResumen(''); setError(''); } }}
              onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && a.estado === 'ACTIVO' && a.id !== agenteSel) { e.preventDefault(); setAgenteSel(a.id); setResultado(null); setResumen(''); setError(''); } }}
              className={`border rounded-xl p-3 ${a.estado === 'ACTIVO' ? 'cursor-pointer border-indigo-300 bg-indigo-50/50' : 'border-slate-200 bg-slate-50'} ${a.id === agenteSel ? 'ring-2 ring-indigo-500' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <span className="text-sm font-bold text-slate-900">{a.nombre}</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${a.estado === 'ACTIVO' ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'}`}>{a.estado === 'ACTIVO' ? 'Activo' : 'En preparación'}</span>
              </div>
              <p className="text-[11px] text-slate-600">{a.cargo} · {habilidadesDe(a.id).length} tarea(s)</p>
              {verEquipo && (
                <div className="mt-2 space-y-1.5 text-[11px]">
                  <ul className="list-disc pl-4 text-slate-700">{a.responsabilidades.map(r => <li key={r}>{r}</li>)}</ul>
                  <p className="font-semibold text-rose-800">Nunca:</p>
                  <ul className="list-disc pl-4 text-rose-800">{a.nuncaHace.map(r => <li key={r}>{r}</li>)}</ul>
                </div>
              )}
            </div>
          ))}
        </div>
        <button type="button" onClick={() => { if (agenteSel !== 'todos') { setAgenteSel('todos'); setResultado(null); setResumen(''); setError(''); } }}
          className={`w-full text-left border rounded-xl px-3 py-2 text-xs font-bold ${agenteSel === 'todos' ? 'ring-2 ring-indigo-500 border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
          Todo el equipo: correr los agentes juntos y ver un solo informe
        </button>
      </div>

      {p.studyId && <PreguntarAgentes studyId={p.studyId} usuario={p.usuario} onAbrirModulo={p.onAbrirModulo} onElegirAgente={id => { if (id !== agenteSel) { setAgenteSel(id); setResultado(null); setResumen(''); setError(''); } }} />}

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-indigo-600" /> {NOMBRE_AGENTE[agenteSel]}</h3>
            <p className="text-xs text-slate-600 max-w-3xl">{panel.desc} {habilidadesSel.length} tarea(s).</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={periodo} onChange={e => setPeriodo(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm">
              {periodos.map(x => <option key={x} value={x}>{nombreMes(x)}</option>)}
            </select>
            {(agenteSel === 'cuadrador' || agenteSel === 'todos') && (
              <label className="flex items-center gap-1 text-xs text-slate-700" title="Para Vencimientos y cuentas por pagar">
                Vencimientos hasta
                <input type="date" value={fechaVenc} min={hoy} onChange={e => setFechaVenc(e.target.value || fechaVenc)} className="border border-slate-300 rounded-lg px-2 py-1 text-sm" />
              </label>
            )}
            <button type="button" disabled={corriendo} onClick={revisar} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50">
              <Play className="w-3.5 h-3.5" /> {corriendo ? panel.corriendo : panel.boton}
            </button>
            {resultado && (
              <button type="button" onClick={() => {
                const rut = (p.company.rut || '').replace(/[^0-9kK]/g, '');
                pdfRevision(resultado, hallazgos, resumen, { name: p.company.name, rut: p.company.rut }, panel.pdf, NOMBRE_AGENTE[agenteSel]).save(`${panel.archivo}_${rut}_${resultado.periodo}.pdf`);
              }} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> Descargar informe
              </button>
            )}
          </div>
        </div>

        {error && <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}

        {resultado && sem && cnt && (
          <>
            <div className={`border rounded-xl px-3 py-2 ${ESTILO_SEMAFORO[sem].cls}`}>
              <p className="text-sm font-bold">{ESTILO_SEMAFORO[sem].txt} · {nombreMes(resultado.periodo)}</p>
              <p className="text-xs">{resumen}</p>
              <p className="text-[11px] mt-1 opacity-80">{cnt.DIFERENCIA} diferencia(s) · {cnt.OBSERVACION} observación(es) · {cnt.SIN_DATOS} sin datos · {cnt.OK} bien</p>
            </div>
            <ul className="space-y-2">
              {resultado.controles.map(c => {
                const hs = hallazgos.filter(h => h.habilidadId === c.habilidad.id);
                const peor = hs.some(h => h.estado === 'DIFERENCIA') ? 'DIFERENCIA' : hs.some(h => h.estado === 'OBSERVACION') ? 'OBSERVACION' : hs.some(h => h.estado === 'SIN_DATOS') ? 'SIN_DATOS' : 'OK';
                const abierto = !!abiertos[c.habilidad.id];
                return (
                  <li key={c.habilidad.id} className="border border-slate-200 rounded-xl">
                    <button type="button" onClick={() => setAbiertos(a => ({ ...a, [c.habilidad.id]: !abierto }))} className="w-full flex items-center gap-2 px-3 py-2 text-left">
                      {abierto ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold text-slate-900">{agenteSel === 'todos' && <span className="text-[10px] font-bold text-indigo-700 mr-1.5">{NOMBRE_AGENTE[(HABILIDADES.find(x => x.id === c.habilidad.id)?.agente || 'guardian') as Seleccion]}</span>}{c.habilidad.nombre}</span>
                        <span className="block text-[11px] text-slate-500">{c.habilidad.descripcion}</span>
                      </span>
                      {hs.length ? <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${ESTILO_ESTADO[peor].cls}`}>{ESTILO_ESTADO[peor].txt}</span>
                        : <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-500">No aplica este mes</span>}
                    </button>
                    {abierto && hs.length > 0 && (
                      <div className="px-3 pb-3 space-y-2">
                        {hs.map(h => (
                          <div key={h.clave} className={`border rounded-lg p-2.5 text-xs ${h.veredicto?.veredicto === 'NO_CORRESPONDE' ? 'opacity-60 border-dashed' : 'border-slate-200'}`}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${ESTILO_ESTADO[h.estado].cls}`}>{ESTILO_ESTADO[h.estado].txt}</span>
                              <span className="font-semibold text-slate-900">{h.titulo}</span>
                              {h.devolverA && h.estado !== 'OK' && <span className="text-[10px] text-slate-500">Devuelto a {NOMBRE_AGENTE[h.devolverA]}</span>}
                            </div>
                            <p className="text-slate-700 mt-1">{h.detalle}</p>
                            {h.cifras.length > 0 && (
                              <table className="mt-1.5 text-[11px]"><tbody>
                                {h.cifras.map(x => <tr key={x.etiqueta}><td className="pr-3 text-slate-600">{x.etiqueta}</td><td className="pr-3 text-right font-mono tabular-nums">{valorCifra(x)}</td><td className="text-slate-400">{x.fuente}</td></tr>)}
                              </tbody></table>
                            )}
                            {h.evidencia.length > 0 && (
                              <ul className="mt-1.5 space-y-0.5">
                                {(verTodas[h.clave] ? h.evidencia : h.evidencia.slice(0, 12)).map(e => (
                                  <li key={e.clave || e.ref} className="text-[11px] text-slate-700">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="min-w-0">• {e.ref}</span>
                                      {e.modulo && <button type="button" onClick={() => p.onAbrirModulo(e.modulo!)} className="text-indigo-700 font-bold">Ir</button>}
                                      {p.puedeRevisar && e.clave && h.estado !== 'OK' && !(descartando && descartando.h === h.clave && descartando.clave === e.clave) && (
                                        <button type="button" onClick={() => setDescartando({ h: h.clave, clave: e.clave!, texto: '' })} className="text-slate-500 hover:text-rose-700 font-bold" title="Este elemento no corresponde: el agente no lo vuelve a contar">No corresponde</button>
                                      )}
                                    </div>
                                    {descartando && descartando.h === h.clave && descartando.clave === e.clave && (
                                      <div className="flex flex-wrap items-center gap-2 mt-1 ml-3">
                                        <input autoFocus value={descartando.texto} onChange={ev => setDescartando({ ...descartando, texto: ev.target.value })} placeholder="¿Por qué no corresponde? (ej.: anticipo pactado)" className="border border-slate-300 rounded px-2 py-1 text-[11px] flex-1 min-w-[12rem]" />
                                        <select value={descartando.estudio ? 'ESTUDIO' : 'EMPRESA'} onChange={ev => setDescartando({ ...descartando, estudio: ev.target.value === 'ESTUDIO' })} className="border border-slate-300 rounded px-1.5 py-1 text-[11px] bg-white" title="A quién aplica lo que le enseñas al agente">
                                          <option value="EMPRESA">Solo esta empresa</option>
                                          <option value="ESTUDIO">Todas las empresas del estudio</option>
                                        </select>
                                        <button type="button" onClick={() => descartar(h, e, descartando.texto)} className="px-2 py-1 rounded bg-slate-900 text-white font-bold">Guardar</button>
                                        <button type="button" onClick={() => setDescartando(null)} className="px-2 py-1 rounded border border-slate-300 font-bold">Cancelar</button>
                                      </div>
                                    )}
                                  </li>
                                ))}
                                {h.evidencia.length > 12 && (
                                  <li><button type="button" onClick={() => setVerTodas(v => ({ ...v, [h.clave]: !v[h.clave] }))} className="text-[11px] text-indigo-700 font-bold">{verTodas[h.clave] ? 'Ver menos' : `Ver los ${h.evidencia.length}`}</button></li>
                                )}
                              </ul>
                            )}
                            {h.veredicto && (
                              <p className="mt-1.5 text-[11px] text-slate-600">
                                {h.veredicto.veredicto === 'CORRECTO' ? 'Confirmada' : 'Marcada "no corresponde"'} por {h.veredicto.por} el {fechaHora(h.veredicto.en, false)}{h.veredicto.motivo ? `: ${h.veredicto.motivo}` : ''}{(h.veredicto as any).alcance === 'ESTUDIO' ? ` · Aplica a todas las empresas del estudio (enseñado en ${(h.veredicto as any).empresaOrigen || 'otra empresa'})` : ''}.
                              </p>
                            )}
                            {p.puedeRevisar && h.estado !== 'OK' && (
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <button type="button" onClick={() => marcar(h, 'CORRECTO')} className="px-2 py-1 rounded border border-emerald-300 text-emerald-800 font-bold flex items-center gap-1"><Check className="w-3 h-3" /> Observación correcta</button>
                                <input value={motivo[h.clave] || ''} onChange={e => setMotivo(m => ({ ...m, [h.clave]: e.target.value }))} placeholder="Motivo si no corresponde" className="border border-slate-300 rounded px-2 py-1 text-[11px] flex-1 min-w-[10rem]" />
                                <select value={alcanceEstudio[h.clave] ? 'ESTUDIO' : 'EMPRESA'} onChange={ev => setAlcanceEstudio(a => ({ ...a, [h.clave]: ev.target.value === 'ESTUDIO' }))} className="border border-slate-300 rounded px-1.5 py-1 text-[11px] bg-white" title="A quién aplica el No corresponde">
                                  <option value="EMPRESA">Solo esta empresa</option>
                                  <option value="ESTUDIO">Todas las empresas del estudio</option>
                                </select>
                                <button type="button" onClick={() => marcar(h, 'NO_CORRESPONDE')} className="px-2 py-1 rounded border border-slate-300 text-slate-700 font-bold flex items-center gap-1"><X className="w-3 h-3" /> No corresponde</button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <h4 className="text-xs font-bold text-slate-900">Lo que los agentes aprenden de ti</h4>
          <p className="text-[11px] text-slate-600 mb-2">Precisión de cada control según lo que marcaste. Sirve para mejorar los controles y decidir más adelante qué tareas pueden ganar autonomía.</p>
          {descartes.length > 0 && (
            <div className="mb-3">
              <p className="text-[11px] font-semibold text-slate-700 mb-1">Elementos que descartaste ({descartes.length}): el agente ya no los cuenta.</p>
              <ul className="space-y-1 max-h-60 overflow-y-auto text-[11px]">
                {[...descartes].sort((a, b) => b.en.localeCompare(a.en)).map(d => (
                  <li key={d.habilidadId + d.clave} className="border-t border-slate-100 pt-1 flex flex-wrap items-start gap-2">
                    <span className="flex-1 min-w-0"><b>{HABILIDADES.find(x => x.id === d.habilidadId)?.nombre || d.habilidadId}:</b> {d.ref || d.clave}<br /><span className="text-slate-500">"{d.motivo}" · {d.por} · {fechaHora(d.en, false)}{(d as any).alcance === 'ESTUDIO' ? ` · todas las empresas del estudio (enseñado en ${(d as any).empresaOrigen || 'otra empresa'})` : ' · solo esta empresa'}</span></span>
                    <button type="button" onClick={() => reconsiderar(d)} className="text-indigo-700 font-bold shrink-0">Volver a considerar</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {Object.keys(precision).length === 0 ? <p className="text-[11px] text-slate-500">Aún no marcas observaciones.</p> : (
            <table className="w-full text-[11px]"><thead><tr className="text-left text-slate-500"><th>Control</th><th className="text-right">Correctas</th><th className="text-right">No corresponde</th><th className="text-right">Precisión</th></tr></thead>
              <tbody>{Object.entries(precision).map(([id, x]) => (
                <tr key={id} className="border-t border-slate-100"><td>{HABILIDADES.find(h => h.id === id)?.nombre || id}</td><td className="text-right">{x.correctas}</td><td className="text-right">{x.noCorresponde}</td><td className="text-right font-bold">{x.precision === null ? '—' : `${x.precision}%`}</td></tr>
              ))}</tbody></table>
          )}
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <h4 className="text-xs font-bold text-slate-900">Bitácora</h4>
          <p className="text-[11px] text-slate-600 mb-2">Cada revisión queda registrada con quién la pidió y la versión de cada control.</p>
          {bitacora.length === 0 ? <p className="text-[11px] text-slate-500">Sin revisiones registradas.</p> : (
            <ul className="space-y-1 text-[11px]">
              {bitacora.map((b, i) => (
                <li key={i} className="flex flex-wrap gap-2 border-t border-slate-100 pt-1">
                  <span className="font-semibold">{(b.agente === 'todos' ? NOMBRE_AGENTE.todos : NOMBRE_AGENTE[idAgente(b.agente)] || 'Guardián')} · {nombreMes(b.periodo)}</span>
                  <span className={b.semaforo === 'ROJO' ? 'text-rose-700' : b.semaforo === 'AMARILLO' ? 'text-amber-700' : 'text-emerald-700'}>{ESTILO_SEMAFORO[b.semaforo as Semaforo]?.txt || b.semaforo}</span>
                  <span className="text-slate-500">{fechaHora(String(b.en || ''))} · {b.por}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
