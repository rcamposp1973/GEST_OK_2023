import { mantenerUltimaVentanaEncima } from './utils/ventanasEncima';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { VisorDocumentos } from './components/VisorDocumentos';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';
import { instalarFechasChile } from './utils/instalarFechasChile';

instalarFechasChile();

mantenerUltimaVentanaEncima();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <VisorDocumentos />
  </StrictMode>,
);

