import React, { useEffect, useMemo, useState } from 'react';
import { DetalleCmPpm } from './DetalleCmPpm';
import { ipcPuntosOficial } from '../utils/ipcOficial';
import { ipcMensualOficial } from '../utils/chileanEconomicIndicators';
import { factoresActualizacion, calcularCmPpm } from '../utils/ppmActualizado';
import { InputNumeroCL } from './ui/NumeroCL';
import { collection, doc, getDoc, getDocs, onSnapshot, setDoc } from 'firebase/firestore';
import { calcularDepreciacion, factorCM, regimenAplicaCM } from '../utils/depreciacion';
import { ActivoContable, propuestaRLI } from '../utils/activoFijoContable';
import { SaldosApertura, faltaAnioAnterior, propuestaAnioAnterior } from '../utils/gestRta/apertura';
import { PedirAnioAnterior, SaldosAperturaForm } from './SaldosAperturaForm';
import DeterminacionRentaPrintModal from './DeterminacionRentaPrintModal';
import { documentosRenta } from '../utils/determinacionesRenta';
import { Plus, Trash2, Save, Download, Printer, AlertTriangle } from 'lucide-react';
import { db, auth } from '../lib/firebase';
import type { Company, ChartOfAccount, Voucher } from '../types';
import { getNaturaleza } from '../utils/ifrsClassification';
import {
  AjusteRenta, ID_AJUSTE_CPT_AF, AJUSTES_SUGERIDOS, NOMBRE_REGIMEN, RegimenRenta, HojaRenta, ResultadoRenta, tasaIdpcSugerida,
  calcularRenta, datosContablesDelAnio, hojaInicial, normalizarRegimen, movimientoCuentaDelAnio, sugerirCuentaPpm, esquemaAnexo2,
} from '../utils/rentaAnual';

interface Props {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  vouchers: Voucher[];
  soloLectura?: boolean;
  /** Uso dentro de Gest_Rta: año y régimen los fija Gest_Rta y se ocultan sus selectores. */
  anioControlado?: number;
  regimenControlado?: RegimenRenta;
  embebido?: boolean;
  /** Entrega el resultado (RLI, IDPC, CPT…) a quien lo contiene, para los registros empresariales. */
  /** Año cerrado: ajustes automáticos con que se cerró; no se vuelven a calcular. */
  ajustesFijados?: AjusteRenta[];
  onResultado?: (r: { res: ResultadoRenta; hoja: HojaRenta; anio: number }) => void;
}

const pesos = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CL');
const nuevoId = () => Math.random().toString(36).slice(2, 10);

const Fila: React.FC<{ label: string; value: number; strong?: boolean; hint?: string }> = ({ label, value, strong, hint }) => (
  <div className={`flex items-baseline justify-between py-1.5 ${strong ? 'border-t border-slate-200 mt-1 pt-2' : ''}`}>
    <span className={`text-sm ${strong ? 'font-semibold text-slate-900' : 'text-slate-600'}`} title={hint}>{label}</span>
    <span className={`font-mono text-sm ${strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{pesos(value)}</span>
  </div>
);

const Monto: React.FC<{ value: number; onChange: (n: number) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => (
  <InputNumeroCL value={Number.isFinite(value) ? value : 0} onChange={onChange} disabled={disabled} permitirNegativo />
);

export const RentaAnualView: React.FC<Props> = ({ studyId, company, accounts, vouchers, soloLectura, anioControlado, regimenControlado, embebido, onResultado, ajustesFijados }) => {
  const anioDefecto = new Date().getMonth() >= 9 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const [anio, setAnio] = useState<number>(anioControlado ?? anioDefecto);
  useEffect(() => { if (anioControlado !== undefined && anioControlado !== anio) setAnio(anioControlado); }, [anioControlado]); // eslint-disable-line react-hooks/exhaustive-deps
  const datos = useMemo(() => datosContablesDelAnio(vouchers as any, accounts, anio), [vouchers, accounts, anio]);
  const [hoja, setHoja] = useState<HojaRenta>(() => hojaInicial(normalizarRegimen(company.regimenTributario), datos, anio));
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string>('');
  const [guardadaEnBD, setGuardadaEnBD] = useState(false);

  const ref = useMemo(() => doc(db, 'studies', studyId, 'companies', company.id, 'rentaAnual', `AT${anio + 1}`), [studyId, company.id, anio]);

  useEffect(() => {
    let vivo = true;
    getDoc(ref).then(s => {
      if (!vivo) return;
      setGuardadaEnBD(s.exists());
      if (s.exists()) setHoja({ ...hojaInicial(normalizarRegimen(company.regimenTributario), datos, anio), ...(s.data() as any).hoja });
      else setHoja({ ...hojaInicial(normalizarRegimen(company.regimenTributario), datos, anio), cuentaPpmId: sugerirCuentaPpm(accounts) });
    }).catch(() => {});
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);

  // La contabilidad manda: el capital aportado sigue en línea a las cuentas de capital, salvo que el contador lo fije a mano.

  // PPM: si hay una cuenta elegida, el monto sale de la contabilidad del año
  const ppmDesdeCuenta = useMemo(
    () => (hoja.cuentaPpmId ? movimientoCuentaDelAnio(vouchers as any, accounts, hoja.cuentaPpmId, anio) : null),
    [hoja.cuentaPpmId, vouchers, accounts, anio]
  );
  // CM de PPM: factores de actualización del SII (o estimados con IPC) aplicados a cada PPM según el mes de pago
  const factoresPpm = useMemo(() => factoresActualizacion(anio, ipcMensualOficial, ipcPuntosOficial), [anio]);
  const cmPpm = useMemo(() => (hoja.cuentaPpmId ? calcularCmPpm(vouchers as any, accounts as any, hoja.cuentaPpmId, anio, factoresPpm.factores) : null), [hoja.cuentaPpmId, vouchers, accounts, anio, factoresPpm]);
  const [verDetalleCm, setVerDetalleCm] = useState(false);
  const [imprimiendo, setImprimiendo] = useState(false);
  // Activo fijo: ajuste propuesto (libros contra tributaria). Entra solo cuando diciembre está procesado, y el contador lo puede excluir
  const [activos, setActivos] = useState<ActivoContable[]>([]);
  useEffect(() => {
    let vivo = true;
    getDocs(collection(db, 'studies', studyId, 'companies', company.id, 'fixedAssets')).then(s => { if (vivo) setActivos(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); }).catch(() => { if (vivo) setActivos([]); });
    return () => { vivo = false; };
  }, [studyId, company.id, vouchers]);
  const propuestaAF = useMemo(() => {
    const aplicaCM = regimenAplicaCM(company.regimenTributario);
    return propuestaRLI(activos.map(a => ({ activo: a, calculo: calcularDepreciacion(a, { anio, ipcPorcentaje: 0, aplicaCM, ipcMensual: ipcMensualOficial, ipcPuntos: ipcPuntosOficial }) })), vouchers, anio);
  }, [activos, vouchers, anio, company.regimenTributario]);
  /** Ajustes de depreciación escritos a mano: si existen, no se suma la propuesta para no duplicar. */
  const depManual = hoja.ajustes.some(a => /depreciaci[oó]n/i.test(a.concepto) && Number(a.monto));
  const aplicaAF = propuestaAF.lista && !hoja.excluirActivoFijo && !depManual;
  // Año anterior: lo determinado en Gest_Rta o, si la empresa viene de otro sistema, sus saldos de apertura
  const [previo, setPrevio] = useState<{ clave: string; base: number | null; cpt: number }>({ clave: '', base: null, cpt: 0 });
  const [saldos, setSaldos] = useState<{ clave: string; datos: SaldosApertura | null }>({ clave: '', datos: null });
  const [verApertura, setVerApertura] = useState(false);
  const claveAnterior = `${studyId}/${company.id}/AT${anio}`, claveSaldos = `${studyId}/${company.id}`;
  const refSaldos = useMemo(() => doc(db, 'studies', studyId, 'companies', company.id, 'gestRta', 'saldosApertura'), [studyId, company.id]);
  useEffect(() => {
    const u1 = onSnapshot(doc(db, 'studies', studyId, 'companies', company.id, 'gestRta', `AT${anio}`), s => { const r = s.exists() ? (s.data() as any).resumen || {} : null; setPrevio({ clave: claveAnterior, base: r ? Number(r.baseImponible) || 0 : null, cpt: Number(r?.cptFinal) || 0 }); }, () => {});
    const u2 = onSnapshot(refSaldos, s => setSaldos({ clave: claveSaldos, datos: s.exists() ? (s.data() as SaldosApertura) : null }), () => {});
    return () => { u1(); u2(); };
  }, [studyId, company.id, anio, refSaldos]); // eslint-disable-line react-hooks/exhaustive-deps
  const leidoAnterior = previo.clave === claveAnterior && saldos.clave === claveSaldos;
  const faltaAnterior = leidoAnterior && faltaAnioAnterior(anio, previo.base !== null, saldos.datos);
  const saldosDelAnio = previo.base === null && saldos.datos?.anioInicio === anio ? saldos.datos : null;
  const propuestaAnterior = useMemo(() => (leidoAnterior ? propuestaAnioAnterior({
    anio, base: previo.base, saldos: saldos.datos, perdidaManual: hoja.ajustes.some(a => /p[eé]rdida/i.test(a.concepto) && /arrastre|anterior/i.test(a.concepto) && Number(a.monto)),
    factor: hoja.regimen === '14_A_SEMI_INTEGRADO' ? factorCM(anio, null, ipcMensualOficial, ipcPuntosOficial) ?? 1 : 1,
  }) : []), [leidoAnterior, previo, saldos, hoja.ajustes, hoja.regimen, anio]);
  const guardarSaldos = async (x: SaldosApertura) => {
    try { await setDoc(refSaldos, { ...x, actualizadoPor: auth.currentUser?.email || '', actualizadoEn: new Date().toISOString() }); setVerApertura(false); setAviso('Datos del año anterior guardados.'); }
    catch (e: any) { setAviso('No se pudo guardar: ' + (e?.message || e)); }
    setTimeout(() => setAviso(''), 4000);
  };
  const claveFijados = ajustesFijados ? JSON.stringify(ajustesFijados) : '';
  const ajustesAuto = useMemo<AjusteRenta[]>(() => (claveFijados ? JSON.parse(claveFijados) : [...(aplicaAF ? propuestaAF.ajustes : []), ...(aplicaAF && propuestaAF.ajusteCPT && hoja.regimen === '14_A_SEMI_INTEGRADO' ? [{ id: ID_AJUSTE_CPT_AF, concepto: 'Activo fijo: de valor en libros a valor tributario', tipo: propuestaAF.ajusteCPT > 0 ? 'AGREGADO' as const : 'DEDUCCION' as const, monto: Math.abs(propuestaAF.ajusteCPT) }] : []), ...(hoja.excluirAnterior ? [] : propuestaAnterior)]), [claveFijados, aplicaAF, propuestaAF, propuestaAnterior, hoja.excluirAnterior, hoja.regimen]);
  const autoRLI = ajustesAuto.filter(a => a.id !== ID_AJUSTE_CPT_AF), autoCPT = ajustesAuto.find(a => a.id === ID_AJUSTE_CPT_AF);
  const hojaEfectiva = useMemo(() => ({
    ...hoja,
    ajustesAuto,
    ajustes: [...hoja.ajustes, ...ajustesAuto.filter(a => a.id !== ID_AJUSTE_CPT_AF)],
    ...(cmPpm && !hoja.ppmCmManual ? { ppmCm: cmPpm.cmSugerida } : {}),
    ...(ppmDesdeCuenta === null ? {} : { ppmPagados: ppmDesdeCuenta }),
    ...(hoja.capitalManual ? {} : { capitalAportado: datos.capitalSugerido }),
  }), [hoja, ppmDesdeCuenta, datos.capitalSugerido, cmPpm, ajustesAuto]);
  const cuentasActivo = useMemo(() => accounts.filter(a => getNaturaleza(a as any) === 'ACTIVO' && a.isImputable !== false), [accounts]);
  const res = useMemo(() => calcularRenta(datos, hojaEfectiva), [datos, hojaEfectiva]);
  const anexo2 = useMemo(() => esquemaAnexo2(datos, hojaEfectiva, anio), [datos, hojaEfectiva, anio]);
  useEffect(() => {
    if (regimenControlado && hoja.regimen !== regimenControlado) setHoja(h => ({ ...h, regimen: regimenControlado, tasaIdpc: tasaIdpcSugerida(regimenControlado, anio) }));
  }, [regimenControlado, hoja.regimen, anio]);
  useEffect(() => { onResultado?.({ res, hoja: hojaEfectiva, anio }); }, [res, hojaEfectiva, anio]); // eslint-disable-line react-hooks/exhaustive-deps
  const pyme = hoja.regimen !== '14_A_SEMI_INTEGRADO';
  const transparente = hoja.regimen === '14_D8_PROPYME_TRANSPARENTE';
  const set = (p: Partial<HojaRenta>) => setHoja(h => ({ ...h, ...p }));

  const guardar = async () => {
    setGuardando(true);
    try {
      const { ajustesAuto: _auto, ...paraGuardar } = hojaEfectiva;
      await setDoc(ref, { hoja: { ...paraGuardar, ajustes: hoja.ajustes }, anioComercial: anio, actualizadoPor: auth.currentUser?.email || '', actualizadoEn: new Date().toISOString() });
      setGuardadaEnBD(true);
      setAviso('Hoja guardada.');
    } catch (e: any) {
      setAviso('No se pudo guardar: ' + (e?.message || e));
    } finally {
      setGuardando(false);
      setTimeout(() => setAviso(''), 4000);
    }
  };

  const exportar = () => {
    const filas: (string | number)[][] = [
      ['Empresa', company.name], ['RUT', company.rut], ['Año comercial', anio], ['Año tributario', anio + 1], ['Régimen', NOMBRE_REGIMEN[hoja.regimen]], [],
      ['Ingresos del ejercicio', datos.ingresos], ['Costos y gastos del ejercicio', datos.gastos], ['Resultado contable', datos.utilidadContable], [],
      ...hojaEfectiva.ajustes.map(a => [`${a.tipo === 'AGREGADO' ? 'Agregado' : 'Deducción'}: ${a.concepto}`, a.tipo === 'AGREGADO' ? a.monto : -a.monto]),
      [], [transparente ? 'Base imponible' : 'Renta líquida imponible', res.rli], ['Pérdida tributaria', res.perdidaTributaria],
      ['Tasa IDPC %', transparente ? 0 : hoja.tasaIdpc], ['Impuesto de Primera Categoría', res.idpc], ['PPM pagados', hojaEfectiva.ppmPagados], ['Corrección monetaria PPM', Number(hojaEfectiva.ppmCm) || 0], ['PPM actualizados', (Number(hojaEfectiva.ppmPagados) || 0) + (Number(hojaEfectiva.ppmCm) || 0)],
      ['Otros créditos', hoja.otrosCreditos], ['Saldo (a pagar + / a devolver -)', res.saldoImpuesto], [], ['Capital propio tributario', res.cpt],
      ...(hoja.regimen === '14_A_SEMI_INTEGRADO' ? [
        [], ['Anexo N°2 Res. Ex. SII N°19/2021: determinación de la RLI'],
        ['Resultado según balance financiero', anexo2.resultadoBalance],
        ['1.- Agregados', anexo2.agregados.reduce((t, a) => t + a.monto, 0)], ...anexo2.agregados.map(a => [`   ${a.concepto}`, a.monto]),
        ['2.- Deducciones', -anexo2.deducciones.reduce((t, a) => t + a.monto, 0)], ...anexo2.deducciones.map(a => [`   ${a.concepto}`, -a.monto]),
        ['Sub total N°1', anexo2.subtotal1],
        ['3.- Deducción por beneficio letra E) art. 14 LIR', -anexo2.beneficio14E],
        ['Sub total N°2', anexo2.subtotal2],
        ['4.- Rebaja por pago voluntario del IDPC', -anexo2.rebajaVoluntario],
        ['Renta líquida imponible o pérdida tributaria del ejercicio', anexo2.rliOPerdida],
        ...(anexo2.imputacion.aplica ? [['5.- Pérdida imputada a retiros o dividendos afectos percibidos', -anexo2.imputacion.imputada]] : []),
        ...(anexo2.rliOPerdida < 0 ? [['Pérdida tributaria imputable como gasto en el ejercicio siguiente', -anexo2.perdidaEjercicioSiguiente]] : []),
      ] : []),
    ];
    const csv = filas.map(f => f.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `Renta_AT${anio + 1}_${(company.rut || '').replace(/[^0-9kK]/g, '')}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const sugeridosPendientes = AJUSTES_SUGERIDOS[hoja.regimen].filter(s => !hoja.ajustes.some(a => a.concepto === s.concepto) && !(aplicaAF && /^Depreciación/.test(s.concepto)) && !(ajustesAuto.some(a => a.id === 'ant-perdida') && /arrastre/.test(s.concepto)));

  return (
    <div className={embebido ? 'space-y-5' : 'p-4 md:p-6 space-y-5 max-w-5xl'}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!embebido && <h2 className="text-xl font-semibold text-slate-900">Renta anual: RLI y capital propio</h2>}
          <p className="text-sm text-slate-500">Hoja de trabajo desde la contabilidad. Es referencial: revisa cada ajuste antes de declarar en el F22.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!embebido && <>
          <label className="text-sm text-slate-600">Año comercial
            <select value={anio} onChange={e => setAnio(Number(e.target.value))} className="ml-2 border border-slate-300 rounded-lg px-2 py-1 text-sm">
              {[anioDefecto + 1, anioDefecto, anioDefecto - 1, anioDefecto - 2].map(a => <option key={a} value={a}>{a} (AT {a + 1})</option>)}
            </select>
          </label>
          <select
            value={hoja.regimen} disabled={soloLectura}
            onChange={e => { const r = e.target.value as RegimenRenta; set({ regimen: r, tasaIdpc: tasaIdpcSugerida(r, anio) }); }}
            className="border border-slate-300 rounded-lg px-2 py-1 text-sm"
          >
            {(Object.keys(NOMBRE_REGIMEN) as RegimenRenta[]).map(r => <option key={r} value={r}>{NOMBRE_REGIMEN[r]}</option>)}
          </select>
          </>}
          {!embebido && <button onClick={() => setImprimiendo(true)} className="inline-flex items-center gap-1.5 border border-slate-300 rounded-lg px-3 py-1.5 text-sm hover:bg-slate-50">
            <Printer className="w-4 h-4" /> PDF y firma
          </button>}
          <button onClick={exportar} className="inline-flex items-center gap-1.5 border border-slate-300 rounded-lg px-3 py-1.5 text-sm hover:bg-slate-50">
            <Download className="w-4 h-4" /> Exportar
          </button>
          {!soloLectura && (
            <button onClick={guardar} disabled={guardando} className="inline-flex items-center gap-1.5 bg-slate-900 text-white rounded-lg px-3 py-1.5 text-sm disabled:opacity-60">
              <Save className="w-4 h-4" /> {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          )}
        </div>
      </div>

      {imprimiendo && <DeterminacionRentaPrintModal company={company} onClose={() => setImprimiendo(false)}
        documentos={documentosRenta(company, datos, hojaEfectiva, res, anio, leidoAnterior ? (previo.base !== null ? previo.cpt : saldosDelAnio?.cptInicial) : undefined)}
        aviso={faltaAnterior ? `Faltan los datos del año anterior (${anio - 1}). Revísalos antes de firmar.` : null} />}
      {aviso && <div className="text-sm text-slate-700 bg-slate-100 rounded-lg px-3 py-2">{aviso}</div>}
      {!embebido && faltaAnterior && !verApertura && <PedirAnioAnterior anio={anio} saldos={saldos.datos} soloLectura={soloLectura} onIngresar={() => setVerApertura(true)} onEmpresaNueva={guardarSaldos} />}
      {!embebido && saldosDelAnio && !verApertura && !saldosDelAnio.empresaNueva && <button type="button" onClick={() => setVerApertura(true)} className="text-sm text-indigo-700 underline">Ver los datos ingresados de {anio - 1}</button>}
      {!embebido && verApertura && (
        <div className="space-y-2">
          <button type="button" onClick={() => setVerApertura(false)} className="text-sm text-slate-600 underline">Volver a la hoja</button>
          <SaldosAperturaForm saldos={saldos.datos} anio={anio} disabled={soloLectura} onGuardar={guardarSaldos} general={!transparente} regimen={pyme ? '14_D3' : '14_A'} />
        </div>
      )}
      {datos.comprobantesDescuadrados > 0 && (
        <div className="flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 mt-0.5" />
          <span>{datos.comprobantesDescuadrados} comprobante(s) descuadrado(s) quedaron fuera del cálculo. Corrígelos antes de cerrar la renta.</span>
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-semibold text-slate-900 mb-2">1. Resultado contable {anio}</h3>
        <Fila label="Ingresos del ejercicio" value={datos.ingresos} />
        <Fila label="Costos y gastos del ejercicio" value={-datos.gastos} />
        <Fila label="Resultado contable" value={datos.utilidadContable} strong />
        <p className="text-xs text-slate-500 mt-2">{datos.comprobantesUsados} comprobantes válidos. Fuente: los mismos saldos del Balance de 8 columnas.</p>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-semibold text-slate-900">2. Ajustes tributarios</h3>
        <p className="text-sm text-slate-500 mb-3">
          {pyme
            ? 'Pro Pyme tributa sobre ingresos percibidos y gastos pagados: ajusta lo devengado que no se cobró o no se pagó al 31-12.'
            : 'Agrega lo que la contabilidad rebajó y la ley no acepta; deduce lo que la ley permite y la contabilidad no registró.'}
        </p>
        {ajustesFijados && autoRLI.length > 0 && (
          <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="font-semibold text-slate-900">Ajustes propuestos con que se cerró el año</p>
            {autoRLI.map(a => <Fila key={a.id} label={`${a.tipo === 'AGREGADO' ? 'Agregado' : 'Deducción'}: ${a.concepto}`} value={a.tipo === 'AGREGADO' ? a.monto : -a.monto} />)}
          </div>
        )}
        {!ajustesFijados && propuestaAnterior.length > 0 && (
          <div data-propuesta-anterior className={`mb-3 rounded-lg border p-3 text-sm ${hoja.excluirAnterior ? 'border-slate-200 bg-slate-50' : 'border-emerald-300 bg-emerald-50/50'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-slate-900">Viene de {anio - 1}{saldosDelAnio ? ' (saldos de apertura)' : ''}</p>
              <label className="flex items-center gap-1.5 text-slate-700"><input type="checkbox" checked={!hoja.excluirAnterior} disabled={soloLectura} onChange={e => set({ excluirAnterior: !e.target.checked })} />Aplicar a la RLI</label>
            </div>
            {propuestaAnterior.map(a => <Fila key={a.id} label={`${a.tipo === 'AGREGADO' ? 'Agregado' : 'Deducción'}: ${a.concepto}`} value={a.tipo === 'AGREGADO' ? a.monto : -a.monto} />)}
          </div>
        )}
        {!ajustesFijados && propuestaAF.ajustes.length > 0 && (
          <div data-propuesta-af className={`mb-3 rounded-lg border p-3 text-sm ${aplicaAF ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-slate-50'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-slate-900">Propuesto por Activo Fijo</p>
              <label className="flex items-center gap-1.5 text-slate-700"><input type="checkbox" checked={!hoja.excluirActivoFijo} disabled={soloLectura} onChange={e => set({ excluirActivoFijo: !e.target.checked })} />Aplicar a la RLI</label>
            </div>
            {propuestaAF.ajustes.map(a => <Fila key={a.id} label={`${a.tipo === 'AGREGADO' ? 'Agregado' : 'Deducción'}: ${a.concepto}`} value={a.tipo === 'AGREGADO' ? a.monto : -a.monto} />)}
            <Fila label="Efecto neto en la RLI" value={propuestaAF.neto} strong />
            {propuestaAF.motivo && <p className="mt-1 text-amber-800">Todavía no se aplica. {propuestaAF.motivo}</p>}
            {!propuestaAF.motivo && depManual && <p className="mt-1 text-amber-800">No se aplica porque ya hay un ajuste de depreciación escrito a mano. Quítalo para usar esta propuesta.</p>}
          </div>
        )}
        <div className="space-y-2">
          {hoja.ajustes.map(a => (
            <div key={a.id} className="flex flex-wrap items-center gap-2">
              <select value={a.tipo} disabled={soloLectura}
                onChange={e => set({ ajustes: hoja.ajustes.map(x => x.id === a.id ? { ...x, tipo: e.target.value as any } : x) })}
                className="border border-slate-300 rounded-lg px-2 py-1 text-sm">
                <option value="AGREGADO">Agregado (+)</option>
                <option value="DEDUCCION">Deducción (−)</option>
              </select>
              <input value={a.concepto} disabled={soloLectura}
                onChange={e => set({ ajustes: hoja.ajustes.map(x => x.id === a.id ? { ...x, concepto: e.target.value } : x) })}
                className="flex-1 min-w-[12rem] border border-slate-300 rounded-lg px-2 py-1 text-sm" />
              <Monto value={a.monto} disabled={soloLectura} onChange={n => set({ ajustes: hoja.ajustes.map(x => x.id === a.id ? { ...x, monto: n } : x) })} />
              {!soloLectura && (
                <button onClick={() => set({ ajustes: hoja.ajustes.filter(x => x.id !== a.id) })} className="p-1.5 text-slate-400 hover:text-rose-600" title="Quitar ajuste">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        {!soloLectura && (
          <div className="mt-3 flex flex-wrap gap-2">
            {sugeridosPendientes.map(s => (
              <button key={s.concepto}
                onClick={() => set({ ajustes: [...hoja.ajustes, { id: nuevoId(), concepto: s.concepto, tipo: s.tipo, monto: 0 }] })}
                className="text-xs border border-slate-300 rounded-full px-2.5 py-1 hover:bg-slate-50 text-slate-700">
                + {s.concepto}
              </button>
            ))}
            <button onClick={() => set({ ajustes: [...hoja.ajustes, { id: nuevoId(), concepto: 'Otro ajuste', tipo: 'AGREGADO', monto: 0 }] })}
              className="inline-flex items-center gap-1 text-xs border border-slate-300 rounded-full px-2.5 py-1 hover:bg-slate-50 text-slate-700">
              <Plus className="w-3 h-3" /> Otro ajuste
            </button>
          </div>
        )}
        {hoja.ajustes.some(a => /14 E/.test(a.concepto)) && (
          <p className="text-xs text-slate-500 mt-2">Incentivo al ahorro: hasta el 50 % de la RLI que se mantiene invertida en la empresa, con tope de UF 5.000.</p>
        )}
        <div className="mt-3">
          <Fila label="Total agregados" value={res.agregados} />
          <Fila label="Total deducciones" value={-res.deducciones} />
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-semibold text-slate-900 mb-2">3. {transparente ? 'Base imponible y atribución' : 'Renta líquida imponible e impuesto'}</h3>
        <Fila label={transparente ? 'Base imponible del ejercicio' : 'Renta líquida imponible (RLI)'} value={res.rli} strong />
        {res.perdidaTributaria > 0 && <Fila label="Pérdida tributaria del ejercicio" value={-res.perdidaTributaria} hint="Se puede rebajar en ejercicios siguientes" />}
        {transparente ? (
          <p className="text-sm text-slate-600 mt-2">En el régimen transparente la empresa no paga Primera Categoría: la base imponible se atribuye a los dueños según su participación y la declaran en su impuesto personal.</p>
        ) : (
          <>
            <div className="flex items-center justify-between py-1.5">
              <span className="text-sm text-slate-600">Tasa Primera Categoría (%)</span>
              <InputNumeroCL value={hoja.tasaIdpc} disabled={soloLectura} decimales={2} sufijo="%"
                onChange={n => set({ tasaIdpc: n })}
                className="w-24 border border-slate-300 rounded-lg px-2 py-1 text-right font-mono text-sm" />
            </div>
            {hoja.tasaIdpc !== tasaIdpcSugerida(hoja.regimen, anio) && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">La tasa legal del año {anio} para este régimen es {String(tasaIdpcSugerida(hoja.regimen, anio)).replace('.', ',')} %.{!soloLectura && <button type="button" onClick={() => set({ tasaIdpc: tasaIdpcSugerida(hoja.regimen, anio) })} className="ml-2 font-semibold underline">Usar esa tasa</button>}</p>}
            <Fila label="Impuesto de Primera Categoría" value={res.idpc} />
            <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-slate-600">PPM pagados en el año</span>
                <select
                  value={hoja.cuentaPpmId || ''} disabled={soloLectura}
                  onChange={e => set({ cuentaPpmId: e.target.value || undefined })}
                  className="border border-slate-300 rounded-lg px-2 py-1 text-sm max-w-[18rem]"
                  title="Cuenta donde se contabilizan los PPM. El monto se lee de sus movimientos del año."
                >
                  <option value="">Ingresar a mano</option>
                  {cuentasActivo.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                </select>
              </div>
              {ppmDesdeCuenta === null
                ? <Monto value={hoja.ppmPagados} disabled={soloLectura} onChange={n => set({ ppmPagados: n })} />
                : <span className="font-mono text-sm text-slate-800">{pesos(ppmDesdeCuenta)}</span>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="text-sm text-slate-600" title="Reajuste de los PPM con los factores de actualización del SII. Si ya contabilizaste la CM en la cuenta de PPM, déjalo en 0 para no contarla dos veces.">Corrección monetaria de PPM (reajuste al 31-12)</span>
              <span className="flex items-center gap-2">
                {cmPpm && (hoja.ppmCmManual
                  ? !soloLectura && <button onClick={() => set({ ppmCmManual: false })} className="text-xs text-indigo-600 underline">Calcular con factores del SII</button>
                  : <span className="text-[11px] text-emerald-700">Calculada con factores {factoresPpm.oficial ? 'oficiales del SII' : 'estimados con IPC'}</span>)}
                {cmPpm && <button onClick={() => setVerDetalleCm(v => !v)} className="text-xs text-slate-500 underline">{verDetalleCm ? 'Ocultar detalle' : 'Ver detalle'}</button>}
                <Monto value={hojaEfectiva.ppmCm || 0} disabled={soloLectura} onChange={n => set({ ppmCm: n, ppmCmManual: true })} />
              </span>
            </div>
            {cmPpm && verDetalleCm && <DetalleCmPpm r={cmPpm} oficial={factoresPpm.oficial} faltan={factoresPpm.faltanIpc} />}
            {Number(hojaEfectiva.ppmCm) > 0 && <Fila label="PPM actualizados" value={(Number(hojaEfectiva.ppmPagados) || 0) + (Number(hojaEfectiva.ppmCm) || 0)} />}
            {ppmDesdeCuenta !== null && (
              <p className="text-xs text-slate-500 -mt-1">Movimientos de la cuenta entre el 1-1 y el 31-12-{anio}, sin apertura. Si un PPM se pagó fuera de plazo y se contabilizó en otro año, ajústalo en "Otros créditos".</p>
            )}
            <div className="flex items-center justify-between py-1.5">
              <span className="text-sm text-slate-600">Otros créditos (Sence, donaciones, etc.)</span>
              <Monto value={hoja.otrosCreditos} disabled={soloLectura} onChange={n => set({ otrosCreditos: n })} />
            </div>
            <Fila label={res.saldoImpuesto >= 0 ? 'Saldo a pagar (referencial)' : 'Saldo a devolver (referencial)'} value={Math.abs(res.saldoImpuesto)} strong />
          </>
        )}
      </section>

      {hoja.regimen === '14_A_SEMI_INTEGRADO' && (
        <section className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="font-semibold text-slate-900">Esquema de la RLI (Anexo N°2, Res. Ex. SII N°19/2021)</h3>
          <p className="text-xs text-slate-500 mb-2">Es el registro exigido al régimen 14 A. Se arma con los ajustes de arriba; las líneas 3 a 5 tienen sus propios datos.</p>
          <Fila label="Resultado según balance financiero" value={anexo2.resultadoBalance} />
          <Fila label="1.- Agregados" value={anexo2.agregados.reduce((t, a) => t + a.monto, 0)} />
          {anexo2.agregados.map((a, i) => <div key={`ag${i}`} className="flex justify-between pl-4 text-xs text-slate-500"><span>{a.concepto}</span><span className="font-mono">{pesos(a.monto)}</span></div>)}
          <Fila label="2.- Deducciones" value={-anexo2.deducciones.reduce((t, a) => t + a.monto, 0)} />
          {anexo2.deducciones.map((a, i) => <div key={`de${i}`} className="flex justify-between pl-4 text-xs text-slate-500"><span>{a.concepto}</span><span className="font-mono">{pesos(-a.monto)}</span></div>)}
          <Fila label="Sub total N°1" value={anexo2.subtotal1} strong />
          <Fila label="3.- Deducción por beneficio letra E) del art. 14 LIR" value={-anexo2.beneficio14E} hint="Sale del ajuste 'Incentivo al ahorro (Art. 14 E)'. No aplica en el ejercicio de término de giro." />
          <Fila label="Sub total N°2" value={anexo2.subtotal2} strong />
          <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <span className="text-sm text-slate-600">4.- Rebaja por pago voluntario del IDPC (tope: sub total N°2)</span>
            <div className="w-40"><Monto value={Number(hoja.pagoVoluntarioIdpc) || 0} onChange={n => set({ pagoVoluntarioIdpc: n })} disabled={soloLectura} /></div>
          </div>
          <Fila label={anexo2.rliOPerdida >= 0 ? 'Renta líquida imponible del ejercicio' : 'Pérdida tributaria del ejercicio'} value={anexo2.rliOPerdida} strong />
          {anexo2.rliOPerdida < 0 && (anexo2.imputacion.porcentaje > 0 ? (
            <div className="mt-2 space-y-1">
              <div className="text-xs text-slate-600">5.- Imputación a rentas percibidas afectas a impuestos finales (art. 27 transitorio Ley 21.210: {anexo2.imputacion.porcentaje}% en {anio}).</div>
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-slate-600">a.- Retiros o dividendos afectos percibidos</span><div className="w-40"><Monto value={Number(hoja.retirosPercibidosAfectos) || 0} onChange={n => set({ retirosPercibidosAfectos: n })} disabled={soloLectura} /></div></div>
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-slate-600">b.- Incremento por crédito IDPC de esas rentas</span><div className="w-40"><Monto value={Number(hoja.incrementoCreditoPercibidos) || 0} onChange={n => set({ incrementoCreditoPercibidos: n })} disabled={soloLectura} /></div></div>
              <Fila label="Pérdida imputada" value={-anexo2.imputacion.imputada} />
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-1">5.- Desde el año comercial 2024 la pérdida ya no se imputa a retiros o dividendos percibidos (art. 27 transitorio Ley 21.210).</p>
          ))}
          {anexo2.rliOPerdida < 0 && <Fila label="Pérdida tributaria imputable como gasto en el ejercicio siguiente" value={-anexo2.perdidaEjercicioSiguiente} strong hint="Art. 31 N°3 LIR" />}
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <h3 className="font-semibold text-slate-900">4. Capital propio tributario al 31-12-{anio}</h3>
        {pyme ? (
          <>
            <p className="text-sm text-slate-500 mb-2">Capital propio simplificado: capital aportado, sus aumentos y disminuciones, más los resultados tributarios y menos los retiros.</p>
            {([
              ['Capital efectivamente aportado', 'capitalAportado', 'Sugerido desde las cuentas de capital del plan'],
              ['Aumentos de capital del año', 'aumentosCapital', ''],
              ['Disminuciones de capital del año', 'disminucionesCapital', ''],
              ['Resultados tributarios de años anteriores (netos de retiros)', 'utilidadesTributariasAnteriores', ''],
              ['Retiros o distribuciones del año', 'retirosDelAnio', ''],
            ] as const).map(([label, campo, hint]) => (
              <div key={campo} className="flex items-center justify-between py-1.5">
                <span className="text-sm text-slate-600" title={hint}>{label}</span>
                <span className="flex items-center gap-2">
                  {campo === 'capitalAportado' && (hoja.capitalManual
                    ? !soloLectura && <button onClick={() => set({ capitalManual: false })} className="text-xs text-indigo-600 underline">Seguir a la contabilidad</button>
                    : <span className="text-[11px] text-emerald-700">En línea con la contabilidad</span>)}
                  <Monto value={(hojaEfectiva as any)[campo]} disabled={soloLectura} onChange={n => set({ [campo]: n, ...(campo === 'capitalAportado' ? { capitalManual: true } : {}) } as any)} />
                </span>
              </div>
            ))}
            <Fila label="Resultado tributario del año" value={res.rli - res.perdidaTributaria} />
          </>
        ) : (
          <>
            <p className="text-sm text-slate-500 mb-2">Activos menos pasivos exigibles a valores tributarios. Ajusta lo que la contabilidad valoriza distinto (activos intangibles, valorizaciones, provisiones).</p>
            <Fila label="Total activos" value={datos.activos} />
            <Fila label="Pasivos exigibles" value={-datos.pasivos} />
            {autoCPT && <Fila label={autoCPT.concepto} value={autoCPT.tipo === 'AGREGADO' ? autoCPT.monto : -autoCPT.monto} />}
            {hoja.ajustesCpt.map(a => (
              <div key={a.id} className="flex flex-wrap items-center gap-2 py-1">
                <input value={a.concepto} disabled={soloLectura}
                  onChange={e => set({ ajustesCpt: hoja.ajustesCpt.map(x => x.id === a.id ? { ...x, concepto: e.target.value } : x) })}
                  className="flex-1 min-w-[12rem] border border-slate-300 rounded-lg px-2 py-1 text-sm" />
                <Monto value={a.monto} disabled={soloLectura} onChange={n => set({ ajustesCpt: hoja.ajustesCpt.map(x => x.id === a.id ? { ...x, monto: n } : x) })} />
                {!soloLectura && (
                  <button onClick={() => set({ ajustesCpt: hoja.ajustesCpt.filter(x => x.id !== a.id) })} className="p-1.5 text-slate-400 hover:text-rose-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            {!soloLectura && (
              <button onClick={() => set({ ajustesCpt: [...hoja.ajustesCpt, { id: nuevoId(), concepto: 'Ajuste a valor tributario (usa − para restar)', monto: 0 }] })}
                className="mt-1 inline-flex items-center gap-1 text-xs border border-slate-300 rounded-full px-2.5 py-1 hover:bg-slate-50 text-slate-700">
                <Plus className="w-3 h-3" /> Ajuste al capital propio
              </button>
            )}
          </>
        )}
        <Fila label="Capital propio tributario" value={res.cpt} strong />
        {(previo.base !== null || saldosDelAnio) && leidoAnterior && (() => { const ant = previo.base !== null ? previo.cpt : saldosDelAnio!.cptInicial; return <>
          <Fila label={`Capital propio tributario al 31-12-${anio - 1}`} value={ant} />
          <Fila label="Variación del año" value={res.cpt - ant} />
        </>; })()}
      </section>
    </div>
  );
};

export default RentaAnualView;
