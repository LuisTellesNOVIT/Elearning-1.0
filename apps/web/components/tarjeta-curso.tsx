/**
 * Tarjeta de un curso en Mis cursos y en el catálogo (HU-T03, #63), con la estructura del prototipo:
 * portada con la categoría y la marca «Obligatorio», título, datos y pie con el avance o la acción.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import estilos from './cursos.module.css';

export interface TarjetaCursoProps {
  id: string;
  titulo: string;
  portada: string;
  categoria: string;
  obligatorio: boolean;
  meta: string;
  /** Nivel del título según la jerarquía de la pantalla. */
  nivelTitulo?: 2 | 3;
  children?: ReactNode;
}

export function TarjetaCurso({
  id,
  titulo,
  portada,
  categoria,
  obligatorio,
  meta,
  nivelTitulo = 2,
  children,
}: TarjetaCursoProps) {
  const Titulo = `h${nivelTitulo}` as const;
  return (
    <article className={estilos.tarjeta} data-curso={id}>
      <div className={estilos.portada}>
        {/* La portada es decorativa: el título ya nombra el curso. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={portada} alt="" loading="lazy" />
        <div className={estilos.marcas}>
          <span className={estilos.marcaCategoria}>{categoria}</span>
          {obligatorio ? <span className={estilos.marcaObligatorio}>Obligatorio</span> : null}
        </div>
      </div>
      <div className={estilos.cuerpo}>
        <Titulo className={estilos.titulo}>
          <Link href={`/cursos/${id}`}>{titulo}</Link>
        </Titulo>
        <p className={estilos.meta}>{meta}</p>
        <div className={estilos.pie}>{children}</div>
      </div>
    </article>
  );
}

/** Ícono de lupa del buscador (decorativo). */
export function IconoBuscar() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4-4" />
    </svg>
  );
}
