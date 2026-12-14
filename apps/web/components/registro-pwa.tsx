'use client';
/**
 * Registra el service worker de la PWA (HU-T13 #86, CP-PRO-21). Solo en producción: en desarrollo
 * los archivos de `/_next/static` no llevan hash y el caché dejaría código viejo.
 */
import { useEffect } from 'react';

export function RegistroPwa() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      void navigator.serviceWorker
        .getRegistrations()
        .then((rs) => Promise.all(rs.map((r) => r.unregister())));
      return;
    }
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => undefined);
  }, []);
  return null;
}
