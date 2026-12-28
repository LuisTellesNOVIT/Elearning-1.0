import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  ENVIO_PENDIENTE,
  estadoParaResponder,
  MENSAJES_RESPUESTA,
  validarRespuesta,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { errorValidacion, esViolacionUnica } from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../notificaciones/notificaciones.service.js';
import { urlLogoEmpresa } from '../organizacion/logo-empresa.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { cambiarEstadoEnvio } from './envios.service.js';
import type {
  EncuestaParaResponder,
  EncuestaRespondida,
  ListaEncuestasPendientes,
} from './respuestas.dto.js';

/** RN-ENC-06: 256 bits en base64url, sin relleno. */
const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;

type Canal = 'enlace' | 'plataforma';

const SELECCION = {
  id: true,
  estado: true,
  expira_en: true,
  usuario_id: true,
  usuario: { select: { nombres: true } },
  curso: { select: { id: true, titulo: true } },
  encuesta: {
    select: {
      empresa: {
        select: {
          razon_social: true,
          nombre_portal: true,
          logo_url: true,
          aseguradora: { select: { clave: true } },
        },
      },
      // Los envíos se responden con la versión con la que se crearon (P-115 #214).
      preguntas: {
        orderBy: { orden: 'asc' },
        select: {
          id: true,
          texto: true,
          tipo_respuesta: true,
          categoria: { select: { nombre: true } },
        },
      },
    },
  },
} as const;

type Envio = NonNullable<Awaited<ReturnType<typeof leer>>>;

function leer(tx: TransaccionPrisma, where: { id: string } | { token_hash: string }) {
  return tx.envioEncuesta.findUnique({ where, select: SELECCION });
}

/**
 * Toma la fila del envío (FOR UPDATE) y la lee: dos pedidos a la vez sobre el mismo envío van de uno
 * en uno, así no se guardan dos respuestas ni se pisa un cambio de estado (RN-ENC-06).
 */
async function tomar(
  tx: TransaccionPrisma,
  where: { id: string } | { token_hash: string },
): Promise<Envio | null> {
  const fila = await tx.envioEncuesta.findUnique({ where, select: { id: true } });
  if (fila === null) return null;
  await tx.$queryRaw`SELECT id FROM envio_encuesta WHERE id = ${fila.id}::uuid FOR UPDATE`;
  return leer(tx, { id: fila.id });
}

const hashDe = (token: string): string => createHash('sha256').update(token).digest('hex');

const noEncontrada = () =>
  new ErrorApi('NO_ENCONTRADO', MENSAJES_RESPUESTA.noEncontrada, HttpStatus.NOT_FOUND);

/** RN-ENC-06: 410 ENLACE_VENCIDO con el texto de la pantalla (P-148 #294). */
const cerrada = (motivo: 'respondida' | 'vencida') =>
  new ErrorApi('ENLACE_VENCIDO', MENSAJES_RESPUESTA[motivo], HttpStatus.GONE);

type Paso<T> = { tipo: 'ok'; valor: T } | { tipo: 'respondida' | 'vencida' | 'no_encontrada' };

/**
 * Responder la encuesta (HU-T07 #84; 07 §10). Por el enlace personal sin contraseña,
 * GET · POST /e/{token} (RN-ENC-06), y dentro de la plataforma, GET /me/encuestas/pendientes y
 * GET · POST /me/encuestas/{envio_id} (RN-ENC-05, P-114 #213), con las mismas validaciones
 * (RN-ENC-08). Los envíos los crea EnviosEncuestaService (HU-A11 #82); los estados siguen 08 con
 * `cambiarEstadoEnvio`: abrir el enlace pasa enviado → abierto, responder pasa a respondido, y un
 * envío pendiente con el plazo cumplido se marca vencido al tocarlo. Si responde antes de que salga
 * el correo o el WhatsApp, el JOB ya no lo envía ni recuerda (respondido es final).
 *
 * Privacidad (RN-ENC-11): el trabajador nunca ve respuestas, ni las propias ni las de otros; lo
 * ajeno responde 404 igual que lo inexistente.
 */
@Injectable()
export class RespuestasEncuestaService {
  private readonly registro = new Logger(RespuestasEncuestaService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  // ── Por enlace (PUB) ──────────────────────────────────────────────────────

  /** GET /e/{token}: abre la encuesta; la primera apertura pasa enviado → abierto (08). */
  async abrirPorToken(token: string): Promise<EncuestaParaResponder> {
    if (!FORMATO_TOKEN.test(token)) throw noEncontrada();
    const ahora = this.reloj.ahora();
    const paso = await this.bd.conSistema(async (tx): Promise<Paso<Envio>> => {
      const envio = await tomar(tx, { token_hash: hashDe(token) });
      if (envio === null) return { tipo: 'no_encontrada' } as const;
      const vigente = await this.vigente(tx, envio, ahora);
      if (vigente.tipo !== 'ok') return vigente;
      if (envio.estado === 'enviado') await cambiarEstadoEnvio(tx, envio, 'abierto');
      return { tipo: 'ok', valor: envio } as const;
    });
    return this.vista(this.desenvolver(paso));
  }

  /** POST /e/{token}: guarda la respuesta con canal_respuesta = enlace (RN-ENC-06, RN-ENC-08). */
  async responderPorToken(token: string, cuerpo: CuerpoRespuesta): Promise<EncuestaRespondida> {
    if (!FORMATO_TOKEN.test(token)) throw noEncontrada();
    return this.responder({ token_hash: hashDe(token) }, cuerpo, 'enlace');
  }

  // ── Dentro de la plataforma (TR) ──────────────────────────────────────────

  /** GET /me/encuestas/pendientes: envíos propios no respondidos y no vencidos (P-114 #213). */
  async pendientes(alcance: AlcanceSolicitud): Promise<ListaEncuestasPendientes> {
    if (alcance.empresa_id === null) return { datos: [] };
    const ahora = this.reloj.ahora();
    const filas = await this.bd.conAlcance(alcance, (tx) =>
      tx.envioEncuesta.findMany({
        where: {
          usuario_id: alcance.usuario_id,
          estado: { in: [...ENVIO_PENDIENTE] },
          expira_en: { gt: ahora },
        },
        orderBy: { creado_en: 'desc' },
        select: {
          id: true,
          expira_en: true,
          curso: { select: { id: true, titulo: true } },
          encuesta: { select: { _count: { select: { preguntas: true } } } },
        },
      }),
    );
    return {
      datos: filas.map((f) => ({
        envio_id: f.id,
        curso: f.curso,
        expira_en: f.expira_en.toISOString(),
        preguntas: f.encuesta._count.preguntas,
      })),
    };
  }

  /** GET /me/encuestas/{envio_id}: no cambia el estado; 08 reserva «abierto» al enlace (P-148). */
  async abrirPropia(alcance: AlcanceSolicitud, envioId: string): Promise<EncuestaParaResponder> {
    const id = await this.propio(alcance, envioId);
    const ahora = this.reloj.ahora();
    const paso = await this.bd.conSistema(async (tx): Promise<Paso<Envio>> => {
      const envio = await tomar(tx, { id });
      if (envio === null) return { tipo: 'no_encontrada' } as const;
      const vigente = await this.vigente(tx, envio, ahora);
      if (vigente.tipo !== 'ok') return vigente;
      return { tipo: 'ok', valor: envio } as const;
    });
    return this.vista(this.desenvolver(paso));
  }

  /** POST /me/encuestas/{envio_id}: canal_respuesta = plataforma (P-114 #213). */
  async responderPropia(
    alcance: AlcanceSolicitud,
    envioId: string,
    cuerpo: CuerpoRespuesta,
  ): Promise<EncuestaRespondida> {
    const id = await this.propio(alcance, envioId);
    return this.responder({ id }, cuerpo, 'plataforma');
  }

  /**
   * El envío es del trabajador de la sesión: lo comprueba con la RLS de su alcance y por usuario.
   * Lo ajeno o inexistente responde 404 (RN-ENC-11, decisión #9).
   */
  private async propio(alcance: AlcanceSolicitud, envioId: string): Promise<string> {
    if (alcance.empresa_id === null) throw noEncontrada();
    const fila = await this.bd.conAlcance(alcance, (tx) =>
      tx.envioEncuesta.findFirst({
        where: { id: envioId, usuario_id: alcance.usuario_id },
        select: { id: true },
      }),
    );
    if (fila === null) throw noEncontrada();
    return fila.id;
  }

  // ── Común ─────────────────────────────────────────────────────────────────

  private async responder(
    where: { id: string } | { token_hash: string },
    cuerpo: CuerpoRespuesta,
    canal: Canal,
  ): Promise<EncuestaRespondida> {
    const ahora = this.reloj.ahora();
    let paso: Paso<EncuestaRespondida>;
    try {
      paso = await this.bd.conSistema(async (tx) => {
        const envio = await tomar(tx, where);
        if (envio === null) return { tipo: 'no_encontrada' } as const;
        const vigente = await this.vigente(tx, envio, ahora);
        if (vigente.tipo !== 'ok') return vigente;
        const preguntas = envio.encuesta.preguntas.map((p) => ({
          id: p.id,
          tipo_respuesta: p.tipo_respuesta,
        }));
        const r = validarRespuesta(preguntas, cuerpo);
        if (!r.ok) {
          throw errorValidacion(
            r.errores.map((e) => ({ campo: e.campo, codigo: e.regla, mensaje: e.mensaje })),
          );
        }
        await tx.respuestaEncuesta.create({
          data: {
            envio_id: envio.id,
            comentario: r.valor.comentario,
            respondido_en: ahora,
            canal_respuesta: canal,
            items: { create: r.valor.items },
          },
        });
        await cambiarEstadoEnvio(tx, envio, 'respondido');
        return {
          tipo: 'ok',
          valor: {
            envio_id: envio.id,
            estado: 'respondido',
            canal_respuesta: canal,
            respondido_en: ahora.toISOString(),
            curso: envio.curso,
          },
        } as const;
      });
    } catch (error) {
      // Otra respuesta ganó la carrera: el índice único de respuesta_encuesta.envio_id.
      if (esViolacionUnica(error)) throw cerrada('respondida');
      throw error;
    }
    return this.desenvolver(paso);
  }

  /**
   * RN-ENC-06: respondido → «ya fue respondida»; vencido → «venció». Un envío pendiente con el
   * plazo cumplido pasa a vencido aquí (08) y la transacción se confirma antes de responder 410.
   */
  private async vigente(tx: TransaccionPrisma, envio: Envio, ahora: Date): Promise<Paso<null>> {
    const estado = estadoParaResponder(envio, ahora);
    if (estado === 'pendiente') return { tipo: 'ok', valor: null };
    if (estado === 'por_vencer') {
      await cambiarEstadoEnvio(tx, envio, 'vencido');
      return { tipo: 'vencida' };
    }
    return { tipo: estado };
  }

  private desenvolver<T>(paso: Paso<T>): T {
    switch (paso.tipo) {
      case 'ok':
        return paso.valor;
      case 'no_encontrada':
        throw noEncontrada();
      default:
        throw cerrada(paso.tipo);
    }
  }

  private async vista(envio: Envio): Promise<EncuestaParaResponder> {
    const empresa = envio.encuesta.empresa;
    return {
      envio_id: envio.id,
      nombre: envio.usuario.nombres.trim().split(/\s+/)[0] ?? envio.usuario.nombres,
      marca: empresa.aseguradora.clave,
      curso: envio.curso,
      empresa: {
        razon_social: empresa.razon_social,
        nombre_portal: empresa.nombre_portal,
        logo_url: await urlLogoEmpresa(this.almacen, empresa.logo_url, this.registro),
      },
      expira_en: envio.expira_en.toISOString(),
      preguntas: envio.encuesta.preguntas.map((p) => ({
        id: p.id,
        texto: p.texto,
        tipo_respuesta: p.tipo_respuesta,
        categoria: p.categoria.nombre,
      })),
    };
  }
}

export interface CuerpoRespuesta {
  respuestas?: unknown;
  comentario?: unknown;
}
