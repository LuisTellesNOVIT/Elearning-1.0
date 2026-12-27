import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  agruparPorTrabajador,
  calificacionTrabajadorCurso,
  type CertificadoDeCalificacion,
  diasParaVencer,
  ETIQUETA_ESTADO_VISIBLE,
  type EstadoVisible,
  esObligatorioPara,
  estadoVisible,
  type FilaCalificaciones,
  fechaDeLima,
  filtrarCalificaciones,
  type FiltrosCalificaciones,
  type IntentoResumen,
  type MatriculaDeCalificacion,
  ordenarFilas,
  POR_PAGINA_CALIFICACIONES,
  requiereAccion,
  resumenCalificaciones,
  textoPuedeRendir,
  type TrabajadorCalificaciones,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { politicaDe, privacidadDe, sinOcultos } from '../../privacidad/privacidad.js';
import { estaEnAlcance, noEncontrado } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type {
  ConsultaCalificacionesDto,
  ConsultaResumenDto,
  FilaCalificacionRespuesta,
  ListaCalificacionesRespuesta,
  ResumenCalificacionesRespuesta,
  TrabajadorCalificacionesRespuesta,
} from './calificaciones.dto.js';

/** Espera entre intentos si el curso no tiene evaluación configurada (RN-EVA-05). */
const ESPERA_POR_DEFECTO_HORAS = 24;

/** Una empresa grande (más de 5,000 filas, RN-CER-09) tarda más que los 5 s por defecto. */
export const TIEMPO_LECTURA_MS = 60_000;

const iso = (d: Date | null): string | null => (d === null ? null : d.toISOString().slice(0, 10));

const nombreCompleto = (u: {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
}): string => [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

/** Una matrícula con lo que necesita la fila. */
interface MatriculaLeida extends MatriculaDeCalificacion {
  usuario_id: string;
  curso_id: string;
  empresa_id: string;
  origen: 'ruta' | 'admin' | 'autoinscripcion' | 'emifast' | 'recertificacion';
  avance_pct: number;
  nota_final: number | null;
  intentos_usados: number;
  fecha_limite: Date | null;
  intentos: IntentoResumen[];
}

/**
 * Lecturas de Calificaciones (HU-A06, #72; RN-CER-07): una fila por trabajador y curso del alcance,
 * con el estado de `calificacionTrabajadorCurso` (T-23, #192) y las propuestas de P-96, P-97 y P-107.
 * Lo usan la pantalla (GET /calificaciones y /calificaciones/resumen) y las exportaciones.
 */
@Injectable()
export class CalificacionesService {
  constructor(private readonly bd: BaseDatos) {}

  /** GET /calificaciones/resumen: indicadores, distribución, gráficos y chips (P-107). */
  async resumen(
    alcance: AlcanceSolicitud,
    consulta: ConsultaResumenDto,
  ): Promise<ResumenCalificacionesRespuesta> {
    const filas = await this.bd.conAlcance(
      alcance,
      (tx) => this.filasConsulta(tx, alcance, consulta),
      { timeout: TIEMPO_LECTURA_MS },
    );
    return resumenCalificaciones(filas, filtrosDe(consulta));
  }

  /** GET /calificaciones: vista por trabajador o detalle plano, 50 por página (P-107, punto 7). */
  async listar(
    alcance: AlcanceSolicitud,
    consulta: ConsultaCalificacionesDto,
  ): Promise<ListaCalificacionesRespuesta> {
    const todas = await this.bd.conAlcance(
      alcance,
      (tx) => this.filasConsulta(tx, alcance, consulta),
      { timeout: TIEMPO_LECTURA_MS },
    );
    const filas = ordenarFilas(filtrarCalificaciones(todas, filtrosDe(consulta)));
    const page = consulta.page ?? 1;
    const vista = consulta.vista ?? 'trabajador';
    const desde = (page - 1) * POR_PAGINA_CALIFICACIONES;
    const hasta = desde + POR_PAGINA_CALIFICACIONES;
    if (vista === 'detalle') {
      return {
        vista,
        datos: filas.slice(desde, hasta).map(respuestaFila),
        total: filas.length,
        filas: filas.length,
        page,
        por_pagina: POR_PAGINA_CALIFICACIONES,
      };
    }
    // Como el prototipo: salen los trabajadores con alguna fila que cumple los filtros y, al
    // expandirlos, se ven todos sus cursos con su estado más urgente.
    const visibles = new Set(filas.map((f) => f.usuario_id));
    const trabajadores = agruparPorTrabajador(todas.filter((f) => visibles.has(f.usuario_id)));
    return {
      vista,
      datos: trabajadores.slice(desde, hasta).map(respuestaTrabajador),
      total: trabajadores.length,
      filas: filas.length,
      page,
      por_pagina: POR_PAGINA_CALIFICACIONES,
    };
  }

  /**
   * Filas del alcance, limitadas a `empresa_id` si llega (P-99) y validando la sede del filtro: una
   * empresa o una sede fuera del alcance responde 404 (RN-SEG-08).
   */
  async filasConsulta(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    consulta: { empresa_id?: string; sede_id?: string },
  ): Promise<FilaCalificaciones[]> {
    if (consulta.empresa_id !== undefined) {
      await exigirEmpresaEnAlcance(tx, alcance, consulta.empresa_id);
    }
    if (consulta.sede_id !== undefined) await exigirSedeEnAlcance(tx, alcance, consulta.sede_id);
    // RN-SEG-15: aquí cada fila es una persona con su curso y su nota. Una empresa cliente no ve ninguna.
    if ((await politicaDe(tx, alcance)).nivel === 'cantidades') return [];
    return this.filas(tx, alcance, consulta.empresa_id);
  }

  /**
   * Todas las filas trabajador–curso del alcance (y de la empresa, si se indica). Sin matrículas
   * `cerrado` ni trabajadores eliminados. `hoy` es el día de Lima para «Días para vencer». Con
   * `soloUsuarios`, solo las de esas personas, siempre dentro del alcance (Usuarios, T-81 #436).
   * Sin los cursos que no se muestran a quien consulta (RN-SEG-15); `sinRestriccion` es para lo que
   * pidió la administradora o NOVIT.
   */
  async filas(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    empresaId?: string,
    hoy: Date = fechaDeLima(new Date()),
    soloUsuarios?: readonly string[],
    sinRestriccion = false,
  ): Promise<FilaCalificaciones[]> {
    if (soloUsuarios?.length === 0) return [];
    const privados = sinRestriccion ? {} : sinOcultos(await privacidadDe(tx, alcance));
    // RN-SEG-08 sin filtros por relación (usuario, empresa): con tablas recién cargadas, el plan de
    // PostgreSQL con la RLS por fila se vuelve muy lento. Primero las empresas y, para el supervisor,
    // los trabajadores de su sede (usuario.sede_id; decisión #58, P-107 punto 11).
    const delAlcance = await empresasDelAlcance(tx, alcance, empresaId);
    if (delAlcance !== null && delAlcance.length === 0) return [];
    let personas: string[] | null = soloUsuarios === undefined ? null : [...soloUsuarios];
    if (alcance.alcance === 'sede' || alcance.alcance === 'propio') {
      const propios = await tx.usuario.findMany({
        where: {
          empresa_id: alcance.empresa_id,
          eliminado_en: null,
          ...(alcance.alcance === 'sede'
            ? { sede_id: { in: alcance.sedes } }
            : { id: alcance.usuario_id }),
          ...(personas !== null ? { AND: { id: { in: personas } } } : {}),
        },
        select: { id: true },
      });
      personas = propios.map((u) => u.id);
      if (personas.length === 0) return [];
    }
    const matriculas = await tx.matricula.findMany({
      where: {
        ...(delAlcance !== null ? { empresa_id: { in: delAlcance } } : {}),
        ...(personas !== null ? { usuario_id: { in: personas } } : {}),
        ...privados,
      },
      select: {
        id: true,
        empresa_id: true,
        usuario_id: true,
        curso_id: true,
        origen: true,
        estado: true,
        avance_pct: true,
        nota_final: true,
        nota_minima: true,
        intentos_usados: true,
        fecha_limite: true,
        creado_en: true,
        intentos: {
          where: { estado: { in: ['enviado', 'expirado', 'anulado'] } },
          select: { estado: true, nota: true, iniciado_en: true, enviado_en: true },
        },
      },
    });
    if (matriculas.length === 0) return [];

    const leidas: MatriculaLeida[] = matriculas.map((m) => ({
      id: m.id,
      empresa_id: m.empresa_id,
      usuario_id: m.usuario_id,
      curso_id: m.curso_id,
      origen: m.origen,
      estado: m.estado,
      nota_minima: Number(m.nota_minima),
      creado_en: m.creado_en,
      avance_pct: Math.round(Number(m.avance_pct)),
      nota_final: m.nota_final === null ? null : Number(m.nota_final),
      intentos_usados: m.intentos_usados,
      fecha_limite: m.fecha_limite,
      intentos: m.intentos.map((i) => ({
        estado: i.estado,
        nota: i.nota === null ? null : Number(i.nota),
        iniciado_en: i.iniciado_en,
        enviado_en: i.enviado_en,
      })),
    }));
    const usuarioIds = [...new Set(leidas.map((m) => m.usuario_id))];
    const cursoIds = [...new Set(leidas.map((m) => m.curso_id))];
    const empresaIds = [...new Set(leidas.map((m) => m.empresa_id))];

    // Una consulta tras otra: la transacción usa una sola conexión (#95 B10).
    // Sin trabajadores eliminados (borrado lógico).
    const usuarios = await tx.usuario.findMany({
      where: { id: { in: usuarioIds }, eliminado_en: null },
      select: {
        id: true,
        nombres: true,
        apellido_paterno: true,
        apellido_materno: true,
        nro_documento: true,
        sede: { select: { id: true, nombre: true } },
        puesto: { select: { nombre: true } },
      },
    });
    const cursos = await tx.curso.findMany({
      where: { id: { in: cursoIds } },
      select: {
        id: true,
        titulo: true,
        obligatorio: true,
        evaluacion: { select: { espera_horas: true } },
      },
    });
    const empresas = await tx.empresa.findMany({
      where: { id: { in: empresaIds } },
      select: { id: true, razon_social: true },
    });
    const certificados = await tx.certificado.findMany({
      where: { usuario_id: { in: usuarioIds }, curso_id: { in: cursoIds } },
      select: {
        id: true,
        matricula_id: true,
        usuario_id: true,
        curso_id: true,
        codigo: true,
        estado: true,
        emitido_en: true,
        vence_en: true,
      },
    });
    const usuarioPorId = new Map(usuarios.map((u) => [u.id, u]));
    const cursoPorId = new Map(cursos.map((c) => [c.id, c]));
    const empresaPorId = new Map(empresas.map((e) => [e.id, e]));
    const matriculaPorId = new Map(leidas.map((m) => [m.id, m]));

    const grupos = new Map<string, MatriculaLeida[]>();
    for (const m of leidas) {
      const clave = `${m.usuario_id}|${m.curso_id}`;
      grupos.set(clave, [...(grupos.get(clave) ?? []), m]);
    }
    const certificadosPorPar = new Map<
      string,
      (CertificadoDeCalificacion & { codigo: string })[]
    >();
    for (const c of certificados) {
      const clave = `${c.usuario_id}|${c.curso_id}`;
      if (!grupos.has(clave)) continue;
      certificadosPorPar.set(clave, [...(certificadosPorPar.get(clave) ?? []), c]);
    }

    const filas: FilaCalificaciones[] = [];
    for (const [clave, lista] of grupos) {
      const primera = lista[0] as MatriculaLeida;
      const curso = cursoPorId.get(primera.curso_id);
      const u = usuarioPorId.get(primera.usuario_id);
      if (curso === undefined || u === undefined) continue;
      const espera = curso.evaluacion?.espera_horas ?? ESPERA_POR_DEFECTO_HORAS;
      const certs = certificadosPorPar.get(clave) ?? [];
      const calificacion = calificacionTrabajadorCurso(lista, certs, espera);
      if (calificacion === null) continue;
      const m = matriculaPorId.get(calificacion.matricula_id) ?? primera;
      const certificado = certs.find((c) => c.id === calificacion.certificado_id) ?? null;
      const recert =
        calificacion.recertificacion_matricula_id === null
          ? undefined
          : matriculaPorId.get(calificacion.recertificacion_matricula_id);
      const estadoRecert =
        recert === undefined ? null : estadoVisible(recert, recert.intentos, espera);
      filas.push({
        matricula_id: m.id,
        usuario_id: u.id,
        nro_documento: u.nro_documento,
        trabajador: nombreCompleto(u),
        cargo: u.puesto?.nombre ?? null,
        sede_id: u.sede?.id ?? null,
        sede: u.sede?.nombre ?? null,
        empresa_id: m.empresa_id,
        empresa: empresaPorId.get(m.empresa_id)?.razon_social ?? '',
        curso_id: curso.id,
        curso: curso.titulo,
        obligatorio: esObligatorioPara(curso.obligatorio, m.origen),
        avance_pct: m.avance_pct,
        nota_final: m.nota_final,
        nota_minima: m.nota_minima,
        intentos: m.intentos_usados,
        fecha_limite: (recert ?? m).fecha_limite,
        estado: calificacion.estado,
        puede_rendir_desde: calificacion.puede_rendir_desde,
        fecha_evaluacion: certificado?.emitido_en ?? fechaDeEvaluacion(m.intentos),
        vence_en: certificado?.vence_en ?? null,
        dias_para_vencer: certificado === null ? null : diasParaVencer(certificado.vence_en, hoy),
        certificado_id: certificado?.id ?? null,
        certificado_codigo: certificado?.codigo ?? null,
        certificado_revocado: calificacion.certificado_revocado,
        recertificacion:
          recert === undefined || estadoRecert === null
            ? null
            : { estado: estadoRecert.estado, avance_pct: recert.avance_pct },
      });
    }
    return filas;
  }
}

/**
 * Empresas del alcance (RN-SEG-08), o solo la pedida (ya validada); null = todas (superadmin sin
 * filtro).
 */
async function empresasDelAlcance(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  empresaId: string | undefined,
): Promise<string[] | null> {
  if (empresaId !== undefined) return [empresaId];
  switch (alcance.alcance) {
    case 'todo':
      return null;
    case 'aseguradora': {
      const empresas = await tx.empresa.findMany({
        where: { aseguradora_id: alcance.aseguradora_id ?? undefined },
        select: { id: true },
      });
      return alcance.aseguradora_id === null ? [] : empresas.map((e) => e.id);
    }
    case 'empresa':
    case 'sede':
    case 'propio':
      return alcance.empresa_id === null ? [] : [alcance.empresa_id];
  }
}

/** Día de Lima del último intento calificado (sin certificado). */
function fechaDeEvaluacion(intentos: readonly IntentoResumen[]): Date | null {
  const calificados = intentos.filter(
    (i) => (i.estado === 'enviado' || i.estado === 'expirado') && i.nota !== null,
  );
  if (calificados.length === 0) return null;
  const ultimo = Math.max(...calificados.map((i) => (i.enviado_en ?? i.iniciado_en).getTime()));
  return fechaDeLima(new Date(ultimo));
}

export function filtrosDe(consulta: FiltrosCalificaciones): FiltrosCalificaciones {
  return {
    ...(consulta.q !== undefined ? { q: consulta.q } : {}),
    ...(consulta.curso_id !== undefined ? { curso_id: consulta.curso_id.toLowerCase() } : {}),
    ...(consulta.sede_id !== undefined ? { sede_id: consulta.sede_id.toLowerCase() } : {}),
    ...(consulta.estado !== undefined ? { estado: consulta.estado } : {}),
  };
}

/** La empresa existe, no está dada de baja y está en el alcance; si no, 404 (RN-SEG-08, P-99). */
export async function exigirEmpresaEnAlcance(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  empresaId: string,
): Promise<{ id: string; razon_social: string }> {
  const empresa = await tx.empresa.findFirst({
    where: { id: empresaId, eliminado_en: null },
    select: { id: true, razon_social: true, aseguradora_id: true },
  });
  if (
    empresa === null ||
    !estaEnAlcance(
      { ...alcance, alcance: alcance.alcance === 'sede' ? 'empresa' : alcance.alcance },
      { empresa_id: empresa.id, aseguradora_id: empresa.aseguradora_id },
    )
  ) {
    throw noEncontrado();
  }
  return { id: empresa.id, razon_social: empresa.razon_social };
}

/** La sede del filtro está en el alcance (el supervisor, solo la suya); si no, 404. */
export async function exigirSedeEnAlcance(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  sedeId: string,
): Promise<void> {
  const sede = await tx.sede.findFirst({
    where: { id: sedeId, eliminado_en: null },
    select: { id: true, empresa_id: true, empresa: { select: { aseguradora_id: true } } },
  });
  if (
    sede === null ||
    !estaEnAlcance(alcance, {
      empresa_id: sede.empresa_id,
      aseguradora_id: sede.empresa.aseguradora_id,
      sede_id: sede.id,
    })
  ) {
    throw noEncontrado();
  }
}

const estado = (e: EstadoVisible) => ({ codigo: e, etiqueta: ETIQUETA_ESTADO_VISIBLE[e] });

export function respuestaFila(f: FilaCalificaciones): FilaCalificacionRespuesta {
  return {
    matricula_id: f.matricula_id,
    usuario: {
      id: f.usuario_id,
      nombre: f.trabajador,
      nro_documento: f.nro_documento,
      cargo: f.cargo,
      sede: f.sede_id === null ? null : { id: f.sede_id, nombre: f.sede ?? '' },
    },
    empresa: { id: f.empresa_id, razon_social: f.empresa },
    curso: { id: f.curso_id, titulo: f.curso },
    obligatorio: f.obligatorio,
    avance_pct: f.avance_pct,
    nota_final: f.nota_final,
    nota_minima: f.nota_minima,
    intentos: f.intentos,
    estado: estado(f.estado),
    requiere_accion: requiereAccion(f.estado),
    puede_rendir_desde: f.puede_rendir_desde?.toISOString() ?? null,
    texto_puede_rendir:
      f.puede_rendir_desde === null ? null : textoPuedeRendir(f.puede_rendir_desde),
    fecha_evaluacion: iso(f.fecha_evaluacion),
    vence_en: iso(f.vence_en),
    dias_para_vencer: f.dias_para_vencer,
    certificado:
      f.certificado_id === null || f.certificado_codigo === null
        ? null
        : { id: f.certificado_id, codigo: f.certificado_codigo, revocado: f.certificado_revocado },
    recertificacion:
      f.recertificacion === null
        ? null
        : { estado: estado(f.recertificacion.estado), avance_pct: f.recertificacion.avance_pct },
  };
}

function respuestaTrabajador(t: TrabajadorCalificaciones): TrabajadorCalificacionesRespuesta {
  return {
    usuario: {
      id: t.usuario_id,
      nombre: t.trabajador,
      nro_documento: t.nro_documento,
      cargo: t.cargo,
      sede: t.sede,
    },
    empresa: { id: t.empresa_id, razon_social: t.empresa },
    estado: estado(t.estado),
    requiere_accion: t.requiere_accion,
    promedio: t.promedio,
    cursos_al_dia: t.cursos_al_dia,
    cursos_total: t.cursos.length,
    cursos: t.cursos.map(respuestaFila),
  };
}
