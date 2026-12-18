/**
 * Un documento de compra no puede tener, a la vez, IVA crédito y IVA sin derecho a crédito
 * por el mismo impuesto: la suma neto + exento + IVA crédito + IVA sin derecho debe ser el total.
 * Si la suma lo supera, lo que está "sin derecho" ya no es crédito, así que se descuenta del IVA crédito.
 */
export function ivaCreditoCoherente(d: {
  tipoRegistro?: string;
  montoNeto?: number;
  montoIva?: number;
  montoExento?: number;
  montoTotal?: number;
  montoIvaNoRecuperable?: number;
}): number {
  const iva = Number(d.montoIva) || 0;
  const noRec = Number(d.montoIvaNoRecuperable) || 0;
  const total = Number(d.montoTotal) || 0;
  if (d.tipoRegistro !== 'Compra' || noRec <= 0 || total <= 0) return iva;
  const suma = (Number(d.montoNeto) || 0) + (Number(d.montoExento) || 0) + iva + noRec;
  if (suma <= total + 1) return iva;
  return Math.max(0, total - (Number(d.montoNeto) || 0) - (Number(d.montoExento) || 0) - noRec);
}

export function normalizarIvaDocRcv<T extends { tipoRegistro?: string; montoIva?: number }>(d: T): T {
  const iva = ivaCreditoCoherente(d as any);
  return iva === (Number(d.montoIva) || 0) ? d : { ...d, montoIva: iva };
}

/**
 * Boletas de honorarios traídas desde el SII por la API (antes de la v1.33.1) quedaban con tipoRegistro 'Honorario'
 * (sin "s") y con los montos al revés (neto = líquido, total = bruto). Así no aparecían en la pestaña Honorarios.
 * Se corrigen al leer: tipoRegistro 'Honorarios', montoNeto = bruto, montoIva = retención, montoTotal = líquido.
 */
export function normalizarHonorario<T extends Record<string, any>>(d: T): T {
  if (d.tipoRegistro !== 'Honorario') return d;
  const bruto = Math.max(Number(d.montoTotal) || 0, Number(d.montoNeto) || 0);
  const ret = Number(d.montoIva) || 0;
  const liquido = bruto - ret;
  return { ...d, tipoRegistro: 'Honorarios', montoNeto: bruto, montoIva: ret, montoTotal: liquido, montoBruto: bruto, montoRetencion: ret, montoLiquido: liquido };
}

/** Tipo de compra del RCV del SII ("Del Giro", "Supermercados", "Activo Fijo", "IVA Uso Común", "Bienes Raíces"...). */
export function normalizarTipoCompra(s: any): '' | 'Giro' | 'Supermercado' | 'Activo Fijo' | 'Uso Común' | 'Bienes Raíces' | 'No Recuperable' {
  const t = String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  if (!t) return '';
  if (t.includes('supermerc') || t === '2') return 'Supermercado';
  if (t.includes('activo fijo') || t === '4') return 'Activo Fijo';
  if (t.includes('uso comun') || t === '3') return 'Uso Común';
  if (t.includes('bienes raices') || t.includes('inmueble')) return 'Bienes Raíces';
  if (t.includes('no rec') || t.includes('sin derecho') || t.includes('no acredit') || t === '5') return 'No Recuperable';
  if (t.includes('giro') || t === '1') return 'Giro';
  return '';
}

/**
 * Corrige compras guardadas donde un "otro impuesto" (impuesto específico a combustibles, ILA, etc.) quedó como
 * "IVA sin derecho a crédito" por la detección antigua (total > neto + IVA + exento). Si el IVA recuperable del
 * documento ya es el 19% del neto, la diferencia NO es IVA: es otro impuesto. El IVA no recuperable real del SII
 * viene con el IVA recuperable en 0.
 */
export function corregirIvaNoRecFalso<T extends Record<string, any>>(d: T): T {
  if (d.tipoRegistro !== 'Compra') return d;
  const noRec = Number(d.montoIvaNoRecuperable) || 0, iva = Number(d.montoIva) || 0, neto = Number(d.montoNeto) || 0;
  if (noRec <= 0 || iva <= 0 || neto <= 0 || Math.abs(iva - Math.round(neto * 0.19)) > 2) return d;
  // Solo es "otro impuesto" si está dentro del total del SII. Si el total ya cuadra con neto + IVA + exento,
  // ese monto no forma parte del documento (venía repetido): se descarta y no se suma a otros impuestos.
  const total = Number(d.montoTotal) || 0, exento = Number(d.montoExento) || 0;
  const sobra = total - (neto + iva + exento);
  if (total > 0 && sobra <= 2) return { ...d, montoIvaNoRecuperable: 0, codigoIvaNoRec: null };
  return { ...d, montoIvaNoRecuperable: 0, codigoIvaNoRec: null, montoOtrosImpuestos: (Number(d.montoOtrosImpuestos) || 0) + Math.min(noRec, total > 0 ? sobra : noRec) };
}

/**
 * Manda el TOTAL del SII. Algunos documentos de combustible llegan con el mismo monto repetido en varias columnas
 * (ej. impuesto a la gasolina como cód. 35, como "Impto. Sin Derecho a Crédito", como exento y como IVA no recuperable),
 * y la suma supera el total. Se deja una sola vez el impuesto con código y se quitan sus copias; si lo que falta para el
 * total es el 19% del neto, sin IVA crédito, y el propio RCV marcó IVA no recuperable, ese faltante es el IVA no recuperable.
 * Si después de esto no calza con el total, se devuelve el documento tal cual (el asiento no se graba y se informa).
 */
export function cuadrarCompraContraTotal<T extends Record<string, any>>(d: T): T & { _ajusteTotal?: string } {
  if (d.tipoRegistro && d.tipoRegistro !== 'Compra') return d;
  const n = (v: any) => Math.round(Number(v) || 0);
  const total = n(d.montoTotal), neto = n(d.montoNeto), iva = n(d.montoIva);
  let exento = n(d.montoExento), noRec = n(d.montoIvaNoRecuperable);
  let otros: any[] = Array.isArray(d.otrosImpuestos) ? d.otrosImpuestos.map((o: any) => ({ ...o })) : [];
  const sumaOtros = () => otros.reduce((t, o) => t + n(o.valor ?? o.monto), 0);
  const suma = () => neto + iva + exento + noRec + (otros.length ? sumaOtros() : n(d.montoOtrosImpuestos));
  if (!total || Math.abs(suma() - total) <= 2) return d;
  const cerca = (a: number, b: number) => a > 0 && Math.abs(a - b) <= 1;
  const conCodigo = otros.filter(o => /^\d+$/.test(String(o.codigo ?? '').trim()) && n(o.valor ?? o.monto) > 0);
  const quitado: string[] = [];
  for (const c of conCodigo) {
    const v = n(c.valor ?? c.monto);
    // copias del mismo impuesto en "sin derecho a crédito" (sin código numérico)
    const antes = otros.length;
    otros = otros.filter(o => o === c || !(cerca(n(o.valor ?? o.monto), v) && !/^\d+$/.test(String(o.codigo ?? '').trim())));
    if (otros.length < antes) quitado.push('impuesto sin derecho repetido');
    if (cerca(exento, v)) { exento = 0; quitado.push('exento repetido'); }
    if (cerca(noRec, v)) { noRec = 0; quitado.push('IVA no recuperable repetido'); }
  }
  if (!quitado.length) return d;
  // Si el IVA es o no recuperable lo decide el contador, y el sistema solo sabe lo que dice el RCV.
  // El faltante se toma como IVA no recuperable SOLO si el propio RCV marcó el documento con IVA no recuperable
  // (vino con monto o código de IVA no recuperable). Si no, no se asume nada: el asiento no se graba y se informa.
  const rcvDiceNoRec = n(d.montoIvaNoRecuperable) > 0 || !!d.codigoIvaNoRec;
  const falta = total - (neto + iva + exento + noRec + sumaOtros());
  if (falta > 0 && rcvDiceNoRec && iva === 0 && neto > 0 && Math.abs(falta - Math.round(neto * 0.19)) <= 2) noRec += falta;
  if (Math.abs(total - (neto + iva + exento + noRec + sumaOtros())) > 2) return d;
  return { ...d, montoExento: exento, montoIvaNoRecuperable: noRec, otrosImpuestos: otros, montoOtrosImpuestos: sumaOtros(),
    _ajusteTotal: `Cuadrado contra el total del SII (${[...new Set(quitado)].join(', ')})` };
}
