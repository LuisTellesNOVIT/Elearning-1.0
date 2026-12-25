import type { TransaccionPrisma } from '@novit/db';
import {
  type EstadoRuta,
  mensajePrimeroApruebaVarios,
  prerrequisitosPendientes,
  type TipoAsignacion,
} from '@novit/reglas';
import { conflicto } from '../comun/errores-negocio.js';

/**
 * RN-RUT-04 (P-109, #208): bloqueo por prerrequisito en la API. Lo usan Mis cursos, el catálogo, el
 * detalle del curso, la lección, el progreso, los intentos y la autoinscripción, y lo reutiliza Mis
 * rutas (HU-T11, #85). Corre dentro de la transacción con la RLS de quien consulta: el trabajador
 * solo ve las rutas de su empresa.
 *
 * - Se aplica a quien tiene asignada, por cualquier vía (puesto, área, sede o persona), una ruta
 *   activa en la que el curso tiene prerrequisito. Si el curso está en dos rutas, se exigen todos.
 * - Cuenta como aprobado haber tenido alguna vez una matrícula aprobado o vencido del curso previo.
 * - Se calcula en cada consulta: al aprobar el curso previo el bloqueo se levanta en el momento.
 */

export interface Bloqueo {
  bloqueado: boolean;
  mensaje: string | null;
}

export const SIN_BLOQUEO: Bloqueo = Object.freeze({ bloqueado: false, mensaje: null });

/** Curso de una ruta asignada, en su orden. */
export interface CursoDeRutaAsignada {
  curso_id: string;
  orden: number;
  prerrequisito_curso_id: string | null;
}

/** Ruta activa asignada al trabajador (RN-RUT-02), con sus cursos en orden. */
export interface RutaDelTrabajador {
  id: string;
  nombre: string;
  descripcion: string | null;
  estado: EstadoRuta;
  /** Primera asignación que lo alcanza (la más antigua). */
  asignada_en: Date;
  cursos: CursoDeRutaAsignada[];
}

/** Datos del usuario que deciden qué asignaciones lo alcanzan (P-110, #209). */
export interface UsuarioDeRuta {
  id: string;
  empresa_id: string | null;
  puesto_id: string | null;
  area_id: string | null;
  sede_id: string | null;
}

/** Condiciones de `ruta_asignacion` que alcanzan al usuario por su puesto, área, sede o persona. */
export function asignacionesDe(u: UsuarioDeRuta): { tipo: TipoAsignacion; objetivo_id: string }[] {
  const vias: { tipo: TipoAsignacion; objetivo_id: string }[] = [
    { tipo: 'usuario', objetivo_id: u.id },
  ];
  if (u.puesto_id !== null) vias.push({ tipo: 'puesto', objetivo_id: u.puesto_id });
  if (u.area_id !== null) vias.push({ tipo: 'area', objetivo_id: u.area_id });
  if (u.sede_id !== null) vias.push({ tipo: 'sede', objetivo_id: u.sede_id });
  return vias;
}

/**
 * Rutas activas asignadas al usuario, por cualquier vía, sin repetir y en el orden en que se le
 * asignaron. Las archivadas y en borrador no cuentan (P-111, #210).
 */
export async function rutasActivasDe(
  tx: TransaccionPrisma,
  usuarioId: string,
): Promise<RutaDelTrabajador[]> {
  const usuario = await tx.usuario.findFirst({
    where: { id: usuarioId, eliminado_en: null },
    select: { id: true, empresa_id: true, puesto_id: true, area_id: true, sede_id: true },
  });
  if (usuario?.empresa_id == null) return [];
  const asignaciones = await tx.rutaAsignacion.findMany({
    where: {
      ruta: { empresa_id: usuario.empresa_id, estado: 'activa' },
      OR: asignacionesDe(usuario),
    },
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: {
      creado_en: true,
      ruta: {
        select: {
          id: true,
          nombre: true,
          descripcion: true,
          estado: true,
          cursos: {
            orderBy: { orden: 'asc' },
            select: { curso_id: true, orden: true, prerrequisito_curso_id: true },
          },
        },
      },
    },
  });
  const rutas = new Map<string, RutaDelTrabajador>();
  for (const a of asignaciones) {
    if (rutas.has(a.ruta.id)) continue;
    rutas.set(a.ruta.id, { ...a.ruta, asignada_en: a.creado_en });
  }
  return [...rutas.values()];
}

/**
 * «Recomendados para tu puesto» (T-85 #440; P-178 #433, punto 8; RN-RUT-05): los cursos de las rutas
 * activas asignadas al puesto del usuario, sin repetir, en el orden de las asignaciones y, dentro de
 * cada ruta, en su orden. No cuentan las rutas asignadas a su área, a su sede o a su persona.
 */
export async function cursosDeRutasDelPuesto(
  tx: TransaccionPrisma,
  usuarioId: string,
): Promise<string[]> {
  const usuario = await tx.usuario.findFirst({
    where: { id: usuarioId, eliminado_en: null },
    select: { empresa_id: true, puesto_id: true },
  });
  if (usuario?.empresa_id == null || usuario.puesto_id === null) return [];
  const asignaciones = await tx.rutaAsignacion.findMany({
    where: {
      tipo: 'puesto',
      objetivo_id: usuario.puesto_id,
      ruta: { empresa_id: usuario.empresa_id, estado: 'activa' },
    },
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: {
      ruta: { select: { cursos: { orderBy: { orden: 'asc' }, select: { curso_id: true } } } },
    },
  });
  return [...new Set(asignaciones.flatMap((a) => a.ruta.cursos.map((c) => c.curso_id)))];
}

/** Cursos con alguna matrícula aprobado o vencido del usuario (RN-RUT-04, P-109 #208). */
export async function cursosAprobadosDe(
  tx: TransaccionPrisma,
  usuarioId: string,
): Promise<Set<string>> {
  const filas = await tx.matricula.findMany({
    where: { usuario_id: usuarioId, estado: { in: ['aprobado', 'vencido'] } },
    select: { curso_id: true },
    distinct: ['curso_id'],
  });
  return new Set(filas.map((f) => f.curso_id));
}

/**
 * Bloqueo de cada curso pedido para el usuario. Con las rutas y los aprobados ya leídos (Mis rutas
 * los necesita también) se pueden pasar para no leerlos otra vez.
 *
 * `tras_reinicio` (RN-PRO-11, T-162): solo fuera de producción. El curso que el trabajador reinició
 * queda abierto, y un curso previo que ya había aprobado sigue contando aunque lo haya reiniciado.
 */
export async function bloqueosDe(
  tx: TransaccionPrisma,
  usuarioId: string,
  cursoIds: readonly string[],
  opciones: {
    tras_reinicio: boolean;
    leidos?: { rutas: readonly RutaDelTrabajador[]; aprobados: ReadonlySet<string> };
  },
): Promise<Map<string, Bloqueo>> {
  const resultado = new Map<string, Bloqueo>(cursoIds.map((id) => [id, SIN_BLOQUEO]));
  if (cursoIds.length === 0) return resultado;
  const { leidos } = opciones;
  const rutas = leidos?.rutas ?? (await rutasActivasDe(tx, usuarioId));
  const conPrerrequisito = rutas.some((r) =>
    r.cursos.some((c) => c.prerrequisito_curso_id !== null && cursoIds.includes(c.curso_id)),
  );
  if (!conPrerrequisito) return resultado;
  const aprobados = new Set(leidos?.aprobados ?? (await cursosAprobadosDe(tx, usuarioId)));
  const abiertos = new Set<string>();
  if (opciones.tras_reinicio) {
    const cerradas = await tx.matricula.findMany({
      where: { usuario_id: usuarioId, estado: 'cerrado' },
      select: { curso_id: true, nota_final: true, nota_minima: true },
    });
    for (const m of cerradas) {
      abiertos.add(m.curso_id);
      if (m.nota_final !== null && m.nota_final.gte(m.nota_minima)) aprobados.add(m.curso_id);
    }
  }
  const pendientes = new Map<string, string[]>();
  for (const id of new Set(cursoIds)) {
    if (abiertos.has(id)) continue;
    const faltan = prerrequisitosPendientes(id, rutas, aprobados);
    if (faltan.length > 0) pendientes.set(id, faltan);
  }
  if (pendientes.size === 0) return resultado;
  const titulos = new Map(
    (
      await tx.curso.findMany({
        where: { id: { in: [...new Set([...pendientes.values()].flat())] } },
        select: { id: true, titulo: true },
      })
    ).map((c) => [c.id, c.titulo]),
  );
  for (const [id, faltan] of pendientes) {
    resultado.set(id, {
      bloqueado: true,
      mensaje: mensajePrimeroApruebaVarios(faltan.map((p) => titulos.get(p) ?? 'el curso previo')),
    });
  }
  return resultado;
}

/** Bloqueo de un curso para el usuario. */
export async function bloqueoDe(
  tx: TransaccionPrisma,
  usuarioId: string,
  cursoId: string,
  opciones: { tras_reinicio: boolean },
): Promise<Bloqueo> {
  return (await bloqueosDe(tx, usuarioId, [cursoId], opciones)).get(cursoId) ?? SIN_BLOQUEO;
}

/**
 * RN-RUT-04: GET de la lección, PUT …/progreso, POST /intentos y POST /me/matriculas de un curso
 * bloqueado responden 409 CONFLICTO «Primero aprueba {título del curso previo}.» (decisión #168).
 */
export async function exigirSinPrerrequisitos(
  tx: TransaccionPrisma,
  usuarioId: string,
  cursoId: string,
  opciones: { tras_reinicio: boolean },
): Promise<void> {
  const bloqueo = await bloqueoDe(tx, usuarioId, cursoId, opciones);
  if (bloqueo.bloqueado) throw conflicto(bloqueo.mensaje ?? mensajePrimeroApruebaVarios([]));
}
