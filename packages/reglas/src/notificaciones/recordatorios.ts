/**
 * Recordatorios manuales (RN-NOT-07; T-79 #434): «Enviar recordatorio» en Usuarios, «Recordar a
 * todos» y 💬 en Reportes y «Recordar a los pendientes» en Certificados. Decisión P-178 (#433,
 * punto 1) y los detalles de la propuesta conservadora de P-180 (#443):
 *
 * - Mensaje fijo del catálogo (plantilla `recordatorio_manual`), sin texto libre; el canal lo decide
 *   RN-NOT-01 y de 21:00 a 07:00 espera a las 07:00 (RN-NOT-02).
 * - Solo a usuarios activos con al menos una matrícula pendiente; nunca a quien no activó su cuenta,
 *   porque la activación solo va por correo (RN-ACT-06, CP-ACT-16).
 * - Como máximo uno al día de Lima por trabajador, venga de la pantalla que venga, y auditado.
 *
 * Funciones puras: la API (apps/api/src/notificaciones/recordatorios) y la web las usan.
 */

/** plantilla_mensaje.clave del recordatorio, en correo y en WhatsApp (P-180 #443, punto 5). */
export const PLANTILLA_RECORDATORIO = 'recordatorio_manual';

/** Acción de registro_auditoria de cada recordatorio (RN-SEG-12). */
export const ACCION_RECORDATORIO = 'usuario.recordatorio';

/** Usuarios por pedido; la pantalla parte en tandas si hay más (P-180, punto 1). */
export const MAX_RECORDATORIOS_POR_PEDIDO = 500;

/** Matrículas que cuentan como pendientes (05 matricula_estado; P-180, punto 3). */
export const ESTADOS_MATRICULA_PENDIENTE = [
  'no_iniciado',
  'en_curso',
  'completado',
  'desaprobado',
  'vencido',
] as const;

export const MENSAJES_RECORDATORIO = {
  sinDestinatarios: 'Elige al menos un trabajador.',
  demasiados: `Puedes enviar hasta ${MAX_RECORDATORIOS_POR_PEDIDO} recordatorios a la vez.`,
  sinActivar: 'Aún no activa su cuenta.',
  bloqueado: 'Su cuenta está bloqueada.',
  inactivo: 'Está inactivo.',
  sinPendientes: 'No tiene cursos pendientes.',
  yaHoy: 'Ya recibió un recordatorio hoy.',
  /** Campana del trabajador (notificacion.titulo, VARCHAR(120)). */
  campana: 'Tu empresa te recuerda completar tus cursos pendientes.',
} as const;

export type MotivoOmision = Exclude<
  keyof typeof MENSAJES_RECORDATORIO,
  'sinDestinatarios' | 'demasiados' | 'campana'
>;

export type EstadoUsuarioRecordatorio =
  'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';

/**
 * Por qué no se le envía el recordatorio a una persona, o null si se le envía (P-180, punto 3). El
 * orden importa: primero el estado de la cuenta, después los cursos y al final el límite del día.
 */
export function motivoSinRecordatorio(u: {
  estado: EstadoUsuarioRecordatorio;
  pendientes: number;
  recordadoHoy: boolean;
}): MotivoOmision | null {
  if (u.estado === 'pre_matriculado' || u.estado === 'invitado') return 'sinActivar';
  if (u.estado === 'bloqueado') return 'bloqueado';
  if (u.estado === 'inactivo') return 'inactivo';
  if (u.pendientes === 0) return 'sinPendientes';
  if (u.recordadoHoy) return 'yaHoy';
  return null;
}

/**
 * Valida la lista de destinatarios: de 1 a 500 UUID. Quita los repetidos y conserva el orden.
 * Devuelve el mensaje de 422 o la lista lista para usar.
 */
export function validarDestinatariosRecordatorio(
  ids: readonly string[],
): { ok: true; ids: string[] } | { ok: false; mensaje: string } {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return { ok: false, mensaje: MENSAJES_RECORDATORIO.sinDestinatarios };
  if (unicos.length > MAX_RECORDATORIOS_POR_PEDIDO) {
    return { ok: false, mensaje: MENSAJES_RECORDATORIO.demasiados };
  }
  return { ok: true, ids: unicos };
}

/** Clave de idempotencia del envío: uno por trabajador y día de Lima (aaaa-mm-dd). */
export const claveRecordatorio = (usuarioId: string, diaLima: string): string =>
  `recordatorio:${usuarioId}:${diaLima}`;

/** Parte una lista en tandas de `tamano` (la web envía de a 500). */
export function enTandas<T>(lista: readonly T[], tamano = MAX_RECORDATORIOS_POR_PEDIDO): T[][] {
  const tandas: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) tandas.push(lista.slice(i, i + tamano));
  return tandas;
}
