import { randomInt, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { hash } from '@node-rs/argon2';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import type ExcelJS from 'exceljs';
import { CARPETA_CORREOS } from './rutas.js';

/**
 * Datos de los casos CP de HU-A02 (#60). Cada escenario crea su propia Empresa Andina con
 * identificadores únicos, así los escenarios corren en paralelo y se pueden repetir sin limpiar.
 * Se escribe como dueño de las tablas (sin RLS), igual que la semilla (#54).
 */

/** Plantilla oficial publicada por la web (decisión #11). */
export const PLANTILLA_USUARIOS = resolve(
  import.meta.dirname,
  '../../apps/web/public/plantillas/plantilla-usuarios.xlsx',
);

let cliente: PrismaClient | undefined;

export function bd(): PrismaClient {
  cliente ??= crearClientePrisma(process.env.DATABASE_URL);
  return cliente;
}

export interface Andina {
  empresa: string;
  sedes: { lima: string };
  areas: { operaciones: string };
  puestos: { soldador: string; gerente: string; jefe: string };
  maria: string;
}

const ruc = (): string => `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`;
export const dniAleatorio = (): string => String(randomInt(10_000_000, 99_999_999));
export const correoUnico = (nombre: string): string =>
  `${nombre}.${randomUUID().slice(0, 8)}@andina.test`;

/** Clave con la que ingresan las cuentas de gestión de los escenarios (login real, #139). */
export const CLAVE_E2E = 'Planta2026';

/** Correo y clave de las cuentas creadas con `clave`, para iniciar sesión con el login real. */
const credenciales = new Map<string, { email: string; clave: string }>();

export function credencialesDe(usuarioId: string): { email: string; clave: string } {
  const c = credenciales.get(usuarioId);
  if (c === undefined)
    throw new Error(`El usuario ${usuarioId} no tiene correo y clave de prueba.`);
  return c;
}

async function idRol(clave: string): Promise<string> {
  return (await bd().rol.findUniqueOrThrow({ where: { clave }, select: { id: true } })).id;
}

export async function crearUsuario(
  empresa: string,
  d: {
    nombres: string;
    paterno: string;
    sede?: string | null;
    puesto?: string | null;
    email?: string | null;
    verificado?: boolean;
    contrasena?: boolean;
    /** Clave real para ingresar con el login (#59, #139); exige correo. */
    clave?: string;
    estado?: 'activo' | 'invitado';
    nroDocumento?: string;
    roles?: { clave: string; sede?: string }[];
  },
): Promise<string> {
  const u = await bd().usuario.create({
    data: {
      empresa_id: empresa,
      sede_id: d.sede ?? null,
      puesto_id: d.puesto ?? null,
      tipo_documento: 'dni',
      nro_documento: d.nroDocumento ?? dniAleatorio(),
      nombres: d.nombres,
      apellido_paterno: d.paterno,
      email: d.email ?? null,
      correo_verificado_en: d.verificado === true ? new Date() : null,
      // Hash de prueba: nadie ingresa con él; solo marca la cuenta como «con contraseña».
      password_hash:
        d.clave !== undefined
          ? await hash(d.clave)
          : d.contrasena === true
            ? '$argon2id$v=19$m=65536,t=3,p=4$e2e$e2e'
            : null,
      debe_cambiar_password: false,
      estado: d.estado ?? 'activo',
      origen: 'manual',
    },
  });
  if (d.clave !== undefined && d.email) credenciales.set(u.id, { email: d.email, clave: d.clave });
  for (const r of d.roles ?? [{ clave: 'trabajador' }]) {
    await bd().usuarioRol.create({
      data: { usuario_id: u.id, rol_id: await idRol(r.clave), sede_id: r.sede ?? null },
    });
  }
  return u.id;
}

/** Empresa Andina con Planta Lima, Operaciones, Soldador, Gerente y Jefe de planta, y María Fuentes. */
export async function crearAndina(): Promise<Andina> {
  const aseguradora = await bd().aseguradora.create({
    data: {
      razon_social: 'FeSeguros S.A.',
      ruc: ruc(),
      nombre_portal: 'Escuela de Prevención',
      dominio: `${randomUUID()}.e2e.test`,
      logo_url: 'https://feseguros.test/logo.png',
      color_primario: '#287DA1',
      estado: 'activa',
    },
  });
  const empresa = (
    await bd().empresa.create({
      data: {
        aseguradora_id: aseguradora.id,
        razon_social: 'Empresa Andina S.A.C.',
        ruc: ruc(),
        rubro: 'mineria',
        origen: 'manual',
        estado: 'activa',
      },
    })
  ).id;
  const lima = (await bd().sede.create({ data: { empresa_id: empresa, nombre: 'Planta Lima' } }))
    .id;
  const operaciones = (
    await bd().area.create({ data: { empresa_id: empresa, nombre: 'Operaciones' } })
  ).id;
  const puesto = async (nombre: string, nivel: 'operativo' | 'jefatura' | 'gerencia') =>
    (
      await bd().puesto.create({
        data: { empresa_id: empresa, nombre, nivel, alto_riesgo: nivel === 'operativo' },
      })
    ).id;
  const puestos = {
    soldador: await puesto('Soldador', 'operativo'),
    gerente: await puesto('Gerente', 'gerencia'),
    jefe: await puesto('Jefe de planta', 'jefatura'),
  };
  const maria = await crearUsuario(empresa, {
    nombres: 'María',
    paterno: 'Fuentes',
    sede: lima,
    puesto: puestos.jefe,
    email: correoUnico('maria.fuentes'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }, { clave: 'trabajador' }],
  });
  return { empresa, sedes: { lima }, areas: { operaciones }, puestos, maria };
}

/**
 * exceljs se carga al usarse: importado al inicio, el cargador de pasos de playwright-bdd falla
 * con ERR_VM_MODULE_LINK_FAILURE (módulo CommonJS dentro del cargador ESM). Por eso se carga con require.
 */
function excel(): typeof ExcelJS {
  return createRequire(import.meta.url)('exceljs') as typeof ExcelJS;
}

/** Plantilla oficial con estas filas en la hoja Usuarios (columnas de la fila 1). */
export async function plantillaConFilas(filas: readonly (readonly string[])[]): Promise<Buffer> {
  const libro = new (excel().Workbook)();
  await libro.xlsx.load(new Uint8Array(await readFile(PLANTILLA_USUARIOS)).buffer);
  const hoja = libro.getWorksheet('Usuarios');
  if (hoja === undefined) throw new Error('La plantilla no tiene la hoja Usuarios.');
  filas.forEach((fila, i) => {
    hoja.getRow(i + 2).values = [...fila];
  });
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Lee la hoja Usuarios de un Excel (p. ej. el de errores): filas de texto sin el encabezado. */
export async function leerUsuarios(contenido: Buffer): Promise<string[][]> {
  const libro = new (excel().Workbook)();
  await libro.xlsx.load(new Uint8Array(contenido).buffer);
  const hoja = libro.getWorksheet('Usuarios');
  const filas: string[][] = [];
  hoja?.eachRow((fila, numero) => {
    if (numero === 1) return;
    const valores: string[] = [];
    fila.eachCell({ includeEmpty: true }, (celda) => valores.push(celda.text));
    filas.push(valores);
  });
  return filas;
}

interface CorreoGuardado {
  para: string[];
  asunto: string;
  texto: string;
}

/** Correos que la API local guardó para esa dirección. */
export async function correosPara(direccion: string): Promise<CorreoGuardado[]> {
  const archivos = await readdir(CARPETA_CORREOS).catch(() => [] as string[]);
  const correos: CorreoGuardado[] = [];
  for (const archivo of archivos.filter((a) => a.endsWith('.json'))) {
    const correo = JSON.parse(
      await readFile(join(CARPETA_CORREOS, archivo), 'utf8'),
    ) as CorreoGuardado;
    if (correo.para.includes(direccion)) correos.push(correo);
  }
  return correos;
}
