import { 
  FileText, BookOpen, Layers, Users, Sliders, Scale, Printer, 
  FolderTree, CreditCard, Receipt, TrendingUp, Landmark, ShoppingCart, 
  BarChart3, Settings, Calendar, Download, FileSpreadsheet, 
  ShieldCheck, Boxes, Package, Briefcase, Wallet, Calculator, Building2, 
  Sparkles, Search, Table as TableIcon, Warehouse as WarehouseIcon, Activity, Clock
  , CalendarCheck, Camera, LayoutGrid
} from 'lucide-react';
import { AGENTES_CONGELADOS, MODULOS_AGENTE } from '../../utils/agentesCongelados';

export type DockPosition = 'left' | 'right' | 'bottom' | 'hidden';

export type ModuleCategory = 
  | 'FINANZAS' 
  | 'OPERACIONES' 
  | 'TESORERIA' 
  | 'PERSONAL' 
  | 'IMPORTACIONES' 
  | 'IMPUESTOS' 
  | 'INDICADORES' 
  | 'CONFIGURACIONES';

export interface CockpitModuleItem {
  id: string; // matches activeTab string in CompanyAccountingDashboard
  label: string;
  shortLabel: string;
  category: ModuleCategory;
  icon: any;
  colorScheme: 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'purple' | 'blue' | 'slate';
  shortcut?: string;
  description: string;
  /** Se abre desde otra pantalla: no aparece en el menú */
  oculto?: boolean;
  requiere?: 'compras' | 'ventas' | 'agente' | 'gestRta'; // Módulo opcional que la empresa debe tener habilitado para ver este ítem
}

export interface WorkspaceTab {
  id: string; // unique tab instance ID
  moduleId: string; // id of the module
  title: string;
  category: ModuleCategory;
  colorScheme: string;
  closable: boolean;
}

const CATALOGO_COMPLETO: CockpitModuleItem[] = [
  // --- FINANZAS ---
  {
    id: 'calculator',
    label: 'Calculadora Táctica & Cinta',
    shortLabel: 'Calculadora',
    category: 'FINANZAS',
    icon: Calculator,
    colorScheme: 'amber',
    shortcut: 'Alt+C',
    description: 'Calculadora flotante con historial y cinta de memoria contable'
  },
  {
    id: 'centralizaciones',
    label: 'Motor Centralizaciones & Parametrización',
    shortLabel: 'Centralizaciones',
    category: 'FINANZAS',
    icon: Layers,
    colorScheme: 'indigo',
    shortcut: 'Alt+M',
    description: 'Capa 2 ERP: Centralización mensual automática de Ventas, Compras, Sueldos, Activo Fijo y Tesorería'
  },
  {
    id: 'buscadorComprobantes',
    label: 'Buscador de Comprobantes',
    shortLabel: 'Buscador',
    category: 'FINANZAS',
    icon: Search,
    colorScheme: 'indigo',
    description: 'Busca comprobantes por N° de comprobante, factura, proveedor, cliente, glosa o monto y ábrelos'
  },
  {
    id: 'vouchers',
    label: 'Vouchers / Asientos',
    shortLabel: 'Vouchers',
    category: 'FINANZAS',
    icon: FileText,
    colorScheme: 'indigo',
    shortcut: 'Alt+1',
    description: 'Gestión y registro de comprobantes de diario, egreso e ingreso'
  },
  {
    id: 'libroDiario',
    label: 'Libro Diario Oficial',
    shortLabel: 'Diario',
    category: 'FINANZAS',
    icon: BookOpen,
    colorScheme: 'indigo',
    shortcut: 'Alt+2',
    description: 'Registro cronológico y asientos oficiales de contabilidad'
  },
  {
    id: 'libroMayor',
    label: 'Libro Mayor',
    shortLabel: 'Mayor',
    category: 'FINANZAS',
    icon: Layers,
    colorScheme: 'indigo',
    shortcut: 'Alt+3',
    description: 'Movimientos, saldos débito y crédito por cuenta contable'
  },
  {
    id: 'analisisAuxiliares',
    label: 'Auxiliares y compensación',
    shortLabel: 'Auxiliares',
    category: 'FINANZAS',
    icon: Users,
    colorScheme: 'indigo',
    shortcut: 'Alt+4',
    description: 'Clientes, proveedores, honorarios, personal y otros: documentos pendientes, vencimientos y compensación'
  },
  {
    id: 'analisisCuentas',
    label: 'Compensar detalle',
    shortLabel: 'Compensar',
    oculto: true,
    category: 'FINANZAS',
    icon: Sliders,
    colorScheme: 'indigo',
    description: 'Compensar partidas: misma cuenta, entre RUT o con otras cuentas, y análisis de partidas abiertas'
  },
  {
    id: 'informeMensual',
    label: 'Informe mensual (foto fija)',
    shortLabel: 'Informe mes',
    category: 'INDICADORES',
    icon: Camera,
    colorScheme: 'indigo',
    description: 'Congela las cifras del mes con comentarios del contador y avisa si la contabilidad cambia'
  },
  {
    id: 'cierreAnio',
    label: 'Cierre y Apertura de Año',
    shortLabel: 'Cierre año',
    category: 'FINANZAS',
    icon: CalendarCheck,
    colorScheme: 'indigo',
    description: 'Cierra resultados del ejercicio y abre el año siguiente con saldos'
  },
  {
    id: 'balance8',
    label: 'Balance 8 Columnas',
    shortLabel: 'Balance 8',
    category: 'FINANZAS',
    icon: Scale,
    colorScheme: 'indigo',
    shortcut: 'Alt+5',
    description: 'Balance tributario oficial de 8 columnas y balance clasificado'
  },
  {
    id: 'balanceIFRS',
    label: 'Balance IFRS / FECU',
    shortLabel: 'IFRS',
    category: 'FINANZAS',
    icon: BarChart3,
    colorScheme: 'indigo',
    description: 'Estados financieros bajo norma internacional IFRS / FECU'
  },
  {
    id: 'estadoResultados',
    label: 'Estado de Resultados IFRS',
    shortLabel: 'Resultados',
    category: 'FINANZAS',
    icon: TrendingUp,
    colorScheme: 'indigo',
    description: 'Estado de resultados IFRS por función y matriz mensual comparativa de 12 meses'
  },
  {
    id: 'informeCentroCosto',
    label: 'Tabla dinámica por análisis',
    shortLabel: 'Tabla dinámica',
    category: 'FINANZAS',
    icon: TableIcon,
    colorScheme: 'indigo',
    description: 'Gastos o ventas mes a mes por cuenta, centro de costo, ítem, proyecto, producto, auxiliar o análisis propios (comuna, ciudad, país…)'
  },
  {
    id: 'reportesAnaliticos',
    label: 'Reportes Analíticos',
    shortLabel: 'Analítica',
    category: 'FINANZAS',
    icon: TableIcon,
    colorScheme: 'indigo',
    description: 'Informes analíticos combinados y resúmenes gerenciales'
  },
  {
    id: 'analyticsHud',
    label: 'Tablero Analítico HUD (Power Pivot BI)',
    shortLabel: 'Gest_OK HUD',
    category: 'FINANZAS',
    icon: Activity,
    colorScheme: 'cyan',
    shortcut: 'Alt+H',
    description: 'Tablero analítico avanzado, matriz multidimensional y motor OLAP en memoria'
  },
  {
    id: 'activoFijo',
    label: 'Activo Fijo & Depreciación',
    shortLabel: 'Activo Fijo',
    category: 'FINANZAS',
    icon: Building2,
    colorScheme: 'indigo',
    description: 'Fichas de bienes, depreciación lineal y corrección monetaria'
  },
  {
    id: 'auditorEstadosFinancieros',
    label: 'Auditor Estados Financieros',
    shortLabel: 'Auditor',
    category: 'FINANZAS',
    icon: ShieldCheck,
    colorScheme: 'purple',
    description: 'Diagnóstico de consistencia y validación contable de balances'
  },
  {
    id: 'smartNotebooks',
    label: 'Cuadernos Inteligentes IA',
    shortLabel: 'IA Notebooks',
    category: 'FINANZAS',
    icon: Sparkles,
    colorScheme: 'purple',
    description: 'Análisis y resúmenes contables asistidos'
  },

  // --- TESORERÍA ---
  {
    id: 'conciliacionBancaria',
    label: 'Conciliación Bancaria',
    shortLabel: 'Conciliación',
    category: 'TESORERIA',
    icon: CreditCard,
    colorScheme: 'cyan',
    shortcut: 'Alt+C',
    description: 'Conciliación inteligente en pantalla completa de cartolas vs libros'
  },
  {
    id: 'libroBancoColaborativo',
    label: 'Libro Banco - Cartola',
    shortLabel: 'Libro Banco - Cartola',
    category: 'TESORERIA',
    icon: Landmark,
    colorScheme: 'cyan',
    description: 'Cartola de movimientos bancarios y contabilización de movimientos'
  },
  {
    id: 'nominasPago',
    label: 'Nóminas de Pago',
    shortLabel: 'Nóminas Pago',
    category: 'TESORERIA',
    icon: Landmark,
    colorScheme: 'cyan',
    description: 'Generación de archivos bancarios para transferencias a proveedores'
  },
  {
    id: 'cobranza',
    label: 'Cobranza & Cartera',
    shortLabel: 'Cobranza',
    category: 'TESORERIA',
    icon: TrendingUp,
    colorScheme: 'cyan',
    description: 'Gestión de cartera vencida, morosidad y compromisos de pago'
  },
  {
    id: 'flujoDeCaja',
    label: 'Flujo de Caja Real',
    shortLabel: 'Flujo Caja',
    category: 'TESORERIA',
    icon: TrendingUp,
    colorScheme: 'cyan',
    description: 'Proyección y control de ingresos y egresos efectivos'
  },
  {
    id: 'agingDeudas',
    label: 'Aging de Deudas & Cartera',
    shortLabel: 'Aging Deudas',
    category: 'TESORERIA',
    icon: Clock,
    colorScheme: 'cyan',
    description: 'Matriz gerencial de antigüedad de saldos en Cuentas por Cobrar y Cuentas por Pagar'
  },

  // --- OPERACIONES ---
  {
    id: 'rendicionGastos',
    label: 'Rendición de Gastos & Viáticos',
    shortLabel: 'Rendiciones',
    category: 'OPERACIONES',
    icon: Receipt,
    colorScheme: 'emerald',
    description: 'Control de viáticos, fondos por rendir y compras menores con centralización contable'
  },
  {
    id: 'operativaComercial',
    label: 'Gestión Comercial',
    shortLabel: 'Comercial',
    category: 'OPERACIONES',
    icon: ShoppingCart,
    colorScheme: 'emerald',
    description: 'Cotizaciones, órdenes de venta y notas de pedido'
  },
  {
    id: 'compras',
    label: 'Compras · Órdenes de Compra',
    shortLabel: 'Compras',
    category: 'OPERACIONES',
    icon: ShoppingCart,
    colorScheme: 'emerald',
    description: 'Órdenes de compra, aprobación, recepción y factura por recibir',
    requiere: 'compras'
  },
  {
    id: 'ventas',
    label: 'Ventas · Órdenes de Venta',
    shortLabel: 'Ventas',
    category: 'OPERACIONES',
    icon: ShoppingCart,
    colorScheme: 'cyan',
    description: 'Órdenes de venta, entrega y factura por emitir',
    requiere: 'ventas'
  },
  {
    id: 'agente',
    label: 'Upgrade contable',
    shortLabel: 'Upgrade',
    category: 'FINANZAS',
    icon: Sparkles,
    colorScheme: 'indigo',
    description: 'Solo administrador: corrige cuenta o análisis de movimientos ya contabilizados, en el mismo comprobante',
    requiere: 'agente'
  },
  {
    id: 'emisionDte',
    label: 'Emisión DTE / Facturas',
    shortLabel: 'Emisión DTE',
    category: 'OPERACIONES',
    icon: FileSpreadsheet,
    colorScheme: 'emerald',
    description: 'Generación y timbraje de facturas electrónicas y notas de crédito'
  },
  {
    id: 'stockKardex',
    label: 'Control de Stock & Kardex',
    shortLabel: 'Kardex',
    category: 'OPERACIONES',
    icon: Package,
    colorScheme: 'emerald',
    description: 'Movimientos de entrada/salida y costo promedio ponderado'
  },
  {
    id: 'warehouses',
    label: 'Bodegas y Almacenes',
    shortLabel: 'Bodegas',
    category: 'OPERACIONES',
    icon: WarehouseIcon,
    colorScheme: 'emerald',
    description: 'Ubicaciones físicas y transferencias entre bodegas'
  },
  {
    id: 'productsServices',
    label: 'Catálogo Productos / Servicios',
    shortLabel: 'Productos',
    category: 'OPERACIONES',
    icon: Boxes,
    colorScheme: 'emerald',
    description: 'Maestro de ítems, precios y codificación comercial'
  },

  // --- IMPORTACIONES ---
  {
    id: 'rcv',
    label: 'Carga RCV Compra/Venta',
    shortLabel: 'RCV SII',
    category: 'IMPORTACIONES',
    icon: Download,
    colorScheme: 'amber',
    shortcut: 'Alt+R',
    description: 'Sincronización directa y contabilización de compras y ventas SII'
  },
  {
    id: 'rcvParams',
    label: 'Parámetros Contables RCV',
    shortLabel: 'Parám. RCV',
    category: 'IMPORTACIONES',
    icon: Settings,
    colorScheme: 'amber',
    description: 'Configuración de cuentas e imputaciones por defecto para compras, ventas y honorarios'
  },
  {
    id: 'cargaMasiva',
    label: 'Carga Masiva Comprobantes',
    shortLabel: 'Carga Masiva',
    category: 'IMPORTACIONES',
    icon: FileSpreadsheet,
    colorScheme: 'amber',
    description: 'Importación masiva de asientos desde plantillas Excel'
  },
  {
    id: 'plantillasCarga',
    label: 'Plantillas de Carga',
    shortLabel: 'Plantillas',
    category: 'IMPORTACIONES',
    icon: FileSpreadsheet,
    colorScheme: 'amber',
    description: 'Estructuras y modelos descargables para importaciones'
  },
  {
    id: 'importacionInteligente',
    label: 'Importación inteligente',
    shortLabel: 'Inteligente',
    category: 'IMPORTACIONES',
    icon: Sparkles,
    colorScheme: 'amber',
    description: 'Sube cualquier planilla y el agente arma el comprobante'
  },

  // --- IMPUESTOS ---
  {
    id: 'formulario29',
    label: 'Impuestos F29 (IVA)',
    shortLabel: 'Form. 29',
    category: 'IMPUESTOS',
    icon: Receipt,
    colorScheme: 'rose',
    shortcut: 'Alt+F',
    description: 'Cálculo de débito, crédito fiscal, PPM y propuesta Formulario 29'
  },
  {
    id: 'f29Codes',
    label: 'Parámetros y Códigos F.29',
    shortLabel: 'Parám. F29',
    category: 'IMPUESTOS',
    icon: Sliders,
    colorScheme: 'rose',
    description: 'Maestro y activación de códigos utilizados en la pre-declaración del Formulario 29'
  },
  {
    id: 'ddjj',
    label: 'Declaraciones Juradas SII',
    shortLabel: 'DDJJ SII',
    category: 'IMPUESTOS',
    icon: ShieldCheck,
    colorScheme: 'rose',
    description: 'Generación de DJ 1887, 1879 y declaraciones de renta anual'
  },
  {
    id: 'registrosRes19',
    label: 'Registros tributarios (Res. 19)',
    shortLabel: 'Registros Res. 19',
    category: 'IMPUESTOS',
    icon: ShieldCheck,
    colorScheme: 'rose',
    description: 'Qué registros de rentas empresariales (RAI, DDAN, REX, SAC, RLI y anexos) se exigen a la empresa según su régimen'
  },
  {
    id: 'rentaAnual',
    label: 'Renta anual: RLI y capital propio',
    shortLabel: 'Renta anual',
    category: 'IMPUESTOS',
    icon: ShieldCheck,
    colorScheme: 'rose',
    description: 'Hoja de trabajo de renta líquida imponible y capital propio tributario por régimen, con el esquema del Anexo 2 de la Res. 19'
  },
  {
    id: 'gestRta',
    label: 'Gest_Rta · Renta anual',
    shortLabel: 'Gest_Rta',
    category: 'IMPUESTOS',
    icon: ShieldCheck,
    colorScheme: 'rose',
    description: 'Base imponible, capital propio, asignación a propietarios y propuesta F22 (módulo adicional)',
    requiere: 'gestRta'
  },
  {
    id: 'controlFolios',
    label: 'Timbraje y Folios SII',
    shortLabel: 'Folios SII',
    category: 'IMPUESTOS',
    icon: Printer,
    colorScheme: 'rose',
    description: 'Control de CAF y disponibilidad de folios electrónicos'
  },

  // --- PERSONAL ---
  {
    id: 'cuentaPersonal',
    label: 'Cuenta del personal',
    shortLabel: 'Cta. personal',
    category: 'PERSONAL',
    icon: Briefcase,
    colorScheme: 'blue',
    description: 'Préstamos, anticipos y sobregiros por documento, con vencimiento y descuento en la liquidación'
  },
  {
    id: 'employees',
    label: 'Ficha de Empleados',
    shortLabel: 'Empleados',
    category: 'PERSONAL',
    icon: Briefcase,
    colorScheme: 'blue',
    description: 'Contratos, fichas previsionales y datos del personal'
  },
  {
    id: 'liquidaciones',
    label: 'Liquidaciones de Sueldos',
    shortLabel: 'Sueldos',
    category: 'PERSONAL',
    icon: Calculator,
    colorScheme: 'blue',
    description: 'Cálculo de remuneraciones, LRD y centralización contable'
  },

  // --- INDICADORES ---
  {
    id: 'indicadoresFinancieros',
    label: 'Indicadores & KPIs',
    shortLabel: 'KPIs',
    category: 'INDICADORES',
    icon: TrendingUp,
    colorScheme: 'cyan',
    description: 'Ratios de liquidez, solvencia, rentabilidad y endeudamiento'
  },
  {
    id: 'exchange',
    label: 'Indicadores Económicos (UF / USD / UTM)',
    shortLabel: 'UF / Divisas',
    category: 'INDICADORES',
    icon: Calendar,
    colorScheme: 'cyan',
    description: 'Valores oficiales del Banco Central y SII: UF, Dólar Observado, UTM, Euro e IPC'
  },

  // --- CONFIGURACIONES ---
  {
    id: 'accounts',
    label: 'Plan de Cuentas',
    shortLabel: 'Plan Cuentas',
    category: 'CONFIGURACIONES',
    icon: FolderTree,
    colorScheme: 'slate',
    description: 'Estructura contable, codificación y atributos de cuentas'
  },
  {
    id: 'consolidacion',
    label: 'Consolidación del Grupo',
    shortLabel: 'Consolidación',
    category: 'FINANZAS',
    icon: Layers,
    colorScheme: 'indigo',
    description: 'Suma de las empresas del grupo con eliminación de saldos y operaciones entre ellas (NIIF 10)'
  },
  {
    id: 'equipoAgentes',
    label: 'Equipo de Agentes',
    shortLabel: 'Agentes',
    category: 'FINANZAS',
    icon: ShieldCheck,
    colorScheme: 'indigo',
    description: 'Registro, Tesorería, Tributario y Revisor: preparan y revisan con evidencia; el contador aprueba. Hoy opera el Revisor.'
  },
  {
    id: 'vitrinaInformes',
    label: 'Vitrina de Informes',
    shortLabel: 'Vitrina',
    category: 'FINANZAS',
    icon: LayoutGrid,
    colorScheme: 'indigo',
    description: 'Catálogo de informes e indicadores (números, gráficos, tablas y mapas): eliges cuáles usa la empresa y los ve el observador'
  },
  {
    id: 'presupuesto',
    label: 'Presupuesto vs Real',
    shortLabel: 'Presupuesto',
    category: 'FINANZAS',
    icon: TrendingUp,
    colorScheme: 'indigo',
    description: 'Presupuesto anual por cuenta comparado con lo real, acumulado al mes'
  },
  {
    id: 'pagoRemuneraciones',
    label: 'Pago de Remuneraciones',
    shortLabel: 'Pago Sueldos',
    category: 'TESORERIA',
    icon: Wallet,
    colorScheme: 'cyan',
    description: 'Líquidos por pagar a cada trabajador y registro del pago'
  },
  {
    id: 'rentabilidadProyectos',
    label: 'Rentabilidad por Proyecto',
    shortLabel: 'Rentabilidad',
    category: 'FINANZAS',
    icon: Briefcase,
    colorScheme: 'emerald',
    description: 'Ingresos, costos y margen por proyecto o centro de costo, con los movimientos reales'
  },
  {
    id: 'alertas',
    label: 'Alertas',
    shortLabel: 'Alertas',
    category: 'CONFIGURACIONES',
    icon: ShieldCheck,
    colorScheme: 'slate',
    description: 'Lo pendiente de la empresa: RCV, F29, remuneraciones, descuadres, personal y maestro de RUT'
  },
  {
    id: 'auxiliaries',
    label: 'Maestro de RUT',
    shortLabel: 'Maestro RUT',
    category: 'CONFIGURACIONES',
    icon: Users,
    colorScheme: 'slate',
    description: 'Un solo registro de clientes, proveedores, trabajadores y socios para todas las áreas'
  },
  {
    id: 'periods',
    label: 'Períodos Contables',
    shortLabel: 'Períodos',
    category: 'CONFIGURACIONES',
    icon: Calendar,
    colorScheme: 'slate',
    description: 'Apertura y cierre mensual de años contables'
  },
  {
    id: 'tablasAnalisis',
    label: 'Catálogos de Análisis',
    shortLabel: 'Centros Costo',
    category: 'CONFIGURACIONES',
    icon: FolderTree,
    colorScheme: 'slate',
    description: 'Centros de costo, ítems de gasto y proyectos'
  },
  {
    id: 'agenticStudy2040',
    label: 'Auditoría Agéntica 2040',
    shortLabel: 'Agéntico Estudio',
    category: 'FINANZAS',
    icon: Sparkles,
    colorScheme: 'purple',
    description: 'Centro de control agéntico autónomo para estudios'
  },
  {
    id: 'agenticPyme2040',
    label: 'Hub Agéntico Pyme 2040',
    shortLabel: 'Agéntico Pyme',
    category: 'FINANZAS',
    icon: Sparkles,
    colorScheme: 'purple',
    description: 'Centro de control y supervisión agéntica autónoma para empresas Pyme'
  }
];
/** Catálogo visible: sin los agentes mientras estén congelados. */
export const COCKPIT_MODULE_CATALOG: CockpitModuleItem[] = CATALOGO_COMPLETO.filter(m => !(AGENTES_CONGELADOS && MODULOS_AGENTE.has(m.id)));

export const CATEGORY_COLORS: Record<ModuleCategory, { bg: string; text: string; border: string; glow: string }> = {
  FINANZAS: { bg: 'bg-indigo-500/15', text: 'text-indigo-400', border: 'border-indigo-500/30', glow: 'shadow-indigo-500/20' },
  OPERACIONES: { bg: 'bg-emerald-500/15', text: 'text-emerald-400', border: 'border-emerald-500/30', glow: 'shadow-emerald-500/20' },
  TESORERIA: { bg: 'bg-cyan-500/15', text: 'text-cyan-400', border: 'border-cyan-500/30', glow: 'shadow-cyan-500/20' },
  PERSONAL: { bg: 'bg-blue-500/15', text: 'text-blue-400', border: 'border-slate-500/30', glow: 'shadow-blue-500/20' },
  'IMPORTACIONES': { bg: 'bg-amber-500/15', text: 'text-amber-400', border: 'border-amber-500/30', glow: 'shadow-amber-500/20' },
  IMPUESTOS: { bg: 'bg-rose-500/15', text: 'text-rose-400', border: 'border-rose-500/30', glow: 'shadow-rose-500/20' },
  INDICADORES: { bg: 'bg-teal-500/15', text: 'text-teal-400', border: 'border-teal-500/30', glow: 'shadow-teal-500/20' },
  CONFIGURACIONES: { bg: 'bg-slate-500/15', text: 'text-slate-400', border: 'border-slate-500/30', glow: 'shadow-slate-500/20' },
};
