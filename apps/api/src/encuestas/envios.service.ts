import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  type DisparadorEncuesta,
  disparadorQueCrea,
  enlaceDelCorreo,
  ENVIO_PENDIENTE,
  type EstadoEnvioEncuesta,
  fechaDeLima,
  fechaReporte,
  pasoDelEnvio,
  transicionEnvioEncuesta,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorDeRegla } from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import {
  Notificaciones,
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../notificaciones/notificaciones.service.js';
import { proximaApertura } from '../notificaciones/reglas-envio.js';

/**
 * Tema de la cola de Encuestas (HU-A11 #82; JOB de RN-ENC-05, RN-ENC-07 y RN-ENC-12, y el informe
 * PDF de RN-REP-01). Nombre lógico: en Vercel se publica con el perfil de reintentos que le toque en
 * CONSUMIDORES_VERCEL (T-36 #266).
 */
export const TEMA_ENCUESTAS = 'encuestas';

/** Entregas de cada trabajo; igual que `entregasMaximas` de su consumidor en Vercel. */
export const ENTREGAS_ENCUESTAS = 3;

export type CargaEncuestas =
  { tipo: 'envio'; envio_id: string } | { tipo: 'informe'; exportacion_id: string };

/**
 * Retraso máximo de un mensaje: un envío que espera días (el recordatorio, el vencimiento) se
 * vuelve a encolar por tramos, así no depende de cuánto guarda la cola un mensaje retrasado.
 */
export const TRAMO_MAXIMO_SEGUNDOS = 23 * 3_600;

const DIA_MS = 86_400_000;
const PLANTILLA_ENCUESTA = 'encuesta_satisfaccion';
const PLANTILLA_RECORDATORIO = 'encuesta_recordatorio';

/** Un evento de una matrícula: los disparadores que ocurrieron a la vez, en orden (RN-ENC-04). */
export interface EventoEncuesta {
  usuario_id: string;
  curso_id: string;
  disparadores: readonly DisparadorEncuesta[];
}

/** RN-ENC-06: token aleatorio de 256 bits en base64url; se guarda solo su SHA-256. */
export function nuevoToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: createHash('sha256').update(token).digest('hex') };
}

const SELECCION_ENVIO = {
  id: true,
  estado: true,
  enviado_en: true,
  recordado_en: true,
  expira_en: true,
  usuario_id: true,
  encuesta: { select: { empresa_id: true, recordatorio_dias: true, canales: true } },
  usuario: { select: { nombres: true } },
  curso: { select: { titulo: true } },
} as const;

type EnvioLeido = NonNullable<Awaited<ReturnType<typeof leerEnvio>>>;

async function leerEnvio(tx: TransaccionPrisma, id: string) {
  return tx.envioEncuesta.findUnique({ where: { id }, select: SELECCION_ENVIO });
}

/** Cambia el estado solo si sigue en el que se leyó (08); otra transición, 409. */
export async function cambiarEstadoEnvio(
  tx: TransaccionPrisma,
  envio: { id: string; estado: EstadoEnvioEncuesta },
  a: EstadoEnvioEncuesta,
  datos: { enviado_en?: Date; recordado_en?: Date; token_hash?: string } = {},
): Promise<boolean> {
  const paso = transicionEnvioEncuesta(envio.estado, a);
  if (!paso.ok) throw errorDeRegla(paso.error);
  const { count } = await tx.envioEncuesta.updateMany({
    where: { id: envio.id, estado: envio.estado },
    data: { ...datos, estado: a },
  });
  return count === 1;
}

/**
 * Envíos de la encuesta (HU-A11 #82). HU-T07 (#84) responde los envíos que crea este servicio:
 * - `disparar`: RN-ENC-04 y RN-ENC-05. Al terminar el curso, al aprobar el examen o al emitir el
 *   certificado, el primer disparador que la encuesta activa tenga crea el único envío por trabajador
 *   y curso (de cualquier versión de la encuesta); los siguientes se ignoran. Una encuesta inactiva
 *   no crea envíos (P-115). Lo llaman progreso y evaluación después de confirmar su transacción.
 * - `procesarEnvio` (JOB en TEMA_ENCUESTAS): según 08 y P-114 (#213), un envío programado sale a
 *   partir de las 07:00 (RN-NOT-02) por los canales de la encuesta, con WhatsApp solo si el
 *   trabajador lo aceptó y la plantilla `encuesta_satisfaccion` está aprobada (RN-ENC-12, RN-NOT-01);
 *   si ya respondió dentro de la plataforma no sale nada. Un recordatorio a los N días (RN-ENC-07,
 *   máximo 1) y el vencimiento a los días de vigencia.
 * - `barrer`: corre lo pendiente de una vez (tarea-encuestas.ts).
 */
@Injectable()
export class EnviosEncuestaService {
  private readonly logger = new Logger(EnviosEncuestaService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly notificaciones: Notificaciones,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /**
   * Crea el envío de cada evento y lo encola. No lanza: un problema con la encuesta no deshace la
   * aprobación ni el avance que la disparó; queda en el registro.
   */
  async disparar(eventos: readonly EventoEncuesta[]): Promise<string[]> {
    const creados: string[] = [];
    for (const evento of eventos) {
      try {
        const ahora = this.reloj.ahora();
        const id = await this.bd.conSistema((tx) => crearEnvio(tx, evento, ahora));
        if (id === null) continue;
        creados.push(id);
        await this.programar(id, ahora, ahora);
      } catch (error) {
        this.logger.error(
          `No se pudo crear el envío de encuesta de ${evento.usuario_id} y ${evento.curso_id}.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return creados;
  }

  /** Encola el siguiente paso del envío para `hasta` (por tramos de hasta 23 horas). */
  private async programar(envioId: string, hasta: Date, ahora: Date): Promise<void> {
    const segundos = Math.max(0, Math.ceil((hasta.getTime() - ahora.getTime()) / 1000));
    const retraso = Math.min(segundos, TRAMO_MAXIMO_SEGUNDOS);
    const carga: CargaEncuestas = { tipo: 'envio', envio_id: envioId };
    await this.colas.encolar(TEMA_ENCUESTAS, carga, {
      claveIdempotencia: `${envioId}:${String(ahora.getTime() + retraso * 1000)}`,
      ...(retraso > 0 ? { retrasoSegundos: retraso } : {}),
    });
  }

  /**
   * Hace lo que le toca al envío en `ahora` y programa lo siguiente. Idempotente: cada paso toma la
   * fila con su estado; una entrega repetida no envía dos veces.
   */
  async procesarEnvio(
    envioId: string,
    ahora = this.reloj.ahora(),
    programar = true,
  ): Promise<void> {
    const tomado = await this.bd.conSistema(async (tx) => {
      await tx.$queryRaw`SELECT id FROM envio_encuesta WHERE id = ${envioId}::uuid FOR UPDATE`;
      const envio = await leerEnvio(tx, envioId);
      if (envio === null) return null;
      const paso = pasoDelEnvio(envio, envio.encuesta.recordatorio_dias, ahora, proximaApertura);
      switch (paso.accion) {
        case 'nada':
          return null;
        case 'vencer':
          await cambiarEstadoEnvio(tx, envio, 'vencido');
          return null;
        case 'esperar':
          return { accion: 'esperar', hasta: paso.hasta } as const;
        case 'enviar': {
          // RN-ENC-06: el token nace al salir el mensaje y solo viaja en el enlace. El mensaje sale
          // con la fila tomada: otra entrega del mismo trabajo espera y ya la encuentra «enviado»,
          // así no sale dos veces ni cambia el token del enlace que ya se mandó.
          const { token, hash } = nuevoToken();
          const salio = await this.enviarEncuesta(envio, token, hash);
          if (salio) {
            await cambiarEstadoEnvio(tx, envio, 'enviado', { enviado_en: ahora, token_hash: hash });
          }
          return { accion: 'enviado', envio, salio } as const;
        }
        case 'recordar': {
          // Máximo 1 (RN-ENC-07): se marca antes de enviarlo.
          const r = await tx.envioEncuesta.updateMany({
            where: { id: envio.id, recordado_en: null, estado: { in: [...ENVIO_PENDIENTE] } },
            data: { recordado_en: ahora },
          });
          return r.count === 1 ? ({ accion: 'recordar', envio } as const) : null;
        }
      }
    });
    if (tomado === null) return;
    if (tomado.accion === 'esperar') {
      if (programar) await this.programar(envioId, tomado.hasta, ahora);
      return;
    }
    if (tomado.accion === 'enviado') {
      if (!programar) return;
      if (tomado.salio) {
        await this.procesarEnvio(envioId, ahora, programar);
      } else {
        // Sin canal se queda programado (P-114) y se intenta otra vez al día siguiente.
        const siguiente = new Date(
          Math.min(
            tomado.envio.expira_en.getTime(),
            proximaApertura(new Date(ahora.getTime() + DIA_MS)).getTime(),
          ),
        );
        await this.programar(envioId, siguiente, ahora);
      }
      return;
    }
    await this.enviarRecordatorio(tomado.envio);
    if (programar) await this.procesarEnvio(envioId, ahora, programar);
  }

  /** RN-ENC-12 y RN-NOT-01: por los canales de la encuesta. true si salió por correo o WhatsApp. */
  private async enviarEncuesta(envio: EnvioLeido, token: string, hash: string): Promise<boolean> {
    const r = await this.notificaciones.enviar({
      plantilla: PLANTILLA_ENCUESTA,
      usuario_id: envio.usuario_id,
      empresa_id: envio.encuesta.empresa_id,
      variables: {
        ...this.variables(envio),
        enlace: `${this.origen()}/e/${token}`,
      },
      origen: 'aviso',
      audiencia: 'trabajador',
      canales: envio.encuesta.canales,
      clave_idempotencia: `encuesta:${envio.id}:${hash.slice(0, 16)}`,
    });
    return r.envio_id !== null;
  }

  /**
   * RN-ENC-07: el recordatorio lleva a la encuesta dentro de la plataforma (P-114; T-135 #562): el token del primer mensaje no se guarda y no se puede repetir.
   */
  private async enviarRecordatorio(envio: EnvioLeido): Promise<void> {
    try {
      await this.notificaciones.enviar({
        plantilla: PLANTILLA_RECORDATORIO,
        usuario_id: envio.usuario_id,
        empresa_id: envio.encuesta.empresa_id,
        variables: {
          ...this.variables(envio),
          enlace: enlaceDelCorreo(PLANTILLA_RECORDATORIO, this.config.WEB_ORIGEN, {
            envio_id: envio.id,
          }),
        },
        origen: 'aviso',
        audiencia: 'trabajador',
        canales: envio.encuesta.canales,
        clave_idempotencia: `encuesta:${envio.id}:recordatorio`,
      });
    } catch (error) {
      this.logger.error(
        `No se pudo enviar el recordatorio de la encuesta ${envio.id}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private variables(envio: EnvioLeido): Record<string, string> {
    return {
      nombre: envio.usuario.nombres.trim().split(/\s+/)[0] ?? envio.usuario.nombres,
      curso: envio.curso.titulo,
      vence_en: fechaReporte(fechaDeLima(envio.expira_en).toISOString().slice(0, 10)),
    };
  }

  private origen(): string {
    return this.config.WEB_ORIGEN.replace(/\/$/, '');
  }

  /**
   * Corre de una vez lo que toca a los envíos pendientes (de las empresas indicadas o de todas), sin
   * programar el siguiente paso. Lo usa tarea-encuestas.ts; el JOB normal es TEMA_ENCUESTAS.
   */
  async barrer(
    ahora: Date,
    filtros: { empresa_ids?: readonly string[] } = {},
  ): Promise<{ revisados: number }> {
    const ids = await this.bd.conSistema((tx) =>
      tx.envioEncuesta.findMany({
        where: {
          estado: { in: [...ENVIO_PENDIENTE] },
          ...(filtros.empresa_ids?.length
            ? { encuesta: { empresa_id: { in: [...filtros.empresa_ids] } } }
            : {}),
        },
        orderBy: { creado_en: 'asc' },
        select: { id: true },
      }),
    );
    for (const { id } of ids) {
      try {
        await this.procesarEnvio(id, ahora, false);
      } catch (error) {
        this.logger.error(
          `El envío de encuesta ${id} falló en el barrido.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return { revisados: ids.length };
  }
}

/** RN-ENC-05: crea el envío en fila por trabajador y curso. null si no corresponde. */
async function crearEnvio(
  tx: TransaccionPrisma,
  evento: EventoEncuesta,
  ahora: Date,
): Promise<string | null> {
  const usuario = await tx.usuario.findUnique({
    where: { id: evento.usuario_id },
    select: { empresa_id: true },
  });
  if (usuario?.empresa_id == null) return null;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`envio-encuesta:${evento.usuario_id}:${evento.curso_id}`}))`;
  const encuesta = await tx.encuesta.findFirst({
    where: { empresa_id: usuario.empresa_id, activa: true },
    select: { id: true, activa: true, disparadores: true, vigencia_enlace_dias: true },
  });
  // Uno solo por trabajador y curso, también entre versiones de la encuesta (P-115).
  const ya =
    (await tx.envioEncuesta.count({
      where: { usuario_id: evento.usuario_id, curso_id: evento.curso_id },
    })) > 0;
  const disparador = disparadorQueCrea(evento.disparadores, encuesta, ya);
  if (disparador === null || encuesta === null) return null;
  const creado = await tx.envioEncuesta.create({
    data: {
      encuesta_id: encuesta.id,
      usuario_id: evento.usuario_id,
      curso_id: evento.curso_id,
      // Marcador hasta que salga el mensaje: el token real nace al enviarlo (RN-ENC-06).
      token_hash: nuevoToken().hash,
      disparador,
      estado: 'programado',
      expira_en: new Date(ahora.getTime() + encuesta.vigencia_enlace_dias * DIA_MS),
    },
    select: { id: true },
  });
  return creado.id;
}
