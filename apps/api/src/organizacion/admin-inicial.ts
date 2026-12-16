import {
  MENSAJE_CORREO_INVALIDO,
  normalizarApellido,
  normalizarCelular,
  normalizarCorreo,
  normalizarDocumento,
  normalizarNombres,
  type Resultado,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import type { ErrorDeCampo } from '../comun/error-api.js';
import type { AdminInicial } from './alta-empresa.js';

/** RN-ORG-08 · el formulario se envió sin los datos del admin inicial (CP-ORG-10). */
export const MENSAJE_FALTA_ADMIN = 'Ingresa los datos del admin inicial.';

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * RN-ORG-08 · datos del admin inicial de POST /empresas y de «Nombrar admin»
 * (POST /empresas/{id}/admin): RN-USR-01 (documento), RN-USR-02 (nombres y apellidos), RN-USR-03
 * (correo, obligatorio porque la invitación sale por correo) y RN-USR-04 (celular opcional). Devuelve
 * todos los errores por campo a la vez; `prefijo` es «admin.» cuando van dentro del alta.
 */
export function validarAdminInicial(
  entrada: unknown,
  prefijo = '',
): { datos: AdminInicial | null; errores: ErrorDeCampo[] } {
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) {
    return {
      datos: null,
      errores: [
        {
          campo: prefijo.replace(/\.$/, '') || 'admin',
          codigo: 'RN-ORG-08',
          mensaje: MENSAJE_FALTA_ADMIN,
        },
      ],
    };
  }
  const a = entrada as Record<string, unknown>;
  const errores: ErrorDeCampo[] = [];
  const campo = <T>(nombre: string, r: Resultado<T>): T | null => {
    if (r.ok) return r.valor;
    errores.push({ campo: `${prefijo}${nombre}`, codigo: r.error.regla, mensaje: r.error.mensaje });
    return null;
  };
  const tipo = (TIPOS_DOCUMENTO as readonly string[]).includes(texto(a.tipo_documento))
    ? (texto(a.tipo_documento) as TipoDocumento)
    : null;
  if (tipo === null) {
    errores.push({
      campo: `${prefijo}tipo_documento`,
      codigo: 'RN-USR-01',
      mensaje: 'Elige DNI, CE o pasaporte.',
    });
  }
  const nro =
    tipo === null
      ? null
      : campo('nro_documento', normalizarDocumento(tipo, texto(a.nro_documento)));
  const nombres = campo('nombres', normalizarNombres(texto(a.nombres)));
  const paterno = campo('apellido_paterno', normalizarApellido(texto(a.apellido_paterno)));
  const materno =
    texto(a.apellido_materno) === ''
      ? null
      : campo('apellido_materno', normalizarApellido(texto(a.apellido_materno)));
  let email: string | null = null;
  if (texto(a.email) === '') {
    errores.push({
      campo: `${prefijo}email`,
      codigo: 'RN-USR-03',
      mensaje: MENSAJE_CORREO_INVALIDO,
    });
  } else {
    email = campo('email', normalizarCorreo(texto(a.email)));
  }
  const celular =
    texto(a.celular) === '' ? null : campo('celular', normalizarCelular(texto(a.celular)));

  if (
    errores.length > 0 ||
    tipo === null ||
    nro === null ||
    nombres === null ||
    paterno === null ||
    email === null
  ) {
    return { datos: null, errores };
  }
  return {
    datos: {
      tipo_documento: tipo,
      nro_documento: nro,
      nombres,
      apellido_paterno: paterno,
      apellido_materno: materno,
      email,
      celular,
    },
    errores,
  };
}
