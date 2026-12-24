import estilos from './plantillas-correo.module.css';

/** Interruptor accesible (`role="switch"`), con 44 px de alto para el dedo. */
export function Interruptor({
  encendido,
  etiqueta,
  alCambiar,
  ocupado = false,
  bloqueado = false,
  descritoPor,
  tono = 'exito',
}: {
  encendido: boolean;
  etiqueta: string;
  alCambiar: () => void;
  ocupado?: boolean;
  /** No se puede cambiar, pero sigue en el orden de tabulación para poder leer por qué. */
  bloqueado?: boolean;
  descritoPor?: string;
  tono?: 'exito' | 'aviso';
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={encendido}
      aria-label={etiqueta}
      aria-busy={ocupado || undefined}
      aria-disabled={bloqueado || ocupado || undefined}
      aria-describedby={descritoPor}
      className={`${estilos.interruptor} ${tono === 'aviso' ? estilos.interruptorAviso : ''}`}
      onClick={() => {
        if (!ocupado) alCambiar();
      }}
    >
      <span aria-hidden="true" />
    </button>
  );
}
