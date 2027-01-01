/** Archivos de la empresa (contratos) guardados por partes en Firestore: cada documento admite hasta 1 MiB. */
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { abrirDocumento } from './visorDocumentos';

export const MAX_ARCHIVO_MB = 8;
const PARTE = 700_000; // caracteres base64 por documento
const ref = (s: string, c: string, id: string) => doc(db, 'studies', s, 'companies', c, 'archivosEmpresa', id);
const leer = (f: File) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result || '').split(',')[1] || ''); r.onerror = () => mal(new Error('No se pudo leer el archivo.')); r.readAsDataURL(f); });

export async function subirArchivo(s: string, c: string, f: File, origen: string): Promise<{ id: string; nombre: string }> {
  if (!/\.(pdf|jpe?g|png)$/i.test(f.name)) throw new Error('Sube el contrato en PDF, JPG o PNG.');
  if (!f.size) throw new Error('El archivo está vacío.');
  if (f.size > MAX_ARCHIVO_MB * 1048576) throw new Error(`El archivo supera los ${MAX_ARCHIVO_MB} MB. Súbelo en menor calidad.`);
  const b64 = await leer(f), partes = Math.ceil(b64.length / PARTE), id = `arch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  for (let i = 0; i < partes; i++) await setDoc(ref(s, c, `${id}_${i}`), { archivoId: id, parte: i, datos: b64.slice(i * PARTE, (i + 1) * PARTE) });
  // La cabecera va al final: si algo falla antes, el archivo no aparece como guardado
  await setDoc(ref(s, c, id), { nombre: f.name, tipo: f.type || 'application/octet-stream', tamano: f.size, partes, origen, subidoEn: new Date().toISOString(), subidoPor: auth.currentUser?.email || '' });
  return { id, nombre: f.name };
}
export async function abrirArchivo(s: string, c: string, id: string): Promise<void> {
  const h = (await getDoc(ref(s, c, id))).data() as any;
  if (!h) throw new Error('El archivo no está disponible.');
  const partes = await Promise.all(Array.from({ length: h.partes }, (_, i) => getDoc(ref(s, c, `${id}_${i}`))));
  if (partes.some(p => !p.exists())) throw new Error('El archivo está incompleto. Vuelve a subirlo.');
  const bin = atob(partes.map(p => (p.data() as any).datos).join(''));
  const bytes = Uint8Array.from(bin, x => x.charCodeAt(0));
  abrirDocumento({ id: `archivo_${c}_${id}`, titulo: h.nombre, nombreArchivo: h.nombre, archivo: new Blob([bytes], { type: h.tipo }) });
}
export async function eliminarArchivo(s: string, c: string, id: string): Promise<void> {
  const h = (await getDoc(ref(s, c, id))).data() as any;
  for (let i = 0; i < (h?.partes || 0); i++) await deleteDoc(ref(s, c, `${id}_${i}`));
  await deleteDoc(ref(s, c, id));
}
