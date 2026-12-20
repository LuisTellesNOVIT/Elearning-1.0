'use client';
/**
 * «📋 Historial» del reproductor (P-178 #433, T-84 #439; prototipo `is.player`): mis preguntas sobre
 * este curso en mis comunidades, con cuándo las hice y cuántas respuestas tienen. Se pide al abrir la
 * pestaña, nunca con la lección: no le quita conexiones a la carga de la pantalla en 3G (§11, #400).
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  enlaceComunidad,
  HISTORIAL_MAXIMO,
  misPreguntasDelCurso,
  type PreguntaHistorial,
} from '../../../../../../lib/comunidades';
import { cuandoFue } from '../../../../../../lib/logros';
import estilos from './reproductor.module.css';

export function HistorialPreguntas({ cursoId }: { cursoId: string }) {
  const [historial, setHistorial] = useState<{
    preguntas: PreguntaHistorial[];
    total: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void misPreguntasDelCurso(cursoId).then((r) => {
      if (!vigente) return;
      if (r.ok) setHistorial(r.datos);
      else setError(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, [cursoId]);

  return (
    <div className={estilos.notas}>
      <p className={estilos.meta}>
        Registro de todas tus preguntas en la comunidad para este curso.
      </p>
      {error !== null ? (
        <p role="alert" className={estilos.error}>
          {error}
        </p>
      ) : historial === null ? (
        <p role="status" aria-busy="true" className={estilos.meta}>
          Cargando tus preguntas…
        </p>
      ) : historial.preguntas.length === 0 ? (
        <p className={estilos.meta}>Aún no tienes preguntas sobre este curso.</p>
      ) : (
        <>
          <ul className={estilos.historial} aria-label="Mis preguntas de este curso">
            {historial.preguntas.map(({ publicacion: p, comunidad }) => (
              <li key={p.id}>
                <span className={estilos.historialComunidad}>{comunidad.nombre}</span>
                <Link href={enlaceComunidad(comunidad.id, p.id)}>
                  {p.estado === 'oculta' ? 'Oculto por moderación' : p.texto}
                </Link>
                <span className={estilos.contador}>
                  {cuandoFue(p.creado_en)} · {p.total_comentarios}{' '}
                  {p.total_comentarios === 1 ? 'respuesta' : 'respuestas'}
                </span>
              </li>
            ))}
          </ul>
          {historial.total > historial.preguntas.length ? (
            <p className={estilos.meta}>
              Estas son tus {HISTORIAL_MAXIMO} preguntas más recientes de {historial.total}.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
