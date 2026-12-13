import { randomBytes, createHash } from 'node:crypto';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  type ContextoRls,
  type TransaccionPrisma,
} from '@novit/db';
import {
  MAXIMO_CUENTAS_POR_CORREO,
  MENSAJE_CORREO_DUPLICADO,
  MENSAJE_DOCUMENTO_DUPLICADO,
  type NivelPuesto,
  normalizarApellido,
  normalizarDocumento,
  normalizarNombres,
  type RolNormalizado,
  type RolSolicitado,
  type TipoDocumento,
  VIGENCIA_INVITACION_DIAS,
  validarContacto,
  validarRoles,
} from '@novit/reglas';
import type { ErrorDeCampo } from '../comun/error-api.js';

/** Datos de un alta, tal como llegan del formulario o de una fila del Excel. */
export interface EntradaAlta {
  tipo_documento: TipoDocumento;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno?: string | null;
  email?: string | null;
  celular?: string | null;
  acepta_whatsapp?: boolean;
  roles?: RolSolicitado[];
}

/** Datos ya validados y normalizados, listos para guardar. */
export interface AltaValidada {
  tipo_documento: TipoDocumento;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  acepta_whatsapp: boolean;
  roles: RolNormalizado[];
}

/** Mensajes que la especificación no fija (pregunta funcional de HU-A02, #60). */
export const MENSAJE_ELIGE_SEDE = 'Elige una sede de la empresa.';
export const MENSAJE_ELIGE_PUESTO = 'Elige un puesto de la empresa.';
export const MENSAJE_ELIGE_AREA = 'Elige un área de la empresa.';

/**
 * RN-USR-01 a RN-USR-04 y roles (RN-USR-08, decisiones #38 y #58) para el alta individual y para
 * cada fila de la importación (RN-USR-07: «mismas validaciones que el alta individual»). Devuelve
 * todos los errores por campo a la vez.
 */
export function validarAlta(
  entrada: EntradaAlta,
  nivelPuesto: NivelPuesto | null,
): { datos: AltaValidada | null; errores: ErrorDeCampo[] } {
  const errores: ErrorDeCampo[] = [];
  const campo = <T>(
    nombre: string,
    r: { ok: true; valor: T } | { ok: false; error: { regla: string; mensaje: string } },
  ): T | null => {
    if (r.ok) return r.valor;
    errores.push({ campo: nombre, codigo: r.error.regla, mensaje: r.error.mensaje });
    return null;
  };

  const nro = campo(
    'nro_documento',
    normalizarDocumento(entrada.tipo_documento, entrada.nro_documento),
  );
  const nombres = campo('nombres', normalizarNombres(entrada.nombres));
  const paterno = campo('apellido_paterno', normalizarApellido(entrada.apellido_paterno));
  const maternoTexto = (entrada.apellido_materno ?? '').trim();
  const materno =
    maternoTexto === '' ? null : campo('apellido_materno', normalizarApellido(maternoTexto));

  const rolesPedidos = entrada.roles ?? [{ clave: 'trabajador' }];
  const roles = validarRoles(rolesPedidos, false);
  if (!roles.ok)
    errores.push({ campo: 'roles', codigo: roles.error.regla, mensaje: roles.error.mensaje });

  let contacto: { email: string | null; celular: string | null } | null = null;
  if (nivelPuesto !== null) {
    const c = validarContacto({
      email: entrada.email,
      celular: entrada.celular,
      nivel: nivelPuesto,
      roles: rolesPedidos.map((r) => r.clave),
    });
    for (const e of c.errores)
      errores.push({ campo: e.campo, codigo: e.regla, mensaje: e.mensaje });
    if (c.ok) contacto = c.valor;
  }

  if (
    errores.length > 0 ||
    nro === null ||
    nombres === null ||
    paterno === null ||
    contacto === null ||
    !roles.ok
  ) {
    return { datos: null, errores };
  }
  return {
    datos: {
      tipo_documento: entrada.tipo_documento,
      nro_documento: nro,
      nombres,
      apellido_paterno: paterno,
      apellido_materno: materno,
      email: contacto.email,
      celular: contacto.celular,
      acepta_whatsapp: entrada.acepta_whatsapp === true,
      roles: roles.valor,
    },
    errores,
  };
}

/** ¿El rol de la validación es «sin permiso» (admin_aseguradora o superadmin pedidos)? */
export function esRolSinPermiso(roles: readonly RolSolicitado[] | undefined): boolean {
  const r = validarRoles(roles ?? [{ clave: 'trabajador' }], true);
  return !r.ok && r.error.codigo === 'SIN_PERMISO';
}

/**
 * RN-USR-01 (decisiones #4 y #118): documento repetido en la empresa → 409 CONFLICTO.
 * Decisión #116: correo repetido en la empresa entre cuentas con contraseña → 409 CONFLICTO.
 * La transacción corre con la RLS de la empresa: solo ve sus usuarios.
 */
export async function conflictoEnEmpresa(
  tx: TransaccionPrisma,
  empresaId: string,
  datos: { tipo_documento?: TipoDocumento; nro_documento?: string; email: string | null },
  excepto?: string,
): Promise<{ campo: string; mensaje: string } | null> {
  const otro = excepto === undefined ? {} : { id: { not: excepto } };
  if (datos.tipo_documento !== undefined && datos.nro_documento !== undefined) {
    const doc = await tx.usuario.count({
      where: {
        empresa_id: empresaId,
        tipo_documento: datos.tipo_documento,
        nro_documento: datos.nro_documento,
        ...otro,
      },
    });
    if (doc > 0) return { campo: 'nro_documento', mensaje: MENSAJE_DOCUMENTO_DUPLICADO };
  }
  if (datos.email !== null) {
    const correo = await tx.usuario.count({
      where: { empresa_id: empresaId, email: datos.email, pin_hash: null, ...otro },
    });
    if (correo > 0) return { campo: 'email', mensaje: MENSAJE_CORREO_DUPLICADO };
  }
  return null;
}

/**
 * RN-ACT-05 y RN-USR-03 (decisión #117): un correo puede estar como máximo en 2 cuentas de toda la
 * plataforma, con contraseña o con PIN. Se cuenta con el contexto del sistema (todas las empresas).
 */
/**
 * Decisión #117 dentro de la transacción del alta o de la edición (#143, B7). Un candado por correo
 * (pg_advisory_xact_lock) pone en fila a las altas simultáneas con el mismo correo hasta que la
 * primera confirme; el conteo se hace con el contexto del sistema, porque abarca toda la
 * plataforma, y después la transacción vuelve al contexto de quien la abrió. true si ya hay 2.
 */
export async function correoEnLimiteEnTransaccion(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  email: string | null,
  excepto?: string,
): Promise<boolean> {
  if (email === null) return false;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`correo-limite:${email}`}))`;
  await aplicarAlcance(tx, CONTEXTO_SISTEMA);
  try {
    return await correoEnLimite(tx, email, excepto);
  } finally {
    await aplicarAlcance(tx, contexto);
  }
}

export async function correoEnLimite(
  txSistema: TransaccionPrisma,
  email: string | null,
  excepto?: string,
): Promise<boolean> {
  if (email === null) return false;
  const cuentas = await txSistema.usuario.count({
    where: {
      email,
      eliminado_en: null,
      ...(excepto === undefined ? {} : { id: { not: excepto } }),
    },
  });
  return cuentas >= MAXIMO_CUENTAS_POR_CORREO;
}

// ── Invitación (RN-USR-05, RN-SEG-13, decisión #115) ────────────────────────

export interface InvitacionEmitida {
  token: string;
  expira_en: Date;
  /** Fila de token_acceso emitida (para deshacerla si no se puede encolar el correo, #149). */
  id: string;
  /** Invitaciones pendientes que esta anuló (para devolverlas a vigentes si se deshace, #149). */
  anuladas: string[];
}

/** SHA-256 del token: lo único que se guarda (decisión #115). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Emite una invitación de 7 días: anula las pendientes del usuario (solo vale la última) y guarda el
 * hash de un token aleatorio de 256 bits. `emitidoPor` es el admin que la reenvió o copió; nulo en el
 * alta, que la emite el sistema.
 */
export async function emitirInvitacion(
  tx: TransaccionPrisma,
  usuario: { id: string; empresa_id: string | null },
  emitidoPor: string | null,
  ahora: Date = new Date(),
): Promise<InvitacionEmitida> {
  const pendientes = await tx.tokenAcceso.findMany({
    where: { usuario_id: usuario.id, tipo: 'invitacion', usado_en: null, anulado_en: null },
    select: { id: true },
  });
  const anuladas = pendientes.map((t) => t.id);
  if (anuladas.length > 0) {
    await tx.tokenAcceso.updateMany({
      where: { id: { in: anuladas } },
      data: { anulado_en: ahora },
    });
  }
  const token = randomBytes(32).toString('base64url');
  const expira_en = new Date(ahora.getTime() + VIGENCIA_INVITACION_DIAS * 24 * 60 * 60 * 1000);
  const fila = await tx.tokenAcceso.create({
    data: {
      usuario_id: usuario.id,
      empresa_id: usuario.empresa_id,
      tipo: 'invitacion',
      token_hash: hashToken(token),
      expira_en,
      emitido_por: emitidoPor,
    },
    select: { id: true },
  });
  return { token, expira_en, id: fila.id, anuladas };
}

/** Enlace de activación de la invitación en la web (lo atiende POST /auth/activar, HU-T01 #59). */
export function enlaceInvitacion(webOrigen: string, token: string): string {
  return `${webOrigen.replace(/\/$/, '')}/activar/${token}`;
}
