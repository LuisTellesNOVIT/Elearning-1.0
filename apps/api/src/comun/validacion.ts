import { HttpStatus, ValidationPipe, type ValidationError } from '@nestjs/common';
import { ErrorApi, type ErrorDeCampo } from './error-api.js';

/** Textos en inglés que class-validator y ValidationPipe usan si el DTO no define `message`. */
const MENSAJE_EN_INGLES =
  /\b(must|should|is not|allowed date for|Validation failed|an unknown value)\b/;

const MENSAJE_POR_CODIGO: Record<string, string> = {
  whitelistValidation: 'Este campo no está permitido.',
  nestedValidation: 'Debe ser un objeto o una lista.',
  isObject: 'Debe ser un objeto.',
};

/**
 * Respeta el mensaje del DTO y reemplaza los textos por defecto en inglés. El genérico es
 * una red de seguridad: cada DTO debe definir el mensaje exacto de su RN.
 */
export function mensajeEnEspanol(codigo: string, mensaje: string): string {
  if (!MENSAJE_EN_INGLES.test(mensaje)) return mensaje;
  return MENSAJE_POR_CODIGO[codigo] ?? 'El valor no es válido.';
}

function aplanar(errores: ValidationError[], prefijo = ''): ErrorDeCampo[] {
  return errores.flatMap((e) => {
    const campo = prefijo ? `${prefijo}.${e.property}` : e.property;
    const propios = Object.entries(e.constraints ?? {}).map(([codigo, mensaje]) => ({
      campo,
      codigo,
      mensaje: mensajeEnEspanol(codigo, mensaje),
    }));
    return [...propios, ...aplanar(e.children ?? [], campo)];
  });
}

/** Valida los DTO (class-validator) y responde 422 VALIDACION con `fields`. */
export function crearValidacionGlobal(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errores) =>
      new ErrorApi(
        'VALIDACION',
        'Hay campos inválidos.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        aplanar(errores),
      ),
  });
}
