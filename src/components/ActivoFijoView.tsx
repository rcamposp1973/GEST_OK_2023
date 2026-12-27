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
import { ORIGEN_APERTURA } from '../utils/cierreAnio';
import { esCuentaActivoFijo, ActivoContable, Asiento, CATEGORIAS_AF, CuentasActivo, FilaImportada, asientoCorreccion, asientoDepreciacion, cuadraturaActivoFijo, esCorreccionAF } from '../utils/activoFijoContable';
import { db } from '../lib/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { StandardModuleHeader } from './StandardModuleHeader';
import { calcularDepreciacion, depreciacionContable, regimenAplicaCM, CriterioLibros, factorCM } from '../utils/depreciacion';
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
  
  createdAt?: string;
}

interface ActivoFijoViewProps {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  vouchers?: Voucher[];
  onCentralizeVoucher?: (voucher: Omit<Voucher, 'id' | 'createdAt'>, reemplazaIds?: string[]) => Promise<string>;
  onGuardarCriterio?: (criterio: CriterioLibros) => Promise<void>;
  onGuardarCuentaCM?: (accountId: string) => Promise<void>;
  costCenters?: CostCenterMaster[];
  expenseItems?: ExpenseItemMaster[];
  onNavigateToLibroDiario?: (voucherId?: string) => void;
  onNavigateToVoucher?: (voucherId: string) => void;
  masterParams?: MasterAccountingParameters | null;
}

const siguienteCodigo = (assets: FixedAsset[]) => {
  const n = assets.reduce((m, a) => Math.max(m, Number(/^AF-(\d+)$/i.exec(String(a.code || ''))?.[1]) || 0), 0) + 1;
  return `AF-${String(n).padStart(3, '0')}`;
};

export const ActivoFijoView: React.FC<ActivoFijoViewProps> = ({
  studyId,
  company,
  accounts,
  vouchers = [],
  onCentralizeVoucher,
  onNavigateToLibroDiario,
  onNavigateToVoucher,
  masterParams,
  onGuardarCriterio,
  onGuardarCuentaCM,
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
  const [calculationYear, setCalculationYear] = useState<number>(() => new Date().getFullYear());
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

  // Criterio de los libros: por defecto la mirada financiera (NIC 16); la tributaria queda para el Tributario
  const criterioLibros: CriterioLibros = ((masterParams as any)?.activoFijoCriterioLibros === 'TRIBUTARIO') ? 'TRIBUTARIO' : 'FINANCIERO';
  const aplicaCM = regimenAplicaCM(company.regimenTributario);

  // Cuadro del ejercicio: las dos miradas, cada una con su acumulado y tope de vida útil
  const calculatedTable = useMemo(() => {
    return assets.map(asset => {
      const c = calcularDepreciacion(asset, { anio: calculationYear, ipcPorcentaje: ipcAccumulatedRate, aplicaCM, ...(usarIpcOficial ? { ipcMensual: ipcMensualOficial, ipcPuntos: ipcPuntosOficial } : {}) });
      return {
        ...asset,
        calculo: c,
        valorHistorico: Math.round(Number(asset.aperturaAnio ? asset.aperturaValor : asset.acquisitionValue) || 0),
        reajusteIPC: c.tributario.reajuste,
        valorActualizado: c.tributario.valorNetoActualizado,
        monthsUsedInYear: c.mesesEjercicio,
        depreciacionEjercicioTrib: c.tributario.ejercicio,
        valorNetoTributario: c.tributario.valorNetoFinal,
        depAcumuladaIFRS: c.financiero.acumuladaFinal,
        depreciacionEjercicioIFRS: c.financiero.ejercicio,
        valorLibrosIFRS: c.financiero.valorLibros,
        diferenciaTemporaria: c.diferenciaTemporaria,
        depreciacionLibros: depreciacionContable(c, criterioLibros),
      };
    });
  }, [assets, calculationYear, ipcAccumulatedRate, aplicaCM, criterioLibros, usarIpcOficial]);

  // Informe: filtros, buscador y agrupación por cuenta de balance
  const [filtroCuenta, setFiltroCuenta] = useState('ALL');
  const [filtroCentro, setFiltroCentro] = useState('ALL');
  const [filtroEstado, setFiltroEstado] = useState<'ALL' | 'DEPRECIANDO' | 'DEPRECIADO'>('ALL');
  const [cerrados, setCerrados] = useState<Record<string, boolean>>({});
  const hayFiltros = !!searchTerm.trim() || selectedCategory !== 'ALL' || filtroCuenta !== 'ALL' || filtroCentro !== 'ALL' || filtroEstado !== 'ALL';
  const limpiarFiltros = () => { setSearchTerm(''); setSelectedCategory('ALL'); setFiltroCuenta('ALL'); setFiltroCentro('ALL'); setFiltroEstado('ALL'); };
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
    const sumar = (fs: typeof calculatedTable) => fs.reduce((t, x) => ({
      historico: t.historico + x.valorHistorico, depFin: t.depFin + x.depreciacionEjercicioIFRS, acumulada: t.acumulada + x.depAcumuladaIFRS, libros: t.libros + x.valorLibrosIFRS,
      cm: t.cm + x.reajusteIPC, depTrib: t.depTrib + x.depreciacionEjercicioTrib, neto: t.neto + x.valorNetoTributario,
    }), { historico: 0, depFin: 0, acumulada: 0, libros: 0, cm: 0, depTrib: 0, neto: 0 });
    const grupos = cuentas.map(c => { const filas = filtrados.filter(x => (x.cuenta?.id || '') === c.id).map(x => x.f); return { ...c, filas, total: sumar(filas) }; }).filter(g => g.filas.length);
    return { cuentas, centros, grupos, cantidad: filtrados.length, total: sumar(filtrados.map(x => x.f)) };
  }, [calculatedTable, accounts, costCenters, searchTerm, selectedCategory, filtroCuenta, filtroCentro, filtroEstado]);
  type TotalesInforme = typeof informe.total;
  const celdasTotal = (t: TotalesInforme) => [t.historico, t.depFin, t.acumulada, t.libros, t.cm, t.depTrib, t.neto].map((v, i) => (
    <td key={i} className="p-3 font-mono text-right font-black text-slate-900 whitespace-nowrap">${v.toLocaleString('es-CL')}</td>
  ));

  const descargarInforme = () => {
    const cta = (id?: string) => { const c = accounts.find(x => x.id === id); return c ? `${c.code} ${c.name}` : ''; };
    const cab = ['Cuenta de balance', 'Código', 'Descripción', 'Categoría', 'Fecha compra', 'Valor histórico', `Dep. financiera ${calculationYear}`, 'Dep. acumulada', 'Valor libros', 'Reajuste CM', `Dep. tributaria ${calculationYear}`, 'Valor tributario', 'Diferencia temporaria', 'Cuenta de gasto', 'Centro de costo', 'Ítem de gasto'];
    const tot = (nombre: string, t: TotalesInforme) => [nombre, '', '', '', '', t.historico, t.depFin, t.acumulada, t.libros, t.cm, t.depTrib, t.neto];
    const m: (string | number)[][] = [[company.name || ''], [`Activo fijo por cuenta contable, ejercicio ${calculationYear}${hayFiltros ? ' (con filtros aplicados)' : ''}`], [], cab];
    informe.grupos.forEach(g => {
      g.filas.forEach(x => m.push([g.texto, x.code, x.name, CATEGORIAS_AF[x.category] || x.category, String(x.acquisitionDate || '').slice(0, 10).split('-').reverse().join('/'), x.valorHistorico, x.depreciacionEjercicioIFRS, x.depAcumuladaIFRS, x.valorLibrosIFRS, x.reajusteIPC, x.depreciacionEjercicioTrib, x.valorNetoTributario, x.diferenciaTemporaria, cta(x.accountExpenseId), x.costCenter || '', x.expenseItem || '']));
      m.push(tot(`TOTAL ${g.texto} (${g.filas.length})`, g.total), []);
    });
    m.push(tot(`TOTAL GENERAL (${informe.cantidad})`, informe.total));
    const ws = XLSX.utils.aoa_to_sheet(m);
    Object.keys(ws).forEach(k => { if (k[0] !== '!' && ws[k].t === 'n') ws[k].z = '#,##0'; });
    ws['!cols'] = [44, 10, 44, 30, 13, 16, 16, 16, 16, 14, 16, 16, 16, 38, 16, 14].map(wch => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Activo_Fijo');
    XLSX.writeFile(wb, `Activo_Fijo_por_cuenta_${calculationYear}.xlsx`);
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
      : !cuentasAF.some(c => c.id === editingAsset.accountDepreciationId) ? 'una cuenta de depreciación acumulada marcada como activo fijo en el plan'
      : !gasto ? (Number(editingAsset.aperturaAnio) > 0 && !Number(editingAsset.aperturaMesesRestantes) ? '' : 'la cuenta de gasto por depreciación')
      : gasto.requiereCentroCosto && !editingAsset.costCenter ? 'el centro de costo (la cuenta de gasto lo exige)'
      : gasto.requiereItemGasto && !editingAsset.expenseItem ? 'el ítem de gasto (la cuenta de gasto lo exige)' : '';
    if (pendiente) { alert(`Falta indicar ${pendiente}.`); return; }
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
        usefulLifeTributariaMonths: Number(editingAsset.usefulLifeTributariaMonths || 36),
        tipoDepreciacionTributaria: editingAsset.tipoDepreciacionTributaria || 'LINEAL',
        usefulLifeIFRSMonths: Number(editingAsset.usefulLifeIFRSMonths || 60),
        accountAssetId: editingAsset.accountAssetId,
        ...(terreno ? {} : { accountDepreciationId: editingAsset.accountDepreciationId, accountExpenseId: editingAsset.accountExpenseId }),
        ...(gasto?.requiereCentroCosto ? { costCenter: editingAsset.costCenter } : {}),
        ...(gasto?.requiereItemGasto ? { expenseItem: editingAsset.expenseItem } : {}),
        ...(conApertura ? {
          aperturaAnio: Number(editingAsset.aperturaAnio), aperturaValor: Number(editingAsset.aperturaValor || 0),
          aperturaDepAcumulada: Number(editingAsset.aperturaDepAcumulada || 0), aperturaMesesRestantes: Number(editingAsset.aperturaMesesRestantes || 0),
        } : {}),
        createdAt: editingAsset.createdAt || new Date().toISOString()
      };
      // Conserva los demás datos del bien (factura, proveedor) y no envía campos vacíos
      const previo: any = assets.find(x => x.id === assetId) || {};
      const assetData = Object.fromEntries(Object.entries({ ...(previo.invoiceNumber ? { invoiceNumber: previo.invoiceNumber } : {}), ...(previo.supplierRut ? { supplierRut: previo.supplierRut } : {}), ...(previo.supplierName ? { supplierName: previo.supplierName } : {}), ...datos }).filter(([, v]) => v !== undefined));

      await setDoc(doc(db, 'studies', studyId, 'companies', company.id, 'fixedAssets', assetId), assetData);
      setShowModal(false);
      setEditingAsset(null);
      await fetchAssets();
    } catch (err: any) {
      alert("Error al guardar activo fijo: " + err.message);
    }
  };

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

  // Comprobantes vigentes de depreciación del ejercicio (los anulados no cuentan)
  const depreciationVouchersOfYear = useMemo(() => {
    return vouchers.filter(v =>
      v.origin === 'ACTIVO_FIJO' && v.status !== 'Anulado' && !esCorreccionAF(v) &&
      (v.period?.startsWith(`${calculationYear}`) || v.date?.startsWith(`${calculationYear}`))
    );
  }, [vouchers, calculationYear]);
  const existingDepreciationVoucher = depreciationVouchersOfYear[0];
  const correccionesDelAnio = useMemo(() => vouchers.filter(v => esCorreccionAF(v) && v.status !== 'Anulado' && v.date?.startsWith(`${calculationYear}`)), [vouchers, calculationYear]);

  // Cuentas de cada bien. Si el bien no tiene cuenta de depreciación o gasto, vale la que el contador fijó en Parámetros; nunca se busca por código o nombre.
  const filasContables = useMemo(() => calculatedTable.map(f => ({
    activo: {
      ...f,
      accountDepreciationId: f.accountDepreciationId || masterParams?.depreciacionAcumuladaAccountId || (masterParams as any)?.accumulatedDepreciationAccountId,
      accountExpenseId: f.accountExpenseId || masterParams?.depreciacionGastoAccountId || (masterParams as any)?.depreciationExpenseAccountId,
    } as unknown as ActivoContable,
    calculo: f.calculo,
  })), [calculatedTable, masterParams]);
  const cuadratura = useMemo(() => cuadraturaActivoFijo(filasContables, accounts, vouchers, calculationYear), [filasContables, accounts, vouchers, calculationYear]);
  const sinCuenta = assets.filter(a => !accounts.some(c => c.id === a.accountAssetId));
  const cuentasAF = useMemo(() => accounts.filter(esCuentaActivoFijo), [accounts]);
  const fueraDeMarca = assets.map(a => ({ a, c: accounts.find(c => [a.accountAssetId, a.accountDepreciationId].includes(c.id) && !esCuentaActivoFijo(c)) })).filter(x => x.c);
  const cuentaCMId: string | undefined = (masterParams as any)?.correccionMonetariaAccountId;
  const avisarFaltantes = (x: Asiento) => {
    if (!x.faltan.length) return false;
    alert(`No se contabilizó. Completa primero:\n\n${x.faltan.slice(0, 15).map(t => `• ${t}`).join('\n')}${x.faltan.length > 15 ? `\n…y ${x.faltan.length - 15} más.` : ''}`);
    return true;
  };

  // La corrección monetaria va en su propio comprobante: se revisa o anula sin tocar la depreciación
  const handleContabilizarCM = async () => {
    if (!onCentralizeVoucher) return;
    const asiento = asientoCorreccion(filasContables, accounts, cuentaCMId, calculationYear);
    if (avisarFaltantes(asiento)) return;
    if (!asiento.lineas.length) { alert('No hay corrección monetaria para contabilizar en este ejercicio.'); return; }
    if (usarIpcOficial && factorCM(calculationYear, null, ipcMensualOficial, ipcPuntosOficial) === null) { alert('Falta publicar el IPC de algún mes del ejercicio. No se puede contabilizar todavía.'); return; }
    if (!confirm(`${correccionesDelAnio.length ? `Se ANULARÁ el comprobante N° ${correccionesDelAnio.map(v => v.voucherNumber).join(', ')} y se reemplazará.\n\n` : ''}Corrección monetaria del activo fijo ${calculationYear} por $${asiento.total.toLocaleString('es-CL')}, al 31/12/${calculationYear}.\n\n¿Continuar?`)) return;
    try {
      setIsCentralizing(true);
      await onCentralizeVoucher({
        companyId: company.id, period: `${calculationYear}-12`, voucherNumber: 0, voucherType: 'Traspaso', type: 'Traspaso', date: `${calculationYear}-12-31`,
        gloss: `CORRECCION MONETARIA ACTIVO FIJO EJERCICIO ${calculationYear}`, lines: asiento.lineas, totalDebit: asiento.total, totalCredit: asiento.total,
        status: 'Valido', origin: 'ACTIVO_FIJO', tipoActivoFijo: 'CORRECCION_MONETARIA',
      } as any, correccionesDelAnio.map(v => v.id));
      alert('Corrección monetaria registrada en el Libro Diario.');
    } catch (err: any) { alert('No se pudo contabilizar: ' + (err?.message || err)); } finally { setIsCentralizing(false); }
  };

  const [guardandoCriterio, setGuardandoCriterio] = useState(false);
  const cambiarCriterio = async (nuevo: CriterioLibros) => {
    if (!onGuardarCriterio || nuevo === criterioLibros) return;
    try {
      setGuardandoCriterio(true);
      await onGuardarCriterio(nuevo);
    } catch (err: any) {
      alert('No se pudo guardar el criterio: ' + (err?.message || err));
    } finally {
      setGuardandoCriterio(false);
    }
  };

  // Centralizar Comprobante de Depreciación en Libro Diario (reemplaza al del mismo ejercicio)
  const handleCentralizeDepreciation = async () => {
    const monto = totals.depLibros;
    if (monto <= 0) {
      alert("No hay monto de depreciación para contabilizar en este ejercicio.");
      return;
    }

    if (!onCentralizeVoucher) {
      alert("La función de contabilización centralizada no está disponible.");
      return;
    }

    const asiento = asientoDepreciacion(filasContables, accounts, criterioLibros, calculationYear);
    if (avisarFaltantes(asiento)) return;

    const criterioTexto = criterioLibros === 'TRIBUTARIO' ? 'tributaria (Art. 31 LIR)' : 'financiera (NIC 16)';
    const anteriores = depreciationVouchersOfYear;
    const aviso = anteriores.length
      ? `Ya existe el comprobante N° ${anteriores.map(v => v.voucherNumber || v.id).join(', ')} de depreciación ${calculationYear}.\n\nSe ANULARÁ y se reemplazará por uno nuevo con la depreciación ${criterioTexto} de $${monto.toLocaleString('es-CL')}.\n\n¿Continuar?`
      : `Se contabilizará la depreciación ${criterioTexto} ${calculationYear} por $${monto.toLocaleString('es-CL')} al 31-12-${calculationYear}.\n\n¿Continuar?`;
    if (!confirm(aviso)) return;

    try {
      setIsCentralizing(true);
      const voucher = {
        companyId: company.id,
        period: `${calculationYear}-12`,
        voucherNumber: 0 /* lo asigna el contador único al guardar */,
        voucherType: 'Traspaso' as const,
        date: `${calculationYear}-12-31`,
        type: 'Traspaso' as const,
        gloss: `DEPRECIACION ${criterioLibros === 'TRIBUTARIO' ? 'TRIBUTARIA' : 'FINANCIERA'} ACTIVO FIJO EJERCICIO ${calculationYear}`,
        lines: asiento.lineas,
        totalDebit: asiento.total,
        totalCredit: asiento.total,
        status: 'Valido' as const,
        origin: 'ACTIVO_FIJO' as const,
        criterioDepreciacion: criterioLibros,
      };

      await onCentralizeVoucher(voucher as any, anteriores.map(v => v.id));
      alert(`Comprobante de depreciación ($${monto.toLocaleString('es-CL')}) registrado en el Libro Diario.` + (anteriores.length ? ' El anterior quedó anulado.' : ''));
    } catch (err: any) {
      alert("Error al centralizar comprobante: " + err.message);
    } finally {
      setIsCentralizing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER ESTANDARIZADO DE MÓDULO */}
      <StandardModuleHeader
        title="Módulo de Activo Fijo & Depreciación Dual"
        subtitle="Inventario de bienes de uso, corrección monetaria IPC, cuadro tributario (Art. 31 LIR) y financiero IFRS con centralización directa al Libro Diario."
        icon={Building2}
        iconBgColor="bg-blue-600"
        layerBadge={{ layer: 1, label: 'Capa 1: Módulo Operativo' }}
        period={{
          selectedPeriod: `Ejercicio ${calculationYear}`,
          onPrevPeriod: () => setCalculationYear(y => y - 1),
          onNextPeriod: () => setCalculationYear(y => y + 1)
        }}
        centralizationStatus={{
          isCentralized: !!existingDepreciationVoucher,
          voucherId: existingDepreciationVoucher?.id,
          voucherNumber: existingDepreciationVoucher?.voucherNumber,
          onViewVoucher: (id) => onNavigateToVoucher ? onNavigateToVoucher(id) : onNavigateToLibroDiario?.(id),
          onQuickCentralize: handleCentralizeDepreciation,
          isCentralizing,
          disabled: totals.depLibros <= 0
        }}
        kpis={[
          {
            label: 'Valor Histórico',
            value: `$${totals.historico.toLocaleString('es-CL')}`,
            subtext: `${assets.length} activos registrados`,
            icon: DollarSign,
            variant: 'default'
          },
          {
            label: 'Depreciación financiera',
            value: `$${totals.depIFRS.toLocaleString('es-CL')}`,
            subtext: criterioLibros === 'FINANCIERO' ? 'NIC 16 · va a los libros' : 'NIC 16 · informativa',
            icon: Sparkles,
            variant: 'success'
          },
          {
            label: 'Depreciación tributaria',
            value: `$${totals.depTrib.toLocaleString('es-CL')}`,
            subtext: criterioLibros === 'TRIBUTARIO' ? 'Art. 31 LIR · va a los libros' : 'Art. 31 LIR · para la RLI',
            icon: Calculator,
            variant: 'warning'
          },
          {
            label: 'Diferencia temporaria',
            value: criterioLibros === 'TRIBUTARIO' ? '—' : `$${totals.diferencia.toLocaleString('es-CL')}`,
            subtext: criterioLibros === 'TRIBUTARIO' ? 'Libros en base tributaria' : totals.diferencia > 0 ? 'Imponible (NIC 12)' : totals.diferencia < 0 ? 'Deducible (NIC 12)' : 'Sin diferencia',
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
            <label className="block text-[11px] font-bold text-slate-600">Año de Ejercicio:</label>
            <input
              type="number"
              value={calculationYear}
              onChange={e => setCalculationYear(Number(e.target.value))}
              className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 w-24"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600">Corrección monetaria (IPC):</label>
            {(() => {
              const f = factorCM(calculationYear, null, ipcMensualOficial, ipcPuntosOficial);
              return usarIpcOficial && f !== null ? (
                <div className="text-xs font-bold text-slate-900 py-1">
                  Oficial INE: {((f - 1) * 100).toLocaleString('es-CL', { maximumFractionDigits: 2 })}%
                  <span className="block text-[10px] font-normal text-slate-500">dic {calculationYear - 1} a nov {calculationYear}; compras del año, desde su mes</span>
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

      {/* CRITERIO: MIRADA FINANCIERA VS TRIBUTARIA */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-black text-slate-800">¿Qué depreciación va a los libros?</p>
            <p className="text-[11px] text-slate-500">La otra se calcula igual y queda como ajuste para el Tributario.</p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-300 overflow-hidden text-xs font-bold">
            {(['FINANCIERO', 'TRIBUTARIO'] as CriterioLibros[]).map(c => (
              <button
                key={c}
                type="button"
                disabled={guardandoCriterio || !onGuardarCriterio}
                onClick={() => cambiarCriterio(c)}
                className={`px-3 py-1.5 transition-colors ${criterioLibros === c ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'} disabled:opacity-60`}
              >
                {c === 'FINANCIERO' ? 'Financiera (NIC 16)' : 'Tributaria (Art. 31 LIR)'}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
            <p className="font-bold text-slate-600">Ajuste a la RLI {calculationYear}</p>
            {criterioLibros === 'FINANCIERO' ? (
              <>
                <p className="font-mono font-black text-slate-900">
                  Agregar ${totals.depIFRS.toLocaleString('es-CL')} · Deducir ${totals.depTrib.toLocaleString('es-CL')}
                </p>
                <p className="text-slate-500">Neto: {(totals.depIFRS - totals.depTrib) >= 0 ? 'agregado' : 'deducción'} de ${Math.abs(totals.depIFRS - totals.depTrib).toLocaleString('es-CL')}</p>
              </>
            ) : (
              <p className="text-slate-700">Sin ajuste: los libros ya registran la depreciación tributaria.</p>
            )}
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
            <p className="font-bold text-slate-600">Valor libros vs. valor tributario</p>
            <p className="font-mono font-black text-slate-900">${totals.librosIFRS.toLocaleString('es-CL')} vs ${totals.netoTrib.toLocaleString('es-CL')}</p>
            <p className="text-slate-500">
              {criterioLibros === 'FINANCIERO'
                ? `Diferencia ${totals.diferencia >= 0 ? 'imponible' : 'deducible'} (NIC 12): $${Math.abs(totals.diferencia).toLocaleString('es-CL')}`
                : 'Los libros siguen la base tributaria.'}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
            <p className="font-bold text-slate-600">Corrección monetaria</p>
            <p className="text-slate-700">
              {aplicaCM
                ? `Se aplica (régimen ${company.regimenTributario || 'no indicado, se asume 14 A'}). Reajuste del año: $${totals.reajuste.toLocaleString('es-CL')}.`
                : `No se aplica: régimen Pro Pyme (${company.regimenTributario}).`}
            </p>
            {aplicaCM && criterioLibros === 'TRIBUTARIO' ? (
              <div className="mt-2 space-y-1.5">
                <p className="text-slate-500">Cuenta de corrección monetaria:</p>
                <SearchableAccountSelect size="sm" accounts={accounts} filterImputableOnly valueAccountId={cuentaCMId || ''} disabled={!onGuardarCuentaCM} onSelectAccount={a => { onGuardarCuentaCM?.(a.id).catch((e: any) => alert('No se pudo guardar la cuenta: ' + (e?.message || e))); }} />
                <button type="button" disabled={isCentralizing} onClick={handleContabilizarCM} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold disabled:opacity-50">
                  {correccionesDelAnio.length ? 'Volver a contabilizar la C.M.' : 'Contabilizar la C.M.'}
                </button>
                {correccionesDelAnio.length > 0 && <p className="text-emerald-700 font-semibold">Contabilizada en el comprobante N° {correccionesDelAnio.map(v => v.voucherNumber).join(', ')}</p>}
              </div>
            ) : aplicaCM ? <p className="text-slate-500">Con la mirada financiera no va a los libros: queda para el Tributario.</p> : null}
          </div>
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

      {/* CUADRATURA CON LA CONTABILIDAD */}
      {cuadratura.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 text-xs overflow-x-auto">
          <p className="font-black text-slate-800">Activo fijo contra la contabilidad {calculationYear}</p>
          <p className="text-[11px] text-slate-500 mb-2">Antes de la depreciación y la corrección monetaria del año.</p>
          <table className="w-full">
            <thead><tr className="text-left text-slate-600 border-b"><th className="py-1">Cuenta</th><th className="text-right">Suma de los bienes</th><th className="text-right">Contabilidad</th><th className="text-right">Diferencia</th></tr></thead>
            <tbody>
              {cuadratura.map(x => (
                <tr key={x.accountId + x.tipo} className="border-b border-slate-100">
                  <td className="py-1">{x.code} {x.name} <span className="text-slate-400">({x.tipo})</span></td>
                  <td className="text-right font-mono">${x.bienes.toLocaleString('es-CL')}</td>
                  <td className="text-right font-mono">${x.contabilidad.toLocaleString('es-CL')}</td>
                  <td className={`text-right font-mono font-bold ${Math.abs(x.diferencia) <= 5 ? 'text-emerald-700' : 'text-rose-700'}`}>${x.diferencia.toLocaleString('es-CL')}</td>
                </tr>
              ))}
              {(['Activo', 'Dep. acumulada'] as const).map(t => { const fs = cuadratura.filter(x => x.tipo === t); const s = (k: 'bienes' | 'contabilidad' | 'diferencia') => fs.reduce((n, x) => n + x[k], 0); return fs.length > 1 ? (
                <tr key={t} className="border-t border-slate-300 font-bold text-slate-900"><td className="py-1">Total {t === 'Activo' ? 'activo' : 'depreciación acumulada'}</td><td className="text-right font-mono">${s('bienes').toLocaleString('es-CL')}</td><td className="text-right font-mono">${s('contabilidad').toLocaleString('es-CL')}</td><td className="text-right font-mono">${s('diferencia').toLocaleString('es-CL')}</td></tr>
              ) : null; })}
            </tbody>
          </table>
        </div>
      )}

      {/* INFORME POR CUENTA CONTABLE */}
      <div className="bg-white rounded-xl border border-slate-300 shadow-xs overflow-hidden">
        <div className="p-3 border-b border-slate-200 space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-black text-slate-800 text-sm mr-auto">Activos por cuenta contable <span className="font-normal text-xs text-slate-500">{hayFiltros ? `${informe.cantidad} de ${assets.length}` : assets.length} activos</span></p>
            <button type="button" onClick={() => setCerrados(informe.grupos.every(g => cerrados[g.id]) ? {} : Object.fromEntries(informe.grupos.map(g => [g.id, true])))} className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-slate-50">
              {informe.grupos.length > 0 && informe.grupos.every(g => cerrados[g.id]) ? 'Ver detalle' : 'Ver solo totales'}
            </button>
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
                <th className="p-3 text-right">Valor Histórico</th>
                <th className="p-3 text-right">Dep. financiera ({calculationYear})</th>
                <th className="p-3 text-right">Dep. acumulada</th>
                <th className="p-3 text-right">Valor libros</th>
                <th className="p-3 text-right">Reajuste CM</th>
                <th className="p-3 text-right">Dep. tributaria ({calculationYear})</th>
                <th className="p-3 text-right">Valor tributario</th>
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
                    </td>
                    <td className="p-3">
                      <span className="bg-slate-100 text-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-200">
                        {CATEGORIAS_AF[asset.category] || asset.category}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-slate-600">{String(asset.acquisitionDate || '').slice(0, 10).split('-').reverse().join('/')}</td>
                    <td className="p-3 font-mono text-right font-bold text-slate-800">
                      ${asset.valorHistorico.toLocaleString('es-CL')}
                    </td>
                    <td className="p-3 font-mono text-right font-bold text-emerald-800 bg-emerald-50/40">
                      ${asset.depreciacionEjercicioIFRS.toLocaleString('es-CL')}
                    </td>
                    <td className="p-3 font-mono text-right text-slate-700">
                      ${asset.depAcumuladaIFRS.toLocaleString('es-CL')}
                    </td>
                    <td className="p-3 font-mono text-right font-bold text-slate-900">
                      ${asset.valorLibrosIFRS.toLocaleString('es-CL')}
                    </td>
                    <td className="p-3 font-mono text-right text-indigo-700 font-medium">
                      {asset.reajusteIPC ? `+$${asset.reajusteIPC.toLocaleString('es-CL')}` : '—'}
                    </td>
                    <td className="p-3 font-mono text-right font-bold text-amber-800 bg-amber-50/40">
                      ${asset.depreciacionEjercicioTrib.toLocaleString('es-CL')}
                    </td>
                    <td className="p-3 font-mono text-right font-bold text-slate-900">
                      ${asset.valorNetoTributario.toLocaleString('es-CL')}
                    </td>
                    <td className="p-3 text-center whitespace-nowrap">
                      <button
                        onClick={() => { const original = assets.find(x => x.id === asset.id); if (original) { setEditingAsset({ ...original }); setShowModal(true); } }}
                        aria-label={`Editar ${asset.code}`}
                        className="p-1 text-slate-400 hover:text-indigo-600 rounded"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={async () => {
                          if (confirm(`¿Eliminar activo ${asset.code}?`)) {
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
                  <td colSpan={12} className="p-8 text-center text-slate-500">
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
                  </div>
                )}
              </div>

              <div className={`grid grid-cols-2 gap-3 bg-amber-50 p-3 rounded-xl border border-amber-200 ${Number(editingAsset?.aperturaAnio) > 0 ? 'hidden' : ''}`}>
                <div>
                  <label className="block font-bold text-amber-900 mb-1">Vida Útil Tributaria (Meses):</label>
                  <InputNumeroEvento
                    placeholder="36"
                    value={editingAsset?.usefulLifeTributariaMonths || 36}
                    onChange={e => setEditingAsset(prev => ({ ...prev, usefulLifeTributariaMonths: Number(e.target.value) }))}
                    className="w-full border border-amber-300 rounded-lg p-2 bg-white font-bold"
  decimales={4}
/>
                </div>
                <div>
                  <label className="block font-bold text-amber-900 mb-1">Tipo Depreciación Tributaria:</label>
                  <select
                    value={editingAsset?.tipoDepreciacionTributaria || 'LINEAL'}
                    onChange={e => setEditingAsset(prev => ({ ...prev, tipoDepreciacionTributaria: e.target.value as any }))}
                    className="w-full border border-amber-300 rounded-lg p-2 bg-white font-bold"
                  >
                    <option value="LINEAL">Lineal Estándar</option>
                    <option value="ACELERADA_UN_TERCIO">Acelerada 1/3 (Art. 31 N°5)</option>
                    <option value="INSTANTANEA_PROPYME">Instantánea ProPyme (100% Gasto)</option>
                  </select>
                </div>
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
