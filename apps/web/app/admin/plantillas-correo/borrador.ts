/**
 * Lo que se está editando de una plantilla de correo (T-135 #562): funciones puras de la pantalla.
 * Los mensajes son los de la API (RN-NOT-08 y RN-NOT-09), que vuelve a validar todo.
 */
import {
  armarCorreo,
  type RolCorreo,
  type TipoAseguradora,
  variablesDeCorreo,
  vocabularioDe,
} from '@novit/reglas';
import type { CambiosPlantilla, Config, Frecuencia, Plantilla } from './api';

export interface Borrador {
  asunto: string;
  mensaje: string;
  /** Vacío si el correo no lleva botón. */
  boton: string;
  /** Días o porcentaje, como se escriben. */
  valor: string;
  frecuencia: Frecuencia;
  dia: number;
  hora: string;
}

export type CampoPlantilla = 'asunto' | 'mensaje' | 'boton' | 'config';
export type ErroresPlantilla = Partial<Record<CampoPlantilla, string>>;

export const ROLES: readonly { rol: RolCorreo; nombre: string }[] = [
  { rol: 'trabajador', nombre: 'Trabajador' },
  { rol: 'supervisor', nombre: 'Supervisor' },
  { rol: 'admin_empresa', nombre: 'Admin de empresa' },
  { rol: 'admin_aseguradora', nombre: 'Admin de aseguradora' },
  { rol: 'superadmin', nombre: 'Superadmin NOVIT' },
  { rol: 'todos', nombre: 'Todos los roles' },
];

/** El rol con el nombre que tiene en la marca: en una IAFAS, «Afiliado» o «Gestor del plan». */
export function nombreDeRol(rol: RolCorreo, nombre: string, tipo: TipoAseguradora): string {
  return tipo === 'seguros' || rol === 'todos' ? nombre : vocabularioDe(tipo).roles[rol];
}

export const FRECUENCIAS: readonly { valor: Frecuencia; etiqueta: string }[] = [
  { valor: 'diaria', etiqueta: 'Diaria' },
  { valor: 'semanal', etiqueta: 'Semanal' },
  { valor: 'mensual', etiqueta: 'Mensual' },
];

export const DIAS: Readonly<Record<Frecuencia, readonly { valor: number; etiqueta: string }[]>> = {
  diaria: [],
  semanal: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].map((etiqueta, i) => ({
    valor: i + 1,
    etiqueta,
  })),
  mensual: [
    { valor: 1, etiqueta: 'Día 1' },
    { valor: 15, etiqueta: 'Día 15' },
  ],
};

/** RN-NOT-09: de 07:00 a 20:00. Se conserva la hora guardada si no es en punto. */
export function horas(actual: string): string[] {
  const enPunto = Array.from({ length: 14 }, (_, i) => `${String(i + 7).padStart(2, '0')}:00`);
  return enPunto.includes(actual) ? enPunto : [...enPunto, actual].sort();
}

type ConTexto = Pick<Plantilla, 'asunto' | 'mensaje' | 'boton' | 'config'>;

export function borradorDe(p: ConTexto): Borrador {
  const c = p.config;
  return {
    asunto: p.asunto,
    mensaje: p.mensaje,
    boton: p.boton ?? '',
    valor: c !== null && c.tipo !== 'frecuencia' ? String(c.valor) : '',
    frecuencia: c?.tipo === 'frecuencia' ? c.frecuencia : 'diaria',
    dia: c?.tipo === 'frecuencia' ? (c.dia ?? 1) : 1,
    hora: c?.tipo === 'frecuencia' ? c.hora : '08:00',
  };
}

const iguales = (a: Borrador, b: Borrador): boolean => JSON.stringify(a) === JSON.stringify(b);

export const tieneCambios = (p: Plantilla, b: Borrador): boolean => !iguales(borradorDe(p), b);

export const esOriginal = (p: Plantilla): boolean => iguales(borradorDe(p), borradorDe(p.original));

function configDe(p: Plantilla, b: Borrador): Config | null {
  if (p.config === null) return null;
  if (p.config.tipo !== 'frecuencia') return { tipo: p.config.tipo, valor: Number(b.valor) };
  return {
    tipo: 'frecuencia',
    frecuencia: b.frecuencia,
    ...(b.frecuencia === 'diaria' ? {} : { dia: b.dia }),
    hora: b.hora,
  };
}

/** Solo lo que cambió y lo que esta persona puede cambiar (`puede`). */
export function cambiosDe(p: Plantilla, b: Borrador): CambiosPlantilla {
  const a = borradorDe(p);
  const config = configDe(p, b);
  const cambioMomento =
    a.valor !== b.valor || a.frecuencia !== b.frecuencia || a.dia !== b.dia || a.hora !== b.hora;
  return {
    ...(p.puede.editar_texto && a.asunto !== b.asunto ? { asunto: b.asunto } : {}),
    ...(p.puede.editar_texto && a.mensaje !== b.mensaje ? { mensaje: b.mensaje } : {}),
    ...(p.puede.editar_texto && a.boton !== b.boton ? { boton: b.boton } : {}),
    ...(p.puede.configurar && config !== null && cambioMomento ? { config } : {}),
  };
}

export const LIMITES = { asunto: 150, mensaje: 2000, boton: 40 } as const;
const NOMBRE_CAMPO = { asunto: 'El asunto', mensaje: 'El mensaje', boton: 'El botón' } as const;

/** Errores de campo mientras se escribe (RN-NOT-08 y RN-NOT-09). */
export function validar(p: Plantilla, b: Borrador): ErroresPlantilla {
  const errores: ErroresPlantilla = {};
  if (p.puede.editar_texto) {
    for (const campo of ['asunto', 'mensaje', 'boton'] as const) {
      if (campo === 'boton' && p.original.boton === null) continue;
      const texto = b[campo].trim();
      const ajena = variablesDeCorreo(texto).find((v) => !p.variables.includes(v));
      if (texto === '' || texto.length > LIMITES[campo]) {
        errores[campo] =
          `${NOMBRE_CAMPO[campo]} lleva de 1 a ${String(LIMITES[campo])} caracteres.`;
      } else if (ajena !== undefined) {
        errores[campo] = `{{${ajena}}} no existe en este correo.`;
      } else if (/\{\{|\}\}/.test(texto.replace(/\{\{\w+\}\}/g, ''))) {
        errores[campo] = 'Revisa las llaves: cada dato va como {{nombre}}, sin espacios.';
      } else if (campo === 'mensaje' && p.diseno === 'codigo') {
        // El código lo pone el diseño; el mensaje debe seguir diciendo cuánto dura.
        const falta = variablesDeCorreo(p.original.mensaje).find(
          (v) => !variablesDeCorreo(texto).includes(v),
        );
        if (falta !== undefined) errores.mensaje = `El mensaje debe conservar {{${falta}}}.`;
      }
    }
  }
  if (p.puede.configurar && p.config !== null && p.config.tipo !== 'frecuencia') {
    const dias = p.config.tipo === 'dias';
    const n = Number(b.valor);
    if (b.valor.trim() === '' || !Number.isInteger(n) || n < 1 || n > (dias ? 90 : 100)) {
      errores.config = dias ? 'Los días van de 1 a 90.' : 'El porcentaje va de 1 a 100.';
    }
  }
  return errores;
}

/** «Lunes, 08:00» o «3 días antes de la fecha límite». */
export function textoMomento(c: Config): string {
  if (c.tipo !== 'frecuencia') {
    const unidad = c.etiqueta ?? (c.tipo === 'dias' ? 'días' : '%');
    return `${String(c.valor)} ${unidad}`;
  }
  const frecuencia = FRECUENCIAS.find((f) => f.valor === c.frecuencia)?.etiqueta ?? c.frecuencia;
  const dia = DIAS[c.frecuencia].find((d) => d.valor === (c.dia ?? 1))?.etiqueta;
  return [frecuencia, dia, c.hora].filter(Boolean).join(', ');
}

const NOMBRE_DATO: Readonly<Record<string, string>> = {
  al_dia: 'al día',
  codigo: 'código',
  codigo_certificado: 'código del certificado',
  dias: 'días',
  duracion: 'duración',
  exportacion: 'exportación',
  fecha_limite: 'fecha límite',
  integracion: 'integración',
  periodo: 'periodo',
  poliza: 'póliza',
  ruc: 'RUC',
  vence_en: 'fecha de vencimiento',
};

/** Nombre a la vista de una variable: «fecha_limite» → «fecha límite». */
export const nombreDato = (v: string): string => NOMBRE_DATO[v] ?? v.replaceAll('_', ' ');

/** El correo como llegará, con los datos de ejemplo. Un dato que no existe queda a la vista. */
export function correoDeMuestra(p: Plantilla, b: Borrador, webOrigen: string, marca: string) {
  const variables: Record<string, string> = { ...p.ejemplo };
  if (p.config?.tipo === 'dias' && 'dias' in variables && b.valor !== '') variables.dias = b.valor;
  for (const v of variablesDeCorreo(`${b.asunto}\n${b.mensaje}\n${b.boton}`)) {
    variables[v] ??= `{{${v}}}`;
  }
  const correo = armarCorreo({
    clave: p.clave,
    diseno: p.diseno,
    saludo: p.saludo,
    asunto: b.asunto,
    mensaje: b.mensaje,
    boton: b.boton === '' ? null : b.boton,
    variables,
    webOrigen,
    marca,
  });
  // En la vista previa los enlaces no llevan a ninguna parte y se desplaza el marco, no el correo.
  const html = correo.html
    .replace(/ href="[^"]*"/g, '')
    .replace('</head>', '<style>html{overflow:hidden}</style></head>');
  return { ...correo, html };
}

/** Compara sin tildes ni mayúsculas. */
export const sinTildes = (t: string): string =>
  t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-PE');
