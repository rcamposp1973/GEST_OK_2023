/**
 * Documentos abiertos dentro del sistema: una sola ventana flotante con una pestaña por documento. Cualquier módulo abre
 * uno con `abrirDocumento`; la ventana (`VisorDocumentos`) vive en la raíz, así que sigue abierta al cambiar de módulo.
 */
export interface DocumentoAbierto {
  id: string;
  titulo: string;
  /** Texto corto de la pestaña; si falta, el título. */
  pestana?: string;
  detalle?: string;
  nombreArchivo: string;
  tipo: string;
  url: string;
  /** Otras descargas del mismo documento, p. ej. su XML. */
  descargas?: { texto: string; nombre: string; url: string }[];
}
export interface PedidoDocumento { id: string; titulo: string; pestana?: string; detalle?: string; nombreArchivo: string; archivo: Blob; descargas?: { texto: string; nombre: string; archivo: Blob }[] }

type Estado = { docs: DocumentoAbierto[]; activo: string };
let estado: Estado = { docs: [], activo: '' };
const oyentes = new Set<() => void>();
const poner = (e: Estado) => { estado = e; oyentes.forEach(f => f()); };
const liberar = (d: DocumentoAbierto) => { URL.revokeObjectURL(d.url); d.descargas?.forEach(x => URL.revokeObjectURL(x.url)); };

export const leerVisor = () => estado;
export const suscribirVisor = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; };

/** Si el documento ya está abierto, se actualiza y queda a la vista: no se repite la pestaña. */
export function abrirDocumento(p: PedidoDocumento): void {
  const nuevo: DocumentoAbierto = {
    id: p.id, titulo: p.titulo, pestana: p.pestana, detalle: p.detalle, nombreArchivo: p.nombreArchivo, tipo: p.archivo.type, url: URL.createObjectURL(p.archivo),
    descargas: p.descargas?.map(x => ({ texto: x.texto, nombre: x.nombre, url: URL.createObjectURL(x.archivo) })),
  };
  const previo = estado.docs.find(d => d.id === p.id);
  if (previo) liberar(previo);
  poner({ docs: previo ? estado.docs.map(d => (d.id === p.id ? nuevo : d)) : [...estado.docs, nuevo], activo: p.id });
}
export const activarDocumento = (id: string) => poner({ ...estado, activo: id });
export function cerrarDocumento(id: string): void {
  const i = estado.docs.findIndex(d => d.id === id);
  if (i < 0) return;
  liberar(estado.docs[i]);
  const docs = estado.docs.filter(d => d.id !== id);
  poner({ docs, activo: estado.activo === id ? (docs[Math.min(i, docs.length - 1)]?.id || '') : estado.activo });
}
export function cerrarTodos(): void { if (!estado.docs.length) return; estado.docs.forEach(liberar); poner({ docs: [], activo: '' }); }
