/**
 * Un solo juego de íconos de línea (T-92 #470, renovación visual aprobada por NOVIT el 20/12/2026):
 * trazo de 1.8, puntas y uniones redondeadas, sobre una grilla de 24 × 24, como en la muestra
 * `docs/diseno/muestra-renovacion.html`. Son decorativos: siempre van con texto (o con un nombre
 * accesible en el control que los contiene). No se usan bibliotecas de íconos (P-173).
 */

/** Círculo como trazo de `path`. */
function circulo(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

/** Rectángulo con esquinas redondeadas como trazo de `path`. */
function rect(x: number, y: number, ancho: number, alto: number, radio = 0): string {
  const r = radio;
  if (r === 0) return `M${x} ${y}h${ancho}v${alto}h${-ancho}z`;
  return (
    `M${x + r} ${y}h${ancho - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${alto - 2 * r}` +
    `a${r} ${r} 0 0 1 ${-r} ${r}h${-(ancho - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}` +
    `v${-(alto - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`
  );
}

const trazos = {
  // ── Navegación de los portales ──────────────────────────────────────────
  inicio: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  cursos: 'M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z M4 20a2 2 0 0 0 2 2h13v-4 M9 7h6',
  catalogo: [
    rect(3, 3, 7, 7, 2),
    rect(14, 3, 7, 7, 2),
    rect(3, 14, 7, 7, 2),
    rect(14, 14, 7, 7, 2),
  ].join(' '),
  comunidades: `${circulo(9, 8, 4)} M2 21a7 7 0 0 1 14 0 M16 4a4 4 0 0 1 0 8 M22 21a7 7 0 0 0-4-6.3`,
  certificados: `${circulo(12, 9, 6)} M8.5 14 7 21l5-3 5 3-1.5-7`,
  logros:
    'M6 9H4.5a2.5 2.5 0 0 1 0-5H6 M18 9h1.5a2.5 2.5 0 0 0 0-5H18 M4 22h16 M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22 M14 14.66V17c0 .55.47.98.97 1.21 1.18.54 2.03 2.03 2.03 3.79 M18 2H6v7a6 6 0 0 0 12 0V2z',
  rutas: `${circulo(6, 19, 2)} ${circulo(18, 5, 2)} M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8`,
  rendimiento: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  perfil: `${circulo(12, 8, 4)} M4 21a8 8 0 0 1 16 0`,
  tablero: [
    rect(3, 3, 8, 10, 2),
    rect(13, 3, 8, 6, 2),
    rect(13, 11, 8, 10, 2),
    rect(3, 15, 8, 6, 2),
  ].join(' '),
  activacion: `${rect(3, 3, 7, 7, 1)} ${rect(14, 3, 7, 7, 1)} ${rect(3, 14, 7, 7, 1)} M14 14h3v3h-3z M20 14v.01 M14 20h.01 M17 20h4v-3`,
  leads: `${circulo(9, 8, 4)} M2 21a7 7 0 0 1 14 0 M19 8v6 M22 11h-6`,
  scorm: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
  banco: `${circulo(12, 12, 10)} M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3 M12 17h.01`,
  calificaciones: 'M5 12.5 10 17 19 7',
  rutasAdmin: `${circulo(6, 19, 2)} ${circulo(18, 5, 2)} M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8`,
  automatizaciones: 'M13 2 4 14h7l-1 8 9-12h-7z',
  reportes: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
  /** «Repasos» (T-160 #601): volver a ver lo aprendido. */
  repasos: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2',
  /** «Prácticas» (T-170 #621): lista de pasos con su visto. */
  practicas: 'M3 6l1.5 1.5L7 5 M3 12l1.5 1.5L7 11 M3 18l1.5 1.5L7 17 M11 6h10 M11 12h10 M11 18h10',
  encuestas: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  integracionesAdmin: 'M9 2v6 M15 2v6 M6 8h12v4a6 6 0 0 1-12 0z M12 18v4',
  personalizacion:
    'M18 3 9 12l3 3 9-9a2.1 2.1 0 0 0-3-3z M9 12c-3 0-5 2-5 5 0 2-1 3-2 4 4 0 8-1 9-5',
  clientes:
    'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18 M2 22h20 M9 6h1 M14 6h1 M9 10h1 M14 10h1 M9 14h1 M14 14h1',
  integraciones: 'M9 2v6 M15 2v6 M6 8h12v4a6 6 0 0 1-12 0z M12 18v4',
  libro: 'M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2z M22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  /** «Más» del menú inferior del trabajador (T-92 #470). */
  mas: `${circulo(5, 12, 1)} ${circulo(12, 12, 1)} ${circulo(19, 12, 1)}`,
  // ── Cabecera y cuenta (T-89 #465, P-185 #464) ────────────────────────────
  abajo: 'M6 9l6 6 6-6',
  arriba: 'M6 15l6-6 6 6',
  salir: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  cerrar: 'M18 6 6 18 M6 6l12 12',
  campana: 'M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8 M10 20a2 2 0 0 0 4 0',
  lupa: `${circulo(11, 11, 7)} M20 20l-3.5-3.5`,
  // ── Acciones y estados ──────────────────────────────────────────────────
  toque: 'M5 3l14 7-6 2.2L10.8 18z M13.5 13.5 19 19',
  flecha: 'M5 12h14 M13 6l6 6-6 6',
  atras: 'M19 12H5 M11 6l-6 6 6 6',
  derecha: 'M9 6l6 6-6 6',
  izquierda: 'M15 6l-6 6 6 6',
  check: 'M5 12.5 10 17 19 7',
  play: 'M7 4v16l13-8z',
  bajar: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  reloj: `${circulo(12, 12, 9)} M12 7v5l3 2`,
  calendario: `${rect(3, 4, 18, 17, 3)} M3 10h18 M8 2v4 M16 2v4`,
  alerta: 'M12 3 2 20h20z M12 10v4 M12 17h.01',
  info: `${circulo(12, 12, 9)} M12 11v5 M12 8h.01`,
  exito: `${circulo(12, 12, 9)} M8 12.5l2.5 2.5L16 9.5`,
  error: `${circulo(12, 12, 9)} M15 9l-6 6 M9 9l6 6`,
  ojo: `M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z ${circulo(12, 12, 3)}`,
  escudo: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z M9 12l2 2 4-4',
  correo: `${rect(3, 5, 18, 14, 2)} M3 7l9 6 9-6`,
  camara: `M4 8h4l2-3h4l2 3h4v11H4z ${circulo(12, 13, 3)}`,
  candado: `${rect(5, 11, 14, 9, 2)} M8 11V8a4 4 0 0 1 8 0v3`,
  celular: `${rect(6, 2, 12, 20, 3)} M11 18h2`,
  computadora: `${rect(3, 4, 18, 12, 2)} M12 16v4 M8 20h8`,
  fuego: 'M12 22a7 7 0 0 0 7-7c0-5-5-7-5-12-3 2-6 6-6 10a3 3 0 0 1-2-2 7 7 0 0 0 6 11z',
  documento: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h5',
  /** Caso práctico (T-125). */
  casco: 'M3 17h18v3H3z M5 17v-2a7 7 0 0 1 14 0v2 M9.5 8.5V5h5v3.5 M9.5 5v7 M14.5 5v7',
  /** Evaluación final (T-125): hoja con preguntas. */
  evaluacion: `${rect(5, 4, 14, 18, 2)} M9 2h6v4H9z M9 11h.01 M12 11h4 M9 15h.01 M12 15h4 M9 19h.01 M12 19h3`,
  editar: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  eliminar: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v6 M14 11v6',
  agregar: 'M12 5v14 M5 12h14',
  filtro: 'M3 5h18l-7 8v6l-4 2v-8z',
  // ── Comunidades (T-107 #511) ─────────────────────────────────────────────
  megafono:
    'M3 10v4a1 1 0 0 0 1 1h3l9 5V4L7 9H4a1 1 0 0 0-1 1z M19.5 9a4 4 0 0 1 0 6 M8 15v5h3v-3.5',
  pulgar:
    'M7 11v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z M7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 8A2 2 0 0 1 17.8 21H7',
  vacio: `${rect(3, 5, 18, 14, 3)} M3 13h5l2 3h4l2-3h5`,
} as const satisfies Record<string, string>;

export type NombreIcono = keyof typeof trazos;

export const nombresIconos = Object.keys(trazos) as NombreIcono[];

/** Íconos que se dibujan rellenos (el resto es de línea). */
const rellenos: ReadonlySet<NombreIcono> = new Set<NombreIcono>(['play']);

export function Icono({ nombre, tamano = 18 }: { nombre: NombreIcono; tamano?: number }) {
  const relleno = rellenos.has(nombre);
  return (
    <svg
      className="fs-icono"
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill={relleno ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={trazos[nombre]} />
    </svg>
  );
}
