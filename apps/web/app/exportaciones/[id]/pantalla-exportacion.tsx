'use client';
import { Alerta, Tarjeta } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { aplicarMarcaDeSesion, rutaIngresar } from '../../../lib/marca';
import { tokenVigente } from '../../../lib/sesion';
import { ErrorApi, type Exportacion, obtenerExportacion } from '../../admin/calificaciones/api';
import { recordarDestino } from '../../../lib/volver';

export function PantallaExportacion({ id }: { id: string }) {
  const router = useRouter();
  const [exportacion, setExportacion] = useState<Exportacion | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Si el componente se desmonta antes de la respuesta, no se actualiza el estado.
    const montado = { valor: true };
    void (async () => {
      const sesion = await tokenVigente();
      if (sesion === null) {
        recordarDestino();
        router.replace(rutaIngresar());
        return;
      }
      try {
        const [e] = await Promise.all([obtenerExportacion(id), aplicarMarcaDeSesion(sesion.token)]);
        if (montado.valor) setExportacion(e);
      } catch (e) {
        if (!montado.valor) return;
        if (e instanceof ErrorApi && e.estado === 401) {
          recordarDestino();
          router.replace(rutaIngresar());
        } else setError(e instanceof ErrorApi ? e.message : 'No pudimos abrir la exportación.');
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, [id, router]);

  // Las exportaciones del reporte de avance (HU-A10, #74) usan la misma pantalla.
  // GET /exportaciones/{id} devuelve también los tipos reporte_avance_pdf y reporte_avance_xlsx.
  const tipo: string = exportacion?.tipo ?? '';
  const esReporte = tipo.startsWith('reporte_avance');

  return (
    <main id="contenido" className="contenedor">
      <h1>{esReporte ? 'Exportación del reporte de avance' : 'Exportación de calificaciones'}</h1>
      <Tarjeta>
        {error ? <Alerta tono="error">{error}</Alerta> : null}
        {!error && !exportacion ? (
          <p role="status" aria-busy="true">
            Cargando…
          </p>
        ) : null}
        {exportacion?.estado === 'lista' && exportacion.url ? (
          <Alerta tono="exito">
            Tu archivo está listo ({exportacion.filas}{' '}
            {esReporte ? 'trabajadores' : 'calificaciones'}).{' '}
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
          {esReporte ? (
            <Link href="/admin/reportes">Ir a Reportes</Link>
          ) : (
            <Link href="/admin/calificaciones">Ir a Calificaciones</Link>
          )}
        </p>
      </Tarjeta>
    </main>
  );
}
