import { asegurarAutomatizacionesBase, type ContextoRls, type TransaccionPrisma } from '@novit/db';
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
 * P-160 (#330): la persona ya tenía cuenta con contraseña en la empresa. Solo recibe el rol y un
 * aviso por correo, que el llamador envía después de confirmar la transacción.
 */
export interface AvisoAdmin {
  usuarioId: string;
  empresaId: string;
  nombres: string;
}

/**
 * Por qué no se pudo nombrar al admin:
 * - TRABAJADOR_DE_BAJA: el documento es de alguien dado de baja en la empresa (RN-USR-06).
 * - CORREO_DUPLICADO: el correo ya es de otra cuenta con contraseña de la empresa (decisión #116).
 * - CORREO_LIMITE: el correo ya está en 2 cuentas de la plataforma (RN-ACT-05, decisión #117).
 */
export type ErrorAdminInicial = 'TRABAJADOR_DE_BAJA' | 'CORREO_DUPLICADO' | 'CORREO_LIMITE';

/** Lo que cambió, para deshacerlo si no se puede encolar el correo (#149). */
export interface CambiosAdminInicial {
  /** La cuenta se creó ahora. */
  creado: boolean;
  /** A una cuenta que ya existía se le sumó el rol admin_empresa. */
  rolAgregado: boolean;
  /** A una cuenta que ya existía y no tenía correo se le puso el del formulario. */
  correoAsignado: boolean;
}

export type ResultadoAdminInicial =
  | ({
      invitacion: InvitacionAdmin | null;
      aviso: AvisoAdmin | null;
      usuarioId: string;
    } & CambiosAdminInicial)
  | { error: ErrorAdminInicial };

/**
 * ¿La empresa ya tiene un admin_empresa activo o invitado? (RN-ORG-08, P-122 #221, P-156 #320)
 * P-160 (#330): una cuenta pre_matriculada a la que se nombró admin conserva su estado y espera su
 * enlace de invitación; mientras ese enlace siga vigente cuenta como «invitado».
 */
export async function empresaTieneAdmin(
  tx: TransaccionPrisma,
  empresaId: string,
  ahora: Date = new Date(),
): Promise<boolean> {
  const conAdmin = await tx.usuario.count({
    where: {
      empresa_id: empresaId,
      eliminado_en: null,
      roles: { some: { rol: { clave: 'admin_empresa' } } },
      OR: [
        { estado: { in: ['activo', 'invitado', 'bloqueado'] } },
        {
          estado: 'pre_matriculado',
          tokens_acceso: {
            some: {
              tipo: 'invitacion',
              usado_en: null,
              anulado_en: null,
              expira_en: { gt: ahora },
            },
          },
        },
      ],
    },
  });
  return conAdmin > 0;
}

/**
 * Nombra al admin inicial de la empresa (RN-ORG-08, P-156 #320, P-160 #330).
 * - Si el documento no existe en la empresa, crea la cuenta invitada con el rol admin_empresa.
 * - Si ya es de alguien de la empresa (por ejemplo, un trabajador de la planilla), le suma el rol
 *   admin_empresa a su misma cuenta, que conserva su estado y su historial (P-160):
 *   - sin contraseña (pre_matriculado, invitado o con PIN): emite un enlace de tipo invitacion de 7
 *     días; con él define su contraseña en POST /auth/activar. Si no tenía correo, queda el del
 *     formulario.
 *   - con contraseña: no hay nada que invitar; recibe un aviso por correo.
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
      password_hash: true,
      eliminado_en: true,
      roles: { select: { rol: { select: { clave: true } } } },
    },
  });
  if (existente !== null && (existente.estado === 'inactivo' || existente.eliminado_en !== null)) {
    return { error: 'TRABAJADOR_DE_BAJA' };
  }
  // El correo que tendrá la cuenta: el suyo si ya tenía uno (lo verificó al activarse), si no el
  // del formulario.
  const correo = existente?.email ?? admin.email;
  const repetido = await tx.usuario.count({
    where: {
      empresa_id: empresaId,
      email: correo,
      pin_hash: null,
      ...(existente === null ? {} : { id: { not: existente.id } }),
    },
  });
  if (repetido > 0) return { error: 'CORREO_DUPLICADO' };
  if (await correoEnLimiteEnTransaccion(tx, contexto, correo, existente?.id)) {
    return { error: 'CORREO_LIMITE' };
  }
  const rolAdmin = await tx.rol.findFirstOrThrow({
    where: { clave: 'admin_empresa', empresa_id: null },
    select: { id: true },
  });
  let usuario: { id: string; empresa_id: string | null; nombres: string };
  const cambios: CambiosAdminInicial = { creado: false, rolAgregado: false, correoAsignado: false };
  if (existente === null) {
    cambios.creado = true;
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
      cambios.rolAgregado = true;
    }
    if (existente.password_hash !== null) {
      return {
        invitacion: null,
        aviso: { usuarioId: existente.id, empresaId, nombres: existente.nombres },
        usuarioId: existente.id,
        ...cambios,
      };
    }
    cambios.correoAsignado = existente.email === null;
    // P-160: la cuenta conserva su estado (08 no tiene pre_matriculado → invitado).
    usuario =
      existente.email === null
        ? await tx.usuario.update({
            where: { id: existente.id },
            data: { email: correo },
            select: { id: true, empresa_id: true, nombres: true },
          })
        : { id: existente.id, empresa_id: empresaId, nombres: existente.nombres };
  }
  return {
    invitacion: {
      usuarioId: usuario.id,
      empresaId,
      nombres: usuario.nombres,
      invitacion: await emitirInvitacion(tx, usuario, null, ahora),
    },
    aviso: null,
    usuarioId: usuario.id,
    ...cambios,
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
  const empresa = await tx.empresa.create({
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
  // T-135 (#562): cada empresa empieza con las automatizaciones del catálogo.
  await asegurarAutomatizacionesBase(tx, new Date(), [empresa.id]);
  return empresa;
}
