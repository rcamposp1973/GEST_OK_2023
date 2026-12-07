// TRIBUTARIO Y CIERRE · Habilidades versionadas (nivel 1: prepara y avisa; nunca presenta al SII ni a Previred).
// Los cálculos son los de los módulos de Gest_OK (F29, cuadratura de retenciones); el agente ordena qué falta y cuándo vence.
import type { ContextoRevision, Habilidad, Hallazgo } from '../nucleo/tipos';
import { plazoPagoF29 } from '../../utils/plazoPagoF29';
import { cuadratura1879, cuadratura1887 } from '../../utils/cuadraturaRetenciones';
import { nombreMes } from '../nucleo/formato';
import { evaluarRegistrosRes19, preguntasDelRegimen, regimenRes19, NOMBRE_REGIMEN_RES19, RESPUESTAS_VACIAS } from '../../utils/res19/exigibilidad';

function base(h: Habilidad, sub: string, c: ContextoRevision): Pick<Hallazgo, 'habilidadId' | 'habilidadVersion' | 'clave'> {
  return { habilidadId: h.id, habilidadVersion: h.version, clave: `${h.id}|${c.periodo}|${sub}` };
}

// 1 · F29 del mes: estado y plazo ------------------------------------------------------------------------------
const f29: Habilidad = {
  id: 'f29.estado', version: 1, agente: 'tributario', nombre: 'F29 del mes: estado y plazo',
  descripcion: 'Si el F29 del mes está preparado, declarado y contabilizado, y cuánto falta para su vencimiento (día 20 o siguiente hábil).',
  ejecutar(c) {
    const plazo = plazoPagoF29(c.periodo);
    const d = c.f29.find(x => x.period === c.periodo);
    const hayRcv = c.rcv.some(x => x.period === c.periodo);
    const vencido = c.hoy > plazo.fecha;
    const evPlazo = { tipo: 'PARAMETRO' as const, ref: `Vencimiento: ${plazo.texto}${plazo.nota ? ` (${plazo.nota})` : ''}`, modulo: 'formulario29' };
    if (!d) {
      if (!hayRcv) return [];
      return [{ ...base(f29, 'estado', c), estado: vencido ? 'DIFERENCIA' : 'OBSERVACION', titulo: vencido ? `F29 de ${nombreMes(c.periodo)} vencido y sin registrar` : `F29 de ${nombreMes(c.periodo)} sin preparar`, detalle: vencido ? 'Venció el plazo y en Gest_OK no hay F29 del mes. Si ya se presentó, regístralo; si no, se presenta con reajuste, intereses y multa.' : 'El RCV del mes ya tiene documentos. Prepara el F29 desde el RCV.', cifras: [], evidencia: [evPlazo], devolverA: 'tributario', modulo: 'formulario29' }];
    }
    const declarado = d.status === 'Declarado' || d.status === 'Pagado';
    const contabilizado = c.vouchers.some(v => v.status !== 'Anulado' && v.origin === 'F29' && (v.period || String(v.date || '').slice(0, 7)) === c.periodo);
    const out: Hallazgo[] = [];
    if (!declarado) out.push({ ...base(f29, 'estado', c), estado: vencido ? 'DIFERENCIA' : 'OBSERVACION', titulo: vencido ? `F29 de ${nombreMes(c.periodo)} vencido en estado ${d.status}` : `F29 de ${nombreMes(c.periodo)} en estado ${d.status}`, detalle: vencido ? 'Si ya lo presentaste en el SII, márcalo como declarado. Si no, presenta cuanto antes.' : 'Revisa y presenta antes del vencimiento. La presentación la hace una persona en el SII.', cifras: [], evidencia: [evPlazo, { tipo: 'F29', ref: `F29 ${nombreMes(c.periodo)} (${d.status})`, modulo: 'formulario29' }], devolverA: 'tributario', modulo: 'formulario29' });
    else out.push({ ...base(f29, 'estado', c), estado: 'OK', titulo: `F29 de ${nombreMes(c.periodo)} ${d.status === 'Pagado' ? 'pagado' : 'declarado'}`, detalle: d.folioSII ? `Folio SII ${d.folioSII}.` : 'Declarado según Gest_OK.', cifras: [], evidencia: [{ tipo: 'F29', ref: `F29 ${nombreMes(c.periodo)} (${d.status})`, modulo: 'formulario29' }], devolverA: 'tributario', modulo: 'formulario29' });
    if (declarado && !contabilizado) out.push({ ...base(f29, 'contabilizado', c), estado: 'OBSERVACION', titulo: 'F29 declarado sin contabilizar', detalle: 'Falta el comprobante del F29 (cierre de IVA, PPM y retenciones del mes).', cifras: [], evidencia: [{ tipo: 'F29', ref: `F29 ${nombreMes(c.periodo)} (${d.status})`, modulo: 'formulario29' }], devolverA: 'tributario', modulo: 'formulario29' });
    return out;
  },
};

// 2 · DJ de renta: cuadratura del año hasta el mes ---------------------------------------------------------------
const ddjj: Habilidad = {
  id: 'ddjj.anual', version: 2, agente: 'tributario', nombre: 'DJ 1887 y 1879 del año',
  descripcion: 'Al cierre (se revisa en diciembre): meses del año en que las retenciones no cuadran entre su origen, el F29 y la contabilidad. Es lo que el SII cruza en marzo.',
  ejecutar(c) {
    // Las DJ son anuales: se revisan al cierre del año, no mes a mes.
    if (c.periodo.slice(5, 7) !== '12') return [];
    const anio = Number(c.periodo.slice(0, 4));
    const p = c.parametrosF29 || {};
    const out: Hallazgo[] = [];
    const tramo = (tipo: '1887' | '1879') => {
      const cta = c.accounts.find(a => a.id === (tipo === '1887' ? p.impuestoUnicoAccountId : p.retencionHonorariosAccountId));
      const r = tipo === '1887'
        ? cuadratura1887(anio, c.liquidaciones.filter(s => s.estado !== 'BORRADOR'), c.f29, c.vouchers, cta)
        : cuadratura1879(anio, c.rcv, c.f29, c.vouchers, cta);
      const filas = r.filas.filter(f => f.periodo <= c.periodo);
      if (!filas.some(f => f.origen || f.f29 || f.contabilidad)) return;
      const malos = filas.filter(f => !f.cuadra);
      const origen = filas.reduce((s, f) => s + f.origen, 0);
      out.push(malos.length
        ? { ...base(ddjj, tipo, c), estado: 'OBSERVACION', titulo: `DJ ${tipo} ${anio}: ${malos.length} mes(es) sin cuadrar`, detalle: `Corrige antes de marzo: la DJ ${tipo} se cruza con los F29 del año.${cta ? '' : ' Falta definir la cuenta en los parámetros del F29, por eso no se comparó con la contabilidad.'}`, cifras: [{ etiqueta: 'Retenido en el año según origen', valor: origen, fuente: tipo === '1887' ? 'Liquidaciones aprobadas' : 'Boletas del RCV' }, { cantidad: true, etiqueta: 'Meses sin cuadrar', valor: malos.length, fuente: `Cuadratura DJ ${tipo}` }], evidencia: malos.slice(0, 12).map(f => ({ tipo: 'F29' as const, ref: `${nombreMes(f.periodo)}: origen ${f.origen.toLocaleString('es-CL')}, F29 ${f.f29 === null ? 'sin F29' : f.f29.toLocaleString('es-CL')}${f.contabilidad === null ? '' : `, contabilidad ${f.contabilidad.toLocaleString('es-CL')}`}`, modulo: 'ddjj' })), devolverA: 'tributario', modulo: 'ddjj' }
        : { ...base(ddjj, tipo, c), estado: 'OK', titulo: `DJ ${tipo} ${anio}: el año cuadra`, detalle: 'Origen, F29 y contabilidad coinciden en todos los meses.', cifras: [{ etiqueta: 'Retenido en el año según origen', valor: origen, fuente: tipo === '1887' ? 'Liquidaciones aprobadas' : 'Boletas del RCV' }], evidencia: [], devolverA: 'tributario', modulo: 'ddjj' });
    };
    tramo('1887'); tramo('1879');
    return out;
  },
};

// 3 · Depreciación del ejercicio (al cierre) ----------------------------------------------------------------------
const depreciacion: Habilidad = {
  id: 'cierre.depreciacion', version: 1, agente: 'tributario', nombre: 'Depreciación del ejercicio',
  descripcion: 'Al revisar diciembre: si la empresa tiene activo fijo, que esté contabilizada la depreciación del año.',
  ejecutar(c) {
    if (c.periodo.slice(5, 7) !== '12' || !c.activosFijos?.length) return [];
    const anio = c.periodo.slice(0, 4);
    const v = c.vouchers.find(x => x.status !== 'Anulado' && x.origin === 'ACTIVO_FIJO' && String(x.date || '').startsWith(anio));
    return [v
      ? { ...base(depreciacion, 'anio', c), estado: 'OK', titulo: `Depreciación ${anio} contabilizada`, detalle: `Comprobante N° ${v.voucherNumber}.`, cifras: [], evidencia: [{ tipo: 'COMPROBANTE', ref: `Comprobante N° ${v.voucherNumber}`, modulo: 'vouchers' }], devolverA: 'tributario', modulo: 'activoFijo' }
      : { ...base(depreciacion, 'anio', c), estado: 'OBSERVACION', titulo: `Depreciación ${anio} sin contabilizar`, detalle: 'Calcúlala y centralízala desde Propiedad, planta y equipos antes de cerrar el año.', cifras: [{ cantidad: true, etiqueta: 'Bienes registrados', valor: c.activosFijos.length, fuente: 'Activo fijo' }], evidencia: [], devolverA: 'tributario', modulo: 'activoFijo' }];
  },
};

// 4 · Registros tributarios de rentas empresariales (Res. Ex. SII N°19/2021) --------------------------------------
const registrosRes19: Habilidad = {
  id: 'res19.registros', version: 1, agente: 'tributario', nombre: 'Registros de rentas empresariales (Res. 19)',
  descripcion: 'De diciembre a abril: qué registros (RAI, DDAN, REX, SAC, RLI y anexos) se exigen a la empresa según su régimen y si faltan respuestas del año. Avisa; no bloquea.',
  ejecutar(c) {
    const mes = Number(c.periodo.slice(5, 7));
    if (!(mes === 12 || mes <= 4)) return [];
    const anio = mes === 12 ? Number(c.periodo.slice(0, 4)) : Number(c.periodo.slice(0, 4)) - 1;
    const regimen = regimenRes19(c.regimenTributario);
    if (regimen === 'PRESUNTA' || regimen === '14D8') return [];
    const ev = { tipo: 'PARAMETRO' as const, ref: `Registros tributarios (Res. 19), año comercial ${anio}`, modulo: 'registrosRes19' };
    if (regimen === 'SIN_DEFINIR') {
      return [{ ...base(registrosRes19, `regimen-${anio}`, c), estado: 'OBSERVACION', titulo: 'Falta definir el régimen tributario de la empresa', detalle: 'Sin régimen no se sabe qué registros de rentas empresariales se exigen para el F22.', cifras: [], evidencia: [ev], devolverA: 'tributario', modulo: 'registrosRes19' }];
    }
    const resp = { ...RESPUESTAS_VACIAS, ...(c.res19PorAnio?.[anio] || {}) } as any;
    const faltan = preguntasDelRegimen(regimen).filter(p => resp[p.id] === null);
    const exigibles = evaluarRegistrosRes19(regimen, resp).filter(e => e.estado === 'EXIGIBLE');
    const out: Hallazgo[] = [];
    if (faltan.length) out.push({ ...base(registrosRes19, `preguntas-${anio}`, c), estado: 'OBSERVACION', titulo: `Registros ${anio}: faltan ${faltan.length} respuesta(s) del año`, detalle: 'Con esas respuestas el sistema sabe si la empresa se libera de RAI, DDAN y REX y qué anexos debe llevar.', cifras: [{ cantidad: true, etiqueta: 'Preguntas sin responder', valor: faltan.length, fuente: 'Registros tributarios (Res. 19)' }], evidencia: faltan.map(p => ({ ...ev, ref: p.texto })), devolverA: 'tributario', modulo: 'registrosRes19' });
    out.push({ ...base(registrosRes19, `exigibles-${anio}`, c), estado: exigibles.length ? 'OBSERVACION' : 'OK', titulo: exigibles.length ? `Registros ${anio}: ${exigibles.length} exigible(s) para el F22 (${NOMBRE_REGIMEN_RES19[regimen]})` : `Registros ${anio}: nada exigible`, detalle: 'Se confeccionan antes de presentar el F22, con nombre, RUT y firma del representante y del contador, y fecha.', cifras: [{ cantidad: true, etiqueta: 'Registros exigibles', valor: exigibles.length, fuente: 'Registros tributarios (Res. 19)' }], evidencia: exigibles.map(e => ({ ...ev, ref: `${e.nombre} (${e.anexo})${e.faltaResponder ? ' · provisorio' : ''}` })), devolverA: 'tributario', modulo: 'registrosRes19' });
    return out;
  },
};

export const HABILIDADES_TRIBUTARIO: Habilidad[] = [f29, ddjj, depreciacion, registrosRes19];
