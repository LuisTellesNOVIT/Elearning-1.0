import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ContextoRls,
  normalizarIp,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  type CanalActivacion,
  canalDeOrigen,
  elegirPrimerCurso,
  enlaceDelCorreo,
  enmascararNombre,
  LIMITES_ACTIVACION,
  MAXIMO_CUENTAS_POR_CORREO,
  mensajeApellidoNoCoincide,
  MENSAJES_ACTIVACION,
  normalizarApellido,
  normalizarCorreo,
  normalizarDocumento,
  normalizarNombres,
  POLITICA_PRIVACIDAD,
  type TipoDocumento,
  transicionActivacionValida,
  validarPin,
} from '@novit/reglas';
import { AccesoService, type ContextoSolicitud } from '../../acceso/acceso.service.js';
import {
  codigoSeisDigitos,
  hashArgon2,
  hashCodigo,
  igualesEnTiempoConstante,
  sha256,
  tokenAleatorio,
} from '../../acceso/criptografia.js';
import { SECRETOS_ACCESO, type SecretosAcceso } from '../../acceso/secretos.js';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { encolarTrasConfirmar } from '../../comun/encolar-tras-confirmar.js';
import { ErrorApi } from '../../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { AvisosPorHecho } from '../../notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { urlLogoEmpresa } from '../../organizacion/logo-empresa.js';
import type {
  BusquedaRespuesta,
  CorreoRespuesta,
  EnlaceAprobadoRespuesta,
  EnlacePublicoRespuesta,
  IdentidadRespuesta,
  PrimerCurso,
  SolicitudCreadaRespuesta,
  SolicitudDto,
  VerificacionRespuesta,
} from './activacion-publico.dto.js';
import { completarDuracion, LimiteVentana } from './limite-ventana.js';
import type { SesionActivacion } from './sesion-activacion.js';
import { MembresiaComunidades } from '../../comunidades/membresia.service.js';

/** RN-ACT-03: la búsqueda responde siempre después de este tiempo, exista o no el documento. */
export const DURACION_BUSQUEDA_MS = 800;
/** RN-ACT-03 y RN-ACT-07: el reenvío del enlace y «Olvidé mi PIN» responden siempre en este tiempo. */
export const DURACION_REENVIO_MS = 1_000;

/** Enlace personal del aprobado por solicitud (RN-ACT-10, decisión #111). Lo usa también HU-A14. */
export function enlaceAprobado(webOrigen: string, token: string): string {
  return `${webOrigen.replace(/\/$/, '')}/a/enlace/${token}`;
}

/** Sin sesión, solo para llamar a las funciones SECURITY DEFINER: no ve ninguna fila. */
const CONTEXTO_SIN_FILAS: ContextoRls = Object.freeze({
  nivel: 'empresa',
  empresaId: '00000000-0000-0000-0000-000000000000',
});

/** Pasos públicos que escriben: la empresa del enlace y el camino público (T-25 #223, P-124 #224). */
const contextoPublico = (empresaId: string): ContextoRls => ({
  nivel: 'empresa',
  empresaId,
  publico: true,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Estados de la cuenta que se activan (08 · Usuario): pre_matriculado e invitado (decisión #37). */
const ESTADOS_POR_ACTIVAR = ['pre_matriculado', 'invitado'] as const;

/** Matrículas que se pueden llevar (RN-ACT-08, P-123 #222). */
const MATRICULAS_ABIERTAS = ['no_iniciado', 'en_curso', 'completado', 'desaprobado'] as const;

interface FilaEnlace {
  enlace_id: string;
  empresa_id: string;
  codigo: string;
  empresa: string;
  nombre_portal: string | null;
  logo_url: string | null;
  poliza_numero: string | null;
  vigencia_hasta: Date | null;
  activo: boolean;
}

type Activacion = NonNullable<Awaited<ReturnType<TransaccionPrisma['activacion']['findFirst']>>>;

const error = (codigo: string, mensaje: string, estado: number, segundos?: number): ErrorApi =>
  new ErrorApi(
    codigo,
    mensaje,
    estado,
    undefined,
    segundos === undefined ? undefined : { 'Retry-After': String(segundos) },
  );

const validacion = (campo: string, regla: string, mensaje: string, general = mensaje): ErrorApi =>
  new ErrorApi('VALIDACION', general, HttpStatus.UNPROCESSABLE_ENTITY, [
    { campo, codigo: regla, mensaje },
  ]);

const polizaNoVigente = (): ErrorApi =>
  error('ENLACE_VENCIDO', MENSAJES_ACTIVACION.polizaNoVigente, HttpStatus.GONE);
const enlaceNoExiste = (): ErrorApi =>
  error('NO_ENCONTRADO', MENSAJES_ACTIVACION.enlaceNoExiste, HttpStatus.NOT_FOUND);
const desafioNoExiste = (): ErrorApi =>
  error('NO_ENCONTRADO', 'No encontramos esta activación. Empieza de nuevo.', HttpStatus.NOT_FOUND);
const fueraDeOrden = (): ErrorApi =>
  error('TRANSICION_INVALIDA', MENSAJES_ACTIVACION.pasoFueraDeOrden, HttpStatus.CONFLICT);
const bloqueada = (): ErrorApi =>
  error('ACTIVACION_BLOQUEADA', MENSAJES_ACTIVACION.activacionBloqueada, HttpStatus.LOCKED);
const codigoIncorrecto = (): ErrorApi =>
  error('NO_AUTENTICADO', MENSAJES_ACTIVACION.codigoIncorrecto, HttpStatus.UNAUTHORIZED);
const codigoVencido = (): ErrorApi =>
  error('NO_AUTENTICADO', MENSAJES_ACTIVACION.codigoVencido, HttpStatus.UNAUTHORIZED);
const limiteCodigos = (segundos: number): ErrorApi =>
  error('LIMITE', MENSAJES_ACTIVACION.limiteCodigos, HttpStatus.TOO_MANY_REQUESTS, segundos);
const correoLimite = (): ErrorApi =>
  error('CORREO_LIMITE', MENSAJES_ACTIVACION.correoLimite, HttpStatus.CONFLICT);

function documentoValido(tipo: TipoDocumento, numero: string): string {
  const r = normalizarDocumento(tipo, numero);
  if (!r.ok) throw validacion('nro_documento', 'RN-USR-01', r.error.mensaje);
  return r.valor;
}

function correoValido(correo: string): string {
  const r = normalizarCorreo(correo);
  if (!r.ok) throw validacion('correo', 'RN-ACT-05', r.error.mensaje);
  return r.valor;
}

/** «ju•••@example.com»: lo que muestra la pantalla del código. */
export function correoEnmascarado(correo: string): string {
  const arroba = correo.lastIndexOf('@');
  return `${correo.slice(0, Math.min(2, arroba))}•••${correo.slice(arroba)}`;
}

const vence = (f: Date): string =>
  f.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/**
 * Activación por DNI sin sesión (HU-T14 #77; 07 §14; RN-ACT-02 a RN-ACT-10, RN-SEG-13).
 *
 * - Lee con las funciones SECURITY DEFINER de la etapa 3 (activacion_enlace, activacion_buscar_documento,
 *   activacion_apellido_coincide, activacion_cuentas_con_correo) y de 20261223000000_activacion_publica
 *   (activacion_desafio, activacion_token_aprobado); después escribe con el contexto de la empresa del
 *   enlace y el camino público. Nada de esto usa el contexto del sistema.
 * - Los pasos siguen 08 · activacion.paso; un paso fuera de orden responde 409 TRANSICION_INVALIDA.
 * - Los códigos y enlaces salen solo por correo, desde no-responder@ del dominio del portal, también de
 *   noche (RN-ACT-06, RN-NOT-02, RN-NOT-06). Nunca WhatsApp ni SMS (CP-ACT-16).
 */
@Injectable()
export class ActivacionPublicoService {
  private readonly logger = new Logger('ActivacionPublica');
  /** RN-ACT-03: 10 búsquedas cada 10 minutos por IP y dispositivo. */
  readonly busquedas = new LimiteVentana(
    LIMITES_ACTIVACION.busquedas,
    LIMITES_ACTIVACION.ventanaBusquedasMs,
  );
  /**
   * P-151.1 (#307): el código de la solicitud de acceso tiene el mismo límite de RN-ACT-03, 10 cada 10
   * minutos por IP y dispositivo, además del de 4 códigos por hora por documento (RN-ACT-06).
   */
  readonly solicitudesCorreo = new LimiteVentana(
    LIMITES_ACTIVACION.busquedas,
    LIMITES_ACTIVACION.ventanaBusquedasMs,
  );
  /** P-153 (#312): «No soy yo» con el mismo límite de RN-ACT-03, 10 cada 10 minutos por IP y dispositivo. */
  readonly noSoyYoPedidos = new LimiteVentana(
    LIMITES_ACTIVACION.busquedas,
    LIMITES_ACTIVACION.ventanaBusquedasMs,
  );
  /** RN-ACT-03: el cuarto reenvío del enlace en una hora, exista o no el documento. */
  readonly reenvios = new LimiteVentana(
    LIMITES_ACTIVACION.enlacesPorHora,
    LIMITES_ACTIVACION.ventanaHoraMs,
  );

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    private readonly acceso: AccesoService,
    @Inject(SECRETOS_ACCESO) private readonly secretos: SecretosAcceso,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    private readonly membresia: MembresiaComunidades,
    private readonly avisos: AvisosPorHecho,
  ) {}

  /** Secreto de la cookie de la activación (sesion-activacion.ts). */
  get secretoSesion(): string {
    return this.secretos.codigos;
  }

  // ── Enlace (RN-ACT-02) ──────────────────────────────────────────────────────

  private async leerEnlace(codigo: string): Promise<FilaEnlace | null> {
    const [fila] = await this.bd.conContexto(
      CONTEXTO_SIN_FILAS,
      (tx) => tx.$queryRaw<FilaEnlace[]>`
        SELECT enlace_id, empresa_id, codigo, empresa, nombre_portal, logo_url, poliza_numero,
               vigencia_hasta, activo
        FROM activacion_enlace(${codigo})`,
    );
    return fila ?? null;
  }

  /** El enlace que activa cuentas hoy: 404 si no existe y 410 en un hueco entre pólizas. */
  private async enlaceActivo(codigo: string): Promise<FilaEnlace> {
    const fila = await this.leerEnlace(codigo);
    if (fila === null) throw enlaceNoExiste();
    if (!fila.activo) throw polizaNoVigente();
    return fila;
  }

  /**
   * GET /public/activacion/{codigo}: empresa, póliza vigente, marca y sedes. Cuenta el escaneo. El
   * logo va con una URL firmada de 15 minutos (P-117 #216, CP-ORG-13).
   */
  async enlace(codigo: string, o: string | undefined): Promise<EnlacePublicoRespuesta> {
    const fila = await this.enlaceActivo(codigo);
    const { sedes, marca } = await this.bd.conContexto(
      contextoPublico(fila.empresa_id),
      async (tx) => {
        await tx.enlaceActivacion.update({
          where: { id: fila.enlace_id },
          data: { escaneos: { increment: 1 } },
        });
        const { aseguradora } = await tx.empresa.findUniqueOrThrow({
          where: { id: fila.empresa_id },
          select: { aseguradora: { select: { clave: true } } },
        });
        return {
          marca: aseguradora.clave,
          sedes: await tx.sede.findMany({
            where: { empresa_id: fila.empresa_id, activa: true, eliminado_en: null },
            select: { id: true, nombre: true },
            orderBy: { nombre: 'asc' },
          }),
        };
      },
    );
    return {
      codigo: fila.codigo,
      empresa: fila.empresa,
      marca,
      nombre_portal: fila.nombre_portal,
      logo_url: await urlLogoEmpresa(this.archivos, fila.logo_url, this.logger),
      poliza_numero: fila.poliza_numero ?? '',
      vigencia_hasta: fila.vigencia_hasta?.toISOString().slice(0, 10) ?? '',
      canal_origen: canalDeOrigen(o),
      sedes,
    };
  }

  // ── Búsqueda (RN-ACT-03) ────────────────────────────────────────────────────

  /**
   * POST /public/activacion/{codigo}/buscar. Responde en tiempo constante; el límite de 10 cada 10
   * minutos por IP y dispositivo lo aplica antes `registrarBusqueda`. Con «encontrado» la
   * activación queda en el paso identidad (08: [*] → dni → identidad) y devuelve su id.
   */
  async buscar(
    codigo: string,
    tipo: TipoDocumento,
    numero: string,
    o: string | undefined,
    contexto: ContextoSolicitud,
  ): Promise<BusquedaRespuesta> {
    const documento = documentoValido(tipo, numero);
    const fila = await this.enlaceActivo(codigo);
    const inicio = Date.now();
    try {
      return await this.buscarEnPlanilla(fila, tipo, documento, canalDeOrigen(o), contexto);
    } finally {
      await completarDuracion(inicio, DURACION_BUSQUEDA_MS);
    }
  }

  /** RN-ACT-03: 429 desde la búsqueda 11 en 10 minutos por IP y dispositivo. */
  registrarBusqueda(clave: string): void {
    const r = this.busquedas.registrar(clave);
    if (!r.admitido) {
      throw error(
        'LIMITE',
        MENSAJES_ACTIVACION.demasiadasBusquedas,
        HttpStatus.TOO_MANY_REQUESTS,
        r.esperaSegundos,
      );
    }
  }

  /** P-151.1 (#307): 429 desde el pedido 11 de código de solicitud en 10 minutos por IP y dispositivo. */
  registrarSolicitudCorreo(clave: string): void {
    const r = this.solicitudesCorreo.registrar(clave);
    if (!r.admitido) {
      throw error(
        'LIMITE',
        MENSAJES_ACTIVACION.demasiadasBusquedas,
        HttpStatus.TOO_MANY_REQUESTS,
        r.esperaSegundos,
      );
    }
  }

  /** P-153 (#312): 429 desde el «No soy yo» 11 en 10 minutos por IP y dispositivo. */
  registrarNoSoyYo(clave: string): void {
    const r = this.noSoyYoPedidos.registrar(clave);
    if (!r.admitido) {
      throw error(
        'LIMITE',
        MENSAJES_ACTIVACION.demasiadasBusquedas,
        HttpStatus.TOO_MANY_REQUESTS,
        r.esperaSegundos,
      );
    }
  }

  private async buscarEnPlanilla(
    fila: FilaEnlace,
    tipo: TipoDocumento,
    documento: string,
    canal: CanalActivacion,
    contexto: ContextoSolicitud,
  ): Promise<BusquedaRespuesta> {
    const [r] = await this.bd.conContexto(
      CONTEXTO_SIN_FILAS,
      (tx) => tx.$queryRaw<
        {
          resultado: BusquedaRespuesta['resultado'];
          usuario_id: string | null;
          nombre: string | null;
        }[]
      >`SELECT resultado, usuario_id, nombre_enmascarado AS nombre
        FROM activacion_buscar_documento(${fila.enlace_id}::uuid, ${tipo}::tipo_documento, ${documento})`,
    );
    if (r === undefined) throw polizaNoVigente();
    if (r.resultado === 'ya_activo' || r.resultado === 'no_en_planilla') {
      return { resultado: r.resultado };
    }
    if (r.resultado === 'aprobado_por_solicitud') {
      // Decisión #111: sin desafio_id; la pantalla ofrece «Reenviar enlace a mi correo».
      return { resultado: r.resultado, nombre_enmascarado: r.nombre ?? '' };
    }
    const usuarioId = r.usuario_id as string;
    const ahora = new Date();
    const desafio = await this.bd.conContexto(contextoPublico(fila.empresa_id), async (tx) => {
      const previa = await tx.activacion.findUnique({ where: { usuario_id: usuarioId } });
      const datos = {
        ip: normalizarIp(contexto.ip),
        user_agent: contexto.userAgent?.slice(0, 300) ?? null,
      };
      if (previa === null) {
        // 08: [*] → dni → identidad (documento encontrado en planilla, decisión #39).
        const nueva = await tx.activacion.create({
          data: {
            usuario_id: usuarioId,
            enlace_id: fila.enlace_id,
            canal_origen: canal,
            paso: 'dni',
            ...datos,
          },
          select: { id: true },
        });
        await tx.activacion.update({ where: { id: nueva.id }, data: { paso: 'identidad' } });
        return nueva.id;
      }
      if (previa.paso === 'bloqueada' && !this.sigueBloqueada(previa, ahora)) {
        // 08: bloqueada → identidad (pasan 30 min), con 3 intentos nuevos.
        await tx.activacion.update({
          where: { id: previa.id },
          data: { paso: 'identidad', intentos_identidad: 0, bloqueado_hasta: null, ...datos },
        });
      } else if (previa.paso === 'identidad' || previa.paso === 'dni') {
        // Quien vuelve a escanear sigue con el canal del enlace que usa ahora (RN-ACT-08).
        await tx.activacion.update({
          where: { id: previa.id },
          data: {
            ...(previa.paso === 'dni' ? { paso: 'identidad' as const } : {}),
            canal_origen: canal,
            ...datos,
          },
        });
      }
      return previa.id;
    });
    return { resultado: 'encontrado', desafio_id: desafio, nombre_enmascarado: r.nombre ?? '' };
  }

  // ── Identidad (RN-ACT-04) ───────────────────────────────────────────────────

  /** La empresa de una activación sin terminar; 404 si el desafío no existe o ya terminó. */
  private async empresaDelDesafio(desafioId: string): Promise<string> {
    if (!UUID.test(desafioId)) throw desafioNoExiste();
    const [fila] = await this.bd.conContexto(
      CONTEXTO_SIN_FILAS,
      (tx) => tx.$queryRaw<{ empresa_id: string }[]>`
        SELECT empresa_id FROM activacion_desafio(${desafioId}::uuid)`,
    );
    if (fila === undefined) throw desafioNoExiste();
    return fila.empresa_id;
  }

  private sigueBloqueada(a: Pick<Activacion, 'bloqueado_hasta'>, ahora: Date): boolean {
    return a.bloqueado_hasta !== null && a.bloqueado_hasta > ahora;
  }

  /** La activación bloqueada por 3 errores o «No soy yo» que ya cumplió los 30 minutos vuelve. */
  private async liberarSiVencio(
    tx: TransaccionPrisma,
    a: Activacion,
    ahora: Date,
  ): Promise<Activacion> {
    if (this.sigueBloqueada(a, ahora)) return a;
    if (a.paso !== 'bloqueada' && a.bloqueado_hasta === null) return a;
    return tx.activacion.update({
      where: { id: a.id },
      data: {
        ...(a.paso === 'bloqueada' ? { paso: 'identidad' as const } : {}),
        intentos_identidad: 0,
        bloqueado_hasta: null,
      },
    });
  }

  /**
   * POST /public/activacion/{desafio_id}/identidad. En el paso identidad valida el segundo apellido
   * (identidad → correo). Si la persona ya lo había validado y vuelve desde otro celular o pestaña
   * (paso correo, código o PIN), se valida igual y sigue donde quedó, sin cambiar de paso: la
   * cookie de la activación es la que prueba que lo validó (sesion-activacion.ts). 3 errores
   * bloquean 30 minutos (423) y avisan al admin de la empresa.
   */
  async identidad(
    desafioId: string,
    apellido: string,
  ): Promise<{ respuesta: IdentidadRespuesta; sesion: SesionActivacion }> {
    const empresaId = await this.empresaDelDesafio(desafioId);
    const ahora = new Date();
    const r = await this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
      await tx.$queryRaw`SELECT id FROM activacion WHERE id = ${desafioId}::uuid FOR UPDATE`;
      const leida = await tx.activacion.findUnique({ where: { id: desafioId } });
      if (leida === null) throw desafioNoExiste();
      const a = await this.liberarSiVencio(tx, leida, ahora);
      if (a.paso === 'bloqueada' || this.sigueBloqueada(a, ahora)) throw bloqueada();
      if (
        a.canal_origen === 'solicitud' ||
        !['identidad', 'correo', 'codigo', 'pin'].includes(a.paso)
      ) {
        // El aprobado por solicitud no pasa por aquí: su enlace lleva al PIN (decisión #111).
        throw fueraDeOrden();
      }
      const [c] = await tx.$queryRaw<{ coincide: boolean | null }[]>`
        SELECT activacion_apellido_coincide(${desafioId}::uuid, ${apellido}) AS coincide`;
      if (c?.coincide === true) {
        if (a.paso === 'identidad') {
          await tx.activacion.update({
            where: { id: a.id },
            data: { paso: 'correo', intentos_identidad: 0 },
          });
          return { ok: true as const, paso: 'correo' as const };
        }
        await tx.activacion.update({ where: { id: a.id }, data: { intentos_identidad: 0 } });
        return { ok: true as const, paso: a.paso as 'correo' | 'codigo' | 'pin' };
      }
      const intentos = a.intentos_identidad + 1;
      const quedan = LIMITES_ACTIVACION.intentosIdentidad - intentos;
      if (quedan > 0) {
        await tx.activacion.update({ where: { id: a.id }, data: { intentos_identidad: intentos } });
        return { ok: false as const, quedan, usuarioId: a.usuario_id };
      }
      // RN-ACT-04: 3 errores bloquean la activación de ese documento 30 minutos. En el paso
      // identidad pasa a bloqueada (08); si ya lo había validado, el bloqueo lo da bloqueado_hasta.
      await tx.activacion.update({
        where: { id: a.id },
        data: {
          intentos_identidad: intentos,
          bloqueado_hasta: new Date(ahora.getTime() + LIMITES_ACTIVACION.bloqueoIdentidadMs),
          ...(a.paso === 'identidad' ? { paso: 'bloqueada' as const } : {}),
        },
      });
      return { ok: false as const, quedan: 0, usuarioId: a.usuario_id };
    });
    if (r.ok) {
      return { respuesta: { paso: r.paso }, sesion: { activacionId: desafioId, tokenId: null } };
    }
    if (r.quedan > 0) {
      throw error('NO_AUTENTICADO', mensajeApellidoNoCoincide(r.quedan), HttpStatus.UNAUTHORIZED);
    }
    await this.alertarAdmin(empresaId, r.usuarioId, 'escribió 3 veces un apellido que no coincide');
    throw bloqueada();
  }

  /**
   * POST /public/activacion/{desafio_id}/no-soy-yo: identidad → bloqueada y alerta al admin. Sin la
   * cookie de la activación (P-153 #312, reemplaza P-151.2). Mientras sigue bloqueada, otro «No soy yo»
   * responde 409 y no repite la alerta.
   */
  async noSoyYo(desafioId: string): Promise<void> {
    const empresaId = await this.empresaDelDesafio(desafioId);
    const ahora = new Date();
    const usuarioId = await this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
      const a = await tx.activacion.findUnique({ where: { id: desafioId } });
      if (a === null) throw desafioNoExiste();
      if (!transicionActivacionValida(a.paso, 'bloqueada')) throw fueraDeOrden();
      const escrito = await tx.activacion.updateMany({
        where: { id: a.id, paso: 'identidad' },
        data: {
          paso: 'bloqueada',
          bloqueado_hasta: new Date(ahora.getTime() + LIMITES_ACTIVACION.bloqueoIdentidadMs),
        },
      });
      if (escrito.count === 0) throw fueraDeOrden();
      return a.usuario_id;
    });
    await this.alertarAdmin(
      empresaId,
      usuarioId,
      'la persona que abrió el enlace indicó «No soy yo»',
    );
  }

  /** RN-ACT-04: aviso por correo a cada admin_empresa activo, desde notificaciones@ (RN-NOT-06). */
  private async alertarAdmin(empresaId: string, usuarioId: string, motivo: string): Promise<void> {
    try {
      const { empresa, documento, admins } = await this.datosParaAdmin(empresaId, usuarioId);
      for (const admin of admins) {
        await this.notificaciones.enviar({
          plantilla: 'activacion_alerta_identidad',
          usuario_id: admin,
          empresa_id: empresaId,
          origen: 'aviso',
          audiencia: 'administracion',
          variables: {
            documento,
            empresa,
            motivo,
            minutos: String(LIMITES_ACTIVACION.bloqueoIdentidadMs / 60_000),
            enlace: enlaceDelCorreo('activacion_alerta_identidad', this.config.WEB_ORIGEN),
          },
          campana: {
            tipo: 'activacion',
            titulo: `Se detuvo la activación del documento ${documento}`.slice(0, 120),
            enlace: '/admin/activacion',
          },
        });
      }
    } catch (e) {
      // El bloqueo ya quedó guardado; el aviso no debe deshacerlo.
      this.logger.error(
        'No se pudo avisar al admin de la empresa.',
        e instanceof Error ? e.stack : e,
      );
    }
  }

  private async datosParaAdmin(
    empresaId: string,
    usuarioId: string | null,
    documentoDado?: string,
  ): Promise<{ empresa: string; documento: string; admins: string[] }> {
    return this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
      const empresa = await tx.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { razon_social: true, nombre_portal: true },
      });
      const trabajador =
        usuarioId === null
          ? null
          : await tx.usuario.findUnique({
              where: { id: usuarioId },
              select: { tipo_documento: true, nro_documento: true },
            });
      const admins = await tx.usuario.findMany({
        where: {
          empresa_id: empresaId,
          estado: 'activo',
          eliminado_en: null,
          email: { not: null },
          roles: { some: { rol: { clave: 'admin_empresa' } } },
        },
        select: { id: true },
        orderBy: { creado_en: 'asc' },
      });
      return {
        empresa: empresa.nombre_portal?.trim() || empresa.razon_social,
        documento:
          documentoDado ??
          (trabajador === null
            ? ''
            : `${trabajador.tipo_documento.toUpperCase()} ${trabajador.nro_documento}`),
        admins: admins.map((a) => a.id),
      };
    });
  }

  // ── Correo y código (RN-ACT-05, RN-ACT-06) ──────────────────────────────────

  /** La activación de la cookie, que debe ser la del desafío, bloqueada o no (423). */
  private async activacionDeSesion(
    tx: TransaccionPrisma,
    desafioId: string,
    sesion: SesionActivacion | null,
    ahora: Date,
  ): Promise<Activacion> {
    if (sesion === null || sesion.activacionId !== desafioId) throw fueraDeOrden();
    await tx.$queryRaw`SELECT id FROM activacion WHERE id = ${desafioId}::uuid FOR UPDATE`;
    const a = await tx.activacion.findUnique({ where: { id: desafioId } });
    if (a === null) throw desafioNoExiste();
    if (a.paso === 'bloqueada' || this.sigueBloqueada(a, ahora)) throw bloqueada();
    return a;
  }

  /** RN-ACT-05: cuentas de toda la plataforma con el correo, sin contar la del propio trabajador. */
  private async cuentasConCorreo(
    tx: TransaccionPrisma,
    correo: string,
    usuarioId: string | null,
  ): Promise<number> {
    const [fila] = await tx.$queryRaw<{ n: number }[]>`
      SELECT activacion_cuentas_con_correo(${correo}) AS n`;
    let n = fila?.n ?? 0;
    if (usuarioId !== null) {
      const propio = await tx.usuario.findUnique({
        where: { id: usuarioId },
        select: { email: true },
      });
      if (propio?.email === correo) n -= 1;
    }
    return n;
  }

  /** Códigos enviados en la última hora: otp_reenvios cuenta desde el primero de la ventana. */
  private codigosEnLaHora(
    a: Pick<Activacion, 'otp_reenvios' | 'otp_expira_en'>,
    ahora: Date,
  ): number {
    if (a.otp_expira_en === null) return 0;
    const ultimo = a.otp_expira_en.getTime() - LIMITES_ACTIVACION.vigenciaCodigoMin * 60_000;
    return ahora.getTime() - ultimo >= LIMITES_ACTIVACION.ventanaHoraMs ? 0 : a.otp_reenvios;
  }

  /** Segundos hasta que se libere el cupo de códigos (Retry-After). */
  private esperaCodigos(a: Pick<Activacion, 'otp_expira_en'>, ahora: Date): number {
    if (a.otp_expira_en === null) return 1;
    const ultimo = a.otp_expira_en.getTime() - LIMITES_ACTIVACION.vigenciaCodigoMin * 60_000;
    return Math.max(
      1,
      Math.ceil((ultimo + LIMITES_ACTIVACION.ventanaHoraMs - ahora.getTime()) / 1000),
    );
  }

  /**
   * POST /public/activacion/{desafio_id}/correo: correo → código (o código → correo → código al
   * cambiar de correo). Revisa el límite de 2 cuentas (409 CORREO_LIMITE y aviso al admin), emite un
   * código nuevo (solo vale el último) y lo envía por correo. El 4.º reenvío en una hora, 429.
   */
  async correo(
    desafioId: string,
    correo: string,
    sesion: SesionActivacion | null,
  ): Promise<CorreoRespuesta> {
    const limpio = correoValido(correo);
    const empresaId = await this.empresaDelDesafio(desafioId);
    const ahora = new Date();
    const codigo = codigoSeisDigitos();
    const r = await this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
      const a = await this.activacionDeSesion(tx, desafioId, sesion, ahora);
      if (a.paso !== 'correo' && a.paso !== 'codigo') throw fueraDeOrden();
      if ((await this.cuentasConCorreo(tx, limpio, a.usuario_id)) >= MAXIMO_CUENTAS_POR_CORREO) {
        return { limite: true as const, usuarioId: a.usuario_id };
      }
      const enLaHora = this.codigosEnLaHora(a, ahora);
      if (enLaHora >= LIMITES_ACTIVACION.enviosCodigoPorHora) {
        throw limiteCodigos(this.esperaCodigos(a, ahora));
      }
      const previo = {
        paso: a.paso,
        correo: a.correo,
        otp_hash: a.otp_hash,
        otp_expira_en: a.otp_expira_en,
        otp_intentos: a.otp_intentos,
        otp_reenvios: a.otp_reenvios,
      };
      if (a.paso === 'codigo') {
        // 08: código → correo (cambiar correo).
        await tx.activacion.update({ where: { id: a.id }, data: { paso: 'correo' } });
      }
      await tx.activacion.update({
        where: { id: a.id },
        data: {
          paso: 'codigo',
          correo: limpio,
          otp_hash: hashCodigo(this.secretos.codigos, `activacion:${a.id}`, codigo),
          otp_expira_en: new Date(ahora.getTime() + LIMITES_ACTIVACION.vigenciaCodigoMin * 60_000),
          otp_intentos: 0,
          otp_reenvios: enLaHora + 1,
        },
      });
      const usuario = await tx.usuario.findUniqueOrThrow({
        where: { id: a.usuario_id },
        select: { nombres: true },
      });
      return { limite: false as const, previo, nombre: usuario.nombres.split(/\s+/)[0] ?? '' };
    });
    if (r.limite) {
      await this.avisarCorreoLimite(empresaId, r.usuarioId);
      throw correoLimite();
    }
    await encolarTrasConfirmar(
      () =>
        this.notificaciones.enviar({
          plantilla: 'activacion_codigo',
          destino: limpio,
          empresa_id: empresaId,
          origen: 'solicitud',
          audiencia: 'trabajador',
          variables: {
            nombre: r.nombre,
            codigo,
            minutos: String(LIMITES_ACTIVACION.vigenciaCodigoMin),
          },
        }),
      () =>
        this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
          // Si el correo no se pudo encolar, el pedido no cuenta y vale el código anterior.
          await tx.activacion.update({ where: { id: desafioId }, data: r.previo });
        }),
      this.logger,
      'el código de activación',
    );
    return {
      destino: correoEnmascarado(limpio),
      vigencia_min: LIMITES_ACTIVACION.vigenciaCodigoMin,
    };
  }

  /** RN-ACT-05: el correo ya está en 2 cuentas; el admin de la empresa recibe el aviso. */
  private async avisarCorreoLimite(
    empresaId: string,
    usuarioId: string | null,
    documento?: string,
  ): Promise<void> {
    try {
      const datos = await this.datosParaAdmin(empresaId, usuarioId, documento);
      for (const admin of datos.admins) {
        await this.notificaciones.enviar({
          plantilla: 'activacion_correo_limite',
          usuario_id: admin,
          empresa_id: empresaId,
          origen: 'aviso',
          audiencia: 'administracion',
          variables: {
            documento: datos.documento,
            enlace: enlaceDelCorreo('activacion_correo_limite', this.config.WEB_ORIGEN),
          },
        });
      }
    } catch (e) {
      this.logger.error(
        'No se pudo avisar al admin del correo en 2 cuentas.',
        e instanceof Error ? e.stack : e,
      );
    }
  }

  /** Compara el código con el último emitido; suma un intento si no coincide (3 por código). */
  private async validarCodigoActivacion(
    tx: TransaccionPrisma,
    a: Activacion,
    codigo: string,
    etiqueta: string,
    ahora: Date,
  ): Promise<boolean> {
    if (
      a.otp_hash === null ||
      a.otp_expira_en === null ||
      a.otp_expira_en <= ahora ||
      a.otp_intentos >= LIMITES_ACTIVACION.intentosCodigo
    ) {
      return false;
    }
    if (
      igualesEnTiempoConstante(
        a.otp_hash,
        hashCodigo(this.secretos.codigos, `${etiqueta}:${a.id}`, codigo),
      )
    ) {
      return true;
    }
    await tx.activacion.update({ where: { id: a.id }, data: { otp_intentos: a.otp_intentos + 1 } });
    return false;
  }

  /** POST /public/activacion/{desafio_id}/codigo: código → PIN con el código correcto y vigente. */
  async codigo(desafioId: string, codigo: string, sesion: SesionActivacion | null): Promise<void> {
    const empresaId = await this.empresaDelDesafio(desafioId);
    const ahora = new Date();
    const ok = await this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
      const a = await this.activacionDeSesion(tx, desafioId, sesion, ahora);
      if (a.paso !== 'codigo') throw fueraDeOrden();
      if (a.otp_hash !== null && a.otp_expira_en !== null && a.otp_expira_en <= ahora) {
        throw codigoVencido();
      }
      if (!(await this.validarCodigoActivacion(tx, a, codigo, 'activacion', ahora))) return false;
      await tx.activacion.update({
        where: { id: a.id },
        data: { paso: 'pin', otp_hash: null, otp_intentos: 0 },
      });
      return true;
    });
    if (!ok) throw codigoIncorrecto();
  }

  // ── PIN (RN-ACT-07, RN-ACT-08) ──────────────────────────────────────────────

  /**
   * POST /public/activacion/{desafio_id}/pin: pin → completada y la cuenta pasa a activo (08). Guarda
   * el correo verificado, el canal de origen, la aceptación de la privacidad, anula la invitación
   * pendiente (decisión #37) o marca usado el enlace del aprobado (RN-SEG-13), audita y abre la
   * sesión. Devuelve el primer curso (P-123 #222).
   */
  async pin(
    desafioId: string,
    pin: string,
    aceptaPrivacidad: boolean,
    sesion: SesionActivacion | null,
    contexto: ContextoSolicitud,
  ): Promise<{
    login: Awaited<ReturnType<AccesoService['ingresarTrasActivacion']>>;
    primer: PrimerCurso | null;
  }> {
    if (!aceptaPrivacidad) {
      throw validacion('acepta_privacidad', 'RN-ACT-08', MENSAJES_ACTIVACION.privacidadObligatoria);
    }
    const empresaId = await this.empresaDelDesafio(desafioId);
    const ahora = new Date();
    // Lectura previa para validar el PIN con el documento antes del hash (argon2 es lento).
    const previa = await this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
      const a = await this.activacionDeSesion(tx, desafioId, sesion, ahora);
      if (a.paso !== 'pin') throw fueraDeOrden();
      const u = await tx.usuario.findUniqueOrThrow({
        where: { id: a.usuario_id },
        select: { nro_documento: true },
      });
      const enlace = await tx.enlaceActivacion.findUniqueOrThrow({
        where: { id: a.enlace_id },
        select: { codigo: true },
      });
      return { documento: u.nro_documento, codigo: enlace.codigo };
    });
    // RN-ACT-02 y P-151.3 (#307): sin póliza vigente o con la empresa suspendida el PIN no se crea,
    // con el mismo 410 ENLACE_VENCIDO del enlace y la búsqueda.
    await this.enlaceActivo(previa.codigo);
    const valido = validarPin(pin, previa.documento);
    if (!valido.ok) throw validacion('pin', 'RN-ACT-07', valido.error.mensaje);
    const hash = await hashArgon2(pin);

    const resultado = await this.bd.conContexto(contextoPublico(empresaId), async (tx) => {
      const a = await this.activacionDeSesion(tx, desafioId, sesion, ahora);
      if (a.paso !== 'pin') throw fueraDeOrden();
      const u = await tx.usuario.findUniqueOrThrow({
        where: { id: a.usuario_id },
        select: { id: true, estado: true, email: true, correo_verificado_en: true },
      });
      if (!(ESTADOS_POR_ACTIVAR as readonly string[]).includes(u.estado)) throw fueraDeOrden();
      const correo = a.correo ?? u.email;
      if (correo === null) throw fueraDeOrden();
      if (a.canal_origen === 'solicitud') {
        // RN-ACT-10, RN-SEG-13: llega por el enlace personal, que se usa una sola vez.
        if (sesion?.tokenId == null) throw fueraDeOrden();
        const usado = await tx.tokenAcceso.updateMany({
          where: {
            id: sesion.tokenId,
            usuario_id: u.id,
            tipo: 'solicitud_aprobada',
            usado_en: null,
            anulado_en: null,
            expira_en: { gt: ahora },
          },
          data: { usado_en: ahora },
        });
        if (usado.count === 0) {
          throw error('ENLACE_VENCIDO', MENSAJES_ACTIVACION.enlaceAprobadoVencido, HttpStatus.GONE);
        }
      } else if ((await this.cuentasConCorreo(tx, correo, u.id)) >= MAXIMO_CUENTAS_POR_CORREO) {
        // RN-ACT-05: otra cuenta tomó el correo mientras tanto.
        throw correoLimite();
      }
      // 08 · Usuario: pre_matriculado → activo, o invitado → activo (anula la invitación, #37).
      // Los demás enlaces pendientes de la persona se anulan (RN-SEG-13).
      await tx.tokenAcceso.updateMany({
        where: {
          usuario_id: u.id,
          tipo: { in: ['invitacion', 'solicitud_aprobada'] },
          usado_en: null,
          anulado_en: null,
        },
        data: { anulado_en: ahora },
      });
      await tx.usuario.update({
        where: { id: u.id },
        data: {
          estado: 'activo',
          pin_hash: hash,
          email: correo,
          correo_verificado_en:
            a.canal_origen === 'solicitud' && u.email === correo
              ? (u.correo_verificado_en ?? ahora)
              : ahora,
          correo_invalido_en: null,
          privacidad_aceptada_en: ahora,
          privacidad_version: POLITICA_PRIVACIDAD.version,
          intentos_fallidos: 0,
          bloqueado_hasta: null,
        },
      });
      await tx.activacion.update({
        where: { id: a.id },
        data: {
          paso: 'completada',
          completada_en: ahora,
          otp_hash: null,
          otp_expira_en: null,
          otp_intentos: 0,
          otp_reenvios: 0,
          ip: normalizarIp(contexto.ip),
          user_agent: contexto.userAgent?.slice(0, 300) ?? null,
        },
      });
      // RN-ACT-08: la activación queda auditada con su canal y la versión de la política.
      await registrarAuditoria(tx, {
        empresa_id: empresaId,
        usuario_id: u.id,
        accion: 'activacion.completar',
        entidad: 'usuario',
        entidad_id: u.id,
        antes: { estado: u.estado },
        despues: {
          estado: 'activo',
          canal_origen: a.canal_origen,
          privacidad_version: POLITICA_PRIVACIDAD.version,
        },
        ip: normalizarIp(contexto.ip),
      });
      return { usuarioId: u.id, primer: await this.primerCurso(tx, u.id, empresaId) };
    });
    // RN-COM-09 (HU-T09 #87): activo, entra a las comunidades que le tocan.
    await this.membresia.trasCambio(empresaId);
    await this.avisos.cuentaActivada(resultado.usuarioId);
    const login = await this.acceso.ingresarTrasActivacion(resultado.usuarioId, contexto);
    return { login, primer: resultado.primer };
  }

  /** RN-ACT-08 (P-123 #222): el curso base si no está aprobado; si no, el de fecha más próxima. */
  private async primerCurso(
    tx: TransaccionPrisma,
    usuarioId: string,
    empresaId: string,
  ): Promise<PrimerCurso | null> {
    const empresa = await tx.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { aseguradora: { select: { curso_base_id: true } } },
    });
    const matriculas = await tx.matricula.findMany({
      where: { usuario_id: usuarioId, estado: { in: [...MATRICULAS_ABIERTAS, 'aprobado'] } },
      select: {
        id: true,
        curso_id: true,
        estado: true,
        fecha_limite: true,
        curso: { select: { titulo: true } },
      },
    });
    const elegida = elegirPrimerCurso(matriculas, empresa.aseguradora.curso_base_id);
    return elegida === null
      ? null
      : { curso_id: elegida.curso_id, matricula_id: elegida.id, titulo: elegida.curso.titulo };
  }

  // ── Aprobado por solicitud (RN-ACT-03, RN-ACT-10, decisión #111) ────────────

  /**
   * GET /public/activacion/enlace/{token}: valida el enlace personal y lleva al paso del PIN. Vencido,
   * usado o anulado → 410 ENLACE_VENCIDO.
   */
  async enlaceDeAprobado(
    token: string,
  ): Promise<{ respuesta: EnlaceAprobadoRespuesta; sesion: SesionActivacion }> {
    const vencido = error(
      'ENLACE_VENCIDO',
      MENSAJES_ACTIVACION.enlaceAprobadoVencido,
      HttpStatus.GONE,
    );
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw vencido;
    const [t] = await this.bd.conContexto(
      CONTEXTO_SIN_FILAS,
      (tx) => tx.$queryRaw<{ token_id: string; empresa_id: string; vigente: boolean }[]>`
        SELECT token_id, empresa_id, vigente FROM activacion_token_aprobado(${sha256(token)})`,
    );
    if (t === undefined || !t.vigente) throw vencido;
    const r = await this.bd.conContexto(contextoPublico(t.empresa_id), async (tx) => {
      const fila = await tx.tokenAcceso.findUniqueOrThrow({
        where: { id: t.token_id },
        select: { usuario_id: true },
      });
      const a = await tx.activacion.findUnique({
        where: { usuario_id: fila.usuario_id },
        include: {
          usuario: {
            select: { nombres: true, apellido_paterno: true, apellido_materno: true, estado: true },
          },
        },
      });
      if (a === null || a.paso !== 'pin' || a.usuario.estado !== 'pre_matriculado') return null;
      return {
        id: a.id,
        nombre: enmascararNombre(
          a.usuario.nombres,
          a.usuario.apellido_paterno,
          a.usuario.apellido_materno,
        ),
      };
    });
    if (r === null) throw vencido;
    return {
      respuesta: { desafio_id: r.id, nombre_enmascarado: r.nombre },
      sesion: { activacionId: r.id, tokenId: t.token_id },
    };
  }

  /**
   * POST /public/activacion/{codigo}/reenviar-enlace: siempre 202 en tiempo constante. Al aprobado
   * por solicitud le envía un enlace nuevo de 7 días al correo verificado y anula el anterior; el
   * cuarto pedido en una hora responde 429 LIMITE, exista o no el documento.
   */
  async reenviarEnlace(codigo: string, tipo: TipoDocumento, numero: string): Promise<void> {
    const documento = documentoValido(tipo, numero);
    const fila = await this.enlaceActivo(codigo);
    const inicio = Date.now();
    try {
      const memoria = this.reenvios.registrar(`${fila.enlace_id}|${tipo}|${documento}`);
      const espera = await this.emitirEnlaceReenviado(fila, tipo, documento);
      if (espera !== null || !memoria.admitido) {
        throw error(
          'LIMITE',
          MENSAJES_ACTIVACION.limiteEnlaces,
          HttpStatus.TOO_MANY_REQUESTS,
          espera ?? (memoria.admitido ? 1 : memoria.esperaSegundos),
        );
      }
    } catch (e) {
      if (e instanceof ErrorApi) throw e;
      this.logger.error('No se pudo reenviar el enlace.', e instanceof Error ? e.stack : String(e));
    } finally {
      await completarDuracion(inicio, DURACION_REENVIO_MS);
    }
  }

  /** Emite y encola el enlace. Devuelve los segundos de espera si ya pidió 3 en la hora. */
  private async emitirEnlaceReenviado(
    fila: FilaEnlace,
    tipo: TipoDocumento,
    documento: string,
  ): Promise<number | null> {
    const [r] = await this.bd.conContexto(
      CONTEXTO_SIN_FILAS,
      (tx) => tx.$queryRaw<{ resultado: string }[]>`
        SELECT resultado FROM activacion_buscar_documento(${fila.enlace_id}::uuid, ${tipo}::tipo_documento, ${documento})`,
    );
    if (r?.resultado !== 'aprobado_por_solicitud') return null;
    const ahora = new Date();
    const hora = new Date(ahora.getTime() - LIMITES_ACTIVACION.ventanaHoraMs);
    const token = tokenAleatorio();
    const expira = new Date(ahora.getTime() + LIMITES_ACTIVACION.vigenciaEnlaceMs);
    const emitido = await this.bd.conContexto(contextoPublico(fila.empresa_id), async (tx) => {
      const u = await tx.usuario.findFirst({
        where: {
          empresa_id: fila.empresa_id,
          tipo_documento: tipo,
          nro_documento: documento,
          estado: 'pre_matriculado',
          eliminado_en: null,
          email: { not: null },
        },
        select: { id: true, email: true, nombres: true },
      });
      if (u === null || u.email === null) return null;
      const a = await tx.activacion.findUnique({
        where: { usuario_id: u.id },
        select: { paso: true },
      });
      if (a?.paso !== 'pin') return null;
      await tx.$queryRaw`SELECT id FROM usuario WHERE id = ${u.id}::uuid FOR UPDATE`;
      // RN-SEG-13: se cuentan las filas de la última hora. El enlace del correo de aprobación no es un
      // reenvío (como la invitación del alta en RN-USR-05): se deja fuera el primero de la persona.
      const primero = await tx.tokenAcceso.findFirst({
        where: { usuario_id: u.id, tipo: 'solicitud_aprobada' },
        orderBy: { creado_en: 'asc' },
        select: { id: true },
      });
      const recientes = await tx.tokenAcceso.findMany({
        where: {
          usuario_id: u.id,
          tipo: 'solicitud_aprobada',
          creado_en: { gt: hora },
          ...(primero !== null ? { id: { not: primero.id } } : {}),
        },
        select: { creado_en: true },
        orderBy: { creado_en: 'asc' },
      });
      if (recientes.length >= LIMITES_ACTIVACION.enlacesPorHora) {
        const libre =
          (recientes[0]?.creado_en.getTime() ?? ahora.getTime()) + LIMITES_ACTIVACION.ventanaHoraMs;
        return { espera: Math.max(1, Math.ceil((libre - ahora.getTime()) / 1000)) };
      }
      const pendientes = await tx.tokenAcceso.findMany({
        where: { usuario_id: u.id, tipo: 'solicitud_aprobada', usado_en: null, anulado_en: null },
        select: { id: true },
      });
      await tx.tokenAcceso.updateMany({
        where: { id: { in: pendientes.map((p) => p.id) } },
        data: { anulado_en: ahora },
      });
      const nuevo = await tx.tokenAcceso.create({
        data: {
          usuario_id: u.id,
          empresa_id: fila.empresa_id,
          tipo: 'solicitud_aprobada',
          token_hash: sha256(token),
          creado_en: ahora,
          expira_en: expira,
        },
        select: { id: true },
      });
      return {
        usuarioId: u.id,
        nombre: u.nombres.split(/\s+/)[0] ?? '',
        nuevo: nuevo.id,
        anulados: pendientes.map((p) => p.id),
      };
    });
    if (emitido === null) return null;
    if (emitido.espera !== undefined) return emitido.espera;
    await encolarTrasConfirmar(
      () =>
        this.notificaciones.enviar({
          plantilla: 'solicitud_reenvio_enlace',
          usuario_id: emitido.usuarioId,
          empresa_id: fila.empresa_id,
          origen: 'solicitud',
          audiencia: 'trabajador',
          variables: {
            nombre: emitido.nombre,
            vence_en: vence(expira),
            enlace: enlaceAprobado(this.config.WEB_ORIGEN, token),
          },
        }),
      () =>
        this.bd.conContexto(contextoPublico(fila.empresa_id), async (tx) => {
          await tx.tokenAcceso.deleteMany({ where: { id: emitido.nuevo, usado_en: null } });
          if (emitido.anulados.length > 0) {
            await tx.tokenAcceso.updateMany({
              where: { id: { in: emitido.anulados }, usado_en: null },
              data: { anulado_en: null },
            });
          }
        }),
      this.logger,
      'el enlace del aprobado por solicitud',
    );
    return null;
  }

  // ── Solicitud de acceso (RN-ACT-09, P-124 #224) ─────────────────────────────

  /**
   * POST /public/activacion/{codigo}/solicitudes/correo: revisa el límite de 2 cuentas, emite el
   * código (solo vale el último, el 4.º reenvío en una hora, 429) y lo envía al correo.
   */
  async correoSolicitud(
    codigo: string,
    tipo: TipoDocumento,
    numero: string,
    correo: string,
  ): Promise<VerificacionRespuesta> {
    const documento = documentoValido(tipo, numero);
    const limpio = correoValido(correo);
    const fila = await this.enlaceActivo(codigo);
    const ahora = new Date();
    const hora = new Date(ahora.getTime() - LIMITES_ACTIVACION.ventanaHoraMs);
    const otp = codigoSeisDigitos();
    const r = await this.bd.conContexto(contextoPublico(fila.empresa_id), async (tx) => {
      if ((await this.cuentasConCorreo(tx, limpio, null)) >= MAXIMO_CUENTAS_POR_CORREO) {
        return { limite: true as const };
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`verificacion:${fila.empresa_id}:${tipo}:${documento}`}))`;
      const recientes = await tx.verificacionCorreo.findMany({
        where: {
          empresa_id: fila.empresa_id,
          tipo_documento: tipo,
          nro_documento: documento,
          creado_en: { gt: hora },
        },
        select: { creado_en: true },
        orderBy: { creado_en: 'asc' },
      });
      if (recientes.length >= LIMITES_ACTIVACION.enviosCodigoPorHora) {
        const libre =
          (recientes[0]?.creado_en.getTime() ?? ahora.getTime()) + LIMITES_ACTIVACION.ventanaHoraMs;
        throw limiteCodigos(Math.max(1, Math.ceil((libre - ahora.getTime()) / 1000)));
      }
      // Solo vale el último código del documento (RN-ACT-06).
      await tx.verificacionCorreo.updateMany({
        where: {
          empresa_id: fila.empresa_id,
          tipo_documento: tipo,
          nro_documento: documento,
          verificado_en: null,
          otp_expira_en: { gt: ahora },
        },
        data: { otp_expira_en: ahora },
      });
      const v = await tx.verificacionCorreo.create({
        data: {
          empresa_id: fila.empresa_id,
          tipo_documento: tipo,
          nro_documento: documento,
          correo: limpio,
          otp_hash: '',
          otp_expira_en: new Date(ahora.getTime() + LIMITES_ACTIVACION.vigenciaCodigoMin * 60_000),
          creado_en: ahora,
        },
        select: { id: true },
      });
      await tx.verificacionCorreo.update({
        where: { id: v.id },
        data: { otp_hash: hashCodigo(this.secretos.codigos, `verificacion:${v.id}`, otp) },
      });
      return { limite: false as const, id: v.id };
    });
    if (r.limite) {
      await this.avisarCorreoLimite(fila.empresa_id, null, `${tipo.toUpperCase()} ${documento}`);
      throw correoLimite();
    }
    await encolarTrasConfirmar(
      () =>
        this.notificaciones.enviar({
          plantilla: 'solicitud_codigo',
          destino: limpio,
          empresa_id: fila.empresa_id,
          origen: 'solicitud',
          audiencia: 'trabajador',
          variables: { codigo: otp, minutos: String(LIMITES_ACTIVACION.vigenciaCodigoMin) },
        }),
      () =>
        this.bd.conContexto(contextoPublico(fila.empresa_id), async (tx) => {
          await tx.verificacionCorreo.deleteMany({ where: { id: r.id } });
        }),
      this.logger,
      'el código de la solicitud de acceso',
    );
    return {
      verificacion_id: r.id,
      destino: correoEnmascarado(limpio),
      vigencia_min: LIMITES_ACTIVACION.vigenciaCodigoMin,
    };
  }

  /**
   * POST /public/activacion/{codigo}/solicitudes: valida el código de la verificación y crea la
   * solicitud pendiente en la misma llamada (P-124 #224). Una sola pendiente por empresa y documento
   * (409); el admin recibe un correo.
   */
  async crearSolicitud(codigo: string, dto: SolicitudDto): Promise<SolicitudCreadaRespuesta> {
    const documento = documentoValido(dto.tipo_documento, dto.nro_documento);
    const nombres = normalizarNombres(dto.nombres);
    if (!nombres.ok) throw validacion('nombres', 'RN-USR-02', nombres.error.mensaje);
    const paterno = normalizarApellido(dto.apellido_paterno);
    if (!paterno.ok) throw validacion('apellido_paterno', 'RN-USR-02', paterno.error.mensaje);
    let materno: string | null = null;
    if (dto.apellido_materno !== undefined && dto.apellido_materno.trim() !== '') {
      const m = normalizarApellido(dto.apellido_materno);
      if (!m.ok) throw validacion('apellido_materno', 'RN-USR-02', m.error.mensaje);
      materno = m.valor;
    }
    const cargo = dto.cargo.trim().replace(/\s+/g, ' ');
    if (cargo.length < 2) throw validacion('cargo', 'RN-ACT-09', 'Escribe tu cargo.');
    const fila = await this.enlaceActivo(codigo);
    const ahora = new Date();
    const r = await this.bd.conContexto(contextoPublico(fila.empresa_id), async (tx) => {
      const sede = await tx.sede.findFirst({
        where: { id: dto.sede_id, empresa_id: fila.empresa_id, activa: true, eliminado_en: null },
        select: { id: true, nombre: true },
      });
      if (sede === null) throw validacion('sede_id', 'RN-ACT-09', 'Elige tu sede.');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`solicitud:${fila.empresa_id}:${dto.tipo_documento}:${documento}`}))`;
      const pendiente = await tx.solicitudAcceso.findFirst({
        where: {
          empresa_id: fila.empresa_id,
          tipo_documento: dto.tipo_documento,
          nro_documento: documento,
          estado: 'pendiente',
        },
        select: { id: true },
      });
      if (pendiente !== null) {
        throw error('CONFLICTO', MENSAJES_ACTIVACION.solicitudDuplicada, HttpStatus.CONFLICT);
      }
      await tx.$queryRaw`SELECT id FROM verificacion_correo WHERE id = ${dto.verificacion_id}::uuid FOR UPDATE`;
      const v = await tx.verificacionCorreo.findFirst({
        where: {
          id: dto.verificacion_id,
          empresa_id: fila.empresa_id,
          tipo_documento: dto.tipo_documento,
          nro_documento: documento,
          verificado_en: null,
        },
      });
      if (v !== null && v.otp_expira_en <= ahora) throw codigoVencido();
      if (v === null || v.otp_intentos >= LIMITES_ACTIVACION.intentosCodigo) {
        return { ok: false as const };
      }
      if (
        !igualesEnTiempoConstante(
          v.otp_hash,
          hashCodigo(this.secretos.codigos, `verificacion:${v.id}`, dto.codigo),
        )
      ) {
        await tx.verificacionCorreo.update({
          where: { id: v.id },
          data: { otp_intentos: v.otp_intentos + 1 },
        });
        return { ok: false as const };
      }
      if ((await this.cuentasConCorreo(tx, v.correo, null)) >= MAXIMO_CUENTAS_POR_CORREO) {
        throw correoLimite();
      }
      await tx.verificacionCorreo.update({ where: { id: v.id }, data: { verificado_en: ahora } });
      const s = await tx.solicitudAcceso.create({
        data: {
          empresa_id: fila.empresa_id,
          enlace_id: fila.enlace_id,
          tipo_documento: dto.tipo_documento,
          nro_documento: documento,
          nombres: nombres.valor,
          apellido_paterno: paterno.valor,
          apellido_materno: materno,
          cargo,
          sede_id: sede.id,
          correo: v.correo,
          estado: 'pendiente',
          inclusion_sctr: 'no_aplica',
        },
        select: { id: true },
      });
      return { ok: true as const, id: s.id, sede: sede.nombre };
    });
    if (!r.ok) throw codigoIncorrecto();
    await this.avisarSolicitud(fila.empresa_id, {
      nombre: [nombres.valor, paterno.valor, materno].filter(Boolean).join(' '),
      documento: `${dto.tipo_documento.toUpperCase()} ${documento}`,
      cargo,
      sede: r.sede,
    });
    return { id: r.id, estado: 'pendiente' };
  }

  /** RN-ACT-09: el admin de la empresa recibe un correo con el enlace para aprobar o rechazar. */
  private async avisarSolicitud(
    empresaId: string,
    v: { nombre: string; documento: string; cargo: string; sede: string },
  ): Promise<void> {
    try {
      const { admins } = await this.datosParaAdmin(empresaId, null);
      const enlace = enlaceDelCorreo('solicitud_recibida', this.config.WEB_ORIGEN);
      for (const admin of admins) {
        await this.notificaciones.enviar({
          plantilla: 'solicitud_recibida',
          usuario_id: admin,
          empresa_id: empresaId,
          origen: 'aviso',
          audiencia: 'administracion',
          variables: { ...v, enlace },
          campana: {
            tipo: 'activacion',
            titulo: `Nueva solicitud de acceso: ${v.nombre}`.slice(0, 120),
            enlace: '/admin/activacion',
          },
        });
      }
    } catch (e) {
      this.logger.error(
        'No se pudo avisar al admin de la solicitud.',
        e instanceof Error ? e.stack : e,
      );
    }
  }
}
