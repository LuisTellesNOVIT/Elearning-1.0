import type { ContextoRls, TransaccionPrisma } from '@novit/db';
import type { TipoDocumento } from '@novit/reglas';
import {
  correoEnLimiteEnTransaccion,
  emitirInvitacion,
  type InvitacionEmitida,
} from '../usuarios/alta.js';

/**
 * Alta de empresa con su admin inicial (RN-ORG-08, decisión #101; T-33 #262). Lo comparten:
 * - Emifast (PUT /emifast/empresas/{ruc}, RN-INT-10, P-122 #221), que ya lo usaba;
 * - POST /empresas (HU-S01, P-136 #257) y «Convertir» de leads (HU-S03, RN-LEA-04, P-137 #258);
 * - POST /empresas/{id}/admin, «Nombrar admin» de una empresa sin admin (HU-S01, P-156 #320).
 *
 * Solo escribe: las validaciones de formato (RN-ORG-01, RN-USR-01 a RN-USR-04) y los mensajes son de
 * cada llamador, que recibe el código del problema y decide si es 422, 409 o un aviso.
 */

/** Rubros de la empresa (05, empresa_rubro). */
export type RubroEmpresa = 'mineria' | 'construccion' | 'industria' | 'servicios' | 'otro';

/** Datos del admin inicial ya validados y normalizados (RN-USR-01 a RN-USR-04). */
export interface AdminInicial {
  tipo_documento: TipoDocumento;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  /** En minúscula. */
  email: string;
  celular: string | null;
}

/** Origen de la cuenta del admin cuando se crea (05, usuario_origen). */
export type OrigenAdmin = 'manual' | 'emifast';

/** Invitación del admin que el llamador envía después de confirmar la transacción (RN-USR-05). */
export interface InvitacionAdmin {
  usuarioId: string;
  empresaId: string;
  nombres: string;
  invitacion: InvitacionEmitida;
}

/**
 * Por qué no se pudo nombrar al admin:
 * - TRABAJADOR_DE_BAJA: el documento es de alguien dado de baja en la empresa (RN-USR-06).
 * - CORREO_DUPLICADO: el correo ya es de otra cuenta con contraseña de la empresa (decisión #116).
 * - CORREO_LIMITE: el correo ya está en 2 cuentas de la plataforma (RN-ACT-05, decisión #117).
 */
export type ErrorAdminInicial = 'TRABAJADOR_DE_BAJA' | 'CORREO_DUPLICADO' | 'CORREO_LIMITE';

export type ResultadoAdminInicial =
  { invitacion: InvitacionAdmin | null } | { error: ErrorAdminInicial };

/** ¿La empresa ya tiene un admin_empresa activo o invitado? (RN-ORG-08, P-122 #221, P-156 #320) */
export async function empresaTieneAdmin(
  tx: TransaccionPrisma,
  empresaId: string,
): Promise<boolean> {
  const conAdmin = await tx.usuario.count({
    where: {
      empresa_id: empresaId,
      eliminado_en: null,
      estado: { in: ['activo', 'invitado'] },
      roles: { some: { rol: { clave: 'admin_empresa' } } },
    },
  });
  return conAdmin > 0;
}

/**
 * Nombra al admin inicial de la empresa (RN-ORG-08, P-156 #320). Si el documento ya es de alguien de
 * la empresa (por ejemplo, un trabajador de la planilla), le suma el rol admin_empresa y, si aún no se
 * activó, lo deja invitado con su correo (o con el del admin si no tenía). Si no existe, lo crea
 * invitado. Con una cuenta ya activa o bloqueada no hay nada que invitar: invitacion = null.
 * No revisa si la empresa ya tiene admin: eso lo decide el llamador (empresaTieneAdmin).
 */
export async function asignarAdminInicial(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  empresaId: string,
  admin: AdminInicial,
  origen: OrigenAdmin,
  ahora: Date,
): Promise<ResultadoAdminInicial> {
  const existente = await tx.usuario.findFirst({
    where: {
      empresa_id: empresaId,
      tipo_documento: admin.tipo_documento,
      nro_documento: admin.nro_documento,
    },
    select: {
      id: true,
      estado: true,
      email: true,
      nombres: true,
      roles: { select: { rol: { select: { clave: true } } } },
    },
  });
  if (existente !== null && existente.estado === 'inactivo') return { error: 'TRABAJADOR_DE_BAJA' };
  const repetido = await tx.usuario.count({
    where: {
      empresa_id: empresaId,
      email: admin.email,
      pin_hash: null,
      ...(existente === null ? {} : { id: { not: existente.id } }),
    },
  });
  if (repetido > 0) return { error: 'CORREO_DUPLICADO' };
  if (await correoEnLimiteEnTransaccion(tx, contexto, admin.email, existente?.id)) {
    return { error: 'CORREO_LIMITE' };
  }
  const rolAdmin = await tx.rol.findFirstOrThrow({
    where: { clave: 'admin_empresa', empresa_id: null },
    select: { id: true },
  });
  let usuario: { id: string; empresa_id: string | null; nombres: string };
  if (existente === null) {
    usuario = await tx.usuario.create({
      data: {
        empresa_id: empresaId,
        tipo_documento: admin.tipo_documento,
        nro_documento: admin.nro_documento,
        nombres: admin.nombres,
        apellido_paterno: admin.apellido_paterno,
        apellido_materno: admin.apellido_materno,
        email: admin.email,
        celular: admin.celular,
        debe_cambiar_password: false,
        estado: 'invitado',
        origen,
      },
      select: { id: true, empresa_id: true, nombres: true },
    });
    await tx.usuarioRol.create({ data: { usuario_id: usuario.id, rol_id: rolAdmin.id } });
  } else {
    if (!existente.roles.some((r) => r.rol.clave === 'admin_empresa')) {
      await tx.usuarioRol.create({ data: { usuario_id: existente.id, rol_id: rolAdmin.id } });
    }
    if (existente.estado !== 'pre_matriculado' && existente.estado !== 'invitado') {
      return { invitacion: null };
    }
    usuario = await tx.usuario.update({
      where: { id: existente.id },
      data: { email: existente.email ?? admin.email, estado: 'invitado' },
      select: { id: true, empresa_id: true, nombres: true },
    });
  }
  return {
    invitacion: {
      usuarioId: usuario.id,
      empresaId,
      nombres: usuario.nombres,
      invitacion: await emitirInvitacion(tx, usuario, null, ahora),
    },
  };
}

/** Datos de la empresa del alta manual o de la conversión de un lead (RN-ORG-08, P-136 #257). */
export interface DatosEmpresaNueva {
  aseguradora_id: string;
  /** RUC ya validado (RN-ORG-01). */
  ruc: string;
  razon_social: string;
  rubro: RubroEmpresa;
  origen: 'manual' | 'lead';
}

/**
 * Crea la empresa activa con los parámetros por defecto de la base (nota mínima 14.0, vigencia 12
 * meses, alerta 30 días). El RUC repetido lo rechaza el único de la base (409 del llamador).
 */
export async function crearEmpresa(
  tx: TransaccionPrisma,
  datos: DatosEmpresaNueva,
): Promise<{ id: string }> {
  return tx.empresa.create({
    data: {
      aseguradora_id: datos.aseguradora_id,
      ruc: datos.ruc,
      razon_social: datos.razon_social,
      rubro: datos.rubro,
      origen: datos.origen,
      estado: 'activa',
    },
    select: { id: true },
  });
}
