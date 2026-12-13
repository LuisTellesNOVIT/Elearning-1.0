// Datos de la semilla de la etapa 2 (#192): plantillas de mensajes y filas de integración. Los
// certificados salen de las filas del Excel de la etapa 1 (CALIFICACIONES).
// Sin secretos: las claves de cada proveedor van en variables de entorno de cada ambiente (RN-INT-02).

import type { CanalEnvio, IntegracionTipo } from '../generado/client.js';

/** Fecha de corte del Excel (04/12/2026), la misma CORTE de la semilla de la etapa 1. */
export const FECHA_CORTE = '2026-12-04';

/** Vigencia y alerta de Empresa Andina: los valores por defecto (RN-CER-02, RN-CER-04, #26). */
export const VIGENCIA_MESES = 12;
export const ALERTA_DIAS = 30;

/** Remitentes de RN-NOT-06 (decisión #31). */
export const REMITENTE_TRABAJADOR = 'no-responder@{dominio_portal}';
export const REMITENTE_ADMINISTRADOR = 'notificaciones@novitlearning.pe';

export interface PlantillaSemilla {
  clave: string;
  canal: CanalEnvio;
  asunto: string | null;
  cuerpo: string;
  activa: boolean;
}

const PIE = 'Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning';

/**
 * Una plantilla por aviso de la etapa 2, en correo, y las de la etapa 0 que pasan por el servicio de
 * T-24 (#193) con sus textos de hoy. Son el catálogo de NOVIT: la migración
 * 20261218000000_plantillas_notificaciones las crea en todo ambiente (la semilla no corre en los
 * despliegues) y esquema-etapa-2.integracion.test.ts comprueba que coinciden con esta lista. `plantilla_mensaje.clave` es única (03 §4.10): mientras P-113
 * (#212) no la cambie a (clave, canal), la variante de WhatsApp lleva el sufijo `_whatsapp`. Las de
 * WhatsApp quedan inactivas y sin meta_template hasta que NOVIT las apruebe en Meta (#31, RN-NOT-04).
 */
export const PLANTILLAS: readonly PlantillaSemilla[] = [
  {
    clave: 'certificado_por_vencer',
    canal: 'correo',
    asunto: 'Tu certificado de {{curso}} vence el {{vence_en}}',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'Tu certificado del curso {{curso}} vence el {{vence_en}}.',
      'Ya tienes asignada la recertificación. Complétala para seguir al día:',
      '{{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'certificados_por_vencer_resumen',
    canal: 'correo',
    asunto: '{{cantidad}} certificados por vencer en {{empresa}}',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'En {{empresa}} hay {{cantidad}} certificados que vencen en los próximos {{dias}} días.',
      'A cada trabajador se le asignó su recertificación. Revisa el detalle en Calificaciones:',
      '{{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'certificado_reenvio',
    canal: 'correo',
    asunto: 'Tu certificado de {{curso}}',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'Te enviamos tu certificado del curso {{curso}} (código {{codigo}}), vigente hasta el {{vence_en}}.',
      'Descárgalo o verifícalo aquí:',
      '{{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'exportacion_lista',
    canal: 'correo',
    asunto: 'Tu exportación está lista',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'La exportación «{{exportacion}}» que pediste está lista. Descárgala con este enlace, que vence en 24 horas:',
      '{{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'reporte_programado',
    canal: 'correo',
    asunto: 'Reporte de avance de {{empresa}} · {{periodo}}',
    cuerpo: [
      'Hola:',
      '',
      'Te enviamos el reporte de avance de {{empresa}} del periodo {{periodo}}.',
      'También puedes verlo en la plataforma:',
      '{{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  // Etapa 0: textos actuales de usuarios/invitaciones.ts y acceso/acceso.service.ts.
  {
    clave: 'invitacion',
    canal: 'correo',
    asunto: 'Tu invitación a la Escuela de Prevención',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'Tu empresa te invitó a la Escuela de Prevención de FeSeguros.',
      'Activa tu cuenta con este enlace (vence en {{dias}} días, el {{vence_en}}):',
      '{{enlace}}',
      '',
      'Si no esperabas este correo, ignóralo.',
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'codigo_2fa',
    canal: 'correo',
    asunto: 'Tu código para ingresar a la Escuela de Prevención',
    cuerpo: [
      'Tu código de verificación es {{codigo}}.',
      '',
      // RN-INT-07 (HU-S04 #75): la vigencia la fija el token de seguridad.
      'Vence en {{minutos}} minutos. Si no intentaste ingresar, ignora este correo y cambia tu contraseña.',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'recuperacion_password',
    canal: 'correo',
    asunto: 'Restablece tu contraseña · Escuela de Prevención',
    cuerpo: [
      'Recibimos un pedido para restablecer tu contraseña.',
      '',
      // «Usa este enlace…» o, con cuentas en más de una empresa, «Tienes cuentas…» (decisión #116).
      '{{indicacion}}',
      '',
      // Un enlace por línea; con más de una empresa, «Empresa: enlace» (decisión #116).
      '{{enlace}}',
      '',
      'El enlace vence en 1 hora y sirve una sola vez. Si no lo pediste, ignora este correo.',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  // WhatsApp (RN-NOT-01, RN-NOT-04): inactivas hasta la aprobación de Meta (#31).
  {
    clave: 'certificado_por_vencer_whatsapp',
    canal: 'whatsapp',
    asunto: null,
    cuerpo:
      'Hola, {{nombre}}. Tu certificado de {{curso}} vence el {{vence_en}}. Completa tu recertificación en {{enlace}}',
    activa: false,
  },
  {
    clave: 'certificado_reenvio_whatsapp',
    canal: 'whatsapp',
    asunto: null,
    cuerpo:
      'Hola, {{nombre}}. Aquí está tu certificado de {{curso}} (código {{codigo}}): {{enlace}}',
    activa: false,
  },
  {
    clave: 'reporte_programado_whatsapp',
    canal: 'whatsapp',
    asunto: null,
    // Cabecera de documento en Meta con el PDF o el Excel (RN-REP-02, T-28 #243).
    cuerpo: 'Reporte de avance de {{empresa}} · {{periodo}}. Va adjunto como documento.',
    activa: false,
  },
];

export interface IntegracionSemilla {
  tipo: IntegracionTipo;
  /** true: fila de Emifast de FeSeguros; false: fila de plataforma (aseguradora_id nulo). */
  de_aseguradora: boolean;
  /** Estado inicial (HU-S04 #75, P-130 #239): el mismo que crea la migración en todo ambiente. */
  activa: boolean;
  config: Record<string, unknown>;
}

/**
 * Filas de integracion (decisión #133): plataforma para correo, WhatsApp y token de seguridad, y la de
 * Emifast de FeSeguros, con la configuración por defecto y sin secretos. Correo y token quedan
 * activos (el correo sale desde la etapa 0 y el 2FA rige siempre); WhatsApp y Emifast, desactivados
 * (HU-S04 #75; migración 20261219100000_integraciones_plataforma).
 */
export const INTEGRACIONES: readonly IntegracionSemilla[] = [
  {
    tipo: 'correo',
    de_aseguradora: false,
    activa: true,
    // RN-NOT-06 (decisión #31).
    config: {
      remitente_trabajador: REMITENTE_TRABAJADOR,
      remitente_administrador: REMITENTE_ADMINISTRADOR,
    },
  },
  {
    tipo: 'whatsapp',
    de_aseguradora: false,
    activa: false,
    config: { numero: null },
  },
  {
    tipo: 'token_2fa',
    de_aseguradora: false,
    activa: true,
    // RN-INT-07: 5 min, 6 dígitos, 3 intentos y recordar el dispositivo 30 días.
    config: { vigencia_min: 5, digitos: 6, intentos: 3, recordar_dispositivo_dias: 30 },
  },
  {
    tipo: 'emifast',
    de_aseguradora: true,
    activa: false,
    // RN-INT-13: retorno diario a las 23:59.
    config: { url_base: null, hora_retorno: '23:59' },
  },
];
