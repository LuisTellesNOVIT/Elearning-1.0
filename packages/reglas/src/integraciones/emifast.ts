/**
 * Reglas de la API de entrada de Emifast (HU-E01, #76): RN-ORG-01 (RUC), RN-INT-10 a RN-INT-20,
 * RN-ACT-01 y los códigos de error por fila del lote. Funciones puras: las usan la API, sus pruebas y
 * los pasos de los casos CP-EMI.
 */
import { marcaPorClave } from '../marcas/index.js';
import { exito, fallo, type Resultado } from '../resultado.js';
import { esTipoDocumento, normalizarDocumento, type TipoDocumento } from '../usuarios/documento.js';
import { normalizarApellido, normalizarNombres } from '../usuarios/nombres.js';
import { NIVELES_PUESTO, type NivelPuesto } from '../usuarios/correo.js';
import { normalizarNombreEstructura } from '../usuarios/organizacion.js';

// ── RN-ORG-01 · RUC ─────────────────────────────────────────────────────────

export const MENSAJE_RUC_INVALIDO = 'El RUC no es válido.';
export const MENSAJE_RUC_DUPLICADO = 'Ya existe una empresa con ese RUC.';

const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

/**
 * RN-ORG-01: 11 dígitos, empieza con 10 o 20 y el dígito verificador es válido (módulo 11 de
 * SUNAT). El RUC de prueba 20512345671 (decisión #13) y el de CP-EMI-06, 20999999990, lo cumplen.
 */
export function rucValido(ruc: string): boolean {
  if (!/^(10|20)\d{9}$/.test(ruc)) return false;
  const suma = PESOS_RUC.reduce((s, peso, i) => s + peso * Number(ruc.charAt(i)), 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 10 ? 0 : resto === 11 ? 1 : resto;
  return verificador === Number(ruc.charAt(10));
}

// ── RN-INT-17 · Token y firma ───────────────────────────────────────────────

/** RN-INT-17: el token client_credentials dura 1 hora. */
export const VIGENCIA_TOKEN_EMIFAST_SEGUNDOS = 3600;
/** Alcance del token de Emifast (07 §17). */
export const ALCANCE_EMIFAST = 'emifast:write';

export const MENSAJES_EMIFAST = Object.freeze({
  /** CP-EMI-18: la misma respuesta para un client_id que no existe y un secreto incorrecto. */
  credencialesInvalidas: 'Las credenciales de Emifast no son válidas.',
  tokenInvalido: 'El token de Emifast no es válido o venció.',
  firmaInvalida: 'La firma X-Firma no corresponde al cuerpo enviado.',
  idempotencyKey: 'Envía Idempotency-Key con un UUID por lote.',
  idempotencyKeyUsada: 'Esa Idempotency-Key ya se usó en otro envío.',
  empresaNoExiste:
    'La empresa no existe. Envía primero el cliente con PUT /emifast/empresas/{ruc}.',
  polizaNoExiste: 'La póliza no existe en la empresa.',
  polizaObligatoria: 'Indica poliza_numero: cada lote corresponde a una póliza.',
  loteGrande: 'El lote tiene más de 1,000 trabajadores. Envíalo en lotes de hasta 1,000.',
  loteVacio: 'Envía al menos un trabajador.',
  loteNoExiste: 'El lote no existe.',
  flujoDesactivado: 'Este flujo de Emifast está desactivado en NOVIT Learning.',
  sincronizarLimite:
    'Ya se sincronizó en los últimos 10 minutos. Podrás hacerlo de nuevo en unos minutos.',
  vigenciaInvalida:
    'La vigencia de la póliza no es válida: vigencia_hasta va después de vigencia_desde.',
});

// ── RN-INT-18 · Tamaño del lote ─────────────────────────────────────────────

/** RN-INT-18: lotes de hasta 1,000 trabajadores; más → 413. */
export const MAXIMO_LOTE_EMIFAST = 1000;

// ── Filas del lote (RN-ACT-01, RN-INT-11, RN-INT-15, RN-INT-19) ─────────────

/**
 * Códigos de error por fila (07 §17, «Resultado del lote»). Los que no están en la especificación
 * son la propuesta conservadora de HU-E01 (#76): no detienen el lote (RN-INT-15).
 */
export type CodigoErrorFila =
  | 'DOCUMENTO_INVALIDO'
  | 'APELLIDO_REQUERIDO'
  | 'NOMBRES_INVALIDOS'
  | 'APELLIDO_INVALIDO'
  | 'CURSO_NO_EXISTE'
  | 'CORREO_INVALIDO'
  | 'CORREO_LIMITE'
  | 'CORREO_DUPLICADO'
  | 'CELULAR_INVALIDO'
  | 'TRABAJADOR_DE_BAJA'
  | 'TRABAJADOR_NO_EXISTE'
  | 'DOCUMENTO_REPETIDO'
  | 'FILA_INVALIDA';

export interface ErrorFilaEmifast {
  /** Número de fila, desde 1, en el orden en que llegó. */
  fila: number;
  nro_documento: string;
  codigo: CodigoErrorFila;
  mensaje: string;
}

export const MENSAJES_FILA: Readonly<Record<CodigoErrorFila, string>> = Object.freeze({
  DOCUMENTO_INVALIDO: 'El DNI debe tener 8 dígitos.',
  APELLIDO_REQUERIDO: 'Falta el apellido paterno.',
  NOMBRES_INVALIDOS: 'Los nombres no son válidos.',
  APELLIDO_INVALIDO: 'El apellido no es válido.',
  CURSO_NO_EXISTE: 'El curso no existe o no está publicado.',
  CORREO_INVALIDO: 'El correo no es válido: el trabajador queda pre-matriculado.',
  CORREO_LIMITE: 'Ese correo ya está en 2 cuentas: el trabajador queda pre-matriculado.',
  CORREO_DUPLICADO:
    'Ese correo ya es de otra persona de la empresa: el trabajador queda pre-matriculado.',
  CELULAR_INVALIDO: 'El celular no es válido: se guardó el trabajador sin celular.',
  TRABAJADOR_DE_BAJA: 'El trabajador está dado de baja. Lo reactiva el admin de la empresa.',
  TRABAJADOR_NO_EXISTE: 'No hay un trabajador con ese documento en la empresa.',
  DOCUMENTO_REPETIDO: 'El documento se repite en el mismo lote.',
  FILA_INVALIDA: 'La fila no tiene el formato esperado.',
});

/** Mensaje del documento inválido según su tipo (RN-USR-01, decisión #39). */
export function mensajeDocumentoInvalido(tipo: TipoDocumento): string {
  if (tipo === 'dni') return MENSAJES_FILA.DOCUMENTO_INVALIDO;
  if (tipo === 'ce') return 'El carné de extranjería debe tener de 9 a 12 letras o números.';
  return 'El pasaporte debe tener de 6 a 12 letras o números.';
}

/** Fila de la planilla tal como la envía Emifast (07 §17). */
export interface FilaEmifast {
  tipo_documento?: unknown;
  nro_documento?: unknown;
  nombres?: unknown;
  apellido_paterno?: unknown;
  apellido_materno?: unknown;
  email?: unknown;
  celular?: unknown;
  sede?: unknown;
  puesto?: unknown;
  nivel?: unknown;
  fecha_alta?: unknown;
  cursos?: unknown;
}

/** Fila validada: lo que se guarda del trabajador. */
export interface TrabajadorEmifast {
  tipo_documento: TipoDocumento;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  /** Correo y celular tal como llegaron (los valida la API con RN-USR-03, RN-USR-04 y RN-ACT-05). */
  email: string | null;
  celular: string | null;
  sede: string | null;
  puesto: string | null;
  /** Decisión #38: un puesto sin nivel queda operativo. */
  nivel: NivelPuesto;
  /** fecha_alta en la planilla (DATE); si no llega, la fecha del lote. */
  fecha_alta: string | null;
  /** RN-INT-19: códigos de curso (curso.codigo, decisión #15), en mayúscula y sin repetir. */
  cursos: string[];
}

const texto = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** ¿«AAAA-MM-DD» es una fecha del calendario? */
export function fechaIsoValida(valor: string): boolean {
  if (!FECHA.test(valor)) return false;
  const f = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(f.getTime()) && f.toISOString().slice(0, 10) === valor;
}

/**
 * Valida una fila de la planilla (RN-ACT-01, RN-INT-11, decisiones #38 y #39). Un error de documento,
 * nombres o apellido detiene solo esa fila (RN-INT-15). El documento se devuelve tal como llegó para
 * el informe del lote.
 */
export function validarFilaEmifast(
  fila: unknown,
): Resultado<TrabajadorEmifast> & { nro_documento: string } {
  const f: FilaEmifast =
    typeof fila === 'object' && fila !== null && !Array.isArray(fila) ? fila : {};
  const nroOriginal =
    typeof f.nro_documento === 'string' || typeof f.nro_documento === 'number'
      ? String(f.nro_documento).trim()
      : '';
  const error = (codigo: CodigoErrorFila, mensaje = MENSAJES_FILA[codigo]) => ({
    ...fallo<TrabajadorEmifast>({ regla: 'RN-INT-15', codigo, mensaje }),
    nro_documento: nroOriginal,
  });
  if (typeof fila !== 'object' || fila === null || Array.isArray(fila)) {
    return error('FILA_INVALIDA');
  }
  const tipoTexto = texto(f.tipo_documento)?.toLowerCase() ?? 'dni';
  const tipo: TipoDocumento = esTipoDocumento(tipoTexto) ? tipoTexto : 'dni';
  if (!esTipoDocumento(tipoTexto))
    return error('DOCUMENTO_INVALIDO', mensajeDocumentoInvalido(tipo));
  const doc = normalizarDocumento(tipo, nroOriginal);
  if (!doc.ok) return error('DOCUMENTO_INVALIDO', mensajeDocumentoInvalido(tipo));

  const nombresTexto = texto(f.nombres);
  const nombres = nombresTexto === null ? null : normalizarNombres(nombresTexto);
  if (nombres === null || !nombres.ok) return error('NOMBRES_INVALIDOS');

  // RN-ACT-01: sin apellido paterno → APELLIDO_REQUERIDO en el lote.
  const paternoTexto = texto(f.apellido_paterno);
  if (paternoTexto === null) return error('APELLIDO_REQUERIDO');
  const paterno = normalizarApellido(paternoTexto);
  if (!paterno.ok) return error('APELLIDO_INVALIDO');
  const maternoTexto = texto(f.apellido_materno);
  const materno = maternoTexto === null ? null : normalizarApellido(maternoTexto);
  if (materno !== null && !materno.ok) return error('APELLIDO_INVALIDO');

  const nivelTexto = texto(f.nivel)?.toLowerCase() ?? null;
  const nivel: NivelPuesto =
    nivelTexto !== null && (NIVELES_PUESTO as readonly string[]).includes(nivelTexto)
      ? (nivelTexto as NivelPuesto)
      : 'operativo';

  const estructura = (v: unknown): string | null => {
    const t = texto(v);
    if (t === null) return null;
    const r = normalizarNombreEstructura(t);
    return r.ok ? r.valor : null;
  };

  const cursos = Array.isArray(f.cursos)
    ? [
        ...new Set(
          f.cursos
            .filter((c): c is string => typeof c === 'string' && c.trim() !== '')
            .map((c) => c.trim().toUpperCase()),
        ),
      ]
    : [];

  const fechaAlta = texto(f.fecha_alta);
  return {
    ...exito({
      tipo_documento: tipo,
      nro_documento: doc.valor,
      nombres: nombres.valor,
      apellido_paterno: paterno.valor,
      apellido_materno: materno === null ? null : materno.valor,
      email: texto(f.email),
      celular: texto(f.celular),
      sede: estructura(f.sede),
      puesto: estructura(f.puesto),
      nivel,
      fecha_alta: fechaAlta !== null && fechaIsoValida(fechaAlta) ? fechaAlta : null,
      cursos,
    }),
    nro_documento: doc.valor,
  };
}

/** Fila de una baja (POST /emifast/empresas/{ruc}/bajas). */
export function validarBajaEmifast(fila: unknown): Resultado<{
  tipo_documento: TipoDocumento;
  nro_documento: string;
}> & {
  nro_documento: string;
} {
  const f =
    typeof fila === 'string' || typeof fila === 'number'
      ? { nro_documento: fila }
      : typeof fila === 'object' && fila !== null && !Array.isArray(fila)
        ? (fila as FilaEmifast)
        : {};
  const nroOriginal =
    typeof f.nro_documento === 'string' || typeof f.nro_documento === 'number'
      ? String(f.nro_documento).trim()
      : '';
  const tipoTexto = texto(f.tipo_documento)?.toLowerCase() ?? 'dni';
  const tipo: TipoDocumento = esTipoDocumento(tipoTexto) ? tipoTexto : 'dni';
  const doc = esTipoDocumento(tipoTexto) ? normalizarDocumento(tipo, nroOriginal) : null;
  if (doc === null || !doc.ok) {
    return {
      ...fallo({
        regla: 'RN-INT-15',
        codigo: 'DOCUMENTO_INVALIDO',
        mensaje: mensajeDocumentoInvalido(tipo),
      }),
      nro_documento: nroOriginal,
    };
  }
  return { ...exito({ tipo_documento: tipo, nro_documento: doc.valor }), nro_documento: doc.valor };
}

// ── Estado del lote (08 · Lote Emifast) ─────────────────────────────────────

export type EstadoLoteEmifast =
  'recibido' | 'procesando' | 'procesado' | 'procesado_con_errores' | 'rechazado';

const TRANSICIONES_LOTE: readonly (readonly [EstadoLoteEmifast, EstadoLoteEmifast])[] = [
  ['recibido', 'procesando'],
  ['procesando', 'procesado'],
  ['procesando', 'procesado_con_errores'],
  ['recibido', 'rechazado'],
];

/** 08 · Lote Emifast. Otra transición responde 409 TRANSICION_INVALIDA. */
export function transicionLoteValida(de: EstadoLoteEmifast, a: EstadoLoteEmifast): boolean {
  return TRANSICIONES_LOTE.some(([x, y]) => x === de && y === a);
}

/** Estado final del lote según sus errores (08). */
export const estadoFinalLote = (errores: number): EstadoLoteEmifast =>
  errores > 0 ? 'procesado_con_errores' : 'procesado';

// ── RN-INT-14 · Sincronización ──────────────────────────────────────────────

/** «Sincronizar ahora»: máximo 1 cada 10 minutos (RN-INT-14, CP-EMI-10). */
export const ESPERA_SINCRONIZAR_MS = 10 * 60_000;
/** Tarea programada cada 6 horas (RN-INT-14, CP-EMI-11). */
export const INTERVALO_SINCRONIZACION_MS = 6 * 3_600_000;

/**
 * Segundos que faltan para volver a «Sincronizar ahora» (Retry-After del 429), o 0 si ya se puede.
 * `ultima` es el inicio de la última sincronización manual.
 */
export function esperaParaSincronizar(ultima: Date | null, ahora: Date): number {
  if (ultima === null) return 0;
  const falta = ultima.getTime() + ESPERA_SINCRONIZAR_MS - ahora.getTime();
  return falta > 0 ? Math.ceil(falta / 1000) : 0;
}

/** Siguiente corrida de la tarea de 6 horas: 00:00, 06:00, 12:00 y 18:00 de Lima. */
export function siguienteSincronizacion(desde: Date): Date {
  // Lima es UTC−5 sin horario de verano: las corridas son a las 05, 11, 17 y 23 UTC.
  const base = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), 5);
  let t = base - INTERVALO_SINCRONIZACION_MS * 4;
  while (t <= desde.getTime()) t += INTERVALO_SINCRONIZACION_MS;
  return new Date(t);
}

/** Siguiente retorno diario a Emifast: 23:59 de Lima (04:59 UTC del día siguiente), RN-INT-13. */
export function siguienteRetornoDiario(desde: Date): Date {
  const hoy = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), 4, 59);
  return new Date(hoy > desde.getTime() ? hoy : hoy + 86_400_000);
}

// ── RN-ACT-02 · Código del enlace ───────────────────────────────────────────

const PATRON_CODIGO_ENLACE = /^[A-Z0-9-]{3,20}$/;

/** RN-ACT-02: código corto A-Z0-9-, 3 a 20 caracteres. */
export const codigoEnlaceValido = (codigo: string): boolean => PATRON_CODIGO_ENLACE.test(codigo);

/**
 * Propuesta del código del enlace a partir de la razón social (RN-ACT-02): la primera palabra
 * significativa en mayúsculas, sin tildes («Empresa Andina S.A.C.» → «ANDINA»). Quien llama agrega
 * un sufijo si ya existe.
 */
export function codigoEnlaceDe(razonSocial: string): string {
  const genericas = new Set([
    'EMPRESA',
    'CORPORACION',
    'COMPANIA',
    'GRUPO',
    'LA',
    'EL',
    'DE',
    'LOS',
  ]);
  const societarias = new Set(['SAC', 'SAA', 'EIRL', 'SRL', 'SA']);
  const palabras = razonSocial
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .split(/\s+/)
    .map((p) => p.replace(/\./g, ''))
    .filter((p) => !societarias.has(p))
    .flatMap((p) => p.split(/[^A-Z0-9]+/))
    .filter((p) => p.length >= 3);
  const elegida = palabras.find((p) => !genericas.has(p)) ?? palabras[0] ?? 'EMPRESA';
  return elegida.slice(0, 16);
}

/** URL pública del enlace (03 §4.13, enlace_activacion.url). */
export const URL_ACTIVACION_BASE = 'https://escuela.fesegurosperu.com/a/';
export const urlEnlace = (codigo: string, marca?: string | null): string => {
  const sitio = marcaPorClave(marca).activacion?.sitio;
  return sitio === undefined ? `${URL_ACTIVACION_BASE}${codigo}` : `https://${sitio}/a/${codigo}`;
};
/** URL corta impresa en la constancia (07 §17): «escuela.fesegurosperu.com/andina». */
export const urlCortaEnlace = (codigo: string, marca?: string | null): string => {
  const sitio = marcaPorClave(marca).activacion?.sitio;
  return sitio === undefined
    ? `escuela.fesegurosperu.com/${codigo.toLowerCase()}`
    : `${sitio}/a/${codigo}`;
};
