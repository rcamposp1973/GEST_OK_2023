import React, { useMemo, useState } from 'react';
import type { Auxiliary, Employee, RCVDocument } from '../types';
import { asegurarEnMaestro, revisarMaestro } from '../servicios/maestroRut';

// BASE COMÚN · Revisión del maestro de RUT: compara el maestro con lo que usan las áreas y permite completarlo.
// No borra ni une fichas por su cuenta: los duplicados y RUT mal escritos se corrigen en la lista de abajo.

export default function MaestroRutPanel({ studyId, companyId, companyRut, auxiliares, empleados, rcv, onActualizado }: {
  studyId: string; companyId: string; companyRut: string;
  auxiliares: Auxiliary[]; empleados: Employee[]; rcv: RCVDocument[];
  onActualizado?: () => void;
}) {
  const r = useMemo(() => revisarMaestro(auxiliares, empleados, rcv, companyRut), [auxiliares, empleados, rcv, companyRut]);
  const [abierto, setAbierto] = useState<'' | 'dup' | 'dv' | 'trab' | 'rcv'>('');
  const [trabajando, setTrabajando] = useState('');
  const [msg, setMsg] = useState('');
  const ctx = { studyId, companyId };

  const agregar = async (que: 'trab' | 'rcv') => {
    const lista = que === 'trab'
      ? r.trabajadoresFuera.map(t => ({ rut: t.rut, name: t.name, role: 'Personal' as const }))
      : r.contrapartesFuera.map(c => ({ rut: c.rut, name: c.name, role: c.role }));
    if (!lista.length) return;
    if (!window.confirm(`Se agregarán ${lista.length} ficha(s) al maestro de RUT (${que === 'trab' ? 'trabajadores' : 'clientes y proveedores del RCV'}). No se modifica ninguna ficha existente. ¿Continuar?`)) return;
    setTrabajando(que); setMsg('');
    let ok = 0; const errores: string[] = [];
    for (const x of lista) {
      try { await asegurarEnMaestro(ctx, { ...x, estado: 'Activo', creationMode: 'SISTEMA' }); ok++; }
      catch (e: any) { errores.push(`${x.rut}: ${e?.message || e}`); }
    }
    setTrabajando('');
    setMsg(`Se agregaron ${ok} ficha(s) al maestro.${errores.length ? ` No se pudieron agregar ${errores.length}: ${errores.slice(0, 3).join(' · ')}` : ''}`);
    onActualizado?.();
  };

  const Tarjeta = ({ id, n, titulo, detalle, tono }: { id: typeof abierto; n: number; titulo: string; detalle: string; tono: string }) => (
    <button type="button" onClick={() => setAbierto(abierto === id ? '' : id)} disabled={!n}
      className={`text-left rounded-xl border p-3 transition-colors ${n ? 'cursor-pointer hover:bg-slate-50' : 'opacity-60 cursor-default'} ${abierto === id ? 'ring-2 ring-sky-400' : ''}`}>
      <p className={`text-2xl font-semibold tabular-nums ${n ? tono : 'text-slate-400'}`}>{n.toLocaleString('es-CL')}</p>
      <p className="text-xs font-semibold text-slate-800">{titulo}</p>
      <p className="text-[11px] text-slate-500">{detalle}</p>
    </button>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Maestro de RUT</h3>
        <p className="text-xs text-slate-600">
          Un solo registro de clientes, proveedores, trabajadores y socios para todas las áreas ({r.fichas.toLocaleString('es-CL')} ficha(s)).
          Gest_OK ya no crea fichas repetidas: si un RUT existe, aunque esté escrito distinto, completa esa ficha.
        </p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <Tarjeta id="dup" n={r.duplicados.length} titulo="RUT repetidos" detalle="el mismo RUT en más de una ficha" tono="text-rose-700" />
        <Tarjeta id="dv" n={r.dvInvalidos.length} titulo="RUT con dígito verificador incorrecto" detalle="revisar cómo se escribió" tono="text-amber-700" />
        <Tarjeta id="trab" n={r.trabajadoresFuera.length} titulo="Trabajadores sin ficha" detalle="están en Personas, no en el maestro" tono="text-sky-700" />
        <Tarjeta id="rcv" n={r.contrapartesFuera.length} titulo="Clientes y proveedores del RCV sin ficha" detalle="aparecen en documentos del RCV" tono="text-sky-700" />
      </div>
      {msg && <p className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2">{msg}</p>}

      {abierto === 'dup' && (
        <div className="text-xs space-y-1">
          <p className="text-slate-600">Busca cada RUT en la lista de abajo y deja una sola ficha (edítala y elimina las demás). Gest_OK no las une solo, porque pueden tener cuentas distintas.</p>
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {r.duplicados.map(d => (
              <li key={d.rut} className="px-3 py-1.5"><span className="font-mono font-semibold">{d.rut}</span> · {d.fichas.map(f => `${f.name || '(sin nombre)'} [${f.role || 'sin rol'}]`).join(' / ')}</li>
            ))}
          </ul>
        </div>
      )}
      {abierto === 'dv' && (
        <ul className="text-xs divide-y divide-slate-100 border border-slate-200 rounded-lg">
          {r.dvInvalidos.map(d => <li key={d.id} className="px-3 py-1.5"><span className="font-mono font-semibold">{d.rut}</span> · {d.name}</li>)}
        </ul>
      )}
      {(abierto === 'trab' || abierto === 'rcv') && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              {abierto === 'trab' ? 'Se agregan con rol Personal.' : 'Se agregan como cliente (Deudor), proveedor (Acreedor) o ambos, según los documentos.'} No se modifica ninguna ficha existente.
            </p>
            <button type="button" disabled={!!trabajando} onClick={() => agregar(abierto)}
              className="px-3 py-1.5 rounded-lg bg-sky-600 disabled:bg-slate-400 text-white text-xs font-bold">
              {trabajando ? 'Agregando…' : 'Agregar al maestro'}
            </button>
          </div>
          <ul className="text-xs divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-64 overflow-y-auto">
            {abierto === 'trab'
              ? r.trabajadoresFuera.map(t => <li key={t.employeeId} className="px-3 py-1.5"><span className="font-mono font-semibold">{t.rut}</span> · {t.name}</li>)
              : r.contrapartesFuera.map(c => (
                <li key={c.rut} className="px-3 py-1.5">
                  <span className="font-mono font-semibold">{c.rut}</span> · {c.name || '(sin nombre en el RCV)'} · {c.role === 'Deudor' ? 'cliente' : c.role === 'Acreedor' ? 'proveedor' : 'cliente y proveedor'} · {c.documentos} documento(s)
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
