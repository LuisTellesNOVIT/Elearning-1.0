/** Ícono y etiqueta de color de cada tipo de lección (T-125). El color nunca va solo. */
import { Icono } from '@novit/ui';
import { CLASES, type ClaseLeccion } from '../lib/clase-leccion';
import { useMarca } from './marca';
import estilos from './clase-leccion.module.css';

export function FichaClase({ clase, hecha = false }: { clase: ClaseLeccion; hecha?: boolean }) {
  const deSalud = useMarca().tipo === 'iafas';
  return (
    <span className={estilos.ficha} data-clase={clase} aria-hidden="true">
      <Icono nombre={deSalud && clase === 'caso' ? 'perfil' : CLASES[clase].icono} tamano={18} />
      {hecha ? <span className={estilos.hecha}>✓</span> : null}
    </span>
  );
}

/** Número de secuencia del paso (T-127): guía el orden, no lo obliga. */
export function NumeroPaso({ numero, hecho = false }: { numero: number; hecho?: boolean }) {
  return (
    <span className={estilos.paso} data-hecho={hecho || undefined}>
      <span className="fs-solo-lector">Paso </span>
      {numero}
    </span>
  );
}

export function EtiquetaClase({ clase }: { clase: ClaseLeccion }) {
  return (
    <span className={estilos.etiqueta} data-clase={clase}>
      {CLASES[clase].etiqueta}
    </span>
  );
}
