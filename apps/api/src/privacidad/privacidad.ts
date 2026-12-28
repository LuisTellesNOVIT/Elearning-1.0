import { HttpStatus } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  cifraPrivada,
  cifrasPorCurso,
  cursosOcultos,
  MENSAJES_PRIVACIDAD,
  MINIMO_PERSONAS,
  nivelPrivacidad,
  type NivelPrivacidad,
  paresDelNivel,
} from '@novit/reglas';
import { ErrorApi } from '../comun/error-api.js';
import { resolverAlcanceReporte } from '../reportes/alcance-reporte.js';
import { cargarCumplimiento, type DatosCumplimiento } from '../reportes/pares-cumplimiento.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { CifrasPrivadasRespuesta } from './privacidad.dto.js';

/**
 * RN-SEG-15 (T-172 #625): privacidad de los cursos de salud. Todo lo que devuelve la API a un gestor,
 * a un asesor o a una empresa cliente pasa por aquí. En `seguros`, y para la administradora y NOVIT,
 * el nivel es `detalle` y no cambia nada.
 */
export interface PoliticaPrivacidad {
  nivel: NivelPrivacidad;
  sensibles: ReadonlySet<string>;
}

export const SIN_RESTRICCION: PoliticaPrivacidad = { nivel: 'detalle', sensibles: new Set() };

/** Los sensibles de las marcas de salud (curso_sensible_de_una_marca: siempre tienen marca). */
export async function cursosSensibles(tx: TransaccionPrisma): Promise<Set<string>> {
  const filas = await tx.curso.findMany({ where: { sensible: true }, select: { id: true } });
  return new Set(filas.map((c) => c.id));
}

/** Nivel de quien consulta, según su alcance y su empresa. */
export async function politicaDe(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
): Promise<PoliticaPrivacidad> {
  if (alcance.empresa_id === null) return SIN_RESTRICCION;
  if (alcance.alcance !== 'empresa' && alcance.alcance !== 'sede') return SIN_RESTRICCION;
  const empresa = await tx.empresa.findUniqueOrThrow({
    where: { id: alcance.empresa_id },
    select: { tipo: true, aseguradora: { select: { tipo: true } } },
  });
  const nivel = nivelPrivacidad({
    alcance: alcance.alcance,
    tipo_aseguradora: empresa.aseguradora.tipo,
    tipo_empresa: empresa.tipo,
  });
  return nivel === 'detalle' ? SIN_RESTRICCION : { nivel, sensibles: await cursosSensibles(tx) };
}

/** Los datos de RN-REP-04 sin lo que no se muestra: ni en el detalle ni en los totales. */
export function restringir(datos: DatosCumplimiento, p: PoliticaPrivacidad): DatosCumplimiento {
  if (p.nivel === 'detalle') return datos;
  const ocultos = cursosOcultos(datos.pares, p.nivel, p.sensibles);
  const familiares = p.nivel === 'cantidades' ? datos.familiares : new Set<string>();
  return {
    ...datos,
    pares: paresDelNivel(datos.pares, p.nivel).filter((x) => !ocultos.has(x.curso_id)),
    usuarios: new Map([...datos.usuarios].filter(([id]) => !familiares.has(id))),
    aprobaciones: datos.aprobaciones.filter(
      (a) => !ocultos.has(a.curso_id) && !familiares.has(a.usuario_id),
    ),
    cursosActivos: datos.cursosActivos.filter((c) => !ocultos.has(c.curso_id)),
  };
}

export interface Privacidad {
  nivel: NivelPrivacidad;
  /** Cursos que no salen en ninguna lista ni total de quien consulta. */
  ocultos: string[];
}

/**
 * Lo mismo para las consultas que no parten de RN-REP-04. En una empresa cliente hay que contar antes
 * quiénes llevan cada curso.
 */
export async function privacidadDe(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
): Promise<Privacidad> {
  const p = await politicaDe(tx, alcance);
  if (p.nivel !== 'cantidades') return { nivel: p.nivel, ocultos: [...p.sensibles] };
  const datos = await cargarCumplimiento(tx, await resolverAlcanceReporte(tx, alcance, undefined));
  return { nivel: p.nivel, ocultos: [...cursosOcultos(datos.pares, p.nivel, p.sensibles)] };
}

/** Condición sobre `curso_id` para no leer los ocultos. */
export const sinOcultos = (p: Privacidad): { curso_id?: { notIn: string[] } } =>
  p.ocultos.length === 0 ? {} : { curso_id: { notIn: p.ocultos } };

/** Una empresa cliente no ve a los familiares de sus trabajadores. */
export const soloTitulares = (nivel: NivelPrivacidad): { titular_id?: null } =>
  nivel === 'cantidades' ? { titular_id: null } : {};

/** ¿Se puede asociar este curso a una persona ante quien consulta? */
export const cursoReservado = (p: PoliticaPrivacidad, cursoId: string | null): boolean =>
  cursoId !== null && (p.nivel === 'cantidades' || p.sensibles.has(cursoId));

/** Cifras por curso que ve quien consulta; undefined si no le aplica. */
export function cifrasPrivadas(
  datos: DatosCumplimiento,
  p: PoliticaPrivacidad,
): CifrasPrivadasRespuesta | undefined {
  if (p.nivel === 'detalle') return undefined;
  const cifras = cifrasPorCurso(datos.pares, p.nivel, p.sensibles);
  const participan = new Set(
    datos.pares.filter((x) => x.familiar === true && x.usuario_activo).map((x) => x.usuario_id),
  );
  return {
    nivel: p.nivel,
    mensaje: p.nivel === 'cantidades' ? MENSAJES_PRIVACIDAD.todos : MENSAJES_PRIVACIDAD.curso,
    cursos: cifras
      .map((c) => ({ ...c, titulo: datos.cursos.get(c.curso_id)?.titulo ?? '' }))
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es')),
    familiares: p.nivel === 'cantidades' ? cifraPrivada(participan.size) : null,
  };
}

/** Solo lo de los cursos con respuestas de 5 personas o más. */
export function conMinimoDePersonas<T extends { curso_id: string; usuario_id: string }>(
  filas: readonly T[],
): T[] {
  const personas = new Map<string, Set<string>>();
  for (const f of filas) {
    personas.set(f.curso_id, (personas.get(f.curso_id) ?? new Set()).add(f.usuario_id));
  }
  return filas.filter((f) => (personas.get(f.curso_id)?.size ?? 0) >= MINIMO_PERSONAS);
}

/** 403 en lo que para una empresa cliente no tiene una versión con solo cantidades. */
export const reservadoALaEmpresa = (mensaje: string = MENSAJES_PRIVACIDAD.noDisponible): ErrorApi =>
  new ErrorApi('SIN_PERMISO', mensaje, HttpStatus.FORBIDDEN);

/** La administradora de la aseguradora y NOVIT no tienen empresa. Con el contexto del sistema. */
export async function esDePlataforma(tx: TransaccionPrisma, usuarioId: string): Promise<boolean> {
  const u = await tx.usuario.findUnique({
    where: { id: usuarioId },
    select: { empresa_id: true },
  });
  return u !== null && u.empresa_id === null;
}
