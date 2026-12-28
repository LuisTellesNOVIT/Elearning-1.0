import { randomInt } from 'node:crypto';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import type { RolSistema } from '@novit/reglas';
import { hashArgon2 } from '../src/acceso/criptografia.js';

/**
 * Datos de prueba de las pruebas de acceso contra PostgreSQL (#59). Se crean como dueño de las
 * tablas, con RUC, documentos y correos aleatorios para no chocar con otras pruebas ni con los
 * casos CP de e2e, que usan la misma base en la CI.
 */
export const URL_PRUEBAS = process.env.DATABASE_URL_PRUEBAS;

export function clienteDuenio(): PrismaClient {
  return crearClientePrisma(URL_PRUEBAS);
}

const digitos = (n: number): string => Array.from({ length: n }, () => randomInt(0, 10)).join('');

/** DNI aleatorio que empieza en 7, distinto de los DNI de los casos CP (4…). */
export const dniAleatorio = (): string => `7${digitos(7)}`;

export async function crearEmpresa(
  bd: PrismaClient,
  nombre = 'Empresa Andina S.A.C.',
): Promise<{ aseguradoraId: string; empresaId: string; sedeId: string }> {
  const sufijo = digitos(9);
  const aseguradora = await bd.aseguradora.create({
    data: {
      razon_social: 'FeSeguros S.A.',
      ruc: `20${sufijo}`,
      nombre_portal: 'Escuela de Prevención',
      dominio: `escuela-${sufijo}.prueba.pe`,
      logo_url: '/marca/feseguros-logo.png',
      color_primario: '#287DA1',
      estado: 'activa',
    },
  });
  const empresa = await bd.empresa.create({
    data: {
      aseguradora_id: aseguradora.id,
      razon_social: nombre,
      ruc: `10${digitos(9)}`,
      rubro: 'mineria',
      origen: 'manual',
      estado: 'activa',
    },
  });
  const sede = await bd.sede.create({ data: { empresa_id: empresa.id, nombre: 'Planta Lima' } });
  return { aseguradoraId: aseguradora.id, empresaId: empresa.id, sedeId: sede.id };
}

export interface CuentaPrueba {
  id: string;
  dni: string;
  email: string | null;
  password: string;
}

export async function crearCuenta(
  bd: PrismaClient,
  opciones: {
    empresaId: string | null;
    aseguradoraId?: string | null;
    rol: RolSistema;
    sedeId?: string | null;
    dni?: string;
    email?: string | null;
    password?: string;
    debeCambiar?: boolean;
    nombres?: string;
  },
): Promise<CuentaPrueba> {
  const dni = opciones.dni ?? dniAleatorio();
  const password = opciones.password ?? 'Planta2026';
  const email =
    opciones.email === undefined ? `prueba.${dni}.${digitos(4)}@andina.pe` : opciones.email;
  const usuario = await bd.usuario.create({
    data: {
      empresa_id: opciones.empresaId,
      aseguradora_id: opciones.aseguradoraId ?? null,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres: opciones.nombres ?? 'Rosa',
      apellido_paterno: 'Quispe',
      apellido_materno: 'Mamani',
      email,
      password_hash: await hashArgon2(password),
      debe_cambiar_password: opciones.debeCambiar ?? false,
      estado: 'activo',
      origen: 'manual',
    },
  });
  const rol = await bd.rol.findUniqueOrThrow({ where: { clave: opciones.rol } });
  await bd.usuarioRol.create({
    data: {
      usuario_id: usuario.id,
      rol_id: rol.id,
      sede_id: opciones.rol === 'supervisor' ? (opciones.sedeId ?? null) : null,
    },
  });
  return { id: usuario.id, dni, email, password };
}

/** T-173 (#626): clave de la aseguradora, para la cabecera X-Marca con la que trabaja el superadmin. */
export async function claveDeMarca(bd: PrismaClient, aseguradoraId: string): Promise<string> {
  const { clave } = await bd.aseguradora.findUniqueOrThrow({ where: { id: aseguradoraId } });
  return clave;
}
