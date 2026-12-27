import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  apruebaCon,
  avanceEntero,
  calificarIntento,
  type Calificacion,
  coincideBusqueda,
  esRespuestaCorrecta,
  type EstadoIntento,
  type EstadoMatricula,
  estadoTrasCalificar,
  estadoVisible,
  ETIQUETA_ESTADO_VISIBLE,
  idsSorteados,
  type IntentoResumen,
  intentoVencido,
  intentosConsumidos,
  intentosRestantes,
  LIMITES_EVALUACION,
  leerSorteo,
  MENSAJES_INTENTO,
  type PreguntaDelBanco,
  type PreguntaSorteada,
  puedeRendirDesde,
  sortearPreguntas,
  transicionIntento,
  transicionMatricula,
  validarInicioIntento,
  validarMotivo,
  venceIntento,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { permiteReinicioPrueba } from '../matricula/permite-reinicio.js';
import { exigirSinPrerrequisitos } from '../rutas/prerrequisitos.js';
import { CertificadosService } from '../certificacion/certificados/certificados.service.js';
import {
  type CertificadoEmitido,
  emitirCertificado,
} from '../certificacion/certificados/emision.js';
import {
  conflicto,
  errorDeRegla,
  errorValidacion,
  esViolacionUnica,
} from '../comun/errores-negocio.js';
import { EnviosEncuestaService } from '../encuestas/envios.service.js';
import { LogrosService } from '../logros/logros.service.js';
import { AvisosPorHecho } from '../notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import { EventosAutomatizacion } from '../notificaciones/automatizaciones/automatizaciones.tarea.js';
import { filtroDeAlcance, noEncontrado } from '../seguridad/alcance.js';
import { cursoReservado, politicaDe } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  EstadoEvaluacionMatricula,
  EvaluacionDeMatriculaRespuesta,
  GuardarRespuestasDto,
  GuardarRespuestasRespuesta,
  IntentoAnuladoRespuesta,
  IntentoRespuesta,
  ListaMatriculadosRespuesta,
  PreguntaIntentoRespuesta,
} from './intentos.dto.js';

const numero = (d: { toString(): string }): number => Number(d.toString());

/**
 * Certificados emitidos en la transacción en curso (HU-T08 #70). calificarYCerrar los anota y
 * IntentosService termina su emisión al confirmar (conEmision).
 */
const EMISIONES = new AsyncLocalStorage<CertificadoEmitido[]>();
/**
 * Matrículas que quedaron desaprobadas en la transacción en curso (HU-A08 #81): al confirmar se
 * avisan a las automatizaciones de curso_desaprobado (P-112 #211, punto 4).
 */
const DESAPROBADAS = new AsyncLocalStorage<string[]>();
const POR_PAGINA = 50;

const SELECCION_MATRICULA = {
  id: true,
  empresa_id: true,
  usuario_id: true,
  curso_id: true,
  estado: true,
  avance_pct: true,
  nota_minima: true,
  nota_final: true,
  intentos_usados: true,
  curso: {
    select: {
      id: true,
      titulo: true,
      eliminado_en: true,
      evaluacion: {
        select: {
          id: true,
          banco_id: true,
          cantidad_sorteo: true,
          tiempo_limite_min: true,
          espera_horas: true,
          intentos_max: true,
          mostrar_respuestas: true,
        },
      },
    },
  },
} as const;

type Matricula = Awaited<ReturnType<typeof releerMatricula>>;
type Evaluacion = NonNullable<Matricula['curso']['evaluacion']>;

const SELECCION_INTENTO = {
  id: true,
  evaluacion_id: true,
  matricula_id: true,
  nro: true,
  preguntas_sorteadas: true,
  estado: true,
  iniciado_en: true,
  enviado_en: true,
  nota: true,
  aprobado: true,
  creado_en: true,
  evaluacion: { select: { tiempo_limite_min: true, mostrar_respuestas: true } },
} as const;

type Intento = Awaited<ReturnType<typeof releerIntento>>;

/** Cómo se muestra un intento: al trabajador (RN-EVA-09) o al admin, que ve las correctas. */
type Vista = 'trabajador' | 'admin';

/**
 * Rendir la evaluación final (HU-T06, #66; 07 §8). Inicia el intento con el sorteo congelado
 * (RN-EVA-02 sin repetir lo ya visto, P-188; RN-BAN-06), guarda las respuestas, califica en el servidor (RN-EVA-03, RN-EVA-04,
 * RN-EVA-08) con el tiempo límite medido en el servidor (RN-EVA-06) y mueve la matrícula y el
 * intento según 08. El admin habilita el intento extra y anula intentos en curso, con motivo y
 * auditoría (RN-EVA-05, RN-EVA-10, RN-SEG-12).
 *
 * Cada operación que cambia un intento bloquea primero la fila de la matrícula (FOR UPDATE): dos
 * inicios, dos envíos o un envío y el cierre del job no se pisan. El índice único parcial
 * `intento_matricula_id_en_curso_key` asegura además un solo intento en curso (RN-EVA-07).
 */
@Injectable()
export class IntentosService {
  private readonly logger = new Logger('IntentosEvaluacion');

  constructor(
    private readonly bd: BaseDatos,
    private readonly certificados: CertificadosService,
    private readonly encuestas: EnviosEncuestaService,
    private readonly automatizaciones: EventosAutomatizacion,
    private readonly logros: LogrosService,
    private readonly avisos: AvisosPorHecho,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /**
   * Transacción con la RLS del alcance que, al confirmar, termina la emisión de los certificados que
   * emitió (campana y PDF en cola, HU-T08 #70). Toda operación que califica un intento pasa por aquí:
   * cualquiera puede cerrar un intento vencido y aprobar la matrícula (RN-EVA-06).
   */
  private conAlcance<T>(
    alcance: AlcanceSolicitud,
    trabajo: (tx: TransaccionPrisma) => Promise<T>,
  ): Promise<T> {
    return this.conEmision(() => this.bd.conAlcance(alcance, trabajo));
  }

  private async conEmision<T>(transaccion: () => Promise<T>): Promise<T> {
    if (EMISIONES.getStore() !== undefined) return transaccion();
    const emitidos: CertificadoEmitido[] = [];
    const desaprobadas: string[] = [];
    const resultado = await EMISIONES.run(emitidos, () =>
      DESAPROBADAS.run(desaprobadas, transaccion),
    );
    await this.certificados.trasEmitir(emitidos);
    // RN-LOG-02 (HU-T10 #88): aprobar emite el certificado en la misma transacción; cada emitido es
    // una matrícula que pasó a aprobado (+200 e insignias, sin cambiar la respuesta).
    await this.logros.trasAprobar(
      emitidos.map((c) => ({ usuario_id: c.usuario_id, matricula_id: c.matricula_id })),
    );
    // HU-A11 (#82, RN-ENC-04): aprobar emite el certificado en la misma transacción; los dos
    // disparadores llegan juntos y en orden, y solo el primero activo crea el envío (CP-ENC-03).
    await this.encuestas.disparar(
      emitidos.map((c) => ({
        usuario_id: c.usuario_id,
        curso_id: c.curso_id,
        disparadores: ['al_aprobar_examen', 'al_emitir_certificado'] as const,
      })),
    );
    await this.automatizaciones.matriculasDesaprobadas(desaprobadas);
    // T-135 (#562): «Aprobaste» y «Completaste la ruta» al trabajador; «sin más intentos» a su
    // supervisor y a los admins de su empresa.
    await this.avisos.cursosAprobados(emitidos.map((c) => c.matricula_id));
    await this.avisos.sinIntentos(desaprobadas);
    return resultado;
  }

  // ── Trabajador ────────────────────────────────────────────────────────────

  /** GET /matriculas/{id}/evaluacion: si puede rendir, por qué no, intentos y el que sigue abierto. */
  async estado(
    alcance: AlcanceSolicitud,
    matriculaId: string,
  ): Promise<EvaluacionDeMatriculaRespuesta> {
    return this.conAlcance(alcance, async (tx) => {
      const m = await matriculaPropia(tx, alcance, matriculaId);
      const ahora = new Date();
      await cerrarVencidos(tx, m, ahora);
      const actual = await releerMatricula(tx, m.id);
      const intentos = await intentosDe(tx, m.id);
      const preguntas = await preguntasVigentes(tx, actual.curso.evaluacion);
      const ev = actual.curso.evaluacion;
      const inicio = validarInicioIntento({
        estado: actual.estado,
        intentos: resumen(intentos),
        ahora,
        evaluacion: ev,
        preguntasVigentes: preguntas,
      });
      const abierto = intentos.find((i) => i.estado === 'en_curso') ?? null;
      return {
        matricula: estadoMatricula(actual, intentos, ahora),
        curso: { id: actual.curso.id, titulo: actual.curso.titulo },
        evaluacion:
          ev === null
            ? null
            : {
                cantidad_sorteo: ev.cantidad_sorteo,
                tiempo_limite_min: ev.tiempo_limite_min,
                intentos_max: ev.intentos_max,
                espera_horas: ev.espera_horas,
                mostrar_respuestas: ev.mostrar_respuestas,
              },
        habilitada: inicio.ok,
        motivo: inicio.ok ? null : { regla: inicio.error.regla, mensaje: inicio.error.mensaje },
        intento_en_curso:
          abierto === null
            ? null
            : {
                id: abierto.id,
                nro: abierto.nro,
                iniciado_en: abierto.iniciado_en.toISOString(),
                vence_en: venceIntento(
                  abierto.iniciado_en,
                  abierto.evaluacion.tiempo_limite_min,
                ).toISOString(),
              },
        mejor_nota: actual.nota_final === null ? null : numero(actual.nota_final),
        aprobado: actual.estado === 'aprobado' || actual.estado === 'vencido',
        intentos: intentos.map((i) => ({
          id: i.id,
          nro: i.nro,
          estado: i.estado,
          nota: i.nota === null ? null : numero(i.nota),
          aprobado: i.aprobado,
          iniciado_en: i.iniciado_en.toISOString(),
          enviado_en: i.enviado_en?.toISOString() ?? null,
        })),
      };
    });
  }

  /**
   * POST /matriculas/{id}/intentos: RN-EVA-07, RN-PRO-05, RN-EVA-05 y el sorteo de RN-EVA-02. El
   * intento guarda la copia de lo sorteado (RN-BAN-06) y la respuesta no trae las correctas.
   */
  async iniciar(alcance: AlcanceSolicitud, matriculaId: string): Promise<IntentoRespuesta> {
    try {
      return await this.conAlcance(alcance, async (tx) => {
        const m = await matriculaPropia(tx, alcance, matriculaId);
        // RN-RUT-04 (P-109, #208): con un prerrequisito de ruta pendiente no se rinde (409).
        await exigirSinPrerrequisitos(tx, alcance.usuario_id, m.curso_id, {
          tras_reinicio: permiteReinicioPrueba(this.config),
        });
        const ahora = new Date();
        await cerrarVencidos(tx, m, ahora);
        const actual = await releerMatricula(tx, m.id);
        const intentos = await intentosDe(tx, m.id);
        const ev = actual.curso.evaluacion;
        const banco = await preguntasDelBanco(tx, ev);
        const inicio = validarInicioIntento({
          estado: actual.estado,
          intentos: resumen(intentos),
          ahora,
          evaluacion: ev,
          preguntasVigentes: banco.length,
        });
        if (!inicio.ok) throw errorDeRegla(inicio.error);
        const evaluacion = ev as Evaluacion;
        // RN-EVA-02 (P-188, #496): no repite lo que la matrícula vio en sus intentos anteriores,
        // sean enviados, expirados o anulados; `intentosDe` los trae del más antiguo al más reciente.
        const sorteadas = sortearPreguntas(
          banco,
          evaluacion.cantidad_sorteo,
          Math.random,
          intentos.map((i) => idsSorteados(i.preguntas_sorteadas)),
        );
        const creado = await tx.intento.create({
          data: {
            evaluacion_id: evaluacion.id,
            matricula_id: actual.id,
            nro: inicio.valor.nro,
            preguntas_sorteadas: sorteadas.map((p) => ({
              ...p,
              alternativas: p.alternativas.map((a) => ({ ...a })),
            })),
            estado: 'en_curso',
            iniciado_en: ahora,
          },
          select: SELECCION_INTENTO,
        });
        return vistaIntento(tx, creado, actual, 'trabajador', ahora);
      });
    } catch (error) {
      // Dos inicios a la vez: el segundo choca con intento_matricula_id_en_curso_key (RN-EVA-07).
      if (esViolacionUnica(error)) throw conflicto(MENSAJES_INTENTO.enCurso);
      throw error;
    }
  }

  /**
   * GET /intentos/{id}: el trabajador ve su intento (retomarlo en otro dispositivo, RN-EVA-07) sin
   * las correctas hasta enviarlo y solo si la evaluación las muestra (RN-EVA-09). El admin de la
   * empresa y el superadmin lo consultan con las correctas tal como se rindió (RN-BAN-06, CP-BAN-13).
   */
  async ver(alcance: AlcanceSolicitud, intentoId: string): Promise<IntentoRespuesta> {
    return this.conAlcance(alcance, async (tx) => {
      const { intento, matricula, vista } = await intentoVisible(tx, alcance, intentoId);
      const ahora = new Date();
      await bloquear(tx, matricula.id);
      await cerrarVencidos(tx, matricula, ahora);
      return vistaIntento(
        tx,
        await releerIntento(tx, intento.id),
        await releerMatricula(tx, matricula.id),
        vista,
        ahora,
      );
    });
  }

  /** PUT /intentos/{id}/respuestas: autoguardado mientras el intento está en curso y no venció. */
  async guardarRespuestas(
    alcance: AlcanceSolicitud,
    intentoId: string,
    dto: GuardarRespuestasDto,
  ): Promise<GuardarRespuestasRespuesta> {
    // Primero se cierra el intento si ya venció (RN-EVA-06), en su propia transacción: así el
    // cierre queda confirmado aunque luego se rechacen las respuestas tardías con 409.
    await this.conAlcance(alcance, async (tx) => {
      const { matricula } = await intentoPropio(tx, alcance, intentoId);
      await bloquear(tx, matricula.id);
      await cerrarVencidos(tx, await releerMatricula(tx, matricula.id), new Date());
    });
    return this.conAlcance(alcance, async (tx) => {
      const { matricula } = await intentoPropio(tx, alcance, intentoId);
      await bloquear(tx, matricula.id);
      const intento = await releerIntento(tx, intentoId);
      if (intento.estado !== 'en_curso') throw conflicto(MENSAJES_INTENTO.terminado);
      const sorteadas = await sorteoDe(tx, intento);
      const porId = new Map(sorteadas.map((p) => [p.pregunta_id, p]));
      const errores: { campo: string; codigo: string; mensaje: string }[] = [];
      const validas: { pregunta: PreguntaSorteada; marcadas: string[] }[] = [];
      for (const [k, r] of dto.respuestas.entries()) {
        const pregunta = porId.get(r.pregunta_id.toLowerCase());
        if (pregunta === undefined) {
          errores.push({
            campo: `respuestas.${k}.pregunta_id`,
            codigo: 'RN-EVA-02',
            mensaje: MENSAJES_INTENTO.preguntaAjena,
          });
          continue;
        }
        const marcadas = [...new Set(r.alternativas.map((a) => a.toLowerCase()))];
        const propias = new Set(pregunta.alternativas.map((a) => a.id.toLowerCase()));
        if (marcadas.some((a) => !propias.has(a))) {
          errores.push({
            campo: `respuestas.${k}.alternativas`,
            codigo: 'RN-EVA-02',
            mensaje: MENSAJES_INTENTO.alternativaAjena,
          });
          continue;
        }
        if (pregunta.tipo !== 'multiple' && marcadas.length > 1) {
          errores.push({
            campo: `respuestas.${k}.alternativas`,
            codigo: 'RN-EVA-03',
            mensaje: MENSAJES_INTENTO.unaSola,
          });
          continue;
        }
        validas.push({ pregunta, marcadas });
      }
      if (errores.length > 0) throw errorValidacion(errores);
      for (const { pregunta, marcadas } of validas) {
        const clave = { intento_id: intento.id, pregunta_id: pregunta.pregunta_id };
        const datos = {
          alternativas_marcadas: marcadas,
          correcta: esRespuestaCorrecta(pregunta, marcadas),
        };
        await tx.respuestaIntento.upsert({
          where: { intento_id_pregunta_id: clave },
          create: { ...clave, ...datos },
          update: datos,
        });
      }
      const respondidas = await tx.respuestaIntento.count({
        where: { intento_id: intento.id, NOT: { alternativas_marcadas: { isEmpty: true } } },
      });
      return {
        intento_id: intento.id,
        respondidas,
        total: sorteadas.length,
        vence_en: venceIntento(
          intento.iniciado_en,
          intento.evaluacion.tiempo_limite_min,
        ).toISOString(),
      };
    });
  }

  /**
   * POST /intentos/{id}/enviar: califica en el servidor (RN-EVA-03) y aplica 08. Si el tiempo ya
   * venció (más el margen de envío), el intento queda expirado con lo guardado y se devuelve igual
   * su resultado: la pantalla lo envía sola al llegar a 0 (RN-EVA-06, CP-EVA-07).
   */
  async enviar(alcance: AlcanceSolicitud, intentoId: string): Promise<IntentoRespuesta> {
    return this.conAlcance(alcance, async (tx) => {
      const { matricula } = await intentoPropio(tx, alcance, intentoId);
      await bloquear(tx, matricula.id);
      const intento = await releerIntento(tx, intentoId);
      const ahora = new Date();
      const vencido = intentoVencido(
        intento.iniciado_en,
        intento.evaluacion.tiempo_limite_min,
        ahora,
      );
      if (intento.estado === 'en_curso' && vencido) {
        await cerrarVencidos(tx, await releerMatricula(tx, matricula.id), ahora);
      } else {
        const paso = transicionIntento(intento.estado, 'enviado');
        if (!paso.ok) throw errorDeRegla(paso.error);
        await calificarYCerrar(
          tx,
          intento,
          await releerMatricula(tx, matricula.id),
          'enviado',
          ahora,
        );
      }
      return vistaIntento(
        tx,
        await releerIntento(tx, intentoId),
        await releerMatricula(tx, matricula.id),
        'trabajador',
        ahora,
      );
    });
  }

  // ── Admin ────────────────────────────────────────────────────────────────

  /**
   * POST /matriculas/{id}/intento-extra: `desaprobado → completado` (08), de uno en uno y sin tope;
   * se rinde de inmediato, sin la espera de 24 horas (RN-EVA-05, decisión #22). Otra transición
   * responde 409 TRANSICION_INVALIDA. Queda auditado con el motivo (RN-SEG-12).
   */
  async intentoExtra(
    alcance: AlcanceSolicitud,
    matriculaId: string,
    motivo: unknown,
    ip: string | null,
  ): Promise<EstadoEvaluacionMatricula> {
    const texto = exigirMotivo(motivo);
    return this.conAlcance(alcance, async (tx) => {
      await bloquear(tx, matriculaId);
      const m = await matriculaEnAlcance(tx, alcance, matriculaId);
      const paso = transicionMatricula(m.estado, 'completado');
      if (!paso.ok) throw errorDeRegla(paso.error);
      await tx.matricula.update({ where: { id: m.id }, data: { estado: paso.valor } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: m.empresa_id,
        accion: 'evaluacion.intento_extra',
        entidad: 'matricula',
        entidad_id: m.id,
        antes: { estado: m.estado, intentos_usados: m.intentos_usados },
        despues: { estado: paso.valor, motivo: texto },
        ip,
      });
      const actual = await releerMatricula(tx, m.id);
      return estadoMatricula(actual, await intentosDe(tx, m.id), new Date());
    });
  }

  /**
   * POST /intentos/{id}/anular: `en_curso → anulado` (08) con motivo obligatorio; no consume intento
   * y después se puede rendir sin esperar (RN-EVA-05, RN-EVA-10). Queda auditado (RN-SEG-12).
   */
  async anular(
    alcance: AlcanceSolicitud,
    intentoId: string,
    motivo: unknown,
    ip: string | null,
  ): Promise<IntentoAnuladoRespuesta> {
    const texto = exigirMotivo(motivo);
    // Un intento ya vencido se califica primero (y queda confirmado): ya no se puede anular (409).
    await this.conAlcance(alcance, async (tx) => {
      const intento = await tx.intento.findFirst({
        where: { id: intentoId },
        select: { matricula_id: true },
      });
      if (intento === null) throw noEncontrado();
      await bloquear(tx, intento.matricula_id);
      const m = await matriculaEnAlcance(tx, alcance, intento.matricula_id);
      await cerrarVencidos(tx, m, new Date());
    });
    return this.conAlcance(alcance, async (tx) => {
      const previo = await tx.intento.findFirst({
        where: { id: intentoId },
        select: { matricula_id: true },
      });
      if (previo === null) throw noEncontrado();
      await bloquear(tx, previo.matricula_id);
      const m = await matriculaEnAlcance(tx, alcance, previo.matricula_id);
      const intento = await releerIntento(tx, intentoId);
      const paso = transicionIntento(intento.estado, 'anulado');
      if (!paso.ok) throw errorDeRegla(paso.error);
      await tx.intento.update({ where: { id: intento.id }, data: { estado: paso.valor } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: m.empresa_id,
        accion: 'evaluacion.anular_intento',
        entidad: 'intento',
        entidad_id: intento.id,
        antes: { estado: intento.estado, nro: intento.nro, matricula_id: m.id },
        despues: { estado: paso.valor, motivo: texto },
        ip,
      });
      return {
        id: intento.id,
        estado: paso.valor,
        matricula: estadoMatricula(
          await releerMatricula(tx, m.id),
          await intentosDe(tx, m.id),
          new Date(),
        ),
      };
    });
  }

  /**
   * GET /cursos/{id}/matriculas: pestaña «Matriculados» del curso (propuesta de P-82, #160), con el
   * estado, el avance, los intentos y la nota; de dónde salen el intento extra y la anulación.
   * El admin de empresa ve solo las de su empresa (RLS y filtro de alcance).
   */
  async matriculados(
    alcance: AlcanceSolicitud,
    cursoId: string,
    q: string | undefined,
    page: number,
  ): Promise<ListaMatriculadosRespuesta> {
    return this.conAlcance(alcance, async (tx) => {
      const curso = await tx.curso.findFirst({
        where: { id: cursoId, eliminado_en: null },
        select: {
          id: true,
          titulo: true,
          codigo: true,
          estado: true,
          empresa_id: true,
          evaluacion: { select: { espera_horas: true, intentos_max: true } },
        },
      });
      if (curso === null) throw noEncontrado();
      if (
        curso.empresa_id !== null &&
        alcance.alcance !== 'todo' &&
        curso.empresa_id !== alcance.empresa_id
      ) {
        throw noEncontrado();
      }
      // RN-SEG-15: sin personas ni total; las cantidades van en GET /reportes/cursos-privados.
      const reservado = cursoReservado(await politicaDe(tx, alcance), curso.id);
      const filas = await tx.matricula.findMany({
        where: {
          curso_id: curso.id,
          estado: { not: 'cerrado' },
          ...filtroDeAlcance(alcance),
          ...(reservado ? { id: { in: [] } } : {}),
        },
        orderBy: [{ usuario: { apellido_paterno: 'asc' } }, { usuario: { nombres: 'asc' } }],
        select: {
          id: true,
          estado: true,
          avance_pct: true,
          nota_final: true,
          nota_minima: true,
          intentos_usados: true,
          usuario: {
            select: {
              id: true,
              nombres: true,
              apellido_paterno: true,
              apellido_materno: true,
              nro_documento: true,
              sede: { select: { nombre: true } },
            },
          },
          intentos: {
            orderBy: { creado_en: 'asc' },
            select: {
              id: true,
              nro: true,
              estado: true,
              nota: true,
              iniciado_en: true,
              enviado_en: true,
            },
          },
        },
      });
      const nombre = (u: (typeof filas)[number]['usuario']) =>
        [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');
      const buscadas =
        q === undefined || q.trim() === ''
          ? filas
          : filas.filter((f) => coincideBusqueda(q, nombre(f.usuario), f.usuario.nro_documento));
      const pagina = buscadas.slice((page - 1) * POR_PAGINA, page * POR_PAGINA);
      const espera = curso.evaluacion?.espera_horas ?? LIMITES_EVALUACION.esperaHoras;
      return {
        curso: {
          id: curso.id,
          titulo: curso.titulo,
          codigo: curso.codigo,
          estado: curso.estado,
          empresa_id: curso.empresa_id,
        },
        total: buscadas.length,
        page,
        por_pagina: POR_PAGINA,
        datos: pagina.map((f) => {
          const visible = estadoVisible(
            { estado: f.estado, nota_minima: numero(f.nota_minima) },
            resumen(f.intentos),
            espera,
          );
          const abierto = f.intentos.find((i) => i.estado === 'en_curso') ?? null;
          return {
            id: f.id,
            usuario: {
              id: f.usuario.id,
              nombre: nombre(f.usuario),
              nro_documento: f.usuario.nro_documento,
              sede: f.usuario.sede?.nombre ?? null,
            },
            estado: f.estado,
            estado_visible:
              visible === null
                ? { codigo: f.estado, etiqueta: f.estado }
                : { codigo: visible.estado, etiqueta: ETIQUETA_ESTADO_VISIBLE[visible.estado] },
            avance_pct: avanceEntero(numero(f.avance_pct)),
            nota_final: f.nota_final === null ? null : numero(f.nota_final),
            nota_minima: numero(f.nota_minima),
            intentos_usados: f.intentos_usados,
            intento_en_curso:
              abierto === null
                ? null
                : {
                    id: abierto.id,
                    nro: abierto.nro,
                    iniciado_en: abierto.iniciado_en.toISOString(),
                  },
            admite_intento_extra: f.estado === 'desaprobado',
          };
        }),
      };
    });
  }

  // ── Job (RN-EVA-06) ──────────────────────────────────────────────────────

  /**
   * Cierra y califica los intentos en curso vencidos: con tiempo límite, al vencer; sin límite, a
   * las 24 horas de iniciados (decisión #22). Cada matrícula en su propia transacción, con el
   * contexto del sistema (#52). Devuelve cuántos cerró.
   */
  async cerrarIntentosVencidos(ahora: Date = new Date()): Promise<number> {
    const candidatas = await this.bd.conSistema((tx) =>
      tx.intento.findMany({
        where: {
          estado: 'en_curso',
          iniciado_en: { lt: new Date(ahora.getTime() - LIMITES_EVALUACION.tiempoMinimo * 60_000) },
        },
        select: { matricula_id: true },
        distinct: ['matricula_id'],
      }),
    );
    let cerrados = 0;
    for (const { matricula_id } of candidatas) {
      try {
        cerrados += await this.conEmision(() =>
          this.bd.conSistema(async (tx) => {
            await bloquear(tx, matricula_id);
            const m = await tx.matricula.findUniqueOrThrow({
              where: { id: matricula_id },
              select: SELECCION_MATRICULA,
            });
            return cerrarVencidos(tx, m, ahora);
          }),
        );
      } catch (error) {
        // Una matrícula que falla no detiene a las demás; el siguiente ciclo la reintenta.
        this.logger.error(`No se pudo cerrar el intento de la matrícula ${matricula_id}.`, error);
      }
    }
    if (cerrados > 0)
      this.logger.log(`Cierre de intentos: ${cerrados} intentos vencidos calificados.`);
    return cerrados;
  }
}

// ── Lecturas y bloqueos ─────────────────────────────────────────────────────

async function bloquear(tx: TransaccionPrisma, matriculaId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM matricula WHERE id = ${matriculaId}::uuid FOR UPDATE`;
}

function releerMatricula(tx: TransaccionPrisma, id: string) {
  return tx.matricula.findUniqueOrThrow({ where: { id }, select: SELECCION_MATRICULA });
}

function releerIntento(tx: TransaccionPrisma, id: string) {
  return tx.intento.findUniqueOrThrow({ where: { id }, select: SELECCION_INTENTO });
}

/** RN-SEG-08: solo la matrícula propia y no cerrada; la de otro, aunque sea de la empresa, da 404. */
async function matriculaPropia(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  matriculaId: string,
): Promise<Matricula> {
  if (alcance.empresa_id === null) throw noEncontrado();
  await bloquear(tx, matriculaId);
  const m = await tx.matricula.findFirst({
    where: {
      id: matriculaId,
      usuario_id: alcance.usuario_id,
      empresa_id: alcance.empresa_id,
      estado: { not: 'cerrado' },
    },
    select: SELECCION_MATRICULA,
  });
  if (m === null || m.curso.eliminado_en !== null) throw noEncontrado();
  return m;
}

/** Matrícula dentro del alcance del admin (empresa o todo); fuera de él, 404 (decisión #9). */
async function matriculaEnAlcance(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  matriculaId: string,
): Promise<Matricula> {
  const m = await tx.matricula.findFirst({
    where: { id: matriculaId, ...filtroDeAlcance(alcance) },
    select: SELECCION_MATRICULA,
  });
  // RN-SEG-15: lo de un curso reservado no se abre ni se cambia persona por persona.
  if (m === null || cursoReservado(await politicaDe(tx, alcance), m.curso.id)) throw noEncontrado();
  return m;
}

/** El intento propio del trabajador (RN-SEG-08); otro, 404. */
async function intentoPropio(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  intentoId: string,
): Promise<{ intento: Intento; matricula: Matricula }> {
  const intento = await tx.intento.findFirst({
    where: { id: intentoId },
    select: SELECCION_INTENTO,
  });
  if (intento === null || alcance.empresa_id === null) throw noEncontrado();
  const matricula = await tx.matricula.findFirst({
    where: {
      id: intento.matricula_id,
      usuario_id: alcance.usuario_id,
      empresa_id: alcance.empresa_id,
      estado: { not: 'cerrado' },
    },
    select: SELECCION_MATRICULA,
  });
  if (matricula === null) throw noEncontrado();
  return { intento, matricula };
}

/** GET /intentos/{id}: el propio (vista del trabajador) o, para el admin, uno de su alcance. */
async function intentoVisible(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  intentoId: string,
): Promise<{ intento: Intento; matricula: Matricula; vista: Vista }> {
  const intento = await tx.intento.findFirst({
    where: { id: intentoId },
    select: SELECCION_INTENTO,
  });
  if (intento === null) throw noEncontrado();
  const matricula = await tx.matricula.findFirst({
    where: { id: intento.matricula_id },
    select: SELECCION_MATRICULA,
  });
  if (matricula === null) throw noEncontrado();
  if (matricula.usuario_id === alcance.usuario_id && matricula.estado !== 'cerrado') {
    return { intento, matricula, vista: 'trabajador' };
  }
  const admin =
    alcance.alcance === 'todo' ||
    (alcance.alcance === 'empresa' && matricula.empresa_id === alcance.empresa_id);
  if (!admin || cursoReservado(await politicaDe(tx, alcance), matricula.curso.id)) {
    throw noEncontrado();
  }
  return { intento, matricula, vista: 'admin' };
}

async function intentosDe(tx: TransaccionPrisma, matriculaId: string) {
  return tx.intento.findMany({
    where: { matricula_id: matriculaId },
    orderBy: { creado_en: 'asc' },
    select: SELECCION_INTENTO,
  });
}

const resumen = (
  intentos: readonly {
    estado: EstadoIntento;
    nota: { toString(): string } | null;
    iniciado_en: Date;
    enviado_en: Date | null;
  }[],
): IntentoResumen[] =>
  intentos.map((i) => ({
    estado: i.estado,
    nota: i.nota === null ? null : numero(i.nota),
    iniciado_en: i.iniciado_en,
    enviado_en: i.enviado_en,
  }));

async function preguntasVigentes(tx: TransaccionPrisma, ev: Evaluacion | null): Promise<number> {
  if (ev === null) return 0;
  return tx.pregunta.count({ where: { banco_id: ev.banco_id, eliminado_en: null } });
}

/** Preguntas vigentes del banco del curso, con sus alternativas (RN-BAN-01). */
async function preguntasDelBanco(
  tx: TransaccionPrisma,
  ev: Evaluacion | null,
): Promise<PreguntaDelBanco[]> {
  if (ev === null) return [];
  const filas = await tx.pregunta.findMany({
    where: { banco_id: ev.banco_id, eliminado_en: null },
    orderBy: { creado_en: 'asc' },
    select: {
      id: true,
      tipo: true,
      enunciado: true,
      retroalimentacion: true,
      alternativas: {
        orderBy: { letra: 'asc' },
        select: { id: true, letra: true, texto: true, es_correcta: true },
      },
    },
  });
  return filas;
}

/**
 * Lo sorteado del intento. Los intentos de la semilla anterior a HU-T06 guardaban solo ids y orden:
 * se completan desde el banco (las preguntas eliminadas siguen en la base con eliminado_en).
 */
async function sorteoDe(tx: TransaccionPrisma, intento: Intento): Promise<PreguntaSorteada[]> {
  const copia = leerSorteo(intento.preguntas_sorteadas);
  if (copia !== null) return copia;
  const ids = Array.isArray(intento.preguntas_sorteadas)
    ? (intento.preguntas_sorteadas as { pregunta_id?: unknown; alternativas?: unknown }[])
    : [];
  const preguntaIds = ids.map((p) => String(p.pregunta_id));
  const filas = await tx.pregunta.findMany({
    where: { id: { in: preguntaIds } },
    select: {
      id: true,
      tipo: true,
      enunciado: true,
      retroalimentacion: true,
      alternativas: { select: { id: true, letra: true, texto: true, es_correcta: true } },
    },
  });
  const porId = new Map(filas.map((f) => [f.id, f]));
  return ids.flatMap((p) => {
    const f = porId.get(String(p.pregunta_id));
    if (f === undefined) return [];
    const orden = Array.isArray(p.alternativas) ? p.alternativas.map(String) : [];
    const alternativas = [...f.alternativas].sort(
      (a, b) => orden.indexOf(a.id) - orden.indexOf(b.id) || a.letra.localeCompare(b.letra),
    );
    return [
      {
        pregunta_id: f.id,
        tipo: f.tipo,
        enunciado: f.enunciado,
        retroalimentacion: f.retroalimentacion,
        alternativas,
      },
    ];
  });
}

async function respuestasDe(
  tx: TransaccionPrisma,
  intentoId: string,
): Promise<Map<string, string[]>> {
  const filas = await tx.respuestaIntento.findMany({
    where: { intento_id: intentoId },
    select: { pregunta_id: true, alternativas_marcadas: true },
  });
  return new Map(filas.map((r) => [r.pregunta_id, r.alternativas_marcadas]));
}

// ── Calificación y estados ──────────────────────────────────────────────────

/**
 * RN-EVA-06: cierra como expirado el intento en curso de la matrícula que ya venció y lo califica
 * con lo guardado. La matrícula debe estar bloqueada. Devuelve cuántos cerró (0 o 1).
 */
async function cerrarVencidos(tx: TransaccionPrisma, m: Matricula, ahora: Date): Promise<number> {
  const abiertos = await tx.intento.findMany({
    where: { matricula_id: m.id, estado: 'en_curso' },
    select: SELECCION_INTENTO,
  });
  let cerrados = 0;
  for (const intento of abiertos) {
    const { tiempo_limite_min } = intento.evaluacion;
    if (!intentoVencido(intento.iniciado_en, tiempo_limite_min, ahora)) continue;
    const vence = venceIntento(intento.iniciado_en, tiempo_limite_min);
    await calificarYCerrar(tx, intento, await releerMatricula(tx, m.id), 'expirado', vence);
    cerrados += 1;
  }
  return cerrados;
}

/**
 * Califica el intento (RN-EVA-03), lo cierra como enviado o expirado (08) y actualiza la matrícula:
 * intentos usados, mejor nota (RN-EVA-08) y `completado → aprobado | desaprobado` (RN-EVA-04,
 * RN-EVA-05). La nota mínima es la guardada en la matrícula (decisión #21).
 */
async function calificarYCerrar(
  tx: TransaccionPrisma,
  intento: Intento,
  m: Matricula,
  final: 'enviado' | 'expirado',
  momento: Date,
): Promise<Calificacion> {
  const paso = transicionIntento(intento.estado, final);
  if (!paso.ok) throw errorDeRegla(paso.error);
  const sorteadas = await sorteoDe(tx, intento);
  const calificacion = calificarIntento(sorteadas, await respuestasDe(tx, intento.id));
  for (const d of calificacion.detalle) {
    const clave = { intento_id: intento.id, pregunta_id: d.pregunta_id };
    await tx.respuestaIntento.upsert({
      where: { intento_id_pregunta_id: clave },
      create: { ...clave, alternativas_marcadas: d.marcadas, correcta: d.correcta },
      update: { correcta: d.correcta },
    });
  }
  const notaMinima = numero(m.nota_minima);
  const aprobado = apruebaCon(calificacion.nota, notaMinima);
  await tx.intento.update({
    where: { id: intento.id },
    data: { estado: paso.valor, enviado_en: momento, nota: calificacion.nota, aprobado },
  });

  const consumidos = intentosConsumidos(
    await tx.intento.findMany({ where: { matricula_id: m.id }, select: { estado: true } }),
  );
  const mejor =
    m.nota_final === null ? calificacion.nota : Math.max(numero(m.nota_final), calificacion.nota);
  const intentosMax = m.curso.evaluacion?.intentos_max ?? LIMITES_EVALUACION.intentos;
  const siguiente = estadoTrasCalificar(m.estado, aprobado, consumidos, intentosMax);
  const datos: { intentos_usados: number; nota_final: number; estado?: EstadoMatricula } = {
    intentos_usados: consumidos,
    nota_final: mejor,
  };
  if (siguiente !== null) {
    const t = transicionMatricula(m.estado, siguiente);
    if (!t.ok) throw errorDeRegla(t.error);
    datos.estado = t.valor;
  }
  await tx.matricula.update({ where: { id: m.id }, data: datos });
  // RN-CER-01 (P-103 #201, punto 1): el certificado se emite en la misma transacción que deja la
  // matrícula en aprobado (CP-EVA-02, CP-CER-12). emitido_en es el día de Lima de la aprobación.
  if (datos.estado === 'aprobado') {
    const emitido = await emitirCertificado(tx, m.id, { aprobado_en: momento });
    if (emitido !== null) EMISIONES.getStore()?.push(emitido);
  }
  if (datos.estado === 'desaprobado') DESAPROBADAS.getStore()?.push(m.id);
  return calificacion;
}

function estadoMatricula(
  m: Matricula,
  intentos: readonly Intento[],
  ahora: Date,
): EstadoEvaluacionMatricula {
  const ev = m.curso.evaluacion;
  const consumidos = intentosConsumidos(intentos);
  const desde =
    m.estado === 'completado'
      ? puedeRendirDesde(
          resumen(intentos),
          ev?.espera_horas ?? LIMITES_EVALUACION.esperaHoras,
          ev?.intentos_max ?? LIMITES_EVALUACION.intentos,
        )
      : null;
  return {
    id: m.id,
    estado: m.estado,
    avance_pct: avanceEntero(numero(m.avance_pct)),
    nota_minima: numero(m.nota_minima),
    nota_final: m.nota_final === null ? null : numero(m.nota_final),
    intentos_usados: m.intentos_usados,
    intentos_restantes: intentosRestantes(
      m.estado,
      consumidos,
      ev?.intentos_max ?? LIMITES_EVALUACION.intentos,
    ),
    puede_rendir_desde: desde !== null && desde > ahora ? desde.toISOString() : null,
  };
}

/**
 * Vista del intento. Antes de cerrarlo nunca trae las correctas. Cerrado, el trabajador las ve solo
 * si la evaluación las muestra (RN-EVA-09, CP-EVA-11, CP-EVA-12); el admin las ve siempre, tal como
 * se rindió (RN-BAN-06, CP-BAN-13).
 */
async function vistaIntento(
  tx: TransaccionPrisma,
  intento: Intento,
  m: Matricula,
  vista: Vista,
  ahora: Date,
): Promise<IntentoRespuesta> {
  const sorteadas = await sorteoDe(tx, intento);
  const marcadas = await respuestasDe(tx, intento.id);
  const cerrado = intento.estado === 'enviado' || intento.estado === 'expirado';
  const mostrar = intento.evaluacion.mostrar_respuestas;
  const revelar = cerrado && (vista === 'admin' || mostrar);
  const calificacion = cerrado ? calificarIntento(sorteadas, marcadas) : null;
  const preguntas: PreguntaIntentoRespuesta[] = sorteadas.map((p, k) => {
    const base: PreguntaIntentoRespuesta = {
      pregunta_id: p.pregunta_id,
      numero: k + 1,
      tipo: p.tipo,
      enunciado: p.enunciado,
      alternativas: p.alternativas.map((a) =>
        revelar
          ? { id: a.id, texto: a.texto, es_correcta: a.es_correcta }
          : { id: a.id, texto: a.texto },
      ),
      marcadas: marcadas.get(p.pregunta_id) ?? [],
    };
    if (revelar) {
      base.correcta = esRespuestaCorrecta(p, base.marcadas);
      base.retroalimentacion = p.retroalimentacion;
    }
    return base;
  });
  const intentos = await intentosDe(tx, m.id);
  return {
    id: intento.id,
    nro: intento.nro,
    estado: intento.estado,
    iniciado_en: intento.iniciado_en.toISOString(),
    vence_en: venceIntento(intento.iniciado_en, intento.evaluacion.tiempo_limite_min).toISOString(),
    tiempo_limite_min: intento.evaluacion.tiempo_limite_min,
    enviado_en: intento.enviado_en?.toISOString() ?? null,
    curso: { id: m.curso.id, titulo: m.curso.titulo },
    total: sorteadas.length,
    respondidas: preguntas.filter((p) => p.marcadas.length > 0).length,
    preguntas,
    resultado:
      cerrado && intento.nota !== null && calificacion !== null
        ? {
            nota: numero(intento.nota),
            aprobado: intento.aprobado ?? false,
            correctas: calificacion.correctas,
            total: calificacion.total,
            nota_minima: numero(m.nota_minima),
            mostrar_respuestas: revelar,
          }
        : null,
    matricula: estadoMatricula(m, intentos, ahora),
  };
}

/** RN-EVA-05 y RN-EVA-10: motivo obligatorio (422 en `fields.motivo`). */
function exigirMotivo(motivo: unknown): string {
  const r = validarMotivo(motivo);
  if (!r.ok) throw errorDeRegla(r.error, 'motivo');
  return r.valor;
}
