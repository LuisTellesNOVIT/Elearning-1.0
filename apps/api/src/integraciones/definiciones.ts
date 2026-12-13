import {
  MENSAJES_INTEGRACION,
  PARAMETROS_TOKEN,
  type TipoIntegracion,
  validarParametrosToken,
} from '@novit/reglas';
import type { ErrorDeCampo } from '../comun/error-api.js';

/**
 * Lo que la consola muestra y edita de cada integración (DF §6.4, prototipo «Integraciones»):
 * nombre, descripción y los parámetros no secretos de `integracion.config` con su validación.
 */
export interface CampoConfig {
  clave: string;
  etiqueta: string;
  tipo: 'texto' | 'numero' | 'correo' | 'url';
  editable: boolean;
  ayuda?: string;
  /** Devuelve el valor normalizado o el mensaje de error. */
  validar?: (valor: unknown) => { ok: true; valor: unknown } | { ok: false; mensaje: string };
}

export interface DefinicionIntegracion {
  nombre: string;
  descripcion: string;
  campos: readonly CampoConfig[];
  tituloFlujos: string;
}

const CORREO = /^[^\s@<>"]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

function texto(mensaje: string, patron: RegExp, maximo = 200): NonNullable<CampoConfig['validar']> {
  return (v) => {
    if (v === null || v === '') return { ok: true, valor: null };
    if (typeof v !== 'string' || v.trim().length > maximo || !patron.test(v.trim())) {
      return { ok: false, mensaje };
    }
    return { ok: true, valor: v.trim() };
  };
}

const correoValido = (mensaje: string) => texto(mensaje, CORREO, 120);

export const DEFINICIONES: Record<TipoIntegracion, DefinicionIntegracion> = {
  correo: {
    nombre: 'Correo electrónico',
    descripcion:
      'Envía los correos de la plataforma: invitaciones, códigos de verificación, recuperación de contraseña, certificados, avisos de vencimiento y reportes.',
    campos: [
      {
        clave: 'remitente_administrador',
        etiqueta: 'Remitente para administradores',
        tipo: 'correo',
        editable: true,
        ayuda: 'Avisos a administradores e internos (RN-NOT-06).',
        validar: correoValido('Escribe un correo válido para el remitente.'),
      },
      {
        clave: 'remitente_trabajador',
        etiqueta: 'Remitente para trabajadores',
        tipo: 'texto',
        editable: true,
        ayuda: '«no-responder@{dominio_portal}» usa el dominio del portal de cada aseguradora.',
        validar: (v) => {
          if (v === 'no-responder@{dominio_portal}') return { ok: true, valor: v };
          return correoValido(
            'Escribe un correo válido o «no-responder@{dominio_portal}» para el remitente.',
          )(v);
        },
      },
      {
        clave: 'selector_dkim',
        etiqueta: 'Selector DKIM',
        tipo: 'texto',
        editable: true,
        ayuda: 'Resend usa «resend».',
        validar: texto(
          'El selector DKIM solo lleva letras, números y guiones.',
          /^[a-z0-9-]{1,63}$/i,
        ),
      },
    ],
    tituloFlujos: 'Mensajes que envía',
  },
  whatsapp: {
    nombre: 'WhatsApp Business',
    descripcion:
      'Mensajes por WhatsApp a quien aceptó recibirlos. Solo plantillas aprobadas por Meta; si un WhatsApp no puede salir, el aviso va por correo.',
    campos: [
      {
        clave: 'numero',
        etiqueta: 'Número de negocio',
        tipo: 'texto',
        editable: true,
        validar: texto(
          'Escribe el número con código de país, p. ej. +51 1 640 2200.',
          /^\+\d[\d ]{6,18}$/,
          20,
        ),
      },
      {
        clave: 'numero_id',
        etiqueta: 'ID del número en Meta',
        tipo: 'texto',
        editable: true,
        validar: texto('El ID del número solo lleva dígitos.', /^\d{5,30}$/, 30),
      },
      {
        clave: 'waba_id',
        etiqueta: 'ID de la cuenta (WABA)',
        tipo: 'texto',
        editable: true,
        validar: texto('El ID de la cuenta solo lleva dígitos.', /^\d{5,30}$/, 30),
      },
    ],
    tituloFlujos: 'Plantillas de WhatsApp',
  },
  emifast: {
    nombre: 'Emifast',
    descripcion:
      'Conecta NOVIT Learning con Emifast: recibe empresas y trabajadores asegurados con SCTR y devuelve certificados y cumplimiento SST. La sincronización llega con la API de Emifast.',
    campos: [
      {
        clave: 'url_base',
        etiqueta: 'URL de la API',
        tipo: 'url',
        editable: true,
        validar: texto(
          'Escribe una URL https válida.',
          /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[^\s]*)?$/i,
          200,
        ),
      },
      {
        clave: 'client_id',
        etiqueta: 'Client ID',
        tipo: 'texto',
        editable: true,
        validar: texto(
          'El client ID lleva de 3 a 80 letras, números, puntos, guiones o guiones bajos.',
          /^[A-Za-z0-9._-]{3,80}$/,
          80,
        ),
      },
      {
        // RN-INT-13 (P-121 #220): webhooks salientes de los retornos a Emifast.
        clave: 'webhook_url',
        etiqueta: 'URL de retorno (webhook)',
        tipo: 'url',
        editable: true,
        validar: texto(
          'Escribe una URL https válida.',
          /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[^\s]*)?$/i,
          200,
        ),
      },
      { clave: 'hora_retorno', etiqueta: 'Retorno diario', tipo: 'texto', editable: false },
    ],
    tituloFlujos: 'Qué se sincroniza',
  },
  token_2fa: {
    nombre: 'Token de seguridad',
    descripcion:
      'Código de un solo uso al iniciar sesión, además de la contraseña. En la etapa 2 sale por correo; el superadmin usa su app autenticadora.',
    campos: [
      {
        clave: 'vigencia_min',
        etiqueta: 'Vigencia del código (minutos)',
        tipo: 'numero',
        editable: true,
        ayuda: 'De 3 a 10 minutos.',
        validar: (v) => {
          const r = validarParametrosToken({ vigencia_min: v });
          return r.ok
            ? { ok: true, valor: r.valor.vigencia_min }
            : { ok: false, mensaje: r.error.mensaje };
        },
      },
      {
        clave: 'digitos',
        etiqueta: 'Largo del código (dígitos)',
        tipo: 'numero',
        editable: true,
        ayuda: 'De 6 a 8 dígitos.',
        validar: (v) => {
          const r = validarParametrosToken({ digitos: v });
          return r.ok
            ? { ok: true, valor: r.valor.digitos }
            : { ok: false, mensaje: r.error.mensaje };
        },
      },
      { clave: 'intentos', etiqueta: 'Intentos permitidos', tipo: 'numero', editable: false },
      {
        clave: 'recordar_dispositivo_dias',
        etiqueta: 'Recordar dispositivo (días)',
        tipo: 'numero',
        editable: false,
      },
    ],
    tituloFlujos: 'Quién debe usarlo',
  },
};

/** Valores por defecto de `config` (los de la semilla de T-23 #192). */
export const CONFIG_DEFECTO: Record<TipoIntegracion, Record<string, unknown>> = {
  correo: {
    remitente_trabajador: 'no-responder@{dominio_portal}',
    remitente_administrador: 'notificaciones@novitlearning.pe',
    selector_dkim: 'resend',
  },
  whatsapp: { numero: null, numero_id: null, waba_id: null },
  emifast: { url_base: null, client_id: null, webhook_url: null, hora_retorno: '23:59' },
  token_2fa: {
    vigencia_min: PARAMETROS_TOKEN.vigenciaMin.defecto,
    digitos: PARAMETROS_TOKEN.digitos.defecto,
    intentos: PARAMETROS_TOKEN.intentos,
    recordar_dispositivo_dias: PARAMETROS_TOKEN.recordarDispositivoDias,
  },
};

export function configCompleta(tipo: TipoIntegracion, config: unknown): Record<string, unknown> {
  const guardada =
    typeof config === 'object' && config !== null && !Array.isArray(config)
      ? (config as Record<string, unknown>)
      : {};
  return { ...CONFIG_DEFECTO[tipo], ...guardada };
}

/**
 * Valida los cambios de configuración de un tipo. Devuelve los valores normalizados o los errores
 * por campo (422 VALIDACION). RN-INT-07: un parámetro del token fuera de rango no cambia nada.
 */
export function validarCambiosConfig(
  tipo: TipoIntegracion,
  cambios: Record<string, unknown>,
): { ok: true; valores: Record<string, unknown> } | { ok: false; errores: ErrorDeCampo[] } {
  const definicion = DEFINICIONES[tipo];
  const valores: Record<string, unknown> = {};
  const errores: ErrorDeCampo[] = [];
  for (const [clave, valor] of Object.entries(cambios)) {
    const campo = definicion.campos.find((c) => c.clave === clave);
    if (campo === undefined) {
      errores.push({
        campo: `config.${clave}`,
        codigo: 'RN-INT-01',
        mensaje: 'Ese parámetro no existe en la integración.',
      });
      continue;
    }
    if (!campo.editable || campo.validar === undefined) {
      errores.push({
        campo: `config.${clave}`,
        codigo: tipo === 'token_2fa' ? 'RN-INT-07' : 'RN-INT-01',
        mensaje:
          tipo === 'token_2fa'
            ? MENSAJES_INTEGRACION.parametrosFijos
            : 'Ese parámetro no se edita.',
      });
      continue;
    }
    const r = campo.validar(valor);
    if (!r.ok) {
      errores.push({
        campo: `config.${clave}`,
        codigo: tipo === 'token_2fa' ? 'RN-INT-07' : 'RN-INT-01',
        mensaje: r.mensaje,
      });
      continue;
    }
    valores[clave] = r.valor;
  }
  return errores.length > 0 ? { ok: false, errores } : { ok: true, valores };
}
