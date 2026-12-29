// REVISOR · Controles fijos (habilidades versionadas).
// Cada control usa solo datos de Gest_OK y cálculos ya probados. Si le falta un dato, lo dice (SIN_DATOS).
// Para mejorar un control: se corrige aquí y se sube su versión. La bitácora guarda qué versión revisó cada mes.
import type { ContextoRevision, Evidencia, Habilidad, Hallazgo } from '../nucleo/tipos';
import { ivaRcvMes } from './ivaRcv';
import { ORIGEN_APERTURA, ORIGEN_CIERRE } from '../../utils/cierreAnio';
import { cuadratura1879, cuadratura1887 } from '../../utils/cuadraturaRetenciones';
import { cuentasSinRubro } from '../../utils/ifrsClassification';
import { resumenCuentas } from '../../utils/analisisMensual';

import { mesSolo, nombreMes, pesos } from '../nucleo/formato';
import { cuentasBanco, conciliacionDelMes, conciliacionSinCartola, saldoAlCierre } from '../tesoreria/controles';
import { notaDescartados, separarDescartados } from '../nucleo/aprendizaje';
import { rubroSugerido } from '../../utils/ifrsClassification';
import { calcularInforme, textoDimension } from '../../utils/informeCentroCosto';
export { nombreMes };
const TOL = 1; // pesos
const MAX_EVIDENCIA = 60;

const validos = (c: ContextoRevision) => c.vouchers.filter(v => v.status !== 'Anulado');
const delPeriodo = (c: ContextoRevision) => validos(c).filter(v => (v.period || String(v.date || '').slice(0, 7)) === c.periodo);
const refComprobante = (v: any): Evidencia => ({ tipo: 'COMPROBANTE', ref: `Comprobante N° ${v.voucherNumber}`, modulo: 'vouchers' });
const refRcv = (d: any): Evidencia => ({ tipo: 'RCV', ref: `${d.tipoRegistro} tipo ${d.tipoDoc} folio ${d.folio} · ${d.razonSocialEmisor || d.rutEmisor || ''}`.trim(), modulo: 'rcv' });
const cuentaDe = (c: ContextoRevision, id?: string) => (id ? c.accounts.find(a => a.id === id) : undefined);

function base(h: Habilidad, sub: string, c: ContextoRevision): Pick<Hallazgo, 'habilidadId' | 'habilidadVersion' | 'clave'> {
  return { habilidadId: h.id, habilidadVersion: h.version, clave: `${h.id}|${c.periodo}|${sub}` };
}

/** Movimiento neto de una cuenta en el mes (debe − haber), sin aperturas, cierres anuales ni la contabilización del F29. */
function movimientoCuenta(c: ContextoRevision, cuenta: any): number {
  let s = 0;
  for (const v of delPeriodo(c)) {
    if (v.origin === ORIGEN_APERTURA || v.origin === ORIGEN_CIERRE || v.origin === 'F29') continue;
    for (const l of v.lines || []) if (l.accountId === cuenta.id || (!l.accountId && l.accountCode === cuenta.code)) s += (Number(l.debit) || 0) - (Number(l.credit) || 0);
  }
  return Math.round(s);
}

// 1 · Comprobantes cuadrados -------------------------------------------------------------------------------
const cuadratura: Habilidad = {
  id: 'libro.cuadratura', version: 1, agente: 'guardian', nombre: 'Comprobantes cuadrados',
  descripcion: 'Cada comprobante del mes suma lo mismo al debe y al haber, y el libro del año queda cuadrado hasta el cierre del mes.',
  ejecutar(c) {
    const out: Hallazgo[] = [];
    const mes = delPeriodo(c);
    if (!mes.length) return [{ ...base(cuadratura, 'mes', c), estado: 'SIN_DATOS', titulo: 'Sin comprobantes en el mes', detalle: `No hay comprobantes válidos en ${nombreMes(c.periodo)}.`, cifras: [], evidencia: [], devolverA: 'registrador', modulo: 'vouchers' }];
    const desc = mes.filter(v => {
      const d = (v.lines || []).reduce((s: number, l: any) => s + (Number(l.debit) || 0), 0);
      const h = (v.lines || []).reduce((s: number, l: any) => s + (Number(l.credit) || 0), 0);
      return Math.abs(Math.round(d) - Math.round(h)) > TOL || v.status === 'Descuadrado';
    });
    out.push(desc.length
      ? { ...base(cuadratura, 'mes', c), estado: 'DIFERENCIA', titulo: `${desc.length} comprobante(s) descuadrado(s) en el mes`, detalle: 'El debe y el haber no suman lo mismo. Corrígelos antes de cerrar el mes.', cifras: [{ cantidad: true, etiqueta: 'Comprobantes descuadrados', valor: desc.length, fuente: 'Comprobantes del mes' }], evidencia: desc.slice(0, MAX_EVIDENCIA).map(refComprobante), devolverA: 'registrador', modulo: 'vouchers' }
      : { ...base(cuadratura, 'mes', c), estado: 'OK', titulo: 'Comprobantes del mes cuadrados', detalle: `${mes.length} comprobante(s) revisado(s).`, cifras: [{ cantidad: true, etiqueta: 'Comprobantes revisados', valor: mes.length, fuente: 'Comprobantes del mes' }], evidencia: [], devolverA: 'registrador', modulo: 'vouchers' });
    // Libro del año hasta el cierre del mes
    const anio = c.periodo.slice(0, 4);
    let debe = 0, haber = 0;
    validos(c).forEach(v => {
      const p = v.period || String(v.date || '').slice(0, 7);
      if (!p.startsWith(anio) || p > c.periodo) return;
      (v.lines || []).forEach((l: any) => { debe += Number(l.debit) || 0; haber += Number(l.credit) || 0; });
    });
    const dif = Math.round(debe) - Math.round(haber);
    out.push({
      ...base(cuadratura, 'anio', c), estado: Math.abs(dif) > TOL ? 'DIFERENCIA' : 'OK',
      titulo: Math.abs(dif) > TOL ? `El libro del año no cuadra por ${pesos(dif)}` : 'Libro del año cuadrado',
      detalle: `Suma de comprobantes válidos de enero a ${mesSolo(c.periodo)} ${anio}.`,
      cifras: [{ etiqueta: 'Total debe', valor: Math.round(debe), fuente: 'Libro diario' }, { etiqueta: 'Total haber', valor: Math.round(haber), fuente: 'Libro diario' }],
      evidencia: [], devolverA: 'registrador', modulo: 'libroDiario',
    });
    return out;
  },
};

// 2 · RCV contabilizado --------------------------------------------------------------------------------------
const rcvPendiente: Habilidad = {
  id: 'rcv.contabilizado', version: 1, agente: 'guardian', nombre: 'RCV contabilizado',
  descripcion: 'Todos los documentos del RCV del mes (compras, ventas y honorarios) tienen su comprobante.',
  ejecutar(c) {
    const docs = c.rcv.filter(d => d.period === c.periodo && ['Compra', 'Venta', 'Honorario', 'Honorarios'].includes(String(d.tipoRegistro)));
    if (!docs.length) return [{ ...base(rcvPendiente, 'mes', c), estado: 'SIN_DATOS', titulo: 'Sin RCV cargado para el mes', detalle: `No hay documentos del RCV en ${nombreMes(c.periodo)}. Si la empresa tuvo movimiento, falta bajar el RCV.`, cifras: [], evidencia: [], devolverA: 'registrador', modulo: 'rcv' }];
    const pend = docs.filter(d => !d.estadoContabilizado);
    return [pend.length
      ? { ...base(rcvPendiente, 'mes', c), estado: 'OBSERVACION', titulo: `${pend.length} de ${docs.length} documento(s) del RCV sin contabilizar`, detalle: 'Sin su comprobante, los libros y el F29 no van a cuadrar con el RCV.', cifras: [{ cantidad: true, etiqueta: 'Sin contabilizar', valor: pend.length, fuente: 'RCV del mes' }, { cantidad: true, etiqueta: 'Documentos del RCV', valor: docs.length, fuente: 'RCV del mes' }], evidencia: pend.slice(0, MAX_EVIDENCIA).map(refRcv), devolverA: 'registrador', modulo: 'rcv' }
      : { ...base(rcvPendiente, 'mes', c), estado: 'OK', titulo: 'RCV del mes contabilizado', detalle: `${docs.length} documento(s) con comprobante.`, cifras: [{ cantidad: true, etiqueta: 'Documentos del RCV', valor: docs.length, fuente: 'RCV del mes' }], evidencia: [], devolverA: 'registrador', modulo: 'rcv' }];
  },
};

// 3 · IVA del RCV contra libros --------------------------------------------------------------------------------
const ivaLibros: Habilidad = {
  id: 'iva.rcv_libros', version: 1, agente: 'guardian', nombre: 'IVA del RCV contra libros',
  descripcion: 'El IVA débito y crédito del RCV del mes es igual al movimiento de las cuentas de IVA (sin la contabilización del F29).',
  ejecutar(c) {
    const iva = ivaRcvMes(c.rcv, c.periodo);
    const p = { ...(c.parametrosF29 || {}), ...(c.parametrosRcv || {}) };
    const out: Hallazgo[] = [];
    const lado = (sub: 'debito' | 'credito', cuentaId: string | undefined, rcvMonto: number, docs: number) => {
      const nombre = sub === 'debito' ? 'IVA débito' : 'IVA crédito';
      const cta = cuentaDe(c, cuentaId);
      if (!cta) { out.push({ ...base(ivaLibros, sub, c), estado: 'SIN_DATOS', titulo: `${nombre}: falta la cuenta`, detalle: `Define la cuenta de ${nombre} fiscal en los parámetros contables del RCV.`, cifras: [], evidencia: [], devolverA: 'registrador', modulo: 'rcvParams' }); return; }
      const mov = movimientoCuenta(c, cta);
      const libros = sub === 'debito' ? -mov : mov;
      if (!docs && !libros) return;
      const dif = libros - rcvMonto;
      const usoComun = sub === 'credito' && iva.usoComun > 0;
      const estado = Math.abs(dif) <= TOL ? 'OK' : usoComun ? 'OBSERVACION' : 'DIFERENCIA';
      out.push({
        ...base(ivaLibros, sub, c), estado,
        titulo: estado === 'OK' ? `${nombre}: libros igual al RCV` : `${nombre}: libros difieren del RCV en ${pesos(dif)}`,
        detalle: estado === 'OK' ? `Cuenta ${cta.code} ${cta.name}.`
          : usoComun ? `Hay IVA de uso común en el RCV; revisa si la diferencia es la parte no recuperable según el factor de proporcionalidad. Cuenta ${cta.code} ${cta.name}.`
          : `Lo contabilizado en la cuenta ${cta.code} ${cta.name} no coincide con el RCV, que es lo que manda. Busca documentos contabilizados con otro monto, en otro mes o en otra cuenta.`,
        cifras: [
          { etiqueta: `${nombre} según RCV`, valor: rcvMonto, fuente: 'RCV del mes' },
          { etiqueta: `${nombre} en libros`, valor: libros, fuente: `Mayor cuenta ${cta.code}` },
          ...(usoComun ? [{ etiqueta: 'IVA uso común en RCV', valor: iva.usoComun, fuente: 'RCV del mes' }] : []),
        ],
        evidencia: [{ tipo: 'CUENTA', ref: `Cuenta ${cta.code} ${cta.name}`, modulo: 'libroMayor' }],
        devolverA: 'registrador', modulo: 'libroMayor',
      });
    };
    lado('debito', p.ivaDebitoAccountId, iva.debito, iva.docsVenta);
    lado('credito', p.ivaCreditoAccountId, iva.credito, iva.docsCompra);
    return out;
  },
};

// 4 · IVA del RCV contra el F29 ---------------------------------------------------------------------------------
const ivaF29: Habilidad = {
  id: 'iva.rcv_f29', version: 1, agente: 'guardian', nombre: 'IVA del RCV contra el F29',
  descripcion: 'El débito y el crédito del F29 guardado en Gest_OK son los del RCV del mes.',
  ejecutar(c) {
    const iva = ivaRcvMes(c.rcv, c.periodo);
    const d = c.f29.find(x => x.period === c.periodo);
    if (!d) {
      if (!iva.docsVenta && !iva.docsCompra) return [];
      return [{ ...base(ivaF29, 'existe', c), estado: 'OBSERVACION', titulo: 'No hay F29 guardado para el mes', detalle: `El RCV de ${nombreMes(c.periodo)} tiene documentos, pero en Gest_OK no hay F29 de ese mes.`, cifras: [{ cantidad: true, etiqueta: 'Documentos del RCV', valor: iva.docsVenta + iva.docsCompra, fuente: 'RCV del mes' }], evidencia: [], devolverA: 'fiscal', modulo: 'formulario29' }];
    }
    const ev: Evidencia[] = [{ tipo: 'F29', ref: `F29 ${nombreMes(c.periodo)} (${d.status || 'sin estado'})`, modulo: 'formulario29' }];
    const out: Hallazgo[] = [];
    const deb = Math.round(Number(d.debitoFiscal?.totalDebitoFiscal) || 0);
    const difD = deb - iva.debito;
    out.push({
      ...base(ivaF29, 'debito', c), estado: Math.abs(difD) <= TOL ? 'OK' : 'DIFERENCIA',
      titulo: Math.abs(difD) <= TOL ? 'Débito del F29 igual al RCV' : `Débito del F29 difiere del RCV en ${pesos(difD)}`,
      detalle: Math.abs(difD) <= TOL ? 'Código 538.' : 'El F29 debe salir del RCV. Si hubo un ajuste manual en el F29, debe tener su respaldo.',
      cifras: [{ etiqueta: 'Débito según RCV', valor: iva.debito, fuente: 'RCV del mes' }, { etiqueta: 'Débito en F29 (538)', valor: deb, fuente: 'F29 guardado' }],
      evidencia: ev, devolverA: 'fiscal', modulo: 'formulario29',
    });
    const credMes = d.creditoFiscal?.creditoDelMes;
    if (credMes === undefined || credMes === null) {
      out.push({ ...base(ivaF29, 'credito', c), estado: 'SIN_DATOS', titulo: 'Crédito del F29 sin separar del remanente', detalle: 'El F29 guardado es de una versión anterior y no tiene el crédito del mes por separado. Vuelve a guardarlo para revisarlo.', cifras: [], evidencia: ev, devolverA: 'fiscal', modulo: 'formulario29' });
      return out;
    }
    const usoComunF29 = Math.round(Number(d.creditoFiscal?.ivaUsoComunRecuperable) || 0);
    const esperado = iva.credito + usoComunF29;
    const cred = Math.round(Number(credMes) || 0);
    const difC = cred - esperado;
    out.push({
      ...base(ivaF29, 'credito', c), estado: Math.abs(difC) <= TOL ? 'OK' : 'DIFERENCIA',
      titulo: Math.abs(difC) <= TOL ? 'Crédito del F29 igual al RCV' : `Crédito del F29 difiere del RCV en ${pesos(difC)}`,
      detalle: Math.abs(difC) <= TOL ? 'Crédito del mes, sin remanente anterior.' : 'El crédito del mes del F29 (sin remanente) no coincide con el IVA recuperable del RCV más el uso común proporcional. Si hubo un ajuste manual, debe tener su respaldo.',
      cifras: [
        { etiqueta: 'Crédito según RCV', valor: iva.credito, fuente: 'RCV del mes' },
        ...(usoComunF29 ? [{ etiqueta: 'Uso común proporcional', valor: usoComunF29, fuente: 'F29 guardado' }] : []),
        { etiqueta: 'Crédito del mes en F29', valor: cred, fuente: 'F29 guardado' },
      ],
      evidencia: ev, devolverA: 'fiscal', modulo: 'formulario29',
    });
    return out;
  },
};

// 5 · Remuneraciones centralizadas ---------------------------------------------------------------------------
const remuneraciones: Habilidad = {
  id: 'sueldos.centralizacion', version: 1, agente: 'guardian', nombre: 'Remuneraciones centralizadas',
  descripcion: 'Las liquidaciones del mes están aprobadas y centralizadas en un comprobante.',
  ejecutar(c) {
    const slips = c.liquidaciones.filter(s => s.period === c.periodo);
    if (!slips.length) return [];
    const borr = slips.filter(s => s.estado === 'BORRADOR');
    const aprob = slips.length - borr.length;
    const centr = delPeriodo(c).filter(v => v.origin === 'REMUNERACIONES');
    const out: Hallazgo[] = [];
    if (borr.length) out.push({ ...base(remuneraciones, 'borradores', c), estado: 'OBSERVACION', titulo: `${borr.length} liquidación(es) en borrador`, detalle: 'Las liquidaciones en borrador no entran a la centralización, a Previred ni a la DJ 1887.', cifras: [{ cantidad: true, etiqueta: 'En borrador', valor: borr.length, fuente: 'Liquidaciones del mes' }], evidencia: borr.slice(0, MAX_EVIDENCIA).map(s => ({ tipo: 'LIQUIDACION' as const, ref: `Liquidación de ${s.employeeName || s.employeeRut}`, modulo: 'liquidaciones' })), devolverA: 'fiscal', modulo: 'liquidaciones' });
    out.push(aprob && !centr.length
      ? { ...base(remuneraciones, 'centralizacion', c), estado: 'OBSERVACION', titulo: 'Remuneraciones sin centralizar', detalle: `Hay ${aprob} liquidación(es) aprobada(s) y ningún comprobante de remuneraciones en el mes.`, cifras: [{ cantidad: true, etiqueta: 'Liquidaciones aprobadas', valor: aprob, fuente: 'Liquidaciones del mes' }], evidencia: [], devolverA: 'registrador', modulo: 'centralizaciones' }
      : { ...base(remuneraciones, 'centralizacion', c), estado: 'OK', titulo: 'Remuneraciones centralizadas', detalle: centr.length ? centr.map(v => `Comprobante N° ${v.voucherNumber}`).join(', ') : 'Sin liquidaciones aprobadas.', cifras: [{ cantidad: true, etiqueta: 'Liquidaciones aprobadas', valor: aprob, fuente: 'Liquidaciones del mes' }], evidencia: centr.slice(0, MAX_EVIDENCIA).map(refComprobante), devolverA: 'registrador', modulo: 'centralizaciones' });
    return out;
  },
};

// 6 y 7 · Retenciones: liquidaciones / boletas vs F29 vs contabilidad ------------------------------------------
function retencion(h: Habilidad, c: ContextoRevision, tipo: '1887' | '1879'): Hallazgo[] {
  const anio = Number(c.periodo.slice(0, 4));
  const cuentaId = tipo === '1887' ? c.parametrosF29?.impuestoUnicoAccountId : c.parametrosF29?.retencionHonorariosAccountId;
  const cta = cuentaDe(c, cuentaId);
  const r = tipo === '1887'
    ? cuadratura1887(anio, c.liquidaciones.filter(s => s.estado !== 'BORRADOR'), c.f29, c.vouchers, cta)
    : cuadratura1879(anio, c.rcv, c.f29, c.vouchers, cta);
  const fila = r.filas.find(f => f.periodo === c.periodo);
  if (!fila || (!fila.origen && !fila.f29 && !fila.contabilidad)) return [];
  const nombre = tipo === '1887' ? 'Impuesto único' : 'Retención de honorarios';
  const etiquetaOrigen = tipo === '1887' ? 'Según liquidaciones' : 'Según boletas del RCV';
  const codigo = tipo === '1887' ? '48' : '151';
  const cifras = [
    { etiqueta: etiquetaOrigen, valor: fila.origen, fuente: tipo === '1887' ? 'Liquidaciones aprobadas' : 'RCV del mes' },
    ...(fila.f29 !== null ? [{ etiqueta: `F29 código ${codigo}`, valor: fila.f29, fuente: 'F29 guardado' }] : []),
    ...(fila.contabilidad !== null && cta ? [{ etiqueta: `Cuenta ${cta.code}`, valor: fila.contabilidad, fuente: `Mayor cuenta ${cta.code}` }] : []),
  ];
  const sinCuenta = !cta ? ` Falta definir la cuenta de ${nombre.toLowerCase()} en los parámetros del F29, por eso no se comparó con la contabilidad.` : '';
  const estado = fila.faltaF29 ? 'OBSERVACION' : fila.cuadra ? (cta ? 'OK' : 'OBSERVACION') : 'DIFERENCIA';
  return [{
    ...base(h, 'mes', c), estado,
    titulo: fila.faltaF29 ? `${nombre}: no hay F29 guardado` : fila.cuadra ? `${nombre}: cuadra` : `${nombre}: no cuadra`,
    detalle: (fila.cuadra ? `Origen, F29 y contabilidad coinciden.` : `Corrígelo en el mes: a fin de año esta diferencia aparece al cruzar la DJ ${tipo} con el F29.`) + sinCuenta,
    cifras, evidencia: [{ tipo: 'F29', ref: `F29 de ${nombreMes(c.periodo)}, código ${codigo}`, modulo: 'formulario29' }],
    devolverA: 'fiscal', modulo: 'ddjj',
  }];
}
const ret1887: Habilidad = { id: 'retenciones.1887', version: 2, agente: 'guardian', nombre: 'Impuesto único: liquidaciones contra F29 (código 48)', descripcion: 'El impuesto único de las liquidaciones es igual al código 48 del F29 y a lo contabilizado.', ejecutar: c => retencion(ret1887, c, '1887') };
const ret1879: Habilidad = { id: 'retenciones.1879', version: 2, agente: 'guardian', nombre: 'Retención de honorarios: boletas contra F29 (código 151)', descripcion: 'La retención de las boletas del RCV es igual al código 151 del F29 y a lo contabilizado.', ejecutar: c => retencion(ret1879, c, '1879') };

// 8 · Rubro IFRS de las cuentas usadas ------------------------------------------------------------------------
/** Rubros "de descarte" a los que el sistema manda una cuenta cuando no la puede deducir con seguridad. */
const RUBROS_GENERICOS = new Set(['1105', '2105', '2303', 'GASTO_ADM']);

const rubros: Habilidad = {
  id: 'ifrs.rubros', version: 2, agente: 'guardian', nombre: 'Rubro IFRS de las cuentas',
  descripcion: 'Cuentas con movimiento en el año, sin rubro asignado, cuyo rubro el sistema no puede deducir con seguridad (las manda a un rubro genérico). Las demás se clasifican bien solas.',
  ejecutar(c) {
    const anio = c.periodo.slice(0, 4);
    const usadas = new Set<string>();
    validos(c).forEach(v => {
      const p = v.period || String(v.date || '').slice(0, 7);
      if (!p.startsWith(anio) || p > c.periodo) return;
      (v.lines || []).forEach((l: any) => { if ((Number(l.debit) || 0) || (Number(l.credit) || 0)) { if (l.accountId) usadas.add(l.accountId); if (l.accountCode) usadas.add(l.accountCode); } });
    });
    const { vigentes: sin, descartados } = separarDescartados(c, rubros.id,
      cuentasSinRubro(c.accounts).filter(a => (usadas.has(a.id) || usadas.has(a.code)) && RUBROS_GENERICOS.has(rubroSugerido(a))), a => a.id);
    return [sin.length
      ? { ...base(rubros, 'anio', c), estado: 'OBSERVACION', titulo: `${sin.length} cuenta(s) con rubro IFRS dudoso`, detalle: `El sistema no puede deducir su rubro y las presenta en un rubro genérico (otros activos, otros pasivos, otras reservas o gastos de administración). Asígnalo en el plan de cuentas o márcala "no corresponde" si el genérico está bien.${notaDescartados(descartados.length)}`, cifras: [{ cantidad: true, etiqueta: 'Cuentas sin rubro', valor: sin.length, fuente: 'Plan de cuentas' }], evidencia: sin.slice(0, MAX_EVIDENCIA).map(a => ({ tipo: 'CUENTA' as const, ref: `Cuenta ${a.code} ${a.name} → hoy en ${rubroSugerido(a)}`, modulo: 'accounts', clave: a.id })), devolverA: 'fiscal', modulo: 'accounts' }
      : { ...base(rubros, 'anio', c), estado: 'OK', titulo: 'Rubros IFRS claros', detalle: `${usadas.size ? 'Las cuentas usadas en el año tienen rubro asignado o el sistema lo deduce con seguridad.' : 'Sin cuentas con movimiento.'}${notaDescartados(descartados.length)}`, cifras: [], evidencia: [], devolverA: 'fiscal', modulo: 'accounts' }];
  },
};

// 9 · Meses compuestos que cambiaron -------------------------------------------------------------------------
const compuestos: Habilidad = {
  id: 'analisis.compuestos', version: 1, agente: 'guardian', nombre: 'Análisis de cuentas: meses compuestos',
  descripcion: 'Los meses ya compuestos en el análisis de cuentas no cambiaron después de componerlos.',
  ejecutar(c) {
    if (!c.cierresAnalisis || !c.pareos) return [{ ...base(compuestos, 'anio', c), estado: 'SIN_DATOS', titulo: 'No se pudo leer el análisis de cuentas', detalle: 'Faltan los calces o los meses compuestos de la empresa.', cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'analisisCuentas' }];
    const anio = Number(c.periodo.slice(0, 4));
    const conCierre = new Set(c.cierresAnalisis.filter(x => String(x.periodo || '').startsWith(`${anio}-`)).map(x => x.accountId));
    if (!conCierre.size) return [];
    const res = resumenCuentas({ vouchers: c.vouchers, matches: c.pareos, accounts: c.accounts.filter(a => conCierre.has(a.id)), cierres: c.cierresAnalisis, anio, hastaMes: Number(c.periodo.slice(5, 7)) });
    const cambiaron = res.filter(r => r.revisar.length);
    return [cambiaron.length
      ? { ...base(compuestos, 'anio', c), estado: 'OBSERVACION', titulo: `${cambiaron.length} cuenta(s) con meses compuestos que cambiaron`, detalle: 'Después de componer el mes se agregó, modificó o anuló un movimiento. Revisa y vuelve a componer.', cifras: [{ cantidad: true, etiqueta: 'Cuentas por revisar', valor: cambiaron.length, fuente: 'Análisis de cuentas' }], evidencia: cambiaron.slice(0, MAX_EVIDENCIA).map(r => ({ tipo: 'ANALISIS' as const, ref: `Cuenta ${r.code} ${r.name}: ${r.revisar.map(nombreMes).join(', ')}`, modulo: 'analisisCuentas' })), devolverA: 'cuadrador', modulo: 'analisisCuentas' }
      : { ...base(compuestos, 'anio', c), estado: 'OK', titulo: 'Meses compuestos sin cambios', detalle: `${conCierre.size} cuenta(s) con meses compuestos en ${anio}.`, cifras: [{ cantidad: true, etiqueta: 'Cuentas compuestas', valor: conCierre.size, fuente: 'Análisis de cuentas' }], evidencia: [], devolverA: 'cuadrador', modulo: 'analisisCuentas' }];
  },
};

// 10 · Banco contra mayor -------------------------------------------------------------------------------------
const bancoMayor: Habilidad = {
  id: 'banco.mayor', version: 2, agente: 'guardian', nombre: 'Banco contra mayor',
  descripcion: 'Cada banco tiene su conciliación del mes cuadrada y el mayor no cambió después de conciliar.',
  ejecutar(c) {
    if (!c.conciliaciones) return [{ ...base(bancoMayor, 'todas', c), estado: 'SIN_DATOS', titulo: 'No se pudieron leer las conciliaciones', detalle: 'Faltan las conciliaciones bancarias de la empresa.', cifras: [], evidencia: [], devolverA: 'cuadrador', modulo: 'conciliacionBancaria' }];
    const out: Hallazgo[] = [];
    for (const cta of cuentasBanco(c)) {
      const r = conciliacionDelMes(c, cta);
      const libro = saldoAlCierre(c, cta);
      const ev: Evidencia[] = [{ tipo: 'CUENTA', ref: `Conciliación ${cta.code} ${cta.name} de ${nombreMes(c.periodo)}`, modulo: 'conciliacionBancaria' }];
      if (r && conciliacionSinCartola(r)) {
        out.push({ ...base(bancoMayor, cta.id, c), estado: 'OBSERVACION', titulo: `${cta.name}: conciliación sin cartola`, detalle: `La conciliación de ${nombreMes(c.periodo)} está creada pero no tiene la cartola cargada; no se puede comparar el banco con el mayor.`, cifras: [{ etiqueta: 'Saldo en libros', valor: libro, fuente: `Mayor cuenta ${cta.code}` }], evidencia: ev, devolverA: 'cuadrador', modulo: 'conciliacionBancaria' });
        continue;
      }
      if (!r) {
        const mov = delPeriodo(c).some(v => (v.lines || []).some((l: any) => l.accountId === cta.id));
        if (!mov && !libro) continue;
        out.push({ ...base(bancoMayor, cta.id, c), estado: 'OBSERVACION', titulo: `${cta.name}: sin conciliación del mes`, detalle: 'El banco tiene saldo o movimiento y no está conciliado.', cifras: [{ etiqueta: 'Saldo en libros', valor: libro, fuente: `Mayor cuenta ${cta.code}` }], evidencia: [{ tipo: 'CUENTA', ref: `Cuenta ${cta.code} ${cta.name}`, modulo: 'conciliacionBancaria' }], devolverA: 'cuadrador', modulo: 'conciliacionBancaria' });
        continue;
      }
      const dif = Math.round(Number(r.difference) || 0);
      const guardado = Math.round(Number(r.bookFinalBalance) || 0);
      if (r.status === 'Descuadrado' || Math.abs(dif) > TOL) {
        out.push({ ...base(bancoMayor, cta.id, c), estado: 'DIFERENCIA', titulo: `${cta.name}: conciliación descuadrada en ${pesos(dif)}`, detalle: 'La diferencia de la conciliación debe quedar en cero o explicada antes de cerrar el mes.', cifras: [{ etiqueta: 'Saldo cartola', valor: Math.round(Number(r.bankFinalBalance) || 0), fuente: 'Cartola del mes' }, { etiqueta: 'Saldo libros al conciliar', valor: guardado, fuente: 'Conciliación guardada' }, { etiqueta: 'Diferencia', valor: dif, fuente: 'Conciliación guardada' }], evidencia: ev, devolverA: 'cuadrador', modulo: 'conciliacionBancaria' });
      } else if (Math.abs(libro - guardado) > TOL) {
        out.push({ ...base(bancoMayor, cta.id, c), estado: 'OBSERVACION', titulo: `${cta.name}: el mayor cambió después de conciliar`, detalle: 'El saldo de libros guardado en la conciliación no es el del mayor de hoy: se agregó, modificó o anuló un movimiento del banco después de conciliar, o la conciliación se guardó antes de la corrección del cálculo del saldo (v1.42.0, que ahora parte desde la apertura). Abre la conciliación del mes y vuelve a guardarla.', cifras: [{ etiqueta: 'Saldo libros al conciliar', valor: guardado, fuente: 'Conciliación guardada' }, { etiqueta: 'Saldo libros hoy', valor: libro, fuente: `Mayor cuenta ${cta.code}` }], evidencia: ev, devolverA: 'cuadrador', modulo: 'conciliacionBancaria' });
      } else {
        out.push({ ...base(bancoMayor, cta.id, c), estado: 'OK', titulo: `${cta.name}: conciliado`, detalle: r.cerrada ? 'Conciliación cuadrada y cerrada.' : 'Conciliación cuadrada.', cifras: [{ etiqueta: 'Saldo libros', valor: libro, fuente: `Mayor cuenta ${cta.code}` }], evidencia: ev, devolverA: 'cuadrador', modulo: 'conciliacionBancaria' });
      }
    }
    return out;
  },
};

// 11 · Variaciones de gasto por centro de costo, ítem y análisis propios (tabla dinámica) ------------------------
// Compara el mes con el promedio de los meses anteriores del año que tienen gasto. Avisa solo si la diferencia es
// de al menos 30% y pesa al menos el 3% del gasto clasificado del mes (para no llenar de ruido).
export function variacionesDelMes(c: ContextoRevision, propias: string[] = []) {
  const anio = Number(c.periodo.slice(0, 4)); const mes = Number(c.periodo.slice(5, 7)) - 1;
  if (mes < 3) return { evaluado: false, items: [] as any[] };
  const dims = ['CC', 'ITEM', ...propias.map(p => `PROPIO:${p}`)];
  const items: { dim: string; clave: string; nombre: string; mes: number; promedio: number; dif: number; pct: number }[] = [];
  for (const d of dims) {
    const r = calcularInforme(c.vouchers as any, c.accounts as any, {}, { anio, alcance: 'GASTO', filas: d, apertura: '', filtroDim: '', filtroValores: [], soloClasificadas: true }, propias);
    const totalMes = Math.abs(r.totalMeses[mes]);
    r.grupos.forEach(g => {
      const previos = g.meses.slice(0, mes).filter(x => x !== 0);
      if (previos.length < 3) return;
      const promedio = previos.reduce((t, x) => t + x, 0) / previos.length;
      const actual = g.meses[mes]; const dif = actual - promedio;
      if (!promedio) return;
      const pct = dif / Math.abs(promedio);
      if (Math.abs(pct) >= 0.3 && Math.abs(dif) >= 0.03 * totalMes) items.push({ dim: d, clave: g.clave, nombre: g.nombre, mes: actual, promedio, dif, pct });
    });
  }
  return { evaluado: true, items: items.sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif)) };
}

const variaciones: Habilidad = {
  id: 'gestion.variaciones', version: 1, agente: 'guardian', nombre: 'Variaciones fuera de lo normal',
  descripcion: 'Centros de costo, ítems de gasto y análisis propios cuyo gasto del mes se aleja 30% o más de su promedio del año (y pesa al menos 3% del gasto clasificado del mes).',
  ejecutar(c) {
    const propias: string[] = c.columnasPropias || [];
    const r = variacionesDelMes(c, propias);
    if (!r.evaluado) return [{ ...base(variaciones, 'mes', c), estado: 'SIN_DATOS', titulo: 'Aún no hay meses suficientes para comparar', detalle: 'Se compara desde abril, con el promedio de al menos 3 meses anteriores del año.', cifras: [], evidencia: [], devolverA: 'guardian', modulo: 'informeCentroCosto' }];
    const { vigentes, descartados } = separarDescartados(c, variaciones.id, r.items, x => `${x.dim}|${x.clave}`);
    if (!vigentes.length) return [{ ...base(variaciones, 'mes', c), estado: 'OK', titulo: 'Gasto del mes dentro de lo normal', detalle: `Ningún centro de costo, ítem o análisis propio se aleja 30% o más de su promedio en ${nombreMes(c.periodo)}.${notaDescartados(descartados.length)}`, cifras: [], evidencia: [], devolverA: 'guardian', modulo: 'informeCentroCosto' }];
    return [{ ...base(variaciones, 'mes', c), estado: 'OBSERVACION',
      titulo: `${vigentes.length} variación(es) de gasto fuera de lo normal en ${nombreMes(c.periodo)}`,
      detalle: `Puede ser un gasto real distinto, un error de clasificación o un registro faltante. Revísalo en la tabla dinámica por análisis.${notaDescartados(descartados.length)}`,
      cifras: [{ cantidad: true, etiqueta: 'Variaciones', valor: vigentes.length, fuente: 'Tabla dinámica (gastos clasificados)' }],
      evidencia: vigentes.slice(0, MAX_EVIDENCIA).map(x => ({ tipo: 'ANALISIS' as const, ref: `${textoDimension(x.dim, propias)} ${x.nombre}: ${pesos(x.mes)} vs promedio ${pesos(Math.round(x.promedio))} (${x.pct > 0 ? '+' : ''}${Math.round(x.pct * 100)}%)`, modulo: 'informeCentroCosto', clave: `${x.dim}|${x.clave}` })),
      devolverA: 'guardian', modulo: 'informeCentroCosto' }];
  },
};


// 12 · Caja y bancos con saldo acreedor --------------------------------------------------------------------------
const cajaNegativa: Habilidad = {
  id: 'saldos.caja_banco', version: 1, agente: 'guardian', nombre: 'Caja y bancos con saldo al revés',
  descripcion: 'Al cierre del mes, una caja no puede quedar con saldo acreedor (salió más plata de la que había). Un banco con saldo acreedor se avisa: puede ser sobregiro o cheques girados no cobrados.',
  ejecutar(c) {
    const bancos = new Set(cuentasBanco(c).map(a => a.id));
    const cajas = c.accounts.filter(a => a.isImputable !== false && !bancos.has(a.id) && /^1/.test(String(a.code || '').replace(/\D/g, '')) && /\b(caja|fondo fijo)\b/i.test(String(a.name || '')));
    const out: Hallazgo[] = [];
    for (const cta of [...cajas, ...c.accounts.filter(a => bancos.has(a.id))]) {
      const saldo = saldoAlCierre(c, cta);
      if (saldo >= 0) continue;
      const esCaja = !bancos.has(cta.id);
      out.push({ ...base(cajaNegativa, cta.id, c), estado: esCaja ? 'DIFERENCIA' : 'OBSERVACION',
        titulo: `${cta.name}: saldo acreedor al cierre`,
        detalle: esCaja ? 'Una caja no puede tener saldo negativo: falta registrar un ingreso o hay un egreso de más. Revisa el mayor de la cuenta.' : 'El banco quedó con saldo acreedor en libros: si no hay sobregiro, revisa la conciliación (cheques girados no cobrados o un pago registrado dos veces).',
        cifras: [{ etiqueta: 'Saldo al cierre', valor: saldo, fuente: `Mayor cuenta ${cta.code}` }],
        evidencia: [{ tipo: 'CUENTA', ref: `Cuenta ${cta.code} ${cta.name}`, modulo: 'libroMayor' }],
        devolverA: 'cuadrador', modulo: esCaja ? 'libroMayor' : 'conciliacionBancaria' });
    }
    return out;
  },
};


// 13 · Comprobantes con fecha de un mes y período de otro -------------------------------------------------------
const periodoFecha: Habilidad = {
  id: 'comprobantes.periodo_fecha', version: 1, agente: 'guardian', nombre: 'Fecha y período del mismo mes',
  descripcion: 'Todo comprobante debe tener la fecha dentro de su período. Uno con fecha de mayo y período de abril se cuenta en abril en la contabilidad y en mayo en el banco, y descuadra la conciliación y los informes por mes.',
  ejecutar(c) {
    const malos = c.vouchers.filter((v: any) => v.status !== 'Anulado' && v.period && /^\d{4}-\d{2}-\d{2}/.test(String(v.date || '')) && String(v.date).slice(0, 7) !== v.period
      && (v.period === c.periodo || String(v.date).slice(0, 7) === c.periodo));
    if (!malos.length) return [{ ...base(periodoFecha, 'ok', c), estado: 'OK', titulo: 'Fechas y períodos coinciden', detalle: 'Todos los comprobantes del mes tienen la fecha dentro de su período.', cifras: [], evidencia: [], devolverA: 'guardian', modulo: 'libroDiario' }];
    return [{ ...base(periodoFecha, 'malos', c), estado: 'DIFERENCIA', titulo: `${malos.length} comprobante(s) con fecha y período de meses distintos`,
      detalle: 'Corrígelos en Conciliación Bancaria › Diagnóstico mes a mes › "Revisar y corregir": pasan al período de su fecha, sin cambiar montos ni cuentas.',
      cifras: [{ cantidad: true, etiqueta: 'Comprobantes', valor: malos.length, fuente: 'Libro diario' }],
      evidencia: malos.slice(0, 20).map((v: any) => ({ tipo: 'COMPROBANTE' as const, ref: `N° ${v.voucherNumber}: fecha ${String(v.date).slice(0, 10).split('-').reverse().join('/')}, período ${String(v.period).slice(5, 7)}/${String(v.period).slice(0, 4)}`, modulo: 'libroDiario' })),
      devolverA: 'registrador', modulo: 'conciliacionBancaria' }];
  },
};

export const CONTROLES_REVISOR: Habilidad[] = [cuadratura, periodoFecha, rcvPendiente, ivaLibros, ivaF29, bancoMayor, cajaNegativa, remuneraciones, ret1887, ret1879, rubros, compuestos, variaciones];
