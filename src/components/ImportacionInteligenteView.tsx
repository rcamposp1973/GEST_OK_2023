import React, { useEffect, useMemo, useRef, useState } from 'react';
import { InputNumeroEvento } from './ui/NumeroCL';
import * as XLSX from 'xlsx';
import { doc, updateDoc } from 'firebase/firestore';
import { Sparkles, Upload, CheckCircle2, AlertCircle, Download, Save, FileSpreadsheet, Users } from 'lucide-react';
import { db } from '../lib/firebase';
import type { Company, ChartOfAccount, Employee, PayrollSlip } from '../types';
import { liquidacionesDesdeLibro } from '../utils/liquidacionesTalana';
import {
  ReglasImportacion, REGLAS_VACIAS, Libro, leerLibroRemuneraciones, chequearLibro, revisarContraPlan,
  generarComprobante, datosComprobante, filasPlantilla, ENCABEZADOS_PLANTILLA, aprender, norm, prefijo,
  completarRequisitos, preguntasRequisitos, ReglaRequisitos, TIPO_SEGUN_CONCEPTO,
  seccionDe, seccionesDudosas, NOMBRE_SECCION, Seccion, explicarDescuadre, usarNombreEn, ayudaConcepto, CLAVE_LIQUIDO, aplicarAnalisisDelPlan,
} from '../utils/importacionInteligente';

interface Props {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  /** Maestros de la empresa: centros de costo e ítems de gasto (se elige de la lista, no se escribe) */
  centrosCosto?: { code: string; name: string }[];
  itemsGasto?: { code: string; name: string }[];
  employees?: Employee[];
  payrollSlips?: PayrollSlip[];
  onGuardarLiquidaciones?: (slips: PayrollSlip[]) => Promise<void>;
}

const fmt = (n: number) => Math.round(n).toLocaleString('es-CL');
const EFECTO_LADO: Record<string, 'Debe' | 'Haber'> = { haber: 'Debe', empleador: 'Haber', legal: 'Haber', impuesto: 'Haber', descTrabajador: 'Haber' };

/** Elegir de una lista y confirmar con OK: nada se aprende hasta presionar OK (un clic equivocado no se graba). */
function ElegirConOk({ opciones, sugerido = '', confirmado, onOk, vacio, permitirNinguno, ancho = 'w-64', soloNombre }: {
  opciones: { code: string; name: string }[]; sugerido?: string; confirmado?: string; onOk: (v: string) => void;
  vacio: string; permitirNinguno?: string; ancho?: string; soloNombre?: boolean;
}) {
  const [v, setV] = useState(sugerido && opciones.some(o => o.code === sugerido) ? sugerido : '');
  const [hecho, setHecho] = useState<string | undefined>(confirmado);
  const [editando, setEditando] = useState(confirmado === undefined);
  if (!opciones.length && !permitirNinguno) return <span className="text-xs text-red-700">{vacio}</span>;
  if (!editando && hecho !== undefined) {
    const o = opciones.find(x => x.code === hecho);
    return (
      <span className="text-xs">
        <b className="text-emerald-700">✓ {hecho ? (soloNombre && o ? o.name : `${hecho}${o ? ' · ' + o.name : ''}`) : permitirNinguno}</b>
        <button type="button" onClick={() => setEditando(true)} className="ml-2 text-sky-700 underline">Cambiar</button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <select value={v} onChange={e => setV(e.target.value)} className={`border border-slate-300 rounded-md px-2 py-1 text-xs bg-white ${ancho}`}>
        <option value="">— Elige —</option>
        {permitirNinguno && <option value="__ninguno__">{permitirNinguno}</option>}
        {opciones.map(o => <option key={o.code} value={o.code}>{soloNombre ? o.name : `${o.code} · ${o.name}`}</option>)}
      </select>
      <button type="button" disabled={!v} onClick={() => { const x = v === '__ninguno__' ? '' : v; onOk(x); setHecho(x); setEditando(false); }}
        className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-md px-2.5 py-1">OK</button>
    </span>
  );
}

const PROPOSITOS = [
  { id: 'remuneraciones', titulo: 'Libro de remuneraciones', desc: 'Planilla mensual (Talana u otro) → comprobante de sueldos', activo: true },
  { id: 'otro', titulo: 'Otro tipo de planilla', desc: 'Próximamente: facturas, liquidaciones, cartolas y más', activo: false },
];

export default function ImportacionInteligenteView({ studyId, company, accounts, centrosCosto = [], itemsGasto = [], employees = [], payrollSlips = [], onGuardarLiquidaciones }: Props) {
  const reglasGuardadas: ReglasImportacion = (company as any).importReglas || REGLAS_VACIAS;
  const [reglas, setReglas] = useState<ReglasImportacion>(reglasGuardadas);
  // Cada OK, cambio o "Preguntar de nuevo" queda guardado al instante para esta empresa (no depende de un botón al final)
  const reglasIniciales = useRef(reglas);
  const [autoGuardado, setAutoGuardado] = useState<'' | 'guardando' | 'ok' | 'error'>('');
  useEffect(() => {
    if (reglas === reglasIniciales.current) return;
    setAutoGuardado('guardando');
    const t = setTimeout(async () => {
      try {
        await updateDoc(doc(db, 'studies', studyId, 'companies', company.id), { importReglas: JSON.parse(JSON.stringify(reglas)) });
        reglasIniciales.current = reglas;
        setAutoGuardado('ok');
      } catch { setAutoGuardado('error'); }
    }, 400);
    return () => clearTimeout(t);
  }, [reglas, studyId, company.id]);
  const [proposito, setProposito] = useState<string>('');
  const [nombreArchivo, setNombreArchivo] = useState('');
  const [libro, setLibro] = useState<Libro | null>(null);
  const [error, setError] = useState('');
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [mes, setMes] = useState(new Date().getMonth() + 1);
  const [glosa, setGlosa] = useState('');
  const [numero, setNumero] = useState(1);
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState('');

  const cargarArchivo = async (f: File) => {
    setError(''); setMsg(''); setLibro(null);
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      let hallado: Libro | null = null; let ultimoError = '';
      for (const nombre of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[nombre], { header: 1, raw: true, defval: '' }) as any[][];
        const r = leerLibroRemuneraciones(rows);
        if (r.libro) { hallado = r.libro; break; }
        if (r.error) ultimoError = r.error;
      }
      if (!hallado) { setError(ultimoError || 'No encontré un libro de remuneraciones en este archivo.'); return; }
      setNombreArchivo(f.name);
      setLibro(hallado);
      setAnio(hallado.anio); setMes(hallado.mes);
      setGlosa(datosComprobante(hallado.anio, hallado.mes).glosa);
    } catch (e: any) {
      setError('No pude leer el archivo: ' + (e?.message || 'formato no reconocido'));
    }
  };

  const chequeos = useMemo(() => (libro ? chequearLibro(libro) : []), [libro]);
  // Liquidaciones por trabajador (para la DJ 1887, el impuesto único contra el F29 y los agentes)
  const liqs = useMemo(() => (libro ? liquidacionesDesdeLibro(libro, employees, company.rut || '', nombreArchivo) : null), [libro, employees, company.rut, nombreArchivo]);
  const periodoLibro = libro ? `${libro.anio}-${String(libro.mes).padStart(2, '0')}` : '';
  const yaHay = useMemo(() => payrollSlips.filter(sl => sl.period === periodoLibro), [payrollSlips, periodoLibro]);
  const yaHayPropias = yaHay.filter(sl => (sl as any).origen !== 'LIBRO_EXTERNO').length;
  const [confirmoLiq, setConfirmoLiq] = useState(false);
  const [msgLiq, setMsgLiq] = useState('');
  const guardarLiquidaciones = async () => {
    if (!liqs || liqs.error || !onGuardarLiquidaciones) return;
    setGuardando(true); setMsgLiq('');
    try {
      await onGuardarLiquidaciones(liqs.liquidaciones.map(l => ({ ...l, companyId: company.id })) as any);
      setMsgLiq(`Listo: ${liqs.liquidaciones.length} liquidaciones de ${periodoLibro} guardadas. Ya cuentan para la DJ 1887 y el impuesto único.`);
      setConfirmoLiq(false);
    } catch (e: any) {
      setMsgLiq('No se pudieron guardar: ' + (e?.message || e));
    } finally { setGuardando(false); }
  };
  const resultado = useMemo(() => (libro ? generarComprobante(libro, reglas, accounts) : null), [libro, reglas, accounts]);
  const meta = useMemo(() => {
    const d = datosComprobante(anio, mes);
    return { ...d, glosa: glosa || d.glosa, numero };
  }, [anio, mes, glosa, numero]);

  const cuentasImputables = useMemo(
    () => accounts.filter(a => a.isImputable !== false).sort((a, b) => a.code.localeCompare(b.code)),
    [accounts]
  );
  const nombreCuenta = (codigo: string) => accounts.find(a => a.code === codigo)?.name || '';

  const setCentro = (clave: string, v: string) =>
    setReglas(r => ({ ...r, centros: { ...r.centros, [clave]: v.trim().toUpperCase() } }));
  const setCuenta = (pf: string, codigo: string) =>
    setReglas(r => ({ ...r, cuentaPorPrefijo: { ...r.cuentaPorPrefijo, [pf]: { codigo, nombre: nombreCuenta(codigo) } } }));
  const setSeccion = (clave: string, sec: Seccion) => setReglas(r => ({ ...r, secciones: { ...(r.secciones || {}), [clave]: sec } }));
  const setCuentaConcepto = (clave: string, codigo: string) =>
    setReglas(r => ({ ...r, cuentaPorConcepto: { ...(r.cuentaPorConcepto || {}), [clave]: { codigo, nombre: nombreCuenta(codigo) } } }));
  const setItem = (clave: string, v: string) =>
    setReglas(r => ({ ...r, items: { ...r.items, [clave]: v.trim().toUpperCase() } }));

  // Preguntas: se muestran mientras falte algo
  const pend = resultado?.pendientes;
  const centrosSinResolver = pend?.centros.filter(c => !reglas.centros[c.clave]) ?? [];
  const faltanPrefijos = pend?.prefijos ?? [];
  // El ítem se pregunta solo si alguna cuenta de gasto elegida lo exige (no se pide un análisis que el plan no pide)
  const algunaCuentaPideItem = Object.values(reglas.cuentaPorPrefijo || {}).some(v => accounts.find(a => a.code === v.codigo)?.requiereItemGasto);
  const itemsPorConfirmar = algunaCuentaPideItem ? (pend?.items ?? []) : [];
  // ¿Qué es cada concepto? Se pregunta siempre la primera vez, y cuando el nombre contradice la posición en el libro
  const dudosas = useMemo(() => (libro ? seccionesDudosas(libro, reglas) : []), [libro, reglas]);
  const primeraVez = !reglas.secciones || Object.keys(reglas.secciones).length === 0;
  const [verClasificacion, setVerClasificacion] = useState(false);
  const usarNombre = useMemo(() => (libro ? usarNombreEn(libro) : false), [libro]);
  const confirmarClasificacion = () => libro && setReglas(r => ({ ...r, secciones: { ...Object.fromEntries(libro.conceptos.map(c => [c.clave, seccionDe(c, r, usarNombre)])), ...(r.secciones || {}) } }));
  const cuentasPorConfirmar = pend?.cuentas ?? [];
  const cuentasSinSugerencia = cuentasPorConfirmar.filter(c => !c.sugerido);
  const usarSugeridas = () => cuentasPorConfirmar.forEach(c => { if (c.sugerido) setCuentaConcepto(c.clave, c.sugerido); });
  // Revisión contra la configuración del plan de cuentas (cuenta existe, imputable, exige CC / ítem / RUT…)
  // Lo que cada cuenta exige (N° documento, vencimiento, CC, ítem) se completa con lo aprendido; lo que falta se pregunta
  // Manda el plan de cuentas: solo el análisis que cada cuenta exige; lo demás se quita y se junta en una línea
  const lineasFinal = useMemo(() => (resultado ? aplicarAnalisisDelPlan(completarRequisitos(resultado.lineas, accounts as any, reglas.requisitos, anio, mes), accounts as any) : []), [resultado, accounts, reglas.requisitos, anio, mes]);
  const preguntasReq = useMemo(() => preguntasRequisitos(lineasFinal, accounts as any), [lineasFinal, accounts]);
  const [borradorReq, setBorradorReq] = useState<Record<string, ReglaRequisitos>>({});
  const propuesta = (cuenta: string, falta: string[]): ReglaRequisitos => ({
    ...(falta.includes('documento') ? { documento: { tipo: TIPO_SEGUN_CONCEPTO, folio: 'periodo' as const } } : {}),
    ...(falta.includes('vencimiento') ? { vencimiento: { modo: 'finMes' as const } } : {}),
    ...(falta.includes('centroCosto') ? { centroCosto: '' } : {}),
    ...(falta.includes('item') ? { item: '' } : {}),
    ...(borradorReq[cuenta] || {}),
  });
  const editarReq = (cuenta: string, falta: string[], cambio: Partial<ReglaRequisitos>) =>
    setBorradorReq(b => ({ ...b, [cuenta]: { ...propuesta(cuenta, falta), ...cambio } }));
  const reqCompleto = (rq: ReglaRequisitos, falta: string[]) =>
    (!falta.includes('documento') || !!(rq.documento && (rq.documento.folio !== 'fijo' || rq.documento.fijo))) &&
    (!falta.includes('centroCosto') || !!rq.centroCosto) && (!falta.includes('item') || !!rq.item);
  const aplicarReq = (cuenta: string, falta: string[]) =>
    setReglas(r => ({ ...r, requisitos: { ...(r.requisitos || {}), [cuenta]: { ...(r.requisitos?.[cuenta] || {}), ...propuesta(cuenta, falta) } } }));
  const aplicarTodasReq = () => setReglas(r => {
    const req = { ...(r.requisitos || {}) };
    preguntasReq.forEach(p => { const rq = propuesta(p.cuenta, p.falta); if (reqCompleto(rq, p.falta)) req[p.cuenta] = { ...(req[p.cuenta] || {}), ...rq }; });
    return { ...r, requisitos: req };
  });
  const problemasPlan = useMemo(() => {
    const todos = revisarContraPlan(lineasFinal, accounts as any);
    // lo que se está preguntando arriba no se repite como error
    const preguntadas = new Set(preguntasReq.map(p => p.cuenta));
    return todos.filter(p => !(preguntadas.has(p.cuenta.split(' ')[0]) && /documento|vencimiento|centro de costo|ítem/.test(p.problema)));
  }, [lineasFinal, accounts, preguntasReq]);

  // los prefijos solo se conocen cuando todos los centros están resueltos
  const listo = !!resultado && centrosSinResolver.length === 0 && faltanPrefijos.length === 0;
  const sinProblemas = problemasPlan.length === 0 && cuentasPorConfirmar.length === 0 && preguntasReq.length === 0 && !primeraVez && dudosas.length === 0 && !(libro && libro.conceptos.some(c => c.total !== 0 && !reglas.secciones?.[c.clave] && (reglas.preguntar || []).some(p => c.clave === p || c.clave.includes(p))));
  const cuadra = !!resultado && Math.round(resultado.debe) === Math.round(resultado.haber);

  // Lo ya aprendido para la empresa, con opción de volver a preguntar (se borra la respuesta; queda al guardar reglas)
  const [verAprendido, setVerAprendido] = useState(false);
  const nombreConcepto = (k: string) => libro?.conceptos.find(c => c.clave === k.replace(/^porpagar\|/, ''))?.nombre
    ? `${libro!.conceptos.find(c => c.clave === k.replace(/^porpagar\|/, ''))!.nombre}${k.startsWith('porpagar|') ? ' (por pagar)' : ''}` : (k === CLAVE_LIQUIDO ? 'Sueldo líquido a pago' : k);
  // Agrupado por concepto: "Preguntar de nuevo" borra todo lo aprendido del concepto (qué es, cuenta, ítem)
  // y lo deja en la lista "preguntar": se vuelve a preguntar hasta que respondas, también en otra sesión.
  const clavesAprendidas = Array.from(new Set([
    ...Object.keys(reglas.cuentaPorConcepto || {}).map(k => k.replace(/^porpagar\|/, '')),
    ...Object.keys(reglas.secciones || {}), ...Object.keys(reglas.items || {}),
  ]));
  const preguntarDeNuevo = (k: string) => setReglas(r => {
    const cp = { ...(r.cuentaPorConcepto || {}) }; delete cp[k]; delete cp['porpagar|' + k];
    const se = { ...(r.secciones || {}) }; delete se[k];
    const it = { ...(r.items || {}) }; delete it[k];
    return { ...r, cuentaPorConcepto: cp, secciones: se, items: it, preguntar: Array.from(new Set([...(r.preguntar || []), k])) };
  });
  const aprendido = [
    ...clavesAprendidas.map(k => {
      const cta = reglas.cuentaPorConcepto?.[k] || reglas.cuentaPorConcepto?.['porpagar|' + k];
      const sec = reglas.secciones?.[k];
      const it = reglas.items?.[k];
      return { k, boton: 'Preguntar de nuevo', txt: nombreConcepto(k), val: [sec ? `Es: ${NOMBRE_SECCION[sec]}` : '', cta ? `Cuenta: ${cta.codigo} ${cta.nombre || ''}` : '', it !== undefined ? `Ítem: ${it || 'sin ítem'}` : ''].filter(Boolean).join(' · '), quitar: () => preguntarDeNuevo(k) };
    }),
    ...Object.entries(reglas.centros || {}).map(([k, v]) => ({ k: 'cc|' + k, txt: `Centro de costo del libro: ${k.replace('|', ' — ')}`, val: `Código Gest_OK: ${v}`, boton: 'Preguntar de nuevo', quitar: () => setReglas(r => { const x = { ...r.centros }; delete x[k]; return { ...r, centros: x }; }) })),
    ...Object.entries(reglas.cuentaPorPrefijo || {}).map(([k, v]) => ({ k: 'pf|' + k, txt: `Centros que empiezan con "${k}" (cuenta de gasto)`, val: `Cuenta: ${v.codigo} ${v.nombre || ''}`, boton: 'Preguntar de nuevo', quitar: () => setReglas(r => { const x = { ...r.cuentaPorPrefijo }; delete x[k]; return { ...r, cuentaPorPrefijo: x }; }) })),
    ...(reglas.preguntar || []).filter(p => !clavesAprendidas.includes(p)).map(p => ({ k: 'pq|' + p, txt: nombreConcepto(p), val: 'Pendiente: te lo pregunto al subir el libro', boton: 'Quitar de pendientes', quitar: () => setReglas(r => ({ ...r, preguntar: (r.preguntar || []).filter(x => x !== p) })) })),
    ...Object.entries(reglas.requisitos || {}).map(([k, v]) => ({ k: 'req|' + k, txt: `Cuenta ${k} ${nombreCuenta(k)} (datos que exige)`, val: [v.documento ? 'N° documento' : '', v.vencimiento ? 'vencimiento' : '', v.centroCosto ? `CC ${v.centroCosto}` : '', v.item ? `ítem ${v.item}` : ''].filter(Boolean).join(', '), boton: 'Preguntar de nuevo', quitar: () => setReglas(r => { const x = { ...(r.requisitos || {}) }; delete x[k]; return { ...r, requisitos: x }; }) })),
  ];
  // Conceptos pedidos de nuevo que están en este libro: primero se pregunta qué son (con OK)
  // "preguntar" guarda claves o textos buscados: vale para todo concepto que los contenga y no tenga respuesta
  const coincide = (clave: string, p: string) => clave === p || clave.includes(p);
  const preguntarPend = libro ? libro.conceptos.filter(c => c.total !== 0 && !reglas.secciones?.[c.clave] && (reglas.preguntar || []).some(p => coincide(c.clave, p))) : [];
  const responderSeccion = (k: string, sec: Seccion) => setReglas(r => {
    const secciones = { ...(r.secciones || {}), [k]: sec };
    // se quita de pendientes lo que ya quedó todo respondido en este libro
    const preguntar = (r.preguntar || []).filter(p => !libro || libro.conceptos.some(c => c.total !== 0 && coincide(c.clave, p) && !secciones[c.clave]));
    return { ...r, secciones, preguntar };
  });
  // Todo lo que contenga el texto: se borra lo aprendido de esos conceptos y queda pendiente de preguntar
  const agregarPendiente = (texto: string) => {
    const t = norm(texto); if (!t) return;
    setReglas(r => {
      const cp = { ...(r.cuentaPorConcepto || {}) }, se = { ...(r.secciones || {}) }, it = { ...(r.items || {}) };
      Object.keys(cp).forEach(k => { if (k.replace(/^porpagar\|/, '').includes(t)) delete cp[k]; });
      Object.keys(se).forEach(k => { if (k.includes(t)) delete se[k]; });
      Object.keys(it).forEach(k => { if (k.includes(t)) delete it[k]; });
      return { ...r, cuentaPorConcepto: cp, secciones: se, items: it, preguntar: Array.from(new Set([...(r.preguntar || []), t])) };
    });
  };
  const [filtroAprendido, setFiltroAprendido] = useState('');

  const claveDe = (nombre: string) => libro?.conceptos.find(c => c.nombre === nombre)?.clave || norm(nombre);

  // Por qué no cuadra: conceptos clasificados distinto a como los trae el libro (el libro cuadra solo)
  const descuadre = useMemo(() => (libro && resultado && !cuadra ? explicarDescuadre(libro, reglas, resultado.debe - resultado.haber) : null), [libro, resultado, cuadra, reglas]);

  const descargar = (borrador = false) => {
    if (!resultado) return;
    const filas = filasPlantilla(lineasFinal, meta);
    const ws = XLSX.utils.aoa_to_sheet([ENCABEZADOS_PLANTILLA as any, ...filas]); // un solo encabezado
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Comprobantes');
    if (borrador) {
      // Hoja de revisión: totales por cuenta y explicación del descuadre (este archivo NO es para cargar)
      const porCuenta = new Map<string, { debe: number; haber: number; lineas: number }>();
      lineasFinal.forEach(l => { const k = `${l.cuenta || '(sin cuenta)'} ${l.nombreCuenta || ''}`.trim(); const x = porCuenta.get(k) || { debe: 0, haber: 0, lineas: 0 }; x.debe += l.debe; x.haber += l.haber; x.lineas++; porCuenta.set(k, x); });
      const aoa: any[][] = [['BORRADOR PARA REVISAR — no cargar: el comprobante no cuadra'], [], ['Debe', resultado.debe], ['Haber', resultado.haber], ['Diferencia (Debe − Haber)', resultado.debe - resultado.haber], [],
        ['Totales por cuenta'], ['Cuenta', 'Debe', 'Haber', 'Líneas'], ...[...porCuenta.entries()].map(([k, v]) => [k, v.debe, v.haber, v.lineas])];
      if (descuadre?.cambios.length) {
        aoa.push([], ['Conceptos clasificados distinto al libro'], ['Concepto', 'Total', 'En el libro', 'Ahora', 'Efecto en la diferencia']);
        descuadre.cambios.forEach(c => aoa.push([c.nombre, c.total, NOMBRE_SECCION[c.enLibro], NOMBRE_SECCION[c.ahora], c.efecto]));
      }
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Cuadratura');
    }
    XLSX.writeFile(wb, borrador ? `BORRADOR_Revisar_Remuneraciones_${meta.periodo}.xlsx` : `Comprobante_Remuneraciones_${meta.periodo}.xlsx`);
  };

  const [msgAprendido, setMsgAprendido] = useState('');
  // Guarda lo aprendido tal como está (sirve para "Preguntar de nuevo" sin tener que subir un libro)
  const guardarSoloReglas = async () => {
    setGuardando(true); setMsgAprendido('');
    try {
      await updateDoc(doc(db, 'studies', studyId, 'companies', company.id), { importReglas: reglas });
      setMsgAprendido('Cambios guardados. Lo que quitaste te lo preguntaré la próxima vez que subas el libro.');
    } catch (e: any) { setMsgAprendido('No pude guardar: ' + (e?.message || 'error')); } finally { setGuardando(false); }
  };

  const guardarReglas = async () => {
    if (!libro) return;
    setGuardando(true); setMsg('');
    try {
      const confirmadas = { centros: reglas.centros, cuentas: reglas.cuentaPorPrefijo, items: { ...reglas.items }, cuentaPorConcepto: { ...(reglas.cuentaPorConcepto || {}) } };
      // solo se aprende lo confirmado con OK (lo sugerido y no confirmado no se guarda)
      const nuevas = aprender(reglas, libro, confirmadas);
      await updateDoc(doc(db, 'studies', studyId, 'companies', company.id), { importReglas: nuevas });
      setReglas(nuevas);
      setMsg('Reglas guardadas. El próximo mes ya no te preguntaré lo mismo.');
    } catch (e: any) {
      setMsg('No pude guardar las reglas: ' + (e?.message || 'error'));
    } finally { setGuardando(false); }
  };

  const card = 'bg-white border border-slate-200 rounded-xl p-5 shadow-sm';
  const input = 'border border-slate-300 rounded-md px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400';

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center"><Sparkles className="text-amber-600" size={22} /></div>
        <div>
          <h2 className="text-xl font-bold text-slate-800">Importación inteligente</h2>
          <p className="text-sm text-slate-500">Sube una planilla, dime para qué es, y te armo el comprobante cuadrado. {company.name}</p>
        </div>
      </div>

      {/* Paso 1 */}
      <div className={card}>
        <h3 className="font-semibold text-slate-800 mb-3">1. ¿Qué quieres importar?</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {PROPOSITOS.map(p => (
            <button key={p.id} disabled={!p.activo} onClick={() => setProposito(p.id)}
              className={`text-left rounded-lg border p-4 transition ${proposito === p.id ? 'border-amber-500 bg-amber-50' : 'border-slate-200 hover:border-amber-300'} ${!p.activo ? 'opacity-50 cursor-not-allowed' : ''}`}>
              <div className="font-medium text-slate-800">{p.titulo}</div>
              <div className="text-xs text-slate-500 mt-1">{p.desc}</div>
            </button>
          ))}
        </div>
      </div>

          {/* Lo aprendido: revisar y volver a preguntar */}
      {proposito === 'remuneraciones' && (
        <div className={card}>
          <button type="button" onClick={() => setVerAprendido(v => !v)} className="text-sm font-semibold text-slate-800">{verAprendido ? '▾' : '▸'} Lo que ya aprendí para esta empresa ({aprendido.length}) — revisar o volver a preguntar</button>
          {verAprendido && (
            <div className="mt-2">
              <input type="search" value={filtroAprendido} onChange={e => setFiltroAprendido(e.target.value)} placeholder="Buscar concepto (ej. sobregiro, asignación)" className={input + ' w-full mb-2'} />
              <div className="max-h-72 overflow-auto border border-slate-200 rounded-md">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="text-left p-2">Concepto</th><th className="text-left p-2">Lo que aprendí</th><th /></tr></thead>
                  <tbody>
                    {aprendido.filter(a => !filtroAprendido || norm(a.txt).includes(norm(filtroAprendido))).map(a => (
                      <tr key={a.k} className="border-t border-slate-100">
                        <td className="p-2">{a.txt}</td><td className="p-2 text-xs">{a.val}</td>
                        <td className="p-2 text-right"><button type="button" onClick={a.quitar} className="text-xs font-semibold text-sky-700 underline">{a.boton}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filtroAprendido.trim() && (
                <div className="mt-2 text-xs bg-amber-50 border border-amber-200 rounded-md p-2">
                  {aprendido.some(a => norm(a.txt).includes(norm(filtroAprendido))) ? '¿Falta algún concepto? ' : `No tengo nada aprendido que contenga "${filtroAprendido}" (o ya lo quitaste). `}
                  <button type="button" onClick={() => agregarPendiente(filtroAprendido)} className="font-semibold text-sky-700 underline">Preguntarme por todo lo que contenga "{filtroAprendido}" al subir el libro</button>
                </div>
              )}
              <p className="text-[11px] text-slate-500 mt-1">Al presionar "Preguntar de nuevo" se borra todo lo aprendido de ese concepto (qué es, cuenta e ítem) y, al subir el libro, te lo pregunto de nuevo desde cero. Para que quede grabado presiona "Guardar cambios" (o "Guardar reglas de esta empresa" al final).</p>
              <button type="button" onClick={guardarSoloReglas} disabled={guardando} className="mt-2 inline-flex items-center gap-2 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40"><Save size={14} /> Guardar cambios</button>
              {msgAprendido && <span className="ml-2 text-xs text-emerald-700">{msgAprendido}</span>}
            </div>
          )}
        </div>
      )}

      {/* Paso 2 */}
      {proposito === 'remuneraciones' && (
        <div className={card}>
          <h3 className="font-semibold text-slate-800 mb-3">2. Sube el libro de remuneraciones (Excel)</h3>
          <label className="flex items-center gap-3 border-2 border-dashed border-amber-300 rounded-lg p-5 cursor-pointer hover:bg-amber-50">
            <Upload className="text-amber-600" />
            <span className="text-sm text-slate-700">{nombreArchivo || 'Elegir archivo .xlsx'}</span>
            <input type="file" accept=".xlsx,.xls" className="hidden" onChange={e => e.target.files?.[0] && cargarArchivo(e.target.files[0])} />
          </label>
          {error && <div className="mt-3 flex gap-2 text-sm text-red-700 bg-red-50 rounded-md p-3"><AlertCircle size={16} className="mt-0.5" />{error}</div>}
        </div>
      )}

      {libro && resultado && (
        <>
          {/* Lo que entendí */}
          <div className={card}>
            <h3 className="font-semibold text-slate-800 mb-3">3. Esto es lo que entendí</h3>
            <div className="flex flex-wrap gap-4 text-sm text-slate-700 mb-3">
              <span className="flex items-center gap-1"><Users size={15} /> {libro.trabajadores.length} trabajadores</span>
              <span className="flex items-center gap-1"><FileSpreadsheet size={15} /> {libro.conceptos.length} conceptos</span>
              <span>Líquido a pago: <b>{fmt(libro.totales.liquidoAPago)}</b></span>
            </div>
            <ul className="space-y-1">
              {chequeos.map((c, i) => (
                <li key={i} className={`flex gap-2 text-sm ${c.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                  {c.ok ? <CheckCircle2 size={16} className="mt-0.5" /> : <AlertCircle size={16} className="mt-0.5" />}
                  <span><b>{c.titulo}.</b> {c.detalle}</span>
                </li>
              ))}
            </ul>
            <div className="grid sm:grid-cols-4 gap-3 mt-4">
              <label className="text-xs text-slate-500">Año<input type="number" className={input + ' w-full'} value={anio} onChange={e => setAnio(+e.target.value)} /></label>
              <label className="text-xs text-slate-500">Mes<input type="number" min={1} max={12} className={input + ' w-full'} value={mes} onChange={e => { setMes(+e.target.value); setGlosa(datosComprobante(anio, +e.target.value).glosa); }} /></label>
              <label className="text-xs text-slate-500 sm:col-span-2">Glosa<input className={input + ' w-full'} value={glosa} onChange={e => setGlosa(e.target.value)} /></label>
            </div>
          </div>

          {/* Preguntas */}
          {(centrosSinResolver.length > 0 || faltanPrefijos.length > 0 || itemsPorConfirmar.length > 0 || cuentasPorConfirmar.length > 0 || primeraVez || dudosas.length > 0 || preguntarPend.length > 0 || verClasificacion) && (
            <div className={card} id="ii-preguntas">
              <h3 className="font-semibold text-slate-800 mb-1">4. Necesito que me ayudes con esto</h3>
              <p className="text-xs text-slate-500 mb-4">Cada respuesta con OK queda guardada al instante para esta empresa. {autoGuardado === 'guardando' && <span className="text-slate-400">Guardando…</span>}{autoGuardado === 'ok' && <span className="text-emerald-600 font-medium">✓ Guardado</span>}{autoGuardado === 'error' && <span className="text-red-600 font-medium">No pude guardar: revisa tu conexión y vuelve a dar OK.</span>}</p>

              {centrosSinResolver.length > 0 && (
                <div className="mb-5">
                  <div className="text-sm font-medium text-slate-700 mb-2">Centros de costo sin código propio ({centrosSinResolver.length})</div>
                  <div className="max-h-64 overflow-auto border border-slate-200 rounded-md">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="text-left p-2">Centro en el archivo</th><th className="p-2">Trab.</th><th className="text-left p-2">Centro de costo de Gest_OK</th></tr></thead>
                      <tbody>
                        {centrosSinResolver.map(c => (
                          <tr key={c.clave} className="border-t border-slate-100">
                            <td className="p-2">{c.clave.replace('|', ' — ')}</td>
                            <td className="p-2 text-center">{c.trabajadores}</td>
                            <td className="p-2"><ElegirConOk opciones={centrosCosto} sugerido={c.sugerido} onOk={v => setCentro(c.clave, v)} vacio="No hay centros de costo creados: créalos en Tablas de Análisis → Centros de Costo." /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {centrosSinResolver.length === 0 && faltanPrefijos.length > 0 && (
                <div className="mb-5">
                  <div className="text-sm font-medium text-slate-700 mb-2">¿A qué cuenta de gasto va cada tipo de centro?</div>
                  {faltanPrefijos.map(pf => (
                    <div key={pf} className="flex items-center gap-3 mb-2 text-sm">
                      <span className="w-40">Centros que parten con <b>{pf || '(sin letra)'}</b></span>
                      <ElegirConOk opciones={cuentasImputables.map(a => ({ code: a.code, name: a.name }))} onOk={v => setCuenta(pf, v)} vacio="No hay cuentas imputables en el plan." ancho="w-80" />
                    </div>
                  ))}
                </div>
              )}

              {centrosSinResolver.length === 0 && cuentasPorConfirmar.length > 0 && (
                <div className="mb-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="text-sm font-medium text-slate-700">Cuenta de cada descuento, ley social, aporte por pagar y el líquido ({cuentasPorConfirmar.length})</div>
                    {cuentasPorConfirmar.some(c => c.sugerido) && (
                      <button type="button" onClick={usarSugeridas} className="text-xs font-semibold border border-amber-400 text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md px-3 py-1">Usar las sugeridas ({cuentasPorConfirmar.filter(c => c.sugerido).length})</button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mb-2">Te sugerí la cuenta de tu plan que corresponde por su nombre (se ve abajo, en gris). Confírmala o escribe otra. {cuentasSinSugerencia.length > 0 && <b className="text-red-700">{cuentasSinSugerencia.length} sin sugerencia: esas debes elegirlas tú.</b>}</p>
                  <div className="max-h-72 overflow-auto border border-slate-200 rounded-md">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="text-left p-2">Concepto</th><th className="p-2">Lado</th><th className="text-right p-2">Total</th><th className="text-left p-2">Cuenta</th></tr></thead>
                      <tbody>
                        {cuentasPorConfirmar.map(c => (
                          <tr key={c.clave} className={`border-t border-slate-100 ${!c.sugerido ? 'bg-red-50' : ''}`}>
                            <td className="p-2">{c.concepto}<div className="text-[11px] text-slate-500">{ayudaConcepto(c.clave, c.lado)}</div></td>
                            <td className="p-2 text-center text-xs">{c.lado}</td>
                            <td className="p-2 text-right font-mono">{fmt(c.total)}</td>
                            <td className="p-2">
                              <ElegirConOk opciones={cuentasImputables.map(a => ({ code: a.code, name: a.name }))} sugerido={c.sugerido} onOk={v => setCuentaConcepto(c.clave, v)} vacio="No hay cuentas imputables en el plan." ancho="w-80" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {preguntarPend.length > 0 && (
                <div className="mb-5 border-2 border-amber-400 bg-amber-50 rounded-md p-3">
                  <div className="text-sm font-semibold text-slate-800 mb-1">Me pediste volver a preguntarte por estos conceptos ({preguntarPend.length})</div>
                  <p className="text-xs text-slate-600 mb-2">Primero dime qué es cada uno y presiona OK. Después te pregunto su cuenta (y su ítem si es gasto).</p>
                  <table className="w-full text-sm bg-white border border-slate-200 rounded-md">
                    <tbody>
                      {preguntarPend.map(c => (
                        <tr key={c.clave} className="border-t border-slate-100">
                          <td className="p-2">{c.nombre}<div className="text-[11px] text-slate-500">En el libro: {NOMBRE_SECCION[c.seccion]} · {ayudaConcepto(c.clave, EFECTO_LADO[c.seccion])}</div></td>
                          <td className="p-2 text-right font-mono">{fmt(c.total)}</td>
                          <td className="p-2"><ElegirConOk soloNombre opciones={(Object.keys(NOMBRE_SECCION) as Seccion[]).map(k => ({ code: k, name: NOMBRE_SECCION[k] }))} sugerido={c.seccion} onOk={v => responderSeccion(c.clave, v as Seccion)} vacio="" ancho="w-80" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {libro && (primeraVez || dudosas.length > 0 || verClasificacion) && (
                <div className="mb-5 border border-sky-200 bg-sky-50 rounded-md p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <div className="text-sm font-medium text-slate-800">¿Qué es cada concepto? ({libro.conceptos.length})</div>
                    <button type="button" onClick={() => { confirmarClasificacion(); setVerClasificacion(false); }} className="text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-md px-3 py-1">Está bien así, confirmar todo</button>
                  </div>
                  <p className="text-xs text-slate-600 mb-2">Lo propuse por la posición en el libro y por el nombre. Un <b>descuento al trabajador</b> no lleva ítem ni centro de costo: va a una cuenta por pagar o a la cuenta corriente del trabajador. {dudosas.length > 0 && <b className="text-amber-800">{dudosas.length} los cambié por el nombre (marcados): revísalos.</b>}</p>
                  <div className="max-h-72 overflow-auto border border-slate-200 rounded-md bg-white">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="text-left p-2">Concepto</th><th className="text-right p-2">Total</th><th className="text-left p-2">Es…</th></tr></thead>
                      <tbody>
                        {libro.conceptos.filter(c => c.total !== 0).map(c => (
                          <tr key={c.clave} className={`border-t border-slate-100 ${dudosas.includes(c.clave) ? 'bg-amber-50' : ''}`}>
                            <td className="p-2">{c.nombre}{dudosas.includes(c.clave) && <span className="ml-1 text-[10px] font-bold text-amber-700">(cambiado por el nombre)</span>}</td>
                            <td className="p-2 text-right font-mono">{fmt(c.total)}</td>
                            <td className="p-2">
                              <select className={input + ' text-xs'} value={seccionDe(c, reglas, usarNombre)} onChange={e => setSeccion(c.clave, e.target.value as Seccion)}>
                                {(Object.keys(NOMBRE_SECCION) as Seccion[]).map(k => <option key={k} value={k}>{NOMBRE_SECCION[k]}</option>)}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {libro && !(primeraVez || dudosas.length > 0 || verClasificacion) && (
                <button type="button" onClick={() => setVerClasificacion(true)} className="mb-4 text-xs text-sky-700 underline">Revisar qué es cada concepto (haber, descuento, aporte…)</button>
              )}

              {itemsPorConfirmar.length > 0 && (
                <div>
                  <div className="text-sm font-medium text-slate-700 mb-2">Ítem de gasto por concepto ({itemsPorConfirmar.length}) — te sugerí uno, corrígelo si no es</div>
                  <div className="max-h-64 overflow-auto border border-slate-200 rounded-md">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="text-left p-2">Concepto</th><th className="text-left p-2">Ítem</th></tr></thead>
                      <tbody>
                        {itemsPorConfirmar.map(i => {
                          const k = claveDe(i.concepto);
                          return (
                            <tr key={k} className="border-t border-slate-100">
                              <td className="p-2">{i.concepto}</td>
                              <td className="p-2"><ElegirConOk opciones={itemsGasto} sugerido={i.sugerido} onOk={v => setItem(k, v)} vacio="No hay ítems de gasto creados: créalos en Tablas de Análisis → Ítems de Gasto." permitirNinguno="Sin ítem" />
                                <button type="button" onClick={() => setSeccion(k, 'descTrabajador')} className="ml-2 text-[11px] text-sky-700 underline" title="No es gasto: es un descuento al trabajador, va a una cuenta sin ítem">Es un descuento (sin ítem)</button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Vista previa */}
          {listo && (
            <div className={card}>
              <h3 className="font-semibold text-slate-800 mb-3">5. Comprobante</h3>
              <div className="flex flex-wrap items-center gap-6 text-sm mb-3">
                <span>Debe: <b>{fmt(resultado.debe)}</b></span>
                <span>Haber: <b>{fmt(resultado.haber)}</b></span>
                <span className={cuadra ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                  {cuadra ? 'Cuadrado ✓' : `Diferencia: ${fmt(resultado.debe - resultado.haber)}`}
                </span>
                <span className="text-slate-500">{lineasFinal.length} líneas</span>
                <label className="text-xs text-slate-500">N° comprobante <InputNumeroEvento className={input + ' w-20 ml-1'} value={numero} onChange={e => setNumero(+e.target.value || 1)} decimales={4} /></label>
              </div>
              {preguntasReq.length > 0 && (
                <div className="mb-3 border border-amber-300 bg-amber-50 rounded-md p-3 text-xs text-amber-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="font-semibold">Estas cuentas exigen datos que el libro no trae. Dime cómo llenarlos (lo aprendo para los próximos meses). El RUT del trabajador ya va como auxiliar.</div>
                    <button type="button" onClick={aplicarTodasReq} className="font-semibold border border-amber-500 bg-white hover:bg-amber-100 rounded-md px-3 py-1">Usar lo propuesto en todas</button>
                  </div>
                  <div className="space-y-2">
                    {preguntasReq.map(p => {
                      const rq = propuesta(p.cuenta, p.falta);
                      return (
                        <div key={p.cuenta} className="bg-white border border-amber-200 rounded-md p-2">
                          <div className="font-semibold text-slate-800">{p.cuenta} {p.nombre} <span className="font-normal text-slate-500">({p.lineas} línea(s): {p.glosas.join(', ')})</span></div>
                          <div className="flex flex-wrap gap-3 mt-1.5 items-end">
                            {p.falta.includes('documento') && (
                              <>
                                <label className="text-[11px] text-slate-600">Tipo documento
                                  <select className={input + ' block'} value={rq.documento?.tipo === TIPO_SEGUN_CONCEPTO ? TIPO_SEGUN_CONCEPTO : 'fijo'} onChange={e => editarReq(p.cuenta, p.falta, { documento: { ...(rq.documento || { folio: 'periodo' }), tipo: e.target.value === TIPO_SEGUN_CONCEPTO ? TIPO_SEGUN_CONCEPTO : 'Otro' } as any })}>
                                    <option value={TIPO_SEGUN_CONCEPTO}>Según el descuento (Anticipo, Préstamo, Otro…)</option>
                                    <option value="fijo">Uno fijo</option>
                                  </select>
                                </label>
                                {rq.documento?.tipo !== TIPO_SEGUN_CONCEPTO && (
                                  <label className="text-[11px] text-slate-600">Tipo<input className={input + ' block w-24'} value={rq.documento?.tipo || ''} onChange={e => editarReq(p.cuenta, p.falta, { documento: { ...(rq.documento as any), tipo: e.target.value } })} /></label>
                                )}
                                <label className="text-[11px] text-slate-600">N° documento
                                  <select className={input + ' block'} value={rq.documento?.folio || 'periodo'} onChange={e => editarReq(p.cuenta, p.falta, { documento: { ...(rq.documento || { tipo: 'REM' }), folio: e.target.value as any } as any })}>
                                    <option value="periodo">El período ({anio}{String(mes).padStart(2, '0')})</option>
                                    <option value="fijo">Un número fijo</option>
                                  </select>
                                </label>
                                {rq.documento?.folio === 'fijo' && (
                                  <label className="text-[11px] text-slate-600">Número<input className={input + ' block w-28'} value={rq.documento?.fijo || ''} onChange={e => editarReq(p.cuenta, p.falta, { documento: { ...(rq.documento as any), fijo: e.target.value } })} /></label>
                                )}
                              </>
                            )}
                            {p.falta.includes('vencimiento') && (
                              <>
                                <label className="text-[11px] text-slate-600">Vencimiento
                                  <select className={input + ' block'} value={rq.vencimiento?.modo || 'finMes'} onChange={e => editarReq(p.cuenta, p.falta, { vencimiento: { modo: e.target.value as any, dia: rq.vencimiento?.dia || 10 } })}>
                                    <option value="finMes">Último día del mes</option>
                                    <option value="diaMesSiguiente">Un día del mes siguiente</option>
                                  </select>
                                </label>
                                {rq.vencimiento?.modo === 'diaMesSiguiente' && (
                                  <label className="text-[11px] text-slate-600">Día<input type="number" min={1} max={31} className={input + ' block w-16'} value={rq.vencimiento?.dia || 10} onChange={e => editarReq(p.cuenta, p.falta, { vencimiento: { modo: 'diaMesSiguiente', dia: +e.target.value || 10 } })} /></label>
                                )}
                              </>
                            )}
                            {p.falta.includes('centroCosto') && (
                              <label className="text-[11px] text-slate-600">Centro de costo<select className={input + ' block w-56'} value={rq.centroCosto || ''} onChange={e => editarReq(p.cuenta, p.falta, { centroCosto: e.target.value })}><option value="">— Elige —</option>{centrosCosto.map(o => <option key={o.code} value={o.code}>{o.code} · {o.name}</option>)}</select></label>
                            )}
                            {p.falta.includes('item') && (
                              <label className="text-[11px] text-slate-600">Ítem<select className={input + ' block w-56'} value={rq.item || ''} onChange={e => editarReq(p.cuenta, p.falta, { item: e.target.value })}><option value="">— Elige —</option>{itemsGasto.map(o => <option key={o.code} value={o.code}>{o.code} · {o.name}</option>)}</select></label>
                            )}
                            <button type="button" disabled={!reqCompleto(rq, p.falta)} onClick={() => aplicarReq(p.cuenta, p.falta)} className="font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-40 rounded-md px-3 py-1.5">Aplicar</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {descuadre && (
                <div className="mb-3 border border-red-300 bg-red-50 rounded-md p-3 text-xs text-red-900">
                  <div className="font-semibold mb-1">No cuadra por {fmt(Math.abs(resultado!.debe - resultado!.haber))} ({resultado!.debe > resultado!.haber ? 'sobra en el Debe' : 'sobra en el Haber'}).</div>
                  {descuadre.cambios.length > 0 ? (
                    <>
                      <p className="mb-1">El libro cuadra por sí solo. La diferencia viene de conceptos que clasificaste distinto a como los trae el libro, en "¿Qué es cada concepto?":</p>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {descuadre.cambios.map((c, i) => <li key={i}><b>{c.nombre}</b> ({fmt(c.total)}): en el libro es "{NOMBRE_SECCION[c.enLibro]}", ahora "{NOMBRE_SECCION[c.ahora]}" → mueve {fmt(Math.abs(c.efecto))}. <button type="button" onClick={() => setSeccion(c.clave, c.enLibro)} className="ml-1 font-semibold text-white bg-red-600 hover:bg-red-700 rounded px-2 py-0.5">Dejarlo como viene en el libro</button></li>)}
                      </ul>
                      {descuadre.resto !== 0 && <p className="mt-1">Quedan {fmt(Math.abs(descuadre.resto))} sin explicar por esto: descarga el borrador y revisa la hoja "Cuadratura".</p>}
                      <p className="mt-1">Si el concepto de verdad es otra cosa (ej. un descuento que el libro trae como haber), el libro también tendría que tratarlo así: revisa con el archivo de Talana.</p>
                    </>
                  ) : <p>No viene de la clasificación de conceptos. Descarga el borrador y revisa la hoja "Cuadratura" (totales por cuenta).</p>}
                  <button type="button" onClick={() => { setVerClasificacion(true); setTimeout(() => document.getElementById('ii-preguntas')?.scrollIntoView({ behavior: 'smooth' }), 50); }} className="mt-2 mr-2 font-semibold border border-red-400 bg-white hover:bg-red-100 rounded-md px-3 py-1">Ver y cambiar qué es cada concepto</button>
                  <button type="button" onClick={() => descargar(true)} className="mt-2 font-semibold border border-red-400 bg-white hover:bg-red-100 rounded-md px-3 py-1">Descargar borrador para revisar (no para cargar)</button>
                </div>
              )}
              {problemasPlan.length > 0 ? (
                <div className="mb-3 border border-red-200 bg-red-50 rounded-md p-3 text-xs text-red-800">
                  <div className="font-semibold mb-1">Revisión contra el plan de cuentas: {problemasPlan.reduce((s2, p) => s2 + p.lineas, 0)} línea(s) no cumplen. Corrígelas antes de descargar.</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {problemasPlan.map((p, i) => <li key={i}><b>{p.cuenta}</b>: {p.problema} ({p.lineas} línea(s): {p.glosas.join(', ')}).</li>)}
                  </ul>
                </div>
              ) : preguntasReq.length > 0 ? null : (
                <div className="mb-3 text-xs font-semibold text-emerald-700">Revisión contra el plan de cuentas: todas las líneas tienen cuenta y cumplen su configuración (imputable, centro de costo, ítem y RUT cuando la cuenta los exige).</div>
              )}
              <div className="max-h-72 overflow-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 sticky top-0"><tr>
                    <th className="text-left p-2">Cuenta</th><th className="text-left p-2">Glosa</th><th className="text-left p-2">CC</th><th className="text-left p-2">Ítem</th><th className="text-right p-2">Debe</th><th className="text-right p-2">Haber</th>
                  </tr></thead>
                  <tbody>
                    {lineasFinal.slice(0, 200).map((l, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="p-2">{l.cuenta || ''}</td><td className="p-2">{l.glosa}{l.razonSocial ? ` — ${l.razonSocial}` : ''}</td>
                        <td className="p-2">{l.centroCosto || ''}</td><td className="p-2">{l.item || ''}</td>
                        <td className="p-2 text-right">{l.debe ? fmt(l.debe) : ''}</td><td className="p-2 text-right">{l.haber ? fmt(l.haber) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {lineasFinal.length > 200 && <p className="text-xs text-slate-400 mt-1">Mostrando las primeras 200 líneas; el Excel trae todas.</p>}
              <div className="flex flex-wrap gap-3 mt-4">
                <button onClick={() => descargar(false)} disabled={!cuadra || !sinProblemas} title={!sinProblemas ? 'Primero responde las cuentas pendientes y corrige lo que no cumple el plan de cuentas' : undefined} className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white rounded-lg px-4 py-2 text-sm font-medium">
                  <Download size={16} /> Descargar comprobante (Excel)
                </button>
                <button onClick={guardarReglas} disabled={guardando} className="inline-flex items-center gap-2 border border-slate-300 hover:bg-slate-50 rounded-lg px-4 py-2 text-sm">
                  <Save size={16} /> {guardando ? 'Guardando…' : 'Guardar reglas de esta empresa'}
                </button>
              </div>
              {msg && <p className="text-sm mt-3 text-slate-600">{msg}</p>}
              <p className="text-xs text-slate-400 mt-2">El Excel sale en formato Plantilla de Carga Masiva: súbelo en Importaciones → Carga Masiva Comprobantes.</p>
            </div>
          )}

          {/* Liquidaciones por trabajador */}
          {liqs && onGuardarLiquidaciones && (
            <div className={card}>
              <h3 className="font-semibold text-slate-800 mb-1">6. Liquidaciones por trabajador (DJ 1887)</h3>
              <p className="text-xs text-slate-500 mb-3">Guarda la liquidación de cada trabajador con los montos del libro, tal cual (no se recalculan). Con eso salen la DJ 1887, la cuadratura del impuesto único contra el F29 y las revisiones de los agentes.</p>
              {liqs.error ? (
                <div className="flex gap-2 text-sm text-red-700 bg-red-50 rounded-md p-3"><AlertCircle size={16} className="mt-0.5" />{liqs.error}</div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-6 text-sm mb-3">
                    <span>{liqs.liquidaciones.length} liquidaciones de {periodoLibro}</span>
                    <span>Renta tributable: <b>{fmt(liqs.totalTributable)}</b></span>
                    <span>Impuesto único: <b>{fmt(liqs.totalImpuesto)}</b></span>
                  </div>
                  {liqs.sinFicha.length > 0 && (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3 mb-3">
                      {liqs.sinFicha.length} trabajador(es) no están en la ficha de trabajadores de Gest_OK. Sus liquidaciones se guardan igual, pero para la DJ 1887 conviene crear su ficha (jornada y fechas de contrato): {liqs.sinFicha.slice(0, 8).map(x => x.nombre).join(', ')}{liqs.sinFicha.length > 8 ? '…' : ''}.
                    </div>
                  )}
                  {yaHay.length > 0 && (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3 mb-3">
                      Ya hay {yaHay.length} liquidación(es) de {periodoLibro}{yaHayPropias ? `, ${yaHayPropias} hecha(s) en Gest_OK` : ''}. Las del libro reemplazan a las del mismo trabajador importadas antes; {yaHayPropias ? 'las hechas en Gest_OK no se tocan, revisa que no queden duplicadas.' : 'no se duplican.'}
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-xs text-slate-700 mb-3">
                    <input type="checkbox" checked={confirmoLiq} onChange={e => setConfirmoLiq(e.target.checked)} />
                    Revisé los totales y quiero guardar las liquidaciones de {periodoLibro}
                  </label>
                  <button onClick={guardarLiquidaciones} disabled={!confirmoLiq || guardando} className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-lg px-4 py-2 text-sm font-medium">
                    <Save size={16} /> {guardando ? 'Guardando…' : `Guardar ${liqs.liquidaciones.length} liquidaciones`}
                  </button>
                </>
              )}
              {msgLiq && <p className="text-sm mt-3 text-slate-600">{msgLiq}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
