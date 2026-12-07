import { Landmark, Wallet, Boxes, Users, Receipt, BarChart3, Layers, Store, Building2, Briefcase } from 'lucide-react';

// V2 · Áreas de negocio acordadas (mapa de microservicios), en el orden en que se construyen.
// Cada módulo pertenece a una sola área; la base común agrupa lo que todas usan.
export type AreaV2 = 'BASE' | 'FINANZAS' | 'COMERCIAL' | 'PERSONAS' | 'PPE' | 'TRIBUTARIO' | 'TESORERIA' | 'OPERACIONES' | 'PROYECTOS' | 'GESTION';
export const AREAS: { cat: AreaV2; titulo: string; desc: string; icon: any; tono: string; modulos: string[] }[] = [
  { cat: 'BASE', titulo: 'Base común', desc: 'Alertas, equipo de agentes, maestro de RUT, indicadores e importaciones que usan todas las áreas', icon: Layers, tono: '#475569',
    modulos: ['alertas', 'equipoAgentes', 'auxiliaries', 'exchange', 'cargaMasiva', 'importacionInteligente', 'plantillasCarga'] },
  { cat: 'FINANZAS', titulo: 'Finanzas', desc: 'Plan de cuentas, comprobantes, libros, cierres y estados financieros', icon: Landmark, tono: '#4f46e5',
    modulos: ['vouchers', 'libroDiario', 'libroMayor', 'buscadorComprobantes', 'centralizaciones', 'balance8', 'balanceIFRS', 'estadoResultados', 'analisisCuentas', 'analisisAuxiliares', 'cierreAnio', 'accounts', 'periods', 'tablasAnalisis', 'auditorEstadosFinancieros', 'agente', 'calculator'] },
  { cat: 'COMERCIAL', titulo: 'Comercial', desc: 'Compras, ventas, RCV, facturación electrónica y folios', icon: Store, tono: '#059669',
    modulos: ['rcv', 'rcvParams', 'emisionDte', 'controlFolios', 'ventas', 'compras', 'operativaComercial', 'productsServices'] },
  { cat: 'PERSONAS', titulo: 'Personas', desc: 'Trabajadores, remuneraciones, cuenta del personal y rendiciones', icon: Users, tono: '#2563eb',
    modulos: ['employees', 'liquidaciones', 'cuentaPersonal', 'rendicionGastos'] },
  { cat: 'PPE', titulo: 'Propiedad, planta y equipos', desc: 'Bienes, depreciación financiera y tributaria', icon: Building2, tono: '#7c3aed',
    modulos: ['activoFijo'] },
  { cat: 'TRIBUTARIO', titulo: 'Tributario', desc: 'F29, renta anual, declaraciones juradas', icon: Receipt, tono: '#e11d48',
    modulos: ['formulario29', 'f29Codes', 'gestRta', 'rentaAnual', 'registrosRes19', 'ddjj'] },
  { cat: 'TESORERIA', titulo: 'Tesorería', desc: 'Bancos, conciliación, cobranza, pagos y flujo de caja', icon: Wallet, tono: '#0891b2',
    modulos: ['conciliacionBancaria', 'libroBancoColaborativo', 'cobranza', 'nominasPago', 'pagoRemuneraciones', 'flujoDeCaja', 'agingDeudas'] },
  { cat: 'OPERACIONES', titulo: 'Operaciones', desc: 'Inventarios, bodegas y kardex', icon: Boxes, tono: '#d97706',
    modulos: ['stockKardex', 'warehouses'] },
  { cat: 'PROYECTOS', titulo: 'Proyectos', desc: 'Proyectos y centros de costo', icon: Briefcase, tono: '#0d9488',
    modulos: ['rentabilidadProyectos'] },
  { cat: 'GESTION', titulo: 'Gestión y reportes', desc: 'Indicadores, informes y tableros', icon: BarChart3, tono: '#9333ea',
    modulos: ['vitrinaInformes', 'presupuesto', 'consolidacion', 'indicadoresFinancieros', 'informeMensual', 'reportesAnaliticos', 'informeCentroCosto', 'analyticsHud', 'smartNotebooks', 'agenticPyme2040', 'agenticStudy2040'] },
];

/** Área a la que pertenece un módulo (o null si no está en ninguna). */
export function areaDeModulo(moduleId: string) {
  return AREAS.find(a => a.modulos.includes(moduleId)) || null;
}
