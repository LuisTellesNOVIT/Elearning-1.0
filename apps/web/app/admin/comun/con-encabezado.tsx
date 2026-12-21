import type { ReactNode } from 'react';
import estilos from './con-encabezado.module.css';

/**
 * Pantalla del admin abierta desde la consola con el encabezado del cliente arriba (T-95 #473): la
 * cabecera de detalle compartida (razón social, estado y secciones) y, debajo, la pantalla. Sin
 * encabezado devuelve la pantalla tal cual.
 */
export function ConEncabezado({
  encabezado,
  children,
}: {
  encabezado: ReactNode;
  children: ReactNode;
}) {
  if (encabezado === null || encabezado === undefined) return <>{children}</>;
  return (
    <div className={estilos.pila}>
      {encabezado}
      {children}
    </div>
  );
}
