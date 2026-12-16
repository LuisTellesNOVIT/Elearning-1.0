import { ValidateBy, type ValidationOptions } from 'class-validator';

/**
 * Fecha de calendario AAAA-MM-DD que existe: 2026-13-45, 2026-00-10 o 2027-02-30 no. Los filtros por
 * día la convierten después en instantes de Lima; una fecha imposible llegaba ahí como Invalid Date
 * y respondía 500 (#359). Con este validador responde 422 VALIDACION con el mensaje del DTO.
 */
export function esFechaCalendario(valor: unknown): boolean {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(valor);
}

/** Decorador de DTO: el campo es una fecha AAAA-MM-DD que existe (#359). */
export function EsFechaCalendario(
  mensaje: string,
  opciones?: ValidationOptions,
): PropertyDecorator {
  return ValidateBy(
    {
      name: 'esFechaCalendario',
      validator: { validate: esFechaCalendario, defaultMessage: () => mensaje },
    },
    opciones,
  );
}
