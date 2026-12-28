import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type ContextoRls,
  emitirInvitacion,
  type InvitacionEmitida,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  celularLocal,
  type EstadoUsuario,
  esRolDeEquipo,
  MENSAJE_CORREO_INVALIDO,
  MENSAJE_CORREO_LIMITE,
  MENSAJE_DOCUMENTO_DUPLICADO,
  MENSAJE_PROPIO_ACCESO,
  normalizarApellido,
  normalizarCelular,
  normalizarCorreo,
  normalizarDocumento,
  normalizarNombres,
  type Resultado,
  type RolDeEquipo,
  ROLES_DE_EQUIPO,
  type TipoDocumento,
  transicionUsuario,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { ErrorApi, type ErrorDeCampo } from '../comun/error-api.js';
import {
  conflicto,
  errorDeRegla,
  errorValidacion,
  esViolacionUnica,
} from '../comun/errores-negocio.js';
import { elegirMarca } from '../marcas/marca-elegida.js';
import { contextoRls, noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { correoEnLimiteEnTransaccion } from './alta.js';
import type {
  AltaMiembroEquipoRespuesta,
  AseguradoraEquipo,
  CrearMiembroEquipoDto,
  ListaEquipoRespuesta,
  MiembroEquipoRespuesta,
} from './equipo.dto.js';
import { Invitaciones } from './invitaciones.js';
import {
  bloquearSuperadmins,
  contarOtrosSuperadminsActivos,
  exigirOtroSuperadmin,
} from './superadmins.js';
import type { InvitacionRespuesta } from './usuarios.dto.js';
import { UsuariosService } from './usuarios.service.js';

/**
 * Mensajes que la especificación no fija para las cuentas sin empresa (las mismas del comando del
 * primer superadmin, T-46 #313; decisión #116). El documento repetido usa el de RN-USR-01.
 */
export const MENSAJE_CORREO_EQUIPO_EN_USO = 'Ya existe una cuenta del equipo con ese correo.';
/** 422 sin aseguradora cuando hay más de una activa (el mismo texto de RN-INT-01). */
export const MENSAJE_ELIGE_ASEGURADORA = 'Elige la aseguradora.';

const INCLUIR = {
  roles: { include: { rol: { select: { clave: true } } } },
  aseguradora: { select: { id: true, razon_social: true } },
} as const;

interface Miembro {
  id: string;
  empresa_id: string | null;
  tipo_documento: string;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  estado: EstadoUsuario;
  ultimo_acceso: Date | null;
  creado_en: Date;
  roles: { rol: { clave: string } }[];
  aseguradora: { id: string; razon_social: string } | null;
}

const ES_DEL_EQUIPO = {
  eliminado_en: null,
  roles: { some: { rol: { clave: { in: [...ROLES_DE_EQUIPO] as string[] } } } },
};

/** ¿Es admin_aseguradora o superadmin? Los demás no son del equipo: 404 (07 §3, P-157 #321). */
export function esDelEquipo(u: { roles: readonly { rol: { clave: string } }[] }): boolean {
  return u.roles.some((r) => esRolDeEquipo(r.rol.clave));
}

interface AltaEquipo {
  tipo_documento: TipoDocumento;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string;
  celular: string | null;
  rol: RolDeEquipo;
}

/**
 * RN-USR-01 a RN-USR-04 del alta del equipo, con todos los errores por campo a la vez. El correo es
 * obligatorio: la invitación sale por correo (P-157 #321) y la cuenta entra con correo y contraseña.
 */
export function validarAltaEquipo(dto: CrearMiembroEquipoDto): {
  datos: AltaEquipo | null;
  errores: ErrorDeCampo[];
} {
  const errores: ErrorDeCampo[] = [];
  const campo = <T>(nombre: string, r: Resultado<T>): T | null => {
    if (r.ok) return r.valor;
    errores.push({ campo: nombre, codigo: r.error.regla, mensaje: r.error.mensaje });
    return null;
  };
  const nro = campo('nro_documento', normalizarDocumento(dto.tipo_documento, dto.nro_documento));
  const nombres = campo('nombres', normalizarNombres(dto.nombres));
  const paterno = campo('apellido_paterno', normalizarApellido(dto.apellido_paterno));
  const maternoTexto = (dto.apellido_materno ?? '').trim();
  const materno =
    maternoTexto === '' ? null : campo('apellido_materno', normalizarApellido(maternoTexto));
  const correoTexto = (dto.email ?? '').trim();
  let email: string | null = null;
  if (correoTexto === '') {
    errores.push({ campo: 'email', codigo: 'RN-USR-03', mensaje: MENSAJE_CORREO_INVALIDO });
  } else {
    email = campo('email', normalizarCorreo(correoTexto));
  }
  const celularTexto = (dto.celular ?? '').trim();
  const celular = celularTexto === '' ? null : campo('celular', normalizarCelular(celularTexto));

  if (
    errores.length > 0 ||
    nro === null ||
    nombres === null ||
    paterno === null ||
    email === null
  ) {
    return { datos: null, errores };
  }
  return {
    datos: {
      tipo_documento: dto.tipo_documento,
      nro_documento: nro,
      nombres,
      apellido_paterno: paterno,
      apellido_materno: materno,
      email,
      celular,
      rol: dto.rol,
    },
    errores,
  };
}

/**
 * «Equipo» de la consola (HU-S06 #325, P-157 #321; 07 §3, /consola/usuarios): el superadmin crea,
 * ve, desactiva y reinvita a los admin_aseguradora y a los superadmin. Solo con `equipo.gestionar`
 * (05 §4). Las cuentas nacen invitadas, sin empresa (03, decisión #115), con el enlace de 7 días
 * (RN-USR-05) y se activan con POST /auth/activar y el 2FA de su rol (RN-SEG-04). Todo queda en
 * registro_auditoria (RN-SEG-12).
 */
@Injectable()
export class EquipoService {
  private readonly logger = new Logger(EquipoService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly invitaciones: Invitaciones,
    private readonly usuarios: UsuariosService,
  ) {}

  // ── Lista (GET /consola/usuarios) ─────────────────────────────────────────

  async listar(alcance: AlcanceSolicitud): Promise<ListaEquipoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const aseguradoras = await aseguradorasActivas(tx, alcance.marca?.id);
      // Con varias activas hay que elegir una: nunca se listan los admins de dos (T-173 #626).
      if (aseguradoras.length > 1) throw elegirMarca('requerido');
      const filas = (await tx.usuario.findMany({
        where: {
          ...ES_DEL_EQUIPO,
          OR: [{ aseguradora_id: null }, { aseguradora_id: { in: aseguradoras.map((a) => a.id) } }],
        },
        include: INCLUIR,
        orderBy: [{ apellido_paterno: 'asc' }, { nombres: 'asc' }, { creado_en: 'asc' }],
      })) as unknown as Miembro[];
      return {
        datos: filas.map((f) => aRespuesta(f, alcance.usuario_id)),
        aseguradoras,
      };
    });
  }

  // ── Alta (POST /consola/usuarios) ─────────────────────────────────────────

  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearMiembroEquipoDto,
    ip: string | null,
  ): Promise<AltaMiembroEquipoRespuesta> {
    const v = validarAltaEquipo(dto);
    const contexto = contextoRls(alcance);
    // La aseguradora se valida junto con los demás campos: todos los errores a la vez.
    const aseguradoraId =
      dto.rol === 'admin_aseguradora'
        ? await this.bd.conAlcance(alcance, (tx) =>
            aseguradoraDelAlta(tx, dto.aseguradora_id ?? null, alcance.marca?.id),
          )
        : null;
    const errores = [...v.errores];
    if (aseguradoraId === undefined) {
      errores.push({
        campo: 'aseguradora_id',
        codigo: 'RN-USR-08',
        mensaje: MENSAJE_ELIGE_ASEGURADORA,
      });
    }
    if (errores.length > 0 || v.datos === null || aseguradoraId === undefined) {
      throw errorValidacion(errores);
    }
    const datos = v.datos;

    const r = await this.guardarAlta(contexto, alcance.usuario_id, datos, aseguradoraId, ip);
    // #149: el correo se encola ya confirmado; si encolar falla, se deshace el alta (#141).
    await encolarTrasConfirmar(
      () =>
        this.invitaciones.encolar({
          usuarioId: r.usuarioId,
          empresaId: null,
          nombres: datos.nombres,
          token: r.invitacion.token,
          expiraEn: r.invitacion.expira_en,
        }),
      () => this.deshacerAlta(contexto, alcance.usuario_id, r.usuarioId, ip),
      this.logger,
      `la invitación del usuario ${r.usuarioId} del equipo`,
    );
    const usuario = await this.bd.conAlcance(alcance, (tx) => this.buscar(tx, r.usuarioId));
    return {
      usuario: aRespuesta(usuario, alcance.usuario_id),
      invitacion: { expira_en: r.invitacion.expira_en.toISOString(), enviada_por_correo: true },
    };
  }

  private async guardarAlta(
    contexto: ContextoRls,
    actorId: string,
    d: AltaEquipo,
    aseguradoraId: string | null,
    ip: string | null,
  ): Promise<{ usuarioId: string; invitacion: InvitacionEmitida }> {
    try {
      return await this.bd.conContexto(contexto, async (tx) => {
        // Decisiones #4, #116 y #118: entre las cuentas sin empresa el documento no se repite, ni
        // el correo entre las que entran con contraseña (el índice único usa NULLS NOT DISTINCT).
        const choque = await choqueSinEmpresa(tx, d);
        if (choque !== null) throw conflicto(choque);
        // RN-ACT-05, RN-USR-03 (decisión #117): un correo, como máximo en 2 cuentas.
        if (await correoEnLimiteEnTransaccion(tx, contexto, d.email)) {
          throw conflicto(MENSAJE_CORREO_LIMITE, 'CORREO_LIMITE');
        }
        const rol = await tx.rol.findUniqueOrThrow({
          where: { clave: d.rol },
          select: { id: true },
        });
        const ahora = new Date();
        const usuario = await tx.usuario.create({
          data: {
            empresa_id: null,
            aseguradora_id: aseguradoraId,
            tipo_documento: d.tipo_documento,
            nro_documento: d.nro_documento,
            nombres: d.nombres,
            apellido_paterno: d.apellido_paterno,
            apellido_materno: d.apellido_materno,
            email: d.email,
            celular: d.celular,
            debe_cambiar_password: false,
            estado: 'invitado',
            origen: 'manual',
          },
          select: { id: true, empresa_id: true },
        });
        await tx.usuarioRol.create({ data: { usuario_id: usuario.id, rol_id: rol.id } });
        const invitacion = await emitirInvitacion(tx, usuario, null, ahora);
        await registrarAuditoria(tx, {
          usuario_id: actorId,
          empresa_id: null,
          accion: 'usuario.crear',
          entidad: 'usuario',
          entidad_id: usuario.id,
          despues: {
            estado: 'invitado',
            origen: 'manual',
            roles: [{ clave: d.rol }],
            aseguradora_id: aseguradoraId,
            metodo: 'consola',
          },
          ip,
        });
        return { usuarioId: usuario.id, invitacion };
      });
    } catch (error) {
      if (esViolacionUnica(error)) {
        const choque = await this.bd.conContexto(contexto, (tx) => choqueSinEmpresa(tx, d));
        throw conflicto(choque ?? MENSAJE_DOCUMENTO_DUPLICADO);
      }
      throw error;
    }
  }

  /** Compensación del alta (#149): borra lo guardado y deja constancia en la auditoría. */
  private async deshacerAlta(
    contexto: ContextoRls,
    actorId: string,
    usuarioId: string,
    ip: string | null,
  ): Promise<void> {
    await this.bd.conContexto(contexto, async (tx) => {
      await tx.tokenAcceso.deleteMany({ where: { usuario_id: usuarioId } });
      await tx.usuarioRol.deleteMany({ where: { usuario_id: usuarioId } });
      await tx.usuario.delete({ where: { id: usuarioId } });
      await registrarAuditoria(tx, {
        usuario_id: actorId,
        empresa_id: null,
        accion: 'usuario.crear_deshecho',
        entidad: 'usuario',
        entidad_id: usuarioId,
        antes: { estado: 'invitado', origen: 'manual' },
        despues: { motivo: 'No se pudo encolar el correo de invitación.' },
        ip,
      });
    });
  }

  // ── Desactivar (POST /consola/usuarios/{id}/desactivar) ───────────────────

  /**
   * RN-USR-06: pasa a inactivo, no puede ingresar (se revocan sus sesiones y se anula la invitación
   * pendiente) y su historial se conserva. RN-USR-08: nadie se desactiva a sí mismo (403) y debe
   * quedar al menos un superadmin activo (409, CP-USR-24).
   */
  async desactivar(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<MiembroEquipoRespuesta> {
    if (id === alcance.usuario_id) {
      throw new ErrorApi('SIN_PERMISO', MENSAJE_PROPIO_ACCESO, HttpStatus.FORBIDDEN);
    }
    await this.bd.conAlcance(alcance, async (tx) => {
      await bloquearSuperadmins(tx);
      const actual = await this.buscar(tx, id);
      const t = transicionUsuario(actual.estado, 'inactivo');
      if (!t.ok) throw errorDeRegla(t.error);
      await exigirOtroSuperadmin(tx, actual, (t2, excepto) =>
        this.otrosSuperadminsActivos(t2, excepto),
      );
      const ahora = new Date();
      await tx.usuario.update({ where: { id }, data: { estado: 'inactivo' } });
      await tx.tokenAcceso.updateMany({
        where: { usuario_id: id, usado_en: null, anulado_en: null },
        data: { anulado_en: ahora },
      });
      await tx.sesionAcceso.updateMany({
        where: { usuario_id: id, revocada_en: null },
        data: { revocada_en: ahora },
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: null,
        accion: 'usuario.desactivar',
        entidad: 'usuario',
        entidad_id: id,
        antes: { estado: actual.estado },
        despues: { estado: 'inactivo', metodo: 'consola' },
        ip,
      });
    });
    const usuario = await this.bd.conAlcance(alcance, (tx) => this.buscar(tx, id));
    return aRespuesta(usuario, alcance.usuario_id);
  }

  /** Superadmin activos sin contar a `excepto` (RN-USR-08). Método aparte para las pruebas. */
  otrosSuperadminsActivos(tx: TransaccionPrisma, excepto: string): Promise<number> {
    return contarOtrosSuperadminsActivos(tx, excepto);
  }

  // ── Reenviar invitación (POST /consola/usuarios/{id}/reenviar-invitacion) ──

  /**
   * RN-USR-05 con el mismo servicio de /usuarios: enlace nuevo de 7 días por correo, el anterior
   * queda anulado, uno por hora (429 LIMITE) y solo a un invitado (409). Quien no es del equipo
   * responde 404 antes que todo. Queda auditado. También reemite el enlace del primer superadmin
   * del comando (T-46 #313) si venció, cuando otro superadmin activo lo reenvía.
   */
  reenviarInvitacion(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<InvitacionRespuesta> {
    return this.usuarios.reenviarInvitacion(
      alcance,
      id,
      { canal: 'correo' },
      {
        exigir: (u) => {
          if (!esDelEquipo(u)) throw noEncontrado();
        },
        auditar: { ip },
      },
    );
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  /** Admin de aseguradora o superadmin no eliminado; cualquier otro, 404 sin revelar que existe. */
  private async buscar(tx: TransaccionPrisma, id: string): Promise<Miembro> {
    const fila = (await tx.usuario.findFirst({
      where: { id, ...ES_DEL_EQUIPO },
      include: INCLUIR,
    })) as unknown as Miembro | null;
    if (fila === null) throw noEncontrado();
    return fila;
  }
}

async function aseguradorasActivas(
  tx: TransaccionPrisma,
  marca: string | undefined,
): Promise<AseguradoraEquipo[]> {
  return tx.aseguradora.findMany({
    where: { estado: 'activa', ...(marca === undefined ? {} : { id: marca }) },
    select: { id: true, razon_social: true },
    orderBy: [{ razon_social: 'asc' }, { creado_en: 'asc' }],
  });
}

/**
 * Aseguradora del admin_aseguradora (P-157 #321): la indicada, si está activa; sin indicarla, la
 * única activa (FeSeguros, sin selector mientras haya una sola). `undefined` = hay que elegirla.
 */
export async function aseguradoraDelAlta(
  tx: TransaccionPrisma,
  pedida: string | null,
  marca?: string,
): Promise<string | undefined> {
  // Con una compañía elegida, el admin es de esa; otra distinta no vale (T-173 #626).
  if (marca !== undefined) return pedida === null || pedida === marca ? marca : undefined;
  if (pedida !== null) {
    const a = await tx.aseguradora.findFirst({
      where: { id: pedida, estado: 'activa' },
      select: { id: true },
    });
    return a?.id;
  }
  const activas = await tx.aseguradora.findMany({
    where: { estado: 'activa' },
    select: { id: true },
    take: 2,
  });
  return activas.length === 1 ? activas[0]?.id : undefined;
}

async function choqueSinEmpresa(
  tx: TransaccionPrisma,
  d: { tipo_documento: TipoDocumento; nro_documento: string; email: string },
): Promise<string | null> {
  const documento = await tx.usuario.count({
    where: { empresa_id: null, tipo_documento: d.tipo_documento, nro_documento: d.nro_documento },
  });
  if (documento > 0) return MENSAJE_DOCUMENTO_DUPLICADO;
  const correo = await tx.usuario.count({
    where: { empresa_id: null, email: d.email, pin_hash: null },
  });
  if (correo > 0) return MENSAJE_CORREO_EQUIPO_EN_USO;
  return null;
}

function aRespuesta(u: Miembro, actorId: string): MiembroEquipoRespuesta {
  const rol: RolDeEquipo = u.roles.some((r) => r.rol.clave === 'superadmin')
    ? 'superadmin'
    : 'admin_aseguradora';
  return {
    id: u.id,
    tipo_documento: u.tipo_documento,
    nro_documento: u.nro_documento,
    nombres: u.nombres,
    apellido_paterno: u.apellido_paterno,
    apellido_materno: u.apellido_materno,
    email: u.email,
    celular: celularLocal(u.celular),
    rol,
    aseguradora: rol === 'admin_aseguradora' ? u.aseguradora : null,
    estado: u.estado,
    es_propio: u.id === actorId,
    ultimo_acceso: u.ultimo_acceso?.toISOString() ?? null,
    creado_en: u.creado_en.toISOString(),
  };
}
