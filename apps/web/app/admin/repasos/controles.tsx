/** Fila con su ayuda y grupo de botones de la configuración de Repasos y Prácticas (T-160 #601, T-170 #621). */
import type { ReactNode } from 'react';
import estilos from './repasos.module.css';

export function Fila({
  titulo,
  ayuda,
  debajo = false,
  children,
}: {
  titulo: string;
  ayuda: string;
  /** El control ocupa su propia línea. */
  debajo?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={estilos.fila} data-debajo={debajo || undefined}>
      <div>
        <strong>{titulo}</strong>
        <small>{ayuda}</small>
      </div>
      {children}
    </div>
  );
}

export function Botones<T extends string | number>({
  etiqueta,
  opciones,
  valor,
  alElegir,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T;
  alElegir: (v: T) => void;
}) {
  return (
    <div className={estilos.grupo} role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === valor}
          onClick={() => {
            alElegir(o.valor);
          }}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}
