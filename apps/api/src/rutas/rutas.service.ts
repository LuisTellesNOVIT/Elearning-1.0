import { Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type CursoDeRuta,
  type EstadoRuta,
  MENSAJES_RUTA,
  MINIMO_PERSONAS,
  type TipoAsignacion,
  transicionRuta,
  validarCursosRuta,
  validarRutaAsignable,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { empresaDestino, exigirEmpresa } from '../comun/empresa-destino.js';
import { conflicto, errorDeRegla, errorValidacion } from '../comun/errores-negocio.js';
import { noEncontrado } from '../seguridad/alcance.js';
import {
  cursoReservado,
  politicaDe,
  type PoliticaPrivacidad,
  privacidadDe,
} from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { avancePorRuta } from './avance-rutas.js';
import {
  ACCION_MATRICULA_RUTA,
  type CargaMatriculaRutas,
  MatriculaRutasService,
  type OmisionRuta,
} from './matricula-rutas.service.js';
import type {
  AsignacionRespuesta,
  AsignarRutaDto,
  CrearRutaDto,
  CursoRutaDto,
  EditarRutaDto,
  ListaAsignacionesRespuesta,
  ListaRutasRespuesta,
  RutaRespuesta,
} from './rutas.dto.js';
import { cursosDeLaEmpresa } from '../cursos/alcance-marca.js';

const SELECCION_RUTA = {
  id: true,
  empresa_id: true,
  nombre: true,
  descripcion: true,
  estado: true,
  creado_en: true,
  actualizado_en: true,
  cursos: {
    orderBy: { orden: 'asc' },
    select: {
      curso_id: true,
      orden: true,
      prerrequisito_curso_id: true,
      curso: {
        select: {
          id: true,
          codigo: true,
          titulo: true,
          duracion_min: true,
          estado: true,
          empresa_id: true,
          eliminado_en: true,
        },
      },
    },
  },
  _count: { select: { asignaciones: true } },
} as const;

interface FilaRuta {
  id: string;
  empresa_id: string;
  nombre: string;
  descripcion: string | null;
  estado: EstadoRuta;
  creado_en: Date;
  actualizado_en: Date;
  cursos: {
    curso_id: string;
    orden: number;
    prerrequisito_curso_id: string | null;
    curso: {
      id: string;
      codigo: string;
      titulo: string;
      duracion_min: number;
      estado: string;
      empresa_id: string | null;
      eliminado_en: Date | null;
    };
  }[];
  _count: { asignaciones: number };
}

/** La lista del superadmin reúne las matrículas de rutas de todas las empresas (como #74). */
const TIEMPO_LISTA_MS = 30_000;

/** Filtro de las rutas que ve el alcance (RN-SEG-08): la RLS ya lo aplica, se repite aquí. */
const filtroRutas = (alcance: AlcanceSolicitud): Record<string, unknown> =>
  alcance.alcance === 'todo' ? {} : { empresa_id: alcance.empresa_id ?? '' };

/**
 * Editor y asignaciones de rutas (HU-A07, #80; 07 §5): GET · POST · PATCH /rutas y
 * GET · POST · DELETE /rutas/{id}/asignaciones, con ruta.gestionar (AE de su empresa, SA todo).
 * RN-RUT-01, RN-RUT-04 al guardar, 08 (P-111 #210) y RN-RUT-02 en cola (MatriculaRutasService).
 * Una ruta o un destino de otra empresa responde 404 NO_ENCONTRADO (RN-SEG-08, CP-RUT-11).
 */
@Injectable()
export class RutasService {
  private readonly logger = new Logger(RutasService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly matricula: MatriculaRutasService,
  ) {}

  /** GET /rutas, con el avance promedio de cada ruta activa (T-82 #437; P-178 #433, punto 3). */
  async listar(alcance: AlcanceSolicitud): Promise<ListaRutasRespuesta> {
    const { filas, avances } = await this.bd.conAlcance(
      alcance,
      async (tx) => {
        const filas: FilaRuta[] = await tx.ruta.findMany({
          where: filtroRutas(alcance),
          orderBy: [{ actualizado_en: 'desc' }, { id: 'asc' }],
          select: SELECCION_RUTA,
        });
        const privacidad = await privacidadDe(tx, alcance);
        const avances = await avancePorRuta(
          tx,
          filas
            .filter((f) => f.estado === 'activa')
            .map((f) => ({
              id: f.id,
              empresa_id: f.empresa_id,
              curso_ids: f.cursos
                .filter(
                  (c) => c.curso.eliminado_en === null && !privacidad.ocultos.includes(c.curso_id),
                )
                .map((c) => c.curso_id),
            }))
            .filter((r) => privacidad.nivel === 'detalle' || r.curso_ids.length > 0),
          privacidad.nivel === 'cantidades' ? MINIMO_PERSONAS : 1,
        );
        return { filas, avances };
      },
      { timeout: TIEMPO_LISTA_MS },
    );
    // Primero las activas, después los borradores y al final las archivadas.
    const orden: Record<string, number> = { activa: 0, borrador: 1, archivada: 2 };
    const datos = filas
      .map((f) => Object.assign(respuesta(f), { avance_pct: avances.get(f.id) ?? null }))
      .sort((a, b) => (orden[a.estado] ?? 3) - (orden[b.estado] ?? 3));
    return { datos, total: datos.length };
  }

  async obtener(alcance: AlcanceSolicitud, id: string): Promise<RutaRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => respuesta(await buscarRuta(tx, alcance, id)));
  }

  /** POST /rutas: nace en borrador (08, P-111 #210) con de 1 a 30 cursos (RN-RUT-01). */
  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearRutaDto,
    ip: string | null,
  ): Promise<RutaRespuesta> {
    const empresaId = empresaDestino(alcance, dto.empresa_id);
    return this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresa(tx, empresaId);
      const cursos = await validarCursos(tx, empresaId, dto.cursos, new Set());
      const ruta = await tx.ruta.create({
        data: {
          empresa_id: empresaId,
          nombre: dto.nombre.trim(),
          descripcion: limpiar(dto.descripcion),
          estado: 'borrador',
        },
        select: { id: true },
      });
      await tx.rutaCurso.createMany({ data: cursos.map((c) => ({ ruta_id: ruta.id, ...c })) });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        accion: 'ruta.crear',
        entidad: 'ruta',
        entidad_id: ruta.id,
        despues: { nombre: dto.nombre.trim(), estado: 'borrador', cursos: cursos.length },
        ip,
      });
      return respuesta(await buscarRuta(tx, alcance, ruta.id));
    });
  }

  /**
   * PATCH /rutas/{id}: nombre, descripción, cursos y estado (08). Agregar un curso a una ruta activa
   * y activar otra vez una archivada matriculan en cola a quienes la tienen asignada (P-111, #210).
   */
  async editar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarRutaDto,
    ip: string | null,
  ): Promise<RutaRespuesta> {
    const { ruta, carga } = await this.bd.conAlcance(alcance, async (tx) => {
      // La fila queda tomada hasta el fin de la transacción: dos ediciones no se pisan.
      await tx.$queryRaw`SELECT id FROM ruta WHERE id = ${id}::uuid FOR UPDATE`;
      const actual = await buscarRuta(tx, alcance, id);
      const antes = new Set(actual.cursos.map((c) => c.curso_id));
      let cantidad = actual.cursos.length;
      let agregados: string[] = [];
      if (dto.cursos !== undefined) {
        const cursos = await validarCursos(tx, actual.empresa_id, dto.cursos, antes);
        cantidad = cursos.length;
        agregados = cursos.map((c) => c.curso_id).filter((c) => !antes.has(c));
        // Se reemplaza la lista: (ruta_id, orden) y (ruta_id, curso_id) son únicos.
        await tx.rutaCurso.deleteMany({ where: { ruta_id: id } });
        await tx.rutaCurso.createMany({ data: cursos.map((c) => ({ ruta_id: id, ...c })) });
      }
      const estado = dto.estado ?? actual.estado;
      const paso = transicionRuta(actual.estado, estado, cantidad);
      if (!paso.ok) throw errorDeRegla(paso.error, 'estado');
      await tx.ruta.update({
        where: { id },
        data: {
          ...(dto.nombre === undefined ? {} : { nombre: dto.nombre.trim() }),
          ...(dto.descripcion === undefined ? {} : { descripcion: limpiar(dto.descripcion) }),
          estado,
          // Cambiar solo los cursos también cuenta como edición.
          actualizado_en: new Date(),
        },
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: actual.empresa_id,
        accion: actual.estado === estado ? 'ruta.editar' : 'ruta.cambiar_estado',
        entidad: 'ruta',
        entidad_id: id,
        antes: { nombre: actual.nombre, estado: actual.estado, cursos: actual.cursos.length },
        despues: {
          nombre: dto.nombre?.trim() ?? actual.nombre,
          estado,
          cursos: cantidad,
          ...(agregados.length > 0 ? { cursos_agregados: agregados } : {}),
        },
        ip,
      });
      let carga: CargaMatriculaRutas | null = null;
      if (estado === 'activa' && actual.estado === 'archivada') {
        carga = { tipo: 'ruta', ruta_id: id };
      } else if (estado === 'activa' && agregados.length > 0) {
        carga = { tipo: 'ruta', ruta_id: id, curso_ids: agregados };
      }
      return { ruta: respuesta(await buscarRuta(tx, alcance, id)), carga };
    });
    if (carga !== null) await this.encolarTrasGuardar(carga);
    return ruta;
  }

  // ── Asignaciones ──────────────────────────────────────────────────────────

  /**
   * POST /rutas/{id}/asignaciones: solo una ruta activa (409 «Activa la ruta antes de asignarla.»).
   * El destino es de la empresa de la ruta (404 si no). Matricula en cola (RN-RUT-02).
   */
  async asignar(
    alcance: AlcanceSolicitud,
    rutaId: string,
    dto: AsignarRutaDto,
    ip: string | null,
  ): Promise<AsignacionRespuesta> {
    const asignacion = await this.bd.conAlcance(alcance, async (tx) => {
      await tx.$queryRaw`SELECT id FROM ruta WHERE id = ${rutaId}::uuid FOR UPDATE`;
      const ruta = await buscarRuta(tx, alcance, rutaId);
      const objetivo = await objetivoDe(tx, ruta.empresa_id, dto.tipo, dto.objetivo_id);
      if (objetivo === null) throw noEncontrado();
      const asignable = validarRutaAsignable(ruta.estado);
      if (!asignable.ok) throw errorDeRegla(asignable.error);
      const repetida = await tx.rutaAsignacion.findFirst({
        where: { ruta_id: rutaId, tipo: dto.tipo, objetivo_id: dto.objetivo_id },
        select: { id: true },
      });
      if (repetida !== null) throw conflicto(MENSAJES_RUTA.asignacionRepetida);
      const creada = await tx.rutaAsignacion.create({
        data: {
          ruta_id: rutaId,
          tipo: dto.tipo,
          objetivo_id: dto.objetivo_id,
          plazo_dias: dto.plazo_dias ?? null,
        },
        select: {
          id: true,
          ruta_id: true,
          tipo: true,
          objetivo_id: true,
          plazo_dias: true,
          creado_en: true,
        },
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: ruta.empresa_id,
        accion: 'ruta.asignar',
        entidad: 'ruta_asignacion',
        entidad_id: creada.id,
        despues: {
          ruta_id: rutaId,
          tipo: dto.tipo,
          objetivo_id: dto.objetivo_id,
          plazo_dias: creada.plazo_dias,
        },
        ip,
      });
      return asignacionRespuesta(creada, objetivo, []);
    });
    await this.encolarTrasGuardar({ tipo: 'asignacion', asignacion_id: asignacion.id });
    return asignacion;
  }

  /** GET /rutas/{id}/asignaciones: con tipo, destino, plazo y cuántas matrículas creó (P-111). */
  async asignaciones(
    alcance: AlcanceSolicitud,
    rutaId: string,
  ): Promise<ListaAsignacionesRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const ruta = await buscarRuta(tx, alcance, rutaId);
      const filas = await tx.rutaAsignacion.findMany({
        where: { ruta_id: rutaId },
        orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          ruta_id: true,
          tipo: true,
          objetivo_id: true,
          plazo_dias: true,
          creado_en: true,
        },
      });
      const corridas = await tx.registroAuditoria.findMany({
        where: {
          accion: ACCION_MATRICULA_RUTA,
          entidad: 'ruta_asignacion',
          entidad_id: { in: filas.map((f) => f.id) },
        },
        orderBy: { creado_en: 'asc' },
        select: { entidad_id: true, despues: true },
      });
      const politica = await politicaDe(tx, alcance);
      const datos: AsignacionRespuesta[] = [];
      for (const f of filas) {
        const objetivo = (await objetivoDe(tx, ruta.empresa_id, f.tipo, f.objetivo_id)) ?? {
          id: f.objetivo_id,
          nombre: 'Ya no existe',
        };
        datos.push(
          asignacionRespuesta(
            f,
            objetivo,
            corridas
              .filter((c) => c.entidad_id === f.id)
              .map((c) => sinReservados(leerCorrida(c.despues), politica)),
          ),
        );
      }
      return { datos, total: datos.length };
    });
  }

  /**
   * DELETE /rutas/{id}/asignaciones/{asignacion_id}: deja de matricular a quienes lleguen después y
   * no cierra matrículas (P-111, #210).
   */
  async quitarAsignacion(
    alcance: AlcanceSolicitud,
    rutaId: string,
    asignacionId: string,
    ip: string | null,
  ): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const ruta = await buscarRuta(tx, alcance, rutaId);
      const a = await tx.rutaAsignacion.findFirst({
        where: { id: asignacionId, ruta_id: rutaId },
        select: { id: true, tipo: true, objetivo_id: true, plazo_dias: true },
      });
      if (a === null) throw noEncontrado();
      await tx.rutaAsignacion.delete({ where: { id: a.id } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: ruta.empresa_id,
        accion: 'ruta.quitar_asignacion',
        entidad: 'ruta_asignacion',
        entidad_id: a.id,
        antes: {
          ruta_id: rutaId,
          tipo: a.tipo,
          objetivo_id: a.objetivo_id,
          plazo_dias: a.plazo_dias,
        },
        ip,
      });
    });
  }

  /**
   * Encola la corrida después de confirmar (#149). Si la cola falla, la ruta ya quedó guardada:
   * la matrícula se hace en el momento para no perderla.
   */
  private async encolarTrasGuardar(carga: CargaMatriculaRutas): Promise<void> {
    try {
      await this.matricula.encolar(carga);
    } catch (error) {
      this.logger.error(
        `No se pudo encolar la matrícula por ruta (${carga.tipo}); se hace en el momento.`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.matricula.procesar(carga);
    }
  }
}

// ── Apoyo ────────────────────────────────────────────────────────────────────

const limpiar = (texto: string | null | undefined): string | null => {
  const t = texto?.trim() ?? '';
  return t === '' ? null : t;
};

async function buscarRuta(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  id: string,
): Promise<FilaRuta> {
  const ruta = await tx.ruta.findFirst({
    where: { id, ...filtroRutas(alcance) },
    select: SELECCION_RUTA,
  });
  if (ruta === null) throw noEncontrado();
  return ruta;
}

/**
 * RN-RUT-01 y RN-RUT-04: la lista del editor, con el orden de su posición. Cada curso es del
 * catálogo general o de la empresa de la ruta (404 si no se ve, RN-SEG-08) y está publicado (422,
 * P-143 #276); un curso que ya estaba en la ruta puede quedarse aunque después se haya archivado.
 */
async function validarCursos(
  tx: TransaccionPrisma,
  empresaId: string,
  lista: readonly CursoRutaDto[],
  yaEstaban: ReadonlySet<string>,
): Promise<CursoDeRuta[]> {
  const cursos: CursoDeRuta[] = lista.map((c, i) => ({
    curso_id: c.curso_id.toLowerCase(),
    orden: i + 1,
    prerrequisito_curso_id: c.prerrequisito_curso_id?.toLowerCase() ?? null,
  }));
  const regla = validarCursosRuta(cursos);
  if (!regla.ok) throw errorDeRegla(regla.error, 'cursos');
  const filas = await tx.curso.findMany({
    where: {
      id: { in: cursos.map((c) => c.curso_id) },
      eliminado_en: null,
      ...(await cursosDeLaEmpresa(tx, empresaId)),
    },
    select: { id: true, estado: true },
  });
  if (filas.length !== cursos.length) throw noEncontrado();
  const noPublicado = filas.some((f) => f.estado !== 'publicado' && !yaEstaban.has(f.id));
  if (noPublicado) {
    throw errorValidacion([
      { campo: 'cursos', codigo: 'RN-RUT-01', mensaje: MENSAJES_RUTA.cursoNoPublicado },
    ]);
  }
  return cursos;
}

/** El puesto, el área, la sede o el trabajador del destino, de la empresa de la ruta; o null. */
async function objetivoDe(
  tx: TransaccionPrisma,
  empresaId: string,
  tipo: TipoAsignacion,
  objetivoId: string,
): Promise<{ id: string; nombre: string } | null> {
  const donde = { id: objetivoId, empresa_id: empresaId };
  switch (tipo) {
    case 'puesto':
      return tx.puesto.findFirst({ where: donde, select: { id: true, nombre: true } });
    case 'area':
      return tx.area.findFirst({ where: donde, select: { id: true, nombre: true } });
    case 'sede':
      return tx.sede.findFirst({
        where: { ...donde, eliminado_en: null },
        select: { id: true, nombre: true },
      });
    case 'usuario': {
      const u = await tx.usuario.findFirst({
        where: { ...donde, eliminado_en: null, roles: { some: { rol: { clave: 'trabajador' } } } },
        select: { id: true, nombres: true, apellido_paterno: true, apellido_materno: true },
      });
      if (u === null) return null;
      const nombre = [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');
      return { id: u.id, nombre };
    }
  }
}

function respuesta(r: FilaRuta): RutaRespuesta {
  return {
    id: r.id,
    empresa_id: r.empresa_id,
    nombre: r.nombre,
    descripcion: r.descripcion,
    estado: r.estado,
    cursos: r.cursos.map((c) => ({
      curso_id: c.curso_id,
      orden: c.orden,
      prerrequisito_curso_id: c.prerrequisito_curso_id,
      curso: {
        id: c.curso.id,
        codigo: c.curso.codigo,
        titulo: c.curso.titulo,
        duracion_min: c.curso.duracion_min,
        estado: c.curso.estado,
        propio: c.curso.empresa_id !== null,
      },
    })),
    duracion_min: r.cursos.reduce((t, c) => t + c.curso.duracion_min, 0),
    asignaciones: r._count.asignaciones,
    creado_en: r.creado_en.toISOString(),
    actualizado_en: r.actualizado_en.toISOString(),
  };
}

interface Corrida {
  evento: string;
  creadas: number;
  omitidas: number;
  omitidos: OmisionRuta[];
}

function leerCorrida(despues: unknown): Corrida {
  const d = (despues ?? {}) as Partial<Corrida>;
  return {
    evento: typeof d.evento === 'string' ? d.evento : '',
    creadas: typeof d.creadas === 'number' ? d.creadas : 0,
    omitidas: typeof d.omitidas === 'number' ? d.omitidas : 0,
    omitidos: Array.isArray(d.omitidos) ? d.omitidos : [],
  };
}

/** RN-SEG-15: los omitidos dicen a quién y en qué curso; no salen los de un curso reservado. */
function sinReservados(c: Corrida, politica: PoliticaPrivacidad): Corrida {
  const omitidos = c.omitidos.filter((o) => !cursoReservado(politica, o.curso_id));
  return { ...c, omitidos, omitidas: c.omitidas - (c.omitidos.length - omitidos.length) };
}

function asignacionRespuesta(
  a: {
    id: string;
    ruta_id: string;
    tipo: TipoAsignacion;
    objetivo_id: string;
    plazo_dias: number | null;
    creado_en: Date;
  },
  objetivo: { id: string; nombre: string },
  corridas: readonly Corrida[],
): AsignacionRespuesta {
  const primera = corridas.find((c) => c.evento === 'asignacion');
  return {
    id: a.id,
    ruta_id: a.ruta_id,
    tipo: a.tipo,
    objetivo,
    plazo_dias: a.plazo_dias,
    creado_en: a.creado_en.toISOString(),
    proceso: primera === undefined ? 'en_cola' : 'procesada',
    matriculas_creadas: corridas.reduce((t, c) => t + c.creadas, 0),
    matriculas_omitidas: primera?.omitidas ?? 0,
    omitidas: primera?.omitidos ?? [],
  };
}
