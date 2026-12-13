import { HttpStatus, Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  avisoSorteo,
  type EntradaPregunta,
  MENSAJES_BANCO,
  type PreguntaValidada,
  validarPregunta,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto, esViolacionUnica } from '../comun/errores-negocio.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { bancoGestionable, exigirBancoGestionable } from './acceso-banco.js';
import type {
  BancoRespuesta,
  FiltroPreguntasDto,
  ListaPreguntasRespuesta,
  PreguntaDto,
  PreguntaRespuesta,
} from './banco.dto.js';

const SELECCION_PREGUNTA = {
  id: true,
  banco_id: true,
  tipo: true,
  dificultad: true,
  enunciado: true,
  retroalimentacion: true,
  origen: true,
  creado_en: true,
  actualizado_en: true,
  alternativas: {
    select: { letra: true, texto: true, es_correcta: true },
    orderBy: { letra: 'asc' },
  },
} as const;

type PreguntaLeida = Omit<PreguntaRespuesta, 'creado_en' | 'actualizado_en'> & {
  creado_en: Date;
  actualizado_en: Date;
};

function aRespuesta(p: PreguntaLeida): PreguntaRespuesta {
  return {
    ...p,
    creado_en: p.creado_en.toISOString(),
    actualizado_en: p.actualizado_en.toISOString(),
  };
}

/** 422 VALIDACION con los errores de RN-BAN-02 a RN-BAN-04 por campo. */
function errorDePregunta(errores: { campo: string; regla: string; mensaje: string }[]): ErrorApi {
  return new ErrorApi(
    'VALIDACION',
    'Hay campos inválidos.',
    HttpStatus.UNPROCESSABLE_ENTITY,
    errores.map((e) => ({ campo: e.campo, codigo: e.regla, mensaje: e.mensaje })),
  );
}

/**
 * RN-BAN-05: ¿hay otra pregunta vigente del banco con el mismo enunciado, sin mayúsculas, tildes ni
 * espacios dobles? Usa la misma función de la base que el índice único.
 */
export async function enunciadoRepetido(
  tx: TransaccionPrisma,
  bancoId: string,
  enunciado: string,
  excluir: string | null = null,
): Promise<boolean> {
  const filas = await tx.$queryRaw<{ id: string }[]>`
    SELECT p."id"::text AS id FROM "pregunta" p
    WHERE p."banco_id" = ${bancoId}::uuid AND p."eliminado_en" IS NULL
      AND "public"."normalizar_enunciado"(p."enunciado") = "public"."normalizar_enunciado"(${enunciado})
      AND (${excluir}::uuid IS NULL OR p."id" <> ${excluir}::uuid)
    LIMIT 1`;
  return filas.length > 0;
}

/**
 * Banco de preguntas (HU-A04, #68; 07 §7): bancos por curso, preguntas con filtros y alta, edición
 * y borrado lógico de preguntas (RN-BAN-01 a RN-BAN-07).
 */
@Injectable()
export class BancoService {
  constructor(private readonly bd: BaseDatos) {}

  /**
   * GET /bancos: un banco por curso con sus preguntas y la evaluación que lo usa. El admin_empresa
   * ve solo los de su empresa; los del catálogo general son de NOVIT (05 §4, decisión #21).
   */
  async listar(alcance: AlcanceSolicitud): Promise<BancoRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const bancos = await tx.bancoPreguntas.findMany({
        where: {
          curso: { eliminado_en: null },
          ...(alcance.alcance === 'todo' ? {} : { empresa_id: alcance.empresa_id ?? '' }),
        },
        select: {
          id: true,
          nombre: true,
          empresa_id: true,
          curso: { select: { id: true, titulo: true, codigo: true, estado: true } },
          evaluaciones: { select: { cantidad_sorteo: true } },
        },
        orderBy: [{ empresa_id: { sort: 'asc', nulls: 'first' } }, { nombre: 'asc' }],
      });
      const conteos = await tx.pregunta.groupBy({
        by: ['banco_id', 'tipo'],
        where: { banco_id: { in: bancos.map((b) => b.id) }, eliminado_en: null },
        _count: { _all: true },
      });
      return bancos.map((b) => {
        const por_tipo = { unica: 0, multiple: 0, verdadero_falso: 0 };
        for (const c of conteos.filter((x) => x.banco_id === b.id)) {
          por_tipo[c.tipo] = c._count._all;
        }
        const preguntas = por_tipo.unica + por_tipo.multiple + por_tipo.verdadero_falso;
        const cantidad = b.evaluaciones[0]?.cantidad_sorteo ?? null;
        return {
          id: b.id,
          nombre: b.nombre,
          empresa_id: b.empresa_id,
          curso: b.curso,
          preguntas,
          por_tipo,
          evaluaciones: b.evaluaciones.length,
          cantidad_sorteo: cantidad,
          aviso: avisoSorteo(cantidad, preguntas),
        };
      });
    });
  }

  /** GET /bancos/{id}/preguntas con filtros por tipo y dificultad y búsqueda en el enunciado. */
  async preguntas(
    alcance: AlcanceSolicitud,
    bancoId: string,
    filtro: FiltroPreguntasDto,
  ): Promise<ListaPreguntasRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      await bancoGestionable(tx, alcance, bancoId);
      const q = filtro.q?.trim() ?? '';
      const datos = await tx.pregunta.findMany({
        where: {
          banco_id: bancoId,
          eliminado_en: null,
          ...(filtro.tipo !== undefined ? { tipo: filtro.tipo } : {}),
          ...(filtro.dificultad !== undefined ? { dificultad: filtro.dificultad } : {}),
          ...(q !== '' ? { enunciado: { contains: q, mode: 'insensitive' as const } } : {}),
        },
        select: SELECCION_PREGUNTA,
        orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
      });
      return { datos: datos.map(aRespuesta), total: datos.length };
    });
  }

  /** POST /bancos/{id}/preguntas: pregunta manual (RN-BAN-01 a RN-BAN-05). */
  async crear(
    alcance: AlcanceSolicitud,
    bancoId: string,
    dto: PreguntaDto,
  ): Promise<PreguntaRespuesta> {
    return this.escribir(async () =>
      this.bd.conAlcance(alcance, async (tx) => {
        await bancoGestionable(tx, alcance, bancoId);
        const pregunta = validar(dto);
        if (await enunciadoRepetido(tx, bancoId, pregunta.enunciado)) {
          throw conflicto(MENSAJES_BANCO.repetida);
        }
        const creada = await tx.pregunta.create({
          data: {
            banco_id: bancoId,
            tipo: pregunta.tipo,
            dificultad: pregunta.dificultad,
            enunciado: pregunta.enunciado,
            retroalimentacion: pregunta.retroalimentacion,
            origen: 'manual',
            alternativas: { create: pregunta.alternativas },
          },
          select: SELECCION_PREGUNTA,
        });
        return aRespuesta(creada);
      }),
    );
  }

  /**
   * PATCH /preguntas/{id}: los campos que no llegan conservan su valor y la pregunta completa se
   * vuelve a validar. Las alternativas se actualizan por letra (RN-BAN-06: el intento guarda su
   * propia copia de lo sorteado).
   */
  async editar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: PreguntaDto,
  ): Promise<PreguntaRespuesta> {
    return this.escribir(async () =>
      this.bd.conAlcance(alcance, async (tx) => {
        const actual = await this.preguntaGestionable(tx, alcance, id);
        const pregunta = validar({
          tipo: dto.tipo ?? actual.tipo,
          dificultad: dto.dificultad !== undefined ? dto.dificultad : actual.dificultad,
          enunciado: dto.enunciado ?? actual.enunciado,
          retroalimentacion:
            dto.retroalimentacion !== undefined ? dto.retroalimentacion : actual.retroalimentacion,
          alternativas: dto.alternativas ?? actual.alternativas,
        });
        if (await enunciadoRepetido(tx, actual.banco_id, pregunta.enunciado, id)) {
          throw conflicto(MENSAJES_BANCO.repetida);
        }
        const letras = pregunta.alternativas.map((a) => a.letra);
        await tx.alternativa.deleteMany({ where: { pregunta_id: id, letra: { notIn: letras } } });
        for (const a of pregunta.alternativas) {
          await tx.alternativa.upsert({
            where: { pregunta_id_letra: { pregunta_id: id, letra: a.letra } },
            create: { pregunta_id: id, ...a },
            update: { texto: a.texto, es_correcta: a.es_correcta },
          });
        }
        const editada = await tx.pregunta.update({
          where: { id },
          data: {
            tipo: pregunta.tipo,
            dificultad: pregunta.dificultad,
            enunciado: pregunta.enunciado,
            retroalimentacion: pregunta.retroalimentacion,
          },
          select: SELECCION_PREGUNTA,
        });
        return aRespuesta(editada);
      }),
    );
  }

  /** DELETE /preguntas/{id}: borrado lógico, auditado (RN-BAN-06, RN-SEG-12). */
  async eliminar(alcance: AlcanceSolicitud, id: string, ip: string | null): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const actual = await this.preguntaGestionable(tx, alcance, id);
      await tx.pregunta.update({ where: { id }, data: { eliminado_en: new Date() } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: actual.empresa_id,
        accion: 'pregunta.eliminar',
        entidad: 'pregunta',
        entidad_id: id,
        antes: { banco_id: actual.banco_id, enunciado: actual.enunciado },
        ip,
      });
    });
  }

  private async preguntaGestionable(tx: TransaccionPrisma, alcance: AlcanceSolicitud, id: string) {
    const p = await tx.pregunta.findFirst({
      where: { id, eliminado_en: null, banco: { curso: { eliminado_en: null } } },
      select: {
        id: true,
        banco_id: true,
        tipo: true,
        dificultad: true,
        enunciado: true,
        retroalimentacion: true,
        alternativas: { select: { texto: true, es_correcta: true }, orderBy: { letra: 'asc' } },
        banco: { select: { id: true, empresa_id: true, curso_id: true, nombre: true } },
      },
    });
    if (p === null) throw noEncontrado();
    exigirBancoGestionable(alcance, p.banco);
    return { ...p, empresa_id: p.banco.empresa_id };
  }

  /** Dos altas iguales a la vez: la segunda choca con el índice único (RN-BAN-05) y responde 409. */
  private async escribir<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      if (esViolacionUnica(error)) throw conflicto(MENSAJES_BANCO.repetida);
      throw error;
    }
  }
}

function validar(entrada: EntradaPregunta): PreguntaValidada {
  const r = validarPregunta(entrada);
  if (!r.ok) throw errorDePregunta(r.errores);
  return r.pregunta;
}
