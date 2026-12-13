import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  type Alcance,
  alcanceParaPermiso,
  coincideBusqueda,
  type EstadoMatricula,
  esMatriculaAbierta,
  type RolAsignado,
  validarAutoinscripcion,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import {
  ESPERA_HORAS_POR_DEFECTO,
  type FilaIntento,
  type FilaMatricula,
  resumenMatricula,
} from '../../matricula/presentacion.js';
import { noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type {
  CursoCatalogoRespuesta,
  CursoDetalleRespuesta,
  EstadoCursoFiltro,
  FiltroCatalogoDto,
  ListaCatalogoRespuesta,
} from './catalogo.dto.js';

/** Quien hace la consulta: alcance de la ruta y roles de la sesión. */
export interface Lector {
  alcance: AlcanceSolicitud;
  roles: readonly RolAsignado[];
}

const SELECCION = {
  id: true,
  empresa_id: true,
  codigo: true,
  titulo: true,
  descripcion: true,
  portada_url: true,
  duracion_min: true,
  nivel: true,
  obligatorio: true,
  alto_riesgo: true,
  estado: true,
  categoria: { select: { id: true, nombre: true, orden: true } },
  evaluacion: { select: { espera_horas: true } },
} as const;

interface FilaCurso {
  id: string;
  empresa_id: string | null;
  codigo: string;
  titulo: string;
  descripcion: string;
  portada_url: string;
  duracion_min: number;
  nivel: string;
  obligatorio: boolean;
  alto_riesgo: boolean;
  estado: EstadoCursoFiltro;
  categoria: { id: string; nombre: string; orden: number };
  evaluacion: { espera_horas: number } | null;
}

interface FilaMatriculaPropia extends FilaMatricula {
  curso_id: string;
  creado_en: Date;
}

/**
 * RN-SEG-08: cursos que el alcance puede ver: el catálogo general y los propios de su empresa (o de
 * las empresas de su aseguradora). La RLS ya lo aplica en la base; este filtro lo repite en la API.
 */
function filtroVisibilidad(alcance: AlcanceSolicitud): Record<string, unknown> {
  switch (alcance.alcance) {
    case 'todo':
      return {};
    case 'aseguradora':
      return {
        OR: [{ empresa_id: null }, { empresa: { aseguradora_id: alcance.aseguradora_id } }],
      };
    case 'empresa':
    case 'sede':
    case 'propio':
      return { OR: [{ empresa_id: null }, { empresa_id: alcance.empresa_id }] };
  }
}

/** ¿Puede gestionar este curso? (curso.gestionar: el AE solo los propios de su empresa, #21). */
function gestiona(gestion: Alcance | null, alcance: AlcanceSolicitud, curso: FilaCurso): boolean {
  if (gestion === 'todo') return true;
  return (
    gestion === 'empresa' && curso.empresa_id !== null && curso.empresa_id === alcance.empresa_id
  );
}

const esTrabajador = (roles: readonly RolAsignado[]): boolean =>
  roles.some((r) => r.clave === 'trabajador');

/**
 * Lecturas del catálogo (07 §4, HU-T03 #63): GET /cursos y el detalle GET /cursos/{id}, que completa
 * HU-T04 (#64). Las escrituras son de HU-A03 (cursos/gestion).
 */
@Injectable()
export class CatalogoService {
  constructor(private readonly bd: BaseDatos) {}

  /**
   * GET /cursos: publicados visibles para el usuario, con búsqueda y filtro por categoría. Con el rol
   * trabajador, cada curso trae su matrícula y si puede inscribirse (RN-PRO-10).
   */
  async listar(lector: Lector, f: FiltroCatalogoDto): Promise<ListaCatalogoRespuesta> {
    const { alcance, roles } = lector;
    const estado = f.estado ?? 'publicado';
    const gestion = alcanceParaPermiso(roles, 'curso.gestionar');
    // Borradores y archivados: solo quien gestiona cursos (pregunta #168, P-87, punto 2).
    if (estado !== 'publicado' && gestion === null) throw sinPermiso();

    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = (await tx.curso.findMany({
        where: {
          AND: [
            filtroVisibilidad(alcance),
            { eliminado_en: null, estado },
            // El AE no ve los borradores ni los archivados del catálogo general ni de otra empresa.
            estado !== 'publicado' && gestion !== 'todo' ? { empresa_id: alcance.empresa_id } : {},
          ],
        },
        select: SELECCION,
      })) as FilaCurso[];
      filas.sort(
        (a, b) => a.categoria.orden - b.categoria.orden || a.titulo.localeCompare(b.titulo, 'es'),
      );

      const categorias = [...new Map(filas.map((c) => [c.categoria.id, c.categoria])).values()]
        .sort((a, b) => a.orden - b.orden)
        .map(({ id, nombre }) => ({ id, nombre }));
      const elegidos = filas.filter(
        (c) =>
          (f.categoria_id === undefined || c.categoria.id === f.categoria_id) &&
          coincideBusqueda(f.q ?? '', c.titulo, c.codigo),
      );
      const propias = await this.matriculasPropias(tx, lector, elegidos);
      const datos = elegidos.map((c) => aRespuesta(c, propias, esTrabajador(roles)));
      return { datos, total: datos.length, categorias };
    });
  }

  /**
   * GET /cursos/{id}: el curso y su temario. Un borrador lo ve solo quien lo gestiona; un archivado,
   * quien lo gestiona y quien tiene una matrícula no cerrada (RN-CUR-04, #168). Lo demás, 404.
   */
  async obtener(lector: Lector, id: string): Promise<CursoDetalleRespuesta> {
    const { alcance, roles } = lector;
    const gestion = alcanceParaPermiso(roles, 'curso.gestionar');
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = (await tx.curso.findFirst({
        where: { AND: [filtroVisibilidad(alcance), { id, eliminado_en: null }] },
        select: SELECCION,
      })) as FilaCurso | null;
      if (curso === null) throw noEncontrado();

      const propias = await this.matriculasPropias(tx, lector, [curso]);
      const conMatricula = propias.matriculas.some((m) => m.estado !== 'cerrado');
      const visible =
        curso.estado === 'publicado' ||
        gestiona(gestion, alcance, curso) ||
        (curso.estado === 'archivado' && conMatricula);
      if (!visible) throw noEncontrado();

      const modulos = await tx.modulo.findMany({
        where: { curso_id: curso.id },
        orderBy: { orden: 'asc' },
        select: {
          id: true,
          titulo: true,
          orden: true,
          lecciones: {
            orderBy: { orden: 'asc' },
            select: { id: true, titulo: true, tipo: true, orden: true, duracion_min: true },
          },
        },
      });
      return Object.assign(aRespuesta(curso, propias, esTrabajador(roles)), { modulos });
    });
  }

  /** Matrículas propias (rol trabajador) de los cursos y los intentos de las completadas. */
  private async matriculasPropias(
    tx: TransaccionPrisma,
    lector: Lector,
    cursos: readonly FilaCurso[],
  ): Promise<{ matriculas: FilaMatriculaPropia[]; intentos: FilaIntento[] }> {
    const { alcance, roles } = lector;
    if (!esTrabajador(roles) || alcance.empresa_id === null || cursos.length === 0) {
      return { matriculas: [], intentos: [] };
    }
    const matriculas = await tx.matricula.findMany({
      where: {
        usuario_id: alcance.usuario_id,
        empresa_id: alcance.empresa_id,
        curso_id: { in: cursos.map((c) => c.id) },
      },
      select: {
        id: true,
        curso_id: true,
        origen: true,
        estado: true,
        avance_pct: true,
        nota_final: true,
        nota_minima: true,
        fecha_limite: true,
        creado_en: true,
      },
      orderBy: { creado_en: 'desc' },
    });
    const completadas = matriculas.filter((m) => m.estado === 'completado').map((m) => m.id);
    const intentos =
      completadas.length === 0
        ? []
        : await tx.intento.findMany({
            where: { matricula_id: { in: completadas } },
            select: {
              matricula_id: true,
              estado: true,
              nota: true,
              iniciado_en: true,
              enviado_en: true,
            },
          });
    return { matriculas, intentos };
  }
}

/** La matrícula que se muestra del curso: la abierta; si no hay, la más reciente que no está cerrada. */
function matriculaVisible(
  matriculas: readonly FilaMatriculaPropia[],
): FilaMatriculaPropia | undefined {
  return (
    matriculas.find((m) => esMatriculaAbierta(m.estado)) ??
    matriculas.find((m) => m.estado !== 'cerrado')
  );
}

function aRespuesta(
  c: FilaCurso,
  propias: { matriculas: readonly FilaMatriculaPropia[]; intentos: readonly FilaIntento[] },
  trabajador: boolean,
): CursoCatalogoRespuesta {
  const delCurso = propias.matriculas.filter((m) => m.curso_id === c.id);
  const mia = matriculaVisible(delCurso);
  const resumen =
    mia === undefined
      ? null
      : resumenMatricula(
          mia,
          c.obligatorio,
          propias.intentos,
          c.evaluacion?.espera_horas ?? ESPERA_HORAS_POR_DEFECTO,
        );
  const existentes: { estado: EstadoMatricula }[] = delCurso;
  return {
    id: c.id,
    codigo: c.codigo,
    titulo: c.titulo,
    descripcion: c.descripcion,
    portada_url: c.portada_url,
    duracion_min: c.duracion_min,
    nivel: c.nivel,
    obligatorio: c.obligatorio,
    alto_riesgo: c.alto_riesgo,
    estado: c.estado,
    propio: c.empresa_id !== null,
    categoria: { id: c.categoria.id, nombre: c.categoria.nombre },
    mi_matricula: resumen,
    puede_inscribirse: trabajador && validarAutoinscripcion(c, existentes).ok,
    // RN-RUT-04: los prerrequisitos llegan con las rutas (etapa 3, #3).
    bloqueo: { bloqueado: false, mensaje: null },
  };
}
