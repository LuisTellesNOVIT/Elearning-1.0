import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  CONTEXTO_SISTEMA,
  type ContextoRls,
  normalizarIp,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  alcanceParaPermiso,
  type Canal2fa,
  CLAVE_MARCA_PREDETERMINADA,
  marcaPorClave,
  textoDeMarca,
  canal2faRequerido,
  clasificarIdentificador,
  esClavePermiso,
  estaBloqueada,
  LIMITES_ACCESO,
  LIMITES_ACTIVACION,
  MATRIZ_PERMISOS,
  type ParametrosToken,
  parametrosTokenDe,
  mensajeCodigoIncorrecto,
  MENSAJE_CORREO_DUPLICADO,
  MENSAJES_ACCESO,
  type RolAsignado,
  type RolSistema,
  registrarIntentoFallido,
  validarPassword,
} from '@novit/reglas';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { registrarDosPasos } from './dos-pasos-reciente.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { AvisosPorHecho } from '../notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import { Notificaciones } from '../notificaciones/notificaciones.service.js';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto, esViolacionUnica } from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import { enmascararCorreo } from '../infraestructura/correo/correo-destino-pruebas.js';
import { claveAfiche, claveQr, guardarQrYAfiche } from '../integraciones/emifast/enlace-emifast.js';
import { urlLogoEmpresa } from '../organizacion/logo-empresa.js';
import { urlFotoUsuario } from './foto-perfil.js';
import type { SesionUsuario } from '../seguridad/sesion.js';
import type {
  ActivarInvitacionDto,
  CambiarPasswordDto,
  EmpresaOpcion,
  FamiliaPerfil,
  LoginDto,
  LoginRespuesta,
  PerfilRespuesta,
  RestablecerDto,
  TokensRespuesta,
  Verificar2faDto,
  Verificar2faRespuesta,
} from './acceso.dto.js';
import {
  cifrar,
  codigoNumerico,
  codigosRecuperacion,
  descifrar,
  firmarJwt,
  hashArgon2,
  hashCodigo,
  igualesEnTiempoConstante,
  type ReclamosAcceso,
  secretoTotp,
  sha256,
  tokenAleatorio,
  verificarArgon2,
  verificarJwt,
  verificarSenuelo,
  verificarTotp,
} from './criptografia.js';
import { SECRETOS_ACCESO, type SecretosAcceso } from './secretos.js';
import { MembresiaComunidades } from '../comunidades/membresia.service.js';

/** Datos de la solicitud que el servicio necesita (IP, navegador y cookies). */
export interface ContextoSolicitud {
  ip: string | null;
  userAgent: string | null;
  /** Cookie del dispositivo recordado (RN-SEG-07). */
  dispositivo: string | null;
}

/** Resultado con lo que el controlador debe poner en las cookies. */
export interface ResultadoConCookies<T> {
  cuerpo: T;
  refresh?: string;
  dispositivo?: string;
}

export type Portal = 'trabajador' | 'admin' | 'consola';

/** Un enlace de recuperación por cuenta (decisión #116). */
interface EnlaceRecuperacion {
  usuarioId: string;
  empresaId: string | null;
  empresa: string;
  token: string;
  /** T-172: `aseguradora.clave` de la cuenta. */
  marca: string | undefined;
}

/**
 * RN-SEG-14: POST /auth/recuperar responde siempre después de este tiempo, exista o no la cuenta.
 * Cubre las consultas y encolar el correo (#143, B6); el envío ya no cuenta.
 */
export const DURACION_RECUPERACION_MS = 1_000;

/** Prefijo del desafío de la app cuando el superadmin aún la está registrando (decisión #7). */
const PREFIJO_REGISTRO = 'registro:';

const INCLUIR_CUENTA = {
  roles: { include: { rol: { select: { clave: true } } } },
  empresa: { select: { id: true, razon_social: true, nombre_portal: true, estado: true } },
} as const;

/** T-172 (#625): la marca de la cuenta, por su empresa o, sin empresa, por su aseguradora. */
const INCLUIR_MARCA = {
  aseguradora: { select: { clave: true } },
  empresa: {
    select: { ...INCLUIR_CUENTA.empresa.select, aseguradora: { select: { clave: true } } },
  },
} as const;

/**
 * T-172 (#625): con la marca de la ruta solo se buscan las cuentas de esa aseguradora; una de otra
 * marca recibe el mismo 401 que una que no existe (RN-SEG-01). El superadmin entra por cualquiera.
 */
export function cuentasDeMarca(marca: string | undefined) {
  if (marca === undefined) return {};
  return {
    AND: [
      {
        OR: [
          { empresa: { aseguradora: { clave: marca } } },
          { empresa_id: null, aseguradora: { clave: marca } },
          { roles: { some: { rol: { clave: 'superadmin' as const } } } },
        ],
      },
    ],
  };
}

/** La marca predeterminada no va en el enlace: sale el mismo de siempre. */
const marcaDelEnlace = (clave: string | undefined): string =>
  clave === undefined || clave === CLAVE_MARCA_PREDETERMINADA ? '' : `&marca=${clave}`;

type Cuenta = NonNullable<Awaited<ReturnType<typeof buscarCuenta>>>;

function buscarCuenta(tx: TransaccionPrisma, id: string) {
  return tx.usuario.findFirst({ where: { id, eliminado_en: null }, include: INCLUIR_CUENTA });
}

const noAutenticado = (mensaje = 'Debes iniciar sesión.'): ErrorApi =>
  new ErrorApi('NO_AUTENTICADO', mensaje, HttpStatus.UNAUTHORIZED);

/** RN-SEG-01: el mismo 401 para cuenta inexistente y clave errada (CP-SEG-04). */
const credencialesInvalidas = (): ErrorApi => noAutenticado(MENSAJES_ACCESO.credencialesInvalidas);

/** RN-ORG-03 y CP-ORG-03: la clave es correcta, pero la empresa de la cuenta está suspendida. */
const empresaSuspendida = (): ErrorApi =>
  new ErrorApi('SIN_PERMISO', MENSAJES_ACCESO.empresaSuspendida, HttpStatus.FORBIDDEN);

/**
 * P-160 (#330): además de la cuenta invitada, el enlace de invitación activa la cuenta sin
 * contraseña (pre_matriculado o con PIN) a la que se nombró admin_empresa. `bloqueado` es una cuenta
 * con PIN bloqueada 15 minutos (RN-SEG-03): sigue siendo una cuenta activa.
 */
const ESTADOS_SIN_CONTRASENA = ['pre_matriculado', 'activo', 'bloqueado'] as const;

function aceptaInvitacion(c: { estado: string; password_hash: string | null }): boolean {
  if (c.estado === 'invitado') return true;
  return (
    c.password_hash === null && (ESTADOS_SIN_CONTRASENA as readonly string[]).includes(c.estado)
  );
}

/** Estados de la cuenta que pueden ingresar o que el login actualiza (08 · Usuario). */
const ESTADOS_CON_ACCESO = ['activo', 'bloqueado'] as const;

const deEmpresaSuspendida = (c: { empresa: { estado: string } | null }): boolean =>
  c.empresa !== null && c.empresa.estado === 'suspendida';

/** RN-SEG-03 y RN-SEG-06: 423 BLOQUEADO. */
const bloqueado = (): ErrorApi =>
  new ErrorApi('BLOQUEADO', MENSAJES_ACCESO.bloqueado, HttpStatus.LOCKED);

const errorPassword = (campo: string, mensaje: string): ErrorApi =>
  new ErrorApi('VALIDACION', 'Hay campos inválidos.', HttpStatus.UNPROCESSABLE_ENTITY, [
    { campo, codigo: 'RN-SEG-02', mensaje },
  ]);

/** Portal de entrada según los roles (documento funcional, sección 1). */
export function portalDeRoles(roles: readonly RolSistema[]): Portal {
  if (roles.includes('superadmin') || roles.includes('admin_aseguradora')) return 'consola';
  if (roles.includes('admin_empresa') || roles.includes('supervisor')) return 'admin';
  return 'trabajador';
}

/** Opciones del selector de empresa (decisiones #4 y #116). */
function opcionesDeEmpresa(cuentas: readonly Cuenta[]): EmpresaOpcion[] {
  return cuentas.map((c) => ({
    id: c.empresa_id,
    nombre: c.empresa
      ? c.empresa.nombre_portal?.trim() || c.empresa.razon_social
      : 'Administración de la plataforma',
  }));
}

function rolesAsignados(cuenta: Cuenta): RolAsignado[] {
  return cuenta.roles.map((r) => ({
    clave: r.rol.clave as RolSistema,
    sede_id: r.sede_id,
    aprueba_activacion: r.aprueba_activacion,
  }));
}

/**
 * Acceso e inicio de sesión (HU-T01, #59): login con correo o documento, selector de empresa,
 * 2FA, dispositivo recordado, refresh rotativo, recuperación y cambio de contraseña.
 *
 * Los flujos públicos (login, 2FA, refresh, recuperación) consultan con el contexto del sistema
 * (CONTEXTO_SISTEMA), porque aún no hay sesión: identifican la cuenta y solo tocan sus filas.
 * El login se audita con `registrarAuditoria` (#53) en la misma transacción que crea la sesión.
 */
@Injectable()
export class AccesoService {
  private readonly logger = new Logger(AccesoService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Inject(SECRETOS_ACCESO) private readonly secretos: SecretosAcceso,
    private readonly notificaciones: Notificaciones,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    private readonly membresia: MembresiaComunidades,
    private readonly avisos: AvisosPorHecho,
  ) {}

  // ── Sesión del token de acceso ─────────────────────────────────────────────

  /** Reclamos del token del encabezado Authorization (RN-SEG-09). Null si es inválido o venció. */
  reclamosDeToken(token: string, ahora = new Date()): ReclamosAcceso | null {
    return verificarJwt(this.secretos.jwt, token, ahora);
  }

  // ── POST /auth/login (RN-SEG-01 a RN-SEG-04) ────────────────────────────────

  async login(
    dto: LoginDto,
    contexto: ContextoSolicitud,
  ): Promise<ResultadoConCookies<LoginRespuesta>> {
    const ahora = new Date();
    const identificador = clasificarIdentificador(dto.identificador);
    if (identificador === null) {
      await verificarSenuelo(dto.clave);
      throw credencialesInvalidas();
    }

    const porEmpresa = dto.empresa_id !== undefined;
    const candidatos = await this.bd.conContexto(CONTEXTO_SISTEMA, (tx) =>
      tx.usuario.findMany({
        where: {
          eliminado_en: null,
          estado: { in: [...ESTADOS_CON_ACCESO] },
          // Las cuentas sin empresa ingresan. La empresa suspendida se busca para responder
          // RN-ORG-03 si la clave coincide (#143, A3); la dada de baja no se busca.
          OR: [
            { empresa_id: null },
            { empresa: { estado: { in: ['activa', 'suspendida'] }, eliminado_en: null } },
          ],
          ...(porEmpresa ? { empresa_id: dto.empresa_id ?? null } : {}),
          ...cuentasDeMarca(dto.marca),
          ...(identificador.tipo === 'correo'
            ? // El correo solo sirve a las cuentas con contraseña (decisiones #5 y #116).
              { email: identificador.valor, pin_hash: null, password_hash: { not: null } }
            : identificador.tipo === 'dni'
              ? { tipo_documento: 'dni', nro_documento: identificador.valor }
              : {
                  tipo_documento: { in: ['ce', 'pasaporte'] },
                  nro_documento: identificador.valor,
                }),
        },
        include: INCLUIR_CUENTA,
        orderBy: { creado_en: 'asc' },
      }),
    );

    if (candidatos.length === 0) {
      await verificarSenuelo(dto.clave);
      throw credencialesInvalidas();
    }

    // Se verifica la clave de cada cuenta no bloqueada, fuera de la transacción (argon2 es lento).
    const coinciden: Cuenta[] = [];
    const fallan: Cuenta[] = [];
    let hayBloqueada = false;
    for (const c of candidatos) {
      if (estaBloqueada(c.bloqueado_hasta, ahora)) {
        hayBloqueada = true;
        continue;
      }
      const hash = c.password_hash ?? c.pin_hash;
      if (hash !== null && (await verificarArgon2(hash, dto.clave))) coinciden.push(c);
      else fallan.push(c);
    }
    if (coinciden.length === 0 && fallan.length === 0) await verificarSenuelo(dto.clave);

    if (coinciden.length === 0) {
      // RN-SEG-03: suma un intento a cada cuenta que falló; la 5.ª vez la bloquea 15 minutos.
      const bloqueadas = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
        let alguna = false;
        for (const c of fallan) {
          const previos = c.estado === 'bloqueado' ? 0 : c.intentos_fallidos;
          const r = registrarIntentoFallido(previos, ahora);
          // 08 · Usuario (#143, B2): solo activo ↔ bloqueado. Si otra solicitud la dio de baja
          // mientras se verificaba la clave, la cuenta queda como esté.
          const escrito = await tx.usuario.updateMany({
            where: { id: c.id, estado: { in: [...ESTADOS_CON_ACCESO] } },
            data: {
              intentos_fallidos: r.intentos,
              bloqueado_hasta: r.bloqueadoHasta,
              estado: r.bloqueadoHasta !== null ? 'bloqueado' : 'activo',
            },
          });
          if (escrito.count > 0 && r.bloqueadoHasta !== null) alguna = true;
        }
        return alguna;
      });
      if (bloqueadas || hayBloqueada) throw bloqueado();
      throw credencialesInvalidas();
    }

    // RN-ORG-03 (#143, A3): la empresa suspendida no ingresa. Si la clave también coincide en una
    // cuenta de empresa activa, entra a esa sin revelar la suspendida (pregunta #146).
    const conAcceso = coinciden.filter((c) => !deEmpresaSuspendida(c));
    if (conAcceso.length === 0) throw empresaSuspendida();

    if (conAcceso.length > 1) {
      // Decisiones #4 y #116: la clave ya se validó; la persona elige la empresa.
      return { cuerpo: { requiere_empresa: true, empresas: opcionesDeEmpresa(conAcceso) } };
    }

    return this.continuarIngreso(conAcceso[0] as Cuenta, contexto, ahora);
  }

  /**
   * Una cuenta ya identificada (por su clave o por el SSO) sigue igual: 2FA según sus roles
   * (RN-SEG-04), salvo dispositivo recordado (RN-SEG-07); si no lo necesita, recibe la sesión.
   */
  private async continuarIngreso(
    cuenta: Cuenta,
    contexto: ContextoSolicitud,
    ahora: Date,
    detalleAuditoria?: Record<string, string>,
  ): Promise<ResultadoConCookies<LoginRespuesta>> {
    const roles = rolesAsignados(cuenta);
    const canal = canal2faRequerido(roles.map((r) => r.clave));

    // RN-SEG-07: un dispositivo recordado evita el 2FA.
    const recordado =
      canal !== null && contexto.dispositivo !== null
        ? await this.dispositivoVigente(cuenta.id, contexto.dispositivo, ahora)
        : false;

    if (canal === null || recordado) {
      return this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
        await this.marcarIngresoCorrecto(tx, cuenta.id);
        return this.emitirSesion(tx, cuenta, contexto, ahora, detalleAuditoria);
      });
    }

    return { cuerpo: await this.crearDesafio(cuenta, canal, ahora) };
  }

  // ── Ingreso con SSO después de RN-SEG-10 (#139; decisión #99) ───────────────

  /**
   * Continúa el ingreso con Microsoft o Google de las cuentas que ya pasaron RN-SEG-10. Igual que
   * el login: solo cuentas activas (o con el bloqueo vencido) de empresas activas (RN-SEG-03,
   * RN-ORG-03); con varias, el selector de empresa (decisiones #4 y #116); y el 2FA según los
   * roles, con dispositivo recordado (RN-SEG-04, RN-SEG-07, decisión #99). Devuelve null si no
   * queda ninguna cuenta que pueda ingresar.
   */
  async ingresarConSso(
    ingreso: { proveedor: string; usuarios: readonly string[]; empresa_id: string | null },
    contexto: ContextoSolicitud,
  ): Promise<ResultadoConCookies<LoginRespuesta> | null> {
    const ahora = new Date();
    if (ingreso.usuarios.length === 0) return null;
    const cuentas = await this.bd.conContexto(CONTEXTO_SISTEMA, (tx) =>
      tx.usuario.findMany({
        where: {
          id: { in: [...ingreso.usuarios] },
          eliminado_en: null,
          estado: { in: ['activo', 'bloqueado'] },
          empresa: { estado: 'activa', eliminado_en: null },
          ...(ingreso.empresa_id !== null ? { empresa_id: ingreso.empresa_id } : {}),
        },
        include: INCLUIR_CUENTA,
        orderBy: { creado_en: 'asc' },
      }),
    );
    if (cuentas.length === 0) return null;
    const libres = cuentas.filter((c) => !estaBloqueada(c.bloqueado_hasta, ahora));
    if (libres.length === 0) throw bloqueado();
    if (libres.length > 1) {
      return { cuerpo: { requiere_empresa: true, empresas: opcionesDeEmpresa(libres) } };
    }
    return this.continuarIngreso(libres[0] as Cuenta, contexto, ahora, {
      metodo: 'sso',
      proveedor: ingreso.proveedor,
    });
  }

  /**
   * HU-T14 (#77, RN-ACT-08): la cuenta que acaba de crear su PIN en la activación por DNI entra
   * directo, como después del login: su rol decide el 2FA (RN-SEG-04) y el ingreso queda auditado.
   */
  async ingresarTrasActivacion(
    usuarioId: string,
    contexto: ContextoSolicitud,
  ): Promise<ResultadoConCookies<LoginRespuesta>> {
    const cuenta = await this.bd.conContexto(CONTEXTO_SISTEMA, (tx) => buscarCuenta(tx, usuarioId));
    if (cuenta === null || cuenta.estado !== 'activo') throw credencialesInvalidas();
    return this.continuarIngreso(cuenta, contexto, new Date(), { metodo: 'activacion' });
  }

  /**
   * Ingreso correcto: reinicia los intentos y vuelve a activo (08 · Usuario: bloqueado → activo).
   * Solo si la cuenta sigue activa o bloqueada (#143, B2): si otra solicitud la desactivó mientras
   * se verificaba la clave o el código, no la reactiva y el ingreso falla con el 401 genérico.
   */
  private async marcarIngresoCorrecto(tx: TransaccionPrisma, usuarioId: string): Promise<void> {
    const escrito = await tx.usuario.updateMany({
      where: { id: usuarioId, eliminado_en: null, estado: { in: [...ESTADOS_CON_ACCESO] } },
      data: { intentos_fallidos: 0, bloqueado_hasta: null, estado: 'activo' },
    });
    if (escrito.count === 0) throw credencialesInvalidas();
  }

  private async dispositivoVigente(
    usuarioId: string,
    token: string,
    ahora: Date,
  ): Promise<boolean> {
    return this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const d = await tx.dispositivoConfiable.findFirst({
        where: { usuario_id: usuarioId, huella: sha256(token), expira_en: { gt: ahora } },
      });
      if (d === null) return false;
      await tx.dispositivoConfiable.update({ where: { id: d.id }, data: { ultimo_uso: ahora } });
      return true;
    });
  }

  // ── 2FA (RN-SEG-04 a RN-SEG-07) ────────────────────────────────────────────

  private async crearDesafio(
    cuenta: Cuenta,
    canal: Canal2fa,
    ahora: Date,
  ): Promise<LoginRespuesta> {
    if (canal === 'app') return this.crearDesafioApp(cuenta, ahora);
    if (cuenta.email === null) {
      // Un rol con 2FA por correo exige correo (RN-USR-03); sin él no hay cómo enviar el código.
      this.logger.warn(`Cuenta con 2FA por correo y sin correo (usuario=${cuenta.id}).`);
      throw credencialesInvalidas();
    }
    const desafio = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      // RN-SEG-05: solo vale el último código; los desafíos abiertos anteriores se cierran.
      await tx.codigoVerificacion.updateMany({
        where: { usuario_id: cuenta.id, usado_en: null },
        data: { usado_en: ahora },
      });
      return tx.codigoVerificacion.create({
        data: { usuario_id: cuenta.id, canal: 'correo', codigo_hash: '', expira_en: ahora },
      });
    });
    const parametros = await this.enviarCodigo(desafio.id, cuenta, ahora);
    return {
      requiere_2fa: true,
      canal: 'correo',
      desafio_id: desafio.id,
      destino: enmascararCorreo(cuenta.email),
      digitos: parametros.digitos,
      vigencia_min: parametros.vigencia_min,
    };
  }

  /** Superadmin: app autenticadora; en su primer ingreso, registro con QR (decisión #7). */
  private async crearDesafioApp(cuenta: Cuenta, ahora: Date): Promise<LoginRespuesta> {
    const registrado = cuenta.totp_secreto !== null;
    const secreto = registrado ? null : secretoTotp();
    const desafio = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      await tx.codigoVerificacion.updateMany({
        where: { usuario_id: cuenta.id, usado_en: null },
        data: { usado_en: ahora },
      });
      return tx.codigoVerificacion.create({
        data: {
          usuario_id: cuenta.id,
          canal: 'app',
          // En el registro, el secreto pendiente va cifrado aquí hasta que la persona lo confirme.
          codigo_hash:
            secreto === null ? '' : PREFIJO_REGISTRO + cifrar(this.secretos.totp, secreto),
          expira_en: new Date(ahora.getTime() + LIMITES_ACCESO.bloqueoMs),
        },
      });
    });
    const respuesta: LoginRespuesta = { requiere_2fa: true, canal: 'app', desafio_id: desafio.id };
    if (secreto !== null) {
      const cuentaTexto = encodeURIComponent(cuenta.email ?? cuenta.nro_documento);
      const otpauth = `otpauth://totp/NOVIT%20Learning:${cuentaTexto}?secret=${secreto}&issuer=NOVIT%20Learning&digits=6&period=30`;
      respuesta.registro_app = {
        secreto,
        otpauth_url: otpauth,
        qr_svg: await QRCode.toString(otpauth, { type: 'svg', margin: 1 }),
      };
    }
    return respuesta;
  }

  /**
   * Emite un código nuevo en el desafío (el anterior deja de valer) y lo envía por correo con el
   * servicio de notificaciones (T-24 #193): sale también de noche (RN-NOT-02, decisión #32).
   */
  private async enviarCodigo(
    desafioId: string,
    cuenta: { id: string; empresa_id: string | null },
    ahora: Date,
  ): Promise<ParametrosToken> {
    // RN-INT-07 (HU-S04 #75): dígitos y vigencia del token de seguridad. Un código ya emitido
    // conserva los suyos (CP-INT-13).
    const parametros = await this.parametrosToken();
    const codigo = codigoNumerico(parametros.digitos);
    await this.bd.conContexto(CONTEXTO_SISTEMA, (tx) =>
      tx.codigoVerificacion.update({
        where: { id: desafioId },
        data: {
          codigo_hash: hashCodigo(this.secretos.codigos, desafioId, codigo),
          expira_en: new Date(ahora.getTime() + parametros.vigencia_min * 60_000),
        },
      }),
    );
    // En la etapa 0 el código sale solo por correo (decisión #3).
    await this.notificaciones.enviar({
      plantilla: 'codigo_2fa',
      usuario_id: cuenta.id,
      empresa_id: cuenta.empresa_id,
      origen: 'solicitud',
      variables: { codigo, minutos: String(parametros.vigencia_min) },
    });
    return parametros;
  }

  /** Parámetros del token (integracion token_2fa); sin la fila, los de RN-SEG-05 (5 min, 6). */
  private async parametrosToken(): Promise<ParametrosToken> {
    const f = await this.bd.conContexto(CONTEXTO_SISTEMA, (tx) =>
      tx.integracion.findFirst({
        where: { tipo: 'token_2fa', aseguradora_id: null },
        select: { config: true },
      }),
    );
    return parametrosTokenDe(f?.config ?? {});
  }

  private async desafioAbierto(desafioId: string) {
    const d = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const desafio = await tx.codigoVerificacion.findFirst({
        where: { id: desafioId, usado_en: null },
      });
      if (desafio === null) return null;
      const cuenta = await buscarCuenta(tx, desafio.usuario_id);
      return cuenta === null ? null : { desafio, cuenta };
    });
    if (d === null || !['activo', 'bloqueado'].includes(d.cuenta.estado)) throw noAutenticado();
    return d;
  }

  /** POST /auth/2fa/verificar (RN-SEG-05 a RN-SEG-07). */
  async verificar2fa(
    dto: Verificar2faDto,
    contexto: ContextoSolicitud,
  ): Promise<ResultadoConCookies<Verificar2faRespuesta>> {
    const ahora = new Date();
    const { desafio, cuenta } = await this.desafioAbierto(dto.desafio_id);
    if (estaBloqueada(cuenta.bloqueado_hasta, ahora)) throw bloqueado();

    let codigosNuevos: string[] | undefined;
    let secretoConfirmado: string | null = null;
    let recuperacionUsada: string[] | null = null;
    let correcto: boolean;

    if (desafio.canal === 'app') {
      if (desafio.expira_en <= ahora) throw noAutenticado();
      const codigo = dto.codigo.toUpperCase();
      if (desafio.codigo_hash.startsWith(PREFIJO_REGISTRO)) {
        const pendiente = descifrar(
          this.secretos.totp,
          desafio.codigo_hash.slice(PREFIJO_REGISTRO.length),
        );
        correcto = /^\d{6}$/.test(codigo) && verificarTotp(pendiente, codigo, ahora);
        if (correcto) secretoConfirmado = pendiente;
      } else if (/^\d{6}$/.test(codigo)) {
        const secreto = cuenta.totp_secreto
          ? descifrar(this.secretos.totp, cuenta.totp_secreto)
          : null;
        correcto = secreto !== null && verificarTotp(secreto, codigo, ahora);
      } else {
        recuperacionUsada = await this.consumirCodigoRecuperacion(cuenta, codigo);
        correcto = recuperacionUsada !== null;
      }
    } else {
      if (desafio.expira_en <= ahora) {
        // RN-SEG-05: el código venció; se envía uno nuevo y el anterior deja de valer (CP-SEG-06).
        if (cuenta.email !== null) await this.enviarCodigo(desafio.id, cuenta, ahora);
        throw noAutenticado(MENSAJES_ACCESO.codigoVencido);
      }
      correcto =
        /^\d{6,8}$/.test(dto.codigo) &&
        igualesEnTiempoConstante(
          desafio.codigo_hash,
          hashCodigo(this.secretos.codigos, desafio.id, dto.codigo),
        );
    }

    if (!correcto) {
      // RN-SEG-06: 3 códigos incorrectos bloquean el ingreso 15 minutos (CP-SEG-07).
      const intentos = desafio.intentos + 1;
      const restantes = LIMITES_ACCESO.intentosCodigo - intentos;
      await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
        await tx.codigoVerificacion.update({
          where: { id: desafio.id },
          data: { intentos, ...(restantes <= 0 ? { usado_en: ahora } : {}) },
        });
        if (restantes <= 0) {
          // 08 · Usuario (#143, B2): activo → bloqueado, nunca desde otro estado.
          await tx.usuario.updateMany({
            where: { id: cuenta.id, estado: { in: [...ESTADOS_CON_ACCESO] } },
            data: {
              estado: 'bloqueado',
              bloqueado_hasta: new Date(ahora.getTime() + LIMITES_ACCESO.bloqueoMs),
            },
          });
        }
      });
      if (restantes <= 0) throw bloqueado();
      throw noAutenticado(mensajeCodigoIncorrecto(restantes));
    }

    if (secretoConfirmado !== null) codigosNuevos = codigosRecuperacion();
    const hashesNuevos = codigosNuevos ? await Promise.all(codigosNuevos.map(hashArgon2)) : null;

    const dispositivo = dto.recordar_dispositivo === true ? tokenAleatorio() : undefined;
    const resultado = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      // Se marca usado solo si nadie lo usó antes (dos envíos a la vez).
      const marcado = await tx.codigoVerificacion.updateMany({
        where: { id: desafio.id, usado_en: null },
        data: { usado_en: ahora },
      });
      if (marcado.count === 0) throw noAutenticado();
      if (secretoConfirmado !== null && hashesNuevos !== null) {
        await tx.usuario.update({
          where: { id: cuenta.id },
          data: {
            totp_secreto: cifrar(this.secretos.totp, secretoConfirmado),
            codigos_recuperacion: hashesNuevos,
          },
        });
      }
      if (recuperacionUsada !== null) {
        await tx.usuario.update({
          where: { id: cuenta.id },
          data: { codigos_recuperacion: recuperacionUsada },
        });
      }
      if (dispositivo !== undefined) {
        await tx.dispositivoConfiable.create({
          data: {
            usuario_id: cuenta.id,
            huella: sha256(dispositivo),
            expira_en: new Date(ahora.getTime() + LIMITES_ACCESO.dispositivoMs),
            ultimo_uso: ahora,
          },
        });
      }
      await this.marcarIngresoCorrecto(tx, cuenta.id);
      // RN-SEG-11 (HU-S04 #75): el 2FA correcto queda registrado para «Mostrar» una clave.
      await registrarDosPasos(tx, {
        usuario_id: cuenta.id,
        empresa_id: cuenta.empresa_id,
        canal: desafio.canal,
        ip: normalizarIp(contexto.ip),
      });
      return this.emitirSesion(tx, cuenta, contexto, ahora);
    });
    const cuerpo: Verificar2faRespuesta = resultado.cuerpo;
    if (codigosNuevos) cuerpo.codigos_recuperacion = codigosNuevos;
    return { ...resultado, cuerpo, ...(dispositivo !== undefined ? { dispositivo } : {}) };
  }

  /** Devuelve los hashes que quedan si el código de recuperación es válido; si no, null. */
  private async consumirCodigoRecuperacion(
    cuenta: Cuenta,
    codigo: string,
  ): Promise<string[] | null> {
    const hashes = Array.isArray(cuenta.codigos_recuperacion)
      ? (cuenta.codigos_recuperacion as unknown[]).filter((h): h is string => typeof h === 'string')
      : [];
    const normalizado = codigo.includes('-') ? codigo : `${codigo.slice(0, 4)}-${codigo.slice(4)}`;
    for (const [i, h] of hashes.entries()) {
      if (await verificarArgon2(h, normalizado)) return hashes.filter((_, j) => j !== i);
    }
    return null;
  }

  /** POST /auth/2fa/reenviar: máximo 1 cada 60 segundos (RN-SEG-06). */
  async reenviar2fa(desafioId: string): Promise<{ desafio_id: string; esperaSegundos?: number }> {
    const ahora = new Date();
    const { desafio, cuenta } = await this.desafioAbierto(desafioId);
    if (estaBloqueada(cuenta.bloqueado_hasta, ahora)) throw bloqueado();
    if (desafio.canal !== 'correo' || cuenta.email === null) throw noAutenticado();
    // El código vigente se emitió en expira_en − su vigencia (RN-INT-07).
    const { vigencia_min } = await this.parametrosToken();
    const emitido = desafio.expira_en.getTime() - vigencia_min * 60_000;
    const espera = emitido + LIMITES_ACCESO.reenvioCodigoMs - ahora.getTime();
    if (espera > 0) return { desafio_id: desafio.id, esperaSegundos: Math.ceil(espera / 1000) };
    await this.enviarCodigo(desafio.id, cuenta, ahora);
    return { desafio_id: desafio.id };
  }

  // ── Sesiones (RN-SEG-09) ───────────────────────────────────────────────────

  private async emitirSesion(
    tx: TransaccionPrisma,
    cuenta: Cuenta,
    contexto: ContextoSolicitud,
    ahora: Date,
    detalleAuditoria?: Record<string, string>,
  ): Promise<ResultadoConCookies<TokensRespuesta>> {
    // Un inicio de sesión abre una familia nueva: su id es el de la primera sesión (#143).
    const familia = randomUUID();
    const { refresh } = await this.crearSesion(tx, cuenta.id, familia, contexto, ahora, familia);
    await tx.usuario.update({ where: { id: cuenta.id }, data: { ultimo_acceso: ahora } });
    // RN-SEG-12 y CP-SEG-01: el inicio de sesión queda auditado con la sesión (#53).
    await registrarAuditoria(tx, {
      empresa_id: cuenta.empresa_id,
      usuario_id: cuenta.id,
      accion: 'login',
      entidad: 'usuario',
      entidad_id: cuenta.id,
      ...(detalleAuditoria !== undefined ? { despues: detalleAuditoria } : {}),
      ip: normalizarIp(contexto.ip),
    });
    return { cuerpo: this.tokensDe(cuenta, familia, ahora), refresh };
  }

  /** Fila de sesion_acceso con un refresh nuevo de la familia (RN-SEG-09). */
  private async crearSesion(
    tx: TransaccionPrisma,
    usuarioId: string,
    familia: string,
    contexto: ContextoSolicitud,
    ahora: Date,
    id?: string,
  ): Promise<{ refresh: string }> {
    const refresh = tokenAleatorio();
    await tx.sesionAcceso.create({
      data: {
        ...(id !== undefined ? { id } : {}),
        usuario_id: usuarioId,
        familia_id: familia,
        refresh_hash: sha256(refresh),
        ip: normalizarIp(contexto.ip),
        user_agent: contexto.userAgent?.slice(0, 300) ?? null,
        expira_en: new Date(ahora.getTime() + LIMITES_ACCESO.refreshMs),
      },
    });
    return { refresh };
  }

  /** El token de acceso lleva la familia de la sesión en «sid» (#143, B1). */
  private tokensDe(cuenta: Cuenta, familia: string, ahora: Date): TokensRespuesta {
    const roles = rolesAsignados(cuenta);
    const iat = Math.floor(ahora.getTime() / 1000);
    const reclamos: ReclamosAcceso = {
      sub: cuenta.id,
      sid: familia,
      empresa_id: cuenta.empresa_id,
      aseguradora_id: cuenta.aseguradora_id,
      roles,
      debe_cambiar_password: cuenta.debe_cambiar_password,
      iat,
      exp: iat + LIMITES_ACCESO.accesoMs / 1000,
    };
    return {
      access_token: firmarJwt(this.secretos.jwt, reclamos),
      token_type: 'Bearer',
      expira_en: LIMITES_ACCESO.accesoMs / 1000,
      debe_cambiar_password: cuenta.debe_cambiar_password,
      portal: portalDeRoles(roles.map((r) => r.clave)),
    };
  }

  /**
   * POST /auth/refresh: rota el refresh (RN-SEG-09) dentro de su familia. Un refresh ya rotado o
   * revocado responde 401 (CP-SEG-12) y, como alguien pudo copiarlo, revoca todas las sesiones de la
   * cuenta. Margen de gracia (#143, B3): si se rotó hace menos de LIMITES_ACCESO.graciaRefreshMs y
   * su familia sigue vigente, es otra pestaña del mismo navegador que perdió la carrera; responde
   * 401 sin revocar nada, y la web vuelve a pedirlo con la cookie nueva (apps/web/lib/sesion.ts).
   */
  async refresh(
    token: string | null,
    contexto: ContextoSolicitud,
  ): Promise<ResultadoConCookies<TokensRespuesta>> {
    if (token === null || token === '') throw noAutenticado();
    const ahora = new Date();
    return this.bd
      .conContexto(CONTEXTO_SISTEMA, async (tx) => {
        const encontrada = await tx.sesionAcceso.findUnique({
          where: { refresh_hash: sha256(token) },
        });
        if (encontrada === null) throw noAutenticado();
        // Dos refresh de la misma familia a la vez: el segundo espera al primero (#143, B3).
        await tx.$queryRaw`SELECT id FROM sesion_acceso WHERE familia_id = ${encontrada.familia_id}::uuid FOR UPDATE`;
        const sesion = await tx.sesionAcceso.findUniqueOrThrow({ where: { id: encontrada.id } });
        if (sesion.revocada_en !== null) {
          const carrera =
            ahora.getTime() - sesion.revocada_en.getTime() <= LIMITES_ACCESO.graciaRefreshMs &&
            (await this.familiaVigente(tx, sesion.familia_id, ahora));
          if (carrera) return null;
          await tx.sesionAcceso.updateMany({
            where: { usuario_id: sesion.usuario_id, revocada_en: null },
            data: { revocada_en: ahora },
          });
          this.logger.warn(
            `Refresh reutilizado: se revocan las sesiones (usuario=${sesion.usuario_id}).`,
          );
          return null;
        }
        const cuenta = await buscarCuenta(tx, sesion.usuario_id);
        const vigente =
          sesion.expira_en > ahora &&
          cuenta !== null &&
          cuenta.estado === 'activo' &&
          (cuenta.empresa === null || cuenta.empresa.estado === 'activa');
        await tx.sesionAcceso.update({ where: { id: sesion.id }, data: { revocada_en: ahora } });
        if (!vigente) return null;
        const { refresh } = await this.crearSesion(
          tx,
          cuenta.id,
          sesion.familia_id,
          contexto,
          ahora,
        );
        return { cuerpo: this.tokensDe(cuenta, sesion.familia_id, ahora), refresh };
      })
      .then((r) => {
        // El 401 se lanza fuera de la transacción para que la revocación quede guardada.
        if (r === null) throw noAutenticado();
        return r;
      });
  }

  /** La familia tiene al menos un refresh sin revocar ni vencer (#143). */
  private async familiaVigente(
    tx: TransaccionPrisma,
    familia: string,
    ahora: Date,
  ): Promise<boolean> {
    const viva = await tx.sesionAcceso.findFirst({
      where: { familia_id: familia, revocada_en: null, expira_en: { gt: ahora } },
      select: { id: true },
    });
    return viva !== null;
  }

  /**
   * Sesión de un token de acceso ya verificado (RN-SEG-09; #143, B1). Se consulta en cada solicitud:
   * la cuenta sigue activa (o con un bloqueo temporal, que no cierra las sesiones abiertas), su
   * empresa sigue activa (RN-ORG-03) y la familia de la sesión no se cerró. Los roles, la empresa y
   * el cambio de contraseña pendiente salen de la base, así quitar un rol vale desde la siguiente
   * solicitud. Null si el token ya no vale.
   */
  async sesionVigente(reclamos: ReclamosAcceso, ahora = new Date()): Promise<SesionUsuario | null> {
    return this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const cuenta = await buscarCuenta(tx, reclamos.sub);
      if (cuenta === null || !(ESTADOS_CON_ACCESO as readonly string[]).includes(cuenta.estado)) {
        return null;
      }
      if (cuenta.empresa !== null && cuenta.empresa.estado !== 'activa') return null;
      const familia = await tx.sesionAcceso.findFirst({
        where: {
          familia_id: reclamos.sid,
          usuario_id: cuenta.id,
          revocada_en: null,
          expira_en: { gt: ahora },
        },
        select: { id: true },
      });
      if (familia === null) return null;
      return {
        usuario_id: cuenta.id,
        empresa_id: cuenta.empresa_id,
        aseguradora_id: cuenta.aseguradora_id,
        roles: rolesAsignados(cuenta),
        sesion_id: reclamos.sid,
        debe_cambiar_password: cuenta.debe_cambiar_password,
      };
    });
  }

  /** POST /auth/logout: revoca la sesión actual o todas (RN-SEG-09). */
  async logout(sesion: SesionUsuario, todas: boolean): Promise<void> {
    const ahora = new Date();
    await this.bd.conContexto(CONTEXTO_SISTEMA, (tx) =>
      tx.sesionAcceso.updateMany({
        where: {
          usuario_id: sesion.usuario_id,
          revocada_en: null,
          // La sesión actual es la familia del token (#143, B1): se cierra con todas sus rotaciones.
          ...(todas
            ? {}
            : { familia_id: sesion.sesion_id ?? '00000000-0000-0000-0000-000000000000' }),
        },
        data: { revocada_en: ahora },
      }),
    );
  }

  // ── Recuperación de contraseña (RN-SEG-13, RN-SEG-14) ──────────────────────

  /**
   * POST /auth/recuperar: hace el trabajo y espera hasta completar DURACION_RECUPERACION_MS, así la
   * respuesta tarda lo mismo exista o no la cuenta. Un error se registra y no cambia la respuesta.
   * El correo se encola (#143, B6): la respuesta ya no depende de lo que tarde el proveedor.
   * En la etapa 0 el enlace sale solo por correo (decisión #3).
   */
  async recuperar(correo: string, marca?: string): Promise<void> {
    const inicio = Date.now();
    try {
      await this.enviarRecuperacion(correo.trim().toLowerCase(), marca);
    } catch (error) {
      this.logger.error(
        'No se pudo enviar el enlace de recuperación.',
        error instanceof Error ? error.stack : String(error),
      );
    }
    const resta = DURACION_RECUPERACION_MS - (Date.now() - inicio);
    if (resta > 0) await new Promise((r) => setTimeout(r, resta));
  }

  /**
   * Emite un enlace por cuenta con contraseña de ese correo, hasta 3 por hora cada una, y encola el
   * correo con los enlaces (servicio de notificaciones) ya confirmada la transacción. Si encolar falla, se
   * deshace lo emitido (#149): los enlaces anteriores vuelven a valer y el pedido no cuenta para el
   * límite por hora.
   */
  async enviarRecuperacion(correo: string, marca?: string): Promise<void> {
    const ahora = new Date();
    const haceUnaHora = new Date(ahora.getTime() - 60 * 60_000);
    const emitidos: string[] = [];
    const anulados: string[] = [];
    const enlaces = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const cuentas = await tx.usuario.findMany({
        where: {
          email: correo,
          pin_hash: null,
          password_hash: { not: null },
          eliminado_en: null,
          estado: { in: [...ESTADOS_CON_ACCESO] },
          OR: [{ empresa_id: null }, { empresa: { estado: 'activa', eliminado_en: null } }],
          ...cuentasDeMarca(marca),
        },
        include: { ...INCLUIR_CUENTA, ...INCLUIR_MARCA },
        orderBy: { creado_en: 'asc' },
      });
      const lista: EnlaceRecuperacion[] = [];
      for (const c of cuentas) {
        // Bloquea la fila de la cuenta: dos pedidos a la vez no pasan juntos el límite por hora.
        await tx.$queryRaw`SELECT id FROM usuario WHERE id = ${c.id}::uuid FOR UPDATE`;
        const recientes = await tx.tokenAcceso.count({
          where: { usuario_id: c.id, tipo: 'recuperacion', creado_en: { gt: haceUnaHora } },
        });
        if (recientes >= LIMITES_ACCESO.recuperacionesPorHora) continue;
        // RN-SEG-13: solo vale el último enlace; los anteriores pendientes se anulan.
        const pendientes = await tx.tokenAcceso.findMany({
          where: { usuario_id: c.id, tipo: 'recuperacion', usado_en: null, anulado_en: null },
          select: { id: true },
        });
        if (pendientes.length > 0) {
          await tx.tokenAcceso.updateMany({
            where: { id: { in: pendientes.map((t) => t.id) } },
            data: { anulado_en: ahora },
          });
        }
        const token = tokenAleatorio();
        const emitido = await tx.tokenAcceso.create({
          data: {
            usuario_id: c.id,
            empresa_id: c.empresa_id,
            tipo: 'recuperacion',
            token_hash: sha256(token),
            creado_en: ahora,
            expira_en: new Date(ahora.getTime() + LIMITES_ACCESO.recuperacionMs),
          },
          select: { id: true },
        });
        emitidos.push(emitido.id);
        anulados.push(...pendientes.map((t) => t.id));
        lista.push({
          usuarioId: c.id,
          empresaId: c.empresa_id,
          empresa: c.empresa
            ? c.empresa.nombre_portal?.trim() || c.empresa.razon_social
            : 'Administración de la plataforma',
          token,
          marca: c.empresa?.aseguradora.clave ?? c.aseguradora?.clave ?? marca,
        });
      }
      return lista;
    });
    if (enlaces.length === 0) return;
    await encolarTrasConfirmar(
      () => this.correoRecuperacion(enlaces),
      () =>
        this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
          await tx.tokenAcceso.deleteMany({ where: { id: { in: emitidos }, usado_en: null } });
          if (anulados.length > 0) {
            await tx.tokenAcceso.updateMany({
              where: { id: { in: anulados }, usado_en: null },
              data: { anulado_en: null },
            });
          }
        }),
      this.logger,
      'el correo de recuperación',
    );
  }

  /**
   * El correo con un enlace por empresa (decisión #116), con el servicio de notificaciones (T-24
   * #193): sale también de noche (RN-NOT-02). Va a nombre de la primera cuenta; todas comparten el
   * correo.
   */
  private async correoRecuperacion(enlaces: EnlaceRecuperacion[]): Promise<void> {
    const [primera] = enlaces;
    if (primera === undefined) return;
    const base = this.config.WEB_ORIGEN.replace(/\/$/, '');
    const lineas = enlaces.map(
      (e) =>
        `${enlaces.length > 1 ? `${e.empresa}: ` : ''}${base}/restablecer?token=${e.token}${marcaDelEnlace(e.marca)}`,
    );
    await this.notificaciones.enviar({
      plantilla: 'recuperacion_password',
      usuario_id: primera.usuarioId,
      empresa_id: primera.empresaId,
      origen: 'solicitud',
      variables: {
        indicacion: textoDeMarca(
          enlaces.length > 1
            ? 'Tienes cuentas en más de una empresa. Usa el enlace de la empresa que quieras:'
            : 'Usa este enlace para crear una contraseña nueva:',
          marcaPorClave(primera.marca),
        ),
        enlace: lineas.join('\n'),
      },
    });
  }

  /** POST /auth/restablecer (RN-SEG-02, RN-SEG-07, RN-SEG-13, RN-SEG-14). */
  async restablecer(dto: RestablecerDto): Promise<void> {
    const ahora = new Date();
    const vencido = new ErrorApi(
      'ENLACE_VENCIDO',
      MENSAJES_ACCESO.enlaceRecuperacionVencido,
      HttpStatus.GONE,
    );
    const registro = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const t = await tx.tokenAcceso.findUnique({ where: { token_hash: sha256(dto.token) } });
      if (t === null || t.tipo !== 'recuperacion') return null;
      const cuenta = await buscarCuenta(tx, t.usuario_id);
      return cuenta === null ? null : { t, cuenta };
    });
    if (
      registro === null ||
      registro.t.usado_en !== null ||
      registro.t.anulado_en !== null ||
      registro.t.expira_en <= ahora
    ) {
      throw vencido;
    }
    const { t, cuenta } = registro;
    const valida = validarPassword(dto.password, cuenta.nro_documento);
    if (!valida.ok) throw errorPassword('password', valida.error.mensaje);
    const hash = await hashArgon2(dto.password);

    const usado = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const marcado = await tx.tokenAcceso.updateMany({
        where: { id: t.id, usado_en: null, anulado_en: null },
        data: { usado_en: ahora },
      });
      if (marcado.count === 0) return false;
      await tx.tokenAcceso.updateMany({
        where: { usuario_id: cuenta.id, tipo: 'recuperacion', usado_en: null, anulado_en: null },
        data: { anulado_en: ahora },
      });
      await tx.usuario.update({
        where: { id: cuenta.id },
        data: { password_hash: hash, debe_cambiar_password: false, intentos_fallidos: 0 },
      });
      await this.revocarAccesos(tx, cuenta.id, ahora, null);
      return true;
    });
    if (!usado) throw vencido;
  }

  // ── POST /auth/activar: aceptar la invitación (#306) ───────────────────────

  /**
   * POST /auth/activar (RN-USR-05, RN-SEG-02, RN-SEG-13; #306): la cuenta invitada define su
   * contraseña con el enlace de invitación, que se usa una sola vez. 08 · Usuario: invitado → activo;
   * los demás enlaces pendientes de la persona se anulan (RN-SEG-13). Queda auditado y la persona
   * entra como después del login, con el 2FA de su rol (RN-SEG-04), igual que en HU-T14.
   *
   * P-152 (#310), aprobada por NOVIT: token inexistente, de otro
   * tipo o de una cuenta que ya no está invitada → 410 ENLACE_VENCIDO; empresa dada de baja → 410;
   * empresa suspendida → 403 de RN-ORG-03 sin consumir el enlace; no marca el correo verificado.
   */
  async activarInvitacion(
    dto: ActivarInvitacionDto,
    contexto: ContextoSolicitud,
  ): Promise<ResultadoConCookies<LoginRespuesta>> {
    const ahora = new Date();
    const vencido = (): ErrorApi =>
      new ErrorApi('ENLACE_VENCIDO', MENSAJES_ACCESO.enlaceInvitacionVencido, HttpStatus.GONE);
    // El token es de 256 bits en base64url (43 caracteres); otro formato no puede existir.
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(dto.token)) throw vencido();

    const registro = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const t = await tx.tokenAcceso.findUnique({ where: { token_hash: sha256(dto.token) } });
      if (t === null || t.tipo !== 'invitacion') return null;
      const cuenta = await buscarCuenta(tx, t.usuario_id);
      if (cuenta === null) return null;
      const empresa =
        cuenta.empresa_id === null
          ? null
          : await tx.empresa.findUnique({
              where: { id: cuenta.empresa_id },
              select: { estado: true, eliminado_en: true },
            });
      return { t, cuenta, empresa };
    });
    if (
      registro === null ||
      registro.t.usado_en !== null ||
      registro.t.anulado_en !== null ||
      registro.t.expira_en <= ahora ||
      !aceptaInvitacion(registro.cuenta) ||
      (registro.empresa !== null &&
        (registro.empresa.estado === 'baja' || registro.empresa.eliminado_en !== null))
    ) {
      throw vencido();
    }
    const { t, cuenta } = registro;
    // RN-ORG-03 (P-152): la empresa suspendida no activa; el enlace sigue sirviendo si la reactivan.
    if (registro.empresa?.estado === 'suspendida') throw empresaSuspendida();

    const valida = validarPassword(dto.password, cuenta.nro_documento);
    if (!valida.ok) throw errorPassword('password', valida.error.mensaje);
    const hash = await hashArgon2(dto.password);

    await this.bd
      .conContexto(CONTEXTO_SISTEMA, async (tx) => {
        // Bloquea la fila: la invitación y la activación por QR no pasan juntas (decisión #37).
        await tx.$queryRaw`SELECT id FROM usuario WHERE id = ${cuenta.id}::uuid FOR UPDATE`;
        const marcado = await tx.tokenAcceso.updateMany({
          where: {
            id: t.id,
            tipo: 'invitacion',
            usado_en: null,
            anulado_en: null,
            expira_en: { gt: ahora },
          },
          data: { usado_en: ahora },
        });
        // 08 · Usuario: invitado → activo y, con P-160 (#330), pre_matriculado → activo de la cuenta
        // sin contraseña a la que se nombró admin; la que ya estaba activa sigue activa. Otra
        // transición deshace la transacción. La cuenta con PIN pasa a entrar con su contraseña: el
        // PIN deja de servir (el login usa la contraseña si la hay).
        const activada = await tx.usuario.updateMany({
          where: {
            id: cuenta.id,
            eliminado_en: null,
            OR: [
              { estado: 'invitado' },
              { estado: { in: [...ESTADOS_SIN_CONTRASENA] }, password_hash: null },
            ],
          },
          data: {
            estado: 'activo',
            password_hash: hash,
            pin_hash: null,
            debe_cambiar_password: false,
            intentos_fallidos: 0,
            bloqueado_hasta: null,
          },
        });
        if (marcado.count === 0 || activada.count === 0) throw vencido();
        // RN-SEG-13: los demás enlaces pendientes de la persona dejan de valer.
        await tx.tokenAcceso.updateMany({
          where: {
            usuario_id: cuenta.id,
            tipo: { in: ['invitacion', 'solicitud_aprobada'] },
            usado_en: null,
            anulado_en: null,
          },
          data: { anulado_en: ahora },
        });
        await registrarAuditoria(tx, {
          empresa_id: cuenta.empresa_id,
          usuario_id: cuenta.id,
          accion: 'usuario.activar',
          entidad: 'usuario',
          entidad_id: cuenta.id,
          antes: { estado: cuenta.estado },
          despues: { estado: 'activo', metodo: 'invitacion' },
          ip: normalizarIp(contexto.ip),
        });
      })
      .catch((error: unknown) => {
        // P-160 (#330): la cuenta con PIN pasa a las de contraseña, cuyo correo es único en la
        // empresa (decisión #116). Si otra cuenta con contraseña tomó ese correo, no se activa.
        if (esViolacionUnica(error)) throw conflicto(MENSAJE_CORREO_DUPLICADO);
        throw error;
      });
    // RN-COM-09 (HU-T09 #87): activo, entra a las comunidades que le tocan.
    await this.membresia.trasCambio(cuenta.empresa_id);
    await this.kitAlAceptarInvitacion(cuenta.id);
    // T-135 (#562): la cuenta que ya estaba activa (nombrada admin, P-160) no recibe la bienvenida.
    if (cuenta.estado === 'invitado' || cuenta.estado === 'pre_matriculado') {
      await this.avisos.cuentaActivada(cuenta.id);
    }
    return this.ingresarTrasActivacion(cuenta.id, contexto);
  }

  /**
   * RN-ACT-16 (P-122 #221, P-145 #281; HU-A14 #78): si la empresa ya tiene enlace de activación y el
   * admin que acepta su invitación aún no recibió el Kit de arranque (la empresa no tenía admin
   * cuando se emitió la póliza), se le envía ahora. Solo por correo (RN-ACT-06). Una falla del envío
   * no impide la activación: queda en el registro y el Kit se puede reenviar desde la aseguradora.
   */
  private async kitAlAceptarInvitacion(usuarioId: string): Promise<void> {
    try {
      const datos = await this.bd.conSistema(async (tx) => {
        const u = await tx.usuario.findFirst({
          where: {
            id: usuarioId,
            estado: 'activo',
            eliminado_en: null,
            email: { not: null },
            empresa_id: { not: null },
            roles: { some: { rol: { clave: 'admin_empresa' } } },
          },
          select: {
            id: true,
            nombres: true,
            empresa: {
              select: {
                id: true,
                razon_social: true,
                aseguradora: { select: { clave: true } },
                enlace_activacion: { select: { codigo: true, url: true, activo: true } },
              },
            },
          },
        });
        const enlace = u?.empresa?.enlace_activacion;
        if (!u?.empresa || !enlace?.activo) return null;
        const yaRecibio = await tx.envioMensaje.count({
          where: { usuario_id: u.id, plantilla: { clave: 'kit_arranque' } },
        });
        return yaRecibio > 0 ? null : { usuario: u, empresa: u.empresa, enlace };
      });
      if (datos === null) return;
      const { codigo, url } = datos.enlace;
      if (
        !(await this.almacen.existe(claveQr(codigo))) ||
        !(await this.almacen.existe(claveAfiche(codigo)))
      ) {
        await guardarQrYAfiche(this.almacen, {
          codigo,
          url,
          razonSocial: datos.empresa.razon_social,
          marca: datos.empresa.aseguradora.clave,
        });
      }
      await this.notificaciones.enviar({
        plantilla: 'kit_arranque',
        usuario_id: datos.usuario.id,
        empresa_id: datos.empresa.id,
        origen: 'aviso',
        clave_idempotencia: `kit-invitacion:${datos.usuario.id}`,
        variables: {
          nombre: datos.usuario.nombres,
          empresa: datos.empresa.razon_social,
          enlace: url,
        },
        adjuntos: [
          {
            nombre: 'Afiche de activación.pdf',
            clave_archivo: claveAfiche(codigo),
            tipo_contenido: 'application/pdf',
          },
          {
            nombre: `QR ${codigo}.png`,
            clave_archivo: claveQr(codigo),
            tipo_contenido: 'image/png',
          },
        ],
      });
    } catch (e) {
      this.logger.error(
        `No se pudo enviar el Kit de arranque al aceptar la invitación (usuario=${usuarioId}): ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /**
   * RN-SEG-07: cambiar la contraseña revoca los dispositivos recordados. También revoca las
   * sesiones abiertas, salvo la actual (pregunta #130, punto 5).
   */
  async revocarAccesos(
    tx: TransaccionPrisma,
    usuarioId: string,
    ahora: Date,
    sesionActual: string | null,
  ): Promise<void> {
    await tx.dispositivoConfiable.updateMany({
      where: { usuario_id: usuarioId, expira_en: { gt: ahora } },
      data: { expira_en: ahora },
    });
    await tx.sesionAcceso.updateMany({
      where: {
        usuario_id: usuarioId,
        revocada_en: null,
        ...(sesionActual !== null ? { familia_id: { not: sesionActual } } : {}),
      },
      data: { revocada_en: ahora },
    });
  }

  // ── /me ────────────────────────────────────────────────────────────────────

  /** POST /me/password (RN-SEG-02, RN-SEG-07). */
  async cambiarPassword(sesion: SesionUsuario, dto: CambiarPasswordDto): Promise<void> {
    const ahora = new Date();
    const cuenta = await this.bd.conContexto(this.contextoPropio(sesion), (tx) =>
      buscarCuenta(tx, sesion.usuario_id),
    );
    if (cuenta === null || cuenta.password_hash === null) throw noAutenticado();
    if (!(await verificarArgon2(cuenta.password_hash, dto.password_actual))) {
      throw new ErrorApi('VALIDACION', 'Hay campos inválidos.', HttpStatus.UNPROCESSABLE_ENTITY, [
        {
          campo: 'password_actual',
          codigo: 'password_actual',
          mensaje: MENSAJES_ACCESO.passwordActualIncorrecta,
        },
      ]);
    }
    const valida = validarPassword(dto.password_nueva, cuenta.nro_documento);
    if (!valida.ok) throw errorPassword('password_nueva', valida.error.mensaje);
    const hash = await hashArgon2(dto.password_nueva);
    await this.bd.conContexto(this.contextoPropio(sesion), async (tx) => {
      await tx.usuario.update({
        where: { id: cuenta.id },
        data: { password_hash: hash, debe_cambiar_password: false },
      });
      await this.revocarAccesos(tx, cuenta.id, ahora, sesion.sesion_id ?? null);
    });
  }

  /** GET /me: perfil, roles, alcance y marca del portal. */
  async perfil(sesion: SesionUsuario, alcance: string): Promise<PerfilRespuesta> {
    const { cuenta, familia } = await this.bd.conContexto(
      this.contextoPropio(sesion),
      async (tx) => {
        const cuenta = await tx.usuario.findFirst({
          where: { id: sesion.usuario_id, eliminado_en: null },
          include: {
            ...INCLUIR_CUENTA,
            aseguradora: { select: SELECCION_ASEGURADORA },
            empresa: {
              select: {
                id: true,
                razon_social: true,
                tipo: true,
                nombre_portal: true,
                logo_url: true,
                aseguradora: { select: SELECCION_ASEGURADORA },
              },
            },
            sede: { select: { nombre: true } },
            area: { select: { nombre: true } },
            puesto: { select: { nombre: true } },
            // P-155 (#319): solo vale el último pedido sin confirmar, mientras su código siga vigente.
            cambios_correo: {
              where: { confirmado_en: null },
              orderBy: { creado_en: 'desc' },
              take: 1,
              select: { correo_nuevo: true, otp_expira_en: true, otp_intentos: true },
            },
          },
        });
        return { cuenta, familia: cuenta === null ? null : await familiaDe(tx, cuenta) };
      },
    );
    if (cuenta === null) throw noAutenticado();
    const ahora = new Date();
    const pedido = cuenta.cambios_correo[0];
    const pendiente =
      pedido !== undefined &&
      pedido.otp_expira_en > ahora &&
      pedido.otp_intentos < LIMITES_ACTIVACION.intentosCodigo
        ? pedido.correo_nuevo
        : null;
    const roles = cuenta.roles.map((r) => r.rol.clave as RolSistema);
    return {
      id: cuenta.id,
      nombres: cuenta.nombres,
      apellido_paterno: cuenta.apellido_paterno,
      apellido_materno: cuenta.apellido_materno,
      email: cuenta.email,
      tipo_documento: cuenta.tipo_documento,
      nro_documento: cuenta.nro_documento,
      roles,
      alcance,
      // Claves de la matriz que los roles de la sesión conceden: la web filtra el menú con ellas.
      permisos: Object.keys(MATRIZ_PERMISOS).filter(
        (clave) => esClavePermiso(clave) && alcanceParaPermiso(sesion.roles, clave) !== null,
      ),
      portal: portalDeRoles(roles),
      // El logo se entrega con una URL firmada nueva de 15 minutos, nunca la clave (P-117, #216).
      empresa:
        cuenta.empresa === null
          ? null
          : {
              id: cuenta.empresa.id,
              razon_social: cuenta.empresa.razon_social,
              tipo: cuenta.empresa.tipo,
              nombre_portal: cuenta.empresa.nombre_portal,
              logo_url: await urlLogoEmpresa(this.almacen, cuenta.empresa.logo_url, this.logger),
            },
      aseguradora: cuenta.empresa?.aseguradora ?? cuenta.aseguradora,
      familia,
      debe_cambiar_password: cuenta.debe_cambiar_password,
      celular: cuenta.celular,
      sede: cuenta.sede?.nombre ?? null,
      area: cuenta.area?.nombre ?? null,
      puesto: cuenta.puesto?.nombre ?? null,
      ingreso: cuenta.pin_hash !== null ? 'pin' : 'password',
      correo_pendiente: pendiente,
      foto_url: await urlFotoUsuario(this.almacen, cuenta.foto_url, this.logger),
    };
  }

  private contextoPropio(sesion: SesionUsuario): ContextoRls {
    return contextoPropio(sesion);
  }
}

/**
 * Contexto de la RLS para leer y escribir la propia cuenta: el de su empresa, el de su
 * aseguradora o, para el superadmin, «todo». La RLS deja ver la propia fila en cualquiera.
 */
export function contextoPropio(sesion: SesionUsuario): ContextoRls {
  const usuarioId = sesion.usuario_id;
  if (sesion.empresa_id !== null)
    return { nivel: 'empresa', empresaId: sesion.empresa_id, usuarioId };
  if (sesion.aseguradora_id !== null) {
    return { nivel: 'aseguradora', aseguradoraId: sesion.aseguradora_id, usuarioId };
  }
  return { nivel: 'todo', usuarioId };
}

const SELECCION_ASEGURADORA = {
  clave: true,
  tipo: true,
  razon_social: true,
  nombre_portal: true,
} as const;

/**
 * Familia del plan de salud (T-172 #625): el titular se ve a sí mismo y a sus familiares; un familiar,
 * solo a sí mismo. Sin titular ni familiares no hay familia: null, como en las empresas clientes.
 */
async function familiaDe(
  tx: TransaccionPrisma,
  cuenta: { id: string; empresa_id: string | null; titular_id: string | null },
): Promise<FamiliaPerfil | null> {
  if (cuenta.empresa_id === null) return null;
  const titular = cuenta.titular_id === null;
  const personas = await tx.usuario.findMany({
    where: {
      empresa_id: cuenta.empresa_id,
      eliminado_en: null,
      estado: { not: 'inactivo' },
      OR: [{ id: cuenta.id }, ...(titular ? [{ titular_id: cuenta.id }] : [])],
    },
    select: {
      id: true,
      nombres: true,
      apellido_paterno: true,
      apellido_materno: true,
      parentesco: true,
    },
    orderBy: [{ titular_id: { sort: 'asc', nulls: 'first' } }, { creado_en: 'asc' }, { id: 'asc' }],
  });
  if (titular && personas.length < 2) return null;
  // Un curso repetido (certificado renovado) cuenta una vez.
  const cursos = await tx.matricula.findMany({
    where: {
      usuario_id: { in: personas.map((p) => p.id) },
      estado: { in: ['aprobado', 'en_curso'] },
    },
    distinct: ['usuario_id', 'curso_id', 'estado'],
    select: { usuario_id: true, estado: true },
  });
  const cuantos = (id: string, estado: string) =>
    cursos.filter((c) => c.usuario_id === id && c.estado === estado).length;
  return {
    titular,
    integrantes: personas.map((p) => ({
      id: p.id,
      nombre: [p.nombres, p.apellido_paterno, p.apellido_materno].filter(Boolean).join(' '),
      parentesco: p.parentesco,
      cursos_aprobados: cuantos(p.id, 'aprobado'),
      cursos_en_curso: cuantos(p.id, 'en_curso'),
    })),
  };
}
