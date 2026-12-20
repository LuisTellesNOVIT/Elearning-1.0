'use client';
/**
 * Ficha del curso en el detalle del trabajador (T-80 #435; P-178 #433, punto 2; RN-CUR-11; prototipo
 * `is.curso`): video de presentación sobre la portada, instructor, «Lo que aprenderás» y
 * «Habilidades que ganarás». Todo es opcional y sin dato no se muestra.
 *
 * El video no se descarga al abrir la pantalla (§11: menos de 3 s en 3G): la portada queda como
 * imagen y el video se pide solo al pulsar «Ver presentación». Sin conexión no se ofrece.
 */
import { inicialesInstructor } from '@novit/reglas';
import { Tarjeta } from '@novit/ui';
import { type ReactNode, useState } from 'react';
import estilos from '../../../../components/cursos.module.css';
import type { CursoDetalle } from '../../../../lib/cursos';

/** Portada del curso; con video de presentación, el botón que lo reproduce en su lugar. */
export function PortadaCurso({
  curso,
  sinConexion,
  marcas,
}: {
  curso: Pick<CursoDetalle, 'titulo' | 'portada_url' | 'video_presentacion'>;
  sinConexion: boolean;
  marcas: ReactNode;
}) {
  const [viendo, setViendo] = useState(false);
  const video = sinConexion ? null : (curso.video_presentacion ?? null);
  if (video !== null && viendo) {
    return (
      <div className={`${estilos.portada} ${estilos.portadaVideo}`}>
        <video
          className={estilos.videoPresentacion}
          src={video.url}
          poster={curso.portada_url}
          controls
          autoPlay
          playsInline
          preload="none"
          aria-label={`Video de presentación de ${curso.titulo}`}
        />
      </div>
    );
  }
  return (
    <div className={estilos.portada}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={curso.portada_url} alt="" />
      {marcas}
      {video !== null ? (
        <>
          <span className={estilos.marcaVideo}>
            <span aria-hidden="true">🎬 </span>Video de presentación
          </span>
          <button
            type="button"
            className={estilos.botonPresentacion}
            onClick={() => {
              setViendo(true);
            }}
            aria-label="Ver presentación"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M6 4l14 8-14 8z" fill="currentColor" />
            </svg>
          </button>
        </>
      ) : null}
    </div>
  );
}

/** Instructor bajo los datos del curso: iniciales, nombre y cargo. */
export function InstructorCurso({ instructor }: { instructor: CursoDetalle['instructor'] }) {
  if (!instructor) return null;
  return (
    <div className={estilos.instructor}>
      <span className="fs-avatar" aria-hidden="true">
        {inicialesInstructor(instructor.nombre)}
      </span>
      <div>
        <p className={estilos.instructorNombre}>{instructor.nombre}</p>
        {instructor.cargo ? <p className={estilos.meta}>{instructor.cargo}</p> : null}
      </div>
    </div>
  );
}

/** «Lo que aprenderás» y «Habilidades que ganarás»; sin ninguno de los dos, nada. */
export function LoQueAprenderas({
  aprendizajes = [],
  habilidades = [],
}: {
  aprendizajes?: readonly string[];
  habilidades?: readonly string[];
}) {
  if (aprendizajes.length === 0 && habilidades.length === 0) return null;
  return (
    <Tarjeta titulo={aprendizajes.length > 0 ? 'Lo que aprenderás' : 'Habilidades que ganarás'}>
      {aprendizajes.length > 0 ? (
        <ul className={estilos.aprendizajes}>
          {aprendizajes.map((a) => (
            <li key={a}>
              <span aria-hidden="true" className={estilos.aprendizajeMarca}>
                ✓
              </span>
              <span>{a}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {habilidades.length > 0 ? (
        <>
          {aprendizajes.length > 0 ? (
            <h3 className={estilos.habilidadesTitulo}>Habilidades que ganarás</h3>
          ) : null}
          <ul className={estilos.habilidades} aria-label="Habilidades que ganarás">
            {habilidades.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </>
      ) : null}
    </Tarjeta>
  );
}
