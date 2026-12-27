import { Inject, Injectable } from '@nestjs/common';
import {
  ContenidoMuestraNoPermitido,
  MENSAJE_CONTENIDO_MUESTRA,
  registrarAuditoria,
  type TransaccionPrisma,
  verificarPublicacionSinMuestra,
} from '@novit/db';
import {
  ESTADOS_MATRICULA_ACTIVA,
  faltantesParaPublicar,
  historialDeVersiones,
  leerDimensionesImagen,
  MENSAJES_FICHA,
  MENSAJE_CODIGO_DUPLICADO,
  MENSAJE_CODIGO_FIJO,
  MENSAJE_TITULO_DUPLICADO,
  mensajePublicacion,
  normalizarFicha,
  normalizarTituloCurso,
  puedeCambiarCodigo,
  puedeEliminarCurso,
  puedeRetirarCurso,
  transicionCurso,
  validarArchivo,
  validarCodigoCurso,
  validarDimensionesPortada,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { exigirEmpresa } from '../../comun/empresa-destino.js';
import { ErrorApi } from '../../comun/error-api.js';
import {
  conflicto,
  errorDeRegla,
  errorValidacion,
  esViolacionUnica,
} from '../../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import { cursoReservado, politicaDe } from '../../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  claveDePortada,
  cursoParaEditar,
  INCLUIR_LECCION,
  PREFIJO_PORTADA_ARCHIVO,
  recursoParaEditar,
  respuestaLeccion,
} from './apoyo.js';
import { FIRMA_CONTENIDO_SCORM, type FirmaContenidoScorm } from './contenido-scorm.js';
import type {
  CategoriaRespuesta,
  CrearCursoDto,
  CursoGestionRespuesta,
  CursoListaRespuesta,
  EditarCursoDto,
  FaltanteRespuesta,
  FiltroCursosGestionDto,
  HistorialVersionesRespuesta,
} from './cursos-gestion.dto.js';

/** Variables de entorno que deciden si se publica contenido «[MUESTRA]» (decisión #24). */
export const ENTORNO_MUESTRA = Symbol('ENTORNO_MUESTRA');
export type EntornoMuestra = Readonly<Record<string, string | undefined>>;

const activas = { estado: { in: [...ESTADOS_MATRICULA_ACTIVA] } };

/**
 * Cursos del editor (HU-A03, #67; 07 §4): alta en borrador con su banco (RN-BAN-01, P-81 #159),
 * edición (RN-CUR-01, RN-CUR-03, RN-CUR-08), publicación (RN-CUR-02, RN-BAN-07, decisión #24),
 * archivo y eliminación (RN-CUR-04, P-79 #157). El admin_empresa edita los cursos de su empresa;
 * los del catálogo general, solo el superadmin (decisión #21).
 */
@Injectable()
export class CursosGestionService {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(ENTORNO_MUESTRA) private readonly entorno: EntornoMuestra,
    @Inject(FIRMA_CONTENIDO_SCORM) private readonly firmaScorm: FirmaContenidoScorm,
  ) {}

  // ── Lectura del editor ─────────────────────────────────────────────────────

  /**
   * Categorías del catálogo para el editor (catálogo común, 03 §4.2). Cada marca ve las que tienen
   * algún curso a su alcance (T-172 #625): las de salud no salen en FeSeguros, ni al revés.
   */
  categorias(alcance: AlcanceSolicitud): Promise<CategoriaRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const todas = await tx.categoria.findMany({
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
        select: { id: true, nombre: true, cursos: { take: 1, select: { id: true } } },
      });
      const conCursos = todas.filter((c) => c.cursos.length > 0);
      const visibles = alcance.alcance === 'todo' || conCursos.length === 0 ? todas : conCursos;
      return visibles.map(({ id, nombre }) => ({ id, nombre }));
    });
  }

  /**
   * Cursos que el usuario administra: los de su empresa en todo estado y los del catálogo general
   * publicados o archivados, que ve sin poder editarlos (decisión #21). El superadmin ve todos.
   */
  async listar(
    alcance: AlcanceSolicitud,
    filtro: FiltroCursosGestionDto,
  ): Promise<CursoListaRespuesta[]> {
    // «Catálogo global» de la consola (P-139, #260): solo el superadmin (RN-SEG-08).
    const general = filtro.catalogo === 'general';
    if (general && alcance.alcance !== 'todo') throw sinPermiso();
    const filas = await this.bd.conAlcance(alcance, (tx) =>
      tx.curso.findMany({
        where: {
          eliminado_en: null,
          ...(filtro.estado === undefined ? {} : { estado: filtro.estado }),
          ...(general ? { empresa_id: null } : {}),
          ...(alcance.alcance === 'todo'
            ? {}
            : {
                OR: [
                  { empresa_id: alcance.empresa_id ?? '' },
                  { empresa_id: null, estado: { in: ['anunciado', 'publicado', 'archivado'] } },
                ],
              }),
          ...(filtro.q === undefined || filtro.q.trim() === ''
            ? {}
            : {
                AND: [
                  {
                    OR: [
                      { titulo: { contains: filtro.q.trim(), mode: 'insensitive' as const } },
                      { codigo: { contains: filtro.q.trim().toUpperCase() } },
                    ],
                  },
                ],
              }),
        },
        orderBy: [{ empresa_id: { sort: 'desc', nulls: 'last' } }, { titulo: 'asc' }],
        include: {
          categoria: { select: { id: true, nombre: true } },
          _count: { select: { matriculas: { where: activas } } },
        },
      }),
    );
    // Columnas MATRICULADOS y FINALIZACIÓN del prototipo: matrículas visibles (RLS: las de la
    // empresa del usuario) y el porcentaje que ya aprobó (propuesto en la pregunta de HU-A03).
    const politica = await this.bd.conAlcance(alcance, (tx) => politicaDe(tx, alcance));
    const porEstado = await this.bd.conAlcance(alcance, (tx) =>
      tx.matricula.groupBy({
        by: ['curso_id', 'estado', 'empresa_id'],
        where: { curso_id: { in: filas.map((c) => c.id) } },
        _count: { _all: true },
      }),
    );
    const conteo = (cursoId: string) => {
      // RN-SEG-15: esas cantidades salen, con su mínimo, en GET /reportes/cursos-privados.
      if (cursoReservado(politica, cursoId)) {
        return { matriculados: null, finalizacion_pct: null, empresas_con_matriculas: 0 };
      }
      const filasCurso = porEstado.filter((g) => g.curso_id === cursoId);
      const total = filasCurso.reduce((n, g) => n + g._count._all, 0);
      const aprobadas = filasCurso
        .filter((g) => g.estado === 'aprobado')
        .reduce((n, g) => n + g._count._all, 0);
      return {
        matriculados: total,
        finalizacion_pct: total === 0 ? null : Math.round((aprobadas * 100) / total),
        empresas_con_matriculas: new Set(filasCurso.map((g) => g.empresa_id)).size,
      };
    };
    return Promise.all(
      filas.map(async (c) => ({
        ...conteo(c.id),
        id: c.id,
        empresa_id: c.empresa_id,
        aseguradora_id: c.aseguradora_id,
        codigo: c.codigo,
        titulo: c.titulo,
        categoria: c.categoria,
        estado: c.estado,
        version: c.version,
        nivel: c.nivel,
        obligatorio: c.obligatorio,
        alto_riesgo: c.alto_riesgo,
        duracion_min: c.duracion_min,
        portada: await this.urlPortada(c.portada_url),
        matriculas_activas: cursoReservado(politica, c.id) ? null : c._count.matriculas,
        editable: c.empresa_id !== null || alcance.alcance === 'todo',
        publicado_en: c.publicado_en?.toISOString() ?? null,
      })),
    );
  }

  /** Curso con su estructura completa y lo que le falta para publicar. */
  async detalle(alcance: AlcanceSolicitud, id: string): Promise<CursoGestionRespuesta> {
    return this.bd.conAlcance(alcance, (tx) => this.leer(tx, alcance, id));
  }

  private async leer(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<CursoGestionRespuesta> {
    const c = await tx.curso.findFirst({
      where: { id, eliminado_en: null },
      include: {
        empresa: { select: { aseguradora_id: true } },
        categoria: { select: { id: true, nombre: true } },
        banco: { select: { id: true } },
        evaluacion: { select: { cantidad_sorteo: true } },
        video_presentacion: { select: { id: true, nombre: true, s3_key: true } },
        modulos: {
          orderBy: { orden: 'asc' },
          include: { lecciones: { orderBy: { orden: 'asc' }, include: INCLUIR_LECCION } },
        },
        _count: { select: { matriculas: { where: activas } } },
      },
    });
    if (c === null) throw noEncontrado();
    const editable = c.empresa_id !== null || alcance.alcance === 'todo';
    // El catálogo general en borrador no es visible para las empresas.
    if (!editable && c.estado === 'borrador') throw noEncontrado();
    if (c.empresa_id !== null && alcance.alcance !== 'todo') {
      if (alcance.empresa_id !== c.empresa_id) throw noEncontrado();
    }
    const preguntas =
      c.banco === null
        ? 0
        : await tx.pregunta.count({ where: { banco_id: c.banco.id, eliminado_en: null } });
    const faltantes = this.faltantes(c, preguntas);
    const vista = (p: { id: string; punto_entrada: string }) =>
      this.firmaScorm.url(p.id, p.punto_entrada);
    return {
      id: c.id,
      empresa_id: c.empresa_id,
      aseguradora_id: c.aseguradora_id,
      codigo: c.codigo,
      titulo: c.titulo,
      categoria: c.categoria,
      estado: c.estado,
      version: c.version,
      nivel: c.nivel,
      obligatorio: c.obligatorio,
      alto_riesgo: c.alto_riesgo,
      duracion_min: c.duracion_min,
      portada: await this.urlPortada(c.portada_url),
      portada_url: c.portada_url,
      matriculas_activas: cursoReservado(await politicaDe(tx, alcance), c.id)
        ? null
        : c._count.matriculas,
      editable,
      publicado_en: c.publicado_en?.toISOString() ?? null,
      descripcion: c.descripcion,
      // Ficha del curso (T-80 #435, RN-CUR-11).
      instructor_nombre: c.instructor_nombre,
      instructor_cargo: c.instructor_nombre === null ? null : c.instructor_cargo,
      aprendizajes: c.aprendizajes,
      habilidades: c.habilidades,
      video_presentacion:
        c.video_presentacion === null
          ? null
          : {
              id: c.video_presentacion.id,
              nombre: c.video_presentacion.nombre,
              url: await this.almacen.urlFirmada(c.video_presentacion.s3_key),
            },
      banco_id: c.banco?.id ?? null,
      preguntas_en_banco: preguntas,
      cantidad_sorteo: c.evaluacion?.cantidad_sorteo ?? null,
      modulos: c.modulos.map((m) => ({
        id: m.id,
        curso_id: m.curso_id,
        titulo: m.titulo,
        orden: m.orden,
        lecciones: m.lecciones.map((l) => respuestaLeccion(l, vista)),
      })),
      faltantes,
    };
  }

  private faltantes(
    c: {
      portada_url: string;
      descripcion: string;
      modulos: { lecciones: unknown[] }[];
      evaluacion: { cantidad_sorteo: number } | null;
    },
    preguntas: number,
  ): FaltanteRespuesta[] {
    return faltantesParaPublicar({
      portada_url: c.portada_url,
      descripcion: c.descripcion,
      lecciones_por_modulo: c.modulos.map((m) => m.lecciones.length),
      evaluacion: c.evaluacion,
      preguntas_en_banco: preguntas,
    }).map((f) => ({ campo: f.campo, codigo: f.regla, mensaje: f.mensaje }));
  }

  /** URL para mostrar la portada: firmada si está en el almacenamiento privado. */
  async urlPortada(portadaUrl: string): Promise<string | null> {
    if (portadaUrl.trim() === '') return null;
    const clave = claveDePortada(portadaUrl);
    return clave === null ? portadaUrl : this.almacen.urlFirmada(clave);
  }

  // ── Alta y edición ─────────────────────────────────────────────────────────

  /**
   * POST /cursos: curso en borrador con su código (RN-CUR-01, RN-CUR-08) y su banco de preguntas,
   * que se crea solo con el título del curso (RN-BAN-01, propuesta de P-81 #159).
   */
  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearCursoDto,
    ip: string | null,
  ): Promise<CursoGestionRespuesta> {
    const titulo = valor(normalizarTituloCurso(dto.titulo), 'titulo');
    const codigo = valor(validarCodigoCurso(dto.codigo), 'codigo');
    const empresaId = this.empresaDelCurso(alcance, dto.empresa_id);
    // T-172 (#625): solo NOVIT destina un curso general a una aseguradora.
    const aseguradoraId =
      alcance.alcance === 'todo'
        ? (dto.aseguradora_id ?? (empresaId === null ? (alcance.marca?.id ?? null) : null))
        : null;
    return this.escribir(alcance, async (tx) => {
      if (empresaId !== null) await exigirEmpresa(tx, empresaId);
      if (aseguradoraId !== null) await this.exigirAseguradora(tx, aseguradoraId, empresaId);
      await this.exigirCategoria(tx, dto.categoria_id);
      await this.exigirTituloLibre(tx, empresaId, titulo);
      await this.exigirCodigoLibre(tx, empresaId, codigo);
      const curso = await tx.curso.create({
        data: {
          empresa_id: empresaId,
          aseguradora_id: aseguradoraId,
          categoria_id: dto.categoria_id,
          codigo,
          titulo,
          descripcion: dto.descripcion?.trim() ?? '',
          portada_url: '',
          duracion_min: 0,
          nivel: dto.nivel ?? 'basico',
          obligatorio: dto.obligatorio ?? false,
          alto_riesgo: dto.alto_riesgo ?? false,
          estado: 'borrador',
          version: 1,
        },
      });
      await tx.bancoPreguntas.create({
        data: { empresa_id: empresaId, curso_id: curso.id, nombre: titulo },
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        accion: 'curso.crear',
        entidad: 'curso',
        entidad_id: curso.id,
        despues: {
          codigo,
          titulo,
          estado: 'borrador',
          ...(aseguradoraId === null ? {} : { aseguradora_id: aseguradoraId }),
        },
        ip,
      });
      return this.leer(tx, alcance, curso.id);
    });
  }

  /**
   * PATCH /cursos/{id}: datos generales y portada. Estos cambios no crean versión (propuesta de
   * P-80, #158); los de contenido van por los módulos y las lecciones. El código solo cambia en
   * borrador (RN-CUR-08).
   */
  async editar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarCursoDto,
    ip: string | null,
  ): Promise<CursoGestionRespuesta> {
    const titulo =
      dto.titulo === undefined ? undefined : valor(normalizarTituloCurso(dto.titulo), 'titulo');
    const codigo =
      dto.codigo === undefined ? undefined : valor(validarCodigoCurso(dto.codigo), 'codigo');
    return this.escribir(alcance, async (tx) => {
      const curso = await cursoParaEditar(tx, alcance, id);
      const datos: Record<string, unknown> = {};
      // RN-CUR-11 (T-80 #435): la ficha del curso. No crea versión (decisión #158).
      Object.assign(datos, await this.fichaValida(tx, alcance, curso, dto));
      if (titulo !== undefined && titulo !== curso.titulo) {
        await this.exigirTituloLibre(tx, curso.empresa_id, titulo, id);
        datos.titulo = titulo;
      }
      if (codigo !== undefined && codigo !== curso.codigo) {
        if (!puedeCambiarCodigo(curso.estado, curso.publicado_en !== null)) {
          throw conflicto(MENSAJE_CODIGO_FIJO);
        }
        await this.exigirCodigoLibre(tx, curso.empresa_id, codigo, id);
        datos.codigo = codigo;
      }
      if (dto.categoria_id !== undefined) {
        await this.exigirCategoria(tx, dto.categoria_id);
        datos.categoria_id = dto.categoria_id;
      }
      if (dto.descripcion !== undefined) datos.descripcion = dto.descripcion.trim();
      if (dto.nivel !== undefined) datos.nivel = dto.nivel;
      if (dto.obligatorio !== undefined) datos.obligatorio = dto.obligatorio;
      if (dto.alto_riesgo !== undefined) datos.alto_riesgo = dto.alto_riesgo;
      if (dto.portada_recurso_id !== undefined) {
        datos.portada_url = await this.portadaValida(
          tx,
          alcance,
          curso.empresa_id,
          dto.portada_recurso_id,
        );
      }
      if (Object.keys(datos).length > 0) {
        await tx.curso.update({ where: { id }, data: datos });
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: curso.empresa_id,
          accion: 'curso.editar',
          entidad: 'curso',
          entidad_id: id,
          antes: { titulo: curso.titulo, codigo: curso.codigo },
          despues: datos,
          ip,
        });
      }
      return this.leer(tx, alcance, id);
    });
  }

  /**
   * RN-CUR-11 (T-80 #435; P-178 #433, punto 2): instructor, «Lo que aprenderás», habilidades y
   * video de presentación. Solo cambia lo enviado; null o vacío lo quita. El video es un recurso de
   * tipo video ya subido de la misma empresa del curso (uno de otra empresa responde 404, como la
   * portada).
   */
  private async fichaValida(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    curso: { id: string; empresa_id: string | null },
    dto: EditarCursoDto,
  ): Promise<Record<string, unknown>> {
    const tocaFicha =
      dto.instructor_nombre !== undefined ||
      dto.instructor_cargo !== undefined ||
      dto.aprendizajes !== undefined ||
      dto.habilidades !== undefined;
    const datos: Record<string, unknown> = {};
    if (tocaFicha) {
      const actual = await tx.curso.findUniqueOrThrow({
        where: { id: curso.id },
        select: { instructor_nombre: true },
      });
      const ficha = normalizarFicha(
        {
          ...(dto.instructor_nombre === undefined
            ? {}
            : { instructor_nombre: dto.instructor_nombre }),
          ...(dto.instructor_cargo === undefined ? {} : { instructor_cargo: dto.instructor_cargo }),
          ...(dto.aprendizajes === undefined ? {} : { aprendizajes: dto.aprendizajes }),
          ...(dto.habilidades === undefined ? {} : { habilidades: dto.habilidades }),
        },
        actual,
      );
      if (!ficha.ok) throw errorDeRegla(ficha.error, ficha.campo);
      Object.assign(datos, ficha.valor);
    }
    if (dto.video_presentacion_recurso_id === null) {
      datos.video_presentacion_recurso_id = null;
    } else if (dto.video_presentacion_recurso_id !== undefined) {
      const campo = 'video_presentacion_recurso_id';
      const r = await recursoParaEditar(tx, alcance, dto.video_presentacion_recurso_id);
      if (r.empresa_id !== curso.empresa_id) throw noEncontrado();
      if (r.tipo !== 'video' || !(await this.almacen.existe(r.s3_key))) {
        throw errorValidacion([{ campo, codigo: 'RN-CUR-11', mensaje: MENSAJES_FICHA.video }]);
      }
      datos.video_presentacion_recurso_id = r.id;
    }
    return datos;
  }

  /**
   * «Historial de versiones» del editor (T-80 #435; P-178 #433, punto 12): solo lectura, con la
   * versión y su fecha, de registro_auditoria. Ve el historial quien ve el curso en el editor
   * (RN-SEG-08, decisión #21). Los registros de un curso del catálogo general no tienen empresa y la
   * RLS no se los muestra al admin_empresa: ya comprobado el acceso al curso, se leen con el rol del
   * sistema, solo las acciones de ese curso y solo la versión y la fecha.
   */
  async versiones(alcance: AlcanceSolicitud, id: string): Promise<HistorialVersionesRespuesta> {
    const curso = await this.bd.conAlcance(alcance, async (tx) => {
      const leido = await this.leer(tx, alcance, id);
      const fila = await tx.curso.findUniqueOrThrow({
        where: { id },
        select: { creado_en: true, publicado_en: true },
      });
      return { version: leido.version, empresa_id: leido.empresa_id, ...fila };
    });
    const registros = await this.bd.conSistema((tx) =>
      tx.registroAuditoria.findMany({
        where: {
          entidad: 'curso',
          entidad_id: id,
          empresa_id: curso.empresa_id,
          accion: { in: ['curso.version', 'curso.publicar'] },
        },
        orderBy: { creado_en: 'asc' },
        select: { accion: true, despues: true, creado_en: true },
      }),
    );
    const primeraPublicacion =
      registros.find((r) => r.accion === 'curso.publicar')?.creado_en ?? curso.publicado_en;
    const cambios = registros
      .filter((r) => r.accion === 'curso.version')
      .map((r) => ({ version: versionDe(r.despues), fecha: r.creado_en }));
    return {
      datos: historialDeVersiones({
        versionActual: curso.version,
        creadoEn: curso.creado_en,
        primeraPublicacion,
        cambios,
      }),
    };
  }

  /**
   * RN-CUR-03 · La portada es una imagen ya subida del mismo curso (empresa): JPG, PNG o WebP de
   * al menos 1280×720 y hasta 5 MB. Se guarda la imagen original y se muestra recortada a 16:9 al
   * centro (CSS `aspect-ratio` y `object-fit: cover`); la pregunta de HU-A03 lo deja propuesto.
   */
  private async portadaValida(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    empresaId: string | null,
    recursoId: string,
  ): Promise<string> {
    const r = await recursoParaEditar(tx, alcance, recursoId);
    const campo = 'portada_recurso_id';
    if (r.empresa_id !== empresaId) throw noEncontrado();
    const contenido = await this.almacen.leer(r.s3_key);
    const tipo = validarArchivo({
      tipo: 'portada',
      mime: r.mime,
      bytes: contenido?.length ?? Number(r.bytes),
    });
    if (!tipo.ok) throw errorDeRegla(tipo.error, campo);
    if (contenido === null) {
      throw errorValidacion([
        { campo, codigo: 'RN-CUR-03', mensaje: 'Sube la imagen de la portada antes de usarla.' },
      ]);
    }
    const dimensiones = validarDimensionesPortada(leerDimensionesImagen(contenido));
    if (!dimensiones.ok) throw errorDeRegla(dimensiones.error, campo);
    return `${PREFIJO_PORTADA_ARCHIVO}${r.s3_key}`;
  }

  // ── Publicar, archivar y eliminar ──────────────────────────────────────────

  /**
   * POST /cursos/{id}/publicar (RN-CUR-02, RN-BAN-07, decisión #24): borrador o archivado →
   * publicado (P-79, #157). Si falta algo responde 422 con la lista en `fields` y el curso no
   * cambia. Recalcula la duración con la suma de las lecciones.
   */
  async publicar(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<CursoGestionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = await cursoParaEditar(tx, alcance, id);
      const destino = transicionCurso(curso.estado, 'publicar');
      if (!destino.ok) throw errorDeRegla(destino.error);

      const c = await tx.curso.findUniqueOrThrow({
        where: { id },
        include: {
          banco: { select: { id: true, nombre: true } },
          evaluacion: { select: { cantidad_sorteo: true } },
          modulos: {
            include: {
              lecciones: {
                select: {
                  titulo: true,
                  duracion_min: true,
                  contenido_texto: true,
                  recurso: { select: { nombre: true } },
                  materiales: { select: { nombre: true } },
                },
              },
            },
          },
        },
      });
      const preguntas =
        c.banco === null
          ? []
          : await tx.pregunta.findMany({
              where: { banco_id: c.banco.id, eliminado_en: null },
              select: { enunciado: true },
            });
      const faltantes = this.faltantes(c, preguntas.length);
      const lecciones = c.modulos.flatMap((m) => m.lecciones);
      try {
        verificarPublicacionSinMuestra(this.entorno, [
          c.titulo,
          c.descripcion,
          // Ficha del curso (T-80 #435, RN-CUR-11): también se muestra al trabajador.
          c.instructor_nombre,
          c.instructor_cargo,
          ...c.aprendizajes,
          ...c.habilidades,
          c.banco?.nombre,
          ...c.modulos.map((m) => m.titulo),
          ...lecciones.flatMap((l) => [
            l.titulo,
            l.contenido_texto,
            l.recurso?.nombre,
            ...l.materiales.map((x) => x.nombre),
          ]),
          ...preguntas.map((p) => p.enunciado),
        ]);
      } catch (error) {
        if (!(error instanceof ContenidoMuestraNoPermitido)) throw error;
        faltantes.push({
          campo: 'muestra',
          codigo: 'decision-24',
          mensaje: MENSAJE_CONTENIDO_MUESTRA,
        });
      }
      if (faltantes.length > 0) {
        const requisitos = faltantes.filter((f) => f.campo !== 'muestra');
        throw new ErrorApi(
          'VALIDACION',
          requisitos.length > 0
            ? mensajePublicacion(
                requisitos.map((f) => ({
                  campo: f.campo as 'portada',
                  regla: f.codigo as 'RN-CUR-02',
                  mensaje: f.mensaje,
                })),
              )
            : MENSAJE_CONTENIDO_MUESTRA,
          422,
          faltantes.map((f) => ({ campo: f.campo, codigo: f.codigo, mensaje: f.mensaje })),
        );
      }

      const ahora = new Date();
      await tx.curso.update({
        where: { id },
        data: {
          estado: destino.valor,
          publicado_en: ahora,
          duracion_min: Math.min(
            32_767,
            lecciones.reduce((s, l) => s + l.duracion_min, 0),
          ),
        },
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: curso.empresa_id,
        accion: 'curso.publicar',
        entidad: 'curso',
        entidad_id: id,
        antes: { estado: curso.estado },
        despues: { estado: destino.valor, version: curso.version },
        ip,
      });
      return this.leer(tx, alcance, id);
    });
  }

  /** POST /cursos/{id}/archivar (RN-CUR-04): publicado → archivado; las matrículas siguen. */
  async archivar(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<CursoGestionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = await cursoParaEditar(tx, alcance, id);
      await this.exigirNoEsCursoBase(tx, id);
      const destino = transicionCurso(curso.estado, 'archivar');
      if (!destino.ok) throw errorDeRegla(destino.error);
      await tx.curso.update({ where: { id }, data: { estado: destino.valor } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: curso.empresa_id,
        accion: 'curso.archivar',
        entidad: 'curso',
        entidad_id: id,
        antes: { estado: curso.estado },
        despues: { estado: destino.valor },
        ip,
      });
      return this.leer(tx, alcance, id);
    });
  }

  /**
   * DELETE /cursos/{id} (propuesta de P-79, #157): borrado lógico si no tiene matrículas activas;
   * con ellas, 409 «Archívalo en lugar de eliminarlo.» (RN-CUR-04).
   */
  async eliminar(alcance: AlcanceSolicitud, id: string, ip: string | null): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const curso = await cursoParaEditar(tx, alcance, id);
      await this.exigirNoEsCursoBase(tx, id);
      const matriculas = await tx.matricula.count({ where: { curso_id: id, ...activas } });
      const permitido = puedeEliminarCurso(matriculas);
      if (!permitido.ok) throw errorDeRegla(permitido.error);
      await tx.curso.update({ where: { id }, data: { eliminado_en: new Date() } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: curso.empresa_id,
        accion: 'curso.eliminar',
        entidad: 'curso',
        entidad_id: id,
        antes: { codigo: curso.codigo, titulo: curso.titulo, estado: curso.estado },
        despues: { eliminado: true },
        ip,
      });
    });
  }

  // ── Apoyo ──────────────────────────────────────────────────────────────────

  /**
   * RN-CUR-04 · El curso base de una aseguradora (`aseguradora.curso_base_id`) no se archiva ni se
   * elimina: 409 CONFLICTO (P-139, #260; CP-CUR-16). Solo un curso del catálogo general puede serlo.
   */
  private async exigirNoEsCursoBase(tx: TransaccionPrisma, cursoId: string): Promise<void> {
    const aseguradora = await tx.aseguradora.findFirst({
      where: { curso_base_id: cursoId },
      orderBy: { creado_en: 'asc' },
      select: { razon_social: true },
    });
    const permitido = puedeRetirarCurso(aseguradora?.razon_social ?? null);
    if (!permitido.ok) throw errorDeRegla(permitido.error);
  }

  /**
   * Empresa del curso nuevo (RN-SEG-08, decisión #21): el admin_empresa crea en la suya (otra
   * empresa es 404); el superadmin, en la que indique o, sin empresa, en el catálogo general.
   */
  private empresaDelCurso(alcance: AlcanceSolicitud, pedida: string | undefined): string | null {
    if (alcance.alcance === 'todo') return pedida ?? null;
    if (alcance.alcance === 'empresa' && alcance.empresa_id !== null) {
      if (pedida !== undefined && pedida !== alcance.empresa_id) throw noEncontrado();
      return alcance.empresa_id;
    }
    throw sinPermiso();
  }

  /** T-172 (#625): la aseguradora del curso general existe y está activa; un curso propio no lleva. */
  private async exigirAseguradora(
    tx: TransaccionPrisma,
    id: string,
    empresaId: string | null,
  ): Promise<void> {
    const campo = 'aseguradora_id';
    if (empresaId !== null) {
      throw errorValidacion([
        {
          campo,
          codigo: 'solo_general',
          mensaje: 'Un curso propio de una empresa no lleva aseguradora.',
        },
      ]);
    }
    const a = await tx.aseguradora.findFirst({
      where: { id, estado: 'activa' },
      select: { id: true },
    });
    if (a === null) {
      throw errorValidacion([
        { campo, codigo: 'existe', mensaje: 'Elige una aseguradora activa.' },
      ]);
    }
  }

  private async exigirCategoria(tx: TransaccionPrisma, id: string): Promise<void> {
    const c = await tx.categoria.findUnique({ where: { id }, select: { id: true } });
    if (c === null) {
      throw errorValidacion([
        { campo: 'categoria_id', codigo: 'existe', mensaje: 'Elige una categoría válida.' },
      ]);
    }
  }

  /** RN-CUR-01 · Título único en la empresa (o en el catálogo general), sin mayúsculas ni tildes. */
  private async exigirTituloLibre(
    tx: TransaccionPrisma,
    empresaId: string | null,
    titulo: string,
    excepto?: string,
  ): Promise<void> {
    const id = excepto ?? null;
    const [fila] = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM curso
      WHERE empresa_id IS NOT DISTINCT FROM ${empresaId}::uuid
        AND lower(public.sin_tildes(titulo)) = lower(public.sin_tildes(${titulo}))
        AND (${id}::uuid IS NULL OR id <> ${id}::uuid)`;
    if ((fila?.n ?? 0) > 0) throw conflicto(MENSAJE_TITULO_DUPLICADO);
  }

  /**
   * RN-CUR-08 · Único entre el catálogo general y la empresa: un curso propio no repite un código
   * general ni uno de su empresa; un curso general no repite ninguno (lo revisa el superadmin, que
   * ve todos). Incluye los cursos eliminados, como el índice único de la base.
   */
  private async exigirCodigoLibre(
    tx: TransaccionPrisma,
    empresaId: string | null,
    codigo: string,
    excepto?: string,
  ): Promise<void> {
    const n = await tx.curso.count({
      where: {
        codigo,
        ...(excepto === undefined ? {} : { id: { not: excepto } }),
        ...(empresaId === null ? {} : { OR: [{ empresa_id: null }, { empresa_id: empresaId }] }),
      },
    });
    if (n > 0) throw conflicto(MENSAJE_CODIGO_DUPLICADO);
  }

  /** Transacción de escritura; un choque con un índice único (carrera) también es 409. */
  private async escribir<T>(
    alcance: AlcanceSolicitud,
    trabajo: (tx: TransaccionPrisma) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.bd.conAlcance(alcance, trabajo);
    } catch (error) {
      if (esViolacionUnica(error)) {
        throw conflicto(
          JSON.stringify(error).includes('titulo')
            ? MENSAJE_TITULO_DUPLICADO
            : MENSAJE_CODIGO_DUPLICADO,
        );
      }
      throw error;
    }
  }
}

function valor<T>(
  r: { ok: true; valor: T } | { ok: false; error: Parameters<typeof errorDeRegla>[0] },
  campo: string,
): T {
  if (!r.ok) throw errorDeRegla(r.error, campo);
  return r.valor;
}

/** Versión que creó un registro curso.version (`despues.version`); 0 si no se puede leer. */
function versionDe(despues: unknown): number {
  if (typeof despues !== 'object' || despues === null) return 0;
  const v = (despues as { version?: unknown }).version;
  return typeof v === 'number' ? v : 0;
}
