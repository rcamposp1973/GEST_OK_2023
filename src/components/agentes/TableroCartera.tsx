import React, { useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { ChevronDown, ChevronRight, ShieldCheck, RefreshCw } from 'lucide-react';
import { db } from '../../lib/firebase';
import type { Company } from '../../types';
import { plazoPagoF29 } from '../../utils/plazoPagoF29';
import { nombreMes } from '../../agentes/nucleo/formato';
import { idAgente, type IdAgente } from '../../agentes/nucleo/tipos';

// ESTUDIO · Tablero de cartera: qué empresa atender primero.
// Lee solo lo que ya existe (la última revisión de cada agente en la bitácora y el F29 del mes anterior);
// no recalcula nada ni ejecuta agentes. Se carga cuando se abre, para no recargar la entrada al estudio.

type Semaforo = 'VERDE' | 'AMARILLO' | 'ROJO';
interface Fila {
  company: Company;
  agentes: Partial<Record<IdAgente, { semaforo: Semaforo; en: string; periodo: string }>>;
  f29: string | null; // estado del F29 del mes anterior o null si no hay
}

const hoySantiago = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mesAnterior = (hoy: string) => { const y = +hoy.slice(0, 4), m = +hoy.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const COLOR: Record<Semaforo, string> = { ROJO: 'bg-rose-500', AMARILLO: 'bg-amber-400', VERDE: 'bg-emerald-500' };
const ORDEN: Record<string, number> = { ROJO: 0, AMARILLO: 1, NADA: 2, VERDE: 3 };
const AGENTES: { id: IdAgente; corto: string }[] = [{ id: 'guardian', corto: 'Guardián' }, { id: 'recolector', corto: 'Recolector' }, { id: 'registrador', corto: 'Registrador' }, { id: 'cuadrador', corto: 'Cuadrador' }, { id: 'fiscal', corto: 'Fiscal' }];

async function enLotes<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += n) out.push(...await Promise.all(items.slice(i, i + n).map(f)));
  return out;
}

export default function TableroCartera({ studyId, companies, onAbrir }: { studyId: string; companies: Company[]; onAbrir: (c: Company) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState('');
  const hoy = hoySantiago();
  const periodo = mesAnterior(hoy);
  const plazo = plazoPagoF29(periodo);

  async function cargar() {
    setCargando(true); setError('');
    try {
      const res = await enLotes(companies, 8, async (c): Promise<Fila> => {
        const ref = ['studies', studyId, 'companies', c.id] as const;
        const [bit, f29] = await Promise.all([
          getDocs(query(collection(db, ...ref, 'agentesBitacora'), orderBy('en', 'desc'), limit(20))).catch(() => null),
          getDoc(doc(db, ...ref, 'f29Declarations', `${String(c.rut || '').replace(/[^a-zA-Z0-9]/g, '')}_${periodo}`)).catch(() => null),
        ]);
        const agentes: Fila['agentes'] = {};
        bit?.docs.forEach(d => {
          const x = d.data() as any;
          const id = idAgente(x.agente);
          if (!agentes[id]) agentes[id] = { semaforo: x.semaforo, en: x.en, periodo: x.periodo };
        });
        return { company: c, agentes, f29: f29 && f29.exists() ? String((f29.data() as any).status || 'Borrador') : null };
      });
      const prioridad = (f: Fila) => ORDEN[f.agentes.guardian?.semaforo || 'NADA'] * 10 + (f.f29 === 'Declarado' || f.f29 === 'Pagado' ? 1 : 0);
      setFilas(res.sort((a, b) => prioridad(a) - prioridad(b) || a.company.name.localeCompare(b.company.name)));
    } catch (e: any) { setError(`No se pudo cargar la cartera: ${e?.message || e}`); }
    finally { setCargando(false); }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 mb-4">
      <button type="button" onClick={() => { const n = !abierto; setAbierto(n); if (n && !filas && !cargando) cargar(); }} className="w-full flex items-center justify-between gap-2 text-left">
        <span className="flex items-center gap-2">
          {abierto ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          <ShieldCheck className="w-4 h-4 text-indigo-600" />
          <span className="text-sm font-bold text-slate-900">Cartera: qué atender primero</span>
        </span>
        <span className="text-[11px] text-slate-500">F29 de {nombreMes(periodo)} vence el {plazo.texto}</span>
      </button>
      {abierto && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-slate-600">Ordenado por la última revisión del Guardián (rojo primero) y por F29 sin declarar. Muestra lo que ya revisaron los agentes en cada empresa; para actualizar, corre los agentes dentro de la empresa.</p>
            <button type="button" disabled={cargando} onClick={cargar} className="px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-bold flex items-center gap-1 shrink-0 disabled:opacity-50"><RefreshCw className="w-3 h-3" /> {cargando ? 'Cargando…' : 'Actualizar'}</button>
          </div>
          {error && <p className="text-xs text-rose-800">{error}</p>}
          {filas && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-1 pr-2">Empresa</th>
                  {AGENTES.map(a => <th key={a.id} className="py-1 pr-2">{a.corto}</th>)}
                  <th className="py-1 pr-2">F29 {nombreMes(periodo)}</th>
                </tr></thead>
                <tbody>
                  {filas.map(f => (
                    <tr key={f.company.id} className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => onAbrir(f.company)}>
                      <td className="py-1.5 pr-2 font-semibold text-slate-900">{f.company.name}</td>
                      {AGENTES.map(a => {
                        const x = f.agentes[a.id];
                        return <td key={a.id} className="py-1.5 pr-2">{x
                          ? <span className="inline-flex items-center gap-1.5" title={`Revisado el ${new Date(x.en).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}`}><span className={`w-2.5 h-2.5 rounded-full ${COLOR[x.semaforo] || 'bg-slate-300'}`} />{nombreMes(x.periodo)}</span>
                          : <span className="text-slate-400">Sin revisar</span>}</td>;
                      })}
                      <td className={`py-1.5 pr-2 ${!f.f29 || (f.f29 !== 'Declarado' && f.f29 !== 'Pagado') ? (hoy > plazo.fecha ? 'text-rose-700 font-bold' : 'text-amber-700') : 'text-emerald-700'}`}>{f.f29 || 'Sin F29'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
