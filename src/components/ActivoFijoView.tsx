import React, { useState, useMemo, useEffect } from 'react';
import { InputNumeroEvento } from './ui/NumeroCL';
import { 
  Building2, Plus, Download, FileSpreadsheet, Calculator, 
  RefreshCw, Sparkles, Trash2, Edit3, ShieldAlert, CheckCircle2, 
  Search, Sliders, DollarSign, Calendar, FileText, Check, ExternalLink, TrendingUp
} from 'lucide-react';
import { Company, ChartOfAccount, Voucher, MasterAccountingParameters, CostCenterMaster, ExpenseItemMaster } from '../types';
import { SearchableAccountSelect } from './SearchableAccountSelect';
import { ImportarActivosModal } from './ImportarActivosModal';
import { ORIGEN_APERTURA, sugerirCuentas } from '../utils/cierreAnio';
import { pesosAF, esCuentaActivoFijo, ActivoContable, Asiento, CATEGORIAS_AF, CuentasActivo, FilaImportada, asientoCorreccion, asientoDepreciacion, cuadraturaActivoFijo, ComprobanteProceso, estaVigente, finDeMes, movimientosDelMes, nombrePeriodoAF, planProcesoMensual, procesosDelAnio, ajustesVRde, asientoValorRazonable, asientoTraspasoSuperavit, superavitAlBaja, TOLERANCIA_AF } from '../utils/activoFijoContable';
import { db } from '../lib/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { StandardModuleHeader } from './StandardModuleHeader';
import { calcularDepreciacion, regimenAplicaCM, CriterioLibros, factorCM } from '../utils/depreciacion';
import { ipcPuntosOficial } from '../utils/ipcOficial';
import { ipcMensualOficial } from '../utils/chileanEconomicIndicators';

export interface FixedAsset {
  id: string;
  code: string; // Ej: AF-001
  name: string; // Ej: Camión Mercedes Benz 2024
  category: string; // clave de CATEGORIAS_AF
  invoiceNumber?: string;
  supplierRut?: string;
  supplierName?: string;
  acquisitionDate: string; // YYYY-MM-DD
  acquisitionValue: number; // Valor Neto Compra ($)
  residualValue?: number; // Valor Residual ($)
  
  // Parámetros Tributarios (LIR Art. 31 N°5)
  usefulLifeTributariaMonths: number; // Vida útil tributaria en meses (ej: 36)
  tipoDepreciacionTributaria: 'LINEAL' | 'ACELERADA_UN_TERCIO' | 'INSTANTANEA_PROPYME';
  
  // Parámetros Financieros (IFRS / NIIF)
  usefulLifeIFRSMonths: number; // Vida útil IFRS en meses (ej: 60)
  
  accountAssetId?: string; // Cuenta de Activo Fijo (1201...)
  accountDepreciationId?: string; // Cuenta Depreciación Acumulada (1202...)
  accountExpenseId?: string; // Cuenta Gasto Depreciación (4102...)
  costCenter?: string;  // solo si la cuenta de gasto lo exige
  expenseItem?: string; // solo si la cuenta de gasto lo exige

  // Saldos de apertura (bienes que vienen de otra contabilidad), al 31/12 de aperturaAnio
  aperturaAnio?: number;
  aperturaValor?: number;
  aperturaDepAcumulada?: number;
  aperturaMesesRestantes?: number;
  aperturaValorTrib?: number;   // solo si la tributaria venía distinta de los libros
  aperturaDepAcumuladaTrib?: number;
  aperturaMesesRestantesTrib?: number;
  cambiosVidaFinanciera?: { desde: string; meses: number }[];
  valoresRazonables?: { mes: string; valor: number; meses?: number }[];

  // Baja del bien (venta, siniestro, desuso)
  bajaFecha?: string; // AAAA-MM-DD
  bajaMotivo?: string;

  // Registro contable del que nació o con el que se dio de baja (comprobante|línea)
  origenLinea?: string;
  bajaLinea?: string;
  
  createdAt?: string;
}

type CuentaAF = 'correccionMonetariaAccountId' | 'superavitValorRazonableAccountId' | 'perdidaValorRazonableAccountId' | 'resultadosAcumuladosAccountId';

interface ActivoFijoViewProps {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  vouchers?: Voucher[];
  /** Graba en una sola operación las reversas y el proceso del mes, y anula lo que sobra; devuelve los números nuevos. */
  onProcesarMes?: (comprobantes: ComprobanteProceso[], motivo: string, anular: string[]) => Promise<number[]>;
  periodoInicial?: string; // AAAA-MM
  onGuardarCuenta?: (campo: CuentaAF, accountId: string) => Promise<void>;
  costCenters?: CostCenterMaster[];
  expenseItems?: ExpenseItemMaster[];
  onNavigateToLibroDiario?: (voucherId?: string) => void;
  onNavigateToVoucher?: (voucherId: string) => void;
  masterParams?: MasterAccountingParameters | null;
}

/** Montos que salen de los libros con la baja: los del 1 de enero, o el costo si se compró este año. */
const montosBaja = (a: FixedAsset, c: ReturnType<typeof calcularDepreciacion>, anio: number, fecha = a.bajaFecha) => {
  const vr = ajustesVRde({ activo: { ...a, bajaFecha: fecha } as unknown as ActivoContable, calculo: c }, anio).reduce((t, x) => t + x.monto, 0);
  const m = !a.aperturaAnio && String(a.acquisitionDate).startsWith(`${anio}-`) ? { bruto: Math.round(Number(a.acquisitionValue) || 0), dep: 0 } : { bruto: c.financiero.brutoInicial, dep: c.financiero.depAcumuladaInicial };
  return { ...m, bruto: m.bruto + vr };
};

const siguienteCodigo = (assets: FixedAsset[]) => {
  const n = assets.reduce((m, a) => Math.max(m, Number(/^AF-(\d+)$/i.exec(String(a.code || ''))?.[1]) || 0), 0) + 1;
  return `AF-${String(n).padStart(3, '0')}`;
};

export const ActivoFijoView: React.FC<ActivoFijoViewProps> = ({
  studyId,
  company,
  accounts,
  vouchers = [],
  onProcesarMes,
  periodoInicial,
  onNavigateToLibroDiario,
  onNavigateToVoucher,
  masterParams,
  onGuardarCuenta,
  costCenters = [],
  expenseItems = []
}) => {
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  
  // Modal de Nuevo Activo
  const [showModal, setShowModal] = useState(false);
  const [showImportar, setShowImportar] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Partial<FixedAsset> | null>(null);

  // Periodo de Cálculo
  const [calculationYear, setCalculationYear] = useState<number>(() => Number(String(periodoInicial || '').slice(0, 4)) || new Date().getFullYear());
  const [calculationMonth, setCalculationMonth] = useState<number>(() => Number(String(periodoInicial || '').slice(5, 7)) || new Date().getMonth() + 1);
  const moverMes = (n: number) => { const t = calculationYear * 12 + calculationMonth - 1 + n; setCalculationYear(Math.floor(t / 12)); setCalculationMonth((t % 12) + 1); };
  const nombreMes = nombrePeriodoAF(calculationYear, calculationMonth);
  const finMes = finDeMes(calculationYear, calculationMonth);
  const [ipcAccumulatedRate, setIpcAccumulatedRate] = useState<number>(0); // solo si falta el IPC oficial
  // Corrección monetaria con el IPC oficial (INE), mes a mes según el Art. 41; si falta algún mes, se usa el % ingresado
  const [usarIpcOficial, setUsarIpcOficial] = useState(true);

  // Cargar Activos de Firestore
  const fetchAssets = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'studies', studyId, 'companies', company.id, 'fixedAssets'));
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as FixedAsset)).sort((a, b) => String(a.code).localeCompare(String(b.code), 'es', { numeric: true }));
      setAssets(list);
    } catch (err) {
      console.error("Error loading fixed assets:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssets();
  }, [studyId, company.id]);

  // A los libros va una sola: la financiera, lineal y con C.M. si el régimen la aplica. La tributaria corre en paralelo para la RLI
  const aplicaCM = regimenAplicaCM(company.regimenTributario);

  // Cuadro del ejercicio: las dos miradas, cada una con su acumulado y tope de vida útil
  const todosCalculados = useMemo(() => {
    return assets.map(asset => {
      const c = calcularDepreciacion(asset, { anio: calculationYear, mes: calculationMonth, ipcPorcentaje: ipcAccumulatedRate, aplicaCM, ...(usarIpcOficial ? { ipcMensual: ipcMensualOficial, ipcPuntos: ipcPuntosOficial } : {}) });
      return {
        ...asset,
        calculo: c,
        valorHistorico: Math.round(Number(asset.aperturaAnio ? asset.aperturaValor : asset.acquisitionValue) || 0),
        reajusteIPC: c.financiero.reajuste,
        valorActualizado: c.tributario.valorNetoActualizado,
        monthsUsedInYear: c.mesesEjercicio,
        depreciacionEjercicioTrib: c.tributario.ejercicio,
        valorNetoTributario: c.tributario.valorNetoFinal,
        depAcumuladaIFRS: c.financiero.acumuladaFinal,
        depreciacionEjercicioIFRS: c.financiero.ejercicio,
        valorLibrosIFRS: c.financiero.valorLibros,
        diferenciaTemporaria: c.diferenciaTemporaria,
        depreciacionLibros: c.financiero.ejercicio,
      };
    });
  }, [assets, calculationYear, calculationMonth, ipcAccumulatedRate, aplicaCM, usarIpcOficial]);
  // En el informe y en el proceso solo van los bienes que existen al cierre del mes
  const calculatedTable = useMemo(() => todosCalculados.filter(a => estaVigente(a, finMes)), [todosCalculados, finMes]);
  const bajas = useMemo(() => todosCalculados.filter(a => a.bajaFecha && a.bajaFecha <= finMes && a.bajaFecha >= `${calculationYear}-01-01`), [todosCalculados, finMes, calculationYear]);

  // Informe: filtros, buscador y agrupación por cuenta de balance
  const [filtroCuenta, setFiltroCuenta] = useState('ALL');
  const [filtroCentro, setFiltroCentro] = useState('ALL');
  const [filtroEstado, setFiltroEstado] = useState<'ALL' | 'DEPRECIANDO' | 'DEPRECIADO'>('ALL');
  const [cerrados, setCerrados] = useState<Record<string, boolean>>({});
  const hayFiltros = !!searchTerm.trim() || selectedCategory !== 'ALL' || filtroCuenta !== 'ALL' || filtroCentro !== 'ALL' || filtroEstado !== 'ALL';
  const limpiarFiltros = () => { setSearchTerm(''); setSelectedCategory('ALL'); setFiltroCuenta('ALL'); setFiltroCentro('ALL'); setFiltroEstado('ALL'); };
  // Informe: libros (financiera), tributaria o la comparación para la RLI
  const [mirada, setMirada] = useState<'LIBROS' | 'TRIBUTARIA' | 'COMPARACION'>('LIBROS');
  type FilaInforme = typeof calculatedTable[number];
  const hayVR = calculatedTable.some(x => x.calculo.financiero.valorizacion);
  const colVR = { titulo: 'Ajuste a valor razonable', valor: (x: FilaInforme) => x.calculo.financiero.valorizacion, clase: 'bg-emerald-50/50 text-emerald-900' };
  const columnas = useMemo((): { titulo: string; valor: (x: FilaInforme) => number; clase?: string; meses?: boolean }[] => {
    const periodoDep = calculationMonth === 1 ? `enero ${calculationYear}` : `enero a ${nombreMes}`;
    if (mirada === 'COMPARACION') return [
      { titulo: 'Valor inicial libros', valor: x => x.calculo.financiero.valorNetoInicial },
      { titulo: 'Valor inicial tributario', valor: x => x.calculo.tributario.valorNetoInicial, clase: 'bg-amber-50/50 text-amber-900' },
      ...(aplicaCM ? [
        { titulo: 'C.M. libros', valor: (x: FilaInforme) => x.calculo.financiero.reajuste },
        { titulo: 'C.M. tributaria', valor: (x: FilaInforme) => x.calculo.tributario.reajuste, clase: 'bg-amber-50/50 text-amber-900' },
      ] : []),
      { titulo: `Dep. libros ${periodoDep}`, valor: x => x.calculo.financiero.ejercicio },
      { titulo: `Dep. tributaria ${periodoDep}`, valor: x => x.calculo.tributario.ejercicio, clase: 'bg-amber-50/50 text-amber-900' },
      { titulo: 'Ajuste a la RLI', valor: x => x.calculo.ajusteRLI, clase: 'bg-indigo-50/50 text-indigo-800 font-bold' },
      ...(hayVR ? [colVR] : []),
      { titulo: 'Valor final libros', valor: x => x.calculo.financiero.valorLibros },
      { titulo: 'Valor final tributario', valor: x => x.calculo.tributario.valorNetoFinal, clase: 'bg-amber-50/50 text-amber-900' },
      { titulo: 'Diferencia temporaria', valor: x => x.calculo.diferenciaTemporaria },
      { titulo: 'Saldo vida libros (meses)', valor: x => x.calculo.financiero.vidaSaldo, meses: true },
      { titulo: 'Saldo vida tributaria (meses)', valor: x => x.calculo.tributario.vidaSaldo, meses: true, clase: 'bg-amber-50/50 text-amber-900' },
    ];
    const de = (x: FilaInforme) => (mirada === 'LIBROS' ? x.calculo.financiero : x.calculo.tributario);
    return [
      { titulo: 'Vida útil inicial (meses)', valor: x => de(x).vidaInicial, meses: true },
      { titulo: 'Transcurrida (meses)', valor: x => de(x).vidaTranscurrida, meses: true },
      { titulo: 'Saldo vida útil (meses)', valor: x => de(x).vidaSaldo, meses: true },
      { titulo: 'Valor inicial', valor: x => de(x).brutoInicial },
      ...(aplicaCM ? [
        { titulo: 'C.M. activo', valor: (x: FilaInforme) => de(x).cmBruto, clase: 'bg-indigo-50/50 text-indigo-800' },
        { titulo: 'Valor actualizado', valor: (x: FilaInforme) => de(x).brutoInicial + de(x).cmBruto },
      ] : []),
      ...(hayVR && mirada === 'LIBROS' ? [colVR] : []),
      { titulo: 'Dep. acum. inicial', valor: x => -de(x).depAcumuladaInicial },
      ...(aplicaCM ? [{ titulo: 'C.M. dep. acum.', valor: (x: FilaInforme) => -de(x).cmDepAcumulada, clase: 'bg-indigo-50/50 text-indigo-800' }] : []),
      { titulo: `Dep. ${periodoDep}`, valor: x => -de(x).ejercicio, clase: 'bg-amber-50/50 text-amber-900' },
      { titulo: 'Dep. acumulada', valor: x => -(de(x).depAcumuladaInicial + de(x).cmDepAcumulada + de(x).ejercicio) },
      { titulo: 'Valor neto', valor: x => de(x).valorNetoFinal },
    ];
  }, [mirada, nombreMes, calculationMonth, calculationYear, aplicaCM, hayVR]); // eslint-disable-line react-hooks/exhaustive-deps
  const informe = useMemo(() => {
    const cta = (id?: string) => accounts.find(x => x.id === id);
    const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const palabras = plano(searchTerm).split(/\s+/).filter(Boolean);
    const conCuenta = calculatedTable.map(f => ({ f, cuenta: cta(f.accountAssetId) }));
    const cuentas = [...new Map(conCuenta.map(x => [x.cuenta?.id || '', x.cuenta])).entries()].map(([id, c]) => ({ id, texto: c ? `${c.code} ${c.name}` : 'Sin cuenta' })).sort((x, y) => x.texto.localeCompare(y.texto));
    const centros = [...new Set(calculatedTable.map(x => x.costCenter || '').filter(Boolean))].sort();
    const filtrados = conCuenta.filter(({ f, cuenta }) => {
      if (selectedCategory !== 'ALL' && f.category !== selectedCategory) return false;
      if (filtroCuenta !== 'ALL' && (cuenta?.id || '') !== filtroCuenta) return false;
      if (filtroCentro !== 'ALL' && (f.costCenter || '') !== filtroCentro) return false;
      const deprecia = f.depreciacionEjercicioTrib > 0 || f.depreciacionEjercicioIFRS > 0;
      if (filtroEstado === 'DEPRECIANDO' && !deprecia) return false;
      if (filtroEstado === 'DEPRECIADO' && deprecia) return false;
      if (!palabras.length) return true;
      const g = cta(f.accountExpenseId);
      const cc = costCenters.find(x => x.code === f.costCenter);
      const texto = plano([f.code, f.name, CATEGORIAS_AF[f.category] || f.category, cuenta?.code, cuenta?.name, g?.code, g?.name, f.costCenter, cc?.name, f.expenseItem, String(f.acquisitionDate || '').slice(0, 10).split('-').reverse().join('/'), String(f.valorHistorico), f.valorHistorico.toLocaleString('es-CL')].filter(Boolean).join(' '));
      return palabras.every(p => texto.includes(p));
    });
    const sumar = (fs: typeof calculatedTable) => columnas.map(c => fs.reduce((t, x) => t + c.valor(x), 0));
    const grupos = cuentas.map(c => { const filas = filtrados.filter(x => (x.cuenta?.id || '') === c.id).map(x => x.f); return { ...c, filas, total: sumar(filas) }; }).filter(g => g.filas.length);
    return { cuentas, centros, grupos, cantidad: filtrados.length, total: sumar(filtrados.map(x => x.f)) };
  }, [calculatedTable, accounts, costCenters, searchTerm, selectedCategory, filtroCuenta, filtroCentro, filtroEstado, columnas]);
  type TotalesInforme = typeof informe.total;
  const celdasTotal = (t: TotalesInforme) => t.map((v, i) => (
    <td key={i} className="p-3 font-mono text-right font-black text-slate-900 whitespace-nowrap">{columnas[i].meses ? '' : pesosAF(v)}</td>
  ));

  const descargarInforme = () => {
    const cta = (id?: string) => { const c = accounts.find(x => x.id === id); return c ? `${c.code} ${c.name}` : ''; };
    const cab = ['Cuenta de balance', 'Código', 'Descripción', 'Categoría', 'Fecha compra', ...columnas.map(c => c.titulo), 'Cuenta de gasto', 'Centro de costo', 'Ítem de gasto'];
    const sinMenosCero = (n: number) => n || 0;
    const tot = (nombre: string, t: TotalesInforme) => [nombre, '', '', '', '', ...t.map((n, i) => (columnas[i].meses ? '' : sinMenosCero(n)))];
    const m: (string | number)[][] = [[company.name || ''], [`Activo fijo por cuenta contable a ${nombreMes}, ${{ LIBROS: 'libros (financiera)', TRIBUTARIA: 'tributaria', COMPARACION: 'comparación libros y tributaria' }[mirada]}${hayFiltros ? ' (con filtros aplicados)' : ''}`], [], cab];
    informe.grupos.forEach(g => {
      g.filas.forEach(x => m.push([g.texto, x.code, x.name, CATEGORIAS_AF[x.category] || x.category, String(x.acquisitionDate || '').slice(0, 10).split('-').reverse().join('/'), ...columnas.map(c => sinMenosCero(c.valor(x))), cta(x.accountExpenseId), x.costCenter || '', x.expenseItem || '']));
      m.push(tot(`TOTAL ${g.texto} (${g.filas.length})`, g.total), []);
    });
    m.push(tot(`TOTAL GENERAL (${informe.cantidad})`, informe.total));
    const ws = XLSX.utils.aoa_to_sheet(m);
    Object.keys(ws).forEach(k => { if (k[0] !== '!' && ws[k].t === 'n') ws[k].z = '#,##0'; });
    ws['!cols'] = [44, 10, 44, 30, 13, ...columnas.map(() => 18), 38, 16, 14].map(wch => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Activo_Fijo');
    XLSX.writeFile(wb, `Activo_Fijo_por_cuenta_${calculationYear}-${String(calculationMonth).padStart(2, '0')}.xlsx`);
  };

  // Totales
  const totals = useMemo(() => {
    return calculatedTable.reduce((acc, curr) => ({
      historico: acc.historico + curr.valorHistorico,
      reajuste: acc.reajuste + curr.reajusteIPC,
      actualizado: acc.actualizado + curr.valorActualizado,
      depTrib: acc.depTrib + curr.depreciacionEjercicioTrib,
      netoTrib: acc.netoTrib + curr.valorNetoTributario,
      depIFRS: acc.depIFRS + curr.depreciacionEjercicioIFRS,
      librosIFRS: acc.librosIFRS + curr.valorLibrosIFRS,
      diferencia: acc.diferencia + curr.diferenciaTemporaria,
      depLibros: acc.depLibros + curr.depreciacionLibros,
    }), { historico: 0, reajuste: 0, actualizado: 0, depTrib: 0, netoTrib: 0, depIFRS: 0, librosIFRS: 0, diferencia: 0, depLibros: 0 });
  }, [calculatedTable]);

  // Guardar o Actualizar Activo
  const handleSaveAsset = async () => {
    if (!editingAsset?.name || !editingAsset?.acquisitionValue) {
      alert("Por favor ingresa al menos el Nombre y el Valor de Compra del Activo.");
      return;
    }

    const terreno = editingAsset.category === 'TERRENOS';
    const gasto = accounts.find(x => x.id === editingAsset.accountExpenseId);
    const pendiente = !editingAsset.category ? 'la categoría'
      : !editingAsset.acquisitionDate ? 'la fecha de adquisición'
      : !cuentasAF.some(c => c.id === editingAsset.accountAssetId) ? 'una cuenta de balance marcada como activo fijo en el plan'
      : terreno ? ''
      : !(Number(editingAsset.aperturaAnio) > 0) && !(Number(editingAsset.usefulLifeIFRSMonths) > 0) ? 'la vida útil en meses'
      : !cuentasAF.some(c => c.id === editingAsset.accountDepreciationId) ? 'una cuenta de depreciación acumulada marcada como activo fijo en el plan'
      : !gasto ? (Number(editingAsset.aperturaAnio) > 0 && !Number(editingAsset.aperturaMesesRestantes) ? '' : 'la cuenta de gasto por depreciación')
      : gasto.requiereCentroCosto && !editingAsset.costCenter ? 'el centro de costo (la cuenta de gasto lo exige)'
      : gasto.requiereItemGasto && !editingAsset.expenseItem ? 'el ítem de gasto (la cuenta de gasto lo exige)' : '';
    if (pendiente) { alert(`Falta indicar ${pendiente}.`); return; }
    const cambiosVida = terreno ? [] : [...(editingAsset.cambiosVidaFinanciera || [])].sort((a, b) => a.desde.localeCompare(b.desde));
    if (cambiosVida.some(c => !/^\d{4}-\d{2}$/.test(c.desde) || !(c.meses > 0))) { alert('Completa el mes y los meses que quedan en el cambio de vida útil.'); return; }
    if (cambiosVida.some(c => c.desde < String(editingAsset.acquisitionDate).slice(0, 7) || (Number(editingAsset.aperturaAnio) > 0 && Number(c.desde.slice(0, 4)) <= Number(editingAsset.aperturaAnio)))) { alert('El cambio de vida útil debe ser posterior a la compra y a los saldos de apertura.'); return; }
    if (cambiosVida.some((c, i) => i > 0 && c.desde === cambiosVida[i - 1].desde)) { alert('Hay dos cambios de vida útil en el mismo mes.'); return; }
    const razonables = [...(editingAsset.valoresRazonables || [])].sort((a, b) => a.mes.localeCompare(b.mes));
    if (razonables.some(v => !/^\d{4}-\d{2}$/.test(v.mes) || !(v.valor > 0))) { alert('Completa el mes y el valor razonable.'); return; }
    if (razonables.some(v => v.mes < String(editingAsset.acquisitionDate).slice(0, 7) || (Number(editingAsset.aperturaAnio) > 0 && Number(v.mes.slice(0, 4)) <= Number(editingAsset.aperturaAnio)))) { alert('El valor razonable debe ser posterior a la compra y a los saldos de apertura.'); return; }
    if (razonables.some((v, i) => i > 0 && v.mes === razonables[i - 1].mes)) { alert('Hay dos valores razonables en el mismo mes.'); return; }
    if (editingAsset.bajaFecha && razonables.some(v => v.mes >= editingAsset.bajaFecha!.slice(0, 7))) { alert('El valor razonable debe ser anterior a la baja del activo.'); return; }
    const codigo = (editingAsset.code || '').trim() || siguienteCodigo(assets);
    if (assets.some(x => x.id !== editingAsset.id && String(x.code).toUpperCase() === codigo.toUpperCase())) { alert(`El código ${codigo} ya lo usa otro activo.`); return; }

    try {
      const assetId = editingAsset.id || 'AF_' + Date.now();
      const conApertura = Number(editingAsset.aperturaAnio) > 0;
      const datos: FixedAsset = {
        id: assetId,
        code: codigo,
        name: editingAsset.name.toUpperCase(),
        category: editingAsset.category!,
        acquisitionDate: editingAsset.acquisitionDate!,
        acquisitionValue: Number(editingAsset.acquisitionValue),
        residualValue: Number(editingAsset.residualValue || 0),
        usefulLifeTributariaMonths: Number(editingAsset.usefulLifeTributariaMonths || editingAsset.usefulLifeIFRSMonths || 1), // vacía = igual a la de los libros
        tipoDepreciacionTributaria: editingAsset.tipoDepreciacionTributaria || 'LINEAL',
        usefulLifeIFRSMonths: Number(editingAsset.usefulLifeIFRSMonths || 1),
        accountAssetId: editingAsset.accountAssetId,
        ...(terreno ? {} : { accountDepreciationId: editingAsset.accountDepreciationId, accountExpenseId: editingAsset.accountExpenseId }),
        ...(gasto?.requiereCentroCosto ? { costCenter: editingAsset.costCenter } : {}),
        ...(gasto?.requiereItemGasto ? { expenseItem: editingAsset.expenseItem } : {}),
        ...(conApertura ? {
          aperturaAnio: Number(editingAsset.aperturaAnio), aperturaValor: Number(editingAsset.aperturaValor || 0),
          aperturaDepAcumulada: Number(editingAsset.aperturaDepAcumulada || 0), aperturaMesesRestantes: Number(editingAsset.aperturaMesesRestantes || 0),
          ...(editingAsset.aperturaValorTrib !== undefined ? { aperturaValorTrib: Number(editingAsset.aperturaValorTrib) } : {}), ...(editingAsset.aperturaDepAcumuladaTrib !== undefined ? { aperturaDepAcumuladaTrib: Number(editingAsset.aperturaDepAcumuladaTrib) } : {}), ...(editingAsset.aperturaMesesRestantesTrib !== undefined ? { aperturaMesesRestantesTrib: Number(editingAsset.aperturaMesesRestantesTrib) } : {}),
        } : {}),
        ...(cambiosVida.length ? { cambiosVidaFinanciera: cambiosVida } : {}),
        ...(razonables.length ? { valoresRazonables: razonables.map(v => ({ mes: v.mes, valor: v.valor, ...(v.meses && !terreno ? { meses: v.meses } : {}) })) } : {}),
        createdAt: editingAsset.createdAt || new Date().toISOString()
      };
      // Conserva los demás datos del bien (factura, proveedor) y no envía campos vacíos
      const previo: any = assets.find(x => x.id === assetId) || {};
      const assetData = Object.fromEntries(Object.entries({ invoiceNumber: editingAsset.invoiceNumber || previo.invoiceNumber, supplierRut: editingAsset.supplierRut || previo.supplierRut, supplierName: editingAsset.supplierName || previo.supplierName, origenLinea: editingAsset.origenLinea || previo.origenLinea, ...(previo.bajaFecha ? { bajaFecha: previo.bajaFecha, bajaMotivo: previo.bajaMotivo, bajaLinea: previo.bajaLinea } : {}), ...datos }).filter(([, v]) => v !== undefined));
      if (!editingAsset.id && !conApertura && !confirmarMesProcesado(datos.acquisitionDate)) return;
      const cambioNuevo = cambiosVida.find(c => !((previo.cambiosVidaFinanciera || []) as typeof cambiosVida).some(x => x.desde === c.desde && x.meses === c.meses));
      if (cambioNuevo && !confirmarMesProcesado(`${cambioNuevo.desde}-01`)) return;
      const sinVida = razonables.find(v => !terreno && calcularDepreciacion(datos as any, { anio: Number(v.mes.slice(0, 4)), mes: Number(v.mes.slice(5, 7)), ipcPorcentaje: 0, aplicaCM, ipcMensual: ipcMensualOficial, ipcPuntos: ipcPuntosOficial }).financiero.vidaSaldo <= 0);
      if (sinVida) { alert(`En ${sinVida.mes.split('-').reverse().join('/')} el activo ya no tiene vida útil: indica los meses que le quedan con el nuevo valor.`); return; }
      const vrNuevo = razonables.find(v => !((previo.valoresRazonables || []) as typeof razonables).some(x => x.mes === v.mes && x.valor === v.valor && (x.meses || 0) === (v.meses || 0)));
      if (vrNuevo && !confirmarMesProcesado(`${vrNuevo.mes}-01`)) return;

      await setDoc(doc(db, 'studies', studyId, 'companies', company.id, 'fixedAssets', assetId), assetData);
      setShowModal(false);
      setEditingAsset(null);
      await fetchAssets();
    } catch (err: any) {
      alert("Error al guardar activo fijo: " + err.message);
    }
  };

  const tribDistinta = [editingAsset?.aperturaValorTrib, editingAsset?.aperturaDepAcumuladaTrib, editingAsset?.aperturaMesesRestantesTrib].some(x => x !== undefined);
  const ponerCambios = (f: (c: { desde: string; meses: number }[]) => { desde: string; meses: number }[]) => setEditingAsset(prev => ({ ...prev, cambiosVidaFinanciera: f(prev?.cambiosVidaFinanciera || []) }));
  type FilaVR = { mes: string; valor: number; meses?: number };
  const ponerVR = (f: (c: FilaVR[]) => FilaVR[]) => setEditingAsset(prev => ({ ...prev, valoresRazonables: f(prev?.valoresRazonables || []) }));
  // Al elegir la categoría se proponen las cuentas de balance del último activo de la misma categoría; el gasto se elige siempre, porque depende de quién usa el bien
  const elegirCategoria = (category: string) => setEditingAsset(prev => {
    const igual = [...assets].reverse().find(a => a.category === category && a.accountAssetId);
    return {
      ...prev, category,
      ...(igual && !prev?.accountAssetId ? { accountAssetId: igual.accountAssetId, accountDepreciationId: igual.accountDepreciationId } : {}),
    };
  });

  const importarActivos = async (filas: FilaImportada[], cuentas: Record<string, CuentasActivo>, anioCierre: number) => {
    const col = collection(db, 'studies', studyId, 'companies', company.id, 'fixedAssets');
    const ahora = new Date().toISOString(), base = Date.now();
    const batch = writeBatch(db); // todo o nada
    filas.forEach((f, i) => {
      const id = `AF_${base}_${i + 1}`;
      const c = cuentas[f.codigo] || {};
      batch.set(doc(col, id), Object.fromEntries(Object.entries({
        id, code: f.codigo, name: f.nombre, category: f.category, acquisitionDate: f.fecha, acquisitionValue: f.valor, residualValue: 0,
        usefulLifeTributariaMonths: Math.max(1, f.mesesRestantes), usefulLifeIFRSMonths: Math.max(1, f.mesesRestantes), tipoDepreciacionTributaria: 'LINEAL',
        aperturaAnio: anioCierre, aperturaValor: f.valor, aperturaDepAcumulada: f.depAcumulada, aperturaMesesRestantes: f.mesesRestantes,
        aperturaValorTrib: f.valorTrib, aperturaDepAcumuladaTrib: f.depTrib, aperturaMesesRestantesTrib: f.mesesTrib,
        accountAssetId: c.accountAssetId, accountDepreciationId: c.accountDepreciationId, accountExpenseId: c.accountExpenseId, costCenter: c.costCenter, expenseItem: c.expenseItem,
        createdAt: ahora,
      }).filter(([, v]) => v !== undefined && v !== '')));
    });
    await batch.commit();
    setShowImportar(false);
    if (calculationYear <= anioCierre) setCalculationYear(anioCierre + 1);
    await fetchAssets();
    alert(`${filas.length} activos cargados con sus saldos al 31/12/${anioCierre}.`);
  };
  const saldoApertura = React.useCallback((accountId: string, anioCierre: number) => {
    const corte = `${anioCierre + 1}-01-01`;
    const validos = vouchers.filter(v => v.status !== 'Anulado' && v.date && v.date <= corte);
    return Math.round(validos.reduce((t, v) => (v.origin === ORIGEN_APERTURA && validos.some(x => x.date < v.date)) ? t
      : t + (v.lines || []).reduce((x, l) => x + (l.accountId === accountId ? (Number(l.debit) || 0) - (Number(l.credit) || 0) : 0), 0), 0));
  }, [vouchers]);

  const codigosExistentes = useMemo(() => assets.map(a => String(a.code || '')), [assets]);
  const [isCentralizing, setIsCentralizing] = useState(false);

  // Cuentas de cada bien. Si el bien no tiene cuenta de depreciación o gasto, vale la que el contador fijó en Parámetros; nunca se busca por código o nombre.
  const filasTodas = useMemo(() => todosCalculados.map(f => ({
    activo: {
      ...f,
      accountDepreciationId: f.accountDepreciationId || masterParams?.depreciacionAcumuladaAccountId || (masterParams as any)?.accumulatedDepreciationAccountId,
      accountExpenseId: f.accountExpenseId || masterParams?.depreciacionGastoAccountId || (masterParams as any)?.depreciationExpenseAccountId,
    } as unknown as ActivoContable,
    calculo: f.calculo,
  })), [todosCalculados, masterParams]);
  const filasContables = useMemo(() => filasTodas.filter(f => estaVigente(f.activo, finMes)), [filasTodas, finMes]);
  const cuadratura = useMemo(() => cuadraturaActivoFijo(filasTodas, accounts, vouchers, calculationYear, calculationMonth), [filasTodas, accounts, vouchers, calculationYear, calculationMonth]);
  const descuadradas = cuadratura.filter(x => Math.abs(x.diferencia) > TOLERANCIA_AF);
  const sinCuenta = assets.filter(a => !accounts.some(c => c.id === a.accountAssetId));
  const cuentasAF = useMemo(() => accounts.filter(esCuentaActivoFijo), [accounts]);
  const fueraDeMarca = assets.map(a => ({ a, c: accounts.find(c => [a.accountAssetId, a.accountDepreciationId].includes(c.id) && !esCuentaActivoFijo(c)) })).filter(x => x.c);
  const cuentaCMId: string | undefined = (masterParams as any)?.correccionMonetariaAccountId;
  const cuentaSuperavit: string | undefined = (masterParams as any)?.superavitValorRazonableAccountId, cuentaPerdidaVR: string | undefined = (masterParams as any)?.perdidaValorRazonableAccountId;
  // Propuesta: la cuenta de utilidades acumuladas del plan, igual que en el cierre del año; el contador la puede cambiar
  const cuentaAcumulados: string | undefined = (masterParams as any)?.resultadosAcumuladosAccountId || accounts.find(a => a.id === sugerirCuentas(accounts).utilidadesId && /acumulad/i.test(a.name))?.id;
  const selectorCuenta = (campo: CuentaAF, lista: ChartOfAccount[]) => (
    <SearchableAccountSelect size="sm" accounts={lista} filterImputableOnly valueAccountId={(campo === 'resultadosAcumuladosAccountId' ? cuentaAcumulados : (masterParams as any)?.[campo]) || ''} disabled={!onGuardarCuenta} onSelectAccount={a => { onGuardarCuenta?.(campo, a.id).catch((e: any) => alert('No se pudo guardar la cuenta: ' + (e?.message || e))); }} />
  );
  const procesos = useMemo(() => procesosDelAnio(vouchers, calculationYear), [vouchers, calculationYear]);
  // Proceso del mes: comprobantes que se generarían y todo lo que impide procesar
  const proceso = useMemo(() => {
    const dep: Asiento = asientoDepreciacion(filasContables, accounts, nombreMes);
    const conCM = aplicaCM;
    const hayCM = conCM && filasContables.some(f => f.calculo.financiero.cmBruto || f.calculo.financiero.cmDepAcumulada);
    const cm = hayCM ? asientoCorreccion(filasContables, accounts, cuentaCMId, nombreMes) : null;
    const valorRazonable = (m: number) => asientoValorRazonable(filasTodas, accounts, { superavit: cuentaSuperavit, deterioro: cuentaPerdidaVR }, calculationYear, m);
    const traspasoSuperavit = (m: number) => asientoTraspasoSuperavit(filasTodas, accounts, { superavit: cuentaSuperavit, acumulados: cuentaAcumulados }, calculationYear, m);
    const faltanVR = [...new Set(Array.from({ length: calculationMonth }, (_, i) => [...valorRazonable(i + 1).faltan, ...traspasoSuperavit(i + 1).faltan]).flat())];
    const plan = planProcesoMensual({ vouchers, anio: calculationYear, mes: calculationMonth, depreciacion: dep, correccion: cm, valorRazonable, traspasoSuperavit });
    const hoy = new Date(); const futuro = calculationYear * 12 + calculationMonth > hoy.getFullYear() * 12 + hoy.getMonth() + 1;
    const bloqueos = [
      ...(futuro ? [`${nombreMes} todavía no comienza.`] : []),
      ...descuadradas.map(x => `${x.code} ${x.name}: el auxiliar y la contabilidad difieren en ${pesosAF(x.diferencia)}.`),
      ...(sinCuenta.length ? [`${sinCuenta.length} activo(s) sin cuenta de balance.`] : []),
      ...(fueraDeMarca.length ? [`${fueraDeMarca.length} activo(s) en cuentas no marcadas como activo fijo.`] : []),
      ...(conCM && usarIpcOficial && factorCM(calculationYear, null, ipcMensualOficial, ipcPuntosOficial, calculationMonth) === null ? ['Falta publicar el IPC del mes anterior.'] : []),
      ...dep.faltan, ...(cm?.faltan || []), ...faltanVR, ...plan.bloqueos,
    ];
    const actuales = procesos.filter(p => p.mes === calculationMonth && !p.reversaDe);
    const totalDe = (t: string) => actuales.filter(p => p.tipo === t).reduce((n, p) => n + (p.v.lines || []).reduce((m, l) => m + (Number(l.debit) || 0), 0), 0);
    const desactualizado = actuales.length > 0 && (totalDe('DEPRECIACION') !== dep.total || totalDe('CORRECCION_MONETARIA') !== (cm?.total || 0) || plan.comprobantes.some(c => c.tipo === 'VALOR_RAZONABLE' || c.tipo === 'TRASPASO_SUPERAVIT') || plan.anular.length > 0);
    return { ...plan, bloqueos, actuales, desactualizado };
  }, [filasContables, filasTodas, accounts, nombreMes, aplicaCM, cuentaCMId, cuentaSuperavit, cuentaPerdidaVR, cuentaAcumulados, vouchers, calculationYear, calculationMonth, descuadradas, sinCuenta.length, fueraDeMarca.length, usarIpcOficial, procesos]);

  const numerosDe = (ids: string[]) => vouchers.filter(v => ids.includes(v.id)).map(v => v.voucherNumber).sort((a, b) => a - b).join(', ');
  /** Quita el proceso del mes con sus reversas. Las reversas de otros meses procesados se acomodan solas. */
  const deshacer = useMemo(() => planProcesoMensual({ vouchers, anio: calculationYear, mes: calculationMonth, depreciacion: asientoDepreciacion([], accounts, ''), correccion: null, deshacer: true }), [vouchers, calculationYear, calculationMonth, accounts]);
  const hayQueDeshacer = deshacer.anular.length + deshacer.comprobantes.length > 0;
  const deshacerMes = async () => {
    if (!onProcesarMes) return;
    const sobran = numerosDe([...deshacer.comprobantes.flatMap(c => c.reemplaza), ...deshacer.anular]);
    const nuevos = deshacer.comprobantes.map(c => `• ${c.fecha.split('-').reverse().join('/')} ${c.glosa}: ${pesosAF(c.total)}`).join('\n');
    if (!confirm(`Deshacer el proceso de activo fijo de ${nombreMes}.\n\nSe anulan los comprobantes N° ${sobran || '(ninguno)'}.${nuevos ? `\n\nSe contabiliza:\n${nuevos}` : ''}\n\n¿Continuar?`)) return;
    try { setIsCentralizing(true); await onProcesarMes(deshacer.comprobantes, `Proceso de activo fijo de ${nombreMes} deshecho.`, deshacer.anular); }
    catch (err: any) { alert('No se deshizo nada: ' + (err?.message || err)); } finally { setIsCentralizing(false); }
  };
  const procesarMes = async () => {
    if (!onProcesarMes || proceso.bloqueos.length) return;
    const lista = proceso.comprobantes.map(c => `• ${c.fecha.split('-').reverse().join('/')} ${c.glosa}: ${pesosAF(c.total)}`).join('\n');
    const sobran = numerosDe([...proceso.comprobantes.flatMap(c => c.reemplaza), ...proceso.anular]);
    if (!confirm(`Proceso de activo fijo de ${nombreMes}.\n\nSe contabiliza:\n${lista}${sobran ? `\n\nSe anulan los comprobantes N° ${sobran}.` : ''}\n\n¿Continuar?`)) return;
    try {
      setIsCentralizing(true);
      const nums = await onProcesarMes(proceso.comprobantes, `Proceso de activo fijo de ${nombreMes} recalculado.`, proceso.anular);
      const hoy = new Date(); const sigue = calculationMonth < 12 && calculationYear * 12 + calculationMonth + 1 <= hoy.getFullYear() * 12 + hoy.getMonth() + 1;
      alert(`${nombreMes} procesado. Comprobantes N° ${nums.join(', ')}.${sigue ? `\n\nSigue ${nombrePeriodoAF(calculationYear, calculationMonth + 1)}.` : ''}`);
      if (sigue) setCalculationMonth(calculationMonth + 1);
    } catch (err: any) { alert('No se procesó nada: ' + (err?.message || err)); } finally { setIsCentralizing(false); }
  };

  // Registros del mes en la contabilidad que se llevan al auxiliar
  const movimientos = useMemo(() => movimientosDelMes(assets as unknown as ActivoContable[], accounts, vouchers, calculationYear, calculationMonth), [assets, accounts, vouchers, calculationYear, calculationMonth]);
  /** Meses del año cuyo auxiliar no cuadra con la contabilidad (solo hasta el mes actual). */
  const mesesDescuadrados = useMemo(() => {
    const hoy = new Date(); const tope = calculationYear < hoy.getFullYear() ? 12 : calculationYear > hoy.getFullYear() ? 0 : hoy.getMonth() + 1;
    return new Set(Array.from({ length: tope }, (_, i) => i + 1).filter(m => cuadraturaActivoFijo(filasTodas, accounts, vouchers, calculationYear, m).some(x => Math.abs(x.diferencia) > TOLERANCIA_AF)));
  }, [filasTodas, accounts, vouchers, calculationYear]);
  const inicialDescuadrado = cuadratura.filter(x => Math.abs(x.auxiliar.inicial - x.contabilidad.inicial) > TOLERANCIA_AF);
  const agregarDesdeRegistro = (m: typeof movimientos[number]) => {
    const igual = [...assets].reverse().find(a => a.accountAssetId === m.cuenta.id);
    setEditingAsset({
      name: String(m.linea.gloss || m.v.gloss || '').trim(), acquisitionDate: m.v.date, acquisitionValue: m.pendiente, accountAssetId: m.cuenta.id, origenLinea: m.clave,
      ...(igual ? { category: igual.category, accountDepreciationId: igual.accountDepreciationId } : {}),
      ...(m.linea.documentRef ? { invoiceNumber: m.linea.documentRef } : {}), ...(m.linea.auxiliaryRut ? { supplierRut: m.linea.auxiliaryRut } : {}), ...(m.linea.auxiliaryName ? { supplierName: m.linea.auxiliaryName } : {}),
    });
    setShowModal(true);
  };
  // Se parte en el primer mes sin procesar del año, no en diciembre
  const mesInicialPuesto = React.useRef('');
  useEffect(() => {
    if (!vouchers.length || mesInicialPuesto.current === company.id) return;
    mesInicialPuesto.current = company.id;
    const hechos = procesosDelAnio(vouchers, calculationYear).filter(p => !p.reversaDe).map(p => p.mes);
    const hoy = new Date(); const tope = calculationYear === hoy.getFullYear() ? hoy.getMonth() + 1 : 12;
    setCalculationMonth(Math.min(tope, (hechos.length ? Math.max(...hechos) : 0) + 1));
  }, [vouchers, company.id, calculationYear]);

  // Baja de un bien: queda en el auxiliar con su fecha y sale del proceso desde ese mes
  const [bajaDe, setBajaDe] = useState<{ asset: FixedAsset; fecha: string; motivo: string; linea?: string } | null>(null);
  /** Un alta o baja en un mes ya procesado cambia el cálculo: se avisa antes de guardar. */
  const confirmarMesProcesado = (fecha: string) => {
    const mesFecha = fecha.startsWith(`${calculationYear}-`) ? Number(fecha.slice(5, 7)) : 0;
    const tocados = [...new Set(procesos.filter(p => !p.reversaDe && mesFecha > 0 && p.mes >= mesFecha).map(p => p.mes))].sort((a, b) => a - b);
    return !tocados.length || confirm(`${tocados.map(m => nombrePeriodoAF(calculationYear, m)).join(', ')} ya está procesado. Tendrás que volver a procesarlo para incluir este movimiento.\n\n¿Guardar de todas formas?`);
  };
  const guardarBaja = async (id: string, fecha: string, motivo: string, linea = '') => {
    if (!confirmarMesProcesado(fecha || assets.find(a => a.id === id)?.bajaFecha || '')) return;
    try {
      await setDoc(doc(db, 'studies', studyId, 'companies', company.id, 'fixedAssets', id), { bajaFecha: fecha, bajaMotivo: motivo, bajaLinea: linea }, { merge: true });
      setBajaDe(null); await fetchAssets();
    } catch (e: any) { alert('No se pudo guardar la baja: ' + (e?.message || e)); }
  };

  return (
    <div className="space-y-6">
      {/* HEADER ESTANDARIZADO DE MÓDULO */}
      <StandardModuleHeader
        title="Módulo de Activo Fijo & Depreciación Dual"
        subtitle="Inventario de bienes de uso, corrección monetaria IPC, proceso mensual al Libro Diario y depreciación tributaria en paralelo para la RLI."
        icon={Building2}
        iconBgColor="bg-blue-600"
        layerBadge={{ layer: 1, label: 'Capa 1: Módulo Operativo' }}
        period={{
          selectedPeriod: `${nombreMes[0].toUpperCase()}${nombreMes.slice(1)}`,
          onPrevPeriod: () => moverMes(-1),
          onNextPeriod: () => moverMes(1)
        }}
        kpis={[
          {
            label: 'Valor Histórico',
            value: `$${totals.historico.toLocaleString('es-CL')}`,
            subtext: `${calculatedTable.length} activos vigentes a ${nombreMes}`,
            icon: DollarSign,
            variant: 'default'
          },
          {
            label: 'Depreciación en libros',
            value: `$${totals.depIFRS.toLocaleString('es-CL')}`,
            subtext: aplicaCM ? 'Lineal, con corrección monetaria' : 'Lineal, sin corrección monetaria',
            icon: Sparkles,
            variant: 'success'
          },
          {
            label: 'Depreciación tributaria',
            value: `$${totals.depTrib.toLocaleString('es-CL')}`,
            subtext: 'En paralelo, solo para la RLI',
            icon: Calculator,
            variant: 'warning'
          },
          {
            label: 'Diferencia temporaria',
            value: pesosAF(totals.diferencia),
            subtext: totals.diferencia > 0 ? 'Imponible (NIC 12)' : totals.diferencia < 0 ? 'Deducible (NIC 12)' : 'Sin diferencia',
            icon: TrendingUp,
            variant: 'purple'
          }
        ]}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setEditingAsset({});
                setShowModal(true);
              }}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo Activo</span>
            </button>
            <button
              onClick={() => setShowImportar(true)}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Cargar desde Excel</span>
            </button>
            <button
              onClick={fetchAssets}
              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl border border-slate-200 transition-colors cursor-pointer"
              title="Recargar activos"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        }
      />

      {/* PARAMETERS & FILTERS BAR */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600">Mes del proceso:</label>
            <div className="flex gap-1.5">
              <select aria-label="Mes del proceso" value={calculationMonth} onChange={e => setCalculationMonth(Number(e.target.value))} className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-900">
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{nombrePeriodoAF(calculationYear, i + 1).split(' ')[0]}</option>)}
              </select>
              <input type="number" aria-label="Año" value={calculationYear} onChange={e => setCalculationYear(Number(e.target.value))} className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 w-20" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600">Corrección monetaria (IPC):</label>
            {(() => {
              const f = factorCM(calculationYear, null, ipcMensualOficial, ipcPuntosOficial, calculationMonth);
              return usarIpcOficial && f !== null ? (
                <div className="text-xs font-bold text-slate-900 py-1">
                  Oficial INE: {((f - 1) * 100).toLocaleString('es-CL', { maximumFractionDigits: 2 })}%
                  <span className="block text-[10px] font-normal text-slate-500">acumulada a {nombreMes}, con IPC hasta el mes anterior; compras del año, desde su mes</span>
                  <button type="button" onClick={() => setUsarIpcOficial(false)} className="text-[10px] font-semibold text-indigo-700 hover:underline">Ingresar otro %</button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <InputNumeroEvento
                    value={ipcAccumulatedRate}
                    onChange={e => setIpcAccumulatedRate(Number(e.target.value))}
                    className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 w-24"
                    decimales={1}
                  />
                  {usarIpcOficial
                    ? <span className="text-[10px] text-amber-800 font-semibold">Falta el IPC oficial de algún mes: ingresa el %</span>
                    : <button type="button" onClick={() => setUsarIpcOficial(true)} className="text-[10px] font-semibold text-indigo-700 hover:underline">Usar IPC oficial</button>}
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* LIBROS Y RLI */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-1.5">
          <p className="font-black text-slate-800">A los libros: depreciación lineal{aplicaCM ? ' con corrección monetaria' : ''}</p>
          <p className="text-slate-600">{aplicaCM
            ? `El régimen (${company.regimenTributario || 'no indicado, se asume 14 A'}) aplica corrección monetaria. Reajuste neto a ${nombreMes}: ${pesosAF(totals.reajuste)}.`
            : `El régimen Pro Pyme (${company.regimenTributario}) no aplica corrección monetaria.`}</p>
          {aplicaCM && <>
            <p className="text-slate-600">Cuenta de corrección monetaria:</p>
            {selectorCuenta('correccionMonetariaAccountId', accounts)}
          </>}
          {assets.some(a => a.valoresRazonables?.length) && <div data-cuentas-vr className="space-y-1.5">
            <p className="text-slate-600">Valor razonable, alzas (cuenta de patrimonio):</p>
            {selectorCuenta('superavitValorRazonableAccountId', accounts.filter(a => a.type === 'Patrimonio'))}
            <p className="text-slate-600">Valor razonable, bajas (cuenta de resultado):</p>
            {selectorCuenta('perdidaValorRazonableAccountId', accounts.filter(a => a.type === 'Gasto'))}
            <p className="text-slate-600">Superávit de activos dados de baja, pasa a (resultados acumulados):</p>
            {selectorCuenta('resultadosAcumuladosAccountId', accounts.filter(a => a.type === 'Patrimonio'))}
          </div>}
        </div>
        <div className="space-y-1.5" data-rli>
          <p className="font-black text-slate-800">Ajuste a la RLI, acumulado a {nombreMes}</p>
          <div className="flex justify-between"><span className="text-slate-600">Se agrega la depreciación de los libros</span><span className="font-mono">{pesosAF(totals.depIFRS)}</span></div>
          <div className="flex justify-between"><span className="text-slate-600">Se deduce la depreciación tributaria</span><span className="font-mono">{pesosAF(-totals.depTrib)}</span></div>
          <div className="flex justify-between border-t border-slate-200 pt-1 font-bold text-slate-900"><span>Ajuste neto</span><span className="font-mono">{pesosAF(totals.depIFRS - totals.depTrib)}</span></div>
          {(() => { const n = calculatedTable.filter(x => x.calculo.diferenciaTemporaria || x.calculo.ajusteRLI).length; return n
            ? <p data-cuadre className="font-semibold text-amber-800">{n} de {calculatedTable.length} activos difieren entre libros y tributario. <button type="button" className="underline" onClick={() => setMirada('COMPARACION')}>Ver comparación</button></p>
            : <p data-cuadre className="font-semibold text-emerald-700">Libros y tributario cuadran en los {calculatedTable.length} activos.</p>; })()}
          <p className="text-slate-500">Con diciembre procesado, la Renta anual propone este ajuste sola.</p>
        </div>
      </div>

      {sinCuenta.length > 0 && (
        <p className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold">
          {sinCuenta.length} {sinCuenta.length === 1 ? 'activo no tiene' : 'activos no tienen'} cuenta de balance. Edítalos para asignarla.
        </p>
      )}

      {fueraDeMarca.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs">
          <p className="font-bold">Activos en cuentas que no están marcadas como activo fijo en el plan de cuentas. Edítalos y elige otra cuenta, o marca la cuenta en el plan:</p>
          {fueraDeMarca.slice(0, 10).map(({ a, c }) => (
            <p key={a.id}><button type="button" className="font-semibold underline" onClick={() => { setEditingAsset({ ...a }); setShowModal(true); }}>{a.code} {a.name}</button>: {c!.code} {c!.name}</p>
          ))}
          {fueraDeMarca.length > 10 && <p>…y {fueraDeMarca.length - 10} más.</p>}
        </div>
      )}

      {/* PROCESO DEL MES */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <p className="font-black text-slate-800 text-sm">Proceso de {nombreMes}</p>
            <p className="text-slate-500">Reversa el mes anterior y contabiliza el acumulado desde enero. Diciembre queda con el año completo.</p>
            <p className="text-slate-500">Puedes volver a procesar cualquier mes: se reemplaza su comprobante y su reversa del mes siguiente. Si los eliminaste, se contabilizan de nuevo.</p>
          </div>
          {hayQueDeshacer && <button type="button" onClick={deshacerMes} disabled={isCentralizing || !onProcesarMes} className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-40">{proceso.actuales.length ? `Deshacer ${nombreMes}` : 'Anular comprobantes sobrantes'}</button>}
          <button type="button" onClick={procesarMes} disabled={isCentralizing || !onProcesarMes || proceso.bloqueos.length > 0} className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-bold disabled:opacity-40">
            {isCentralizing ? 'Procesando…' : `${proceso.actuales.length ? 'Volver a procesar' : 'Procesar'} ${nombreMes}`}
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
            const ps = procesos.filter(p => p.mes === m && !p.reversaDe);
            return <button key={m} type="button" onClick={() => setCalculationMonth(m)} title={`${ps.length ? `Procesado, comprobante N° ${ps.map(p => p.v.voucherNumber).join(', ')}` : 'Sin procesar'}${mesesDescuadrados.has(m) ? '. El auxiliar no cuadra con la contabilidad' : ''}`}
              className={`px-2.5 py-1 rounded-lg border font-semibold ${m === calculationMonth ? 'ring-2 ring-indigo-400 ' : ''}${ps.length ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-white border-slate-200 text-slate-500'}`}>{nombrePeriodoAF(calculationYear, m).slice(0, 3)}{ps.length ? ' ✓' : ''}{mesesDescuadrados.has(m) ? <span className="text-rose-600"> !</span> : null}</button>;
          })}
        </div>
        {proceso.actuales.length > 0 && (
          <p className={`font-semibold ${proceso.desactualizado ? 'text-amber-800' : 'text-emerald-700'}`}>
            Contabilizado en {proceso.actuales.map((p, i) => <React.Fragment key={p.v.id}>{i ? ', ' : ''}<button type="button" className="underline" onClick={() => (onNavigateToVoucher ? onNavigateToVoucher(p.v.id) : onNavigateToLibroDiario?.(p.v.id))}>N° {p.v.voucherNumber}</button></React.Fragment>)}.
            {proceso.desactualizado ? ' El cálculo cambió después de contabilizar: vuelve a procesar el mes.' : ''}
          </p>
        )}
        {proceso.bloqueos.length > 0 ? (
          <div data-bloqueos className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
            <p className="font-bold">No se puede procesar {nombreMes}:</p>
            {proceso.bloqueos.slice(0, 12).map(t => <p key={t}>• {t}</p>)}
            {proceso.bloqueos.length > 12 && <p>…y {proceso.bloqueos.length - 12} más.</p>}
          </div>
        ) : (
          <table data-plan className="w-full">
            <thead><tr className="text-left text-slate-600 border-b"><th className="py-1">Comprobantes que se generan</th><th>Fecha</th><th className="text-right">Monto</th></tr></thead>
            <tbody>{proceso.comprobantes.map(c => <tr key={c.clave} className="border-b border-slate-100"><td className="py-1">{c.glosa}</td><td className="font-mono">{c.fecha.split('-').reverse().join('/')}</td><td className="text-right font-mono font-bold">{pesosAF(c.total)}</td></tr>)}</tbody>
          </table>
        )}
        {proceso.notas.map(t => <p key={t} className="text-slate-500">{t}</p>)}
      </div>

      {/* REGISTROS DEL MES */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs overflow-x-auto">
        <p className="font-black text-slate-800">Registros de {nombreMes} en las cuentas de activo fijo</p>
        {inicialDescuadrado.length > 0 && <p className="mt-1 font-semibold text-amber-800">El saldo inicial tampoco cuadra en {inicialDescuadrado.map(x => `${x.code} ${x.name}`).join(', ')}. Eso viene de la apertura, no de los registros del año.</p>}
        {movimientos.length === 0 ? <p className="text-slate-500 mt-1">Sin compras ni bajas contabilizadas en el mes.</p> : (
          <table data-movimientos className="w-full mt-2">
            <thead><tr className="text-left text-slate-600 border-b"><th className="py-1">Fecha</th><th>Comprobante</th><th>Cuenta</th><th>Detalle</th><th className="text-right">Debe</th><th className="text-right">Haber</th><th className="pl-3">En el auxiliar</th></tr></thead>
            <tbody>{movimientos.map(m => (
              <tr key={m.clave} className="border-b border-slate-100 align-top">
                <td className="py-1.5 font-mono">{m.v.date.split('-').reverse().join('/')}</td>
                <td><button type="button" className="underline text-indigo-700" onClick={() => (onNavigateToVoucher ? onNavigateToVoucher(m.v.id) : onNavigateToLibroDiario?.(m.v.id))}>N° {m.v.voucherNumber}</button></td>
                <td>{m.cuenta.code} {m.cuenta.name}</td>
                <td>{m.linea.gloss || m.v.gloss}{m.linea.auxiliaryName ? ` · ${m.linea.auxiliaryName}` : ''}{m.linea.documentRef ? ` · ${m.linea.documentRef}` : ''}</td>
                <td className="text-right font-mono">{m.tipo === 'ALTA' ? pesosAF(m.monto) : ''}</td>
                <td className="text-right font-mono">{m.tipo === 'BAJA' ? pesosAF(m.monto) : ''}</td>
                <td className="pl-3">
                  {m.bienes.length > 0 && <span className="block text-emerald-700 font-semibold">{m.bienes.join(', ')}</span>}
                  {m.pendiente > 1 && (m.tipo === 'ALTA'
                    ? <button type="button" onClick={() => agregarDesdeRegistro(m)} className="px-2 py-1 rounded-lg bg-indigo-600 text-white font-bold whitespace-nowrap">Agregar al auxiliar{m.registrado ? ` (faltan ${pesosAF(m.pendiente)})` : ''}</button>
                    : <select aria-label={`Activo dado de baja con el comprobante ${m.v.voucherNumber}`} value="" onChange={e => { const a = assets.find(x => x.id === e.target.value); if (a) setBajaDe({ asset: a, fecha: m.v.date, motivo: '', linea: m.clave }); }} className="border border-slate-300 rounded-lg p-1 max-w-[220px] bg-white"><option value="">¿Qué activo se dio de baja?</option>{assets.filter(a => a.accountAssetId === m.cuenta.id && !a.bajaFecha).map(a => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>)}
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
        {movimientos.some(m => m.tipo === 'BAJA' && m.pendiente > 1) && <p className="mt-2 text-slate-500">Si el Haber es una nota de crédito y no una baja, edita el activo y rebaja su valor de compra.</p>}
      </div>

      {/* CUADRATURA CON LA CONTABILIDAD */}
      {cuadratura.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs overflow-x-auto">
          <p className="font-black text-slate-800">Auxiliar contra la contabilidad a {nombreMes}</p>
          <p className="text-[11px] text-slate-500 mb-2">Sin contar los comprobantes del propio proceso. Si una cuenta no cuadra, no se puede procesar.</p>
          <table data-cuadratura className="w-full">
            <thead>
              <tr className="text-left text-slate-600 border-b"><th className="py-1">Cuenta</th><th>Según</th><th className="text-right">Saldo inicial</th><th className="text-right">Aumentos</th><th className="text-right">Disminuciones</th><th className="text-right">Saldo</th><th className="text-right">Diferencia</th></tr>
            </thead>
            <tbody>
              {cuadratura.map(x => {
                const mal = Math.abs(x.diferencia) > TOLERANCIA_AF;
                const celdas = (t: typeof x.auxiliar, o: typeof x.auxiliar) => (['inicial', 'altas', 'bajas', 'saldo'] as const).map(k => <td key={k} className={`text-right font-mono whitespace-nowrap pl-3 ${k === 'saldo' ? 'font-bold ' : ''}${mal && Math.abs(t[k] - o[k]) > TOLERANCIA_AF ? 'text-rose-700' : ''}`}>{pesosAF(t[k])}</td>);
                return (
                  <React.Fragment key={x.accountId}>
                    <tr><td rowSpan={2} className="py-1 border-b border-slate-200 align-top">{x.code} {x.name}</td><td className="text-slate-500">Auxiliar</td>{celdas(x.auxiliar, x.contabilidad)}<td rowSpan={2} className={`text-right font-mono font-bold border-b border-slate-200 pl-3 ${mal ? 'text-rose-700' : 'text-emerald-700'}`}>{pesosAF(x.diferencia)}</td></tr>
                    <tr className="border-b border-slate-200"><td className="text-slate-500">Contabilidad</td>{celdas(x.contabilidad, x.auxiliar)}</tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* INFORME POR CUENTA CONTABLE */}
      <div className="bg-white rounded-xl border border-slate-300 shadow-xs overflow-hidden">
        <div className="p-3 border-b border-slate-200 space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-black text-slate-800 text-sm mr-auto">Activos por cuenta contable <span className="font-normal text-xs text-slate-500">{hayFiltros ? `${informe.cantidad} de ${calculatedTable.length}` : calculatedTable.length} activos</span></p>
            <button type="button" onClick={() => setCerrados(informe.grupos.every(g => cerrados[g.id]) ? {} : Object.fromEntries(informe.grupos.map(g => [g.id, true])))} className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-slate-50">
              {informe.grupos.length > 0 && informe.grupos.every(g => cerrados[g.id]) ? 'Ver detalle' : 'Ver solo totales'}
            </button>
            <div role="group" aria-label="Mirada del informe" className="inline-flex border border-slate-300 rounded-lg overflow-hidden">
{([['LIBROS', 'Libros'], ['TRIBUTARIA', 'Tributaria'], ['COMPARACION', 'Comparación RLI']] as const).map(([m, t]) => <button key={m} type="button" aria-pressed={mirada === m} onClick={() => setMirada(m)} className={`px-3 py-1.5 font-semibold ${mirada === m ? 'bg-slate-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}>{t}</button>)}
            </div>
            <button type="button" onClick={descargarInforme} className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-slate-50"><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />Excel</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input type="search" aria-label="Buscar activo" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Buscar por código, descripción, cuenta, centro de costo, fecha o monto" className="w-full border border-slate-300 rounded-lg py-1.5 pl-8 pr-2" />
            </div>
            <select aria-label="Filtrar por cuenta" value={filtroCuenta} onChange={e => setFiltroCuenta(e.target.value)} className="border border-slate-300 rounded-lg p-1.5 max-w-[240px]"><option value="ALL">Todas las cuentas</option>{informe.cuentas.map(c => <option key={c.id} value={c.id}>{c.texto}</option>)}</select>
            <select aria-label="Filtrar por categoría" value={selectedCategory} onChange={e => setSelectedCategory(e.target.value)} className="border border-slate-300 rounded-lg p-1.5"><option value="ALL">Todas las categorías</option>{Object.entries(CATEGORIAS_AF).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            <select aria-label="Filtrar por centro de costo" value={filtroCentro} onChange={e => setFiltroCentro(e.target.value)} className="border border-slate-300 rounded-lg p-1.5 max-w-[200px]"><option value="ALL">Todos los centros</option>{informe.centros.map(c => <option key={c} value={c}>{c} {costCenters.find(x => x.code === c)?.name || ''}</option>)}</select>
            <select aria-label="Filtrar por estado" value={filtroEstado} onChange={e => setFiltroEstado(e.target.value as typeof filtroEstado)} className="border border-slate-300 rounded-lg p-1.5"><option value="ALL">Todos los estados</option><option value="DEPRECIANDO">Se deprecian este año</option><option value="DEPRECIADO">Sin depreciación este año</option></select>
            {hayFiltros && <button type="button" onClick={limpiarFiltros} className="px-2 py-1.5 font-semibold text-indigo-700 hover:underline">Quitar filtros</button>}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-black uppercase border-b border-slate-300">
                <th className="p-3">Código</th>
                <th className="p-3">Descripción Activo</th>
                <th className="p-3">Categoría</th>
                <th className="p-3">Fecha Compra</th>
                {columnas.map(c => <th key={c.titulo} className="p-3 text-right">{c.titulo}</th>)}
                <th className="p-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {informe.grupos.length > 0 ? (
                informe.grupos.map(g => (<React.Fragment key={g.id || 'sin'}>
                  <tr data-grupo={g.texto} className="bg-slate-100 border-t-2 border-slate-300">
                    <td colSpan={4} className="p-3">
                      <button type="button" aria-expanded={!cerrados[g.id]} onClick={() => setCerrados(p => ({ ...p, [g.id]: !p[g.id] }))} className="font-black text-slate-900 text-left">
                        <span className="inline-block w-4 text-slate-500">{cerrados[g.id] ? '+' : '−'}</span>
                        <span className={g.id ? '' : 'text-amber-700'}>{g.texto}</span> <span className="font-normal text-slate-500">({g.filas.length})</span>
                      </button>
                    </td>
                    {celdasTotal(g.total)}
                    <td />
                  </tr>
                  {!cerrados[g.id] && g.filas.map(asset => (
                  <tr key={asset.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 font-mono font-bold text-indigo-900">{asset.code}</td>
                    <td className="p-3 font-bold text-slate-900">
                      {asset.name}
                      {(() => { const g = accounts.find(x => x.id === asset.accountExpenseId); return g
                        ? <span className="block text-[10px] font-normal text-slate-500">Gasto: {g.code} {g.name}{asset.costCenter ? ` · CC ${asset.costCenter}` : ''}{asset.expenseItem ? ` · Ítem ${asset.expenseItem}` : ''}</span> : null; })()}
                      {asset.aperturaAnio ? <span className="block text-[10px] font-normal text-slate-400">Saldos de apertura al 31/12/{asset.aperturaAnio}</span> : null}
                      {asset.calculo.financiero.ajustesVR.map(v => <span key={`vr${v.mes}`} className="block text-[10px] font-normal text-emerald-800">Valor razonable al cierre de {nombrePeriodoAF(calculationYear, v.mes)}: ajuste {pesosAF(v.monto)}{v.superavit ? `, patrimonio ${pesosAF(v.superavit)}` : ''}{v.resultado ? `, resultado ${pesosAF(v.resultado)}` : ''}</span>)}
                      {(asset.cambiosVidaFinanciera || []).map(c => <span key={c.desde} className="block text-[10px] font-normal text-indigo-700">Vida útil en libros: {c.meses} meses desde {c.desde.split('-').reverse().join('/')}</span>)}
                    </td>
                    <td className="p-3">
                      <span className="bg-slate-100 text-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-200">
                        {CATEGORIAS_AF[asset.category] || asset.category}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-slate-600">{String(asset.acquisitionDate || '').slice(0, 10).split('-').reverse().join('/')}</td>
                    {columnas.map(c => <td key={c.titulo} className={`p-3 font-mono text-right whitespace-nowrap ${c.clase || 'text-slate-800'}`}>{c.meses ? (asset.calculo.noDepreciable ? '—' : c.valor(asset)) : pesosAF(c.valor(asset))}</td>)}
                    <td className="p-3 text-center whitespace-nowrap">
                      <button
                        onClick={() => { const original = assets.find(x => x.id === asset.id); if (original) { setEditingAsset({ ...original }); setShowModal(true); } }}
                        aria-label={`Editar ${asset.code}`}
                        className="p-1 text-slate-400 hover:text-indigo-600 rounded"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => { const original = assets.find(x => x.id === asset.id); if (original) setBajaDe({ asset: original, fecha: finMes, motivo: '' }); }}
                        aria-label={`Dar de baja ${asset.code}`} title="Dar de baja (venta, siniestro o desuso)"
                        className="px-1 text-[10px] font-semibold text-slate-500 hover:text-amber-700 underline"
                      >
                        Baja
                      </button>
                      <button
                        title="Eliminar (solo si se ingresó por error)"
                        onClick={async () => {
                          if (confirm(`¿Eliminar ${asset.code} del auxiliar? Úsalo solo si se ingresó por error. Si se vendió o dejó de usarse, dalo de baja.`)) {
                            await deleteDoc(doc(db, 'studies', studyId, 'companies', company.id, 'fixedAssets', asset.id));
                            await fetchAssets();
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  ))}
                </React.Fragment>))
              ) : (
                <tr>
                  <td colSpan={5 + columnas.length} className="p-8 text-center text-slate-500">
                    {assets.length ? 'Ningún activo coincide con la búsqueda o los filtros.' : 'No hay activos fijos registrados. Presiona "Nuevo Activo" o "Cargar desde Excel" para comenzar.'}
                  </td>
                </tr>
              )}
              {informe.grupos.length > 0 && (
                <tr data-total className="bg-slate-200 border-t-2 border-slate-400">
                  <td colSpan={4} className="p-3 font-black text-slate-900">{hayFiltros ? 'Total de lo filtrado' : 'Total general'} ({informe.cantidad})</td>
                  {celdasTotal(informe.total)}
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {bajas.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs overflow-x-auto">
          <p className="font-black text-slate-800 mb-2">Bajas de {calculationYear}</p>
          <table data-bajas className="w-full">
            <thead><tr className="text-left text-slate-600 border-b"><th className="py-1">Activo</th><th>Fecha</th><th>Motivo</th><th className="text-right">Valor</th><th className="text-right">Dep. acumulada</th><th className="text-right">Valor neto</th><th /></tr></thead>
            <tbody>{bajas.map(b => { const x = montosBaja(b, b.calculo, calculationYear); return (
              <tr key={b.id} className="border-b border-slate-100"><td className="py-1">{b.code} {b.name}</td><td className="font-mono">{b.bajaFecha!.split('-').reverse().join('/')}</td><td>{b.bajaMotivo}</td><td className="text-right font-mono">{pesosAF(x.bruto)}</td><td className="text-right font-mono">{pesosAF(-x.dep)}</td><td className="text-right font-mono">{pesosAF(x.bruto - x.dep)}</td>
                <td className="text-right"><button type="button" className="font-semibold text-indigo-700 underline" onClick={() => { if (confirm(`¿Deshacer la baja de ${b.code}?`)) guardarBaja(b.id, '', ''); }}>Deshacer</button></td></tr>
            ); })}</tbody>
          </table>
        </div>
      )}

      {bajaDe && (() => {
        const calc = todosCalculados.find(x => x.id === bajaDe.asset.id)!; const x = montosBaja(bajaDe.asset, calc.calculo, calculationYear, bajaDe.fecha);
        const invalida = !bajaDe.fecha || !bajaDe.fecha.startsWith(`${calculationYear}-`) || bajaDe.fecha < String(bajaDe.asset.acquisitionDate).slice(0, 10);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-5 space-y-3 text-xs">
              <h3 className="font-bold text-sm text-slate-900">Dar de baja {bajaDe.asset.code} {bajaDe.asset.name}</h3>
              <label className="block font-semibold text-slate-700">Fecha de baja
                <input type="date" value={bajaDe.fecha} onChange={e => setBajaDe({ ...bajaDe, fecha: e.target.value })} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
              <label className="block font-semibold text-slate-700">Motivo
                <select value={bajaDe.motivo} onChange={e => setBajaDe({ ...bajaDe, motivo: e.target.value })} className="mt-1 w-full border rounded-lg p-2 bg-white"><option value="">Elige el motivo…</option>{['VENTA', 'SINIESTRO O ROBO', 'DESUSO O CASTIGO', 'OTRO'].map(m => <option key={m}>{m}</option>)}</select></label>
              {invalida && <p className="text-rose-700 font-semibold">La fecha debe ser de {calculationYear} y posterior a la compra.</p>}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-bold text-slate-800">La contabilidad debe rebajar:</p>
                <p>Cuenta del activo, al Haber: <strong className="font-mono">{pesosAF(x.bruto)}</strong></p>
                <p>Depreciación acumulada, al Debe: <strong className="font-mono">{pesosAF(x.dep)}</strong></p>
                <p>Valor neto, a resultado: <strong className="font-mono">{pesosAF(x.bruto - x.dep)}</strong></p>
                {(() => { const sup = superavitAlBaja({ activo: { ...bajaDe.asset, bajaFecha: bajaDe.fecha } as unknown as ActivoContable, calculo: calc.calculo }, calculationYear); return sup > 0 ? <p data-superavit className="text-emerald-800">Tiene superávit por valor razonable de <strong className="font-mono">{pesosAF(sup)}</strong>. El proceso del mes propone pasarlo a resultados acumulados.</p> : null; })()}
                <p className="text-slate-500">Esta pantalla no contabiliza la baja. Mientras no esté el comprobante, el mes no cuadra y no se puede procesar.</p>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setBajaDe(null)} className="px-4 py-2 border rounded-lg text-slate-700">Cancelar</button>
                <button type="button" disabled={invalida || !bajaDe.motivo} onClick={() => guardarBaja(bajaDe.asset.id, bajaDe.fecha, bajaDe.motivo, bajaDe.linea)} className="px-4 py-2 bg-indigo-600 text-white font-bold rounded-lg disabled:opacity-40">Dar de baja</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL NUEVO/EDITAR ACTIVO */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 p-4 text-white flex justify-between items-center">
              <h3 className="font-bold text-sm">{editingAsset?.id ? 'Editar Activo Fijo' : 'Registrar Nuevo Activo Fijo'}</h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Código / Tag:</label>
                  <input
                    type="text"
                    placeholder="Ej: AF-001"
                    value={editingAsset?.code || ''}
                    onChange={e => setEditingAsset(prev => ({ ...prev, code: e.target.value }))}
                    className="w-full border rounded-lg p-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nombre / Descripción:</label>
                  <input
                    type="text"
                    placeholder="Ej: Maquinaria Industrial HP"
                    value={editingAsset?.name || ''}
                    onChange={e => setEditingAsset(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full border rounded-lg p-2 uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha Adquisición:</label>
                  <input
                    type="date"
                    value={editingAsset?.acquisitionDate || ''}
                    onChange={e => setEditingAsset(prev => ({ ...prev, acquisitionDate: e.target.value }))}
                    className="w-full border rounded-lg p-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Valor Neto Compra ($):</label>
                  <InputNumeroEvento
                    placeholder="Ej: 15000000"
                    value={editingAsset?.acquisitionValue || ''}
                    onChange={e => setEditingAsset(prev => ({ ...prev, acquisitionValue: Number(e.target.value) }))}
                    className="w-full border rounded-lg p-2 font-mono font-bold"
  decimales={4}
/>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Categoría:</label>
                <select aria-label="Categoría" value={editingAsset?.category || ''} onChange={e => elegirCategoria(e.target.value)} className="w-full border rounded-lg p-2 bg-white">
                  <option value="">Elige la categoría…</option>
                  {Object.entries(CATEGORIAS_AF).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                </select>
              </div>

              <div className="space-y-2 bg-indigo-50/60 p-3 rounded-xl border border-indigo-200">
                <p className="font-bold text-slate-800">Cuentas contables <span className="font-normal text-slate-500">(solo las marcadas como activo fijo en el plan)</span></p>
                <div><p className="font-semibold text-slate-600 mb-1">Cuenta de balance del activo</p>
                  <SearchableAccountSelect size="sm" accounts={cuentasAF} filterImputableOnly valueAccountId={editingAsset?.accountAssetId || ''} onSelectAccount={a => setEditingAsset(prev => ({ ...prev, accountAssetId: a.id }))} /></div>
                {editingAsset?.category !== 'TERRENOS' && <>
                  <div><p className="font-semibold text-slate-600 mb-1">Depreciación acumulada</p>
                    <SearchableAccountSelect size="sm" accounts={cuentasAF} filterImputableOnly valueAccountId={editingAsset?.accountDepreciationId || ''} onSelectAccount={a => setEditingAsset(prev => ({ ...prev, accountDepreciationId: a.id }))} /></div>
                  <div><p className="font-semibold text-slate-600 mb-1">Gasto por depreciación</p>
                    <SearchableAccountSelect size="sm" accounts={accounts} filterImputableOnly valueAccountId={editingAsset?.accountExpenseId || ''} onSelectAccount={a => setEditingAsset(prev => ({ ...prev, accountExpenseId: a.id }))} /></div>
                  {accounts.find(a => a.id === editingAsset?.accountExpenseId)?.requiereCentroCosto && (
                    <select aria-label="Centro de costo" value={editingAsset?.costCenter || ''} onChange={e => setEditingAsset(prev => ({ ...prev, costCenter: e.target.value }))} className="w-full border rounded-lg p-2 bg-white"><option value="">Centro de costo…</option>{costCenters.map(c => <option key={c.id} value={c.code}>{c.code} {c.name}</option>)}</select>
                  )}
                  {accounts.find(a => a.id === editingAsset?.accountExpenseId)?.requiereItemGasto && (
                    <select aria-label="Ítem de gasto" value={editingAsset?.expenseItem || ''} onChange={e => setEditingAsset(prev => ({ ...prev, expenseItem: e.target.value }))} className="w-full border rounded-lg p-2 bg-white"><option value="">Ítem de gasto…</option>{expenseItems.map(c => <option key={c.id} value={c.code}>{c.code} {c.name}</option>)}</select>
                  )}
                </>}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 space-y-2">
                <label className="flex items-center gap-2 font-bold text-slate-700">
                  <input type="checkbox" checked={Number(editingAsset?.aperturaAnio) > 0} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaAnio: e.target.checked ? calculationYear - 1 : undefined }))} />
                  Viene de años anteriores: usar los saldos de los libros
                </label>
                {Number(editingAsset?.aperturaAnio) > 0 && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="font-semibold text-slate-600">Saldos al 31 de diciembre de
                      <input type="number" value={editingAsset?.aperturaAnio || ''} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaAnio: Number(e.target.value) || 1 }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                    <label className="font-semibold text-slate-600">Meses por depreciar
                      <InputNumeroEvento value={editingAsset?.aperturaMesesRestantes ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaMesesRestantes: Number(e.target.value) }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                    <label className="font-semibold text-slate-600">Valor del activo ($)
                      <InputNumeroEvento value={editingAsset?.aperturaValor ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaValor: Number(e.target.value) }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                    <label className="font-semibold text-slate-600">Depreciación acumulada ($)
                      <InputNumeroEvento value={editingAsset?.aperturaDepAcumulada ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaDepAcumulada: Number(e.target.value) }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                    <label className="col-span-2 flex items-center gap-2 font-semibold text-slate-600">
                      <input type="checkbox" checked={tribDistinta} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaValorTrib: e.target.checked ? Number(prev?.aperturaValor || 0) : undefined, aperturaDepAcumuladaTrib: e.target.checked ? Number(prev?.aperturaDepAcumulada || 0) : undefined, aperturaMesesRestantesTrib: e.target.checked ? Number(prev?.aperturaMesesRestantes || 0) : undefined }))} />
                      Los saldos tributarios venían distintos de los libros</label>
                    {tribDistinta && <>
                      <label className="font-semibold text-slate-600">Valor tributario ($)
                        <InputNumeroEvento value={editingAsset?.aperturaValorTrib ?? editingAsset?.aperturaValor ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaValorTrib: Number(e.target.value) }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                      <label className="font-semibold text-slate-600">Dep. acumulada tributaria ($)
                        <InputNumeroEvento value={editingAsset?.aperturaDepAcumuladaTrib ?? editingAsset?.aperturaDepAcumulada ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaDepAcumuladaTrib: Number(e.target.value) }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                      <label className="font-semibold text-slate-600">Meses tributarios por depreciar
                        <InputNumeroEvento value={editingAsset?.aperturaMesesRestantesTrib ?? editingAsset?.aperturaMesesRestantes ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, aperturaMesesRestantesTrib: Number(e.target.value) }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                    </>}
                  </div>
                )}
              </div>

              {!(Number(editingAsset?.aperturaAnio) > 0) && editingAsset?.category !== 'TERRENOS' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-slate-200">
                  <label className="font-semibold text-slate-600">Vida útil en libros (meses)
                    <InputNumeroEvento value={editingAsset?.usefulLifeIFRSMonths ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, usefulLifeIFRSMonths: Number(e.target.value) }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                  <label className="font-semibold text-slate-600">Método tributario (RLI)
                    <select value={editingAsset?.tipoDepreciacionTributaria || 'LINEAL'} onChange={e => setEditingAsset(prev => ({ ...prev, tipoDepreciacionTributaria: e.target.value as any }))} className="mt-1 w-full border rounded-lg p-2 bg-white">
                      <option value="LINEAL">Normal (lineal)</option><option value="ACELERADA_UN_TERCIO">Acelerada, un tercio</option><option value="INSTANTANEA_PROPYME">Instantánea Pro Pyme</option>
                    </select></label>
                  <label className="font-semibold text-slate-600">Vida útil tributaria (meses)
                    <InputNumeroEvento placeholder="Igual a libros" value={editingAsset?.usefulLifeTributariaMonths ?? ''} onChange={e => setEditingAsset(prev => ({ ...prev, usefulLifeTributariaMonths: Number(e.target.value) || undefined }))} className="mt-1 w-full border rounded-lg p-2 font-mono" /></label>
                </div>
              )}
              {editingAsset?.category !== 'TERRENOS' && (
                <div className="p-3 rounded-xl border border-slate-200 space-y-2">
                  <p className="font-bold text-slate-700">Cambios de la vida útil financiera</p>
                  <p className="text-slate-500">Rigen desde el mes indicado sobre el valor que quede en libros. La tributaria no cambia.</p>
                  {(editingAsset?.cambiosVidaFinanciera || []).map((c, i) => (
                    <div key={i} className="flex flex-wrap items-end gap-2">
                      <label className="font-semibold text-slate-600">Desde el mes<input type="month" value={c.desde} onChange={e => ponerCambios(l => l.map((x, k) => k === i ? { ...x, desde: e.target.value } : x))} className="mt-1 block border rounded-lg p-2 font-mono" /></label>
                      <label className="font-semibold text-slate-600">Meses que quedan<InputNumeroEvento value={c.meses || ''} onChange={e => ponerCambios(l => l.map((x, k) => k === i ? { ...x, meses: Number(e.target.value) } : x))} className="mt-1 block w-28 border rounded-lg p-2 font-mono" /></label>
                      <button type="button" onClick={() => ponerCambios(l => l.filter((_, k) => k !== i))} className="p-2 font-semibold text-rose-700 underline">Quitar</button>
                    </div>
                  ))}
                  <button type="button" onClick={() => ponerCambios(l => [...l, { desde: `${calculationYear}-${String(calculationMonth).padStart(2, '0')}`, meses: 0 }])} className="font-semibold text-indigo-700 underline">Agregar cambio</button>
                </div>
              )}
              <div data-form-vr className="p-3 rounded-xl border border-slate-200 space-y-2">
                <p className="font-bold text-slate-700">Valor razonable (tasación)</p>
                <p className="text-slate-500">Lleva el valor en libros al monto indicado, al cierre de ese mes. Desde el mes siguiente se deprecia sobre el nuevo valor. La tributaria no cambia.</p>
                {(editingAsset?.valoresRazonables || []).map((v, i) => (
                  <div key={i} className="flex flex-wrap items-end gap-2">
                    <label className="font-semibold text-slate-600">Al cierre de<input type="month" value={v.mes} onChange={e => ponerVR(l => l.map((x, k) => k === i ? { ...x, mes: e.target.value } : x))} className="mt-1 block border rounded-lg p-2 font-mono" /></label>
                    <label className="font-semibold text-slate-600">Valor razonable ($)<InputNumeroEvento value={v.valor || ''} onChange={e => ponerVR(l => l.map((x, k) => k === i ? { ...x, valor: Number(e.target.value) } : x))} className="mt-1 block w-36 border rounded-lg p-2 font-mono" /></label>
                    {editingAsset?.category !== 'TERRENOS' && <label className="font-semibold text-slate-600">Nueva vida útil (meses)<InputNumeroEvento placeholder="Sin cambio" value={v.meses || ''} onChange={e => ponerVR(l => l.map((x, k) => k === i ? { ...x, meses: Number(e.target.value) || undefined } : x))} className="mt-1 block w-32 border rounded-lg p-2 font-mono" /></label>}
                    <button type="button" onClick={() => ponerVR(l => l.filter((_, k) => k !== i))} className="p-2 font-semibold text-rose-700 underline">Quitar</button>
                  </div>
                ))}
                <button type="button" onClick={() => ponerVR(l => [...l, { mes: `${calculationYear}-${String(calculationMonth).padStart(2, '0')}`, valor: 0 }])} className="font-semibold text-indigo-700 underline">Agregar valor razonable</button>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t flex justify-end gap-2">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 border rounded-lg text-slate-700">Cancelar</button>
              <button onClick={handleSaveAsset} className="px-5 py-2 bg-indigo-600 text-white font-bold rounded-lg">Guardar Activo</button>
            </div>
          </div>
        </div>
      )}
      {showImportar && (
        <ImportarActivosModal
          accounts={accounts} costCenters={costCenters} expenseItems={expenseItems}
          codigosExistentes={codigosExistentes} anioCierreInicial={calculationYear - 1}
          saldoApertura={saldoApertura} onCargar={importarActivos} onClose={() => setShowImportar(false)}
        />
      )}
    </div>
  );
};
