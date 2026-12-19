/**
 * Importación inteligente — motor de reglas (sin IA, resultados exactos y repetibles).
 *
 * v1: Libro de remuneraciones (formato Talana u otro con las mismas columnas base).
 * Lee la planilla, valida que cuadre contra sus propios totales, y arma el comprobante
 * de centralización con las reglas guardadas por empresa (centros de costo, cuentas, ítems).
 */

// ───────────────────────────── Tipos ─────────────────────────────

export interface ReglasImportacion {
  /** "codigoTalana|nombre centro" → código propio del centro de costo (ej: A101) */
  centros: Record<string, string>;
  /** Letra/prefijo del centro de costo → cuenta contable (ej: A → 4102001) */
  cuentaPorPrefijo: Record<string, { codigo: string; nombre: string }>;
  /** Concepto normalizado → código de ítem ('' = sin ítem) */
  items: Record<string, string>;
  /** Concepto normalizado → cuenta, para lo que no va por centro de costo: descuentos, leyes sociales,
   *  impuesto, aportes del empleador por pagar, sobregiro, asignación familiar y el líquido a pago. */
  cuentaPorConcepto?: Record<string, { codigo: string; nombre: string }>;
  /** Cuenta → cómo llenar lo que la cuenta exige (N° documento, vencimiento, centro de costo, ítem). Se aprende. */
  requisitos?: Record<string, ReglaRequisitos>;
  /** Concepto → qué es (haber, descuento legal, impuesto, descuento al trabajador, aporte empleador). Lo dice el contador. */
  secciones?: Record<string, Seccion>;
  /** Conceptos que el contador pidió volver a preguntar (qué es, cuenta e ítem): quedan pendientes hasta que responda. */
  preguntar?: string[];
}

export interface ReglaRequisitos {
  documento?: { tipo: string; folio: 'periodo' | 'rut' | 'fijo'; fijo?: string };
  vencimiento?: { modo: 'finMes' | 'diaMesSiguiente'; dia?: number };
  centroCosto?: string;
  item?: string;
}
export type Requisito = 'documento' | 'vencimiento' | 'centroCosto' | 'item';
export interface PreguntaRequisito { cuenta: string; nombre: string; falta: Requisito[]; lineas: number; glosas: string[] }

export type Seccion = 'haber' | 'legal' | 'impuesto' | 'descTrabajador' | 'empleador';

export interface Concepto {
  col: number;
  nombre: string;          // tal cual viene en el libro
  clave: string;           // normalizado
  seccion: Seccion;
  itemEnArchivo?: string;  // código de ítem si el archivo ya lo trae
  total: number;
}

export interface Trabajador {
  rut: string;
  nombre: string;          // nombre completo
  centroTalana: string;    // "cod|nombre"
  centroPropio?: string;   // columna C_COSTO si el archivo la trae
  valores: number[];       // por índice de concepto
  /** Totales de la fila del trabajador tal como vienen en el libro (para guardar su liquidación). */
  resumen?: {
    contrato: string; dias: number; diasLicencia: number; diasAusencia: number; sueldoBase: number;
    imponible: number; noImponible: number; total: number; tributable: number;
    descuentosLegales: number; otrosDescuentos: number; impuesto: number; liquidoAPago: number; anticipos: number;
  };
}

export interface Libro {
  /** RUT de la empresa según el libro (para no cargar el libro de otra empresa). */
  rutEmpresa?: string;
  anio: number;
  mes: number;
  conceptos: Concepto[];
  trabajadores: Trabajador[];
  totales: {
    remuneracionTotal: number; descuentosLegales: number; otrosDescuentos: number;
    impuestos: number; liquidoMasAnticipo: number; liquidoAPago: number; anticipos: number;
  };
}

export interface Chequeo { ok: boolean; titulo: string; detalle: string; }

export interface LineaComprobante {
  cuenta?: string; nombreCuenta?: string;
  debe: number; haber: number;
  glosa: string;
  rut?: string; razonSocial?: string;
  centroCosto?: string; item?: string;
  tipoDoc?: string; folioDoc?: string; vencimiento?: string;
}

export interface Pendientes {
  centros: { clave: string; trabajadores: number; sugerido?: string }[];
  prefijos: string[];
  items: { concepto: string; sugerido: string }[];
  /** Conceptos sin cuenta confirmada (los que no van por centro de costo). sugerido = código del plan o ''. */
  cuentas: { clave: string; concepto: string; lado: 'Debe' | 'Haber'; total: number; sugerido: string }[];
}

/** Clave del concepto "líquido a pago" (no viene como columna de concepto). */
export const CLAVE_LIQUIDO = 'sueldo liquido a pago';

/** Cuenta sugerida del plan para un concepto (solo cuentas que existen e imputables). '' si no hay una clara. */
export function sugerirCuentaConcepto(concepto: string, lado: 'Debe' | 'Haber', plan: { code: string; name: string; isImputable?: boolean }[]): string {
  const c = norm(concepto);
  const reglas: [RegExp, RegExp][] = [
    [/liquido/, /remuneraciones? por pagar|sueldos? por pagar/],
    [/anticipo/, /anticipo/],
    [/sobregiro/, /cuenta ?(cte|corriente)\.? ?(de )?trabajador|anticipo/],
    [/prestamo/, /prestamo.*trabajador|cuenta ?(cte|corriente)\.? ?(de )?trabajador/],
    [/ccaf|araucana|caja|credito personal|leasing/, /ccaf|caja de compensacion|araucana/],
    [/asignacion familiar/, /ccaf|caja de compensacion|fonasa|asignacion familiar/],
    [/sindic/, /sindic/],
    [/judicial/, /judicial/],
    [/gimnasio/, /gimnasio/],
    [/giftcard|gift card/, /giftcard|gift card/],
    [/apv|ahorro previsional/, /apv|ahorro previsional/],
    [/impuesto/, /impuesto unico|impuesto.*segunda|impuestos? por pagar|retencion.*impuesto/],
    [/isapre|fonasa|salud/, /isapre|fonasa|salud/],
    [/accidente/, /mutual|accidente|isl\b/],
    [/afp|capitalizacion|cuenta dos|expectativa|invalidez|sis\b|cesantia/, /afp|previsional|leyes sociales|cotizaciones/],
    [/colecta|descuento|otros/, /otros descuentos|descuentos? (por pagar|trabajador)/],
  ];
  const cand = plan.filter(a => a.isImputable !== false && (lado === 'Haber' ? /^2/.test(a.code) : true));
  for (const [rc, ra] of reglas) {
    if (!rc.test(c)) continue;
    const hit = cand.find(a => ra.test(norm(a.name))) || plan.filter(a => a.isImputable !== false).find(a => ra.test(norm(a.name)));
    if (hit) return hit.code;
  }
  return '';
}

export interface ProblemaPlan { cuenta: string; problema: string; glosas: string[]; lineas: number }

/** Revisa cada línea contra la configuración del plan de cuentas (lo mismo que exige la Carga Masiva). */
export function revisarContraPlan(lineas: LineaComprobante[], plan: {
  code: string; name: string; isImputable?: boolean; requiereCentroCosto?: boolean; requiereItemGasto?: boolean;
  requiereAuxiliarRUT?: boolean; requiereProyecto?: boolean; requiereProducto?: boolean;
  requiereDocumento?: boolean; requiereConciliacionBancaria?: boolean; requiereVencimiento?: boolean;
}[]): ProblemaPlan[] {
  const m = new Map<string, ProblemaPlan>();
  const add = (cuenta: string, problema: string, glosa: string) => {
    const k = cuenta + '|' + problema;
    const x = m.get(k) || { cuenta, problema, glosas: [], lineas: 0 };
    x.lineas++; if (!x.glosas.includes(glosa) && x.glosas.length < 6) x.glosas.push(glosa);
    m.set(k, x);
  };
  for (const l of lineas) {
    if (!l.cuenta) { add('(sin cuenta)', 'La línea no tiene cuenta', l.glosa); continue; }
    const a = plan.find(x => x.code === l.cuenta);
    if (!a) { add(l.cuenta, 'La cuenta no existe en el plan de cuentas', l.glosa); continue; }
    const nom = `${a.code} ${a.name}`;
    if (a.isImputable === false) add(nom, 'La cuenta no es imputable (es de grupo)', l.glosa);
    if (a.requiereCentroCosto && !l.centroCosto) add(nom, 'La cuenta exige centro de costo', l.glosa);
    if (a.requiereItemGasto && !l.item) add(nom, 'La cuenta exige ítem de gasto', l.glosa);
    if (a.requiereAuxiliarRUT && !l.rut) add(nom, 'La cuenta exige RUT (auxiliar) y esta línea es un total', l.glosa);
    if (a.requiereProyecto) add(nom, 'La cuenta exige proyecto', l.glosa);
    if (a.requiereProducto) add(nom, 'La cuenta exige producto', l.glosa);
    if (a.requiereDocumento && !l.folioDoc) add(nom, 'La cuenta exige N° de documento', l.glosa);
    if (a.requiereConciliacionBancaria) add(nom, 'La cuenta exige referencia bancaria', l.glosa);
    if (a.requiereVencimiento && !l.vencimiento) add(nom, 'La cuenta exige fecha de vencimiento', l.glosa);
  }
  return [...m.values()];
}

export interface ResultadoImportacion {
  lineas: LineaComprobante[];
  debe: number; haber: number;
  pendientes: Pendientes;
}

// ───────────────────────────── Utilidades ─────────────────────────────

export const norm = (s: any): string =>
  String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const num = (v: any): number => {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).replace(/[$\s]/g, '').replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
};

const esCodigoItem = (s: any) => typeof s === 'string' && /^A\d{4}$/i.test(s.trim());

/** Sugerencia de ítem según el nombre del concepto (reglas por palabra clave). */
export function sugerirItem(concepto: string): string {
  const n = norm(concepto);
  const reglas: [RegExp, string][] = [
    [/^(sueldo base|horas descuento|diferencia sueldo base|proporcion vacaciones|descuento horas sindicales)/, 'A1001'],
    [/gratificacion/, 'A1002'],
    [/semana corrida/, 'A1004'],
    [/comision|^ventas/, 'A1005'],
    [/^bono|^bonif/, 'A1006'],
    [/^premio/, 'A1007'],
    [/^colacion/, 'A1008'],
    [/^movilizacion/, 'A1009'],
    [/viatico/, 'A1010'],
    [/otras asignaciones no imponibles/, 'A1011'],
    [/asignacion maternal/, 'A1012'],
    [/^(capitalizacion individual|expectativa de vida|seguro accidentes|seguro cesantia|seguro invalidez)/, 'A1013'],
    [/desgaste materiales/, 'A1014'],
    [/teletrabajo/, 'A1016'],
    [/indemnizacion|mes de aviso/, 'A1018'],
  ];
  for (const [re, cod] of reglas) if (re.test(n)) return cod;
  return '';
}

export const REGLAS_VACIAS: ReglasImportacion = { centros: {}, cuentaPorPrefijo: {}, items: {} };

// ───────────────────────────── Lectura del libro ─────────────────────────────

/**
 * rows: matriz de la hoja (primera hoja con los datos del libro).
 * Devuelve el libro, o un error legible para el contador.
 */
export function leerLibroRemuneraciones(rows: any[][]): { libro?: Libro; error?: string } {
  // 1) fila de encabezados: la que contiene "rut del trabajador"
  let h = -1;
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    if ((rows[i] || []).some(c => norm(c) === 'rut del trabajador')) { h = i; break; }
  }
  if (h < 0) return { error: 'No encontré la columna "Rut del Trabajador". ¿Es el libro de remuneraciones?' };
  const head = rows[h] || [];
  const above = h > 0 ? rows[h - 1] || [] : [];
  const find = (...names: string[]) => head.findIndex(c => names.includes(norm(c)));

  const cRut = find('rut del trabajador');
  const cNom = find('nombre'), cAp1 = find('apellido paterno'), cAp2 = find('apellido materno');
  const cAnio = find('ano', 'año'), cMes = find('mes');
  const cRem = find('remuneracion total'), cLeg = find('descuentos legales'), cOtr = find('otros descuentos');
  const cImp = find('impuestos'), cLiqA = find('sueldo liquido mas anticipo'), cLiqP = find('sueldo liquido a pago');
  const cAnt = find('anticipos');
  const cCod = find('centro costo (cod)'), cCcN = find('centro costo');
  const cCC = find('c_costo');
  const cRutEmp = find('rut de la empresa'), cContrato = find('codigo de contrato'), cDias = find('dias trabajados');
  const cLic = find('dias licencia'), cAus = find('dias ausencia'), cSB = find('sueldo base');
  const cImpon = find('remuneracion imponible'), cNoImpon = find('remuneracion no imponible'), cTrib = find('renta tributable');
  const faltan = [['Remuneración Total', cRem], ['Descuentos Legales', cLeg], ['Otros Descuentos', cOtr], ['Impuestos', cImp],
    ['Sueldo Líquido A Pago', cLiqP], ['Centro Costo', cCcN]].filter(x => Number(x[1]) < 0).map(x => x[0]);
  if (faltan.length) return { error: 'Faltan columnas esperadas en el libro: ' + faltan.join(', ') + '.' };

  // 2) primera columna de conceptos: después de las columnas fijas del libro
  const anclas = ['horas a pago por dias compensatorios vencidos', 'hhs. extra 100%', 'hhs. extra 50%', 'dias ausencia'];
  let fin = -1;
  for (const a of anclas) { const j = find(a); if (j >= 0) { fin = j; break; } }
  if (fin < 0) return { error: 'No pude ubicar dónde empiezan los conceptos (haberes y descuentos) en el libro.' };
  let ini = fin + 1;
  if (cCC >= 0 && cCC === ini) ini++;

  // 3) conceptos (acepta archivos con una fila extra de códigos de ítem)
  const conceptos: Concepto[] = [];
  const largo = Math.max(head.length, above.length);
  for (let j = ini; j < largo; j++) {
    const hv = head[j], av = above[j];
    const vacio = (x: any) => x === null || x === undefined || String(x).trim() === '';
    let nombre: any; let itemEnArchivo: string | undefined;
    if (esCodigoItem(hv)) { itemEnArchivo = String(hv).trim().toUpperCase(); nombre = av; }
    else nombre = !vacio(hv) ? hv : av;
    if (vacio(nombre)) { if (vacio(hv) && vacio(av)) break; continue; }
    conceptos.push({ col: j, nombre: String(nombre).trim(), clave: norm(nombre), seccion: 'haber', itemEnArchivo, total: 0 });
  }
  if (!conceptos.length) return { error: 'No encontré conceptos de remuneración en el libro.' };

  // 4) secciones por anclas
  const idx = (k: string) => conceptos.findIndex(c => c.clave === k);
  const iAfp = idx('afp'), iImp = idx('impuestos'), iEmp = idx('capitalizacion individual afp');
  if (iAfp < 0 || iImp < 0 || iEmp < 0)
    return { error: 'No pude separar haberes, descuentos y aportes del empleador: faltan las columnas AFP, Impuestos o Capitalización Individual AFP.' };
  conceptos.forEach((c, i) => {
    c.seccion = i < iAfp ? 'haber' : i < iImp ? 'legal' : i === iImp ? 'impuesto' : i < iEmp ? 'descTrabajador' : 'empleador';
  });

  // 5) trabajadores
  const trabajadores: Trabajador[] = [];
  let anio = 0, mes = 0;
  let rutEmpresaLibro = '';
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const rut = String(r[cRut] ?? '').trim();
    if (!rut || !/^\d/.test(rut)) continue; // filas de totales o vacías
    if (!anio && cAnio >= 0) anio = num(r[cAnio]);
    if (!mes && cMes >= 0) mes = num(r[cMes]);
    const nombre = [r[cNom], r[cAp1], r[cAp2]].map(x => String(x ?? '').trim()).filter(Boolean).join(' ');
    const cc = cCod >= 0 ? String(r[cCod] ?? '').trim() : '';
    trabajadores.push({
      rut, nombre,
      centroTalana: `${cc}|${String(r[cCcN] ?? '').replace(/\s+/g, ' ').trim()}`,
      centroPropio: cCC >= 0 && String(r[cCC] ?? '').trim() ? String(r[cCC]).trim() : undefined,
      valores: conceptos.map(c => num(r[c.col])),
      resumen: {
        contrato: cContrato >= 0 ? String(r[cContrato] ?? '').trim() : '',
        dias: cDias >= 0 ? num(r[cDias]) : 0, diasLicencia: cLic >= 0 ? num(r[cLic]) : 0, diasAusencia: cAus >= 0 ? num(r[cAus]) : 0,
        sueldoBase: cSB >= 0 ? num(r[cSB]) : 0,
        imponible: cImpon >= 0 ? num(r[cImpon]) : 0, noImponible: cNoImpon >= 0 ? num(r[cNoImpon]) : 0, total: num(r[cRem]),
        tributable: cTrib >= 0 ? num(r[cTrib]) : 0, descuentosLegales: num(r[cLeg]), otrosDescuentos: num(r[cOtr]),
        impuesto: num(r[cImp]), liquidoAPago: num(r[cLiqP]), anticipos: cAnt >= 0 ? num(r[cAnt]) : 0,
      },
    });
    if (!rutEmpresaLibro && cRutEmp >= 0) rutEmpresaLibro = String(r[cRutEmp] ?? '').trim();
  }
  if (!trabajadores.length) return { error: 'El libro no tiene trabajadores (filas con RUT).' };
  conceptos.forEach((c, i) => { c.total = trabajadores.reduce((s, t) => s + t.valores[i], 0); });

  const suma = (col: number) => col < 0 ? 0 : rows.slice(h + 1).filter(r => r && String(r[cRut] ?? '').trim() && /^\d/.test(String(r[cRut]))).reduce((s, r) => s + num(r[col]), 0);
  return {
    libro: {
      rutEmpresa: rutEmpresaLibro || undefined,
      anio, mes, conceptos, trabajadores,
      totales: {
        remuneracionTotal: suma(cRem), descuentosLegales: suma(cLeg), otrosDescuentos: suma(cOtr),
        impuestos: suma(cImp), liquidoMasAnticipo: suma(cLiqA), liquidoAPago: suma(cLiqP), anticipos: suma(cAnt),
      },
    },
  };
}

// ───────────────────────────── Validaciones del libro ─────────────────────────────

export function chequearLibro(l: Libro): Chequeo[] {
  const fmt = (n: number) => Math.round(n).toLocaleString('es-CL');
  const sum = (s: Seccion[]) => l.conceptos.filter(c => s.includes(c.seccion)).reduce((a, c) => a + c.total, 0);
  const haberes = sum(['haber']);
  const desc = sum(['legal', 'impuesto', 'descTrabajador']);
  const t = l.totales;
  const out: Chequeo[] = [];
  out.push({
    ok: Math.abs(haberes - t.remuneracionTotal) < 1,
    titulo: 'Haberes = Remuneración Total',
    detalle: `Conceptos $${fmt(haberes)} · Libro $${fmt(t.remuneracionTotal)}`,
  });
  const descLibro = t.descuentosLegales + t.otrosDescuentos + t.impuestos;
  out.push({
    ok: Math.abs(desc - descLibro) < 1,
    titulo: 'Descuentos = Legales + Otros + Impuestos',
    detalle: `Conceptos $${fmt(desc)} · Libro $${fmt(descLibro)}`,
  });
  out.push({
    ok: Math.abs(t.remuneracionTotal - descLibro - t.liquidoAPago) < 1,
    titulo: 'Líquido a pago = Remuneración − Descuentos',
    detalle: `Calculado $${fmt(t.remuneracionTotal - descLibro)} · Libro $${fmt(t.liquidoAPago)}`,
  });
  if (t.liquidoMasAnticipo || t.anticipos) {
    out.push({
      ok: Math.abs(t.liquidoMasAnticipo - t.anticipos - t.liquidoAPago) < 1,
      titulo: 'Líquido más anticipo − Anticipos = Líquido a pago',
      detalle: `$${fmt(t.liquidoMasAnticipo)} − $${fmt(t.anticipos)} = $${fmt(t.liquidoMasAnticipo - t.anticipos)} · Líquido $${fmt(t.liquidoAPago)}`,
    });
  }
  return out;
}

// ───────────────────────────── Generación del comprobante ─────────────────────────────

export const NOMBRE_SECCION: Record<Seccion, string> = {
  haber: 'Haber (gasto de remuneración)', legal: 'Descuento legal (AFP, salud, cesantía)', impuesto: 'Impuesto único',
  descTrabajador: 'Descuento al trabajador (anticipo, préstamo, otros)', empleador: 'Aporte del empleador (costo empresa)',
};

/** Por el nombre: los descuentos al trabajador no son gasto, aunque el libro los traiga mezclados con haberes o aportes. */
export function seccionPorNombre(clave: string): Seccion | undefined {
  const c = norm(clave);
  if (/empleador|aporte patronal|^sis\b|seguro invalidez/.test(c)) return undefined;
  if (/^descuento|^desc\.? |retencion judicial|cuota sindical|sindicato|^otros descuentos|^prestamo|credito personal|^anticipo|colecta|^cuota /.test(c)) return 'descTrabajador';
  return undefined;
}

/** Sección que manda: la que dijo el contador; si no, el nombre corrige la posición; si no, la posición en el libro. */
export function seccionDe(c: Concepto, reglas: ReglasImportacion, usarNombre = true): Seccion {
  const dicha = reglas.secciones?.[c.clave];
  if (dicha) return dicha;
  if (!usarNombre) return c.seccion;
  // (un "descuento" negativo dentro de los haberes es una rebaja del haber, no un descuento al trabajador)
  if ((c.seccion === 'haber' || c.seccion === 'empleador') && !(c.seccion === 'haber' && c.total < 0)) return seccionPorNombre(c.clave) || c.seccion;
  return c.seccion;
}

/** ¿Cuadra el libro con estas secciones? (haberes = remuneración total; descuentos = legales + otros + impuestos) */
function libroCuadraCon(l: Libro, sec: (c: Concepto) => Seccion): boolean {
  const sum = (ss: Seccion[]) => l.conceptos.filter(c => ss.includes(sec(c))).reduce((a, c) => a + c.total, 0);
  const t = l.totales;
  return Math.abs(sum(['haber']) - t.remuneracionTotal) < 2 && Math.abs(sum(['legal', 'impuesto', 'descTrabajador']) - (t.descuentosLegales + t.otrosDescuentos + t.impuestos)) < 2;
}

/** El nombre solo corrige la posición si el libro NO cuadra tal como viene y SÍ cuadra con la corrección.
 *  Si el libro ya cuadra, manda el libro: sus propios totales dicen qué es haber y qué es descuento. */
export function usarNombreEn(l: Libro): boolean {
  if (libroCuadraCon(l, c => c.seccion)) return false;
  return libroCuadraCon(l, c => seccionDe(c, { centros: {}, cuentaPorPrefijo: {}, items: {} }, true));
}

/** Conceptos cuya sección por nombre contradice su posición en el libro (se muestran para que el contador confirme). */
export function seccionesDudosas(l: Libro, reglas: ReglasImportacion): string[] {
  const un = usarNombreEn(l);
  return l.conceptos.filter(c => !reglas.secciones?.[c.clave] && seccionDe(c, reglas, un) !== c.seccion).map(c => c.clave);
}

const esSinCentro = (clave: string) => clave.startsWith('sobregiro') || clave.startsWith('asignacion familiar');

export function itemDe(c: Concepto, reglas: ReglasImportacion): string {
  if (Object.prototype.hasOwnProperty.call(reglas.items, c.clave)) return reglas.items[c.clave];
  if (c.itemEnArchivo) return c.itemEnArchivo;
  return sugerirItem(c.nombre);
}

export function centroDe(t: Trabajador, reglas: ReglasImportacion): string | undefined {
  return t.centroPropio || reglas.centros[t.centroTalana];
}

export function prefijo(centro: string): string { return (centro.match(/^[A-Za-z]+/)?.[0] || '').toUpperCase(); }

export function generarComprobante(l: Libro, reglas: ReglasImportacion, plan: { code: string; name: string; isImputable?: boolean }[] = []): ResultadoImportacion {
  const lineas: LineaComprobante[] = [];
  const pend: Pendientes = { centros: [], prefijos: [], items: [], cuentas: [] };
  // La sección de cada concepto la corrige el contador (o el nombre), no solo su posición en el libro
  const un = usarNombreEn(l);
  l = { ...l, conceptos: l.conceptos.map(c => ({ ...c, seccion: seccionDe(c, reglas, un) })) };
  // Cuenta de un concepto que no va por centro: la confirmada o, si no hay, la sugerida del plan (se pregunta igual)
  const yaPreguntado = new Set<string>();
  const cuentaConcepto = (clave: string, nombre: string, lado: 'Debe' | 'Haber', total: number) => {
    const conf = reglas.cuentaPorConcepto?.[clave];
    if (conf?.codigo) return conf;
    const sug = sugerirCuentaConcepto(nombre, lado, plan);
    if (!yaPreguntado.has(clave)) { yaPreguntado.add(clave); pend.cuentas.push({ clave, concepto: nombre, lado, total, sugerido: sug }); }
    else { const p = pend.cuentas.find(x => x.clave === clave); if (p) p.total += total; }
    if (!sug) return undefined;
    return { codigo: sug, nombre: plan.find(a => a.code === sug)?.name || '' };
  };

  // pendientes: centros sin código propio
  const cuentaCentros = new Map<string, number>();
  for (const t of l.trabajadores) {
    if (!centroDe(t, reglas)) cuentaCentros.set(t.centroTalana, (cuentaCentros.get(t.centroTalana) || 0) + 1);
  }
  cuentaCentros.forEach((n, clave) => pend.centros.push({ clave, trabajadores: n }));

  // pendientes: ítems sin regla propia (el sugerido igual se usa en el borrador)
  for (const c of l.conceptos) {
    if ((c.seccion === 'haber' || c.seccion === 'empleador') && !esSinCentro(c.clave)
        && !Object.prototype.hasOwnProperty.call(reglas.items, c.clave) && c.total !== 0) {
      pend.items.push({ concepto: c.nombre, sugerido: itemDe(c, reglas) });
    }
  }

  // Debe/Haber por centro e ítem (haberes y costo empleador)
  const agg = new Map<string, number>(); // "centro\u0000idxConcepto"
  const prefijosFaltan = new Set<string>();
  l.conceptos.forEach((c, i) => {
    if (!(c.seccion === 'haber' || c.seccion === 'empleador') || esSinCentro(c.clave)) return;
    for (const t of l.trabajadores) {
      const v = t.valores[i];
      if (!v) continue;
      const cc = centroDe(t, reglas);
      if (!cc) continue;
      const k = cc + '\u0000' + i;
      agg.set(k, (agg.get(k) || 0) + v);
    }
  });
  const centrosOrden = Array.from(new Set(Array.from(agg.keys()).map(k => k.split('\u0000')[0]))).sort();
  for (const cc of centrosOrden) {
    const pf = prefijo(cc);
    const cta = reglas.cuentaPorPrefijo[pf];
    if (!cta) prefijosFaltan.add(pf);
    l.conceptos.forEach((c, i) => {
      const v = agg.get(cc + '\u0000' + i);
      if (!v) return;
      const base = { cuenta: cta?.codigo, nombreCuenta: cta?.nombre, glosa: c.nombre, centroCosto: cc, item: itemDe(c, reglas) || undefined };
      if (v > 0) lineas.push({ ...base, debe: v, haber: 0 }); else lineas.push({ ...base, debe: 0, haber: -v });
    });
  }
  pend.prefijos = Array.from(prefijosFaltan);

  // Sobregiro por trabajador (Debe) y asignación familiar (total, Debe)
  l.conceptos.forEach((c, i) => {
    if (!esSinCentro(c.clave) || c.seccion !== 'haber') return;
    if (c.clave.startsWith('sobregiro')) {
      const tot = l.trabajadores.reduce((s2, t) => s2 + (t.valores[i] || 0), 0);
      const cta = tot ? cuentaConcepto(c.clave, c.nombre, 'Debe', tot) : undefined;
      for (const t of l.trabajadores) if (t.valores[i]) lineas.push({ cuenta: cta?.codigo, nombreCuenta: cta?.nombre, debe: t.valores[i], haber: 0, glosa: c.nombre, rut: t.rut, razonSocial: t.nombre });
    } else if (c.total) {
      const cta = cuentaConcepto(c.clave, c.nombre, 'Debe', c.total);
      lineas.push({ cuenta: cta?.codigo, nombreCuenta: cta?.nombre, debe: c.total, haber: 0, glosa: c.nombre });
    }
  });

  // Haber: descuentos legales e impuestos (totales)
  l.conceptos.forEach(c => {
    if ((c.seccion === 'legal' || c.seccion === 'impuesto') && c.total) {
      const cta = cuentaConcepto(c.clave, c.nombre, 'Haber', c.total);
      lineas.push({ cuenta: cta?.codigo, nombreCuenta: cta?.nombre, debe: 0, haber: c.total, glosa: c.nombre });
    }
  });
  // Haber: descuentos por trabajador (con RUT como auxiliar)
  l.conceptos.forEach((c, i) => {
    if (c.seccion !== 'descTrabajador') return;
    const tot = l.trabajadores.reduce((s2, t) => s2 + (t.valores[i] || 0), 0);
    if (!tot) return;
    const cta = cuentaConcepto(c.clave, c.nombre, 'Haber', tot);
    for (const t of l.trabajadores) if (t.valores[i]) lineas.push({ cuenta: cta?.codigo, nombreCuenta: cta?.nombre, debe: 0, haber: t.valores[i], glosa: c.nombre, rut: t.rut, razonSocial: t.nombre });
  });
  // Haber: aportes del empleador (total) y líquido a pagar
  l.conceptos.forEach(c => {
    if (c.seccion === 'empleador' && c.total) {
      // el costo del empleador ya va al Debe por centro; acá va lo que se le debe a la institución (por pagar)
      const cta = cuentaConcepto('porpagar|' + c.clave, `${c.nombre} (por pagar)`, 'Haber', c.total);
      lineas.push({ cuenta: cta?.codigo, nombreCuenta: cta?.nombre, debe: 0, haber: c.total, glosa: c.nombre });
    }
  });
  const ctaLiq = cuentaConcepto(CLAVE_LIQUIDO, 'Sueldo líquido a pago', 'Haber', l.totales.liquidoAPago);
  // Si la cuenta del líquido exige RUT (auxiliar), va una línea por trabajador, siempre que sumen el total del libro
  const pidRut = !!ctaLiq && !!(plan.find(a => a.code === ctaLiq.codigo) as any)?.requiereAuxiliarRUT;
  const porTrab = l.trabajadores.filter(t => (t.resumen?.liquidoAPago || 0) !== 0);
  const sumaTrab = porTrab.reduce((s2, t) => s2 + (t.resumen?.liquidoAPago || 0), 0);
  if (pidRut && porTrab.length && Math.round(sumaTrab) === Math.round(l.totales.liquidoAPago)) {
    for (const t of porTrab) lineas.push({ cuenta: ctaLiq!.codigo, nombreCuenta: ctaLiq!.nombre, debe: 0, haber: t.resumen!.liquidoAPago, glosa: 'Sueldo líquido a pago', rut: t.rut, razonSocial: t.nombre });
  } else {
    lineas.push({ cuenta: ctaLiq?.codigo, nombreCuenta: ctaLiq?.nombre, debe: 0, haber: l.totales.liquidoAPago, glosa: 'Sueldo líquido a pago' });
  }

  const debe = lineas.reduce((s, x) => s + x.debe, 0);
  const haber = lineas.reduce((s, x) => s + x.haber, 0);
  return { lineas, debe, haber, pendientes: pend };
}

// ───────────────────────────── Salida (plantilla de carga masiva) ─────────────────────────────

export const ENCABEZADOS_PLANTILLA = [
  'NumeroComprobante', 'Fecha', 'Periodo', 'TipoComprobante', 'GlosaComprobante', 'CodigoCuenta', 'NombreCuenta',
  'Debe', 'Haber', 'GlosaLinea', 'RUTAuxiliar', 'RazonSocialAuxiliar', 'TipoDocumento', 'FolioDocumento',
  'FechaVencimiento', 'CentroCosto', 'ItemGasto', 'Proyecto', 'Producto', 'RefBancaria',
];

export const NOMBRES_MES = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function datosComprobante(anio: number, mes: number) {
  const ultimo = new Date(anio, mes, 0).getDate();
  const mm = String(mes).padStart(2, '0');
  return {
    fecha: `${anio}-${mm}-${String(ultimo).padStart(2, '0')}`,
    periodo: `${anio}-${mm}`,
    glosa: `Remuneraciones ${NOMBRES_MES[mes] || mm} ${anio}`,
  };
}

/** Filas de datos de la plantilla (sin encabezado: el encabezado va una sola vez al armar la hoja). */
export function filasPlantilla(lineas: LineaComprobante[], meta: { fecha: string; periodo: string; glosa: string; numero?: number; tipo?: string }): any[][] {
  const filas: any[][] = [];
  for (const x of lineas) {
    filas.push([
      meta.numero ?? 1, meta.fecha, meta.periodo, meta.tipo || 'Traspaso', meta.glosa,
      x.cuenta ?? '', x.nombreCuenta ?? '', x.debe || 0, x.haber || 0, x.glosa,
      x.rut ?? '', x.razonSocial ?? '', x.tipoDoc ?? '', x.folioDoc ?? '', x.vencimiento ?? '', x.centroCosto ?? '', x.item ?? '', '', '', '',
    ]);
  }
  return filas;
}

/** Reglas nuevas tras confirmar el contador: se guardan por empresa para el mes siguiente. */
export function aprender(reglas: ReglasImportacion, l: Libro, confirmadas: {
  centros?: Record<string, string>; cuentas?: Record<string, { codigo: string; nombre: string }>; items?: Record<string, string>;
  cuentaPorConcepto?: Record<string, { codigo: string; nombre: string }>;
}): ReglasImportacion {
  const out: ReglasImportacion = {
    centros: { ...reglas.centros, ...(confirmadas.centros || {}) },
    cuentaPorPrefijo: { ...reglas.cuentaPorPrefijo, ...(confirmadas.cuentas || {}) },
    items: { ...reglas.items, ...(confirmadas.items || {}) },
    cuentaPorConcepto: { ...(reglas.cuentaPorConcepto || {}), ...(confirmadas.cuentaPorConcepto || {}) },
    requisitos: { ...(reglas.requisitos || {}) },
    secciones: { ...(reglas.secciones || {}) },
    preguntar: [...(reglas.preguntar || [])],
  };
  return out;
}

/** Valor especial: el tipo de documento sale del concepto del descuento (Anticipo, Préstamo, Otro…). */
export const TIPO_SEGUN_CONCEPTO = '__concepto__';
export function tipoDocSegunConcepto(glosa: string): string {
  const g = norm(glosa);
  if (/anticipo/.test(g)) return 'ANTICIPO';
  if (/prestamo/.test(g)) return 'PRESTAMO';
  if (/sobregiro/.test(g)) return 'SOBREGIRO';
  if (/ccaf|caja|credito/.test(g)) return 'CREDITO';
  if (/judicial/.test(g)) return 'RETENCION JUDICIAL';
  return 'OTRO';
}

/** En contabilidad, los textos de análisis van en mayúscula y sin acentos. */
export const textoAnalisis = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

type CuentaAnalisis = { code: string; requiereAuxiliarRUT?: boolean; requiereCentroCosto?: boolean; requiereItemGasto?: boolean; requiereDocumento?: boolean; requiereVencimiento?: boolean };

/**
 * Manda el plan de cuentas: cada línea lleva solo el análisis que su cuenta exige (RUT, centro de costo, ítem,
 * documento, vencimiento). Lo que la cuenta no pide se quita y las líneas iguales se juntan en una sola
 * (ej. AFP por pagar o cuotas sindicales: una línea, sin RUT de trabajadores).
 * Excepción pedida por el contador: la retención judicial conserva el RUT del trabajador.
 */
export function aplicarAnalisisDelPlan(lineas: LineaComprobante[], plan: CuentaAnalisis[]): LineaComprobante[] {
  const out: LineaComprobante[] = [];
  const idx = new Map<string, number>();
  for (const l0 of lineas) {
    const a = l0.cuenta ? plan.find(x => x.code === l0.cuenta) : undefined;
    const l: LineaComprobante = { ...l0 };
    if (a) {
      const judicial = /judicial/.test(norm(l.glosa));
      if (!a.requiereAuxiliarRUT && !judicial) { delete l.rut; delete l.razonSocial; }
      if (!a.requiereCentroCosto) delete l.centroCosto;
      if (!a.requiereItemGasto) delete l.item;
      if (!a.requiereDocumento) { delete l.tipoDoc; delete l.folioDoc; }
      if (!a.requiereVencimiento) delete l.vencimiento;
    }
    if (l.tipoDoc) l.tipoDoc = textoAnalisis(l.tipoDoc);
    const lado = l.debe ? 'D' : 'H';
    const k = [l.cuenta, l.glosa, lado, l.rut, l.centroCosto, l.item, l.tipoDoc, l.folioDoc, l.vencimiento].join('|');
    const i = idx.get(k);
    if (i === undefined) { idx.set(k, out.length); out.push(l); }
    else { out[i] = { ...out[i], debe: out[i].debe + l.debe, haber: out[i].haber + l.haber }; }
  }
  return out;
}


type CuentaPlan = { code: string; name: string; requiereDocumento?: boolean; requiereVencimiento?: boolean; requiereCentroCosto?: boolean; requiereItemGasto?: boolean };

/** Completa en cada línea lo que su cuenta exige, según las reglas aprendidas (no inventa: solo aplica lo respondido). */
export function completarRequisitos(lineas: LineaComprobante[], plan: CuentaPlan[], requisitos: Record<string, ReglaRequisitos> | undefined, anio: number, mes: number): LineaComprobante[] {
  const mm = String(mes).padStart(2, '0');
  const finMes = `${anio}-${mm}-${String(new Date(anio, mes, 0).getDate()).padStart(2, '0')}`;
  return lineas.map(l => {
    const a = l.cuenta ? plan.find(x => x.code === l.cuenta) : undefined;
    const rq = l.cuenta ? requisitos?.[l.cuenta] : undefined;
    if (!a || !rq) return l;
    const x = { ...l };
    if (a.requiereDocumento && !x.folioDoc && rq.documento) {
      x.tipoDoc = textoAnalisis(rq.documento.tipo === TIPO_SEGUN_CONCEPTO ? tipoDocSegunConcepto(l.glosa) : rq.documento.tipo);
      x.folioDoc = rq.documento.folio === 'periodo' ? `${anio}${mm}`
        : rq.documento.folio === 'rut' ? (String(l.rut || '').replace(/[^0-9kK]/g, '').slice(0, -1) || `${anio}${mm}`)
        : (rq.documento.fijo || '');
    }
    if (a.requiereVencimiento && !x.vencimiento && rq.vencimiento) {
      if (rq.vencimiento.modo === 'finMes') x.vencimiento = finMes;
      else {
        const sigA = mes === 12 ? anio + 1 : anio, sigM = mes === 12 ? 1 : mes + 1;
        const ult = new Date(sigA, sigM, 0).getDate();
        x.vencimiento = `${sigA}-${String(sigM).padStart(2, '0')}-${String(Math.min(Math.max(1, rq.vencimiento.dia || 10), ult)).padStart(2, '0')}`;
      }
    }
    if (a.requiereCentroCosto && !x.centroCosto && rq.centroCosto) x.centroCosto = rq.centroCosto;
    if (a.requiereItemGasto && !x.item && rq.item) x.item = rq.item;
    return x;
  });
}

/** Lo que las cuentas exigen y todavía no tiene regla: se pregunta una vez por cuenta y queda aprendido. */
export function preguntasRequisitos(lineas: LineaComprobante[], plan: CuentaPlan[]): PreguntaRequisito[] {
  const m = new Map<string, PreguntaRequisito>();
  for (const l of lineas) {
    const a = l.cuenta ? plan.find(x => x.code === l.cuenta) : undefined;
    if (!a) continue;
    const falta: Requisito[] = [];
    if (a.requiereDocumento && !l.folioDoc) falta.push('documento');
    if (a.requiereVencimiento && !l.vencimiento) falta.push('vencimiento');
    if (a.requiereCentroCosto && !l.centroCosto) falta.push('centroCosto');
    if (a.requiereItemGasto && !l.item) falta.push('item');
    if (!falta.length) continue;
    const p = m.get(a.code) || { cuenta: a.code, nombre: a.name, falta: [], lineas: 0, glosas: [] };
    falta.forEach(f => { if (!p.falta.includes(f)) p.falta.push(f); });
    p.lineas++; if (!p.glosas.includes(l.glosa) && p.glosas.length < 5) p.glosas.push(l.glosa);
    m.set(a.code, p);
  }
  return [...m.values()];
}

/** Efecto de un concepto sobre (Debe − Haber) según su sección: haber suma al Debe; descuentos e impuesto al Haber;
 *  el aporte del empleador va a ambos lados (costo y por pagar), no descuadra. */
const EFECTO: Record<Seccion, number> = { haber: 1, legal: -1, impuesto: -1, descTrabajador: -1, empleador: 0 };

export interface CambioSeccion { clave: string; nombre: string; total: number; enLibro: Seccion; ahora: Seccion; efecto: number }

/**
 * Explica una diferencia Debe − Haber: el libro de remuneraciones cuadra por sí solo (lo revisa chequearLibro),
 * así que un descuadre viene de conceptos clasificados distinto a como los trae el libro.
 */
export function explicarDescuadre(l: Libro, reglas: ReglasImportacion, diferencia: number): { cambios: CambioSeccion[]; explicado: number; resto: number } {
  const cambios: CambioSeccion[] = [];
  const un = usarNombreEn(l);
  for (const c of l.conceptos) {
    if (!c.total) continue;
    const ahora = seccionDe(c, reglas, un);
    if (ahora === c.seccion) continue;
    const efecto = Math.round((EFECTO[ahora] - EFECTO[c.seccion]) * c.total);
    if (efecto) cambios.push({ clave: c.clave, nombre: c.nombre, total: c.total, enLibro: c.seccion, ahora, efecto });
  }
  const explicado = cambios.reduce((t, x) => t + x.efecto, 0);
  return { cambios, explicado, resto: Math.round(diferencia - explicado) };
}

/** Qué significa el concepto para la cuenta que se pregunta (para responder bien la primera vez). */
export function ayudaConcepto(clave: string, lado: 'Debe' | 'Haber'): string {
  const c = norm(clave);
  if (/^descuento sobregiro|sobregiro.*anterior/.test(c)) return 'Descuento al trabajador: rebaja lo que el trabajador debe (Haber de la cuenta por cobrar al trabajador).';
  if (/^sobregiro/.test(c)) return 'Lo que el trabajador queda debiendo: cuenta por cobrar al trabajador (Debe), por RUT.';
  if (/^asignacion familiar/.test(c)) return 'La paga el empleador y la rebaja de lo que debe a la institución (Fonasa o Caja de Compensación): Debe de esa cuenta por pagar.';
  if (/^porpagar\|/.test(c)) return 'Aporte del empleador: lo que se le debe a la institución (cuenta por pagar).';
  if (c === CLAVE_LIQUIDO) return 'Lo que se le paga a los trabajadores: remuneraciones por pagar.';
  return lado === 'Debe' ? 'Va al Debe.' : 'Va al Haber: lo que se debe pagar o se le descuenta al trabajador.';
}
