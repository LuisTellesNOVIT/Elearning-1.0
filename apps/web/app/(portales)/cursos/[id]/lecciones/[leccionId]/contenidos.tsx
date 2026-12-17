'use client';
/**
 * Lecciones de texto y de enlace, y los materiales de la lección (HU-T05, #65; RN-CUR-09, decisiones
 * #17 y #18). El texto se completa al llegar al final; el enlace, al abrirlo y pulsar «Marcar como
 * completada».
 */
import { Boton } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import type { Reproducir } from '../../../../../../lib/reproductor';
import estilos from './reproductor.module.css';

/** Texto de la lección: HTML saneado por la API con lista blanca de etiquetas (RN-CUR-09). */
export function LeccionTexto({ html, onFinal }: { html: string; onFinal: () => void }) {
  const fin = useRef<HTMLDivElement>(null);
  const finalRef = useRef(onFinal);
  useEffect(() => {
    finalRef.current = onFinal;
  });
  useEffect(() => {
    const marca = fin.current;
    if (!marca) return;
    // RN-PRO-02: se completa al llegar al final del texto.
    const observador = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) {
        observador.disconnect();
        finalRef.current();
      }
    });
    observador.observe(marca);
    return () => {
      observador.disconnect();
    };
  }, [html]);
  return (
    <article className={estilos.texto}>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <div ref={fin} className={estilos.finTexto} aria-hidden="true" />
    </article>
  );
}

/**
 * Enlace externo: abrirlo queda registrado en progreso_leccion y habilita «Marcar como completada»
 * (decisión #18). Se abre en otra pestaña para no perder el reproductor.
 */
export function LeccionEnlace({
  url,
  abierto,
  completada,
  guardando,
  puedeGuardar,
  onAbrir,
  onMarcar,
}: {
  url: string;
  abierto: boolean;
  completada: boolean;
  guardando: boolean;
  puedeGuardar: boolean;
  onAbrir: () => void;
  onMarcar: () => void;
}) {
  const id = useId();
  return (
    <div className={estilos.panel}>
      <p>Abre el enlace, revisa su contenido y vuelve para marcar la lección como completada.</p>
      <p>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="fs-boton fs-boton--primario"
          onClick={onAbrir}
        >
          Abrir enlace <span aria-hidden="true">↗</span>
          <span className={estilos.oculto}> (se abre en otra pestaña)</span>
        </a>
      </p>
      <p className={estilos.meta}>{url}</p>
      {completada || !puedeGuardar ? null : (
        <div>
          <Boton
            variante="primario"
            disabled={!abierto}
            cargando={guardando}
            aria-describedby={abierto ? undefined : `${id}-ayuda`}
            onClick={onMarcar}
          >
            <span aria-hidden="true">✓</span> Marcar como completada
          </Boton>
          {abierto ? null : (
            <p id={`${id}-ayuda`} className={estilos.meta}>
              Abre el enlace para habilitar el botón.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const PESO = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });

function peso(bytes: number): string {
  if (bytes < 1024 * 1024) return `${PESO.format(Math.max(1, bytes / 1024))} KB`;
  return `${PESO.format(bytes / (1024 * 1024))} MB`;
}

/** «Materiales de la lección»: imágenes, archivos y PDF de apoyo (leccion_material, RN-CUR-09). */
export function MaterialesLeccion({
  materiales,
  comunidadHref = null,
}: {
  materiales: Reproducir['materiales'];
  /** Enlace a la comunidad del curso (T-74 #419): «Preguntar en la comunidad». */
  comunidadHref?: string | null;
}) {
  const id = useId();
  return (
    <section className={estilos.panel} aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`}>Materiales de la lección</h2>
      {materiales.length === 0 ? (
        <p className={estilos.meta}>Esta lección no tiene materiales de apoyo.</p>
      ) : (
        <ul className={estilos.materiales}>
          {materiales.map((m) => (
            <li key={m.id}>
              <a href={m.url} target="_blank" rel="noopener noreferrer" download={m.nombre}>
                {m.nombre}
              </a>
              <span className={estilos.peso}>{peso(m.bytes)}</span>
            </li>
          ))}
        </ul>
      )}
      {comunidadHref !== null ? (
        <p className={estilos.preguntar}>
          <Link href={comunidadHref}>
            <span aria-hidden="true">💬 </span>Preguntar en la comunidad
          </Link>
        </p>
      ) : null}
    </section>
  );
}
