import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import {
  armarCorreoDePlantilla,
  celularParaMeta,
  claveFlujoMensaje,
  claveVarianteWhatsapp,
  duenoDelAjuste,
  elegirCanal,
  marcaPorClave,
  type MotivoSinWhatsapp,
  type PlantillaCorreo,
  plantillaCorreo,
  textoDeMarca,
  variablesObligatorias,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../infraestructura/colas/servicio-colas.js';
import {
  type AdjuntoCorreo,
  ErrorProveedorCorreo,
  SERVICIO_CORREO,
  type ServicioCorreo,
} from '../infraestructura/correo/servicio-correo.js';
import {
  ErrorProveedorWhatsapp,
  SERVICIO_WHATSAPP,
  type ServicioWhatsapp,
} from '../infraestructura/whatsapp/servicio-whatsapp.js';
import { CanalesPlataforma, type EstadoCorreo, type EstadoWhatsapp } from './canales-plataforma.js';
import { ajustesDePlataforma, momentoDelCorreo } from './plantillas/momento-correo.js';
import {
  armarMensaje,
  type AudienciaEnvio,
  audienciaDeRoles,
  ESPERAS_REINTENTO_SEGUNDOS,
  esHorarioNocturno,
  esperaHastaApertura,
  PLANTILLAS_DE_SOLICITUD,
  REMITENTE_ADMINISTRACION,
  remitente,
  textoDeError,
  variablesDe,
} from './reglas-envio.js';

/** Tema de la cola de envíos (consumidores-vercel.ts; en Vercel, `r60-notificaciones-envio` en el servicio `cola-r60`). */
export const TEMA_ENVIO = 'notificaciones-envio';

/**
 * Cuándo puede salir el mensaje (RN-NOT-02):
 * - `solicitud`: un código o enlace de la excepción de #32 (PLANTILLAS_DE_SOLICITUD); sale también
 *   de noche.
 * - `aviso`: todo lo demás (recordatorios, vencimientos, reportes, exportaciones…); de 21:00 a 07:00
 *   de Lima espera a las 07:00.
 */
export type OrigenEnvio = 'solicitud' | 'aviso';

/** Archivo ya guardado en el almacenamiento privado que va adjunto al correo. */
export interface AdjuntoEnvio {
  nombre: string;
  /** Clave en ALMACEN_ARCHIVOS, p. ej. «empresas/<id>/certificados/FS-….pdf». */
  clave_archivo: string;
  tipo_contenido: string;
}

/** Notificación en la app (campana, 07 §12) que acompaña al envío. */
export interface AvisoCampana {
  /** Tipo corto, p. ej. «vencimiento», «certificado», «reporte» (VARCHAR(40)). */
  tipo: string;
  /** Texto de la campana (VARCHAR(120)). */
  titulo: string;
  /** Ruta interna de la web, p. ej. «/mis-certificados» (VARCHAR(200)). */
  enlace?: string;
}

/**
 * Pedido de envío con plantilla. Quien llama ya autorizó al destinatario (RN-SEG-08): el servicio
 * escribe con el contexto del sistema. Llámalo después de confirmar tu transacción
 * (`encolarTrasConfirmar`, #149).
 */
export interface SolicitudEnvio {
  /** plantilla_mensaje.clave, de canal correo y activa. */
  plantilla: string;
  /** Destinatario con cuenta: el correo sale a usuario.email. */
  usuario_id?: string;
  /** O un correo sin cuenta (p. ej. destinatarios de un reporte programado). */
  destino?: string;
  /** Empresa del destinatario; `null` para avisos internos o cuentas sin empresa. */
  empresa_id: string | null;
  /** Valores de cada {{variable}} del asunto y del cuerpo. */
  variables: Readonly<Record<string, string>>;
  adjuntos?: readonly AdjuntoEnvio[];
  origen: OrigenEnvio;
  /** Remitente de RN-NOT-06. Por defecto, según los roles del usuario; sin usuario, administración. */
  audiencia?: AudienciaEnvio;
  /** Si se indica y hay usuario, crea la notificación en la campana (aunque no salga correo). */
  campana?: AvisoCampana;
  /**
   * Idempotencia del pedido (T-28 #243, M1 de #95: «un envío nunca sale dos veces», #193). Con la
   * misma clave el envío se crea una sola vez: el id del envio_mensaje sale de la clave, y un
   * segundo pedido devuelve el envío que ya existe sin duplicarlo ni repetir la campana. P. ej.
   * «reporte:<ejecución>:<destino>».
   */
  clave_idempotencia?: string;
  /**
   * Si sale por WhatsApp, el único adjunto va como documento en la cabecera de la plantilla aprobada
   * (RN-REP-02, RN-NOT-04; A1 de #95). Por correo va adjunto como siempre.
   */
  documento_whatsapp?: boolean;
  /**
   * Canales que permite quien envía (HU-A11 #82: los de la encuesta, RN-ENC-12). Sin él, los dos.
   * Si no incluye WhatsApp no se considera; si no incluye correo, sin WhatsApp no sale nada.
   */
  canales?: readonly ('correo' | 'whatsapp')[];
  /**
   * HU-A08 (#81, P-112 #211): automatización que pide el envío y la matrícula o el certificado que la
   * disparó. Quedan en envio_mensaje.automatizacion_id y referencia_id, y fijan la clave de
   * idempotencia («automatizacion:<id>:<referencia>») si no se indica otra: una automatización
   * envía como máximo un mensaje por matrícula o certificado, aunque solo quede la campana.
   */
  automatizacion?: { id: string; referencia_id: string };
}

/**
 * Por qué no salió un correo (RN-NOT-01, RN-ORG-03, P-104 #202). HU-S04 (#75): la integración de
 * correo o el flujo de ese mensaje están desactivados (RN-INT-04).
 */
export type MotivoSinCorreo =
  | 'empresa_suspendida'
  | 'sin_correo'
  | 'correo_invalido'
  | 'correo_desactivado'
  /** RN-NOT-08 (T-135 #562): NOVIT, la empresa o la aseguradora desactivó ese correo. */
  | 'plantilla_desactivada'
  /** HU-A11 (#82): quien envía no permite el correo (SolicitudEnvio.canales). */
  | 'canal_no_permitido';

export interface ResultadoEnvio {
  /** envio_mensaje.id del correo o del WhatsApp, o `null` si solo queda la app. */
  envio_id: string | null;
  notificacion_id: string | null;
  /** Canal del envío (RN-NOT-01). */
  canal?: 'correo' | 'whatsapp';
  motivo?: MotivoSinCorreo;
  /** El WhatsApp elegido por RN-NOT-01 no pudo salir y se usó el respaldo (P-105 #203). */
  respaldo?: MotivoSinWhatsapp;
  /** El pedido con esa clave de idempotencia ya se había hecho: no se creó nada nuevo. */
  existente?: true;
}

/** Carga de TEMA_ENVIO. Las variables (pueden traer un código o un enlace) solo viajan en la cola. */
export interface CargaEnvio {
  envio_id: string;
  /** Intentos ya hechos antes de esta entrega (0 en la primera). */
  intento: number;
  variables: Record<string, string>;
  adjuntos: AdjuntoEnvio[];
  origen: OrigenEnvio;
  audiencia: AudienciaEnvio;
  /** HU-S04 (#75). Sin él, correo (trabajos encolados antes de WhatsApp). */
  canal?: 'correo' | 'whatsapp';
  /** T-28 (#243): en WhatsApp, el adjunto va como documento de la plantilla. */
  documento?: boolean;
}

/** Reloj del servicio. Las pruebas lo reemplazan para fijar la hora de Lima (CP-NOT-01). */
export interface RelojNotificaciones {
  ahora(): Date;
}

export const RELOJ_NOTIFICACIONES = Symbol('RELOJ_NOTIFICACIONES');

interface Preparado {
  envioId: string | null;
  notificacionId: string | null;
  audiencia: AudienciaEnvio;
  canal: 'correo' | 'whatsapp';
  motivo?: MotivoSinCorreo;
  respaldo?: MotivoSinWhatsapp;
  /** El envío de la clave de idempotencia ya existía: si nunca se tomó, se vuelve a encolar. */
  existente?: { reencolar: boolean };
  /** Solo quedó la campana del pedido anterior con esa clave (sin envío): no se hace nada. */
  soloCampana?: true;
}

const EMPRESA_SUSPENDIDA = 'La empresa está suspendida.';
const CORREO_NO_VALIDO = 'El correo de la persona está marcado como no válido.';
/** RN-INT-04 (P-104 #202): la integración se desactivó con el envío en cola. */
const INTEGRACION_DESACTIVADA = 'La integración está desactivada.';
/** RN-NOT-08 (T-135 #562): el correo se desactivó con el envío en cola. */
const PLANTILLA_DESACTIVADA = 'El correo está desactivado en las plantillas.';
/** Idioma de las plantillas aprobadas en Meta. */
const IDIOMA_WHATSAPP = 'es';

/**
 * Servicio de notificaciones (03 §4.10, T-24 #193). Lo usan la invitación, el 2FA y la recuperación
 * (etapa 0) y las historias de la etapa 2 (HU-T08, HU-A06, HU-A09, HU-A10); HU-S04 le suma WhatsApp.
 *
 * - `enviar` crea la notificación de la campana y el envio_mensaje `en_cola`, y lo encola.
 * - El job de TEMA_ENVIO arma el correo con el catálogo y el ajuste de NOVIT (RN-NOT-08, T-135 #562)
 *   y lo envía con SERVICIO_CORREO.
 * - RN-NOT-01 (sin WhatsApp, que es de HU-S04): correo si la persona tiene un correo válido; si no,
 *   solo la notificación en la app.
 * - RN-NOT-02: los avisos de noche esperan a las 07:00 con el retraso de la cola, sin schedules
 *   (#94, B3).
 * - RN-NOT-03: 3 reintentos (1, 5 y 30 min) ante un fallo temporal, también con el retraso de la
 *   cola; después, `fallido` con el error. El rebote permanente llega por el webhook.
 * - RN-NOT-06: remitente según para quién es el mensaje.
 * - RN-ORG-03 (decisión #146): una empresa suspendida no recibe nada.
 * - Idempotente por envio_mensaje.id: aunque la cola entregue dos veces, el correo sale una vez.
 */
@Injectable()
export class Notificaciones implements OnModuleInit {
  private readonly logger = new Logger(Notificaciones.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(SERVICIO_CORREO) private readonly correo: ServicioCorreo,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
    @Inject(SERVICIO_WHATSAPP) private readonly whatsapp: ServicioWhatsapp,
    private readonly canales: CanalesPlataforma,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** En Vercel lo llama el consumidor del tema (servicio `cola-r60`). */
  onModuleInit(): void {
    this.colas.registrarProcesador<CargaEnvio>(TEMA_ENVIO, (carga, metadatos) =>
      this.procesar(carga, metadatos),
    );
  }

  /**
   * Crea la notificación y el envío y lo encola. Si encolar falla, borra lo que creó y lanza: quien
   * llama deshace lo suyo (#149) sin que quede un envío huérfano.
   */
  async enviar(solicitud: SolicitudEnvio): Promise<ResultadoEnvio> {
    validarSolicitud(solicitud);
    const clave =
      solicitud.clave_idempotencia ??
      (solicitud.automatizacion === undefined
        ? undefined
        : `automatizacion:${solicitud.automatizacion.id}:${solicitud.automatizacion.referencia_id}`);
    const idFijo = clave === undefined ? null : idDeClave(clave);
    // La campana de un pedido con clave también tiene id fijo: si el pedido solo dejó la campana
    // (RN-NOT-01, sin correo ni WhatsApp), repetirlo no la duplica (HU-A08 #81).
    const idCampana = clave === undefined ? null : idDeClave(clave, 'notificacion');
    const preparado = await this.bd.conSistema(async (tx): Promise<Preparado> => {
      if (idFijo !== null) {
        // T-28 (#243): el pedido ya se hizo. Si el envío quedó en cola sin tomarse (se cayó el
        // proceso antes de encolarlo), se encola otra vez: procesar lo toma una sola vez.
        const previo = await tx.envioMensaje.findUnique({
          where: { id: idFijo },
          select: { canal: true, estado: true, intentos: true, usuario_id: true },
        });
        if (previo !== null) {
          let audiencia: AudienciaEnvio = solicitud.audiencia ?? 'administracion';
          if (solicitud.audiencia === undefined && previo.usuario_id !== null) {
            const roles = await tx.usuarioRol.findMany({
              where: { usuario_id: previo.usuario_id },
              select: { rol: { select: { clave: true } } },
            });
            audiencia = audienciaDeRoles(roles.map((r) => r.rol.clave));
          }
          return {
            envioId: idFijo,
            notificacionId: null,
            audiencia,
            canal: previo.canal,
            existente: { reencolar: previo.estado === 'en_cola' && previo.intentos === 0 },
          };
        }
        if (idCampana !== null && solicitud.campana !== undefined) {
          const campana = await tx.notificacion.findUnique({
            where: { id: idCampana },
            select: { id: true },
          });
          if (campana !== null) {
            return {
              envioId: null,
              notificacionId: campana.id,
              audiencia: solicitud.audiencia ?? 'administracion',
              canal: 'correo',
              soloCampana: true,
            };
          }
        }
      }
      const plantilla = await tx.plantillaMensaje.findUnique({
        where: { clave_canal: { clave: solicitud.plantilla, canal: 'correo' } },
        select: { id: true, canal: true, activa: true, asunto: true, cuerpo: true },
      });
      if (plantilla === null || plantilla.canal !== 'correo' || !plantilla.activa) {
        throw new Error(`No hay una plantilla de correo activa «${solicitud.plantilla}».`);
      }
      // T-135 (#562): el correo se arma con el catálogo; plantilla_mensaje queda para WhatsApp y para
      // las claves que no están en él.
      const correoCatalogo = plantillaCorreo(solicitud.plantilla);
      const faltantes = (
        correoCatalogo === undefined
          ? variablesDe(`${plantilla.asunto ?? ''}\n${plantilla.cuerpo}`)
          : variablesObligatorias(correoCatalogo)
      ).filter((v) => solicitud.variables[v] === undefined);
      if (faltantes.length > 0) {
        throw new Error(
          `Faltan variables de la plantilla «${solicitud.plantilla}»: ${faltantes.join(', ')}.`,
        );
      }

      let aseguradoraId: string | null = null;
      if (solicitud.empresa_id !== null) {
        const empresa = await tx.empresa.findUnique({
          where: { id: solicitud.empresa_id },
          select: { estado: true, eliminado_en: true, aseguradora_id: true },
        });
        if (empresa === null) throw new Error('La empresa del envío no existe.');
        aseguradoraId = empresa.aseguradora_id;
        // RN-ORG-03 (decisión #146): ni correo ni campana para una empresa suspendida.
        if (empresa.estado !== 'activa' || empresa.eliminado_en !== null) {
          return {
            envioId: null,
            notificacionId: null,
            audiencia: 'administracion',
            canal: 'correo',
            motivo: 'empresa_suspendida',
          };
        }
      }

      let destino = solicitud.destino?.trim().toLowerCase() ?? null;
      let audiencia: AudienciaEnvio = solicitud.audiencia ?? 'administracion';
      let motivo: MotivoSinCorreo | undefined;
      let notificacionId: string | null = null;
      let canal: 'correo' | 'whatsapp' = 'correo';
      let plantillaId = plantilla.id;
      let respaldo: MotivoSinWhatsapp | undefined;

      // HU-S04 (#75): con la integración de correo o el flujo del mensaje desactivados no salen
      // avisos por correo (RN-INT-04). Los códigos y enlaces que pide la propia persona salen igual,
      // para que nadie pierda el acceso (P-130 #239).
      const correo = await this.canales.correo(tx);
      const correoPermitido =
        solicitud.origen === 'solicitud' ||
        (correo.activa &&
          // RN-NOT-08: los 12 correos fijos no tienen interruptor (NOVIT, 24/12/2026).
          (correoCatalogo?.fija === true ||
            (correo.flujos.get(claveFlujoMensaje('correo', solicitud.plantilla)) ?? true)));
      const conCorreo = solicitud.canales?.includes('correo') ?? true;
      const conWhatsapp = solicitud.canales?.includes('whatsapp') ?? true;

      if (solicitud.usuario_id !== undefined) {
        const usuario = await tx.usuario.findFirst({
          where: { id: solicitud.usuario_id, eliminado_en: null },
          select: {
            empresa_id: true,
            aseguradora_id: true,
            email: true,
            correo_invalido_en: true,
            celular: true,
            acepta_whatsapp: true,
            roles: { select: { rol: { select: { clave: true } } } },
          },
        });
        if (usuario === null) throw new Error('El destinatario del envío no existe.');
        if (usuario.empresa_id !== solicitud.empresa_id) {
          // Aislamiento entre empresas: el envío lleva la empresa del destinatario.
          throw new Error('El destinatario no pertenece a la empresa del envío.');
        }
        audiencia = solicitud.audiencia ?? audienciaDeRoles(usuario.roles.map((r) => r.rol.clave));
        const activa = await this.plantillaActiva(
          tx,
          correoCatalogo,
          solicitud,
          usuario.aseguradora_id ?? aseguradoraId,
        );
        if (usuario.email === null) {
          motivo = 'sin_correo';
        } else if (usuario.correo_invalido_en !== null) {
          motivo = 'correo_invalido';
        } else if (!correoPermitido) {
          motivo = 'correo_desactivado';
        } else if (!activa) {
          motivo = 'plantilla_desactivada';
        } else if (!conCorreo) {
          motivo = 'canal_no_permitido';
        }

        // RN-NOT-01: WhatsApp si lo aceptó; si no, correo; si no, solo la app. WhatsApp solo para
        // los avisos: los códigos y enlaces siguen por correo en la etapa 2 (P-106 #204, punto 3)
        // y nada de la activación sale por WhatsApp (RN-ACT-06).
        const consideraWhatsapp =
          solicitud.origen === 'aviso' && usuario.acepta_whatsapp && conWhatsapp;
        const variante = consideraWhatsapp
          ? await this.varianteWhatsapp(tx, solicitud.plantilla, solicitud.variables)
          : null;
        const eleccion = elegirCanal({
          acepta_whatsapp: consideraWhatsapp,
          celular:
            usuario.celular !== null && celularParaMeta(usuario.celular) !== null
              ? usuario.celular
              : null,
          whatsapp: variante?.motivo ?? null,
          correo: motivo === undefined,
        });
        respaldo = eleccion.respaldo;
        if (respaldo === 'plantilla_sin_aprobar' && variante?.integracionId != null) {
          // P-105 (#203), punto 3: queda en la actividad de la integración de WhatsApp.
          await registrarAuditoria(tx, {
            usuario_id: null,
            empresa_id: null,
            accion: 'integracion.plantilla_sin_aprobar',
            entidad: 'integracion',
            entidad_id: variante.integracionId,
            despues: {
              plantilla: claveVarianteWhatsapp(solicitud.plantilla),
              canal_usado: eleccion.canal,
            },
          });
        }
        if (eleccion.canal === 'whatsapp' && variante?.plantillaId != null) {
          canal = 'whatsapp';
          plantillaId = variante.plantillaId;
          destino = usuario.celular;
          motivo = undefined;
        } else if (eleccion.canal === 'correo') {
          destino = usuario.email;
        }

        if (solicitud.campana !== undefined) {
          const n = await tx.notificacion.create({
            data: {
              ...(idCampana !== null ? { id: idCampana } : {}),
              usuario_id: solicitud.usuario_id,
              tipo: solicitud.campana.tipo,
              titulo: solicitud.campana.titulo,
              enlace: solicitud.campana.enlace ?? null,
            },
            select: { id: true },
          });
          notificacionId = n.id;
        }
      } else if (!correoPermitido) {
        motivo = 'correo_desactivado';
      } else if (!(await this.plantillaActiva(tx, correoCatalogo, solicitud, aseguradoraId))) {
        motivo = 'plantilla_desactivada';
      } else if (!conCorreo) {
        motivo = 'canal_no_permitido';
      }
      if (motivo !== undefined) {
        return {
          motivo,
          notificacionId,
          envioId: null,
          audiencia,
          canal,
          ...(respaldo !== undefined ? { respaldo } : {}),
        };
      }
      const envio = await tx.envioMensaje.create({
        data: {
          ...(idFijo !== null ? { id: idFijo } : {}),
          empresa_id: solicitud.empresa_id,
          usuario_id: solicitud.usuario_id ?? null,
          plantilla_id: plantillaId,
          canal,
          destino: destino ?? '',
          estado: 'en_cola',
          intentos: 0,
          ...(solicitud.automatizacion !== undefined
            ? {
                automatizacion_id: solicitud.automatizacion.id,
                referencia_id: solicitud.automatizacion.referencia_id,
              }
            : {}),
        },
        select: { id: true },
      });
      return {
        envioId: envio.id,
        notificacionId,
        audiencia,
        canal,
        ...(respaldo !== undefined ? { respaldo } : {}),
      };
    });

    const { envioId, notificacionId } = preparado;
    if (envioId === null) {
      return {
        envio_id: null,
        notificacion_id: notificacionId,
        ...(preparado.soloCampana === true ? { existente: true as const } : {}),
        ...(preparado.motivo !== undefined ? { motivo: preparado.motivo } : {}),
        ...(preparado.respaldo !== undefined ? { respaldo: preparado.respaldo } : {}),
      };
    }

    const carga: CargaEnvio = {
      envio_id: envioId,
      intento: 0,
      variables: { ...solicitud.variables },
      adjuntos: [...(solicitud.adjuntos ?? [])],
      origen: solicitud.origen,
      audiencia: preparado.audiencia,
      canal: preparado.canal,
      ...(solicitud.documento_whatsapp === true ? { documento: true } : {}),
    };
    if (preparado.existente !== undefined) {
      // No se compensa: el envío es del primer pedido.
      if (preparado.existente.reencolar) {
        await this.encolarIntento(carga, this.esperaInicial(solicitud.origen));
      }
      return {
        envio_id: envioId,
        notificacion_id: null,
        canal: preparado.canal,
        existente: true,
      };
    }
    try {
      await this.encolarIntento(carga, this.esperaInicial(solicitud.origen));
    } catch (error) {
      await this.bd.conSistema(async (tx) => {
        await tx.envioMensaje.deleteMany({ where: { id: envioId } });
        if (notificacionId !== null) {
          await tx.notificacion.deleteMany({ where: { id: notificacionId } });
        }
      });
      throw error;
    }
    return {
      envio_id: envioId,
      notificacion_id: notificacionId,
      canal: preparado.canal,
      ...(preparado.respaldo !== undefined ? { respaldo: preparado.respaldo } : {}),
    };
  }

  /**
   * RN-NOT-08: ¿sale este correo? Un envío de automatización ya viene de una que está activa: solo
   * falta que NOVIT no lo haya apagado (la empresa puede tener varias del mismo evento).
   */
  private async plantillaActiva(
    tx: Parameters<Parameters<BaseDatos['conSistema']>[0]>[0],
    p: PlantillaCorreo | undefined,
    s: { empresa_id: string | null; automatizacion?: unknown },
    aseguradoraId: string | null,
  ): Promise<boolean> {
    if (p === undefined || p.fija) return true;
    if (s.automatizacion !== undefined) {
      return (await ajustesDePlataforma(tx, [p.clave])).get(p.clave)?.activa !== false;
    }
    const dueno = duenoDelAjuste(p);
    const id = dueno === 'empresa' ? s.empresa_id : dueno === 'aseguradora' ? aseguradoraId : null;
    return (await momentoDelCorreo(tx, p.clave, id)).activa;
  }

  /**
   * Variante de WhatsApp de una plantilla (P-113 #212) y por qué no puede salir (P-105 #203): la
   * integración desactivada o sin credenciales, el flujo apagado o la plantilla sin aprobar en Meta
   * (RN-NOT-04: activa y con meta_template).
   */
  private async varianteWhatsapp(
    tx: Parameters<Parameters<BaseDatos['conSistema']>[0]>[0],
    clave: string,
    variables: Readonly<Record<string, string>>,
  ): Promise<{
    motivo: MotivoSinWhatsapp | null;
    plantillaId: string | null;
    integracionId: string | null;
  }> {
    const wa = await this.canales.whatsapp(tx);
    const base = { plantillaId: null, integracionId: wa.integracionId };
    if (!wa.activa || wa.numeroId === null || wa.token === undefined) {
      return { ...base, motivo: 'integracion_desactivada' };
    }
    if (wa.flujos.get(claveFlujoMensaje('whatsapp', clave)) === false) {
      return { ...base, motivo: 'flujo_desactivado' };
    }
    const variante = await tx.plantillaMensaje.findUnique({
      where: { clave_canal: { clave: claveVarianteWhatsapp(clave), canal: 'whatsapp' } },
      select: { id: true, canal: true, activa: true, meta_template: true, cuerpo: true },
    });
    if (
      variante === null ||
      variante.canal !== 'whatsapp' ||
      !variante.activa ||
      variante.meta_template === null ||
      variablesDe(variante.cuerpo).some((v) => variables[v] === undefined)
    ) {
      return { ...base, motivo: 'plantilla_sin_aprobar' };
    }
    return { ...base, plantillaId: variante.id, motivo: null };
  }

  /** RN-NOT-02: un aviso de noche se encola con el retraso hasta las 07:00 de Lima. */
  private esperaInicial(origen: OrigenEnvio): number {
    return origen === 'aviso' ? esperaHastaApertura(this.reloj.ahora()) : 0;
  }

  /**
   * Encola un intento. La clave de idempotencia es la del envío y su intento; la espera de la noche
   * lleva además la hora a la que sale, para no chocar con la entrega que la originó.
   */
  private async encolarIntento(carga: CargaEnvio, esperaSegundos: number): Promise<void> {
    const sufijo =
      carga.origen === 'aviso' && esperaSegundos > 0
        ? `:${Math.floor(this.reloj.ahora().getTime() / 1000) + esperaSegundos}`
        : '';
    await this.colas.encolar(TEMA_ENVIO, carga, {
      claveIdempotencia: `${carga.envio_id}:${carga.intento}${sufijo}`,
      ...(esperaSegundos > 0 ? { retrasoSegundos: esperaSegundos } : {}),
    });
  }

  /**
   * Job de TEMA_ENVIO. Toma el envío solo si sigue `en_cola` y en el intento de la carga: una
   * segunda entrega del mismo mensaje no lo vuelve a enviar. Si el proceso se cae después de tomarlo,
   * la cola lo reentrega (metadatos.intento > 1) y se reenvía con la misma clave de idempotencia
   * del proveedor, que no lo duplica.
   */
  async procesar(carga: CargaEnvio, metadatos: MetadatosTrabajo): Promise<void> {
    const ahora = this.reloj.ahora();
    const tomado = await this.bd.conSistema(async (tx) => {
      const envio = await tx.envioMensaje.findUnique({
        where: { id: carga.envio_id },
        select: {
          id: true,
          estado: true,
          intentos: true,
          destino: true,
          canal: true,
          empresa_id: true,
          automatizacion_id: true,
          plantilla: { select: { clave: true, asunto: true, cuerpo: true, meta_template: true } },
          empresa: {
            select: {
              estado: true,
              eliminado_en: true,
              aseguradora_id: true,
              aseguradora: { select: { clave: true, dominio: true, nombre_portal: true } },
            },
          },
          usuario: {
            select: {
              correo_invalido_en: true,
              aseguradora_id: true,
              aseguradora: { select: { clave: true } },
            },
          },
        },
      });
      if (envio === null || envio.estado !== 'en_cola') return null;
      const reentrega = envio.intentos === carga.intento + 1 && metadatos.intento > 1;
      if (envio.intentos !== carga.intento && !reentrega) return null;

      // RN-ORG-03: la empresa se suspendió con el envío en cola (P-126 #227, punto 4).
      if (
        envio.empresa !== null &&
        (envio.empresa.estado !== 'activa' || envio.empresa.eliminado_en !== null)
      ) {
        await tx.envioMensaje.update({
          where: { id: envio.id },
          data: { estado: 'cancelado', error: EMPRESA_SUSPENDIDA },
        });
        return null;
      }
      // P-104 (#202): llegó un rebote permanente con el envío en cola.
      if (envio.canal === 'correo' && envio.usuario?.correo_invalido_en != null) {
        await tx.envioMensaje.update({
          where: { id: envio.id },
          data: { estado: 'cancelado', error: CORREO_NO_VALIDO },
        });
        return null;
      }
      // RN-INT-04 (P-104 #202): la integración se desactivó con el envío en cola. En el correo
      // siguen los códigos y enlaces que pide la propia persona (P-130 #239).
      const correo = envio.canal === 'correo' ? await this.canales.correo(tx) : null;
      const whatsapp = envio.canal === 'whatsapp' ? await this.canales.whatsapp(tx) : null;
      const desactivada =
        (whatsapp !== null && !whatsapp.activa) ||
        (correo !== null && !correo.activa && carga.origen === 'aviso');
      if (desactivada) {
        await tx.envioMensaje.update({
          where: { id: envio.id },
          data: { estado: 'cancelado', error: INTEGRACION_DESACTIVADA },
        });
        return null;
      }
      // RN-NOT-08: el correo se desactivó con el envío en cola.
      const catalogo =
        envio.canal === 'correo' ? plantillaCorreo(envio.plantilla.clave) : undefined;
      const activa = await this.plantillaActiva(
        tx,
        catalogo,
        {
          empresa_id: envio.empresa_id,
          ...(envio.automatizacion_id !== null ? { automatizacion: envio.automatizacion_id } : {}),
        },
        envio.usuario?.aseguradora_id ?? envio.empresa?.aseguradora_id ?? null,
      );
      if (!activa) {
        await tx.envioMensaje.update({
          where: { id: envio.id },
          data: { estado: 'cancelado', error: PLANTILLA_DESACTIVADA },
        });
        return null;
      }
      // RN-NOT-02: un reintento o un aviso que cae de noche espera a las 07:00.
      if (carga.origen === 'aviso' && esHorarioNocturno(ahora)) return { esperar: true } as const;

      if (!reentrega) {
        const r = await tx.envioMensaje.updateMany({
          where: { id: envio.id, estado: 'en_cola', intentos: carga.intento },
          data: { intentos: carga.intento + 1 },
        });
        if (r.count === 0) return null;
      }
      const ajuste =
        catalogo === undefined
          ? null
          : ((await ajustesDePlataforma(tx, [catalogo.clave])).get(catalogo.clave) ?? null);
      return { envio, correo, whatsapp, catalogo, ajuste } as const;
    });
    if (tomado === null) return;
    if ('esperar' in tomado) {
      await this.encolarIntento(carga, esperaHastaApertura(ahora));
      return;
    }

    const { envio, correo, whatsapp, catalogo, ajuste } = tomado;
    const intento = carga.intento + 1;
    try {
      let id: string;
      if (envio.canal === 'whatsapp') {
        const documento = carga.documento === true ? carga.adjuntos[0] : undefined;
        id = (await this.enviarWhatsapp(envio, whatsapp, carga.variables, documento)).id;
      } else {
        // T-172 (#625): la marca de quien lo recibe; sin aseguradora (NOVIT), la predeterminada.
        const marca = envio.empresa?.aseguradora.clave ?? envio.usuario?.aseguradora?.clave ?? null;
        const mensaje =
          catalogo === undefined
            ? armarMensaje(envio.plantilla, carga.variables)
            : armarCorreoDePlantilla(catalogo, ajuste, {
                variables: carga.variables,
                webOrigen: this.config.WEB_ORIGEN,
                marca,
              });
        const adjuntos = await this.leerAdjuntos(carga.adjuntos);
        id = (
          await this.correo.enviar({
            para: [envio.destino],
            de: this.remitenteDe(
              carga.audiencia,
              envio.empresa?.aseguradora ?? null,
              correo,
              marca,
            ),
            ...mensaje,
            ...(adjuntos.length > 0 ? { adjuntos } : {}),
            claveIdempotencia: `envio-${envio.id}-${intento}`,
            ...(correo?.credencial !== undefined ? { credencial: correo.credencial } : {}),
          })
        ).id;
      }
      await this.bd.conSistema((tx) =>
        tx.envioMensaje.updateMany({
          where: { id: envio.id, estado: 'en_cola' },
          data: { estado: 'enviado', proveedor_id: id.slice(0, 120), error: null },
        }),
      );
    } catch (error) {
      await this.registrarFallo(carga, intento, error);
    }
  }

  /**
   * RN-NOT-03: ante un fallo temporal, guarda el error y encola el reintento (1, 5 y 30 min); sin
   * reintentos o ante un fallo que no se arregla reintentando, el envío queda `fallido`.
   */
  private async registrarFallo(carga: CargaEnvio, intento: number, error: unknown): Promise<void> {
    const texto = textoDeError(error);
    // RN-NOT-03 rige igual en WhatsApp (HU-S04 #75). Un WhatsApp que falla en Meta no se reenvía
    // por correo, para no duplicar si Meta lo entrega tarde (P-105 #203, punto 2).
    const temporal =
      (error instanceof ErrorProveedorCorreo || error instanceof ErrorProveedorWhatsapp) &&
      error.temporal;
    const espera = ESPERAS_REINTENTO_SEGUNDOS[intento - 1];
    if (temporal && espera !== undefined) {
      await this.bd.conSistema((tx) =>
        tx.envioMensaje.updateMany({
          where: { id: carga.envio_id, estado: 'en_cola' },
          data: { error: texto },
        }),
      );
      await this.encolarIntento({ ...carga, intento }, espera);
      return;
    }
    this.logger.warn(`El envío ${carga.envio_id} quedó fallido tras ${intento} intento(s).`);
    await this.bd.conSistema((tx) =>
      tx.envioMensaje.updateMany({
        where: { id: carga.envio_id, estado: 'en_cola' },
        data: { estado: 'fallido', error: texto },
      }),
    );
  }

  /**
   * RN-NOT-06 con la integración de correo (HU-S04 #75): el remitente de administración y, si se
   * fijó, el de los trabajadores salen de `integracion.config`; si no, los de la decisión #31.
   */
  private remitenteDe(
    audiencia: AudienciaEnvio,
    portal: { dominio: string; nombre_portal: string } | null,
    correo: EstadoCorreo | null,
    marca: string | null,
  ): string {
    if (audiencia === 'trabajador' && portal !== null && correo?.remitenteTrabajador) {
      const nombre = portal.nombre_portal.replace(/[<>"\r\n]/g, '').trim();
      return `${nombre} <${correo.remitenteTrabajador}>`;
    }
    if (audiencia === 'administracion' || portal === null) {
      return correo?.remitenteAdministrador
        ? `${marcaPorClave(marca).nombrePortal} <${correo.remitenteAdministrador}>`
        : textoDeMarca(REMITENTE_ADMINISTRACION, marcaPorClave(marca));
    }
    return remitente(audiencia, portal);
  }

  /** RN-NOT-04: WhatsApp solo con la plantilla aprobada en Meta, con sus variables en orden. */
  private async enviarWhatsapp(
    envio: {
      destino: string;
      plantilla: { cuerpo: string; meta_template: string | null };
    },
    whatsapp: EstadoWhatsapp | null,
    variables: Readonly<Record<string, string>>,
    documento?: AdjuntoEnvio,
  ): Promise<{ id: string }> {
    const para = celularParaMeta(envio.destino);
    if (whatsapp?.numeroId == null || whatsapp.token === undefined) {
      throw new ErrorProveedorWhatsapp('WhatsApp no tiene credenciales.', false);
    }
    if (para === null) throw new ErrorProveedorWhatsapp('El celular no es válido.', false);
    if (envio.plantilla.meta_template === null) {
      throw new ErrorProveedorWhatsapp('La plantilla de WhatsApp no está aprobada en Meta.', false);
    }
    // RN-REP-02 (T-28 #243): el archivo va como documento de la cabecera de la plantilla.
    const [leido] = documento === undefined ? [] : await this.leerAdjuntos([documento]);
    return this.whatsapp.enviarPlantilla(
      { numeroId: whatsapp.numeroId, token: whatsapp.token },
      {
        para,
        plantilla: envio.plantilla.meta_template,
        idioma: IDIOMA_WHATSAPP,
        parametros: variablesDe(envio.plantilla.cuerpo).map((v) => variables[v] ?? ''),
        ...(leido === undefined
          ? {}
          : {
              documento: {
                nombre: leido.nombre,
                contenido: leido.contenido,
                tipoContenido: leido.tipoContenido,
              },
            }),
      },
    );
  }

  private async leerAdjuntos(adjuntos: readonly AdjuntoEnvio[]): Promise<AdjuntoCorreo[]> {
    const leidos: AdjuntoCorreo[] = [];
    for (const a of adjuntos) {
      const contenido = await this.archivos.leer(a.clave_archivo);
      if (contenido === null) throw new Error(`No existe el adjunto «${a.nombre}».`);
      leidos.push({ nombre: a.nombre, contenido, tipoContenido: a.tipo_contenido });
    }
    return leidos;
  }
}

/** Errores de programación de quien envía: se detectan antes de escribir nada. */
function validarSolicitud(s: SolicitudEnvio): void {
  if ((s.usuario_id === undefined) === (s.destino === undefined)) {
    throw new Error('El envío necesita usuario_id o destino, y solo uno de los dos.');
  }
  if (s.origen === 'solicitud' && !PLANTILLAS_DE_SOLICITUD.has(s.plantilla)) {
    // RN-NOT-02: solo los códigos y enlaces de la decisión #32 salen de noche.
    throw new Error(`La plantilla «${s.plantilla}» no sale de noche: usa origen «aviso».`);
  }
  if (
    s.clave_idempotencia !== undefined &&
    (s.clave_idempotencia.trim() === '' || s.clave_idempotencia.length > 300)
  ) {
    throw new Error('La clave de idempotencia tiene de 1 a 300 caracteres.');
  }
  if (s.documento_whatsapp === true && s.adjuntos?.length !== 1) {
    throw new Error('El documento de WhatsApp necesita exactamente un adjunto.');
  }
  if (s.campana !== undefined) {
    if (s.usuario_id === undefined) throw new Error('La campana necesita un usuario_id.');
    if (s.campana.tipo.length > 40 || s.campana.titulo.length > 120) {
      throw new Error('El tipo admite 40 caracteres y el título 120.');
    }
    if (s.campana.enlace !== undefined && !/^\/(?!\/)\S{0,199}$/.test(s.campana.enlace)) {
      throw new Error('El enlace de la campana es una ruta interna («/…»).');
    }
  }
}

/**
 * Id del envio_mensaje (o de su campana, HU-A08 #81) de una clave de idempotencia (T-28 #243): un
 * UUID que sale del SHA-256 de la tabla y la clave (versión 8, RFC 9562). La llave primaria hace el
 * resto: la misma clave no crea dos envíos ni dos campanas.
 */
export function idDeClave(
  clave: string,
  tabla: 'envio_mensaje' | 'notificacion' = 'envio_mensaje',
): string {
  const b = createHash('sha256').update(`${tabla}:${clave}`).digest().subarray(0, 16);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x80, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
