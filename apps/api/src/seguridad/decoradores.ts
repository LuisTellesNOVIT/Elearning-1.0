import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { ClavePermiso, RolSistema } from '@novit/reglas';
import type { AlcanceSolicitud, SolicitudConSesion } from './sesion.js';

export const META_PUBLICO = 'novit:publico';
export const META_PERMISO = 'novit:permiso';
export const META_ROLES = 'novit:roles';
export const META_CAMBIO_PENDIENTE = 'novit:cambio-pendiente';

export const META_SIN_MARCA = 'novit:sin-marca';
export const META_SOLO_MARCA = 'novit:solo-marca';

/** T-173 (#626): lo propio de NOVIT o de la cuenta, que no es de ninguna compañía. */
export const SinMarca = (): MethodDecorator & ClassDecorator => SetMetadata(META_SIN_MARCA, true);

/** T-173 (#626): un POST que solo lee (exportar): el superadmin exporta una sola compañía. */
export const SoloMarca = (): MethodDecorator => SetMetadata(META_SOLO_MARCA, true);

/** Ruta sin sesión (salud, activación, enlaces firmados…). Todo lo demás exige sesión. */
export const Publico = (): MethodDecorator & ClassDecorator => SetMetadata(META_PUBLICO, true);

const respuestasProtegidas = () =>
  applyDecorators(
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO: falta la sesión o venció.' }),
    ApiForbiddenResponse({
      description: 'SIN_PERMISO: el rol no tiene permiso para la función (RN-SEG-08).',
    }),
    ApiNotFoundResponse({
      description: 'NO_ENCONTRADO: no existe o está fuera del alcance del usuario (decisión #9).',
    }),
  );

/**
 * Ruta que exige una clave de la matriz de permisos (05, sección 4). El alcance sale de los roles
 * del usuario que conceden esa clave (RN-SEG-08).
 */
export const RequierePermiso = (permiso: ClavePermiso): MethodDecorator & ClassDecorator =>
  applyDecorators(SetMetadata(META_PERMISO, permiso), respuestasProtegidas());

/** Ruta sin clave de permiso, permitida a ciertos roles con su alcance propio (05, sección 4). */
export const RequiereRol = (...roles: RolSistema[]): MethodDecorator & ClassDecorator =>
  applyDecorators(SetMetadata(META_ROLES, roles), respuestasProtegidas());

/**
 * Ruta que acepta una sesión con la contraseña por cambiar (primer ingreso, #59): GET /me,
 * POST /me/password y POST /auth/logout. Las demás responden 403 (pregunta #130, punto 1).
 */
export const PermiteCambioPendiente = (): MethodDecorator & ClassDecorator =>
  SetMetadata(META_CAMBIO_PENDIENTE, true);

/** Alcance calculado por el guard para la solicitud. */
export const AlcanceActual = createParamDecorator(
  (_dato: unknown, contexto: ExecutionContext): AlcanceSolicitud => {
    const alcance = contexto.switchToHttp().getRequest<SolicitudConSesion>().alcance;
    // Solo pasa si la ruta no declara permiso ni rol y aun así usa el decorador: error de programación.
    if (alcance === undefined) throw new Error('La ruta usa @AlcanceActual sin permiso ni rol.');
    return alcance;
  },
);
