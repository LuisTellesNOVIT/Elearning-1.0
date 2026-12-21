'use client';
/**
 * Ventana modal (T-92 #470) sobre el `<dialog>` nativo: `showModal()` deja el resto de la página
 * inerte, atrapa el foco y cierra con Escape. Al cerrarse, el foco vuelve a lo que la abrió.
 *
 * Variantes: `normal`, `peligro` (confirmación de una acción que no se deshace: el botón principal
 * lo pone la pantalla con `variante="peligro"`) y `completa` (a pantalla completa en el celular, como
 * el visor de certificados).
 */
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Icono } from '../iconos.js';
import { clases } from './basicos.js';

export interface VentanaProps {
  abierta: boolean;
  titulo: string;
  /** Se llama al cerrar con Escape, con «Cerrar» o con el botón de la pantalla. */
  alCerrar: () => void;
  variante?: 'normal' | 'peligro' | 'completa';
  /** Texto bajo el título. */
  descripcion?: ReactNode;
  /** Botones al pie; en 360 px se apilan a lo ancho. */
  acciones?: ReactNode;
  /** Texto accesible del botón de cerrar. */
  etiquetaCerrar?: string;
  children?: ReactNode;
  className?: string;
}

export function Ventana({
  abierta,
  titulo,
  alCerrar,
  variante = 'normal',
  descripcion,
  acciones,
  etiquetaCerrar = 'Cerrar',
  children,
  className,
}: VentanaProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (abierta && !dialogo.open) {
      // jsdom no implementa showModal: se usa el atributo `open` (solo pruebas unitarias).
      if (typeof dialogo.showModal === 'function') dialogo.showModal();
      else dialogo.setAttribute('open', '');
    } else if (!abierta && dialogo.open) {
      if (typeof dialogo.close === 'function') dialogo.close();
      else dialogo.removeAttribute('open');
    }
  }, [abierta]);

  return (
    <dialog
      ref={ref}
      className={clases('fs-ventana', `fs-ventana--${variante}`, className)}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={descripcion ? `${id}-descripcion` : undefined}
      onCancel={(evento) => {
        // Escape: la pantalla decide (cierra con su estado).
        evento.preventDefault();
        alCerrar();
      }}
    >
      <div className="fs-ventana__cabecera">
        <h2 id={`${id}-titulo`} className="fs-ventana__titulo">
          {variante === 'peligro' ? (
            <span className="fs-ventana__icono-peligro">
              <Icono nombre="alerta" tamano={20} />
            </span>
          ) : null}
          {titulo}
        </h2>
        <button
          type="button"
          className="fs-ventana__cerrar"
          aria-label={etiquetaCerrar}
          onClick={alCerrar}
        >
          <Icono nombre="cerrar" tamano={20} />
        </button>
      </div>
      {descripcion ? (
        <div id={`${id}-descripcion`} className="fs-ventana__descripcion">
          {descripcion}
        </div>
      ) : null}
      {children ? <div className="fs-ventana__cuerpo">{children}</div> : null}
      {acciones ? <div className="fs-ventana__acciones">{acciones}</div> : null}
    </dialog>
  );
}
