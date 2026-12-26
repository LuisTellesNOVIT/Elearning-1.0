import { useCallback, useEffect, useState } from 'react';
import { ErrorApi } from '../usuarios/api';

/** Pide los datos al abrir. `leer` debe ser estable. */
export function useCarga<T>(leer: () => Promise<T>, siFalla: string) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);

  useEffect(() => {
    const vista = { vigente: true };
    leer().then(
      (r) => {
        if (!vista.vigente) return;
        setDatos(r);
        setError(null);
      },
      (e: unknown) => {
        if (vista.vigente) setError(e instanceof ErrorApi ? e.message : siFalla);
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, [leer, siFalla, vuelta]);

  const recargar = useCallback(() => {
    setVuelta((n) => n + 1);
  }, []);
  return { datos, error, recargar };
}
