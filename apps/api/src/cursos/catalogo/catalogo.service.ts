import { Inject, Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  alcanceParaPermiso,
  coincideBusqueda,
  type EstadoMatricula,
  type EstadoProgreso,
  esMatriculaAbierta,
  leccionParaContinuar,
  validarAutoinscripcion,
  validarPuedeResenar,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
  VIGENCIA_URL_SEGUNDOS,
} from '../../infraestructura/archivos/almacen-archivos.js';
import {
  ESPERA_HORAS_POR_DEFECTO,
  type FilaIntento,
  type FilaMatricula,
  resumenMatricula,
} from '../../matricula/presentacion.js';
import { permiteReinicioPrueba } from '../../matricula/permite-reinicio.js';
import {
  type Bloqueo,
  bloqueosDe,
  cursosDeRutasDelPuesto,
  SIN_BLOQUEO,
} from '../../rutas/prerrequisitos.js';
import { sinPermiso } from '../../seguridad/alcance.js';
import type {
  CursoCatalogoRespuesta,
  CursoDetalleRespuesta,
  EstadoCursoFiltro,
  FiltroCatalogoDto,
  ListaCatalogoRespuesta,
} from './catalogo.dto.js';
import { esTrabajador, exigirCursoVisible, filtroVisibilidad, type Lector } from './visibilidad.js';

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

/** Ficha del curso (T-80 #435, RN-CUR-11): solo la pide el detalle. */
const SELECCION_FICHA = {
  instructor_nombre: true,
  instructor_cargo: true,
  aprendizajes: true,
  habilidades: true,
  video_presentacion: { select: { s3_key: true, duracion_seg: true } },
} as const;

interface FilaFicha {
  instructor_nombre: string | null;
  instructor_cargo: string | null;
  aprendizajes: string[] | null;
  habilidades: string[] | null;
  video_presentacion: { s3_key: string; duracion_seg: number | null } | null;
}

interface FilaMatriculaPropia extends FilaMatricula {
  curso_id: string;
  creado_en: Date;
}

/**
 * Lecturas del catálogo (07 §4, HU-T03 #63): GET /cursos y el detalle GET /cursos/{id}, que completa
 * HU-T04 (#64). Las escrituras son de HU-A03 (cursos/gestion).
 */
@Injectable()
export class CatalogoService {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /**
   * GET /cursos: publicados y anunciados visibles para el usuario, con búsqueda y filtro por categoría. Con el rol
   * trabajador, cada curso trae su matrícula y si puede inscribirse (RN-PRO-10).
   */
  async listar(lector: Lector, f: FiltroCatalogoDto): Promise<ListaCatalogoRespuesta> {
    const { alcance, roles } = lector;
    // Un anunciado («Próximamente», T-172 #625) lo ve cualquiera, como un publicado (RN-CUR-04).
    const estados: EstadoCursoFiltro[] = f.estado ? [f.estado] : ['publicado', 'anunciado'];
    const abierto = f.estado !== 'borrador' && f.estado !== 'archivado';
    const gestion = alcanceParaPermiso(roles, 'curso.gestionar');
    // Borradores y archivados: solo quien gestiona cursos (pregunta #168, P-87, punto 2).
    if (!abierto && gestion === null) throw sinPermiso();

    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = (await tx.curso.findMany({
        where: {
          AND: [
            filtroVisibilidad(alcance),
            { eliminado_en: null, estado: { in: estados } },
            // El AE no ve los borradores ni los archivados del catálogo general ni de otra empresa.
            !abierto && gestion !== 'todo' ? { empresa_id: alcance.empresa_id } : {},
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
      const bloqueos = await this.bloqueos(tx, lector, elegidos);
      const datos = elegidos.map((c) =>
        aRespuesta(c, propias, esTrabajador(roles), bloqueos.get(c.id) ?? SIN_BLOQUEO),
      );
      // T-85 (#440, RN-RUT-05): solo los que ya están en la respuesta, en el orden de sus rutas.
      const enRespuesta = new Set(datos.map((c) => c.id));
      const recomendados = esTrabajador(roles)
        ? (await cursosDeRutasDelPuesto(tx, alcance.usuario_id)).filter((id) => enRespuesta.has(id))
        : [];
      return { datos, total: datos.length, categorias, recomendados };
    });
  }

  /**
   * GET /cursos/{id}: el curso, su temario con mi avance por lección, «Continuar curso» y mi reseña
   * (HU-T04 #64). Un borrador lo ve solo quien lo gestiona; un archivado, quien lo gestiona y quien
   * tiene una matrícula no cerrada (RN-CUR-04, #168). Lo demás, 404 (RN-SEG-08).
   */
  async obtener(lector: Lector, id: string): Promise<CursoDetalleRespuesta> {
    const { alcance, roles } = lector;
    const trabajador = esTrabajador(roles);
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = await exigirCursoVisible<FilaCurso & FilaFicha>(tx, lector, id, {
        ...SELECCION,
        ...SELECCION_FICHA,
      });
      const propias = await this.matriculasPropias(tx, lector, [curso]);
      const mia = matriculaVisible(propias.matriculas);

      const filas = await tx.modulo.findMany({
        where: { curso_id: curso.id },
        orderBy: { orden: 'asc' },
        select: {
          id: true,
          titulo: true,
          orden: true,
          lecciones: {
            orderBy: { orden: 'asc' },
            select: {
              id: true,
              titulo: true,
              tipo: true,
              orden: true,
              duracion_min: true,
              // RN-PRO-07 (HU-T13 #86): la PWA descarga las que el admin marcó.
              permite_offline: true,
            },
          },
        },
      });
      // Decisión #18: el temario marca «Completada» cada lección de mi matrícula.
      const progreso = new Map<string, EstadoProgreso>();
      if (mia !== undefined) {
        const avance = await tx.progresoLeccion.findMany({
          where: { matricula_id: mia.id },
          select: { leccion_id: true, estado: true },
        });
        for (const p of avance) progreso.set(p.leccion_id, p.estado);
      }
      const modulos = filas.map((m) => ({
        ...m,
        lecciones: m.lecciones.map((l) => ({
          ...l,
          mi_progreso: mia === undefined ? null : (progreso.get(l.id) ?? 'pendiente'),
        })),
      }));
      const continuar =
        mia === undefined
          ? null
          : leccionParaContinuar(
              modulos.flatMap((m) =>
                m.lecciones.map((l) => ({ id: l.id, progreso: l.mi_progreso ?? 'pendiente' })),
              ),
            );

      const resena = trabajador
        ? await tx.resenaCurso.findUnique({
            where: { usuario_id_curso_id: { usuario_id: alcance.usuario_id, curso_id: curso.id } },
            select: { estrellas: true, comentario: true, estado: true, actualizado_en: true },
          })
        : null;

      const bloqueo = (await this.bloqueos(tx, lector, [curso])).get(curso.id) ?? SIN_BLOQUEO;
      return Object.assign(aRespuesta(curso, propias, trabajador, bloqueo), {
        modulos,
        ...(await this.ficha(curso)),
        continuar_leccion_id: continuar,
        puede_resenar:
          trabajador &&
          validarPuedeResenar(
            propias.matriculas.map((m) => ({ estado: m.estado, avance_pct: Number(m.avance_pct) })),
          ).ok,
        puede_reiniciar:
          mia !== undefined && curso.estado === 'publicado' && permiteReinicioPrueba(this.config),
        mi_resena:
          resena === null
            ? null
            : {
                estrellas: resena.estrellas,
                comentario: resena.comentario,
                estado: resena.estado,
                actualizado_en: resena.actualizado_en.toISOString(),
              },
      });
    });
  }

  /**
   * Ficha del curso (T-80 #435; P-178 #433, punto 2; RN-CUR-11): lo que no tiene dato va null o []
   * y la pantalla no lo muestra. El video va con URL firmada; la pantalla lo carga solo al pulsarlo.
   */
  private async ficha(c: FilaFicha) {
    const nombre = c.instructor_nombre?.trim() ?? '';
    return {
      instructor: nombre === '' ? null : { nombre, cargo: c.instructor_cargo ?? null },
      aprendizajes: c.aprendizajes ?? [],
      habilidades: c.habilidades ?? [],
      video_presentacion:
        c.video_presentacion === null
          ? null
          : {
              url: await this.almacen.urlFirmada(
                c.video_presentacion.s3_key,
                VIGENCIA_URL_SEGUNDOS,
              ),
              duracion_seg: c.video_presentacion.duracion_seg,
            },
    };
  }

  /** RN-RUT-04 (P-109, #208): prerrequisitos de ruta pendientes, solo para el rol trabajador. */
  private async bloqueos(
    tx: TransaccionPrisma,
    lector: Lector,
    cursos: readonly { id: string }[],
  ): Promise<Map<string, Bloqueo>> {
    if (!esTrabajador(lector.roles)) return new Map();
    return bloqueosDe(
      tx,
      lector.alcance.usuario_id,
      cursos.map((c) => c.id),
      { tras_reinicio: permiteReinicioPrueba(this.config) },
    );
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
  bloqueo: Bloqueo,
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
    // RN-PRO-10 y RN-RUT-04: un curso bloqueado por un prerrequisito no ofrece «Inscribirme».
    puede_inscribirse: trabajador && !bloqueo.bloqueado && validarAutoinscripcion(c, existentes).ok,
    bloqueo: { bloqueado: bloqueo.bloqueado, mensaje: bloqueo.mensaje },
  };
}
