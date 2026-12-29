import { salidasSinComprobante } from '../utils/stockOrdenes';
import { faltaCuenta } from '../utils/voucherValidation';
import { formatearRut } from '../utils/rutFormato';
import React, { useState, useMemo } from 'react';
import MovimientoKardexModal from './MovimientoKardexModal';
import {
  Boxes,
  Package,
  TrendingDown,
  TrendingUp,
  ArrowRightLeft,
  Calendar,
  Search,
  Filter,
  Layers,
  FileText,
  DollarSign,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Download,
  Clock,
  ChevronRight,
  ShieldCheck,
  Tag,
  Plus,
  Warehouse as WarehouseIcon,
  X,
  FileSpreadsheet
} from 'lucide-react';
import { CostCenterMaster, ExpenseItemMaster, ProductService, InventoryMovement, ChartOfAccount, Warehouse, Voucher, MasterAccountingParameters } from '../types';
import { StandardModuleHeader } from './StandardModuleHeader';

interface StockKardexViewProps {
  companyId: string;
  companyName: string;
  products: ProductService[];
  movements: InventoryMovement[];
  accounts: ChartOfAccount[];
  warehouses?: Warehouse[];
  vouchers?: Voucher[];
  studyId: string;
  costCenters?: CostCenterMaster[];
  expenseItems?: ExpenseItemMaster[];
  /** Tras registrar un movimiento: recarga productos, movimientos y comprobantes */
  onRegistrado?: () => void;
  onCentralizeVoucher?: (voucher: Omit<Voucher, 'id' | 'createdAt'>) => Promise<string>;
  onNavigateToLibroDiario?: (voucherId?: string) => void;
  onNavigateToVoucher?: (voucherId: string) => void;
  masterParams?: MasterAccountingParameters | null;
  selectedPeriod?: string;
  isReadOnly?: boolean;
}

export const StockKardexView: React.FC<StockKardexViewProps> = ({
  companyId,
  companyName,
  products,
  movements,
  accounts,
  warehouses = [],
  vouchers = [],
  studyId,
  costCenters = [],
  expenseItems = [],
  onRegistrado,
  onCentralizeVoucher,
  onNavigateToLibroDiario,
  onNavigateToVoucher,
  masterParams,
  selectedPeriod: initialPeriod,
  isReadOnly = false
}) => {
  const [selectedProductId, setSelectedProductId] = useState<string>('ALL');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('ALL');
  const [movementTypeFilter, setMovementTypeFilter] = useState<'ALL' | 'IN' | 'OUT' | 'ADJUSTMENT'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  
  // Estado de Período para inventario y costeo mensual
  const [periodStr, setPeriodStr] = useState<string>(() => {
    if (initialPeriod) return initialPeriod;
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const handlePrevPeriod = () => {
    const [y, m] = periodStr.split('-').map(Number);
    const prevDate = new Date(y, m - 2, 1);
    setPeriodStr(`${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextPeriod = () => {
    const [y, m] = periodStr.split('-').map(Number);
    const nextDate = new Date(y, m, 1);
    setPeriodStr(`${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`);
  };

  const [isCentralizing, setIsCentralizing] = useState(false);

  // Modal para Nuevo Movimiento / Ajuste Manual
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [aviso, setAviso] = useState('');

  // Filtrar solo productos físicos para Kardex
  const physicalProducts = useMemo(() => {
    return products.filter(p => p.type === 'PRODUCT');
  }, [products]);

  // Movimientos filtrados
  const filteredMovements = useMemo(() => {
    return movements.filter(m => {
      const matchesProduct = selectedProductId === 'ALL' || m.productId === selectedProductId;
      const matchesWarehouse =
        selectedWarehouseId === 'ALL' ||
        m.warehouseId === selectedWarehouseId ||
        m.targetWarehouseId === selectedWarehouseId;
      const matchesType = movementTypeFilter === 'ALL' || m.type === movementTypeFilter;
      const matchesSearch =
        m.productCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.documentNumber && m.documentNumber.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (m.warehouseName && m.warehouseName.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (m.observations && m.observations.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (m.rutContraparte && m.rutContraparte.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (m.razonSocialContraparte && m.razonSocialContraparte.toLowerCase().includes(searchTerm.toLowerCase()));

      return matchesProduct && matchesWarehouse && matchesType && matchesSearch;
    });
  }, [movements, selectedProductId, selectedWarehouseId, movementTypeFilter, searchTerm]);

  // Estadísticas globales de inventario
  const totalStockUnits = useMemo(() => {
    return physicalProducts.reduce((sum, p) => sum + (p.currentStock || 0), 0);
  }, [physicalProducts]);

  const totalInventoryValuation = useMemo(() => {
    return physicalProducts.reduce((sum, p) => sum + ((p.currentStock || 0) * (p.purchaseCost || 0)), 0);
  }, [physicalProducts]);

  const lowStockCount = useMemo(() => {
    return physicalProducts.filter(p => (p.currentStock || 0) <= (p.minStock || 0)).length;
  }, [physicalProducts]);

  const formatCLP = (val: number) => {
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(val);
  };

  const selectedProductObj = physicalProducts.find(p => p.id === selectedProductId);

  // Exportar Kardex a CSV
  const handleExportKardexCSV = () => {
    if (filteredMovements.length === 0) {
      alert('No hay movimientos en el Kardex para exportar.');
      return;
    }

    const headers = [
      'Fecha',
      'Tipo_Movimiento',
      'Motivo',
      'N_Documento',
      'Bodega',
      'Codigo_SKU',
      'Descripcion_Producto',
      'RUT_Contraparte',
      'Razon_Social_Contraparte',
      'Entrada_Cantidad',
      'Salida_Cantidad',
      'Costo_Unitario_PMP',
      'Costo_Total',
      'Stock_Resultante',
      'Voucher_Asociado',
      'Observaciones'
    ];

    const rows = filteredMovements.map(m => {
      const isEntry = m.type === 'IN';
      return [
        m.date,
        m.type,
        m.movementReason,
        m.documentNumber || '',
        m.warehouseName || 'Bodega Central',
        `"${m.productCode.replace(/"/g, '""')}"`,
        `"${m.productName.replace(/"/g, '""')}"`,
        m.rutContraparte || '',
        `"${(m.razonSocialContraparte || '').replace(/"/g, '""')}"`,
        isEntry ? m.quantity : 0,
        !isEntry ? m.quantity : 0,
        m.unitCost,
        m.totalCost,
        m.resultingStock,
        m.voucherId || '',
        `"${(m.observations || '').replace(/"/g, '""')}"`
      ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Kardex_Inventario_PMP_${companyName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Consumos / Salidas del período actual para costo de ventas
  const currentPeriodExitsCost = useMemo(() => {
    return salidasSinComprobante(movements, periodStr)
      .reduce((sum, m) => sum + (m.totalCost || 0), 0);
  }, [movements, periodStr]);

  const existingInventoryVoucher = useMemo(() => {
    return (vouchers || []).find(v => 
      (v.origin === 'INVENTARIO' || 
       v.origin === 'STOCK' ||
       v.gloss?.toLowerCase().includes(`costo de ventas`) ||
       v.gloss?.toLowerCase().includes(`inventario`)
      ) &&
      (v.period?.startsWith(periodStr) || v.date?.startsWith(periodStr))
    );
  }, [vouchers, periodStr]);

  const handleCentralizeInventoryCost = async () => {
    if (currentPeriodExitsCost <= 0) {
      alert(`No hay salidas de ${periodStr} por contabilizar. Las entregas de Ventas ya registran su costo.`);
      return;
    }
    if (!onCentralizeVoucher) {
      alert("La función de centralización contable no está disponible.");
      return;
    }

    if (existingInventoryVoucher) {
      const confirmRe = confirm(`Ya existe el comprobante de centralización Folio #${existingInventoryVoucher.voucherNumber || existingInventoryVoucher.id} para el período ${periodStr}.\n\n¿Desea generar un comprobante adicional de ajuste de costo de ventas?`);
      if (!confirmRe) return;
    }

    const confirmMsg = `¿Desea generar el comprobante contable de Costo de Ventas y Consumo de Existencias para el período ${periodStr}?\n\n` +
      `• Total Salidas y Consumos del Mes: $${currentPeriodExitsCost.toLocaleString('es-CL')}\n` +
      `• Débito: Costo de Ventas (Gasto)\n` +
      `• Crédito: Existencias / Mercaderías (Activo)`;

    if (!confirm(confirmMsg)) return;

    try {
      setIsCentralizing(true);
      // Las cuentas son las de Parametrización Maestra: el sistema no las busca por nombre
      const accCosto = accounts.find(a => a.id === masterParams?.costoVentasAccountId) || faltaCuenta('COSTO DE VENTAS (Centralizaciones › Parametrización Maestra)');
      const accExistencias = accounts.find(a => a.id === masterParams?.inventarioAccountId) || faltaCuenta('EXISTENCIAS (Centralizaciones › Parametrización Maestra)');

      const voucher = {
        companyId,
        period: periodStr,
        voucherNumber: 0 /* lo asigna el contador único al guardar */,
        voucherType: 'Traspaso' as const,
        date: `${periodStr}-${new Date(Number(periodStr.slice(0, 4)), Number(periodStr.slice(5, 7)), 0).getDate()}`,
        type: 'Traspaso' as const,
        gloss: `CENTRALIZACION COSTO DE VENTAS Y CONSUMO INVENTARIOS ${periodStr}`,
        lines: [
          {
            id: 'l1',
            accountId: accCosto.id,
            accountCode: accCosto.code,
            accountName: accCosto.name,
            debit: currentPeriodExitsCost,
            credit: 0,
            gloss: `Costo de ventas existencias mes ${periodStr}`
          },
          {
            id: 'l2',
            accountId: accExistencias.id,
            accountCode: accExistencias.code,
            accountName: accExistencias.name,
            debit: 0,
            credit: currentPeriodExitsCost,
            gloss: `Rebaja inventario por salidas mes ${periodStr}`
          }
        ],
        totalDebit: currentPeriodExitsCost,
        totalCredit: currentPeriodExitsCost,
        status: 'Valido' as const,
        origin: 'INVENTARIO' as const
      };

      await onCentralizeVoucher(voucher);
      alert(` ¡Comprobante de Costo de Ventas ($${currentPeriodExitsCost.toLocaleString('es-CL')}) generado exitosamente en el Libro Diario!`);
    } catch (err: any) {
      alert("Error al centralizar inventario: " + err.message);
    } finally {
      setIsCentralizing(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6 animate-fadeIn">
      {aviso && <p className="rounded-lg px-3 py-2 text-sm bg-emerald-50 border border-emerald-200 text-emerald-900">{aviso}</p>}
      {/* HEADER ESTANDARIZADO DE MÓDULO */}
      <StandardModuleHeader
        title="Kardex de Inventario & Bodegas"
        subtitle={`Empresa: ${companyName} — Control físico y valorizado bajo método Precio Medio Ponderado (PMP / CPP según Art. 30 LIR) con centralización directa al Libro Diario.`}
        icon={Boxes}
        iconBgColor="bg-amber-600"
        layerBadge={{ layer: 1, label: 'Capa 1: Módulo Operativo' }}
        period={{
          selectedPeriod: periodStr,
          onPrevPeriod: handlePrevPeriod,
          onNextPeriod: handleNextPeriod
        }}
        centralizationStatus={{
          isCentralized: !!existingInventoryVoucher,
          voucherId: existingInventoryVoucher?.id,
          voucherNumber: existingInventoryVoucher?.voucherNumber,
          onViewVoucher: (id) => onNavigateToVoucher ? onNavigateToVoucher(id) : onNavigateToLibroDiario?.(id),
          onQuickCentralize: handleCentralizeInventoryCost,
          isCentralizing,
          disabled: currentPeriodExitsCost <= 0,
          disabledTooltip: currentPeriodExitsCost <= 0 ? 'No hay salidas ni consumos valorizados en este período' : undefined
        }}
        kpis={[
          {
            label: 'Productos en Bodega',
            value: `${physicalProducts.length} SKU`,
            subtext: 'Catálogo con control de stock',
            icon: Package,
            variant: 'info'
          },
          {
            label: 'Unidades Totales',
            value: totalStockUnits.toLocaleString('es-CL'),
            subtext: 'Existencias físicas consolidadas',
            icon: ArrowRightLeft,
            variant: 'purple'
          },
          {
            label: 'Valorización Total PMP',
            value: formatCLP(totalInventoryValuation),
            subtext: 'Activo Contable (Cta. Existencias)',
            icon: DollarSign,
            variant: 'success'
          },
          {
            label: `Costo Ventas (${periodStr})`,
            value: formatCLP(currentPeriodExitsCost),
            subtext: 'Salidas y consumos del mes',
            icon: FileSpreadsheet,
            variant: 'warning'
          },
          {
            label: 'Alertas Stock Mínimo',
            value: `${lowStockCount} Ítems`,
            subtext: 'Bajo punto de reorden',
            icon: AlertTriangle,
            variant: lowStockCount > 0 ? 'danger' : 'default'
          }
        ]}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportKardexCSV}
              className="flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold shadow-2xs transition-all cursor-pointer"
              title="Exportar Kardex a CSV"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Exportar CSV</span>
            </button>

            {!isReadOnly && (
              <button
                onClick={() => setIsModalOpen(true)}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Registrar Movimiento</span>
              </button>
            )}
          </div>
        }
      />

      {/* FILTROS Y SELECTOR DE PRODUCTO Y BODEGA */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Seleccionar Producto / SKU</label>
            <select
              value={selectedProductId}
              onChange={e => setSelectedProductId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 font-semibold focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">-- Ver Todos los Productos --</option>
              {physicalProducts.map(p => (
                <option key={p.id} value={p.id}>
                  {p.code} - {p.name} (Stock: {p.currentStock} {p.unitOfMeasure} | PMP: {formatCLP(p.purchaseCost)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Filtrar por Bodega</label>
            <select
              value={selectedWarehouseId}
              onChange={e => setSelectedWarehouseId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 font-semibold focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">-- Todas las Bodegas --</option>
              {warehouses.map(w => (
                <option key={w.id} value={w.id}>
                  {w.code} - {w.name} {w.isDefault ? '(Principal)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de Movimiento</label>
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                onClick={() => setMovementTypeFilter('ALL')}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition-colors ${movementTypeFilter === 'ALL' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                Todos
              </button>
              <button
                onClick={() => setMovementTypeFilter('IN')}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition-colors ${movementTypeFilter === 'IN' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                Entradas
              </button>
              <button
                onClick={() => setMovementTypeFilter('OUT')}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition-colors ${movementTypeFilter === 'OUT' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                Salidas
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Búsqueda Rápida</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="N° Doc, Bodega, SKU, RUT..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Ficha Resumen si hay producto seleccionado */}
        {selectedProductObj && (
          <div className="mt-3 p-3 bg-indigo-50/60 rounded-xl border border-indigo-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-mono font-bold text-sm">
                {selectedProductObj.unitOfMeasure}
              </div>
              <div>
                <div className="font-bold text-indigo-950 text-sm">{selectedProductObj.name}</div>
                <div className="text-indigo-700 font-mono text-[11px]">
                  SKU: {selectedProductObj.code} | Categoría: {selectedProductObj.category || 'General'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6">
              <div className="text-right">
                <span className="text-[10px] text-indigo-700 uppercase block font-semibold">Stock Actual</span>
                <span className="font-mono font-bold text-base text-indigo-900">
                  {selectedProductObj.currentStock} {selectedProductObj.unitOfMeasure}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-indigo-700 uppercase block font-semibold">Costo PMP Actual</span>
                <span className="font-mono font-bold text-base text-emerald-700">
                  {formatCLP(selectedProductObj.purchaseCost)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-indigo-700 uppercase block font-semibold">Valor Total Stock</span>
                <span className="font-mono font-bold text-base text-slate-900">
                  {formatCLP((selectedProductObj.currentStock || 0) * (selectedProductObj.purchaseCost || 0))}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* TABLA DE KARDEX DETALLADO */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 text-xs flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>Historial Cronológico de Movimientos de Kardex</span>
          </h3>
          <span className="text-[11px] font-semibold text-slate-500">
            {filteredMovements.length} registro(s) encontrado(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200 text-[11px]">
              <tr>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4">Tipo & Motivo</th>
                <th className="py-3 px-4">Bodega</th>
                <th className="py-3 px-4">Producto / SKU</th>
                <th className="py-3 px-4">Contraparte / Referencia</th>
                <th className="py-3 px-4 text-right">Cantidad</th>
                <th className="py-3 px-4 text-right">Costo Unit. (PMP)</th>
                <th className="py-3 px-4 text-right">Costo Total</th>
                <th className="py-3 px-4 text-center">Stock Resultante</th>
                <th className="py-3 px-4 text-center">Asiento Contable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    No se registran movimientos en el Kardex para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredMovements.map(mov => {
                  const isEntry = mov.type === 'IN';
                  return (
                    <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {mov.date}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          {isEntry ? (
                            <span className="bg-emerald-50 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1 whitespace-nowrap">
                              <TrendingDown className="w-3 h-3 text-emerald-600" />
                              <span>ENTRADA</span>
                            </span>
                          ) : (
                            <span className="bg-blue-50 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded border border-blue-200 flex items-center gap-1 whitespace-nowrap">
                              <TrendingUp className="w-3 h-3 text-blue-600" />
                              <span>SALIDA</span>
                            </span>
                          )}
                          <span className="font-semibold text-slate-700 whitespace-nowrap">
                            {mov.movementReason} {mov.documentNumber ? `#${mov.documentNumber}` : ''}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                          <WarehouseIcon className="w-3 h-3 text-slate-400" />
                          <span>{mov.warehouseName || 'Bodega Central'}</span>
                          {mov.targetWarehouseName ? (
                            <span className="text-indigo-600 font-bold"> → {mov.targetWarehouseName}</span>
                          ) : null}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{mov.productName}</div>
                        <div className="font-mono text-[10px] text-slate-400">{mov.productCode}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {mov.rutContraparte ? (
                          <div>
                            <div className="font-semibold text-slate-900 truncate max-w-[140px]">{mov.razonSocialContraparte || 'Contraparte'}</div>
                            <div className="font-mono text-[10px] text-slate-400">{formatearRut(mov.rutContraparte)}</div>
                          </div>
                        ) : (
                          <div className="truncate max-w-[140px] text-slate-500">
                            {mov.observations || 'Ajuste interno'}
                          </div>
                        )}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${isEntry ? 'text-emerald-700' : 'text-blue-700'}`}>
                        {isEntry ? `+${mov.quantity}` : `-${mov.quantity}`}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700">
                        {formatCLP(mov.unitCost)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {formatCLP(mov.totalCost)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200">
                          {mov.resultingStock} UN
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {mov.voucherId ? (
                          <span className="text-[10px] font-mono bg-indigo-50 text-indigo-700 font-semibold px-2 py-0.5 rounded border border-indigo-200">
                            Voucher #{mov.voucherId.slice(-4)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">Sin comprobante</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL REGISTRO DE MOVIMIENTO / AJUSTE DE STOCK */}
      {isModalOpen && (
        <MovimientoKardexModal
          studyId={studyId} companyId={companyId} productos={physicalProducts} bodegas={warehouses} cuentas={accounts} movimientos={movements}
          centrosCosto={costCenters} items={expenseItems} parametros={masterParams} maxNumeroLocal={vouchers.reduce((m, v) => Math.max(m, Number(v.voucherNumber) || 0), 0)}
          productoInicial={selectedProductId !== 'ALL' ? selectedProductId : ''}
          onCerrar={() => setIsModalOpen(false)}
          onRegistrado={texto => { setIsModalOpen(false); setAviso(texto); onRegistrado?.(); }}
        />
      )}
    </div>
  );
};
