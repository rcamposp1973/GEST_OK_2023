// REVISOR · IVA del mes según el RCV (lo que manda), con las mismas reglas que usa el F29 de Gest_OK.
// No usa supuestos: el uso común se informa aparte porque su proporción depende del factor de la empresa.
import { normalizarTipoCompra } from '../../utils/rcvIva';

export interface IvaRcvMes {
  debito: number;          // facturas + boletas + ND − NC emitidas (sin exentas ni exportación)
  credito: number;         // IVA recuperable de compras (giro, activo fijo, supermercado, bienes raíces) + ND − NC recibidas
  usoComun: number;        // IVA de uso común (no se suma: depende del factor de proporcionalidad)
  docsVenta: number;
  docsCompra: number;
}

export function ivaRcvMes(rcv: any[], periodo: string): IvaRcvMes {
  let debito = 0, credito = 0, usoComun = 0, docsVenta = 0, docsCompra = 0;
  for (const doc of rcv) {
    if (doc.period !== periodo) continue;
    const t = String(doc.tipoDoc || '').trim();
    const nombre = String(doc.nombreTipoDoc || '').toLowerCase();
    if (doc.tipoRegistro === 'Venta') {
      docsVenta++;
      const exento = t === '34' || t === '41' || nombre.includes('exent');
      const exportacion = ['110', '111', '112', '101', '104', '106'].includes(t) || nombre.includes('export');
      if (exento || exportacion) continue;
      const nc = t === '61' || nombre.includes('credito');
      let iva = Number(doc.montoIva) || 0;
      const net = Number(doc.montoNeto) || 0, ex = Number(doc.montoExento) || 0, total = Number(doc.montoTotal) || 0;
      if (!net && total > 0 && !iva) iva = (total - ex) - Math.round((total - ex) / 1.19);
      if (!iva && net > 0) iva = Math.round(net * 0.19);
      debito += nc ? -iva : iva;
    } else if (doc.tipoRegistro === 'Compra') {
      docsCompra++;
      const iva = Number(doc.montoIva) || 0;
      if (!iva) continue;
      const nc = t === '61' || t === '60' || t === 'Nota de Crédito';
      if (nc) { credito -= iva; continue; }
      const tipo = normalizarTipoCompra(doc.tipoCompra) || 'Giro';
      if (tipo === 'No Recuperable') continue;
      if (tipo === 'Uso Común') { usoComun += Number(doc.montoIvaUsoComun) || iva; continue; }
      credito += iva;
    }
  }
  return { debito: Math.round(debito), credito: Math.round(credito), usoComun: Math.round(usoComun), docsVenta, docsCompra };
}
