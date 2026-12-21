import type { ReactNode } from 'react';
import estilos from './cabecera-pantalla.module.css';

/**
 * Cabecera de las pantallas del admin de empresa renovadas (T-94 #472): la descripción en gris a la
 * izquierda y las acciones a la derecha (primaria y secundarias). El título h1 ya lo pone el marco
 * en la barra superior, así que aquí no se repite. En 360 px las acciones bajan bajo la descripción
 * y ocupan el ancho completo. Usa las clases de la plantilla de página de @novit/ui (T-92).
 */
export function CabeceraPantalla({
  descripcion,
  acciones,
  className,
}: {
  descripcion?: ReactNode;
  acciones?: ReactNode;
  className?: string;
}) {
  return (
    <div className={['fs-pagina__cabecera', estilos.cabecera, className].filter(Boolean).join(' ')}>
      {descripcion ? (
        <div className={`fs-pagina__descripcion ${estilos.descripcion}`}>{descripcion}</div>
      ) : (
        <span />
      )}
      {acciones ? (
        <div className={`fs-pagina__acciones ${estilos.acciones}`}>{acciones}</div>
      ) : null}
    </div>
  );
}
