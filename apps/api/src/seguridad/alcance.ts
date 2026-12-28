import { HttpStatus } from '@nestjs/common';
import type { ContextoRls } from '@novit/db';
import { ErrorApi } from '../comun/error-api.js';
import type { AlcanceSolicitud } from './sesion.js';

/** 403 SIN_PERMISO (RN-SEG-08, decisión #9). */
export const sinPermiso = (): ErrorApi =>
  new ErrorApi('SIN_PERMISO', 'No tienes permiso para realizar esta acción.', HttpStatus.FORBIDDEN);

/**
 * 404 NO_ENCONTRADO, igual para un registro inexistente y para uno fuera del alcance: no revela
 * que existe (RN-SEG-08, RN-ORG-02, CP-SEG-09, decisión #9).
 */
export const noEncontrado = (): ErrorApi =>
  new ErrorApi('NO_ENCONTRADO', 'El recurso no existe.', HttpStatus.NOT_FOUND);

/** Datos de un registro que deciden su alcance. */
export interface RegistroConAlcance {
  empresa_id: string | null;
  /** Aseguradora de la empresa del registro; necesaria para el alcance «aseguradora». */
  aseguradora_id?: string | null;
  sede_id?: string | null;
  /** Dueño del registro; necesario para el alcance «propio». */
  usuario_id?: string | null;
}

/** RN-SEG-08: ¿el registro está dentro del alcance? */
export function estaEnAlcance(alcance: AlcanceSolicitud, registro: RegistroConAlcance): boolean {
  switch (alcance.alcance) {
    case 'todo':
      // T-173 (#626): con una compañía elegida, un registro de otra es ajeno. Si el registro no trae su
      // aseguradora, la RLS ya la comprobó.
      return (
        alcance.solo_marca !== true ||
        registro.aseguradora_id == null ||
        registro.aseguradora_id === alcance.marca?.id
      );
    case 'aseguradora':
      return (
        registro.aseguradora_id !== undefined &&
        registro.aseguradora_id !== null &&
        registro.aseguradora_id === alcance.aseguradora_id
      );
    case 'empresa':
      return registro.empresa_id !== null && registro.empresa_id === alcance.empresa_id;
    case 'sede':
      return (
        registro.empresa_id !== null &&
        registro.empresa_id === alcance.empresa_id &&
        registro.sede_id !== undefined &&
        registro.sede_id !== null &&
        alcance.sedes.includes(registro.sede_id)
      );
    case 'propio':
      return (
        registro.empresa_id !== null &&
        registro.empresa_id === alcance.empresa_id &&
        registro.usuario_id !== undefined &&
        registro.usuario_id === alcance.usuario_id
      );
  }
}

/** Devuelve el registro si existe y está en el alcance; si no, 404 NO_ENCONTRADO. */
export function exigirEnAlcance<T extends RegistroConAlcance>(
  alcance: AlcanceSolicitud,
  registro: T | null | undefined,
): T {
  if (registro === null || registro === undefined || !estaEnAlcance(alcance, registro)) {
    throw noEncontrado();
  }
  return registro;
}

/** Condición `where` de Prisma que limita una consulta al alcance. */
export type FiltroAlcance = Record<string, unknown>;

/**
 * RN-SEG-08: filtro para tablas con empresa_id. `campoSede` y `campoUsuario` nombran las columnas de
 * sede y de dueño (en `usuario` el dueño es `id`). En el alcance «aseguradora» filtra por la
 * relación `empresa`.
 */
export function filtroDeAlcance(
  alcance: AlcanceSolicitud,
  campos: { campoSede?: string; campoUsuario?: string } = {},
): FiltroAlcance {
  const { campoSede = 'sede_id', campoUsuario = 'usuario_id' } = campos;
  switch (alcance.alcance) {
    case 'todo':
      return {};
    case 'aseguradora':
      return { empresa: { aseguradora_id: alcance.aseguradora_id } };
    case 'empresa':
      return { empresa_id: alcance.empresa_id };
    case 'sede':
      return { empresa_id: alcance.empresa_id, [campoSede]: { in: alcance.sedes } };
    case 'propio':
      return { empresa_id: alcance.empresa_id, [campoUsuario]: alcance.usuario_id };
  }
}

/**
 * Contexto de la RLS para `ejecutarConAlcance` (@novit/db). La base aísla por empresa y por
 * aseguradora; «sede» y «propio» son «empresa» en la base y los afina el filtro de la API. Desde la
 * etapa 3 (T-25 #223) el contexto lleva además las sedes del supervisor y la marca de «propio»: solo
 * las leen las políticas de Activación y de los envíos de encuesta, como segunda barrera.
 */
export function contextoRls(alcance: AlcanceSolicitud): ContextoRls {
  const base = { usuarioId: alcance.usuario_id };
  switch (alcance.alcance) {
    case 'todo':
      // T-173 (#626): lo que lee el superadmin es de una sola compañía; lo garantiza la base.
      return alcance.solo_marca === true && alcance.marca !== undefined
        ? { ...base, nivel: 'aseguradora', aseguradoraId: alcance.marca.id }
        : { ...base, nivel: 'todo' };
    case 'aseguradora':
      return { ...base, nivel: 'aseguradora', aseguradoraId: alcance.aseguradora_id };
    case 'empresa':
      return { ...base, nivel: 'empresa', empresaId: alcance.empresa_id };
    case 'sede':
      return { ...base, nivel: 'empresa', empresaId: alcance.empresa_id, sedes: alcance.sedes };
    case 'propio':
      return { ...base, nivel: 'empresa', empresaId: alcance.empresa_id, propio: true };
  }
}
