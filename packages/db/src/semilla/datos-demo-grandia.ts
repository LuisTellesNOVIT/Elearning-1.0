// Datos de la demostración de Grandia (T-180 #636): una EPS que comparte los cursos de FeSeguros. Las
// personas, las empresas y los RUC son ficticios: DNI sin asignar en las demás semillas (613…), RUC que
// solo cumplen el módulo 11 (RN-ORG-01) y correos en `.test`, un dominio que no existe.
import type { EmpresaRubro, PuestoNivel } from '../generado/client.js';
import { APELLIDOS, DE_EL, DE_ELLA } from './datos-demo-marcas.js';
import type { Situacion } from './semilla-demo-marcas.js';
import type { CatalogoComunidades } from './semilla-demo-comunidades.js';
import type { TextosEncuestaDemo } from './semilla-demo-encuestas.js';

export const GRANDIA_DEMO = {
  clave: 'grandia',
  tipo: 'seguros',
  razon_social: 'Grandia EPS',
  // Ficticio: no es el de la empresa real.
  ruc: '20999999400',
  nombre_portal: 'Escuela de Prevención',
  dominio: 'escuela-grandia.test',
  logo_url: '/marca/grandia-logo.png',
  logo_blanco_url: '/marca/grandia-logo-blanco.png',
  color_primario: '#002D72',
} as const;

const DOMINIO = GRANDIA_DEMO.dominio;

export interface TrabajadorGrandia {
  dni: string;
  nombres: string;
  paterno: string;
  materno: string;
  /** Posición en `puestos` y en `sedes` de su empresa. */
  puesto: number;
  sede: number;
}

export interface EmpresaGrandia {
  razon_social: string;
  ruc: string;
  rubro: EmpresaRubro;
  sedes: readonly string[];
  puestos: readonly {
    nombre: string;
    nivel: PuestoNivel;
    area: string;
    alto_riesgo: boolean;
    /** Rutas que lleva; se copian de la empresa de demostración de FeSeguros. */
    rutas: readonly string[];
  }[];
  poliza: { numero: string; codigo: string };
  /** De cada 100 inscripciones: aprobadas, en curso y desaprobadas; el resto, sin empezar. */
  avance: { aprobado: number; en_curso: number; desaprobado: number };
  /** De cada 100 trabajadores de la planilla, los que ya activaron su cuenta. */
  activados: number;
  comunidades: readonly string[];
  trabajadores: readonly TrabajadorGrandia[];
}

const en = (lista: readonly string[], n: number): string => lista[n % lista.length] ?? '';

/** Nombres combinados en serie, siempre iguales. `puestoDe` reparte jefaturas y gerencias. */
function trabajadores(
  desde: number,
  cuantos: number,
  puestoDe: (i: number) => number,
  sedeDe: (i: number) => number,
): TrabajadorGrandia[] {
  return Array.from({ length: cuantos }, (_, i) => {
    const k = desde + i;
    return {
      dni: String(61_300_000 + k),
      nombres: en(i % 4 === 3 ? DE_ELLA : DE_EL, k * 7 + Math.floor(i / 20)),
      paterno: en(APELLIDOS, k * 5 + 3),
      materno: en(APELLIDOS, k * 11 + Math.floor(i / 37) + 8),
      puesto: puestoDe(i),
      sede: sedeDe(i),
    };
  });
}

/** El trabajador que se muestra en vivo. */
export const TRABAJADOR_DEMO: TrabajadorGrandia = {
  dni: '61300001',
  nombres: 'Marco Antonio',
  paterno: 'Huanca',
  materno: 'Torres',
  puesto: 0,
  sede: 0,
};

export const EMPRESAS_GRANDIA: readonly EmpresaGrandia[] = [
  {
    razon_social: 'Constructora Horizonte Norte Demo S.A.C.',
    ruc: '20999999418',
    rubro: 'construccion',
    sedes: ['Obra Lima Norte', 'Obra Trujillo', 'Oficina central'],
    puestos: [
      {
        nombre: 'Operario de construcción',
        nivel: 'operativo',
        area: 'Construcción',
        alto_riesgo: true,
        rutas: ['Seguridad en construcción', 'Respuesta ante emergencias'],
      },
      {
        nombre: 'Operador de equipos',
        nivel: 'operativo',
        area: 'Equipos y maquinaria',
        alto_riesgo: true,
        rutas: ['Tareas de alto riesgo', 'Respuesta ante emergencias'],
      },
      {
        nombre: 'Jefe de obra',
        nivel: 'jefatura',
        area: 'Dirección de obra',
        alto_riesgo: false,
        rutas: ['Ruta del jefe · Liderazgo en prevención'],
      },
      {
        nombre: 'Gerente de proyecto',
        nivel: 'gerencia',
        area: 'Dirección de obra',
        alto_riesgo: false,
        rutas: ['Ruta del gerente · Gestión de la SST en la empresa'],
      },
    ],
    poliza: { numero: 'SCTR-DEMO-009418', codigo: 'HORIZONTE' },
    avance: { aprobado: 62, en_curso: 18, desaprobado: 4 },
    activados: 86,
    comunidades: ['Seguridad en obra', 'Brigada de emergencias'],
    trabajadores: [
      TRABAJADOR_DEMO,
      ...trabajadores(
        101,
        63,
        (i) => (i % 16 === 7 ? 2 : i === 40 || i === 55 ? 3 : i % 4 === 1 ? 1 : 0),
        (i) => (i === 40 || i === 55 ? 2 : i % 5 < 3 ? 0 : 1),
      ),
    ],
  },
  {
    razon_social: 'Agroexportadora Valle Claro Demo S.A.C.',
    ruc: '20999999426',
    rubro: 'industria',
    sedes: ['Planta Ica', 'Fundo Chincha'],
    puestos: [
      {
        nombre: 'Operario de planta',
        nivel: 'operativo',
        area: 'Producción',
        alto_riesgo: false,
        rutas: ['Trabajo seguro todos los días', 'Salud ocupacional'],
      },
      {
        nombre: 'Técnico de mantenimiento',
        nivel: 'operativo',
        area: 'Mantenimiento',
        alto_riesgo: true,
        rutas: ['Seguridad en construcción', 'Salud ocupacional'],
      },
      {
        nombre: 'Jefe de planta',
        nivel: 'jefatura',
        area: 'Producción',
        alto_riesgo: false,
        rutas: ['Ruta del jefe · Liderazgo en prevención'],
      },
    ],
    poliza: { numero: 'SCTR-DEMO-009426', codigo: 'VALLECLARO' },
    avance: { aprobado: 48, en_curso: 24, desaprobado: 6 },
    activados: 68,
    comunidades: ['Planta segura'],
    trabajadores: trabajadores(
      201,
      40,
      (i) => (i % 13 === 5 ? 2 : i % 5 === 2 ? 1 : 0),
      (i) => (i % 3 === 0 ? 1 : 0),
    ),
  },
];

/** Cómo va quien se muestra en vivo; lo que no está aquí sale sin empezar. */
export const AVANCE_TRABAJADOR_DEMO: Readonly<Record<string, Situacion>> = {
  SST: 'aprobado',
  EPP: 'aprobado',
  RCP: 'aprobado',
  ALT: 'en_curso',
};

export interface CuentaGestionGrandia {
  dni: string;
  nombres: string;
  paterno: string;
  materno: string;
  email: string;
  rol: 'admin_aseguradora' | 'admin_empresa' | 'supervisor';
  /** Posición en `EMPRESAS_GRANDIA`; nulo en quien administra la marca. */
  empresa: number | null;
  /** Solo un supervisor: posición de su sede. */
  sede?: number;
}

const cuenta = (
  dni: number,
  nombre: readonly [nombres: string, paterno: string, materno: string],
  usuario: string,
  rol: CuentaGestionGrandia['rol'],
  empresa: number | null,
  sede?: number,
): CuentaGestionGrandia => ({
  dni: String(61_300_000 + dni),
  nombres: nombre[0],
  paterno: nombre[1],
  materno: nombre[2],
  email: `${usuario}@${DOMINIO}`,
  rol,
  empresa,
  ...(sede === undefined ? {} : { sede }),
});

export const GESTION_GRANDIA: readonly CuentaGestionGrandia[] = [
  cuenta(91, ['Verónica', 'Saldarriaga', 'Ponce'], 'administracion', 'admin_aseguradora', null),
  cuenta(92, ['Ernesto', 'Vilca', 'Ramírez'], 'empresa.horizonte', 'admin_empresa', 0),
  cuenta(93, ['Paulina', 'Cabrera', 'Neyra'], 'empresa.valleclaro', 'admin_empresa', 1),
  cuenta(94, ['Rodolfo', 'Alarcón', 'Tineo'], 'supervisor.lima', 'supervisor', 0, 0),
  cuenta(95, ['Isabel', 'Machuca', 'Lazo'], 'supervisor.trujillo', 'supervisor', 0, 1),
  cuenta(96, ['Germán', 'Ochoa', 'Pacheco'], 'supervisor.ica', 'supervisor', 1, 0),
];

/** `marco.huanca.61300001@…`: el DNI evita que dos personas choquen. */
export const correoTrabajador = (t: TrabajadorGrandia): string => {
  const limpio = (x: string) =>
    (x.split(' ')[0] ?? '')
      .normalize('NFD')
      .replace(/[^a-z]/gi, '')
      .toLowerCase();
  return `${limpio(t.nombres)}.${limpio(t.paterno)}.${t.dni}@${DOMINIO}`;
};

export const COMUNIDADES_GRANDIA: CatalogoComunidades = {
  'Seguridad en obra': {
    descripcion: 'Lo que vemos en la obra y cómo lo resolvemos sin que nadie se lastime.',
    publicaciones: [
      {
        autor: null,
        tipo: 'anuncio',
        texto:
          'Bienvenidos. Compartan aquí buenas prácticas y dudas de seguridad. Un peligro inmediato se avisa primero al supervisor, no por este medio.',
        dias: 24,
        participan: 9,
      },
      {
        autor: 3,
        tipo: 'pregunta',
        texto: '¿Cada cuánto revisan el arnés antes de subir?',
        dias: 11,
        resuelta: true,
        comentarios: [
          [
            6,
            'Siempre, antes de cada uso: costuras, hebillas y anillos. Si algo falla, se cambia.',
          ],
          [9, 'Y se anota en la lista de verificación del turno.'],
        ],
        participan: 7,
      },
      {
        autor: 12,
        tipo: 'practica',
        texto:
          'Pusimos una caja marcada para los cables sueltos al terminar el turno. Ya no hay tropiezos en el pasadizo.',
        dias: 6,
        participan: 11,
      },
      {
        autor: null,
        tipo: 'encuesta',
        texto: '¿A qué hora les acomoda más la charla de cinco minutos?',
        opciones: ['Al empezar el turno', 'Antes del almuerzo', 'Al volver del almuerzo'],
        dias: 3,
        participan: 12,
      },
    ],
  },
  'Brigada de emergencias': {
    descripcion: 'Simulacros, botiquines y extintores: quién hace qué.',
    publicaciones: [
      {
        autor: null,
        tipo: 'evento',
        texto: 'Simulacro de evacuación. Repasen antes el curso de evacuación y señalización.',
        dias: 5,
        evento: { en_dias: 12, lugar: 'Obra Lima Norte, patio principal' },
        participan: 10,
      },
      {
        autor: 5,
        tipo: 'practica',
        texto: 'Revisamos los extintores del segundo piso: todos con carga y a la vista.',
        dias: 9,
        participan: 6,
      },
    ],
  },
  'Planta segura': {
    descripcion: 'Orden, posturas y herramientas en la planta y en el fundo.',
    publicaciones: [
      {
        autor: null,
        tipo: 'anuncio',
        texto: 'Bienvenidos. Cuenten aquí lo que ayuda a trabajar más seguro en la planta.',
        dias: 20,
        participan: 6,
      },
      {
        autor: 2,
        tipo: 'practica',
        texto: 'Rotamos de puesto cada dos horas en la faja y se siente menos cansancio.',
        dias: 7,
        comentarios: [[4, 'En el fundo hacemos lo mismo con la carga de jabas.']],
        participan: 8,
      },
    ],
  },
};

export const ENCUESTA_GRANDIA: TextosEncuestaDemo = {
  nombre: 'Encuesta de los cursos de prevención',
  cuarta: ['Trabajo diario', '¿Podrás aplicar lo aprendido en tu puesto?'],
  comentarios: [
    'Se entiende fácil y lo pude hacer desde el celular.',
    'Los casos se parecen a lo que pasa en la obra.',
    'Los videos son cortos, eso ayuda bastante.',
    'Me gustaría más ejercicios como el de encontrar los peligros.',
    'Las preguntas del final me hicieron repasar.',
    'Un par de videos podrían ir más despacio.',
  ],
};

export const RESENAS_GRANDIA: readonly string[] = [
  'Claro y corto. Lo terminé en el descanso.',
  'Los ejemplos son de obra, por eso se entiende.',
  'Buen curso. El resumen para imprimir lo pegamos en el almacén.',
  'Las preguntas del final ayudan a repasar.',
  'Se lo recomendé a mi cuadrilla.',
];

/** Solicitudes recibidas en la landing. `asesor`: la atiende quien administra la marca. */
export const LEADS_GRANDIA = [
  {
    empresa_nombre: 'Metalmecánica Punto Azul Demo S.A.C.',
    contacto_nombre: 'Gino Ferreyra',
    cargo: 'Jefe de SST',
    usuario: 'gino.ferreyra',
    rango_trabajadores: 'r51_200',
    mensaje: 'Le interesa: Escuela de Prevención, SCTR Salud.',
    estado: 'nuevo',
    dias: 1,
  },
  {
    empresa_nombre: 'Logística Camino Real Demo S.A.C.',
    contacto_nombre: 'Yolanda Becerra',
    cargo: 'Gerente de operaciones',
    usuario: 'yolanda.becerra',
    rango_trabajadores: 'r11_50',
    mensaje: 'Le interesa: SCTR Salud, Planes de salud.',
    estado: 'nuevo',
    dias: 3,
  },
  {
    empresa_nombre: 'Minera Cerro Pardo Demo S.A.C.',
    contacto_nombre: 'Raúl Mendívil',
    cargo: 'Superintendente de seguridad',
    usuario: 'raul.mendivil',
    rango_trabajadores: 'r201_500',
    mensaje: 'Queremos capacitar a contratistas antes de ingresar a la unidad.',
    estado: 'en_seguimiento',
    nota: 'Pidió ver el reporte de avance por sede. Reunión el jueves.',
    dias: 8,
  },
  {
    empresa_nombre: 'Servicios Nube Baja Demo S.A.C.',
    contacto_nombre: 'Fátima Olivares',
    cargo: 'Administradora',
    usuario: 'fatima.olivares',
    rango_trabajadores: 'r1_10',
    mensaje: 'Le interesa: Planes de salud.',
    estado: 'descartado',
    motivo: 'Solo busca un plan de salud individual.',
    dias: 15,
  },
] as const;

/** Piden acceso con el QR sin estar en la planilla (RN-ACT-09), en la constructora. */
export const SOLICITUDES_GRANDIA = [
  { dni: '61300081', nombres: 'Wálter', paterno: 'Ñaupari', materno: 'Cueto', dias: 1 },
  { dni: '61300082', nombres: 'Dina', paterno: 'Llerena', materno: 'Mori', dias: 2 },
] as const;
