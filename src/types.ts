export enum UserRole {
  SUPER_USER = 'SUPER_USER',
  STUDY_ADMIN = 'STUDY_ADMIN',
  ACCOUNTANT = 'ACCOUNTANT',
  ANALYST = 'ANALYST',
  OBSERVER = 'OBSERVER',
}

export interface SuperUser {
  id?: string;
  email: string;
  name: string;
  password?: string;
  phone?: string;
  rut?: string;
  estado: 'Activo' | 'Inactivo' | 'Vigente' | 'Sin Vigencia';
  createdAt?: string;
}

export interface StudyModulePermissions {
  contabilidadBase?: boolean; // Vouchers, Diario, Mayor, Auxiliares, Balance 8 Columnas
  ifrsAuditoria?: boolean; // Balance IFRS, Estado de Resultados, Dictamen Auditor
  rcvSii?: boolean; // RCV SII Compras, Ventas, BHR, sincronización
  formulario29?: boolean; // F29 oficial con códigos SII y propuesta
  cartolasBancarias?: boolean; // Importación masiva cartolas bancarias Excel/CSV
  conciliacionBancaria?: boolean; // Conciliación bancaria inteligente
  tesoreria?: boolean; // Nóminas de pago proveedores, Cobranza
  kpisIndicadores?: boolean; // Tablero KPIs, Ratios, Flujo de Caja Proyectado
  comercialInventario?: boolean; // Facturación DTE, Inventario Kardex PMP, Catálogo
  remuneraciones?: boolean; // Personal, Liquidaciones, Previred, LRD DT
  visorClientes?: boolean; // Portal / Visor seguro para clientes del estudio
  copilotoIA?: boolean; // Cuadernos inteligentes y Copiloto IA
  compras?: boolean; // Módulo adicional: Órdenes de Compra, recepción y Facturas por Recibir (se contrata aparte)
  ventas?: boolean; // Módulo adicional: Órdenes de Venta, entrega y Facturas por Emitir (se contrata aparte)
  gestRta?: boolean; // Módulo adicional Gest_Rta (renta anual): se contrata aparte, con licencia negociada
  agente?: boolean; // Agente de IA (piloto): lo asigna el Super Admin; el administrador del estudio lo asigna a sus usuarios
  [key: string]: boolean | undefined;
}

export type StudySubscriptionStatus = 'Vigente' | 'Solo_Lectura' | 'Suspendido_Pago' | 'Sin_Vigencia';

export type SystemAppFormat = 'VERSION_A' | 'VERSION_B' | 'VERSION_C1' | 'VERSION_C2';

export interface Plan {
  id: string;
  name: string;
  code?: string;
  appFormat?: SystemAppFormat; // Formato A, B, C1, C2
  priceUF?: number | null;
  priceText?: string;
  maxCompanies: number;
  maxUsers: number;
  defaultModules?: StudyModulePermissions;
  features?: string[];
}

export interface StudyAdmin {
  id?: string;
  name?: string;
  rut?: string;
  email: string;
  password?: string;
  phone?: string;
  estado: 'Vigente' | 'Sin Vigencia';
  createdAt?: string;
  isPrimary?: boolean;
}

export interface Study {
  id: string;
  name: string;
  appFormat?: SystemAppFormat; // Versión A (Estudio Clásico), B (Pyme Clásica), C1 (Estudio Agéntico 2040), C2 (Pyme Agéntica 2040)
  planId?: string;
  planCode?: string; // PLAN_ENTRADA, PLAN_ESTUDIO_10, PLAN_ESTUDIO_FULL, PLAN_CORPORATIVO, CUSTOM
  planName?: string;
  subscriptionStatus?: StudySubscriptionStatus; // Vigente, Solo_Lectura (Gracia), Suspendido_Pago (Bloqueado)
  paymentNotes?: string;
  nextBillingDate?: string;
  primerAnioContable?: number; // 2023 o 2024: años de solo registro (sin procesos). Sin dato: 2025
  maxCompanies?: number; // Cantidad límite de empresas permitidas
  maxUsers?: number; // Cantidad límite de usuarios permitidos
  modules?: StudyModulePermissions; // Matriz de accesos y módulos contratados
  customAddons?: { [key: string]: boolean }; // Adicionales contratados expresamente
  rut: string;
  address: string;
  phone: string;
  email: string; // Used as contact/general email
  giro: string;
  estado?: 'Vigente' | 'Sin Vigencia';
  adminEmail?: string; // Legacy / primary admin email
  adminPassword?: string;
  adminName?: string;
  adminRut?: string;
  adminPhone?: string;
  adminEstado?: 'Vigente' | 'Sin Vigencia';
  administrators?: StudyAdmin[];
  adminId?: string;
  createdAt?: string;
}

export interface User {
  id: string;
  email: string;
  password?: string;
  studyId: string;
  role: UserRole;
  name: string;
  rut?: string;
  phone?: string;
  estado?: 'Activo' | 'Inactivo' | 'Vigente' | 'Sin Vigencia';
}

export interface DTEConfig {
  rutEmisor: string;
  rutRepresentante: string;
  nombreRepresentante?: string;
  claveSiiMasked?: string;
  claveRepLegalSiiMasked?: string;
  claveEmpresaSiiMasked?: string;
  claveRepLegalSii?: string;
  claveEmpresaSii?: string;
  claveCertificadoDigital?: string;
  siiApiUrl?: string;
  rutEmpresaSii?: string;
  multiEmpresaSelectionEnabled?: boolean;
  lastSiiSyncDate?: string;
  siiConnectionStatus?: 'Conectado' | 'No Configurado' | 'Error Credenciales';
  siiApiProvider?: 'DIRECT_SII' | 'SIMPLE_API' | 'OPEN_FACTURA' | 'LIBRE_DTE' | 'CUSTOM_API';
  siiApiKey?: string;
  hasCertificadoDigital?: boolean;
  certificadoNombre?: string;
  certificadoB64?: string;
  certificadoFechaVencimiento?: string;
  defaultCiudadEmisor: string;
  defaultComunaEmisor: string;
  ambiente: 'Producción' | 'Certificación' | 'SANDBOX' | string;
  resolutionNumber?: string;
  resolutionDate?: string;
}

export interface DTEDocumentItem {
  id: string;
  nombre: string;
  cantidad: number;
  precioUnitario: number;
  esExento?: boolean;
  descuentoPct?: number;
  subtotal: number;
}

export interface DTEDocument {
  id: string;
  tipoDTE: '33' | '34' | '39' | '41' | '52' | '56' | '61' | '110' | '111' | '112' | string; // 33: Factura, 34: Exenta, 39: Boleta, 41: Boleta Exenta, 52: Guía Despacho, 56: ND, 61: NC, 110: Factura Exportación, 111: ND Exportación, 112: NC Exportación
  tipoDTELabel: string;
  folio: number;
  fechaEmision: string; // YYYY-MM-DD
  period: string; // YYYY-MM
  emisor: {
    rut: string;
    razonSocial: string;
    giro: string;
    direccion: string;
    comuna: string;
    ciudad: string; // CRITICAL: Never blank
    acteco?: string;
  };
  receptor: {
    rut: string;
    razonSocial: string;
    giro: string;
    direccion: string;
    comuna: string;
    ciudad: string; // CRITICAL: Never blank
    contacto?: string;
    email?: string;
  };
  representanteLegal?: {
    rut: string;
    nombre?: string;
  };
  exportData?: {
    moneda?: string; // USD, EUR, etc.
    tipoCambio?: number;
    montoOtraMoneda?: number;
    clausulaVenta?: 'FOB' | 'CIF' | 'CFR' | 'EXW' | 'CIP' | 'CPT' | 'DAP' | 'DPU' | 'DDP' | 'FCA' | 'FAS' | string;
    modalidadVenta?: 'A Firme' | 'Bajo Condición' | 'Consignación Libre' | 'Consignación con Mínimo' | string;
    viaTransporte?: 'Marítimo' | 'Aéreo' | 'Terrestre' | 'Ferroviario' | 'Multimodal' | string;
    puertoEmbarque?: string;
    puertoDestino?: string;
    paisReceptor?: string;
    formaPagoExport?: string;
    bultos?: number;
    pesoNeto?: number;
    pesoBruto?: number;
  };
  items: DTEDocumentItem[];
  formaPago: 'Contado' | 'Crédito 30 días' | 'Crédito 60 días' | 'Transferencia' | 'Sin Costo / Entrega Gratuita' | 'Consignación' | string;
  montoNeto: number;
  montoIva: number;
  montoExento: number;
  montoTotal: number;
  estadoSII: 'Enviado_SII' | 'Aceptado_SII' | 'Rechazado_SII' | 'Borrador';
  trackIdSII?: string;
  voucherId?: string;
  voucherNumber?: number;
  createdAt: string;
  refDocumentoOrigId?: string; // Para NC / ND
  refFolioOrig?: string;
  esSimulado?: boolean;
}

export interface Company {
  id: string;
  comprasHabilitado?: boolean; // Módulo opcional de Compras (O/C, recepción, factura por recibir)
  gestRtaHabilitado?: boolean; // Módulo adicional Gest_Rta activo en esta empresa (según la licencia del estudio)
  purchasesConfig?: PurchasesConfig;
  ventasHabilitado?: boolean; // Módulo opcional de Ventas (O/V, entrega, factura por emitir)
  salesConfig?: SalesConfig;
  studyId: string;
  name: string; // Razón Social
  razonSocial?: string; // Alias Razón Social
  fantasyName?: string; // Nombre Fantasía
  rut: string; // RUT
  appFormat?: SystemAppFormat; // Formato A, B, C1 o C2 para vista directa de empresa
  giro?: string; // Giro / Actividad Económica
  address?: string; // Dirección Tributaria
  comuna?: string; // Comuna
  ciudad?: string; // Ciudad
  email?: string; // Email de la Empresa
  phone?: string; // Teléfono
  legalRepName?: string; // Rep. Legal Nombre
  legalRepRut?: string; // Rep. Legal RUT
  legalRepEmail?: string; // Rep. Legal Email
  contactName?: string; // Contacto Operativo Nombre
  contactPhone?: string; // Contacto Operativo Teléfono
  estado?: 'Activo' | 'Inactivo';
  claveSiiMasked?: string;
  hasCertificadoDigital?: boolean;
  siiConnectionStatus?: string;
  isEmpresaConstructora?: boolean; // Tratamiento especial constructoras (CEEC Art. 21 DL 910)
  isDemoCompany?: boolean; // Empresa exclusiva para demostraciones de ventas (reseteable)
  initialRemanenteUTM?: number; // Remanente inicial de apertura en UTM
  initialRemanentePesos?: number; // Remanente inicial de apertura en Pesos
  f29CodeSettings?: { [key: string]: boolean };
  /** Opciones de conciliación bancaria de la empresa */
  bankReconConfig?: { tolerancia?: number; autoAprobar?: boolean };
  /** KPIs que ve esta empresa (configurados por el contador) */
  kpiConfig?: { pack: string; enabled: string[] };
  /** Factores de actualización (IPC) por año comercial, 12 valores ene..dic, revisados por el contador para las DDJJ. */
  factoresActualizacion?: Record<string, (number | null)[]>;
  /** Respuestas del contador para las DDJJ, por año comercial. */
  ddjjConfirmaciones?: Record<string, ConfirmacionesDdjj>;
  /** Vitrina de informes: informes e indicadores elegidos por el contador para esta empresa (los ve el observador). */
  vitrina?: { seleccion: string[]; actualizado?: string };
  diferenciasPareo?: Record<string, string>; // cuenta analizada -> cuenta donde se registra la diferencia al parear (ej: fondos mutuos -> ingresos financieros)
  importReglas?: { centros: Record<string, string>; cuentaPorPrefijo: Record<string, { codigo: string; nombre: string }>; items: Record<string, string> };
  /** Datos de negocio para KPIs de clientes, por año (churn, CAC, LTV) */
  kpiInputs?: Record<string, { clientesInicio?: number; clientesNuevos?: number; clientesPerdidos?: number; gastoMarketingVentas?: number }>;
  f29AccountParams?: F29AccountingParams;
  customF29Codes?: CustomF29Code[];
  dteModuleEnabled?: boolean;
  dteConfig?: DTEConfig;
  assignedAccountantIds?: string[];
  assignedAccountantEmails?: string[];
  customAccountColumns?: string[]; // Lista de nombres de columnas de análisis adicionales (ej: ['REQUIERE SUCURSAL', 'REQUIERE ZONA'])
  customPaymentAccountIds?: string[]; // IDs de cuentas contables adicionales habilitadas para pagos, nóminas, recaudaciones y rendiciones (Fondos Fijos, Cajas, etc.)
  regimenTributario?: string;
  tasaPpm?: number;
  ppmRateHistory?: { rate: number; effectiveFrom: string }[];
  modules?: StudyModulePermissions; // Configuración o personalización modular por empresa
  subscriptionStatus?: 'Vigente' | 'Solo_Lectura' | 'Suspendido_Pago' | 'Activo' | 'Inactivo';
}

export interface Assignment {
  id: string;
  studyId: string;
  userId: string;
  companyId: string;
}

export interface ChartOfAccount {
  id: string;
  code: string; // COD_CTA (ej: 1101001)
  name: string; // NOMBRE_CTA (ej: CAJA)
  type: 'Activo' | 'Pasivo' | 'Patrimonio' | 'Ingreso' | 'Gasto';
  parentCode?: string; // Para estructura arborescente

  // Matriz de 17 Atributos Oficiales (Grilla Contable)
  isImputable?: boolean; // IMPUTABLE (SI/NO) - por defecto true
  moneda?: 'CLP' | 'USD' | 'EUR' | 'UF' | string; // MONEDA (CLP, USD, EUR, UF)
  requiereAuxiliarRUT: boolean; // REQUIERE AUXILIAR (SI/NO)
  /** Tipo de auxiliar de la cuenta (lo define el contador en Auxiliares › Clasificar cuentas). Si falta, el sistema lo deduce por nombre/código. */
  auxiliaryClass?: 'CLIENTE' | 'PROVEEDOR' | 'HONORARIO' | 'EMPLEADO' | 'DEUDOR_VARIO' | 'ACREEDOR_VARIO';
  requiereConciliacionBancaria: boolean; // REQUIERE CONCILIACION (SI/NO)
  requiereDocumento: boolean; // REQUIERE DOCUMENTO (SI/NO)
  requiereVencimiento?: boolean; // REQUIERE VENCIMIENTO (SI/NO)
  requiereCentroCosto: boolean; // REQUIERE CENTRO_COSTO (SI/NO)
  requiereItemGasto?: boolean; // REQUIERE ITEM_GASTO (SI/NO)
  requiereProyecto?: boolean; // REQUIERE PROYECTO (SI/NO)
  requiereProducto?: boolean; // REQUIERE PRODUCTO (SI/NO)
  esActivoFijo?: boolean; // ES ACTIVO FIJO (SI/NO)
  requiereCMonetaria?: boolean; // REQUIERE C. MONETARIA (SI/NO)
  requiereDifCambio?: boolean; // REQUIERE DIF. CAMBIO (SI/NO)
  blce8Columnas?: 'ACTIVO' | 'PASIVO' | 'PERDIDA' | 'GANANCIA' | 'Activo' | 'Pasivo' | 'Pérdida' | 'Ganancia' | string; // BLCE 8 COLUM
  codigoIFRS?: string; // IFRS (ej: 1101, 1103)
  rubroBalance?: string; // Rubro Balance General / Clasificación IFRS Activo/Pasivo/Patrimonio (ej: Activo Corriente - Efectivo y Equivalentes)
  rubroResultado?: string; // Rubro Estado de Resultados IFRS (ej: Ingresos de Actividades Ordinarias, Costo de Ventas)
  /** Rubro IFRS asignado por el contador (regla): id del catálogo de utils/ifrsClassification (OPCIONES_RUBRO). Manda sobre el código. */
  rubroIFRS?: string;

  bankInstitution?: string; // Banco (ej. Banco de Chile, Santander, BCI, etc.)
  bankAccountNumber?: string; // N° Cuenta Corriente / Vista
  
  // Atributos dinámicos / Análisis adicionales configurables por el usuario (la grilla crece en columnas)
  customAttributes?: { [key: string]: any };
  estado: 'Activo' | 'Inactivo';
  createdBy?: string;
  createdByUserEmail?: string;
  creationMode?: 'MANUAL' | 'IMPORTACION_RCV' | 'IMPORTACION_MASIVA' | 'SISTEMA' | 'AUTOMATICO';
  createdAt?: string;
  lastModifiedBy?: string;
  lastModifiedAt?: string;
}

export interface ManualCashProjection {
  id: string;
  type: 'Ingreso' | 'Egreso';
  concept: string;
  amount: number;
  date: string; // YYYY-MM-DD
  recurrence: 'Unica' | 'Mensual' | 'Anual';
  year: number; // Multi-exercise support
  status: 'Activo' | 'Inactivo';
  createdAt: string;
  updatedAt?: string;
  auditTrail?: {
    date: string;
    action: 'Creado' | 'Modificado';
    details: string;
    user?: string;
  }[];
}

export type AuxiliaryRole = 'Deudor' | 'Acreedor' | 'Personal' | 'Deudores Varios' | 'Acreedores Varios' | 'Ambos' | string;

export interface Auxiliary {
  id: string;
  rut: string;
  name: string; // Razón Social / Nombre
  role: AuxiliaryRole;
  category?: 'Deudores' | 'Acreedores' | 'Personal' | 'Deudores Varios' | 'Acreedores Varios' | 'Ambos' | string;
  defaultDebtorAccountIds?: string[]; // Legacy / multi
  defaultCreditorAccountIds?: string[]; // Legacy / multi
  defaultDebtorAccountId?: string; // Cuenta Contable de Deudor / Cliente (ej. Clientes por Cobrar)
  defaultCreditorAccountId?: string; // Cuenta Contable de Acreedor / Proveedor (ej. Proveedores por Pagar)
  defaultPersonalAccountId?: string; // Cuenta Contable de Personal (ej. 1104009 Anticipo Trabajadores, 1104003 Préstamos Trabajadores)
  defaultOtherDebtorAccountId?: string; // Cuenta Contable Deudores Varios (no del giro)
  defaultOtherCreditorAccountId?: string; // Cuenta Contable Acreedores Varios (socios, bancos, previsionales)
  defaultExpenseOrIncomeAccountId?: string; // Antiguo: una sola cuenta de Ingreso o Costo/Gasto (se lee según su naturaleza)
  defaultIncomeAccountId?: string; // Cuenta de Ingreso por defecto (ventas al auxiliar)
  defaultExpenseAccountId?: string; // Cuenta de Gasto/Costo por defecto (compras y honorarios del auxiliar)
  defaultGloss?: string; // Glosa Predeterminada / Sugerida para Asientos y Comprobantes Contables (en un auxiliar "Ambos": la de compras)
  defaultGlossVentas?: string; // Auxiliar "Ambos": glosa sugerida para lo que se le vende
  defaultCostCenter?: string;
  defaultExpenseItem?: string;
  defaultProject?: string;
  /** Contabilización aprendida desde el XML: palabras del detalle → cuenta y análisis (utils/aprendizajeCompras) */
  reglasContables?: import('./utils/aprendizajeCompras').ReglaContable[];
  defaultProduct?: string;
  defaultCustomAnalyses?: { [key: string]: string };
  banco?: string;
  tipoCuenta?: 'Corriente' | 'Vista' | 'Ahorro' | 'RUT';
  numeroCuenta?: string;
  /** Región del cliente o proveedor (código oficial 1..16), para informes por región. */
  region?: number;
  /** Parte relacionada (NIC 24): tipo de relación con la empresa. Sin este campo, no es relacionada. */
  relacionada?: { tipo: 'MATRIZ' | 'FILIAL' | 'COLIGADA' | 'MISMA_CONTROLADORA' | 'SOCIO' | 'DIRECTOR' | 'FAMILIAR' | 'OTRA'; desde?: string; nota?: string } | null;
  estado: 'Activo' | 'Inactivo';
  email?: string;
  phone?: string;
  createdBy?: string;
  createdByUserEmail?: string;
  creationMode?: 'MANUAL' | 'IMPORTACION_RCV' | 'IMPORTACION_MASIVA' | 'SISTEMA' | 'AUTOMATICO';
  createdAt?: string;
  lastModifiedBy?: string;
  lastModifiedAt?: string;
}

export interface ExchangeRate {
  id: string;
  date: string; // YYYY-MM-DD
  uf: number; // Unidad de Fomento (Diario - SII / Banco Central de Chile)
  dolar: number; // Dólar Observado (USD - Banco Central de Chile)
  utm: number; // Unidad Tributaria Mensual (Mensual - SII)
  euro: number; // Euro (Banco Central de Chile)
  yen: number; // Yen Japonés (Banco Central de Chile)
  ipc?: number; // Variación IPC Mensual (%) - INE / SII
  ipcAcomulado?: number; // IPC Acumulado Anual (%) - INE / SII
}

export interface FiscalPeriodYear {
  id: string; // ej: '2026'
  year: number;
  months: {
    [monthNumber: number]: 'Abierto' | 'Cerrado'; // 1 to 12
  };
}

export interface RCVDocument {
  id: string;
  tipoRegistro: 'Compra' | 'Venta' | 'Honorarios';
  period: string; // YYYY-MM
  rutEmisor: string;
  razonSocialEmisor: string;
  rutReceptor?: string;
  razonSocialReceptor?: string;
  /** De dónde viene el documento. Sin valor = digitado a mano. */
  origenDocumento?: 'DIGITADO' | 'RCV_SII' | 'FACTURADOR_EXTERNO' | 'EMISION_DEMO';
  /** Nombre del facturador externo (Bsale, Nubox, Haulmer...) cuando origenDocumento = FACTURADOR_EXTERNO. */
  facturadorNombre?: string;
  tipoDoc: string; // ej: '33', '34', '39', '41', '46', '56', '61', '110', 'BHE'
  tipoDocumento?: string;
  nombreTipoDoc?: string;
  folio: string;
  fechaEmision: string; // YYYY-MM-DD
  purchaseOrderId?: string; // Módulo Compras: O/C a la que hace referencia esta factura
  purchaseOrderNumber?: number;
  purchaseFxrNeto?: number; // Parte del neto que netea Facturas por Recibir
  purchaseFxrAccountId?: string;
  salesOrderId?: string; // Módulo Ventas: O/V a la que hace referencia esta factura emitida
  salesOrderNumber?: number;
  salesFxeNeto?: number; // Parte del neto que netea Facturas por Emitir
  salesFxeAccountId?: string;
  date?: string; // Compatibilidad YYYY-MM-DD
  fechaVencimiento?: string; // YYYY-MM-DD
  montoNeto: number; // Para Compras/Ventas: Neto afecto. Para Honorarios: Bruto
  montoIva: number; // Para Compras/Ventas: IVA (Débito/Crédito). Para Honorarios: Retención (13.75%/14.5%/15.25%)
  montoExento: number;
  montoTotal: number; // Para Compras/Ventas: Total Documento. Para Honorarios: Líquido
  montoBruto?: number;
  montoRetencion?: number;
  montoLiquido?: number;
  montoIvaNoRecuperable?: number; // IVA Sin Derecho a Crédito Fiscal (Compras exentas / no gravadas Art. 23 DL 825)
  codigoIvaNoRec?: string | number; // Código SII de IVA No Recuperable (1, 2, 3, etc.)
  montoIvaUsoComun?: number; // IVA de compras destinadas simultáneamente a operaciones gravadas y exentas
  montoOtrosImpuestos?: number; // Impuestos adicionales (ILA, diesel, carnes, licores, etc.)
  /** Detalle de otros impuestos tal como lo informa el Registro de Compras del SII (código, valor, tasa, sin derecho). */
  otrosImpuestos?: { codigo: string; nombre: string; valor: number; tasa?: number | null; sinDerecho?: boolean }[];
  montoIvaNoRetenido?: number;
  /** Tipo de compra del RCV: Giro, Supermercado, Activo Fijo, Uso Común, Bienes Raíces, No Recuperable */
  tipoCompra?: string;
  montoIvaActivoFijo?: number;
  isBoletaResumen?: boolean; // Identificador de resumen consolidado de boletas de venta
  totalDocumentos?: number; // Conteo de documentos agrupados en el resumen
  refFolioOrig?: string; // Folio de referencia para NC / ND
  refTipoDocOrig?: string; // Tipo docto referenciado (ej: 33, 34)
  montoCeec?: number; // Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)
  isConstructoraCeec?: boolean; // Indicador de rebaja franquicia CEEC en la factura
  estadoContabilizado: boolean;
  voucherId?: string;
  auxiliaryId?: string;
  cuentaGastoId?: string;
  cuentaIvaId?: string;
  cuentaContrapartidaId?: string;
  estado?: string;
  tipoOperacion?: string;
  estadoCobranza?: 'Pagada' | 'Pendiente' | 'Vencida' | 'En Cobranza' | string;
  estadoPago?: 'Pagada' | 'Pendiente' | 'Vencida' | 'Por Pagar' | string;
  saldoPendiente?: number;
  source?: string;
  createdBy?: string;
  createdByUserEmail?: string;
  createdAt?: string;
  creationMode?: 'MANUAL' | 'IMPORTACION_RCV' | 'IMPORTACION_MASIVA' | 'SISTEMA' | 'AUTOMATICO';
  lastModifiedBy?: string;
  lastModifiedAt?: string;
}

export interface VoucherLine {
  id?: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  moneda?: string; // Ej: 'USD', 'UF', 'EUR', 'CLP'
  tipoCambio?: number; // Tipo de cambio oficial o acordado a la fecha (ej: 931.57)
  montoMonedaOriginal?: number; // Monto original en divisa extranjera o UF (ej: 4000)
  auxiliaryRut?: string;
  auxiliaryName?: string;
  documentType?: string;
  documentRef?: string;
  costCenter?: string;
  bankDocRef?: string;
  dueDate?: string;
  expenseItem?: string;
  project?: string;
  product?: string;
  customAnalyses?: { [key: string]: string };
  gloss?: string;
}

export interface MatchedLineRef {
  voucherId: string;
  voucherNumber: number;
  voucherDate: string;
  voucherPeriod: string;
  lineIndex: number;
  accountId: string;
  accountCode: string;
  debit: number;
  credit: number;
  gloss?: string;
  documentRef?: string;
  auxiliaryRut?: string;
  auxiliaryName?: string;
}

export interface AccountMatch {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  matchedLines: MatchedLineRef[];
  totalAmount: number; // Monto total debitos/creditos pareados
  matchDate: string; // Fecha o Timestamp ISO (cuándo se hizo el pareo)
  fechaPareo?: string; // Fecha contable del pareo: la del movimiento más nuevo del grupo (YYYY-MM-DD)
  matchedBy?: string;
  notes?: string;
  creationMode?: 'MANUAL' | 'AUTOMATICO' | 'SUGERENCIA';
  status: 'CALZADO' | 'DESCALZADO';
  unmatchedAt?: string;
  unmatchedBy?: string;
}

export interface FiscalYear {
  id: string; // e.g. "2026"
  year: number;
  months: {
    [month: number]: 'Abierto' | 'Cerrado';
  };
}

export type AccountingVoucher = Voucher;

export interface Voucher {
  id: string;
  voucherNumber: number;
  /** Fecha y hora en que Finanzas revisó y grabó (o modificó) el comprobante por la solicitud de asiento. */
  validadoPorFinanzasEn?: string;
  companyId?: string;
  origin?: string;
  date: string; // YYYY-MM-DD
  period: string; // YYYY-MM
  type: 'Ingreso' | 'Egreso' | 'Traspaso';
  gloss: string;
  lines: VoucherLine[];
  totalDebit: number;
  totalCredit: number;
  status?: 'Valido' | 'Anulado' | 'Descuadrado' | 'Pendiente';
  isDescuadrado?: boolean;
  descuadreDifference?: number;
  anuladoAt?: string;
  anuladoReason?: string;
  anuladoPor?: string;
  anuladoEn?: string;
  motivoAnulacion?: string;
  requiereRevision?: boolean;
  motivoRevision?: string;
  createdFromRcvId?: string;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
  createdByUserEmail?: string;
  creationMode?: 'MANUAL' | 'IMPORTACION_RCV' | 'IMPORTACION_MASIVA' | 'SISTEMA' | 'AUTOMATICO';
  lastModifiedBy?: string;
  lastModifiedAt?: string;
}

export interface AuditLog {
  id?: string;
  timestamp: string; // ISO string e.g. 2026-08-25T11:03:39-07:00
  userId: string;
  userEmail: string;
  userRole?: string;
  studyId?: string;
  studyName?: string;
  companyId?: string;
  companyName?: string;
  action: 'LOGIN' | 'LOGOUT' | 'CREAR' | 'MODIFICAR' | 'ELIMINAR' | 'CONTABILIZAR' | 'ANULAR' | 'IMPORTACION_MASIVA' | 'PURGA' | 'EXPORTAR' | 'CREATE' | 'UPDATE';
  module: 'AUTENTICACION' | 'ESTUDIOS' | 'EMPRESAS' | 'COMPROBANTES' | 'RCV_COMPRAS' | 'RCV_VENTAS' | 'RCV_HONORARIOS' | 'PLAN_CUENTAS' | 'AUXILIARES' | 'PERIODOS_FISCALES' | 'PLANES' | 'SUPER_ADMINS' | 'USUARIOS' | 'DTE' | 'CONCILIACION' | 'F29' | 'PAGOS_COBRANZAS' | 'PARAMETROS_RCV' | 'DEMO_PURGE' | 'MARKETING_PROMO' | 'MARKETING_LANDING' | 'TESTIMONIOS' | 'PLANES_PRECIOS' | 'INVENTARIOS' | 'BODEGAS' | 'REPORTES_ANALITICOS' | 'PRESUPUESTOS';
  details: string;
  metadata?: { [key: string]: any };
}

export interface CompanyBudget {
  id: string; // e.g. "budget_ventas_2025"
  companyId: string;
  year: number;
  type: 'VENTAS' | 'GASTOS';
  monthlyBudget: { [month: number]: number }; // month 1-12 in CLP
  annualBudget: number;
  growthTargetPercent?: number;
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface RCVAccountingParams {
  /** IVA retenido por pagar al Fisco (facturas de compra 46/45 con retención total o parcial). */
  ivaRetenidoAccountId?: string;
  /** Compras exentas (gasto). Si falta, se usa la cuenta de gasto del proveedor o la de gastos por defecto. */
  exentoCompraAccountId?: string;
  /** Ventas exentas (ingreso). Si falta, se usa exentoAccountId (antiguo, compartido). */
  exentoVentaAccountId?: string;
  ivaDebitoAccountId?: string; // IVA Débito Fiscal (Ventas)
  ivaCreditoAccountId?: string; // IVA Crédito Fiscal (Compras)
  retencionBheAccountId?: string; // IVA Retenido / Retención BHE (Honorarios)
  exentoAccountId?: string; // Impuesto Exento / No Gravado
  otrosImpuestosAccountId?: string; // Impuestos Adicionales (ILA, Harinas, Licores, etc.)
  /** La empresa tiene derecho a recuperar el impuesto específico al diésel (Art. 7 Ley 18.502, F29 [127]). */
  recuperaDiesel?: boolean;
  ceecAccountId?: string; // Cuenta Activo Crédito Especial Empresas Constructoras (Art. 21 D.L. 910)
  isEmpresaConstructora?: boolean; // Tratamiento Especial Constructoras (Rebaja Crédito CEEC en Ventas)
  defaultCustomerAccountId?: string; // Clientes por Cobrar por Defecto
  defaultSupplierAccountId?: string; // Proveedores por Pagar por Defecto
  defaultHonorariosAccountId?: string; // Honorarios por Pagar por Defecto
  defaultSalesIncomeAccountId?: string; // Ingreso por Ventas por Defecto
  defaultCostOrExpenseAccountId?: string; // Costo / Gasto Compras por Defecto
  defaultHonorariosExpenseAccountId?: string; // Gasto Honorarios por Defecto
  defaultCostCenter?: string; // Centro de Costos por Defecto (Fallback si auxiliar no tiene)
  defaultExpenseItem?: string; // Ítem de Gasto por Defecto (Fallback si auxiliar no tiene)
  defaultProject?: string; // Proyecto por Defecto (Fallback si auxiliar no tiene)
  defaultProduct?: string; // Producto por Defecto (Fallback si auxiliar no tiene)
  defaultCustomAnalyses?: { [key: string]: string };
}

export interface MasterAccountingParameters extends RCVAccountingParams {
  // Ventas & Exportaciones
  exportSalesIncomeAccountId?: string; // Ventas Exportación (USD / Exentas)
  foreignCustomerAccountId?: string; // Clientes Extranjeros / Exterior (USD)
  
  // Compras & Importaciones
  foreignSupplierAccountId?: string; // Proveedores del Exterior (USD)
  importExpenseAccountId?: string; // Gastos de Importación / Aranceles
  
  // Remuneraciones & RRHH (Capa 1 -> Capa 2)
  salariesExpenseAccountId?: string; // Gasto Sueldos Base / Gratificaciones
  sueldosGastoAccountId?: string; // Alias
  nonTaxableExpenseAccountId?: string; // Gasto Asignaciones No Imponibles (Colación / Movilización)
  asignacionesGastoAccountId?: string; // Alias
  patronalContributionsExpenseAccountId?: string; // Aportes Patronales (SIS, Mutual, AFC Empleador)
  imposicionesGastoAccountId?: string; // Alias
  salariesPayableAccountId?: string; // Pasivo: Sueldos por Pagar (Líquido)
  sueldosPorPagarAccountId?: string; // Alias
  socialLawsPayableAccountId?: string; // Pasivo: Leyes Sociales por Pagar (Previred: AFP, Fonasa/Isapre, AFC, SIS, Mutual)
  leyesSocialesPorPagarAccountId?: string; // Alias
  uniqueTaxPayableAccountId?: string; // Pasivo: Retención Impuesto Único 2da Categoría por Pagar
  retencionSegundaCatAccountId?: string; // Alias
  
  // Activo Fijo & Depreciaciones
  depreciationExpenseAccountId?: string; // Gasto Depreciación del Ejercicio
  depreciacionGastoAccountId?: string; // Alias
  accumulatedDepreciationAccountId?: string; // Depreciación Acumulada (Activo Complementario)
  depreciacionAcumuladaAccountId?: string; // Alias
  monetaryCorrectionAccountId?: string; // Corrección Monetaria / Reajuste
  
  // Inventarios & Bodegas / Costo de Ventas
  costoVentasAccountId?: string; // Gasto / Costo de Ventas (5101...)
  inventarioAccountId?: string; // Activo Existencias / Mercaderías (1106...)
  inventoryCostExpenseAccountId?: string; // Alias
  inventoryAssetAccountId?: string; // Alias

  // Rendiciones de Gastos & Viáticos
  fondosPorRendirAccountId?: string; // Activo Anticipos / Fondo por Rendir Colaborador (1105...)
  gastosMenoresAccountId?: string; // Gasto Boletas y Gastos Menores (4201...)

  // Tesorería & Bancos / Diferencia de Cambio
  primaryBankAccountId?: string; // Banco Operativo Principal
  exchangeGainAccountId?: string; // Diferencia de Cambio - Ganancia (Resultado Positivo)
  exchangeLossAccountId?: string; // Diferencia de Cambio - Pérdida (Resultado Negativo)
  
  updatedAt?: string;
  updatedBy?: string;
}

export interface ExpenseReportItem {
  id: string;
  date: string; // YYYY-MM-DD
  documentType: 'BOLETA' | 'FACTURA' | 'PEAJE' | 'TICKET' | 'VALE' | 'OTRO';
  documentNumber: string;
  supplierRut?: string;
  supplierName: string;
  category: 'ALIMENTACION' | 'COMBUSTIBLE' | 'PEAJES' | 'ALOJAMIENTO' | 'TRANSPORTE' | 'MATERIALES' | 'GASTOS_MENORES';
  description: string;
  amount: number; // Monto total en pesos ($ CLP)
  expenseAccountId?: string;
  expenseAccountCode?: string;
  expenseAccountName?: string;
  costCenter?: string;
}

export interface ExpenseReport {
  id: string;
  folio: string; // Ej: "RDG-001"
  period: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  title: string;
  responsibleRut: string;
  responsibleName: string;
  employeeId?: string;
  status: 'BORRADOR' | 'ENVIADA' | 'APROBADA' | 'CENTRALIZADA';
  initialAdvanceAmount: number; // Anticipo / Fondo Fijo ($)
  totalExpensesAmount: number; // Total rendido ($)
  balanceAmount: number; // Saldo a favor o en contra ($)
  items: ExpenseReportItem[];
  voucherId?: string;
  voucherNumber?: number | string;
  centralizedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PaymentItem {
  rcvDocId?: string;
  rut: string;
  razonSocial: string;
  tipoDoc: string;
  folio: string;
  montoTotal: number;
  montoPagar: number;
  /** Cuenta por pagar donde está el documento */
  cuentaId?: string;
  bancoDestino?: string;
  tipoCuentaDestino?: string;
  numeroCuentaDestino?: string;
  emailAviso?: string;
}

export interface PaymentBatch {
  id: string;
  batchNumber: number;
  date: string; // YYYY-MM-DD
  period: string; // YYYY-MM
  bankAccountId: string;
  bankAccountCode: string;
  bankAccountName: string;
  totalAmount: number;
  itemsCount: number;
  status: 'Borrador' | 'Procesado' | 'Anulado';
  gloss: string;
  voucherId?: string;
  items: PaymentItem[];
  createdAt: string;
}

export interface CollectionItem {
  rcvDocId?: string;
  rut: string;
  razonSocial: string;
  tipoDoc: string;
  folio: string;
  montoTotal: number;
  montoCobrado: number;
  /** Cuenta de clientes donde está el documento */
  cuentaId?: string;
}

export interface CollectionRecord {
  id: string;
  recordNumber: number;
  date: string; // YYYY-MM-DD
  period: string; // YYYY-MM
  paymentMethod: 'Transferencia' | 'Efectivo' | 'Cheque' | 'Transbank' | 'Compensación' | 'Compensación / Nota de Crédito' | 'Otro' | string;
  depositAccountId: string;
  depositAccountCode: string;
  depositAccountName: string;
  totalAmount: number;
  gloss: string;
  status: 'Valido' | 'Anulado';
  voucherId?: string;
  items: CollectionItem[];
  createdAt: string;
}

export interface BankStatementLineClientInput {
  identifiedAt?: string;
  identifiedByEmail?: string;
  identifiedByName?: string;
  explanation: string; // Explicación o glosa dada por el dueño de empresa (ej: "Combustible camioneta", "Pago factura 451 Sodimac")
  suggestedCategory?: 'PROVEEDOR' | 'CLIENTE' | 'RETIRO_SOCIO' | 'GASTO_GENERAL' | 'REMUNERACION' | 'IMPUESTO' | 'TRANSFERENCIA_INTERNA' | 'OTRO';
  suggestedRut?: string;
  suggestedRazonSocial?: string;
  suggestedAccountId?: string;
  suggestedAccountCode?: string;
  suggestedAccountName?: string;
  suggestedDocRef?: string;
  attachmentName?: string;
  notes?: string;
  status?: 'PENDIENTE_REVISION' | 'CONTABILIZADO';
}

export interface BankStatementLine {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  documentNumber?: string;
  charge: number; // Cargo en cuenta (Egreso)
  deposit: number; // Abono en cuenta (Ingreso)
  balance: number;
  matchedVoucherId?: string;
  matchedVoucherNumber?: number;
  matchedVoucherPeriod?: string; // Período del comprobante contable vinculado (ej: 2026-02)
  matchedStatus: 'Pendiente' | 'Conciliado' | 'No_Corresponde';
  clientInput?: BankStatementLineClientInput;
}

export interface BankReconciliation {
  id: string;
  period: string; // YYYY-MM
  bankAccountId: string;
  bankAccountCode: string;
  bankAccountName: string;
  statementDate: string;
  bankInitialBalance?: number; // Saldo Inicial según Cartola (Mes Anterior)
  bankFinalBalance: number; // Saldo Final según Cartola
  bookFinalBalance: number; // Saldo según Libro Mayor
  unmatchedCharges: number;
  unmatchedDeposits: number;
  outstandingChecks: number;
  depositsInTransit: number;
  reconciledBalance: number;
  calculatedBookBalance?: number;
  calculatedBankBalance?: number;
  difference: number;
  status: 'Cuadrado' | 'Descuadrado';
  notes?: string;
  /** Cartola cerrada: no admite cambios hasta que se reabra */
  cerrada?: boolean;
  cerradaEn?: string;
  cerradaPor?: string;
  historialCierre?: { accion: 'CERRAR' | 'REABRIR'; fecha: string; usuario: string; motivo?: string }[];
  lines: BankStatementLine[];
  updatedAt: string;
}

export interface JuniorGlossRule {
  id?: string;
  studyId?: string;
  companyId?: string;
  title?: string;
  pattern: string; // Subcadena o texto a buscar en la glosa de la cartola (ej: "COMISION", "PAC TRANSBANK", "INTERESES")
  matchType?: 'CONTAINS' | 'STARTS_WITH' | 'EXACT';
  movementType: 'ALL' | 'CARGO' | 'ABONO'; // CARGO -> Comprobante de Egreso, ABONO -> Comprobante de Ingreso
  accountId: string;
  accountCode: string;
  accountName: string;
  auxiliaryRut?: string;
  auxiliaryName?: string;
  targetGloss?: string; // Glosa personalizada para el comprobante contable (opcional)
  costCenter?: string;
  expenseItem?: string;
  project?: string;
  product?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  timesUsed?: number;
}

export interface CustomF29Code {
  id: string;
  code: string; // ej: '542', '586'
  name: string; // ej: 'Retención Harinas 12%', 'ILA Licores 31.5%'
  section: 'Debito' | 'Credito' | 'Retencion' | 'ImpuestoAdicional';
  amount: number;
  active: boolean;
}

export interface F29AccountingParams {
  ivaDebitoAccountId?: string;
  ivaCreditoAccountId?: string;
  ivaPagarAccountId?: string;
  remanenteAccountId?: string;
  correccionMonetariaAccountId?: string; // Cuenta Ganancia/Pérdida por Corrección Monetaria / Reajuste Remanente
  superavitValorRazonableAccountId?: string; // Patrimonio: alza de activo fijo a valor razonable
  perdidaValorRazonableAccountId?: string; // Resultado: baja de activo fijo a valor razonable
  resultadosAcumuladosAccountId?: string; // Patrimonio: recibe el superávit de los activos dados de baja
  ivaPostergadoAccountId?: string; // Cuenta IVA Postergado por Pagar (ej: 2-1-03-05)
  ppmAccountId?: string;
  retencionHonorariosAccountId?: string;
  impuestoUnicoAccountId?: string;
  impuestosPorPagarAccountId?: string;
  ceecAccountId?: string; // Crédito especial empresas constructoras por recuperar (activo)
  ilaDebitoAccountId?: string; // ILA débito (impuesto adicional Art. 42 por pagar)
  ilaCreditoAccountId?: string; // ILA crédito (impuesto adicional Art. 42 soportado en compras)
  ilaRemanenteAccountId?: string; // Remanente crédito Art. 42 (cód. 507/508)
  dieselAccountId?: string; // Impuesto específico diésel por recuperar (cód. 127)
}

export interface F29TaxSettings {
  regimenTributario: '14_D3_PROPYME_GENERAL' | '14_D8_PROPYME_TRANSPARENTE' | '14_A_SEMI_INTEGRADO' | 'RENTA_PRESUNTA';
  ppmRate: number; // Porcentaje, ej: 0.25, 0.5, 1.0, 1.25
  previousMonthRemanenteUTM: number;
  /** El usuario fijó a mano el remanente de este mes: no se reemplaza por el arrastre del mes anterior. */
  remanenteFijadoManual?: boolean;
  /** La tasa PPM la fijó el contador (no se reemplaza por la sugerida del régimen). */
  ppmTasaManual?: boolean;
  /** Remanente del crédito especial empresas constructoras (cód. 128) fijado a mano, en pesos. */
  ceecRemanenteFijadoManual?: boolean;
  ceecRemanenteManualPesos?: number;
  utmValue: number; // Valor UTM del mes tributario
  honorariosTaxRate: number; // Porcentaje de retención, ej: 13.75, 14.5
  impuestoUnicoSegundaCategoria: number; // Retención sueldos/salarios
  ivaUsoComunFactor: number; // 0.0 a 1.0 (1.0 = 100% recuperable)
  retencionCambioSujeto: number;
  prestamoSolidarioRetencion?: number;
  ivaPostergadoActivo?: boolean;
  ivaPostergadoMonto?: number; // Cód. 756
}

export interface F29DebitoFiscal {
  ventasAfectasNeto: number;
  debitoFacturasEmitidas: number; // Cód 503 / 502
  ventasExportacionTotal?: number; // Cód 020 / 585 (Facturas de Exportación DTE 110/111/112)
  docsExportCount?: number; // Cantidad de documentos de exportación
  ventasBoletasNeto: number;
  debitoBoletasEmitidas: number; // Cód 110 / 111
  debitoNotasDebito: number; // Cód 512 / 513
  creditoNotasCreditoEmitidas: number; // Cód 509 / 510
  ceecCreditoConstructora?: number; // Cód 126 / 128 (-) Crédito Especial Empresas Constructoras Art. 21 DL 910
  totalDebitoFiscal: number; // Cód 538
  ventasExentasTotal: number; // Cód 586 / 142
  docsCount: number;
  cantFacturasEmitidas?: number; cantBoletas?: number; cantNDEmitidas?: number; cantNCEmitidas?: number; cantExentas?: number;
}

export interface F29CreditoFiscal {
  creditoDelMes?: number; // Crédito del mes sin el remanente anterior
  comprasGiroNeto: number;
  creditoFacturasRecibidas: number; // Cód 520 (cantidad 519)
  comprasActivoFijoNeto: number;
  creditoActivoFijo: number; // Cód 525 (cantidad 524)
  creditoSupermercados?: number; // Cód 762 (cantidad 761)
  creditoBienesRaices?: number; // Cód 766 (cantidad 765)
  cantFacturasGiro?: number; cantActivoFijo?: number; cantSupermercados?: number; cantBienesRaices?: number;
  cantNotasCredito?: number; cantNotasDebito?: number; cantNoRecuperable?: number; netoNoRecuperable?: number; cantComprasExentas?: number; montoComprasExentas?: number;
  creditoNotasDebitoRecibidas: number; // Cód 532 (cantidad 531)
  debitoNotasCreditoRecibidas: number; // Cód 528 (cantidad 527)
  ivaNoRecuperable: number; // Informativo: IVA sin derecho a crédito (cód. 564/521 son cantidad y neto)
  ivaUsoComunTotal: number;
  ivaUsoComunRecuperable: number;
  remanenteMesAnteriorUTM: number; // Cód 504
  remanenteMesAnteriorPesos: number; // Cód 563
  remanenteHistoricoPesos?: number;
  reajusteCorreccionMonetariaRemanente?: number; // Reajuste Art. 27 DL 825
  totalCreditoFiscal: number; // Cód 537 / 528
  docsCount: number;
}

export interface F29Retenciones {
  baseHonorariosBruto: number;
  retencionHonorarios: number; // Cód 151 / 152
  retencionTerceros: number;
  impuestoUnicoTrabajadores: number; // Cód 48 / 49
  prestamoSolidario: number;
  totalRetenciones: number;
  docsCount: number;
  totalHonorariosBruto?: number;
  docsWithRetentionCount?: number;
  docsSinRetentionCount?: number;
  tasaEfectivaHonorarios?: number;
}

export interface FiniquitoRecord {
  id?: string;
  companyId: string;
  employeeId: string;
  employeeRut: string;
  employeeName: string;
  causalTermino: string;
  causalNombre: string;
  fechaIngreso: string;
  fechaCese: string;
  anosServicio: number;
  ultimaRemuneracion: number;
  
  montoIndemnizacionAnosServicio: number;
  montoSustitutivaAvisoPrevio: number;
  diasVacacionesPendientes: number;
  montoVacacionesProporcionales: number;
  otrosHaberesFiniquito: number;
  
  descuentosPrestamos: number;
  descuentosOtros: number;
  
  totalBrutoFiniquito: number;
  totalDescuentosFiniquito: number;
  totalLiquidoFiniquito: number;
  
  fechaPago: string;
  estado: 'BORRADOR' | 'FIRMADO' | 'PAGADO';
  createdAt: string;
}

export interface F29PPM {
  baseImponibleVentas: number; // Cód 120 / 563
  tasaPPM: number; // Cód 115
  montoPPM: number; // Cód 062 / 063
}

export interface F29ResumenTotal {
  /** ILA Art. 42: determinado (506), remanente siguiente (507), remanente anterior (508), débitos (602), créditos del mes */
  ila506?: number; ila507?: number; ila508?: number; ila602?: number; ilaCreditosMes?: number;
  /** Recuperación impuesto específico diésel (127) */
  diesel127?: number;
  ivaPagar: number;
  ivaPostergado?: number; // Cód. 756
  ivaPagarNetoPostergacion?: number; // Saldo a pagar tras postergación
  remanenteParaSiguienteMes: number;
  remanenteParaSiguienteMesUTM: number;
  reajusteCorreccionMonetaria?: number;
  retencionesPagar: number;
  ppmPagar: number;
  otrosImpuestos: number;
  customCodesTotal?: number;
  totalPagarF29: number; // Cód 91
  determinado595?: number; // Sub total impuesto determinado
  ceecMes?: number; // Cód 126
  ceecRemanenteAnterior?: number; // Cód 128 (reajustado)
  ceecRemanenteAnteriorUTM?: number;
  ceecReajuste?: number;
  ceecTotal571?: number; // Cód 571
  ceecImputado?: number;
  totalDeterminado547?: number; // Cód 547
  remanenteCeec?: number; // Cód 130
  remanenteCeecUTM?: number;
  notaCeec?: string;
}

export interface F29Declaration {
  id: string;
  period: string; // YYYY-MM
  status: 'Borrador' | 'Validado' | 'Declarado' | 'Pagado';
  folioSII?: string;
  pdfResumenUrl?: string;
  f29CodeSettings?: { [key: string]: boolean };
  customCodes?: CustomF29Code[];
  f29AccountParams?: F29AccountingParams;
  declarationDate?: string;
  paymentDate?: string;
  settings: F29TaxSettings;
  debitoFiscal: F29DebitoFiscal;
  creditoFiscal: F29CreditoFiscal;
  retenciones: F29Retenciones;
  ppm: F29PPM;
  resumen: F29ResumenTotal;
  voucherId?: string;
  voucherNumber?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// ----------------------------------------------------
// TABLAS MAESTRAS DE ANÁLISIS CONTABLES (CATÁLOGOS)
// ----------------------------------------------------

export interface CostCenterMaster {
  id: string;
  companyId: string;
  code: string; // e.g. CC-001, ADM, PROD
  name: string; // e.g. Administración Central, Operaciones, Ventas
  area?: string; // e.g. Gerencia General, Comercial, Mina
  description?: string;
  estado: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpenseItemMaster {
  id: string;
  companyId: string;
  code: string; // e.g. GTO-ARR, GTO-LUM, GTO-REM
  name: string; // e.g. Arriendos de Inmuebles, Servicios Básicos, Remuneraciones
  category?: string; // Fijo, Variable, Operacional, No Operacional, Administrativo
  description?: string;
  estado: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface NonSiiDocTypeMaster {
  id: string;
  companyId: string;
  code: string; // e.g. VALE_CAJA, REND_GASTO, REC_INT, COMP_TRF, LIQ_SUELDO, CONTRATO
  name: string; // e.g. Vale Provisorio de Caja Chica, Rendición de Gastos, Recibo Interno
  description?: string;
  estado: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectMaster {
  id: string;
  companyId: string;
  code: string; // e.g. PROY-01, OBRA-NORTE
  name: string; // e.g. Edificio Costanera, Proyecto TI 2026
  clientOrLocation?: string; // e.g. Minera Escondida / Antofagasta
  description?: string;
  fechaInicio?: string;  // YYYY-MM-DD inicio de la obra o faena
  fechaTermino?: string; // YYYY-MM-DD término de la obra o faena (cuando se sabe)
  estado: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductMaster {
  id: string;
  companyId: string;
  code: string; // e.g. PROD-100, SERV-01
  name: string; // e.g. Servicio de Asesoría Mensual, Producto Terminado A
  unit?: string; // UN, HRS, MES, KG, GL
  description?: string;
  estado: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomAnalysisTableItem {
  id: string;
  companyId: string;
  analysisColumnName: string; // e.g. "SUCURSAL", "ZONA", "VEHICULO"
  code: string; // e.g. SUC-01, ZONA-SUR, PAT-ABCD12
  name: string; // e.g. Sucursal Las Condes, Zona Austral, Camioneta Toyota
  description?: string;
  estado: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface SavedAccountingQuery {
  id: string;
  name: string;
  description?: string;
  sourceType: 'MAYOR' | 'PROVEEDORES_RCV' | 'CLIENTES_RCV' | 'BANCO_CARTOLA' | 'PARTIDAS_ABIERTAS' | 'NOMINA_PAGO' | 'COMPARATIVO';
  accountCode?: string;
  accountCodes?: string[]; // Soporte para multi-cuenta contable
  accountName?: string;
  cutoffDate?: string; // "HOY", "2026-04-30", o fecha YYYY-MM-DD
  dateFrom?: string;
  statusFilter?: 'TODOS' | 'PENDIENTES' | 'COMPENSADOS';
  rutFilter?: string;
  costCenterFilter?: string;
  expenseItemFilter?: string;
  docTypeFilter?: string;
  viewMode?: 'DETALLE' | 'PIVOT' | 'CONCILIACION' | 'NOMINA_PAGO' | 'COMPARATIVO';
  pivotGroupBy?: 'ACCOUNT' | 'COST_CENTER' | 'AUXILIARY' | 'PERIOD' | 'EXPENSE_ITEM';
  comparisonPeriod1?: string;
  comparisonPeriod2?: string;
  columns?: string[];
  isPredefined?: boolean;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface MarketingPromoConfig {
  id?: string;
  enabled: boolean;
  badgeText: string; // e.g. "WhatsApp Oficial" o "Promoción Especial"
  headline: string; // e.g. "Pide tu prueba gratis de 15 días"
  whatsappNumber: string; // e.g. "56946318783"
  whatsappCustomMessage: string; // e.g. "Hola!! Quiero usar GEST_OK"
  targetUrl?: string; // Optional direct URL
  actionType: 'whatsapp' | 'url';
  buttonColor?: string; // e.g. "#25D366" or "emerald"
  updatedAt?: string;
  updatedBy?: string;
}

// Control de Hojas Timbradas y Folios Autorizados por el SII
export interface SiiFolioAuthorization {
  id: string;
  companyId: string;
  resolutionNumber: string; // N° Resolución Timbraje SII
  resolutionDate: string; // Fecha Resolución
  startFolio: number; // Folio Inicial Autorizado (ej: 1)
  endFolio: number; // Folio Final Autorizado (ej: 1000)
  totalFolios: number; // Cantidad total
  currentFolio: number; // Próximo Folio Disponible a Utilizar
  status: 'Activa' | 'Agotada' | 'Anulada';
  observations?: string;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
}

// Historial / Registro de Consumo de Folios por Libro Oficial Impreso
export interface FolioUsageLog {
  id: string;
  companyId: string;
  studyId?: string;
  authorizationId?: string;
  resolutionNumber?: string;
  bookType: 'Libro Diario' | 'Libro Mayor' | 'Balance 8 Columnas' | 'Balance IFRS' | 'Estado de Resultados' | 'Libro Inventarios y Balances' | 'RLI / Capital Propio' | 'DDJJ 1847' | string;
  bookTitle?: string;
  exerciseYear?: number;
  periodLabel?: string;
  period?: string;
  startFolio: number;
  endFolio: number;
  pagesCount?: number;
  totalFoliosUsed?: number;
  printedAt: string;
  printedBy?: string;
  printedByUserEmail?: string;
  electronicFileHash?: string;
  status?: string;
  notes?: string;
}

export interface Warehouse {
  id: string;
  companyId: string;
  code: string; // e.g. "BOD-01", "BOD-MATRIZ"
  name: string; // e.g. "Bodega Central - Casa Matriz"
  address?: string;
  responsible?: string;
  phone?: string;
  isDefault?: boolean;
  estado: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductService {
  id: string;
  companyId?: string;
  code: string; // SKU / Código interno
  name: string;
  type: 'PRODUCT' | 'SERVICE'; // Controla si mueve Kardex/Stock o no
  unitOfMeasure: string; // UN, HRS, GL, KG, M, etc.
  unit?: string; // Compatibilidad ProductMaster
  description?: string; // Compatibilidad ProductMaster
  salesPrice: number; // Neto
  purchaseCost: number; // Neto / PMP
  contabilizaEnRecepcion?: boolean; // Módulo Compras: true/omitido = la recepción contabiliza contra Facturas por Recibir; false = se contabiliza solo con la factura
  contabilizaEnEntrega?: boolean; // Módulo Ventas: true/omitido = la entrega devenga el ingreso contra Facturas por Emitir; false = se contabiliza solo con la factura
  
  // Imputación contable y operativa
  salesAccountId?: string; // Cuenta Ingreso (ej: 410101 Ventas Servicios)
  purchaseAccountId?: string; // Cuenta Gasto/Activo (ej: 510201 Honorarios o 110601 Mercaderías)
  costOfGoodsAccountId?: string; // Cuenta Costo de Ventas (ej: 610101 Costo de Ventas)
  inventoryAssetAccountId?: string; // Cuenta Activo Realizable (ej: 110601 Mercaderías en Bodega)
  defaultCostCenterId?: string; // Centro de Costo por defecto
  defaultItemGastoId?: string; // Ítem / Clasificación de Gasto
  defaultWarehouseId?: string; // Bodega asignada por defecto
  
  // Control de inventario (Solo aplica si type === 'PRODUCT')
  currentStock: number;
  minStock: number;
  allowNegativeStock: boolean;
  stocksByWarehouse?: { [warehouseId: string]: number }; // Desglose físico por bodega
  
  category?: string;
  barcode?: string;
  taxExempt?: boolean;
  estado?: 'Activo' | 'Inactivo';
  createdAt?: string;
  updatedAt?: string;
}

export interface CommercialItemLine {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  type: 'PRODUCT' | 'SERVICE';
  quantity: number;
  unitOfMeasure: string;
  unitPriceNeto: number;
  unitCostNeto: number; // Costo PMP en el momento de la venta
  discountPct?: number;
  subtotalNeto: number;
  ivaAmount: number;
  total: number;
  
  // Imputación contable específica
  salesAccountId?: string;
  purchaseAccountId?: string;
  costCenterId?: string;
  expenseItemId?: string;
}

export interface CommercialDocument {
  id: string;
  companyId: string;
  operationType: 'VENTA' | 'COMPRA'; // Venta (Clientes) o Compra (Proveedores)
  documentType: 'COTIZACION' | 'ORDEN_VENTA' | 'FACTURA_VENTA' | 'FACTURA_EXPORTACION' | 'ORDEN_COMPRA' | 'RECEPCION_COMPRA' | 'FACTURA_COMPRA' | 'GUIA_DESPACHO';
  folio: number | string;
  date: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  period: string; // YYYY-MM
  
  // Contraparte
  auxiliaryId?: string;
  rutContraparte: string;
  razonSocialContraparte: string;
  giroContraparte?: string;
  direccionContraparte?: string;
  
  // Logística y Bodega
  warehouseId?: string;
  warehouseName?: string;
  
  // Detalle de ítems
  items: CommercialItemLine[];
  
  // Totales
  subtotalNeto: number;
  ivaAmount: number;
  totalAmount: number;
  totalCostPmp?: number; // Costo total valorizado PMP de los productos
  
  // Estado y enlaces contables
  status: 'Borrador' | 'Emitida' | 'Aprobada' | 'Facturada' | 'Contabilizada' | 'Anulada';
  stockUpdated: boolean; // Si ya impactó el inventario/Kardex
  voucherIdVentaCompra?: string; // Voucher de Venta o Compra (Ingreso/Gasto/CXC/CXP)
  voucherIdCostoVentas?: string; // Asiento automático de Costo de Ventas (610101 Débito / 110601 Crédito)
  
  observations?: string;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
}

export interface InventoryMovement {
  id: string;
  companyId: string;
  productId: string;
  productCode: string;
  productName: string;
  date: string;
  type: 'IN' | 'OUT' | 'ADJUSTMENT';
  movementReason: 'COMPRA' | 'VENTA' | 'GUIA_DESPACHO' | 'MERMA' | 'AJUSTE_INVENTARIO' | 'CONSUMO_INTERNO' | 'DEVOLUCION' | 'APERTURA' | 'TRASPASO_BODEGA';
  quantity: number;
  unitCost: number;
  totalCost: number;
  previousStock: number;
  resultingStock: number;
  warehouseId?: string;
  warehouseName?: string;
  targetWarehouseId?: string;
  targetWarehouseName?: string;
  voucherId?: string;
  commercialDocId?: string;
  /** Cuenta que eligió el usuario como contrapartida: se propone la próxima vez */
  contraAccountId?: string;
  documentNumber?: string;
  documentType?: string;
  rutContraparte?: string;
  razonSocialContraparte?: string;
  observations?: string;
  createdAt: string;
  createdBy?: string;
}

export type ContractType = 'INDEFINIDO' | 'PLAZO_FIJO' | 'OBRA_FAENA' | 'PART_TIME';

/** Un contrato dentro de la relación con el trabajador. Al recontratar se agrega uno nuevo: la antigüedad no se acumula. */
/** Lo que el contador confirma para las DDJJ de renta. Sin respuesta = pendiente. */
export interface ConfirmacionesDdjj {
  sinExentas?: boolean; sinZonaExtrema?: boolean; sinAgricolas?: boolean; sinAccesorias?: boolean;
  /** clave: RUT|fecha de término */
  terminos?: Record<string, { finiquitado?: boolean; noGravada?: number; renta?: number }>;
  sinIslaPascua?: boolean; restoHonorarios?: boolean;
  /** DJ 1948: cuentas donde se registran retiros, dividendos y remesas, y datos para imputarlos */
  cuentasRetiros?: string[]; rutPorMovimiento?: Record<string, string>; porAcciones?: boolean; sinCreditos2016?: boolean; sinExcesosPrevios?: boolean; rutElaborador?: string;
  propietarios?: { rut: string; nombre?: string; calidad?: 1 | 2; acciones?: number; porcentaje?: number; tipo?: 'PN' | 'PE' | 'JE' | 'EI' | 'ER' | 'OT' }[];
  /** DJ 1909: cuentas de gastos rechazados, a quién benefició cada gasto ('NO' = a ningún propietario) y uso de bienes */
  cuentasRechazados?: string[]; cuentasSinBeneficiario?: string[]; beneficiarioPorMovimiento?: Record<string, string>; sinMasBeneficios?: boolean; sinBeneficios1909?: boolean;
  usos1909?: { rut: string; clase: 'AUTO' | 'RAIZ' | 'OTRO' | 'GARANTIA'; detalle?: string; valor?: number; depreciacion?: number; meses?: number; pagado?: number }[];
  /** DJ 1946: beneficiarios en el exterior, pagos del año y cuentas donde se contabilizan */
  cuentasExterior?: string[]; sinPagosExterior?: boolean; pagadorNatural?: { apellidos?: string; nombre?: string }; beneficiarios1946?: import('./ddjj').Beneficiario1946[]; pagos1946?: import('./ddjj').Pago1946[];
  /** DJ 1847 y 1926: códigos del SII confirmados por cuenta y por ajuste, valores tributarios y antecedentes */
  clasif1847?: Record<string, { c: string; p?: number }>; vt1847?: Record<string, number>; vtRevisados?: boolean; extras1847?: { nombre: string; clasif?: string; vt?: number }[];
  ante1847?: { actividad?: number; entidad?: 'CMF' | 'OTRA' | 'NO APLICA'; anioIfrs?: number; folioInicio?: number; folioFinal?: number; ajustesRli?: boolean };
  ajustes1926?: Record<string, { p: number; c: string }>; folios1926?: { folioInicio?: number; folioFinal?: number }; sinAjustesPatrimonio?: boolean;
  /** DJ 1943: renta presunta y contabilidad simplificada; retiros por RUT si la contabilidad no está en el sistema */
  datos1943?: { presunta?: boolean; simplificada?: boolean; actividades?: { clase: 'AGRICOLA' | 'PASAJEROS' | 'CARGA' | 'MINERA'; detalle?: string; valor?: number }[]; totales?: { C15?: number; C19?: number; C20?: number; C21?: number; C32?: number; C33?: number } };
  retirosManuales?: Record<string, number>;
  /** DJ 1947: totales de la empresa por asignar */
  totales1947?: { C3: number; C4: number; C6: number; C7: number; C8: number; C9: number; C11: number; C12: number; C13: number; C14: number };
  saldos1948?: { C9: number; C12: number; C13: number; rai: number; ddan: number; C10: number; C11: number; C15: number; C16: number; C32: number; sacSin: number; sacCon: number; tasaIdpc: number };
  /** DJ 1835: A arrendataria, C corredora */
  tipoDeclarante1835?: 'A' | 'C';
  tipoHonorario?: Record<string, 'DIRECTOR_10' | 'DIRECTOR_35'>;
}
export interface ContratoLaboral {
  id: string;
  tipo: ContractType;
  fechaInicio: string;      // YYYY-MM-DD
  fechaTermino?: string;    // YYYY-MM-DD; vacío = vigente
  obraId?: string;          // obra o faena del maestro de Proyectos / Obras
  obraFaena?: string;       // nombre de la obra, faena o servicio (o descripción libre)
  causalTermino?: string;   // código de causal (Art. 159, 160, 161)
}
/** Cambio de condiciones previsionales/contractuales de un trabajador, vigente DESDE un mes (YYYY-MM).
 *  Los campos base del trabajador son las condiciones iniciales; cada tramo las modifica desde su mes. */
export interface EmployeeCondicion {
  id: string;
  desde: string; // YYYY-MM (primer mes en que rige)
  hasta?: string; // YYYY-MM (último mes en que rige); vacío = sigue vigente
  pensionSystem?: PensionSystem;
  pensionCommissionPercent?: number;
  healthSystem?: HealthSystem;
  healthPlanType?: HealthPlanType;
  healthPlanValue?: number;
  isapreGesValue?: number;
  contractType?: ContractType;
  hasCesantiaAFC?: boolean;
  // Haberes y descuentos pactados con vigencia (bonos temporales, cuotas de préstamo, etc.)
  colacionPactada?: number;
  movilizacionPactada?: number;
  viaticosPactados?: number;
  bonosPactados?: number;
  otrosImponiblesPactados?: number;
  otrosNoImponiblesPactados?: number;
  descuentoSeguroComplementario?: number;
  descuentoAhorroBienestar?: number;
  descuentoPrestamoCuota?: number;
  otrosDescuentosPactados?: number;
  motivo?: string;
  respaldoId?: string; // documento de respaldo opcional (FUN, carta, anexo)
  respaldoNombre?: string;
  registradoPor?: string;
  registradoEn?: string;
}

export type PensionSystem = 'CAPITAL' | 'CUPRUM' | 'HABITAT' | 'MODELO' | 'PLANVITAL' | 'PROVIDA' | 'UNO' | 'INP' | 'JUBILADO_COTIZA' | 'JUBILADO_NO_COTIZA';
export type HealthSystem = 'FONASA' | 'BANMEDICA' | 'COLMENA' | 'CONSALUD' | 'CRUZ_BLANCA' | 'NUEVA_MASVIDA' | 'VIDA_TRES' | 'ESENCIAL' | 'ISALUD';
export type HealthPlanType = 'FONASA_7' | 'ISAPRE_UF' | 'ISAPRE_PESOS' | 'ISAPRE_PORCENTAJE';
export type ApvType = 'REGIMEN_A' | 'REGIMEN_B' | 'NINGUNO';
export type TramoCargaFamiliar = 'A' | 'B' | 'C' | 'D' | 'SIN_TRAMO';

export interface Employee {
  id: string;
  companyId: string;
  rut: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  birthDate?: string;
  gender?: 'M' | 'F' | 'OTRO';
  nationality?: string;
  hireDate: string;          // inicio del contrato vigente
  terminationDate?: string;  // término del contrato vigente
  contratos?: ContratoLaboral[]; // historial de contratos (recontrataciones)
  position: string;
  department?: string;
  costCenterId?: string;
  contractType: ContractType;
  workHoursPerWeek: number;
  baseSalary: number; // Sueldo Base Mensual en CLP
  isSueldoEmpresarial?: boolean; // Contrato / Sueldo Empresarial (Socio / Dueño - Renta Variable)
  isPartTime?: boolean; // Jornada Parcial / Medio Tiempo
  hasGratificacionLegal: boolean; // 25% con tope 4.75 IMM / 12 (Art. 50 Código del Trabajo)
  gratificacionType?: 'ART_50' | 'CONVENIDA' | 'SIN_GRATIFICACION';
  pensionSystem: PensionSystem;
  pensionCommissionPercent?: number; // Comisión AFP
  healthSystem: HealthSystem;
  healthPlanType: HealthPlanType;
  healthPlanValue: number; // Valor Isapre en UF o Pesos (0 si Fonasa)
  isapreGesValue?: number; // Cotización GES en UF o Pesos
  hasCesantiaAFC: boolean; // Seguro de cesantía
  apvType?: ApvType;
  apvInstitution?: string;
  apvAmount?: number; // Monto APV en Pesos
  cargasFamiliares: number;
  tramoCargaFamiliar: TramoCargaFamiliar;
  colacionPactada?: number;
  movilizacionPactada?: number;
  viaticosPactados?: number;
  bonosPactados?: number;
  otrosImponiblesPactados?: number;
  otrosNoImponiblesPactados?: number;
  descuentoSeguroComplementario?: number;
  descuentoAhorroBienestar?: number;
  descuentoPrestamoCuota?: number;
  descuentoJudicialPensionAlimentos?: number; // Retención judicial de pensión de alimentos ($ CLP)
  descuentoJudicialTipo?: 'MONTO_FIJO' | 'PORCENTAJE_LIQUIDO' | 'UTM';
  descuentoJudicialValor?: number;
  otrosDescuentosPactados?: number;
  contractText?: string;
  contractStatus?: 'VIGENTE' | 'PENDIENTE_FIRMA' | 'TERMINADO';
  contractGeneratedDate?: string;
  contractObservations?: string;
  bankName?: string;
  bankAccountType?: 'CORRIENTE' | 'VISTA' | 'RUT' | 'AHORRO';
  bankAccountNumber?: string;
  salaryHistory?: SalaryHistoryEntry[];
  condiciones?: EmployeeCondicion[]; // cambios de AFP / salud / contrato con vigencia "desde"
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface SalaryHistoryEntry {
  id: string;
  employeeId: string;
  baseSalary: number; // Sueldo Base Mensual pactado en CLP
  startDate: string; // YYYY-MM o YYYY-MM-DD
  endDate?: string | null; // null si se encuentra vigente
  isCurrent: boolean;
  reason?: string; // ej: 'Contrato Inicial', 'Reajuste IPC', 'Ascenso y Nuevas Funciones', 'Ajuste Salarial'
  documentFolio?: string;
  observations?: string;
  createdAt: string;
}

export interface PayrollParameters {
  period: string; // YYYY-MM
  uf: number;
  utm: number;
  imm: number; // Ingreso Mínimo Mensual ($500.000)
  topeImponibleAfpUf: number; // 84.3 UF
  topeImponibleAfcUf: number; // 126.6 UF
  tasaSisPercent: number; // 1.49% o 1.62%
  tasaMutualPercent: number; // Tasa Mutual Total (Básica + SANNA + Adicional)
  tasaMutualBasePercent?: number; // Tasa Base Ley 16.744 (0.90%)
  tasaLeySannaPercent?: number; // Ley SANNA (0.03%)
  tasaMutualAdicionalPercent?: number; // Tasa Adicional por Siniestralidad (D.S. 67)
  tasaReformaProteccionSocialPercent?: number; // Tasa adicional Protección Social / Reforma Previsional (%)
  afpCommissions: Record<string, number>;
  tramosAsignacionFamiliar: {
    tramoA: number; // $20.328
    tramoB: number; // $12.475
    tramoC: number; // $3.943
    tramoD: number; // $0
    limiteA: number; // Hasta $539.328
    limiteB: number; // Hasta $787.746
    limiteC: number; // Hasta $1.228.614
  };
}

export interface PayrollSlip {
  id: string;
  companyId: string;
  period: string; // YYYY-MM
  year: number;
  month: number;
  employeeId: string;
  employeeRut: string;
  employeeName: string;
  employeePosition: string;
  employeeDepartment?: string;
  employeeCostCenterId?: string;
  contractType: ContractType;
  
  // Parámetros aplicados
  ufValue: number;
  utmValue: number;
  immValue: number;
  
  // Días y Haberes Imponibles
  diasTrabajados: number; // 1 a 30
  diasLicencia?: number;
  diasInasistencia?: number;
  sueldoBasePactado: number;
  sueldoBaseProporcional: number;
  horasExtras50Qty: number;
  montoHorasExtras50: number;
  gratificacionLegal: number;
  bonosImponibles: number;
  comisionesVentas: number;
  semanaCorrida?: number;
  otrosImponibles: number;
  totalHaberesImponibles: number;
  
  // Haberes No Imponibles
  asignacionColacion: number;
  asignacionMovilizacion: number;
  asignacionFamiliar: number;
  viaticos: number;
  otrosNoImponibles: number;
  totalHaberesNoImponibles: number;
  
  totalHaberes: number;
  
  // Descuentos Previsionales (Cargo Trabajador)
  pensionSystem: PensionSystem;
  afpTasa: number;
  baseImponibleAfp: number;
  afpMonto: number;
  healthSystem: HealthSystem;
  healthPlanType: HealthPlanType;
  saludLegal7: number;
  saludAdicionalIsapre: number;
  saludMontoTotal: number;
  afcTrabajadorTasa: number;
  baseImponibleAfc: number;
  afcTrabajadorMonto: number;
  apvMonto: number;
  apvType?: ApvType;
  totalDescuentosPrevisionales: number;
  
  // Tributación Segunda Categoría
  rentaAfectaImpuesto: number;
  impuestoUnicoSegundaCategoria: number;
  tramoImpuestoUnico?: string;
  mayorRetencionSolicitada?: number;
  
  // Otros Descuentos
  anticipos: number;
  prestamosEmpresa: number;
  descuentoJudicialPensionAlimentos?: number; // Retención judicial de pensión de alimentos ($ CLP)
  subsidioIncapacidadLaboralSil?: number; // Subsidio por incapacidad laboral (días de licencia)
  otrosDescuentos: number;
  totalOtrosDescuentos: number;
  
  totalDescuentos: number;
  alcanceLiquido: number;
  liquidoAPagar: number;
  
  // Conceptos dinámicos del mes (código concepto -> monto)
  conceptValues?: Record<string, number>;
  
  // Aportes Patronales (Costo Empleador)
  sisMonto: number; // 1.49%
  afcEmpleadorTasa: number; // 2.4% o 3.0%
  afcEmpleadorMonto: number;
  mutualMonto: number; // 0.93%
  cotizacionEmpleadorLey21735?: number; // Ley 21.735 Reforma Previsional (1.0% desde Ago 2025, 3.5% desde Ago 2026 integrando SIS)
  porcentajeLey21735?: number;
  totalAportesPatronales: number;
  costoTotalEmpresa: number;
  
  estado: 'BORRADOR' | 'APROBADA' | 'CENTRALIZADA';
  voucherId?: string;
  observations?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollAccountingConfig {
  gastoSueldosAccountId?: string; // 4201001 Sueldos y Gratificaciones
  gastoColacionMovilizacionAccountId?: string; // 4201003 Asignaciones no imponibles
  gastoLeyesSocialesAccountId?: string; // 4201004 Aportes Patronales SIS y AFC
  sueldosPorPagarAccountId?: string; // 2103001 Sueldos por Pagar
  impuestoUnicoPorPagarAccountId?: string; // 2104003 Retención Impuesto Único 2da Cat
  afpPorPagarAccountId?: string; // 2105001 AFP por Pagar
  saludPorPagarAccountId?: string; // 2105002 Fonasa / Isapres por Pagar
  afcPorPagarAccountId?: string; // 2105003 AFC por Pagar (Trabajador + Empleador)
  sisMutualPorPagarAccountId?: string; // 2105004 SIS y Mutual por Pagar
  anticiposPersonalAccountId?: string; // 1105001 Anticipos al Personal
  bonosAccountId?: string; // 4201002 Bonos y Comisiones
  viaticosAccountId?: string; // 4201005 Viáticos y Asignaciones
}

export type PayrollConceptType = 'HABER_IMPONIBLE' | 'HABER_NO_IMPONIBLE' | 'DESCUENTO';

export interface PayrollConcept {
  id: string;
  companyId: string;
  code: string; // ej: 'BONO_PROD', 'COM_VTAS', 'VIATICO_ZONA', 'BONO_RESP'
  name: string; // ej: 'Bono de Producción', 'Comisión de Ventas', 'Viático Faena'
  type: PayrollConceptType;
  tributable: boolean; // Si tributa Impuesto Único Art. 42/43 LIR
  imponible: boolean; // Si cotiza AFP, Salud, AFC, SIS, Mutual
  aplicaGratificacion: boolean; // Si suma a la base de cálculo de gratificación Art. 50
  reliquidable: boolean; // Si es sujeto a reliquidación tributaria/previsional anual o periódica
  accountingAccountId?: string; // Cuenta de gasto o pasivo para centralización contable
  defaultAmount?: number;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeeConceptValue {
  employeeId: string;
  conceptId: string;
  conceptCode: string;
  amount: number;
}

export interface ReliquidationMonthDetail {
  month: string; // YYYY-MM
  sueldoImponibleOriginal: number;
  cuotaBono: number;
  nuevoImponible: number;
  topeAfpUf: number;
  ufMes: number;
  topeAfpPesos: number;
  afpDiff: number;
  saludDiff: number;
  afcDiff: number;
  totalCotizacionesDiff: number;
  rentaAfectaOriginal: number;
  rentaAfectaNueva: number;
  impuestoUnicoOriginal: number;
  impuestoUnicoNuevo: number;
  impuestoUnicoDiff: number; // Retención fiscal diferencial calculada para ese mes
}

export interface AnnualReliquidation {
  id: string;
  companyId: string;
  employeeId: string;
  employeeRut: string;
  employeeName: string;
  periodPayment: string; // YYYY-MM en que se paga y declara la reliquidación
  yearOrigin: number; // Año comercial al que corresponde el devengo (ej: 2025 o 2026)
  monthsCount: number; // 12 o cantidad de meses en que se devengó
  reliquidationType: 'BONO_ANUAL' | 'GRATIFICACION_ART47' | 'GRATIFICACION_ART50' | 'INCENTIVO_PERIODO';
  conceptName: string;
  montoTotalBruto: number;
  totalCotizacionesPrevisionales: number;
  totalImpuestoUnicoRetenido: number;
  liquidoAPagar: number;
  detallesMesAMes: ReliquidationMonthDetail[];
  estado: 'BORRADOR' | 'APLICADA' | 'CENTRALIZADA';
  voucherId?: string;
  observations?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LandingTestimonial {
  id: string;
  author: string;
  role: string;
  company: string;
  content?: string;
  rating: number;
  initials?: string;
  active?: boolean;
  order: number;
  comment?: string;
  metrics?: string;
  status?: 'active' | 'draft' | 'inactive';
  createdAt?: string;
  updatedAt?: string;
}

export interface LandingPricingPlan {
  id: string;
  name: string;
  appFormat?: SystemAppFormat; // Versión A, B, C1 o C2
  subtitle?: string;
  price?: string;
  priceUF?: number | null;
  priceText?: string;
  billingPeriod?: string;
  maxCompanies?: number;
  maxUsers?: number;
  features: string[];
  ctaText?: string;
  highlighted?: boolean;
  badge?: string;
  active?: boolean;
  order: number;
  priceCLP?: number;
  period?: string;
  popular?: boolean;
  description?: string;
  status?: 'active' | 'draft' | 'inactive';
}

// ===== MÓDULO DE COMPRAS (opcional) =====
export interface PurchasesConfig {
  facturasPorRecibirAccountId?: string; // Cuenta del plan de cuentas "Facturas por Recibir" (la elige el usuario, el sistema no la crea)
  approvalRequired: boolean; // Si la O/C necesita aprobación antes de enviarse
  approvalLevels?: 0 | 1 | 2; // Niveles de aprobación que define el usuario (0 = sin aprobación, por defecto)
  level1Emails: string[]; // Aprobadores nivel 1
  level2Emails: string[]; // Aprobadores nivel 2
  level2MinAmount: number; // Total desde el cual se exige también el nivel 2 (0 = siempre ambos niveles)
  defaultPaymentTerms?: string;
  defaultDeliveryPlace?: string;
  footerNotes?: string; // Texto al pie de la O/C impresa
}

export type PurchaseOrderStatus =
  | 'BORRADOR' | 'PENDIENTE_N1' | 'PENDIENTE_N2' | 'APROBADA' | 'RECHAZADA'
  | 'RECIBIDA_PARCIAL' | 'RECIBIDA' | 'CERRADA' | 'ANULADA';

export interface PurchaseOrderLine {
  id: string;
  productId?: string;
  code: string;
  name: string;
  type: 'PRODUCT' | 'SERVICE';
  unit: string;
  quantity: number;
  unitPriceNeto: number;
  exento?: boolean;
  contabilizaEnRecepcion: boolean; // Copiado del producto al crear la línea
  accountId?: string; // Cuenta de débito para la recepción (gasto o inventario)
  costCenter?: string; // Código del centro de costo
  expenseItem?: string; // Código del ítem de gasto
  receivedQty: number;
}

export interface PurchaseApproval {
  level: 1 | 2;
  decision: 'APROBADA' | 'RECHAZADA';
  by: string;
  at: string;
  comment?: string;
}

export interface PurchaseReceiptLine {
  lineId: string;
  quantity: number;
  amountNeto: number; // Monto contabilizado en esta recepción (0 si la línea no contabiliza)
  unitCost?: number; // Costo unitario con que movió stock
}

export interface PurchaseReceipt {
  id: string;
  number: string; // Ej: OC-12-R1
  date: string; // YYYY-MM-DD
  notes?: string;
  lines: PurchaseReceiptLine[];
  totalNeto: number; // Total contabilizado contra Facturas por Recibir
  /** Movió stock (las anteriores a la versión 1.94 no) */
  moveStock?: boolean;
  warehouseId?: string;
  warehouseName?: string;
  voucherId?: string;
  voucherNumber?: number;
  reversalVoucherId?: string;
  anulada?: boolean;
  createdBy?: string;
  createdAt: string;
}

export interface PurchaseInvoiceLink {
  rcvId: string;
  tipoDoc: string;
  folio: string;
  date: string;
  montoNeto: number;
  fxrNeto: number; // Parte del neto que netea Facturas por Recibir
}

export interface PurchaseOrder {
  id: string;
  number: number;
  date: string;
  supplierRut: string;
  supplierName: string;
  supplierAddress?: string;
  supplierEmail?: string;
  supplierContact?: string;
  paymentTerms?: string;
  deliveryDate?: string;
  deliveryPlace?: string;
  notes?: string;
  lines: PurchaseOrderLine[];
  neto: number;
  exento: number;
  iva: number;
  total: number;
  status: PurchaseOrderStatus;
  approvals: PurchaseApproval[];
  receipts: PurchaseReceipt[];
  invoices: PurchaseInvoiceLink[];
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

// ===== MÓDULO DE VENTAS (opcional) — orden de venta → entrega → factura (la factura electrónica se emite fuera del sistema) =====
export interface SalesConfig {
  facturasPorEmitirAccountId?: string; // Cuenta "Facturas por Emitir" del plan de cuentas (la elige el usuario; el sistema no la crea)
  approvalRequired: boolean;
  approvalLevels?: 0 | 1 | 2; // Niveles de aprobación que define el usuario (0 = sin aprobación, por defecto)
  level1Emails: string[];
  level2Emails: string[];
  level2MinAmount: number;
  defaultPaymentTerms?: string;
  defaultDeliveryPlace?: string;
  footerNotes?: string;
}

export type SalesOrderStatus =
  | 'COTIZACION' | 'BORRADOR' | 'PENDIENTE_N1' | 'PENDIENTE_N2' | 'APROBADA' | 'RECHAZADA'
  | 'ENTREGADA_PARCIAL' | 'ENTREGADA' | 'CERRADA' | 'ANULADA';

export interface SalesOrderLine {
  id: string;
  productId?: string;
  code: string;
  name: string;
  type: 'PRODUCT' | 'SERVICE';
  unit: string;
  quantity: number;
  unitPriceNeto: number;
  exento?: boolean;
  contabilizaEnEntrega: boolean; // Copiado del producto: true = la entrega devenga el ingreso contra Facturas por Emitir
  accountId?: string; // Cuenta de ingreso que se acredita en la entrega
  costCenter?: string; // Código del centro de costo
  expenseItem?: string; // Código del ítem de gasto
  deliveredQty: number;
}

export interface SalesApproval {
  level: 1 | 2;
  decision: 'APROBADA' | 'RECHAZADA';
  by: string;
  at: string;
  comment?: string;
}

export interface SalesDeliveryLine {
  lineId: string;
  quantity: number;
  amountNeto: number;
  unitCost?: number; // Costo unitario con que movió stock
}

export interface SalesDelivery {
  id: string;
  number: string; // Ej: OV-12-E1
  date: string;
  notes?: string; // Guía de despacho u observaciones
  lines: SalesDeliveryLine[];
  totalNeto: number;
  /** Movió stock (las anteriores a la versión 1.94 no) */
  moveStock?: boolean;
  warehouseId?: string;
  warehouseName?: string;
  voucherId?: string;
  voucherNumber?: number;
  reversalVoucherId?: string;
  anulada?: boolean;
  createdBy?: string;
  createdAt: string;
}

export interface SalesInvoiceLink {
  rcvId: string;
  tipoDoc: string;
  folio: string;
  date: string;
  montoNeto: number;
  fxeNeto: number;
}

export interface SalesOrder {
  id: string;
  number: number;
  /** N° de la cotización de la que nació; mientras es cotización, `number` es 0 */
  quoteNumber?: number;
  /** Hasta cuándo vale la cotización */
  validUntil?: string;
  date: string;
  customerRut: string;
  customerName: string;
  customerAddress?: string;
  customerEmail?: string;
  paymentTerms?: string;
  deliveryDate?: string;
  deliveryPlace?: string;
  notes?: string;
  lines: SalesOrderLine[];
  neto: number;
  exento: number;
  iva: number;
  total: number;
  status: SalesOrderStatus;
  approvals: SalesApproval[];
  deliveries: SalesDelivery[];
  invoices: SalesInvoiceLink[];
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}
