'use client';
/**
 * Campana de la cabecera con la sesión (T-24 #193; 07 §12): pide GET /me/notificaciones al cargar el
 * portal y al abrir el panel, y marca con PATCH /me/notificaciones/{id}/leida. «Marcar todo como
 * leído» marca una por una las que se ven (P-126 #227, punto 1).
 */
import { CampanaNotificaciones, type NotificacionCampana } from '@novit/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { llamarApi, tokenVigente } from '../lib/sesion';

interface Campana {
  data: NotificacionCampana[];
  no_leidas: number;
}

const ERROR_CARGA = 'No pudimos cargar tus notificaciones. Inténtalo de nuevo.';

export function CampanaConSesion() {
  const [campana, setCampana] = useState<Campana | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** GET /me/notificaciones. Devuelve el nuevo estado; no lanza. */
  const pedir = useCallback(async (): Promise<{
    campana: Campana | null;
    error: string | null;
  }> => {
    const sesion = await tokenVigente();
    if (!sesion) return { campana: null, error: null };
    const r = await llamarApi<Campana>('/me/notificaciones', {
      metodo: 'GET',
      token: sesion.token,
    });
    return r.ok ? { campana: r.datos, error: null } : { campana: null, error: ERROR_CARGA };
  }, []);

  const cargar = useCallback(async () => {
    const r = await pedir();
    if (r.campana) setCampana(r.campana);
    setError(r.error);
  }, [pedir]);

  useEffect(() => {
    // Si el portal se desmonta antes de la respuesta, no se actualiza el estado.
    const montado = { valor: true };
    void pedir().then((r) => {
      if (!montado.valor) return;
      if (r.campana) setCampana(r.campana);
      setError(r.error);
    });
    return () => {
      montado.valor = false;
    };
  }, [pedir]);

  async function marcar(ids: string[]) {
    if (ids.length === 0) return;
    const sesion = await tokenVigente();
    if (!sesion) return;
    // Se ven leídas de inmediato; si la API falla, la próxima carga trae el estado real.
    const ahora = new Date().toISOString();
    setCampana((c) =>
      c === null
        ? c
        : {
            data: c.data.map((n) => (ids.includes(n.id) ? { ...n, leida_en: ahora } : n)),
            no_leidas: Math.max(0, c.no_leidas - ids.length),
          },
    );
    await Promise.all(
      ids.map((id) =>
        llamarApi(`/me/notificaciones/${id}/leida`, { metodo: 'PATCH', token: sesion.token }),
      ),
    );
    await cargar();
  }

  return (
    <CampanaNotificaciones
      notificaciones={campana?.data ?? null}
      noLeidas={campana?.no_leidas ?? 0}
      error={error}
      alAbrir={() => void cargar()}
      alMarcarLeida={(id) => void marcar([id])}
      alMarcarTodas={() =>
        void marcar((campana?.data ?? []).filter((n) => n.leida_en === null).map((n) => n.id))
      }
      Enlace={Link}
    />
  );
}
