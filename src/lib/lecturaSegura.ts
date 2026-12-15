import { getDocsFromServer, Query, QuerySnapshot, DocumentData } from 'firebase/firestore';

/**
 * Lee directo del servidor (nunca del caché). Si la conexión falla, reintenta y, si sigue fallando,
 * lanza un error claro. Así una pantalla nunca muestra "0 empresas" por un corte momentáneo:
 * o muestra los datos reales, o dice que no pudo conectar.
 */
export async function getDocsSeguro<T = DocumentData>(q: Query<T>, intentos = 3): Promise<QuerySnapshot<T>> {
  let ultimo: any = null;
  for (let i = 0; i < intentos; i++) {
    try {
      return await getDocsFromServer(q);
    } catch (e: any) {
      ultimo = e;
      if (e?.code === 'permission-denied') break; // no es un corte: no sirve reintentar
      await new Promise(r => setTimeout(r, 700 * (i + 1)));
    }
  }
  const err: any = new Error(ultimo?.code === 'permission-denied'
    ? 'No tienes permiso para ver esta información.'
    : 'No se pudo conectar con la base de datos (internet lento o cortado). Tus datos están bien guardados: presiona "Reintentar".');
  err.code = ultimo?.code; err.causa = ultimo;
  throw err;
}
