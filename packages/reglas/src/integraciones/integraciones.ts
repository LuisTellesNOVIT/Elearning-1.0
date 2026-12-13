/**
 * Reglas de las integraciones de la plataforma (HU-S04, #75): RN-INT-01 a RN-INT-07, RN-INT-16,
 * RN-SEG-11 y el canal de RN-NOT-01 con P-105 (#203). Funciones puras: las usan la API, la web y los
 * pasos de los casos CP.
 */
import { exito, fallo, type Resultado } from '../resultado.js';

export const TIPOS_INTEGRACION = ['correo', 'whatsapp', 'emifast', 'token_2fa'] as const;
export type TipoIntegracion = (typeof TIPOS_INTEGRACION)[number];

export type EstadoIntegracion = 'conectada' | 'requiere_revision' | 'desactivada';

export function esTipoIntegracion(valor: unknown): valor is TipoIntegracion {
  return typeof valor === 'string' && (TIPOS_INTEGRACION as readonly string[]).includes(valor);
}

// ── 08 · Integración (integracion.estado) ───────────────────────────────────

/** Transiciones de 08-maquinas-de-estado.md, «Integración». Otra cualquiera responde 409. */
const TRANSICIONES: readonly (readonly [EstadoIntegracion, EstadoIntegracion])[] = [
  ['desactivada', 'conectada'],
  ['conectada', 'requiere_revision'],
  ['requiere_revision', 'conectada'],
  ['conectada', 'desactivada'],
];

export function transicionIntegracionValida(de: EstadoIntegracion, a: EstadoIntegracion): boolean {
  return TRANSICIONES.some(([x, y]) => x === de && y === a);
}

/**
 * Estado después de «Probar conexión» (RN-INT-03, 08): una prueba fallida deja una integración
 * conectada en revisión y una correcta resuelve la revisión. Desactivada no cambia: se activa con
 * el interruptor.
 */
export function estadoTrasPrueba(estado: EstadoIntegracion, ok: boolean): EstadoIntegracion {
  if (estado === 'conectada' && !ok) return 'requiere_revision';
  if (estado === 'requiere_revision' && ok) return 'conectada';
  return estado;
}

// ── RN-INT-07 · Token de seguridad ──────────────────────────────────────────

export const PARAMETROS_TOKEN = Object.freeze({
  vigenciaMin: { minimo: 3, maximo: 10, defecto: 5 },
  digitos: { minimo: 6, maximo: 8, defecto: 6 },
  /** Fijos (P-106 #204, punto 2): se muestran sin editar. */
  intentos: 3,
  recordarDispositivoDias: 30,
});

export const MENSAJES_INTEGRACION = Object.freeze({
  vigenciaToken: 'La vigencia del código va de 3 a 10 minutos.',
  digitosToken: 'El código tiene de 6 a 8 dígitos.',
  parametrosFijos: 'Los intentos y los días del dispositivo recordado no se editan.',
  dnsIncompleto: (dominio: string, faltan: readonly string[]) =>
    `El dominio ${dominio} no pasa ${faltan.join(', ')}. Publica los registros y vuelve a activar el correo.`,
  pruebaFallida: 'La prueba de conexión falló. La integración no se activó.',
  emifastNoDisponible: 'Disponible cuando se conecte la API de Emifast.',
  tokenSinInterruptor:
    'El token de seguridad no se desactiva: la verificación en dos pasos es obligatoria (RN-SEG-04).',
  tokenSinPrueba: 'El token de seguridad no tiene prueba de conexión.',
  tokenSinSecreto: 'El token de seguridad no tiene claves que mostrar o rotar.',
  claveRechazada: 'El proveedor rechazó la clave nueva. Sigue en uso la anterior.',
  sinClave: 'No hay una clave guardada en ese campo.',
  dosPasosRequerido: 'Confirma tu código de verificación para ver la clave.',
  codigoIncorrecto: 'El código de verificación no es correcto.',
  numeroSinVerificar: 'El número no está verificado en Meta.',
  sinCredenciales: 'Completa la configuración y la clave antes de probar la conexión.',
  sinCorreoPrueba: 'Tu cuenta no tiene un correo para recibir el correo de prueba.',
});

export interface ParametrosToken {
  vigencia_min: number;
  digitos: number;
}

function entero(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isInteger(valor) ? valor : null;
}

/** RN-INT-07: vigencia de 3 a 10 minutos y de 6 a 8 dígitos (422 fuera de rango, CP-INT-08). */
export function validarParametrosToken(p: {
  vigencia_min?: unknown;
  digitos?: unknown;
}): Resultado<Partial<ParametrosToken>> {
  const salida: Partial<ParametrosToken> = {};
  if (p.vigencia_min !== undefined) {
    const v = entero(p.vigencia_min);
    const r = PARAMETROS_TOKEN.vigenciaMin;
    if (v === null || v < r.minimo || v > r.maximo) {
      return fallo({
        regla: 'RN-INT-07',
        codigo: 'VALIDACION',
        mensaje: MENSAJES_INTEGRACION.vigenciaToken,
      });
    }
    salida.vigencia_min = v;
  }
  if (p.digitos !== undefined) {
    const d = entero(p.digitos);
    const r = PARAMETROS_TOKEN.digitos;
    if (d === null || d < r.minimo || d > r.maximo) {
      return fallo({
        regla: 'RN-INT-07',
        codigo: 'VALIDACION',
        mensaje: MENSAJES_INTEGRACION.digitosToken,
      });
    }
    salida.digitos = d;
  }
  return exito(salida);
}

/**
 * Parámetros vigentes del token a partir de `integracion.config`. Un valor ausente o fuera de rango
 * (p. ej. una fila escrita a mano) usa el de RN-INT-07 (5 minutos y 6 dígitos).
 */
export function parametrosTokenDe(config: unknown): ParametrosToken {
  const c = (typeof config === 'object' && config !== null ? config : {}) as Record<
    string,
    unknown
  >;
  const r = validarParametrosToken({ vigencia_min: c.vigencia_min, digitos: c.digitos });
  const v = r.ok ? r.valor : {};
  return {
    vigencia_min: v.vigencia_min ?? PARAMETROS_TOKEN.vigenciaMin.defecto,
    digitos: v.digitos ?? PARAMETROS_TOKEN.digitos.defecto,
  };
}

// ── RN-INT-02 · Secretos de Emifast ─────────────────────────────────────────

/** Al rotar el secreto de Emifast, el anterior vale 24 horas (RN-INT-02, CP-INT-04). */
export const VIGENCIA_SECRETO_ANTERIOR_MS = 24 * 60 * 60 * 1000;

export interface SecretoAnterior {
  valor: string;
  /** ISO 8601. */
  vence_en: string;
}

/**
 * ¿El secreto presentado es válido? Vale el actual y, durante sus 24 horas, el anterior. Compara
 * todos los candidatos (sin cortar en el primero) para no dar pistas por el tiempo de respuesta.
 */
export function secretoVigente(
  presentado: string,
  actual: string | null | undefined,
  anteriores: readonly SecretoAnterior[],
  ahora: Date,
  iguales: (a: string, b: string) => boolean,
): boolean {
  let valido = false;
  if (typeof actual === 'string' && actual !== '' && iguales(presentado, actual)) valido = true;
  for (const a of anteriores) {
    const vence = new Date(a.vence_en).getTime();
    if (!Number.isNaN(vence) && vence > ahora.getTime() && iguales(presentado, a.valor)) {
      valido = true;
    }
  }
  return valido;
}

// ── RN-INT-05 · SPF, DKIM y DMARC ───────────────────────────────────────────

export interface VerificacionDns {
  dominio: string;
  spf: boolean;
  dkim: boolean;
  dmarc: boolean;
}

/** Registros que faltan, en el orden SPF, DKIM, DMARC. */
export function faltantesDns(v: VerificacionDns): string[] {
  return [
    ...(v.spf ? [] : ['SPF']),
    ...(v.dkim ? [] : ['DKIM']),
    ...(v.dmarc ? [] : ['DMARC']),
  ];
}

/** Dominio de un remitente «Nombre <correo@dominio>» o «correo@dominio»; null si no tiene. */
export function dominioDeRemitente(remitente: string): string | null {
  const correo = /<([^>]+)>/.exec(remitente)?.[1] ?? remitente;
  const dominio = correo.trim().split('@')[1]?.trim().toLowerCase();
  if (dominio === undefined || dominio === '' || dominio.includes('{')) return null;
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(dominio) ? dominio : null;
}

// ── RN-NOT-05 · «BAJA» ──────────────────────────────────────────────────────

/** ¿La respuesta por WhatsApp retira el consentimiento? «BAJA», sin importar mayúsculas ni tildes. */
export function esRespuestaBaja(texto: string): boolean {
  const limpio = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
  return limpio === 'BAJA';
}

/** Celular de Perú en 9 dígitos a partir de lo que envía Meta («51987654321») o de «+51 987…». */
export function celularNacional(valor: string): string | null {
  const digitos = valor.replace(/\D/g, '');
  if (/^9\d{8}$/.test(digitos)) return digitos;
  if (/^519\d{8}$/.test(digitos)) return digitos.slice(2);
  return null;
}

/** Destino E.164 sin «+» para Meta: «51» + 9 dígitos. */
export function celularParaMeta(celular: string): string | null {
  const nacional = celularNacional(celular);
  return nacional === null ? null : `51${nacional}`;
}

/** «987654321» → «+51 987 *** 321», para la actividad (sin exponer el número completo). */
export function enmascararCelular(celular: string): string {
  const n = celularNacional(celular);
  if (n === null) return '•••';
  return `+51 ${n.slice(0, 3)} *** ${n.slice(6)}`;
}

/** «norma.quispe@andina.pe» → «no•••@andina.pe». */
export function enmascararDestinoCorreo(correo: string): string {
  const [local, dominio] = correo.split('@');
  if (local === undefined || dominio === undefined) return '•••';
  return `${local.slice(0, 2)}•••@${dominio}`;
}

// ── RN-NOT-01 y P-105 (#203) · Canal ────────────────────────────────────────

/** Por qué un WhatsApp elegido por RN-NOT-01 no puede salir antes de llegar a Meta (P-105). */
export type MotivoSinWhatsapp =
  | 'integracion_desactivada'
  | 'plantilla_sin_aprobar'
  | 'flujo_desactivado'
  | 'sin_celular';

export interface SituacionCanal {
  acepta_whatsapp: boolean;
  celular: string | null;
  /** null: puede salir por WhatsApp; si no, el motivo. */
  whatsapp: MotivoSinWhatsapp | null;
  /** La persona tiene un correo válido y el correo puede salir. */
  correo: boolean;
}

export type Canal = 'whatsapp' | 'correo' | 'app';

export interface EleccionCanal {
  canal: Canal;
  /** Se eligió WhatsApp por RN-NOT-01 pero no pudo salir: va el respaldo (P-105). */
  respaldo?: MotivoSinWhatsapp;
}

/**
 * RN-NOT-01: WhatsApp si la persona lo aceptó; si no, correo; si no, solo la app. P-105 (#203): si
 * el WhatsApp elegido no puede salir antes de llegar a Meta, va por correo, o queda solo la app.
 */
export function elegirCanal(s: SituacionCanal): EleccionCanal {
  if (s.acepta_whatsapp) {
    const motivo = s.celular === null ? 'sin_celular' : s.whatsapp;
    if (motivo === null) return { canal: 'whatsapp' };
    return { canal: s.correo ? 'correo' : 'app', respaldo: motivo };
  }
  return { canal: s.correo ? 'correo' : 'app' };
}

// ── Flujos (integracion_flujo) ──────────────────────────────────────────────

export interface DefinicionFlujo {
  clave: string;
  titulo: string;
  detalle: string;
  /** Valor sin fila en integracion_flujo. */
  defecto: boolean;
}

/**
 * Flujos de Emifast (DF §6.4, prototipo). Se configuran en la etapa 2; los usa HU-E01 (etapa 3) y
 * «Leads → cotización SCTR» empieza desactivado (RN-INT-16, CP-INT-09).
 */
export const FLUJOS_EMIFAST: readonly DefinicionFlujo[] = [
  {
    clave: 'emifast.empresas_entrada',
    titulo: '← Empresas con póliza SCTR vigente',
    detalle: 'Crea o actualiza la empresa cliente y su admin',
    defecto: true,
  },
  {
    clave: 'emifast.trabajadores_entrada',
    titulo: '← Trabajadores declarados en la planilla SCTR',
    detalle: 'Crea el usuario y lo matricula en la ruta de su puesto',
    defecto: true,
  },
  {
    clave: 'emifast.bajas_entrada',
    titulo: '← Bajas de trabajadores',
    detalle: 'Desactiva el usuario',
    defecto: true,
  },
  {
    clave: 'emifast.certificados_retorno',
    titulo: '→ Cursos completados y certificados',
    detalle: 'Envía código, nota, fecha y vencimiento por trabajador',
    defecto: true,
  },
  {
    clave: 'emifast.cumplimiento_retorno',
    titulo: '→ % de cumplimiento SST por empresa',
    detalle: 'Calculado como el tablero (RN-REP-04)',
    defecto: true,
  },
  {
    clave: 'emifast.leads_cotizacion',
    titulo: '→ Leads del portal FeSeguros',
    detalle: 'Crea la cotización SCTR en Emifast',
    defecto: false,
  },
];

/** Clave del flujo de una plantilla: «correo.certificado_por_vencer», «whatsapp.certificado_por_vencer». */
export function claveFlujoMensaje(canal: 'correo' | 'whatsapp', clavePlantilla: string): string {
  return `${canal}.${clavePlantilla.replace(/_whatsapp$/, '')}`;
}

/**
 * Variante de WhatsApp de una plantilla (P-113 #212): mientras el único de plantilla_mensaje siga en
 * `clave`, la variante lleva el sufijo «_whatsapp» (semilla de T-23 #192).
 */
export function claveVarianteWhatsapp(clavePlantilla: string): string {
  return `${clavePlantilla}_whatsapp`;
}
