import React from 'react';
/** Letra de compensación: D clientes, A proveedores y H honorarios (automáticas); C el resto o hecha a mano. Más tenue si fue en otro mes. */
export default function MarcaCompensada({ letra, titulo, tenue, texto }: { letra: string; titulo: string; tenue?: boolean; texto?: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={titulo}>
      <span aria-label={titulo} data-letra={letra} className="inline-flex items-center justify-center w-5 h-5 rounded text-xs font-black" style={{ backgroundColor: '#0B3D2E', color: '#FF9F1C', opacity: tenue ? 0.5 : 1 }}>{letra}</span>
      {texto && <span className="text-[10px] font-semibold text-slate-600">{texto}</span>}
    </span>
  );
}
