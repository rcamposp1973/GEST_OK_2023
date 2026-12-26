import { faltaCuenta } from '../utils/voucherValidation';
import React, { useState, useMemo, useEffect } from 'react';
import { InputNumeroEvento } from './ui/NumeroCL';
import { 
  Building2, Plus, Download, FileSpreadsheet, Calculator, 
  RefreshCw, Sparkles, Trash2, Edit3, ShieldAlert, CheckCircle2, 
  Search, Sliders, DollarSign, Calendar, FileText, Check, ExternalLink, TrendingUp
} from 'lucide-react';
import { Company, ChartOfAccount, Voucher, MasterAccountingParameters } from '../types';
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
  category: 'TERRENOS' | 'CONSTRUCCIONES' | 'MAQUINARIAS' | 'VEHICULOS' | 'EQUIPOS_COMPUTACIONALES' | 'MUEBLES_UTILES';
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
  
  createdAt?: string;
}

interface ActivoFijoViewProps {
  studyId: string;
  company: Company;
  accounts: ChartOfAccount[];
  vouchers?: Voucher[];
  onCentralizeVoucher?: (voucher: Omit<Voucher, 'id' | 'createdAt'>, reemplazaIds?: string[]) => Promise<string>;
  onGuardarCriterio?: (criterio: CriterioLibros) => Promise<void>;
  onNavigateToLibroDiario?: (voucherId?: string) => void;
  onNavigateToVoucher?: (voucherId: string) => void;
  masterParams?: MasterAccountingParameters | null;
}

export const ActivoFijoView: React.FC<ActivoFijoViewProps> = ({
  studyId,
  company,
  accounts,
  vouchers = [],
  onCentralizeVoucher,
  onNavigateToLibroDiario,
  onNavigateToVoucher,
  masterParams,
  onGuardarCriterio
}) => {
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  
  // Modal de Nuevo Activo
  const [showModal, setShowModal] = useState(false);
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
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as FixedAsset));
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
        valorHistorico: Math.round(Number(asset.acquisitionValue) || 0),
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

    try {
      const assetId = editingAsset.id || 'AF_' + Date.now();
      const assetData: FixedAsset = {
        id: assetId,
        code: editingAsset.code || `AF-${assets.length + 1}`,
        name: editingAsset.name.toUpperCase(),
        category: editingAsset.category || 'MAQUINARIAS',
        acquisitionDate: editingAsset.acquisitionDate || new Date().toISOString().slice(0, 10),
        acquisitionValue: Number(editingAsset.acquisitionValue),
        residualValue: Number(editingAsset.residualValue || 0),
        usefulLifeTributariaMonths: Number(editingAsset.usefulLifeTributariaMonths || 36),
        tipoDepreciacionTributaria: editingAsset.tipoDepreciacionTributaria || 'LINEAL',
        usefulLifeIFRSMonths: Number(editingAsset.usefulLifeIFRSMonths || 60),
        createdAt: editingAsset.createdAt || new Date().toISOString()
      };

      await setDoc(doc(db, 'studies', studyId, 'companies', company.id, 'fixedAssets', assetId), assetData);
      setShowModal(false);
      setEditingAsset(null);
      await fetchAssets();
    } catch (err: any) {
      alert("Error al guardar activo fijo: " + err.message);
    }
  };

  const [isCentralizing, setIsCentralizing] = useState(false);

  // Comprobantes vigentes de depreciación del ejercicio (los anulados no cuentan)
  const depreciationVouchersOfYear = useMemo(() => {
    return vouchers.filter(v =>
      v.origin === 'ACTIVO_FIJO' && v.status !== 'Anulado' &&
      (v.period?.startsWith(`${calculationYear}`) || v.date?.startsWith(`${calculationYear}`))
    );
  }, [vouchers, calculationYear]);
  const existingDepreciationVoucher = depreciationVouchersOfYear[0];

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

    const criterioTexto = criterioLibros === 'TRIBUTARIO' ? 'tributaria (Art. 31 LIR)' : 'financiera (NIC 16)';
    const anteriores = depreciationVouchersOfYear;
    const aviso = anteriores.length
      ? `Ya existe el comprobante N° ${anteriores.map(v => v.voucherNumber || v.id).join(', ')} de depreciación ${calculationYear}.\n\nSe ANULARÁ y se reemplazará por uno nuevo con la depreciación ${criterioTexto} de $${monto.toLocaleString('es-CL')}.\n\n¿Continuar?`
      : `Se contabilizará la depreciación ${criterioTexto} ${calculationYear} por $${monto.toLocaleString('es-CL')} al 31-12-${calculationYear}.\n\n¿Continuar?`;
    if (!confirm(aviso)) return;

    try {
      setIsCentralizing(true);
      // Cuentas: primero las de los Parámetros Maestros; si no están, se busca por código o nombre en el plan
      const accGasto = accounts.find(a => a.id === (masterParams?.depreciacionGastoAccountId || (masterParams as any)?.depreciationExpenseAccountId))
        || accounts.find(a => a.code.replace(/\./g, '').startsWith('4102'))
        || accounts.find(a => /depreciaci[oó]n/i.test(a.name) && !/acumulada/i.test(a.name))
        || faltaCuenta('GASTO DEPRECIACION ACTIVO FIJO');

      const accAcumulada = accounts.find(a => a.id === (masterParams?.depreciacionAcumuladaAccountId || (masterParams as any)?.accumulatedDepreciationAccountId))
        || accounts.find(a => a.code.replace(/\./g, '').startsWith('1202'))
        || accounts.find(a => /depreciaci[oó]n acumulada/i.test(a.name))
        || faltaCuenta('DEPRECIACION ACUMULADA ACTIVO FIJO');

      const voucher = {
        companyId: company.id,
        period: `${calculationYear}-12`,
        voucherNumber: 0 /* lo asigna el contador único al guardar */,
        voucherType: 'Traspaso' as const,
        date: `${calculationYear}-12-31`,
        type: 'Traspaso' as const,
        gloss: `DEPRECIACION ${criterioLibros === 'TRIBUTARIO' ? 'TRIBUTARIA' : 'FINANCIERA'} ACTIVO FIJO EJERCICIO ${calculationYear}`,
        lines: [
          {
            id: 'l1',
            accountId: accGasto.id,
            accountCode: accGasto.code,
            accountName: accGasto.name,
            debit: monto,
            credit: 0,
            gloss: `Depreciación ${criterioLibros === 'TRIBUTARIO' ? 'tributaria' : 'financiera (NIC 16)'} ejercicio ${calculationYear}`
          },
          {
            id: 'l2',
            accountId: accAcumulada.id,
            accountCode: accAcumulada.code,
            accountName: accAcumulada.name,
            debit: 0,
            credit: monto,
            gloss: `Abono depreciación acumulada ejercicio ${calculationYear}`
          }
        ],
        totalDebit: monto,
        totalCredit: monto,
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

          <div>
            <label className="block text-[11px] font-bold text-slate-600">Filtrar Categoría:</label>
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900"
            >
              <option value="ALL">Todas las Categorías</option>
              <option value="MAQUINARIAS">Maquinarias y Equipos</option>
              <option value="VEHICULOS">Vehículos</option>
              <option value="EQUIPOS_COMPUTACIONALES">Equipos Computacionales</option>
              <option value="MUEBLES_UTILES">Muebles y Útiles</option>
              <option value="CONSTRUCCIONES">Construcciones</option>
              <option value="TERRENOS">Terrenos</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              const ws = XLSX.utils.json_to_sheet(calculatedTable.map(r => ({
                'Código': r.code, 'Descripción': r.name, 'Categoría': r.category, 'Fecha compra': r.acquisitionDate,
                'Valor histórico': r.valorHistorico, 'Meses en el año': r.monthsUsedInYear,
                'Dep. financiera año': r.depreciacionEjercicioIFRS, 'Dep. acumulada financiera': r.depAcumuladaIFRS, 'Valor libros': r.valorLibrosIFRS,
                'Valor neto tributario inicial': r.calculo.tributario.valorNetoInicial, 'Reajuste CM': r.reajusteIPC,
                'Dep. tributaria año': r.depreciacionEjercicioTrib, 'Valor tributario final': r.valorNetoTributario,
                'Diferencia temporaria': r.diferenciaTemporaria,
              })));
              const wb = XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(wb, ws, "Activo_Fijo");
              XLSX.writeFile(wb, `Cuadro_Activo_Fijo_${calculationYear}.xlsx`);
            }}
            className="flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold shadow-2xs transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </button>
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
            <p className="text-slate-500">El comprobante registra solo la depreciación.</p>
          </div>
        </div>
      </div>

      {/* TABLE */}
      <div className="bg-white rounded-xl border border-slate-300 shadow-xs overflow-hidden">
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
              {calculatedTable.length > 0 ? (
                calculatedTable.map(asset => (
                  <tr key={asset.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 font-mono font-bold text-indigo-900">{asset.code}</td>
                    <td className="p-3 font-bold text-slate-900">{asset.name}</td>
                    <td className="p-3">
                      <span className="bg-slate-100 text-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-200">
                        {asset.category}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-slate-600">{asset.acquisitionDate}</td>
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
                    <td className="p-3 text-center">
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
                ))
              ) : (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-500">
                    No hay activos fijos registrados. Haz clic en "Nuevo Activo Fijo" para comenzar.
                  </td>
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
              <h3 className="font-bold text-sm">Registrar Nuevo Activo Fijo</h3>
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

              <div className="grid grid-cols-2 gap-3 bg-amber-50 p-3 rounded-xl border border-amber-200">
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
    </div>
  );
};
