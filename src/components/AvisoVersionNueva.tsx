import React, { useEffect, useState } from 'react';

// En Pruebas y V2: si la instancia se actualizó mientras esta pestaña seguía abierta, bloquea la pantalla hasta recargar.
// Una pestaña antigua puede tener un programa que apunta a otra base de datos (así se coló una prueba en Producción).

/** Nombre del archivo principal del programa cargado en esta pestaña (/assets/index-XXXX.js). */
function programaCargado(): string {
  const s = Array.from(document.querySelectorAll('script[type="module"][src]')).map(x => (x as HTMLScriptElement).src).find(u => /\/assets\/index-[^/]+\.js/.test(u));
  return s ? s.replace(/^.*\/assets\//, '') : '';
}

export function programaPublicado(html: string): string {
  const m = /\/assets\/(index-[^"'\s]+\.js)/.exec(html);
  return m ? m[1] : '';
}

export default function AvisoVersionNueva() {
  const [desactualizada, setDesactualizada] = useState(false);

  useEffect(() => {
    const actual = programaCargado();
    if (!actual) return;
    let vivo = true;
    const revisar = async () => {
      try {
        const r = await fetch(`/?v=${Date.now()}`, { cache: 'no-store' });
        const publicado = programaPublicado(await r.text());
        if (vivo && publicado && publicado !== actual) setDesactualizada(true);
      } catch { /* sin conexión: se revisa en la próxima vuelta */ }
    };
    revisar();
    const t = setInterval(revisar, 60_000);
    const alVolver = () => { if (document.visibilityState === 'visible') revisar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { vivo = false; clearInterval(t); document.removeEventListener('visibilitychange', alVolver); };
  }, []);

  if (!desactualizada) return null;
  return (
    <div className="fixed inset-0 z-[10000] bg-slate-900/70 flex items-center justify-center p-4">
      <div role="alertdialog" aria-labelledby="aviso-version-titulo" className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 shadow-xl">
        <h2 id="aviso-version-titulo" className="text-base font-extrabold text-slate-900">Hay una versión nueva de esta instancia</h2>
        <p className="text-sm text-slate-600">Esta pestaña tiene un programa anterior. Recarga antes de seguir, para que todo lo que hagas quede en la base correcta.</p>
        <button type="button" onClick={() => window.location.reload()} className="w-full px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold">Recargar ahora</button>
      </div>
    </div>
  );
}
