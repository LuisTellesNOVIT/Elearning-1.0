import { Inject, Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  calificacionTrabajadorCurso,
  type EstadoCertificado,
  type EstadoVisible,
  ETIQUETA_ESTADO_VISIBLE,
  leccionDescargable,
  MENSAJES_MATRICULA,
  MENSAJES_MATRICULA_EMPRESA,
  MENSAJES_PRIVACIDAD,
  type OrigenMatricula,
  validarAutoinscripcion,
  validarCursoParaMatricular,
  validarMatriculaPorEmpresa,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { EventosAutomatizacion } from '../notificaciones/automatizaciones/automatizaciones.tarea.js';
import { conflicto, errorDeRegla, esViolacionUnica } from '../comun/errores-negocio.js';
import { bloqueosDe, exigirSinPrerrequisitos, SIN_BLOQUEO } from '../rutas/prerrequisitos.js';
import { filtroDeAlcance, noEncontrado } from '../seguridad/alcance.js';
import { politicaDe, reservadoALaEmpresa } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  ListaMatriculasRespuesta,
  MatriculaOmitidaRespuesta,
  MatriculaRespuesta,
  MatricularDto,
  ResultadoMatriculaRespuesta,
} from './matricula.dto.js';
import {
  ESPERA_HORAS_POR_DEFECTO,
  type FilaIntento,
  type FilaMatricula,
  resumenMatricula,
} from './presentacion.js';
import { permiteReinicioPrueba } from './permite-reinicio.js';
import { MembresiaComunidades } from '../comunidades/membresia.service.js';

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
  // RN-PRO-07 (HU-T13 #86): cuántas lecciones se pueden descargar para ver sin conexión.
  modulos: { select: { lecciones: { select: { tipo: true, permite_offline: true } } } },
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
    modulos: { lecciones: { tipo: string; permite_offline: boolean }[] }[];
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
  constructor(
    private readonly bd: BaseDatos,
    // HU-A08 (#81): matricula_creada con 0 días sale al crear la matrícula (P-112 #211).
    private readonly automatizaciones: EventosAutomatizacion,
    // RN-COM-09 (HU-T09 #87): la matrícula mueve la membresía de las comunidades de curso.
    private readonly membresia: MembresiaComunidades,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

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

  /**
   * Crea varias matrículas en `no_iniciado` de una vez (lote de POST /matriculas, decisión #104),
   * con la nota mínima de cada empresa y la versión del curso (RN-EVA-04, RN-CUR-05). Si otra
   * solicitud abrió antes una matrícula del mismo trabajador y curso, el índice único parcial de
   * RN-PRO-01 la salta (ON CONFLICT DO NOTHING): solo devuelve las que creó.
   */
  static async crearVariasEnTransaccion(
    tx: TransaccionPrisma,
    d: {
      curso: CursoParaMatricular;
      trabajadores: readonly { usuario_id: string; empresa_id: string }[];
      origen: OrigenMatricula;
      fecha_limite?: Date | null;
    },
  ): Promise<{ id: string; usuario_id: string }[]> {
    if (d.trabajadores.length === 0) return [];
    const notas = new Map<string, number>();
    for (const empresa of new Set(d.trabajadores.map((t) => t.empresa_id))) {
      notas.set(empresa, await MatriculaService.notaMinimaPara(tx, d.curso, empresa));
    }
    return tx.matricula.createManyAndReturn({
      data: d.trabajadores.map((t) => ({
        empresa_id: t.empresa_id,
        usuario_id: t.usuario_id,
        curso_id: d.curso.id,
        origen: d.origen,
        estado: 'no_iniciado' as const,
        avance_pct: 0,
        nota_minima: notas.get(t.empresa_id) ?? NOTA_MINIMA_POR_DEFECTO,
        version_curso: d.curso.version,
        fecha_limite: d.fecha_limite ?? null,
      })),
      skipDuplicates: true,
      select: { id: true, usuario_id: true },
    });
  }

  /**
   * POST /matriculas (T-26, #233; propuesta de P-82, #160): la empresa matricula de 1 a 1,000
   * trabajadores en un curso publicado, con origen admin. Matricula al resto y devuelve a quiénes
   * omitió y por qué; con una sola persona, el motivo es un 409 (RN-PRO-01, decisión #104).
   * Un curso o un trabajador fuera del alcance responde 404 (RN-SEG-08): el admin de empresa solo
   * matricula a los suyos, en cursos propios o del catálogo general; el superadmin, a cualquiera.
   */
  async matricular(
    alcance: AlcanceSolicitud,
    dto: MatricularDto,
  ): Promise<ResultadoMatriculaRespuesta> {
    const ids = [...new Set(dto.usuario_ids)];
    const unaPersona = ids.length === 1;
    const fechaLimite =
      dto.fecha_limite === undefined || dto.fecha_limite === null
        ? null
        : new Date(`${dto.fecha_limite}T00:00:00Z`);
    try {
      const resultado = await this.bd.conAlcance(alcance, async (tx) => {
        // RN-SEG-15: la respuesta diría quién tiene o aprobó el curso.
        if ((await politicaDe(tx, alcance)).nivel === 'cantidades') {
          throw reservadoALaEmpresa(MENSAJES_PRIVACIDAD.matricular);
        }
        const curso = await tx.curso.findFirst({
          where: { id: dto.curso_id, eliminado_en: null },
          select: {
            id: true,
            empresa_id: true,
            aseguradora_id: true,
            version: true,
            estado: true,
            obligatorio: true,
            evaluacion: { select: { nota_minima: true } },
          },
        });
        if (
          curso === null ||
          (curso.empresa_id !== null &&
            alcance.alcance !== 'todo' &&
            curso.empresa_id !== alcance.empresa_id)
        ) {
          throw noEncontrado();
        }
        const delCurso = validarCursoParaMatricular(curso);
        if (!delCurso.ok) throw errorDeRegla(delCurso.error);

        // Trabajadores de la empresa del curso (o de cualquiera en un curso general), en el alcance.
        const usuarios = await tx.usuario.findMany({
          where: {
            AND: [
              {
                id: { in: ids },
                eliminado_en: null,
                empresa_id: curso.empresa_id ?? { not: null },
                // T-172 (#625): un curso de una aseguradora solo admite a los suyos.
                ...(curso.aseguradora_id === null
                  ? {}
                  : { empresa: { aseguradora_id: curso.aseguradora_id } }),
              },
              filtroDeAlcance(alcance, { campoUsuario: 'id' }),
            ],
          },
          select: {
            id: true,
            empresa_id: true,
            estado: true,
            nombres: true,
            apellido_paterno: true,
            apellido_materno: true,
            roles: { select: { rol: { select: { clave: true } } } },
          },
        });
        if (usuarios.length !== ids.length) throw noEncontrado();

        const existentes = (
          await tx.matricula.findMany({
            where: { curso_id: curso.id, usuario_id: { in: ids } },
            select: { usuario_id: true, estado: true, certificados: { select: { estado: true } } },
          })
        ).map((m) => ({
          usuario_id: m.usuario_id,
          estado: m.estado,
          // RN-CER-06 (P-97): con el certificado revocado se puede matricular otra vez.
          certificado_revocado: m.certificados.some((c) => c.estado === 'revocado'),
        }));
        const nombre = (u: (typeof usuarios)[number]) =>
          [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

        const omitidas: MatriculaOmitidaRespuesta[] = [];
        const aCrear: { usuario_id: string; empresa_id: string }[] = [];
        for (const u of usuarios) {
          const regla = validarMatriculaPorEmpresa(
            curso,
            { estado: u.estado, es_trabajador: u.roles.some((r) => r.rol.clave === 'trabajador') },
            existentes.filter((m) => m.usuario_id === u.id),
          );
          if (!regla.ok) {
            if (unaPersona) throw errorDeRegla(regla.error);
            omitidas.push({
              usuario_id: u.id,
              nombre: nombre(u),
              regla: regla.error.regla,
              motivo: regla.error.mensaje,
            });
          } else {
            aCrear.push({ usuario_id: u.id, empresa_id: u.empresa_id as string });
          }
        }

        const creadas = await MatriculaService.crearVariasEnTransaccion(tx, {
          curso,
          trabajadores: aCrear,
          origen: 'admin',
          fecha_limite: fechaLimite,
        });
        // RN-PRO-01: otra solicitud se adelantó con alguno; el índice único lo saltó.
        const creados = new Set(creadas.map((m) => m.usuario_id));
        for (const t of aCrear) {
          if (creados.has(t.usuario_id)) continue;
          if (unaPersona) throw conflicto(MENSAJES_MATRICULA_EMPRESA.yaMatriculado);
          const u = usuarios.find((x) => x.id === t.usuario_id);
          omitidas.push({
            usuario_id: t.usuario_id,
            nombre: u === undefined ? '' : nombre(u),
            regla: 'RN-PRO-01',
            motivo: MENSAJES_MATRICULA_EMPRESA.yaMatriculado,
          });
        }
        omitidas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        return { creadas: creadas.length, matriculas: creadas, omitidas };
      });
      await this.automatizaciones.matriculasCreadas(resultado.matriculas.map((m) => m.id));
      // RN-COM-09 (HU-T09 #87, CP-COM-10): la matrícula lo suma a la comunidad del curso.
      const primera = resultado.matriculas[0];
      if (primera !== undefined) await this.membresia.trasCambioDeUsuario(primera.usuario_id);
      return resultado;
    } catch (error) {
      if (esViolacionUnica(error)) throw conflicto(MENSAJES_MATRICULA_EMPRESA.yaMatriculado);
      throw error;
    }
  }

  /**
   * GET /me/matriculas: mis cursos con avance y estado visible, sin las cerradas (#10, #29). Una
   * tarjeta por curso (P-96 #194, punto 5): si hay matrícula de recertificación, la tarjeta usa esa
   * matrícula (avance y «Continuar») con la etiqueta del certificado («Por vencer» o «Vencido») hasta
   * que la apruebe; la matrícula anterior no aparece aparte. El estado sale del certificado más
   * reciente del curso (calificacionTrabajadorCurso, RN-CER-07).
   */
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
      const certificados = await tx.certificado.findMany({
        // RN-SEG-08: la RLS aísla por empresa; lo propio lo filtra el usuario de la sesión.
        where: {
          usuario_id: alcance.usuario_id,
          empresa_id: alcance.empresa_id ?? undefined,
          matricula: { estado: { not: 'cerrado' } },
        },
        select: {
          id: true,
          matricula_id: true,
          curso_id: true,
          estado: true,
          emitido_en: true,
          vence_en: true,
        },
      });
      const tarjetas = tarjetasPorCurso(filas, intentos, certificados);
      // RN-RUT-04 (P-109, #208): candado y «Primero aprueba X» por un prerrequisito de ruta.
      const bloqueos = await bloqueosDe(
        tx,
        alcance.usuario_id,
        tarjetas.flatMap((t) => (t === null ? [] : [t.curso.id])),
        { tras_reinicio: permiteReinicioPrueba(this.config) },
      );
      for (const t of tarjetas) if (t !== null) t.bloqueo = bloqueos.get(t.curso.id) ?? SIN_BLOQUEO;
      return tarjetas;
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
      const creada = await this.bd.conAlcance(alcance, async (tx) => {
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
        const existentes = (
          await tx.matricula.findMany({
            where: { usuario_id: alcance.usuario_id, curso_id: curso.id },
            select: { estado: true, certificados: { select: { estado: true } } },
          })
        ).map((m) => ({
          estado: m.estado,
          certificado_revocado: m.certificados.some((c) => c.estado === 'revocado'),
        }));
        const regla = validarAutoinscripcion(curso, existentes);
        if (!regla.ok) throw errorDeRegla(regla.error);
        // RN-PRO-10 y RN-RUT-04 (P-109, #208): un curso bloqueado responde el mismo 409.
        await exigirSinPrerrequisitos(tx, alcance.usuario_id, curso.id, {
          tras_reinicio: permiteReinicioPrueba(this.config),
        });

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
      await this.automatizaciones.matriculasCreadas([creada.id]);
      await this.membresia.trasCambioDeUsuario(alcance.usuario_id);
      return creada;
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

interface FilaCertificado {
  id: string;
  matricula_id: string;
  curso_id: string;
  estado: EstadoCertificado;
  emitido_en: Date;
  vence_en: Date;
}

/** Una tarjeta por curso (P-96 #194, punto 5) con el estado de calificacionTrabajadorCurso. */
function tarjetasPorCurso(
  filas: readonly FilaCompleta[],
  intentos: readonly FilaIntento[],
  certificados: readonly FilaCertificado[],
): (MatriculaRespuesta | null)[] {
  const porCurso = new Map<string, FilaCompleta[]>();
  for (const f of filas) porCurso.set(f.curso.id, [...(porCurso.get(f.curso.id) ?? []), f]);
  return [...porCurso.entries()].map(([cursoId, grupo]) => {
    const suyos = certificados.filter((c) => c.curso_id === cursoId);
    const espera = grupo[0]?.curso.evaluacion?.espera_horas ?? ESPERA_HORAS_POR_DEFECTO;
    const calificacion = calificacionTrabajadorCurso(
      grupo.map((f) => ({
        id: f.id,
        estado: f.estado,
        nota_minima: Number(f.nota_minima.toString()),
        creado_en: f.creado_en,
        intentos: intentos
          .filter((i) => i.matricula_id === f.id)
          .map((i) => ({
            estado: i.estado,
            nota: i.nota === null ? null : Number(i.nota.toString()),
            iniciado_en: i.iniciado_en,
            enviado_en: i.enviado_en,
          })),
      })),
      suyos,
      espera,
    );
    if (calificacion === null) return null;
    const id = calificacion.recertificacion_matricula_id ?? calificacion.matricula_id;
    const fila = grupo.find((f) => f.id === id);
    if (fila === undefined) return null;
    const r = respuesta(fila, intentos);
    if (r === null) return null;
    const certificado = suyos.find((c) => c.id === calificacion.certificado_id);
    if (certificado !== undefined) {
      r.estado_visible = {
        codigo: calificacion.estado,
        etiqueta: ETIQUETA_ESTADO_VISIBLE[calificacion.estado],
      };
      r.certificado = {
        id: certificado.id,
        estado: certificado.estado,
        vence_en: certificado.vence_en.toISOString().slice(0, 10),
      };
    }
    return r;
  });
}

/** RN-PRO-07: «3 de 5 lecciones disponibles sin conexión» (P-118 #217). */
function conteoLecciones(modulos: FilaCompleta['curso']['modulos']) {
  const lecciones = modulos.flatMap((m) => m.lecciones);
  return {
    lecciones_total: lecciones.length,
    lecciones_descargables: lecciones.filter(leccionDescargable).length,
  };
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
    certificado: null,
    bloqueo: SIN_BLOQUEO,
    curso: {
      id: f.curso.id,
      codigo: f.curso.codigo,
      titulo: f.curso.titulo,
      portada_url: f.curso.portada_url,
      duracion_min: f.curso.duracion_min,
      estado: f.curso.estado,
      categoria: f.curso.categoria,
      ...conteoLecciones(f.curso.modulos),
    },
  });
}
