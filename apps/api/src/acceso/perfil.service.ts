import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  type ContextoRls,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  LIMITES_ACTIVACION,
  MENSAJE_CORREO_DUPLICADO,
  MENSAJE_CORREO_LIMITE,
  MENSAJES_ACTIVACION,
  normalizarCelular,
  normalizarCorreo,
  validarFotoPerfil,
  validarPin,
} from '@novit/reglas';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto, errorValidacion } from '../comun/errores-negocio.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import { Notificaciones } from '../notificaciones/notificaciones.service.js';
import type { SesionUsuario } from '../seguridad/sesion.js';
import { correoEnLimite } from '../usuarios/alta.js';
import { AccesoService, contextoPropio } from './acceso.service.js';
import {
  codigoNumerico,
  hashArgon2,
  hashCodigo,
  igualesEnTiempoConstante,
  verificarArgon2,
} from './criptografia.js';
import type {
  CambiarPinDto,
  CambioCorreoPedidoRespuesta,
  ConfirmarCorreoDto,
  EditarPerfilDto,
} from './perfil.dto.js';
import { prefijoFoto, urlFotoUsuario } from './foto-perfil.js';
import { SECRETOS_ACCESO, type SecretosAcceso } from './secretos.js';

/** Un PIN actual errado en POST /me/pin (422 en pin_actual, P-135 #256). */
export const MENSAJE_PIN_ACTUAL_INCORRECTO = 'El PIN actual no es correcto.';

const VIGENCIA_MS = LIMITES_ACTIVACION.vigenciaCodigoMin * 60_000;
const VENTANA_MS = LIMITES_ACTIVACION.ventanaHoraMs;
/** P-155 (#319): máximo 3 pedidos por hora por usuario; el cuarto responde 429. */
export const PEDIDOS_CORREO_POR_HORA = LIMITES_ACTIVACION.codigosPorHora;

const noAutenticadoPerfil = (): ErrorApi =>
  new ErrorApi('NO_AUTENTICADO', 'Debes iniciar sesión.', HttpStatus.UNAUTHORIZED);

const codigoIncorrecto = (): ErrorApi =>
  errorValidacion([
    { campo: 'codigo', codigo: 'RN-ACT-06', mensaje: MENSAJES_ACTIVACION.codigoIncorrecto },
  ]);

const codigoVencido = (): ErrorApi =>
  errorValidacion([
    { campo: 'codigo', codigo: 'RN-ACT-06', mensaje: MENSAJES_ACTIVACION.codigoVencido },
  ]);

/** Semilla del hash del código: el id del pedido, como en la activación (RN-ACT-06). */
const semilla = (id: string) => `cambio-correo:${id}`;

/** Fecha y hora de Lima para el aviso al correo anterior: «15/12/2026 a las 19:30». */
export function fechaLima(fecha: Date): string {
  const partes = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(fecha);
  const p = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((x) => x.type === tipo)?.value ?? '';
  return `${p('day')}/${p('month')}/${p('year')} a las ${p('hour')}:${p('minute')}`;
}

/** Celular como lo escribe la persona: 9 dígitos, con o sin +51 y espacios (RN-USR-04). */
export function celularDeEntrada(texto: string): string {
  const limpio = texto.replace(/[\s-]/g, '');
  return limpio.startsWith('+51') ? limpio.slice(3) : limpio;
}

/** Segundos hasta que el pedido más antiguo de la hora salga de la ventana (Retry-After). */
export function segundosDeEspera(primeroEnLaHora: Date, ahora: Date): number {
  return Math.max(1, Math.ceil((primeroEnLaHora.getTime() + VENTANA_MS - ahora.getTime()) / 1000));
}

interface CuentaPerfil {
  id: string;
  empresa_id: string | null;
  nombres: string;
  email: string | null;
  celular: string | null;
  acepta_whatsapp: boolean;
  pin_hash: string | null;
  nro_documento: string;
}

/**
 * «Mi perfil» (HU-T12 #89; 07 §1): PATCH /me, POST /me/correo/confirmar y POST /me/pin. Todo corre
 * con la RLS de la propia cuenta (contextoPropio); los conteos que abarcan toda la plataforma
 * (RN-ACT-05) o las cuentas sin empresa (RN-USR-03) cambian al contexto del sistema dentro de la
 * transacción y vuelven, como el alta de usuarios (#143, B7).
 */
@Injectable()
export class PerfilService {
  private readonly logger = new Logger('Perfil');

  constructor(
    private readonly bd: BaseDatos,
    private readonly acceso: AccesoService,
    private readonly notificaciones: Notificaciones,
    @Inject(SECRETOS_ACCESO) private readonly secretos: SecretosAcceso,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
  ) {}

  // ── Foto de perfil (P-185 #464; T-89 #465) ───────────────────────────────

  /**
   * POST /me/foto: JPG o PNG de hasta 5 MB por su contenido real (la web la recorta en cuadrado).
   * Se guarda en el almacenamiento privado y reemplaza la anterior, que se borra. Queda en
   * registro_auditoria como usuario.editar_perfil. Devuelve la URL firmada de 15 minutos.
   */
  async subirFoto(
    sesion: SesionUsuario,
    archivo: { buffer: Buffer } | undefined,
    ip: string | null,
  ): Promise<{ foto_url: string | null }> {
    const bytes = archivo?.buffer ?? new Uint8Array();
    const tipo = validarFotoPerfil(bytes);
    if (!tipo.ok) {
      throw errorValidacion([
        { campo: 'archivo', codigo: tipo.error.regla, mensaje: tipo.error.mensaje },
      ]);
    }
    const yo = await this.bd.conContexto(contextoPropio(sesion), (tx) =>
      tx.usuario.findFirst({
        where: { id: sesion.usuario_id, eliminado_en: null },
        select: { id: true, empresa_id: true },
      }),
    );
    if (yo === null) throw noAutenticadoPerfil();
    const extension = tipo.valor === 'image/png' ? 'png' : 'jpg';
    const clave = `${prefijoFoto(yo)}${randomUUID()}.${extension}`;
    await this.almacen.guardar(clave, bytes, tipo.valor);
    const anterior = await this.cambiarFoto(sesion, clave, ip);
    await this.borrarArchivo(anterior);
    return { foto_url: await urlFotoUsuario(this.almacen, clave, this.logger) };
  }

  /** DELETE /me/foto: quita la foto (vuelven las iniciales). Sin foto no hace nada. */
  async quitarFoto(sesion: SesionUsuario, ip: string | null): Promise<void> {
    const anterior = await this.cambiarFoto(sesion, null, ip);
    await this.borrarArchivo(anterior);
  }

  /** Guarda la clave nueva (o null) y devuelve la anterior. */
  private cambiarFoto(
    sesion: SesionUsuario,
    clave: string | null,
    ip: string | null,
  ): Promise<string | null> {
    return this.bd.conContexto(contextoPropio(sesion), async (tx) => {
      const cuenta = await tx.usuario.findFirst({
        where: { id: sesion.usuario_id, eliminado_en: null },
        select: { id: true, empresa_id: true, foto_url: true },
      });
      if (cuenta === null) throw noAutenticadoPerfil();
      if (cuenta.foto_url === clave) return null;
      await tx.usuario.update({ where: { id: cuenta.id }, data: { foto_url: clave } });
      await registrarAuditoria(tx, {
        usuario_id: cuenta.id,
        empresa_id: cuenta.empresa_id,
        accion: 'usuario.editar_perfil',
        entidad: 'usuario',
        entidad_id: cuenta.id,
        antes: { foto: cuenta.foto_url !== null },
        despues: { foto: clave !== null, origen: 'perfil' },
        ip,
      });
      return cuenta.foto_url;
    });
  }

  /** La foto anterior se borra del almacenamiento; si falla, solo se anota (no se ve más). */
  private async borrarArchivo(clave: string | null): Promise<void> {
    if (clave === null) return;
    try {
      await this.almacen.eliminar(clave);
    } catch (error) {
      this.logger.warn(`No se pudo borrar la foto anterior: ${String(error)}`);
    }
  }

  private cuenta(tx: TransaccionPrisma, id: string): Promise<CuentaPerfil | null> {
    return tx.usuario.findFirst({
      where: { id, eliminado_en: null },
      select: {
        id: true,
        empresa_id: true,
        nombres: true,
        email: true,
        celular: true,
        acepta_whatsapp: true,
        pin_hash: true,
        nro_documento: true,
      },
    });
  }

  /**
   * RN-USR-03 y RN-ACT-05 para el correo nuevo (P-155 #319: al pedir y otra vez al confirmar).
   * Un candado por correo pone en fila los pedidos y altas simultáneos con el mismo correo.
   */
  private async revisarCorreo(
    tx: TransaccionPrisma,
    contexto: ContextoRls,
    cuenta: CuentaPerfil,
    correo: string,
  ): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`correo-limite:${correo}`}))`;
    await aplicarAlcance(tx, CONTEXTO_SISTEMA);
    let choque = false;
    let limite = false;
    try {
      // RN-USR-03 (decisiones #5 y #116): único entre las cuentas con contraseña de la empresa, o
      // entre las cuentas sin empresa. Las cuentas con PIN pueden compartir el correo.
      if (cuenta.pin_hash === null) {
        choque =
          (await tx.usuario.count({
            where: {
              empresa_id: cuenta.empresa_id,
              email: correo,
              pin_hash: null,
              id: { not: cuenta.id },
            },
          })) > 0;
      }
      // RN-ACT-05 (decisión #117): como máximo en 2 cuentas de toda la plataforma.
      if (!choque) limite = await correoEnLimite(tx, correo, cuenta.id);
    } finally {
      await aplicarAlcance(tx, contexto);
    }
    if (choque) throw conflicto(MENSAJE_CORREO_DUPLICADO);
    if (limite) {
      throw conflicto(
        cuenta.pin_hash !== null ? MENSAJES_ACTIVACION.correoLimite : MENSAJE_CORREO_LIMITE,
        'CORREO_LIMITE',
      );
    }
  }

  /**
   * PATCH /me (P-135 #256, P-142 #271, P-155 #319). El celular se aplica al instante y retira el
   * consentimiento de WhatsApp si cambia (RN-NOT-05). El correo no cambia: se guarda el pedido y el
   * código sale al correo nuevo. Devuelve el pedido cuando hubo uno (la ruta responde 202).
   */
  async editar(
    sesion: SesionUsuario,
    dto: EditarPerfilDto,
    ip: string | null,
  ): Promise<CambioCorreoPedidoRespuesta | null> {
    const contexto = contextoPropio(sesion);
    const errores: { campo: string; codigo: string; mensaje: string }[] = [];
    let correo: string | undefined;
    let celular: string | undefined;
    if (dto.email !== undefined) {
      const r = normalizarCorreo(dto.email);
      if (r.ok) correo = r.valor;
      else errores.push({ campo: 'email', codigo: r.error.regla, mensaje: r.error.mensaje });
    }
    if (dto.celular !== undefined) {
      const r = normalizarCelular(celularDeEntrada(dto.celular));
      if (r.ok) celular = r.valor;
      else errores.push({ campo: 'celular', codigo: r.error.regla, mensaje: r.error.mensaje });
    }
    if (errores.length > 0) throw errorValidacion(errores);

    const ahora = new Date();
    const pedido = await this.bd.conContexto(contexto, async (tx) => {
      const cuenta = await this.cuenta(tx, sesion.usuario_id);
      if (cuenta === null)
        throw new ErrorApi('NO_AUTENTICADO', 'Debes iniciar sesión.', HttpStatus.UNAUTHORIZED);
      const pideCorreo = correo !== undefined && correo !== cuenta.email;
      let creado: { id: string; codigo: string; correo: string } | null = null;
      if (pideCorreo && correo !== undefined) {
        // Un pedido a la vez por persona, para contar bien los de la hora.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cambio-correo:${cuenta.id}`}))`;
        const enLaHora = await tx.cambioCorreo.findMany({
          where: {
            usuario_id: cuenta.id,
            creado_en: { gt: new Date(ahora.getTime() - VENTANA_MS) },
          },
          orderBy: { creado_en: 'asc' },
          select: { creado_en: true },
        });
        const primero = enLaHora[0];
        if (enLaHora.length >= PEDIDOS_CORREO_POR_HORA && primero !== undefined) {
          throw new ErrorApi(
            'LIMITE',
            MENSAJES_ACTIVACION.limiteCodigos,
            HttpStatus.TOO_MANY_REQUESTS,
            undefined,
            { 'Retry-After': String(segundosDeEspera(primero.creado_en, ahora)) },
          );
        }
        await this.revisarCorreo(tx, contexto, cuenta, correo);
        // Solo vale el último (RN-ACT-06): el pedido nuevo anula los anteriores sin confirmar.
        await tx.cambioCorreo.updateMany({
          where: { usuario_id: cuenta.id, confirmado_en: null, otp_expira_en: { gt: ahora } },
          data: { otp_expira_en: ahora },
        });
        const codigo = codigoNumerico(6);
        const fila = await tx.cambioCorreo.create({
          data: {
            usuario_id: cuenta.id,
            correo_nuevo: correo,
            otp_hash: '',
            otp_expira_en: new Date(ahora.getTime() + VIGENCIA_MS),
            creado_en: ahora,
          },
          select: { id: true },
        });
        await tx.cambioCorreo.update({
          where: { id: fila.id },
          data: { otp_hash: hashCodigo(this.secretos.codigos, semilla(fila.id), codigo) },
        });
        await registrarAuditoria(tx, {
          usuario_id: cuenta.id,
          empresa_id: cuenta.empresa_id,
          accion: 'usuario.correo_pedido',
          entidad: 'usuario',
          entidad_id: cuenta.id,
          antes: { email: cuenta.email },
          despues: { correo_nuevo: correo, origen: 'perfil' },
          ip,
        });
        creado = { id: fila.id, codigo, correo };
      }
      if (celular !== undefined && celular !== cuenta.celular) {
        // RN-NOT-05: el consentimiento era para el número anterior; queda quién lo retiró.
        await tx.usuario.update({
          where: { id: cuenta.id },
          data: {
            celular,
            ...(cuenta.acepta_whatsapp
              ? {
                  acepta_whatsapp: false,
                  fecha_aceptacion_whatsapp: null,
                  whatsapp_registrado_por: cuenta.id,
                }
              : {}),
          },
        });
        await registrarAuditoria(tx, {
          usuario_id: cuenta.id,
          empresa_id: cuenta.empresa_id,
          accion: 'usuario.editar_perfil',
          entidad: 'usuario',
          entidad_id: cuenta.id,
          antes: { celular: cuenta.celular, acepta_whatsapp: cuenta.acepta_whatsapp },
          despues: { celular, acepta_whatsapp: false, origen: 'perfil' },
          ip,
        });
      }
      return creado === null ? null : { ...creado, nombre: primerNombre(cuenta.nombres), cuenta };
    });
    if (pedido === null) return null;
    // RN-ACT-06: el código sale solo por correo y solo al correo nuevo, nunca por WhatsApp.
    await encolarTrasConfirmar(
      () =>
        this.notificaciones.enviar({
          plantilla: 'correo_cambio_codigo',
          destino: pedido.correo,
          empresa_id: pedido.cuenta.empresa_id,
          origen: 'solicitud',
          audiencia: audienciaDe(pedido.cuenta.empresa_id),
          canales: ['correo'],
          variables: {
            nombre: pedido.nombre,
            codigo: pedido.codigo,
            minutos: String(LIMITES_ACTIVACION.vigenciaCodigoMin),
          },
        }),
      () =>
        this.bd.conContexto(contexto, async (tx) => {
          await tx.cambioCorreo.deleteMany({ where: { id: pedido.id } });
        }),
      this.logger,
      'el código del cambio de correo',
    );
    return { correo_nuevo: pedido.correo, vigencia_min: LIMITES_ACTIVACION.vigenciaCodigoMin };
  }

  /**
   * POST /me/correo/confirmar (P-142 #271, P-155 #319): valida el código del último pedido, vuelve a
   * revisar RN-USR-03 y RN-ACT-05, cambia el correo, marca correo_verificado_en, limpia
   * correo_invalido_en (RN-NOT-03) y avisa al correo anterior.
   */
  async confirmarCorreo(
    sesion: SesionUsuario,
    dto: ConfirmarCorreoDto,
    ip: string | null,
  ): Promise<void> {
    const contexto = contextoPropio(sesion);
    const ahora = new Date();
    const codigo = dto.codigo.trim();
    const r = await this.bd.conContexto(contexto, async (tx) => {
      const cuenta = await this.cuenta(tx, sesion.usuario_id);
      if (cuenta === null)
        throw new ErrorApi('NO_AUTENTICADO', 'Debes iniciar sesión.', HttpStatus.UNAUTHORIZED);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cambio-correo:${cuenta.id}`}))`;
      const pedido = await tx.cambioCorreo.findFirst({
        where: { usuario_id: cuenta.id, confirmado_en: null },
        orderBy: { creado_en: 'desc' },
      });
      if (pedido !== null && pedido.otp_expira_en <= ahora) throw codigoVencido();
      if (pedido === null || pedido.otp_intentos >= LIMITES_ACTIVACION.intentosCodigo) {
        return { ok: false as const };
      }
      const esperado = hashCodigo(this.secretos.codigos, semilla(pedido.id), codigo);
      if (!/^\d{6}$/.test(codigo) || !igualesEnTiempoConstante(pedido.otp_hash, esperado)) {
        await tx.cambioCorreo.update({
          where: { id: pedido.id },
          data: { otp_intentos: pedido.otp_intentos + 1 },
        });
        return { ok: false as const };
      }
      await this.revisarCorreo(tx, contexto, cuenta, pedido.correo_nuevo);
      await tx.cambioCorreo.update({ where: { id: pedido.id }, data: { confirmado_en: ahora } });
      await tx.usuario.update({
        where: { id: cuenta.id },
        data: {
          email: pedido.correo_nuevo,
          correo_verificado_en: ahora,
          correo_invalido_en: null,
        },
      });
      await registrarAuditoria(tx, {
        usuario_id: cuenta.id,
        empresa_id: cuenta.empresa_id,
        accion: 'usuario.editar_perfil',
        entidad: 'usuario',
        entidad_id: cuenta.id,
        antes: { email: cuenta.email },
        despues: { email: pedido.correo_nuevo, origen: 'perfil' },
        ip,
      });
      return {
        ok: true as const,
        anterior: cuenta.email,
        nuevo: pedido.correo_nuevo,
        nombre: primerNombre(cuenta.nombres),
        empresa: cuenta.empresa_id,
      };
    });
    // El intento errado ya quedó guardado: se responde fuera de la transacción.
    if (!r.ok) throw codigoIncorrecto();
    if (r.anterior === null) return;
    try {
      await this.notificaciones.enviar({
        plantilla: 'correo_cambio_aviso',
        destino: r.anterior,
        empresa_id: r.empresa,
        // RN-NOT-02: no es un código que la persona pide; de noche espera a las 07:00.
        origen: 'aviso',
        audiencia: audienciaDe(r.empresa),
        canales: ['correo'],
        variables: { nombre: r.nombre, correo_nuevo: r.nuevo, fecha: fechaLima(ahora) },
      });
    } catch (e) {
      // El correo ya cambió; el aviso no deshace el cambio.
      this.logger.error(
        'No se pudo encolar el aviso del cambio de correo.',
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  /**
   * POST /me/pin (P-135 #256, RN-ACT-07): con el PIN actual y el nuevo. Un PIN actual errado
   * responde 422 en pin_actual sin sumar intentos de RN-SEG-03. Cierra las demás sesiones y los
   * dispositivos recordados, como POST /me/password.
   */
  async cambiarPin(sesion: SesionUsuario, dto: CambiarPinDto, ip: string | null): Promise<void> {
    const contexto = contextoPropio(sesion);
    const cuenta = await this.bd.conContexto(contexto, (tx) => this.cuenta(tx, sesion.usuario_id));
    if (cuenta === null)
      throw new ErrorApi('NO_AUTENTICADO', 'Debes iniciar sesión.', HttpStatus.UNAUTHORIZED);
    // «Cambiar PIN» solo existe en las cuentas con PIN.
    if (cuenta.pin_hash === null) {
      throw new ErrorApi(
        'SIN_PERMISO',
        'Tu cuenta ingresa con contraseña. Usa «Cambiar contraseña».',
        HttpStatus.FORBIDDEN,
      );
    }
    if (!(await verificarArgon2(cuenta.pin_hash, dto.pin_actual))) {
      throw errorValidacion([
        { campo: 'pin_actual', codigo: 'pin_actual', mensaje: MENSAJE_PIN_ACTUAL_INCORRECTO },
      ]);
    }
    const valido = validarPin(dto.pin_nuevo, cuenta.nro_documento);
    if (!valido.ok) {
      throw errorValidacion([
        { campo: 'pin_nuevo', codigo: 'RN-ACT-07', mensaje: valido.error.mensaje },
      ]);
    }
    const hash = await hashArgon2(dto.pin_nuevo);
    const ahora = new Date();
    await this.bd.conContexto(contexto, async (tx) => {
      await tx.usuario.update({ where: { id: cuenta.id }, data: { pin_hash: hash } });
      await this.acceso.revocarAccesos(tx, cuenta.id, ahora, sesion.sesion_id ?? null);
      await registrarAuditoria(tx, {
        usuario_id: cuenta.id,
        empresa_id: cuenta.empresa_id,
        accion: 'pin.cambiar',
        entidad: 'usuario',
        entidad_id: cuenta.id,
        antes: null,
        despues: { origen: 'perfil' },
        ip,
      });
    });
  }
}

/** RN-NOT-06: con empresa, no-responder@ del portal; sin empresa (AA y SA), administración. */
const audienciaDe = (empresaId: string | null) =>
  empresaId !== null ? ('trabajador' as const) : ('administracion' as const);

function primerNombre(nombres: string): string {
  return nombres.trim().split(/\s+/)[0] ?? '';
}
