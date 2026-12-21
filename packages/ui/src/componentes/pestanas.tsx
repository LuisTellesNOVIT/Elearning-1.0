'use client';
/**
 * Pestañas con el patrón de WAI-ARIA: flechas izquierda y derecha, Inicio y Fin mueven la
 * selección; solo la pestaña activa entra en el orden de tabulación (T-09, #56).
 */
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

export interface Pestana {
  id: string;
  etiqueta: string;
  contenido: ReactNode;
}

export interface PestanasProps {
  pestanas: readonly Pestana[];
  /** Nombre accesible del grupo, p. ej. «Estado de los cursos». */
  etiqueta: string;
  seleccionInicial?: string;
  onCambio?: (id: string) => void;
  /**
   * `linea`: subrayado (por defecto). `pildora`: filtros en píldora con contador («Todos · 5»),
   * desplazables en 360 px (T-92 #470).
   */
  variante?: 'linea' | 'pildora';
}

export function Pestanas({
  pestanas,
  etiqueta,
  seleccionInicial,
  onCambio,
  variante = 'linea',
}: PestanasProps) {
  const base = useId();
  const [activa, setActiva] = useState(seleccionInicial ?? pestanas[0]?.id ?? '');
  const botones = useRef(new Map<string, HTMLButtonElement>());

  function seleccionar(id: string) {
    setActiva(id);
    botones.current.get(id)?.focus();
    onCambio?.(id);
  }

  function alPresionarTecla(evento: KeyboardEvent<HTMLButtonElement>, indice: number) {
    const total = pestanas.length;
    const destino: Record<string, number> = {
      ArrowRight: (indice + 1) % total,
      ArrowLeft: (indice - 1 + total) % total,
      Home: 0,
      End: total - 1,
    };
    const nuevo = destino[evento.key];
    const pestana = nuevo === undefined ? undefined : pestanas[nuevo];
    if (pestana) {
      evento.preventDefault();
      seleccionar(pestana.id);
    }
  }

  return (
    <div className={variante === 'pildora' ? 'fs-pestanas fs-pestanas--pildora' : 'fs-pestanas'}>
      <div role="tablist" aria-label={etiqueta} className="fs-pestanas__lista">
        {pestanas.map((pestana, indice) => {
          const seleccionada = pestana.id === activa;
          return (
            <button
              key={pestana.id}
              ref={(nodo) => {
                if (nodo) botones.current.set(pestana.id, nodo);
                else botones.current.delete(pestana.id);
              }}
              type="button"
              role="tab"
              id={`${base}-pestana-${pestana.id}`}
              aria-selected={seleccionada}
              aria-controls={`${base}-panel-${pestana.id}`}
              tabIndex={seleccionada ? 0 : -1}
              className="fs-pestanas__pestana"
              onClick={() => {
                seleccionar(pestana.id);
              }}
              onKeyDown={(evento) => {
                alPresionarTecla(evento, indice);
              }}
            >
              {pestana.etiqueta}
            </button>
          );
        })}
      </div>
      {pestanas.map((pestana) => (
        <div
          key={pestana.id}
          role="tabpanel"
          id={`${base}-panel-${pestana.id}`}
          aria-labelledby={`${base}-pestana-${pestana.id}`}
          hidden={pestana.id !== activa}
          tabIndex={0}
          className="fs-pestanas__panel"
        >
          {pestana.contenido}
        </div>
      ))}
    </div>
  );
}
