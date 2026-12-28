/**
 * Tarjeta compacta de un curso en Mis cursos, el catálogo y los cursos descargados (HU-T03, #63;
 * T-109 #515; T-128, pedido de NOVIT del 23/12/2026): foto horizontal arriba y, debajo,
 * categoría, «Obligatorio», título, datos, avisos y el pie con el avance, el estado y la acción.
 */
import { BarraProgreso, Silueta } from '@novit/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import estilos from './tarjeta-curso.module.css';

export interface TarjetaCursoProps {
  id: string;
  titulo: string;
  portada: string;
  categoria: string;
  obligatorio: boolean;
  /** Líneas de datos: duración, lecciones, nota mínima, fecha límite… */
  datos: string[];
  /** Avance de la matrícula; sin él no se muestra la barra. */
  avance?: number;
  /** Nivel del título según la jerarquía de la pantalla. */
  nivelTitulo?: 2 | 3;
  /** Lugar del curso en su ruta, sobre la foto (T-133). */
  paso?: number | null;
  /** Código del estado visible, para el color de acento al pasar el mouse (T-90 #466). */
  estado?: string;
  /** Curso anunciado, todavía sin contenido (T-173 #626). */
  proximamente?: boolean;
  /** Avisos debajo de los datos: prerrequisito, fecha para volver a rendir. */
  avisos?: ReactNode;
  /** Fila del pie: estado a la izquierda y acción a la derecha. */
  children?: ReactNode;
}

export function TarjetaCurso({
  id,
  titulo,
  portada,
  categoria,
  obligatorio,
  datos,
  avance,
  nivelTitulo = 2,
  paso = null,
  estado,
  proximamente = false,
  avisos,
  children,
}: TarjetaCursoProps) {
  const Titulo = `h${nivelTitulo}` as const;
  return (
    <article className={estilos.tarjeta} data-curso={id} data-estado={estado}>
      <div className={estilos.foto}>
        {/* La portada es decorativa: el título ya nombra el curso. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={portada} alt="" loading="lazy" />
        {proximamente ? <span className={estilos.proximamente}>Próximamente</span> : null}
        {/* Decorativo: la lista numerada ya dice el lugar. */}
        {paso === null ? null : (
          <span className={estilos.paso} aria-hidden="true">
            {paso}
          </span>
        )}
      </div>
      <div className={estilos.cuerpo}>
        <div className={estilos.marcas}>
          <span className={estilos.categoria}>{categoria}</span>
          {obligatorio ? <span className={estilos.obligatorio}>Obligatorio</span> : null}
        </div>
        <Titulo className={estilos.titulo}>
          <Link href={`/cursos/${id}`}>{titulo}</Link>
        </Titulo>
        {datos.map((d) => (
          <p key={d} className={estilos.dato}>
            {d}
          </p>
        ))}
        {avisos}
        <div className={estilos.pie}>
          {avance === undefined ? null : (
            <BarraProgreso valor={avance} etiqueta={`Avance de ${titulo}`} />
          )}
          <div className={estilos.pieFila}>{children}</div>
        </div>
      </div>
    </article>
  );
}

/** Silueta de 6 tarjetas de curso (T-93 #471), con la misma cuadrícula que las tarjetas. */
export function SiluetaTarjetas({ cantidad = 6 }: { cantidad?: number }) {
  return (
    <span className={estilos.grilla}>
      {Array.from({ length: cantidad }, (_, i) => (
        <span key={i} className={estilos.silueta}>
          <Silueta forma="bloque" className={estilos.siluetaFoto} />
          <span className={estilos.cuerpo}>
            <Silueta ancho="40%" />
            <Silueta lineas={2} />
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
