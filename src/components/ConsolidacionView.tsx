import React, { useEffect, useMemo, useState } from 'react';
import type { Auxiliary, Company } from '../types';
import { consolidar, RUBROS, type Consolidado, type EmpresaGrupo } from '../utils/consolidacion';
import { contabilidadDeOtraEmpresa, empresasDelEstudio } from '../servicios/maestroRut';

// GESTIÓN · Consolidación de un grupo de empresas del estudio (NIIF 10): suma, eliminaciones entre ellas y diferencias
// que hay que cuadrar antes (espejo en Partes relacionadas).

const pesos = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-CL');
const NOMBRE: Record<string, string> = { Activo: 'Activos', Pasivo: 'Pasivos', Patrimonio: 'Patrimonio', Ingreso: 'Ingresos', Gasto: 'Costos y gastos' };
const limpiar = (r: any) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();

export default function ConsolidacionView({ studyId, company, auxiliares }: { studyId: string; company: Company; auxiliares: Auxiliary[] }) {
  const anio = new Date().getFullYear();
  const [empresas, setEmpresas] = useState<{ id: string; name: string; rut: string }[]>([]);
  const [elegidas, setElegidas] = useState<Record<string, boolean>>({ [company.id]: true });
  const [desde, setDesde] = useState(`${anio}-01-01`);
  const [hasta, setHasta] = useState(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }));
  const [res, setRes] = useState<Consolidado | null>(null);
  const [cargando, setCargando] = useState('');

  useEffect(() => {
    empresasDelEstudio(studyId).then(lista => {
      setEmpresas(lista);
      // Propuesta: esta empresa y las del estudio marcadas como relacionadas del grupo
      const grupo = auxiliares.filter(a => a.relacionada && ['MATRIZ', 'FILIAL', 'MISMA_CONTROLADORA'].includes(a.relacionada.tipo)).map(a => limpiar(a.rut));
      setElegidas(e => ({ ...e, ...Object.fromEntries(lista.filter(x => grupo.includes(limpiar(x.rut))).map(x => [x.id, true])) }));
    }).catch(() => setEmpresas([]));
  }, [studyId, auxiliares]);

  const ids = Object.keys(elegidas).filter(k => elegidas[k]);
  const calcular = async () => {
    setRes(null);
    try {
      const grupo: EmpresaGrupo[] = [];
      for (const id of ids) {
        const e = empresas.find(x => x.id === id) || { id, name: company.name, rut: company.rut };
        setCargando(`Leyendo ${e.name}…`);
        const c = await contabilidadDeOtraEmpresa(studyId, id);
        grupo.push({ id, nombre: e.name, rut: e.rut, vouchers: c.vouchers as any, accounts: c.accounts as any, rcv: c.rcv as any });
      }
      setRes(consolidar(grupo, desde, hasta));
    } catch (err: any) {
      alert('No se pudo consolidar: ' + (err?.message || err));
    } finally {
      setCargando('');
    }
  };

  const resultado = (t: Record<string, number>) => t.Ingreso - t.Gasto;
  const columnas = useMemo(() => res ? [...res.porEmpresa.map(p => ({ k: p.id, t: p.nombre, v: p.totales })), { k: 'suma', t: 'Suma', v: res.suma }, { k: 'elim', t: 'Eliminaciones', v: res.totalEliminado }, { k: 'cons', t: 'Consolidado', v: res.consolidado }] : [], [res]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Consolidación del grupo</h3>
        <p className="text-xs text-slate-600">Suma los estados de las empresas elegidas y elimina lo que es entre ellas: saldos por cobrar y por pagar, y ventas y compras del período (NIIF 10). Las diferencias entre empresas se cuadran antes con el espejo en Partes relacionadas.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <div className="flex flex-wrap gap-2">
          {empresas.map(e => (
            <label key={e.id} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border ${elegidas[e.id] ? 'border-indigo-400 bg-indigo-50' : 'border-slate-300 bg-white'}`}>
              <input type="checkbox" checked={!!elegidas[e.id]} onChange={ev => setElegidas(x => ({ ...x, [e.id]: ev.target.checked }))} />
              <span className="font-semibold">{e.name}</span>
            </label>
          ))}
        </div>
        <label className="font-bold text-slate-600">Ventas y compras desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 font-normal" /></label>
        <label className="font-bold text-slate-600">Al<input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 font-normal" /></label>
        <button type="button" onClick={calcular} disabled={ids.length < 2 || !!cargando} className="px-4 py-2 rounded-lg bg-indigo-700 text-white font-bold disabled:opacity-50">{cargando || 'Consolidar'}</button>
      </div>
      {ids.length < 2 && <p className="text-xs text-slate-500">Elige al menos dos empresas del estudio.</p>}

      {res && (
        <>
          {res.diferencias.length > 0 && (
            <div className="text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 space-y-0.5">
              <p className="font-bold">Antes de consolidar hay diferencias entre las empresas ({res.diferencias.length}). Cuádralas con el espejo en Partes relacionadas:</p>
              {res.diferencias.map((d, i) => <p key={i}>• {d.concepto} (diferencia {pesos(d.monto)})</p>)}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="bg-slate-100 text-[11px] font-black uppercase text-slate-700">
                <th className="p-2 text-left">Rubro</th>{columnas.map(c => <th key={c.k} className={`p-2 text-right ${c.k === 'cons' ? 'bg-indigo-100' : ''}`}>{c.t}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {RUBROS.map(r => (
                  <tr key={r}><td className="p-2 font-semibold">{NOMBRE[r]}</td>{columnas.map(c => <td key={c.k} className={`p-2 text-right font-mono ${c.k === 'cons' ? 'bg-indigo-50 font-bold' : ''} ${c.k === 'elim' && c.v[r] ? 'text-rose-700' : ''}`}>{c.k === 'elim' && c.v[r] ? `-${pesos(c.v[r])}` : pesos(c.v[r])}</td>)}</tr>
                ))}
                <tr className="bg-slate-50"><td className="p-2 font-bold">Resultado</td>{columnas.map(c => <td key={c.k} className={`p-2 text-right font-mono font-bold ${c.k === 'cons' ? 'bg-indigo-50' : ''}`}>{c.k === 'elim' ? '—' : pesos(resultado(c.v))}</td>)}</tr>
              </tbody>
            </table>
          </div>
          <p className={`text-xs font-bold ${res.descuadre === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {res.descuadre === 0 ? 'El consolidado cuadra: activos = pasivos + patrimonio + resultado.' : `El consolidado no cuadra por ${pesos(res.descuadre)}: corresponde a las diferencias entre empresas de arriba.`}
          </p>
          {res.eliminaciones.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer font-bold text-slate-700">Detalle de eliminaciones ({res.eliminaciones.length})</summary>
              <ul className="mt-1 space-y-0.5">{res.eliminaciones.map((e, i) => <li key={i}>• {e.de}: {e.concepto} — {NOMBRE[e.rubro]} {pesos(e.monto)}</li>)}</ul>
            </details>
          )}
          <p className="text-[11px] text-slate-500">No incluye la utilidad no realizada en inventarios entre empresas ni el interés minoritario: si aplica, se ajusta aparte.</p>
        </>
      )}
    </div>
  );
}
