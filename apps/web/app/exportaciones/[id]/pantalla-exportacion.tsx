'use client';
import { Alerta, Tarjeta } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { tokenVigente } from '../../../lib/sesion';
import { ErrorApi, type Exportacion, obtenerExportacion } from '../../admin/calificaciones/api';

export function PantallaExportacion({ id }: { id: string }) {
  const router = useRouter();
  const [exportacion, setExportacion] = useState<Exportacion | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Si el componente se desmonta antes de la respuesta, no se actualiza el estado.
    const montado = { valor: true };
    void (async () => {
      if ((await tokenVigente()) === null) {
        router.replace('/ingresar');
        return;
      }
      try {
        const e = await obtenerExportacion(id);
        if (montado.valor) setExportacion(e);
      } catch (e) {
        if (!montado.valor) return;
        if (e instanceof ErrorApi && e.estado === 401) router.replace('/ingresar');
        else setError(e instanceof ErrorApi ? e.message : 'No pudimos abrir la exportación.');
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, [id, router]);

  return (
    <main id="contenido" className="contenedor">
      <h1>Exportación de calificaciones</h1>
      <Tarjeta>
        {error ? <Alerta tono="error">{error}</Alerta> : null}
        {!error && !exportacion ? (
          <p role="status" aria-busy="true">
            Cargando…
          </p>
        ) : null}
        {exportacion?.estado === 'lista' && exportacion.url ? (
          <Alerta tono="exito">
            Tu archivo está listo ({exportacion.filas} calificaciones).{' '}
            <a href={exportacion.url} download={exportacion.archivo ?? undefined}>
              Descargar {exportacion.archivo}
            </a>
          </Alerta>
        ) : null}
        {exportacion &&
        (exportacion.estado === 'pendiente' || exportacion.estado === 'procesando') ? (
          <Alerta tono="info">
            Todavía estamos preparando el archivo. Vuelve en unos minutos.
          </Alerta>
        ) : null}
        {exportacion?.estado === 'fallida' ? (
          <Alerta tono="error">No pudimos preparar el archivo. Vuelve a exportar.</Alerta>
        ) : null}
        <p>
          <Link href="/admin/calificaciones">Ir a Calificaciones</Link>
        </p>
      </Tarjeta>
    </main>
  );
}
