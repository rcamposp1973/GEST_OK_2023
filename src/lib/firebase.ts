import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
/** Base de datos de esta instancia. Producción usa la de siempre; Pruebas y V2 usan la base de pruebas
 *  (variable VITE_FIRESTORE_DATABASE_ID, definida sólo para los despliegues de vista previa en Vercel). */
export const BASE_DATOS: string = (import.meta as any).env?.VITE_FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId;
export const ES_BASE_PRUEBAS = BASE_DATOS !== firebaseConfig.firestoreDatabaseId;
// CRITICAL: The app will break without the firestoreDatabaseId in initializeFirestore
export const db = initializeFirestore(
  app,
  {
    experimentalAutoDetectLongPolling: true,
    // Campos vacíos (undefined) se omiten en vez de provocar error al guardar (p. ej. RUT auxiliar opcional)
    ignoreUndefinedProperties: true,
  },
  BASE_DATOS
);
export const auth = getAuth(app);

