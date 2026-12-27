import { marcaPorClave, type TipoAseguradora } from '../marcas/index.js';
import type { Alcance } from '../permisos.js';
import { eventoDeClave, type EventoAutomatizacion } from './automatizaciones.js';
import {
  CATALOGO_CORREOS,
  type ConfigCorreo,
  correoAplica,
  ejemploCorreo,
  type PlantillaCorreo,
} from './catalogo-correos.js';
import { rutaDeMuestra } from './destinos-correo.js';
import {
  armarCorreo,
  type CorreoArmado,
  type CorreoParaArmar,
  variablesDeCorreo,
} from './correo-html.js';

/**
 * Plantillas de correo por rol (T-135 #562): RN-NOT-08 (quién edita y activa cada una) y RN-NOT-09
 * (momento de envío configurable). Funciones puras: las usan la API y la web.
 */
export const LIMITES_PLANTILLA = {
  asunto: 150,
  mensaje: 2000,
  boton: 40,
  diasMin: 1,
  diasMax: 90,
  umbralMin: 1,
  umbralMax: 100,
  horaMin: '07:00',
  horaMax: '20:00',
} as const;

export const MENSAJES_PLANTILLA = {
  fija: 'Este correo es de seguridad y acceso: no se puede desactivar.',
  apagadaPorNovit: 'NOVIT desactivó este correo en toda la plataforma.',
  sinMomento: 'Este correo no tiene un momento de envío configurable.',
  sinBoton: 'Este correo no lleva botón.',
  sinCambios: 'Indica qué quieres cambiar.',
  soloNovitEdita: 'Solo NOVIT edita el texto de los correos.',
  dominioSinVerificar:
    'El modo de pruebas no se puede apagar: el dominio de correo aún no está verificado.',
  correoPruebas: 'Escribe el correo de pruebas.',
} as const;

/** Lo que una fila de plantilla_ajuste cambia del momento y del estado. */
export interface AjusteMomento {
  activa: boolean | null;
  config: unknown;
}

/** Fila de la plataforma: además, el texto. Nulo = el del catálogo. */
export interface AjustePlataforma extends AjusteMomento {
  asunto: string | null;
  mensaje: string | null;
  boton: string | null;
}

/** De quién es la fila que decide si el correo sale: la empresa, la aseguradora o solo NOVIT. */
export type DuenoAjuste = 'empresa' | 'aseguradora' | 'plataforma';

export function duenoDelAjuste(p: Pick<PlantillaCorreo, 'rol'>): DuenoAjuste {
  switch (p.rol) {
    case 'trabajador':
    case 'supervisor':
    case 'admin_empresa':
      return 'empresa';
    case 'admin_aseguradora':
      return 'aseguradora';
    case 'superadmin':
    case 'todos':
      return 'plataforma';
  }
}

/** Evento de automatización del correo: su estado y sus días por empresa van en `automatizacion`. */
export function eventoDelCorreo(p: Pick<PlantillaCorreo, 'clave'>): EventoAutomatizacion | null {
  return eventoDeClave(p.clave);
}

/** RN-NOT-08: plantillas que ve cada alcance del permiso plantilla.gestionar, solo las que aplican. */
export function plantillasVisibles(
  alcance: Alcance,
  tipo: TipoAseguradora = 'seguros',
): PlantillaCorreo[] {
  // T-173 (#626): con una compañía de salud elegida, el superadmin no ve los correos del SCTR.
  if (alcance === 'todo') return CATALOGO_CORREOS.filter((p) => correoAplica(p.clave, tipo));
  if (alcance !== 'empresa' && alcance !== 'aseguradora') return [];
  return CATALOGO_CORREOS.filter(
    (p) => correoAplica(p.clave, tipo) && (p.rol === 'todos' || duenoDelAjuste(p) === alcance),
  );
}

/**
 * Correos con momento en el catálogo cuyo envío todavía es de día y hora fijos: el seguimiento de la
 * activación sale los lunes a las 08:00 (RN-ACT-15). Se muestra, pero no se cambia.
 */
const MOMENTO_FIJO: ReadonlySet<string> = new Set(['activacion_seguimiento']);

export interface PuedeConPlantilla {
  editar_texto: boolean;
  activar: boolean;
  configurar: boolean;
}

/** RN-NOT-08: el texto, solo NOVIT; el estado y el momento, cada uno en su alcance. */
export function puedeConPlantilla(p: PlantillaCorreo, alcance: Alcance): PuedeConPlantilla {
  const suya = alcance === 'todo' || duenoDelAjuste(p) === alcance;
  return {
    editar_texto: alcance === 'todo',
    activar: suya && !p.fija,
    configurar: suya && p.config !== null && !MOMENTO_FIJO.has(p.clave),
  };
}

// ── Estado y momento efectivos ──────────────────────────────────────────────

/**
 * RN-NOT-08: ¿sale el correo? Las 12 fijas, siempre. Si NOVIT la apagó, no. Si no, manda la fila de
 * la empresa o de la aseguradora; sin ella, el estado inicial. `propia` es null cuando no hay fila.
 */
export function correoActivo(
  p: PlantillaCorreo,
  plataforma: Pick<AjusteMomento, 'activa'> | null,
  propia: Pick<AjusteMomento, 'activa'> | null,
): boolean {
  if (p.fija) return true;
  if (plataforma?.activa === false) return false;
  return propia?.activa ?? plataforma?.activa ?? p.inicia;
}

/** RN-NOT-09: momento efectivo: la fila propia, la de NOVIT o el del catálogo, en ese orden. */
export function configDelCorreo(
  p: PlantillaCorreo,
  plataforma: Pick<AjusteMomento, 'config'> | null,
  propia: Pick<AjusteMomento, 'config'> | null,
): ConfigCorreo | null {
  if (p.config === null) return null;
  for (const guardada of [propia?.config, plataforma?.config]) {
    if (guardada === null || guardada === undefined) continue;
    const r = validarConfigCorreo(p, guardada);
    // Una fila dañada no detiene los avisos: vale el siguiente nivel.
    if (r.ok) return r.config;
  }
  return p.config;
}

export type ResultadoConfig = { ok: true; config: ConfigCorreo } | { ok: false; mensaje: string };

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** RN-NOT-09: días de 1 a 90, umbral de 1 a 100 y hora de 07:00 a 20:00. */
export function validarConfigCorreo(p: PlantillaCorreo, valor: unknown): ResultadoConfig {
  const base = p.config;
  if (base === null) return { ok: false, mensaje: MENSAJES_PLANTILLA.sinMomento };
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return { ok: false, mensaje: 'Indica el momento de envío.' };
  }
  const v = valor as Record<string, unknown>;
  if (v.tipo !== undefined && v.tipo !== base.tipo) {
    return { ok: false, mensaje: 'Ese momento de envío no es el de este correo.' };
  }
  if (base.tipo !== 'frecuencia') {
    const [min, max, mensaje] =
      base.tipo === 'dias'
        ? [LIMITES_PLANTILLA.diasMin, LIMITES_PLANTILLA.diasMax, 'Los días van de 1 a 90.']
        : [
            LIMITES_PLANTILLA.umbralMin,
            LIMITES_PLANTILLA.umbralMax,
            'El porcentaje va de 1 a 100.',
          ];
    const n = v.valor;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) {
      return { ok: false, mensaje };
    }
    return { ok: true, config: { ...base, valor: n } };
  }
  const { frecuencia, hora } = v;
  if (frecuencia !== 'diaria' && frecuencia !== 'semanal' && frecuencia !== 'mensual') {
    return { ok: false, mensaje: 'Elige si sale cada día, cada semana o cada mes.' };
  }
  if (
    typeof hora !== 'string' ||
    !HORA.test(hora) ||
    hora < LIMITES_PLANTILLA.horaMin ||
    hora > LIMITES_PLANTILLA.horaMax
  ) {
    return { ok: false, mensaje: 'La hora va de 07:00 a 20:00.' };
  }
  if (frecuencia === 'diaria')
    return { ok: true, config: { tipo: 'frecuencia', frecuencia, hora } };
  const dia = v.dia ?? 1;
  const valido =
    frecuencia === 'semanal'
      ? typeof dia === 'number' && Number.isInteger(dia) && dia >= 1 && dia <= 5
      : dia === 1 || dia === 15;
  if (!valido) {
    return {
      ok: false,
      mensaje:
        frecuencia === 'semanal' ? 'Elige un día de lunes a viernes.' : 'Elige el día 1 o el 15.',
    };
  }
  return { ok: true, config: { tipo: 'frecuencia', frecuencia, dia: dia as number, hora } };
}

/** Lo que se guarda en plantilla_ajuste.config: sin la etiqueta, que es del catálogo. */
export function configParaGuardar(c: ConfigCorreo): Record<string, string | number> {
  return c.tipo === 'frecuencia'
    ? {
        tipo: c.tipo,
        frecuencia: c.frecuencia,
        ...(c.dia !== undefined ? { dia: c.dia } : {}),
        hora: c.hora,
      }
    : { tipo: c.tipo, valor: c.valor };
}

// ── Texto ───────────────────────────────────────────────────────────────────

export interface TextoCorreo {
  asunto: string;
  mensaje: string;
  boton: string | null;
}

/** Variables que admite el texto: las del original y, si lleva saludo, {{nombre}}. */
export function variablesDePlantilla(p: PlantillaCorreo): string[] {
  const suyas = variablesDeCorreo(`${p.asunto}\n${p.mensaje}\n${p.boton ?? ''}`);
  return p.saludo && !suyas.includes('nombre') ? ['nombre', ...suyas] : suyas;
}

/** Variables sin las que no se puede enviar: las del original, el código y el enlace del botón. */
export function variablesObligatorias(p: PlantillaCorreo): string[] {
  return [
    ...variablesDeCorreo(`${p.asunto}\n${p.mensaje}\n${p.boton ?? ''}`),
    ...(p.diseno === 'codigo' ? ['codigo'] : []),
    ...(p.boton !== null ? ['enlace'] : []),
  ];
}

/** Texto vigente: el editado por NOVIT o el del catálogo. */
export function textoDelCorreo(
  p: PlantillaCorreo,
  plataforma: Pick<AjustePlataforma, 'asunto' | 'mensaje' | 'boton'> | null,
): TextoCorreo {
  return {
    asunto: plataforma?.asunto ?? p.asunto,
    mensaje: plataforma?.mensaje ?? p.mensaje,
    boton: p.boton === null ? null : (plataforma?.boton ?? p.boton),
  };
}

/**
 * Un envío que se encoló con una versión anterior puede no traer una variable nueva: sale sin la frase que
 * la usa, para no perder el aviso ni mostrar «{{…}}». El código y el enlace no se omiten así.
 */
function sinFrasesAusentes(t: TextoCorreo, v: Readonly<Record<string, string>>): TextoCorreo {
  const completa = (x: string) => variablesDeCorreo(x).every((n) => v[n] !== undefined);
  const corto = (x: string) =>
    x
      .replace(/\{\{(\w+)\}\}/g, (m, n: string) => (v[n] === undefined ? '' : m))
      .replace(/\s{2,}/g, ' ')
      .trim();
  return {
    asunto: completa(t.asunto) ? t.asunto : corto(t.asunto),
    mensaje: t.mensaje
      .split(/\n{2,}/)
      .map((p) =>
        p
          .split(/(?<=[.!?])\s+/)
          .filter(completa)
          .join(' '),
      )
      .filter((p) => p !== '')
      .join('\n\n'),
    boton: t.boton === null || completa(t.boton) ? t.boton : corto(t.boton),
  };
}

/**
 * Arma el correo con el texto vigente. Si el texto editado usa una variable que este envío no trae
 * (se editó con el correo en cola), sale con el original: un aviso no se pierde por una edición. Si
 * tampoco trae las del original, sale sin esas frases.
 */
export function armarCorreoDePlantilla(
  p: PlantillaCorreo,
  plataforma: Pick<AjustePlataforma, 'asunto' | 'mensaje' | 'boton'> | null,
  datos: Pick<CorreoParaArmar, 'variables' | 'webOrigen' | 'marca'>,
): CorreoArmado {
  const editado = textoDelCorreo(p, plataforma);
  const completo = variablesDeCorreo(
    `${editado.asunto}\n${editado.mensaje}\n${editado.boton ?? ''}`,
  ).every((v) => datos.variables[v] !== undefined);
  return armarCorreo({
    clave: p.clave,
    diseno: p.diseno,
    saludo: p.saludo,
    ...(completo ? editado : sinFrasesAusentes(textoDelCorreo(p, null), datos.variables)),
    ...datos,
  });
}

/**
 * «Enviarme una prueba»: el correo con datos de ejemplo. El botón lleva a la página real de su asunto,
 * sin inventar un registro. Si el enlace es personal no se crea: va sin botón y el correo lo dice.
 */
export function armarMuestraCorreo(
  p: PlantillaCorreo,
  plataforma: Pick<AjustePlataforma, 'asunto' | 'mensaje' | 'boton'> | null,
  webOrigen: string,
  marca: string | null = null,
): CorreoArmado {
  const texto = textoDelCorreo(p, plataforma);
  const variables = ejemploCorreo(p, marcaPorClave(marca));
  delete variables.enlace;
  const ruta = rutaDeMuestra(p.clave);
  if (ruta !== null) variables.enlace = `${webOrigen.replace(/\/$/, '')}${ruta}`;
  const personal = texto.boton !== null && ruta === null;
  return armarCorreo({
    clave: p.clave,
    diseno: p.diseno,
    saludo: p.saludo,
    asunto: texto.asunto,
    mensaje: personal
      ? `${texto.mensaje}\n\nEsta es una muestra: en el correo real, el botón «${texto.boton ?? ''}» lleva un enlace personal.`
      : texto.mensaje,
    boton: personal ? null : texto.boton,
    variables,
    webOrigen,
    marca,
  });
}

export interface ErrorPlantilla {
  campo: 'asunto' | 'mensaje' | 'boton';
  mensaje: string;
}

export type CambiosTexto = Partial<Record<'asunto' | 'mensaje' | 'boton', string>>;

const NOMBRE_CAMPO = { asunto: 'El asunto', mensaje: 'El mensaje', boton: 'El botón' } as const;

/** Quita espacios sobrantes; el asunto y el botón van en una línea. */
export function normalizarTextos(c: CambiosTexto): CambiosTexto {
  const linea = (t: string): string => t.replace(/\s+/g, ' ').trim();
  return {
    ...(c.asunto !== undefined ? { asunto: linea(c.asunto) } : {}),
    ...(c.mensaje !== undefined ? { mensaje: c.mensaje.replace(/\r\n?/g, '\n').trim() } : {}),
    ...(c.boton !== undefined ? { boton: linea(c.boton) } : {}),
  };
}

/** RN-NOT-08: valida los textos ya normalizados. */
export function validarTextosCorreo(p: PlantillaCorreo, cambios: CambiosTexto): ErrorPlantilla[] {
  const errores: ErrorPlantilla[] = [];
  const permitidas = variablesDePlantilla(p);
  for (const campo of ['asunto', 'mensaje', 'boton'] as const) {
    const texto = cambios[campo];
    if (texto === undefined) continue;
    const error = (mensaje: string): void => {
      errores.push({ campo, mensaje });
    };
    if (campo === 'boton' && p.boton === null) {
      error(MENSAJES_PLANTILLA.sinBoton);
      continue;
    }
    if (texto === '' || texto.length > LIMITES_PLANTILLA[campo]) {
      error(`${NOMBRE_CAMPO[campo]} lleva de 1 a ${String(LIMITES_PLANTILLA[campo])} caracteres.`);
      continue;
    }
    const ajena = variablesDeCorreo(texto).find((v) => !permitidas.includes(v));
    if (ajena !== undefined) {
      error(`{{${ajena}}} no existe en este correo.`);
    } else if (/\{\{|\}\}/.test(texto.replace(/\{\{\w+\}\}/g, ''))) {
      error('Revisa las llaves: cada dato va como {{nombre}}, sin espacios.');
    } else if (campo === 'mensaje' && p.diseno === 'codigo') {
      // El código lo pone el diseño; el mensaje debe seguir diciendo cuánto dura.
      const falta = variablesDeCorreo(p.mensaje).find((v) => !variablesDeCorreo(texto).includes(v));
      if (falta !== undefined) error(`El mensaje debe conservar {{${falta}}}.`);
    }
  }
  return errores;
}
