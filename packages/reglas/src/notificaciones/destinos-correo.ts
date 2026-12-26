/**
 * A dónde lleva el botón de cada correo (T-135 #562, pedido de NOVIT del 24/12/2026): la página de su
 * asunto, nunca el ingreso ni un inicio genérico. Las rutas son las de apps/web/app; que existan y que
 * el rol pueda abrirlas lo comprueba apps/web/app/destinos-correo.test.ts.
 *
 * - `pagina`: `ruta` con parámetros «{curso_id}»; `lista`, la página sin parámetros más cercana (para
 *   los correos de prueba, que no tienen un registro real).
 * - `personal`: enlace con token (activación, restablecer, encuesta) o propio de la empresa (kit): lo
 *   arma quien lo emite.
 */
export type DestinoCorreo = { tipo: 'pagina'; ruta: string; lista: string } | { tipo: 'personal' };

const pagina = (ruta: string, lista: string = ruta): DestinoCorreo => ({
  tipo: 'pagina',
  ruta,
  lista,
});
const PERSONAL: DestinoCorreo = { tipo: 'personal' };
const CURSO = pagina('/cursos/{curso_id}', '/mis-cursos');
const SOLICITUDES = pagina('/admin/activacion?pestana=solicitudes');
const LEAD = pagina('/consola/leads/{lead_id}', '/consola/leads');
const INTEGRACION = pagina('/consola/integraciones#{integracion_id}', '/consola/integraciones');

/** Destino de los correos con botón; los que no están no llevan botón. */
export const DESTINOS_CORREO: Readonly<Record<string, DestinoCorreo>> = {
  // Trabajador
  bienvenida: pagina('/mis-cursos'),
  automatizacion_matricula_creada: CURSO,
  ruta_asignada: pagina('/rutas#ruta-{ruta_id}', '/rutas'),
  automatizacion_curso_por_vencer: CURSO,
  automatizacion_inactividad: CURSO,
  recordatorio_manual: pagina('/mis-cursos'),
  automatizacion_curso_desaprobado: CURSO,
  curso_aprobado: pagina('/certificados'),
  ruta_completada: pagina('/logros'),
  certificado_por_vencer: CURSO,
  automatizacion_certificado_por_vencer: CURSO,
  certificado_vencido: CURSO,
  certificado_reenvio: pagina('/verificar/{codigo}', '/certificados'),
  encuesta_satisfaccion: PERSONAL,
  // Dentro de la plataforma: el token del primer mensaje no se repite (P-146 #284).
  encuesta_recordatorio: pagina('/encuestas/{envio_id}', '/certificados'),
  repaso_disponible: pagina('/repasos/{repaso_id}', '/inicio'),
  activacion_enlace: PERSONAL,
  solicitud_aprobada: PERSONAL,
  solicitud_reenvio_enlace: PERSONAL,
  // Supervisor
  supervisor_resumen: pagina('/admin/tablero'),
  supervisor_atrasados: pagina('/admin/reportes'),
  // El supervisor no tiene «Certificados» (05 §4): Calificaciones le muestra los que vencen.
  supervisor_certificados: pagina('/admin/calificaciones'),
  supervisor_practicas: pagina('/admin/practicas'),
  supervisor_sin_intentos: pagina('/admin/usuarios/{trabajador_id}', '/admin/usuarios'),
  // Admin de empresa
  empresa_resumen: pagina('/admin/tablero'),
  obligatorios_vencidos: pagina('/admin/reportes'),
  empresa_practicas: pagina('/admin/practicas'),
  // Matriculados del curso es donde se da el intento extra.
  empresa_sin_intentos: pagina('/admin/cursos/{curso_id}/matriculados', '/admin/calificaciones'),
  importacion_lista: pagina('/admin/usuarios'),
  importacion_fallida: pagina('/admin/usuarios'),
  // La única pantalla del admin que muestra su póliza.
  poliza_por_vencer: pagina('/admin/activacion'),
  solicitud_recibida: SOLICITUDES,
  solicitud_recordatorio: SOLICITUDES,
  activacion_seguimiento: pagina('/admin/activacion'),
  certificados_por_vencer_resumen: pagina('/admin/calificaciones'),
  reporte_programado: pagina('/admin/reportes'),
  kit_arranque: PERSONAL,
  admin_nombrado: pagina('/admin/tablero'),
  activacion_alerta_identidad: pagina('/admin/activacion?pestana=trabajadores'),
  activacion_correo_limite: pagina('/admin/activacion?pestana=charla'),
  // Admin de aseguradora
  cartera_resumen: pagina('/consola/tablero'),
  empresa_bajo_cumplimiento: pagina('/consola/clientes/{empresa_id}/reportes', '/consola/clientes'),
  polizas_por_vencer: pagina('/consola/clientes'),
  activacion_sin_arranque: pagina(
    '/consola/activacion?estado=sin_arranque&empresa_id={empresa_id}',
    '/consola/activacion?estado=sin_arranque',
  ),
  lead_nuevo: LEAD,
  lead_nuevo_cliente: LEAD,
  // Superadmin
  integracion_caida: INTEGRACION,
  // La consola no tiene una bitácora de envíos: la actividad del correo está en su integración.
  correos_fallidos: INTEGRACION,
  plataforma_resumen: pagina('/consola/tablero'),
  empresa_sin_admin: pagina('/consola/clientes/{empresa_id}', '/consola/clientes'),
  // Todos
  invitacion: PERSONAL,
  recuperacion_password: PERSONAL,
  exportacion_lista: pagina('/exportaciones/{exportacion_id}', '/admin/calificaciones'),
};

const PARAMETRO = /\{(\w+)\}/g;

/** Ruta interna del botón, con sus parámetros. Lanza si falta uno: es un error de quien envía. */
export function rutaDelCorreo(
  clave: string,
  parametros: Readonly<Record<string, string>> = {},
): string {
  const d = DESTINOS_CORREO[clave];
  if (d?.tipo !== 'pagina') throw new Error(`El correo «${clave}» no lleva a una página fija.`);
  return d.ruta.replace(PARAMETRO, (_m, nombre: string) => {
    const valor = parametros[nombre];
    if (valor === undefined || valor === '') {
      throw new Error(`Falta «${nombre}» en el enlace del correo «${clave}».`);
    }
    return encodeURIComponent(valor);
  });
}

/** Variable {{enlace}} de un aviso: la página de su asunto en la web pública. */
export function enlaceDelCorreo(
  clave: string,
  webOrigen: string,
  parametros: Readonly<Record<string, string>> = {},
): string {
  return `${webOrigen.replace(/\/$/, '')}${rutaDelCorreo(clave, parametros)}`;
}

/** ¿El botón lleva un enlace personal? Los correos de prueba no lo generan. */
export const enlaceEsPersonal = (clave: string): boolean =>
  DESTINOS_CORREO[clave]?.tipo === 'personal';

/** Página sin parámetros para un correo de prueba; null si el enlace es personal o no hay botón. */
export function rutaDeMuestra(clave: string): string | null {
  const d = DESTINOS_CORREO[clave];
  return d?.tipo === 'pagina' ? d.lista : null;
}
