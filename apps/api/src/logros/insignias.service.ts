import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  type ClaveInsignia,
  ENLACE_LOGROS,
  enUniverso,
  conVocabulario,
  cumpleCurso,
  type HechosInsignias,
  INSIGNIAS,
  insigniasGanadas,
  type ParTrabajadorCurso,
  rachaActual,
  semanaDeLima,
  TIPO_AVISO_INSIGNIA,
  TIPO_AVISO_NIVEL,
  tituloAvisoInsignia,
} from '@novit/reglas';
import { cargarCumplimiento } from '../reportes/pares-cumplimiento.js';
import { cursosAprobadosDe, rutasActivasDe } from '../rutas/prerrequisitos.js';

/** Insignia recién obtenida. */
export interface InsigniaObtenida {
  clave: ClaveInsignia;
  nombre: string;
}

/** Semanas hacia atrás que se leen para medir la racha de la insignia (bastan 6 seguidas). */
const SEMANAS_RACHA_LEIDAS = 8;
const SEMANA_MS = 7 * 86_400_000;
const INTENTO_CALIFICADO = { in: ['enviado', 'expirado'] as ('enviado' | 'expirado')[] };

/**
 * Insignias (HU-T10 #88; RN-LOG-06, RN-LOG-08; P-133 #254, P-159 #323). Funciones sobre la
 * transacción de quien llama, con el contexto del sistema: los hechos de la persona se leen en la
 * base, `insigniasGanadas` (@novit/reglas) decide y el único (usuario_id, insignia_id) asegura que
 * cada insignia se otorgue una sola vez y nunca se quite.
 */
@Injectable()
export class InsigniasService {
  /**
   * Revisa las insignias `claves` de la persona, otorga las que ganó y devuelve las nuevas. Con
   * `avisar` deja el aviso en la campana (RN-LOG-08); el retroactivo no avisa (RN-LOG-07).
   */
  async revisar(
    tx: TransaccionPrisma,
    usuarioId: string,
    claves: readonly ClaveInsignia[],
    o: { ahora: Date; avisar: boolean },
  ): Promise<InsigniaObtenida[]> {
    if (claves.length === 0) return [];
    const hechos = await this.hechos(tx, usuarioId, claves, o.ahora);
    const ganadas = insigniasGanadas(hechos).filter((c) => claves.includes(c));
    return this.otorgar(tx, usuarioId, ganadas, o);
  }

  /** Otorga las insignias (sin duplicar) y, con `avisar`, deja un aviso por cada nueva. */
  async otorgar(
    tx: TransaccionPrisma,
    usuarioId: string,
    claves: readonly ClaveInsignia[],
    o: { ahora: Date; avisar: boolean },
  ): Promise<InsigniaObtenida[]> {
    if (claves.length === 0) return [];
    const catalogo = await tx.insignia.findMany({
      where: { clave: { in: [...claves] } },
      select: { id: true, clave: true, nombre: true },
    });
    const nuevas: InsigniaObtenida[] = [];
    for (const clave of claves) {
      const insignia = catalogo.find((i) => i.clave === clave);
      if (insignia === undefined) continue;
      const r = await tx.insigniaUsuario.createMany({
        data: [{ usuario_id: usuarioId, insignia_id: insignia.id, obtenida_en: o.ahora }],
        skipDuplicates: true,
      });
      if (r.count === 1) nuevas.push({ clave, nombre: insignia.nombre });
    }
    if (o.avisar) {
      await avisar(
        tx,
        usuarioId,
        nuevas.map((n) => ({ tipo: TIPO_AVISO_INSIGNIA, titulo: tituloAvisoInsignia(n.nombre) })),
      );
    }
    return nuevas;
  }

  /** Lee solo los hechos que necesitan las insignias pedidas. */
  private async hechos(
    tx: TransaccionPrisma,
    usuarioId: string,
    claves: readonly ClaveInsignia[],
    ahora: Date,
  ): Promise<HechosInsignias> {
    const pide = (c: ClaveInsignia) => claves.includes(c);
    const h: HechosInsignias = {};
    const deUsuario = { matricula: { usuario_id: usuarioId } };
    if (pide('primer_certificado')) {
      h.certificados = await tx.certificado.count({ where: { usuario_id: usuarioId } });
    }
    if (pide('maratonista')) {
      h.cursosAprobados = (await cursosAprobadosDe(tx, usuarioId)).size;
    }
    if (pide('a_la_primera')) {
      h.aprobadaEnPrimerIntento =
        (await tx.intento.count({
          where: { ...deUsuario, nro: 1, aprobado: true, estado: INTENTO_CALIFICADO },
        })) > 0;
    }
    if (pide('puntaje_perfecto')) {
      h.notaPerfecta =
        (await tx.intento.count({
          where: { ...deUsuario, nota: 20, estado: INTENTO_CALIFICADO },
        })) > 0;
    }
    if (pide('racha_6_semanas')) h.racha = await rachaDe(tx, usuarioId, ahora);
    if (pide('mentor')) h.preguntasComentadas = await preguntasComentadas(tx, usuarioId);
    if (pide('ruta_completa')) h.rutaCompleta = await rutaCompleta(tx, usuarioId);
    if (pide('al_dia')) h.obligatorios = await obligatoriosDe(tx, usuarioId);
    return h;
  }
}

/** RN-LOG-04: racha actual de la persona (semanas de Lima con lecciones completadas). */
export async function rachaDe(
  tx: TransaccionPrisma,
  usuarioId: string,
  ahora: Date,
  semanas = SEMANAS_RACHA_LEIDAS,
): Promise<number> {
  const filas = await tx.progresoLeccion.findMany({
    where: {
      estado: 'completada',
      completada_en: { gte: new Date(ahora.getTime() - semanas * SEMANA_MS), lte: ahora },
      matricula: { usuario_id: usuarioId },
    },
    select: { completada_en: true },
  });
  const activas = new Set<string>();
  for (const f of filas) if (f.completada_en !== null) activas.add(semanaDeLima(f.completada_en));
  return rachaActual(activas, ahora);
}

/** «Mentor»: preguntas distintas de otras personas en las que la persona comentó. */
async function preguntasComentadas(tx: TransaccionPrisma, usuarioId: string): Promise<number> {
  const filas = await tx.comentario.findMany({
    where: {
      autor_id: usuarioId,
      publicacion: { tipo: 'pregunta', autor_id: { not: usuarioId } },
    },
    distinct: ['publicacion_id'],
    select: { publicacion_id: true },
  });
  return filas.length;
}

/**
 * «Ruta completa»: alguna ruta activa asignada (por cualquier vía, P-110) con todos sus cursos
 * aprobados alguna vez (aprobado o vencido, como RN-RUT-04). Los cursos eliminados no cuentan, como
 * en Mis rutas (P-147); una ruta sin cursos no da la insignia.
 */
async function rutaCompleta(tx: TransaccionPrisma, usuarioId: string): Promise<boolean> {
  const rutas = await rutasActivasDe(tx, usuarioId);
  if (rutas.length === 0) return false;
  const aprobados = await cursosAprobadosDe(tx, usuarioId);
  const ids = [...new Set(rutas.flatMap((r) => r.cursos.map((c) => c.curso_id)))];
  const eliminados = new Set(
    (
      await tx.curso.findMany({
        where: { id: { in: ids }, eliminado_en: { not: null } },
        select: { id: true },
      })
    ).map((c) => c.id),
  );
  return rutas.some((r) => {
    const vigentes = r.cursos.filter((c) => !eliminados.has(c.curso_id));
    return vigentes.length > 0 && vigentes.every((c) => aprobados.has(c.curso_id));
  });
}

/**
 * «Al día» (P-159 #323): pares trabajador–curso obligatorio de la persona en el universo de RN-REP-04
 * (la misma función del Tablero) y cuántos cumplen.
 */
async function obligatoriosDe(
  tx: TransaccionPrisma,
  usuarioId: string,
): Promise<{ asignados: number; cumplen: number }> {
  const u = await tx.usuario.findUnique({ where: { id: usuarioId }, select: { empresa_id: true } });
  if (u?.empresa_id == null) return { asignados: 0, cumplen: 0 };
  const datos = await cargarCumplimiento(tx, {
    empresa: null,
    empresaIds: [u.empresa_id],
    usuarioIds: [usuarioId],
  });
  return obligatoriosPorUsuario(datos.pares).get(usuarioId) ?? { asignados: 0, cumplen: 0 };
}

/** Agrupa por persona los pares del universo de RN-REP-04: asignados y cuántos cumplen. */
export function obligatoriosPorUsuario(
  pares: readonly ParTrabajadorCurso[],
): Map<string, { asignados: number; cumplen: number }> {
  const vistos = new Set<string>();
  const porUsuario = new Map<string, { asignados: number; cumplen: number }>();
  for (const p of pares) {
    const clave = `${p.usuario_id}|${p.curso_id}`;
    if (vistos.has(clave) || !enUniverso(p)) continue;
    vistos.add(clave);
    const actual = porUsuario.get(p.usuario_id) ?? { asignados: 0, cumplen: 0 };
    actual.asignados += 1;
    if (cumpleCurso(p.estado)) actual.cumplen += 1;
    porUsuario.set(p.usuario_id, actual);
  }
  return porUsuario;
}

/**
 * RN-LOG-08: avisos de logros en la campana, sin correo ni WhatsApp. A una empresa que no está activa
 * no se le avisa nada (RN-ORG-03), como los avisos de certificado.
 */
export async function avisar(
  tx: TransaccionPrisma,
  usuarioId: string,
  avisos: readonly { tipo: typeof TIPO_AVISO_INSIGNIA | typeof TIPO_AVISO_NIVEL; titulo: string }[],
): Promise<void> {
  if (avisos.length === 0) return;
  const u = await tx.usuario.findUnique({
    where: { id: usuarioId },
    select: {
      empresa: { select: { estado: true, aseguradora: { select: { tipo: true } } } },
    },
  });
  const empresa = u?.empresa;
  if (empresa?.estado !== 'activa') return;
  await tx.notificacion.createMany({
    data: avisos.map((a) => ({
      usuario_id: usuarioId,
      tipo: a.tipo,
      titulo: conVocabulario(a.titulo, empresa.aseguradora.tipo),
      enlace: ENLACE_LOGROS,
    })),
  });
}

/** Catálogo en el orden de RN-LOG-06 (la web elige el ícono por la clave). */
export const ORDEN_INSIGNIAS: readonly ClaveInsignia[] = INSIGNIAS.map((i) => i.clave);
