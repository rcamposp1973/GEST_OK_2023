/**
 * Conexión con un facturador electrónico autorizado.
 *
 * Gest_OK prepara el documento y lo pide emitir; el facturador asigna el folio, firma, timbra y lo envía al SII. Para conectar
 * uno nuevo se escribe su función en el servidor (con sus claves cifradas) y un adaptador que cumpla `Facturador`; las pantallas
 * no cambian. Mientras no haya ninguno, no se emite, no se usa folio y no se contabiliza nada.
 *
 * Reglas: emitir no se puede deshacer, así que exige la confirmación de una persona. Un documento solo existe si el facturador
 * entrega folio y XML. La contabilidad sigue saliendo del RCV y del XML, igual que cualquier otra venta.
 */
export type EstadoSii = 'ENVIADO' | 'ACEPTADO' | 'ACEPTADO_CON_REPAROS' | 'RECHAZADO';
export interface ItemBorrador { nombre: string; cantidad: number; precio: number; exento?: boolean; descuentoPct?: number }
export interface BorradorDte {
  /** Identifica el intento: si se repite el pedido, el facturador debe devolver el mismo documento y no emitir otro. */
  idIntento: string;
  tipo: string; fecha: string;
  emisor: { rut: string; razonSocial: string };
  receptor: { rut: string; razonSocial: string; giro?: string; direccion?: string; comuna?: string; ciudad?: string; email?: string };
  items: ItemBorrador[];
  formaPago?: string; vencimiento?: string;
  referencia?: { tipo: string; folio: string; fecha?: string; razon: string };
  /** Datos propios de exportación (moneda, cláusula, puerto…) */
  exportacion?: Record<string, unknown>;
}
export interface DocumentoEmitido { folio: number; estado: EstadoSii; xml: string; pdfUrl?: string; trackId?: string; mensaje?: string }
export interface Facturador {
  id: string; nombre: string; tiposQueEmite: string[];
  emitir: (b: BorradorDte) => Promise<DocumentoEmitido>;
  estado: (folio: number, tipo: string) => Promise<{ estado: EstadoSii; mensaje?: string }>;
}

/** Facturadores conectados. Vacío hasta que Ramón elija uno. */
export const FACTURADORES: Facturador[] = [];
export const facturadorDe = (idEmpresa?: string, lista: Facturador[] = FACTURADORES): Facturador | null => lista.find(f => f.id === idEmpresa) || null;

const TIPOS_NOTA = ['56', '61', '111', '112'];
export function validarBorrador(b: BorradorDte, f: Pick<Facturador, 'nombre' | 'tiposQueEmite'>): string[] {
  const e: string[] = [];
  if (!f.tiposQueEmite.includes(b.tipo)) e.push(`${f.nombre} no emite documentos tipo ${b.tipo}.`);
  if (!b.receptor.rut.trim() || !b.receptor.razonSocial.trim()) e.push('Falta el RUT o la razón social de quien recibe.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) e.push('Falta la fecha de emisión.');
  if (!b.items.length || b.items.some(i => !i.nombre.trim() || !(i.cantidad > 0) || !(i.precio > 0))) e.push('Cada línea necesita detalle, cantidad y precio mayores que cero.');
  if (TIPOS_NOTA.includes(b.tipo) && !(b.referencia?.folio && b.referencia.razon.trim())) e.push('Una nota de crédito o débito debe indicar el documento que modifica y el motivo.');
  return e;
}

export async function emitirDocumento(f: Facturador | null, b: BorradorDte, confirmado: boolean): Promise<DocumentoEmitido> {
  if (!f) throw new Error('La empresa no tiene un facturador conectado. No se emitió nada.');
  const errores = validarBorrador(b, f);
  if (errores.length) throw new Error(errores.join(' '));
  if (!confirmado) throw new Error('Emitir no se puede deshacer: falta la confirmación. No se emitió nada.');
  const r = await f.emitir(b);
  if (!(r.folio > 0) || !r.xml?.includes('<')) throw new Error(`${f.nombre} no entregó folio y XML. Revisa en el facturador si el documento quedó emitido antes de intentarlo de nuevo.`);
  return r;
}
