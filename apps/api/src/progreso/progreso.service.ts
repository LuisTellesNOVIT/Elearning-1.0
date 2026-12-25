import { Inject, Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  avanceDeLecciones,
  type EstadoMatricula,
  estadoTrasAvance,
  fusionarProgreso,
  type ProgresoGuardado,
  progresoCambio,
  scormCompleta,
  segundosDeTiempo,
  type TipoLeccion,
  transicionMatricula,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { permiteReinicioPrueba } from '../matricula/permite-reinicio.js';
import { exigirSinPrerrequisitos } from '../rutas/prerrequisitos.js';
import { errorDeRegla } from '../comun/errores-negocio.js';
import { EnviosEncuestaService } from '../encuestas/envios.service.js';
import { LogrosService } from '../logros/logros.service.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  GuardarProgresoDto,
  GuardarProgresoRespuesta,
  ScormProgresoDto,
} from './progreso.dto.js';
import { respuestaProgreso } from './reproductor.service.js';

/**
 * PUT /matriculas/{id}/lecciones/{leccionId}/progreso (07 §6, HU-T05 #65). Idempotente: gana el valor
 * mayor y nada retrocede (RN-PRO-06), así un guardado tardío, repetido o enviado al recuperar la
 * conexión no baja el avance. Completa la lección según su tipo (RN-PRO-02), guarda el estado SCORM
 * (RN-CUR-10, el puntaje solo como dato), recalcula avance_pct (RN-PRO-03) y mueve la matrícula de
 * `no_iniciado` a `en_curso` y de `en_curso` a `completado` (08).
 */
@Injectable()
export class ProgresoService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly encuestas: EnviosEncuestaService,
    private readonly logros: LogrosService,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /**
   * Guarda el avance y, si la matrícula llegó a `completado`, dispara la encuesta «al terminar el
   * curso» después de confirmar (RN-ENC-04, HU-A11 #82, CP-ENC-11). Si la lección pasó a completada,
   * otorga sus puntos después de confirmar, sin cambiar la respuesta (RN-LOG-01, HU-T10 #88).
   */
  async guardar(
    alcance: AlcanceSolicitud,
    matriculaId: string,
    leccionId: string,
    dto: GuardarProgresoDto,
  ): Promise<GuardarProgresoRespuesta> {
    const r = await this.guardarAvance(alcance, matriculaId, leccionId, dto);
    if (r.leccionCompletada !== null) {
      await this.logros.trasLeccion(alcance.usuario_id, r.leccionCompletada);
    }
    if (r.completada !== null) {
      await this.encuestas.disparar([{ ...r.completada, disparadores: ['al_terminar_curso'] }]);
    }
    return r.respuesta;
  }

  private async guardarAvance(
    alcance: AlcanceSolicitud,
    matriculaId: string,
    leccionId: string,
    dto: GuardarProgresoDto,
  ): Promise<{
    respuesta: GuardarProgresoRespuesta;
    completada: { usuario_id: string; curso_id: string } | null;
    /** progreso_leccion.id si la lección pasó a completada en este guardado (RN-LOG-01). */
    leccionCompletada: string | null;
  }> {
    return this.bd.conAlcance(alcance, async (tx) => {
      // RN-SEG-08: solo la matrícula propia; la de otro, aunque sea de la misma empresa, da 404.
      // Se bloquea la fila para que dos guardados a la vez no pisen el avance (RN-PRO-06).
      const bloqueada = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM matricula WHERE id = ${matriculaId}::uuid FOR UPDATE`;
      if (bloqueada.length === 0 || alcance.empresa_id === null) throw noEncontrado();
      const m = await tx.matricula.findFirst({
        where: {
          id: matriculaId,
          usuario_id: alcance.usuario_id,
          empresa_id: alcance.empresa_id,
          estado: { not: 'cerrado' },
        },
        select: {
          id: true,
          estado: true,
          curso_id: true,
          avance_pct: true,
          iniciado_en: true,
          curso: { select: { estado: true, eliminado_en: true } },
        },
      });
      if (m === null || m.curso.eliminado_en !== null || m.curso.estado === 'borrador') {
        throw noEncontrado();
      }
      // RN-RUT-04 (P-109, #208): con un prerrequisito de ruta pendiente no se guarda avance (409).
      await exigirSinPrerrequisitos(tx, alcance.usuario_id, m.curso_id, {
        tras_reinicio: permiteReinicioPrueba(this.config),
      });
      const leccion = await tx.leccion.findFirst({
        where: { id: leccionId, modulo: { curso_id: m.curso_id } },
        select: { id: true, tipo: true },
      });
      if (leccion === null || leccion.tipo === 'sesion_vivo') throw noEncontrado();
      const tipo: TipoLeccion = leccion.tipo;
      const ahora = new Date();
      const clave = { matricula_id: m.id, leccion_id: leccion.id };

      const completoScorm =
        tipo === 'scorm' && dto.scorm !== undefined
          ? await this.guardarScorm(tx, clave, dto.scorm, ahora)
          : false;

      const fila = await tx.progresoLeccion.findUnique({
        where: { matricula_id_leccion_id: clave },
        select: { estado: true, posicion_seg: true, pct_visto: true, completada_en: true },
      });
      const previo: ProgresoGuardado | null =
        fila === null ? null : { ...fila, pct_visto: Number(fila.pct_visto) };
      const fusion = fusionarProgreso(tipo, previo, dto, ahora, completoScorm);
      if (!fusion.ok) throw errorDeRegla(fusion.error);
      const nuevo = fusion.valor;
      let leccionCompletada: string | null = null;
      if (progresoCambio(previo, nuevo)) {
        const guardado = await tx.progresoLeccion.upsert({
          where: { matricula_id_leccion_id: clave },
          create: { ...clave, ...nuevo },
          update: nuevo,
          select: { id: true },
        });
        if (previo?.estado !== 'completada' && nuevo.estado === 'completada') {
          leccionCompletada = guardado.id;
        }
      }

      const matricula = await this.actualizarMatricula(tx, m, ahora);
      return {
        respuesta: Object.assign(respuestaProgreso(nuevo, tipo), {
          leccion_id: leccion.id,
          matricula,
        }),
        completada:
          m.estado !== 'completado' && matricula.estado === 'completado'
            ? { usuario_id: alcance.usuario_id, curso_id: m.curso_id }
            : null,
        leccionCompletada,
      };
    });
  }

  /**
   * RN-CUR-10: guarda el estado del paquete para retomarlo. El tiempo total queda con el mayor (un
   * guardado tardío no lo baja) y el puntaje interno solo como dato. Devuelve si el estado completa
   * la lección (RN-PRO-02).
   */
  private async guardarScorm(
    tx: TransaccionPrisma,
    clave: { matricula_id: string; leccion_id: string },
    s: ScormProgresoDto,
    ahora: Date,
  ): Promise<boolean> {
    const previa = await tx.scormEjecucion.findUnique({
      where: { matricula_id_leccion_id: clave },
    });
    const total = (() => {
      const nuevo = segundosDeTiempo(s.total_time);
      const anterior = segundosDeTiempo(previa?.total_time);
      if (nuevo === null) return previa?.total_time ?? null;
      return anterior !== null && anterior > nuevo ? (previa?.total_time ?? null) : s.total_time;
    })();
    // Un paquete completado no vuelve a «incompleto» por un guardado tardío.
    const completion =
      scormCompleta(previa?.completion_status) && !scormCompleta(s.completion_status)
        ? (previa?.completion_status ?? null)
        : s.completion_status === undefined
          ? (previa?.completion_status ?? null)
          : s.completion_status;
    const datos = {
      lesson_location:
        s.lesson_location === undefined ? (previa?.lesson_location ?? null) : s.lesson_location,
      suspend_data: s.suspend_data === undefined ? (previa?.suspend_data ?? null) : s.suspend_data,
      completion_status: completion,
      success_status:
        s.success_status === undefined ? (previa?.success_status ?? null) : s.success_status,
      score_raw: s.score_raw === undefined ? (previa?.score_raw ?? null) : s.score_raw,
      total_time: total,
      actualizado_en: ahora,
    };
    await tx.scormEjecucion.upsert({
      where: { matricula_id_leccion_id: clave },
      create: { ...clave, ...datos },
      update: datos,
    });
    return scormCompleta(completion);
  }

  /** RN-PRO-03 y 08: recalcula el avance y aplica las transiciones de la matrícula. */
  private async actualizarMatricula(
    tx: TransaccionPrisma,
    m: {
      id: string;
      estado: EstadoMatricula;
      curso_id: string;
      avance_pct: unknown;
      iniciado_en: Date | null;
    },
    ahora: Date,
  ): Promise<{ id: string; estado: string; avance_pct: number }> {
    const enCurso = { modulo: { curso_id: m.curso_id } };
    const total = await tx.leccion.count({ where: enCurso });
    const completadas = await tx.progresoLeccion.count({
      where: { matricula_id: m.id, estado: 'completada', leccion: enCurso },
    });
    const avance = avanceDeLecciones(completadas, total);
    // Solo mientras cursa: una matrícula completada, aprobada o vencida conserva su avance.
    if (m.estado !== 'no_iniciado' && m.estado !== 'en_curso') {
      return { id: m.id, estado: m.estado, avance_pct: Math.round(Number(m.avance_pct)) };
    }
    let estado: EstadoMatricula = m.estado;
    const datos: {
      avance_pct: number;
      estado?: EstadoMatricula;
      iniciado_en?: Date;
      completado_en?: Date;
    } = { avance_pct: avance };
    for (const siguiente of estadoTrasAvance(m.estado, avance)) {
      const paso = transicionMatricula(estado, siguiente);
      if (!paso.ok) throw errorDeRegla(paso.error);
      estado = paso.valor;
      if (estado === 'en_curso' && m.iniciado_en === null) datos.iniciado_en = ahora;
      if (estado === 'completado') datos.completado_en = ahora;
    }
    if (estado !== m.estado) datos.estado = estado;
    if (datos.estado !== undefined || avance !== Math.round(Number(m.avance_pct))) {
      await tx.matricula.update({ where: { id: m.id }, data: datos });
    }
    return { id: m.id, estado, avance_pct: avance };
  }
}
