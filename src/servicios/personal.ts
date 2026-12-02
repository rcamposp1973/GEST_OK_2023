// PERSONAS · Otorgamiento de documentos de la cuenta corriente del personal (préstamo, anticipo, sobregiro u otro pago).
// El número es correlativo por empresa (contador propio). El comprobante lo graba Finanzas (solicitud de asiento):
// una línea de cargo por cuota a la cuenta de control, con el RUT del trabajador, el tipo y número de documento y el
// vencimiento de esa cuota; y el abono a la cuenta con que se paga (banco o caja). El documento queda guardado en la
// misma operación, y el trabajador, en el maestro de RUT.
import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Voucher } from '../types';
import { armarCuotas, refDocPersonal, TIPOS_DOC_PERSONAL, type TipoDocPersonal } from '../utils/cuentaPersonal';
import { registrarAsiento } from './finanzas';
import { asegurarEnMaestro } from './maestroRut';

export interface CuentaSimple { id: string; code: string; name: string }
export interface DatosDocumentoPersonal {
  rut: string; nombre: string; tipo: TipoDocPersonal; monto: number; fecha: string;
  cuotas: number; primerVencimiento: string; glosa?: string;
  cuentaControl: CuentaSimple; cuentaPago: CuentaSimple;
}

async function siguienteNumero(studyId: string, companyId: string): Promise<number> {
  const ref = doc(db, 'studies', studyId, 'companies', companyId, 'contadores', 'documentosPersonal');
  return runTransaction(db, async tx => {
    const s = await tx.get(ref);
    const n = (Number(s.data()?.ultimo) || 0) + 1;
    tx.set(ref, { ultimo: n, actualizado: new Date().toISOString() }, { merge: true });
    return n;
  });
}

export async function otorgarDocumentoPersonal(ctx: { studyId: string; companyId: string }, d: DatosDocumentoPersonal) {
  const monto = Math.round(Number(d.monto) || 0);
  if (monto <= 0) throw new Error('El monto debe ser mayor que cero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha) || !/^\d{4}-\d{2}-\d{2}$/.test(d.primerVencimiento)) throw new Error('Indica la fecha y el primer vencimiento.');
  if (d.primerVencimiento < d.fecha) throw new Error('El primer vencimiento no puede ser anterior a la fecha del documento.');
  const cuotas = armarCuotas(monto, d.cuotas, d.primerVencimiento);
  const numero = await siguienteNumero(ctx.studyId, ctx.companyId);
  const ref = refDocPersonal(d.tipo, numero);
  const nombreTipo = TIPOS_DOC_PERSONAL[d.tipo];
  const glosa = (d.glosa || '').trim() || `${nombreTipo} N° ${numero} a ${d.nombre}`;
  const lines: any[] = cuotas.map(c => ({
    id: `line_${c.n}`, accountId: d.cuentaControl.id, accountCode: d.cuentaControl.code, accountName: d.cuentaControl.name,
    debit: c.monto, credit: 0, gloss: cuotas.length > 1 ? `${glosa} · cuota ${c.n}/${cuotas.length}` : glosa,
    auxiliaryRut: d.rut, auxiliaryName: d.nombre, documentType: d.tipo, documentRef: ref, dueDate: c.vencimiento,
  }));
  lines.push({
    id: `line_${cuotas.length + 1}`, accountId: d.cuentaPago.id, accountCode: d.cuentaPago.code, accountName: d.cuentaPago.name,
    debit: 0, credit: monto, gloss: glosa, auxiliaryRut: d.rut, auxiliaryName: d.nombre, documentType: d.tipo, documentRef: ref,
  });
  const comprobante: Omit<Voucher, 'id' | 'voucherNumber' | 'totalDebit' | 'totalCredit'> = {
    date: d.fecha, period: d.fecha.slice(0, 7), type: 'Egreso', gloss: glosa, lines, status: 'Valido', origin: 'PERSONAL',
  } as any;
  const reg = await registrarAsiento(ctx, {
    comprobante,
    crear: [{ coleccion: 'documentosPersonal', id: ref, datos: (voucherId, voucherNumber) => ({
      ref, numero, tipo: d.tipo, rut: d.rut, nombre: d.nombre, fecha: d.fecha, monto, cuotas, glosa,
      cuentaControlId: d.cuentaControl.id, voucherId, voucherNumber, creado: new Date().toISOString(),
    }) }],
  });
  asegurarEnMaestro(ctx, { rut: d.rut, name: d.nombre, role: 'Personal', estado: 'Activo' }).catch(() => undefined);
  return { ref, numero, voucherNumber: reg.voucherNumber, cuotas };
}
