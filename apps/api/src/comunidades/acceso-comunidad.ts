import { HttpStatus } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import { MENSAJES_COMUNIDAD, TIPOS_PUBLICACION, puedePublicarTipo } from '@novit/reglas';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto } from '../comun/errores-negocio.js';
import { noEncontrado } from '../seguridad/alcance.js';
import { cursoReservado, politicaDe } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';

export const SELECCION_COMUNIDAD = {
  id: true,
  empresa_id: true,
  nombre: true,
  descripcion: true,
  tipo: true,
  sede_id: true,
  curso_id: true,
  abierta: true,
  estado: true,
  archivada_en: true,
  sede: { select: { id: true, nombre: true } },
  curso: { select: { id: true, titulo: true } },
} as const;

export interface FilaComunidad {
  id: string;
  empresa_id: string;
  nombre: string;
  descripcion: string | null;
  tipo: 'tema' | 'sede' | 'curso';
  sede_id: string | null;
  curso_id: string | null;
  abierta: boolean;
  estado: 'activa' | 'archivada';
  archivada_en: Date | null;
  sede: { id: string; nombre: string } | null;
  curso: { id: string; titulo: string } | null;
}

const leerComunidad = (tx: TransaccionPrisma, id: string): Promise<FilaComunidad | null> =>
  tx.comunidad.findUnique({ where: { id }, select: SELECCION_COMUNIDAD });

/**
 * Lo que la persona de la sesión puede hacer en una comunidad (RN-COM-02, RN-COM-03, RN-COM-07,
 * RN-COM-09; decisiones #44, #112 y #113; P-132 #253 y P-158 #322):
 * - admin_empresa (alcance «empresa»): ve y administra todas las de su empresa y publica en ellas;
 * - supervisor: modera las de tipo sede de las sedes de sus roles (usuario_rol.sede_id), aunque no
 *   sea miembro; en las demás es un miembro más, salvo que lo nombren moderador;
 * - trabajador (o supervisor) nombrado moderador: modera las comunidades donde lo es.
 */
export interface AccesoComunidad {
  comunidad: FilaComunidad;
  esAdmin: boolean;
  supervisa: boolean;
  rolMiembro: 'miembro' | 'moderador' | null;
  modera: boolean;
  /** Puede publicar y participar: miembro, admin o supervisor de la sede. */
  participa: boolean;
}

export const esAdminEmpresa = (alcance: AlcanceSolicitud): boolean => alcance.alcance === 'empresa';

export const supervisaComunidad = (
  alcance: AlcanceSolicitud,
  c: { tipo: string; sede_id: string | null },
): boolean => c.tipo === 'sede' && c.sede_id !== null && alcance.sedes.includes(c.sede_id);

/** Calcula el acceso a una comunidad que la RLS ya dejó leer. */
export async function accesoA(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  comunidad: FilaComunidad,
): Promise<AccesoComunidad> {
  const miembro = await tx.miembroComunidad.findUnique({
    where: {
      comunidad_id_usuario_id: { comunidad_id: comunidad.id, usuario_id: alcance.usuario_id },
    },
    select: { rol: true },
  });
  // RN-SEG-15: quién participa en la comunidad de un curso reservado dice quién lo lleva.
  if (
    comunidad.curso_id !== null &&
    cursoReservado(await politicaDe(tx, alcance), comunidad.curso_id)
  ) {
    return {
      comunidad,
      esAdmin: false,
      supervisa: false,
      rolMiembro: null,
      modera: false,
      participa: false,
    };
  }
  const esAdmin = esAdminEmpresa(alcance) && comunidad.empresa_id === alcance.empresa_id;
  const supervisa = supervisaComunidad(alcance, comunidad);
  const rolMiembro = miembro?.rol ?? null;
  const modera = esAdmin || supervisa || rolMiembro === 'moderador';
  return {
    comunidad,
    esAdmin,
    supervisa,
    rolMiembro,
    modera,
    participa: modera || rolMiembro !== null,
  };
}

/**
 * Comunidad a la vista de la persona (la RLS filtra empresa, membresía y archivadas). Si no la ve,
 * 404 NO_ENCONTRADO sin revelar que existe (decisión #9).
 */
export async function comunidadVisible(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  id: string,
): Promise<AccesoComunidad> {
  const c = await leerComunidad(tx, id);
  if (c === null || c.empresa_id !== alcance.empresa_id) throw noEncontrado();
  const acceso = await accesoA(tx, alcance, c);
  if (!acceso.participa) throw noEncontrado();
  return acceso;
}

/** RN-COM-09 (decisión #112): en una comunidad archivada no se escribe. */
export function exigirActiva(acceso: AccesoComunidad): void {
  if (acceso.comunidad.estado === 'archivada') throw conflicto(MENSAJES_COMUNIDAD.archivada);
}

/** RN-COM-02: los tipos que puede publicar. */
export const tiposPermitidos = (acceso: AccesoComunidad): string[] =>
  acceso.participa && acceso.comunidad.estado === 'activa'
    ? TIPOS_PUBLICACION.filter((t) => puedePublicarTipo(t, acceso.modera))
    : [];

export const sinPermisoComunidad = (mensaje = 'No tienes permiso para esta acción.'): ErrorApi =>
  new ErrorApi('SIN_PERMISO', mensaje, HttpStatus.FORBIDDEN);

/** «Norma Quispe» y «NQ». */
export const nombreDe = (u: { nombres: string; apellido_paterno: string }): string =>
  `${u.nombres.split(' ')[0] ?? u.nombres} ${u.apellido_paterno}`.trim();

export const inicialesDe = (u: { nombres: string; apellido_paterno: string }): string =>
  `${u.nombres.trim().charAt(0)}${u.apellido_paterno.trim().charAt(0)}`.toUpperCase();

/** Cómo se nombra a un familiar ante la empresa cliente del titular (RN-SEG-15). */
export const FAMILIAR = 'Familiar de un trabajador';

/** De estas personas, las que quien consulta no puede ver con nombre. */
export async function sinNombre(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0 || (await politicaDe(tx, alcance)).nivel !== 'cantidades') return new Set();
  const filas = await tx.usuario.findMany({
    where: { id: { in: [...ids], not: alcance.usuario_id }, titular_id: { not: null } },
    select: { id: true },
  });
  return new Set(filas.map((u) => u.id));
}

/** Autor con su nombre o, si no se puede mostrar, sin nombre, iniciales ni foto. */
export const autorVisible = <
  T extends { id: string; nombre: string; iniciales: string; foto_url: string | null },
>(
  autor: T,
  ocultos: ReadonlySet<string>,
): T =>
  ocultos.has(autor.id) ? { ...autor, nombre: FAMILIAR, iniciales: 'F', foto_url: null } : autor;
