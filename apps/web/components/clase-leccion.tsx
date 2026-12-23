/** Ícono y etiqueta de color de cada tipo de lección (T-125). El color nunca va solo. */
import { Icono } from '@novit/ui';
import { CLASES, type ClaseLeccion } from '../lib/clase-leccion';
import estilos from './clase-leccion.module.css';

export function FichaClase({ clase, hecha = false }: { clase: ClaseLeccion; hecha?: boolean }) {
  return (
    <span className={estilos.ficha} data-clase={clase} aria-hidden="true">
      <Icono nombre={CLASES[clase].icono} tamano={18} />
      {hecha ? <span className={estilos.hecha}>✓</span> : null}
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
