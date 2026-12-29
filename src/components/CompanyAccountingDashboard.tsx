import DteEmitidosView, { pdfDeDte } from './DteEmitidosView';
import AcuseReciboView from './AcuseReciboView';
import { esExportacion, conversionExportacion, datosMonedaDesdeXml } from '../utils/exportacionFx';
import SiiDirectoPrueba from './SiiDirectoPrueba';
import { formatearRut } from '../utils/rutFormato';
import { AGENTES_CONGELADOS, MODULOS_AGENTE, MENSAJE_AGENTES_CONGELADOS } from '../utils/agentesCongelados';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { InputNumeroEvento } from './ui/NumeroCL';
import HomeModulesView from './HomeModulesView';
import BuscadorComprobantesView from './BuscadorComprobantesView';
import { db, auth } from '../lib/firebase';
import { collection, getDocs, getDoc, addDoc, updateDoc, deleteDoc, doc, setDoc, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import { Company, DTEConfig, ChartOfAccount, Auxiliary, ExchangeRate, FiscalPeriodYear, RCVDocument, Voucher, VoucherLine, RCVAccountingParams, MasterAccountingParameters, BankReconciliation, UserRole, CostCenterMaster, ExpenseItemMaster, NonSiiDocTypeMaster, ProjectMaster, ProductMaster, CustomAnalysisTableItem, CommercialDocument, InventoryMovement, ProductService, Employee, PayrollSlip, Warehouse } from '../types';
import { EmployeesView } from './EmployeesView';
import { LiquidacionSueldosView } from './LiquidacionSueldosView';
import { syncOnlineChileanIndicators, getOfficialHonorariosRate } from '../utils/chileanEconomicIndicators';
import { buscarRegistroPrevio } from '../utils/rcvDobleRegistro';
import { logAuditEvent } from '../utils/auditLogger';
import { ivaCreditoCoherente, normalizarIvaDocRcv, normalizarHonorario, normalizarTipoCompra, corregirIvaNoRecFalso, cuadrarCompraContraTotal } from '../utils/rcvIva';
import { columnasImpuestosRcv, impuestosDeFila, totalOtrosImpuestos, agregarOtroImpuesto, numeroRcv, repartirOtrosImpuestos, completarImpuestosExistente } from '../utils/otrosImpuestos';
import { notify } from '../context/ToastContext';
import LibroDiarioView from './LibroDiarioView';
import LibroMayorView from './LibroMayorView';
import Balance8ColumnasView from './Balance8ColumnasView';
import NormalizarReferenciasModal from './NormalizarReferenciasModal';
import { cuentaGastoAux, cuentaIngresoAux } from '../utils/cuentasAuxiliar';
import { glosaComprobante, conceptoAuxiliar } from '../utils/glosaComprobante';
import BalanceIFRSView from './BalanceIFRSView';
import EstadoResultadosView from './EstadoResultadosView';
import IndicadoresFinancierosView from './IndicadoresFinancierosView';
import FlujoDeCajaView from './FlujoDeCajaView';
import NominasPagoView from './NominasPagoView';
import CobranzaView from './CobranzaView';
import AuxiliarView from './AuxiliarView';
import type { ClaseAuxiliar } from '../utils/auxiliarUnico';
import AnalisisCuentasView from './AnalisisCuentasView';
import PlanillaConsultasDinamicasView from './PlanillaConsultasDinamicasView';
import ConciliacionBancariaView from './ConciliacionBancariaView';
import LibroBancoColaborativoView from './LibroBancoColaborativoView';
import CargaMasivaComprobantesView from './CargaMasivaComprobantesView';
import Formulario29View from './Formulario29View';
import PlantillasYCargaMasivaView from './PlantillasYCargaMasivaView';
import ImportacionInteligenteView from './ImportacionInteligenteView';
import CierreAperturaAnioView from './CierreAperturaAnioView';
import InformeMensualView from './InformeMensualView';
import ExcelImportCenterModal from './ExcelImportCenterModal';
import IndicadoresEconomicosView from './IndicadoresEconomicosView';
import EmisionDteView from './EmisionDteView';
import PlanDeCuentasGrid from './PlanDeCuentasGrid';
import AuxiliariesGrid from './AuxiliariesGrid';
import AuxiliaryModal from './AuxiliaryModal';
import PeriodsGrid from './PeriodsGrid';
import TablasAnalisisMasterView from './TablasAnalisisMasterView';
import VoucherLineDistributionModal from './VoucherLineDistributionModal';
import FormattedAmountInput from './FormattedAmountInput';
import InternalCompanyAccountingCopilot from './InternalCompanyAccountingCopilot';
import SiiFolioControlView from './SiiFolioControlView';
import AuditorEstadosFinancierosView from './AuditorEstadosFinancierosView';
import CompanyNotebooksView from './CompanyNotebooksView';
import { ProductsServicesView } from './ProductsServicesView';
import { OperativaComercialView } from './OperativaComercialView';
import ComprasView from './ComprasView';
import VentasView from './VentasView';
import { getNextVoucherNumber } from '../utils/voucherCounter';
import { exigirCuadre } from '../utils/capaContable';
import { separarDtesXml, leerArchivosFacturador, idDteXml } from '../utils/dteXmlImport';
import { detalleDelXml, proponerContabilizacion, aprender, lineaDeGasto, glosaDesdeDetalle } from '../utils/aprendizajeCompras';
import { claveDte, ordenarParaConservar, revisarDuplicados, documentoRcvDelXml, tipoDocNormalizado } from '../utils/rcvDuplicados';
import UpgradeContableView from './UpgradeContableView';
import { getNaturaleza } from '../utils/ifrsClassification';
import { GestRtaView } from './GestRtaView';
import { gestRtaActivo, type LicenciaGestRta } from '../utils/gestRta/licencia';
import { RentaAnualView } from './RentaAnualView';
import { RegistrosRes19View } from './RegistrosRes19View';
import { validarNaturalezaParametros } from '../utils/validarParametros';
import { puedeUsarAgente, AGENTE_FASE_PILOTO } from '../utils/agenteAcceso';
import { crearComprobante, reversarLineas, type ContextoContable } from '../utils/capaContable';
import { nuevoPmp } from '../utils/costoVentas';
import { abrirDocumento } from '../utils/visorDocumentos';
import { archivoXmlDte, NOMBRE_DTE } from '../utils/dteRepresentacion';
import { nuevoIdAsiento, registrarAsiento, registrarAsientos, actualizarAsiento, anularAsiento, anularAsientos, reactivarAsiento, eliminarAsientos, exigirPeriodosAbiertos } from '../servicios/finanzas';
import { asegurarEnMaestro } from '../servicios/maestroRut';
import MaestroRutPanel from './MaestroRutPanel';
import EstadoCuentaRutPanel from './EstadoCuentaRutPanel';
import RelacionadasPanel from './RelacionadasPanel';
import CuentaPersonalView from './CuentaPersonalView';
import AlertasView from './AlertasView';
import EquipoAgentesView from './agentes/EquipoAgentesView';
import RentabilidadProyectosView from './RentabilidadProyectosView';
import PagoRemuneracionesView from './PagoRemuneracionesView';
import VitrinaInformesView from './VitrinaInformesView';
import PresupuestoView from './PresupuestoView';
import ConsolidacionView from './ConsolidacionView';
import { calcularAlertas } from '../utils/alertas';
import MarcaFinanzas, { textoMarcaFinanzas } from './ui/MarcaFinanzas';
import { StockKardexView } from './StockKardexView';
import { WarehousesView } from './WarehousesView';
import ReportesAnaliticosView from './ReportesAnaliticosView';
import { InformeCentroCostoView } from './InformeCentroCostoView';
import AnalyticsHudDashboard from './analytics-hud/AnalyticsHudDashboard';
import { ActivoFijoView } from './ActivoFijoView';
import { DeclaracionesJuradasView } from './DeclaracionesJuradasView';
import { CentralizacionesContablesView } from './CentralizacionesContablesView';
import { RendicionGastosView } from './RendicionGastosView';
import { AgingDeudasView } from './AgingDeudasView';
import { FiniquitosCalculatorModal } from './payroll/FiniquitosCalculatorModal';
import { CommandPaletteModal } from './CommandPaletteModal';
import ForeignCurrencyCorrectorModal from './ForeignCurrencyCorrectorModal';
import { SearchableAuxiliarySelect } from './SearchableAuxiliarySelect';
import { useSystemFormat } from '../context/SystemFormatContext';
import AgenticStudyHub2040 from './AgenticStudyHub2040';
import AgenticPymeHub2040 from './AgenticPymeHub2040';
import * as XLSX from 'xlsx';
import ResumenPorRutModal from './ResumenPorRutModal';
import { filasComprobantes, lineasParaCopiar, mismaFechaEnMes } from '../utils/comprobantesExcel';
import { useProcess } from '../context/ProcessContext';
import { validateVoucherLine, isCustomAnalysisRequired, sanitizeVoucherLine, sanitizeVoucherLines } from '../utils/voucherValidation';
import { getLatestOpenPeriod, getCurrentPeriodStr, checkIsPeriodClosed as checkIsPeriodClosedUtil, getNextOpenPeriodAndDate } from '../utils/periodUtils';
import { pdfBoletaTerceros } from '../utils/btePdf';
import { conceptoDeBoleta, idBoletaHonorarios } from '../utils/boletaHonorariosPdf';
import { siiBhePdf, siiRcv, siiXml } from '../servicios/sii';
import { separarCredenciales, guardarSecretosSii } from '../utils/credencialesSii';
import { formatRut } from '../utils/rutMatcher';
import DemoFerreteriaManagerModal from './DemoFerreteriaManagerModal';
import CertificadosOficialesSiiModal from './CertificadosOficialesSiiModal';
import { isDemoFerreteriaCompany, DEMO_COMPANY_NAME } from '../utils/demoFerreteriaGenerator';
import { WorkspaceTab, DockPosition, COCKPIT_MODULE_CATALOG } from './cockpit/cockpitTypes';
import { CockpitTabBar } from './cockpit/CockpitTabBar';
import { areaDeModulo, AREAS as AREAS_V2 } from './cockpit/areasV2';
import { CockpitDock } from './cockpit/CockpitDock';
import { FloatingAccountingCalculator } from './cockpit/FloatingAccountingCalculator';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { 
  FileText, BookOpen, Layers, Users, Sliders, Scale, Printer, 
  FolderTree, CreditCard, Receipt, TrendingUp, Landmark, ShoppingCart, 
  BarChart3, Settings, Calendar, Download, ChevronLeft, ChevronRight, 
  FileSpreadsheet, ArrowLeft, Building2, CheckCircle2, Lock, Unlock,
  ShieldCheck, Boxes, Package, ArrowRightLeft, ShoppingBag, Calculator, Briefcase, Sparkles, ArrowRight,
  Warehouse as WarehouseIcon, Table as TableIcon, Pin, Plus, X, Check, Activity,
  Search, Filter, Clock, Trash2
  , CalendarCheck
} from 'lucide-react';

const QUICK_ACCESS_TODOS = [
  { id: 'calculator', label: 'Calculadora Táctica & Cinta', group: 'FINANZAS', icon: Calculator, tab: 'calculator' },
  { id: 'centralizaciones', label: 'Motor Centralizaciones & Parametrización', group: 'FINANZAS', icon: Layers, tab: 'centralizaciones' },
  { id: 'vouchers', label: 'Vouchers / Asientos', group: 'FINANZAS', icon: FileText, tab: 'vouchers' },
  { id: 'libroDiario', label: 'Libro Diario Oficial', group: 'FINANZAS', icon: BookOpen, tab: 'libroDiario' },
  { id: 'libroMayor', label: 'Libro Mayor', group: 'FINANZAS', icon: Layers, tab: 'libroMayor' },
  { id: 'balance8', label: 'Balance 8 Columnas', group: 'FINANZAS', icon: Scale, tab: 'balance8' },
  { id: 'balanceIFRS', label: 'Balance IFRS / FECU', group: 'FINANZAS', icon: BarChart3, tab: 'balanceIFRS' },
  { id: 'estadoResultados', label: 'Estado de Resultados IFRS', group: 'FINANZAS', icon: TrendingUp, tab: 'estadoResultados' },
  { id: 'analisisAuxiliares', label: 'Auxiliares y compensación', group: 'FINANZAS', icon: Users, tab: 'analisisAuxiliares' },
  { id: 'cierreAnio', label: 'Cierre y apertura de año', group: 'FINANZAS', icon: CalendarCheck, tab: 'cierreAnio' },
  { id: 'planillaConsultas', label: 'Planilla Dinámica (Consultas & Calce)', group: 'FINANZAS', icon: FileSpreadsheet, tab: 'planillaConsultas' },
  { id: 'analyticsHud', label: 'Tablero Analítico HUD (Power Pivot)', group: 'FINANZAS', icon: Activity, tab: 'analyticsHud' },
  { id: 'reportesAnaliticos', label: 'Reportes Analíticos', group: 'FINANZAS', icon: TableIcon, tab: 'reportesAnaliticos' },
  { id: 'informeCentroCosto', label: 'Tabla dinámica por análisis', group: 'FINANZAS', icon: TableIcon, tab: 'informeCentroCosto' },
  { id: 'activoFijo', label: 'Activo Fijo & Depreciación', group: 'FINANZAS', icon: Building2, tab: 'activoFijo' },
  { id: 'auditorEstadosFinancieros', label: 'Auditor Estados Financieros', group: 'FINANZAS', icon: ShieldCheck, tab: 'auditorEstadosFinancieros' },
  { id: 'rcv', label: 'Carga RCV Compra/Venta', group: 'IMPORTACIONES', icon: Download, tab: 'rcv' },
  { id: 'rcvParams', label: 'Parámetros Contables RCV', group: 'IMPORTACIONES', icon: Settings, tab: 'rcvParams' },
  { id: 'cargaMasiva', label: 'Carga Masiva Comprobantes', group: 'IMPORTACIONES', icon: FileSpreadsheet, tab: 'cargaMasiva' },
  { id: 'plantillasCarga', label: 'Plantillas de Carga', group: 'IMPORTACIONES', icon: FileSpreadsheet, tab: 'plantillasCarga' },
  { id: 'importacionInteligente', label: 'Importación inteligente', group: 'IMPORTACIONES', icon: Sparkles, tab: 'importacionInteligente' },
  { id: 'formulario29', label: 'Impuestos F29', group: 'IMPUESTOS', icon: Receipt, tab: 'formulario29' },
  { id: 'f29Codes', label: 'Parámetros y Códigos F.29', group: 'IMPUESTOS', icon: Sliders, tab: 'f29Codes' },
  { id: 'ddjj', label: 'Declaraciones Juradas SII', group: 'IMPUESTOS', icon: ShieldCheck, tab: 'ddjj' },
  { id: 'rentaAnual', label: 'Renta anual: RLI y capital propio', group: 'IMPUESTOS', icon: ShieldCheck, tab: 'rentaAnual' },
  { id: 'registrosRes19', label: 'Registros tributarios (Res. 19)', group: 'IMPUESTOS', icon: ShieldCheck, tab: 'registrosRes19' },
  { id: 'gestRta', label: 'Gest_Rta · Renta anual (base imponible, CPT, F22)', group: 'IMPUESTOS', icon: ShieldCheck, tab: 'gestRta' },
  { id: 'controlFolios', label: 'Timbraje y Folios SII', group: 'IMPUESTOS', icon: Printer, tab: 'controlFolios' },
  { id: 'rendicionGastos', label: 'Rendición de Gastos & Viáticos', group: 'OPERACIONES', icon: Receipt, tab: 'rendicionGastos' },
  { id: 'operativaComercial', label: 'Gestión Comercial', group: 'OPERACIONES', icon: ShoppingCart, tab: 'operativaComercial' },
  { id: 'compras', label: 'Compras · Órdenes de Compra', group: 'OPERACIONES', icon: ShoppingBag, tab: 'compras' },
  { id: 'ventas', label: 'Ventas · Órdenes de Venta', group: 'OPERACIONES', icon: ShoppingCart, tab: 'ventas' },
  { id: 'agente', label: 'Upgrade contable', group: 'FINANZAS', icon: Sparkles, tab: 'agente' },
  { id: 'emisionDte', label: 'Emisión DTE / Facturas', group: 'OPERACIONES', icon: FileSpreadsheet, tab: 'emisionDte' },
  { id: 'stockKardex', label: 'Control de Stock & Kardex', group: 'OPERACIONES', icon: Package, tab: 'stockKardex' },
  { id: 'warehouses', label: 'Bodegas y Almacenes', group: 'OPERACIONES', icon: WarehouseIcon, tab: 'warehouses' },
  { id: 'productsServices', label: 'Catálogo Productos / Servicios', group: 'OPERACIONES', icon: Boxes, tab: 'productsServices' },
  { id: 'agingDeudas', label: 'Aging de Deudas & Cartera', group: 'TESORERIA', icon: Clock, tab: 'agingDeudas' },
  { id: 'conciliacionBancaria', label: 'Conciliación Bancaria', group: 'TESORERIA', icon: CreditCard, tab: 'conciliacionBancaria' },
  { id: 'libroBancoColaborativo', label: 'Libro Banco - Cartola', group: 'TESORERIA', icon: Landmark, tab: 'libroBancoColaborativo' },
  { id: 'nominasPago', label: 'Nóminas de Pago', group: 'TESORERIA', icon: Landmark, tab: 'nominasPago' },
  { id: 'cobranza', label: 'Cobranza & Cartera', group: 'TESORERIA', icon: TrendingUp, tab: 'cobranza' },
  { id: 'flujoDeCaja', label: 'Flujo de Caja Real', group: 'TESORERIA', icon: TrendingUp, tab: 'flujoDeCaja' },
  { id: 'employees', label: 'Ficha de Empleados', group: 'PERSONAL', icon: Briefcase, tab: 'employees' },
  { id: 'liquidaciones', label: 'Liquidaciones de Sueldos', group: 'PERSONAL', icon: Calculator, tab: 'liquidaciones' },
  { id: 'indicadoresFinancieros', label: 'Indicadores & KPIs', group: 'INDICADORES', icon: TrendingUp, tab: 'indicadoresFinancieros' },
  { id: 'informeMensual', label: 'Informe mensual (foto fija)', group: 'INDICADORES', icon: FileText, tab: 'informeMensual' },
  { id: 'exchange', label: 'Indicadores Económicos (UF/USD/UTM)', group: 'INDICADORES', icon: Calendar, tab: 'exchange' },
  { id: 'accounts', label: 'Plan de Cuentas', group: 'CONFIGURACIONES', icon: FolderTree, tab: 'accounts' },
  { id: 'auxiliaries', label: 'Maestro de RUT', group: 'CONFIGURACIONES', icon: Users, tab: 'auxiliaries' },
  { id: 'periods', label: 'Períodos Contables', group: 'CONFIGURACIONES', icon: Calendar, tab: 'periods' },
  { id: 'tablasAnalisis', label: 'Catálogos de Análisis', group: 'CONFIGURACIONES', icon: FolderTree, tab: 'tablasAnalisis' },
  { id: 'agenticStudy2040', label: 'Auditoría Agéntica 2040', group: 'FINANZAS', icon: Sparkles, tab: 'agenticStudy2040' },
  { id: 'agenticPyme2040', label: 'Hub Agéntico Pyme 2040', group: 'FINANZAS', icon: Sparkles, tab: 'agenticPyme2040' }
  // { id: 'juniorAI', label: 'Copilot Contable IA', group: 'FINANZAS', icon: Sparkles, tab: 'smartNotebooks' }
] as const;
const QUICK_ACCESS_ITEMS = QUICK_ACCESS_TODOS.filter(it => !(AGENTES_CONGELADOS && MODULOS_AGENTE.has(it.id)));

interface CompanyAccountingDashboardProps {
  studyId: string;
  studyName?: string;
  company: Company;
  currentUserRole?: UserRole | string | null;
  currentUserEmail?: string | null;
  onLogout?: () => void;
  onBack: () => void;
}

// Respaldo de seguridad: antes de eliminar un comprobante se guarda una copia en la subcoleccion
// "vouchersEliminados" de la empresa (trazabilidad contable: no se pierde el asiento ni su numero).
async function archivarComprobanteAntesDeEliminar(companyRef: any, v: any, motivo: string) {
  const copia = JSON.parse(JSON.stringify(v, (_k, val) => (val === undefined ? null : val)));
  await setDoc(doc(companyRef, 'vouchersEliminados', String(v.id)), {
    ...copia,
    eliminadoAt: new Date().toISOString(),
    eliminadoPor: auth.currentUser?.email || '',
    eliminadoMotivo: motivo
  });
}

/** Contenedor de una pestaña viva: visible sin alterar el diseño; oculta sin desmontarse. */
/** Tipos de DTE de los que el SII entrega XML (facturas, notas, guías, liquidación y exportación). */
/** El sistema no sabe qué cuenta usar: pregunta a la contadora y guarda la respuesta en Parámetros RCV (aprende). */
class PreguntaCuenta extends Error {
  constructor(public parametro: keyof RCVAccountingParams, public etiqueta: string, public naturaleza: 'ACTIVO' | 'PASIVO' | 'GASTO' | 'INGRESO', public explicacion: string) {
    super(`Falta definir la cuenta "${etiqueta}". ${explicacion} No se generó ningún comprobante.`);
  }
}

const TIPOS_DTE_CON_XML = new Set(['33', '34', '43', '46', '52', '56', '61', '110', '111', '112']);

const PestanaViva: React.FC<{ visible: boolean; children?: React.ReactNode }> = ({ visible, children }) => (
  <div style={{ display: visible ? 'contents' : 'none' }} aria-hidden={!visible}>{children}</div>
);

export default function CompanyAccountingDashboard({ 
  studyId, 
  studyName,
  company, 
  currentUserRole, 
  currentUserEmail,
  onLogout,
  onBack 
}: CompanyAccountingDashboardProps) {
  const isSuperUser = currentUserRole === UserRole.SUPER_USER;
  const [showSiiDirecto, setShowSiiDirecto] = useState(false);
  // Agrega una línea al comprobante (mismo efecto que el botón) y deja el cursor en la cuenta de la línea nueva
  const agregarLineaComprobante = () => {
    const boton = document.querySelector('[data-agregar-linea="true"]') as HTMLButtonElement | null;
    if (!boton) return;
    const n = document.querySelectorAll('[data-linea-cuenta]').length;
    boton.click();
    setTimeout(() => (document.querySelector(`[data-linea-cuenta="${n}"]`) as HTMLElement | null)?.focus(), 60);
  };
  const [showDteEmitidos, setShowDteEmitidos] = useState<false | 'EMITIDO' | 'RECIBIDO'>(false);
  const [showAcuse, setShowAcuse] = useState(false);
  const isAnalyst = currentUserRole === UserRole.ANALYST;
  const isReadOnly = currentUserRole === UserRole.OBSERVER;
  const [claseCompensar, setClaseCompensar] = useState<ClaseAuxiliar | ''>('');
  const { currentFormat, formatInfo, isAgentic, isPymeFormat, isStudyFormat } = useSystemFormat();

  const { withProcess } = useProcess();
  type RibbonGroup = 'FINANZAS' | 'OPERACIONES' | 'TESORERIA' | 'PERSONAL' | 'IMPORTACIONES' | 'IMPUESTOS' | 'INDICADORES' | 'CONFIGURACIONES' | 'FAVORITOS';
  const [activeRibbonGroup, setActiveRibbonGroup] = useState<RibbonGroup>('FINANZAS');
  const [studyModulesCompany, setStudyModulesCompany] = useState<Record<string, boolean | undefined>>({});
  const [studyGestRtaLicencia, setStudyGestRtaLicencia] = useState<LicenciaGestRta | null>(null);
  const comprasActivo = !!company.comprasHabilitado && studyModulesCompany.compras === true;
  const gestRtaActivoEmpresa = gestRtaActivo({ modules: studyModulesCompany, gestRtaLicencia: studyGestRtaLicencia }, company as any);
  const ventasActivo = !!company.ventasHabilitado && studyModulesCompany.ventas === true;
  const [usuarioAgenteHabilitado, setUsuarioAgenteHabilitado] = useState(false);
  const agenteActivo = puedeUsarAgente({ email: currentUserEmail, role: currentUserRole as string, estudioContrataAgente: studyModulesCompany.agente === true, usuarioHabilitado: usuarioAgenteHabilitado });
  // Fuera de la fase piloto: ver si el administrador del estudio le asignó el agente a este usuario.
  useEffect(() => {
    if (AGENTE_FASE_PILOTO || !currentUserEmail) return;
    (async () => {
      try {
        const q = await getDocs(query(collection(db, 'studies', studyId, 'users'), where('email', '==', currentUserEmail)));
        setUsuarioAgenteHabilitado(q.docs.some(d => (d.data() as any).agenteHabilitado === true));
      } catch { setUsuarioAgenteHabilitado(false); }
    })();
  }, [studyId, currentUserEmail]);
  const [showNormalizarRefs, setShowNormalizarRefs] = useState(false);
  // El sistema pregunta qué cuenta usar cuando no la sabe, y aprende la respuesta (Parámetros RCV)
  const [preguntaCuenta, setPreguntaCuenta] = useState<{ p: PreguntaCuenta; reintentarDocId?: string } | null>(null);
  const [respuestaCuentaId, setRespuestaCuentaId] = useState('');
  const [verTodasCuentas, setVerTodasCuentas] = useState(false);
  const reintentoPendiente = useRef<string | null>(null);
  const [activeTab, setActiveTab] = useState<'gestRta' | 'rentaAnual' | 'registrosRes19' | 'informeCentroCosto' | 'agente' | 'ventas' | 'compras' | 'accounts' | 'auxiliaries' | 'periods' | 'rcv' | 'exchange' | 'rcvParams' | 'centralizaciones' | 'f29Codes' | 'vouchers' | 'libroDiario' | 'libroMayor' | 'balance8' | 'balanceIFRS' | 'analisisAuxiliares' | 'analisisCuentas' | 'planillaConsultas' | 'analyticsHud' | 'reportesAnaliticos' | 'estadoResultados' | 'indicadoresFinancieros' | 'auditorEstadosFinancieros' | 'smartNotebooks' | 'flujoDeCaja' | 'agingDeudas' | 'nominasPago' | 'cobranza' | 'conciliacionBancaria' | 'libroBancoColaborativo' | 'cargaMasiva' | 'formulario29' | 'plantillasCarga' | 'importacionInteligente' | 'cierreAnio' | 'informeMensual' | 'rendicionGastos' | 'emisionDte' | 'tablasAnalisis' | 'controlFolios' | 'productsServices' | 'operativaComercial' | 'stockKardex' | 'warehouses' | 'employees' | 'liquidaciones' | 'cuentaPersonal' | 'alertas' | 'rentabilidadProyectos' | 'pagoRemuneraciones' | 'presupuesto' | 'vitrinaInformes' | 'equipoAgentes' | 'consolidacion' | 'activoFijo' | 'ddjj' | 'agenticStudy2040' | 'agenticPyme2040' | 'home' | 'buscadorComprobantes'>('home');
  const [auxSubTab, setAuxSubTab] = useState<'deudores' | 'acreedores'>('deudores');
  const [employeeSubTab, setEmployeeSubTab] = useState<'employees' | 'contracts' | 'attendance' | 'advances' | 'severance' | 'certificates'>('employees');
  const [payrollTab, setPayrollTab] = useState<'NOMINA' | 'LIQUIDACION_INDIVIDUAL' | 'LRD_DT' | 'PREVIRED' | 'PARAMETROS' | 'CONCEPTOS' | 'RELIQUIDACIONES'>('NOMINA');

  // Command Palette Cmd+K and Global Shortcuts Modal
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [showKeyboardShortcutsModal, setShowKeyboardShortcutsModal] = useState<boolean>(false);
  const [showFiniquitoModal, setShowFiniquitoModal] = useState<boolean>(false);
  const [showDemoManagerModal, setShowDemoManagerModal] = useState<boolean>(false);
  const [showSiiCertModal, setShowSiiCertModal] = useState<boolean>(false);
  const [siiCertModalType, setSiiCertModalType] = useState<'CERT_6_SUELDOS' | 'CERT_2_HONORARIOS'>('CERT_6_SUELDOS');
  const isDemoCompany = isDemoFerreteriaCompany(company);

  const [pinnedQuickAccessIds, setPinnedQuickAccessIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('gestok_quick_access_pinned');
      if (saved) {
        const parsed = JSON.parse(saved);
        const list = Array.from(new Set(parsed)) as string[];
        if (!list.includes('estadoResultados')) list.push('estadoResultados');
        if (!list.includes('balanceIFRS')) list.push('balanceIFRS');
        return list;
      }
    } catch {}
    // Default complete list with Estado de Resultados and core modules
    return [
      'vouchers', 'libroDiario', 'libroMayor', 'balance8', 'balanceIFRS', 
      'estadoResultados', 'analisisAuxiliares', 'analisisCuentas', 'planillaConsultas',
      'conciliacionBancaria', 'rcv', 'formulario29', 'liquidaciones', 
      'operativaComercial', 'calculator'
    ];
  });

  const [showQuickAccessConfig, setShowQuickAccessConfig] = useState<boolean>(false);

  // --- COCKPIT WORKSPACE & MODULAR DOCK STATE ---
  const [dockPosition, setDockPosition] = useState<DockPosition>(() => {
    try {
      const saved = localStorage.getItem('gestok_dock_position') as DockPosition;
      if (saved && ['left', 'right', 'bottom', 'hidden'].includes(saved)) return saved;
    } catch {}
    return 'left';
  });

  const handleSetDockPosition = (pos: DockPosition) => {
    setDockPosition(pos);
    try {
      localStorage.setItem('gestok_dock_position', pos);
    } catch {}
  };

  const [isZenMode, setIsZenMode] = useState<boolean>(false);
  const [showCalculator, setShowCalculator] = useState<boolean>(false);

  const [openTabs, setOpenTabs] = useState<WorkspaceTab[]>(() => {
    return [
      {
        id: 'tab_home',
        moduleId: 'home',
        title: 'Inicio',
        category: 'FINANZAS',
        colorScheme: 'indigo',
        closable: false
      }
    ];
  });
  const [activeTabId, setActiveTabId] = useState<string>('tab_home');

  const handleOpenModuleInTab = (moduleId: string) => {
    if (AGENTES_CONGELADOS && MODULOS_AGENTE.has(moduleId)) { alert(MENSAJE_AGENTES_CONGELADOS); return; }
    if (moduleId === 'calculator') {
      setShowCalculator(prev => !prev);
      return;
    }
    const modItem = COCKPIT_MODULE_CATALOG.find(m => m.id === moduleId);
    if (modItem?.category) {
      setActiveRibbonGroup(modItem.category);
    }
    setOpenTabs(prev => {
      const existingTab = prev.find(t => t.moduleId === moduleId);
      if (existingTab) {
        setActiveTabId(existingTab.id);
        setActiveTab(existingTab.moduleId as any);
        return prev;
      }
      const newTab: WorkspaceTab = {
        id: `tab_${moduleId}_${Date.now()}`,
        moduleId: moduleId,
        title: modItem?.shortLabel || modItem?.label || moduleId,
        category: modItem?.category || 'FINANZAS',
        colorScheme: modItem?.colorScheme || 'indigo',
        closable: true
      };
      setActiveTabId(newTab.id);
      setActiveTab(moduleId as any);
      return [...prev, newTab];
    });
  };

  const handleSelectTab = (tabId: string) => {
    const found = openTabs.find(t => t.id === tabId);
    if (found) {
      setActiveTabId(found.id);
      setActiveTab(found.moduleId as any);
      const modItem = COCKPIT_MODULE_CATALOG.find(m => m.id === found.moduleId);
      if (modItem?.category) {
        setActiveRibbonGroup(modItem.category);
      }
    }
  };

  // Período propio de cada pestaña: se recuerda al cambiar de pestaña y se olvida al cerrarla
  const [periodosPorPestana, setPeriodosPorPestana] = useState<Record<string, string>>({});

  const handleCloseTab = (tabId: string) => {
    const cerrada = openTabs.find(t => t.id === tabId);
    if (cerrada) setPeriodosPorPestana(prev => { const { [cerrada.moduleId]: _omit, ...resto } = prev; return resto; });
    setOpenTabs(prev => {
      if (prev.length <= 1) return prev;
      const filtered = prev.filter(t => t.id !== tabId);
      if (activeTabId === tabId) {
        const last = filtered[filtered.length - 1];
        setActiveTabId(last.id);
        setActiveTab(last.moduleId as any);
      }
      return filtered;
    });
  };

  // Pestañas "vivas" (como las hojas de Excel): un módulo abierto en una pestaña se mantiene montado mientras la pestaña
  // exista, así conserva su período, filtros y lo que se estaba trabajando al ir y volver. Se descarta al cerrar la pestaña.
  const pestanaViva = (moduleId: string) => !(AGENTES_CONGELADOS && MODULOS_AGENTE.has(moduleId)) && (activeTab === moduleId || openTabs.some(t => t.moduleId === moduleId));

  // Keep openTabs in sync if activeTab is changed from child component handlers
  useEffect(() => {
    const currentTab = openTabs.find(t => t.id === activeTabId);
    if (!currentTab || currentTab.moduleId !== activeTab) {
      handleOpenModuleInTab(activeTab);
    }
  }, [activeTab]);

  const togglePinQuickAccess = (id: string) => {
    setPinnedQuickAccessIds(prev => {
      const exists = prev.includes(id);
      const updated = exists ? prev.filter(item => item !== id) : [...prev, id];
      try {
        localStorage.setItem('gestok_quick_access_pinned', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const [showExchangeBar, setShowExchangeBar] = useState<boolean>(true);
  const [rcvFilterType, setRcvFilterType] = useState<'Todos' | 'Compra' | 'Venta' | 'Honorarios'>('Compra');
  // Filtros de la grilla del RCV
  const [rcvBuscar, setRcvBuscar] = useState('');
  // Grilla del RCV: ver el año completo del período elegido y ordenar por columna (por defecto, mes y fecha)
  const [rcvVerAnio, setRcvVerAnio] = useState(false);
  const [resumenRutOpen, setResumenRutOpen] = useState(false);
  // Desde la grilla del RCV: abrir la ficha del auxiliar (o crearla) y marcar los RUT nuevos sin configurar
  const [auxModalRcvOpen, setAuxModalRcvOpen] = useState(false);
  const [auxNuevoDesdeRcv, setAuxNuevoDesdeRcv] = useState<{ rut: string; name?: string; role?: string } | null>(null);
  const [rcvSoloNuevos, setRcvSoloNuevos] = useState(false);
  const [rcvOrden, setRcvOrden] = useState<{ campo: 'periodo' | 'fecha' | 'rut' | 'nombre' | 'folio' | 'neto' | 'iva' | 'total'; dir: 1 | -1 }>({ campo: 'periodo', dir: 1 });
  const [rcvFiltroEstado, setRcvFiltroEstado] = useState<'TODOS' | 'PENDIENTE' | 'CONTABILIZADO'>('TODOS');
  const [rcvFiltroTipoDoc, setRcvFiltroTipoDoc] = useState('TODOS');
  const [rcvFiltroXml, setRcvFiltroXml] = useState<'TODOS' | 'CON' | 'SIN'>('TODOS');
  // Índice liviano de los XML guardados (id = cuerpo RUT emisor _ tipo _ folio): el botón "Ver" aparece solo si hay XML
  const [xmlIds, setXmlIds] = useState<Set<string> | null>(null);
  const [showHistoricalRatesModal, setShowHistoricalRatesModal] = useState<boolean>(false);
  const [historicalRatesFilterYear, setHistoricalRatesFilterYear] = useState<string>('Todos');
  const [historicalRatesSearch, setHistoricalRatesSearch] = useState<string>('');
  const [showExcelImportModal, setShowExcelImportModal] = useState<boolean>(false);
  const [showForeignCurrencyCorrectorModal, setShowForeignCurrencyCorrectorModal] = useState<boolean>(false);
  const [isRescatandoRcvApi, setIsRescatandoRcvApi] = useState<boolean>(false);
  const [showManualUpload, setShowManualUpload] = useState<boolean>(false);
  // La configuración de proveedores de API por empresa se retiró: el SII se consulta sólo por el conector de la base común
  // y la clave de SimpleAPI (respaldo) es una sola, cifrada en el servidor (Súper admin).

  // Notification for pending modules
  const handlePendingClick = (moduleName: string) => {
    alert(`El módulo "${moduleName}" está programado para las siguientes etapas y actualmente se encuentra (Pendiente).`);
  };

  // Data states
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [auxiliaries, setAuxiliaries] = useState<Auxiliary[]>([]);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRate[]>([]);
  const [fiscalYears, setFiscalYears] = useState<FiscalPeriodYear[]>([]);
  const [rcvDocuments, setRcvDocuments] = useState<RCVDocument[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [bankReconciliations, setBankReconciliations] = useState<BankReconciliation[]>([]);
  const [rcvParams, setRcvParams] = useState<MasterAccountingParameters | null>(null);

  // Detect vouchers with foreign currency accounts loaded as pesos without exchange rate
  const foreignDiscrepanciesCount = useMemo(() => {
    if (!accounts || accounts.length === 0 || !vouchers || vouchers.length === 0) return 0;
    const foreignAccounts = accounts.filter(a => 
      a.moneda === 'USD' || a.moneda === 'Dolar' || a.moneda === 'DOLAR' || a.moneda === 'UF' || a.requiereDifCambio
    );
    if (foreignAccounts.length === 0) return 0;
    const foreignCodes = new Set(foreignAccounts.map(a => a.code?.trim()).filter(Boolean));
    const foreignIds = new Set(foreignAccounts.map(a => a.id).filter(Boolean));

    return vouchers.filter(v => 
      (v.lines || []).some(l => 
        ((l.accountCode && foreignCodes.has(l.accountCode.trim())) || (l.accountId && foreignIds.has(l.accountId))) && 
        (!l.tipoCambio || l.tipoCambio <= 1) && 
        ((l.debit || 0) + (l.credit || 0) > 0)
      )
    ).length;
  }, [accounts, vouchers]);

  // Master analysis tables data states
  const [costCenters, setCostCenters] = useState<CostCenterMaster[]>([]);
  const [expenseItems, setExpenseItems] = useState<ExpenseItemMaster[]>([]);
  const [nonSiiDocTypes, setNonSiiDocTypes] = useState<NonSiiDocTypeMaster[]>([]);
  const [projects, setProjects] = useState<ProjectMaster[]>([]);
  const [products, setProducts] = useState<ProductService[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [commercialDocuments, setCommercialDocuments] = useState<CommercialDocument[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payrollSlips, setPayrollSlips] = useState<PayrollSlip[]>([]);
  // Base común · Alertas de la empresa (lo pendiente, desde sus propios datos)
  const alertasEmpresa = useMemo(() => {
    try {
      const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      return calcularAlertas({ hoy, vouchers, rcv: rcvDocuments, slips: payrollSlips, auxiliares: auxiliaries, empleados: employees, companyRut: company.rut, cuentaPersonalId: (rcvParams as any)?.anticiposPersonalAccountId, productos: products });
    } catch { return []; }
  }, [vouchers, rcvDocuments, payrollSlips, auxiliaries, employees, company.rut, rcvParams, products]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([]);
  const [customAnalysisItems, setCustomAnalysisItems] = useState<CustomAnalysisTableItem[]>([]);

  const [distributingLineIdx, setDistributingLineIdx] = useState<number | null>(null);

  const [companyF29Codes, setCompanyF29Codes] = useState<{ [key: string]: boolean }>({
    debito: true,
    credito: true,
    remanente504: true,
    posterga756: true,
    honorarios151: true,
    impuestoUnico48: true,
    retencionTerceros: true,
    ppm062: true,
    otrosImpuestos: true,
    ...(company.f29CodeSettings || {})
  });

  useEffect(() => {
    if (company.f29CodeSettings) {
      setCompanyF29Codes(prev => ({
        ...prev,
        ...company.f29CodeSettings
      }));
    }
  }, [company.f29CodeSettings]);

  const handleSaveF29CodeSettings = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede modificar configuraciones contables ni tributarias.');
      return;
    }
    try {
      await updateDoc(companyRef, {
        f29CodeSettings: companyF29Codes
      });
      alert('Configuración de Códigos F.29 guardada exitosamente para ' + company.name);
      await fetchData();
    } catch (err) {
      console.error('Error al guardar configuración de códigos F29:', err);
      alert('Error al guardar la configuración en la base de datos.');
    }
  };

    const handleSaveEmployee = async (emp: Employee) => {
    try {
      const empId = emp.id || `emp_${Date.now()}`;
      await setDoc(doc(companyRef, 'employees', empId), {
        ...emp,
        id: empId,
        companyId: company.id,
        createdAt: emp.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
      // Maestro de RUT: el trabajador queda también en el registro único de RUT (rol Personal); no bloquea si falla
      if (String(emp.rut || '').replace(/[^0-9kK]/g, '').length >= 7) {
        asegurarEnMaestro({ studyId, companyId: company.id }, { rut: emp.rut, name: emp.name, role: 'Personal', estado: 'Activo' })
          .catch(err => console.warn('No se pudo registrar el trabajador en el maestro de RUT:', err));
      }
      await fetchData();
    } catch (e: any) {
      console.error("Error saving employee:", e);
      alert("Error al guardar empleado: " + e.message);
    }
  };

  const handleDeleteEmployee = async (employeeId: string) => {
    try {
      await deleteDoc(doc(companyRef, 'employees', employeeId));
      await fetchData();
    } catch (e: any) {
      console.error("Error deleting employee:", e);
      alert("Error al eliminar empleado: " + e.message);
    }
  };

  const cleanUndefinedFields = <T,>(obj: T): T => {
    if (obj === null || obj === undefined) return obj as any;
    if (Array.isArray(obj)) {
      return obj.map(cleanUndefinedFields) as any;
    }
    if (typeof obj === 'object') {
      const cleaned: any = {};
      for (const key of Object.keys(obj)) {
        const val = (obj as any)[key];
        if (val !== undefined) {
          cleaned[key] = cleanUndefinedFields(val);
        }
      }
      return cleaned;
    }
    return obj;
  };

  const handleSavePayrollSlips = async (slips: PayrollSlip[]) => {
    try {
      for (const slip of slips) {
        const slipId = slip.id || `slip_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        const cleanedData = cleanUndefinedFields({
          ...slip,
          id: slipId,
          companyId: company.id,
          createdAt: slip.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
        await setDoc(doc(companyRef, 'payrollSlips', slipId), cleanedData, { merge: true });
      }
      await fetchData();
    } catch (e: any) {
      console.error("Error saving payroll slips:", e);
      alert("Error al guardar liquidaciones: " + e.message);
    }
  };

  const handleResetPayrollSlips = async (periodToReset?: string) => {
    try {
      const slipsSnap = await getDocs(collection(companyRef, 'payrollSlips'));
      for (const slipDoc of slipsSnap.docs) {
        const data = slipDoc.data();
        if (!periodToReset || data.period === periodToReset) {
          await deleteDoc(doc(companyRef, 'payrollSlips', slipDoc.id));
        }
      }
      await fetchData();
    } catch (e: any) {
      console.error("Error resetting payroll slips:", e);
      alert("Error al eliminar datos de remuneraciones: " + e.message);
    }
  };

  const handleCentralizePayrollVoucher = async (voucherPayload: Omit<Voucher, 'id' | 'createdAt'>, anularIds: string[] = []) => {
    try {
      // Finanzas valida, numera y graba; anula el comprobante anterior en la misma operación
      const { voucherNumber: _sinNumero, ...resto } = voucherPayload as any;
      const r = await registrarAsiento({ studyId, companyId: company.id, maxNumeroLocal: vouchers.reduce((m, v) => Math.max(m, v.voucherNumber || 0), 0) }, {
        comprobante: { ...resto, lines: sanitizeVoucherLines(voucherPayload.lines || [], accounts), status: 'Valido', origin: 'REMUNERACIONES' },
        reemplaza: anularIds.length ? { ids: anularIds, motivo: `Remuneraciones ${voucherPayload.period} re-centralizadas.` } : undefined,
      });
      await fetchData();
      return r.id;
    } catch (e: any) {
      console.error("Error centralizing payroll voucher:", e);
      alert("Error al generar comprobante de remuneraciones: " + e.message);
      throw e;
    }
  };

  const handleSaveCommercialDocument = async (
    docData: CommercialDocument,
    movements: InventoryMovement[],
    vouchersToCreate: Voucher[]
  ) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede registrar operaciones comerciales ni generar comprobantes.');
      return;
    }

    try {
      // 1. Comprobantes primero y en UNA operación: Finanzas valida todos; si uno no cumple, no se graba nada
      const pedidos = vouchersToCreate.map(v => {
        const { id: _sinId, voucherNumber: _sinNumero, ...resto } = v as any;
        return { comprobante: { ...resto, lines: sanitizeVoucherLines(v.lines || [], accounts), creationMode: 'AUTOMATICO' as const, createdAt: new Date().toISOString() } };
      });
      const registrados = await registrarAsientos({ studyId, companyId: company.id, maxNumeroLocal: vouchers.reduce((m, x) => Math.max(m, x.voucherNumber || 0), 0) }, pedidos);
      const idReal = new Map<string, string>();
      vouchersToCreate.forEach((v, i) => idReal.set(v.id, registrados[i].id));

      // 2. Documento comercial, enlazado a los comprobantes reales
      const docPayload: any = {
        ...docData,
        createdAt: docData.createdAt || new Date().toISOString()
      };
      if (docPayload.voucherIdVentaCompra) docPayload.voucherIdVentaCompra = idReal.get(docPayload.voucherIdVentaCompra) || docPayload.voucherIdVentaCompra;
      if (docPayload.voucherIdCostoVentas) docPayload.voucherIdCostoVentas = idReal.get(docPayload.voucherIdCostoVentas) || docPayload.voucherIdCostoVentas;
      const savedDocRef = await addDoc(collection(companyRef, 'commercialDocuments'), docPayload);

      // 3. Movimientos de inventario; stock por bodega y costo promedio ponderado (PMP) en el producto
      const voucherStock = docPayload.voucherIdCostoVentas || docPayload.voucherIdVentaCompra;
      for (const mov of movements) {
        const movPayload = {
          ...mov,
          documentId: savedDocRef.id,
          ...(voucherStock ? { voucherId: voucherStock } : {}),
          createdAt: mov.createdAt || new Date().toISOString()
        };
        await addDoc(collection(companyRef, 'inventoryMovements'), movPayload);

        if (mov.productId) {
          const productRef = doc(companyRef, 'products', mov.productId);
          const productSnap = await getDoc(productRef);
          if (productSnap.exists()) {
            const currentData = productSnap.data() as ProductService;
            const currentStocksByWh = { ...(currentData.stocksByWarehouse || {}) };
            const whKey = mov.warehouseId || currentData.defaultWarehouseId || 'wh-central';
            const oldWhStock = currentStocksByWh[whKey] ?? currentData.currentStock ?? 0;
            const newWhStock = mov.type === 'IN' ? (oldWhStock + mov.quantity) : (oldWhStock - mov.quantity);
            currentStocksByWh[whKey] = newWhStock;
            const stockAntes = Number(currentData.currentStock) || 0;
            const pmp = mov.type === 'IN' && mov.unitCost > 0
              ? nuevoPmp(stockAntes, Number(currentData.purchaseCost) || 0, mov.quantity, mov.unitCost)
              : (Number(currentData.purchaseCost) || 0);

            await setDoc(productRef, {
              currentStock: mov.type === 'IN' ? stockAntes + mov.quantity : stockAntes - mov.quantity,
              stocksByWarehouse: currentStocksByWh,
              purchaseCost: pmp,
              updatedAt: new Date().toISOString()
            }, { merge: true });
          }
        }
      }

      for (const r of registrados) {
        logAuditEvent({
          userId: auth.currentUser?.uid || 'anon',
          userEmail: auth.currentUser?.email || '',
          studyId,
          companyId: company.id,
          action: 'CREAR',
          module: 'COMPROBANTES',
          details: `Comprobante comercial #${r.voucherNumber} generado automáticamente (${docData.documentType} #${docData.folio})`
        });
      }

      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'CONTABILIZAR',
        module: 'COMPROBANTES',
        details: `Documento Operativo ${docData.documentType} #${docData.folio} registrado. Total: $${docData.totalAmount}`
      });

      await fetchData();
    } catch (err: any) {
      console.error('Error al guardar documento comercial:', err);
      throw err;
    }
  };

  // HANDLERS PARA MAESTRO DE BODEGAS (ERP FASE 1)
  const handleSaveWarehouse = async (whData: Partial<Warehouse>) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: No tienes permisos para gestionar bodegas.');
      return;
    }
    try {
      const whId = whData.id || `wh-${Date.now()}`;
      const payload: Warehouse = {
        ...whData,
        id: whId,
        companyId: company.id,
        code: whData.code || 'BOD-01',
        name: whData.name || 'Bodega',
        estado: whData.estado || 'Activo',
        createdAt: whData.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      } as Warehouse;

      if (payload.isDefault) {
        for (const existingWh of warehouses) {
          if (existingWh.id !== whId && existingWh.isDefault) {
            await updateDoc(doc(companyRef, 'warehouses', existingWh.id), { isDefault: false });
          }
        }
      }

      await setDoc(doc(companyRef, 'warehouses', whId), payload);
      setWarehouses(prev => {
        const exists = prev.some(w => w.id === whId);
        if (exists) {
          return prev.map(w => w.id === whId ? payload : (payload.isDefault ? { ...w, isDefault: false } : w));
        } else {
          return [payload, ...(payload.isDefault ? prev.map(w => ({ ...w, isDefault: false })) : prev)];
        }
      });

      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'CREAR',
        module: 'INVENTARIOS',
        details: `Bodega ${payload.code} - ${payload.name} guardada exitosamente.`
      });
    } catch (err: any) {
      console.error('Error al guardar bodega:', err);
      alert(`Error al guardar bodega: ${err.message || err}`);
    }
  };

  const handleDeleteWarehouse = async (whId: string) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: No tienes permisos para eliminar bodegas.');
      return;
    }
    try {
      await deleteDoc(doc(companyRef, 'warehouses', whId));
      setWarehouses(prev => prev.filter(w => w.id !== whId));
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'ELIMINAR',
        module: 'INVENTARIOS',
        details: `Bodega ID ${whId} eliminada.`
      });
    } catch (err: any) {
      console.error('Error al eliminar bodega:', err);
      alert(`Error al eliminar bodega: ${err.message || err}`);
    }
  };

  const handleSetDefaultWarehouse = async (whId: string) => {
    if (isReadOnly) return;
    try {
      for (const w of warehouses) {
        await updateDoc(doc(companyRef, 'warehouses', w.id), { isDefault: w.id === whId });
      }
      setWarehouses(prev => prev.map(w => ({ ...w, isDefault: w.id === whId })));
    } catch (err: any) {
      console.error('Error al definir bodega principal:', err);
    }
  };

  // HANDLERS PARA CATÁLOGO DE PRODUCTOS & SERVICIOS
  const handleSaveProduct = async (product: ProductService) => {
    if (isReadOnly) return;
    try {
      await setDoc(doc(companyRef, 'products', product.id), product);
      setProducts(prev => {
        const idx = prev.findIndex(p => p.id === product.id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = product;
          return updated;
        }
        return [product, ...prev];
      });
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'CREAR',
        module: 'INVENTARIOS',
        details: `Producto/Servicio ${product.code} - ${product.name} guardado.`
      });
    } catch (err: any) {
      console.error('Error al guardar producto:', err);
      throw err;
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    if (isReadOnly) return;
    try {
      await deleteDoc(doc(companyRef, 'products', productId));
      setProducts(prev => prev.filter(p => p.id !== productId));
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'ELIMINAR',
        module: 'INVENTARIOS',
        details: `Producto ID ${productId} eliminado.`
      });
    } catch (err: any) {
      console.error('Error al eliminar producto:', err);
      throw err;
    }
  };

  // HANDLER PARA MOVIMIENTOS MANUALES Y TRASPASOS DE KARDEX
  const handleSaveInventoryMovement = async (
    mov: Partial<InventoryMovement>,
    targetMov?: Partial<InventoryMovement>,
    autoVoucher?: Partial<Voucher>
  ) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: No tienes permisos para registrar movimientos de inventario.');
      return;
    }

    try {
      const movId = `mov-${Date.now()}`;
      const mainMov: InventoryMovement = {
        ...mov,
        id: movId,
        companyId: company.id,
        createdAt: new Date().toISOString()
      } as InventoryMovement;

      await addDoc(collection(companyRef, 'inventoryMovements'), mainMov);

      if (targetMov) {
        const targetId = `mov-${Date.now()}-target`;
        const tMov: InventoryMovement = {
          ...targetMov,
          id: targetId,
          companyId: company.id,
          createdAt: new Date().toISOString()
        } as InventoryMovement;
        await addDoc(collection(companyRef, 'inventoryMovements'), tMov);
      }

      // Actualizar stock del producto
      const prod = products.find(p => p.id === mov.productId);
      if (prod) {
        const currentStocksByWh = { ...(prod.stocksByWarehouse || {}) };
        
        if (mov.movementReason === 'TRASPASO_BODEGA' && targetMov) {
          // Disminuir de bodega origen y aumentar en bodega destino
          if (mov.warehouseId) {
            const oldSourceStock = currentStocksByWh[mov.warehouseId] ?? prod.currentStock ?? 0;
            currentStocksByWh[mov.warehouseId] = Math.max(0, oldSourceStock - (mov.quantity || 0));
          }
          if (targetMov.warehouseId) {
            const oldTargetStock = currentStocksByWh[targetMov.warehouseId] ?? 0;
            currentStocksByWh[targetMov.warehouseId] = oldTargetStock + (targetMov.quantity || 0);
          }
        } else if (mov.warehouseId) {
          const oldStock = currentStocksByWh[mov.warehouseId] ?? prod.currentStock ?? 0;
          currentStocksByWh[mov.warehouseId] = mov.type === 'IN' ? (oldStock + (mov.quantity || 0)) : (oldStock - (mov.quantity || 0));
        }

        const updatedProduct: ProductService = {
          ...prod,
          currentStock: mov.movementReason === 'TRASPASO_BODEGA' ? prod.currentStock : (mov.resultingStock ?? prod.currentStock),
          stocksByWarehouse: currentStocksByWh,
          purchaseCost: mov.type === 'IN' && (mov.unitCost || 0) > 0 ? (mov.unitCost as number) : prod.purchaseCost,
          updatedAt: new Date().toISOString()
        };

        await setDoc(doc(companyRef, 'products', prod.id), updatedProduct);
        setProducts(prev => prev.map(p => p.id === prod.id ? updatedProduct : p));
      }

      // Si se solicitó comprobante contable automático por merma, consumo o ajuste
      if (autoVoucher && autoVoucher.lines && autoVoucher.lines.length > 0) {
        const nextVNum = await siguienteNumeroComprobante();
        const vLines = autoVoucher.lines as VoucherLine[];
        const totDeb = vLines.reduce((acc, l) => acc + (Number(l.debit) || 0), 0);
        const totCred = vLines.reduce((acc, l) => acc + (Number(l.credit) || 0), 0);

        const newVoucher: Voucher = {
          id: `vouch-${Date.now()}`,
          companyId: company.id,
          voucherNumber: nextVNum,
          date: autoVoucher.date || mov.date || new Date().toISOString().split('T')[0],
          period: (autoVoucher.date || mov.date || '').slice(0, 7),
          type: autoVoucher.type || 'Traspaso',
          gloss: autoVoucher.gloss || `Ajuste Kardex ${mov.movementReason}: ${mov.productName}`,
          lines: vLines,
          totalDebit: totDeb,
          totalCredit: totCred,
          status: 'Valido',
          origin: 'Kardex',
          creationMode: 'AUTOMATICO',
          createdAt: new Date().toISOString()
        };
        // Finanzas valida y graba
        const { id: _idLocal, ...kardexSinId } = newVoucher;
        const reg = await registrarAsiento({ studyId, companyId: company.id }, { comprobante: { ...kardexSinId, lines: sanitizeVoucherLines(vLines, accounts) } });
        setVouchers(prev => [{ ...newVoucher, id: reg.id }, ...prev]);

        logAuditEvent({
          userId: auth.currentUser?.uid || 'anon',
          userEmail: auth.currentUser?.email || '',
          studyId,
          companyId: company.id,
          action: 'CREAR',
          module: 'COMPROBANTES',
          details: `Comprobante automático de ajuste de inventario #${nextVNum} generado.`
        });
      }

      // Recargar movimientos de inventario
      const invMovSnap = await getDocs(collection(companyRef, 'inventoryMovements'));
      const fetchedInvMov = invMovSnap.docs.map(d => ({ ...d.data(), id: d.id } as InventoryMovement));
      fetchedInvMov.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setInventoryMovements(fetchedInvMov);

      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'CREAR',
        module: 'INVENTARIOS',
        details: `Movimiento de Kardex registrado: ${mov.type} ${mov.quantity} ${prod?.unitOfMeasure || 'UN'} (${mov.movementReason})`
      });
    } catch (err: any) {
      console.error('Error al guardar movimiento de inventario:', err);
      alert(`Error al guardar movimiento de inventario: ${err.message || err}`);
    }
  };



  // UI states for vouchers
  const [selectedVoucher, setSelectedVoucher] = useState<Voucher | null>(null);
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>([]);
  const [voucherFilterType, setVoucherFilterType] = useState<string>('Todos');
  const [voucherSearchQuery, setVoucherSearchQuery] = useState<string>('');
  const [voucherFilterYear, setVoucherFilterYear] = useState<string>('Todos');
  const [voucherFilterMonth, setVoucherFilterMonth] = useState<string>('Todos');

  // Column search filters for vouchers table
  const [colNumSearch, setColNumSearch] = useState<string>('');
  const [colDateSearch, setColDateSearch] = useState<string>('');
  const [colTypeSearch, setColTypeSearch] = useState<string>('Todos');
  const [colStatusSearch, setColStatusSearch] = useState<string>('Todos');
  const [colGlossSearch, setColGlossSearch] = useState<string>('');
  const [colDebitSearch, setColDebitSearch] = useState<string>('');
  const [colCreditSearch, setColCreditSearch] = useState<string>('');

  // Horizontal scroll container ref for ribbon sub-tabs
  const subRibbonScrollRef = useRef<HTMLDivElement>(null);
  const scrollSubRibbon = (direction: 'left' | 'right') => {
    if (subRibbonScrollRef.current) {
      const scrollAmount = direction === 'left' ? -260 : 260;
      subRibbonScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };
  const [voucherForm, setVoucherForm] = useState<{
    id?: string;
    voucherNumber: number;
    date: string;
    period: string;
    type: 'Ingreso' | 'Egreso' | 'Traspaso';
    gloss: string;
    status: 'Valido' | 'Anulado' | 'Descuadrado' | 'Pendiente';
    lines: VoucherLine[];
    createdFromRcvId?: string;
  } | null>(null);
  const [editingAnalysisLineIdx, setEditingAnalysisLineIdx] = useState<number | null>(null);
  const [voucherActionModal, setVoucherActionModal] = useState<{
    type: 'anular' | 'eliminar' | 'reactivar';
    voucher: Voucher;
    reason: string;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState<boolean>(false);

  // Período por defecto: último período abierto (nunca futuro). Se ajusta apenas cargan los períodos de la empresa.
  const [selectedYear, setSelectedYear] = useState<number>(() => parseInt(getCurrentPeriodStr().slice(0, 4), 10));
  const [selectedRcvPeriod, setSelectedRcvPeriod] = useState<string>(() => getCurrentPeriodStr());
  const periodoInicialAplicado = useRef(false);

  // Helper para determinar automáticamente el mes abierto más adecuado para un año fiscal (nunca el mes que estamos viviendo por defecto)
  const getBestActiveMonthForYear = (year: number, currentFyList: FiscalPeriodYear[]): string => {
    const fy = currentFyList.find(f => f.id === String(year));

    if (fy && fy.months) {
      // 1. Buscar el mes abierto más reciente del año
      const openMonths = Object.entries(fy.months)
        .filter(([m, status]) => status === 'Abierto' && parseInt(m, 10) >= 1 && parseInt(m, 10) <= 12)
        .map(([m]) => parseInt(m, 10))
        .sort((a, b) => b - a);

      if (openMonths.length > 0) {
        return `${year}-${String(openMonths[0]).padStart(2, '0')}`;
      }
      // 2. Si no hay meses abiertos, retornar el último mes del año
      return `${year}-12`;
    }

    return `${year}-01`;
  };

  const [selectedRcvIds, setSelectedRcvIds] = useState<string[]>([]);
  const [rcvImportSummary, setRcvImportSummary] = useState<{ loaded: number; duplicates: number; newAuxiliaries: number } | null>(null);

  // Editing states
  const [editingAccount, setEditingAccount] = useState<ChartOfAccount | null>(null);
  const [editingAuxiliary, setEditingAuxiliary] = useState<Auxiliary | null>(null);
  const [isAuxiliaryModalOpen, setIsAuxiliaryModalOpen] = useState<boolean>(false);
  const [editingRcvDoc, setEditingRcvDoc] = useState<RCVDocument | null>(null);
  const [accountSearchQuery, setAccountSearchQuery] = useState<string>('');

  // Custom attribute builder for dynamic accounts
  const [customAttrKey, setCustomAttrKey] = useState('');
  const [customAttrVal, setCustomAttrVal] = useState('');
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [tempCustomAttrs, setTempCustomAttrs] = useState<{ [key: string]: any }>({});

  const companyRef = doc(db, 'studies', studyId, 'companies', company.id);

  // Helper to extract clean alphanumeric RUT for exact match (e.g. 774166998)
  const cleanRutForMatch = (raw: string | undefined): string => {
    return (raw || '').replace(/[^0-9kK]/g, '').toUpperCase();
  };

  // Helper to normalize TipoDoc code (e.g., '33 (Factura Electrónica)' -> '33', 'BHE' -> 'BHE')
  // Misma regla que "Depurar Duplicados" (BH del SII = BHE del archivo)
  const normalizeTipoDocCode = (tipo: string | number | undefined): string => tipoDocNormalizado(tipo);

  // Helper to normalize Folio (e.g., 'Folio #11617' -> '11617', ' 11617 ' -> '11617')
  const cleanFolioNumber = (folio: string | number | undefined): string => {
    const s = String(folio || '').trim();
    if (s.includes('RESUMEN')) return s;
    const digits = s.replace(/[^0-9]/g, '');
    return digits || s;
  };

  // Motor integral de deduplicación de RCV (Compras, Ventas y Honorarios)
  // Identifica y purga registros duplicados de Firestore, conservando el documento válido o contabilizado
  const filterAndPurgeDuplicateRcvDocs = (docs: RCVDocument[]): RCVDocument[] => {
    const obsoleteIds = new Set<string>();
    const boletasByPeriod: Record<string, RCVDocument[]> = {};
    const dtesByKey: Record<string, RCVDocument[]> = {};

    for (const docItem of docs) {
      const isVenta = docItem.tipoRegistro === 'Venta' || !docItem.tipoRegistro;
      const tDoc = String(docItem.tipoDoc || (docItem as any).tipoDocumento || '');
      const fol = String(docItem.folio || '');
      const nom = String(docItem.nombreTipoDoc || '').toLowerCase();
      const isBoletaResumen = isVenta && (tDoc === '39' || tDoc === '41' || fol.includes('RESUMEN') || docItem.isBoletaResumen || nom.includes('boleta'));

      if (isBoletaResumen) {
        const p = docItem.period || (docItem.fechaEmision ? docItem.fechaEmision.slice(0, 7) : 'SIN_PERIODO');
        if (!boletasByPeriod[p]) boletasByPeriod[p] = [];
        boletasByPeriod[p].push(docItem);
      } else {
        // Sin el período: la misma factura cargada en dos meses es un duplicado (manda el RCV)
        const key = claveDte(docItem as any);
        if (!dtesByKey[key]) dtesByKey[key] = [];
        dtesByKey[key].push(docItem);
      }
    }

    // 1. Deduplicación de Boletas de Venta acumuladas (dejar solo el último resumen oficial por período)
    for (const [_, boletas] of Object.entries(boletasByPeriod)) {
      if (boletas.length > 1) {
        const sorted = [...boletas].sort((a, b) => {
          const diff = (b.montoTotal || 0) - (a.montoTotal || 0);
          if (diff !== 0) return diff;
          const dB = (b.createdAt || b.fechaEmision || '');
          const dA = (a.createdAt || a.fechaEmision || '');
          return dB.localeCompare(dA);
        });
        const keepDoc = sorted[0];
        const toDelete = sorted.slice(1);
        toDelete.forEach(d => obsoleteIds.add(d.id));

        // Solo se ocultan en pantalla; ya no se borran ni modifican en la base de datos sin que el usuario lo pida (Depurar duplicados).
      }
    }

    // 2. Deduplicación de todos los demás DTEs: se muestra el contabilizado o, si no, el del RCV del SII
    for (const [_, group] of Object.entries(dtesByKey)) {
      if (group.length > 1) ordenarParaConservar(group).slice(1).forEach(d => obsoleteIds.add(d.id));
    }

    return docs.filter(d => !obsoleteIds.has(d.id));
  };

  const fetchData = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const accSnap = await getDocs(collection(companyRef, 'chartOfAccounts'));
      const fetchedAccounts = accSnap.docs.map(d => ({ ...d.data(), id: d.id } as ChartOfAccount));
      fetchedAccounts.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      setAccounts(fetchedAccounts);

      const auxSnap = await getDocs(collection(companyRef, 'auxiliaries'));
      const rawAuxs = auxSnap.docs.map(d => ({ ...d.data(), id: d.id } as Auxiliary));

      // Auto-curación, normalización de esquema y Unificación de Auxiliares por RUT Único
      const rutMap = new Map<string, Auxiliary[]>();
      const nonRutAuxs: Auxiliary[] = [];

      rawAuxs.forEach(aux => {
        const cleanKey = (aux.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
        if (!cleanKey) {
          nonRutAuxs.push(aux);
          return;
        }
        if (!rutMap.has(cleanKey)) rutMap.set(cleanKey, []);
        rutMap.get(cleanKey)!.push(aux);
      });

      const cleanAuxiliaries: Auxiliary[] = [...nonRutAuxs];
      const clonesToDeleteIds: string[] = [];
      const primaryUpdates: { id: string; data: any }[] = [];

      rutMap.forEach((list) => {
        if (list.length === 1) {
          const item = list[0];
          // Verificar si le faltan campos estándar para normalizar el documento en Firestore
          const isMissingStandardFields = 
            item.email === undefined ||
            item.phone === undefined ||
            item.banco === undefined ||
            item.tipoCuenta === undefined ||
            item.numeroCuenta === undefined ||
            item.defaultDebtorAccountId === undefined ||
            item.defaultCreditorAccountId === undefined ||
            item.defaultExpenseOrIncomeAccountId === undefined ||
            item.defaultGloss === undefined ||
            item.defaultCostCenter === undefined ||
            item.defaultExpenseItem === undefined ||
            item.defaultProject === undefined ||
            item.defaultProduct === undefined ||
            item.defaultCustomAnalyses === undefined;

          if (isMissingStandardFields) {
            const normalizedPayload: any = {
              rut: item.rut || '',
              name: item.name || '',
              role: item.role || 'Deudor',
              estado: item.estado || 'Activo',
              email: item.email || '',
              phone: item.phone || '',
              banco: item.banco || '',
              tipoCuenta: item.tipoCuenta || '',
              numeroCuenta: item.numeroCuenta || '',
              defaultDebtorAccountId: item.defaultDebtorAccountId || '',
              defaultCreditorAccountId: item.defaultCreditorAccountId || '',
              defaultExpenseOrIncomeAccountId: item.defaultExpenseOrIncomeAccountId || '',
              defaultIncomeAccountId: item.defaultIncomeAccountId || '',
              defaultExpenseAccountId: item.defaultExpenseAccountId || '',
              defaultGloss: item.defaultGloss || '',
              defaultCostCenter: item.defaultCostCenter || '',
              defaultExpenseItem: item.defaultExpenseItem || '',
              defaultProject: item.defaultProject || '',
              defaultProduct: item.defaultProduct || '',
              defaultCustomAnalyses: item.defaultCustomAnalyses || {}
            };
            primaryUpdates.push({ id: item.id, data: normalizedPayload });
            cleanAuxiliaries.push({ ...item, ...normalizedPayload });
          } else {
            cleanAuxiliaries.push(item);
          }
          return;
        }

        // Ordenar registros para conservar el más completo / configurado
        const sorted = [...list].sort((a, b) => {
          const scoreA = (a.defaultCreditorAccountId ? 10 : 0) + 
                         (a.defaultDebtorAccountId ? 10 : 0) + 
                         (a.defaultExpenseOrIncomeAccountId || a.defaultIncomeAccountId || a.defaultExpenseAccountId ? 8 : 0) + 
                         (a.defaultGloss ? 6 : 0) + 
                         (a.defaultCostCenter ? 4 : 0) + 
                         (a.defaultExpenseItem ? 4 : 0) + 
                         (a.defaultProject ? 4 : 0) + 
                         (a.defaultProduct ? 4 : 0) + 
                         (a.defaultCustomAnalyses && Object.keys(a.defaultCustomAnalyses).length > 0 ? 6 : 0) + 
                         (a.email ? 3 : 0) + 
                         (a.phone ? 2 : 0) + 
                         (a.banco ? 3 : 0) + 
                         (a.numeroCuenta ? 3 : 0) +
                         (a.name && a.name.length > 5 ? 2 : 0);
          const scoreB = (b.defaultCreditorAccountId ? 10 : 0) + 
                         (b.defaultDebtorAccountId ? 10 : 0) + 
                         (b.defaultExpenseOrIncomeAccountId || b.defaultIncomeAccountId || b.defaultExpenseAccountId ? 8 : 0) + 
                         (b.defaultGloss ? 6 : 0) + 
                         (b.defaultCostCenter ? 4 : 0) + 
                         (b.defaultExpenseItem ? 4 : 0) + 
                         (b.defaultProject ? 4 : 0) + 
                         (b.defaultProduct ? 4 : 0) + 
                         (b.defaultCustomAnalyses && Object.keys(b.defaultCustomAnalyses).length > 0 ? 6 : 0) + 
                         (b.email ? 3 : 0) + 
                         (b.phone ? 2 : 0) + 
                         (b.banco ? 3 : 0) + 
                         (b.numeroCuenta ? 3 : 0) +
                         (b.name && b.name.length > 5 ? 2 : 0);
          return scoreB - scoreA;
        });

        const primary = { ...sorted[0] };
        const duplicates = sorted.slice(1);

        let changed = false;
        duplicates.forEach(d => {
          clonesToDeleteIds.push(d.id);
          if (!primary.name && d.name) { primary.name = d.name; changed = true; }
          if (!primary.email && d.email) { primary.email = d.email; changed = true; }
          if (!primary.phone && d.phone) { primary.phone = d.phone; changed = true; }
          if (!primary.banco && d.banco) { primary.banco = d.banco; changed = true; }
          if (!primary.numeroCuenta && d.numeroCuenta) {
            primary.numeroCuenta = d.numeroCuenta;
            primary.tipoCuenta = d.tipoCuenta || primary.tipoCuenta;
            changed = true;
          }
          if (!primary.defaultDebtorAccountId && d.defaultDebtorAccountId) {
            primary.defaultDebtorAccountId = d.defaultDebtorAccountId;
            changed = true;
          }
          if (!primary.defaultCreditorAccountId && d.defaultCreditorAccountId) {
            primary.defaultCreditorAccountId = d.defaultCreditorAccountId;
            changed = true;
          }
          if (!primary.defaultExpenseOrIncomeAccountId && d.defaultExpenseOrIncomeAccountId) {
            primary.defaultExpenseOrIncomeAccountId = d.defaultExpenseOrIncomeAccountId;
            changed = true;
          }
          if (!primary.defaultIncomeAccountId && d.defaultIncomeAccountId) {
            primary.defaultIncomeAccountId = d.defaultIncomeAccountId;
            changed = true;
          }
          if (!primary.defaultExpenseAccountId && d.defaultExpenseAccountId) {
            primary.defaultExpenseAccountId = d.defaultExpenseAccountId;
            changed = true;
          }
          if (!primary.defaultGloss && d.defaultGloss) {
            primary.defaultGloss = d.defaultGloss;
            changed = true;
          }
          if (!primary.defaultCostCenter && d.defaultCostCenter) {
            primary.defaultCostCenter = d.defaultCostCenter;
            changed = true;
          }
          if (!primary.defaultExpenseItem && d.defaultExpenseItem) {
            primary.defaultExpenseItem = d.defaultExpenseItem;
            changed = true;
          }
          if (!primary.defaultProject && d.defaultProject) {
            primary.defaultProject = d.defaultProject;
            changed = true;
          }
          if (!primary.defaultProduct && d.defaultProduct) {
            primary.defaultProduct = d.defaultProduct;
            changed = true;
          }
          if (d.defaultCustomAnalyses && Object.keys(d.defaultCustomAnalyses).length > 0) {
            primary.defaultCustomAnalyses = {
              ...(d.defaultCustomAnalyses || {}),
              ...(primary.defaultCustomAnalyses || {})
            };
            changed = true;
          }
          if ((primary.role === 'Deudor' && d.role === 'Acreedor') || (primary.role === 'Acreedor' && d.role === 'Deudor')) {
            primary.role = 'Ambos';
            changed = true;
          }
        });

        // Asegurar que primary tenga todos los campos requeridos
        const fullPrimaryPayload: any = {
          rut: primary.rut || '',
          name: primary.name || '',
          role: primary.role || 'Deudor',
          estado: primary.estado || 'Activo',
          email: primary.email || '',
          phone: primary.phone || '',
          banco: primary.banco || '',
          tipoCuenta: primary.tipoCuenta || '',
          numeroCuenta: primary.numeroCuenta || '',
          defaultDebtorAccountId: primary.defaultDebtorAccountId || '',
          defaultCreditorAccountId: primary.defaultCreditorAccountId || '',
          defaultExpenseOrIncomeAccountId: primary.defaultExpenseOrIncomeAccountId || '',
          defaultIncomeAccountId: primary.defaultIncomeAccountId || '',
          defaultExpenseAccountId: primary.defaultExpenseAccountId || '',
          defaultGloss: primary.defaultGloss || '',
          defaultCostCenter: primary.defaultCostCenter || '',
          defaultExpenseItem: primary.defaultExpenseItem || '',
          defaultProject: primary.defaultProject || '',
          defaultProduct: primary.defaultProduct || '',
          defaultCustomAnalyses: primary.defaultCustomAnalyses || {}
        };

        cleanAuxiliaries.push({ ...primary, ...fullPrimaryPayload });
        primaryUpdates.push({ id: primary.id, data: fullPrimaryPayload });
      });

      // Ordenar alfabéticamente por nombre / razón social
      cleanAuxiliaries.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setAuxiliaries(cleanAuxiliaries);

      // Limpieza permanente de clones y normalización de esquema en segundo plano en Firestore
      if (clonesToDeleteIds.length > 0 || primaryUpdates.length > 0) {
        (async () => {
          try {
            for (const upd of primaryUpdates) {
              await setDoc(doc(companyRef, 'auxiliaries', upd.id), upd.data, { merge: true });
            }
            for (const delId of clonesToDeleteIds) {
              await deleteDoc(doc(companyRef, 'auxiliaries', delId));
            }
          } catch (cleanErr) {
            console.warn("Deduplicación y normalización automática de auxiliares:", cleanErr);
          }
        })();
      }

      // Indicadores: ÚNICA fuente oficial central (el servidor copia de Banco Central/SII y publica).
      // Ya no se leen ni se generan tablas por empresa ni valores de respaldo.
      setTimeout(async () => {
        try {
          const syncedList = await syncOnlineChileanIndicators();
          setExchangeRates(syncedList.map(item => ({
            id: item.date,
            date: item.date,
            uf: item.uf,
            dolar: item.dolar,
            utm: item.utm,
            euro: item.euro,
            yen: item.yen,
            ipc: item.ipc,
            ipcAcomulado: item.ipcAcomulado
          })));
        } catch (e) {
          console.warn("No se pudieron cargar los indicadores oficiales.", e);
        }
      }, 100);

      // Carga paralela de alto rendimiento (Promise.all) para evitar cuellos de botella de red secuenciales
      const [
        fySnap,
        rcvSnap,
        vouchSnap,
        bankRecSnap,
        ccSnap,
        expSnap,
        nonSiiSnap,
        projSnap,
        whSnap,
        prodSnap,
        customItemsSnap,
        rcvParamsSnap,
        commDocsSnap,
        empSnap,
        slipsSnap,
        invMovSnap
      ] = await Promise.all([
        getDocs(collection(companyRef, 'fiscalPeriods')),
        getDocs(collection(companyRef, 'rcvDocuments')),
        getDocs(collection(companyRef, 'vouchers')),
        getDocs(collection(companyRef, 'bankReconciliations')),
        getDocs(collection(companyRef, 'costCenters')),
        getDocs(collection(companyRef, 'expenseItems')),
        getDocs(collection(companyRef, 'nonSiiDocTypes')),
        getDocs(collection(companyRef, 'projects')),
        getDocs(collection(companyRef, 'warehouses')),
        getDocs(collection(companyRef, 'products')),
        getDocs(collection(companyRef, 'customAnalysisItems')),
        getDoc(doc(companyRef, 'config', 'rcvParams')),
        getDocs(collection(companyRef, 'commercialDocuments')),
        getDocs(collection(companyRef, 'employees')),
        getDocs(collection(companyRef, 'payrollSlips')),
        getDocs(collection(companyRef, 'inventoryMovements'))
      ]);

      const loadedFys = fySnap.docs.map(d => ({ ...d.data(), id: d.id } as FiscalPeriodYear));
      setFiscalYears(loadedFys);
      if (!periodoInicialAplicado.current) {
        periodoInicialAplicado.current = true;
        const inicial = getLatestOpenPeriod(loadedFys);
        setSelectedRcvPeriod(inicial);
        setSelectedYear(parseInt(inicial.slice(0, 4), 10));
      }

      // Limpieza de documentos demo
      const demoDocs = rcvSnap.docs.filter(d => {
        const data = d.data();
        return (
          d.id.startsWith('RCV_DEMO_') ||
          data.id?.startsWith('RCV_DEMO_') ||
          data.source === 'DEMO' ||
          (data.period === '2026-01' && ['96.800.570-7', '96.806.980-2', '96.792.430-K', '16.789.012-3'].includes(data.rutEmisor) && ['45892', '128904', '34091', '15'].includes(String(data.folio))) ||
          (data.period === '2026-01' && data.tipoRegistro === 'Venta' && String(data.folio) === '101' && data.montoTotal === 2915500)
        );
      });

      if (demoDocs.length > 0) {
        Promise.all(demoDocs.map(d => deleteDoc(doc(companyRef, 'rcvDocuments', d.id)))).catch(e => console.warn(e));
      }

      const cleanRcvDocs = rcvSnap.docs
        .filter(d => !demoDocs.some(dd => dd.id === d.id))
        .map(d => {
          const crudo: any = { ...d.data(), id: d.id };
          const h = normalizarHonorario(crudo);
          // se deja corregido en la base para que la contabilización y los informes lo lean bien
          if (h !== crudo) updateDoc(doc(companyRef, 'rcvDocuments', d.id), { tipoRegistro: h.tipoRegistro, montoNeto: h.montoNeto, montoIva: h.montoIva, montoTotal: h.montoTotal, montoBruto: h.montoBruto, montoRetencion: h.montoRetencion, montoLiquido: h.montoLiquido }).catch(() => {});
          const c2 = corregirIvaNoRecFalso(h);
          if (c2 !== h) updateDoc(doc(companyRef, 'rcvDocuments', d.id), { montoIvaNoRecuperable: 0, codigoIvaNoRec: null, montoOtrosImpuestos: c2.montoOtrosImpuestos }).catch(() => {});
          return normalizarIvaDocRcv(corregirIvaNoRecFalso(h) as RCVDocument);
        });
      setRcvDocuments(filterAndPurgeDuplicateRcvDocs(cleanRcvDocs));

      const fetchedVouchers = vouchSnap.docs.map(d => ({ ...d.data(), id: d.id } as Voucher));
      fetchedVouchers.sort((a, b) => (b.voucherNumber || 0) - (a.voucherNumber || 0));
      setVouchers(fetchedVouchers);

      setBankReconciliations(bankRecSnap.docs.map(d => ({ ...d.data(), id: d.id } as BankReconciliation)));
      setCostCenters(ccSnap.docs.map(d => ({ ...d.data(), id: d.id } as CostCenterMaster)));
      setExpenseItems(expSnap.docs.map(d => ({ ...d.data(), id: d.id } as ExpenseItemMaster)));
      setNonSiiDocTypes(nonSiiSnap.docs.map(d => ({ ...d.data(), id: d.id } as NonSiiDocTypeMaster)));
      setProjects(projSnap.docs.map(d => ({ ...d.data(), id: d.id } as ProjectMaster)));

      // BODEGAS (Multi-Bodega ERP)
      let fetchedWh = whSnap.docs.map(d => ({ ...d.data(), id: d.id } as Warehouse));
      if (fetchedWh.length === 0) {
        const defaultWh: Warehouse = {
          id: 'wh-central',
          companyId: company.id,
          code: 'BOD-01',
          name: 'Bodega Central - Casa Matriz',
          address: company.address || 'Casa Matriz',
          responsible: 'Administración General',
          isDefault: true,
          estado: 'Activo',
          createdAt: new Date().toISOString()
        };
        // Bodega virtual: solo en memoria. Ya no se guarda sola en la base de datos; se guarda si el usuario la edita o crea otra.
        fetchedWh = [defaultWh];
      }
      setWarehouses(fetchedWh);

      // PRODUCTOS Y SERVICIOS
      try {
        const stSnap = await getDoc(doc(db, 'studies', studyId));
        setStudyModulesCompany(((stSnap.data() as any)?.modules) || {});
        setStudyGestRtaLicencia(((stSnap.data() as any)?.gestRtaLicencia) || null);
      } catch { setStudyModulesCompany({}); setStudyGestRtaLicencia(null); }
      // Ya no se crean productos de ejemplo: el catálogo parte vacío y solo contiene lo que el usuario cree.
      setProducts(prodSnap.docs.map(d => ({ ...d.data(), id: d.id } as ProductService)));

      setCustomAnalysisItems(customItemsSnap.docs.map(d => ({ ...d.data(), id: d.id } as CustomAnalysisTableItem)));

      if (rcvParamsSnap.exists()) {
        setRcvParams(rcvParamsSnap.data() as RCVAccountingParams);
      }

      const fetchedCommDocs = commDocsSnap.docs.map(d => ({ ...d.data(), id: d.id } as CommercialDocument));
      fetchedCommDocs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setCommercialDocuments(fetchedCommDocs);

      setEmployees(empSnap.docs.map(d => ({ ...d.data(), id: d.id } as Employee)));

      let fetchedSlips = slipsSnap.docs.map(d => ({ ...d.data(), id: d.id } as PayrollSlip));
      const cleanRut = (company.rut || '').replace(/[^0-9kK]/g, '');
      if (cleanRut === '777109294') {
        fetchedSlips = [];
      }
      setPayrollSlips(fetchedSlips);

      const fetchedInvMov = invMovSnap.docs.map(d => ({ ...d.data(), id: d.id } as InventoryMovement));
      fetchedInvMov.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setInventoryMovements(fetchedInvMov);

    } catch (err: any) {
      console.error("Error fetching accounting data:", err);
      setFetchError(err.message || 'Error al conectar con la base de datos');
    } finally {
      setLoading(false);
    }
  };


  useEffect(() => {
    fetchData();

    // Suscripciones en tiempo real ligeras y enfocadas exclusivamente en datos contables dinámicos
    const unsubAccounts = onSnapshot(collection(companyRef, 'chartOfAccounts'), (accSnap) => {
      const fetched = accSnap.docs.map(d => ({ ...d.data(), id: d.id } as ChartOfAccount));
      fetched.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      setAccounts(fetched);
    }, (err) => console.warn("Realtime listener error accounts:", err));

    const unsubAux = onSnapshot(collection(companyRef, 'auxiliaries'), (auxSnap) => {
      setAuxiliaries(auxSnap.docs.map(d => ({ ...d.data(), id: d.id } as Auxiliary)));
    }, (err) => console.warn("Realtime listener error auxiliaries:", err));

    const unsubVouchers = onSnapshot(collection(companyRef, 'vouchers'), (vouchSnap) => {
      const fetched = vouchSnap.docs.map(d => ({ ...d.data(), id: d.id } as Voucher));
      fetched.sort((a, b) => (b.voucherNumber || 0) - (a.voucherNumber || 0));
      setVouchers(fetched);
    }, (err) => console.warn("Realtime listener error vouchers:", err));

    const unsubRcv = onSnapshot(collection(companyRef, 'rcvDocuments'), (rcvSnap) => {
      const cleanRcvDocs = rcvSnap.docs
        .filter(d => {
          const data = d.data();
          const isDemo = (
            d.id.startsWith('RCV_DEMO_') ||
            data.id?.startsWith('RCV_DEMO_') ||
            data.source === 'DEMO' ||
            (data.period === '2026-01' && ['96.800.570-7', '96.806.980-2', '96.792.430-K', '16.789.012-3'].includes(data.rutEmisor) && ['45892', '128904', '34091', '15'].includes(String(data.folio))) ||
            (data.period === '2026-01' && data.tipoRegistro === 'Venta' && String(data.folio) === '101' && data.montoTotal === 2915500)
          );
          return !isDemo;
        })
        .map(d => {
          const crudo: any = { ...d.data(), id: d.id };
          const h = normalizarHonorario(crudo);
          // se deja corregido en la base para que la contabilización y los informes lo lean bien
          if (h !== crudo) updateDoc(doc(companyRef, 'rcvDocuments', d.id), { tipoRegistro: h.tipoRegistro, montoNeto: h.montoNeto, montoIva: h.montoIva, montoTotal: h.montoTotal, montoBruto: h.montoBruto, montoRetencion: h.montoRetencion, montoLiquido: h.montoLiquido }).catch(() => {});
          const c2 = corregirIvaNoRecFalso(h);
          if (c2 !== h) updateDoc(doc(companyRef, 'rcvDocuments', d.id), { montoIvaNoRecuperable: 0, codigoIvaNoRec: null, montoOtrosImpuestos: c2.montoOtrosImpuestos }).catch(() => {});
          return normalizarIvaDocRcv(corregirIvaNoRecFalso(h) as RCVDocument);
        });
      setRcvDocuments(filterAndPurgeDuplicateRcvDocs(cleanRcvDocs));
    }, (err) => console.warn("Realtime listener error rcv:", err));

    const unsubFiscal = onSnapshot(collection(companyRef, 'fiscalPeriods'), (fySnap) => {
      setFiscalYears(fySnap.docs.map(d => ({ ...d.data(), id: d.id } as FiscalPeriodYear)));
    }, (err) => console.warn("Realtime listener error fiscal:", err));

    // Liquidaciones, trabajadores y parámetros RCV también en línea (los usan Renta anual / Gest_Rta y otros informes)
    const unsubSlips = onSnapshot(collection(companyRef, 'payrollSlips'), (snap) => {
      const cleanRut = (company.rut || '').replace(/[^0-9kK]/g, '');
      setPayrollSlips(cleanRut === '777109294' ? [] : snap.docs.map(d => ({ ...d.data(), id: d.id } as PayrollSlip)));
    }, (err) => console.warn("Realtime listener error payrollSlips:", err));
    const unsubEmp = onSnapshot(collection(companyRef, 'employees'), (snap) => {
      setEmployees(snap.docs.map(d => ({ ...d.data(), id: d.id } as Employee)));
    }, (err) => console.warn("Realtime listener error employees:", err));
    const unsubParams = onSnapshot(doc(companyRef, 'config', 'rcvParams'), (snap) => {
      if (snap.exists()) setRcvParams(snap.data() as RCVAccountingParams);
    }, (err) => console.warn("Realtime listener error rcvParams:", err));

    return () => {
      unsubAccounts();
      unsubAux();
      unsubVouchers();
      unsubRcv();
      unsubFiscal();
      unsubSlips();
      unsubEmp();
      unsubParams();
    };
  }, [studyId, company.id]);

  const processImportBatch = async (batchDocs: Omit<RCVDocument, 'id'>[]) => {
    try {
      let loaded = 0;
      let duplicates = 0;
      let newAuxCount = 0;

      const currentAuxSnap = await getDocs(collection(companyRef, 'auxiliaries'));
      const currentAuxs = currentAuxSnap.docs.map(d => ({ id: d.id, ...d.data() } as Auxiliary));

      const currentRcvSnap = await getDocs(collection(companyRef, 'rcvDocuments'));
      const currentRcvs = currentRcvSnap.docs.map(d => ({ id: d.id, ...d.data() } as RCVDocument));

      for (const item of batchDocs) {
        const isVenta = item.tipoRegistro === 'Venta';
        const rawParty = isVenta ? (item.rutReceptor || item.rutEmisor) : item.rutEmisor;
        const cleanItemRut = cleanRutForMatch(rawParty);
        const itemTipo = normalizeTipoDocCode(item.tipoDoc);
        const itemFol = cleanFolioNumber(item.folio);
        const itemPeriod = item.period || (item.fechaEmision ? item.fechaEmision.slice(0, 7) : '');

        const existingDoc = currentRcvs.find(ex => {
          const exParty = isVenta ? (ex.rutReceptor || ex.rutEmisor) : ex.rutEmisor;
          const cleanExParty = cleanRutForMatch(exParty);
          const exTipo = normalizeTipoDocCode(ex.tipoDoc || (ex as any).tipoDocumento);
          const exFol = cleanFolioNumber(ex.folio);
          const exPeriod = ex.period || (ex.fechaEmision ? ex.fechaEmision.slice(0, 7) : '');
          // El folio no se repite para un mismo emisor y tipo: se compara sin el mes (si cambió de mes, manda el RCV)
          void exPeriod; void itemPeriod;
          return cleanExParty === cleanItemRut && exTipo === itemTipo && exFol === itemFol;
        });

        if (existingDoc) {
          if (existingDoc.period !== item.period && item.period) {
            const docRef = doc(companyRef, 'rcvDocuments', existingDoc.id);
            await updateDoc(docRef, { period: item.period });
            existingDoc.period = item.period;
            loaded++;
          } else {
            duplicates++;
          }
          continue;
        }

        let aux = currentAuxs.find(a => cleanRutForMatch(a.rut) === cleanItemRut);
        if (!aux && cleanItemRut) {
          const newAuxData = {
            rut: formatRut(rawParty || item.rutEmisor || ''),
            name: item.razonSocialEmisor,
            role: (item.tipoRegistro === 'Venta' ? 'Deudor' : 'Acreedor') as 'Deudor' | 'Acreedor',
            estado: 'Activo' as const,
            defaultDebtorAccountIds: [],
            defaultCreditorAccountIds: []
          };
          // Maestro de RUT: una sola ficha por RUT (servicios/maestroRut.ts)
          const auxRef = await asegurarEnMaestro({ studyId, companyId: company.id }, newAuxData as any);
          aux = { id: auxRef.id, ...newAuxData };
          currentAuxs.push(aux);
          newAuxCount++;
        }

        const cleanBatchDoc = Object.fromEntries(
          Object.entries({
            ...item,
            rutEmisor: formatRut(item.rutEmisor || (item.tipoRegistro === 'Venta' ? company.rut : '66.666.666-6')),
            razonSocialEmisor: item.razonSocialEmisor || (item.tipoRegistro === 'Venta' ? (company.name || company.razonSocial || 'Empresa') : 'Proveedor/Emisor'),
            rutReceptor: formatRut(item.rutReceptor || (item.tipoRegistro === 'Venta' ? (item.rutEmisor || '76.000.000-0') : (company.rut || '76.000.000-0'))),
            razonSocialReceptor: item.razonSocialReceptor || (item.tipoRegistro === 'Venta' ? (item.razonSocialEmisor || 'Cliente') : (company.name || company.razonSocial || 'Empresa')),
            estadoContabilizado: false,
            origenDocumento: (item as any).origenDocumento || 'RCV_SII'
          }).filter(([_, v]) => v !== undefined)
        );

        const docRef = await addDoc(collection(companyRef, 'rcvDocuments'), cleanBatchDoc);
        currentRcvs.push({ ...cleanBatchDoc, id: docRef.id } as RCVDocument);
        loaded++;
      }

      setRcvImportSummary({ loaded, duplicates, newAuxiliaries: newAuxCount });
      fetchData();
    } catch (err: any) {
      console.error("Error importing RCV batch:", err);
      alert("Error al importar documentos RCV: " + err.message);
    }
  };

  // Helper to parse Chilean formatted numbers (with periods as thousands, commas as decimals, or negative signs)
  const parseChileanNumber = (val: any): number => {
    if (val === null || val === undefined) return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    const str = String(val).trim();
    if (!str) return 0;

    let isNegative = false;
    if (str.startsWith('-') || (str.startsWith('(') && str.endsWith(')'))) {
      isNegative = true;
    }

    const clean = str.replace(/[$ \t\(\)\-]/g, '').trim();
    if (!clean) return 0;

    let num = 0;
    if (clean.includes('.') && clean.includes(',')) {
      num = parseFloat(clean.replace(/\./g, '').replace(',', '.')) || 0;
    } else if (clean.includes('.') && !clean.includes(',')) {
      const parts = clean.split('.');
      if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
        num = parseFloat(clean.replace(/\./g, '')) || 0;
      } else {
        num = parseFloat(clean) || 0;
      }
    } else if (clean.includes(',')) {
      num = parseFloat(clean.replace(',', '.')) || 0;
    } else {
      num = parseFloat(clean) || 0;
    }

    return isNegative ? -Math.abs(num) : num;
  };

  // Helper to check if a specific period (YYYY-MM or from YYYY-MM-DD) is CERRADO with strict sequential cascade
  const checkIsPeriodClosed = (dateOrPeriod: string): { isClosed: boolean; periodStr: string; errorMsg: string } => {
    return checkIsPeriodClosedUtil(dateOrPeriod, fiscalYears);
  };

  // Format Chilean DTE Document Type with official SII Code & Description
  const formatChileanDteType = (codeOrName: string): string => {
    const clean = String(codeOrName || '').trim();
    switch (clean) {
      case '33': return '33 (Factura Electrónica)';
      case '34': return '34 (Factura Exenta Electrónica)';
      case '39': return '39 (Boleta Electrónica)';
      case '41': return '41 (Boleta Exenta Electrónica)';
      case '46': return '46 (Factura de Compra Electrónica)';
      case '43': return '43 (Liquidación Factura)';
      case '56': return '56 (Nota de Débito Electrónica)';
      case '61': return '61 (Nota de Crédito Electrónica)';
      case '30': return '30 (Factura Papel)';
      case '32': return '32 (Factura Exenta Papel)';
      case '35': return '35 (Boleta Papel)';
      case '48': return '48 (Comprobante Pago Electrónico)';
      case '71': return 'BTE (Boleta de Servicios de Terceros emitida)';
      case '110': return '110 (Factura de Exportación)';
      case '111': return '111 (Nota Débito Exportación)';
      case '112': return '112 (Nota Crédito Exportación)';
      case '914': return '914 (Declaración de Ingreso DIN)';
      case '9999': return '9999 (Documento Interno)';
      case 'OTRO': return 'Documento Interno (9999)';
      default:
        if (clean.toUpperCase() === 'OTRO' || clean === '9999') return 'Documento Interno (9999)';
        if (clean.toLowerCase().includes('factura elect')) return '33 (Factura Electrónica)';
        if (clean.toLowerCase().includes('factura exenta') || clean.toLowerCase().includes('no afecta')) return '34 (Factura Exenta)';
        if (clean.toLowerCase().includes('boleta elect')) return '39 (Boleta Electrónica)';
        if (clean.toLowerCase().includes('credito') || clean.toLowerCase().includes('crédito')) return '61 (Nota de Crédito)';
        if (clean.toLowerCase().includes('debito') || clean.toLowerCase().includes('débito')) return '56 (Nota de Débito)';
        return clean ? `${clean} (DTE)` : '33 (Factura)';
    }
  };

  // Helper to normalize Chilean date formats (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD)
  const normalizeChileanDate = (rawDate: string, defaultPeriod: string): { dateStr: string; periodStr: string } => {
    // Validar defaultPeriod (debe ser formato YYYY-MM en rango 2025-2027)
    let safeDefaultPeriod = defaultPeriod;
    const defParts = (defaultPeriod || '').split('-');
    const defYear = parseInt(defParts[0], 10);
    const defMonth = parseInt(defParts[1], 10);
    if (isNaN(defYear) || defYear < 2025 || defYear > 2027 || isNaN(defMonth) || defMonth < 1 || defMonth > 12) {
      safeDefaultPeriod = '2026-01';
    }

    if (!rawDate || !rawDate.trim()) {
      return { dateStr: `${safeDefaultPeriod}-15`, periodStr: safeDefaultPeriod };
    }
    const clean = rawDate.trim().replace(/^["']|["']$/g, '');
    const dmyMatch = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dmyMatch) {
      const day = dmyMatch[1].padStart(2, '0');
      const month = dmyMatch[2].padStart(2, '0');
      const year = parseInt(dmyMatch[3], 10);
      if (year >= 2025 && year <= 2027) {
        return { dateStr: `${year}-${month}-${day}`, periodStr: `${year}-${month}` };
      } else {
        return { dateStr: `${safeDefaultPeriod}-${day}`, periodStr: safeDefaultPeriod };
      }
    }
    const ymdMatch = clean.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (ymdMatch) {
      const year = parseInt(ymdMatch[1], 10);
      const month = ymdMatch[2].padStart(2, '0');
      const day = ymdMatch[3].padStart(2, '0');
      if (year >= 2025 && year <= 2027) {
        return { dateStr: `${year}-${month}-${day}`, periodStr: `${year}-${month}` };
      } else {
        return { dateStr: `${safeDefaultPeriod}-${day}`, periodStr: safeDefaultPeriod };
      }
    }
    return { dateStr: `${safeDefaultPeriod}-15`, periodStr: safeDefaultPeriod };
  };

  // Parser for official SII CSV / TXT / Excel files with precise column mapping for Ventas, Compras and Honorarios
  // Dígito verificador del RUT (módulo 11)
  const rutValidoDv = (rut: string): boolean => {
    const l = String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
    if (l.length < 2) return false;
    const cuerpo = l.slice(0, -1), dv = l.slice(-1);
    let suma = 0, mul = 2;
    for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mul; mul = mul === 7 ? 2 : mul + 1; }
    const r = 11 - (suma % 11);
    return dv === (r === 11 ? '0' : r === 10 ? 'K' : String(r));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, tipoRegistro: 'Compra' | 'Venta' | 'Honorarios') => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede importar ni modificar archivos RCV.');
      e.target.value = '';
      return;
    }

    // Validación estricta de período contable seleccionado
    const periodCheck = checkIsPeriodClosed(selectedRcvPeriod);
    if (periodCheck.isClosed) {
      alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nPara importar documentos en este mes, debes abrir el período en el menú 'Configuraciones > Períodos Contables'.`);
      e.target.value = '';
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    const isExcelFile = file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.xlsm');
    const reader = new FileReader();

    reader.onload = async (event) => {
      try {
        let tableRows: string[][] = [];

        if (isExcelFile) {
          const buffer = event.target?.result as ArrayBuffer;
          const workbook = XLSX.read(buffer, { type: 'array', cellDates: false, raw: false });
          const firstSheetName = workbook.SheetNames[0];
          const sheet = workbook.Sheets[firstSheetName];
          const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false, raw: false });
          tableRows = rawRows.map(r => (Array.isArray(r) ? r.map(c => String(c ?? '').trim()) : []));
        } else {
          const content = event.target?.result as string;
          if (!content) {
            alert('El archivo está vacío.');
            return;
          }
          // Un XML de DTE no es un libro del RCV: se carga con "Cargar XML de facturador"
          if (content.trimStart().startsWith('<')) {
            alert('Este archivo es un XML, no un libro del RCV.\n\nNo se cargó nada. Para asociar los XML a sus documentos del RCV usa el botón "Cargar XML de facturador".');
            return;
          }
          // If binary XML/ZIP header is detected in text mode
          if (content.includes('[Content_Types].xml') || content.startsWith('PK\x03\x04')) {
            alert('El archivo seleccionado parece ser un Excel binario (.xlsx). Por favor súbelo como formato CSV/TXT exportado del SII o selecciona el archivo Excel (.xlsx) correctamente.');
            return;
          }
          const lines = content.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
          if (lines.length === 0) {
            alert('El archivo no contiene líneas de datos.');
            return;
          }

          // Detect best delimiter (; or \t or , or |)
          const candidates = [';', '\t', ',', '|'];
          let bestDelimiter = ';';
          let maxCount = -1;

          for (const cand of candidates) {
            let count = 0;
            for (let i = 0; i < Math.min(lines.length, 10); i++) {
              count += (lines[i].split(cand).length - 1);
            }
            if (count > maxCount) {
              maxCount = count;
              bestDelimiter = cand;
            }
          }

          tableRows = lines.map(l => l.split(bestDelimiter).map(c => c.trim().replace(/^["']|["']$/g, '')));
        }

        if (tableRows.length === 0) {
          alert('El archivo no contiene filas con datos legibles.');
          return;
        }

        // 1. Detección de período según archivo (metadatos o nombre)
        let detectedFromFile: string | null = null;

        for (let r = 0; r < Math.min(tableRows.length, 10); r++) {
          const rowText = tableRows[r].join(' ').toLowerCase();
          const mesAnoMatch = rowText.match(/(?:mes|periodo|per[ií]odo)\s*0?(\d{1,2})\s*(?:del\s*a[ñn]o|de|\/|-)\s*(20[2-3][0-9])/i) ||
                              rowText.match(/(?:a[ñn]o|ejercicio)\s*(20[2-3][0-9])\s*(?:mes|periodo|per[ií]odo)\s*0?(\d{1,2})/i);
          if (mesAnoMatch) {
            const m = mesAnoMatch[1].length === 4 ? mesAnoMatch[2] : mesAnoMatch[1];
            const y = mesAnoMatch[1].length === 4 ? mesAnoMatch[1] : mesAnoMatch[2];
            const mNum = parseInt(m, 10);
            const yNum = parseInt(y, 10);
            if (yNum >= 2020 && yNum <= 2030 && mNum >= 1 && mNum <= 12) {
              detectedFromFile = `${yNum}-${String(mNum).padStart(2, '0')}`;
              break;
            }
          }
        }

        if (!detectedFromFile) {
          const fnMatch = file.name.match(/(?:rcv|ventas?|compras?|honorarios?|mes|periodo|f29)?[_\-]?(20[2-3][0-9])[-_]?(0[1-9]|1[0-2])(?!\d)/i);
          if (fnMatch) {
            const yNum = parseInt(fnMatch[1], 10);
            const mNum = parseInt(fnMatch[2], 10);
            if (yNum >= 2020 && yNum <= 2030 && mNum >= 1 && mNum <= 12) {
              detectedFromFile = `${yNum}-${String(mNum).padStart(2, '0')}`;
            }
          }
        }

        // 2. Validación / Pregunta de confirmación si difiere del mes seleccionado en pantalla
        let targetUploadPeriod = selectedRcvPeriod;
        if (detectedFromFile && detectedFromFile !== selectedRcvPeriod) {
          const confirmSwitch = window.confirm(
            `Validación de Período RCV:\n\n` +
            `El archivo "${file.name}" indica que corresponde al período [${detectedFromFile}].\n` +
            `En pantalla tienes seleccionado el período [${selectedRcvPeriod}].\n\n` +
            `¿Deseas cargar este archivo en el período del archivo [${detectedFromFile}]?\n\n` +
            `• Presiona [Aceptar] para cargar en ${detectedFromFile}.\n` +
            `• Presiona [Cancelar] para forzar la carga en el período seleccionado en pantalla (${selectedRcvPeriod}).`
          );
          if (confirmSwitch) {
            targetUploadPeriod = detectedFromFile;
            setSelectedRcvPeriod(detectedFromFile);
          }
        }

        // Garantía absoluta de que targetUploadPeriod esté en rango 2025-2027
        const finalTgtParts = targetUploadPeriod.split('-');
        const finalTgtYear = parseInt(finalTgtParts[0], 10);
        if (isNaN(finalTgtYear) || finalTgtYear < 2025 || finalTgtYear > 2027) {
          targetUploadPeriod = selectedRcvPeriod;
        }

        // Find header line with strict, prioritized recognition
        let headerRowIndex = -1;
        let headerMap: { [key: string]: number } = {};

        for (let i = 0; i < Math.min(tableRows.length, 25); i++) {
          const cols = tableRows[i].map(c => c.toLowerCase().trim().replace(/^["']|["']$/g, ''));
          
          let score = 0;
          const tempMap: { [key: string]: number } = {};

          cols.forEach((col, idx) => {
            // 0. Columnas de impuestos del Registro de Compras (Codigo/Valor/Tasa Otro Impuesto, Impto. Sin Derecho a
            //    Crédito, IVA No Retenido, Tabacos): se leen aparte, tal como las informa el SII, y no deben confundirse
            //    con el IVA sin derecho, el folio ni el IVA.
            if (
              (col.includes('otro') && col.includes('impuesto')) ||
              ((col.startsWith('impto') || col.startsWith('impuesto')) && col.includes('sin derecho')) ||
              col.includes('tabaco') || col === 'iva no retenido' || col.includes('nce o nde')
            ) {
              return;
            }
            // 1. Folio / N°
            if (
              col === 'n°' || col === 'no' || col === 'n' || col === 'folio' || col === 'folio docto' || col === 'nro' || col === 'nro docto' || col === 'nro documento' || col === 'numero' || col === 'número' ||
              (tempMap['folio'] === undefined && (col.includes('folio') || col.includes('número') || col.includes('numero') || col === 'n°' || col === 'num'))
            ) {
              tempMap['folio'] = idx;
              score += 3;
            }
            // 2. Fecha Emision / Fecha
            else if (
              (col === 'fecha' || col === 'fecha docto' || col === 'fecha doc' || col === 'fecha emision' || col === 'fecha emisión' || col === 'fecha documento') ||
              (tempMap['fecha'] === undefined && col.includes('fecha') && !col.includes('anul') && !col.includes('recep') && !col.includes('acuse') && !col.includes('reclamo') && !col.includes('venc'))
            ) {
              tempMap['fecha'] = idx;
              score += 2;
            }
            // 3. Estado (VIGENTE / NULA)
            else if (
              col === 'estado' || col === 'estado doc' || col === 'estado docto' || col === 'estado documento' ||
              (tempMap['estado'] === undefined && col.includes('estado'))
            ) {
              tempMap['estado'] = idx;
              score += 3;
            }
            // 4. Fecha Anulación
            else if (
              col === 'fecha anulación' || col === 'fecha anulacion' || col === 'fch anulación' || col === 'fch anulacion' ||
              (tempMap['fechaAnulacion'] === undefined && col.includes('anul'))
            ) {
              tempMap['fechaAnulacion'] = idx;
              score += 2;
            }
            // 5. RUT / RUT Emisor / RUT Receptor
            else if (
              (col === 'rut' || col === 'r.u.t' || col === 'r.u.t.' || col.includes('rut') || col.includes('identificador')) &&
              !col.includes('transportista') && !col.includes('chofer') && !col.includes('mandante')
            ) {
              if (tipoRegistro === 'Venta') {
                if (col.includes('cliente') || col.includes('receptor') || col.includes('contraparte') || col.includes('comprador')) {
                  tempMap['rut'] = idx;
                  tempMap['rutReceptor'] = idx;
                  score += 4;
                } else if (!col.includes('emisor') && tempMap['rut'] === undefined) {
                  tempMap['rut'] = idx;
                  score += 3;
                }
              } else if (tipoRegistro === 'Compra') {
                if (col.includes('proveedor') || col.includes('emisor') || col.includes('vendedor')) {
                  tempMap['rut'] = idx;
                  score += 4;
                } else if (!col.includes('receptor') && !col.includes('cliente') && tempMap['rut'] === undefined) {
                  tempMap['rut'] = idx;
                  score += 3;
                }
              } else if (tempMap['rut'] === undefined) {
                tempMap['rut'] = idx;
                score += 3;
              }
            }
            // 6. Razon Social / Nombre
            else if (
              col === 'nombre o razón social' || col === 'nombre o razon social' || col === 'razón social' || col === 'razon social' || col === 'nombre' || col.includes('razon') || col.includes('razón') || col.includes('nombre')
            ) {
              if (tipoRegistro === 'Venta') {
                if (col.includes('cliente') || col.includes('receptor') || col.includes('contraparte') || col.includes('comprador')) {
                  tempMap['razon'] = idx;
                  tempMap['razonReceptor'] = idx;
                  score += 4;
                } else if (!col.includes('emisor') && tempMap['razon'] === undefined && !col.includes('transportista') && !col.includes('chofer')) {
                  tempMap['razon'] = idx;
                  score += 2;
                }
              } else if (tipoRegistro === 'Compra') {
                if (col.includes('proveedor') || col.includes('emisor') || col.includes('vendedor')) {
                  tempMap['razon'] = idx;
                  score += 4;
                } else if (!col.includes('receptor') && !col.includes('cliente') && tempMap['razon'] === undefined && !col.includes('transportista') && !col.includes('chofer')) {
                  tempMap['razon'] = idx;
                  score += 2;
                }
              } else if (tempMap['razon'] === undefined && !col.includes('transportista') && !col.includes('chofer')) {
                tempMap['razon'] = idx;
                score += 2;
              }
            }
            // 7. Soc. Prof.
            else if (
              col === 'soc. prof.' || col === 'soc prof' || col.includes('soc')
            ) {
              tempMap['socProf'] = idx;
            }
            // 8. Brutos / Honorarios Brutos / Neto
            else if (
              col === 'brutos' || col === 'bruto' || col === 'monto bruto' || col === 'honorarios brutos' || col === 'monto neto' || col === 'neto' || col === 'monto_neto' || col === 'monto afecto' || col === 'afecto' ||
              (tempMap['neto'] === undefined && (col.includes('bruto') || col.includes('neto') || col.includes('afecto')) && !col.includes('activo fijo') && !col.includes('fijo') && !col.includes('costo'))
            ) {
              tempMap['neto'] = idx;
              tempMap['brutos'] = idx;
              score += 3;
            }
            // 9.0 Tipo Compra (En SII RCV oficial: 1=Giro, 2=Activo Fijo, 3=Bienes Raíces, 4=IVA Uso Común, 5=IVA No Recuperable / Sin Derecho, etc.)
            else if (
              col === 'tipo compra' || col === 'tipo de compra' || col === 'tipo_compra' || col === 'tipo impuesto' ||
              (tempMap['tipoCompra'] === undefined && col.includes('tipo') && col.includes('compra'))
            ) {
              tempMap['tipoCompra'] = idx;
              score += 2;
            }
            // 9.1 Código o Causa IVA No Recuperable / Sin Derecho a Crédito
            else if (
              (col.includes('cod') || col.includes('código') || col.includes('codigo') || col.includes('causa')) &&
              (col.includes('no rec') || col.includes('no recuperable') || col.includes('sin derecho') || col.includes('no acredit'))
            ) {
              tempMap['codIvaNoRec'] = idx;
            }
            // 9.2 Monto IVA No Recuperable / Sin Derecho a Crédito Fiscal
            else if (
              col === 'monto iva no recuperable' || col === 'iva no recuperable' || col === 'monto iva no rec' || col === 'iva no rec' ||
              col === 'monto iva no rec.' || col === 'iva no rec.' || col === 'monto iva no acreditable' || col === 'iva no acreditable' ||
              col === 'iva sin derecho a credito' || col === 'iva sin derecho a crédito' || col === 'iva sin derecho' || 
              col === 'monto iva sin derecho' || col === 'sin derecho a credito' || col === 'sin derecho a crédito' || col === 'sin derecho' ||
              col.includes('no rec') || col.includes('no recuperable') || col.includes('sin derecho') || col.includes('no acredit') || col.includes('no acreditable')
            ) {
              tempMap['ivaNoRec'] = idx;
              score += 2;
            }
            // 9.3 IVA Uso Común
            else if (
              col.includes('uso comun') || col.includes('uso común') || (col.includes('comun') && col.includes('iva')) || (col.includes('común') && col.includes('iva'))
            ) {
              tempMap['ivaUsoComun'] = idx;
              score += 1;
            }
            // 9.35 Retención Receptor (Boletas de Honorarios BHE oficiales del SII)
            else if (
              col === 'retencion receptor' || col === 'retención receptor' || col === 'monto retención receptor' || col === 'monto retencion receptor' ||
              col === 'retención practicada' || col === 'retencion practicada' ||
              (col.includes('receptor') && col.includes('reten'))
            ) {
              tempMap['iva'] = idx;
              tempMap['retenido'] = idx;
              score += 4;
            }
            // 9.36 Retención Emisor (El profesional se retiene a sí mismo; NO la empresa receptora)
            else if (
              col === 'retencion emisor' || col === 'retención emisor' || col === 'monto retención emisor' || col === 'monto retencion emisor' ||
              (col.includes('emisor') && col.includes('reten'))
            ) {
              tempMap['retencionEmisor'] = idx;
              // No asignar a tempMap['retenido'] de la empresa receptora
            }
            // 9.4 Retenido / Retención / IVA Recuperable / Débito
            else if (
              col === 'retenido' || col === 'retención' || col === 'retencion' || col === 'monto retenido' || col === 'monto iva' || col === 'monto iva recuperable' || col === 'iva' || col === 'iva debito' || col === 'iva débito' || col === 'monto_iva' || col === 'iva recuperable' ||
              (tempMap['iva'] === undefined && (col.includes('reten') || col.includes('iva') || col.includes('recuperable')) && 
               !col.includes('no rec') && !col.includes('no recuperable') && !col.includes('sin derecho') && !col.includes('no acredit') && !col.includes('no acreditable') && !col.includes('no retenido') && !col.includes('tercero') && !col.includes('fijo') && !col.includes('comun') && !col.includes('común') && !col.includes('emisor'))
            ) {
              tempMap['iva'] = idx;
              tempMap['retenido'] = idx;
              score += 3;
            }
            // 10. Pagado / Líquido / Total
            else if (
              col === 'pagado' || col === 'monto pagado' || col === 'líquido' || col === 'liquido' || col === 'monto líquido' || col === 'monto liquido' || col === 'monto total' || col === 'total' || col === 'monto_total' || col === 'total docto' || col === 'total documento' ||
              (tempMap['total'] === undefined && (col.includes('pagad') || col.includes('liquid') || col.includes('líquid') || col.includes('total')) && !col.includes('no facturable') && !col.includes('fijo'))
            ) {
              tempMap['total'] = idx;
              tempMap['pagado'] = idx;
              score += 3;
            }
            // 11. Monto Exento
            else if (
              col === 'monto exento' || col === 'exento' || col === 'monto_exento' || col === 'monto no gravado' || col === 'no gravado' ||
              (tempMap['exento'] === undefined && (col.includes('exento') || col.includes('no gravado') || col.includes('no afecto')) && !col.includes('fijo'))
            ) {
              tempMap['exento'] = idx;
              score += 2;
            }
            // 12. Tipo Doc
            else if (
              (col === 'tipo doc' || col === 'tipo docto' || col === 'tipo dte' || col === 'tipo documento' || col === 'tipo_doc' || col === 'tipodoc') ||
              (tempMap['tipoDoc'] === undefined && (col.includes('tipo') && (col.includes('doc') || col.includes('dte') || col.includes('dcto'))) && !col.includes('venta') && !col.includes('compra') && !col.includes('transaccion') && !col.includes('pago'))
            ) {
              tempMap['tipoDoc'] = idx;
              score += 3;
            }
            // 13. Folio Referencia (para Notas de Crédito / Débito)
            else if (
              col === 'folio ref' || col === 'folio referencia' || col === 'folio docto ref' || col === 'doc referencia' || col === 'docto referencia' || col === 'folio_ref' || col === 'folioref' || col === 'referencia' ||
              (tempMap['refFolio'] === undefined && (col.includes('folio') || col.includes('doc')) && (col.includes('ref') || col.includes('origen') || col.includes('modifica') || col.includes('anula')))
            ) {
              tempMap['refFolio'] = idx;
              score += 2;
            }
            // 14. Tipo Doc Referencia
            else if (
              col === 'tipo docto ref' || col === 'tipo doc ref' || col === 'tipo ref' ||
              (tempMap['refTipoDoc'] === undefined && col.includes('tipo') && col.includes('ref'))
            ) {
              tempMap['refTipoDoc'] = idx;
            }
            // 15. CEEC / Franquicia Constructora (Art. 21 D.L. 910)
            else if (
              col === 'ceec' || col === 'credito constructora' || col === 'credito especial' || col === 'crédito constructora' || col === 'crédito especial' || col === 'franquicia constructora' || col === 'rebaja constructora' ||
              (tempMap['ceec'] === undefined && (col.includes('ceec') || (col.includes('credito') && col.includes('construct')) || (col.includes('crédito') && col.includes('construct'))))
            ) {
              tempMap['ceec'] = idx;
              score += 2;
            }
          });

          if (score >= 5 || (tempMap['rut'] !== undefined && (tempMap['neto'] !== undefined || tempMap['brutos'] !== undefined || tempMap['total'] !== undefined || tempMap['pagado'] !== undefined))) {
            headerRowIndex = i;
            headerMap = tempMap;
            break;
          }
        }

        // Sin encabezado del RCV no se adivinan columnas: se rechaza el archivo completo (la contabilidad no inventa datos)
        if (headerRowIndex === -1) {
          alert('El archivo no tiene el formato del Registro de Compras y Ventas del SII (no se encontraron las columnas de RUT, folio y montos).\n\nNo se cargó nada. Descarga el detalle desde el RCV del SII o usa "Sincronizar con SII".');
          return;
        }
        const startIndex = headerRowIndex + 1;
        const rechazadas: string[] = [];

        // Columnas de "otros impuestos" del Registro de Compras (un documento con varios impuestos ocupa varias filas)
        const idxImpuestos = columnasImpuestosRcv(headerRowIndex >= 0 ? tableRows[headerRowIndex] : []);
        const archivoTraeImpuestos = idxImpuestos.valorOtro >= 0 || idxImpuestos.sinDerecho >= 0;
        const parsedDocs: Omit<RCVDocument, 'id'>[] = [];
        let readCount = 0;
        let nulasCount = 0;
        let detectedPeriod = targetUploadPeriod;

        for (let i = startIndex; i < tableRows.length; i++) {
          const cols = tableRows[i];
          if (!cols || cols.length === 0) continue;

          //  FIN DE TABLA: Detenerse justo en la línea de Totales
          const firstCell = (cols[0] || '').toLowerCase().trim();
          const fullRowText = cols.join(' ').toLowerCase().trim();
          if (
            firstCell.startsWith('totales') || 
            firstCell.startsWith('total') || 
            firstCell.startsWith('(*)') ||
            fullRowText.startsWith('totales') || 
            fullRowText.startsWith('total') || 
            fullRowText.includes('totales*') ||
            fullRowText.startsWith('(*) los valores')
          ) {
            // Se alcanzó la fila de totales: finalizar lectura inmediatamente
            break;
          }

          // Validar folio
          const rawFolio = (headerMap['folio'] !== undefined ? cols[headerMap['folio']] : cols[0]) || '';
          if (!rawFolio.trim()) {
            continue;
          }

          //  EXCLUSIÓN DE BOLETAS NULAS / ANULADAS:
          const estadoVal = (headerMap['estado'] !== undefined ? cols[headerMap['estado']] : '').toUpperCase().trim();
          const fechaAnulacionVal = (headerMap['fechaAnulacion'] !== undefined ? cols[headerMap['fechaAnulacion']] : '').trim();

          if (
            estadoVal.includes('NULA') || 
            estadoVal.includes('ANULAD') || 
            (headerMap['fechaAnulacion'] !== undefined && fechaAnulacionVal.length > 0 && fechaAnulacionVal !== '-')
          ) {
            nulasCount++;
            continue; // NO importar documentos nulos
          }

          // RUT y folio son obligatorios: una fila sin ellos no es un documento (no se inventan)
          const rutCelda = String(cols[headerMap['rut'] ?? 4] || '').trim();
          const tipoCelda = String(headerMap['tipoDoc'] !== undefined ? cols[headerMap['tipoDoc']] : '').toLowerCase();
          const esBoletaVenta = tipoRegistro === 'Venta' && (/\b(39|41|48)\b/.test(tipoCelda) || tipoCelda.includes('boleta') || rawFolio.toUpperCase().includes('RESUMEN'));
          const rutOk = /^\d{1,3}(\.?\d{3}){1,2}-?[\dkK]$/.test(rutCelda.replace(/\s/g, '')) && rutValidoDv(rutCelda);
          if (!rutOk && !esBoletaVenta) { rechazadas.push(`fila ${i + 1}: RUT "${rutCelda || 'vacío'}" no válido`); continue; }
          if (!/\d/.test(rawFolio) && !rawFolio.toUpperCase().includes('RESUMEN')) { rechazadas.push(`fila ${i + 1}: folio "${rawFolio}" no válido`); continue; }

          readCount++;
          const rawRutEmisor = rutCelda || (tipoRegistro === 'Venta' ? '77.777.777-7' : '66.666.666-6');
          const rutEmisor = formatRut(rawRutEmisor);
          const razonSocialEmisor = cols[headerMap['razon'] ?? 5] || (tipoRegistro === 'Venta' ? 'Cliente RCV' : tipoRegistro === 'Honorarios' ? 'Prestador Honorarios' : 'Proveedor SII');
          const rawTipoDoc = (headerMap['tipoDoc'] !== undefined ? cols[headerMap['tipoDoc']] : '') || (tipoRegistro === 'Honorarios' ? 'BHE' : '33');
          const folio = rawFolio.replace(/[^0-9]/g, '') || rawFolio.trim();
          const rawFecha = (headerMap['fecha'] !== undefined ? cols[headerMap['fecha']] : cols[1]) || '';
          
          const { dateStr } = normalizeChileanDate(rawFecha, targetUploadPeriod);
          // El período tributario y contable de registro SIEMPRE es el período objetivo confirmado de carga
          const periodStr = targetUploadPeriod;
          detectedPeriod = periodStr;

          // Normalize TipoDoc to standard Chilean DTE codes
          let tipoDoc = tipoRegistro === 'Honorarios' ? 'BHE' : '33';
          let nombreTipoDoc = tipoRegistro === 'Honorarios' ? 'Boleta de Honorarios Electrónica' : 'Factura Electrónica';
          const rawTipoLower = rawTipoDoc.toLowerCase().replace(/[^0-9a-z]/g, ' ');

          if (tipoRegistro === 'Honorarios' || rawTipoLower.includes('bhe') || rawTipoLower.includes('honorario')) {
            tipoDoc = 'BHE';
            nombreTipoDoc = 'Boleta de Honorarios Electrónica';
          } else if (rawTipoLower.includes('110') || rawTipoLower.includes('factura de export') || rawTipoLower.includes('factura export') || (rawTipoLower.includes('export') && !rawTipoLower.includes('debito') && !rawTipoLower.includes('credito') && !rawTipoLower.includes('crédito') && !rawTipoLower.includes('débito'))) {
            tipoDoc = '110';
            nombreTipoDoc = 'Factura de Exportación Electrónica (110)';
          } else if (rawTipoLower.includes('111') || (rawTipoLower.includes('debito') && rawTipoLower.includes('export')) || (rawTipoLower.includes('débito') && rawTipoLower.includes('export'))) {
            tipoDoc = '111';
            nombreTipoDoc = 'Nota de Débito de Exportación (111)';
          } else if (rawTipoLower.includes('112') || (rawTipoLower.includes('credito') && rawTipoLower.includes('export')) || (rawTipoLower.includes('crédito') && rawTipoLower.includes('export'))) {
            tipoDoc = '112';
            nombreTipoDoc = 'Nota de Crédito de Exportación (112)';
          } else if (rawTipoLower.includes('101')) {
            tipoDoc = '101';
            nombreTipoDoc = 'Factura de Exportación Papel (101)';
          } else if (rawTipoLower.includes('104')) {
            tipoDoc = '104';
            nombreTipoDoc = 'Nota de Débito de Exportación (104)';
          } else if (rawTipoLower.includes('106')) {
            tipoDoc = '106';
            nombreTipoDoc = 'Nota de Crédito de Exportación (106)';
          } else if (rawTipoLower.includes('33') || rawTipoLower.includes('factura elect') || (rawTipoLower.includes('factura') && !rawTipoLower.includes('exent') && !rawTipoLower.includes('compra') && !rawTipoLower.includes('export'))) {
            tipoDoc = '33';
            nombreTipoDoc = 'Factura Electrónica';
          } else if (rawTipoLower.includes('34') || rawTipoLower.includes('exent') || rawTipoLower.includes('no afect')) {
            tipoDoc = '34';
            nombreTipoDoc = 'Factura Exenta Electrónica';
          } else if (rawTipoLower.includes('39') || rawTipoLower.includes('boleta elect') || (rawTipoLower.includes('boleta') && !rawTipoLower.includes('exent'))) {
            tipoDoc = '39';
            nombreTipoDoc = 'Boleta Electrónica';
          } else if (rawTipoLower.includes('41') || rawTipoLower.includes('boleta exent')) {
            tipoDoc = '41';
            nombreTipoDoc = 'Boleta Exenta Electrónica';
          } else if (rawTipoLower.includes('61') || rawTipoLower.includes('credito') || rawTipoLower.includes('crédito')) {
            tipoDoc = '61';
            nombreTipoDoc = 'Nota de Crédito Electrónica';
          } else if (rawTipoLower.includes('56') || rawTipoLower.includes('debito') || rawTipoLower.includes('débito')) {
            tipoDoc = '56';
            nombreTipoDoc = 'Nota de Débito Electrónica';
          } else if (rawTipoLower.includes('46') || rawTipoLower.includes('factura de compra')) {
            tipoDoc = '46';
            nombreTipoDoc = 'Factura de Compra Electrónica';
          } else if (rawTipoLower.includes('43') || rawTipoLower.includes('liquidacion') || rawTipoLower.includes('liquidación')) {
            tipoDoc = '43';
            nombreTipoDoc = 'Liquidación Factura';
          } else if (rawTipoLower.includes('914') || rawTipoLower.includes('din')) {
            tipoDoc = '914';
            nombreTipoDoc = 'Declaración de Ingreso DIN';
          } else {
            const digits = rawTipoDoc.replace(/[^0-9]/g, '');
            tipoDoc = digits || '33';
          }

          let montoNeto = parseChileanNumber(headerMap['brutos'] !== undefined ? cols[headerMap['brutos']] : (headerMap['neto'] !== undefined ? cols[headerMap['neto']] : cols[7]));
          let montoIva = parseChileanNumber(headerMap['retenido'] !== undefined ? cols[headerMap['retenido']] : (headerMap['iva'] !== undefined ? cols[headerMap['iva']] : cols[8]));
          let montoIvaNoRec = parseChileanNumber(headerMap['ivaNoRec'] !== undefined ? cols[headerMap['ivaNoRec']] : 0);
          let codIvaNoRec = headerMap['codIvaNoRec'] !== undefined ? String(cols[headerMap['codIvaNoRec']] || '').trim() : '';
          const rawTipoCompra = headerMap['tipoCompra'] !== undefined ? String(cols[headerMap['tipoCompra']] || '').trim().toLowerCase() : '';
          const impuestosFila = tipoRegistro === 'Compra' ? impuestosDeFila(cols, idxImpuestos) : [];
          let montoOtroImp = totalOtrosImpuestos(impuestosFila);
          let montoIvaUsoComun = parseChileanNumber(headerMap['ivaUsoComun'] !== undefined ? cols[headerMap['ivaUsoComun']] : 0);
          let montoExento = parseChileanNumber(headerMap['exento'] !== undefined ? cols[headerMap['exento']] : 0);
          let montoTotal = parseChileanNumber(headerMap['pagado'] !== undefined ? cols[headerMap['pagado']] : (headerMap['total'] !== undefined ? cols[headerMap['total']] : cols[9]));

          // Manejo normativo oficial SII: IVA Sin Derecho a Crédito Fiscal / IVA No Recuperable
          if (tipoRegistro === 'Compra') {
            // Supermercados NO es IVA sin derecho: es crédito con tratamiento especial (Art. 23 N° 4, F29 cód. 761/762)
            const isNoRecTipoCompra = rawTipoCompra === '5' || rawTipoCompra.includes('no rec') || rawTipoCompra.includes('sin derecho') || rawTipoCompra.includes('no acredit');
            if (isNoRecTipoCompra) {
              if (montoIvaNoRec === 0 && montoIva > 0) {
                montoIvaNoRec = montoIva;
                montoIva = 0;
              }
              if (!codIvaNoRec) {
                codIvaNoRec = '1'; // 1: No corresponde a operaciones gravadas o giro
              }
            }

            // Si el total trae más que neto + IVA + exento, la diferencia es IVA sin derecho SOLO si el IVA recuperable
            // vino en 0; si el IVA recuperable ya es el 19% del neto, la diferencia es otro impuesto (combustibles, ILA...).
            if (montoIvaNoRec === 0 && montoNeto > 0 && montoTotal > (montoNeto + montoIva + montoExento + montoOtroImp)) {
              const diff = montoTotal - (montoNeto + montoIva + montoExento + montoOtroImp);
              if (montoIva === 0 && Math.abs(diff - Math.round(montoNeto * 0.19)) <= 5) {
                montoIvaNoRec = diff;
                if (!codIvaNoRec) codIvaNoRec = '1';
              } else if (!archivoTraeImpuestos) {
                // Archivo sin las columnas de otros impuestos (formato antiguo): la diferencia queda como otros impuestos
                // sin detalle; con el CSV oficial del SII se usan sólo los valores del registro.
                montoOtroImp = diff;
              }
            }
          }

          let montoBruto = montoNeto;
          let montoRetencion = montoIva;
          let montoLiquido = montoTotal;

          // Mathematical DTE/BHE Consistency
          if (tipoRegistro === 'Honorarios' || tipoDoc === 'BHE') {
            tipoDoc = 'BHE';
            nombreTipoDoc = 'Boleta de Honorarios Electrónica';
            const yearNum = parseInt(periodStr.split('-')[0]) || 2026;
            const retentionRate = getOfficialHonorariosRate(`${yearNum}-01`) / 100; // tasa legal del año (Ley 21.133, SII)

            // Respetar boletas SIN RETENCIÓN (cuando el receptor no retiene o el líquido es igual al bruto):
            if (montoBruto > 0 && montoLiquido === montoBruto) {
              montoRetencion = 0;
            } else if (headerMap['retenido'] !== undefined && montoRetencion === 0) {
              // El archivo del SII trajo columna de retención y vino explícitamente en 0 (sin retención)
              montoRetencion = 0;
              if (montoLiquido === 0) montoLiquido = montoBruto;
            } else if (montoBruto > 0 && montoRetencion === 0 && montoLiquido === 0 && headerMap['retenido'] === undefined) {
              montoRetencion = Math.round(montoBruto * retentionRate);
              montoLiquido = montoBruto - montoRetencion;
            } else if (montoBruto > 0 && montoLiquido === 0) {
              montoLiquido = montoBruto - montoRetencion;
            } else if (montoLiquido > 0 && montoBruto === 0) {
              montoBruto = Math.round(montoLiquido / (1 - retentionRate));
              montoRetencion = montoBruto - montoLiquido;
            }

            montoNeto = montoBruto;
            montoIva = montoRetencion;
            montoTotal = montoLiquido;
            montoExento = 0;
          } else {
            const isExport = tipoDoc === '110' || tipoDoc === '111' || tipoDoc === '112' || tipoDoc === '101' || tipoDoc === '104' || tipoDoc === '106';
            const isAfecto = !isExport && (tipoDoc === '33' || tipoDoc === '30' || tipoDoc === '39' || tipoDoc === '35' || tipoDoc === '56' || tipoDoc === '61' || tipoDoc === '46');

            if (isAfecto) {
              if (montoNeto === 0 && montoIva === 0 && montoIvaNoRec === 0 && montoTotal > 0) {
                montoNeto = Math.round((montoTotal - montoExento) / 1.19);
                montoIva = (montoTotal - montoExento) - montoNeto;
              } else if (montoIva > 0 && montoNeto === 0) {
                montoNeto = Math.round(montoIva / 0.19);
                if (montoTotal === 0 || montoTotal === montoIva) {
                  montoTotal = montoNeto + montoIva + montoExento;
                }
              } else if (montoNeto > 0 && montoIva === 0 && montoIvaNoRec === 0) {
                // Solo recalcular IVA recuperable si el documento NO tiene IVA Sin Derecho a Crédito Fiscal
                montoIva = Math.round(montoNeto * 0.19);
                if (montoTotal === 0 || montoTotal === montoNeto) {
                  montoTotal = montoNeto + montoIva + montoExento;
                }
              } else if (montoTotal === 0 && (montoNeto > 0 || montoIva > 0 || montoIvaNoRec > 0 || montoExento > 0)) {
                montoTotal = montoNeto + montoIva + montoIvaNoRec + montoExento;
              } else if (montoTotal > 0 && montoTotal < (montoNeto + montoIva + montoExento)) {
                // Franquicia CEEC (Art. 21 D.L. 910 Constructora) u otra retención
                montoRetencion = (montoNeto + montoIva + montoExento) - montoTotal;
              }
            } else {
              montoIva = 0;
              if (montoExento === 0 && (montoTotal > 0 || montoNeto > 0)) {
                montoExento = montoTotal || montoNeto;
              }
              if (montoTotal === 0) {
                montoTotal = montoExento;
              }
            }
          }

          // Coherencia: el IVA sin derecho a crédito no puede contarse también como IVA crédito
          if (tipoRegistro === 'Compra' && montoIvaNoRec > 0) {
            montoIva = ivaCreditoCoherente({ tipoRegistro, montoNeto, montoIva, montoExento, montoTotal, montoIvaNoRecuperable: montoIvaNoRec });
          }

          // Detección de referencia para Notas de Crédito / Débito (Folio de la factura que corrigen, rebajan o anulan)
          const rawRefFolio = (headerMap['refFolio'] !== undefined ? cols[headerMap['refFolio']] : '') || '';
          const refFolioClean = rawRefFolio ? String(rawRefFolio).replace(/[^0-9]/g, '').trim() : '';
          const refFolioOrig = refFolioClean || undefined;

          const rawRefTipoDoc = (headerMap['refTipoDoc'] !== undefined ? cols[headerMap['refTipoDoc']] : '') || '';
          const refTipoDocOrig = rawRefTipoDoc ? String(rawRefTipoDoc).trim() : undefined;

          // Franquicia Crédito Especial Empresas Constructoras (CEEC Art. 21 D.L. 910)
          const isConstructoraCompany = Boolean(
            company.isEmpresaConstructora ||
            rcvParams?.isEmpresaConstructora ||
            (company.razonSocial && (company.razonSocial.toUpperCase().includes('CONSTRUCTORA') || company.razonSocial.toUpperCase().includes('CONSTRUCCION') || company.razonSocial.toUpperCase().includes('CONSTRUCCIÓN'))) ||
            (company.name && (company.name.toUpperCase().includes('CONSTRUCTORA') || company.name.toUpperCase().includes('CONSTRUCCION') || company.name.toUpperCase().includes('CONSTRUCCIÓN'))) ||
            (company.giro && (company.giro.toUpperCase().includes('CONSTRUCTORA') || company.giro.toUpperCase().includes('CONSTRUCCION') || company.giro.toUpperCase().includes('EDIFICACION') || company.giro.toUpperCase().includes('OBRAS')))
          );

          let parsedCeec = headerMap['ceec'] !== undefined ? parseChileanNumber(cols[headerMap['ceec']]) : 0;
          if (parsedCeec === 0 && tipoRegistro === 'Venta' && (isConstructoraCompany || (montoTotal > 0 && montoTotal < (montoNeto + montoIva + montoExento)))) {
            const expectedSum = montoNeto + montoIva + montoExento;
            if (montoTotal > 0 && montoTotal < expectedSum) {
              parsedCeec = expectedSum - montoTotal;
            }
          }

          // Mismo documento en otra fila (otro impuesto adicional): se suma su impuesto al detalle, sin duplicar el documento
          if (tipoRegistro === 'Compra') {
            const previo = parsedDocs.find(p => p.tipoRegistro === 'Compra' && p.tipoDoc === tipoDoc && p.folio === folio && cleanRutForMatch(p.rutEmisor || '') === cleanRutForMatch(rutEmisor));
            if (previo) {
              let lista = previo.otrosImpuestos || [];
              for (const imp of impuestosFila) lista = agregarOtroImpuesto(lista, imp);
              previo.otrosImpuestos = lista;
              previo.montoOtrosImpuestos = totalOtrosImpuestos(lista);
              continue;
            }
          }

          const docRutEmisor = tipoRegistro === 'Venta' ? (company.rut || '76.000.000-0') : rutEmisor;
          const docRazonSocialEmisor = tipoRegistro === 'Venta' ? (company.name || company.razonSocial || 'Empresa') : razonSocialEmisor;
          const docRutReceptor = tipoRegistro === 'Venta' ? (rutEmisor || '76.000.000-0') : (company.rut || '76.000.000-0');
          const docRazonSocialReceptor = tipoRegistro === 'Venta' ? (razonSocialEmisor || 'Cliente') : (company.name || company.razonSocial || 'Empresa');

          parsedDocs.push({
            tipoRegistro,
            period: periodStr,
            rutEmisor: docRutEmisor,
            razonSocialEmisor: docRazonSocialEmisor,
            rutReceptor: docRutReceptor,
            razonSocialReceptor: docRazonSocialReceptor,
            tipoDoc,
            nombreTipoDoc,
            folio,
            fechaEmision: dateStr,
            date: dateStr,
            montoNeto,
            montoIva,
            montoIvaNoRecuperable: montoIvaNoRec > 0 ? montoIvaNoRec : 0,
            codigoIvaNoRec: codIvaNoRec || undefined,
            montoIvaUsoComun: montoIvaUsoComun > 0 ? montoIvaUsoComun : 0,
            montoOtrosImpuestos: montoOtroImp > 0 ? montoOtroImp : 0,
            ...(impuestosFila.length ? { otrosImpuestos: impuestosFila.reduce((l, x) => agregarOtroImpuesto(l, x), [] as NonNullable<RCVDocument['otrosImpuestos']>) } : {}),
            ...(tipoRegistro === 'Compra' && idxImpuestos.ivaNoRetenido >= 0 && numeroRcv(cols[idxImpuestos.ivaNoRetenido]) > 0 ? { montoIvaNoRetenido: numeroRcv(cols[idxImpuestos.ivaNoRetenido]) } : {}),
            tipoCompra: tipoRegistro === 'Compra' ? (normalizarTipoCompra(rawTipoCompra) || 'Giro') : undefined,
            montoExento,
            montoTotal,
            montoBruto,
            montoRetencion,
            montoLiquido,
            montoCeec: parsedCeec > 0 ? parsedCeec : 0,
            isConstructoraCeec: parsedCeec > 0,
            ...(refFolioOrig ? { refFolioOrig } : {}),
            ...(refTipoDocOrig ? { refTipoDocOrig } : {}),
            estadoContabilizado: false
          });
        }

        if (rechazadas.length > 0) {
          alert(`Se omitieron ${rechazadas.length} fila(s) que no son documentos válidos (sin RUT o folio):\n\n${rechazadas.slice(0, 10).join('\n')}${rechazadas.length > 10 ? '\n…' : ''}`);
        }
        if (parsedDocs.length === 0) {
          if (nulasCount > 0) {
            alert(`No se importaron documentos porque todas las boletas del archivo (${nulasCount}) se encuentran en estado NULA o ANULADA.`);
          } else {
            alert('No se encontraron registros válidos en el archivo. Por favor verifica que el archivo contenga las columnas estándar del SII.');
          }
          return;
        }

        // Process batch and save to Firestore
        let loaded = 0;
        let duplicates = 0;
        let newAuxCount = 0;
        let impuestosCompletados = 0;

        const currentAuxSnap = await getDocs(collection(companyRef, 'auxiliaries'));
        const currentAuxs = currentAuxSnap.docs.map(d => ({ id: d.id, ...d.data() } as Auxiliary));

        const currentRcvSnap = await getDocs(collection(companyRef, 'rcvDocuments'));
        const currentRcvs = currentRcvSnap.docs.map(d => ({ id: d.id, ...d.data() } as RCVDocument));

        const userUid = auth.currentUser?.uid || 'import-rcv';
        const userEmail = auth.currentUser?.email || '';
        const nowIso = new Date().toISOString();

        const cleanCompRut = (company.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();

        for (const item of parsedDocs) {
          const isVenta = item.tipoRegistro === 'Venta';
          const targetCounterPartyRut = isVenta ? (item.rutReceptor || '') : (item.rutEmisor || '');
          const targetCounterPartyName = isVenta ? (item.razonSocialReceptor || '') : (item.razonSocialEmisor || '');
          const cleanItemRut = targetCounterPartyRut.replace(/[^0-9kK]/g, '').toUpperCase();
          
          // Tratamiento especial boletas de venta: Siempre pisar y dejar solo la última del período
          const isBoleta = isVenta && (
            item.tipoDoc === '39' || item.tipoDoc === '41' || 
            String(item.folio).includes('RESUMEN') || item.isBoletaResumen || 
            String(item.nombreTipoDoc || '').toLowerCase().includes('boleta')
          );
          if (isBoleta) {
            const oldBoletas = currentRcvs.filter(ex => 
              ex.period === item.period && ex.tipoRegistro === 'Venta' &&
              (ex.tipoDoc === '39' || ex.tipoDoc === '41' || String(ex.folio).includes('RESUMEN') || ex.isBoletaResumen || String(ex.nombreTipoDoc || '').toLowerCase().includes('boleta'))
            );
            for (const ob of oldBoletas) {
              try {
                await deleteDoc(doc(companyRef, 'rcvDocuments', ob.id));
              } catch (e) {
                console.warn(e);
              }
              const idx = currentRcvs.findIndex(c => c.id === ob.id);
              if (idx >= 0) currentRcvs.splice(idx, 1);
            }
          }

          const isDuplicate = currentRcvs.some(
            ex => {
              const exCounter = isVenta ? (ex.rutReceptor || '') : (ex.rutEmisor || '');
              const cleanExParty = cleanRutForMatch(exCounter);
              const cleanExTipo = normalizeTipoDocCode(ex.tipoDoc || (ex as any).tipoDocumento);
              const cleanItemTipo = normalizeTipoDocCode(item.tipoDoc);
              const cleanExFol = cleanFolioNumber(ex.folio);
              const cleanItemFol = cleanFolioNumber(item.folio);
              const exPeriod = ex.period || (ex.fechaEmision ? ex.fechaEmision.slice(0, 7) : '');
              const itemPeriod = item.period || (item.fechaEmision ? item.fechaEmision.slice(0, 7) : '');
              return cleanExParty === cleanItemRut && 
                     cleanExTipo === cleanItemTipo && 
                     cleanExFol === cleanItemFol &&
                     (exPeriod === itemPeriod || !exPeriod || !itemPeriod);
            }
          );

          if (isDuplicate) {
            duplicates++;
            // Si el registro del SII trae el detalle de otros impuestos, se completa en el documento ya cargado
            const ex = currentRcvs.find(e => !e.id.startsWith('tmp_') && cleanRutForMatch(e.rutEmisor) === cleanItemRut && normalizeTipoDocCode(e.tipoDoc) === normalizeTipoDocCode(item.tipoDoc) && cleanFolioNumber(e.folio) === cleanFolioNumber(item.folio) && e.tipoRegistro === item.tipoRegistro);
            const cambios = ex ? completarImpuestosExistente(ex, item) : null;
            if (ex && cambios) {
              try { await updateDoc(doc(companyRef, 'rcvDocuments', ex.id), cambios); impuestosCompletados++; } catch (e) { console.warn(e); }
            }
            continue;
          }

          // Auto-registro en Maestro de Auxiliares:
          // NUNCA registrar a la propia empresa emisora (CENFOCAL) como cliente/deudor de sus propias facturas
          const isSelfRut = cleanItemRut === cleanCompRut;
          const isGenericRut = ['666666666', '111111111', '555555555', '777777777'].includes(cleanItemRut);
          const isCandidateValidRut = cleanItemRut.length >= 7 && cleanItemRut.length <= 10 && 
            !isSelfRut && !isGenericRut &&
            !/^(TOTAL|TOTALES|FECHA|ESTADO|RUT|BRUTO|NETO|IVA|PAGADO|RETENCION|SOC)/i.test(targetCounterPartyRut.trim()) &&
            !/\d{4}-\d{2}-\d{2}/.test(targetCounterPartyRut.trim()) &&
            !/\d{2}\/\d{2}\/\d{4}/.test(targetCounterPartyRut.trim());

          if (cleanItemRut && isCandidateValidRut) {
            let aux = currentAuxs.find(a => cleanRutForMatch(a.rut) === cleanItemRut);
            const targetRole = isVenta ? 'Deudor' : 'Acreedor';

            if (!aux) {
              const newAuxData = {
                rut: formatRut(targetCounterPartyRut),
                name: targetCounterPartyName || (isVenta ? 'Cliente DTE' : 'Proveedor DTE'),
                role: targetRole as 'Deudor' | 'Acreedor',
                estado: 'Activo' as const,
                defaultDebtorAccountIds: [],
                defaultCreditorAccountIds: [],
                createdBy: userUid,
                createdByUserEmail: userEmail,
                creationMode: 'IMPORTACION_RCV' as const,
                createdAt: nowIso,
                lastModifiedBy: userUid,
                lastModifiedAt: nowIso
              };
              // Maestro de RUT: una sola ficha por RUT (servicios/maestroRut.ts)
              const auxRef = await asegurarEnMaestro({ studyId, companyId: company.id }, newAuxData as any);
              aux = { id: auxRef.id, ...newAuxData };
              currentAuxs.push(aux);
              newAuxCount++;
            } else if (aux.role !== targetRole && aux.role !== 'Ambos') {
              await setDoc(doc(companyRef, 'auxiliaries', aux.id), {
                role: 'Ambos',
                lastModifiedBy: userUid,
                lastModifiedAt: nowIso
              }, { merge: true });
              aux.role = 'Ambos';
            }
          }

          const rcvDocWithAudit = {
            ...item,
            rutEmisor: formatRut(item.rutEmisor || (isVenta ? company.rut : '66.666.666-6')),
            razonSocialEmisor: item.razonSocialEmisor || (isVenta ? (company.name || company.razonSocial || 'Empresa') : 'Proveedor/Emisor'),
            rutReceptor: formatRut(item.rutReceptor || (isVenta ? '66.666.666-6' : (company.rut || '76.000.000-0'))),
            razonSocialReceptor: item.razonSocialReceptor || (isVenta ? 'Cliente DTE' : (company.name || company.razonSocial || 'Empresa')),
            createdBy: userUid,
            createdByUserEmail: userEmail,
            creationMode: 'IMPORTACION_RCV' as const,
            origenDocumento: 'RCV_SII' as const,
            createdAt: nowIso,
            lastModifiedBy: userUid,
            lastModifiedAt: nowIso
          };

          // Sanitizar el objeto para que NINGÚN campo sea undefined en Firestore
          const cleanDocToSave = Object.fromEntries(
            Object.entries(rcvDocWithAudit).filter(([_, v]) => v !== undefined)
          );

          const docRef = await addDoc(collection(companyRef, 'rcvDocuments'), cleanDocToSave);
          currentRcvs.push({ ...cleanDocToSave, id: docRef.id } as RCVDocument);
          loaded++;
        }

        // Audit Logging
        logAuditEvent({
          userId: userUid,
          userEmail: userEmail,
          studyId,
          companyId: company.id,
          action: 'IMPORTACION_MASIVA',
          module: tipoRegistro === 'Venta' ? 'RCV_VENTAS' : tipoRegistro === 'Honorarios' ? 'RCV_HONORARIOS' : 'RCV_COMPRAS',
          details: `Importación RCV ${tipoRegistro} (${loaded} vigentes guardados, ${nulasCount} nulos excluidos, período ${detectedPeriod}) en ${company.name}`,
          metadata: {
            tipoRegistro,
            periodo: detectedPeriod,
            documentosLeidos: readCount,
            documentosCargados: loaded,
            boletasNulasExcluidas: nulasCount,
            duplicados: duplicates,
            nuevosAuxiliares: newAuxCount
          }
        });

        setRcvImportSummary({
          read: readCount,
          loaded,
          duplicates,
          newAuxiliaries: newAuxCount
        } as any);

        const summaryMsg = `¡Importación de ${tipoRegistro === 'Honorarios' ? 'Honorarios (BHE)' : tipoRegistro === 'Venta' ? 'Ventas' : 'Compras'} completada con éxito!\n\n` +
          `• Documentos vigentes importados: ${loaded}\n` +
          (nulasCount > 0 ? `• Boletas NULAS / ANULADAS excluidas: ${nulasCount}\n` : '') +
          (duplicates > 0 ? `• Documentos duplicados omitidos: ${duplicates}\n` : '') +
          (impuestosCompletados > 0 ? `• Documentos ya cargados a los que se agregó el detalle de otros impuestos del SII: ${impuestosCompletados}\n` : '') +
          `• Nuevos auxiliares creados: ${newAuxCount}\n` +
          `• Período fiscal asignado: ${targetUploadPeriod}`;

        alert(summaryMsg);

        await fetchData();
        e.target.value = '';
      } catch (err: any) {
        console.error("Error parsing file:", err);
        alert('Error al procesar archivo: ' + err.message);
      }
    };

    if (isExcelFile) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file, 'ISO-8859-1');
    }
  };

  // Eliminar cualquier documento de prueba / ficticio remanente de la base de datos
  const handlePurgeAllDemoDocs = async () => {
    try {
      setIsRescatandoRcvApi(true);
      const rcvSnap = await getDocs(collection(companyRef, 'rcvDocuments'));
      const demoDocs = rcvSnap.docs.filter(d => {
        const data = d.data();
        return (
          d.id.startsWith('RCV_DEMO_') ||
          data.id?.startsWith('RCV_DEMO_') ||
          data.source === 'DEMO' ||
          (data.period === '2026-01' && ['96.800.570-7', '96.806.980-2', '96.792.430-K', '16.789.012-3'].includes(data.rutEmisor) && ['45892', '128904', '34091', '15'].includes(String(data.folio))) ||
          (data.period === '2026-01' && data.tipoRegistro === 'Venta' && String(data.folio) === '101' && data.montoTotal === 2915500)
        );
      });

      for (const d of demoDocs) {
        await deleteDoc(doc(companyRef, 'rcvDocuments', d.id));
      }

      await fetchData();
      alert(`Base de datos depurada:\n\nSe eliminaron exitosamente ${demoDocs.length} registros ficticios/de prueba. Ahora la empresa cuenta únicamente con registros 100% reales.`);
    } catch (err: any) {
      console.error("Error purgando datos demo:", err);
      alert('Error al depurar documentos: ' + err.message);
    } finally {
      setIsRescatandoRcvApi(false);
    }
  };

  // Direct API sync for RCV Compras, Ventas and Honorarios from Facturador SII
  const handleRescatarRcvApi = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede ejecutar acciones de rescate.');
      return;
    }

    if (!selectedRcvPeriod) {
      alert('Por favor selecciona un período (Año-Mes) para rescatar el RCV y las Boletas de Honorarios.');
      return;
    }

    const periodCheck = checkIsPeriodClosed(selectedRcvPeriod);
    if (periodCheck.isClosed) {
      alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nPara rescatar e importar documentos en este mes, debes abrir el período en 'Configuraciones > Períodos Contables'.`);
      return;
    }

    const [yearStr, monthStr] = selectedRcvPeriod.split('-');


    // GEST_OK: Confirmación explícita de período antes de sincronizar
    const confirmSync = window.confirm(
      `Confirmación de Sincronización SII:\n\n` +
      `Se rescatarán documentos para el período tributario [${selectedRcvPeriod}].\n\n` +
      `¿Es correcto este período de proceso?`
    );
    if (!confirmSync) return;

    setIsRescatandoRcvApi(true);
    try {
      // Una sola puerta al SII (conector de la base común). El servidor resuelve las claves cifradas y,
      // si el SII no responde, usa SimpleAPI como respaldo. La pantalla no decide caminos.
      const data: any = await siiRcv({ studyId, companyId: company.id, year: parseInt(yearStr, 10), month: parseInt(monthStr, 10) });
      if (data.respaldo) console.warn(`RCV obtenido por respaldo ${data.respaldo}: ${data.motivoRespaldo}`);

      if (!data.success && data.needsCertificate) {
        setShowManualUpload(true);
      }

      if (!data.success) {
        if (data.needsCertificate) {
          alert(`Certificado Digital Requerido para Sincronización Automática:\n\n${data.error}\n\nPara consultar automáticamente vía API del SII, la empresa debe tener configurado su Certificado Digital (.pfx).\n\nAlternativamente, puede cargar directamente los archivos oficiales descargados del portal del SII usando el botón "Cargar archivos (Excel/CSV)".`);
          return;
        }
        alert(`No se pudo rescatar el RCV desde el SII:\n\n${data.error || 'No se pudo completar el rescate.'}`);
        return;
      }

      const fetchedDocs = data.documents || [];
      if (fetchedDocs.length === 0 && data.apiErrors?.length) {
        alert(`No se pudo descargar el período ${selectedRcvPeriod} desde el SII.\n\n${data.apiErrors.join('\n')}\n\nIntenta nuevamente en unos minutos o usa "Cargar archivos (Excel/CSV)".`);
        return;
      }
      if (fetchedDocs.length === 0) {
        alert(data.message || `Solicitud enviada a la API del SII con éxito para el período ${selectedRcvPeriod}.\n\nNo se encontraron nuevos documentos de Compras, Ventas u Honorarios en dicho período.`);
        return;
      }

      // Read current RCV docs from Firestore to prevent duplicates and detect previous boletas
      const currentRcvSnap = await getDocs(collection(companyRef, 'rcvDocuments'));
      const existingKeys = new Set(
        currentRcvSnap.docs.map(d => {
          const docData = d.data();
          const party = docData.tipoRegistro === 'Venta' 
            ? (docData.rutReceptor || docData.rutEmisor || '') 
            : (docData.rutEmisor || '');
          const cleanParty = cleanRutForMatch(party);
          const cleanTipo = normalizeTipoDocCode(docData.tipoDocumento || docData.tipoDoc);
          const cleanFol = cleanFolioNumber(docData.folio);
          const cleanPer = docData.period || (docData.fechaEmision ? docData.fechaEmision.slice(0, 7) : '');
          return `${docData.tipoRegistro || 'Compra'}_${cleanParty}_${cleanTipo}_${cleanFol}_${cleanPer}`;
        })
      );

      // --- LOGICA DE PISADO DE BOLETAS DE VENTA ---
      // Las boletas de venta (resúmenes acumulados tipo 39/41 o folios RESUMEN-) deben pisar/borrar
      // las descargas anteriores del mismo período para que no se dupliquen o tripliquen al sincronizar varias veces.
      const fetchedBoletas = fetchedDocs.filter(d => 
        (d.tipoRegistro === 'Venta' || !d.tipoRegistro) && (
          String(d.tipoDocumento || d.tipoDoc) === '39' ||
          String(d.tipoDocumento || d.tipoDoc) === '41' ||
          String(d.folio).includes('RESUMEN') ||
          d.isBoletaResumen ||
          String(d.nombreTipoDoc || '').toLowerCase().includes('boleta')
        )
      );

      let boletasPisadasCount = 0;
      if (fetchedBoletas.length > 0) {
        // Encontrar boletas ya existentes en Firestore para este período
        const existingBoletaDocs = currentRcvSnap.docs.filter(d => {
          const docData = d.data();
          const p = docData.period || '';
          const tDoc = String(docData.tipoDocumento || docData.tipoDoc || '');
          const fol = String(docData.folio || '');
          const nom = String(docData.nombreTipoDoc || '').toLowerCase();
          const isVenta = docData.tipoRegistro === 'Venta' || (!docData.tipoRegistro && ['39', '41'].includes(tDoc));
          return (
            p === selectedRcvPeriod &&
            isVenta &&
            (tDoc === '39' || tDoc === '41' || fol.includes('RESUMEN') || docData.isBoletaResumen || nom.includes('boleta'))
          );
        });

        for (const oldBoletaDoc of existingBoletaDocs) {
          await deleteDoc(doc(companyRef, 'rcvDocuments', oldBoletaDoc.id));
          const oldData = oldBoletaDoc.data();
          const oldParty = oldData.tipoRegistro === 'Venta' 
            ? (oldData.rutReceptor || oldData.rutEmisor || '') 
            : (oldData.rutEmisor || '');
          // misma clave que se usa para detectar duplicados (si no, el resumen nuevo se saltaba como "duplicado")
          const oldPer = oldData.period || (oldData.fechaEmision ? String(oldData.fechaEmision).slice(0, 7) : '');
          existingKeys.delete(`${oldData.tipoRegistro || 'Compra'}_${cleanRutForMatch(oldParty)}_${normalizeTipoDocCode(oldData.tipoDocumento || oldData.tipoDoc)}_${cleanFolioNumber(oldData.folio)}_${oldPer}`);
          boletasPisadasCount++;
        }
      }

      // Read current Auxiliaries to auto-register new suppliers and customers
      const currentAuxSnap = await getDocs(collection(companyRef, 'auxiliaries'));
      const currentAuxs = currentAuxSnap.docs.map(d => ({ id: d.id, ...d.data() } as Auxiliary));

      let loadedCount = 0;
      let duplicateCount = 0;
      let impuestosCompletadosApi = 0;
      let newAuxCount = 0;
      const nuevosAuxPorTipo = { Proveedores: 0, Clientes: 0, Honorarios: 0 };
      const nuevosDocsPorTipo = { Compras: 0, Ventas: 0, Honorarios: 0 };

      const userUid = auth.currentUser?.uid || 'import-api-sii';
      const userEmail = auth.currentUser?.email || '';
      const nowIso = new Date().toISOString();
      const cleanCompRut = (company.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
      const cleanCompRutWithDash = company.rut.includes('-') ? company.rut : `${company.rut.slice(0, -1)}-${company.rut.slice(-1)}`;

      for (let item of fetchedDocs) {
        const itemTipoDoc = String(item.tipoDocumento || item.tipoDoc || '33').trim();
        const itemFolio = String(item.folio || '0').trim();
        const docPeriod = item.period || selectedRcvPeriod;
        if (item.tipoRegistro === 'Honorario') item = normalizarHonorario(item);
        const tipoReg = item.tipoRegistro || (['33', '34', '52', '56'].includes(itemTipoDoc) ? 'Compra' : ['BH', 'BHR'].includes(itemTipoDoc) ? 'Honorarios' : 'Venta');
        
        const isVenta = tipoReg === 'Venta';
        const isBoleta = itemTipoDoc === '39' || itemTipoDoc === '41' || String(itemFolio).includes('RESUMEN') || item.isBoletaResumen || String(item.nombreTipoDoc || '').toLowerCase().includes('boleta');

        // Para Ventas: el Emisor SIEMPRE es la Empresa. El Receptor SIEMPRE es el Cliente (o Clientes Varios si es Boleta).
        // NUNCA debe colocarse la empresa emisora como receptor/cliente de su propia factura.
        let rutEmisorDoc = '';
        let razonEmisorDoc = '';
        let rutReceptorDoc = '';
        let razonReceptorDoc = '';

        if (isVenta) {
          rutEmisorDoc = cleanCompRutWithDash;
          razonEmisorDoc = company.name || 'EMPRESA EMISORA';

          if (isBoleta) {
            rutReceptorDoc = '66.666.666-6';
            razonReceptorDoc = item.razonSocialReceptor || (String(itemFolio).includes('RESUMEN') ? `Clientes Varios (${String(itemFolio).replace(/[^0-9]/g, '') || ''} Boletas)` : 'Clientes Varios (Boletas de Venta)');
          } else {
            // Factura u otro documento de venta emitido a cliente
            const rawClientRut = (item.rutReceptor || item.rutCliente || item.rutComprador || (item.rut && item.rut.replace(/[^0-9kK]/g, '').toUpperCase() !== cleanCompRut ? item.rut : '') || '').trim();
            const isSelfRut = rawClientRut && rawClientRut.replace(/[^0-9kK]/g, '').toUpperCase() === cleanCompRut;
            rutReceptorDoc = (!isSelfRut && rawClientRut) ? rawClientRut : '76.000.000-0';

            const rawClientName = (item.razonSocialReceptor || item.razonSocialCliente || item.razonSocial || '').trim();
            const isSelfName = rawClientName && rawClientName.toUpperCase() === (company.name || '').trim().toUpperCase();
            razonReceptorDoc = (!isSelfName && rawClientName) ? rawClientName : 'CLIENTE FACTURA';
          }
        } else {
          // Compra u Honorarios: el Emisor es el Proveedor o Prestador, el Receptor es la Empresa
          rutEmisorDoc = (item.rutEmisor || item.rut || '11.111.111-1').trim();
          razonEmisorDoc = (item.razonSocialEmisor || item.razonSocial || item.nombrePrestador || 'PROVEEDOR DTE').trim();
          rutReceptorDoc = cleanCompRutWithDash;
          razonReceptorDoc = company.name || 'EMPRESA RECEPTORA';
        }

        rutEmisorDoc = formatRut(rutEmisorDoc);
        rutReceptorDoc = formatRut(rutReceptorDoc);

        // Clave de duplicidad precisa normalizada
        const cleanPartyForDuplicity = isVenta ? cleanRutForMatch(rutReceptorDoc) : cleanRutForMatch(rutEmisorDoc);
        const cleanTipo = normalizeTipoDocCode(itemTipoDoc);
        const cleanFol = cleanFolioNumber(itemFolio);
        const key = `${tipoReg}_${cleanPartyForDuplicity}_${cleanTipo}_${cleanFol}_${docPeriod}`;
        if (existingKeys.has(key)) {
          duplicateCount++;
          // Documento ya cargado: si el SII trae el detalle de otros impuestos, se completa
          if (tipoReg === 'Compra' && Array.isArray(item.otrosImpuestos) && item.otrosImpuestos.length) {
            const exSnap = currentRcvSnap.docs.find(d => {
              const x = d.data();
              const per = x.period || (x.fechaEmision ? String(x.fechaEmision).slice(0, 7) : '');
              return (x.tipoRegistro || 'Compra') === 'Compra' && cleanRutForMatch(x.rutEmisor || '') === cleanPartyForDuplicity && normalizeTipoDocCode(x.tipoDocumento || x.tipoDoc) === cleanTipo && cleanFolioNumber(x.folio) === cleanFol && per === docPeriod;
            });
            const cambios = exSnap ? completarImpuestosExistente({ ...(exSnap.data() as any), tipoRegistro: 'Compra' }, item) : null;
            if (exSnap && cambios) {
              try { await updateDoc(doc(companyRef, 'rcvDocuments', exSnap.id), cambios); impuestosCompletadosApi++; } catch (e) { console.warn(e); }
            }
          }
          continue;
        }

        // --- AUTO-REGISTRO DE NUEVOS AUXILIARES (PROVEEDORES / CLIENTES / PRESTADORES) ---
        let targetRut = isVenta ? rutReceptorDoc : rutEmisorDoc;
        let targetName = isVenta ? razonReceptorDoc : razonEmisorDoc;
        let targetRole: 'Deudor' | 'Acreedor' = isVenta ? 'Deudor' : 'Acreedor';

        const cleanTargetRut = targetRut.replace(/[^0-9kK]/g, '').toUpperCase();
        const isGenericRut = ['666666666', '111111111', '555555555', '777777777', '888888888', '999999999'].includes(cleanTargetRut);

        if (cleanTargetRut && cleanTargetRut.length >= 7 && cleanTargetRut !== cleanCompRut && !isGenericRut) {
          const existingAux = currentAuxs.find(a => (a.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() === cleanTargetRut);
          if (!existingAux) {
            const newAuxData: Omit<Auxiliary, 'id'> = {
              rut: targetRut,
              name: targetName || (targetRole === 'Deudor' ? 'CLIENTE DTE' : 'PROVEEDOR DTE'),
              role: targetRole,
              estado: 'Activo',
              defaultDebtorAccountIds: [],
              defaultCreditorAccountIds: [],
              createdBy: userUid,
              createdByUserEmail: userEmail,
              creationMode: 'IMPORTACION_RCV',
              createdAt: nowIso,
              lastModifiedBy: userUid,
              lastModifiedAt: nowIso
            };
            // Maestro de RUT: una sola ficha por RUT (servicios/maestroRut.ts)
            const auxRef = await asegurarEnMaestro({ studyId, companyId: company.id }, newAuxData as any);
            currentAuxs.push({ id: auxRef.id, ...newAuxData });
            newAuxCount++;
            nuevosAuxPorTipo[tipoReg === 'Honorarios' ? 'Honorarios' : isVenta ? 'Clientes' : 'Proveedores']++;
          } else if (existingAux.role !== targetRole && existingAux.role !== 'Ambos') {
            await setDoc(doc(companyRef, 'auxiliaries', existingAux.id), {
              role: 'Ambos',
              lastModifiedBy: userUid,
              lastModifiedAt: nowIso
            }, { merge: true });
            existingAux.role = 'Ambos';
          }
        }

        const cleanRcv: RCVDocument = {
          id: `RCV_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          period: docPeriod,
          tipoRegistro: tipoReg,
          tipoDocumento: itemTipoDoc,
          tipoDoc: itemTipoDoc,
          nombreTipoDoc: item.nombreTipoDoc || (itemTipoDoc === '33' ? 'Factura Electrónica' : itemTipoDoc === '34' ? 'Factura Exenta' : itemTipoDoc === '39' ? 'Boleta Electrónica' : itemTipoDoc === '61' ? 'Nota de Crédito' : 'Documento DTE'),
          folio: itemFolio,
          rutEmisor: rutEmisorDoc,
          razonSocialEmisor: razonEmisorDoc,
          rutReceptor: rutReceptorDoc,
          razonSocialReceptor: razonReceptorDoc,
          fechaEmision: item.fechaEmision || `${docPeriod}-01`,
          montoNeto: Number(item.montoNeto) || 0,
          montoIva: Number(item.montoIva) || 0,
          montoExento: Number(item.montoExento) || 0,
          montoTotal: Number(item.montoTotal) || 0,
          montoBruto: item.montoBruto !== undefined ? Number(item.montoBruto) : (tipoReg === 'Honorarios' ? (Number(item.montoNeto) || Number(item.montoTotal) || 0) : undefined),
          montoRetencion: item.montoRetencion !== undefined ? Number(item.montoRetencion) : (tipoReg === 'Honorarios' ? Number(item.montoIva) : undefined),
          montoLiquido: item.montoLiquido !== undefined ? Number(item.montoLiquido) : (tipoReg === 'Honorarios' ? (Number(item.montoTotal) || Number(item.montoNeto) || 0) : undefined),
          ...(tipoReg === 'Compra' ? {
            tipoCompra: normalizarTipoCompra(item.tipoCompra) || 'Giro',
            montoIvaNoRecuperable: Number(item.montoIvaNoRecuperable) || 0,
            ...(item.codigoIvaNoRec ? { codigoIvaNoRec: String(item.codigoIvaNoRec) } : {}),
            montoIvaActivoFijo: Number(item.montoIvaActivoFijo) || 0,
            montoIvaUsoComun: Number(item.montoIvaUsoComun) || 0,
            montoOtrosImpuestos: Number(item.montoOtrosImpuestos) || 0,
            ...(Array.isArray(item.otrosImpuestos) && item.otrosImpuestos.length ? { otrosImpuestos: item.otrosImpuestos } : {}),
            ...(Number(item.montoIvaNoRetenido) > 0 ? { montoIvaNoRetenido: Number(item.montoIvaNoRetenido) } : {}),
          } : {}),
          estado: 'Vigente',
          estadoContabilizado: false,
          createdBy: userUid,
          createdByUserEmail: userEmail,
          creationMode: 'IMPORTACION_RCV' as const,
          createdAt: nowIso,
          lastModifiedBy: userUid,
          lastModifiedAt: nowIso,
          source: 'SII_API',
          origenDocumento: 'RCV_SII' as const
        };

        const safeCleanRcv = Object.fromEntries(
          Object.entries(cleanRcv).filter(([_, v]) => v !== undefined)
        );

        await addDoc(collection(companyRef, 'rcvDocuments'), safeCleanRcv);
        existingKeys.add(key);
        loadedCount++;
        nuevosDocsPorTipo[tipoReg === 'Honorarios' ? 'Honorarios' : isVenta ? 'Ventas' : 'Compras']++;
      }

      await fetchData();

      // XML de los documentos (para verlos en PDF): se descargan solos en segundo plano y quedan guardados en Gest_OK
      descargarXmlEnSegundoPlano(fetchedDocs, selectedRcvPeriod).finally(() => {
        const [y, m] = selectedRcvPeriod.split('-').map(Number);
        if ((fetchedDocs || []).some((d: any) => d.tipoRegistro === 'Honorarios')) descargarBoletasPdf(y, m, m);
      });

      alert(
        `Rescate RCV + Honorarios exitoso\n\n` +
        `• Período rescatado: ${selectedRcvPeriod.split('-').reverse().join('/')}\n` +
        `• Nuevos documentos guardados: ${loadedCount} (Compras ${nuevosDocsPorTipo.Compras} · Ventas ${nuevosDocsPorTipo.Ventas} · Honorarios ${nuevosDocsPorTipo.Honorarios})\n` +
        (boletasPisadasCount > 0 ? `• Boletas de descarga anterior pisadas y actualizadas: ${boletasPisadasCount} (se reemplazaron por el nuevo resumen oficial acumulado)\n` : '') +
        `• Nuevos auxiliares: ${newAuxCount}\n` +
        `   – Proveedores: ${nuevosAuxPorTipo.Proveedores}\n` +
        `   – Clientes: ${nuevosAuxPorTipo.Clientes}\n` +
        `   – Honorarios: ${nuevosAuxPorTipo.Honorarios}\n` +
        `• Duplicados ya existentes omitidos: ${duplicateCount}\n` +
        (impuestosCompletadosApi > 0 ? `• Documentos ya cargados a los que se agregó el detalle de otros impuestos: ${impuestosCompletadosApi}\n` : '') +
        (data.message ? `\nDetalle: ${data.message}\n` : '') +
        (data.apiErrors?.length ? `\nATENCIÓN, esto no se pudo traer:\n${data.apiErrors.map((x: string) => `• ${x}`).join('\n')}\n` : '') +
        `\n• Conexión: ${data.respaldo ? `${data.respaldo} (respaldo: ${data.motivoRespaldo || 'el SII no respondió'})` : 'SII directo (Gest_OK)'}`
      );

    } catch (err: any) {
      console.error('Error al rescatar RCV vía API:', err);
      alert(`No se pudo rescatar el RCV + Honorarios desde el SII: ${err.message || String(err)}`);
    } finally {
      setIsRescatandoRcvApi(false);
    }
  };

  // Función para pisar/limpiar resúmenes de boletas anteriores y dejar siempre el último resumen acumulado
  const handlePisarBoletasAnteriores = async () => {
    if (!selectedRcvPeriod) return;
    const boletas = rcvDocuments.filter(d => 
      d.period === selectedRcvPeriod && 
      d.tipoRegistro === 'Venta' && 
      (d.tipoDoc === '39' || d.tipoDoc === '41' || String(d.folio).includes('RESUMEN') || d.isBoletaResumen || String(d.nombreTipoDoc || '').toLowerCase().includes('boleta'))
    );
    if (boletas.length <= 1) return;

    try {
      // Ordenar por montoTotal descendente o fecha más reciente para conservar el resumen acumulado final oficial
      const sorted = [...boletas].sort((a, b) => {
        const diff = (b.montoTotal || 0) - (a.montoTotal || 0);
        if (diff !== 0) return diff;
        const dB = (b.createdAt || b.fechaEmision || '');
        const dA = (a.createdAt || a.fechaEmision || '');
        return dB.localeCompare(dA);
      });
      const keepDoc = sorted[0];
      const toDelete = sorted.slice(1);

      // Actualizar estado local inmediatamente
      setRcvDocuments(prev => prev.filter(d => !toDelete.some(del => del.id === d.id)));

      for (const delItem of toDelete) {
        await deleteDoc(doc(companyRef, 'rcvDocuments', delItem.id));
      }

      // Asegurar que el documento conservado tenga receptor asignado a Clientes Varios
      const cleanCompRut = (company.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
      const cleanReceptorRut = (keepDoc.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase();
      if (!keepDoc.rutReceptor || cleanReceptorRut === cleanCompRut || keepDoc.razonSocialReceptor === keepDoc.razonSocialEmisor) {
        await updateDoc(doc(companyRef, 'rcvDocuments', keepDoc.id), {
          rutReceptor: '66.666.666-6',
          razonSocialReceptor: String(keepDoc.folio).includes('RESUMEN') 
            ? `Clientes Varios (${String(keepDoc.folio).replace(/[^0-9]/g, '') || ''} Boletas)` 
            : 'Clientes Varios (Boletas de Venta)',
          rutEmisor: company.rut,
          razonSocialEmisor: company.name
        });
      }

      await fetchData();
      alert(
        ` ¡Boletas pisadas con éxito!\n\n` +
        `• Resúmenes intermediarios eliminados: ${toDelete.length}\n` +
        `• Resumen oficial conservado: Folio #${keepDoc.folio} ($${(keepDoc.montoTotal || 0).toLocaleString('es-CL')})`
      );
    } catch (err: any) {
      alert(`Error al pisar boletas: ${err.message}`);
    }
  };

  // Función para auditar y depurar manualmente todos los registros duplicados en RCV (Compras, Ventas, Honorarios)
  const handleDepurarDuplicados = async () => {
    if (!companyRef) return;
    try {
      setLoading(true);
      const snap = await getDocs(collection(companyRef, 'rcvDocuments'));
      const allDocs = snap.docs.map(d => ({ ...d.data(), id: d.id } as RCVDocument));
      
      // Misma factura en distintos meses = duplicado; se conserva el contabilizado o el del RCV del SII.
      // Si hay más de uno contabilizado no se borra nada: se informa para revisarlo.
      const esResumen = (d: RCVDocument) => {
        const isVenta = d.tipoRegistro === 'Venta' || !d.tipoRegistro;
        const tDoc = String(d.tipoDoc || (d as any).tipoDocumento || '');
        return isVenta && (tDoc === '39' || tDoc === '41' || String(d.folio || '').includes('RESUMEN') || !!d.isBoletaResumen || String(d.nombreTipoDoc || '').toLowerCase().includes('boleta'));
      };
      // Filas que una carga antigua guardó con un RUT de relleno (66.666.666-6 / 77.777.777-7) sin ser documentos reales
      const relleno = allDocs.filter(d => !(d.estadoContabilizado || d.voucherId) && !esResumen(d) && (
        (d.tipoRegistro !== 'Venta' && cleanRutForMatch(d.rutEmisor) === '666666666') ||
        (d.tipoRegistro === 'Venta' && cleanRutForMatch(d.rutReceptor) === '777777777')));
      if (relleno.length > 0 && window.confirm(`Hay ${relleno.length} registro(s) con RUT de relleno (66.666.666-6 o 77.777.777-7) que no son documentos reales del RCV (vienen de un archivo mal leído). Ninguno está contabilizado.\n\nPeríodos: ${[...new Set(relleno.map(d => d.period))].sort().join(', ')}\n\n¿Eliminarlos?`)) {
        await Promise.all(relleno.map(d => deleteDoc(doc(companyRef, 'rcvDocuments', d.id))));
        logAuditEvent({ userId: auth.currentUser?.uid || 'anon', userEmail: auth.currentUser?.email || '', studyId, companyId: company.id, action: 'ELIMINAR', module: 'RCV', details: `Registros con RUT de relleno eliminados: ${relleno.length}` } as any);
      }
      const reliquias = new Set(relleno.map(d => d.id));
      const revision = revisarDuplicados(allDocs.filter(d => !reliquias.has(d.id)), esResumen);
      const obsoleteIds = new Set<string>(revision.sobran);
      if (obsoleteIds.size > 0 && !window.confirm(`Se encontraron ${obsoleteIds.size} documento(s) duplicado(s) (la misma factura cargada en otro mes o dos veces). Se conservará el contabilizado o el que viene del RCV del SII.\n\n¿Eliminar los duplicados?`)) {
        setLoading(false);
        return;
      }
      await Promise.all([...obsoleteIds].map(id => deleteDoc(doc(companyRef, 'rcvDocuments', id))));
      if (revision.conflictos.length > 0) {
        alert(`Atención: ${revision.conflictos.length} documento(s) aparecen contabilizados más de una vez y NO se tocaron:\n\n` +
          revision.conflictos.slice(0, 10).map(g => `${g[0].tipoRegistro} tipo ${g[0].tipoDoc} folio ${g[0].folio}: períodos ${g.map(x => x.period).join(', ')}`).join('\n') +
          `\n\nRevisa sus comprobantes antes de eliminar uno.`);
      }

      await fetchData();

      if (obsoleteIds.size > 0) {
        alert(
          ` ¡Depuración de duplicados completada con éxito!\n\n` +
          `• Documentos duplicados eliminados de la base de datos: ${obsoleteIds.size}\n` +
          `• Registros únicos conservados y estandarizados.\n\n` +
          `El registro de Compras, Ventas y Honorarios ha quedado 100% limpio y consistente.`
        );
      } else {
        alert('No se detectaron registros duplicados. El registro de compras, ventas y honorarios está completamente limpio y consistente.');
      }
    } catch (err: any) {
      console.error('Error depurando duplicados:', err);
      alert(`Error al depurar duplicados: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Helper to resolve an account object by ID, code, fallback keywords, or fallback type
  const CUENTA_FALTANTE = '__CUENTA_FALTANTE__';
  const resolveAccountDetails = (
    accountId?: string,
    fallbackKeywords: string[] = [],
    fallbackType?: string,
    defaultCode = '9.9.99',
    defaultName = 'Cuenta por Asignar'
  ): { id: string; code: string; name: string } => {
    if (accountId && accountId.trim()) {
      const cleanAcc = accountId.trim();
      const normAcc = cleanAcc.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const found = accounts.find(
        a => a.id === cleanAcc || 
             a.code === cleanAcc || 
             a.code.toLowerCase() === cleanAcc.toLowerCase() || 
             a.code.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() === normAcc
      );
      if (found) return { id: found.id, code: found.code, name: found.name };
    }

    // Búsqueda por palabra clave, pero SOLO entre cuentas de la naturaleza que corresponde
    // (así "venta" no confunde "Costo de ventas" con la cuenta de ingresos).
    const naturalezaEsperada = ({ Activo: 'ACTIVO', Pasivo: 'PASIVO', Ingreso: 'INGRESO', Gasto: 'GASTO' } as Record<string, string>)[fallbackType || ''];
    const candidatas = naturalezaEsperada ? accounts.filter(a => getNaturaleza(a as any) === naturalezaEsperada) : accounts;
    for (const kw of fallbackKeywords) {
      const lowerKw = kw.toLowerCase();
      const match = candidatas.find(
        a => a.code.toLowerCase().includes(lowerKw) || a.name.toLowerCase().includes(lowerKw)
      );
      if (match) return { id: match.id, code: match.code, name: match.name };
    }

    // Antes se elegía "cualquier cuenta del mismo tipo" o "la primera del plan" (p. ej. Caja). Eso ensucia la contabilidad en silencio:
    // ahora se detiene y pide configurar la cuenta.
    // No se detiene aquí (se piden todas las cuentas por adelantado aunque el documento no las use): se marca como faltante
    // y makeLine se detiene solo si el documento realmente necesita esa cuenta.
    return { id: CUENTA_FALTANTE, code: defaultCode, name: defaultName };
  };

  // Helper to build a complete double-entry voucher from an RCVDocument
  /** Exportaciones: completa moneda, monto en moneda extranjera y tipo de cambio del documento desde su XML del SII (y lo guarda). */
  const enriquecerExportacion = async (docItem: RCVDocument): Promise<RCVDocument> => {
    const d: any = docItem;
    if (!esExportacion(d.tipoDoc) || Number(d.montoMonedaExtranjera) > 0) return docItem;
    const cuerpo = String((d.tipoRegistro === 'Venta' ? company.rut : d.rutEmisor) || '').replace(/[^0-9kK]/g, '').slice(0, -1);
    const folio = String(d.folio).replace(/[^0-9]/g, '');
    try {
      const snap = await getDoc(doc(db, 'studies', studyId, 'companies', company.id, 'dteXml', `${cuerpo}_${String(d.tipoDoc).trim()}_${folio}`));
      const datos = snap.exists() ? datosMonedaDesdeXml(String((snap.data() as any).xml || '')) : null;
      if (!datos) return docItem;
      await updateDoc(doc(db, 'studies', studyId, 'companies', company.id, 'rcvDocuments', docItem.id), { ...datos }).catch(() => {});
      return { ...docItem, ...datos } as any;
    } catch { return docItem; }
  };

  // Compras con XML: se lee qué se cobra y se propone cuenta, análisis y glosa según la ficha del proveedor.
  // No aplica si la factura va contra Facturas por Recibir (manda el flujo de compras) o si el documento ya trae cuenta.
  const fichaProveedor = (rut: string) => {
    const k = String(rut || '').toLowerCase().replace(/[^0-9k]/g, '');
    return auxiliaries.find(a => (a.rut || '').toLowerCase().replace(/[^0-9k]/g, '') === k);
  };
  const leerItemsXml = async (d: RCVDocument) => {
    const cuerpo = String(d.rutEmisor || '').replace(/[^0-9kK]/g, '').slice(0, -1);
    const folio = String(d.folio).replace(/[^0-9]/g, '');
    const snap = await getDoc(doc(db, 'studies', studyId, 'companies', company.id, 'dteXml', `${cuerpo}_${String(d.tipoDoc).trim()}_${folio}`));
    return snap.exists() ? detalleDelXml(String((snap.data() as any).xml || '')) : [];
  };
  const enriquecerConXml = async (docItem: RCVDocument): Promise<RCVDocument> => {
    // Boleta de honorarios: la glosa escrita por el emisor en su PDF es el concepto del comprobante
    if (docItem.tipoRegistro === 'Honorarios') { const g = boletaPdfDe(docItem)?.g; return g ? { ...docItem, glosaBoleta: g } as any : docItem; }
    try {
      const d: any = docItem;
      if (docItem.tipoRegistro !== 'Compra' || d.cuentaGastoId || (Number(d.purchaseFxrNeto) || 0) >= (Number(d.montoNeto) || 0) && Number(d.purchaseFxrNeto) > 0) return docItem;
      const items = await leerItemsXml(docItem);
      if (!items.length) return docItem;
      const p = proponerContabilizacion(fichaProveedor(docItem.rutEmisor) as any, items);
      if (!p) return { ...d, glosaXml: glosaDesdeDetalle(items) };
      return {
        ...d, cuentaGastoId: p.accountId, glosaXml: p.glosa,
        ...(p.costCenter && !d.costCenter ? { costCenter: p.costCenter } : {}),
        ...(p.expenseItem && !d.expenseItem ? { expenseItem: p.expenseItem } : {}),
        ...(p.project && !d.project ? { project: p.project } : {}),
      };
    } catch { return docItem; }
  };

  // Aprende de un comprobante de compra corregido: la línea de gasto que dejó el contador queda como regla del proveedor
  const aprenderDeComprobante = async (rcvId: string, lineas: VoucherLine[]) => {
    try {
      const d = rcvDocuments.find(x => x.id === rcvId);
      if (!d || d.tipoRegistro !== 'Compra') return;
      const ficha = fichaProveedor(d.rutEmisor);
      if (!ficha?.id) return;
      const items = await leerItemsXml(d);
      if (!items.length) return;
      const excluir = new Set<string>([
        rcvParams?.ivaCreditoAccountId, (d as any).purchaseFxrAccountId, ficha.defaultCreditorAccountId,
      ].filter(Boolean) as string[]);
      accounts.forEach(a => { if (a.type !== 'Gasto' && a.type !== 'Activo') excluir.add(a.id); if (/\biva\b|impuesto/i.test(a.name)) excluir.add(a.id); });
      const g = lineaDeGasto(lineas as any[], excluir);
      if (!g) return;
      const reglas = aprender((ficha as any).reglasContables, items, { accountId: g.accountId, costCenter: g.costCenter, expenseItem: g.expenseItem, project: g.project },
        new Date().toISOString().slice(0, 10), () => `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
      await updateDoc(doc(db, 'studies', studyId, 'companies', company.id, 'auxiliaries', ficha.id), { reglasContables: reglas });
    } catch (err) {
      console.warn('No se pudo aprender de la contabilización:', err);
    }
  };

  // Al ver un período, las exportaciones que ya tienen su XML descargado muestran su moneda y tipo de cambio
  useEffect(() => {
    const pendientes = rcvDocuments.filter(d => d.period === selectedRcvPeriod && esExportacion(d.tipoDoc) && !(Number((d as any).montoMonedaExtranjera) > 0));
    if (!pendientes.length) return;
    let vivo = true;
    (async () => {
      let cambios = false;
      for (const d of pendientes.slice(0, 80)) { if (!vivo) return; const e: any = await enriquecerExportacion(d); if (Number(e.montoMonedaExtranjera) > 0) cambios = true; }
      if (vivo && cambios) fetchData();
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRcvPeriod, rcvDocuments.length]);

  const buildVoucherForRcvDocument = (
    docItemOriginal: RCVDocument,
    voucherNumber: number
  ): Omit<Voucher, 'id'> => {
    // Nunca dos veces el mismo documento: si ya está en otro comprobante (ej. importado desde Excel), no se vuelve a contabilizar
    const previo = buscarRegistroPrevio(docItemOriginal, vouchers);
    if (previo) {
      const f = previo.fecha ? previo.fecha.slice(0, 10).split('-').reverse().join('/') : '';
      throw new Error(`ya está registrado en el comprobante N° ${previo.voucherNumber}${f ? ` del ${f}` : ''} ("${previo.glosa}"). No se contabiliza de nuevo para no duplicarlo.`);
    }
    // Manda el total del SII: montos repetidos en varias columnas (combustibles) se dejan una sola vez
    const docItem = (docItemOriginal.tipoRegistro === 'Compra' ? cuadrarCompraContraTotal(docItemOriginal as any) : docItemOriginal) as RCVDocument;
    const isVenta = docItem.tipoRegistro === 'Venta';
    const isBoleta = docItem.tipoDoc === '39' || docItem.tipoDoc === '41' || String(docItem.folio).includes('RESUMEN') || docItem.isBoletaResumen;
    const cleanCompRut = (company.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
    const cleanReceptorRut = (docItem.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase();
    const cleanEmisorRut = (docItem.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase();

    let resolvedPartyRut = '';
    let resolvedPartyName = '';

    if (isVenta) {
      if (isBoleta) {
        resolvedPartyRut = docItem.rutReceptor && docItem.rutReceptor !== docItem.rutEmisor ? docItem.rutReceptor : '66.666.666-6';
        resolvedPartyName = docItem.razonSocialReceptor && docItem.razonSocialReceptor !== docItem.razonSocialEmisor 
          ? docItem.razonSocialReceptor 
          : 'Clientes Varios (Boletas)';
      } else {
        if (cleanReceptorRut && cleanReceptorRut !== cleanCompRut) {
          resolvedPartyRut = docItem.rutReceptor!;
          resolvedPartyName = docItem.razonSocialReceptor || 'CLIENTE FACTURA';
        } else if (cleanEmisorRut && cleanEmisorRut !== cleanCompRut) {
          resolvedPartyRut = docItem.rutEmisor;
          resolvedPartyName = docItem.razonSocialEmisor;
        } else {
          resolvedPartyRut = docItem.rutReceptor || '76.000.000-0';
          resolvedPartyName = docItem.razonSocialReceptor && docItem.razonSocialReceptor.toUpperCase() !== (company.name || '').toUpperCase()
            ? docItem.razonSocialReceptor
            : 'CLIENTE FACTURA';
        }
      }
    } else {
      resolvedPartyRut = docItem.rutEmisor || '11.111.111-1';
      resolvedPartyName = docItem.razonSocialEmisor || 'PROVEEDOR DTE';
    }

    const partyRutToSearch = resolvedPartyRut.toLowerCase().replace(/[^0-9k]/g, '');

    const aux = auxiliaries.find(
      a => (a.rut || '').toLowerCase().replace(/[^0-9k]/g, '') === partyRutToSearch
    );

    const lines: VoucherLine[] = [];
    const docRefStr = `${docItem.tipoDoc} #${docItem.folio}`;

    const makeLine = (
      accObj: { id: string; code: string; name: string },
      debit: number,
      credit: number,
      gloss: string,
      rut?: string,
      razonSocial?: string,
      docRef?: string
    ): VoucherLine => {
      if (accObj.id === CUENTA_FALTANTE) {
        throw new Error(`Falta la cuenta "${accObj.name}" en el plan de cuentas o en Parámetros RCV. Créala o configúrala y vuelve a intentar. No se generó ningún comprobante.`);
      }
      const realAcc = accounts.find(a => a.id === accObj.id || a.code === accObj.code);
      // Manda el plan de cuentas: RUT y documento solo si la cuenta los exige
      const requiresRut = Boolean(realAcc?.requiereAuxiliarRUT);
      const requiresDoc = Boolean(realAcc?.requiereDocumento);
      const requiresCC = realAcc ? Boolean(realAcc.requiereCentroCosto) : false;
      const requiresItem = realAcc ? Boolean(realAcc.requiereItemGasto) : false;
      const requiresProj = realAcc ? Boolean(realAcc.requiereProyecto) : false;
      const requiresProd = realAcc ? Boolean(realAcc.requiereProducto) : false;
      const requiresDue = realAcc ? Boolean(realAcc.requiereVencimiento) : false;

      // Fecha de Vencimiento: Si la cuenta exige vencimiento, se utiliza fechaVencimiento o por defecto 30 días desde la emisión
      let dueDate: string | undefined = undefined;
      if (requiresDue) {
        if (docItem.fechaVencimiento) {
          dueDate = docItem.fechaVencimiento;
        } else if (docItem.fechaEmision) {
          try {
            const parts = docItem.fechaEmision.split('-');
            if (parts.length === 3) {
              const y = parseInt(parts[0], 10);
              const m = parseInt(parts[1], 10) - 1;
              const d = parseInt(parts[2], 10);
              const dt = new Date(y, m, d);
              dt.setDate(dt.getDate() + 30);
              const resY = dt.getFullYear();
              const resM = String(dt.getMonth() + 1).padStart(2, '0');
              const resD = String(dt.getDate()).padStart(2, '0');
              dueDate = `${resY}-${resM}-${resD}`;
            }
          } catch {
            // fallback
          }
        }
      }

      // Obtener campos de análisis por defecto con jerarquía: 1. Doc Override -> 2. Ficha Auxiliar -> 3. Parámetros Generales RCV
      const costCenter = requiresCC ? ((docItem as any).costCenter || aux?.defaultCostCenter || rcvParams?.defaultCostCenter || undefined) : undefined;
      const expenseItem = requiresItem ? ((docItem as any).expenseItem || aux?.defaultExpenseItem || rcvParams?.defaultExpenseItem || undefined) : undefined;
      const project = requiresProj ? ((docItem as any).project || aux?.defaultProject || rcvParams?.defaultProject || undefined) : undefined;
      const product = requiresProd ? ((docItem as any).product || aux?.defaultProduct || rcvParams?.defaultProduct || undefined) : undefined;

      let customAnalyses: Record<string, string> | undefined = undefined;
      const rawCustom = (docItem as any).customAnalyses || aux?.defaultCustomAnalyses || rcvParams?.defaultCustomAnalyses || undefined;
      if (rawCustom && typeof rawCustom === 'object') {
        const filteredCustom: Record<string, string> = {};
        let hasKeys = false;
        Object.entries(rawCustom).forEach(([key, val]) => {
          if (val && realAcc && isCustomAnalysisRequired(realAcc, key)) {
            filteredCustom[key] = String(val);
            hasKeys = true;
          }
        });
        if (hasKeys) customAnalyses = filteredCustom;
      }

      return {
        accountId: accObj.id,
        accountCode: accObj.code,
        accountName: accObj.name,
        debit,
        credit,
        ...(requiresRut && rut ? { auxiliaryRut: rut, auxiliaryName: razonSocial } : {}),
        ...(requiresDoc && docRef ? { documentRef: docRef } : {}),
        ...(dueDate ? { dueDate } : {}),
        ...(costCenter ? { costCenter } : {}),
        ...(expenseItem ? { expenseItem } : {}),
        ...(project ? { project } : {}),
        ...(product ? { product } : {}),
        ...(customAnalyses ? { customAnalyses } : {}),
        gloss
      };
    };

    // La ficha del auxiliar tiene Cuenta Ingreso (ventas) y Cuenta Gasto (compras y honorarios). En fichas antiguas, con una sola
    // cuenta, esa se usa solo del lado que corresponde a su naturaleza; para el otro lado se pasa a Parámetros RCV.
    const auxCuentaCompra = cuentaGastoAux(aux, accounts);
    const auxCuentaVenta = cuentaIngresoAux(aux, accounts);

    if (docItem.tipoRegistro === 'Compra') {
      // 1. Gasto / Costo -> PRIORIDAD: 1. Doc Override -> 2. Ficha Auxiliar (Proveedor) -> 3. Config General RCV
      const expenseAcc = resolveAccountDetails(
        docItem.cuentaGastoId || auxCuentaCompra || rcvParams?.defaultCostOrExpenseAccountId,
        ['4202002', '4202', '4.2.02', '4102', '4201', '4101', 'gasto', 'costo', 'compra'],
        'Gasto',
        '4202002',
        'Gastos Generales y de Administración'
      );

      // 2. IVA Crédito Fiscal
      const ivaAcc = resolveAccountDetails(
        rcvParams?.ivaCreditoAccountId,
        ['1106001', '1.1.03', 'crédito', 'credito', 'iva'],
        'Activo',
        '1106001',
        'IVA Crédito Fiscal'
      );

      // 3. Proveedor por Pagar -> PRIORIDAD: 1. Doc Override -> 2. Ficha Auxiliar (Acreedor) -> 3. Config General RCV
      const supplierAcc = resolveAccountDetails(
        docItem.cuentaContrapartidaId || aux?.defaultCreditorAccountId || rcvParams?.defaultSupplierAccountId,
        ['2102001', '2.1.01.001', '2.1.01', 'proveedor'],
        'Pasivo',
        '2102001',
        'Proveedores Nacionales'
      );

      // 4. Exento de compras: es un gasto. Prioridad: 1. Doc override → 2. Cuenta de gasto del proveedor → 3. Parámetro
      //    "Compras exentas" → 4. Parámetro antiguo compartido (solo si es cuenta de gasto/costo) → 5. Gasto por defecto
      const exentoAntiguo = accounts.find(a => a.id === rcvParams?.exentoAccountId);
      const exentoAntiguoEsGasto = exentoAntiguo && getNaturaleza(exentoAntiguo as any) === 'GASTO';
      const exentoAcc = resolveAccountDetails(
        docItem.cuentaGastoId || auxCuentaCompra || rcvParams?.exentoCompraAccountId
          || (exentoAntiguoEsGasto ? rcvParams?.exentoAccountId : '') || rcvParams?.defaultCostOrExpenseAccountId,
        ['exento', 'no gravado', 'no afecto', 'gasto', 'costo', 'compra'],
        'Gasto',
        '4202002',
        'Gastos Exentos / No Gravados'
      );

      // 5. Impuestos Adicionales / ILA
      const otrosImpuestosAcc = resolveAccountDetails(
        rcvParams?.otrosImpuestosAccountId,
        ['impuesto adicional', 'adicional', 'ila', 'otros impuestos', '4202002'],
        'Gasto',
        '4202002',
        'Impuestos Adicionales / ILA'
      );

      const totalAmount = Number(docItem.montoTotal) || 0;
      const netoAmount = Number(docItem.montoNeto) || (docItem.montoIva === 0 && docItem.montoExento === 0 ? totalAmount : 0);
      const ivaAmount = Number(docItem.montoIva) || 0;
      const ivaNoRecAmount = Number(docItem.montoIvaNoRecuperable) || 0;
      const exentoAmount = Number(docItem.montoExento) || 0;

      const explicitOtros = Number(docItem.montoOtrosImpuestos) || 0;
      const calculatedOtros = totalAmount - (netoAmount + ivaAmount + ivaNoRecAmount + exentoAmount);
      // Manda el total del SII: sin detalle de otros impuestos, si el monto informado no calza con el total
      // (ej.: un IVA repetido como "otro impuesto"), se usa la diferencia contra el total.
      const otrosSinDetalle = !(docItem.otrosImpuestos || []).length;
      const otrosImpuestosAmount = explicitOtros > 0 && !(otrosSinDetalle && totalAmount > 0 && Math.abs(calculatedOtros - explicitOtros) > 2)
        ? explicitOtros : (calculatedOtros > 0 ? calculatedOtros : 0);

      const hasConfiguredOtrosAcc = Boolean(rcvParams?.otrosImpuestosAccountId && accounts.some(a => a.id === rcvParams.otrosImpuestosAccountId));
      // Otros impuestos: con el detalle del Registro de Compras cada impuesto va según su naturaleza
      //  - con derecho a crédito (ILA, Art. 37, diésel recuperable) → cuenta de impuestos adicionales
      //  - sin derecho a crédito (gasolina, "Impto. Sin Derecho a Crédito", tabacos, diésel no recuperable) → costo/gasto
      //  - código sin catalogar → NO se contabiliza
      const repartoOtros = repartirOtrosImpuestos(docItem, { recuperaDiesel: rcvParams?.recuperaDiesel });
      if (repartoOtros.sinCatalogar > 0) {
        throw new Error(`El documento ${docRefStr} trae otros impuestos con código sin catalogar (${repartoOtros.codigosSinCatalogar.join(', ')}) por $${repartoOtros.sinCatalogar.toLocaleString('es-CL')}. Revísalo antes de contabilizar. No se generó ningún comprobante.`);
      }
      const tieneDetalleOtros = (docItem.otrosImpuestos || []).length > 0;
      const otrosCredito = tieneDetalleOtros ? repartoOtros.credito : (hasConfiguredOtrosAcc ? otrosImpuestosAmount : 0);
      const otrosCosto = tieneDetalleOtros ? repartoOtros.costo : (hasConfiguredOtrosAcc ? 0 : otrosImpuestosAmount);
      if (otrosCredito > 0 && !hasConfiguredOtrosAcc) {
        // No sabe qué cuenta usar: pregunta y lo guarda en Parámetros RCV (aprende para los siguientes documentos)
        throw new PreguntaCuenta('otrosImpuestosAccountId', 'Impuestos adicionales con derecho a crédito (ILA y otros)', 'ACTIVO',
          `El documento ${docRefStr} trae impuestos adicionales con derecho a crédito (ILA a las bebidas, licores y otros) por $${otrosCredito.toLocaleString('es-CL')}. Se recuperan como crédito, igual que el IVA.`);
      }
      // En la normativa tributaria chilena (Art. 31 LIR) e IFRS, el IVA y los impuestos sin derecho a crédito forman parte del costo/gasto de adquisición
      const finalNetoDebit = netoAmount + otrosCosto + ivaNoRecAmount;

      const isNotaCredito = docItem.tipoDoc === '61' || String(docItem.tipoDoc).includes('61');

      if (isNotaCredito) {
        // En Nota de Crédito de Compras: Proveedor al Debe, Gasto e IVA al Haber
        lines.push(makeLine(supplierAcc, totalAmount, 0, `NC Proveedor ${docRefStr} - ${docItem.razonSocialEmisor}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));

        if (finalNetoDebit > 0) {
          lines.push(makeLine(expenseAcc, 0, finalNetoDebit, `Reverso Gasto ${docRefStr} - ${docItem.razonSocialEmisor}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        if (otrosCredito > 0) {
          lines.push(makeLine(otrosImpuestosAcc, 0, otrosCredito, `Reverso Impuestos Adicionales ${docRefStr}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        if (ivaAmount > 0) {
          lines.push(makeLine(ivaAcc, 0, ivaAmount, `Reverso IVA Crédito ${docRefStr}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        if (exentoAmount > 0) {
          lines.push(makeLine(exentoAcc, 0, exentoAmount, `Reverso Exento ${docRefStr}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }
      } else {
        // Facturas y documentos regulares de Compra
        // Módulo Compras: si la factura referencia una O/C, la parte recibida netea Facturas por Recibir (el resto va a gasto)
        const fxrNetoDoc = Math.min(Math.max(0, Number(docItem.purchaseFxrNeto) || 0), finalNetoDebit);
        const fxrAccDoc = fxrNetoDoc > 0 && docItem.purchaseFxrAccountId ? accounts.find(a => a.id === docItem.purchaseFxrAccountId) : undefined;
        if (fxrAccDoc && fxrNetoDoc > 0) {
          const refOc = `OC-${docItem.purchaseOrderNumber}`;
          lines.push({
            accountId: fxrAccDoc.id, accountCode: fxrAccDoc.code, accountName: fxrAccDoc.name,
            debit: fxrNetoDoc, credit: 0,
            auxiliaryRut: docItem.rutEmisor, auxiliaryName: docItem.razonSocialEmisor,
            documentType: 'OC', documentRef: refOc,
            gloss: `Factura ${docRefStr} contra ${refOc} - ${docItem.razonSocialEmisor}`
          });
        }
        const finalNetoGasto = fxrAccDoc ? finalNetoDebit - fxrNetoDoc : finalNetoDebit;
        if (finalNetoGasto > 0) {
          const detalleXml = (docItem as any).glosaXml ? `${(docItem as any).glosaXml} · ` : '';
          const baseGastoGloss = otrosCosto > 0 
            ? `${detalleXml}Gasto e Impuestos Adicionales ${docRefStr} - ${docItem.razonSocialEmisor}`
            : `${detalleXml || 'Gasto '}${docRefStr} - ${docItem.razonSocialEmisor}`;
          const glossStr = aux?.defaultGloss 
            ? `${baseGastoGloss} - ${aux.defaultGloss.trim()}`
            : baseGastoGloss;
          lines.push(makeLine(expenseAcc, finalNetoGasto, 0, glossStr, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        if (otrosCredito > 0) {
          lines.push(makeLine(otrosImpuestosAcc, otrosCredito, 0, `Impuestos Adicionales / ILA ${docRefStr}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        if (ivaAmount > 0) {
          lines.push(makeLine(ivaAcc, ivaAmount, 0, `IVA Crédito Fiscal ${docRefStr}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        if (exentoAmount > 0) {
          lines.push(makeLine(exentoAcc, exentoAmount, 0, `Monto Exento ${docRefStr}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        // Factura de compra (46/45): la empresa le retiene el IVA al proveedor y lo paga ella al Fisco.
        // Al proveedor se le debe solo el total del documento (neto + IVA no retenido); el IVA retenido va a "IVA retenido por pagar".
        const esFacturaCompra = ['46', '45'].includes(String(docItem.tipoDoc).trim());
        const sumaDebe = lines.reduce((t, l) => t + (Number(l.debit) || 0), 0);
        const ivaRetenido = esFacturaCompra ? Math.round(sumaDebe - totalAmount) : 0;
        if (ivaRetenido > 0) {
          if (ivaRetenido > ivaAmount + 1) {
            throw new Error(`La factura de compra ${docRefStr} no cuadra: la diferencia entre lo cargado ($${Math.round(sumaDebe).toLocaleString('es-CL')}) y el total ($${totalAmount.toLocaleString('es-CL')}) es mayor que su IVA. Revisa los montos del documento. No se generó ningún comprobante.`);
          }
          const ivaRetAcc = accounts.find(a => a.id === rcvParams?.ivaRetenidoAccountId);
          if (!ivaRetAcc) {
            throw new PreguntaCuenta('ivaRetenidoAccountId', 'IVA retenido por pagar', 'PASIVO',
              `La factura de compra ${docRefStr} tiene IVA retenido por $${ivaRetenido.toLocaleString('es-CL')}: al proveedor se le paga solo $${totalAmount.toLocaleString('es-CL')} y el IVA retenido se le paga al Fisco.`);
          }
          lines.push(makeLine({ id: ivaRetAcc.id, code: ivaRetAcc.code, name: ivaRetAcc.name }, 0, ivaRetenido, `IVA Retenido a Terceros ${docRefStr} - ${docItem.razonSocialEmisor}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
        }

        // Proveedor (Haber)
        const basePayableGloss = `Por Pagar ${docRefStr} - ${docItem.razonSocialEmisor}`;
        const payableGloss = aux?.defaultGloss ? `${basePayableGloss} - ${aux.defaultGloss.trim()}` : basePayableGloss;
        lines.push(makeLine(supplierAcc, 0, totalAmount, payableGloss, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
      }

    } else if (docItem.tipoRegistro === 'Venta') {
      // Exportación (110/111/112): se contabiliza en pesos con el tipo de cambio DEL DOCUMENTO (XML), el mismo del RCV del SII.
      // La contabilidad manda el documento; la diferencia con lo cobrado se reconoce como diferencia de cambio.
      const fxExp = esExportacion(docItem.tipoDoc) ? conversionExportacion(docItem as any) : null;
      const fxTexto = fxExp
        ? ` (${fxExp.moneda} ${fxExp.montoOriginal.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} × T/C ${fxExp.origen === 'RCV' ? 'del RCV' : 'del documento'} ${fxExp.tipoCambio.toLocaleString('es-CL')})`
        : '';
      const marcarFx = (l: VoucherLine): VoucherLine => fxExp ? { ...l, moneda: fxExp.moneda, tipoCambio: fxExp.tipoCambio, montoMonedaOriginal: fxExp.montoOriginal, gloss: `${l.gloss}${fxTexto}` } : l;
      // 1. Cliente por Cobrar -> PRIORIDAD: 1. Doc Override -> 2. Ficha Auxiliar (Deudor) -> 3. Clientes extranjeros (exportación) -> 4. Config General RCV
      const customerAcc = resolveAccountDetails(
        docItem.cuentaContrapartidaId || aux?.defaultDebtorAccountId || (fxExp ? rcvParams?.foreignCustomerAccountId : '') || rcvParams?.defaultCustomerAccountId,
        ['1104001', '1.1.02.001', '1.1.02', 'cliente'],
        'Activo',
        '1104001',
        'Clientes Nacionales'
      );

      // 2. Ingreso por Ventas -> PRIORIDAD: 1. Doc Override -> 2. Ficha Auxiliar (Cliente) -> 3. Config General RCV
      const salesAcc = resolveAccountDetails(
        docItem.cuentaGastoId || auxCuentaVenta || rcvParams?.defaultSalesIncomeAccountId,
        ['3101001', '3101', '3.1.01.001', '3.1.01', '5101001', '5101', 'venta', 'ingreso'],
        'Ingreso',
        '3101001',
        'Ingresos por Ventas y Facturación'
      );

      // 3. IVA Débito Fiscal
      const ivaDebitoAcc = resolveAccountDetails(
        rcvParams?.ivaDebitoAccountId,
        ['2104001', '2.1.02', 'débito', 'debito', 'iva'],
        'Pasivo',
        '2104001',
        'IVA Débito Fiscal'
      );

      // 4. Exento
      const exentoVentaAntiguo = accounts.find(a => a.id === rcvParams?.exentoAccountId);
      const exentoAcc = resolveAccountDetails(
        (fxExp ? rcvParams?.exportSalesIncomeAccountId : '') || rcvParams?.exentoVentaAccountId || (exentoVentaAntiguo && getNaturaleza(exentoVentaAntiguo as any) === 'INGRESO' ? rcvParams?.exentoAccountId : ''),
        ['3101002', '3101', '3.1.01', '5101001', '5101', 'exenta', 'no afecta'],
        'Ingreso',
        '3101002',
        'Ventas Exentas o No Afectas'
      );

      // 5. Otros Impuestos Ventas
      const otrosImpuestosAcc = resolveAccountDetails(
        rcvParams?.otrosImpuestosAccountId,
        ['impuesto adicional', 'adicional', 'ila', 'otros impuestos', '2104002', '2.1.03.002'],
        'Pasivo',
        '2104002',
        'Impuestos Adicionales por Pagar'
      );

      // 6. Cuenta Crédito Especial Empresas Constructoras (CEEC Art. 21 D.L. 910)
      const ceecAcc = resolveAccountDetails(
        rcvParams?.ceecAccountId,
        ['1107001', '1.1.07.001', '1.1.07', 'ceec', 'crédito especial', 'credito especial', 'constructora', 'impuesto por recuperar'],
        'Activo',
        '1107001',
        'Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)'
      );

      const totalAmount = fxExp ? fxExp.pesos : Number(docItem.montoTotal) || 0;
      const netoAmount = fxExp ? 0 : Number(docItem.montoNeto) || (docItem.montoIva === 0 && docItem.montoExento === 0 ? totalAmount : 0);
      const ivaAmount = fxExp ? 0 : Number(docItem.montoIva) || 0;
      const exentoAmount = fxExp ? fxExp.pesos : Number(docItem.montoExento) || 0;

      // Franquicia Constructora CEEC (Art. 21 D.L. 910)
      const isConstructoraCompany = Boolean(
        company.isEmpresaConstructora ||
        rcvParams?.isEmpresaConstructora ||
        (company.razonSocial && (company.razonSocial.toUpperCase().includes('CONSTRUCTORA') || company.razonSocial.toUpperCase().includes('CONSTRUCCION') || company.razonSocial.toUpperCase().includes('CONSTRUCCIÓN'))) ||
        (company.name && (company.name.toUpperCase().includes('CONSTRUCTORA') || company.name.toUpperCase().includes('CONSTRUCCION') || company.name.toUpperCase().includes('CONSTRUCCIÓN'))) ||
        (company.giro && (company.giro.toUpperCase().includes('CONSTRUCTORA') || company.giro.toUpperCase().includes('CONSTRUCCION') || company.giro.toUpperCase().includes('EDIFICACION') || company.giro.toUpperCase().includes('OBRAS')))
      );

      let ceecAmount = fxExp ? 0 : Number(docItem.montoCeec) || 0;
      if (!fxExp && ceecAmount === 0 && (isConstructoraCompany || (docItem.montoRetencion && docItem.montoRetencion > 0))) {
        const expectedTotal = netoAmount + ivaAmount + exentoAmount;
        if (totalAmount > 0 && totalAmount < expectedTotal) {
          ceecAmount = expectedTotal - totalAmount;
        } else if (Number(docItem.montoRetencion) > 0 && totalAmount < expectedTotal) {
          ceecAmount = Number(docItem.montoRetencion);
        }
      }

      const explicitOtros = fxExp ? 0 : Number(docItem.montoOtrosImpuestos) || 0;
      // Solo si el total supera el neto + iva + exento (restando CEEC) hay otros impuestos positivos (ILA, etc.)
      const expectedWithCeec = (netoAmount + ivaAmount + exentoAmount) - ceecAmount;
      const calculatedOtros = totalAmount - expectedWithCeec;
      const otrosImpuestosAmount = explicitOtros > 0 ? explicitOtros : (calculatedOtros > 0 ? calculatedOtros : 0);

      const hasConfiguredOtrosAcc = Boolean(rcvParams?.otrosImpuestosAccountId && accounts.some(a => a.id === rcvParams.otrosImpuestosAccountId));
      const finalNetoCredit = hasConfiguredOtrosAcc ? netoAmount : (netoAmount + otrosImpuestosAmount);

      const isNotaCredito = docItem.tipoDoc === '61' || String(docItem.tipoDoc).includes('61') || docItem.tipoDoc === '112' || String(docItem.tipoDoc).includes('112') || docItem.tipoDoc === '106';
      const partyRut = resolvedPartyRut;
      const partyName = resolvedPartyName;

      // Información de referencia a la factura que corrige, rebaja o anula
      const refFolio = docItem.refFolioOrig ? String(docItem.refFolioOrig).trim() : '';
      const refNotice = refFolio ? ` modifica Factura #${refFolio}` : '';
      const refInfoText = refFolio ? ` (Ref. Factura #${refFolio})` : '';

      if (isNotaCredito) {
        // En Nota de Crédito de Ventas: Ingresos e IVA al Debe, Cliente al Haber.
        // Si la factura o NC rebajó CEEC, se reversa el CEEC al Haber para cuadrar la partida doble.
        if (finalNetoCredit > 0) {
          const baseNcGloss = `Reverso Venta ${docRefStr}${refNotice}`;
          const glossStr = aux?.defaultGloss ? `${baseNcGloss} - ${aux.defaultGloss.trim()}` : baseNcGloss;
          lines.push(makeLine(salesAcc, finalNetoCredit, 0, glossStr, partyRut, partyName, docRefStr));
        }

        if (hasConfiguredOtrosAcc && otrosImpuestosAmount > 0) {
          lines.push(makeLine(otrosImpuestosAcc, otrosImpuestosAmount, 0, `Reverso Impuestos Adicionales ${docRefStr}${refInfoText}`, partyRut, partyName, docRefStr));
        }

        if (ivaAmount > 0) {
          lines.push(makeLine(ivaDebitoAcc, ivaAmount, 0, `Reverso IVA Débito ${docRefStr}${refNotice}`, partyRut, partyName, docRefStr));
        }

        if (exentoAmount > 0) {
          lines.push(makeLine(exentoAcc, exentoAmount, 0, `${fxExp ? 'Reverso Venta Exportación' : 'Reverso Venta Exenta'} ${docRefStr}${refNotice}${fxTexto}`, partyRut, partyName, docRefStr));
        }

        const baseNcCustomer = `NC Cliente ${docRefStr}${refInfoText} - ${partyName}`;
        const ncCustomerGloss = aux?.defaultGloss ? `${baseNcCustomer} - ${aux.defaultGloss.trim()}` : baseNcCustomer;
        lines.push(marcarFx(makeLine(customerAcc, 0, totalAmount, ncCustomerGloss, partyRut, partyName, docRefStr)));

        // Reverso de Franquicia Constructora CEEC (Art. 21 DL 910) al Haber
        if (ceecAmount > 0) {
          lines.push(makeLine(
            ceecAcc,
            0,
            ceecAmount,
            `Reverso Crédito Especial Constructora (Art. 21 DL 910) ${docRefStr}${refInfoText}`,
            partyRut,
            partyName,
            docRefStr
          ));
        }
      } else {
        // Cliente (Debe)
        const baseCustomerGloss = `Por Cobrar ${docRefStr} - ${partyName}`;
        const customerGloss = aux?.defaultGloss ? `${baseCustomerGloss} - ${aux.defaultGloss.trim()}` : baseCustomerGloss;
        lines.push(marcarFx(makeLine(customerAcc, totalAmount, 0, customerGloss, partyRut, partyName, docRefStr)));

        // Franquicia Constructora CEEC (Art. 21 D.L. 910) al Debe (Activo tributario por recuperar de PPM o F29)
        if (ceecAmount > 0) {
          lines.push(makeLine(
            ceecAcc,
            ceecAmount,
            0,
            `Crédito Especial Empresa Constructora (Art. 21 D.L. 910) ${docRefStr} - ${partyName}`,
            partyRut,
            partyName,
            docRefStr
          ));
        }

        // Módulo Ventas: si la factura referencia una O/V, la parte entregada netea Facturas por Emitir (el resto va a ingreso)
        const fxeNetoDoc = Math.min(Math.max(0, Number(docItem.salesFxeNeto) || 0), finalNetoCredit);
        const fxeAccDoc = fxeNetoDoc > 0 && docItem.salesFxeAccountId ? accounts.find(a => a.id === docItem.salesFxeAccountId) : undefined;
        if (fxeAccDoc && fxeNetoDoc > 0) {
          const refOv = `OV-${docItem.salesOrderNumber}`;
          lines.push({
            accountId: fxeAccDoc.id, accountCode: fxeAccDoc.code, accountName: fxeAccDoc.name,
            debit: 0, credit: fxeNetoDoc,
            auxiliaryRut: partyRut, auxiliaryName: partyName,
            documentType: 'OV', documentRef: refOv,
            gloss: `Factura ${docRefStr} contra ${refOv} - ${partyName}`
          });
        }
        const finalNetoIngreso = fxeAccDoc ? finalNetoCredit - fxeNetoDoc : finalNetoCredit;
        // Ingreso Ventas (Haber)
        if (finalNetoIngreso > 0) {
          const baseVentaGloss = otrosImpuestosAmount > 0 && !hasConfiguredOtrosAcc 
            ? `Ingreso Ventas e Impuestos Adicionales ${docRefStr} - ${partyName}`
            : `Ingreso Ventas ${docRefStr} - ${partyName}`;
          const glossStr = aux?.defaultGloss 
            ? `${baseVentaGloss} - ${aux.defaultGloss.trim()}`
            : baseVentaGloss;
          lines.push(makeLine(salesAcc, 0, finalNetoIngreso, glossStr, partyRut, partyName, docRefStr));
        }

        if (hasConfiguredOtrosAcc && otrosImpuestosAmount > 0) {
          lines.push(makeLine(otrosImpuestosAcc, 0, otrosImpuestosAmount, `Impuestos Adicionales ${docRefStr}`, partyRut, partyName, docRefStr));
        }

        if (ivaAmount > 0) {
          lines.push(makeLine(ivaDebitoAcc, 0, ivaAmount, `IVA Débito Fiscal ${docRefStr}`, partyRut, partyName, docRefStr));
        }

        if (exentoAmount > 0) {
          lines.push(makeLine(exentoAcc, 0, exentoAmount, `${fxExp ? 'Venta Exportación' : 'Venta Exenta'} ${docRefStr}${fxTexto}`, partyRut, partyName, docRefStr));
        }
      }

    } else { // Honorarios (BHE)
      const honorarioExpenseAcc = resolveAccountDetails(
        docItem.cuentaGastoId || auxCuentaCompra || rcvParams?.defaultHonorariosExpenseAccountId,
        ['4201002', '4201', '4102001', '4.2.01', 'honorario', 'gasto'],
        'Gasto',
        '4201002',
        'Honorarios Profesionales'
      );

      const retencionAcc = resolveAccountDetails(
        rcvParams?.retencionBheAccountId,
        ['retencion', 'retención', 'bhe', 'impuesto retenido'],
        'Pasivo',
        '2.1.03.001',
        'Retención Segunda Categoría BHE'
      );

      const honorariosPayableAcc = resolveAccountDetails(
        docItem.cuentaContrapartidaId || aux?.defaultCreditorAccountId || rcvParams?.defaultHonorariosAccountId,
        ['honorarios por pagar', 'honorarios', '2.1.01'],
        'Pasivo',
        '2.1.01.003',
        'Honorarios por Pagar'
      );

      const bruto = docItem.montoBruto || (docItem.montoNeto > 0 ? docItem.montoNeto : docItem.montoTotal);
      const retencion = docItem.montoRetencion !== undefined ? docItem.montoRetencion : (docItem.montoIva || 0);
      const liquido = docItem.montoLiquido !== undefined && docItem.montoLiquido > 0 ? docItem.montoLiquido : (bruto - retencion);

      // Gasto Honorarios (Debe)
      const baseHonorarioGloss = `Gasto Honorarios BHE ${docRefStr} - ${docItem.razonSocialEmisor}`;
      const honorarioGloss = aux?.defaultGloss 
        ? `${baseHonorarioGloss} - ${aux.defaultGloss.trim()}`
        : baseHonorarioGloss;
      lines.push(makeLine(honorarioExpenseAcc, bruto, 0, honorarioGloss, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));

      // Retención BHE (Haber)
      if (retencion > 0) {
        lines.push(makeLine(retencionAcc, 0, retencion, `Retención BHE ${docRefStr}`, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
      }

      // Líquido por Pagar (Haber)
      const basePayableBhe = `Líquido por Pagar BHE ${docRefStr} - ${docItem.razonSocialEmisor}`;
      const payableBheGloss = aux?.defaultGloss ? `${basePayableBhe} - ${aux.defaultGloss.trim()}` : basePayableBhe;
      lines.push(makeLine(honorariosPayableAcc, 0, liquido, payableBheGloss, docItem.rutEmisor, docItem.razonSocialEmisor, docRefStr));
    }

    // Glosa única para todas las líneas: CONCEPTO / SIGLA.FOLIO - RAZÓN SOCIAL (concepto = glosa sugerida del auxiliar)
    const nombreGlosa = docItem.tipoRegistro === 'Venta'
      ? (docItem.razonSocialReceptor || docItem.razonSocialEmisor || '')
      : (docItem.razonSocialEmisor || docItem.razonSocialReceptor || '');
    const glosaUnica = glosaComprobante({ concepto: conceptoDeBoleta((docItem as any).glosaBoleta) || conceptoAuxiliar(aux as any, docItem.tipoRegistro), tipoDoc: docItem.tipoDoc, folio: docItem.folio, nombre: nombreGlosa, tipoRegistro: docItem.tipoRegistro });
    const sanitizedLines = sanitizeVoucherLines(lines.map(l => ({ ...l, gloss: glosaUnica })), accounts);

    const totalDebit = sanitizedLines.reduce((acc, l) => acc + (Number(l.debit) || 0), 0);
    const totalCredit = sanitizedLines.reduce((acc, l) => acc + (Number(l.credit) || 0), 0);
    const isCuadrado = Math.abs(totalDebit - totalCredit) < 0.01;

    let accountingDate = docItem.fechaEmision || new Date().toISOString().split('T')[0];
    if (docItem.period && docItem.fechaEmision && docItem.fechaEmision.length >= 7 && docItem.period.length >= 7) {
      const emisionYM = docItem.fechaEmision.slice(0, 7);
      const importYM = docItem.period.slice(0, 7);
      if (emisionYM < importYM) {
        accountingDate = `${importYM}-01`;
      } else {
        accountingDate = docItem.fechaEmision;
      }
    }

    const userUid = auth.currentUser?.uid || 'contabilizacion-rcv';
    const userEmail = auth.currentUser?.email || '';
    const nowIso = new Date().toISOString();

    // Evaluar si alguna línea requiere análisis y fue dejada en blanco
    let isPendingAnalysis = false;
    for (const l of sanitizedLines) {
      const realAcc = accounts.find(a => a.id === l.accountId || a.code === l.accountCode);
      if (realAcc) {
        if (realAcc.requiereCentroCosto && !l.costCenter) isPendingAnalysis = true;
        if (realAcc.requiereItemGasto && !l.expenseItem) isPendingAnalysis = true;
        if (realAcc.requiereProyecto && !l.project) isPendingAnalysis = true;
        if (realAcc.requiereProducto && !l.product) isPendingAnalysis = true;
        if (realAcc.requiereAuxiliarRUT && !l.auxiliaryRut) isPendingAnalysis = true;
        if (realAcc.requiereDocumento && !l.documentRef) isPendingAnalysis = true;
        if (realAcc.requiereConciliacionBancaria && !l.bankDocRef) isPendingAnalysis = true;
        if (realAcc.requiereVencimiento && !l.dueDate) isPendingAnalysis = true;
      }
    }

    // Partida doble: un comprobante que no cuadra NO se graba. Se explica la diferencia para corregir el documento o la configuración.
    if (!isCuadrado) {
      const dif = Math.round(totalDebit - totalCredit);
      // Detalle: montos del documento y líneas armadas, para ver de inmediato qué sobra o falta
      const $ = (v: any) => '$' + Math.round(Number(v) || 0).toLocaleString('es-CL');
      const otrosDet = ((docItem as any).otrosImpuestos || []).map((o: any) => `cód. ${o.codigo ?? o.code ?? '?'} ${$(o.monto ?? o.valor ?? o.amount)}`).join(', ');
      const montos = `Neto ${$(docItem.montoNeto)} · Exento ${$(docItem.montoExento)} · IVA ${$(docItem.montoIva)}`
        + (Number((docItem as any).montoIvaNoRecuperable) ? ` · IVA no recuperable ${$((docItem as any).montoIvaNoRecuperable)}` : '')
        + (Number(docItem.montoOtrosImpuestos) ? ` · Otros impuestos ${$(docItem.montoOtrosImpuestos)}` : '')
        + (otrosDet ? ` (${otrosDet})` : '') + ` · Total ${$(docItem.montoTotal)}`;
      const lineasTxt = lines.map(l => `${l.accountCode} ${l.accountName}: ${Number(l.debit) ? 'Debe ' + $(l.debit) : 'Haber ' + $(l.credit)}`).join('\n');
      throw new Error(`El asiento del documento ${docItem.tipoDoc} N° ${docItem.folio} no cuadra: Debe $${Math.round(totalDebit).toLocaleString('es-CL')} y Haber $${Math.round(totalCredit).toLocaleString('es-CL')} (diferencia $${Math.abs(dif).toLocaleString('es-CL')}). No se generó ningún comprobante.\n\nMontos del documento en el RCV: ${montos}\n\nLíneas que se armaron:\n${lineasTxt}`);
    }
    let finalStatus: 'Valido' | 'Descuadrado' | 'Pendiente' = 'Valido';
    if (isPendingAnalysis) {
      finalStatus = 'Pendiente';
    }

    const mainPartyName = docItem.tipoRegistro === 'Venta' 
      ? (docItem.razonSocialReceptor || docItem.razonSocialEmisor || '') 
      : (docItem.razonSocialEmisor || docItem.razonSocialReceptor || '');

    const isNotaCreditoDoc = docItem.tipoDoc === '61' || String(docItem.tipoDoc).includes('61');
    const refNoticeGloss = isNotaCreditoDoc && docItem.refFolioOrig ? ` (Modifica Factura #${docItem.refFolioOrig})` : '';

    return {
      voucherNumber,
      date: accountingDate,
      period: docItem.period,
      type: 'Traspaso',
      gloss: `${glosaUnica}${refNoticeGloss}`, // mainPartyName queda en la glosa única
      lines: sanitizedLines,
      totalDebit,
      totalCredit,
      status: finalStatus,
      isDescuadrado: !isCuadrado,
      descuadreDifference: isCuadrado ? 0 : totalDebit - totalCredit,
      createdFromRcvId: docItem.id,
      createdBy: userUid,
      createdByUserEmail: userEmail,
      creationMode: 'IMPORTACION_RCV' as const,
      createdAt: nowIso,
      lastModifiedBy: userUid,
      lastModifiedAt: nowIso
    };
  };

  // Punto único para numerar comprobantes nuevos (contador atómico; nunca repite ni retrocede respecto de los existentes).
  const siguienteNumeroComprobante = async (): Promise<number> => {
    const maxLocal = vouchers.reduce((m, x) => Math.max(m, x.voucherNumber || 0), 0);
    return getNextVoucherNumber(studyId, company.id, 0, maxLocal);
  };

  // ── Módulo Compras: comprobantes de recepción (y su reverso) ──
  // Contexto de la capa contable única (utils/capaContable.ts)
  const contextoContable = (): ContextoContable => ({
    verificarPeriodo: (periodo) => {
      const chequeo = checkIsPeriodClosed(periodo);
      if (chequeo.isClosed) throw new Error(chequeo.errorMsg || `El período ${periodo} está cerrado.`);
    },
    siguienteNumero: siguienteNumeroComprobante,
    // Finanzas valida y graba (servicios/finanzas.ts)
    guardar: async (v) => (await registrarAsiento({ studyId, companyId: company.id }, { comprobante: v })).id,
    usuario: () => ({ uid: auth.currentUser?.uid || 'sistema', email: auth.currentUser?.email || '' }),
  });

  const crearComprobanteCompras = async (v: { date: string; gloss: string; lines: VoucherLine[]; origin?: string }): Promise<{ id: string; voucherNumber: number }> =>
    crearComprobante(contextoContable(), { date: v.date, gloss: v.gloss, lines: sanitizeVoucherLines(v.lines, accounts), origin: v.origin || 'COMPRAS' });

  const reversarComprobanteCompras = async (voucherId: string, gloss: string, date: string): Promise<{ id: string; voucherNumber: number }> => {
    const snap = await getDoc(doc(companyRef, 'vouchers', voucherId));
    if (!snap.exists()) throw new Error('No se encontró el comprobante original de la recepción.');
    const orig = snap.data() as Voucher;
    return crearComprobanteCompras({ date, gloss, lines: reversarLineas(orig.lines || []) });
  };

  // Comprobante que respalda a un documento del RCV (por enlace directo o por origen)
  const findVoucherForRcv = (docItem: RCVDocument): Voucher | undefined =>
    vouchers.find(v => (docItem.voucherId && v.id === docItem.voucherId) || v.createdFromRcvId === docItem.id);

  // Candado anti-duplicado: un documento del RCV solo puede tener UN comprobante de centralización.
  // Revisa en memoria (doble clic) y en la base de datos (pantalla desactualizada u otra pestaña).
  const contabilizandoRcv = useRef<Set<string>>(new Set());
  const rcvEnlazados = useRef(0);
  const reservarContabilizacionRcv = async (docId: string): Promise<boolean> => {
    if (contabilizandoRcv.current.has(docId)) return false;
    contabilizandoRcv.current.add(docId);
    try {
      const fresco = await getDoc(doc(companyRef, 'rcvDocuments', docId));
      const d: any = fresco.exists() ? fresco.data() : null;
      if (d?.estadoContabilizado === true && d?.voucherId) { contabilizandoRcv.current.delete(docId); return false; }
      const previos = await getDocs(query(collection(companyRef, 'vouchers'), where('createdFromRcvId', '==', docId)));
      const vigente = previos.docs.find(x => (x.data() as any).status !== 'ANULADO');
      if (vigente) {
        // Ya tiene comprobante pero el documento quedó como "Pendiente" (p. ej. una contabilización interrumpida):
        // se enlaza al comprobante existente en vez de dejarlo pendiente para siempre
        if (!d?.estadoContabilizado || d?.voucherId !== vigente.id) {
          await updateDoc(doc(companyRef, 'rcvDocuments', docId), { estadoContabilizado: true, voucherId: vigente.id });
          rcvEnlazados.current += 1;
        }
        contabilizandoRcv.current.delete(docId);
        return false;
      }
      return true;
    } catch (e) {
      contabilizandoRcv.current.delete(docId);
      throw e;
    }
  };
  const liberarContabilizacionRcv = (docId: string) => { contabilizandoRcv.current.delete(docId); };

  // Descarga automática de XML (emitidos y recibidos) de los meses de emisión de los documentos sincronizados.
  // Corre en segundo plano: el SII entrega de a 20 documentos, así que puede tardar algunos minutos.
  const [avisoXml, setAvisoXml] = useState('');
  const descargarXmlEnSegundoPlano = async (docs: any[], periodoRcv: string) => {
    const conXml = (t: any) => TIPOS_DTE_CON_XML.has(String(t));
    const pares = new Map<string, { y: number; m: number; origen: 'emitidos' | 'recibidos' }>();
    const [py, pm] = periodoRcv.split('-').map(Number);
    const limite = `${pm <= 2 ? py - 1 : py}-${String(((pm - 3 + 12) % 12) + 1).padStart(2, '0')}`; // hasta 2 meses antes del período
    for (const d of docs || []) {
      if (!conXml(d.tipoDoc ?? d.tipoDocumento)) continue;
      const per = String(d.fechaEmision || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(per) || per > periodoRcv || per < limite) continue;
      const origen = d.tipoRegistro === 'Venta' ? 'emitidos' : 'recibidos';
      const [y, m] = per.split('-').map(Number);
      pares.set(`${per}|${origen}`, { y, m, origen });
    }
    if (!pares.size) return;
    let total = 0; const fallas: string[] = [];
    for (const [k, p] of pares) {
      setAvisoXml(`Descargando XML ${p.origen} ${k.split('|')[0]} desde el SII…`);
      try {
        const r = await siiXml({ studyId, companyId: company.id, year: p.y, month: p.m, origen: p.origen });
        if (r?.success) total += Number(r.cantidad) || 0; else fallas.push(`${k.split('|')[0]} ${p.origen}`);
      } catch { fallas.push(`${k.split('|')[0]} ${p.origen}`); }
    }
    await cargarIndiceXml();
    setAvisoXml(`XML guardados: ${total} documento(s).${fallas.length ? ` No se pudo en: ${fallas.join(', ')} (reintenta desde "Documentos recibidos/emitidos (XML)").` : ' Ya puedes verlos con el botón "Ver".'}`);
    setTimeout(() => setAvisoXml(''), 15000);
  };

  // PDF de las boletas de honorarios: quedan guardados con su glosa, que se usa al contabilizar
  const [boletasPdf, setBoletasPdf] = useState<Record<string, { p: string; g?: string }>>({});
  useEffect(() => {
    setBoletasPdf({});
    return onSnapshot(doc(db, 'studies', studyId, 'companies', company.id, 'indices', 'bhePdf'), s => setBoletasPdf((s.data() as any)?.ids || {}), () => {});
  }, [studyId, company.id]);
  const [bajandoBoletas, setBajandoBoletas] = useState(false);
  const boletaPdfDe = (d: any) => (d.tipoRegistro === 'Honorarios' ? boletasPdf[idBoletaHonorarios(d.rutEmisor, d.folio, d.tipoDoc)] : undefined);
  const descargarBoletasPdf = async (anio: number, desde: number, hasta: number) => {
    if (bajandoBoletas) return;
    setBajandoBoletas(true);
    const nombre = (m: number) => `${String(m).padStart(2, '0')}/${anio}`;
    let mes = desde, bajadas = 0, vigentes = 0, sinGlosa = 0; const fallas: string[] = [], nulas: any[] = [];
    try {
      for (let vuelta = 0; vuelta < 20; vuelta++) {
        setAvisoXml(`Descargando boletas de honorarios (PDF) ${mes === hasta ? nombre(mes) : `de ${nombre(mes)} a ${nombre(hasta)}`}…${bajadas ? ` Van ${bajadas}.` : ''}`);
        const r = await siiBhePdf({ studyId, companyId: company.id, year: anio, month: mes, monthHasta: hasta });
        if (!r?.success) { fallas.push(r?.error || 'el SII no respondió'); break; }
        bajadas += r.bajadas || 0; vigentes += r.vigentes || 0; sinGlosa += r.sinGlosa || 0;
        fallas.push(...(r.fallas || [])); nulas.push(...(r.anuladas || []));
        if (!r.seguirEn) break;
        mes = r.seguirEn;
      }
      const claves = new Set(nulas.map(n => idBoletaHonorarios(n.rutEmisor, n.folio, n.tipoDoc)));
      const enRcv = rcvDocuments.filter(d => d.tipoRegistro === 'Honorarios' && (d as any).estado !== 'Anulado' && claves.has(idBoletaHonorarios(d.rutEmisor, d.folio, d.tipoDoc)));
      setAvisoXml([
        !vigentes && !fallas.length ? 'El SII no informa boletas de honorarios vigentes en el período.' : `Boletas de honorarios: ${bajadas} PDF nuevo(s) guardado(s). Se ven con el botón "Ver".`,
        claves.size ? `${claves.size} nula(s), no se bajaron.` : '',
        enRcv.length ? `Revisa: siguen en el RCV y están nulas en el SII: ${enRcv.map(d => `N° ${d.folio}`).join(', ')}.` : '',
        sinGlosa ? `En ${sinGlosa} no se pudo leer la glosa.` : '',
        fallas.length ? `No se pudo: ${fallas.slice(0, 3).join(' | ')}${fallas.length > 3 ? ` y ${fallas.length - 3} más` : ''}.` : '',
      ].filter(Boolean).join(' '));
      if (!enRcv.length && !fallas.length) setTimeout(() => setAvisoXml(''), 15000);
    } finally { setBajandoBoletas(false); }
  };
  const verBoletaPdf = async (d: any) => {
    const id = idBoletaHonorarios(d.rutEmisor, d.folio, d.tipoDoc);
    try {
      const x: any = (await getDoc(doc(db, 'studies', studyId, 'companies', company.id, 'bhePdf', id))).data();
      if (x?.bte) {
        abrirDocumento({ id: `bhe_${company.id}_${id}`, titulo: `BOLETA DE SERVICIOS DE TERCEROS N° ${d.folio}`, detalle: d.razonSocialEmisor || '', pestana: `N° ${d.folio} ${d.razonSocialEmisor || ''}`.trim(), nombreArchivo: `BTE_${d.folio}.pdf`, archivo: pdfBoletaTerceros(x.bte) });
        return;
      }
      if (!x?.pdfBase64) { alert('El PDF de esta boleta no está guardado. Descárgalo con "Boletas de honorarios (PDF)".'); return; }
      const bin = atob(x.pdfBase64);
      abrirDocumento({
        id: `bhe_${company.id}_${id}`, titulo: `BOLETA DE HONORARIOS N° ${d.folio}`, detalle: d.razonSocialEmisor || x.razonSocialEmisor || '', pestana: `N° ${d.folio} ${d.razonSocialEmisor || ''}`.trim(),
        nombreArchivo: `BHE_${id}.pdf`, archivo: new Blob([Uint8Array.from(bin, ch => ch.charCodeAt(0))], { type: 'application/pdf' }),
      });
    } catch (e: any) { alert('No se pudo abrir la boleta: ' + (e?.message || e)); }
  };

  const idXmlDocumento = (docItem: any, rutEmisor: string) =>
    `${String(rutEmisor || '').replace(/[^0-9kK]/g, '').slice(0, -1)}_${String(docItem.tipoDoc)}_${String(docItem.folio).replace(/[^0-9]/g, '')}`;
  const cargarIndiceXml = async () => {
    try {
      const refIdx = doc(companyRef, 'indices', 'dteXml');
      const snap = await getDoc(refIdx);
      if (snap.exists()) { setXmlIds(new Set(Object.keys((snap.data() as any).ids || {}))); return; }
      // Primera vez: se arma el índice desde los XML ya guardados
      const todos = await getDocs(collection(companyRef, 'dteXml'));
      const ids: Record<string, string> = {};
      todos.docs.forEach(d => { ids[d.id] = String((d.data() as any).period || ''); });
      await setDoc(refIdx, { ids }, { merge: true });
      setXmlIds(new Set(Object.keys(ids)));
    } catch (err) {
      console.warn('No se pudo leer el índice de XML:', err);
      setXmlIds(new Set());
    }
  };
  useEffect(() => { setXmlIds(null); cargarIndiceXml(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [company.id]);

  // Cargar XML de un facturador externo. MANDA EL RCV: cada XML se asocia a su documento del RCV (por RUT, tipo y folio,
  // sin mirar el mes) y toma el mes del RCV; nunca crea documentos en el RCV. El XML queda guardado para verlo con "Ver".
  const cargarXmlFacturador = async (archivos: File[]) => {
    try {
      setLoading(true);
      const snapRcv = await getDocs(collection(companyRef, 'rcvDocuments'));
      const rcv = snapRcv.docs.map(d => ({ ...(d.data() as any), id: d.id } as RCVDocument));
      const asociados: Record<string, number> = {};
      const sinRcv: string[] = [];
      const ajenos: string[] = [];
      let guardados = 0;
      let yaEstaban = 0;
      const nuevosIdx: Record<string, string> = {};
      // XML sueltos o ZIP del software del cliente; respeta la codificación del XML (ISO-8859-1)
      const { xmls, omitidos } = await leerArchivosFacturador(archivos);
      const vistos = new Set<string>();
      let repetidosEnCarga = 0;
      for (const f of xmls) {
        const dtes = separarDtesXml(f.texto, company.rut || '');
        for (const x of dtes) {
          if (!x.lado) { ajenos.push(`${f.nombre} folio ${x.folio}`); continue; }
          const idUnico = idDteXml(x.rutEmisor, x.tipo, x.folio);
          if (vistos.has(idUnico)) { repetidosEnCarga++; continue; }
          vistos.add(idUnico);
          const tipoRegistro = x.lado === 'EMITIDO' ? 'Venta' : 'Compra';
          const enRcv = documentoRcvDelXml(rcv, { tipoRegistro, rutEmisor: x.rutEmisor, rutReceptor: x.rutReceptor, tipoDoc: x.tipo, folio: x.folio });
          const periodo = enRcv?.period || x.fecha.slice(0, 7);
          const refXml = doc(companyRef, 'dteXml', idDteXml(x.rutEmisor, x.tipo, x.folio));
          if ((await getDoc(refXml)).exists()) yaEstaban++;
          await setDoc(refXml, {
            xml: x.xml, tipo: x.tipo, folio: x.folio.replace(/[^0-9]/g, ''), fecha: x.fecha,
            rutEmisor: x.rutEmisor, razonEmisor: x.razonEmisor, rutReceptor: x.rutReceptor, razonReceptor: x.razonReceptor,
            total: x.total, nroResol: x.nroResol, fchResol: x.fchResol, lado: x.lado,
            period: periodo, origen: 'FACTURADOR_EXTERNO', cargadoEn: new Date().toISOString(),
            ...(enRcv ? { rcvDocId: enRcv.id, sinRcv: false } : { sinRcv: true }),
          }, { merge: true });
          guardados++;
          nuevosIdx[idDteXml(x.rutEmisor, x.tipo, x.folio)] = periodo;
          if (enRcv) asociados[periodo] = (asociados[periodo] || 0) + 1;
          else sinRcv.push(`${tipoRegistro} tipo ${x.tipo} folio ${x.folio} (${x.fecha.split('-').reverse().join('-')})`);
        }
      }
      if (Object.keys(nuevosIdx).length) {
        await setDoc(doc(companyRef, 'indices', 'dteXml'), { ids: nuevosIdx }, { merge: true });
        setXmlIds(prev => new Set([...(prev || []), ...Object.keys(nuevosIdx)]));
      }
      const porMes = Object.entries(asociados).sort().map(([p, n]) => `• ${p}: ${n}`).join('\n');
      alert(`XML leídos: ${guardados}` + (yaEstaban ? ` (${guardados - yaEstaban} nuevo(s), ${yaEstaban} ya estaba(n) y solo se actualizaron: no se duplica nada).` : ' (todos nuevos).') + `\n\n` +
        (porMes ? `Asociados a su documento del RCV (en el mes del RCV):\n${porMes}\n\n` : '') +
        (sinRcv.length ? `Sin documento en el RCV (${sinRcv.length}): el XML queda guardado, pero no se agrega al RCV. Carga o sincroniza el RCV de ese mes y se verá con "Ver".\n${sinRcv.slice(0, 10).join('\n')}${sinRcv.length > 10 ? '\n…' : ''}\n\n` : '') +
        (ajenos.length ? `No son de esta empresa (${ajenos.length}): ${ajenos.slice(0, 5).join(', ')}${ajenos.length > 5 ? '…' : ''}\n\n` : '') +
        (repetidosEnCarga ? `Repetidos dentro de lo cargado (${repetidosEnCarga}): se guardó una sola vez.\n\n` : '') +
        (omitidos.length ? `Archivos que no son XML ni ZIP, omitidos (${omitidos.length}): ${omitidos.slice(0, 5).join(', ')}${omitidos.length > 5 ? '…' : ''}\n\n` : '') +
        (guardados ? 'Cada documento se ve con el botón "Ver" junto a su folio en el RCV.' : 'No se encontraron documentos DTE en los archivos.'));
      // Restos de cargas anteriores: la misma factura creada desde el XML en otro mes
      const restos = rcv.filter(d => (d as any).origenDocumento === 'FACTURADOR_EXTERNO' && !(d.estadoContabilizado || d.voucherId)
        && rcv.some(o => o.id !== d.id && (o as any).origenDocumento !== 'FACTURADOR_EXTERNO' && claveDte(o as any) === claveDte(d as any)));
      if (restos.length && window.confirm(`Una carga anterior de XML creó ${restos.length} documento(s) que ya están en el RCV en otro mes (${[...new Set(restos.map(r => r.period))].sort().join(', ')}). No están contabilizados.\n\n¿Eliminar esas copias? El documento del RCV no se toca.`)) {
        await Promise.all(restos.map(r => deleteDoc(doc(companyRef, 'rcvDocuments', r.id))));
        logAuditEvent({ userId: auth.currentUser?.uid || 'anon', userEmail: auth.currentUser?.email || '', studyId, companyId: company.id, action: 'ELIMINAR', module: 'RCV', details: `Copias de XML eliminadas (ya estaban en el RCV): ${restos.length}` } as any);
      }
      await fetchData();
    } catch (err: any) {
      alert('No se cargaron los XML: ' + (err?.message || err));
    } finally {
      setLoading(false);
    }
  };

  // Ver la versión impresa del DTE (XML descargado del SII y guardado en dteXml) desde la fila del RCV
  // Contraparte que identifica el XML de la fila (el emisor del documento)
  const rutEmisorDeFila = (docItem: any) => {
    const cleanCompRut = (company.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
    const cleanEmisorRut = (docItem.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase();
    return docItem.tipoRegistro === 'Venta' ? company.rut : (cleanEmisorRut && cleanEmisorRut !== cleanCompRut ? docItem.rutEmisor : (docItem.rutReceptor || docItem.rutEmisor));
  };
  const tieneXmlFila = (docItem: any) => !!xmlIds && TIPOS_DTE_CON_XML.has(String(docItem.tipoDoc)) && xmlIds.has(idXmlDocumento(docItem, rutEmisorDeFila(docItem)));
  // Pendientes en ambos sentidos: XML que aún no tienen su documento en el RCV, y documentos del RCV sin su XML.
  // Se calcula siempre contra el RCV vigente, así que se resuelven solos cuando llega el que falta.
  const pendientesXml = useMemo(() => {
    if (!xmlIds) return { xmlSinRcv: [] as { id: string; rut: string; tipo: string; folio: string }[], rcvSinXml: 0 };
    const idsRcv = new Set<string>();
    let rcvSinXml = 0;
    rcvDocuments.forEach(d => {
      if (!TIPOS_DTE_CON_XML.has(String(d.tipoDoc))) return;
      const id = idXmlDocumento(d, rutEmisorDeFila(d));
      idsRcv.add(id);
      if (d.period === selectedRcvPeriod && !xmlIds.has(id)) rcvSinXml++;
    });
    const xmlSinRcv = [...xmlIds].filter(id => !idsRcv.has(id)).map(id => { const [rut, tipo, folio] = id.split('_'); return { id, rut, tipo, folio }; });
    return { xmlSinRcv, rcvSinXml };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xmlIds, rcvDocuments, selectedRcvPeriod, company.rut]);

  const nombreMesCorto = (p?: string) => { const m = Number(String(p || '').slice(5, 7)); return m ? ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][m - 1] + ' ' + String(p).slice(0, 4) : ''; };
  const enVistaRcv = (d: any) => rcvVerAnio ? String(d.period || '').slice(0, 4) === selectedRcvPeriod.slice(0, 4) : d.period === selectedRcvPeriod;
  const contraparteRcv = (d: any) => d.tipoRegistro === 'Venta'
    ? { rut: d.rutReceptor || d.rutEmisor || '', nombre: d.razonSocialReceptor || d.razonSocialEmisor || '' }
    : { rut: d.rutEmisor || '', nombre: d.razonSocialEmisor || d.razonSocialReceptor || '' };
  const ordenarRcv = (a: any, b: any) => {
    const esBhe = (d: any) => d.tipoRegistro === 'Honorarios' || d.tipoDoc === 'BHE';
    const num = (v: any) => Number(v) || 0;
    const val = (d: any): string | number => {
      switch (rcvOrden.campo) {
        case 'fecha': return String(d.fechaEmision || '');
        case 'rut': return Number(String(contraparteRcv(d).rut).replace(/[^0-9kK]/g, '').slice(0, -1)) || 0;
        case 'nombre': return String(contraparteRcv(d).nombre).toUpperCase();
        case 'folio': return Number(String(d.folio || '').replace(/[^0-9]/g, '')) || 0;
        case 'neto': return esBhe(d) ? num(d.montoBruto || d.montoNeto) : num(d.montoNeto);
        case 'iva': return esBhe(d) ? num(d.montoRetencion ?? d.montoIva) : num(d.montoIva);
        case 'total': return esBhe(d) ? num(d.montoLiquido ?? d.montoTotal) : num(d.montoTotal);
        default: return `${d.period || ''}|${d.fechaEmision || ''}`;
      }
    };
    const x = val(a), y = val(b);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es');
    return c * rcvOrden.dir || String(a.fechaEmision || '').localeCompare(String(b.fechaEmision || ''));
  };
  const ordenarPor = (campo: typeof rcvOrden.campo) => setRcvOrden(o => o.campo === campo ? { campo, dir: (o.dir === 1 ? -1 : 1) as 1 | -1 } : { campo, dir: (['neto', 'iva', 'total'].includes(campo) ? -1 : 1) as 1 | -1 });
  const flechaOrden = (campo: typeof rcvOrden.campo) => rcvOrden.campo === campo ? (rcvOrden.dir === 1 ? ' ▲' : ' ▼') : '';

  const auxPorRut = useMemo(() => {
    const m = new Map<string, Auxiliary>();
    for (const a of auxiliaries) { const k = String(a.rut || '').replace(/[^0-9kK]/g, '').toUpperCase(); if (k && !m.has(k)) m.set(k, a); }
    return m;
  }, [auxiliaries]);
  const auxDeRut = (rut?: string) => auxPorRut.get(String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase());
  /** RUT nuevo: sin ficha en el Maestro, o con ficha creada sin configurar (sin cuentas ni glosa). */
  const esRutNuevo = (rut?: string) => {
    const a: any = auxDeRut(rut);
    if (!a) return true;
    return !a.defaultGloss && !a.defaultGlossVentas && !a.defaultDebtorAccountId && !a.defaultCreditorAccountId
      && !a.defaultIncomeAccountId && !a.defaultExpenseAccountId && !a.defaultExpenseOrIncomeAccountId;
  };
  const abrirAuxDesdeRcv = (rut: string, nombre: string, tipoRegistro?: string) => {
    const a = auxDeRut(rut);
    setEditingAuxiliary(a || null);
    setAuxNuevoDesdeRcv(a ? null : { rut, name: nombre, role: tipoRegistro === 'Venta' ? 'Deudor' : tipoRegistro === 'Honorarios' ? 'Honorarios' : 'Acreedor' });
    setAuxModalRcvOpen(true);
  };

  const pasaFiltrosRcv = (d: any) => {
    if (rcvSoloNuevos && !esRutNuevo(contraparteRcv(d).rut)) return false;
    if (rcvFiltroEstado === 'CONTABILIZADO' && !(d.estadoContabilizado || d.voucherId)) return false;
    if (rcvFiltroEstado === 'PENDIENTE' && (d.estadoContabilizado || d.voucherId)) return false;
    if (rcvFiltroTipoDoc !== 'TODOS' && String(d.tipoDoc) !== rcvFiltroTipoDoc) return false;
    if (rcvFiltroXml === 'CON' && !tieneXmlFila(d) && !boletaPdfDe(d)) return false;
    if (rcvFiltroXml === 'SIN' && (tieneXmlFila(d) || boletaPdfDe(d))) return false;
    const q = rcvBuscar.trim().toLowerCase();
    if (!q) return true;
    const soloNum = q.replace(/[^0-9k]/g, '');
    const texto = [d.razonSocialEmisor, d.razonSocialReceptor, d.nombreTipoDoc].join(' ').toLowerCase();
    if (texto.includes(q)) return true;
    if (soloNum) {
      const ruts = [d.rutEmisor, d.rutReceptor].map(r => String(r || '').replace(/[^0-9kK]/g, '').toLowerCase());
      if (ruts.some(r => r.includes(soloNum))) return true;
      if (String(d.folio || '').replace(/[^0-9]/g, '') === soloNum.replace(/k/g, '')) return true;
      const montos = [d.montoTotal, d.montoNeto, d.montoLiquido].map(m => String(Math.round(Number(m) || 0)));
      if (montos.includes(soloNum)) return true;
    }
    return false;
  };

  const verXmlDocumentoRcv = async (docItem: any, rutEmisor: string) => {
    const limpio = String(rutEmisor || '').replace(/[^0-9kK]/g, '');
    const cuerpo = limpio.slice(0, -1);
    const tipo = String(docItem.tipoDoc);
    const folio = String(docItem.folio).replace(/[^0-9]/g, '');
    try {
      const snap = await getDoc(doc(db, 'studies', studyId, 'companies', company.id, 'dteXml', `${cuerpo}_${tipo}_${folio}`));
      if (!snap.exists()) {
        const lado = docItem.tipoRegistro === 'Venta' ? 'Documentos emitidos (XML)' : 'Documentos recibidos (XML)';
        alert(`Este documento aún no tiene su XML en Gest_OK.\n\nSi lo emitió el facturador gratuito del SII: abre "${lado}" en el RCV del mes de emisión (${String(docItem.fechaEmision || '').slice(0, 7)}) y pulsa "Descargar desde el SII".\nSi viene de otro facturador: cárgalo con "Cargar XML de facturador". Luego vuelve a pulsar "Ver".`);
        return;
      }
      const g = { id: snap.id, ...(snap.data() as any) };
      const venta = docItem.tipoRegistro === 'Venta';
      abrirDocumento({
        id: `dte_${company.id}_${snap.id}`, titulo: `${NOMBRE_DTE[tipo] || `Documento ${tipo}`} N° ${folio}`, detalle: (venta ? docItem.razonSocialReceptor : docItem.razonSocialEmisor) || '',
        pestana: `N° ${folio} ${(venta ? docItem.razonSocialReceptor : docItem.razonSocialEmisor) || ''}`.trim(),
        nombreArchivo: `DTE_${venta ? '' : `${cuerpo}_`}${tipo}_${folio}.pdf`, archivo: pdfDeDte(g, (company as any).siiUnidadOperativa).output('blob'),
        descargas: g.xml ? [{ texto: 'XML', nombre: `DTE_${venta ? '' : `${cuerpo}_`}${tipo}_${folio}.xml`, archivo: archivoXmlDte(g.xml) }] : undefined,
      });
    } catch (e: any) {
      alert('No se pudo abrir el documento: ' + (e?.message || e));
    }
  };

  // Después de aprender una cuenta, reintenta el documento con los parámetros ya actualizados
  useEffect(() => {
    const id = reintentoPendiente.current;
    if (!id) return;
    reintentoPendiente.current = null;
    handleContabilizarSingle(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rcvParams]);

  const responderPreguntaCuenta = async () => {
    if (!preguntaCuenta || !respuestaCuentaId) return;
    const k = preguntaCuenta.p.parametro;
    try {
      await setDoc(doc(db, 'studies', studyId, 'companies', company.id, 'config', 'rcvParams'), { [k]: respuestaCuentaId }, { merge: true });
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon', userEmail: auth.currentUser?.email || '', studyId, companyId: company.id,
        action: 'MODIFICAR', module: 'COMPROBANTES',
        details: `Parámetros RCV: se definió la cuenta "${preguntaCuenta.p.etiqueta}" al contabilizar (el sistema preguntó y la recordará).`,
        metadata: { parametro: k, accountId: respuestaCuentaId },
      });
      reintentoPendiente.current = preguntaCuenta.reintentarDocId || null;
      setPreguntaCuenta(null);
      setRcvParams(prev => ({ ...(prev || {}), [k]: respuestaCuentaId } as RCVAccountingParams));
    } catch (e: any) {
      alert('No se pudo guardar la cuenta: ' + (e?.message || e));
    }
  };

  const handleContabilizarSingle = async (docId: string) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede contabilizar documentos contables ni generar comprobantes.');
      return;
    }
    try {
      const docItem = rcvDocuments.find(d => d.id === docId);
      if (!docItem) return;

      const targetPeriod = docItem.period || (docItem.fechaEmision ? docItem.fechaEmision.substring(0, 7) : selectedRcvPeriod);
      const periodCheck = checkIsPeriodClosed(targetPeriod);
      if (periodCheck.isClosed) {
        alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nPara contabilizar documentos en este período (${targetPeriod}), debes abrirlo primero en 'Configuraciones > Períodos Contables'.`);
        return;
      }

      rcvEnlazados.current = 0;
      if (!(await reservarContabilizacionRcv(docId))) {
        alert(rcvEnlazados.current ? 'Este documento ya tenía comprobante: quedó enlazado a él (no se creó otro).' : 'Este documento ya tiene comprobante (o se está contabilizando). No se creó otro. Actualizando la lista.');
        await fetchData();
        return;
      }
      try {
      const nextVoucherNum = await siguienteNumeroComprobante();

      await withProcess(
        `Contabilizando documento Doc ${docItem.tipoDoc || 'DTE'} Folio #${docItem.folio}...`,
        async (updateProgress) => {
          updateProgress({
            current: 1,
            total: 1,
            message: `Generando Comprobante N° ${nextVoucherNum}`,
            stage: `${docItem.razonSocialEmisor || docItem.rutEmisor}`
          });
          const voucherData = buildVoucherForRcvDocument(await enriquecerConXml(await enriquecerExportacion(docItem)), nextVoucherNum);

          // Finanzas valida y graba el comprobante; el documento del RCV queda enlazado en la misma operación
          const newVoucherRef = await registrarAsiento({ studyId, companyId: company.id }, {
            comprobante: voucherData,
            enlaces: [{ coleccion: 'rcvDocuments', id: docId, campos: (vid) => ({ estadoContabilizado: true, voucherId: vid }) }],
          });

          // Audit Log
          logAuditEvent({
            userId: auth.currentUser?.uid || 'anon',
            userEmail: auth.currentUser?.email || '',
            studyId,
            companyId: company.id,
            action: 'CONTABILIZAR',
            module: 'COMPROBANTES',
            details: `Contabilización de Doc RCV ${docItem.tipoDoc} Folio #${docItem.folio} (${docItem.razonSocialEmisor}) -> Comprobante N° ${nextVoucherNum} en ${company.name}`,
            metadata: {
              voucherNumber: nextVoucherNum,
              rcvDocId: docId,
              folio: docItem.folio,
              tipoDoc: docItem.tipoDoc,
              montoTotal: docItem.montoTotal
            }
          });
        }
      );

      alert(`¡Documento contabilizado con éxito! Comprobante N° ${nextVoucherNum} generado.`);
      } finally { liberarContabilizacionRcv(docId); }
      await fetchData();
    } catch (err: any) {
      if (err instanceof PreguntaCuenta) { setRespuestaCuentaId(''); setVerTodasCuentas(false); setPreguntaCuenta({ p: err, reintentarDocId: docId }); return; }
      console.error("Error contabilizando documento:", err);
      alert('Error al contabilizar: ' + err.message);
    }
  };

  const handleContabilizarSelected = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede contabilizar documentos contables.');
      return;
    }
    if (selectedRcvIds.length === 0) return;

    // Verificar si alguno de los documentos seleccionados pertenece a un período cerrado
    const targetDocs = rcvDocuments.filter(d => selectedRcvIds.includes(d.id) && !d.estadoContabilizado);
    for (const docItem of targetDocs) {
      const targetPeriod = docItem.period || (docItem.fechaEmision ? docItem.fechaEmision.substring(0, 7) : selectedRcvPeriod);
      const periodCheck = checkIsPeriodClosed(targetPeriod);
      if (periodCheck.isClosed) {
        alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nEl documento Folio #${docItem.folio} (${docItem.razonSocialEmisor}) pertenece al período ${targetPeriod} que está CERRADO. Abre el período antes de contabilizar.`);
        return;
      }
    }

    try {
      let currentMaxNum = vouchers.reduce((max, v) => Math.max(max, v.voucherNumber || 0), 0);
      let count = 0;
      rcvEnlazados.current = 0;
      const errores: string[] = [];
      let primeraPregunta: PreguntaCuenta | null = null;
      const targetIds = [...selectedRcvIds];

      await withProcess(
        `Contabilizando ${targetIds.length} documentos seleccionados...`,
        async (updateProgress) => {
          for (let i = 0; i < targetIds.length; i++) {
            const id = targetIds[i];
            const docItem = rcvDocuments.find(d => d.id === id);
            if (!docItem || docItem.estadoContabilizado) continue;
            if (!(await reservarContabilizacionRcv(id))) continue;

            currentMaxNum++;
            count++;
            updateProgress({
              current: i + 1,
              total: targetIds.length,
              message: `Contabilizando (${i + 1}/${targetIds.length}): Doc ${docItem.tipoDoc} #${docItem.folio}`,
              stage: docItem.razonSocialEmisor || docItem.rutEmisor
            });

            try {
              const voucherData = buildVoucherForRcvDocument(await enriquecerConXml(await enriquecerExportacion(docItem)), currentMaxNum);
              // Finanzas valida y graba; el documento del RCV queda enlazado en la misma operación
              await registrarAsiento({ studyId, companyId: company.id }, {
                comprobante: voucherData,
                enlaces: [{ coleccion: 'rcvDocuments', id, campos: (vid) => ({ estadoContabilizado: true, voucherId: vid }) }],
              });
            } catch (e: any) {
              if (e instanceof PreguntaCuenta && !primeraPregunta) primeraPregunta = e;
              errores.push(`${docItem.tipoDoc} N° ${docItem.folio}: ${e?.message || e}`);
              currentMaxNum--; count--; // el número reservado lo usa el siguiente documento
            }
            liberarContabilizacionRcv(id);
          }
        }
      );

      // Audit Log
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'CONTABILIZAR',
        module: 'COMPROBANTES',
        details: `Contabilización masiva seleccionada de ${count} documentos RCV en ${company.name}`,
        metadata: {
          documentosContabilizados: count,
          ids: targetIds
        }
      });

      setSelectedRcvIds([]);
      alert(`Se contabilizaron ${count} documentos exitosamente y se generaron sus respectivos comprobantes.` + (rcvEnlazados.current ? `\n\n${rcvEnlazados.current} documento(s) ya tenían comprobante y quedaron enlazados a él (no se duplicó).` : '') + (errores.length ? `\n\nNo se pudieron contabilizar ${errores.length}:\n${errores.slice(0, 8).join('\n')}` : ''));
      if (primeraPregunta) { setRespuestaCuentaId(''); setVerTodasCuentas(false); setPreguntaCuenta({ p: primeraPregunta }); }
      await fetchData();
    } catch (err: any) {
      console.error("Error contabilizando seleccionados:", err);
      alert('Error al contabilizar seleccionados: ' + err.message);
    }
  };

  const handleContabilizarAllPending = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede contabilizar documentos contables.');
      return;
    }

    const periodCheck = checkIsPeriodClosed(selectedRcvPeriod);
    if (periodCheck.isClosed) {
      alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nEl período ${selectedRcvPeriod} está CERRADO. Abre el período en 'Configuraciones > Períodos Contables'para centralizar.`);
      return;
    }

    try {
      const pendingDocs = rcvDocuments.filter(d => d.period === selectedRcvPeriod && !d.estadoContabilizado);
      if (pendingDocs.length === 0) {
        alert(`No hay documentos pendientes por contabilizar en el período ${selectedRcvPeriod}.`);
        return;
      }

      let currentMaxNum = vouchers.reduce((max, v) => Math.max(max, v.voucherNumber || 0), 0);
      let count = 0;
      rcvEnlazados.current = 0;
      const errores: string[] = [];
      let primeraPregunta: PreguntaCuenta | null = null;

      await withProcess(
        `Centralizando ${pendingDocs.length} documentos pendientes del período ${selectedRcvPeriod}...`,
        async (updateProgress) => {
          for (let i = 0; i < pendingDocs.length; i++) {
            const docItem = pendingDocs[i];
            if (!(await reservarContabilizacionRcv(docItem.id))) continue;
            currentMaxNum++;
            count++;
            updateProgress({
              current: i + 1,
              total: pendingDocs.length,
              message: `Centralizando (${i + 1}/${pendingDocs.length}): Doc ${docItem.tipoDoc} #${docItem.folio}`,
              stage: `${docItem.tipoRegistro} - ${docItem.razonSocialEmisor || docItem.rutEmisor}`
            });

            let voucherData: any;
            try {
              voucherData = buildVoucherForRcvDocument(await enriquecerConXml(await enriquecerExportacion(docItem)), currentMaxNum);
            } catch (e: any) {
              // p. ej. falta una cuenta en Parámetros RCV: se informa y se sigue con los demás
              if (e instanceof PreguntaCuenta && !primeraPregunta) primeraPregunta = e;
              errores.push(`${docItem.tipoDoc} N° ${docItem.folio}: ${e?.message || e}`);
              currentMaxNum--; count--;
              liberarContabilizacionRcv(docItem.id);
              continue;
            }
            try {
              // Finanzas valida y graba; el documento del RCV queda enlazado en la misma operación
              await registrarAsiento({ studyId, companyId: company.id }, {
                comprobante: voucherData,
                enlaces: [{ coleccion: 'rcvDocuments', id: docItem.id, campos: (vid) => ({ estadoContabilizado: true, voucherId: vid }) }],
              });
            } catch (e: any) {
              errores.push(`${docItem.tipoDoc} N° ${docItem.folio}: ${e?.message || e}`);
              currentMaxNum--; count--; // el número reservado lo usa el siguiente documento
            }
            liberarContabilizacionRcv(docItem.id);
          }
        }
      );

      // Audit Log
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'CONTABILIZAR',
        module: 'COMPROBANTES',
        details: `Centralización completa de ${count} documentos pendientes del período ${selectedRcvPeriod} en ${company.name}`,
        metadata: {
          periodo: selectedRcvPeriod,
          documentosCentralizados: count
        }
      });

      alert(`Se contabilizaron ${count} documentos pendientes del período ${selectedRcvPeriod} en Comprobantes Contables.` +
        (rcvEnlazados.current ? `\n\n${rcvEnlazados.current} documento(s) ya tenían comprobante y quedaron enlazados a él (no se duplicó).` : '') +
        (errores.length ? `\n\nNo se pudieron contabilizar ${errores.length}:\n${errores.slice(0, 8).join('\n')}` : ''));
      if (primeraPregunta) { setRespuestaCuentaId(''); setVerTodasCuentas(false); setPreguntaCuenta({ p: primeraPregunta }); }
      await fetchData();
    } catch (err: any) {
      console.error("Error contabilizando pendientes:", err);
      alert('Error al contabilizar pendientes: ' + err.message);
    }
  };

  // Descontabilizar un período completo del RCV: borra los comprobantes generados desde sus documentos y los deja
  // Pendientes, sin borrar los documentos. No toca comprobantes manuales ni los que agrupan documentos de otros períodos;
  // los comprobantes ya conciliados con el banco se dejan como están y se informan.
  const handleDescontabilizarPeriodo = async () => {
    if (isReadOnly) { alert('Modo Solo Lectura: el perfil Observador no puede descontabilizar.'); return; }
    const periodCheck = checkIsPeriodClosed(selectedRcvPeriod);
    if (periodCheck.isClosed) {
      alert(`Acción bloqueada: el período ${selectedRcvPeriod} está CERRADO. Ábrelo en 'Configuraciones > Períodos Contables' para descontabilizar.`);
      return;
    }
    // Con documentos marcados en la tabla se descontabilizan solo esos; si no hay marcados, todo el período
    const marcados = selectedRcvIds.length > 0;
    const docsPeriodo = rcvDocuments.filter(d => d.estadoContabilizado && (marcados ? selectedRcvIds.includes(d.id) : d.period === selectedRcvPeriod));
    if (docsPeriodo.length === 0) { alert(marcados ? 'Ninguno de los documentos marcados está contabilizado.' : `No hay documentos contabilizados en el período ${selectedRcvPeriod}.`); return; }
    const idsPeriodo = new Set(marcados ? docsPeriodo.map(d => d.id) : rcvDocuments.filter(d => d.period === selectedRcvPeriod).map(d => d.id));
    // comprobantes de estos documentos
    const comprobantes = vouchers.filter(v =>
      (v.createdFromRcvId && idsPeriodo.has(v.createdFromRcvId)) || docsPeriodo.some(d => d.voucherId === v.id));
    const recsSnap = await getDocs(collection(companyRef, 'bankReconciliations'));
    const conciliados = new Set<string>();
    recsSnap.forEach(r => (r.data() as BankReconciliation).lines?.forEach(l => l.matchedVoucherId && conciliados.add(l.matchedVoucherId)));
    const aBorrar = comprobantes.filter(v => {
      if (conciliados.has(v.id)) return false;
      // si el comprobante agrupa documentos de otro período, no se toca
      const ligados = rcvDocuments.filter(d => d.voucherId === v.id || d.id === v.createdFromRcvId);
      return ligados.every(d => idsPeriodo.has(d.id));
    });
    const omitidos = comprobantes.length - aBorrar.length;
    if (!window.confirm(`DESCONTABILIZAR ${marcados ? `${docsPeriodo.length} DOCUMENTO(S) MARCADO(S)` : `PERÍODO ${selectedRcvPeriod}`}\n\n• Se eliminarán ${aBorrar.length} comprobante(s) generados desde el RCV.\n• ${docsPeriodo.length} documento(s) quedarán como "Pendiente" (los documentos NO se borran).\n` +
      (omitidos ? `• ${omitidos} comprobante(s) no se tocarán (conciliados con el banco o con documentos de otros períodos).\n` : '') +
      `\nLuego puedes volver a contabilizarlos en el orden correcto. ¿Continuar?`)) return;
    let borrados = 0;
    let pareosQuitados = 0;
    try {
      // Finanzas: todos los comprobantes a eliminar deben estar en períodos abiertos (antes de tocar el RCV)
      await exigirPeriodosAbiertos({ studyId, companyId: company.id }, aBorrar.map(v => v.id), 'eliminar');
      await withProcess(`Descontabilizando ${selectedRcvPeriod}...`, async (updateProgress) => {
        for (let i = 0; i < aBorrar.length; i++) {
          const v = aBorrar[i];
          updateProgress({ current: i + 1, total: aBorrar.length, message: `Comprobante N° ${v.voucherNumber}`, stage: 'Eliminando comprobantes del RCV' });
          for (const d of rcvDocuments.filter(d => d.voucherId === v.id || d.id === v.createdFromRcvId)) {
            await updateDoc(doc(companyRef, 'rcvDocuments', d.id), { estadoContabilizado: false, voucherId: null });
          }
          await eliminarAsientos({ studyId, companyId: company.id }, [v.id]);
          borrados++;
        }
        // Pareos del análisis de cuentas que usaban esos comprobantes: ya no valen (la otra partida, p. ej. el pago,
        // vuelve a quedar abierta para asociarse a la factura recontabilizada). La conciliación bancaria no se toca.
        const borradosIds = new Set(aBorrar.map(v => v.id));
        const pareosSnap = await getDocs(collection(companyRef, 'accountMatches'));
        for (const m of pareosSnap.docs) {
          const lineas = ((m.data() as any).matchedLines || []) as { voucherId: string }[];
          if (lineas.some(l => borradosIds.has(l.voucherId))) { await deleteDoc(m.ref); pareosQuitados++; }
        }
        // documentos marcados como contabilizados cuyo comprobante ya no existe: quedan Pendientes
        const vigentes = new Set(vouchers.map(v => v.id));
        for (const d of docsPeriodo) {
          if (!d.voucherId || !vigentes.has(d.voucherId)) await updateDoc(doc(companyRef, 'rcvDocuments', d.id), { estadoContabilizado: false, voucherId: null });
        }
      });
      logAuditEvent({ userId: auth.currentUser?.uid || 'anon', userEmail: auth.currentUser?.email || '', studyId, companyId: company.id,
        action: 'ELIMINAR', module: 'COMPROBANTES', details: `Descontabilización del RCV ${selectedRcvPeriod}: ${borrados} comprobante(s) eliminados`, metadata: { periodo: selectedRcvPeriod, comprobantes: borrados } });
      setSelectedRcvIds([]);
      alert(`Listo: se eliminaron ${borrados} comprobante(s) y ${docsPeriodo.length} documento(s) quedaron como Pendientes.` + (omitidos ? `\n${omitidos} comprobante(s) no se tocaron (conciliados o con documentos de otros períodos).` : '') +
        (pareosQuitados ? `\n${pareosQuitados} pareo(s) del análisis de cuentas se deshicieron: los pagos quedan abiertos para asociarse a la factura cuando la vuelvas a contabilizar.` : '') +
        `\nLos pagos y su conciliación bancaria no se tocaron.`);
      await fetchData();
    } catch (err: any) {
      alert('Error al descontabilizar: ' + (err?.message || err) + (borrados ? `\n(Se alcanzaron a eliminar ${borrados}.)` : ''));
      await fetchData();
    }
  };

  // Voucher Management: Create, Edit, Anular, Delete
  const handleOpenCreateVoucher = () => {
    const nextVoucherNum = (vouchers.reduce((max, v) => Math.max(max, v.voucherNumber || 0), 0)) + 1;
    const today = new Date().toISOString().split('T')[0];
    const period = today.substring(0, 7);
    setVoucherForm({
      voucherNumber: nextVoucherNum,
      date: today,
      period,
      type: 'Traspaso',
      gloss: '',
      status: 'Valido',
      lines: [
        { accountId: '', accountCode: '', accountName: '', debit: 0, credit: 0, auxiliaryRut: '', documentRef: '', gloss: '' },
        { accountId: '', accountCode: '', accountName: '', debit: 0, credit: 0, auxiliaryRut: '', documentRef: '', gloss: '' }
      ]
    });
  };

  const handleOpenVoucherModal = (voucherRef: Voucher | string | number) => {
    if (!voucherRef) return;
    if (typeof voucherRef === 'object' && 'lines' in voucherRef) {
      setSelectedVoucher(voucherRef as Voucher);
      return;
    }
    
    const refStr = String(voucherRef).trim();
    const refNum = Number(voucherRef);

    const found = vouchers.find(v => 
      v.id === refStr ||
      String(v.voucherNumber) === refStr ||
      (!isNaN(refNum) && Number(v.voucherNumber) === refNum)
    );

    if (found) {
      setSelectedVoucher(found);
    } else {
      notify.warning(`No se encontró el comprobante N° ${voucherRef} en los registros de la empresa.`, 'Comprobante no encontrado');
    }
  };

  // Handle actions triggered from KeyboardShortcutsModal or Global Shortcuts
  const handleShortcutAction = (actionKey: string) => {
    switch (actionKey) {
      case 'OPEN_COMMAND_PALETTE':
        setIsCommandPaletteOpen(true);
        break;
      case 'SAVE_ACTIVE_FORM': {
        const formElement = document.querySelector('form[data-voucher-form="true"]') as HTMLFormElement | null;
        if (formElement) {
          formElement.requestSubmit();
        } else {
          const rcvForm = document.querySelector('form[data-rcv-edit-form="true"]') as HTMLFormElement | null;
          if (rcvForm) {
            rcvForm.requestSubmit();
          }
        }
        window.dispatchEvent(new CustomEvent('gestok-save-form'));
        break;
      }
      case 'NEW_VOUCHER':
        handleOpenModuleInTab('vouchers');
        setTimeout(() => handleOpenCreateVoucher(), 60);
        break;
      case 'TOGGLE_CALCULATOR':
        setShowCalculator(prev => !prev);
        break;
      case 'NAV_VOUCHERS':
        handleOpenModuleInTab('vouchers');
        break;
      case 'NAV_LIBRO_DIARIO':
        handleOpenModuleInTab('libroDiario');
        break;
      case 'NAV_LIBRO_MAYOR':
        handleOpenModuleInTab('libroMayor');
        break;
      case 'NAV_BALANCE_8':
        handleOpenModuleInTab('balance8');
        break;
      case 'NAV_AUXILIARES':
        handleOpenModuleInTab('analisisAuxiliares');
        break;
      case 'NAV_CONCILIACION':
        handleOpenModuleInTab('conciliacionBancaria');
        break;
      case 'NAV_RCV':
        handleOpenModuleInTab('rcv');
        break;
      case 'NAV_F29':
        handleOpenModuleInTab('formulario29');
        break;
      case 'NAV_LIQUIDACIONES':
        handleOpenModuleInTab('liquidaciones');
        break;
      case 'NAV_ESTADO_RESULTADOS':
        handleOpenModuleInTab('estadoResultados');
        break;
      case 'NEXT_TAB':
        setOpenTabs(currentTabs => {
          if (currentTabs.length <= 1) return currentTabs;
          const currentIndex = currentTabs.findIndex(t => t.id === activeTabId);
          const nextIndex = (currentIndex + 1) % currentTabs.length;
          const nextTab = currentTabs[nextIndex];
          setActiveTabId(nextTab.id);
          setActiveTab(nextTab.moduleId as any);
          return currentTabs;
        });
        break;
      case 'PREV_TAB':
        setOpenTabs(currentTabs => {
          if (currentTabs.length <= 1) return currentTabs;
          const currentIndex = currentTabs.findIndex(t => t.id === activeTabId);
          const prevIndex = (currentIndex - 1 + currentTabs.length) % currentTabs.length;
          const prevTab = currentTabs[prevIndex];
          setActiveTabId(prevTab.id);
          setActiveTab(prevTab.moduleId as any);
          return currentTabs;
        });
        break;
      case 'NEW_TAB':
        handleOpenModuleInTab('home');
        break;
      case 'CLOSE_TAB':
        handleCloseTab(activeTabId);
        break;
      case 'TOGGLE_ZEN_MODE':
        setIsZenMode(prev => !prev);
        break;
      case 'TOGGLE_DOCK':
        handleSetDockPosition(dockPosition === 'hidden' ? 'left' : dockPosition === 'left' ? 'bottom' : 'hidden');
        break;
      default:
        break;
    }
  };

  // Global Keyboard Shortcuts (Navigation between tabs, Save voucher, Search, Help modal)
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName?.toLowerCase();
      const isEditable = tag === 'input' || tag === 'textarea' || (activeEl as HTMLElement)?.isContentEditable;

      // 1. Omnisearch / Command Palette: Cmd+K / Ctrl+K
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        setIsCommandPaletteOpen(prev => !prev);
        return;
      }

      // 2. Guía de Atajos: F1 o Shift+? / Alt+H
      if (e.key === 'F1' || (e.altKey && e.key.toLowerCase() === 'h') || (e.shiftKey && e.key === '?' && !isEditable)) {
        e.preventDefault();
        e.stopPropagation();
        setShowKeyboardShortcutsModal(prev => !prev);
        return;
      }

      // 3. Guardar Comprobante / Formulario Activo: F2 o Cmd+S / Ctrl+S
      if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) {
        e.preventDefault();
        e.stopPropagation();
        if (voucherForm && distributingLineIdx === null && editingAnalysisLineIdx === null) {
          const formElement = document.querySelector('form[data-voucher-form="true"]') as HTMLFormElement | null;
          if (formElement) formElement.requestSubmit();
        } else if (editingRcvDoc) {
          const rcvForm = document.querySelector('form[data-rcv-edit-form="true"]') as HTMLFormElement | null;
          if (rcvForm) rcvForm.requestSubmit();
        }
        window.dispatchEvent(new CustomEvent('gestok-save-form'));
        return;
      }

      // 3b. Agregar línea al comprobante abierto: tecla Insert (Ins) o Alt+L
      if (voucherForm && distributingLineIdx === null && editingAnalysisLineIdx === null && (e.key === 'Insert' || (e.altKey && e.key.toLowerCase() === 'l'))) {
        e.preventDefault();
        e.stopPropagation();
        agregarLineaComprobante();
        return;
      }

      // 4. Crear Nuevo Comprobante: Alt+N
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        e.stopPropagation();
        handleOpenModuleInTab('vouchers');
        setTimeout(() => handleOpenCreateVoucher(), 60);
        return;
      }

      // 5. Calculadora Táctica: Alt+C
      if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        e.stopPropagation();
        setShowCalculator(prev => !prev);
        return;
      }

      // 6. Abrir Selector de Nueva Pestaña: Alt+T
      if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        e.stopPropagation();
        handleOpenModuleInTab('home');
        return;
      }

      // 7. Navegación directa por módulos: Alt + 1..9, 0
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') { e.preventDefault(); handleOpenModuleInTab('vouchers'); return; }
        if (e.key === '2') { e.preventDefault(); handleOpenModuleInTab('libroDiario'); return; }
        if (e.key === '3') { e.preventDefault(); handleOpenModuleInTab('libroMayor'); return; }
        if (e.key === '4') { e.preventDefault(); handleOpenModuleInTab('balance8'); return; }
        if (e.key === '5') { e.preventDefault(); handleOpenModuleInTab('analisisAuxiliares'); return; }
        if (e.key === '6') { e.preventDefault(); handleOpenModuleInTab('conciliacionBancaria'); return; }
        if (e.key === '7') { e.preventDefault(); handleOpenModuleInTab('rcv'); return; }
        if (e.key === '8') { e.preventDefault(); handleOpenModuleInTab('formulario29'); return; }
        if (e.key === '9') { e.preventDefault(); handleOpenModuleInTab('liquidaciones'); return; }
        if (e.key === '0') { e.preventDefault(); handleOpenModuleInTab('estadoResultados'); return; }

        // Alt+ArrowRight / Alt+ArrowLeft para cambiar de pestaña
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setOpenTabs(currentTabs => {
            if (currentTabs.length <= 1) return currentTabs;
            const currentIndex = currentTabs.findIndex(t => t.id === activeTabId);
            const nextIndex = (currentIndex + 1) % currentTabs.length;
            const nextTab = currentTabs[nextIndex];
            setActiveTabId(nextTab.id);
            setActiveTab(nextTab.moduleId as any);
            return currentTabs;
          });
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setOpenTabs(currentTabs => {
            if (currentTabs.length <= 1) return currentTabs;
            const currentIndex = currentTabs.findIndex(t => t.id === activeTabId);
            const prevIndex = (currentIndex - 1 + currentTabs.length) % currentTabs.length;
            const prevTab = currentTabs[prevIndex];
            setActiveTabId(prevTab.id);
            setActiveTab(prevTab.moduleId as any);
            return currentTabs;
          });
          return;
        }
      }

      // 8. Ctrl+Tab / Ctrl+Shift+Tab to cycle tabs
      if ((e.ctrlKey || e.metaKey) && e.key === 'Tab') {
        e.preventDefault();
        setOpenTabs(currentTabs => {
          if (currentTabs.length <= 1) return currentTabs;
          const currentIndex = currentTabs.findIndex(t => t.id === activeTabId);
          const nextIndex = e.shiftKey
            ? (currentIndex - 1 + currentTabs.length) % currentTabs.length
            : (currentIndex + 1) % currentTabs.length;
          const nextTab = currentTabs[nextIndex];
          setActiveTabId(nextTab.id);
          setActiveTab(nextTab.moduleId as any);
          return currentTabs;
        });
        return;
      }

      // 9. Ctrl+W to close active tab (when not in input)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        if (!isEditable) {
          e.preventDefault();
          handleCloseTab(activeTabId);
        }
        return;
      }

      // 10. F11 or Ctrl+B to toggle Zen mode
      if (e.key === 'F11' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b')) {
        e.preventDefault();
        setIsZenMode(prev => !prev);
        return;
      }

      // 11. Ctrl+D to toggle dock
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (!isEditable) {
          e.preventDefault();
          handleSetDockPosition(dockPosition === 'hidden' ? 'left' : dockPosition === 'left' ? 'bottom' : 'hidden');
        }
        return;
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [activeTabId, dockPosition, voucherForm, distributingLineIdx, editingAnalysisLineIdx, editingRcvDoc]);

  const handleOpenEditVoucher = (v: Voucher) => {
    setVoucherForm({
      id: v.id,
      voucherNumber: v.voucherNumber,
      date: v.date,
      period: v.period || v.date.substring(0, 7),
      type: v.type,
      gloss: v.gloss,
      status: v.status || 'Valido',
      lines: (v.lines || []).map(l => ({ ...l })),
      createdFromRcvId: v.createdFromRcvId
    });
  };

  // ── Comprobantes a Excel (formato de la Carga Masiva) y duplicar ──
  const exportarComprobantesExcel = (lista: Voucher[], nombre: string) => {
    const validos = lista.filter(v => v.status !== 'Anulado');
    if (!validos.length) { alert('No hay comprobantes válidos para exportar.'); return; }
    const ws = XLSX.utils.aoa_to_sheet(filasComprobantes(validos, company.customAccountColumns || []));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Comprobantes');
    XLSX.writeFile(wb, `${nombre}_${(company.rut || '').replace(/[^0-9kK]/g, '')}.xlsx`);
  };
  const [duplicando, setDuplicando] = useState<{ v: Voucher; fecha: string; glosa: string; guardando?: boolean; error?: string } | null>(null);
  const abrirDuplicar = (v: Voucher) => {
    const p = String(v.period || v.date).slice(0, 7);
    const [a, m] = p.split('-').map(Number);
    const siguiente = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
    setDuplicando({ v, fecha: mismaFechaEnMes(String(v.date).slice(0, 10), siguiente), glosa: v.gloss || '' });
  };
  const confirmarDuplicar = async () => {
    if (!duplicando) return;
    const { v, fecha, glosa } = duplicando;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { setDuplicando({ ...duplicando, error: 'Indica una fecha válida.' }); return; }
    setDuplicando({ ...duplicando, guardando: true, error: '' });
    try {
      const lines = lineasParaCopiar(v.lines || []);
      const r = await registrarAsiento({ studyId, companyId: company.id, maxNumeroLocal: vouchers.reduce((mx, x) => Math.max(mx, x.voucherNumber || 0), 0) }, {
        comprobante: {
          date: fecha, period: fecha.slice(0, 7), type: v.type, gloss: glosa.trim() || v.gloss, lines,
          totalDebit: lines.reduce((t, l) => t + (Number(l.debit) || 0), 0), totalCredit: lines.reduce((t, l) => t + (Number(l.credit) || 0), 0),
          status: 'Valido', creationMode: 'DUPLICADO', duplicadoDe: v.id,
          createdBy: auth.currentUser?.uid || 'sistema', createdByUserEmail: auth.currentUser?.email || '', createdAt: new Date().toISOString(),
        } as any,
      });
      setDuplicando(null);
      await fetchData();
      alert(`Se creó el comprobante N° ${r.voucherNumber} con fecha ${fecha.split('-').reverse().join('-')}, copia del N° ${v.voucherNumber}.`);
    } catch (e: any) {
      setDuplicando(d => d ? { ...d, guardando: false, error: e?.problemas ? e.problemas.join(' ') : (e?.message || String(e)) } : d);
    }
  };

  const handleDeleteVoucher = (v: Voucher) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no tiene permisos para eliminar comprobantes contables.');
      return;
    }
    setVoucherActionModal({
      type: 'eliminar',
      voucher: v,
      reason: ''
    });
  };

  const handleToggleAnularVoucher = (v: Voucher) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no tiene permisos para anular ni reactivar comprobantes.');
      return;
    }

    const isCurrentlyAnulado = v.status === 'Anulado';
    if (isCurrentlyAnulado) {
      setVoucherActionModal({
        type: 'reactivar',
        voucher: v,
        reason: ''
      });
    } else {
      setVoucherActionModal({
        type: 'anular',
        voucher: v,
        reason: 'Anulación por corrección de cuentas o datos contables'
      });
    }
  };

  const handleConfirmVoucherAction = async () => {
    if (!voucherActionModal) return;
    const { type, voucher: v, reason } = voucherActionModal;

    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no tiene permisos para modificar o eliminar comprobantes.');
      return;
    }

    setActionLoading(true);
    try {
      if (type === 'anular') {
        const trimmedReason = (reason || '').trim() || 'Anulado por usuario para corrección de datos contables';
        // Finanzas anula (exige que el período del comprobante esté abierto)
        await anularAsiento({ studyId, companyId: company.id }, v.id, trimmedReason);

        // Free up the linked RCV document so user can edit / re-contabilize
        const linkedRcvDocs = rcvDocuments.filter(d => d.voucherId === v.id || (v.createdFromRcvId && d.id === v.createdFromRcvId));
        for (const rcvDoc of linkedRcvDocs) {
          await updateDoc(doc(companyRef, 'rcvDocuments', rcvDoc.id), {
            estadoContabilizado: false,
            estadoPago: 'Pendiente',
            estadoCobranza: 'Pendiente',
            voucherId: null
          });
        }

        // Si estaba conciliado, desvincularlo de la conciliación bancaria para que no quede amarrado a un comprobante anulado
        try {
          const recsSnap = await getDocs(collection(companyRef, 'bankReconciliations'));
          for (const docSnap of recsSnap.docs) {
            const recData = docSnap.data() as BankReconciliation;
            if (recData.lines?.some(l => l.matchedVoucherId === v.id)) {
              const updatedLines = recData.lines.map(l => {
                if (l.matchedVoucherId === v.id) {
                  const cleanLine: any = { ...l, matchedStatus: 'Pendiente' };
                  delete cleanLine.matchedVoucherId;
                  delete cleanLine.matchedVoucherNumber;
                  delete cleanLine.matchedVoucherPeriod;
                  return cleanLine;
                }
                return l;
              });
              const safeLines = JSON.parse(JSON.stringify(updatedLines, (k, val) => val === undefined ? null : val));
              await updateDoc(doc(companyRef, 'bankReconciliations', docSnap.id), { lines: safeLines });
            }
          }
        } catch (recErr) {
          console.warn('Advertencia al desvincular de conciliación bancaria:', recErr);
        }

        // Audit Log
        logAuditEvent({
          userId: auth.currentUser?.uid || 'anon',
          userEmail: auth.currentUser?.email || '',
          studyId,
          companyId: company.id,
          action: 'ANULAR',
          module: 'COMPROBANTES',
          details: `Anulación de Comprobante N° ${v.voucherNumber} (Motivo: ${trimmedReason}) en ${company.name}`,
          metadata: { voucherNumber: v.voucherNumber, voucherId: v.id, motivo: trimmedReason }
        });

        if (selectedVoucher?.id === v.id) {
          setSelectedVoucher({ ...v, status: 'Anulado', anuladoReason: trimmedReason });
        }
        alert(`Comprobante N° ${v.voucherNumber} anulado con éxito.`);
      } else if (type === 'eliminar') {
        // 0. Finanzas: el período del comprobante debe estar abierto (antes de tocar documentos o conciliaciones)
        await exigirPeriodosAbiertos({ studyId, companyId: company.id }, [v.id], 'eliminar');
        // 1. Revert associated RCV document if any
        const linkedRcvDocs = rcvDocuments.filter(d => d.voucherId === v.id || (v.createdFromRcvId && d.id === v.createdFromRcvId));
        
        // 2. Check for conciliation
        const recsSnap = await getDocs(collection(companyRef, 'bankReconciliations'));
        const isConciliated = recsSnap.docs.some(docSnap => {
            const data = docSnap.data() as BankReconciliation;
            return data.lines?.some(l => l.matchedVoucherId === v.id);
        });

        if (isConciliated && !window.confirm(`EL COMPROBANTE N° ${v.voucherNumber} ESTÁ CONCILIADO EN EL MÓDULO BANCARIO.\n\nAl eliminarlo, se romperá la vinculación en la conciliación bancaria y la partida quedará como Pendiente para volver a conciliar.\n\n¿Deseas continuar?`)) {
            return;
        }

        // 3. If conciliated, find and break the link safely without undefined fields in Firestore array
        if (isConciliated) {
            for (const docSnap of recsSnap.docs) {
                const recData = docSnap.data() as BankReconciliation;
                if (recData.lines?.some(l => l.matchedVoucherId === v.id)) {
                    const updatedLines = recData.lines.map(l => {
                      if (l.matchedVoucherId === v.id) {
                        const cleanLine: any = { ...l, matchedStatus: 'Pendiente' };
                        delete cleanLine.matchedVoucherId;
                        delete cleanLine.matchedVoucherNumber;
                        delete cleanLine.matchedVoucherPeriod;
                        return cleanLine;
                      }
                      return l;
                    });
                    const safeLines = JSON.parse(JSON.stringify(updatedLines, (k, val) => val === undefined ? null : val));
                    await updateDoc(doc(companyRef, 'bankReconciliations', docSnap.id), { lines: safeLines });
                }
            }
        }

        // 4. Revert any linked RCV documents (liberar para contabilizar y resetear estado de pago)
        for (const rcvDoc of linkedRcvDocs) {
          await updateDoc(doc(companyRef, 'rcvDocuments', rcvDoc.id), {
            estadoContabilizado: false,
            estadoPago: 'Pendiente',
            estadoCobranza: 'Pendiente',
            voucherId: null
          });
        }

        // También verificar si otros documentos RCV quedaron vinculados como pagados por este voucher
        const otherPaidDocs = rcvDocuments.filter(d => d.voucherId === v.id && !linkedRcvDocs.some(ld => ld.id === d.id));
        for (const rcvDoc of otherPaidDocs) {
          await updateDoc(doc(companyRef, 'rcvDocuments', rcvDoc.id), {
            estadoPago: 'Pendiente',
            estadoCobranza: 'Pendiente',
            voucherId: null
          });
        }

        // 5. Eliminar comprobante (antes se archiva una copia de respaldo)
        await archivarComprobanteAntesDeEliminar(companyRef, v, 'Eliminacion individual');
        await eliminarAsientos({ studyId, companyId: company.id }, [v.id]);

        // 6. Audit Log
        logAuditEvent({
          userId: auth.currentUser?.uid || 'anon',
          userEmail: auth.currentUser?.email || '',
          studyId,
          companyId: company.id,
          action: 'ELIMINAR',
          module: 'COMPROBANTES',
          details: `Eliminación definitiva de Comprobante N° ${v.voucherNumber} (${v.type}, ${v.period}) en ${company.name}`,
          metadata: {
            voucherId: v.id,
            voucherNumber: v.voucherNumber,
            type: v.type
          }
        });

        if (selectedVoucher?.id === v.id) {
          setSelectedVoucher(null);
        }

        alert(`Comprobante N° ${v.voucherNumber} eliminado con éxito.${isConciliated ? 'Se desvinculó de la conciliación bancaria y la partida quedó disponible como pendiente.' : ''}`);
      } else if (type === 'reactivar') {
        // Finanzas vuelve a revisar el comprobante completo antes de reactivarlo
        await reactivarAsiento({ studyId, companyId: company.id }, v.id);

        // Restore RCV state if linked
        const linkedRcvDocs = rcvDocuments.filter(d => d.voucherId === v.id || (v.createdFromRcvId && d.id === v.createdFromRcvId));
        for (const rcvDoc of linkedRcvDocs) {
          await updateDoc(doc(companyRef, 'rcvDocuments', rcvDoc.id), {
            estadoContabilizado: true
          });
        }

        // Audit Log
        logAuditEvent({
          userId: auth.currentUser?.uid || 'anon',
          userEmail: auth.currentUser?.email || '',
          studyId,
          companyId: company.id,
          action: 'MODIFICAR',
          module: 'COMPROBANTES',
          details: `Reactivación de Comprobante N° ${v.voucherNumber} (pasó a Válido) en ${company.name}`,
          metadata: { voucherNumber: v.voucherNumber, voucherId: v.id }
        });

        if (selectedVoucher?.id === v.id) {
          setSelectedVoucher({ ...v, status: 'Valido', anuladoReason: null });
        }
        alert(`Comprobante N° ${v.voucherNumber} reactivado como Válido.`);
      }

      setVoucherActionModal(null);
      await fetchData();
    } catch (err: any) {
      console.error(`Error al procesar acción ${type}:`, err);
      let friendlyMessage = 'Ocurrió un error al procesar la acción sobre el comprobante.';
      const rawMsg = String(err?.message || err || '');
      if (rawMsg.includes('permission-denied') || rawMsg.includes('insufficient permissions')) {
        friendlyMessage = 'Permisos Insuficientes: No cuentas con permisos de Administrador para eliminar o modificar comprobantes contables.';
      } else if (rawMsg.includes('not-found') || rawMsg.includes('No document to update')) {
        friendlyMessage = 'El comprobante contable o registro vinculado ya no existe en el sistema.';
      } else if (rawMsg.includes('network') || rawMsg.includes('unavailable') || rawMsg.includes('failed to fetch')) {
        friendlyMessage = 'Error de Conexión: No se pudo conectar con el servidor. Revisa tu conexión a internet e inténtalo nuevamente.';
      } else if (rawMsg.includes('unsupported field value') || rawMsg.includes('undefined')) {
        friendlyMessage = 'Error en los datos del comprobante o de la conciliación bancaria asociada. Por favor actualiza la vista e intenta nuevamente.';
      } else if (rawMsg) {
        friendlyMessage = `No fue posible ${type === 'eliminar' ? 'eliminar' : type === 'anular' ? 'anular' : 'reactivar'} el comprobante N° ${v.voucherNumber}.\n\nDetalle: ${rawMsg}`;
      }
      alert(friendlyMessage);
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkDeleteVouchers = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no tiene permisos para eliminar comprobantes contables.');
      return;
    }
    if (selectedVoucherIds.length === 0) return;

    const count = selectedVoucherIds.length;
    if (!window.confirm(`ELIMINACIÓN MASIVA DE COMPROBANTES\n\n¿Estás seguro de que deseas eliminar definitivamente los ${count} comprobante(s) seleccionado(s)?\n\n• Se desvincularán de los documentos RCV asociados (quedando listos para volver a contabilizar si corresponde).\n• Se desvincularán de las conciliaciones bancarias.\n• Esta acción es definitiva.`)) {
      return;
    }

    try {
      // Finanzas: todos deben estar en períodos abiertos (antes de tocar RCV o conciliaciones)
      await exigirPeriodosAbiertos({ studyId, companyId: company.id }, selectedVoucherIds, 'eliminar');
      await withProcess(`Eliminando ${count} comprobantes contables...`, async () => {
        const vouchersToDelete = vouchers.filter(v => selectedVoucherIds.includes(v.id));
        
        // 1. Obtener conciliaciones bancarias
        const recsSnap = await getDocs(collection(companyRef, 'bankReconciliations'));
        
        for (const v of vouchersToDelete) {
          // Revertir RCV vinculado
          const linkedRcvDocs = rcvDocuments.filter(d => d.voucherId === v.id || (v.createdFromRcvId && d.id === v.createdFromRcvId));
          for (const rcvDoc of linkedRcvDocs) {
            await updateDoc(doc(companyRef, 'rcvDocuments', rcvDoc.id), {
              estadoContabilizado: false,
              estadoPago: 'Pendiente',
              estadoCobranza: 'Pendiente',
              voucherId: null
            });
          }

          // Desvincular de conciliaciones bancarias
          for (const docSnap of recsSnap.docs) {
            const recData = docSnap.data() as BankReconciliation;
            if (recData.lines?.some(l => l.matchedVoucherId === v.id)) {
              const updatedLines = recData.lines.map(l => {
                if (l.matchedVoucherId === v.id) {
                  const cleanLine: any = { ...l, matchedStatus: 'Pendiente' };
                  delete cleanLine.matchedVoucherId;
                  delete cleanLine.matchedVoucherNumber;
                  delete cleanLine.matchedVoucherPeriod;
                  return cleanLine;
                }
                return l;
              });
              const safeLines = JSON.parse(JSON.stringify(updatedLines, (k, val) => val === undefined ? null : val));
              await updateDoc(doc(companyRef, 'bankReconciliations', docSnap.id), { lines: safeLines });
            }
          }

          // Eliminar comprobante de Firestore (antes se archiva una copia de respaldo)
          await archivarComprobanteAntesDeEliminar(companyRef, v, 'Eliminacion masiva');
          await eliminarAsientos({ studyId, companyId: company.id }, [v.id]);

          // Log de auditoría
          logAuditEvent({
            userId: auth.currentUser?.uid || 'anon',
            userEmail: auth.currentUser?.email || '',
            studyId,
            companyId: company.id,
            action: 'ELIMINAR',
            module: 'COMPROBANTES',
            details: `Eliminación masiva de Comprobante N° ${v.voucherNumber} (${v.type}, ${v.period}) en ${company.name}`,
            metadata: { voucherId: v.id, voucherNumber: v.voucherNumber, type: v.type, isBulk: true }
          });
        }

        setSelectedVoucherIds([]);
        if (selectedVoucher && selectedVoucherIds.includes(selectedVoucher.id)) {
          setSelectedVoucher(null);
        }
        await fetchData();
        alert(`Eliminación Masiva Exitosa:\n\nSe eliminaron correctamente ${count} comprobante(s) contable(s).`);
      });
    } catch (err: any) {
      console.error('Error al eliminar comprobantes en masa:', err);
      alert(`Error al eliminar comprobantes en masa: ${err.message || 'Error desconocido'}`);
    }
  };

  const handleAutoFixCeecVouchers = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede modificar comprobantes.');
      return;
    }

    // Identificar comprobantes de venta con descuadre en el Haber (donde Haber > Debe debido a la rebaja CEEC)
    const candidates = vouchers.filter(v => {
      if (v.status === 'Anulado') return false;
      const vDeb = v.totalDebit ?? v.lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) ?? 0;
      const vCred = v.totalCredit ?? v.lines?.reduce((s, l) => s + (Number(l.credit) || 0), 0) ?? 0;
      const diff = Math.round(vCred - vDeb);
      if (diff <= 0) return false;

      // Debe ser un comprobante de venta o contener líneas de ventas / IVA débito
      const isVentaVoucher = 
        (v.gloss && v.gloss.toLowerCase().includes('venta')) ||
        (v.createdFromRcvId && rcvDocuments.some(d => d.id === v.createdFromRcvId && d.tipoRegistro === 'Venta')) ||
        v.lines?.some(l => l.accountCode === '3101001' || l.accountCode === '5101001' || l.accountName?.toLowerCase().includes('venta') || l.accountCode === '2102001' || l.accountName?.toLowerCase().includes('iva debito'));

      if (!isVentaVoucher) return false;

      // Verificar que no tenga ya la línea de crédito constructora
      const hasCeecLine = v.lines?.some(l => 
        l.accountCode === '1107001' || 
        l.accountName?.toLowerCase().includes('ceec') || 
        l.accountName?.toLowerCase().includes('crédito especial') ||
        l.accountName?.toLowerCase().includes('credito especial')
      );
      if (hasCeecLine) return false;

      return true;
    });

    if (candidates.length === 0) {
      alert('No se encontraron comprobantes de venta descuadrados por Crédito Constructora CEEC (Art. 21 D.L. 910).\n\nTodos los asientos de venta se encuentran actualmente cuadrados o ya poseen su línea correspondiente.');
      return;
    }

    const totalDiffToFix = candidates.reduce((sum, v) => {
      const vDeb = v.totalDebit ?? v.lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) ?? 0;
      const vCred = v.totalCredit ?? v.lines?.reduce((s, l) => s + (Number(l.credit) || 0), 0) ?? 0;
      return sum + (vCred - vDeb);
    }, 0);

    const sampleList = candidates.slice(0, 6).map(v => {
      const vDeb = v.totalDebit ?? v.lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) ?? 0;
      const vCred = v.totalCredit ?? v.lines?.reduce((s, l) => s + (Number(l.credit) || 0), 0) ?? 0;
      return ` • Asiento N° ${v.voucherNumber} (${v.date}): Descuadre $${Math.round(vCred - vDeb).toLocaleString('es-CL')} - ${v.gloss?.substring(0, 45)}...`;
    }).join('\n');

    const confirmMsg = 
      `REGULARIZACIÓN AUTOMÁTICA DE CRÉDITO ESPECIAL CONSTRUCTORA (CEEC ART. 21 D.L. 910)\n\n` +
      `Se detectaron ${candidates.length} comprobante(s) de ventas descuadrados por la deducción de la franquicia constructora:\n\n` +
      sampleList +
      (candidates.length > 6 ? `\n ... y ${candidates.length - 6} comprobante(s) más.` : '') +
      `\n\n Total Crédito Constructora a Imputar: $${Math.round(totalDiffToFix).toLocaleString('es-CL')}\n\n` +
      `¿Qué hará esta función?\n` +
      `1. Agregará automáticamente a cada asiento la línea al Debe:\n` +
      `   [1107001] Crédito Especial Empresas Constructoras (Art. 21 D.L. 910) por el monto exacto de la rebaja.\n` +
      `2. Marcará cada asiento como VÁLIDO y CUADRADO (Debe = Haber).\n` +
      `3. Al quedar cuadrados, estos comprobantes INGRESARÁN DE INMEDIATO AL BALANCE DE 8 COLUMNAS, reflejando las ventas, el crédito por recuperar y los saldos de clientes.\n\n` +
      `¿Deseas aplicar la corrección automática ahora?`;

    if (!window.confirm(confirmMsg)) return;

    // Obtener o crear cuenta 1107001
    let ceecAcc = accounts.find(a => 
      a.code === '1107001' || 
      a.id === rcvParams?.ceecAccountId ||
      a.name.toLowerCase().includes('ceec') || 
      a.name.toLowerCase().includes('crédito especial') || 
      a.name.toLowerCase().includes('credito especial') ||
      a.name.toLowerCase().includes('constructora')
    );

    if (!ceecAcc) {
      try {
        const newAccRef = await addDoc(collection(companyRef, 'accounts'), {
          code: '1107001',
          name: 'Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)',
          type: 'Activo',
          requiereCentroCosto: false,
          requiereAuxiliarRUT: true,
          requiereConciliacionBancaria: false,
          requiereDocumento: true,
          estado: 'Activo',
          createdAt: new Date().toISOString()
        });
        ceecAcc = {
          id: newAccRef.id,
          code: '1107001',
          name: 'Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)',
          type: 'Activo',
          requiereCentroCosto: false,
          requiereAuxiliarRUT: true,
          requiereConciliacionBancaria: false,
          requiereDocumento: true,
          estado: 'Activo'
        };
      } catch (err: any) {
        console.warn("No se pudo persistir cuenta 1107001 en Firestore, usando fallback en memoria:", err);
        ceecAcc = {
          id: 'ceec-auto-1107001',
          code: '1107001',
          name: 'Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)',
          type: 'Activo',
          requiereCentroCosto: false,
          requiereAuxiliarRUT: true,
          requiereConciliacionBancaria: false,
          requiereDocumento: true,
          estado: 'Activo'
        };
      }
    }

    await withProcess(`Regularizando y cuadrando ${candidates.length} comprobantes con CEEC Constructora...`, async () => {
      const userUid = auth.currentUser?.uid || 'anon';
      const userEmail = auth.currentUser?.email || '';
      const nowIso = new Date().toISOString();

      for (let i = 0; i < candidates.length; i++) {
        const v = candidates[i];
        const vDeb = v.totalDebit ?? v.lines?.reduce((s, l) => s + (Number(l.debit) || 0), 0) ?? 0;
        const vCred = v.totalCredit ?? v.lines?.reduce((s, l) => s + (Number(l.credit) || 0), 0) ?? 0;
        const diff = Math.round(vCred - vDeb);

        const firstLine = v.lines?.[0];
        const newLine: VoucherLine = {
          accountId: ceecAcc!.id,
          accountCode: ceecAcc!.code,
          accountName: ceecAcc!.name,
          debit: diff,
          credit: 0,
          auxiliaryRut: firstLine?.auxiliaryRut || '',
          auxiliaryName: firstLine?.auxiliaryName || '',
          documentRef: firstLine?.documentRef || '',
          costCenter: firstLine?.costCenter || '',
          project: firstLine?.project || '',
          gloss: `Crédito Especial Constructora (Art. 21 D.L. 910) - ${v.gloss || ''}`
        };

        const updatedLines = [...(v.lines || []), newLine];
        const newTotal = vCred; // Ahora totalDebit = totalCredit = vCred

        // Finanzas valida el comprobante ya cuadrado (período abierto, cuentas, pesos enteros)
        const { id: _sinId, ...vSinId } = v as any;
        await actualizarAsiento({ studyId, companyId: company.id }, v.id, {
          ...vSinId, lines: updatedLines, status: 'Valido', isDescuadrado: false, descuadreDifference: 0,
          lastModifiedBy: userUid, lastModifiedAt: nowIso,
        });
        void newTotal;
      }

      logAuditEvent({
        userId: userUid,
        userEmail,
        studyId,
        companyId: company.id,
        action: 'MODIFICAR',
        module: 'COMPROBANTES',
        details: `Regularización masiva automática CEEC D.L. 910: ${candidates.length} comprobantes cuadrados por $${Math.round(totalDiffToFix).toLocaleString('es-CL')} en ${company.name}`
      });

      await fetchData();
      alert(` ¡Regularización Exitosa!\n\nSe cuadraron automáticamente ${candidates.length} comprobantes de venta con la cuenta [1107001] Crédito Especial Constructora.\n\nAhora todos los asientos son VÁLIDOS y el Balance de 8 Columnas los incorpora inmediatamente reflejando las cifras actualizadas.`);
    });
  };

  const handleSaveVoucherForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede crear ni modificar comprobantes contables.');
      return;
    }
    if (!voucherForm) return;

    const voucherPeriod = voucherForm.date ? voucherForm.date.substring(0, 7) : selectedRcvPeriod;
    const periodCheck = checkIsPeriodClosed(voucherPeriod);
    if (periodCheck.isClosed) {
      alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nNo puedes registrar ni modificar comprobantes en la fecha ${voucherForm.date} porque su período contable está CERRADO.`);
      return;
    }

    if (!voucherForm.gloss.trim()) {
      alert('Por favor ingresa la glosa general del comprobante.');
      return;
    }

    const validLines = voucherForm.lines.filter(l => (l.accountId || l.accountCode) && (Number(l.debit) > 0 || Number(l.credit) > 0));
    if (validLines.length < 2) {
      alert('El comprobante debe tener al menos 2 líneas con cuenta asignada y montos.');
      return;
    }

    const totalDebit = validLines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
    const totalCredit = validLines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);

    // Validación estricta de análisis contables según Plan de Cuentas
    const customCols = company.customAccountColumns || [];
    const missingAnalysisErrors: string[] = [];

    validLines.forEach((l, idx) => {
      const lineAcc = accounts.find(a => a.id === l.accountId || (l.accountCode && a.code === l.accountCode));
      const valResult = validateVoucherLine(l, lineAcc, customCols);
      if (!valResult.isValid) {
        valResult.errors.forEach(err => {
          missingAnalysisErrors.push(`• Línea ${idx + 1} [${l.accountCode || 'Sin Código'} - ${l.accountName || lineAcc?.name || 'Cuenta'}]: ${err}`);
        });
      }
    });

    if (missingAnalysisErrors.length > 0) {
      alert(
        `ANÁLISIS CONTABLES OBLIGATORIOS FALTANTES:\n\n` +
        `El comprobante no puede ser guardado porque las siguientes cuentas exigen análisis según el Plan de Cuentas:\n\n` +
        missingAnalysisErrors.join('\n') +
        `\n\nPor favor haz clic en "Análisis" en las líneas correspondientes para ingresar la información requerida.`
      );
      return;
    }

    if (totalDebit !== totalCredit) {
      const diff = Math.abs(totalDebit - totalCredit);
      const allowUnbalanced = window.confirm(
        `¡Atención! El comprobante está descuadrado por $${diff.toLocaleString('es-CL')} ` +
        `(Total Debe: $${totalDebit.toLocaleString('es-CL')} vs Total Haber: $${totalCredit.toLocaleString('es-CL')}).\n\n` +
        `¿Deseas guardarlo de todas formas?`
      );
      if (!allowUnbalanced) return;
    }

    try {
      await withProcess(
        voucherForm.id ? `Actualizando Comprobante N° ${voucherForm.voucherNumber}...` : `Registrando Comprobante N° ${voucherForm.voucherNumber}...`,
        async () => {
          const period = voucherForm.date.substring(0, 7);
          const userUid = auth.currentUser?.uid || 'anon';
          const userEmail = auth.currentUser?.email || '';
          const nowIso = new Date().toISOString();

          const sanitizedValidLines = sanitizeVoucherLines(validLines, accounts);
          const isCuadrado = Math.abs(totalDebit - totalCredit) < 0.01;
          const finalStatus = isCuadrado 
            ? (voucherForm.status === 'Descuadrado' ? 'Valido' : (voucherForm.status || 'Valido')) 
            : 'Descuadrado';

          const payload: any = {
            voucherNumber: Number(voucherForm.voucherNumber),
            date: voucherForm.date,
            period,
            type: voucherForm.type,
            gloss: voucherForm.gloss,
            status: finalStatus,
            isDescuadrado: !isCuadrado,
            descuadreDifference: isCuadrado ? 0 : totalDebit - totalCredit,
            lines: sanitizedValidLines.map(l => ({
              accountId: l.accountId || '',
              accountCode: l.accountCode || '',
              accountName: l.accountName || '',
              debit: Number(l.debit) || 0,
              credit: Number(l.credit) || 0,
              auxiliaryRut: l.auxiliaryRut || '',
              auxiliaryName: l.auxiliaryName || '',
              documentRef: l.documentRef || '',
              costCenter: l.costCenter || '',
              bankDocRef: l.bankDocRef || '',
              dueDate: l.dueDate || '',
              expenseItem: l.expenseItem || '',
              project: l.project || '',
              product: l.product || '',
              customAnalyses: l.customAnalyses || {},
              gloss: l.gloss || ''
            })),
            totalDebit,
            totalCredit,
            createdFromRcvId: voucherForm.createdFromRcvId || null
          };

          if (voucherForm.id) {
            // Finanzas valida la edición (período del comprobante abierto, cuentas, pesos enteros, cuadre)
            await actualizarAsiento({ studyId, companyId: company.id }, voucherForm.id, payload);
            // Si es el comprobante de una compra con XML, el sistema aprende la cuenta y análisis que dejó el contador
            if (voucherForm.createdFromRcvId) aprenderDeComprobante(voucherForm.createdFromRcvId, payload.lines as VoucherLine[]);

            // Audit Log
            logAuditEvent({
              userId: userUid,
              userEmail: userEmail,
              studyId,
              companyId: company.id,
              action: 'MODIFICAR',
              module: 'COMPROBANTES',
              details: `Edición de Comprobante N° ${voucherForm.voucherNumber} (${voucherForm.type}) en ${company.name}`,
              metadata: { voucherNumber: voucherForm.voucherNumber, totalDebit, totalCredit }
            });

            notify.success(`Comprobante N° ${voucherForm.voucherNumber} (${voucherForm.type}) actualizado exitosamente.`, 'Comprobante Modificado');
            if (selectedVoucher?.id === voucherForm.id) {
              setSelectedVoucher({ id: voucherForm.id, ...payload });
            }
          } else {
            // Finanzas valida, numera con el contador único (el número del formulario es solo una propuesta) y graba
            const { voucherNumber: _propuesto, ...payloadSinNumero } = payload;
            const reg = await registrarAsiento({ studyId, companyId: company.id, maxNumeroLocal: vouchers.reduce((m, x) => Math.max(m, x.voucherNumber || 0), 0) }, { comprobante: {
              ...payloadSinNumero,
              createdBy: userUid,
              createdByUserEmail: userEmail,
              creationMode: 'MANUAL' as const,
              createdAt: nowIso,
              lastModifiedBy: userUid,
              lastModifiedAt: nowIso
            } });

            // Audit Log
            logAuditEvent({
              userId: userUid,
              userEmail: userEmail,
              studyId,
              companyId: company.id,
              action: 'CREAR',
              module: 'COMPROBANTES',
              details: `Creación manual de Comprobante N° ${reg.voucherNumber} (${voucherForm.type}) en ${company.name}`,
              metadata: { voucherNumber: reg.voucherNumber, totalDebit, totalCredit }
            });

            notify.success(`Comprobante N° ${reg.voucherNumber} (${voucherForm.type}) registrado exitosamente.`, 'Comprobante Registrado');
          }

          setVoucherForm(null);
          await fetchData();
        }
      );
    } catch (err: any) {
      console.error("Error guardando comprobante:", err);
      notify.error('Error al guardar comprobante: ' + err.message);
    }
  };

  // Delete Single RCV Document (Purchases, Sales, Honorarios, etc.)
  const handleDeleteSingleRcvDoc = async (docId: string, tipo: string, folio: string) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede eliminar documentos.');
      return;
    }

    const targetDoc = rcvDocuments.find(d => d.id === docId);
    if (targetDoc && targetDoc.period) {
      const periodCheck = checkIsPeriodClosed(targetDoc.period);
      if (periodCheck.isClosed) {
        alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nNo puedes eliminar documentos de un período contable cerrado.`);
        return;
      }
    }

    try {
      setRcvDocuments(prev => prev.filter(d => d.id !== docId));
      setSelectedRcvIds(prev => prev.filter(id => id !== docId));

      await deleteDoc(doc(companyRef, 'rcvDocuments', docId));

      const rcvModule = tipo.toLowerCase().includes('compra') ? 'RCV_COMPRAS' : tipo.toLowerCase().includes('venta') ? 'RCV_VENTAS' : 'RCV_HONORARIOS';
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'ELIMINAR',
        module: rcvModule,
        details: `Eliminación de documento RCV ${tipo} #${folio} en ${company.name}`,
        metadata: { action: 'DELETE', documentType: 'RCV_DOCUMENT', documentId: docId, tipo, folio, motivo: `Eliminación manual documento ${tipo} #${folio}` }
      });
    } catch (err: any) {
      console.error("Error deleting RCV document:", err);
      await fetchData();
      alert('Error al eliminar documento: ' + err.message);
    }
  };

  // Delete Selected RCV Documents
  const handleDeleteSelectedRcvDocs = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede eliminar documentos.');
      return;
    }
    if (selectedRcvIds.length === 0) return;

    const idsToDelete = [...selectedRcvIds];

    // Check if any selected valid document is in a closed period
    const docsToDelete = rcvDocuments.filter(d => idsToDelete.includes(d.id));
    for (const d of docsToDelete) {
      if (d.period && d.period.length === 7) {
        const pCheck = checkIsPeriodClosed(d.period);
        if (pCheck.isClosed) {
          alert(`Acción Bloqueada:\n\nEl documento ${d.tipoDoc || d.tipoRegistro} Folio #${d.folio} pertenece al período cerrado (${pCheck.periodStr}).\n\nNo puedes eliminar documentos en períodos fiscales cerrados.`);
          return;
        }
      }
    }

    try {
      // Optimistic instant update in UI
      setRcvDocuments(prev => prev.filter(d => !idsToDelete.includes(d.id)));
      setSelectedRcvIds([]);

      // Parallel batch delete in Firestore
      await Promise.all(idsToDelete.map(id => deleteDoc(doc(companyRef, 'rcvDocuments', id))));

      const count = idsToDelete.length;
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'ELIMINAR',
        module: 'RCV_COMPRAS',
        details: `Eliminación masiva de ${count} documentos seleccionados en ${company.name}`,
        metadata: { action: 'DELETE', documentType: 'RCV_DOCUMENT', motivo: `Eliminación masiva seleccionada (${count} docs)`, totalEliminados: count }
      });
    } catch (err: any) {
      console.error("Error deleting selected RCV docs:", err);
      await fetchData();
      alert('Error al eliminar documentos seleccionados: ' + err.message);
    }
  };

  // Seed default Chilean Chart of Accounts if empty
  const handleSeedDefaultAccounts = async () => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede cargar planes de cuenta.');
      return;
    }
    if (accounts.length > 0) {
      if (!window.confirm('Ya existen cuentas. ¿Desea cargar el Plan Estándar Chileno complementario?')) return;
    }

    const defaultAccounts: Omit<ChartOfAccount, 'id'>[] = [
      { code: '1', name: 'ACTIVO', type: 'Activo', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: false, estado: 'Activo' },
      { code: '1.1', name: 'ACTIVO CIRCULANTE', type: 'Activo', parentCode: '1', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: false, estado: 'Activo' },
      { code: '1.1.01', name: 'Efectivo y Equivalentes', type: 'Activo', parentCode: '1.1', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: true, requiereDocumento: false, estado: 'Activo' },
      { code: '1.1.01.001', name: 'Caja Moneda Nacional', type: 'Activo', parentCode: '1.1.01', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: false, estado: 'Activo' },
      { code: '1.1.01.002', name: 'Banco Estado Cta Cte', type: 'Activo', parentCode: '1.1.01', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: true, requiereDocumento: false, estado: 'Activo' },
      { code: '1.1.02', name: 'Deudores Comerciales', type: 'Activo', parentCode: '1.1', requiereCentroCosto: false, requiereAuxiliarRUT: true, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '1.1.02.001', name: 'Clientes Nacionales', type: 'Activo', parentCode: '1.1.02', requiereCentroCosto: false, requiereAuxiliarRUT: true, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '2', name: 'PASIVO', type: 'Pasivo', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: false, estado: 'Activo' },
      { code: '2.1', name: 'PASIVO CIRCULANTE', type: 'Pasivo', parentCode: '2', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: false, estado: 'Activo' },
      { code: '2.1.01', name: 'Cuentas por Pagar Comerciales', type: 'Pasivo', parentCode: '2.1', requiereCentroCosto: false, requiereAuxiliarRUT: true, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '2.1.01.001', name: 'Proveedores Nacionales', type: 'Pasivo', parentCode: '2.1.01', requiereCentroCosto: false, requiereAuxiliarRUT: true, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '2.3', name: 'PATRIMONIO', type: 'Patrimonio', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: false, estado: 'Activo' },
      { code: '2.3.01', name: 'Capital Social', type: 'Patrimonio', parentCode: '2.3', requiereCentroCosto: false, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: false, estado: 'Activo' },
      { code: '3', name: 'INGRESOS', type: 'Ingreso', requiereCentroCosto: true, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '3.1.01', name: 'Ventas Exentas o No Afectas', type: 'Ingreso', parentCode: '3', requiereCentroCosto: true, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '3.1.02', name: 'Ventas Afectas IVA', type: 'Ingreso', parentCode: '3', requiereCentroCosto: true, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '4', name: 'GASTOS', type: 'Gasto', requiereCentroCosto: true, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '4.1.01', name: 'Remuneraciones y Leyes Sociales', type: 'Gasto', parentCode: '4', requiereCentroCosto: true, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' },
      { code: '4.1.02', name: 'Gastos Generales y Administrativos', type: 'Gasto', parentCode: '4', requiereCentroCosto: true, requiereAuxiliarRUT: false, requiereConciliacionBancaria: false, requiereDocumento: true, estado: 'Activo' }
    ];

    try {
      for (const acc of defaultAccounts) {
        if (!accounts.some(a => a.code === acc.code)) {
          await addDoc(collection(companyRef, 'chartOfAccounts'), acc);
        }
      }
      alert('Plan de cuentas estándar cargado exitosamente.');
      await fetchData();
    } catch (err: any) {
      console.error("Error seeding accounts:", err);
      alert('Error al cargar plan de cuentas: ' + err.message);
    }
  };

  // Seed Historical Exchange Rates from Jan 2020 to Date
  const handleSeedExchangeRates = async () => {
    alert('Los indicadores (UF, Dólar, Euro, UTM) se copian automáticamente desde las fuentes oficiales. Ya no se generan valores manualmente.');
  };


  // Save Account
  const handleSaveAccount = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede crear ni modificar cuentas contables.');
      return;
    }
    const formData = new FormData(e.currentTarget);
    const code = (formData.get('code') as string || '').trim();
    const name = (formData.get('name') as string || '').trim();
    const type = formData.get('type') as any;
    const parentCode = (formData.get('parentCode') as string || '').trim();
    const requiereCentroCosto = formData.get('requiereCentroCosto') === 'on';
    const requiereAuxiliarRUT = formData.get('requiereAuxiliarRUT') === 'on';
    const requiereConciliacionBancaria = formData.get('requiereConciliacionBancaria') === 'on';
    const requiereDocumento = formData.get('requiereDocumento') === 'on';
    const bankInstitution = (formData.get('bankInstitution') as string || '').trim();
    const bankAccountNumber = (formData.get('bankAccountNumber') as string || '').trim();

    if (!code || !name || !type) {
      alert('Complete los campos obligatorios (Código, Nombre, Tipo).');
      return;
    }

    // Validation: Check code uniqueness in company's chart of accounts
    const isDuplicate = accounts.some(
      (a) => a.code.trim().toLowerCase() === code.toLowerCase() && a.id !== editingAccount?.id
    );

    if (isDuplicate) {
      alert(`El código de cuenta ${code} ya existe en el Plan de Cuentas. Por favor ingresa un código único.`);
      return;
    }

    try {
      const userUid = auth.currentUser?.uid || 'anon';
      const userEmail = auth.currentUser?.email || '';
      const nowIso = new Date().toISOString();

      const payload: any = {
        code,
        name,
        type,
        parentCode: parentCode || '',
        requiereCentroCosto,
        requiereAuxiliarRUT,
        requiereConciliacionBancaria,
        requiereDocumento,
        bankInstitution,
        bankAccountNumber,
        customAttributes: tempCustomAttrs,
        estado: editingAccount ? editingAccount.estado : 'Activo',
        lastModifiedBy: userUid,
        lastModifiedAt: nowIso
      };

      if (editingAccount) {
        await updateDoc(doc(companyRef, 'chartOfAccounts', editingAccount.id), payload);

        // Audit Log
        logAuditEvent({
          userId: userUid,
          userEmail: userEmail,
          studyId,
          companyId: company.id,
          action: 'MODIFICAR',
          module: 'PLAN_CUENTAS',
          details: `Modificación de cuenta contable [${code}] ${name} en ${company.name}`,
          metadata: { accountCode: code, accountName: name, type }
        });

        alert('Cuenta actualizada exitosamente.');
        setEditingAccount(null);
      } else {
        payload.createdBy = userUid;
        payload.createdByUserEmail = userEmail;
        payload.createdAt = nowIso;
        await addDoc(collection(companyRef, 'chartOfAccounts'), payload);

        // Audit Log
        logAuditEvent({
          userId: userUid,
          userEmail: userEmail,
          studyId,
          companyId: company.id,
          action: 'CREAR',
          module: 'PLAN_CUENTAS',
          details: `Creación de cuenta contable [${code}] ${name} (${type}) en ${company.name}`,
          metadata: { accountCode: code, accountName: name, type }
        });

        alert('Cuenta creada exitosamente.');
      }
      setTempCustomAttrs({});
      e.currentTarget.reset();
      await fetchData();
    } catch (err: any) {
      console.error("Error saving account:", err);
      alert('Error al guardar cuenta: ' + err.message);
    }
  };

  // Save Auxiliary from Modal
  const handleSaveAuxiliary = async (auxData: Partial<Auxiliary>) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede crear ni modificar auxiliares.');
      return;
    }

    const rut = (auxData.rut || '').toLowerCase().trim();
    const name = (auxData.name || '').trim();
    const role = auxData.role || 'Deudor';

    if (!rut || !name || !role) {
      throw new Error('Complete los campos obligatorios (RUT, Nombre, Rol).');
    }

    const userUid = auth.currentUser?.uid || 'anon';
    const userEmail = auth.currentUser?.email || '';
    const nowIso = new Date().toISOString();
    const cleanRutKey = (auxData.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();

    // Consultar directamente los documentos actuales en Firestore con este RUT
    const allAuxSnap = await getDocs(collection(companyRef, 'auxiliaries'));
    const allMatchingDocs = allAuxSnap.docs
      .map(d => ({ ...d.data(), id: d.id } as Auxiliary))
      .filter(a => (a.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() === cleanRutKey);

    const payload: any = {
      rut: (auxData.rut || '').trim(),
      name: (auxData.name || '').trim(),
      role: auxData.role || 'Deudor',
      email: (auxData.email || '').trim(),
      phone: (auxData.phone || '').trim(),
      banco: (auxData.banco || '').trim(),
      tipoCuenta: auxData.tipoCuenta || '',
      numeroCuenta: (auxData.numeroCuenta || '').trim(),
      defaultDebtorAccountId: auxData.defaultDebtorAccountId || '',
      defaultCreditorAccountId: auxData.defaultCreditorAccountId || '',
      defaultExpenseOrIncomeAccountId: auxData.defaultExpenseOrIncomeAccountId || '',
      defaultIncomeAccountId: auxData.defaultIncomeAccountId || '',
      defaultExpenseAccountId: auxData.defaultExpenseAccountId || '',
      defaultCostCenter: auxData.defaultCostCenter || '',
      defaultExpenseItem: auxData.defaultExpenseItem || '',
      defaultProject: auxData.defaultProject || '',
      defaultProduct: auxData.defaultProduct || '',
      defaultCustomAnalyses: auxData.defaultCustomAnalyses || {},
      // Estos campos venían del formulario pero no se guardaban
      defaultPersonalAccountId: auxData.defaultPersonalAccountId || '',
      defaultOtherDebtorAccountId: auxData.defaultOtherDebtorAccountId || '',
      defaultOtherCreditorAccountId: auxData.defaultOtherCreditorAccountId || '',
      defaultGloss: (auxData.defaultGloss || '').trim(),
      defaultGlossVentas: (auxData.defaultGlossVentas || '').trim(),
      reglasContables: auxData.reglasContables ?? (editingAuxiliary as any)?.reglasContables ?? [],
      estado: editingAuxiliary ? editingAuxiliary.estado : 'Activo',
      lastModifiedBy: userUid,
      lastModifiedAt: nowIso
    };

    if (editingAuxiliary) {
      const targetDocId = editingAuxiliary.id;
      const oldRut = editingAuxiliary.rut;

      // 1. Guardar la ficha principal editada
      await setDoc(doc(companyRef, 'auxiliaries', targetDocId), payload, { merge: true });

      // 2. Depurar y eliminar automáticamente cualquier otra ficha clon o duplicada de este RUT en Firestore
      const duplicateClones = allMatchingDocs.filter(a => a.id !== targetDocId);
      for (const clone of duplicateClones) {
        try {
          await deleteDoc(doc(companyRef, 'auxiliaries', clone.id));
        } catch (e) {
          console.warn("No se pudo eliminar clon redundante de auxiliar:", clone.id, e);
        }
      }

      // Audit Log
      logAuditEvent({
        userId: userUid,
        userEmail: userEmail,
        studyId,
        companyId: company.id,
        action: 'MODIFICAR',
        module: 'AUXILIARES',
        details: `Actualización y unificación de auxiliar [${rut}] ${name} (${role}) en ${company.name}${oldRut && oldRut !== auxData.rut ? ` (RUT anterior: ${oldRut})` : ''}`,
        metadata: { rut, oldRut, name, role, deletedDuplicatesCount: duplicateClones.length }
      });

      alert('Auxiliar actualizado y unificado exitosamente con todas sus cuentas y análisis.');
      setEditingAuxiliary(null);
    } else {
      if (allMatchingDocs.length > 0) {
        // Si ya existían una o más fichas con este RUT, actualizar la primera y borrar los clones
        const primaryDoc = allMatchingDocs[0];
        await setDoc(doc(companyRef, 'auxiliaries', primaryDoc.id), payload, { merge: true });

        const duplicateClones = allMatchingDocs.slice(1);
        for (const clone of duplicateClones) {
          try {
            await deleteDoc(doc(companyRef, 'auxiliaries', clone.id));
          } catch (e) {
            console.warn("No se pudo eliminar clon redundante de auxiliar:", clone.id, e);
          }
        }

        logAuditEvent({
          userId: userUid,
          userEmail: userEmail,
          studyId,
          companyId: company.id,
          action: 'MODIFICAR',
          module: 'AUXILIARES',
          details: `Actualización y unificación de auxiliar [${rut}] ${name} (${role}) en ${company.name}`,
          metadata: { rut, name, role, mergedWithId: primaryDoc.id, deletedDuplicatesCount: duplicateClones.length }
        });

        alert(`El auxiliar con RUT ${formatearRut(auxData.rut)} ya existía. Se han actualizado y unificado sus datos en una sola ficha limpia.`);
      } else {
        payload.createdBy = userUid;
        payload.createdByUserEmail = userEmail;
        payload.createdAt = nowIso;
        // Maestro de RUT: una sola ficha por RUT (si ya existía con otro formato, se completa en vez de duplicar)
        await asegurarEnMaestro({ studyId, companyId: company.id }, payload as any);

        // Audit Log
        logAuditEvent({
          userId: userUid,
          userEmail: userEmail,
          studyId,
          companyId: company.id,
          action: 'CREAR',
          module: 'AUXILIARES',
          details: `Creación de auxiliar [${rut}] ${name} (${role}) en ${company.name}`,
          metadata: { rut, name, role }
        });

        alert('Auxiliar registrado exitosamente con sus análisis asociados.');
      }
    }
    await fetchData();
  };

  const handleSaveRcvParams = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede modificar parámetros.');
      return;
    }
    const formData = new FormData(e.currentTarget);
    const params: RCVAccountingParams = {
      ivaDebitoAccountId: formData.get('ivaDebitoAccountId') as string,
      ivaRetenidoAccountId: (formData.get('ivaRetenidoAccountId') as string) || rcvParams?.ivaRetenidoAccountId || '',
      ivaCreditoAccountId: formData.get('ivaCreditoAccountId') as string,
      retencionBheAccountId: formData.get('retencionBheAccountId') as string,
      exentoAccountId: (formData.get('exentoVentaAccountId') as string) || rcvParams?.exentoAccountId || '',
      exentoVentaAccountId: (formData.get('exentoVentaAccountId') as string) || '',
      exentoCompraAccountId: (formData.get('exentoCompraAccountId') as string) || '',
      otrosImpuestosAccountId: formData.get('otrosImpuestosAccountId') as string,
      recuperaDiesel: formData.get('recuperaDiesel') === 'on',
      ceecAccountId: (formData.get('ceecAccountId') as string) || '',
      isEmpresaConstructora: formData.get('isEmpresaConstructora') === 'on',
      defaultCustomerAccountId: formData.get('defaultCustomerAccountId') as string,
      defaultSupplierAccountId: formData.get('defaultSupplierAccountId') as string,
      defaultHonorariosAccountId: formData.get('defaultHonorariosAccountId') as string,
      defaultSalesIncomeAccountId: formData.get('defaultSalesIncomeAccountId') as string,
      defaultCostOrExpenseAccountId: formData.get('defaultCostOrExpenseAccountId') as string,
      defaultHonorariosExpenseAccountId: formData.get('defaultHonorariosExpenseAccountId') as string,
      defaultCostCenter: formData.get('defaultCostCenter') as string,
      defaultExpenseItem: formData.get('defaultExpenseItem') as string,
      defaultProject: formData.get('defaultProject') as string,
      defaultProduct: formData.get('defaultProduct') as string,
    };

    const erroresParam = validarNaturalezaParametros(params as any, accounts);
    // Aviso, no prohibición: la contadora decide. Si confirma, se guarda tal cual.
    if (erroresParam.length > 0 && !window.confirm('Revisa estas cuentas:\n\n' + erroresParam.join('\n') + '\n\n¿Guardar de todos modos?')) {
      return;
    }

    try {
      await setDoc(doc(companyRef, 'config', 'rcvParams'), params);
      setRcvParams(params);

      // Audit Log
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'MODIFICAR',
        module: 'PARAMETROS_RCV',
        details: `Actualización de parámetros contables automáticos RCV en ${company.name}`,
        metadata: params
      });

      alert('Parámetros contables guardados exitosamente.');
    } catch (err: any) {
      console.error("Error saving rcv params:", err);
      alert('Error al guardar parámetros: ' + err.message);
    }
  };

  const handleSaveMasterAccountingParams = async (params: MasterAccountingParameters) => {
    if (isReadOnly) {
      alert('Modo Solo Lectura: El perfil Observador no puede modificar parámetros.');
      return;
    }
    const erroresParam = validarNaturalezaParametros(params as any, accounts);
    if (erroresParam.length > 0 && !window.confirm('Revisa estas cuentas:\n\n' + erroresParam.join('\n') + '\n\n¿Guardar de todos modos?')) {
      throw new Error('Guardado cancelado.');
    }
    try {
      await setDoc(doc(companyRef, 'config', 'rcvParams'), params, { merge: true });
      setRcvParams(params);

      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'MODIFICAR',
        module: 'PARAMETROS_RCV',
        details: `Actualización de Matriz Maestra de Parametrización Contable ERP en ${company.name}`,
        metadata: params
      });

      await fetchData();
    } catch (err: any) {
      console.error("Error saving master accounting params:", err);
      alert('Error al guardar parametrización: ' + err.message);
      throw err;
    }
  };

  // Fiscal Period Initialization or Toggle Month
  const handleEnsureFiscalYear = async (year: number) => {
    if (currentUserRole === UserRole.OBSERVER) return;
    const fyId = String(year);
    const existing = fiscalYears.find(f => f.id === fyId || Number(f.year) === year);
    if (!existing) {
      const defaultMonths: { [m: number]: 'Abierto' | 'Cerrado' } = {};
      for (let i = 1; i <= 12; i++) {
        defaultMonths[i] = i === 1 ? 'Abierto' : 'Cerrado';
      }
      const newFy: FiscalPeriodYear = {
        id: fyId,
        year,
        months: defaultMonths
      };
      setFiscalYears(prev => [...prev.filter(f => f.id !== fyId), newFy]);
      await setDoc(doc(companyRef, 'fiscalPeriods', fyId), newFy);
    }
  };

  const handleToggleMonthStatus = async (year: number, monthNum: number, currentStatus: 'Abierto' | 'Cerrado') => {
    // Los administradores de estudio y superusuarios siempre pueden gestionar periodos
    if (currentUserRole === UserRole.OBSERVER) {
      alert('Modo Solo Lectura: El perfil Observador no tiene permisos para abrir o cerrar períodos.');
      return;
    }
    const fyId = String(year);
    let fy = fiscalYears.find(f => f.id === fyId || Number(f.year) === year);
    if (!fy) {
      const defaultMonths: { [m: number]: 'Abierto' | 'Cerrado' } = {};
      for (let i = 1; i <= 12; i++) {
        defaultMonths[i] = i === 1 ? 'Abierto' : 'Cerrado';
      }
      fy = {
        id: fyId,
        year,
        months: defaultMonths
      };
    }

    const monthNames = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const monthName = monthNames[monthNum] || `Mes ${monthNum}`;
    const newStatus: 'Abierto' | 'Cerrado' = currentStatus === 'Abierto' ? 'Cerrado' : 'Abierto';

    try {
      const updatedMonths = { ...(fy.months || {}) };
      updatedMonths[monthNum] = newStatus;

      // Actualización optimista inmediata en la interfaz
      setFiscalYears(prev => {
        const found = prev.some(f => f.id === fyId || Number(f.year) === year);
        if (found) {
          return prev.map(f => (f.id === fyId || Number(f.year) === year) ? { ...f, months: updatedMonths } : f);
        }
        return [...prev, { id: fyId, year, months: updatedMonths }];
      });

      // Persistencia en Firestore
      await setDoc(doc(companyRef, 'fiscalPeriods', fyId), {
        id: fyId,
        year,
        months: updatedMonths
      }, { merge: true });

      // Registro de Auditoría
      logAuditEvent({
        userId: auth.currentUser?.uid || 'anon',
        userEmail: auth.currentUser?.email || '',
        studyId,
        companyId: company.id,
        action: 'MODIFICAR',
        module: 'PERIODOS_FISCALES',
        details: `${newStatus === 'Cerrado' ? 'Cierre' : 'Apertura'} del período ${monthName} ${year} en ${company.name}`,
        metadata: { year, month: monthNum, status: newStatus }
      });
    } catch (err: any) {
      console.error("Error al cambiar estado del período:", err);
      await fetchData();
    }
  };

  // Today exchange rate or latest
  const todayStr = new Date().toISOString().split('T')[0];
  const currentRate = exchangeRates.find(r => r.date === todayStr) || [...exchangeRates].reverse().find(r => r.date <= todayStr) || { id: 'sin-dato', date: todayStr, uf: 0, dolar: 0, utm: 0, euro: 0, yen: 0 };

  const getSubRibbonBtnClass = (isActive: boolean, variant: 'normal' | 'indigo' | 'gradient' = 'normal') => {
    if (isActive) {
      return 'px-3 py-1 text-xs rounded-lg font-bold flex items-center gap-1.5 transition-all whitespace-nowrap flex-shrink-0 bg-[#533AFD] text-white shadow-xs cursor-pointer';
    }
    if (variant === 'indigo') {
      return 'px-3 py-1 text-xs rounded-lg font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap flex-shrink-0 bg-indigo-50/80 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 shadow-2xs cursor-pointer';
    }
    if (variant === 'gradient') {
      return 'px-3 py-1 text-xs rounded-lg font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap flex-shrink-0 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 shadow-2xs cursor-pointer';
    }
    return 'px-3 py-1 text-xs rounded-lg font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap flex-shrink-0 bg-white hover:bg-slate-50 text-slate-700 hover:text-[#0D253D] border border-slate-200/80 shadow-2xs cursor-pointer';
  };

  const filteredVouchers = useMemo(() => {
    return vouchers
      .filter(v => voucherFilterType === 'Todos' || v.type === voucherFilterType)
      .filter(v => {
        if (voucherFilterYear === 'Todos') return true;
        if (!v.date) return false;
        return v.date.startsWith(voucherFilterYear);
      })
      .filter(v => {
        if (voucherFilterMonth === 'Todos') return true;
        if (!v.date) return false;
        const m = v.date.slice(5, 7);
        return m === voucherFilterMonth;
      })
      .filter(v => 
        !voucherSearchQuery ||
        (v.gloss || '').toLowerCase().includes(voucherSearchQuery.toLowerCase()) ||
        String(v.voucherNumber || '').includes(voucherSearchQuery) ||
        (v.lines && v.lines.some(l => (l.auxiliaryRut || '').toLowerCase().includes(voucherSearchQuery.toLowerCase()) || (l.accountCode || '').includes(voucherSearchQuery)))
      )
      .filter(v => !colNumSearch || String(v.voucherNumber).toLowerCase().includes(colNumSearch.toLowerCase()))
      .filter(v => !colDateSearch || (v.date && v.date.toLowerCase().includes(colDateSearch.toLowerCase())))
      .filter(v => colTypeSearch === 'Todos' || v.type === colTypeSearch)
      .filter(v => colStatusSearch === 'Todos' || v.status === colStatusSearch)
      .filter(v => !colGlossSearch || (v.gloss && v.gloss.toLowerCase().includes(colGlossSearch.toLowerCase())))
      .filter(v => !colDebitSearch || String(v.totalDebit).includes(colDebitSearch))
      .filter(v => !colCreditSearch || String(v.totalCredit).includes(colCreditSearch));
  }, [
    vouchers,
    voucherFilterType,
    voucherFilterYear,
    voucherFilterMonth,
    voucherSearchQuery,
    colNumSearch,
    colDateSearch,
    colTypeSearch,
    colStatusSearch,
    colGlossSearch,
    colDebitSearch,
    colCreditSearch
  ]);

  return (
    <div 
      style={{ top: '0px' }}
      className={`fixed inset-0 z-40 bg-slate-950 text-slate-100 flex flex-col w-screen overflow-hidden select-none animate-in fade-in duration-150 ${isZenMode ? 'modo-presentacion' : ''}`}
    >
      {/* CABECERA COCKPIT CON PESTAÑAS INTEGRADAS, SELECTORES OPERATIVOS Y CONTROL ZEN */}
      <CockpitTabBar
        company={company}
        studyName={studyName}
        currentUserEmail={currentUserEmail}
        currentUserRole={currentUserRole}
        onLogout={onLogout}
        openTabs={openTabs}
        activeTabId={activeTabId}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onOpenNewTabModal={() => handleOpenModuleInTab('home')}
        onBackToCompanies={onBack}
        selectedYear={selectedYear}
        onChangeYear={(yr) => {
          setSelectedYear(yr);
          handleEnsureFiscalYear(yr);
        }}
        selectedPeriod={selectedRcvPeriod}
        onChangePeriod={(p) => { setSelectedRcvPeriod(p); setSelectedYear(parseInt(p.slice(0, 4), 10)); }}
        fiscalYears={fiscalYears}
        checkIsPeriodClosed={checkIsPeriodClosed}
        onOpenExcelImport={() => setShowExcelImportModal(true)}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenShortcutsModal={() => setShowKeyboardShortcutsModal(true)}
        onOpenCalculator={() => setShowCalculator(true)}
        onOpenQuickAccessConfig={() => setShowQuickAccessConfig(true)}
        isZenMode={isZenMode}
        onToggleZenMode={() => setIsZenMode(prev => !prev)}
        dockPosition={dockPosition}
        onChangeDockPosition={handleSetDockPosition}
      />

      {/* BOTÓN FLOTANTE PARA RESTAURAR EL DOCK CUANDO ESTÁ OCULTO */}
      {dockPosition === 'hidden' && !isZenMode && (
        <button
          onClick={() => handleSetDockPosition('left')}
          className="fixed bottom-3 left-3 z-50 bg-[#0D253D] hover:bg-slate-800 text-indigo-200 border border-slate-600 px-3 py-2 rounded-xl shadow-2xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-all animate-bounce"
          title="Mostrar barra de acceso rápido"
        >
          <span>Mostrar Barra de Acceso Rápido</span>
        </button>
      )}

      {/* ÁREA PRINCIPAL: DOCK LATERAL + SUPERFICIE DE TRABAJO CONTABLE */}
      <div className="flex-1 flex flex-row overflow-hidden relative w-full h-full min-h-0 bg-slate-950">
        {/* DOCK LATERAL IZQUIERDO */}
        {dockPosition === 'left' && !isZenMode && (
          <CockpitDock
            position="left"
            onChangePosition={handleSetDockPosition}
            activeModuleId={activeTab}
            openModuleIds={openTabs.map(t => t.moduleId)}
            onOpenModule={handleOpenModuleInTab}
            onOpenNewTabModal={() => handleOpenModuleInTab('home')}
            onOpenQuickAccessConfig={() => setShowQuickAccessConfig(true)}
            pinnedModuleIds={pinnedQuickAccessIds}
          />
        )}

        {/* SUPERFICIE DE TRABAJO (100% ALTURA, SCROLL INTERNO ÚNICO, CERO DESPERDICIO) */}
        <div className="flex-1 flex flex-col overflow-auto min-h-0 min-w-0 bg-slate-100 text-slate-900 p-2 sm:p-3 relative">
          {/* Aviso Perfil Observador (Solo Lectura) */}
          {isReadOnly && (
            <div className="mb-2 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-lg flex items-center justify-between text-amber-900 text-xs shrink-0">
              <span className="flex items-center gap-2 font-bold">
                <span> Modo Solo Lectura</span>
                <span className="text-[11px] font-normal text-amber-700">Visualización activa para el perfil observador.</span>
              </span>
              <span className="text-[10px] font-mono font-bold bg-amber-200/80 px-2 py-0.5 rounded">OBSERVADOR</span>
            </div>
          )}

          {/* Banner Modo Showroom / Empresa Modelo */}
          {isDemoCompany && (
            <div className="mb-2.5 bg-amber-500/15 border border-amber-500/40 p-2.5 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs shrink-0 shadow-2xs">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white font-black text-[10px] flex items-center gap-1 shadow-2xs">
                  <Sparkles className="w-3 h-3 text-amber-200" />
                  <span> Modo Showroom Activo</span>
                </span>
                <span className="font-extrabold text-slate-900">
                  {DEMO_COMPANY_NAME}
                </span>
                <div className="hidden lg:flex items-center gap-1.5 text-[10px] font-bold text-slate-600">
                  <span className="bg-white/80 px-2 py-0.5 rounded-md border border-slate-200 text-emerald-800">✓ Balance Cuadrado</span>
                  <span className="bg-white/80 px-2 py-0.5 rounded-md border border-slate-200 text-indigo-800">✓ 10 Trabajadores con IUSC</span>
                  <span className="bg-white/80 px-2 py-0.5 rounded-md border border-slate-200 text-purple-800">✓ Activo Fijo Dual</span>
                  <span className="bg-white/80 px-2 py-0.5 rounded-md border border-slate-200 text-amber-800">✓ DDJJ 1887 & 1879</span>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end md:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setSiiCertModalType('CERT_6_SUELDOS');
                    setShowSiiCertModal(true);
                  }}
                  className="px-2.5 py-1 bg-white hover:bg-slate-100 text-indigo-950 font-bold rounded-lg border border-indigo-200 shadow-2xs text-[11px] cursor-pointer flex items-center gap-1 transition-all"
                  title="Emitir certificados oficiales de sueldos u honorarios del SII"
                >
                  <Printer className="w-3 h-3 text-indigo-600" />
                  <span>Certificados SII</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDemoManagerModal(true)}
                  className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-lg shadow-xs text-[11px] cursor-pointer flex items-center gap-1 transition-all shrink-0"
                  title="Restablecer o purgar todos los datos de prueba del año 2026"
                >
                  <Sparkles className="w-3 h-3 text-amber-200" />
                  <span> Reiniciar Demo 2026</span>
                </button>
              </div>
            </div>
          )}

      {/* Modal Histórico Completo de Factores Económicos */}      {/* Modal Histórico Completo de Factores Económicos */}
      {showHistoricalRatesModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 bg-slate-900 text-white flex justify-between items-center border-b border-slate-800">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm">Histórico Completo de Indicadores Económicos (UF, Dólar, UTM, Euro, Yen)</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoricalRatesModal(false)}
                className="text-slate-400 hover:text-white text-lg font-bold px-2 py-0.5 rounded hover:bg-slate-800 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="p-3 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-3 items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">Filtrar Año:</span>
                <select
                  value={historicalRatesFilterYear}
                  onChange={(e) => setHistoricalRatesFilterYear(e.target.value)}
                  className="text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  <option value="Todos">Todos los Años (2025-2027)</option>
                  <option value="2027">2027</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Buscar fecha (ej. 2026-08)..."
                  value={historicalRatesSearch}
                  onChange={(e) => setHistoricalRatesSearch(e.target.value)}
                  className="text-xs bg-white border border-slate-300 rounded-md px-3 py-1.5 w-52 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4">
              <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700 uppercase font-bold sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Fecha</th>
                    <th className="p-2.5">UF ($)</th>
                    <th className="p-2.5">Dólar ($)</th>
                    <th className="p-2.5">UTM ($)</th>
                    <th className="p-2.5">Euro ($)</th>
                    <th className="p-2.5">Yen ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {exchangeRates
                    .filter(ex => {
                      if (historicalRatesFilterYear !== 'Todos' && !ex.date.startsWith(historicalRatesFilterYear)) return false;
                      if (historicalRatesSearch && !ex.date.includes(historicalRatesSearch)) return false;
                      return true;
                    })
                    .map((ex) => (
                      <tr key={ex.id || ex.date} className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-900">{ex.date}</td>
                        <td className="p-2.5 text-indigo-900 font-semibold">${ex.uf?.toLocaleString('es-CL')}</td>
                        <td className="p-2.5 text-emerald-900">${ex.dolar?.toLocaleString('es-CL')}</td>
                        <td className="p-2.5 text-amber-900">${ex.utm?.toLocaleString('es-CL')}</td>
                        <td className="p-2.5 text-blue-900">${ex.euro?.toLocaleString('es-CL')}</td>
                        <td className="p-2.5 text-slate-700">${ex.yen?.toLocaleString('es-CL')}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
              <span className="text-xs text-slate-500">
                Total de registros: {exchangeRates.length}
              </span>
              <button
                type="button"
                onClick={() => setShowHistoricalRatesModal(false)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {fetchError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-4 text-rose-800 text-xs">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-rose-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>No se pudieron cargar los datos: {fetchError}</span>
          </div>
          <button
            onClick={fetchData}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg text-xs transition-colors shadow-sm"
          >
            Reintentar Carga
          </button>
        </div>
      )}


      {/* TAB 1: PLAN DE CUENTAS (GRILLA DINÁMICA EXCEL) */}
      {pestanaViva('accounts') && <PestanaViva visible={activeTab === 'accounts'}>{(
        <PlanDeCuentasGrid
          studyId={studyId}
          company={company}
          onRefreshCompany={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB 2: AUXILIARIES */}
      {pestanaViva('auxiliaries') && <PestanaViva visible={activeTab === 'auxiliaries'}>{(
        <div className="space-y-4">
          <MaestroRutPanel studyId={studyId} companyId={company.id} companyRut={company.rut} auxiliares={auxiliaries} empleados={employees} rcv={rcvDocuments} onActualizado={() => fetchData()} />
          <EstadoCuentaRutPanel vouchers={vouchers} accounts={accounts} auxiliares={auxiliaries} />
          <RelacionadasPanel studyId={studyId} companyId={company.id} companyRut={company.rut} companyName={company.name} auxiliares={auxiliaries} vouchers={vouchers} accounts={accounts} rcv={rcvDocuments} onActualizado={() => fetchData()} />
          <AuxiliariesGrid
            studyId={studyId}
            companyId={company.id}
            companyName={company.name}
            companyRut={company.rut}
            auxiliaries={auxiliaries}
            accounts={accounts}
            vouchers={vouchers}
            costCenters={costCenters}
            expenseItems={expenseItems}
            projects={projects}
            products={products as unknown as ProductMaster[]}
            onRefresh={fetchData}
            onCreate={() => {
              setEditingAuxiliary(null);
              setIsAuxiliaryModalOpen(true);
            }}
            onEdit={(aux) => {
              setEditingAuxiliary(aux);
              setIsAuxiliaryModalOpen(true);
            }}
            onNavigateToBulkImport={() => setActiveTab('plantillasCarga')}
          />

          <AuxiliaryModal
            isOpen={isAuxiliaryModalOpen}
            onClose={() => {
              setIsAuxiliaryModalOpen(false);
              setEditingAuxiliary(null);
            }}
            onSave={handleSaveAuxiliary}
            editingAuxiliary={editingAuxiliary}
            accounts={accounts}
            costCenters={costCenters}
            expenseItems={expenseItems}
            projects={projects}
            products={products as unknown as ProductMaster[]}
            customAccountColumns={company.customAccountColumns || []}
            customAnalysisItems={customAnalysisItems}
            isReadOnly={isReadOnly}
            studyId={studyId}
            companyId={company.id}
          />
        </div>
      )}</PestanaViva>}

      {/* TAB: CENTRO DE CONTROL AGÉNTICO ESTUDIO 2040 (C1) */}
      {pestanaViva('agenticStudy2040') && <PestanaViva visible={activeTab === 'agenticStudy2040'}>{(
        <AgenticStudyHub2040
          company={company}
          vouchers={vouchers}
          rcvDocuments={rcvDocuments}
          bankReconciliations={bankReconciliations}
          accounts={accounts}
          onNavigateToTab={(targetTab) => {
            setActiveTab(targetTab as any);
          }}
          onRefreshData={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB: CENTRO DE CONTROL AGÉNTICO PYME 2040 (C2) */}
      {pestanaViva('agenticPyme2040') && <PestanaViva visible={activeTab === 'agenticPyme2040'}>{(
        <AgenticPymeHub2040
          company={company}
          rcvDocuments={rcvDocuments}
          commercialDocs={[]}
          vouchers={vouchers}
          onNavigateToTab={(targetTab) => {
            setActiveTab(targetTab as any);
          }}
        />
      )}</PestanaViva>}

      {/* EXCHANGE RATES TAB: INDICADORES ECONÓMICOS OFICIALES DE CHILE */}
      {pestanaViva('exchange') && <PestanaViva visible={activeTab === 'exchange'}>{(
        <IndicadoresEconomicosView
          studyId={studyId}
          selectedYear={selectedYear}
        />
      )}</PestanaViva>}

      {/* TAB: MOTOR DE CENTRALIZACIONES & PARAMETRIZACION MAESTRA (CAPA 2 ERP) */}
      {pestanaViva('centralizaciones') && <PestanaViva visible={activeTab === 'centralizaciones'}>{(
        <CentralizacionesContablesView
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          rcvDocuments={rcvDocuments}
          payrollSlips={payrollSlips}
          commercialDocuments={commercialDocuments}
          auxiliaries={auxiliaries}
          selectedPeriod={selectedRcvPeriod}
          onChangePeriod={(p) => setSelectedRcvPeriod(p)}
          masterParams={rcvParams}
          onSaveMasterParams={handleSaveMasterAccountingParams}
          onCentralizeVoucher={handleCentralizePayrollVoucher}
          onNavigateToVoucher={(vId) => handleOpenVoucherModal(vId)}
          onNavigateToLibroDiario={() => setActiveTab('libroDiario')}
          onNavigateToModule={(mod) => setActiveTab(mod as any)}
          onRefreshData={fetchData}
          exchangeRates={exchangeRates}
          checkIsPeriodClosed={checkIsPeriodClosed}
        />
      )}</PestanaViva>}

      {/* TAB: RCV PARAMS */}
      {pestanaViva('rcvParams') && <PestanaViva visible={activeTab === 'rcvParams'}>{(
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm max-w-5xl mx-auto space-y-6">
          <div className="border-b border-slate-200 pb-4">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span>Parámetros Contables del RCV (Cuentas y Análisis por Defecto)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Configure las cuentas e imputaciones por defecto para la centralización automática de documentos del Registro de Compras y Ventas (RCV) y Boletas de Honorarios.
              <br />
              <strong className="text-indigo-600">Jerarquía de Prioridad:</strong> 1° Edición directa en documento &rarr; 2° Ficha del Auxiliar (RUT) &rarr; 3° Parámetros Generales RCV definidos aquí.
            </p>
          </div>

          <div className="bg-indigo-50/80 border border-indigo-200 rounded-xl p-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div>
                <h4 className="text-xs font-bold text-indigo-900">¿Deseas configurar la contabilidad de todos los módulos en un solo lugar?</h4>
                <p className="text-[11px] text-indigo-700">Accede a la Matriz Maestra de Parametrización en el Motor de Centralizaciones (Capa 2 ERP).</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('centralizaciones')}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              <span>Ir a Centralizaciones (Capa 2)</span>
              <span>&rarr;</span>
            </button>
          </div>
          
          <form onSubmit={handleSaveRcvParams} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Bloque 1: Impuestos Centralizados */}
              <div className="space-y-4 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <h4 className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                  <span>Impuestos Centralizados</span>
                </h4>
                
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cuenta IVA Débito Fiscal (Ventas)</label>
                  <select name="ivaDebitoAccountId" defaultValue={rcvParams?.ivaDebitoAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>
                
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cuenta IVA Crédito Fiscal (Compras)</label>
                  <select name="ivaCreditoAccountId" defaultValue={rcvParams?.ivaCreditoAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cuenta IVA Retenido por Pagar (Facturas de compra 46)</label>
                  <select name="ivaRetenidoAccountId" defaultValue={rcvParams?.ivaRetenidoAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cuenta Retención 2da Categoría (Honorarios BHE)</label>
                  <select name="retencionBheAccountId" defaultValue={rcvParams?.retencionBheAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cuenta Compras Exentas / No Gravadas (gasto)</label>
                  <select name="exentoCompraAccountId" defaultValue={rcvParams?.exentoCompraAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Usar la cuenta de gasto del proveedor o la de gastos por defecto</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                  <p className="text-[10px] text-slate-500 mt-0.5">Si el proveedor tiene cuenta de gasto en su ficha, se usa esa primero.</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cuenta Ventas Exentas / No Afectas (ingreso)</label>
                  <select name="exentoVentaAccountId" defaultValue={rcvParams?.exentoVentaAccountId || rcvParams?.exentoAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cuenta Impuestos Adicionales con derecho a crédito (ILA, Art. 37, diésel recuperable)</label>
                  <select name="otrosImpuestosAccountId" defaultValue={rcvParams?.otrosImpuestosAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">Los impuestos sin derecho a crédito (gasolina, "Impto. Sin Derecho a Crédito" del registro, tabacos) van al costo/gasto del documento.</p>
                  <label className="flex items-start gap-2 mt-2 text-xs text-slate-700 cursor-pointer">
                    <input type="checkbox" name="recuperaDiesel" defaultChecked={Boolean(rcvParams?.recuperaDiesel)} className="mt-0.5" />
                    <span>La empresa recupera el impuesto específico al diésel (Art. 7 Ley 18.502, F29 código [127]). Si no se marca, el impuesto al diésel va al costo.</span>
                  </label>
                </div>

                <div className="bg-amber-50/80 p-3.5 rounded-lg border border-amber-300">
                  <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
                    <label className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                      <span>Franquicia Tributaria Empresas Constructoras (CEEC Art. 21 D.L. 910)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-900 bg-white px-2.5 py-1 rounded border border-amber-300 shadow-sm">
                      <input
                        type="checkbox"
                        name="isEmpresaConstructora"
                        defaultChecked={rcvParams?.isEmpresaConstructora ?? company.isEmpresaConstructora ?? true}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                      <span>Habilitar Régimen Constructora (Rebaja Crédito CEEC en Ventas)</span>
                    </label>
                  </div>
                  <p className="text-[11px] text-amber-800 mb-2 leading-relaxed">
                    Las empresas constructoras tienen derecho a rebajar crédito en sus facturas de venta (hasta 65% del débito IVA en contratos generales de construcción). El sistema imputa esta deducción automáticamente a la cuenta de activo tributario para cuadrar la partida doble sin desbalances.
                  </p>
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                      Cuenta de Activo: Crédito Especial Empresas Constructoras (CEEC Art. 21 D.L. 910)
                    </label>
                    <select
                      name="ceecAccountId"
                      defaultValue={rcvParams?.ceecAccountId || accounts.find(a => a.code === '1107001' || a.name.toLowerCase().includes('ceec') || a.name.toLowerCase().includes('crédito especial') || a.name.toLowerCase().includes('credito especial'))?.id || ''}
                      className="border border-amber-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="">[1107001] Por Defecto: Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)</option>
                      {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {/* Bloque 2: Cuentas y Contrapartidas por Defecto (Fallback) */}
              <div className="space-y-4 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <h4 className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                  <span>Cuentas y Contrapartidas por Defecto (Fallback)</span>
                </h4>
                
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Clientes Nacionales (Ventas - Deudor)</label>
                  <select name="defaultCustomerAccountId" defaultValue={rcvParams?.defaultCustomerAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Proveedores Nacionales (Compras - Acreedor)</label>
                  <select name="defaultSupplierAccountId" defaultValue={rcvParams?.defaultSupplierAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Honorarios por Pagar (BHE - Acreedor)</label>
                  <select name="defaultHonorariosAccountId" defaultValue={rcvParams?.defaultHonorariosAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ingreso por Ventas (Resultado Ganancia)</label>
                  <select name="defaultSalesIncomeAccountId" defaultValue={rcvParams?.defaultSalesIncomeAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gasto por Compras (Resultado Pérdida)</label>
                  <select name="defaultCostOrExpenseAccountId" defaultValue={rcvParams?.defaultCostOrExpenseAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gasto por Honorarios (Resultado Pérdida)</label>
                  <select name="defaultHonorariosExpenseAccountId" defaultValue={rcvParams?.defaultHonorariosExpenseAccountId || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Seleccione una cuenta...</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Bloque 3: Parámetros de Análisis por Defecto (Fallback si el auxiliar no tiene configurado) */}
            <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200 space-y-4">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold text-indigo-900">
                  Parámetros de Análisis por Defecto (Fallback Empresa)
                </h4>
              </div>
              <p className="text-xs text-slate-500">
                Si la cuenta contable exige análisis y el Auxiliar asociado no tiene asignado un centro de costos, ítem de gasto, proyecto o producto, el sistema utilizará automáticamente los siguientes valores por defecto de la empresa.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Centro de Costos</label>
                  <select name="defaultCostCenter" defaultValue={rcvParams?.defaultCostCenter || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Sin Centro de Costos por Defecto</option>
                    {costCenters.map(cc => <option key={cc.id} value={cc.code}>[{cc.code}] {cc.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ítem de Gasto</label>
                  <select name="defaultExpenseItem" defaultValue={rcvParams?.defaultExpenseItem || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Sin Ítem de Gasto por Defecto</option>
                    {expenseItems.map(exp => <option key={exp.id} value={exp.code}>[{exp.code}] {exp.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Proyecto</label>
                  <select name="defaultProject" defaultValue={rcvParams?.defaultProject || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Sin Proyecto por Defecto</option>
                    {projects.map(prj => <option key={prj.id} value={prj.code}>[{prj.code}] {prj.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Producto / Servicio</label>
                  <select name="defaultProduct" defaultValue={rcvParams?.defaultProduct || ''} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white focus:ring-2 focus:ring-indigo-500">
                    <option value="">Sin Producto por Defecto</option>
                    {products.map(prd => <option key={prd.id} value={prd.code}>[{prd.code}] {prd.name}</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 flex justify-between items-center gap-3">
              <button
                type="button"
                onClick={() => handleOpenModuleInTab('rcv')}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                &larr; Volver a Carga RCV
              </button>
              <button
                type="submit"
                className="w-full sm:w-auto px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm flex items-center justify-center gap-2"
              >
                <span>Guardar Parámetros Contables RCV</span>
              </button>
            </div>
          </form>
        </div>
      )}</PestanaViva>}

      {/* TAB: F29 CODES CONFIGURATION */}
      {pestanaViva('f29Codes') && <PestanaViva visible={activeTab === 'f29Codes'}>{(
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm max-w-4xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-200 pb-4 gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900">Maestro y Configuración de Códigos F.29</h3>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Selecciona qué códigos del Formulario 29 utiliza habitualmente esta sociedad. En el Centro de Pre-declaración F.29 solo se desplegarán y calcularán los códigos que estén activados aquí.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCompanyF29Codes({
                  debito: true,
                  credito: true,
                  remanente504: true,
                  posterga756: true,
                  honorarios151: true,
                  impuestoUnico48: true,
                  retencionTerceros: true,
                  ppm062: true,
                  otrosImpuestos: true
                })}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
              >
                Activar Todos
              </button>
              <button
                type="button"
                onClick={() => setCompanyF29Codes({
                  debito: true,
                  credito: true,
                  remanente504: false,
                  posterga756: false,
                  honorarios151: false,
                  impuestoUnico48: false,
                  retencionTerceros: false,
                  ppm062: true,
                  otrosImpuestos: false
                })}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
              >
                Solo Básicos (IVA y PPM)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Sección IVA Débito y Crédito */}
            <div className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                <span>Secciones I y II: Débito y Crédito Fiscal IVA</span>
              </h4>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.debito !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, debito: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 503 / 110 / 512 / 509 - Débito Fiscal IVA (Ventas)</span>
                  <span className="text-[11px] text-slate-500">Facturas de venta, boletas, notas de débito y notas de crédito emitidas.</span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.credito !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, credito: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 520 / 525 / 532 / 535 - Crédito Fiscal IVA (Compras)</span>
                  <span className="text-[11px] text-slate-500">Facturas de compra del giro, activo fijo, notas de débito y crédito recibidas.</span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.remanente504 !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, remanente504: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 504 / 563 - Remanente Mes Anterior</span>
                  <span className="text-[11px] text-slate-500">Remanente de crédito fiscal proveniente del período tributario anterior (reajustado en UTM).</span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.posterga756 !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, posterga756: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 756 - Posterga Pago de IVA (Pymes Ley 20.780)</span>
                  <span className="text-[11px] text-slate-500">Permite diferir el pago del IVA hasta en 2 meses para empresas acogidas al régimen ProPyme.</span>
                </div>
              </label>
            </div>

            {/* Sección Retenciones, PPM y Otros */}
            <div className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                <span>Secciones IV, V y VI: Retenciones, PPM y Otros</span>
              </h4>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.honorarios151 !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, honorarios151: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 151 / 152 - Retención Boletas de Honorarios BHE</span>
                  <span className="text-[11px] text-slate-500">Retención de 2da Categoría aplicable a Boletas de Honorarios Electrónicas recibidas.</span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.impuestoUnico48 !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, impuestoUnico48: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 48 / 49 - Impuesto Único 2da Categoría (Trabajadores)</span>
                  <span className="text-[11px] text-slate-500">Impuesto retribuido por sueldos y salarios de trabajadores dependientes.</span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.retencionTerceros !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, retencionTerceros: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 538 / 542 - IVA Retenido a Terceros (Cambio de Sujeto)</span>
                  <span className="text-[11px] text-slate-500">Facturas de compra recibidas con retención total o parcial de IVA.</span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.ppm062 !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, ppm062: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Cód. 062 / 120 - PPM Pagos Provisionales Mensuales</span>
                  <span className="text-[11px] text-slate-500">Cálculo de PPM sobre ingresos brutos según tasa de régimen tributario.</span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-2.5 bg-white rounded-lg border border-slate-200 hover:border-indigo-300 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={companyF29Codes.otrosImpuestos !== false}
                  onChange={(e) => setCompanyF29Codes({ ...companyF29Codes, otrosImpuestos: e.target.checked })}
                  className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                />
                <div>
                  <span className="text-xs font-bold text-slate-900 block">Otros Impuestos y Recargos F29</span>
                  <span className="text-[11px] text-slate-500">Impuestos adicionales, ILA, créditos especiales o reajustes.</span>
                </div>
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              onClick={handleSaveF29CodeSettings}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 px-6 rounded-lg transition-colors text-xs flex items-center gap-2 shadow-sm"
            >
              <span>Guardar Configuración Códigos F.29</span>
            </button>
          </div>
        </div>
      )}</PestanaViva>}

      {/* TAB AGÉNTICO 2040: ESTUDIO CONTABLE (VERSIÓN C1) */}
      {pestanaViva('agenticStudy2040') && <PestanaViva visible={activeTab === 'agenticStudy2040'}>{(
        <AgenticStudyHub2040
          company={company}
          vouchers={vouchers}
          rcvDocuments={rcvDocuments}
          bankReconciliations={bankReconciliations}
          accounts={accounts}
          onNavigateToTab={(t) => {
            if (t === 'vouchers' || t === 'libroDiario' || t === 'libroMayor' || t === 'balance8') {
              setActiveRibbonGroup('FINANZAS');
            } else if (t === 'rcv') {
              setActiveRibbonGroup('IMPORTACIONES');
            } else if (t === 'formulario29') {
              setActiveRibbonGroup('IMPUESTOS');
            } else if (t === 'conciliacionBancaria') {
              setActiveRibbonGroup('TESORERIA');
            }
            setActiveTab(t as any);
          }}
          onRefreshData={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB AGÉNTICO 2040: PYME & EMPRESA (VERSIÓN C2) */}
      {pestanaViva('agenticPyme2040') && <PestanaViva visible={activeTab === 'agenticPyme2040'}>{(
        <AgenticPymeHub2040
          company={company}
          rcvDocuments={rcvDocuments}
          vouchers={vouchers}
          onNavigateToTab={(t) => {
            if (t === 'emisionDte' || t === 'operativaComercial') {
              setActiveRibbonGroup('OPERACIONES');
            } else if (t === 'cobranza' || t === 'flujoDeCaja') {
              setActiveRibbonGroup('TESORERIA');
            }
            setActiveTab(t as any);
          }}
        />
      )}</PestanaViva>}

      {/* TAB 3: FISCAL PERIODS */}
      {pestanaViva('periods') && <PestanaViva visible={activeTab === 'periods'}>{(
        <PeriodsGrid
          selectedYear={selectedYear}
          setSelectedYear={setSelectedYear}
          fiscalYears={fiscalYears}
          vouchers={vouchers}
          rcvDocuments={rcvDocuments}
          onToggleMonthStatus={handleToggleMonthStatus}
          onEnsureFiscalYear={handleEnsureFiscalYear}
        />
      )}</PestanaViva>}

      {/* TAB 4: RCV & SII IMPORT */}
      {pestanaViva('rcv') && <PestanaViva visible={activeTab === 'rcv'}>{(
        <div className="space-y-6">
          <ResumenPorRutModal isOpen={resumenRutOpen} onClose={() => setResumenRutOpen(false)} docs={rcvDocuments} studyId={studyId}
            company={company} anio={selectedRcvPeriod.slice(0, 4)} nombreTipoDoc={formatChileanDteType} />
          {/* Ficha del auxiliar abierta desde la grilla del RCV (clic en el RUT) */}
          <AuxiliaryModal
            isOpen={auxModalRcvOpen}
            onClose={() => { setAuxModalRcvOpen(false); setEditingAuxiliary(null); setAuxNuevoDesdeRcv(null); }}
            onSave={async (d) => { await handleSaveAuxiliary(d); }}
            editingAuxiliary={editingAuxiliary}
            nuevoDesde={auxNuevoDesdeRcv}
            accounts={accounts}
            costCenters={costCenters}
            expenseItems={expenseItems}
            projects={projects}
            products={products as unknown as ProductMaster[]}
            customAccountColumns={company.customAccountColumns || []}
            customAnalysisItems={customAnalysisItems}
            isReadOnly={isReadOnly}
            studyId={studyId}
            companyId={company.id}
          />
          {/* Executive Control Header */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  Sincronización Oficial SII
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  Registro de Compras, Ventas y Honorarios (RCV)
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Consulta directa y contabilización de Compras, Ventas y Boletas de Honorarios.
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Período Fiscal</label>
                <input
                  type="month" max={new Date().toISOString().slice(0, 7)}
                  value={selectedRcvPeriod}
                  onChange={(e) => { const v = e.target.value; if (v) setSelectedRcvPeriod(v > new Date().toISOString().slice(0, 7) ? new Date().toISOString().slice(0, 7) : v); }}
                  className="bg-slate-50 border border-slate-300 text-slate-900 text-xs font-semibold rounded-lg px-3 py-2 focus:ring-2 focus:ring-emerald-500 focus:outline-none shadow-xs"
                />
              </div>

              <div className="pt-3.5">
                <button
                  type="button"
                  disabled={isRescatandoRcvApi}
                  onClick={handleRescatarRcvApi}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white font-bold text-xs px-4 py-2 rounded-lg shadow-sm transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  title={`Sincronizar Compras, Ventas y Honorarios desde el SII para el período ${selectedRcvPeriod}`}
                >
                  {isRescatandoRcvApi ? (
                    <>
                      <span>Sincronizando con SII...</span>
                    </>
                  ) : (
                    <>
                      <span>Sincronizar con SII ({selectedRcvPeriod})</span>
                    </>
                  )}
                </button>
              </div>

              <div className="pt-3.5">
                <button type="button" onClick={() => setShowDteEmitidos('EMITIDO')}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-lg border border-slate-300 whitespace-nowrap"
                  title="XML y versión imprimible de las ventas emitidas en el facturador gratuito del SII">
                  Documentos emitidos (XML)
                </button>
              </div>
              <div className="pt-3.5">
                <button type="button" onClick={() => setShowDteEmitidos('RECIBIDO')}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-lg border border-slate-300 whitespace-nowrap"
                  title="XML y versión imprimible de las facturas de compra recibidas en el facturador gratuito del SII">
                  Documentos recibidos (XML)
                </button>
              </div>
              {!isReadOnly && <div className="pt-3.5">
                <button type="button" disabled={bajandoBoletas} onClick={() => {
                  const [y, m] = selectedRcvPeriod.split('-').map(Number), hoy = new Date();
                  const hasta = y === hoy.getFullYear() ? hoy.getMonth() + 1 : 12;
                  if (window.confirm(`Se bajarán del SII los PDF de las boletas de honorarios recibidas y de las boletas de terceros (BTE) emitidas de enero a ${String(hasta).padStart(2, '0')}/${y}.\n\nLas nulas y las que ya están guardadas no se bajan. Puede tardar unos minutos; puedes seguir trabajando.\n\n(El mes ${String(m).padStart(2, '0')}/${y} se baja solo cada vez que sincronizas con el SII.)`)) descargarBoletasPdf(y, 1, hasta);
                }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-lg border border-slate-300 whitespace-nowrap disabled:opacity-50"
                  title="Baja del SII el PDF de cada boleta de honorarios recibida del año, con su glosa. Las nulas no se bajan.">
                  {bajandoBoletas ? 'Bajando boletas…' : 'Boletas de honorarios (PDF)'}
                </button>
              </div>}
              <div className="pt-3.5">
                <button type="button" onClick={() => setShowAcuse(true)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-lg border border-slate-300 whitespace-nowrap"
                  title="Compras por aceptar o reclamar (plazo de 8 días) y estado de tus ventas. Solo consulta: no acepta ni reclama nada.">
                  Acuse de recibo
                </button>
              </div>
              {isSuperUser && (
                <div className="pt-3.5">
                  <button type="button" onClick={() => setShowSiiDirecto(true)}
                    className="bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-semibold text-xs px-3 py-2 rounded-lg border border-indigo-200 whitespace-nowrap"
                    title="Solo Super Admin: probar la API propia de Gest_OK contra el SII">
                    API propia SII (prueba)
                  </button>
                </div>
              )}
              <div className="pt-3.5">
                <button
                  type="button"
                  onClick={() => setShowManualUpload(!showManualUpload)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-lg border border-slate-300 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title="Cargar archivos CSV o TXT descargados manualmente desde el portal del SII"
                >
                  <span>{showManualUpload ? '✕ Ocultar carga de archivos' : 'Cargar archivos (Excel/CSV)'}</span>
                </button>
              </div>

              <div className="pt-3.5">
                <label
                  className="cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-lg border border-slate-300 transition-all flex items-center gap-1.5"
                  title="Cargar los XML (sueltos o en ZIP) de DTE emitidos o recibidos de cualquier facturador (Bsale, Nubox, Defontana, Haulmer, SimpleFactura...). Cada XML se asocia a su documento del RCV, en el mes del RCV, y se ve con el botón Ver. No agrega documentos al RCV."
                >
                  <span>Cargar XML de facturador</span>
                  <input
                    type="file"
                    accept=".xml,.zip,text/xml,application/xml,application/zip"
                    multiple
                    className="hidden"
                    onChange={async (e) => {
                      const archivos = Array.from(e.target.files || []);
                      e.target.value = '';
                      if (archivos.length === 0) return;
                      if (isReadOnly) { alert('Modo Solo Lectura: no puede cargar documentos.'); return; }
                      await cargarXmlFacturador(archivos);
                    }}
                  />
                </label>
              </div>

              <div className="pt-3.5">
                <label
                  className="cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-lg border border-slate-300 transition-all flex items-center gap-1.5"
                  title="Elegir una carpeta completa (con subcarpetas) exportada desde el software de facturación: se leen todos sus XML y ZIP."
                >
                  <span>Cargar carpeta</span>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    {...({ webkitdirectory: '', directory: '' } as any)}
                    onChange={async (e) => {
                      const archivos = Array.from(e.target.files || []).filter(f => /\.(xml|zip)$/i.test(f.name));
                      e.target.value = '';
                      if (archivos.length === 0) { alert('La carpeta no tiene archivos XML ni ZIP.'); return; }
                      if (isReadOnly) { alert('Modo Solo Lectura: no puede cargar documentos.'); return; }
                      await cargarXmlFacturador(archivos);
                    }}
                  />
                </label>
              </div>

              <div className="pt-3.5">
                <button
                  type="button"
                  onClick={() => handleOpenModuleInTab('rcvParams')}
                  className="bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold text-xs px-3 py-2 rounded-lg border border-amber-300 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
                  title="Configurar cuentas e imputaciones por defecto para la centralización del RCV"
                >
                  <Settings className="w-3.5 h-3.5 text-amber-700" />
                  <span>Parámetros RCV</span>
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible Manual Upload Section */}
          {showManualUpload && (
            <div className="bg-slate-50 border border-slate-200 p-5 rounded-xl space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <span> Carga de Archivos Oficiales del SII (Período: {selectedRcvPeriod})</span>
                </h4>
                <span className="text-[11px] text-slate-500">Formatos admitidos: .xlsx, .xls, .csv o .txt descargados del portal del SII</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs space-y-1.5">
                  <label className="block text-xs font-bold text-blue-900">1. Compras SII (.xlsx/.csv/.txt)</label>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    onChange={(e) => handleFileUpload(e, 'Compra')}
                    className="w-full text-xs text-slate-500 file:mr-2.5 file:py-1.5 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                  />
                </div>
                <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs space-y-1.5">
                  <label className="block text-xs font-bold text-emerald-900">2. Ventas SII (.xlsx/.csv/.txt)</label>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    onChange={(e) => handleFileUpload(e, 'Venta')}
                    className="w-full text-xs text-slate-500 file:mr-2.5 file:py-1.5 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
                  />
                </div>
                <div className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs space-y-1.5">
                  <label className="block text-xs font-bold text-amber-900">3. Honorarios BHE (.xlsx/.csv/.txt)</label>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    onChange={(e) => handleFileUpload(e, 'Honorarios')}
                    className="w-full text-xs text-slate-500 file:mr-2.5 file:py-1.5 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-amber-50 file:text-amber-700 hover:file:bg-amber-100 cursor-pointer"
                  />
                </div>
              </div>

              <div className="bg-blue-50/70 border border-blue-200 text-blue-950 p-3 rounded-lg text-xs flex items-center gap-2">
                <p>
                  <strong>Instrucciones rápidas:</strong> En el portal del SII presiona el botón azul <strong>"Descargar Detalles"</strong> (o <em>"Descargar Resúmenes"</em>) y selecciónalo aquí en <strong>2. Ventas SII</strong> o <strong>1. Compras SII</strong> para procesar de inmediato todas las Facturas de Exportación (110), Facturas (33), Boletas y Notas de Crédito.
                </p>
              </div>

              {rcvImportSummary && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 p-3 rounded-lg text-xs flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold">Resultado de Carga:</span>
                  <span>Importados: <strong>{rcvImportSummary.loaded}</strong></span>
                  <span>Duplicados omitidos: <strong>{rcvImportSummary.duplicates}</strong></span>
                  <span>Auxiliares creados: <strong>{rcvImportSummary.newAuxiliaries}</strong></span>
                </div>
              )}
            </div>
          )}

          {/* Table Actions */}
          <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {(['Todos', 'Compra', 'Venta', 'Honorarios'] as const).map((t) => {
                    const isSelected = rcvFilterType === t;
                    const count = t === 'Todos'
                      ? rcvDocuments.filter(d => d.period === selectedRcvPeriod).length
                      : rcvDocuments.filter(d => d.period === selectedRcvPeriod && d.tipoRegistro === t).length;
                    return (
                      <button
                        key={t}
                        onClick={() => setRcvFilterType(t)}
                        className={`px-2.5 py-1 text-xs rounded-md font-semibold transition-colors flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-white text-indigo-700 shadow-xs border border-slate-200'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>{t === 'Todos' ? 'Todos' : t === 'Compra' ? 'Compras' : t === 'Venta' ? 'Ventas' : 'Honorarios'}</span>
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${isSelected ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-200 text-slate-700'}`}>
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedRcvIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleContabilizarSelected}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium px-3.5 py-1.5 rounded-lg transition-colors shadow-sm"
                    >
                      Contabilizar Seleccionados ({selectedRcvIds.length})
                    </button>
                    <button
                      onClick={handleDeleteSelectedRcvDocs}
                      className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium px-3.5 py-1.5 rounded-lg transition-colors shadow-sm flex items-center gap-1"
                      title="Eliminar los documentos seleccionados"
                    >
                      <span>Eliminar Seleccionados ({selectedRcvIds.length})</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  onClick={() => setResumenRutOpen(true)}
                  className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-lg transition-colors shadow-sm cursor-pointer"
                  title="Cuánto llevamos con un cliente, proveedor o prestador de honorarios: documentos, totales y Excel para enviar"
                >
                  <span>Resumen por RUT</span>
                </button>
                <button
                  onClick={handleDepurarDuplicados}
                  className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer"
                  title="Auditar la base de datos y eliminar permanentemente cualquier documento duplicado de compras, ventas u honorarios"
                >
                  <span>Depurar Duplicados</span>
                </button>
                <button
                  onClick={handleDescontabilizarPeriodo}
                  className="bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 text-xs font-semibold px-3.5 py-2 rounded-lg transition-colors shadow-sm cursor-pointer"
                  title="Marca uno o varios documentos (o ninguno, para todo el período): se eliminan sus comprobantes y quedan Pendientes. Los documentos no se borran."
                >
                  {selectedRcvIds.length > 0 ? `Descontabilizar marcados (${selectedRcvIds.length})` : 'Descontabilizar período'}
                </button>
                <button
                  onClick={handleContabilizarAllPending}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-4 py-2 rounded-lg transition-colors shadow-sm cursor-pointer"
                >
                  Contabilizar Todos los Pendientes
                </button>
              </div>
            </div>

            {/* ALERTA Y ACCION PARA PISAR BOLETAS DE VENTA DUPLICADAS */}
            {(() => {
              const boletasInPeriod = rcvDocuments.filter(d => 
                d.period === selectedRcvPeriod && 
                d.tipoRegistro === 'Venta' && 
                (d.tipoDoc === '39' || d.tipoDoc === '41' || String(d.folio).includes('RESUMEN') || d.isBoletaResumen || String(d.nombreTipoDoc || '').toLowerCase().includes('boleta'))
              );
              if (boletasInPeriod.length <= 1) return null;

              const sorted = [...boletasInPeriod].sort((a, b) => {
                const diff = (b.montoTotal || 0) - (a.montoTotal || 0);
                if (diff !== 0) return diff;
                return (b.createdAt || b.fechaEmision || '').localeCompare(a.createdAt || a.fechaEmision || '');
              });
              const keepDoc = sorted[0];

              return (
                <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shadow-xs">
                  <div className="flex items-start gap-2.5">
                    <div>
                      <p className="font-bold text-emerald-950">
                        Consolidación de Boletas: Se conserva el último resumen oficial acumulado (Folio #{keepDoc.folio} por ${(keepDoc.montoTotal || 0).toLocaleString('es-CL')})
                      </p>
                      <p className="text-emerald-800 text-[11px] mt-0.5">
                        Detectados {boletasInPeriod.length} registros en el período {selectedRcvPeriod}. El sistema no admite duplicados y siempre deja la última descarga oficial.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handlePisarBoletasAnteriores}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-3.5 py-2 rounded-lg text-xs shadow-xs transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
                    title="Consolidar y dejar solo el último resumen oficial acumulado"
                  >
                    <span>Dejar Solo Último Resumen</span>
                  </button>
                </div>
              );
            })()}

            {/* RESUMEN EJECUTIVO RCV DEL PERÍODO CON DETECCIÓN DE IVA SIN DERECHO A CRÉDITO */}
            {(() => {
              const isExportDoc = (d: any) => {
                const t = String(d.tipoDoc);
                return ['110', '111', '112', '101', '104', '106', '914'].includes(t) || String(d.nombreTipoDoc || '').toLowerCase().includes('export') || String(d.nombreTipoDoc || '').toLowerCase().includes('din');
              };
              const periodDocs = rcvDocuments
                .filter(enVistaRcv)
                .filter(d => rcvFilterType === 'Todos' || d.tipoRegistro === rcvFilterType || (rcvFilterType === 'Venta' && isExportDoc(d)));
              if (periodDocs.length === 0) return null;

              // Las notas de crédito (61 y 112 de exportación) restan: el SII las informa con montos positivos
              const signo = (d: any) => (d.tipoRegistro !== 'Honorarios' && (['61', '112'].includes(String(d.tipoDoc ?? '').trim()) || /nota\s+de\s+cr[eé]dito/i.test(String(d.nombreTipoDoc || '')))) ? -1 : 1;
              const sumNeto = periodDocs.reduce((acc, d) => acc + signo(d) * (d.tipoRegistro === 'Honorarios' ? (d.montoBruto || d.montoNeto || 0) : (d.montoNeto || 0)), 0);
              const sumIvaCredito = periodDocs.reduce((acc, d) => acc + signo(d) * (d.tipoRegistro === 'Honorarios' ? (d.montoRetencion || 0) : (d.montoIva || 0)), 0);
              const sumIvaSinCredito = periodDocs.reduce((acc, d) => {
                if (d.tipoRegistro !== 'Compra' && !isExportDoc(d)) return acc;
                const noRec = Number(d.montoIvaNoRecuperable) || 0;
                return acc + signo(d) * noRec;
              }, 0);
              const docsConIvaSinCredito = periodDocs.filter(d => {
                if (d.tipoRegistro !== 'Compra' && !isExportDoc(d)) return false;
                const noRec = Number(d.montoIvaNoRecuperable) || 0;
                return noRec > 0;
              });
              // La exportación es exenta: su monto puede venir como neto o como exento según la fuente
              const sumExportaciones = periodDocs.reduce((acc, d) => isExportDoc(d) ? acc + signo(d) * (d.montoNeto || d.montoExento || d.montoTotal || 0) : acc, 0);
              const sumExento = periodDocs.reduce((acc, d) => isExportDoc(d) ? acc : acc + signo(d) * (d.montoExento || 0), 0);
              const sumImpuestoUnico = periodDocs.reduce((acc, d) => acc + (Number((d as any).impuestoUnico) || 0), 0);
              const sumTotal = periodDocs.reduce((acc, d) => acc + signo(d) * (d.tipoRegistro === 'Honorarios' ? (d.montoLiquido || d.montoTotal || 0) : (d.montoTotal || 0)), 0);

              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-2">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Documentos</span>
                    <span className="text-base font-black text-slate-900">{periodDocs.length}</span>
                    <span className="text-[10px] text-slate-500 block">{rcvVerAnio ? `Año ${selectedRcvPeriod.slice(0, 4)}` : selectedRcvPeriod} ({rcvFilterType})</span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">{rcvFilterType === 'Honorarios' ? 'Total Bruto' : 'Total Neto'}</span>
                    <span className="text-base font-black text-slate-900 font-mono">${sumNeto.toLocaleString('es-CL')}</span>
                    <span className="text-[10px] text-slate-500 block">Base Imponible</span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Exportaciones</span>
                    <span className="text-base font-black text-blue-700 font-mono">${sumExportaciones.toLocaleString('es-CL')}</span>
                    <span className="text-[10px] text-blue-600 block">Neto Export</span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-indigo-700 block">{rcvFilterType === 'Honorarios' ? 'Retención' : 'IVA Crédito Fiscal'}</span>
                    <span className="text-base font-black text-indigo-700 font-mono">${sumIvaCredito.toLocaleString('es-CL')}</span>
                    <span className="text-[10px] text-indigo-600 block">Recuperable (Activo)</span>
                  </div>
                  <div className={`p-3 rounded-xl border shadow-2xs transition-all ${sumIvaSinCredito > 0 ? 'bg-amber-50 border-amber-300 ring-2 ring-amber-400/30' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-bold text-amber-900 block">IVA Sin Derecho</span>
                      {sumIvaSinCredito > 0 && <span className="text-[9px] bg-amber-200 text-amber-950 font-bold px-1.5 py-0.2 rounded-full">{docsConIvaSinCredito.length} doc{docsConIvaSinCredito.length > 1 ? 's' : ''}</span>}
                    </div>
                    <span className="text-base font-black text-amber-900 font-mono">${sumIvaSinCredito.toLocaleString('es-CL')}</span>
                    <span className="text-[10px] text-amber-800 block">Al Costo/Gasto (Art. 31 LIR)</span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-rose-700 block">Impuesto Único</span>
                    <span className="text-base font-black text-rose-700 font-mono">${sumImpuestoUnico.toLocaleString('es-CL')}</span>
                    <span className="text-[10px] text-rose-600 block">Retenido</span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Monto Exento</span>
                    <span className="text-base font-black text-slate-700 font-mono">${sumExento.toLocaleString('es-CL')}</span>
                    <span className="text-[10px] text-slate-500 block">No Gravado</span>
                  </div>
                  <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-emerald-800 block">Total Facturado</span>
                    <span className="text-base font-black text-emerald-950 font-mono">${sumTotal.toLocaleString('es-CL')}</span>
                    <span className="text-[10px] text-emerald-700 block">100% Cuadrado</span>
                  </div>
                </div>
              );
            })()}

            {/* Pendientes XML ↔ RCV */}
            {xmlIds && (pendientesXml.xmlSinRcv.length > 0 || pendientesXml.rcvSinXml > 0) && (
              <div className="flex flex-wrap items-center gap-2 mb-2 text-[11px]">
                {pendientesXml.xmlSinRcv.length > 0 && (
                  <button type="button" className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 font-bold"
                    title="XML cargados cuyo documento aún no aparece en el RCV. Se asocian solos cuando llegue."
                    onClick={() => alert(`XML esperando su documento en el RCV (${pendientesXml.xmlSinRcv.length}). Se asociarán solos cuando el documento aparezca al sincronizar o cargar el RCV:\n\n` +
                      pendientesXml.xmlSinRcv.slice(0, 30).map(x => `• RUT emisor ${Number(x.rut).toLocaleString('es-CL')} · ${formatChileanDteType(x.tipo)} · folio ${x.folio}`).join('\n') + (pendientesXml.xmlSinRcv.length > 30 ? '\n…' : ''))}>
                    {pendientesXml.xmlSinRcv.length} XML esperan su documento en el RCV
                  </button>
                )}
                {pendientesXml.rcvSinXml > 0 && (
                  <button type="button" className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold"
                    title="Documentos de este mes que aún no tienen su XML: muéstralos"
                    onClick={() => setRcvFiltroXml('SIN')}>
                    {pendientesXml.rcvSinXml} documento(s) de este mes sin XML
                  </button>
                )}
              </div>
            )}
            {/* Filtros de la grilla */}
            <div className="flex flex-wrap items-end gap-2 mb-2">
              {(() => {
                const nuevos = new Set(rcvDocuments.filter(enVistaRcv).map(d => contraparteRcv(d).rut).filter(r => r && esRutNuevo(r)).map(r => String(r).replace(/[^0-9kK]/g, '').toUpperCase()));
                return nuevos.size > 0 || rcvSoloNuevos ? (
                  <label className={`text-[11px] font-bold flex items-center gap-1.5 self-center border rounded-lg px-2.5 py-1.5 cursor-pointer ${rcvSoloNuevos ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-800 border-amber-300'}`} title="RUT sin ficha o con ficha sin configurar (sin cuentas ni glosa). Haz clic en el RUT para configurarlo.">
                    <input type="checkbox" checked={rcvSoloNuevos} onChange={e => setRcvSoloNuevos(e.target.checked)} />
                    Solo RUT nuevos ({nuevos.size})
                  </label>
                ) : null;
              })()}
              <label className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5 self-center bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 cursor-pointer" title="Muestra en la grilla todos los meses del año del período elegido. Contabilizar y las demás acciones del mes siguen siendo del mes elegido.">
                <input type="checkbox" checked={rcvVerAnio} onChange={e => setRcvVerAnio(e.target.checked)} />
                Ver año {selectedRcvPeriod.slice(0, 4)} completo
              </label>
              <label className="text-[11px] font-bold text-slate-600 flex-1 min-w-[14rem]">Buscar
                <input type="search" value={rcvBuscar} onChange={e => setRcvBuscar(e.target.value)} placeholder="RUT, razón social, folio o monto"
                  className="block w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-normal" />
              </label>
              <label className="text-[11px] font-bold text-slate-600">Tipo de documento
                <select value={rcvFiltroTipoDoc} onChange={e => setRcvFiltroTipoDoc(e.target.value)} className="block bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-normal">
                  <option value="TODOS">Todos</option>
                  {[...new Set(rcvDocuments.filter(enVistaRcv).map(d => String(d.tipoDoc)))].sort().map(t => <option key={t} value={t}>{formatChileanDteType(t)}</option>)}
                </select>
              </label>
              <label className="text-[11px] font-bold text-slate-600">Estado
                <select value={rcvFiltroEstado} onChange={e => setRcvFiltroEstado(e.target.value as any)} className="block bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-normal">
                  <option value="TODOS">Todos</option>
                  <option value="PENDIENTE">Pendientes</option>
                  <option value="CONTABILIZADO">Contabilizados</option>
                </select>
              </label>
              <label className="text-[11px] font-bold text-slate-600">XML
                <select value={rcvFiltroXml} onChange={e => setRcvFiltroXml(e.target.value as any)} className="block bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-normal">
                  <option value="TODOS">Todos</option>
                  <option value="CON">Con XML (se puede ver)</option>
                  <option value="SIN">Sin XML</option>
                </select>
              </label>
              {(rcvBuscar || rcvFiltroEstado !== 'TODOS' || rcvFiltroTipoDoc !== 'TODOS' || rcvFiltroXml !== 'TODOS') && (
                <button type="button" onClick={() => { setRcvBuscar(''); setRcvFiltroEstado('TODOS'); setRcvFiltroTipoDoc('TODOS'); setRcvFiltroXml('TODOS'); }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50">Limpiar filtros</button>
              )}
            </div>
            <div className="border border-slate-200 rounded-lg overflow-auto max-h-[550px] relative shadow-2xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 uppercase font-semibold border-b border-slate-200 sticky top-0 z-10 shadow-2xs">
                  <tr>
                    <th className="p-3 w-10 text-center">
                      <input
                        type="checkbox"
                        onChange={(e) => {
                          const displayedDocs = rcvDocuments
                            .filter(enVistaRcv)
                            .filter(d => rcvFilterType === 'Todos' || d.tipoRegistro === rcvFilterType || (rcvFilterType === 'Venta' && (['110', '111', '112', '101', '104', '106', '914'].includes(String(d.tipoDoc)) || String(d.nombreTipoDoc || '').toLowerCase().includes('export') || String(d.nombreTipoDoc || '').toLowerCase().includes('din')))).filter(pasaFiltrosRcv);
                          if (e.target.checked) {
                            setSelectedRcvIds(displayedDocs.map(d => d.id));
                          } else {
                            setSelectedRcvIds([]);
                          }
                        }}
                        checked={
                          (() => {
                            const displayedDocs = rcvDocuments
                              .filter(enVistaRcv)
                              .filter(d => rcvFilterType === 'Todos' || d.tipoRegistro === rcvFilterType || (rcvFilterType === 'Venta' && (['110', '111', '112', '101', '104', '106', '914'].includes(String(d.tipoDoc)) || String(d.nombreTipoDoc || '').toLowerCase().includes('export') || String(d.nombreTipoDoc || '').toLowerCase().includes('din')))).filter(pasaFiltrosRcv);
                            return displayedDocs.length > 0 && selectedRcvIds.length === displayedDocs.length;
                          })()
                        }
                        className="rounded text-indigo-600 focus:ring-indigo-500"
                      />
                    </th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3 cursor-pointer select-none hover:text-indigo-700" onClick={() => ordenarPor(rcvOrden.campo === 'periodo' ? 'fecha' : 'periodo')} title="Ordenar por mes del RCV o por fecha de emisión">{rcvVerAnio ? 'Mes / ' : ''}Fch. Emisión{flechaOrden('periodo') || flechaOrden('fecha')}</th>
                    <th className="p-3 cursor-pointer select-none hover:text-indigo-700" onClick={() => ordenarPor('rut')}>{rcvFilterType === 'Venta' ? 'RUT Cliente' : rcvFilterType === 'Compra' ? 'RUT Proveedor' : 'RUT Contraparte'}{flechaOrden('rut')}</th>
                    <th className="p-3 cursor-pointer select-none hover:text-indigo-700" onClick={() => ordenarPor('nombre')}>{rcvFilterType === 'Venta' ? 'Razón Social Cliente' : rcvFilterType === 'Compra' ? 'Razón Social Proveedor' : 'Razón Social'}{flechaOrden('nombre')}</th>
                    <th className="p-3 cursor-pointer select-none hover:text-indigo-700" onClick={() => ordenarPor('folio')}>Tipo Doc / Folio{flechaOrden('folio')}</th>
                    <th className="p-3 text-right cursor-pointer select-none hover:text-indigo-700" onClick={() => ordenarPor('neto')}>{rcvFilterType === 'Honorarios' ? 'Bruto' : 'Neto'}{flechaOrden('neto')}</th>
                    <th className="p-3 text-right text-sky-800">{rcvFilterType === 'Honorarios' ? '-' : 'Exento'}</th>
                    <th className="p-3 text-right cursor-pointer select-none hover:text-indigo-700" onClick={() => ordenarPor('iva')}>{rcvFilterType === 'Honorarios' ? 'Retención' : 'IVA Crédito'}{flechaOrden('iva')}</th>
                    <th className="p-3 text-right text-amber-800">{rcvFilterType === 'Honorarios' ? '-' : 'IVA Sin Crédito'}</th>
                    <th className="p-3 text-right cursor-pointer select-none hover:text-indigo-700" onClick={() => ordenarPor('total')}>{rcvFilterType === 'Honorarios' ? 'Líquido / Pagado' : 'Total'}{flechaOrden('total')}</th>
                    <th className="p-3 text-center">Estado Contable</th>
                    <th className="p-3 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rcvDocuments
                    .filter(enVistaRcv)
                    .filter(d => rcvFilterType === 'Todos' || d.tipoRegistro === rcvFilterType || (rcvFilterType === 'Venta' && (['110', '111', '112', '101', '104', '106', '914'].includes(String(d.tipoDoc)) || String(d.nombreTipoDoc || '').toLowerCase().includes('export') || String(d.nombreTipoDoc || '').toLowerCase().includes('din'))))
                    .filter(pasaFiltrosRcv)
                    .sort(ordenarRcv)
                    .map((docItem) => {
                    const isSelected = selectedRcvIds.includes(docItem.id);
                    const isNotaCredito = docItem.tipoDoc === '61' || String(docItem.tipoDoc).includes('61');
                    const isBHE = docItem.tipoRegistro === 'Honorarios' || docItem.tipoDoc === 'BHE';
                    const displayNeto = isBHE ? (docItem.montoBruto || docItem.montoNeto || 0) : (docItem.montoNeto || 0);
                    const displayIva = isBHE ? (docItem.montoRetencion !== undefined ? docItem.montoRetencion : (docItem.montoIva || 0)) : (docItem.montoIva || 0);
                    // Solo el IVA sin derecho informado (no se deduce del total: la diferencia puede ser otro impuesto)
                    const displayIvaNoRec = Number(docItem.montoIvaNoRecuperable) || 0;
                    const displayTotal = isBHE ? (docItem.montoLiquido !== undefined ? docItem.montoLiquido : (docItem.montoTotal || 0)) : (docItem.montoTotal || 0);

                    // Resolución de contraparte correcta para no mostrar a la propia empresa emisora como cliente
                    const isVenta = docItem.tipoRegistro === 'Venta';
                    const isBoleta = docItem.tipoDoc === '39' || docItem.tipoDoc === '41' || String(docItem.folio).includes('RESUMEN') || docItem.isBoletaResumen || String(docItem.nombreTipoDoc || '').toLowerCase().includes('boleta');
                    const cleanCompRut = (company.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
                    const cleanReceptorRut = (docItem.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase();
                    const cleanEmisorRut = (docItem.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase();

                    let displayRut = '';
                    let displayRazon = '';

                    if (isVenta) {
                      if (isBoleta) {
                        displayRut = docItem.rutReceptor && docItem.rutReceptor !== docItem.rutEmisor ? docItem.rutReceptor : '66.666.666-6';
                        displayRazon = docItem.razonSocialReceptor && docItem.razonSocialReceptor !== docItem.razonSocialEmisor
                          ? docItem.razonSocialReceptor
                          : (String(docItem.folio).includes('RESUMEN') ? `Clientes Varios (${String(docItem.folio).replace(/[^0-9]/g, '') || ''} Boletas)` : 'Clientes Varios (Boletas de Venta)');
                      } else {
                        // Factura de Venta: el cliente es el receptor
                        if (cleanReceptorRut && cleanReceptorRut !== cleanCompRut) {
                          displayRut = docItem.rutReceptor!;
                          displayRazon = docItem.razonSocialReceptor || 'CLIENTE FACTURA';
                        } else if (cleanEmisorRut && cleanEmisorRut !== cleanCompRut) {
                          displayRut = docItem.rutEmisor;
                          displayRazon = docItem.razonSocialEmisor;
                        } else {
                          displayRut = docItem.rutReceptor || '76.000.000-0';
                          displayRazon = (docItem.razonSocialReceptor && docItem.razonSocialReceptor.toUpperCase() !== (company.name || '').toUpperCase())
                            ? docItem.razonSocialReceptor
                            : 'CLIENTE FACTURA';
                        }
                      }
                    } else {
                      // Compras y Honorarios: la contraparte es el emisor (proveedor o prestador)
                      displayRut = docItem.rutEmisor || '11.111.111-1';
                      displayRazon = docItem.razonSocialEmisor || (docItem.tipoRegistro === 'Honorarios' ? 'PRESTADOR HONORARIOS' : 'PROVEEDOR DTE');
                    }

                    return (
                      <tr key={docItem.id} className={`hover:bg-slate-50 ${isNotaCredito ? 'bg-rose-50/30' : displayIvaNoRec > 0 ? 'bg-amber-50/20' : ''}`}>
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedRcvIds([...selectedRcvIds, docItem.id]);
                              } else {
                                setSelectedRcvIds(selectedRcvIds.filter(id => id !== docItem.id));
                              }
                            }}
                            className="rounded text-indigo-600 focus:ring-indigo-500"
                          />
                        </td>
                        <td className="p-3 font-medium">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            docItem.tipoRegistro === 'Compra' ? 'bg-blue-100 text-blue-800' :
                            docItem.tipoRegistro === 'Venta' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {docItem.tipoRegistro}
                          </span>
                        </td>
                        <td className="p-3 font-mono">{rcvVerAnio && <span className="block text-[10px] font-bold text-indigo-700">{nombreMesCorto(docItem.period)}</span>}{docItem.fechaEmision}</td>
                        <td className="p-3 font-mono font-medium text-slate-800">
                          <button type="button" onClick={() => abrirAuxDesdeRcv(displayRut, displayRazon, docItem.tipoRegistro)} className="text-left hover:text-indigo-700 hover:underline" title="Ver o configurar la ficha de este RUT en el Maestro">{displayRut}</button>
                          {esRutNuevo(displayRut) && <span className="ml-1 text-[9px] font-bold px-1 py-0.5 rounded bg-amber-100 text-amber-800 align-middle" title={auxDeRut(displayRut) ? 'Ficha creada al cargar el RCV y aún sin configurar (sin cuentas ni glosa)' : 'Sin ficha en el Maestro de RUT'}>Nuevo</span>}
                        </td>
                        <td className="p-3 font-medium text-slate-900" title={displayRazon}>{displayRazon}</td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800 text-[11px]">{formatChileanDteType(docItem.tipoDoc)}</div>
                          <div className="text-slate-500 font-mono text-[10px] flex items-center gap-1.5">Folio #{docItem.folio}
                            {tieneXmlFila(docItem) && (
                              <button type="button" onClick={() => verXmlDocumentoRcv(docItem, rutEmisorDeFila(docItem))}
                                title="Ver el documento (XML descargado del SII) en versión impresa"
                                className="px-1.5 py-[1px] rounded border border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 font-sans font-semibold text-[10px]">Ver</button>
                            )}
                            {boletaPdfDe(docItem) && (
                              <button type="button" onClick={() => verBoletaPdf(docItem)} title="Ver el PDF de la boleta de honorarios"
                                className="px-1.5 py-[1px] rounded border border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 font-sans font-semibold text-[10px]">Ver</button>
                            )}
                          </div>
                          {boletaPdfDe(docItem)?.g && <div className="text-[10px] text-slate-600 max-w-[220px] truncate" title={boletaPdfDe(docItem)!.g}>{boletaPdfDe(docItem)!.g}</div>}
                          {esExportacion(docItem.tipoDoc) && Number((docItem as any).montoMonedaExtranjera) > 0 && (() => {
                            let fx: ReturnType<typeof conversionExportacion> | null = null;
                            try { fx = conversionExportacion(docItem as any); } catch { fx = null; }
                            const d: any = docItem;
                            const usd = Number(d.montoMonedaExtranjera).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                            return (
                              <div className="text-sky-900 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded text-[10px] font-mono mt-0.5 inline-block" title="Se contabiliza con el tipo de cambio del documento (XML), el mismo con que el SII registró los pesos en el RCV.">
                                {d.monedaExportacion} {usd} · {fx ? `T/C ${fx.origen === 'RCV' ? 'del RCV' : 'del documento'} ${fx.tipoCambio.toLocaleString('es-CL')} = $${fx.pesos.toLocaleString('es-CL')}` : 'sin pesos en el documento'}
                              </div>
                            );
                          })()}
                          {docItem.refFolioOrig && (
                            <div className="text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded text-[10px] font-mono mt-0.5 inline-block font-semibold">
                              ↪ Modifica Factura #{docItem.refFolioOrig}
                            </div>
                          )}
                          {(docItem.montoCeec || (docItem.tipoRegistro === 'Venta' && docItem.montoTotal > 0 && docItem.montoTotal < (docItem.montoNeto + docItem.montoIva + (docItem.montoExento || 0)))) ? (
                            <div className="text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded text-[9px] font-medium mt-0.5 inline-block ml-1">
                               CEEC Constructora
                            </div>
                          ) : null}
                        </td>
                        <td className={`p-3 text-right font-mono ${isNotaCredito ? 'text-rose-700' : 'text-slate-900'}`}>
                          ${displayNeto.toLocaleString('es-CL')}
                        </td>
                        <td className="p-3 text-right font-mono">
                          {!isBHE && Number(docItem.montoExento) > 0 ? (
                            <span className={`font-semibold px-1.5 py-0.5 rounded text-[11px] bg-sky-50 border border-sky-200 ${isNotaCredito ? 'text-rose-700' : 'text-sky-900'}`}>
                              ${Number(docItem.montoExento).toLocaleString('es-CL')}
                            </span>
                          ) : (
                            <span className="text-slate-300 font-normal">$0</span>
                          )}
                        </td>
                        <td className={`p-3 text-right font-mono ${isNotaCredito ? 'text-rose-700' : 'text-slate-900'}`}>
                          ${displayIva.toLocaleString('es-CL')}
                          {docItem.tipoRegistro === 'Compra' && displayIva === 0 && displayIvaNoRec > 0 && (
                            <div className="text-[9px] text-slate-400 font-normal">Sin créd.</div>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono">
                          {displayIvaNoRec > 0 ? (
                            <div className="inline-block text-right">
                              <span className="font-bold text-amber-900 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded text-[11px]">
                                ${displayIvaNoRec.toLocaleString('es-CL')}
                              </span>
                              <div className="text-[9px] text-amber-700 font-medium mt-0.5">
                                {docItem.codigoIvaNoRec ? `Cód. ${docItem.codigoIvaNoRec}` : 'Sin Derecho'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-300 font-normal">$0</span>
                          )}
                        </td>
                        <td className={`p-3 text-right font-mono font-bold ${isNotaCredito ? 'text-rose-700' : 'text-slate-900'}`}>
                          ${displayTotal.toLocaleString('es-CL')}
                          {docItem.montoCeec && docItem.montoCeec > 0 ? (
                            <div className="text-[10px] text-amber-700 font-normal">
                              - CEEC: ${docItem.montoCeec.toLocaleString('es-CL')}
                            </div>
                          ) : null}
                          {docItem.tipoRegistro === 'Compra' && (docItem.otrosImpuestos?.length ? (
                            <div className="mt-0.5 space-y-0.5">
                              {docItem.otrosImpuestos.map((imp, k) => (
                                <div key={k} title={imp.nombre} className={`text-[10px] font-normal ${imp.sinDerecho ? 'text-amber-700' : 'text-indigo-700'}`}>
                                  {imp.sinDerecho ? 'Sin derecho' : `Imp. ${imp.codigo}`}{imp.tasa ? ` (${imp.tasa}%)` : ''}: ${Number(imp.valor).toLocaleString('es-CL')}
                                </div>
                              ))}
                            </div>
                          ) : Number(docItem.montoOtrosImpuestos) > 0 ? (
                            <div className="text-[10px] text-slate-500 font-normal" title="Monto sin detalle por código: vuelve a sincronizar con el SII o carga el CSV del Registro de Compras para ver el detalle.">
                              Otros imp.: ${Number(docItem.montoOtrosImpuestos).toLocaleString('es-CL')} (sin detalle)
                            </div>
                          ) : null)}
                        </td>
                        <td className="p-3 text-center">
                          {docItem.estadoContabilizado ? (
                            <span className="bg-emerald-100 text-emerald-800 px-2 py-1 rounded text-[10px] font-bold">
                              Contabilizado
                            </span>
                          ) : (
                            <span className="bg-amber-100 text-amber-800 px-2 py-1 rounded text-[10px] font-medium">
                              Pendiente
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => setEditingRcvDoc(docItem)}
                              className="text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded transition-colors text-[11px]"
                              title="Editar cliente/proveedor o montos del documento"
                            >
                              Editar
                            </button>
                            {!docItem.estadoContabilizado ? (
                              <button
                                onClick={() => handleContabilizarSingle(docItem.id)}
                                className="text-indigo-600 hover:text-indigo-900 font-bold bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded transition-colors text-[11px]"
                              >
                                Contabilizar
                              </button>
                            ) : (
                              (() => {
                                const vLink = findVoucherForRcv(docItem);
                                return vLink ? (
                                  <button
                                    onClick={() => handleOpenVoucherModal(vLink)}
                                    className="text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded text-[10px] font-semibold transition-colors"
                                    title="Ver el comprobante contable de esta factura"
                                  >
                                    Comp. N° {vLink.voucherNumber}
                                  </button>
                                ) : (
                                  <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded text-[10px] font-semibold" title="El documento figura contabilizado pero no se encontró su comprobante">Sin comprobante</span>
                                );
                              })()
                            )}
                            <button
                              onClick={() => handleDeleteSingleRcvDoc(docItem.id, docItem.tipoRegistro, docItem.folio)}
                              className="text-rose-600 hover:text-rose-800 hover:bg-rose-50 p-1 rounded transition-colors text-xs"
                              title="Eliminar documento de la base de datos"
                            >
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {rcvDocuments.filter(enVistaRcv).length === 0 && (
                    <tr>
                      <td colSpan={12} className="p-8 text-center">
                        <div className="flex flex-col items-center justify-center gap-3">
                          <p className="text-slate-500 italic text-sm">
                            No hay documentos registrados para el período <strong>{selectedRcvPeriod}</strong>.
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-3">
                            <span className="text-slate-500 text-xs">
                              Utilice el botón <strong>Sincronizar con SII</strong> o cargue los archivos mediante <strong>Cargar archivos (Excel/CSV)</strong>.
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Modal para Editar Documento RCV */}
              {preguntaCuenta && (
                <div className="fixed inset-0 z-[90] bg-slate-900/40 flex items-center justify-center p-3" onClick={() => setPreguntaCuenta(null)}>
                  <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-4 space-y-3 text-left" onClick={e => e.stopPropagation()}>
                    <div className="font-bold text-slate-800">¿Qué cuenta uso para "{preguntaCuenta.p.etiqueta}"?</div>
                    <div className="text-xs text-slate-600">{preguntaCuenta.p.explicacion}</div>
                    <div className="text-xs text-slate-600">Elige la cuenta del plan. La voy a recordar para los próximos documentos (queda en Parámetros RCV, donde puedes cambiarla).</div>
                    <select value={respuestaCuentaId} onChange={e => setRespuestaCuentaId(e.target.value)} className="border border-slate-300 p-2 w-full rounded-lg text-xs bg-white">
                      <option value="">Seleccione una cuenta...</option>
                      {accounts
                        .filter(a => verTodasCuentas || getNaturaleza(a as any) === preguntaCuenta.p.naturaleza)
                        .map(a => <option key={a.id} value={a.id}>[{a.code}] {a.name}</option>)}
                    </select>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <input type="checkbox" checked={verTodasCuentas} onChange={e => setVerTodasCuentas(e.target.checked)} />
                      Ver todas las cuentas (no solo las de {preguntaCuenta.p.naturaleza.toLowerCase()})
                    </label>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setPreguntaCuenta(null)} className="text-xs font-semibold px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700">Ahora no</button>
                      <button disabled={!respuestaCuentaId} onClick={responderPreguntaCuenta} className="bg-indigo-600 disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-2 rounded-lg">
                        {preguntaCuenta.reintentarDocId ? 'Usar esta cuenta y contabilizar' : 'Usar esta cuenta'}
                      </button>
                    </div>
                    {!preguntaCuenta.reintentarDocId && <div className="text-[11px] text-slate-500">Después vuelve a presionar Guardar o Contabilizar en los documentos que quedaron pendientes.</div>}
                  </div>
                </div>
              )}
          {editingRcvDoc && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col">
                <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50">
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      Editar Documento de {editingRcvDoc.tipoRegistro} (Folio #{editingRcvDoc.folio})
                    </h3>
                    <p className="text-xs text-slate-500 font-mono">
                      {editingRcvDoc.tipoRegistro === 'Venta' ? 'Configuración de datos y Cliente DTE' : 'Configuración de datos y Proveedor DTE'}
                    </p>
                  </div>
                  <button onClick={() => setEditingRcvDoc(null)} className="text-slate-400 hover:text-slate-600">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                {editingRcvDoc.estadoContabilizado && (() => {
                  const vBan = findVoucherForRcv(editingRcvDoc);
                  return (
                    <div className="mx-5 mt-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-950 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold">Este documento ya está contabilizado{vBan ? ` en el Comprobante N° ${vBan.voucherNumber}` : ''}.</p>
                        <p className="mt-0.5 text-amber-800">Si guardas cambios en los montos, el comprobante se actualizará automáticamente para mantener la factura y la contabilidad iguales.</p>
                      </div>
                      {vBan && (
                        <button
                          type="button"
                          onClick={() => handleOpenVoucherModal(vBan)}
                          className="shrink-0 bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-semibold px-2.5 py-1.5 rounded-lg"
                        >
                          Ver comprobante
                        </button>
                      )}
                    </div>
                  );
                })()}
                {(() => {
                  const isVenta = editingRcvDoc.tipoRegistro === 'Venta';
                  const cleanCompRut = (company.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
                  const cleanReceptorRut = (editingRcvDoc.rutReceptor || '').replace(/[^0-9kK]/g, '').toUpperCase();
                  const cleanEmisorRut = (editingRcvDoc.rutEmisor || '').replace(/[^0-9kK]/g, '').toUpperCase();

                  let initialRut = '';
                  let initialRazon = '';

                  if (isVenta) {
                    if (cleanReceptorRut && cleanReceptorRut !== cleanCompRut) {
                      initialRut = editingRcvDoc.rutReceptor || '';
                      initialRazon = editingRcvDoc.razonSocialReceptor || '';
                    } else if (cleanEmisorRut && cleanEmisorRut !== cleanCompRut) {
                      initialRut = editingRcvDoc.rutEmisor || '';
                      initialRazon = editingRcvDoc.razonSocialEmisor || '';
                    } else {
                      initialRut = editingRcvDoc.rutReceptor || '76.000.000-0';
                      initialRazon = editingRcvDoc.razonSocialReceptor && editingRcvDoc.razonSocialReceptor.toUpperCase() !== (company.name || '').toUpperCase()
                        ? editingRcvDoc.razonSocialReceptor
                        : 'CLIENTE FACTURA';
                    }
                  } else {
                    initialRut = editingRcvDoc.rutEmisor || '';
                    initialRazon = editingRcvDoc.razonSocialEmisor || '';
                  }

                  return (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        try {
                          const form = e.target as HTMLFormElement;
                          const neto = parseFloat((form.elements.namedItem('neto') as HTMLInputElement).value) || 0;
                          const iva = parseFloat((form.elements.namedItem('iva') as HTMLInputElement).value) || 0;
                          const exento = parseFloat((form.elements.namedItem('exento') as HTMLInputElement).value) || 0;
                          const total = parseFloat((form.elements.namedItem('total') as HTMLInputElement).value) || (neto + iva + exento);
                          const fecha = (form.elements.namedItem('fecha') as HTMLInputElement).value;
                          const rut = (form.elements.namedItem('rut') as HTMLInputElement).value.trim();
                          const razon = (form.elements.namedItem('razon') as HTMLInputElement).value.trim();
                          const tipoDoc = (form.elements.namedItem('tipoDoc') as HTMLInputElement).value;
                          const ivaNoRec = parseFloat((form.elements.namedItem('ivaNoRec') as HTMLInputElement)?.value) || 0;
                          const codIvaNoRec = (form.elements.namedItem('codIvaNoRec') as HTMLSelectElement)?.value?.trim() || '';

                          // Coherencia: lo que queda sin derecho a crédito se descuenta del IVA crédito
                          const ivaFinal = isVenta ? iva : ivaCreditoCoherente({ tipoRegistro: 'Compra', montoNeto: neto, montoIva: iva, montoExento: exento, montoTotal: total, montoIvaNoRecuperable: ivaNoRec });

                          const updatePayload: any = {
                            montoNeto: neto,
                            montoIva: ivaFinal,
                            montoIvaNoRecuperable: ivaNoRec > 0 ? ivaNoRec : 0,
                            codigoIvaNoRec: ivaNoRec > 0 && codIvaNoRec ? codIvaNoRec : null,
                            montoExento: exento,
                            montoTotal: total,
                            fechaEmision: fecha,
                            tipoDoc: tipoDoc
                          };

                          const refFolioVal = (form.elements.namedItem('refFolioOrig') as HTMLInputElement)?.value?.trim();
                          const refTipoVal = (form.elements.namedItem('refTipoDocOrig') as HTMLInputElement)?.value?.trim();
                          const ceecVal = parseFloat((form.elements.namedItem('montoCeec') as HTMLInputElement)?.value) || 0;

                          if (refFolioVal !== undefined) {
                            updatePayload.refFolioOrig = refFolioVal || null;
                          }
                          if (refTipoVal !== undefined) {
                            updatePayload.refTipoDocOrig = refTipoVal || null;
                          }
                          if (ceecVal > 0) {
                            updatePayload.montoCeec = ceecVal;
                            updatePayload.isConstructoraCeec = true;
                          } else {
                            updatePayload.montoCeec = 0;
                            updatePayload.isConstructoraCeec = false;
                          }

                          if (isVenta) {
                            updatePayload.rutReceptor = rut;
                            updatePayload.razonSocialReceptor = razon;
                            updatePayload.rutEmisor = company.rut;
                            updatePayload.razonSocialEmisor = company.name;
                          } else {
                            updatePayload.rutEmisor = rut;
                            updatePayload.razonSocialEmisor = razon;
                            updatePayload.rutReceptor = company.rut;
                            updatePayload.razonSocialReceptor = company.name;
                          }

                          // Si ya está contabilizado: validar y preparar la actualización del comprobante
                          let voucherSync: { ref: any; data: any; num: number } | null = null;
                          if (editingRcvDoc.estadoContabilizado) {
                            if (isReadOnly) {
                              alert('Modo Solo Lectura: no puedes modificar documentos contabilizados.');
                              return;
                            }
                            const periodCheck = checkIsPeriodClosed(editingRcvDoc.period || (editingRcvDoc.fechaEmision || '').substring(0, 7));
                            if (periodCheck.isClosed) {
                              alert(`Acción Bloqueada:\n\n${periodCheck.errorMsg}\n\nEl documento está contabilizado en un período cerrado. Ábrelo primero en 'Configuraciones > Períodos Contables'.`);
                              return;
                            }
                            const vOld = findVoucherForRcv(editingRcvDoc);
                            if (vOld) {
                              let rebuilt: ReturnType<typeof buildVoucherForRcvDocument>;
                              try {
                                rebuilt = buildVoucherForRcvDocument({ ...editingRcvDoc, ...updatePayload } as RCVDocument, vOld.voucherNumber);
                              } catch (errArmado: any) {
                                if (errArmado instanceof PreguntaCuenta) {
                                  setRespuestaCuentaId(''); setVerTodasCuentas(false); setPreguntaCuenta({ p: errArmado });
                                  return;
                                }
                                alert(errArmado?.message || String(errArmado));
                                return;
                              }
                              // No tocar comprobantes que ya tienen partidas calzadas si cambia su estructura
                              const matchSnap = await getDocs(collection(companyRef, 'accountMatches'));
                              const used: { lineIndex: number; accountId: string; debit: number; credit: number }[] = [];
                              matchSnap.forEach(m => {
                                const md: any = m.data();
                                if (md.status === 'DESCALZADO') return;
                                (md.matchedLines || []).forEach((ml: any) => {
                                  if (ml.voucherId === vOld.id) used.push(ml);
                                });
                              });
                              const broken = used.some(ml => {
                                const nl: any = rebuilt.lines[ml.lineIndex];
                                return !nl || nl.accountId !== ml.accountId || Math.abs((Number(nl.debit) || 0) - (Number(ml.debit) || 0)) > 0.5 || Math.abs((Number(nl.credit) || 0) - (Number(ml.credit) || 0)) > 0.5;
                              });
                              if (broken) {
                                alert(`No se puede modificar: el Comprobante N° ${vOld.voucherNumber} tiene partidas compensadas o conciliadas con estos montos.\n\nDescalza primero esas partidas (Análisis de Cuentas) y vuelve a guardar el cambio.`);
                                return;
                              }
                              if (!window.confirm(`Este documento está contabilizado en el Comprobante N° ${vOld.voucherNumber}.\n\nAl guardar, el comprobante se reemplazará con los nuevos montos. ¿Continuar?`)) {
                                return;
                              }
                              const keepStatus = vOld.status === 'Anulado' ? 'Anulado' : rebuilt.status;
                              voucherSync = {
                                ref: doc(companyRef, 'vouchers', vOld.id),
                                num: vOld.voucherNumber,
                                data: {
                                  lines: rebuilt.lines,
                                  totalDebit: rebuilt.totalDebit,
                                  totalCredit: rebuilt.totalCredit,
                                  status: keepStatus,
                                  isDescuadrado: rebuilt.isDescuadrado,
                                  descuadreDifference: rebuilt.descuadreDifference,
                                  gloss: rebuilt.gloss,
                                  date: rebuilt.date,
                                  lastModifiedBy: auth.currentUser?.uid || 'edicion-rcv',
                                  lastModifiedAt: new Date().toISOString()
                                }
                              };
                            }
                          }

                          await updateDoc(doc(companyRef, 'rcvDocuments', editingRcvDoc.id), updatePayload);

                          if (voucherSync) {
                            await updateDoc(voucherSync.ref, voucherSync.data);
                            logAuditEvent({
                              userId: auth.currentUser?.uid || 'anon',
                              userEmail: auth.currentUser?.email || '',
                              studyId,
                              companyId: company.id,
                              action: 'MODIFICAR',
                              module: 'COMPROBANTES',
                              details: `Comprobante N° ${voucherSync.num} actualizado por edición del Doc RCV ${updatePayload.tipoDoc} Folio #${editingRcvDoc.folio} en ${company.name}`,
                              metadata: { voucherNumber: voucherSync.num, rcvDocId: editingRcvDoc.id, folio: editingRcvDoc.folio }
                            });
                          }

                          // Auto-registrar en Maestro de Auxiliares si no existe
                          const cleanRut = rut.replace(/[^0-9kK]/g, '').toUpperCase();
                          const isGeneric = ['666666666', '111111111', '555555555'].includes(cleanRut);
                          if (cleanRut && cleanRut.length >= 7 && cleanRut !== cleanCompRut && !isGeneric) {
                            const auxMatch = auxiliaries.find(a => (a.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() === cleanRut);
                            if (!auxMatch) {
                              // Maestro de RUT: una sola ficha por RUT
                              await asegurarEnMaestro({ studyId, companyId: company.id }, { rut, name: razon, role: isVenta ? 'Deudor' : 'Acreedor', estado: 'Activo' });
                            }
                          }

                          setEditingRcvDoc(null);
                          await fetchData();
                          alert(voucherSync ? `Documento actualizado. El Comprobante N° ${voucherSync.num} se actualizó con los nuevos montos.` : 'Documento actualizado y datos sincronizados correctamente.');
                        } catch (err: any) {
                          alert('Error actualizando documento: ' + err.message);
                        }
                      }}
                      className="p-5 space-y-4 text-xs"
                      data-rcv-edit-form="true"
                    >
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Tipo DTE (ej: 33, 34, 39, 61)</label>
                          <input name="tipoDoc" defaultValue={editingRcvDoc.tipoDoc} className="border border-slate-300 p-2 w-full rounded-lg" required />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Fecha Emisión</label>
                          <input name="fecha" type="date" defaultValue={editingRcvDoc.fechaEmision} className="border border-slate-300 p-2 w-full rounded-lg" required />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-indigo-50/50 p-3 rounded-lg border border-indigo-100">
                        <div>
                          <label className="block font-semibold text-indigo-950 mb-1">
                            {isVenta ? 'RUT Cliente (Receptor)' : 'RUT Proveedor (Emisor)'}
                          </label>
                          <input
                            name="rut"
                            defaultValue={initialRut}
                            placeholder="12.345.678-9"
                            className="border border-slate-300 p-2 w-full rounded-lg font-mono bg-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-indigo-950 mb-1">
                            {isVenta ? 'Razón Social / Nombre Cliente' : 'Razón Social Proveedor'}
                          </label>
                          <input
                            name="razon"
                            defaultValue={initialRazon}
                            placeholder="Nombre o Razón Social"
                            className="border border-slate-300 p-2 w-full rounded-lg bg-white"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Monto Neto ($)</label>
                          <input
                            id="modal_neto"
                            name="neto"
                            type="number"
                            defaultValue={editingRcvDoc.montoNeto}
                            onChange={(e) => {
                              const n = parseFloat(e.target.value) || 0;
                              const ivaInput = document.getElementById('modal_iva') as HTMLInputElement;
                              const totalInput = document.getElementById('modal_total') as HTMLInputElement;
                              if (ivaInput && totalInput) {
                                const calculatedIva = Math.round(n * 0.19);
                                ivaInput.value = String(calculatedIva);
                                totalInput.value = String(n + calculatedIva);
                              }
                            }}
                            className="border border-slate-300 p-2 w-full rounded-lg bg-white"
                            required
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">IVA Crédito/Débito ($)</label>
                          <input id="modal_iva" name="iva" type="number" defaultValue={editingRcvDoc.montoIva} className="border border-slate-300 p-2 w-full rounded-lg bg-white" required />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Monto Exento ($)</label>
                          <input name="exento" type="number" defaultValue={editingRcvDoc.montoExento || 0} className="border border-slate-300 p-2 w-full rounded-lg bg-white" />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Monto Total ($)</label>
                          <input id="modal_total" name="total" type="number" defaultValue={editingRcvDoc.montoTotal} className="border border-slate-300 p-2 w-full rounded-lg bg-white font-bold" required />
                        </div>
                      </div>

                      {/* IVA Sin Derecho a Crédito Fiscal (Compras Art. 23 DL 825) */}
                      {editingRcvDoc.tipoRegistro === 'Compra' && (
                        <div className="bg-amber-50/80 p-3.5 rounded-xl border border-amber-300 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                              <span>IVA Sin Derecho a Crédito Fiscal (No Recuperable)</span>
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const ivaInput = document.getElementById('modal_iva') as HTMLInputElement;
                                  const ivaNoRecInput = document.getElementById('modal_iva_no_rec') as HTMLInputElement;
                                  if (ivaInput && ivaNoRecInput) {
                                    const val = parseFloat(ivaInput.value) || 0;
                                    if (val > 0) {
                                      ivaNoRecInput.value = String(val);
                                      ivaInput.value = '0';
                                    }
                                  }
                                }}
                                className="text-[10px] bg-amber-200 hover:bg-amber-300 text-amber-900 font-bold px-2 py-1 rounded transition-colors"
                                title="Mover todo el IVA a IVA Sin Derecho (No Recuperable)"
                              >
                                Pasar todo a Sin Crédito
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const ivaInput = document.getElementById('modal_iva') as HTMLInputElement;
                                  const ivaNoRecInput = document.getElementById('modal_iva_no_rec') as HTMLInputElement;
                                  if (ivaInput && ivaNoRecInput) {
                                    const val = parseFloat(ivaNoRecInput.value) || 0;
                                    if (val > 0) {
                                      ivaInput.value = String(val);
                                      ivaNoRecInput.value = '0';
                                    }
                                  }
                                }}
                                className="text-[10px] bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold px-2 py-1 rounded transition-colors"
                                title="Restablecer como IVA Crédito Fiscal"
                              >
                                Restablecer a IVA Crédito
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-amber-900 mb-1">
                                Monto IVA Sin Derecho ($)
                              </label>
                              <input
                                id="modal_iva_no_rec"
                                name="ivaNoRec"
                                type="number"
                                defaultValue={
                                  Number(editingRcvDoc.montoIvaNoRecuperable) || 
                                  ((editingRcvDoc.montoTotal || 0) > ((editingRcvDoc.montoNeto || 0) + (editingRcvDoc.montoIva || 0) + (editingRcvDoc.montoExento || 0))
                                    ? ((editingRcvDoc.montoTotal || 0) - ((editingRcvDoc.montoNeto || 0) + (editingRcvDoc.montoIva || 0) + (editingRcvDoc.montoExento || 0)))
                                    : 0)
                                }
                                placeholder="0"
                                className="border border-amber-300 p-2 w-full rounded-lg bg-white font-mono text-amber-900 font-bold"
                              />
                              <p className="text-[10px] text-amber-700 mt-0.5">Se imputará al costo/gasto contable según Art. 31 LIR</p>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-amber-900 mb-1">
                                Causa / Código Oficial SII
                              </label>
                              <select
                                name="codIvaNoRec"
                                defaultValue={editingRcvDoc.codigoIvaNoRec || '1'}
                                className="border border-amber-300 p-2 w-full rounded-lg bg-white text-xs text-amber-950 font-medium"
                              >
                                <option value="1">1 - No corresponde al giro o actividad gravada</option>
                                <option value="2">2 - Facturas fuera de plazo legal (Art. 23 N° 3)</option>
                                <option value="3">3 - Gastos rechazados / no deducibles Art. 31 LIR</option>
                                <option value="4">4 - Entrega o destino gratuito de bienes / muestras</option>
                                <option value="5">5 - IVA Supermercado / Artículos del hogar no afectos</option>
                                <option value="9">9 - Otra causa de no recuperación de crédito</option>
                              </select>
                              <p className="text-[10px] text-amber-700 mt-0.5">Clasificación para Formulario 29 (Cód. 537)</p>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Referencia para Notas de Crédito / Débito */}
                      <div className="grid grid-cols-2 gap-3 bg-amber-50/70 p-3 rounded-lg border border-amber-200">
                        <div>
                          <label className="block font-semibold text-amber-950 mb-1">
                            Folio Factura Referencia
                          </label>
                          <input
                            name="refFolioOrig"
                            type="text"
                            defaultValue={editingRcvDoc.refFolioOrig || ''}
                            placeholder="Ej: 1450"
                            className="border border-amber-300 p-2 w-full rounded-lg bg-white font-mono"
                          />
                          <p className="text-[10px] text-amber-700 mt-0.5">Folio del documento que modifica, rebaja o anula</p>
                        </div>
                        <div>
                          <label className="block font-semibold text-amber-950 mb-1">
                            Tipo Doc Referencia
                          </label>
                          <input
                            name="refTipoDocOrig"
                            type="text"
                            defaultValue={editingRcvDoc.refTipoDocOrig || '33'}
                            placeholder="33"
                            className="border border-amber-300 p-2 w-full rounded-lg bg-white font-mono"
                          />
                          <p className="text-[10px] text-amber-700 mt-0.5">33: Factura, 34: Factura Exenta</p>
                        </div>
                      </div>

                      {/* Franquicia CEEC para Empresa Constructora */}
                      {isVenta && (
                        <div className="bg-emerald-50/70 p-3 rounded-lg border border-emerald-200">
                          <div className="flex justify-between items-center mb-1">
                            <label className="font-bold text-emerald-950 flex items-center gap-1.5">
                              <span>Crédito Especial Empresa Constructora (CEEC Art. 21 D.L. 910)</span>
                            </label>
                          </div>
                          <p className="text-[10px] text-emerald-800 mb-2">
                            Monto de la rebaja de crédito constructora deducida de la factura. El asiento contable la registrará como débito a la cuenta de activo tributario.
                          </p>
                          <div className="flex items-center gap-3">
                            <div className="w-1/2">
                              <label className="block font-semibold text-emerald-950 mb-1">Monto Deducción CEEC ($)</label>
                              <input
                                name="montoCeec"
                                type="number"
                                defaultValue={editingRcvDoc.montoCeec || (editingRcvDoc.montoTotal > 0 && editingRcvDoc.montoTotal < (editingRcvDoc.montoNeto + editingRcvDoc.montoIva + (editingRcvDoc.montoExento || 0)) ? (editingRcvDoc.montoNeto + editingRcvDoc.montoIva + (editingRcvDoc.montoExento || 0)) - editingRcvDoc.montoTotal : 0)}
                                placeholder="0"
                                className="border border-emerald-300 p-2 w-full rounded-lg bg-white font-mono"
                              />
                            </div>
                            <div className="w-1/2 pt-4">
                              <button
                                type="button"
                                onClick={() => {
                                  const n = parseFloat((document.getElementById('modal_neto') as HTMLInputElement)?.value) || 0;
                                  const iv = parseFloat((document.getElementById('modal_iva') as HTMLInputElement)?.value) || Math.round(n * 0.19);
                                  const maxCeec = Math.round(iv * 0.65);
                                  const ceecInput = document.querySelector('input[name="montoCeec"]') as HTMLInputElement;
                                  if (ceecInput) ceecInput.value = String(maxCeec);
                                }}
                                className="text-[11px] bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-semibold px-2.5 py-1.5 rounded-lg border border-emerald-300 cursor-pointer"
                              >
                                 Sugerir Tope 65% IVA
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={() => setEditingRcvDoc(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer">Cancelar</button>
                        <button type="submit" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer flex items-center gap-1.5">
                          <span>Guardar Cambios</span>
                          <kbd className="ml-1 px-1.5 py-0.5 bg-indigo-800 text-indigo-100 rounded text-[10px] font-mono border border-indigo-400/40 font-bold">F2</kbd>
                        </button>
                      </div>
                    </form>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      )}</PestanaViva>}

      {/* INICIO: panel de accesos a módulos */}
      {pestanaViva('home') && <PestanaViva visible={activeTab === 'home'}>{(() => {
        const delPeriodo = vouchers.filter(v => v.period === selectedRcvPeriod);
        const docsPeriodo = rcvDocuments.filter(d => d.period === selectedRcvPeriod);
        const n = (x: number) => x.toLocaleString('es-CL');
        return (
          <HomeModulesView
            onOpenModule={handleOpenModuleInTab}
            insignias={{ BASE: alertasEmpresa.filter(x => x.gravedad !== 'INFO').length }}
            pinnedIds={pinnedQuickAccessIds}
            periodLabel={selectedRcvPeriod}
            comprasHabilitado={!!comprasActivo}
            ventasHabilitado={!!ventasActivo}
            agenteHabilitado={currentUserRole === UserRole.STUDY_ADMIN}
            gestRtaHabilitado={!!gestRtaActivoEmpresa}
            stats={[
              { label: 'Comprobantes del período', value: n(delPeriodo.length), hint: `${n(vouchers.length)} en total` },
              { label: 'Movimiento del período', value: '$' + n(Math.round(delPeriodo.reduce((s, v) => s + (v.totalDebit || 0), 0))), hint: 'suma del debe' },
              { label: 'Documentos RCV del período', value: n(docsPeriodo.length), hint: `${n(docsPeriodo.filter(d => d.tipoRegistro === 'Compra').length)} compras · ${n(docsPeriodo.filter(d => d.tipoRegistro === 'Venta').length)} ventas` },
              { label: 'Cuentas / auxiliares', value: `${n(accounts.length)} / ${n(auxiliaries.length)}`, hint: 'plan de cuentas y maestro' },
            ]}
          />
        );
      })()}</PestanaViva>}

      {/* FINANZAS: buscador de comprobantes */}
      {pestanaViva('buscadorComprobantes') && <PestanaViva visible={activeTab === 'buscadorComprobantes'}>{(
        <BuscadorComprobantesView vouchers={vouchers} onOpenVoucher={(v) => handleOpenVoucherModal(v)} />
      )}</PestanaViva>}

      {/* TAB: COMPROBANTES CONTABLES */}
      {pestanaViva('vouchers') && <PestanaViva visible={activeTab === 'vouchers'}>{(
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          {/* Cabecera Estandarizada: Título y Botones de Acción */}
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0D253D] text-white flex items-center justify-center shadow-sm shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">Comprobantes Contables</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase">
                    Libro Diario Oficial
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Gestión integral de asientos contables: consulta, edición, anulación y eliminación con trazabilidad.
                </p>
              </div>
            </div>

            {/* Grupo de Acciones Homologadas */}
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                onClick={handleOpenCreateVoucher}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                title="Crear nuevo comprobante contable (Alt+N)"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo Comprobante</span>
                <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.2 bg-indigo-800 text-indigo-100 rounded text-[10px] font-mono border border-indigo-400/40 font-bold">Alt+N</kbd>
              </button>

              <button
                onClick={() => setActiveTab('centralizaciones')}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                title="Abrir Motor de Centralizaciones & Parametrización Contable (Capa 2 ERP)"
              >
                <Layers className="w-4 h-4 text-indigo-300" />
                <span>Centralizaciones</span>
              </button>

              <button
                onClick={() => setShowExcelImportModal(true)}
                className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                title="Importar asientos contables desde planilla Excel"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Importar Excel</span>
              </button>

              <button
                onClick={() => exportarComprobantesExcel(filteredVouchers, 'Comprobantes')}
                className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                title="Exporta los comprobantes de la lista (con los filtros aplicados) en el formato de la Carga Masiva, con todos sus análisis. Modificado en Excel, se vuelve a cargar en Carga Masiva y reemplaza el mismo comprobante; sin la columna IdSistema sirve como modelo para comprobantes nuevos."
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Exportar Excel ({filteredVouchers.filter(v => v.status !== 'Anulado').length})</span>
              </button>

              <button
                onClick={() => setShowNormalizarRefs(true)}
                className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                title="Deja las referencias de documento con su código SII y folio (FACTURA N° 323 → 33 #323). Muestra una vista previa antes de grabar."
              >
                <span>Ordenar referencias</span>
              </button>
              {showNormalizarRefs && (
                <NormalizarReferenciasModal studyId={studyId} companyId={company.id} vouchers={vouchers} onClose={() => setShowNormalizarRefs(false)} />
              )}

              <button
                onClick={() => setShowForeignCurrencyCorrectorModal(true)}
                className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer relative"
                title="Reexpresar asientos en Dólares / UF a Pesos (CLP) con Tipo de Cambio Oficial"
              >
                <span>Reexpresar Divisas</span>
                {foreignDiscrepanciesCount > 0 && (
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping absolute -top-0.5 -right-0.5" />
                )}
              </button>
            </div>
          </div>

          {/* Barra de Filtros Estandarizada */}
          <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-slate-600 flex items-center gap-1 mr-1">
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                <span>Filtros:</span>
              </span>

              <select
                value={voucherFilterType}
                onChange={e => setVoucherFilterType(e.target.value)}
                className="border border-slate-300 h-8 rounded-lg text-xs px-2.5 font-medium bg-white focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Todos">Todos los Tipos</option>
                <option value="Ingreso">Ingreso</option>
                <option value="Egreso">Egreso</option>
                <option value="Traspaso">Traspaso</option>
              </select>

              <select
                value={voucherFilterYear}
                onChange={e => setVoucherFilterYear(e.target.value)}
                className="border border-slate-300 h-8 rounded-lg text-xs px-2.5 font-medium bg-white focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Todos">Todos los Años</option>
                <option value="2027">2027</option>
                <option value="2026">2026</option>
                <option value="2025">2025</option>
              </select>

              <select
                value={voucherFilterMonth}
                onChange={e => setVoucherFilterMonth(e.target.value)}
                className="border border-slate-300 h-8 rounded-lg text-xs px-2.5 font-medium bg-white focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Todos">Todos los Meses</option>
                <option value="01">Enero</option>
                <option value="02">Febrero</option>
                <option value="03">Marzo</option>
                <option value="04">Abril</option>
                <option value="05">Mayo</option>
                <option value="06">Junio</option>
                <option value="07">Julio</option>
                <option value="08">Agosto</option>
                <option value="09">Septiembre</option>
                <option value="10">Octubre</option>
                <option value="11">Noviembre</option>
                <option value="12">Diciembre</option>
              </select>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input 
                type="text" 
                placeholder="Buscar por glosa, número o RUT..." 
                value={voucherSearchQuery}
                onChange={e => setVoucherSearchQuery(e.target.value)}
                className="border border-slate-300 h-8 pl-8 pr-3 rounded-lg text-xs w-64 bg-white focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Barra de estado de filtros y comprobantes */}
          <div className="flex flex-wrap justify-between items-center bg-slate-50 px-4 py-2.5 rounded-lg border border-slate-200 text-xs text-slate-600 gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-slate-800">
                Mostrando <span className="text-indigo-700 font-bold">{filteredVouchers.length}</span> de <span className="font-bold">{vouchers.length}</span> comprobantes
              </span>
              {(voucherFilterType !== 'Todos' || voucherFilterYear !== 'Todos' || voucherFilterMonth !== 'Todos' || voucherSearchQuery.trim() !== '') && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800">
                  Filtros activos ({[
                    voucherFilterType !== 'Todos' ? `Tipo: ${voucherFilterType}` : null,
                    voucherFilterYear !== 'Todos' ? `Año: ${voucherFilterYear}` : null,
                    voucherFilterMonth !== 'Todos' ? `Mes: ${voucherFilterMonth}` : null,
                    voucherSearchQuery.trim() !== '' ? `Búsqueda: "${voucherSearchQuery}"` : null
                  ].filter(Boolean).join(', ')})
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {selectedVoucherIds.length > 0 && (
                <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-lg text-indigo-900 font-medium">
                  <span>Seleccionados: <strong>{selectedVoucherIds.length}</strong></span>
                  <button
                    onClick={handleBulkDeleteVouchers}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1 rounded text-[11px] flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                    title="Eliminar comprobantes seleccionados en masa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar en Masa ({selectedVoucherIds.length})</span>
                  </button>
                  <button
                    onClick={() => setSelectedVoucherIds([])}
                    className="text-slate-500 hover:text-slate-700 text-[11px] ml-1 underline cursor-pointer"
                  >
                    Desmarcar
                  </button>
                </div>
              )}

              {(voucherFilterType !== 'Todos' || voucherFilterYear !== 'Todos' || voucherFilterMonth !== 'Todos' || voucherSearchQuery.trim() !== '') && (
                <button
                  onClick={() => {
                    setVoucherFilterType('Todos');
                    setVoucherFilterYear('Todos');
                    setVoucherFilterMonth('Todos');
                    setVoucherSearchQuery('');
                  }}
                  className="text-indigo-600 hover:text-indigo-800 font-bold text-xs flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <span>✕</span> Restablecer filtros (Ver todos)
                </button>
              )}
            </div>
          </div>

          {/* Alerta de detección de comprobantes en moneda extranjera */}
          {foreignDiscrepanciesCount > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-950 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-900">Alerta de Moneda Extranjera (USD / UF):</span>
                    <span className="px-2 py-0.5 bg-amber-200 text-amber-900 rounded-full font-bold text-[10px]">
                      {foreignDiscrepanciesCount} comprobantes detectados
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Se detectaron comprobantes con cuentas en Dólar o UF cuyos montos fueron cargados nominalmente como pesos (CLP), generando descuadres con los pagos bancarios.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowForeignCurrencyCorrectorModal(true)}
                className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg shadow-xs transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5"
              >
                <span>Reexpresar a Pesos (CLP)</span>
              </button>
            </div>
          )}

          <div className="border border-slate-200 rounded-lg overflow-auto max-h-[550px] relative shadow-2xs">
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead className="bg-slate-50 text-slate-700 uppercase font-semibold border-b border-slate-200 sticky top-0 z-20 shadow-2xs">
                <tr>
                  <th className="p-3 w-10 text-center bg-slate-50">
                    <input
                      type="checkbox"
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedVoucherIds(filteredVouchers.map(v => v.id));
                        } else {
                          setSelectedVoucherIds([]);
                        }
                      }}
                      checked={filteredVouchers.length > 0 && filteredVouchers.every(v => selectedVoucherIds.includes(v.id))}
                      className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      title="Seleccionar todos los comprobantes filtrados"
                    />
                  </th>
                  <th className="p-3 bg-slate-50">Número</th>
                  <th className="p-3 bg-slate-50">Fecha</th>
                  <th className="p-3 bg-slate-50">Tipo</th>
                  <th className="p-3 bg-slate-50">Estado</th>
                  <th className="p-3 bg-slate-50">Glosa</th>
                  <th className="p-3 text-right bg-slate-50">Total Debe</th>
                  <th className="p-3 text-right bg-slate-50">Total Haber</th>
                  <th className="p-3 text-center min-w-[200px] bg-slate-50">Acciones</th>
                </tr>
                {/* Column Search Filters Row */}
                <tr className="bg-slate-100 border-b border-slate-200 text-xs normal-case sticky top-[41px] z-10 shadow-2xs">
                  <th className="p-2 text-center text-[10px] text-slate-400 font-mono">
                    {selectedVoucherIds.length > 0 ? `${selectedVoucherIds.length}` : '—'}
                  </th>
                  <th className="p-2">
                    <input
                      type="text"
                      placeholder="Filtrar N°..."
                      value={colNumSearch}
                      onChange={e => setColNumSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white font-mono text-[11px]"
                    />
                  </th>
                  <th className="p-2">
                    <input
                      type="text"
                      placeholder="AAAA-MM-DD"
                      value={colDateSearch}
                      onChange={e => setColDateSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    />
                  </th>
                  <th className="p-2">
                    <select
                      value={colTypeSearch}
                      onChange={e => setColTypeSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    >
                      <option value="Todos">Todos</option>
                      <option value="Ingreso">Ingreso</option>
                      <option value="Egreso">Egreso</option>
                      <option value="Traspaso">Traspaso</option>
                    </select>
                  </th>
                  <th className="p-2">
                    <select
                      value={colStatusSearch}
                      onChange={e => setColStatusSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    >
                      <option value="Todos">Todos</option>
                      <option value="Valido">Válido</option>
                      <option value="Anulado">Anulado</option>
                    </select>
                  </th>
                  <th className="p-2">
                    <input
                      type="text"
                      placeholder="Filtrar glosa..."
                      value={colGlossSearch}
                      onChange={e => setColGlossSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px]"
                    />
                  </th>
                  <th className="p-2 text-right">
                    <input
                      type="text"
                      placeholder="Debe..."
                      value={colDebitSearch}
                      onChange={e => setColDebitSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px] text-right font-mono"
                    />
                  </th>
                  <th className="p-2 text-right">
                    <input
                      type="text"
                      placeholder="Haber..."
                      value={colCreditSearch}
                      onChange={e => setColCreditSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded p-1 bg-white text-[11px] text-right font-mono"
                    />
                  </th>
                  <th className="p-2 text-center">
                    {(colNumSearch || colDateSearch || colTypeSearch !== 'Todos' || colStatusSearch !== 'Todos' || colGlossSearch || colDebitSearch || colCreditSearch) && (
                      <button
                        onClick={() => {
                          setColNumSearch('');
                          setColDateSearch('');
                          setColTypeSearch('Todos');
                          setColStatusSearch('Todos');
                          setColGlossSearch('');
                          setColDebitSearch('');
                          setColCreditSearch('');
                        }}
                        className="px-2 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-[10px] font-bold rounded"
                        title="Limpiar filtros"
                      >
                        Limpiar
                      </button>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredVouchers.map((v) => {
                    const isAnulado = v.status === 'Anulado';
                    const isSelected = selectedVoucherIds.includes(v.id);
                    return (
                      <tr key={v.id} className={`hover:bg-slate-50 transition-colors ${isSelected ? 'bg-indigo-50/50' : ''} ${isAnulado ? 'bg-rose-50/40 text-slate-500' : ''}`}>
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedVoucherIds(prev => [...prev, v.id]);
                              } else {
                                setSelectedVoucherIds(prev => prev.filter(id => id !== v.id));
                              }
                            }}
                            className="rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="p-3 font-mono font-bold text-indigo-700 whitespace-nowrap">N° {v.voucherNumber}<MarcaFinanzas en={v.validadoPorFinanzasEn} /></td>
                        <td className="p-3">{v.date}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${v.type === 'Ingreso' ? 'bg-emerald-100 text-emerald-800' : v.type === 'Egreso' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-800'}`}>
                            {v.type}
                          </span>
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${isAnulado ? 'bg-rose-100 text-rose-800 border border-rose-200' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'}`}>
                            {isAnulado ? 'Anulado' : 'Válido'}
                          </span>
                        </td>
                        <td className="p-3 truncate max-w-xs" title={v.gloss}>
                          <span className={isAnulado ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}>
                            {v.gloss}
                          </span>
                        </td>
                        <td className="p-3 text-right font-medium text-slate-900">${v.totalDebit.toLocaleString('es-CL')}</td>
                        <td className="p-3 text-right font-medium text-slate-900">${v.totalCredit.toLocaleString('es-CL')}</td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            <button
                              onClick={() => setSelectedVoucher(v)}
                              className="text-indigo-600 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-2 py-1 rounded transition-colors text-[11px] font-medium"
                              title="Ver detalle de líneas"
                            >
                              Ver
                            </button>
                            <button
                              onClick={() => handleOpenEditVoucher(v)}
                              className="text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 px-2 py-1 rounded transition-colors text-[11px] font-medium"
                              title="Modificar cuentas, glosa o montos"
                            >
                              Modificar
                            </button>
                            <button
                              onClick={() => abrirDuplicar(v)}
                              className="text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 px-2 py-1 rounded transition-colors text-[11px] font-medium"
                              title="Crear una copia de este comprobante con otra fecha (por ejemplo, el ajuste de enero en febrero)"
                            >
                              Duplicar
                            </button>
                            <button
                              onClick={() => exportarComprobantesExcel([v], `Comprobante_${v.voucherNumber}`)}
                              className="text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 px-2 py-1 rounded transition-colors text-[11px] font-medium"
                              title="Exportar este comprobante a Excel con todos sus análisis (formato de la Carga Masiva)"
                            >
                              Excel
                            </button>
                            <button
                              onClick={() => handleToggleAnularVoucher(v)}
                              className={`${isAnulado ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100' : 'text-purple-700 bg-purple-50 hover:bg-purple-100'} px-2 py-1 rounded transition-colors text-[11px] font-medium`}
                              title={isAnulado ? 'Reactivar comprobante' : 'Anular comprobante'}
                            >
                              {isAnulado ? 'Reactivar' : 'Anular'}
                            </button>
                            <button
                              onClick={() => handleDeleteVoucher(v)}
                              className="text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 px-2 py-1 rounded transition-colors text-[11px] font-medium"
                              title="Eliminar comprobante definitivamente"
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                {filteredVouchers.length === 0 && (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      {vouchers.length === 0 ? (
                        <div className="space-y-3">
                          <p className="italic">No hay comprobantes contables registrados en la empresa. Puedes crear uno manual, generarlos desde el módulo RCV o cargarlos vía Excel.</p>
                          <button
                            onClick={() => setShowExcelImportModal(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-700 font-medium rounded-lg text-xs hover:bg-indigo-100 border border-indigo-200 cursor-pointer"
                          >
                            Cargar Comprobantes desde Excel
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <p className="font-semibold text-slate-700">
                            No se encontraron comprobantes con los filtros activos.
                          </p>
                          <p className="text-xs text-slate-500">
                            Existen <span className="font-bold text-indigo-700">{vouchers.length}</span> comprobantes registrados en la empresa que no coinciden con la combinación actual de filtros (Año: {voucherFilterYear}, Mes: {voucherFilterMonth}, Tipo: {voucherFilterType}).
                          </p>
                          <button
                            onClick={() => {
                              setVoucherFilterType('Todos');
                              setVoucherFilterYear('Todos');
                              setVoucherFilterMonth('Todos');
                              setVoucherSearchQuery('');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-semibold rounded-lg text-xs hover:bg-indigo-700 shadow-xs cursor-pointer"
                          >
                            Restablecer Filtros y Ver Todos ({vouchers.length})
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}</PestanaViva>}

      {/* ========================================================================= */}
      {/* MODALES GLOBALES DE COMPROBANTES CONTABLES                                */}
      {/* Accesibles desde cualquier módulo (Auxiliares, Cuentas, Mayor, Diario, etc.)*/}
      {/* Permiten consultar, modificar, anular o eliminar sin salir de la vista    */}
      {/* ========================================================================= */}

      {/* Modal Detalle de Comprobante */}
      {selectedVoucher && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh]">
                <div className="p-6 border-b border-slate-200 flex justify-between items-center bg-slate-50">
                  <div className="flex items-center gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold text-slate-900">Comprobante Contable de {selectedVoucher.type} N° {selectedVoucher.voucherNumber}</h2>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${selectedVoucher.status === 'Anulado' ? 'bg-rose-100 text-rose-800 border border-rose-200' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'}`}>
                          {selectedVoucher.status === 'Anulado' ? 'Anulado' : 'Válido'}
                        </span>
                        <MarcaFinanzas en={selectedVoucher.validadoPorFinanzasEn} grande />
                      </div>
                      <p className="text-xs text-slate-500 mt-1 font-mono">Fecha: {selectedVoucher.date} | Período: {selectedVoucher.period}</p>
                      {selectedVoucher.validadoPorFinanzasEn && <p className="text-[11px] text-emerald-800 mt-0.5">{textoMarcaFinanzas(selectedVoucher.validadoPorFinanzasEn)}</p>}
                    </div>
                  </div>
                  <button onClick={() => setSelectedVoucher(null)} className="text-slate-400 hover:text-slate-600">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                
                <div className="p-6 flex-1 overflow-y-auto space-y-4">
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                    <h4 className="text-xs font-bold text-slate-700 uppercase mb-1">Glosa General</h4>
                    <p className="text-sm text-slate-800 font-medium">{selectedVoucher.gloss}</p>
                    {selectedVoucher.status === 'Anulado' && selectedVoucher.anuladoReason && (
                      <p className="text-xs text-rose-700 mt-2 font-medium bg-rose-50 p-2 rounded border border-rose-200">
                        Motivo de anulación: {selectedVoucher.anuladoReason}
                      </p>
                    )}
                    {selectedVoucher.createdFromRcvId && (
                      <p className="text-xs text-indigo-600 mt-2 font-mono flex items-center gap-1">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                        </svg>
                        Generado automáticamente desde documento RCV
                      </p>
                    )}
                  </div>

                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left text-xs min-w-[700px]">
                      <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="p-3 w-28">Cuenta</th>
                          <th className="p-3">Nombre Cuenta</th>
                          <th className="p-3">Análisis & Atributos</th>
                          <th className="p-3">Doc Ref</th>
                          <th className="p-3">Detalle / Glosa Línea</th>
                          <th className="p-3 text-right w-28">Debe ($)</th>
                          <th className="p-3 text-right w-28">Haber ($)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {selectedVoucher.lines.map((line, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3 font-mono font-bold text-slate-700">{line.accountCode}</td>
                            <td className="p-3 font-medium text-slate-900">{line.accountName}</td>
                            <td className="p-3">
                              <div className="flex flex-wrap gap-1 max-w-[280px]">
                                {line.auxiliaryRut && (
                                  <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded text-[10px] font-mono" title={line.auxiliaryName}>
                                     {formatearRut(line.auxiliaryRut)}
                                  </span>
                                )}
                                {line.costCenter && (
                                  <span className="bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded text-[10px]">
                                     {line.costCenter}
                                  </span>
                                )}
                                {line.bankDocRef && (
                                  <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded text-[10px] font-mono">
                                     {line.bankDocRef}
                                  </span>
                                )}
                                {line.dueDate && (
                                  <span className="bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.5 rounded text-[10px]">
                                     {line.dueDate}
                                  </span>
                                )}
                                {line.expenseItem && (
                                  <span className="bg-orange-50 text-orange-700 border border-orange-200 px-1.5 py-0.5 rounded text-[10px]">
                                     {line.expenseItem}
                                  </span>
                                )}
                                {line.project && (
                                  <span className="bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded text-[10px]">
                                     {line.project}
                                  </span>
                                )}
                                {line.product && (
                                  <span className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded text-[10px]">
                                     {line.product}
                                  </span>
                                )}
                                {line.customAnalyses && Object.entries(line.customAnalyses).map(([k, v]) => v ? (
                                  <span key={k} className="bg-slate-100 text-slate-700 border border-slate-300 px-1.5 py-0.5 rounded text-[10px]">
                                     {k}: {v}
                                  </span>
                                ) : null)}
                                {!line.auxiliaryRut && !line.costCenter && !line.bankDocRef && !line.dueDate && !line.expenseItem && !line.project && !line.product && (!line.customAnalyses || Object.keys(line.customAnalyses).length === 0) && (
                                  <span className="text-slate-400">-</span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 text-slate-600 font-mono">{line.documentRef || '-'}</td>
                            <td className="p-3 text-slate-600 truncate max-w-[180px]" title={line.gloss}>{line.gloss || '-'}</td>
                            <td className="p-3 text-right font-medium text-slate-900">{line.debit > 0 ? `$${line.debit.toLocaleString('es-CL')}` : ''}</td>
                            <td className="p-3 text-right font-medium text-slate-900">{line.credit > 0 ? `$${line.credit.toLocaleString('es-CL')}` : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t-2 border-slate-300">
                        <tr>
                          <td colSpan={5} className="p-3 text-right font-bold text-slate-900 uppercase">Totales</td>
                          <td className="p-3 text-right font-bold text-indigo-700">${selectedVoucher.totalDebit.toLocaleString('es-CL')}</td>
                          <td className="p-3 text-right font-bold text-indigo-700">${selectedVoucher.totalCredit.toLocaleString('es-CL')}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  
                  {selectedVoucher.totalDebit !== selectedVoucher.totalCredit && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm font-medium flex items-center gap-2">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      Alerta: El comprobante está descuadrado (Diferencia: ${(Math.abs(selectedVoucher.totalDebit - selectedVoucher.totalCredit)).toLocaleString('es-CL')})
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const vToEdit = selectedVoucher;
                        setSelectedVoucher(null);
                        handleOpenEditVoucher(vToEdit);
                      }}
                      className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      Modificar Comprobante
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleAnularVoucher(selectedVoucher)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${selectedVoucher.status === 'Anulado' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-purple-600 hover:bg-purple-700 text-white'}`}
                    >
                      {selectedVoucher.status === 'Anulado' ? 'Reactivar Comprobante' : 'Anular Comprobante'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteVoucher(selectedVoucher)}
                      className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Eliminar Comprobante
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedVoucher(null)}
                    className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-medium"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Duplicar comprobante con otra fecha */}
          {duplicando && (
            <div className="fixed inset-0 z-[95] bg-slate-900/50 flex items-center justify-center p-4" onClick={() => !duplicando.guardando && setDuplicando(null)}>
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
                <h3 className="text-sm font-bold text-slate-900">Duplicar comprobante N° {duplicando.v.voucherNumber}</h3>
                <p className="text-xs text-slate-600">Se crea un comprobante nuevo con las mismas cuentas, montos y análisis. No copia calces ni conciliación. Finanzas lo valida y le da el número siguiente.</p>
                <label className="block text-xs font-semibold text-slate-700">Fecha del nuevo comprobante
                  <input type="date" value={duplicando.fecha} onChange={e => setDuplicando({ ...duplicando, fecha: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">Glosa
                  <input value={duplicando.glosa} onChange={e => setDuplicando({ ...duplicando, glosa: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm" />
                </label>
                <p className="text-[11px] text-slate-500">{(duplicando.v.lines || []).length} línea(s) · Debe ${Math.round(duplicando.v.totalDebit || 0).toLocaleString('es-CL')} · Haber ${Math.round(duplicando.v.totalCredit || 0).toLocaleString('es-CL')}</p>
                {duplicando.error && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1.5">{duplicando.error}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={duplicando.guardando} onClick={() => setDuplicando(null)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold">Cancelar</button>
                  <button type="button" disabled={duplicando.guardando} onClick={confirmarDuplicar} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-50">{duplicando.guardando ? 'Creando…' : 'Crear copia'}</button>
                </div>
              </div>
            </div>
          )}

          {/* Modal de Acción sobre Comprobante (Anular / Reactivar / Eliminar) */}
          {voucherActionModal && (
            <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
                <div className={`p-5 border-b flex items-center justify-between ${
                  voucherActionModal.type === 'eliminar' ? 'bg-rose-50 border-rose-100' :
                  voucherActionModal.type === 'anular' ? 'bg-purple-50 border-purple-100' :
                  'bg-emerald-50 border-emerald-100'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg ${
                      voucherActionModal.type === 'eliminar' ? 'bg-rose-600 text-white' :
                      voucherActionModal.type === 'anular' ? 'bg-purple-600 text-white' :
                      'bg-emerald-600 text-white'
                    }`}>
                      {voucherActionModal.type === 'eliminar' ? '' :
                       voucherActionModal.type === 'anular' ? '' : ''}
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">
                        {voucherActionModal.type === 'eliminar' && `Eliminar Comprobante N° ${voucherActionModal.voucher.voucherNumber}`}
                        {voucherActionModal.type === 'anular' && `Anular Comprobante N° ${voucherActionModal.voucher.voucherNumber}`}
                        {voucherActionModal.type === 'reactivar' && `Reactivar Comprobante N° ${voucherActionModal.voucher.voucherNumber}`}
                      </h3>
                      <p className="text-xs text-slate-500 font-mono">
                        Tipo: {voucherActionModal.voucher.type} | Período: {voucherActionModal.voucher.period || voucherActionModal.voucher.date?.substring(0, 7)}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setVoucherActionModal(null)}
                    disabled={actionLoading}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <div className="p-5 space-y-4 text-xs text-slate-600">
                  {voucherActionModal.type === 'eliminar' && (
                    <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-lg text-rose-900 space-y-2">
                      <p className="font-semibold text-rose-800">
                         ¿Deseas eliminar este comprobante contable de forma definitiva?
                      </p>
                      <p className="text-[11px] leading-relaxed">
                        El comprobante será eliminado de la base de datos. Si proviene de un documento cargado desde el RCV (Compras, Ventas o Boleta de Honorarios), dicho documento quedará inmediatamente <strong className="underline font-bold">liberado y en estado Pendiente de Contabilizar</strong> para que puedas volver a contabilizarlo con las cuentas y análisis correctos.
                      </p>
                    </div>
                  )}

                  {voucherActionModal.type === 'anular' && (
                    <div className="space-y-3">
                      <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-lg text-purple-900 space-y-2">
                        <p className="font-semibold text-purple-800">
                           Efecto de la anulación contable:
                        </p>
                        <p className="text-[11px] leading-relaxed">
                          El comprobante quedará marcado como <strong className="font-bold">Anulado</strong> preservando su número correlativo para fines de auditoría e historial. Los documentos de origen del RCV vinculados volverán a quedar <strong className="underline font-bold">Pendientes de Contabilizar</strong> para su corrección o re-emisión.
                        </p>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Motivo de Anulación *</label>
                        <textarea
                          value={voucherActionModal.reason}
                          onChange={e => setVoucherActionModal({ ...voucherActionModal, reason: e.target.value })}
                          placeholder="Ingresa el motivo de anulación..."
                          className="w-full border border-slate-300 rounded-lg p-2.5 text-xs focus:ring-2 focus:ring-purple-500 focus:outline-none"
                          rows={3}
                          required
                        />
                      </div>
                    </div>
                  )}

                  {voucherActionModal.type === 'reactivar' && (
                    <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg text-emerald-900 space-y-2">
                      <p className="font-semibold text-emerald-800">
                         ¿Confirmas reactivar este comprobante?
                      </p>
                      <p className="text-[11px] leading-relaxed">
                        El comprobante volverá al estado <strong className="font-bold">Válido</strong> e impactará nuevamente los balances, libros y mayores contables.
                      </p>
                    </div>
                  )}

                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <span className="font-semibold text-slate-700 block mb-1">Glosa actual del Comprobante:</span>
                    <p className="italic text-slate-600 bg-white p-2 rounded border border-slate-200 text-[11px]">
                      {voucherActionModal.voucher.gloss || 'Sin glosa'}
                    </p>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setVoucherActionModal(null)}
                    disabled={actionLoading}
                    className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-medium transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmVoucherAction}
                    disabled={actionLoading || (voucherActionModal.type === 'anular' && !voucherActionModal.reason.trim())}
                    className={`px-4 py-2 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors flex items-center gap-1.5 ${
                      voucherActionModal.type === 'eliminar' ? 'bg-rose-600 hover:bg-rose-700' :
                      voucherActionModal.type === 'anular' ? 'bg-purple-600 hover:bg-purple-700' :
                      'bg-emerald-600 hover:bg-emerald-700'
                    } ${actionLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {actionLoading ? 'Procesando...' : (
                      voucherActionModal.type === 'eliminar' ? 'Confirmar Eliminación Definitiva' :
                      voucherActionModal.type === 'anular' ? 'Confirmar Anulación' :
                      'Confirmar Reactivación'
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Modal para Crear o Modificar Comprobante Contable */}
          {voucherForm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col max-h-[92vh]">
                <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50">
                  <div>
                    <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                      <span>{voucherForm.id ? `Modificar Comprobante N° ${voucherForm.voucherNumber}` : 'Nuevo Comprobante Contable'}</span>
                      <span className="text-xs font-mono font-normal bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded">
                        {voucherForm.type}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">Ingresa las cuentas contables, auxiliares y montos cuadrados a partida doble.</p>
                  </div>
                  <button onClick={() => setVoucherForm(null)} className="text-slate-400 hover:text-slate-600">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                <form data-voucher-form="true" onSubmit={handleSaveVoucherForm} className="flex-1 flex flex-col overflow-hidden">
                  <div className="p-5 space-y-4 overflow-y-auto flex-1">
                    {/* Header Controls */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">N° Comprobante *</label>
                        <InputNumeroEvento
                          value={voucherForm.voucherNumber}
                          onChange={e => setVoucherForm({ ...voucherForm, voucherNumber: parseInt(e.target.value) || 1 })}
                          className="border border-slate-300 p-2 w-full rounded-lg font-mono font-bold bg-white focus:ring-2 focus:ring-indigo-500"
                          required
  decimales={4}
/>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Fecha Emisión *</label>
                        <input
                          type="date"
                          value={voucherForm.date}
                          onChange={e => {
                            const newDate = e.target.value;
                            setVoucherForm({ ...voucherForm, date: newDate, period: newDate ? newDate.substring(0, 7) : voucherForm.period });
                          }}
                          className="border border-slate-300 p-2 w-full rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                          required
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Tipo de Comprobante *</label>
                        <select
                          value={voucherForm.type}
                          onChange={e => setVoucherForm({ ...voucherForm, type: e.target.value as any })}
                          className="border border-slate-300 p-2 w-full rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                          required
                        >
                          <option value="Traspaso">Traspaso</option>
                          <option value="Ingreso">Ingreso</option>
                          <option value="Egreso">Egreso</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Estado</label>
                        <select
                          value={voucherForm.status || 'Valido'}
                          onChange={e => setVoucherForm({ ...voucherForm, status: e.target.value as any })}
                          className="border border-slate-300 p-2 w-full rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 font-semibold"
                        >
                          <option value="Valido">Válido</option>
                          <option value="Anulado">Anulado</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2 md:col-span-4">
                        <div className="flex justify-between items-center mb-1">
                          <label className="block font-semibold text-slate-700">Glosa General del Comprobante *</label>
                          <span className="text-[11px] text-slate-500 italic">
                             La glosa general se copiará automáticamente en las líneas que se vayan ingresando
                          </span>
                        </div>
                        <input
                          type="text"
                          value={voucherForm.gloss}
                          onChange={e => {
                            const newGeneralGloss = e.target.value;
                            const oldGeneralGloss = voucherForm.gloss;
                            // Copy to line gloss if line gloss is empty or was matching old general gloss
                            const updatedLines = voucherForm.lines.map(line => {
                              if (!line.gloss || line.gloss === oldGeneralGloss) {
                                return { ...line, gloss: newGeneralGloss };
                              }
                              return line;
                            });
                            setVoucherForm({ ...voucherForm, gloss: newGeneralGloss, lines: updatedLines });
                          }}
                          placeholder="Ej. Pago a proveedores factura 1234 / Centralización compras enero..."
                          className="border border-slate-300 p-2 w-full rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 font-medium"
                          required
                        />
                      </div>
                    </div>

                    {/* Table of Lines */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <h4 className="text-xs font-bold text-slate-800">Líneas Contables ({voucherForm.lines.length})</h4>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              const totalDeb = voucherForm.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
                              const totalCred = voucherForm.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
                              const diff = totalDeb - totalCred;
                              if (diff === 0) {
                                alert('El comprobante ya se encuentra perfectamente cuadrado.');
                                return;
                              }
                              // Add a balancing line
                              const newLine: VoucherLine = {
                                accountId: '',
                                accountCode: '',
                                accountName: '',
                                debit: diff < 0 ? Math.abs(diff) : 0,
                                credit: diff > 0 ? diff : 0,
                                auxiliaryRut: '',
                                documentRef: '',
                                gloss: voucherForm.gloss || 'Ajuste de cuadre'
                              };
                              setVoucherForm({ ...voucherForm, lines: [...voucherForm.lines, newLine] });
                            }}
                            className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg font-medium transition-colors"
                          >
                             Auto-cuadrar Saldo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const totalDeb = voucherForm.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
                              const totalCred = voucherForm.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
                              const diff = totalDeb - totalCred;
                              if (diff === 0) {
                                alert('El comprobante ya se encuentra perfectamente cuadrado.');
                                return;
                              }
                              const ceecAcc = accounts.find(a => 
                                a.code === '1107001' || 
                                a.id === rcvParams?.ceecAccountId ||
                                a.name.toLowerCase().includes('ceec') || 
                                a.name.toLowerCase().includes('crédito especial') || 
                                a.name.toLowerCase().includes('credito especial') ||
                                a.name.toLowerCase().includes('constructora')
                              ) || accounts.find(a => a.code.startsWith('1107') || a.code.startsWith('1.1.07'));

                              const newLine: VoucherLine = {
                                accountId: ceecAcc ? ceecAcc.id : '',
                                accountCode: ceecAcc ? ceecAcc.code : '1107001',
                                accountName: ceecAcc ? ceecAcc.name : 'Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)',
                                debit: diff < 0 ? Math.abs(diff) : 0,
                                credit: diff > 0 ? diff : 0,
                                auxiliaryRut: voucherForm.lines[0]?.auxiliaryRut || '',
                                documentRef: voucherForm.lines[0]?.documentRef || '',
                                gloss: `Crédito Especial Constructora (Art. 21 D.L. 910) - ${voucherForm.gloss || ''}`
                              };
                              setVoucherForm({ ...voucherForm, lines: [...voucherForm.lines, newLine] });
                            }}
                            className="text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                            title="Añadir línea automática de Crédito Especial Constructora CEEC (Art. 21 D.L. 910)"
                          >
                             Cuadrar con CEEC (Constructora)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const newLine: VoucherLine = {
                                accountId: '',
                                accountCode: '',
                                accountName: '',
                                debit: 0,
                                credit: 0,
                                auxiliaryRut: '',
                                documentRef: '',
                                gloss: voucherForm.gloss || ''
                              };
                              setVoucherForm({ ...voucherForm, lines: [...voucherForm.lines, newLine] });
                            }}
                            data-agregar-linea="true"
                            title="Atajo: tecla Insert (Ins), Alt+L, o Enter en el Debe/Haber de la última línea"
                            className="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1"
                          >
                             Agregar Línea <span className="text-[10px] font-mono text-indigo-400 ml-1">Ins</span>
                          </button>
                        </div>
                      </div>

                      <div className="border border-slate-200 rounded-lg overflow-x-auto">
                        <table className="w-full text-left text-xs min-w-[950px]">
                          <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200 sticky top-0">
                            <tr>
                              <th className="p-2.5 w-72">Cuenta Contable *</th>
                              <th className="p-2.5 w-56">Análisis & Atributos</th>
                              <th className="p-2.5 w-32">Doc Ref</th>
                              <th className="p-2.5">Detalle / Glosa Línea</th>
                              <th className="p-2.5 text-right w-28">Debe ($)</th>
                              <th className="p-2.5 text-right w-28">Haber ($)</th>
                              <th className="p-2.5 text-center w-10"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 bg-white">
                            {voucherForm.lines.map((line, idx) => {
                              const lineAcc = accounts.find(a => a.id === line.accountId || (line.accountCode && a.code === line.accountCode));
                              const customCols = company.customAccountColumns || [];
                              const valResult = validateVoucherLine(line, lineAcc, customCols);
                              const hasMissing = valResult.missingFields.length > 0;

                              return (
                                <tr key={idx} className={`hover:bg-slate-50 ${hasMissing && line.accountId ? 'bg-amber-50/40' : ''}`}>
                                  <td className="p-2">
                                    <select
                                      data-linea-cuenta={idx}
                                      value={line.accountId || ''}
                                      onChange={(e) => {
                                        const selectedAccId = e.target.value;
                                        const accObj = accounts.find(a => a.id === selectedAccId);
                                        const newLines = [...voucherForm.lines];
                                        let defaultDue = newLines[idx].dueDate;
                                        if (accObj?.requiereVencimiento && !defaultDue && voucherForm.date) {
                                          try {
                                            const parts = voucherForm.date.split('-');
                                            if (parts.length === 3) {
                                              const dt = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                                              dt.setDate(dt.getDate() + 30);
                                              defaultDue = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                                            }
                                          } catch {}
                                        }
                                        newLines[idx] = {
                                          ...newLines[idx],
                                          accountId: selectedAccId,
                                          accountCode: accObj?.code || '',
                                          accountName: accObj?.name || '',
                                          ...(defaultDue ? { dueDate: defaultDue } : {})
                                        };
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }}
                                      className="border border-slate-300 p-1.5 w-full rounded text-xs bg-white focus:ring-1 focus:ring-indigo-500 font-mono"
                                    >
                                      <option value="">Seleccione Cuenta...</option>
                                      {accounts.map(acc => (
                                        <option key={acc.id} value={acc.id}>
                                          [{acc.code}] {acc.name}
                                        </option>
                                      ))}
                                    </select>

                                    {/* Badges de Análisis Exigidos por el Plan de Cuentas */}
                                    {lineAcc && (
                                      <div className="flex flex-wrap gap-1 mt-1 font-mono text-[9px]">
                                        {lineAcc.requiereAuxiliarRUT && (
                                          <span className={`px-1 py-0.2 rounded border ${line.auxiliaryRut ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            RUT*
                                          </span>
                                        )}
                                        {lineAcc.requiereDocumento && (
                                          <span className={`px-1 py-0.2 rounded border ${line.documentRef ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            DOC*
                                          </span>
                                        )}
                                        {lineAcc.requiereCentroCosto && (
                                          <span className={`px-1 py-0.2 rounded border ${line.costCenter ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            CC*
                                          </span>
                                        )}
                                        {lineAcc.requiereConciliacionBancaria && (
                                          <span className={`px-1 py-0.2 rounded border ${line.bankDocRef ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            BANCO*
                                          </span>
                                        )}
                                        {lineAcc.requiereVencimiento && (
                                          <span className={`px-1 py-0.2 rounded border ${line.dueDate ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            VCTO*
                                          </span>
                                        )}
                                        {lineAcc.requiereItemGasto && (
                                          <span className={`px-1 py-0.2 rounded border ${line.expenseItem ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            GASTO*
                                          </span>
                                        )}
                                        {lineAcc.requiereProyecto && (
                                          <span className={`px-1 py-0.2 rounded border ${line.project ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            PROY*
                                          </span>
                                        )}
                                        {lineAcc.requiereProducto && (
                                          <span className={`px-1 py-0.2 rounded border ${line.product ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                            PROD*
                                          </span>
                                        )}
                                        {customCols.map(col => {
                                          if (!isCustomAnalysisRequired(lineAcc, col)) return null;
                                          const val = line.customAnalyses?.[col];
                                          return (
                                            <span key={col} className={`px-1 py-0.2 rounded border ${val ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-rose-50 text-rose-700 border-rose-300 font-bold'}`}>
                                              {col.toUpperCase()}*
                                            </span>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </td>
                                  <td className="p-2">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setEditingAnalysisLineIdx(idx)}
                                        className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors border ${
                                          hasMissing && line.accountId
                                            ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                                            : line.auxiliaryRut || line.costCenter || line.bankDocRef || line.dueDate || line.expenseItem || line.project || line.product
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                            : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                                        }`}
                                      >
                                        <span>
                                          {hasMissing && line.accountId
                                            ? `Faltan ${valResult.missingFields.length}`
                                            : line.auxiliaryRut || line.costCenter || line.bankDocRef
                                            ? 'Ver / Editar'
                                            : 'Completar'}
                                        </span>
                                      </button>

                                      {/* Quick preview tag of auxiliary or CC */}
                                      {line.auxiliaryRut ? (
                                        <span className="text-[10px] font-mono text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded truncate max-w-[110px]" title={`${formatearRut(line.auxiliaryRut)} ${line.auxiliaryName || ''}`}>
                                          {formatearRut(line.auxiliaryRut)}
                                        </span>
                                      ) : line.costCenter ? (
                                        <span className="text-[10px] font-mono text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded truncate max-w-[100px]" title={line.costCenter}>
                                          CC: {line.costCenter}
                                        </span>
                                      ) : null}

                                      <button
                                        type="button"
                                        onClick={() => setDistributingLineIdx(idx)}
                                        className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
                                        title="Distribuir esta línea en múltiples centros de costos, ítems de gasto o cuentas"
                                      >
                                        <span>Distribuir</span>
                                      </button>
                                    </div>
                                  </td>
                                  <td className="p-2">
                                    <input
                                      type="text"
                                      placeholder="Ej. FAC 102"
                                      value={line.documentRef || ''}
                                      onChange={(e) => {
                                        const newLines = [...voucherForm.lines];
                                        newLines[idx] = { ...newLines[idx], documentRef: e.target.value };
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }}
                                      className="border border-slate-300 p-1.5 w-full rounded text-xs focus:ring-1 focus:ring-indigo-500 font-mono"
                                    />
                                  </td>
                                  <td className="p-2">
                                    <div className="relative flex items-center">
                                      <input
                                        type="text"
                                        placeholder={voucherForm.gloss || "Detalle de línea..."}
                                        value={line.gloss || ''}
                                        onFocus={() => {
                                          if (!line.gloss && voucherForm.gloss) {
                                            const newLines = [...voucherForm.lines];
                                            newLines[idx] = { ...newLines[idx], gloss: voucherForm.gloss };
                                            setVoucherForm({ ...voucherForm, lines: newLines });
                                          }
                                        }}
                                        onChange={(e) => {
                                          const newLines = [...voucherForm.lines];
                                          newLines[idx] = { ...newLines[idx], gloss: e.target.value };
                                          setVoucherForm({ ...voucherForm, lines: newLines });
                                        }}
                                        className="border border-slate-300 p-1.5 w-full rounded text-xs focus:ring-1 focus:ring-indigo-500 pr-7"
                                      />
                                      {voucherForm.gloss && line.gloss !== voucherForm.gloss && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const newLines = [...voucherForm.lines];
                                            newLines[idx] = { ...newLines[idx], gloss: voucherForm.gloss };
                                            setVoucherForm({ ...voucherForm, lines: newLines });
                                          }}
                                          title="Copiar glosa general a esta línea"
                                          className="absolute right-1 text-slate-400 hover:text-indigo-600 p-1 text-[11px]"
                                        >
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                  <td className="p-2 text-right" onKeyDown={(e) => { if (e.key === 'Enter' && idx === voucherForm.lines.length - 1) { e.preventDefault(); agregarLineaComprobante(); } }}>
                                    <FormattedAmountInput
                                      value={line.debit || 0}
                                      placeholder="0"
                                      onChange={(val) => {
                                        const newLines = [...voucherForm.lines];
                                        newLines[idx] = {
                                          ...newLines[idx],
                                          debit: val,
                                          credit: val > 0 ? 0 : newLines[idx].credit
                                        };
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }}
                                      className="border border-slate-300 p-1.5 w-full rounded text-xs text-right font-medium font-mono focus:ring-1 focus:ring-indigo-500 bg-white"
                                    />
                                  </td>
                                  <td className="p-2 text-right" onKeyDown={(e) => { if (e.key === 'Enter' && idx === voucherForm.lines.length - 1) { e.preventDefault(); agregarLineaComprobante(); } }}>
                                    <FormattedAmountInput
                                      value={line.credit || 0}
                                      placeholder="0"
                                      onChange={(val) => {
                                        const newLines = [...voucherForm.lines];
                                        newLines[idx] = {
                                          ...newLines[idx],
                                          credit: val,
                                          debit: val > 0 ? 0 : newLines[idx].debit
                                        };
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }}
                                      className="border border-slate-300 p-1.5 w-full rounded text-xs text-right font-medium font-mono focus:ring-1 focus:ring-indigo-500 bg-white"
                                    />
                                  </td>
                                  <td className="p-2 text-center">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (voucherForm.lines.length <= 2) {
                                          alert('Un comprobante debe tener al menos dos líneas.');
                                          return;
                                        }
                                        const newLines = voucherForm.lines.filter((_, i) => i !== idx);
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }}
                                      className="text-rose-500 hover:text-rose-700 p-1 rounded hover:bg-rose-50 transition-colors"
                                      title="Eliminar fila"
                                    >
                                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                      </svg>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 text-xs">
                            {(() => {
                              const sumDebit = voucherForm.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
                              const sumCredit = voucherForm.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
                              const diff = Math.abs(sumDebit - sumCredit);
                              const isCuadrado = sumDebit === sumCredit && sumDebit > 0;
                              return (
                                <>
                                  <tr>
                                    <td colSpan={4} className="p-2.5 text-right uppercase text-slate-700">Totales Cuadratura:</td>
                                    <td className="p-2.5 text-right font-mono text-indigo-700 font-bold">${sumDebit.toLocaleString('es-CL')}</td>
                                    <td className="p-2.5 text-right font-mono text-indigo-700 font-bold">${sumCredit.toLocaleString('es-CL')}</td>
                                    <td></td>
                                  </tr>
                                  {!isCuadrado && sumDebit + sumCredit > 0 && (
                                    <tr className="bg-rose-50 text-rose-700">
                                      <td colSpan={7} className="p-2 text-center font-medium">
                                         Descuadre Contable: Diferencia de ${diff.toLocaleString('es-CL')} (Debe: ${sumDebit.toLocaleString('es-CL')} | Haber: ${sumCredit.toLocaleString('es-CL')})
                                      </td>
                                    </tr>
                                  )}
                                  {isCuadrado && (
                                    <tr className="bg-emerald-50 text-emerald-700">
                                      <td colSpan={7} className="p-2 text-center font-medium">
                                        ✓ Asiento Contable Cuadrado a Partida Doble (${sumDebit.toLocaleString('es-CL')})
                                      </td>
                                    </tr>
                                  )}
                                </>
                              );
                            })()}
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-between items-center">
                    <button
                      type="button"
                      onClick={() => setVoucherForm(null)}
                      className="px-4 py-2 text-slate-600 hover:bg-slate-200 rounded-lg text-xs font-medium transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      <span>{voucherForm.id ? 'Guardar Cambios' : 'Registrar Comprobante'}</span>
                      <kbd className="ml-1.5 px-1.5 py-0.5 bg-indigo-800 text-indigo-100 rounded text-[10px] font-mono border border-indigo-400/40 shadow-2xs font-bold">F2</kbd>
                    </button>
                  </div>
                </form>

                {/* Sub-modal / Drawer para Editar TODOS los Análisis de la Línea */}
                {editingAnalysisLineIdx !== null && voucherForm.lines[editingAnalysisLineIdx] && (() => {
                  const targetIdx = editingAnalysisLineIdx;
                  const currentLine = voucherForm.lines[targetIdx];
                  const lineAcc = accounts.find(a => a.id === currentLine.accountId || (currentLine.accountCode && a.code === currentLine.accountCode));
                  const customCols = company.customAccountColumns || [];

                  return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm">
                      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
                          <div>
                            <h4 className="font-bold text-sm flex items-center gap-2">
                              <span> Análisis Contables - Línea #{targetIdx + 1}</span>
                              {lineAcc && (
                                <span className="bg-indigo-500/30 text-indigo-200 text-xs px-2 py-0.5 rounded font-mono border border-indigo-400/40">
                                  {lineAcc.code}
                                </span>
                              )}
                            </h4>
                            <p className="text-xs text-slate-300 mt-0.5 font-medium">
                              {lineAcc ? lineAcc.name : 'Cuenta no seleccionada'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingAnalysisLineIdx(null)}
                            className="text-slate-400 hover:text-white text-lg font-bold"
                          >
                            ✕
                          </button>
                        </div>

                        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                          {/* Account requirements summary bar */}
                          {lineAcc ? (
                            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                              <span className="font-bold text-slate-700 block">Exigencias según Plan de Cuentas:</span>
                              <div className="flex flex-wrap gap-1.5">
                                {lineAcc.requiereAuxiliarRUT ? <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded font-semibold"> Exige Auxiliar / RUT</span> : null}
                                {lineAcc.requiereDocumento ? <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded font-semibold"> Exige N° Documento</span> : null}
                                {lineAcc.requiereCentroCosto ? <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded font-semibold"> Exige Centro de Costos</span> : null}
                                {lineAcc.requiereConciliacionBancaria ? <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-semibold"> Exige Banco / Cheque</span> : null}
                                {lineAcc.requiereVencimiento ? <span className="px-2 py-0.5 bg-purple-100 text-purple-800 rounded font-semibold"> Exige Fecha Vencimiento</span> : null}
                                {lineAcc.requiereItemGasto ? <span className="px-2 py-0.5 bg-orange-100 text-orange-800 rounded font-semibold"> Exige Ítem Gasto</span> : null}
                                {lineAcc.requiereProyecto ? <span className="px-2 py-0.5 bg-teal-100 text-teal-800 rounded font-semibold"> Exige Proyecto</span> : null}
                                {lineAcc.requiereProducto ? <span className="px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded font-semibold"> Exige Producto</span> : null}
                                {customCols.map(col => {
                                  if (isCustomAnalysisRequired(lineAcc, col)) {
                                    return <span key={col} className="px-2 py-0.5 bg-slate-200 text-slate-800 rounded font-semibold"> Exige {col}</span>;
                                  }
                                  return null;
                                })}
                                {!lineAcc.requiereAuxiliarRUT && !lineAcc.requiereDocumento && !lineAcc.requiereCentroCosto && !lineAcc.requiereConciliacionBancaria && !lineAcc.requiereVencimiento && !lineAcc.requiereItemGasto && !lineAcc.requiereProyecto && !lineAcc.requiereProducto && (
                                  <span className="text-slate-500 italic">Esta cuenta no tiene análisis configurados como obligatorios. Puedes ingresarlos de forma opcional.</span>
                                )}
                              </div>
                            </div>
                          ) : null}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* 1. Auxiliar RUT & Selector */}
                            <div className="sm:col-span-2 p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                              <label className="font-bold text-slate-800 flex items-center gap-1.5">
                                <span> Auxiliar / RUT</span>
                                {lineAcc?.requiereAuxiliarRUT && <span className="text-rose-600 font-bold">* (Obligatorio)</span>}
                              </label>
                              <SearchableAuxiliarySelect
                                auxiliaries={auxiliaries}
                                valueRut={currentLine.auxiliaryRut || ''}
                                valueName={currentLine.auxiliaryName || ''}
                                onSelect={(selAux) => {
                                  const newLines = [...voucherForm.lines];
                                  const curLine = newLines[targetIdx];
                                  newLines[targetIdx] = {
                                    ...curLine,
                                    auxiliaryRut: selAux.rut,
                                    auxiliaryName: selAux.name,
                                    costCenter: curLine.costCenter || selAux.defaultCostCenter || undefined,
                                    expenseItem: curLine.expenseItem || selAux.defaultExpenseItem || undefined,
                                    project: curLine.project || selAux.defaultProject || undefined,
                                    product: curLine.product || selAux.defaultProduct || undefined,
                                    gloss: (!curLine.gloss || curLine.gloss === voucherForm.gloss) && selAux.defaultGloss 
                                      ? selAux.defaultGloss 
                                      : curLine.gloss
                                  };
                                  setVoucherForm({ ...voucherForm, lines: newLines });
                                }}
                                onManualRutChange={(rut) => {
                                  const newLines = [...voucherForm.lines];
                                  newLines[targetIdx] = { ...newLines[targetIdx], auxiliaryRut: rut };
                                  setVoucherForm({ ...voucherForm, lines: newLines });
                                }}
                                onManualNameChange={(name) => {
                                  const newLines = [...voucherForm.lines];
                                  newLines[targetIdx] = { ...newLines[targetIdx], auxiliaryName: name };
                                  setVoucherForm({ ...voucherForm, lines: newLines });
                                }}
                                required={Boolean(lineAcc?.requiereAuxiliarRUT)}
                                placeholder="Digitar RUT o Nombre para buscar..."
                              />
                            </div>

                            {/* 2. Documento Referencia / No SII */}
                            <div>
                              <div className="flex justify-between items-center mb-1">
                                <label className="font-bold text-slate-800 block">
                                   N° Documento / Ref DTE
                                  {lineAcc?.requiereDocumento && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                                </label>
                                {nonSiiDocTypes.length > 0 && (
                                  <select
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        const docObj = nonSiiDocTypes.find(d => d.code === e.target.value);
                                        const prefix = docObj ? `${docObj.code} ` : '';
                                        const curVal = currentLine.documentRef || '';
                                        const newVal = curVal.includes(' ') ? `${prefix}${curVal.split(' ').slice(1).join(' ')}` : `${prefix}${curVal}`;
                                        const newLines = [...voucherForm.lines];
                                        newLines[targetIdx] = { ...newLines[targetIdx], documentRef: newVal.trim() };
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }
                                    }}
                                    className="border border-slate-300 p-0.5 rounded text-[11px] bg-slate-50 text-slate-700 max-w-[150px]"
                                  >
                                    <option value="">Tipo Doc no SII...</option>
                                    {nonSiiDocTypes.map(d => (
                                      <option key={d.id} value={d.code}>{d.code} - {d.name}</option>
                                    ))}
                                  </select>
                                )}
                              </div>
                              <input
                                type="text"
                                placeholder="Ej. FAC 1023, BOL 554, ND 12"
                                value={currentLine.documentRef || ''}
                                onChange={(e) => {
                                  const newLines = [...voucherForm.lines];
                                  newLines[targetIdx] = { ...newLines[targetIdx], documentRef: e.target.value };
                                  setVoucherForm({ ...voucherForm, lines: newLines });
                                }}
                                className={`border p-2 w-full rounded font-mono ${lineAcc?.requiereDocumento && !currentLine.documentRef ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                              />
                            </div>

                            {/* 3. Centro de Costos */}
                            <div>
                              <label className="font-bold text-slate-800 block mb-1">
                                 Centro de Costos
                                {lineAcc?.requiereCentroCosto && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                              </label>
                              {costCenters.length > 0 ? (
                                <select
                                  value={currentLine.costCenter || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], costCenter: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereCentroCosto && !currentLine.costCenter ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                >
                                  <option value="">-- Seleccionar Centro de Costos --</option>
                                  {costCenters.map(cc => (
                                    <option key={cc.id} value={cc.code}>
                                      {cc.code} - {cc.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Ej. ADMINISTRACION, VENTAS"
                                  value={currentLine.costCenter || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], costCenter: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereCentroCosto && !currentLine.costCenter ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                />
                              )}
                            </div>

                            {/* 4. Ref. Bancaria / N° Cheque */}
                            <div>
                              <label className="font-bold text-slate-800 block mb-1">
                                 Ref Bancaria / N° Cheque / Cartola
                                {lineAcc?.requiereConciliacionBancaria && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                              </label>
                              <input
                                type="text"
                                placeholder="Ej. TRF 98123, CHQ 00192"
                                value={currentLine.bankDocRef || ''}
                                onChange={(e) => {
                                  const newLines = [...voucherForm.lines];
                                  newLines[targetIdx] = { ...newLines[targetIdx], bankDocRef: e.target.value };
                                  setVoucherForm({ ...voucherForm, lines: newLines });
                                }}
                                className={`border p-2 w-full rounded font-mono ${lineAcc?.requiereConciliacionBancaria && !currentLine.bankDocRef ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                              />
                            </div>

                            {/* 5. Fecha de Vencimiento */}
                            <div>
                              <div className="flex justify-between items-center mb-1">
                                <label className="font-bold text-slate-800">
                                   Fecha de Vencimiento
                                  {lineAcc?.requiereVencimiento && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                                </label>
                                {voucherForm.date && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      try {
                                        const parts = voucherForm.date.split('-');
                                        if (parts.length === 3) {
                                          const dt = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                                          dt.setDate(dt.getDate() + 30);
                                          const calculated = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                                          const newLines = [...voucherForm.lines];
                                          newLines[targetIdx] = { ...newLines[targetIdx], dueDate: calculated };
                                          setVoucherForm({ ...voucherForm, lines: newLines });
                                        }
                                      } catch {}
                                    }}
                                    className="text-[11px] text-indigo-600 hover:text-indigo-800 hover:underline font-medium"
                                  >
                                    +30 días emisión ({voucherForm.date})
                                  </button>
                                )}
                              </div>
                              <input
                                type="date"
                                value={currentLine.dueDate || ''}
                                onChange={(e) => {
                                  const newLines = [...voucherForm.lines];
                                  newLines[targetIdx] = { ...newLines[targetIdx], dueDate: e.target.value };
                                  setVoucherForm({ ...voucherForm, lines: newLines });
                                }}
                                className={`border p-2 w-full rounded ${lineAcc?.requiereVencimiento && !currentLine.dueDate ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                              />
                            </div>

                            {/* 6. Ítem de Gasto */}
                            <div>
                              <label className="font-bold text-slate-800 block mb-1">
                                 Ítem de Gasto
                                {lineAcc?.requiereItemGasto && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                              </label>
                              {expenseItems.length > 0 ? (
                                <select
                                  value={currentLine.expenseItem || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], expenseItem: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereItemGasto && !currentLine.expenseItem ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                >
                                  <option value="">-- Seleccionar Ítem de Gasto --</option>
                                  {expenseItems.map(item => (
                                    <option key={item.id} value={item.code}>
                                      {item.code} - {item.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Ej. ARRIENDOS, COMBUSTIBLES"
                                  value={currentLine.expenseItem || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], expenseItem: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereItemGasto && !currentLine.expenseItem ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                />
                              )}
                            </div>

                            {/* 7. Proyecto */}
                            <div>
                              <label className="font-bold text-slate-800 block mb-1">
                                 Proyecto / Obra
                                {lineAcc?.requiereProyecto && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                              </label>
                              {projects.length > 0 ? (
                                <select
                                  value={currentLine.project || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], project: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereProyecto && !currentLine.project ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                >
                                  <option value="">-- Seleccionar Proyecto --</option>
                                  {projects.map(p => (
                                    <option key={p.id} value={p.code}>
                                      {p.code} - {p.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Ej. OBRA COSTANERA, PROYECTO A"
                                  value={currentLine.project || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], project: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereProyecto && !currentLine.project ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                />
                              )}
                            </div>

                            {/* 8. Producto */}
                            <div>
                              <label className="font-bold text-slate-800 block mb-1">
                                 Producto / Servicio
                                {lineAcc?.requiereProducto && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                              </label>
                              {products.length > 0 ? (
                                <select
                                  value={currentLine.product || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], product: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereProducto && !currentLine.product ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                >
                                  <option value="">-- Seleccionar Producto --</option>
                                  {products.map(p => (
                                    <option key={p.id} value={p.code}>
                                      {p.code} - {p.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  placeholder="Ej. MERCADERIA TIPO A"
                                  value={currentLine.product || ''}
                                  onChange={(e) => {
                                    const newLines = [...voucherForm.lines];
                                    newLines[targetIdx] = { ...newLines[targetIdx], product: e.target.value };
                                    setVoucherForm({ ...voucherForm, lines: newLines });
                                  }}
                                  className={`border p-2 w-full rounded ${lineAcc?.requiereProducto && !currentLine.product ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                />
                              )}
                            </div>

                            {/* 9. Dynamic Custom Analyses */}
                            {customCols.map(col => {
                              const isReq = isCustomAnalysisRequired(lineAcc, col);
                              const val = currentLine.customAnalyses?.[col] || '';
                              const colItems = customAnalysisItems.filter(item => (item.analysisColumnName === col || (item as any).analysisName === col) && item.estado !== 'Inactivo');

                              return (
                                <div key={col}>
                                  <label className="font-bold text-slate-800 block mb-1">
                                     {col}
                                    {isReq && <span className="text-rose-600 font-bold ml-1">* (Obligatorio)</span>}
                                  </label>
                                  {colItems.length > 0 ? (
                                    <select
                                      value={val}
                                      onChange={(e) => {
                                        const newLines = [...voucherForm.lines];
                                        const updatedCustom = { ...(newLines[targetIdx].customAnalyses || {}), [col]: e.target.value };
                                        newLines[targetIdx] = { ...newLines[targetIdx], customAnalyses: updatedCustom };
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }}
                                      className={`border p-2 w-full rounded ${isReq && !val ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                    >
                                      <option value="">-- Seleccionar {col} --</option>
                                      {colItems.map(item => (
                                        <option key={item.id} value={item.code}>
                                          {item.code} - {item.name}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      placeholder={`Valor para ${col}...`}
                                      value={val}
                                      onChange={(e) => {
                                        const newLines = [...voucherForm.lines];
                                        const updatedCustom = { ...(newLines[targetIdx].customAnalyses || {}), [col]: e.target.value };
                                        newLines[targetIdx] = { ...newLines[targetIdx], customAnalyses: updatedCustom };
                                        setVoucherForm({ ...voucherForm, lines: newLines });
                                      }}
                                      className={`border p-2 w-full rounded ${isReq && !val ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300 bg-white'}`}
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
                          <button
                            type="button"
                            onClick={() => {
                              const lineToDistribute = targetIdx;
                              setEditingAnalysisLineIdx(null);
                              setDistributingLineIdx(lineToDistribute);
                            }}
                            className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5"
                          >
                            <span>Distribuir esta Línea (CC / Gastos / Cuentas)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAnalysisLineIdx(null)}
                            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm"
                          >
                            ✓ Listo / Aplicar Análisis
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

      {/* TAB: LIBRO DIARIO */}
      {pestanaViva('libroDiario') && <PestanaViva visible={activeTab === 'libroDiario'}>{(
        <LibroDiarioView
          studyId={studyId}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          fiscalYears={fiscalYears}
          onViewVoucher={handleOpenVoucherModal}
          onEditVoucher={handleOpenEditVoucher}
          onFixCeecVouchers={handleAutoFixCeecVouchers}
        />
      )}</PestanaViva>}

      {/* TAB: LIBRO MAYOR */}
      {pestanaViva('libroMayor') && <PestanaViva visible={activeTab === 'libroMayor'}>{(
        <LibroMayorView
          studyId={studyId}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          fiscalYears={fiscalYears}
          onViewVoucher={handleOpenVoucherModal}
        />
      )}</PestanaViva>}

      {/* TAB: BALANCE DE 8 COLUMNAS */}
      {pestanaViva('balance8') && <PestanaViva visible={activeTab === 'balance8'}>{(
        <Balance8ColumnasView
          onOpenVoucher={(v) => handleOpenVoucherModal(v)}
          periodoGlobal={periodosPorPestana['balance8'] ?? selectedRcvPeriod}
          onCambiarPeriodoGlobal={(p: string) => setPeriodosPorPestana(prev => ({ ...prev, balance8: p }))}
          studyId={studyId}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          fiscalYears={fiscalYears}
          onFixCeecVouchers={handleAutoFixCeecVouchers}
          puedeCompensar={!isAnalyst && !isReadOnly}
          onNavigateToLibroDiario={() => {
            setActiveTab('libroDiario');
            setActiveRibbonGroup('FINANZAS');
          }}
          onOpenAuditor={() => {
            setActiveTab('auditorEstadosFinancieros');
            setActiveRibbonGroup('INDICADORES');
          }}
        />
      )}</PestanaViva>}

      {/* TAB: BALANCE CLASIFICADO IFRS */}
      {pestanaViva('balanceIFRS') && <PestanaViva visible={activeTab === 'balanceIFRS'}>{(
        <BalanceIFRSView
          onOpenVoucher={(v) => handleOpenVoucherModal(v)}
          periodoGlobal={periodosPorPestana['balanceIFRS'] ?? selectedRcvPeriod}
          onCambiarPeriodoGlobal={(p: string) => setPeriodosPorPestana(prev => ({ ...prev, balanceIFRS: p }))}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          fiscalYears={fiscalYears}
          costCenters={costCenters}
          expenseItems={expenseItems}
          onOpenAuditor={() => {
            setActiveTab('auditorEstadosFinancieros');
            setActiveRibbonGroup('INDICADORES');
          }}
          onOpenEstadoResultados={() => {
            handleOpenModuleInTab('estadoResultados');
          }}
        />
      )}</PestanaViva>}

      {/* TAB: ANALISIS DE AUXILIARES */}
      {pestanaViva('analisisAuxiliares') && <PestanaViva visible={activeTab === 'analisisAuxiliares'}>{(
        <AuxiliarView
          studyId={studyId}
          company={company}
          accounts={accounts}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          activa={activeTab === 'analisisAuxiliares'}
          soloLectura={isReadOnly}
          onOpenVoucher={handleOpenVoucherModal}
          onVouchersUpdated={fetchData}
          onCompensarDetalle={c => { setClaseCompensar(c); handleOpenModuleInTab('analisisCuentas'); }}
        />
      )}</PestanaViva>}

      {/* TAB: ANALISIS DE CUENTAS */}
      {pestanaViva('analisisCuentas') && <PestanaViva visible={activeTab === 'analisisCuentas'}>{(
        <AnalisisCuentasView
          claseInicial={claseCompensar}
          activa={activeTab === 'analisisCuentas'}
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          onVouchersUpdated={fetchData}
          onOpenVoucher={handleOpenVoucherModal}
          costCenters={costCenters as any}
          expenseItems={expenseItems as any}
        />
      )}</PestanaViva>}

      {/* TAB: PLANILLA DINÁMICA DE CONSULTAS & COMPENSACIÓN */}
      {pestanaViva('planillaConsultas') && <PestanaViva visible={activeTab === 'planillaConsultas'}>{(
        <PlanillaConsultasDinamicasView
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          costCenters={costCenters}
          expenseItems={expenseItems}
          projects={projects}
          products={products}
          onVouchersUpdated={fetchData}
          onOpenVoucher={handleOpenVoucherModal}
          onBackToTraditionalAnalysis={() => setActiveTab('analisisCuentas')}
        />
      )}</PestanaViva>}

      {/* TAB: TABLERO ANALITICO HUD (POWER PIVOT & BI) */}
      {pestanaViva('analyticsHud') && <PestanaViva visible={activeTab === 'analyticsHud'}>{(
        <AnalyticsHudDashboard
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          auxiliaries={auxiliaries}
          costCenters={costCenters}
          onOpenVoucherDetail={handleOpenVoucherModal}
          onClose={() => setActiveTab('home')}
        />
      )}</PestanaViva>}

      {pestanaViva('informeCentroCosto') && <PestanaViva visible={activeTab === 'informeCentroCosto'}>{(
        <InformeCentroCostoView company={company} vouchers={vouchers} accounts={accounts} costCenters={costCenters} expenseItems={expenseItems} projects={projects} products={products} defaultYear={selectedYear} />
      )}</PestanaViva>}

      {/* TAB: REPORTES ANALITICOS Y MATRIZ DINAMICA */}
      {pestanaViva('reportesAnaliticos') && <PestanaViva visible={activeTab === 'reportesAnaliticos'}>{(
        <ReportesAnaliticosView
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          costCenters={costCenters}
          expenseItems={expenseItems}
          projects={projects}
          products={products}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          customAnalysisItems={customAnalysisItems}
          customAccountColumns={company.customAccountColumns || []}
          fiscalYears={fiscalYears}
          defaultYear={selectedYear}
          isReadOnly={isReadOnly}
        />
      )}</PestanaViva>}

      {/* TAB: ESTADO DE RESULTADOS */}
      {pestanaViva('estadoResultados') && <PestanaViva visible={activeTab === 'estadoResultados'}>{(
        <EstadoResultadosView
          onOpenVoucher={(v) => handleOpenVoucherModal(v)}
          periodoGlobal={periodosPorPestana['estadoResultados'] ?? selectedRcvPeriod}
          onCambiarPeriodoGlobal={(p: string) => setPeriodosPorPestana(prev => ({ ...prev, estadoResultados: p }))}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          fiscalYears={fiscalYears}
          onOpenAuditor={() => {
            setActiveTab('auditorEstadosFinancieros');
            setActiveRibbonGroup('INDICADORES');
          }}
          onOpenBalanceIFRS={() => {
            handleOpenModuleInTab('balanceIFRS');
          }}
        />
      )}</PestanaViva>}

      {/* TAB: AUDITOR DE ESTADOS FINANCIEROS */}
      {pestanaViva('auditorEstadosFinancieros') && <PestanaViva visible={activeTab === 'auditorEstadosFinancieros'}>{(
        <AuditorEstadosFinancierosView
          studyId={studyId}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          fiscalYears={fiscalYears}
          auxiliaries={auxiliaries}
          bankReconciliations={bankReconciliations}
          onNavigateTab={(tab) => {
            setActiveTab(tab as any);
            if (tab === 'vouchers' || tab === 'libroDiario' || tab === 'libroMayor' || tab === 'balance8' || tab === 'analisisCuentas' || tab === 'analisisAuxiliares') {
              setActiveRibbonGroup('FINANZAS');
            } else if (tab === 'indicadoresFinancieros' || tab === 'informeMensual' || tab === 'balanceIFRS' || tab === 'estadoResultados' || tab === 'flujoDeCaja') {
              setActiveRibbonGroup('INDICADORES');
            } else if (tab === 'conciliacionBancaria' || tab === 'nominasPago' || tab === 'cobranza') {
              setActiveRibbonGroup('TESORERIA');
            } else if (tab === 'employees' || tab === 'liquidaciones') {
              setActiveRibbonGroup('PERSONAL');
            }
          }}
        />
      )}</PestanaViva>}

      {/* TAB: INDICADORES FINANCIEROS Y KPIS */}
      {pestanaViva('indicadoresFinancieros') && <PestanaViva visible={activeTab === 'indicadoresFinancieros'}>{(
        isAnalyst ? (
          <div className="bg-amber-50 border border-amber-300 p-8 rounded-xl text-center text-amber-900 max-w-xl mx-auto my-8 shadow-xs">
            <div className="text-3xl mb-2">🔒</div>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-1">Módulo Restringido</h3>
            <p className="text-xs text-amber-700">El perfil de Analista tiene restringido el acceso a la visualización de Indicadores Financieros y KPIs de la empresa.</p>
          </div>
        ) : (
          <IndicadoresFinancierosView
            onOpenVoucher={(v) => handleOpenVoucherModal(v)}
            company={company}
            vouchers={vouchers}
            accounts={accounts}
            fiscalYears={fiscalYears}
            bankReconciliations={bankReconciliations}
            rcvDocuments={rcvDocuments}
            auxiliaries={auxiliaries}
            costCenters={costCenters}
            expenseItems={expenseItems}
            canConfigureKpis={currentUserRole === UserRole.SUPER_USER || currentUserRole === UserRole.STUDY_ADMIN || currentUserRole === UserRole.ACCOUNTANT}
          />
        )
      )}</PestanaViva>}

      {/* TAB: EMPLEADOS Y CONTRATOS */}
      {pestanaViva('employees') && <PestanaViva visible={activeTab === 'employees'}>{(
        <EmployeesView
          studyId={studyId}
          projects={projects}
          companyId={company.id}
          employees={employees}
          costCenters={costCenters}
          onSaveEmployee={handleSaveEmployee}
          onDeleteEmployee={handleDeleteEmployee}
          companyName={company.name}
          companyRut={company.rut}
          companyAddress={company.address}
          payrollSlips={payrollSlips}
          initialSubTab={employeeSubTab}
          onSubTabChange={(st) => setEmployeeSubTab(st)}
          onNavigateToPayroll={(pTab) => {
            if (pTab) setPayrollTab(pTab as any);
            setActiveTab('liquidaciones');
          }}
          onOpenCertificadosSii={(type) => {
            setSiiCertModalType(type);
            setShowSiiCertModal(true);
          }}
        />
      )}</PestanaViva>}

      {/* TAB: LIQUIDACIONES Y PREVIRED */}
      {pestanaViva('alertas') && <PestanaViva visible={activeTab === 'alertas'}>{(
        <AlertasView alertas={alertasEmpresa} empresa={{ name: company.name, rut: company.rut }} onOpenModule={(id) => handleOpenModuleInTab(id as any)} />
      )}</PestanaViva>}
      {pestanaViva('consolidacion') && <PestanaViva visible={activeTab === 'consolidacion'}>{(
        <ConsolidacionView studyId={studyId} company={company} auxiliares={auxiliaries} />
      )}</PestanaViva>}
      {pestanaViva('equipoAgentes') && <PestanaViva visible={activeTab === 'equipoAgentes'}>{(
        <EquipoAgentesView
          studyId={studyId}
          company={company}
          employees={employees}
          vouchers={vouchers}
          accounts={accounts}
          rcvDocuments={rcvDocuments}
          payrollSlips={payrollSlips}
          rcvParams={rcvParams as any}
          auxiliaries={auxiliaries}
          puedeRevisar={currentUserRole === UserRole.SUPER_USER || currentUserRole === UserRole.STUDY_ADMIN || currentUserRole === UserRole.ACCOUNTANT}
          usuario={currentUserEmail || ''}
          onAbrirModulo={(m) => handleOpenModuleInTab(m as any)}
        />
      )}</PestanaViva>}
      {pestanaViva('vitrinaInformes') && <PestanaViva visible={activeTab === 'vitrinaInformes'}>{(
        <VitrinaInformesView
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          rcvDocuments={rcvDocuments}
          auxiliaries={auxiliaries}
          puedeConfigurar={currentUserRole === UserRole.SUPER_USER || currentUserRole === UserRole.STUDY_ADMIN || currentUserRole === UserRole.ACCOUNTANT}
          onAbrirModulo={(m) => handleOpenModuleInTab(m)}
        />
      )}</PestanaViva>}
      {pestanaViva('presupuesto') && <PestanaViva visible={activeTab === 'presupuesto'}>{(
        <PresupuestoView studyId={studyId} companyId={company.id} vouchers={vouchers} accounts={accounts} />
      )}</PestanaViva>}
      {pestanaViva('pagoRemuneraciones') && <PestanaViva visible={activeTab === 'pagoRemuneraciones'}>{(
        <PagoRemuneracionesView
          studyId={studyId}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          sueldosPorPagarAccountId={(rcvParams as any)?.sueldosPorPagarAccountId}
          onRegistrado={() => fetchData()}
          onOpenVoucher={(id) => handleOpenVoucherModal(id)}
        />
      )}</PestanaViva>}
      {pestanaViva('rentabilidadProyectos') && <PestanaViva visible={activeTab === 'rentabilidadProyectos'}>{(
        <RentabilidadProyectosView vouchers={vouchers} accounts={accounts} projects={projects} costCenters={costCenters} onOpenModule={(id) => handleOpenModuleInTab(id as any)} />
      )}</PestanaViva>}
      {pestanaViva('cuentaPersonal') && <PestanaViva visible={activeTab === 'cuentaPersonal'}>{(
        <CuentaPersonalView
          studyId={studyId}
          companyId={company.id}
          vouchers={vouchers}
          accounts={accounts}
          employees={employees}
          cuentaControlId={(rcvParams as any)?.anticiposPersonalAccountId}
          onElegirCuentaControl={async (id) => { await handleSaveMasterAccountingParams({ ...(rcvParams || {}), anticiposPersonalAccountId: id } as any); }}
          onActualizado={() => fetchData()}
          onOpenVoucher={(id) => handleOpenVoucherModal(id)}
        />
      )}</PestanaViva>}
      {pestanaViva('liquidaciones') && <PestanaViva visible={activeTab === 'liquidaciones'}>{(
        <LiquidacionSueldosView
          studyId={studyId}
          companyId={company.id}
          companyName={company.name}
          companyRut={company.rut}
          companyAddress={company.address}
          companyGiro={company.giro}
          employees={employees}
          accounts={accounts}
          costCenters={costCenters}
          vouchers={vouchers}
          masterParams={rcvParams as any}
          onSavePayrollSlips={handleSavePayrollSlips}
          onResetPayrollSlips={handleResetPayrollSlips}
          onCentralizePayrollVoucher={handleCentralizePayrollVoucher}
          onSaveMasterParams={async (patch) => { await setDoc(doc(companyRef, 'config', 'rcvParams'), patch, { merge: true }); }}
          onNavigateToLibroDiario={(vId) => setActiveTab('libroDiario')}
          onOpenVoucher={handleOpenVoucherModal}
          savedSlips={payrollSlips}
          initialTab={payrollTab}
          onTabChange={(t) => setPayrollTab(t)}
          defaultYear={selectedYear}
          defaultMonth={parseInt((selectedRcvPeriod || '2025-01').split('-')[1], 10) || 1}
          onNavigateToEmployees={(eTab) => {
            if (eTab) setEmployeeSubTab(eTab as any);
            setActiveTab('employees');
          }}
        />
      )}</PestanaViva>}

      {/* TAB: NÓMINAS DE PAGO */}
      {pestanaViva('nominasPago') && <PestanaViva visible={activeTab === 'nominasPago'}>{(
        <NominasPagoView
          studyId={studyId}
          company={company}
          accounts={accounts}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          onVouchersUpdated={fetchData}
          rcvParams={rcvParams as any}
        />
      )}</PestanaViva>}

      {/* TAB: COBRANZA */}
      {pestanaViva('cobranza') && <PestanaViva visible={activeTab === 'cobranza'}>{(
        <CobranzaView
          studyId={studyId}
          company={company}
          accounts={accounts}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          onVouchersUpdated={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB: FLUJO DE CAJA REAL */}
      {pestanaViva('flujoDeCaja') && <PestanaViva visible={activeTab === 'flujoDeCaja'}>{(
        <FlujoDeCajaView
          studyId={studyId}
          company={company}
          vouchers={vouchers}
          accounts={accounts}
          fiscalYears={fiscalYears}
          rcvDocuments={rcvDocuments}
        />
      )}</PestanaViva>}

      {/* TAB: CONCILIACIÓN BANCARIA (Se mantiene montado para preservar el trabajo en progreso al navegar por las pestañas) */}
      <div className={activeTab === 'conciliacionBancaria' ? 'block' : 'hidden'}>
        <ConciliacionBancariaView
          periodoGlobal={periodosPorPestana['conciliacionBancaria'] ?? selectedRcvPeriod}
          onCambiarPeriodoGlobal={(p: string) => setPeriodosPorPestana(prev => ({ ...prev, conciliacionBancaria: p }))}
           isEmbedded={true}
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          costCenters={costCenters}
          expenseItems={expenseItems}
          projects={projects}
          products={products as unknown as ProductMaster[]}
          customAnalysisItems={customAnalysisItems}
          onVouchersUpdated={fetchData}
          onOpenVoucher={handleOpenVoucherModal}
          onClose={() => setActiveTab('home')}
        />
      </div>

      {/* TAB: LIBRO BANCO & CARTOLA COLABORATIVA */}
      {pestanaViva('libroBancoColaborativo') && <PestanaViva visible={activeTab === 'libroBancoColaborativo'}>{(
        <LibroBancoColaborativoView
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          auxiliaries={auxiliaries}
          rcvDocuments={rcvDocuments}
          bankReconciliations={bankReconciliations}
          currentUserRole={currentUserRole}
          mode="CONTADOR"
          onVouchersUpdated={fetchData}
          onNavigateToConciliacion={() => setActiveTab('conciliacionBancaria')}
          onClose={() => setActiveTab('home')}
        />
      )}</PestanaViva>}

      {/* TAB: CARGA MASIVA COMPROBANTES */}
      {pestanaViva('cargaMasiva') && <PestanaViva visible={activeTab === 'cargaMasiva'}>{(
        <CargaMasivaComprobantesView
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          onVouchersUpdated={fetchData}
          onNavigateTab={(tab) => setActiveTab(tab as any)}
        />
      )}</PestanaViva>}

      {/* TAB: FORMULARIO 29 MENSUAL */}
      {pestanaViva('formulario29') && <PestanaViva visible={activeTab === 'formulario29'}>{(
        <Formulario29View
          payrollSlips={payrollSlips}
          recuperaDiesel={Boolean(rcvParams?.recuperaDiesel)}
          studyId={studyId}
          company={company}
          accounts={accounts}
          rcvDocuments={rcvDocuments}
          vouchers={vouchers}
          fiscalYears={fiscalYears}
          onVouchersUpdated={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB: PLANTILLAS Y CARGAS MASIVAS (PLAN DE CUENTAS, AUXILIARES, ETC) */}
      {pestanaViva('plantillasCarga') && <PestanaViva visible={activeTab === 'plantillasCarga'}>{(
        <PlantillasYCargaMasivaView
          studyId={studyId}
          company={company}
          accounts={accounts}
          auxiliaries={auxiliaries}
          onRefreshData={fetchData}
        />
      )}</PestanaViva>}

      {pestanaViva('informeMensual') && <PestanaViva visible={activeTab === 'informeMensual'}>{(
        <InformeMensualView studyId={studyId} company={company} accounts={accounts} vouchers={vouchers} canEdit={!isReadOnly} />
      )}</PestanaViva>}

      {pestanaViva('cierreAnio') && <PestanaViva visible={activeTab === 'cierreAnio'}>{(
        <CierreAperturaAnioView studyId={studyId} company={company} accounts={accounts} vouchers={vouchers} fiscalYears={fiscalYears} onVouchersUpdated={fetchData} />
      )}</PestanaViva>}

      {pestanaViva('importacionInteligente') && <PestanaViva visible={activeTab === 'importacionInteligente'}>{(
        <ImportacionInteligenteView studyId={studyId} company={company} accounts={accounts} centrosCosto={costCenters.map((c: any) => ({ code: c.code, name: c.name }))} itemsGasto={expenseItems.map((c: any) => ({ code: c.code, name: c.name }))} employees={employees} payrollSlips={payrollSlips} onGuardarLiquidaciones={handleSavePayrollSlips} />
      )}</PestanaViva>}

      {/* TAB: EMISIÓN DIRECTA DTE (FACTURADOR SII) */}
      {pestanaViva('emisionDte') && <PestanaViva visible={activeTab === 'emisionDte'}>{(
        <EmisionDteView
          studyId={studyId}
          company={company}
          auxiliaries={auxiliaries}
          accounts={accounts}
          vouchers={vouchers}
          onRefreshData={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB: TABLAS Y CATÁLOGOS MAESTROS DE ANÁLISIS */}
      {pestanaViva('tablasAnalisis') && <PestanaViva visible={activeTab === 'tablasAnalisis'}>{(
        <TablasAnalisisMasterView
          studyId={studyId}
          company={company}
          isReadOnly={isAnalyst}
          costCenters={costCenters}
          expenseItems={expenseItems}
          nonSiiDocTypes={nonSiiDocTypes}
          projects={projects}
          products={products as unknown as ProductMaster[]}
          customAnalysisItems={customAnalysisItems}
          onRefreshData={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB: CONTROL DE FOLIOS Y TIMBRAJE SII */}
      {pestanaViva('controlFolios') && <PestanaViva visible={activeTab === 'controlFolios'}>{(
        <SiiFolioControlView
          studyId={studyId}
          company={company}
          isReadOnly={isAnalyst}
        />
      )}</PestanaViva>}

      {/* TAB: CATÁLOGO DE PRODUCTOS & SERVICIOS */}
      {pestanaViva('productsServices') && <PestanaViva visible={activeTab === 'productsServices'}>{(
        <ProductsServicesView
          companyId={company.id}
          companyName={company.name}
          accounts={accounts}
          costCenters={costCenters}
          expenseItems={expenseItems}
          products={products}
          warehouses={warehouses}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={handleDeleteProduct}
          onProductsChange={() => fetchData()}
          isReadOnly={isAnalyst || isReadOnly}
        />
      )}</PestanaViva>}

      {/* TAB: OPERATIVA COMERCIAL ERP (COMPRAS & VENTAS) */}
      {pestanaViva('operativaComercial') && <PestanaViva visible={activeTab === 'operativaComercial'}>{(
        <OperativaComercialView
          companyId={company.id}
          companyName={company.name}
          companyRut={company.rut}
          products={products}
          accounts={accounts}
          auxiliaries={auxiliaries}
          costCenters={costCenters}
          expenseItems={expenseItems}
          commercialDocs={commercialDocuments}
          warehouses={warehouses}
          onSaveDocument={(docData, movements, newVouchers) => handleSaveCommercialDocument(docData, movements, newVouchers)}
          masterParams={rcvParams as any}
          isReadOnly={isAnalyst || isReadOnly}
        />
      )}</PestanaViva>}

      {/* TAB: COMPRAS (módulo opcional) */}
      {pestanaViva('compras') && <PestanaViva visible={activeTab === 'compras'}>{(
        comprasActivo ? (
          <ComprasView
            studyId={studyId}
            company={company}
            accounts={accounts}
            auxiliaries={auxiliaries}
            products={products}
            rcvDocuments={rcvDocuments}
            currentUserEmail={currentUserEmail}
            isAdmin={isSuperUser || currentUserRole === UserRole.STUDY_ADMIN}
            isReadOnly={isAnalyst || isReadOnly}
            onCreateVoucher={crearComprobanteCompras}
            onReverseVoucher={reversarComprobanteCompras}
            onRefresh={fetchData}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
            El módulo de Compras no está habilitado para esta empresa. Se activa en el panel del estudio, ficha de la empresa → “Módulo de Compras”.
          </div>
        )
      )}</PestanaViva>}

      {/* TAB: UPGRADE CONTABLE (solo administrador del estudio con la empresa asignada) */}
      {pestanaViva('agente') && <PestanaViva visible={activeTab === 'agente'}>{(
        <UpgradeContableView
          studyId={studyId}
          company={company}
          accounts={accounts as any}
          vouchers={vouchers}
          auxiliaries={auxiliaries as any}
          costCenters={costCenters as any}
          expenseItems={expenseItems as any}
          fiscalYears={fiscalYears}
          esAdministrador={currentUserRole === UserRole.STUDY_ADMIN}
          onRefresh={fetchData}
        />
      )}</PestanaViva>}

      {/* TAB: VENTAS (módulo opcional) */}
      {pestanaViva('ventas') && <PestanaViva visible={activeTab === 'ventas'}>{(
        ventasActivo ? (
          <VentasView
            studyId={studyId}
            company={company}
            accounts={accounts}
            auxiliaries={auxiliaries}
            products={products}
            rcvDocuments={rcvDocuments}
            currentUserEmail={currentUserEmail}
            isAdmin={isSuperUser || currentUserRole === UserRole.STUDY_ADMIN}
            isReadOnly={isAnalyst || isReadOnly}
            onCreateVoucher={crearComprobanteCompras}
            onReverseVoucher={reversarComprobanteCompras}
            onRefresh={fetchData}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
            El módulo de Ventas no está habilitado para esta empresa. Se activa en el panel del estudio, ficha de la empresa → “Módulo de Ventas”.
          </div>
        )
      )}</PestanaViva>}

      {/* TAB: CONTROL DE INVENTARIO & KARDEX PMP */}
      {pestanaViva('stockKardex') && <PestanaViva visible={activeTab === 'stockKardex'}>{(
        <StockKardexView
          companyId={company.id}
          companyName={company.name}
          products={products}
          movements={inventoryMovements}
          warehouses={warehouses}
          accounts={accounts}
          vouchers={vouchers}
          masterParams={rcvParams as any}
          selectedPeriod={selectedRcvPeriod}
          onSaveMovement={handleSaveInventoryMovement}
          onCentralizeVoucher={async (voucherData) => {
            const creado = await crearComprobante(contextoContable(), {
              date: voucherData.date, gloss: voucherData.gloss, lines: voucherData.lines as VoucherLine[],
              type: voucherData.type, origin: voucherData.origin as string | undefined, extra: voucherData as Partial<Voucher>
            });
            await fetchData();
            return creado.id;
          }}
          onNavigateToLibroDiario={() => setActiveTab('libroDiario')}
          onNavigateToVoucher={(vId) => {
            const v = vouchers.find(x => x.id === vId);
            if (v) handleOpenVoucherModal(v);
            else setActiveTab('libroDiario');
          }}
          isReadOnly={isAnalyst || isReadOnly}
        />
      )}</PestanaViva>}

      {/* TAB: MAESTRO MULTI-BODEGA ERP (FASE 1) */}
      {pestanaViva('warehouses') && <PestanaViva visible={activeTab === 'warehouses'}>{(
        <WarehousesView
          companyId={company.id}
          companyName={company.name}
          warehouses={warehouses}
          products={products}
          onSaveWarehouse={handleSaveWarehouse}
          onDeleteWarehouse={handleDeleteWarehouse}
          onSetDefaultWarehouse={handleSetDefaultWarehouse}
          isReadOnly={isAnalyst || isReadOnly}
        />
      )}</PestanaViva>}

      {/* TAB: ACTIVO FIJO Y DEPRECIACIÓN DUAL (ART. 31 LIR / IFRS) */}
      {pestanaViva('activoFijo') && <PestanaViva visible={activeTab === 'activoFijo'}>{(
        <ActivoFijoView
          studyId={studyId}
          company={company}
          accounts={accounts}
          vouchers={vouchers}
          masterParams={rcvParams as any}
          periodoInicial={selectedRcvPeriod}
          onProcesarMes={async (comprobantes, motivo, anular) => {
            if (!comprobantes.length) { await anularAsientos({ studyId, companyId: company.id }, anular, motivo); await fetchData(); return []; }
            const ids = new Map(comprobantes.map(c => [c.clave, nuevoIdAsiento({ studyId, companyId: company.id })]));
            // Reversas y proceso del mes en UNA operación: Finanzas valida todo antes de grabar; si algo no cumple, no graba nada
            const r = await registrarAsientos({ studyId, companyId: company.id, maxNumeroLocal: vouchers.reduce((m, x) => Math.max(m, x.voucherNumber || 0), 0) }, comprobantes.map((c, i) => ({
              id: ids.get(c.clave),
              comprobante: {
                companyId: company.id, type: 'Traspaso', date: c.fecha, period: c.fecha.slice(0, 7), gloss: c.glosa, lines: sanitizeVoucherLines(c.lineas, accounts), status: 'Valido', origin: 'ACTIVO_FIJO',
                tipoActivoFijo: c.tipo, ...(c.reversaDe ? { reversaDe: ids.get(c.reversaDe) || c.reversaDe } : {}),
              } as any,
              reemplaza: { ids: i === comprobantes.length - 1 ? [...c.reemplaza, ...anular] : c.reemplaza, motivo },
            })));
            await fetchData();
            return r.map(x => x.voucherNumber);
          }}
          onGuardarCuenta={async (campo, accountId) => {
            await handleSaveMasterAccountingParams({ ...(rcvParams || {}), [campo]: accountId } as any);
          }}
          costCenters={costCenters}
          expenseItems={expenseItems}
          onNavigateToLibroDiario={() => setActiveTab('libroDiario')}
          onNavigateToVoucher={(vId) => {
            const v = vouchers.find(x => x.id === vId);
            if (v) handleOpenVoucherModal(v);
            else setActiveTab('libroDiario');
          }}
        />
      )}</PestanaViva>}

      {/* TAB: DECLARACIONES JURADAS SII (DDJJ RENTA) */}
      {avisoXml && (
        <div className="fixed bottom-4 right-4 z-[90] max-w-sm bg-white border border-teal-200 shadow-lg rounded-xl px-4 py-3 text-xs text-slate-700 flex items-start gap-2">
          <span className="text-teal-600 font-bold">SII</span><span className="flex-1">{avisoXml}</span>
          <button onClick={() => setAvisoXml('')} className="text-slate-400 hover:text-slate-700">✕</button>
        </div>
      )}
      {pestanaViva('rentaAnual') && <PestanaViva visible={activeTab === 'rentaAnual'}>{(
        // Renta anual (RLI, CPT, IDPC) es una obligación de toda empresa: incluida para todos (decisión 07/12/2026)
        <RentaAnualView studyId={studyId} company={company} accounts={accounts} vouchers={vouchers} soloLectura={isReadOnly} />
      )}</PestanaViva>}

      {pestanaViva('registrosRes19') && <PestanaViva visible={activeTab === 'registrosRes19'}>{(
        <RegistrosRes19View studyId={studyId} company={company} soloLectura={isReadOnly} />
      )}</PestanaViva>}

      {pestanaViva('gestRta') && <PestanaViva visible={activeTab === 'gestRta'}>{(
        gestRtaActivoEmpresa ? (
          <GestRtaView studyId={studyId} company={company} accounts={accounts} vouchers={vouchers} rcvDocuments={rcvDocuments} payrollSlips={payrollSlips} rcvParams={rcvParams} soloLectura={isReadOnly} />
        ) : (
          <div className="p-8 max-w-xl text-sm text-slate-600">Gest_Rta es un módulo adicional. Este estudio o esta empresa no lo tiene habilitado; consulta con el administrador.</div>
        )
      )}</PestanaViva>}

      {pestanaViva('ddjj') && <PestanaViva visible={activeTab === 'ddjj'}>{(
        <DeclaracionesJuradasView
          studyId={studyId}
          company={company}
          employees={employees}
          savedSlips={payrollSlips}
          rcvDocuments={rcvDocuments}
          accounts={accounts}
          vouchers={vouchers}
        />
      )}</PestanaViva>}

      {/* TAB: RENDICIONES DE GASTOS & VIÁTICOS (CAPA 1) */}
      {pestanaViva('rendicionGastos') && <PestanaViva visible={activeTab === 'rendicionGastos'}>{(
        <RendicionGastosView
          studyId={studyId}
          company={company}
          accounts={accounts}
          employees={employees}
          costCenters={costCenters}
          vouchers={vouchers}
          masterParams={rcvParams as any}
          selectedPeriod={selectedRcvPeriod}
          onCentralizeVoucher={async (voucherData) => {
            const creado = await crearComprobante(contextoContable(), {
              date: voucherData.date, gloss: voucherData.gloss, lines: voucherData.lines as VoucherLine[],
              type: voucherData.type, origin: voucherData.origin as string | undefined, extra: voucherData as Partial<Voucher>
            });
            await fetchData();
            return creado.id;
          }}
          onNavigateToLibroDiario={() => setActiveTab('libroDiario')}
          onNavigateToVoucher={(vId) => {
            const v = vouchers.find(x => x.id === vId);
            if (v) handleOpenVoucherModal(v);
            else setActiveTab('libroDiario');
          }}
          isReadOnly={isAnalyst || isReadOnly}
        />
      )}</PestanaViva>}

      {/* TAB: AGING DE DEUDAS & CARTERA GERENCIAL (CAPA 4) */}
      {pestanaViva('agingDeudas') && <PestanaViva visible={activeTab === 'agingDeudas'}>{(
        <AgingDeudasView
          studyId={studyId}
          company={company}
          rcvDocuments={rcvDocuments}
          vouchers={vouchers}
          accounts={accounts}
          auxiliaries={auxiliaries}
          selectedPeriod={selectedRcvPeriod}
          onNavigateToCobranza={() => setActiveTab('cobranza')}
          onNavigateToNominasPago={() => setActiveTab('nominasPago')}
          onNavigateToVoucher={(vId) => {
            const v = vouchers.find(x => x.id === vId);
            if (v) handleOpenVoucherModal(v);
            else setActiveTab('libroDiario');
          }}
        />
      )}</PestanaViva>}

      {/* COMMAND PALETTE OMNISEARCH CMD+K */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigateToView={(viewKey) => {
          if (viewKey === 'PLAN_CUENTAS') handleOpenModuleInTab('accounts');
          else if (viewKey === 'VOUCHERS') handleOpenModuleInTab('vouchers');
          else if (viewKey === 'LIBRO_DIARIO') handleOpenModuleInTab('libroDiario');
          else if (viewKey === 'LIBRO_MAYOR') handleOpenModuleInTab('libroMayor');
          else if (viewKey === 'BALANCE_8_COLUMNAS') handleOpenModuleInTab('balance8');
          else if (viewKey === 'BALANCE_IFRS') handleOpenModuleInTab('balanceIFRS');
          else if (viewKey === 'ESTADO_RESULTADOS') handleOpenModuleInTab('estadoResultados');
          else if (viewKey === 'ANALISIS_AUXILIARES') handleOpenModuleInTab('analisisAuxiliares');
          else if (viewKey === 'ANALISIS_CUENTAS') handleOpenModuleInTab('analisisAuxiliares');
          else if (viewKey === 'REPORTES_ANALITICOS') handleOpenModuleInTab('reportesAnaliticos');
          else if (viewKey === 'ACTIVO_FIJO') handleOpenModuleInTab('activoFijo');
          else if (viewKey === 'AUDITOR_ESTADOS_FINANCIEROS') handleOpenModuleInTab('auditorEstadosFinancieros');
          else if (viewKey === 'CALCULADORA') handleOpenModuleInTab('calculator');
          else if (viewKey === 'AGENTIC_STUDY') handleOpenModuleInTab('agenticStudy2040');
          else if (viewKey === 'AGENTIC_PYME') handleOpenModuleInTab('agenticPyme2040');
          else if (viewKey === 'CONCILIACION_BANCARIA') handleOpenModuleInTab('conciliacionBancaria');
          else if (viewKey === 'LIBRO_BANCO_COLABORATIVO') handleOpenModuleInTab('libroBancoColaborativo');
          else if (viewKey === 'NOMINAS_PAGO') handleOpenModuleInTab('nominasPago');
          else if (viewKey === 'COBRANZA') handleOpenModuleInTab('cobranza');
          else if (viewKey === 'FLUJO_CAJA') handleOpenModuleInTab('flujoDeCaja');
          else if (viewKey === 'OPERATIVA_COMERCIAL') handleOpenModuleInTab('operativaComercial');
          else if (viewKey === 'EMISION_DTE') handleOpenModuleInTab('emisionDte');
          else if (viewKey === 'STOCK_KARDEX') handleOpenModuleInTab('stockKardex');
          else if (viewKey === 'WAREHOUSES') handleOpenModuleInTab('warehouses');
          else if (viewKey === 'PRODUCTS_SERVICES') handleOpenModuleInTab('productsServices');
          else if (viewKey === 'RCV_SII') handleOpenModuleInTab('rcv');
          else if (viewKey === 'RCV_PARAMS') handleOpenModuleInTab('rcvParams');
          else if (viewKey === 'CARGA_MASIVA') handleOpenModuleInTab('cargaMasiva');
          else if (viewKey === 'PLANTILLAS_CARGA') handleOpenModuleInTab('plantillasCarga');
          else if (viewKey === 'FORMULARIO_29') handleOpenModuleInTab('formulario29');
          else if (viewKey === 'F29_CODES') handleOpenModuleInTab('f29Codes');
          else if (viewKey === 'DDJJ_SII') handleOpenModuleInTab('ddjj');
          else if (viewKey === 'CONTROL_FOLIOS') handleOpenModuleInTab('controlFolios');
          else if (viewKey === 'EMPLOYEES') handleOpenModuleInTab('employees');
          else if (viewKey === 'REMUNERACIONES') handleOpenModuleInTab('liquidaciones');
          else if (viewKey === 'INDICADORES_FINANCIEROS') handleOpenModuleInTab('indicadoresFinancieros');
          else if (viewKey === 'INDICADORES_ECONOMICOS') handleOpenModuleInTab('exchange');
          else if (viewKey === 'AUXILIARES') handleOpenModuleInTab('auxiliaries');
          else if (viewKey === 'PERIODOS') handleOpenModuleInTab('periods');
          else if (viewKey === 'TABLAS_ANALISIS') handleOpenModuleInTab('tablasAnalisis');
          else handleOpenModuleInTab(viewKey);
        }}
        accounts={accounts}
        auxiliaries={auxiliaries}
        vouchers={vouchers}
      />

      {/* GUÍA DE ATAJOS DE TECLADO GLOBALES (HOTKEYS) */}
      <KeyboardShortcutsModal
        isOpen={showKeyboardShortcutsModal}
        onClose={() => setShowKeyboardShortcutsModal(false)}
        onSelectAction={handleShortcutAction}
      />

      {/* MODAL FINIQUITOS LEGALES */}
      {showFiniquitoModal && (
        <FiniquitosCalculatorModal
          companyName={company.name}
          companyRut={company.rut}
          companyAddress={company.address}
          employees={employees}
          accounts={accounts}
          onGuardarTrabajador={handleSaveEmployee}
          obras={projects}
          payrollSlips={payrollSlips}
          studyId={studyId}
          companyId={company.id}
          onClose={() => setShowFiniquitoModal(false)}
        />
      )}



      {showAcuse && (
        <AcuseReciboView studyId={studyId} companyId={company.id} periodo={selectedRcvPeriod} onClose={() => setShowAcuse(false)} />
      )}
      {showDteEmitidos && (
        <DteEmitidosView studyId={studyId} companyId={company.id} periodo={selectedRcvPeriod} lado={showDteEmitidos} unidadSii={(company as any).siiUnidadOperativa} onClose={() => setShowDteEmitidos(false)} />
      )}
      {showSiiDirecto && (
        <SiiDirectoPrueba studyId={studyId} companyId={company.id} periodo={selectedRcvPeriod} onClose={() => setShowSiiDirecto(false)} />
      )}

      {/* MODAL DE DISTRIBUCIÓN DE LÍNEA DE COMPROBANTE */}
      {distributingLineIdx !== null && voucherForm && voucherForm.lines[distributingLineIdx] && (
        <VoucherLineDistributionModal
          isOpen={distributingLineIdx !== null}
          sourceLine={voucherForm.lines[distributingLineIdx]}
          lineIndex={distributingLineIdx}
          accounts={accounts}
          costCenters={costCenters}
          expenseItems={expenseItems}
          nonSiiDocTypes={nonSiiDocTypes}
          projects={projects}
          products={products as unknown as ProductMaster[]}
          customAnalysisItems={customAnalysisItems}
          customColumns={company.customAccountColumns || []}
          onApplyDistribution={(lineIdx, newLines) => {
            const updatedLines = [...voucherForm.lines];
            updatedLines.splice(lineIdx, 1, ...newLines);
            setVoucherForm({ ...voucherForm, lines: updatedLines });
            setDistributingLineIdx(null);
          }}
          onClose={() => setDistributingLineIdx(null)}
        />
      )}

      {/* MODAL GLOBAL DE IMPORTACIÓN EXCEL / CSV */}
      <ExcelImportCenterModal
        isOpen={showExcelImportModal}
        onClose={() => setShowExcelImportModal(false)}
        studyId={studyId}
        company={company}
        accounts={accounts}
        auxiliaries={auxiliaries}
        vouchers={vouchers}
        fiscalYears={fiscalYears}
        initialTab={activeTab === 'vouchers' ? 'comprobantes' : activeTab === 'accounts' ? 'cuentas' : activeTab === 'auxiliaries' ? 'proveedores' : 'cuentas'}
        onDataImported={async () => {
          await fetchData();
        }}
        onAbrirCargaMasiva={() => setActiveTab('cargaMasiva')}
        onNavigateToVouchers={(period, year, month) => {
          setActiveTab('vouchers');
          if (year) setVoucherFilterYear(year);
          else setVoucherFilterYear('Todos');
          if (month) setVoucherFilterMonth(month);
          else setVoucherFilterMonth('Todos');
          setVoucherFilterType('Todos');
          setVoucherSearchQuery('');
        }}
      />

      {/* MODAL REEXPRESADOR Y CORRECTOR DE MONEDA EXTRANJERA (USD / UF) */}
      <ForeignCurrencyCorrectorModal
        isOpen={showForeignCurrencyCorrectorModal}
        onClose={() => setShowForeignCurrencyCorrectorModal(false)}
        studyId={studyId}
        companyId={company.id}
        companyName={company.name}
        companyRut={company.rut}
        vouchers={vouchers}
        accounts={accounts}
        onSuccess={async () => {
          await fetchData();
        }}
      />

      {/* MODAL DE CONFIGURACIÓN DE ACCESO RÁPIDO ESTILO EXCEL */}
      {showQuickAccessConfig && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pin className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-bold tracking-tight">Barra de Acceso Rápido Personalizada</h3>
              </div>
              <button
                onClick={() => setShowQuickAccessConfig(false)}
                className="text-slate-400 hover:text-white p-1 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 max-h-[65vh] overflow-y-auto">
              <p className="text-xs text-slate-600">
                Selecciona las herramientas que deseas anclar en tu barra superior para un acceso directo de 1 clic:
              </p>

              <div className="space-y-1.5 pt-1">
                {(() => {
                  // Ordenado por las áreas acordadas de V2 (mismo orden del inicio); módulos nuevos se toman del catálogo.
                  const base = QUICK_ACCESS_ITEMS.map(it => ({ ...it, area: areaDeModulo(it.id)?.titulo || 'Otros' }));
                  const extra = AREAS_V2.flatMap(a => a.modulos)
                    .filter(id => !base.some(b => b.id === id))
                    .map(id => COCKPIT_MODULE_CATALOG.find(m => m.id === id && !m.oculto))
                    .filter(Boolean)
                    .map(m => ({ id: m!.id, label: m!.label, group: m!.category, icon: m!.icon, tab: m!.id, area: areaDeModulo(m!.id)?.titulo || 'Otros' }));
                  const orden = (id: string) => { const i = AREAS_V2.findIndex(a => a.modulos.includes(id)); return i < 0 ? 99 : i; };
                  const pos = (id: string) => { const a = areaDeModulo(id); return a ? a.modulos.indexOf(id) : 99; };
                  return [...base, ...extra].sort((x, y) => orden(x.id) - orden(y.id) || pos(x.id) - pos(y.id));
                })().filter(it => (it.id !== 'gestRta' || gestRtaActivoEmpresa) && (it.id !== 'compras' || comprasActivo) && (it.id !== 'ventas' || ventasActivo) && (it.id !== 'agente' || currentUserRole === UserRole.STUDY_ADMIN)).map((item, idx, lista) => {
                  const IconComp = item.icon;
                  const nuevaArea = idx === 0 || lista[idx - 1].area !== item.area;
                  const isPinned = pinnedQuickAccessIds.includes(item.id);
                  return (
                    <React.Fragment key={item.id}>
                    {nuevaArea && <p className="pt-2 text-[11px] font-bold text-slate-500">{item.area}</p>}
                    <button
                      onClick={() => togglePinQuickAccess(item.id)}
                      className={`w-full p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                        isPinned
                          ? 'bg-indigo-50/80 border-indigo-300 text-indigo-950 shadow-2xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`p-1.5 rounded-lg ${isPinned ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                          <IconComp className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-left">
                          <p className="font-bold">{item.label}</p>
                          <p className="text-[10px] text-slate-500">{item.area}</p>
                        </div>
                      </div>

                      <div className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all ${
                        isPinned ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'
                      }`}>
                        {isPinned && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                    </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setShowQuickAccessConfig(false)}
                className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg shadow-2xs cursor-pointer"
              >
                Guardar Preferencias
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COPILOTO CONTABLE INTELIGENTE (MULTI-TENANT EMPRESA ACTUAL) - TEMPORALMENTE DESACTIVADO HASTA TRABAJAR EN ÉL */}
      {/* <InternalCompanyAccountingCopilot
        studyId={studyId}
        company={company}
        accounts={accounts}
        vouchers={vouchers}
        rcvDocuments={rcvDocuments}
        auxiliaries={auxiliaries}
        fiscalYears={fiscalYears}
        onNavigateTab={(tab) => {
          setActiveTab(tab as any);
        }}
        onVouchersUpdated={fetchData}
      /> */}

      {/* Modal de Demostración y Reset 2025 para FERRETERIA DON ALI KT LTDA */}
      <DemoFerreteriaManagerModal
        isOpen={showDemoManagerModal}
        onClose={() => setShowDemoManagerModal(false)}
        studyId={studyId}
        currentCompany={company}
        userEmail={auth.currentUser?.email || undefined}
        userId={auth.currentUser?.uid || undefined}
        onSuccess={() => {
          fetchData();
        }}
      />

      {/* Modal de Certificados Oficiales SII (N° 6 Sueldos DJ 1887 y N° 2 Honorarios DJ 1879) */}
      <CertificadosOficialesSiiModal
        isOpen={showSiiCertModal}
        onClose={() => setShowSiiCertModal(false)}
        company={company}
        employees={employees}
        savedSlips={payrollSlips}
        rcvDocuments={rcvDocuments}
        accounts={accounts}
        initialCertificateType={siiCertModalType}
      />
        </div>

        {/* DOCK LATERAL DERECHO */}
        {dockPosition === 'right' && !isZenMode && (
          <CockpitDock
            position="right"
            onChangePosition={handleSetDockPosition}
            activeModuleId={activeTab}
            openModuleIds={openTabs.map(t => t.moduleId)}
            onOpenModule={handleOpenModuleInTab}
            onOpenNewTabModal={() => handleOpenModuleInTab('home')}
            onOpenQuickAccessConfig={() => setShowQuickAccessConfig(true)}
            pinnedModuleIds={pinnedQuickAccessIds}
          />
        )}
      </div>

      {/* DOCK FLOTANTE AL PIE (DEBAJO DE LA SUPERFICIE DE TRABAJO) */}
      {dockPosition === 'bottom' && (
        <CockpitDock
          position="bottom"
          onChangePosition={handleSetDockPosition}
          activeModuleId={activeTab}
          openModuleIds={openTabs.map(t => t.moduleId)}
          onOpenModule={handleOpenModuleInTab}
          onOpenNewTabModal={() => handleOpenModuleInTab('home')}
          onOpenQuickAccessConfig={() => setShowQuickAccessConfig(true)}
          pinnedModuleIds={pinnedQuickAccessIds}
        />
      )}

      {/* CALCULADORA TÁCTICA FLOTANTE & CINTA DE MEMORIA */}
      <FloatingAccountingCalculator
        isOpen={showCalculator}
        onClose={() => setShowCalculator(false)}
      />
    </div>
  );
}
