/** Íconos de trazo del prototipo «NOVIT Learning». Son decorativos: siempre van con texto. */
const trazos = {
  inicio: 'M3 10.5 12 3l9 7.5V21H3z M9 21v-7h6v7',
  cursos:
    'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14z M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-2.5',
  catalogo: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  comunidades:
    'M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M23 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  certificados: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z M8.2 13.9 7 22l5-3 5 3-1.2-8.1',
  logros:
    'M6 9H4.5a2.5 2.5 0 0 1 0-5H6 M18 9h1.5a2.5 2.5 0 0 0 0-5H18 M4 22h16 M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22 M14 14.66V17c0 .55.47.98.97 1.21 1.18.54 2.03 2.03 2.03 3.79 M18 2H6v7a6 6 0 0 0 12 0V2z',
  rutas: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M18 14v7 M14 17.5h7',
  rendimiento: 'M3 3v18h18 M7 15v3 M12 10v8 M17 6v12',
  perfil: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  tablero: 'M3 3h8v10H3z M13 3h8v6h-8z M13 13h8v8h-8z M3 17h8v4H3z',
  activacion: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M20 14v3 M14 20h7',
  leads:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M19 8v6 M22 11h-6',
  scorm: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
  banco:
    'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3 M12 17h.01 M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  calificaciones: 'M3 3v18h18 M7 14l3-3 4 4 5-6',
  rutasAdmin:
    'M4 6h6 M4 6a2 2 0 1 0 0-.01 M14 6h6 M14 18h6 M14 18a2 2 0 1 0 0 .01 M6 6v10a2 2 0 0 0 2 2h4',
  automatizaciones: 'M13 2 3 14h7l-1 8 11-14h-7l1-8z',
  reportes: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h5',
  encuestas: 'M9 11l3 3L22 4 M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  integracionesAdmin:
    'M16 3h5v5 M21 3l-7 7 M8 21H3v-5 M3 21l7-7 M3 8V3h5 M3 3l7 7 M16 21h5v-5 M21 21l-7-7',
  personalizacion:
    'M12 22a10 10 0 1 1 10-10c0 2-1.5 3-3 3h-2a2 2 0 0 0-2 2c0 1 .5 1.5.5 2.5S14 22 12 22z M7.5 11.5h.01 M10.5 7.5h.01 M14.5 7.5h.01',
  clientes:
    'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18 M2 22h20 M9 6h1 M14 6h1 M9 10h1 M14 10h1 M9 14h1 M14 14h1',
  integraciones:
    'M12 2v4 M12 18v4 M4.9 4.9l2.8 2.8 M16.3 16.3l2.8 2.8 M2 12h4 M18 12h4 M4.9 19.1l2.8-2.8 M16.3 7.7l2.8-2.8',
  menu: 'M3 6h18 M3 12h18 M3 18h18',
  // Menú de la cuenta en la cabecera (T-89 #465, P-185 #464).
  abajo: 'M6 9l6 6 6-6',
  salir: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  cerrar: 'M18 6 6 18 M6 6l12 12',
  // Campana de notificaciones de la cabecera (prototipo NOVIT Learning, T-24 #193).
  campana: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9 M13.7 21a2 2 0 0 1-3.4 0',
} as const;

export type NombreIcono = keyof typeof trazos;

export const nombresIconos = Object.keys(trazos) as NombreIcono[];

export function Icono({ nombre, tamano = 18 }: { nombre: NombreIcono; tamano?: number }) {
  return (
    <svg
      className="fs-icono"
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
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
