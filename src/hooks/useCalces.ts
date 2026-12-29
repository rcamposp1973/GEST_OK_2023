import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { AccountMatch, Voucher } from '../types';

/** Compensaciones de la empresa. `calces` es null hasta que se leen: sin ellas, un documento cerrado se vería pendiente. */
export function useCalces(studyId: string, companyId: string, vouchers: Voucher[]) {
  const [estado, setEstado] = useState<{ empresa: string; calces: AccountMatch[] } | null>(null);
  const [error, setError] = useState('');
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    getDocs(collection(db, 'studies', studyId, 'companies', companyId, 'accountMatches'))
      .then(s => { if (vivo) { setEstado({ empresa: companyId, calces: s.docs.map(d => ({ ...(d.data() as AccountMatch), id: d.id })).filter(m => m.status !== 'DESCALZADO') }); setError(''); } })
      .catch(e => { if (vivo) setError(e?.message || 'sin conexión'); });
    return () => { vivo = false; };
  }, [studyId, companyId, vouchers, vez]);
  const recargar = useCallback(() => setVez(n => n + 1), []);
  return { calces: estado?.empresa === companyId ? estado.calces : null, error, recargar };
}
