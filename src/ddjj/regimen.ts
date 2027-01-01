/** Qué DDJJ le tocan a una empresa según su régimen (instrucciones AT 2027 de cada formulario). */
export type RegimenDj = '14A' | '14D3' | '14D8' | 'PRESUNTA';
export interface DjAplicable { dj: string; nombre: string; cuando: string; vence: string; lista: boolean }
type Def = Omit<DjAplicable, 'vence'> & { regimenes?: RegimenDj[]; vence: string };
const TODAS: Def[] = [
  { dj: '1835', nombre: 'Bienes raíces arrendados', cuando: 'Si arrienda propiedades para su actividad, o es corredora', vence: '24/03/2027', lista: true },
  { dj: '1879', nombre: 'Retenciones de honorarios', cuando: 'Si pagó honorarios con retención. Compara con la propuesta del SII', vence: '29/03/2027', lista: true },
  { dj: '1887', nombre: 'Sueldos', cuando: 'Si pagó sueldos. Compara con la propuesta del SII', vence: '29/03/2027', lista: true },
  { dj: '1909', nombre: 'Gastos rechazados del art. 21', cuando: 'Si hubo gastos rechazados que beneficien a un propietario', vence: '23/03/2027', lista: true, regimenes: ['14A', '14D3'] },
  { dj: '1948', nombre: 'Retiros, remesas y dividendos', cuando: 'Si hubo retiros, remesas o dividendos. Las sociedades por acciones la presentan siempre', vence: '16, 24 o 29/03/2027 según sus socios; empresario individual, con el F22', lista: true, regimenes: ['14A', '14D3'] },
  { dj: '1947', nombre: 'Base imponible por propietario', cuando: 'Si hay base imponible, créditos, PPM o retiros que asignar', vence: '29/03/2027; empresario individual, con el F22', lista: true, regimenes: ['14D8'] },
  { dj: '1943', nombre: 'Renta presunta o contabilidad simplificada', cuando: 'Si es sociedad, EIRL, comunidad o cooperativa. No la presentan personas naturales ni empresarios individuales', vence: '29/03/2027', lista: true, regimenes: ['PRESUNTA'] },
  { dj: '1847', nombre: 'Balance de 8 columnas', cuando: 'Siempre', vence: '30/06/2027', lista: false, regimenes: ['14A'] },
  { dj: '1926', nombre: 'Base imponible (RLI) y datos del balance', cuando: 'Siempre', vence: '30/06/2027', lista: false, regimenes: ['14A'] },
  { dj: '1946', nombre: 'Operaciones en Chile con no residentes', cuando: 'Si pagó o remesó rentas a personas sin residencia en Chile', vence: '30/06/2027', lista: false },
];
/** DDJJ de una empresa del AT 2027. Las que dependen de un hecho del año se muestran con su condición. */
export const ddjjDelRegimen = (r: RegimenDj): DjAplicable[] => TODAS.filter(d => !d.regimenes || d.regimenes.includes(r)).map(({ regimenes: _, ...d }) => d);
export const aplicaDj = (dj: string, r: RegimenDj | null): boolean => { const d = TODAS.find(x => x.dj === dj); return !!d && (!d.regimenes || (!!r && d.regimenes.includes(r))); };
