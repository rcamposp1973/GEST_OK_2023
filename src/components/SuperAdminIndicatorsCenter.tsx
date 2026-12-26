import { hoyChile, fechaMaximaIndicador } from '../utils/limitesIndicadores';
import React, { useState, useEffect } from 'react';
import { InputNumeroEvento } from './ui/NumeroCL';
import { db } from '../lib/firebase';
import { doc, setDoc, getDoc, collection, getDocs, writeBatch } from 'firebase/firestore';
import { 
  Shield, TrendingUp, DollarSign, Calendar, Save, RefreshCw, 
  CheckCircle2, Layers, AlertCircle, HelpCircle, Check, Globe, Table, ArrowUpDown
} from 'lucide-react';
import { PayrollParameters, PensionSystem, ExchangeRate } from '../types';
import { DEFAULT_AFP_COMMISSIONS, getPrevisionalParametersForPeriod } from '../utils/payrollCalculator';
import { generateOfficialChileanIndicators, getOfficialIPC, getOfficialUTM, ipcMensualOficial, syncOnlineChileanIndicators, valorOficialFijo } from '../utils/chileanEconomicIndicators';

interface SuperAdminIndicatorsCenterProps {
  studies?: any[];
}

const valorIndicador = (v: unknown, dec: number) =>
  typeof v === 'number' && v > 0 ? `$${v.toLocaleString('es-CL', { minimumFractionDigits: dec, maximumFractionDigits: dec })}` : '—';

export const SuperAdminIndicatorsCenter: React.FC<SuperAdminIndicatorsCenterProps> = ({ studies = [] }) => {
  const [activeSubTab, setActiveSubTab] = useState<'previred' | 'currencies'>('previred');

  // ==========================================
  // ESTADO INDICADORES PREVISIONALES PREVIRED
  // ==========================================
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [selectedMonth, setSelectedMonth] = useState<number>(5);
  const period = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  
  const [loadingPrevired, setLoadingPrevired] = useState(false);
  const [previredStatusMsg, setPreviredStatusMsg] = useState<string | null>(null);
  const [previredSaveSuccess, setPreviredSaveSuccess] = useState(false);

  const [payrollParams, setPayrollParams] = useState<PayrollParameters>(() => getPrevisionalParametersForPeriod('2026-05'));

  // Cargar indicadores previsionales desde Firestore al cambiar de período
  useEffect(() => {
    let isMounted = true;
    const loadPrevired = async () => {
      setLoadingPrevired(true);
      setPreviredStatusMsg(null);
      try {
        const ref = doc(db, 'previsionalIndicators', period);
        const snap = await getDoc(ref);
        if (snap.exists() && isMounted) {
          setPayrollParams(snap.data() as PayrollParameters);
          setPreviredStatusMsg(`Indicadores para ${period} cargados desde base de datos central.`);
        } else if (isMounted) {
          const def = getPrevisionalParametersForPeriod(period);
          setPayrollParams(def);
          setPreviredStatusMsg(`Mostrando valores certificados por defecto para ${period}. Puede modificarlos y guardarlos.`);
        }
      } catch (err: any) {
        console.error('Error cargando indicadores previsionales:', err);
        if (isMounted) setPayrollParams(getPrevisionalParametersForPeriod(period));
      } finally {
        if (isMounted) setLoadingPrevired(false);
      }
    };

    loadPrevired();
    return () => { isMounted = false; };
  }, [period]);

  const handleSetAfp = (afp: PensionSystem, value: number) => {
    setPayrollParams(prev => ({
      ...prev,
      afpCommissions: {
        ...prev.afpCommissions,
        [afp]: value
      }
    }));
  };

  /** Trae los indicadores publicados hoy en previred.com (mes vigente) y los guarda para todo el sistema. */
  const handleLoadOfficialPreviredMayo2026 = async () => {
    setLoadingPrevired(true);
    try {
      const r = await fetch('/api/previred/indicadores');
      const d = await r.json().catch(() => null);
      if (!d?.ok) { setPreviredStatusMsg(`No se pudo leer Previred: ${d?.error || r.status}`); return; }
      const ind = d.indicadores;
      const base = getPrevisionalParametersForPeriod(ind.period);
      const [y, m] = String(ind.period).split('-').map(Number);
      setSelectedYear(y); setSelectedMonth(m);
      setPayrollParams({ ...base, period: ind.period, uf: ind.uf, utm: ind.utm, imm: ind.imm, topeImponibleAfpUf: ind.topeImponibleAfpUf, topeImponibleAfcUf: ind.topeImponibleAfcUf, tasaSisPercent: ind.tasaSisPercent,
        afpCommissions: { ...base.afpCommissions, ...(ind.afpCommissions || {}) }, tramosAsignacionFamiliar: { ...base.tramosAsignacionFamiliar, ...(ind.tramosAsignacionFamiliar || {}) } });
      setPreviredStatusMsg(d.guardado
        ? `Indicadores de ${ind.period} leídos de previred.com y guardados para todo el sistema (UF al ${String(ind.ufFecha).split('-').reverse().join('-')}: $${Number(ind.uf).toLocaleString('es-CL', { minimumFractionDigits: 2 })}).`
        : `Indicadores de ${ind.period} leídos de previred.com. ${d.motivo || ''}`);
    } catch (e: any) {
      setPreviredStatusMsg('No se pudo leer Previred: ' + (e?.message || e));
    } finally { setLoadingPrevired(false); }
  };

  const handleSavePrevired = async () => {
    setLoadingPrevired(true);
    setPreviredSaveSuccess(false);
    try {
      await setDoc(doc(db, 'previsionalIndicators', period), {
        ...payrollParams,
        period,
        fuente: 'manual',
        updatedAt: new Date().toISOString()
      }, { merge: true });

      try {
        localStorage.setItem(`gestok_previred_params_${period}`, JSON.stringify(payrollParams));
      } catch {}

      setPreviredSaveSuccess(true);
      setPreviredStatusMsg(`Indicadores previsionales guardados en base de datos central para ${period}.`);
      setTimeout(() => setPreviredSaveSuccess(false), 4000);
    } catch (e: any) {
      console.error(e);
      alert('Error al guardar indicadores previsionales: ' + (e.message || 'Error de conexión'));
    } finally {
      setLoadingPrevired(false);
    }
  };

  // ==========================================
  // ESTADO UF & MONEDAS EXTRANJERAS (BANCO CENTRAL)
  // ==========================================
  const [currencyYear, setCurrencyYear] = useState<number>(2026);
  const [currencyMonth, setCurrencyMonth] = useState<number>(new Date().getMonth() + 1);
  const [currencyRates, setCurrencyRates] = useState<ExchangeRate[]>([]);
  const [loadingCurrencies, setLoadingCurrencies] = useState(false);
  const [currencyStatusMsg, setCurrencyStatusMsg] = useState<string | null>(null);
  const [savingGlobalRates, setSavingGlobalRates] = useState(false);

  // Formulario de edición rápida para una fecha
  const [selectedRateDate, setSelectedRateDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  // Sin valores de ejemplo: se parte en 0 y se completa con "Cargar" desde lo publicado
  const [rateUf, setRateUf] = useState<number>(0);
  const [rateDolar, setRateDolar] = useState<number>(0);
  const [rateEuro, setRateEuro] = useState<number>(0);
  const [rateUtm, setRateUtm] = useState<number>(0);
  const [rateYen, setRateYen] = useState<number>(0);
  const [rateIpc, setRateIpc] = useState<number>(0);
  const [revision, setRevision] = useState<any>(null); // última revisión del agente diario
  const [guardados, setGuardados] = useState(0); // recarga la tabla después de guardar

  const cargarEnFormulario = (r?: Partial<ExchangeRate>) => {
    setRateUf(Number(r?.uf) || 0);
    setRateDolar(Number(r?.dolar) || 0);
    setRateEuro(Number(r?.euro) || 0);
    setRateUtm(Number(r?.utm) || 0);
    setRateYen(Number(r?.yen) || 0);
    setRateIpc(Number(r?.ipc) || 0);
  };

  // Cargar tasas del año/mes seleccionado
  useEffect(() => {
    let isMounted = true;
    const loadCurrencies = async () => {
      setLoadingCurrencies(true);
      try {
        const globalRef = collection(db, 'globalExchangeRates');
        const snap = await getDocs(globalRef);
        if (isMounted) setRevision(snap.docs.find(d => d.id === '_revision')?.data() || null);
        let list = snap.docs.filter(d => d.id !== '_revision').map(d => ({ id: d.id, ...d.data() } as ExchangeRate));

        const prefix = `${currencyYear}-${String(currencyMonth).padStart(2, '0')}`;
        const hoy = hoyChile();
        list = list.filter(r => r.date && r.date.startsWith(prefix) && r.date <= fechaMaximaIndicador('uf', hoy));

        if (list.length === 0) {
          // Generar base oficial de banco central
          const raw = generateOfficialChileanIndicators(`${currencyYear}-01-01`);
          const monthGen = raw
            .filter(r => r.date.startsWith(prefix))
            .map(r => ({
              id: r.date,
              date: r.date,
              uf: r.uf,
              dolar: r.dolar,
              utm: r.utm,
              euro: r.euro,
              yen: r.yen,
              ipc: r.ipc,
              ipcAcomulado: r.ipcAcomulado
            }));
          list = monthGen;
        }

        // UTM e IPC son mensuales: se muestran en todos los días del mes. Los días cerrados usan el valor oficial.
        const enDia1 = list.find(r => r.date === `${prefix}-01`);
        const utmMes = getOfficialUTM(prefix) || Number(enDia1?.utm) || 0;
        const ipcMes = ipcMensualOficial(prefix) ?? enDia1?.ipc;
        list = list.map(r => {
          const uf = valorOficialFijo('uf', r.date) ?? r.uf;
          const dolar = valorOficialFijo('dolar', r.date) ?? r.dolar;
          const euro = valorOficialFijo('euro', r.date) ?? r.euro;
          const corregido = ([[uf, r.uf], [dolar, r.dolar], [euro, r.euro]] as const).some(([a, b]) => Number(b) > 0 && Math.abs(Number(a) - Number(b)) > 0.005);
          return { ...r, uf, dolar, euro, utm: utmMes, ipc: ipcMes, corregido } as ExchangeRate;
        });
        list.sort((a, b) => b.date.localeCompare(a.date));
        if (isMounted) setCurrencyRates(list);
      } catch (err) {
        console.error('Error loading currencies:', err);
      } finally {
        if (isMounted) setLoadingCurrencies(false);
      }
    };

    loadCurrencies();
    return () => { isMounted = false; };
  }, [currencyYear, currencyMonth, guardados]);

  const handleSaveSingleRate = async (e: React.FormEvent) => {
    e.preventDefault();
    // Solo se guarda lo que tiene valor: un 0 no es un dato. UTM e IPC son mensuales y no se graban en un día suelto.
    const conValor = Object.fromEntries(Object.entries({ uf: rateUf, dolar: rateDolar, euro: rateEuro, yen: rateYen }).filter(([, v]) => v > 0));
    const dia1 = `${selectedRateDate.slice(0, 7)}-01`;
    const mensual: Record<string, number> = {};
    if (rateUtm > 0) mensual.utm = rateUtm;
    if (rateIpc !== 0) mensual.ipc = rateIpc;
    if (!Object.keys(conValor).length && !Object.keys(mensual).length) { alert('No hay valores para guardar: todos están en 0.'); return; }
    // La UF cambia muy poco de un día a otro: un salto grande indica que se está guardando en la fecha equivocada
    const vecina = currencyRates.filter(r => r.date !== selectedRateDate && Number(r.uf) > 0)
      .map(r => ({ uf: Number(r.uf), dias: Math.abs(Date.parse(r.date) - Date.parse(selectedRateDate)) / 86400000 }))
      .sort((a, b) => a.dias - b.dias)[0];
    if (rateUf > 0 && vecina && vecina.dias <= 31 && Math.abs(rateUf / vecina.uf - 1) > 0.0008 * vecina.dias
      && !window.confirm('La UF ingresada no calza con la de los días cercanos. ¿Seguro que corresponde a esa fecha?')) return;
    setSavingGlobalRates(true);
    try {
      // Un valor oficial ya publicado no se puede cambiar a mano
      const [dDia, dMes] = await Promise.all([getDoc(doc(db, 'globalExchangeRates', selectedRateDate)), getDoc(doc(db, 'globalExchangeRates', dia1))]);
      const gDia: any = dDia.data() || {}, gMes: any = dMes.data() || {}, per = selectedRateDate.slice(0, 7);
      const publicados: [string, number, number | undefined][] = [
        ['UF', rateUf, valorOficialFijo('uf', selectedRateDate) ?? gDia.uf],
        ['Dólar', rateDolar, valorOficialFijo('dolar', selectedRateDate) ?? gDia.dolar],
        ['Euro', rateEuro, valorOficialFijo('euro', selectedRateDate) ?? gDia.euro],
        ['UTM', rateUtm, getOfficialUTM(per) || gMes.utm],
      ];
      const choques = publicados.filter(([, v, of]) => v > 0 && Number(of) > 0 && Math.abs(v - Number(of)) > 0.005)
        .map(([n, , of]) => `• ${n}: $${Number(of).toLocaleString('es-CL', { maximumFractionDigits: 2 })}`);
      const ipcOf = ipcMensualOficial(per) ?? gMes.ipc;
      if (rateIpc !== 0 && ipcOf !== undefined && Math.abs(rateIpc - ipcOf) > 0.001) choques.push(`• IPC: ${Number(ipcOf).toLocaleString('es-CL')}%`);
      if (choques.length) {
        alert(`No se puede cambiar: la fuente oficial ya publicó estos valores para el ${selectedRateDate.split('-').reverse().join('/')}:\n\n${choques.join('\n')}`);
        return;
      }
      const payload = { id: selectedRateDate, date: selectedRateDate, ...conValor };
      const payloadMes = { id: dia1, date: dia1, ...mensual };
      const guardarEn = async (ruta: string[]) => {
        const [raiz, ...resto] = ruta;
        if (Object.keys(conValor).length) await setDoc(doc(db, raiz, ...resto, selectedRateDate), payload, { merge: true });
        if (Object.keys(mensual).length) await setDoc(doc(db, raiz, ...resto, dia1), payloadMes, { merge: true });
      };

      // Guardar en colección global de referencia
      await guardarEn(['globalExchangeRates']);

      // Replicar a todos los estudios existentes para que tengan los datos en vivo de forma transparente
      try {
        const studiesSnap = await getDocs(collection(db, 'studies'));
        for (const stDoc of studiesSnap.docs) {
          await guardarEn(['studies', stDoc.id, 'exchangeRates']);
        }
      } catch (err) {
        console.warn('Replicación a estudios individuales con advertencia:', err);
      }

      // Actualizar estado local
      setGuardados(n => n + 1);

      setCurrencyStatusMsg(`Valores del ${selectedRateDate.split('-').reverse().join('/')} guardados y propagados a todos los estudios.`);
      setTimeout(() => setCurrencyStatusMsg(null), 4000);
    } catch (err: any) {
      console.error(err);
      alert('Error al guardar tasa: ' + (err.message || 'Error de red'));
    } finally {
      setSavingGlobalRates(false);
    }
  };

  const afpList: { id: PensionSystem; name: string; cod: string }[] = [
    { id: 'CAPITAL', name: 'AFP Capital', cod: '34' },
    { id: 'CUPRUM', name: 'AFP Cuprum', cod: '03' },
    { id: 'HABITAT', name: 'AFP Habitat', cod: '05' },
    { id: 'MODELO', name: 'AFP Modelo', cod: '32' },
    { id: 'PLANVITAL', name: 'AFP PlanVital', cod: '08' },
    { id: 'PROVIDA', name: 'AFP ProVida', cod: '29' },
    { id: 'UNO', name: 'AFP Uno', cod: '33' }
  ];

  return (
    <div className="space-y-6">
      {/* Banner Principal Super Administrador */}
      <div className="bg-slate-900 text-white p-6 rounded-3xl border border-indigo-900/50 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-mono font-bold">
              Centro Maestro Exclusivo Super Administrador
            </span>
          </div>
          <h2 className="text-xl font-black text-white tracking-tight flex items-center gap-2" title="Permite mantener al día de manera centralizada y silenciosa todas las UF, monedas extranjeras y tablas oficiales de Previred. Los estudios y empresas consumen estos datos automáticamente en sus cálculos.">
            Gestión Central de Indicadores Económicos & Previsionales
          </h2>
        </div>

        {/* Selector de Pestaña */}
        <div className="bg-slate-800/90 p-1.5 rounded-2xl border border-slate-700 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('previred')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'previred'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-700'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Previred & Remuneraciones</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('currencies')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'currencies'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-700'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>UF & Monedas Extranjeras</span>
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SECCIÓN 1: INDICADORES PREVISIONALES PREVIRED              */}
      {/* ========================================================= */}
      {activeSubTab === 'previred' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-white space-y-6 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                Tabla Oficial de Parámetros Previsionales ({period})
              </h3>
              <p className="text-xs text-slate-400">
                Afecta directamente el cálculo de nóminas, cotizaciones AFP, topes imponibles y asignación familiar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5">
                <Calendar className="w-4 h-4 text-indigo-400" />
                <span className="text-xs font-bold text-slate-400">Período:</span>
                <select
                  value={selectedYear}
                  onChange={e => setSelectedYear(parseInt(e.target.value, 10))}
                  className="bg-transparent text-white font-bold font-mono focus:outline-none cursor-pointer text-xs"
                >
                  {[2027, 2026, 2025, 2024].map(y => (
                    <option key={y} value={y} className="bg-slate-900 text-white">{y}</option>
                  ))}
                </select>
                <select
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(parseInt(e.target.value, 10))}
                  className="bg-transparent text-white font-bold font-mono focus:outline-none cursor-pointer text-xs"
                >
                  {[
                    { m: 1, label: 'Enero' },
                    { m: 2, label: 'Febrero' },
                    { m: 3, label: 'Marzo' },
                    { m: 4, label: 'Abril' },
                    { m: 5, label: 'Mayo' },
                    { m: 6, label: 'Junio' },
                    { m: 7, label: 'Julio' },
                    { m: 8, label: 'Agosto' },
                    { m: 9, label: 'Septiembre' },
                    { m: 10, label: 'Octubre' },
                    { m: 11, label: 'Noviembre' },
                    { m: 12, label: 'Diciembre' }
                  ].map(item => (
                    <option key={item.m} value={item.m} className="bg-slate-900 text-white">{item.label}</option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleLoadOfficialPreviredMayo2026}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-750 text-indigo-300 hover:text-white rounded-xl text-xs font-bold border border-slate-700 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                title="Leer los indicadores vigentes publicados en previred.com y guardarlos para todo el sistema"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Traer de Previred (mes vigente)</span>
              </button>
            </div>
          </div>

          {previredStatusMsg && (
            <div className="bg-slate-800/80 border border-slate-700 text-indigo-300 text-xs px-4 py-2.5 rounded-xl flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>{previredStatusMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Columna 1: Índices Monetarios & Topes */}
            <div className="space-y-4">
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h4 className="text-xs font-bold text-amber-400 flex items-center gap-1.5 border-b border-slate-800 pb-2">
                  <DollarSign className="w-3.5 h-3.5" />
                  1. Índices & Sueldo Mínimo (IMM)
                </h4>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Valor UF del Período ($):</label>
                    <InputNumeroEvento
                      value={payrollParams.uf || 0}
                      onChange={e => setPayrollParams(prev => ({ ...prev, uf: parseFloat(e.target.value) || 0 }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
  decimales={2}
/>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Valor UTM del Período ($):</label>
                    <InputNumeroEvento
                      value={payrollParams.utm || 0}
                      onChange={e => setPayrollParams(prev => ({ ...prev, utm: parseFloat(e.target.value) || 0 }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
  decimales={0}
/>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Ingreso Mínimo Mensual - IMM ($):</label>
                    <InputNumeroEvento
                      value={payrollParams.imm || 0}
                      onChange={e => setPayrollParams(prev => ({ ...prev, imm: parseFloat(e.target.value) || 0 }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
  decimales={0}
/>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">Ley 21.830 (desde mayo 2026): $553.553</span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h4 className="text-xs font-bold text-indigo-400 flex items-center gap-1.5 border-b border-slate-800 pb-2">
                  <TrendingUp className="w-3.5 h-3.5" />
                  2. Rentas Topes Imponibles (UF)
                </h4>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Tope Imponible AFP / Salud (UF):</label>
                    <div className="flex items-center gap-2">
                      <InputNumeroEvento
                        value={payrollParams.topeImponibleAfpUf || 0}
                        onChange={e => setPayrollParams(prev => ({ ...prev, topeImponibleAfpUf: parseFloat(e.target.value) || 0 }))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
  decimales={1}
/>
                      <span className="text-xs font-mono font-bold text-indigo-400 shrink-0">
                        ${Math.round((payrollParams.topeImponibleAfpUf || 0) * (payrollParams.uf || 0)).toLocaleString('es-CL')}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">Oficial Previred 2026: 90,0 UF</span>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Tope Seguro de Cesantía - AFC (UF):</label>
                    <div className="flex items-center gap-2">
                      <InputNumeroEvento
                        value={payrollParams.topeImponibleAfcUf || 0}
                        onChange={e => setPayrollParams(prev => ({ ...prev, topeImponibleAfcUf: parseFloat(e.target.value) || 0 }))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
  decimales={1}
/>
                      <span className="text-xs font-mono font-bold text-indigo-400 shrink-0">
                        ${Math.round((payrollParams.topeImponibleAfcUf || 0) * (payrollParams.uf || 0)).toLocaleString('es-CL')}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 mt-0.5 block">Oficial Previred 2026: 135,2 UF</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Columna 2: Tasas de AFP */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3 flex flex-col justify-between">
              <div>
                <h4 className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 border-b border-slate-800 pb-2 mb-3">
                  <Shield className="w-3.5 h-3.5" />
                  3. Tasas Cotización AFP (Fondo 10% + Comisión)
                </h4>

                <div className="space-y-2 text-xs">
                  {afpList.map(afp => {
                    const val = payrollParams.afpCommissions[afp.id] || 0;
                    return (
                      <div key={afp.id} className="flex items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 px-3 py-2 rounded-xl">
                        <div>
                          <span className="font-bold text-white block">{afp.name}</span>
                          <span className="text-[10px] font-mono text-slate-500">Cód: {afp.cod} | Fondo: 10% + {(val - 10).toFixed(2)}%</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <InputNumeroEvento
                            value={val}
                            onChange={e => handleSetAfp(afp.id, parseFloat(e.target.value) || 0)}
                            className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-right text-emerald-400 font-mono font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none text-xs"
  decimales={2}
/>
                          <span className="text-xs font-bold text-slate-400">%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Tasa SIS Empleador (%):</label>
                  <InputNumeroEvento
                    value={payrollParams.tasaSisPercent || 0}
                    onChange={e => setPayrollParams(prev => ({ ...prev, tasaSisPercent: parseFloat(e.target.value) || 0 }))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
  decimales={2}
/>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Previred 2026: ene-mar 1,54% / abr-jun 1,62% / jul 2,00% / desde ago 1,78% (integrado)</span>
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Tasa Mutual Básica (%):</label>
                  <InputNumeroEvento
                    value={payrollParams.tasaMutualPercent || 0}
                    onChange={e => setPayrollParams(prev => ({ ...prev, tasaMutualPercent: parseFloat(e.target.value) || 0 }))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
  decimales={2}
/>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Básica + SANNA: 0,93%</span>
                </div>
              </div>
            </div>

            {/* Columna 3: Tramos de Asignación Familiar */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3 flex flex-col justify-between">
              <div>
                <h4 className="text-xs font-bold text-rose-400 flex items-center gap-1.5 border-b border-slate-800 pb-2 mb-3">
                  <Layers className="w-3.5 h-3.5" />
                  4. Asignación Familiar (Tramos & Límites)
                </h4>

                <div className="space-y-3 text-xs">
                  {/* Tramo A */}
                  <div className="bg-slate-900/90 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                    <span className="font-bold text-amber-300 block text-xs">Tramo 1 (A) - Monto y Límite Renta:</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Monto por Carga ($):</span>
                        <InputNumeroEvento
                          value={payrollParams.tramosAsignacionFamiliar?.tramoA || 0}
                          onChange={e => setPayrollParams(prev => ({
                            ...prev,
                            tramosAsignacionFamiliar: { ...prev.tramosAsignacionFamiliar, tramoA: parseInt(e.target.value, 10) || 0 }
                          }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono font-bold text-xs"
  decimales={4}
/>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Renta Máxima ($):</span>
                        <InputNumeroEvento
                          value={payrollParams.tramosAsignacionFamiliar?.limiteA || 0}
                          onChange={e => setPayrollParams(prev => ({
                            ...prev,
                            tramosAsignacionFamiliar: { ...prev.tramosAsignacionFamiliar, limiteA: parseInt(e.target.value, 10) || 0 }
                          }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono font-bold text-xs"
  decimales={4}
/>
                      </div>
                    </div>
                  </div>

                  {/* Tramo B */}
                  <div className="bg-slate-900/90 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                    <span className="font-bold text-amber-300 block text-xs">Tramo 2 (B) - Monto y Límite Renta:</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Monto por Carga ($):</span>
                        <InputNumeroEvento
                          value={payrollParams.tramosAsignacionFamiliar?.tramoB || 0}
                          onChange={e => setPayrollParams(prev => ({
                            ...prev,
                            tramosAsignacionFamiliar: { ...prev.tramosAsignacionFamiliar, tramoB: parseInt(e.target.value, 10) || 0 }
                          }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono font-bold text-xs"
  decimales={4}
/>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Renta Máxima ($):</span>
                        <InputNumeroEvento
                          value={payrollParams.tramosAsignacionFamiliar?.limiteB || 0}
                          onChange={e => setPayrollParams(prev => ({
                            ...prev,
                            tramosAsignacionFamiliar: { ...prev.tramosAsignacionFamiliar, limiteB: parseInt(e.target.value, 10) || 0 }
                          }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono font-bold text-xs"
  decimales={4}
/>
                      </div>
                    </div>
                  </div>

                  {/* Tramo C */}
                  <div className="bg-slate-900/90 border border-slate-800 p-2.5 rounded-xl space-y-1.5">
                    <span className="font-bold text-amber-300 block text-xs">Tramo 3 (C) - Monto y Límite Renta:</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Monto por Carga ($):</span>
                        <InputNumeroEvento
                          value={payrollParams.tramosAsignacionFamiliar?.tramoC || 0}
                          onChange={e => setPayrollParams(prev => ({
                            ...prev,
                            tramosAsignacionFamiliar: { ...prev.tramosAsignacionFamiliar, tramoC: parseInt(e.target.value, 10) || 0 }
                          }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono font-bold text-xs"
  decimales={4}
/>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Renta Máxima ($):</span>
                        <InputNumeroEvento
                          value={payrollParams.tramosAsignacionFamiliar?.limiteC || 0}
                          onChange={e => setPayrollParams(prev => ({
                            ...prev,
                            tramosAsignacionFamiliar: { ...prev.tramosAsignacionFamiliar, limiteC: parseInt(e.target.value, 10) || 0 }
                          }))}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono font-bold text-xs"
  decimales={4}
/>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Botón Guardar */}
              <div className="pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleSavePrevired}
                  disabled={loadingPrevired}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/40 cursor-pointer disabled:opacity-50"
                >
                  {previredSaveSuccess ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>¡Guardado Exitosamente!</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{loadingPrevired ? 'Guardando en Base de Datos...' : `Guardar Parámetros Previred ${period}`}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECCIÓN 2: UF & MONEDAS EXTRANJERAS (BANCO CENTRAL / SII)  */}
      {/* ========================================================= */}
      {activeSubTab === 'currencies' && (
        <div className="space-y-6">
          {/* Panel de Ingreso Diario / Mensual */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-white space-y-4 shadow-xl">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Globe className="w-5 h-5 text-indigo-400" />
                  Carga y Edición de Valores UF, Dólar, Euro, UTM & IPC
                </h3>
                <p className="text-xs text-slate-400">
                  Guarda valores oficiales para cualquier día o mes y los propaga automáticamente a todos los estudios contables del sistema.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 font-bold">Ver Mes:</span>
                <select
                  value={currencyYear}
                  onChange={e => setCurrencyYear(parseInt(e.target.value, 10))}
                  className="bg-slate-800 border border-slate-700 text-white rounded-lg px-2.5 py-1 text-xs font-mono font-bold"
                >
                  {[2027, 2026, 2025, 2024].map(y => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                <select
                  value={currencyMonth}
                  onChange={e => setCurrencyMonth(parseInt(e.target.value, 10))}
                  className="bg-slate-800 border border-slate-700 text-white rounded-lg px-2.5 py-1 text-xs font-bold"
                >
                  {[
                    { m: 1, label: 'Enero' },
                    { m: 2, label: 'Febrero' },
                    { m: 3, label: 'Marzo' },
                    { m: 4, label: 'Abril' },
                    { m: 5, label: 'Mayo' },
                    { m: 6, label: 'Junio' },
                    { m: 7, label: 'Julio' },
                    { m: 8, label: 'Agosto' },
                    { m: 9, label: 'Septiembre' },
                    { m: 10, label: 'Octubre' },
                    { m: 11, label: 'Noviembre' },
                    { m: 12, label: 'Diciembre' }
                  ].map(item => (
                    <option key={item.m} value={item.m}>{item.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {currencyStatusMsg && (
              <div className="bg-emerald-950/80 border border-emerald-700/80 text-emerald-300 text-xs px-4 py-2 rounded-xl flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{currencyStatusMsg}</span>
              </div>
            )}

            {/* Formulario de Carga Directa */}
            <form onSubmit={handleSaveSingleRate} className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Fecha:</label>
                  <input
                    type="date"
                    value={selectedRateDate}
                    onChange={e => {
                      const d = e.target.value;
                      setSelectedRateDate(d);
                      const existing = currencyRates.find(r => r.date === d);
                      // Si la fecha no está en la tabla, el formulario se limpia: no debe arrastrar los valores de otro día
                      cargarEnFormulario(existing);
                    }}
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1">UF ($):</label>
                  <InputNumeroEvento
                    value={rateUf}
                    onChange={e => setRateUf(parseFloat(e.target.value) || 0)}
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-emerald-400 font-mono font-bold"
  decimales={2}
/>
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1">Dólar USD ($):</label>
                  <InputNumeroEvento
                    value={rateDolar}
                    onChange={e => setRateDolar(parseFloat(e.target.value) || 0)}
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-sky-400 font-mono font-bold"
  decimales={2}
/>
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1">Euro EUR ($):</label>
                  <InputNumeroEvento
                    value={rateEuro}
                    onChange={e => setRateEuro(parseFloat(e.target.value) || 0)}
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-indigo-400 font-mono font-bold"
  decimales={2}
/>
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1">UTM ($):</label>
                  <InputNumeroEvento
                    value={rateUtm}
                    onChange={e => setRateUtm(parseFloat(e.target.value) || 0)}
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-amber-400 font-mono font-bold"
  decimales={0}
/>
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1">Yen JPY ($):</label>
                  <InputNumeroEvento
                    value={rateYen}
                    onChange={e => setRateYen(parseFloat(e.target.value) || 0)}
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-purple-400 font-mono font-bold"
  decimales={2}
/>
                </div>

                <div>
                  <label className="block text-slate-400 font-bold mb-1">IPC Mensual (%):</label>
                  <InputNumeroEvento
                    value={rateIpc}
                    onChange={e => setRateIpc(parseFloat(e.target.value) || 0)}
                    required
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-rose-400 font-mono font-bold"
  decimales={2}
/>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingGlobalRates}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingGlobalRates ? 'Guardando...' : `Guardar & Propagar ${selectedRateDate}`}</span>
                </button>
              </div>
            </form>

            {revision?.revisadoEn && (
              <p className={`text-xs ${revision.errores?.length ? 'text-amber-300' : 'text-emerald-300'}`}>
                Última revisión automática con el SII y el Banco Central: {new Date(revision.revisadoEn).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'short', timeStyle: 'short' })}. Agregados: {revision.agregados || 0}. Corregidos: {revision.corregidos || 0}.
                {revision.errores?.length ? ` No se pudo revisar: ${revision.errores.join('; ')}.` : ''}
              </p>
            )}

            {/* Valores mensuales */}
            {(() => {
              const per = `${currencyYear}-${String(currencyMonth).padStart(2, '0')}`;
              const utm = getOfficialUTM(per);
              const ipc = ipcMensualOficial(per);
              return (
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-300">
                  <span>UTM del mes: <strong className="text-amber-300">{utm > 0 ? `$${utm.toLocaleString('es-CL')}` : 'no publicada'}</strong></span>
                  <span>IPC del mes: <strong className="text-rose-300">{ipc !== undefined ? `${ipc.toLocaleString('es-CL')}%` : 'no publicado'}</strong></span>
                  {ipc !== undefined && <span>IPC acumulado del año: <strong className="text-rose-300">{getOfficialIPC(per).accumulated.toLocaleString('es-CL')}%</strong></span>}
                  <span className="text-slate-400">{currencyRates.length} días. Sin dólar ni euro en fines de semana y feriados: rige el último día hábil.</span>
                </div>
              );
            })()}

            {/* Tabla con los valores del mes */}
            <div className="overflow-x-auto rounded-2xl border border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3 text-right">UF ($)</th>
                    <th className="py-2.5 px-3 text-right">Dólar ($)</th>
                    <th className="py-2.5 px-3 text-right">Euro ($)</th>
                    <th className="py-2.5 px-3 text-right">UTM ($)</th>
                    <th className="py-2.5 px-3 text-right">Yen ($)</th>
                    <th className="py-2.5 px-3 text-right">IPC (%)</th>
                    <th className="py-2.5 px-3 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {currencyRates.map(r => (
                    <tr key={r.date} className="hover:bg-slate-850/60 transition-colors">
                      <td className="py-2 px-3 font-bold text-white">{String(r.date).split('-').reverse().join('/')}{(r as any).corregido && <span className="block text-[10px] font-sans font-semibold text-amber-300">Se usa el oficial: lo guardado está errado</span>}</td>
                      <td className="py-2 px-3 text-right text-emerald-400">{valorIndicador(r.uf, 2)}</td>
                      <td className="py-2 px-3 text-right text-sky-400">{valorIndicador(r.dolar, 2)}</td>
                      <td className="py-2 px-3 text-right text-indigo-400">{valorIndicador(r.euro, 2)}</td>
                      <td className="py-2 px-3 text-right text-amber-400">{valorIndicador(r.utm, 0)}</td>
                      <td className="py-2 px-3 text-right text-purple-400">{valorIndicador(r.yen, 2)}</td>
                      <td className="py-2 px-3 text-right text-rose-400">{typeof r.ipc === 'number' ? `${r.ipc.toLocaleString('es-CL')}%` : '—'}</td>
                      <td className="py-2 px-3 text-center font-sans">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRateDate(r.date);
                            cargarEnFormulario(r);
                          }}
                          className="px-2 py-0.5 bg-slate-800 hover:bg-indigo-600 text-slate-300 hover:text-white rounded-md text-[11px] font-semibold transition-colors"
                        >
                          Cargar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {currencyRates.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500 font-sans">
                        No hay registros en este mes. Use el formulario arriba para agregar valores.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminIndicatorsCenter;
