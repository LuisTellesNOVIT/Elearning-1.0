/**
 * Tarjeta de un curso en Mis cursos y en el catálogo (HU-T03, #63), con la estructura del prototipo:
 * portada con la categoría y la marca «Obligatorio», título, datos y pie con el avance o la acción.
 */
import { Silueta } from '@novit/ui';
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
  /** Clase extra de la pantalla, p. ej. el efecto al pasar el mouse de Mis cursos (T-90 #466). */
  clase?: string;
  /** Código del estado visible, para el color de acento de la tarjeta (T-90 #466). */
  estado?: string;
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
  clase,
  estado,
  children,
}: TarjetaCursoProps) {
  const Titulo = `h${nivelTitulo}` as const;
  return (
    <article
      className={clase ? `${estilos.tarjeta} ${clase}` : estilos.tarjeta}
      data-curso={id}
      data-estado={estado}
    >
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

/** Silueta de 6 tarjetas de curso (T-93 #471), con la misma cuadrícula que las tarjetas. */
export function SiluetaTarjetas({ cantidad = 6 }: { cantidad?: number }) {
  return (
    <span className={estilos.cargaTarjetas}>
      {Array.from({ length: cantidad }, (_, i) => (
        <span key={i} className={`${estilos.tarjeta} ${estilos.siluetaTarjeta}`}>
          <Silueta forma="bloque" className={estilos.siluetaPortada} />
          <span className={estilos.cuerpo}>
            <Silueta lineas={2} />
            <Silueta ancho="40%" />
            <Silueta forma="bloque" alto={8} />
          </span>
        </span>
      ))}
    </span>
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
