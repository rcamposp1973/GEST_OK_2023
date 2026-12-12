// Propone el concepto de la glosa de un auxiliar. Primero pregunta a la IA (si está conectada y permitida);
// si no, usa el detalle de los XML de sus facturas y, si tampoco hay, el nombre de la cuenta asignada.
// Siempre es una propuesta: el contador la acepta o la corrige.
import { collection, documentId, getDocs, limit, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { leerDte } from './dteRepresentacion';

export interface SugerenciaGlosa { concepto: string; fuente: 'IA' | 'XML' | 'CUENTA' | ''; motivo?: string }

const limpiar = (t: string) => String(t || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^A-Z0-9Ñ ]+/g, ' ').replace(/\b\d+\b/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ');

async function itemsXml(studyId: string, companyId: string, rut: string): Promise<string[]> {
  const cuerpo = String(rut || '').replace(/[^0-9kK]/g, '').slice(0, -1);
  if (!cuerpo) return [];
  try {
    const s = await getDocs(query(collection(db, 'studies', studyId, 'companies', companyId, 'dteXml'),
      where(documentId(), '>=', `${cuerpo}_`), where(documentId(), '<', `${cuerpo}_`), limit(5)));
    return s.docs.flatMap(d => { try { return leerDte(String((d.data() as any).xml || '')).lineas.map(l => l.nombre).filter(Boolean); } catch { return []; } }).slice(0, 12);
  } catch { return []; }
}

export async function sugerirConceptoGlosa(p: { studyId?: string; companyId?: string; rut: string; nombre: string; lado: 'Compra' | 'Venta' | 'Honorarios'; cuentaNombre?: string }): Promise<SugerenciaGlosa> {
  const items = p.lado !== 'Venta' && p.studyId && p.companyId ? await itemsXml(p.studyId, p.companyId, p.rut) : [];
  let motivo = '';
  try {
    const token = await auth.currentUser?.getIdToken();
    const r = await fetch('/api/ia/glosa', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` }, body: JSON.stringify({ nombre: p.nombre, lado: p.lado, items, cuenta: p.cuentaNombre }) });
    const j: any = await r.json().catch(() => ({}));
    if (j?.concepto) return { concepto: String(j.concepto), fuente: 'IA' };
    motivo = j?.motivo || j?.error || '';
  } catch (e: any) { motivo = 'No se pudo consultar la IA.'; }
  if (items.length) {
    const cuenta = new Map<string, number>();
    items.map(limpiar).filter(Boolean).forEach(x => cuenta.set(x, (cuenta.get(x) || 0) + 1));
    const top = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (top) return { concepto: top, fuente: 'XML', motivo };
  }
  if (p.cuentaNombre) return { concepto: limpiar(p.cuentaNombre), fuente: 'CUENTA', motivo };
  return { concepto: '', fuente: '', motivo: motivo || 'No hay datos para proponer un concepto.' };
}
