/**
 * Reglas de los envíos (T-24 #193), sin base ni red: horario (RN-NOT-02), reintentos (RN-NOT-03),
 * remitentes (RN-NOT-06) y armado del mensaje con su plantilla (03 §4.10).
 */

// ── RN-NOT-02: horario ──────────────────────────────────────────────────────

/** Perú no usa horario de verano: Lima está siempre en UTC−5. */
const DESFASE_LIMA_MS = -5 * 60 * 60_000;
export const HORA_INICIO_SILENCIO = 21;
export const HORA_FIN_SILENCIO = 7;

/** Hora de Lima (0 a 23) de un instante. */
export function horaLima(instante: Date): number {
  return new Date(instante.getTime() + DESFASE_LIMA_MS).getUTCHours();
}

/** De 21:00 a 06:59:59 (hora de Lima) no salen los avisos (RN-NOT-02). */
export function esHorarioNocturno(instante: Date): boolean {
  const hora = horaLima(instante);
  return hora >= HORA_INICIO_SILENCIO || hora < HORA_FIN_SILENCIO;
}

/** Próximas 07:00 de Lima desde un instante nocturno; el mismo instante si es de día. */
export function proximaApertura(instante: Date): Date {
  if (!esHorarioNocturno(instante)) return instante;
  const local = new Date(instante.getTime() + DESFASE_LIMA_MS);
  const apertura = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + (horaLima(instante) >= HORA_INICIO_SILENCIO ? 1 : 0),
    HORA_FIN_SILENCIO,
  );
  return new Date(apertura - DESFASE_LIMA_MS);
}

/** Segundos que un aviso espera para salir: 0 de día; hasta las 07:00 de Lima de noche. */
export function esperaHastaApertura(instante: Date): number {
  return Math.ceil((proximaApertura(instante).getTime() - instante.getTime()) / 1000);
}

/**
 * Códigos y enlaces que salen también de noche (decisión #32): 2FA, código de activación,
 * recuperación de PIN o contraseña, verificación de correo y reenvío del enlace de activación. La
 * invitación es el enlace de activación de la etapa 0 (P-126 #227, punto 3).
 */
export const PLANTILLAS_DE_SOLICITUD: ReadonlySet<string> = new Set([
  'codigo_2fa',
  'recuperacion_password',
  'invitacion',
  // HU-T14 (#77): código de activación, recuperación de PIN, verificación del correo de la
  // solicitud y reenvío del enlace del aprobado por solicitud, con las claves de sus plantillas.
  'activacion_codigo',
  'pin_recuperacion',
  'solicitud_codigo',
  'solicitud_reenvio_enlace',
  // HU-A14 (#78): el correo de aprobación (enlace personal para crear el PIN, decisión #111) y el
  // «Reenviar enlace» del panel son enlaces de activación, como la invitación (P-126 #227).
  'solicitud_aprobada',
  'activacion_enlace',
  // HU-T12 (#89, P-142 #271): el código que verifica el correo nuevo del perfil. El aviso al correo
  // anterior (correo_cambio_aviso) no es un código: espera a las 07:00.
  'correo_cambio_codigo',
]);

// ── RN-NOT-03: reintentos ───────────────────────────────────────────────────

/** Esperas de los 3 reintentos ante un fallo temporal del proveedor: 1, 5 y 30 minutos. */
export const ESPERAS_REINTENTO_SEGUNDOS: readonly number[] = [60, 300, 1800];

/** Intentos como máximo: el primero y sus 3 reintentos (CHECK envio_mensaje_intentos_rango). */
export const INTENTOS_MAXIMOS = 1 + ESPERAS_REINTENTO_SEGUNDOS.length;

// ── RN-NOT-06: remitentes ───────────────────────────────────────────────────

/** Para quién es el mensaje: decide el remitente (RN-NOT-06, P-126 #227 punto 2). */
export type AudienciaEnvio = 'trabajador' | 'administracion';

/** Nombre visible de todos los correos, también a administradores (NOVIT, 24/12/2026, T-135 #562). */
export const NOMBRE_REMITENTE = 'Escuela de Prevención';

/** Avisos a administradores e internos (decisión #31). */
export const REMITENTE_ADMINISTRACION = `${NOMBRE_REMITENTE} <notificaciones@novitlearning.pe>`;

/** Lo que recibe el trabajador: no-responder@ del dominio de su portal (RN-ACT-06, decisión #31). */
export function remitenteTrabajador(portal: { dominio: string; nombre_portal: string }): string {
  const nombre = portal.nombre_portal.replace(/[<>"\r\n]/g, '').trim();
  return `${nombre} <no-responder@${portal.dominio.trim().toLowerCase()}>`;
}

/** Roles de administración: con alguno, la persona recibe desde notificaciones@ (P-126, punto 2). */
const ROLES_ADMINISTRACION = new Set(['admin_empresa', 'admin_aseguradora', 'superadmin']);

export function audienciaDeRoles(roles: readonly string[]): AudienciaEnvio {
  return roles.some((r) => ROLES_ADMINISTRACION.has(r)) ? 'administracion' : 'trabajador';
}

/**
 * Remitente del correo. El del trabajador necesita el portal de su aseguradora; sin él (avisos
 * internos o sin empresa), sale desde notificaciones@.
 */
export function remitente(
  audiencia: AudienciaEnvio,
  portal: { dominio: string; nombre_portal: string } | null,
): string {
  return audiencia === 'trabajador' && portal !== null
    ? remitenteTrabajador(portal)
    : REMITENTE_ADMINISTRACION;
}

// ── Plantillas ──────────────────────────────────────────────────────────────

const VARIABLE = /\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g;

/** Variables {{…}} que usa un texto, sin repetir. */
export function variablesDe(texto: string): string[] {
  return [...new Set([...texto.matchAll(VARIABLE)].map((m) => m[1] ?? ''))];
}

/** Reemplaza cada {{variable}}. Una variable sin valor es un error de quien envía. */
export function rellenar(texto: string, variables: Readonly<Record<string, string>>): string {
  return texto.replace(VARIABLE, (_, nombre: string) => {
    const valor = variables[nombre];
    if (valor === undefined) throw new Error(`Falta la variable «${nombre}» de la plantilla.`);
    return valor;
  });
}

function escaparHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const URL_EN_TEXTO = /https?:\/\/[^\s<>"]+/g;

/**
 * HTML del correo a partir del texto ya rellenado: un párrafo por bloque, saltos de línea y los
 * enlaces como <a>. Las variables se escapan; nunca se inserta HTML de quien envía.
 */
export function textoAHtml(texto: string): string {
  return texto
    .split(/\n{2,}/)
    .map((bloque) => {
      const html = escaparHtml(bloque)
        .replace(URL_EN_TEXTO, (url) => `<a href="${url}">${url}</a>`)
        .replaceAll('\n', '<br>');
      return `<p>${html}</p>`;
    })
    .join('');
}

export interface MensajeArmado {
  asunto: string;
  texto: string;
  html: string;
}

export function armarMensaje(
  plantilla: { asunto: string | null; cuerpo: string },
  variables: Readonly<Record<string, string>>,
): MensajeArmado {
  const texto = rellenar(plantilla.cuerpo, variables);
  return {
    // El asunto va en una sola línea.
    asunto: rellenar(plantilla.asunto ?? '', variables).replace(/\s*\n\s*/g, ' '),
    texto,
    html: textoAHtml(texto),
  };
}

/** Recorta el error guardado en envio_mensaje.error. */
export function textoDeError(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error);
  return texto.length > 500 ? `${texto.slice(0, 497)}…` : texto;
}
