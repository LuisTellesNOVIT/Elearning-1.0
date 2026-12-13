import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  type EstadoVisible,
  MENSAJES_MATRICULA,
  type OrigenMatricula,
  validarAutoinscripcion,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { conflicto, errorDeRegla, esViolacionUnica } from '../comun/errores-negocio.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { ListaMatriculasRespuesta, MatriculaRespuesta } from './matricula.dto.js';
import {
  ESPERA_HORAS_POR_DEFECTO,
  type FilaIntento,
  type FilaMatricula,
  resumenMatricula,
} from './presentacion.js';

/** RN-EVA-04: nota mínima por defecto si un curso propio aún no tiene evaluación. */
const NOTA_MINIMA_POR_DEFECTO = 14;

/** Orden de Mis cursos: primero lo que está en marcha o pide acción, al final lo aprobado. */
const ORDEN_VISIBLE: Readonly<Record<EstadoVisible, number>> = {
  en_curso: 0,
  desaprobado: 1,
  no_iniciado: 2,
  por_vencer: 3,
  vencido: 4,
  aprobado: 5,
};

const SELECCION_CURSO = {
  id: true,
  codigo: true,
  titulo: true,
  portada_url: true,
  duracion_min: true,
  estado: true,
  obligatorio: true,
  categoria: { select: { id: true, nombre: true } },
  evaluacion: { select: { espera_horas: true } },
} as const;

interface FilaCompleta extends FilaMatricula {
  version_curso: number;
  iniciado_en: Date | null;
  completado_en: Date | null;
  creado_en: Date;
  curso: {
    id: string;
    codigo: string;
    titulo: string;
    portada_url: string;
    duracion_min: number;
    estado: string;
    obligatorio: boolean;
    categoria: { id: string; nombre: string };
    evaluacion: { espera_horas: number } | null;
  };
}

/** Datos del curso que deciden una matrícula nueva. */
export interface CursoParaMatricular {
  id: string;
  empresa_id: string | null;
  version: number;
  evaluacion: { nota_minima: { toString(): string } } | null;
}

/**
 * Base del módulo de matrícula (HU-T03, #63): Mis cursos, la autoinscripción y la creación de una
 * matrícula, que reutilizan la matrícula por la empresa (#160) y las rutas (etapa 3).
 */
@Injectable()
export class MatriculaService {
  constructor(private readonly bd: BaseDatos) {}

  /**
   * RN-EVA-04 (decisión #21): la nota mínima que se copia en la matrícula: la de la empresa en los
   * cursos del catálogo general y la de la evaluación en los propios.
   */
  static async notaMinimaPara(
    tx: TransaccionPrisma,
    curso: CursoParaMatricular,
    empresaId: string,
  ): Promise<number> {
    if (curso.empresa_id === null) {
      const empresa = await tx.empresa.findUnique({
        where: { id: empresaId },
        select: { nota_minima: true },
      });
      if (empresa === null) throw noEncontrado();
      return Number(empresa.nota_minima.toString());
    }
    return curso.evaluacion === null
      ? NOTA_MINIMA_POR_DEFECTO
      : Number(curso.evaluacion.nota_minima.toString());
  }

  /**
   * Crea la matrícula en `no_iniciado` (08, Matrícula) con la nota mínima y la versión del curso
   * copiadas (RN-EVA-04, RN-CUR-05). Las reglas RN-PRO-01, RN-RUT-03 y RN-CUR-04 las valida antes
   * quien llama; el índice único parcial de RN-PRO-01 cubre las carreras.
   */
  static async crearEnTransaccion(
    tx: TransaccionPrisma,
    d: {
      curso: CursoParaMatricular;
      usuario_id: string;
      empresa_id: string;
      origen: OrigenMatricula;
      fecha_limite?: Date | null;
    },
  ): Promise<{ id: string }> {
    const nota_minima = await MatriculaService.notaMinimaPara(tx, d.curso, d.empresa_id);
    return tx.matricula.create({
      data: {
        empresa_id: d.empresa_id,
        usuario_id: d.usuario_id,
        curso_id: d.curso.id,
        origen: d.origen,
        estado: 'no_iniciado',
        avance_pct: 0,
        nota_minima,
        version_curso: d.curso.version,
        fecha_limite: d.fecha_limite ?? null,
      },
      select: { id: true },
    });
  }

  /** GET /me/matriculas: mis cursos con avance y estado visible, sin las cerradas (#10, #29). */
  async misMatriculas(alcance: AlcanceSolicitud): Promise<ListaMatriculasRespuesta> {
    const datos = await this.bd.conAlcance(alcance, async (tx) => {
      const filas = await tx.matricula.findMany({
        where: {
          usuario_id: alcance.usuario_id,
          empresa_id: alcance.empresa_id ?? undefined,
          estado: { not: 'cerrado' },
          curso: { eliminado_en: null },
        },
        include: { curso: { select: SELECCION_CURSO } },
      });
      const intentos = await this.intentosDe(
        tx,
        filas.filter((f) => f.estado === 'completado').map((f) => f.id),
      );
      return filas.map((f) => respuesta(f as unknown as FilaCompleta, intentos));
    });
    const visibles = datos.filter((d): d is MatriculaRespuesta => d !== null);
    visibles.sort(
      (a, b) =>
        ORDEN_VISIBLE[a.estado_visible.codigo as EstadoVisible] -
          ORDEN_VISIBLE[b.estado_visible.codigo as EstadoVisible] ||
        (a.fecha_limite ?? '9999').localeCompare(b.fecha_limite ?? '9999') ||
        a.curso.titulo.localeCompare(b.curso.titulo, 'es'),
    );
    return { datos: visibles, total: visibles.length };
  }

  /**
   * POST /me/matriculas: autoinscripción (RN-PRO-10, decisión #20) con origen autoinscripcion.
   * Un curso que no ve (borrador, eliminado o de otra empresa) responde 404 (RN-SEG-08, #9).
   */
  async autoinscribir(alcance: AlcanceSolicitud, cursoId: string): Promise<MatriculaRespuesta> {
    const empresaId = alcance.empresa_id;
    if (empresaId === null) throw noEncontrado();
    try {
      return await this.bd.conAlcance(alcance, async (tx) => {
        const curso = await tx.curso.findFirst({
          where: { id: cursoId, eliminado_en: null, estado: { not: 'borrador' } },
          select: {
            id: true,
            empresa_id: true,
            version: true,
            estado: true,
            obligatorio: true,
            evaluacion: { select: { nota_minima: true } },
          },
        });
        // La RLS ya oculta los cursos de otras empresas; se comprueba también aquí.
        if (curso === null || (curso.empresa_id !== null && curso.empresa_id !== empresaId)) {
          throw noEncontrado();
        }
        const existentes = await tx.matricula.findMany({
          where: { usuario_id: alcance.usuario_id, curso_id: curso.id },
          select: { estado: true },
        });
        const regla = validarAutoinscripcion(curso, existentes);
        if (!regla.ok) throw errorDeRegla(regla.error);

        const { id } = await MatriculaService.crearEnTransaccion(tx, {
          curso,
          usuario_id: alcance.usuario_id,
          empresa_id: empresaId,
          origen: 'autoinscripcion',
        });
        const fila = await tx.matricula.findUniqueOrThrow({
          where: { id },
          include: { curso: { select: SELECCION_CURSO } },
        });
        const r = respuesta(fila, []);
        if (r === null) throw new Error('La matrícula recién creada no es visible.');
        return r;
      });
    } catch (error) {
      // RN-PRO-01: dos inscripciones a la vez; el índice único parcial rechaza la segunda.
      if (esViolacionUnica(error)) throw conflicto(MENSAJES_MATRICULA.yaMatriculado);
      throw error;
    }
  }

  private async intentosDe(tx: TransaccionPrisma, matriculas: string[]): Promise<FilaIntento[]> {
    if (matriculas.length === 0) return [];
    return tx.intento.findMany({
      where: { matricula_id: { in: matriculas } },
      select: { matricula_id: true, estado: true, nota: true, iniciado_en: true, enviado_en: true },
    });
  }
}

function respuesta(f: FilaCompleta, intentos: readonly FilaIntento[]): MatriculaRespuesta | null {
  const resumen = resumenMatricula(
    f,
    f.curso.obligatorio,
    intentos,
    f.curso.evaluacion?.espera_horas ?? ESPERA_HORAS_POR_DEFECTO,
  );
  if (resumen === null) return null;
  return Object.assign(resumen, {
    version_curso: f.version_curso,
    iniciado_en: f.iniciado_en?.toISOString() ?? null,
    completado_en: f.completado_en?.toISOString() ?? null,
    creado_en: f.creado_en.toISOString(),
    curso: {
      id: f.curso.id,
      codigo: f.curso.codigo,
      titulo: f.curso.titulo,
      portada_url: f.curso.portada_url,
      duracion_min: f.curso.duracion_min,
      estado: f.curso.estado,
      categoria: f.curso.categoria,
    },
  });
}
