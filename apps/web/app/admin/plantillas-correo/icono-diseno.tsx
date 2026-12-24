import type { DisenoCorreo } from '@novit/reglas';
import { Icono, type NombreIcono } from '@novit/ui';
import estilos from './plantillas-correo.module.css';

type Color = 'azul' | 'verde' | 'ambar' | 'rojo' | 'noche';

/** Cada diseño de correo tiene su ícono y su color, para reconocerlo en la lista. */
const DISENOS: Readonly<Record<DisenoCorreo, readonly [NombreIcono, Color]>> = {
  codigo: ['candado', 'noche'],
  curso: ['cursos', 'azul'],
  avance: ['rendimiento', 'azul'],
  cuenta: ['perfil', 'azul'],
  ruta: ['rutas', 'azul'],
  logro: ['logros', 'verde'],
  fecha: ['calendario', 'ambar'],
  resumen: ['tablero', 'noche'],
  cifras: ['reportes', 'noche'],
  cifra: ['reportes', 'ambar'],
  alerta: ['alerta', 'rojo'],
  encuesta: ['encuestas', 'verde'],
  archivo: ['documento', 'azul'],
  datos: ['leads', 'verde'],
  simple: ['correo', 'azul'],
};

const COLOR: Readonly<Record<Color, string | undefined>> = {
  azul: estilos.azul,
  verde: estilos.verde,
  ambar: estilos.ambar,
  rojo: estilos.rojo,
  noche: estilos.noche,
};

export function IconoDiseno({
  diseno,
  grande = false,
}: {
  diseno: DisenoCorreo;
  grande?: boolean;
}) {
  const [icono, color] = DISENOS[diseno];
  return (
    <span className={`${estilos.icono} ${COLOR[color] ?? ''} ${grande ? estilos.iconoGrande : ''}`}>
      <Icono nombre={icono} tamano={grande ? 24 : 18} />
    </span>
  );
}
