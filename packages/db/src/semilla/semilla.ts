// Carga de los datos semilla de la etapa 0 (issue #54). Idempotente: cada fila se busca por su clave
// natural (RUC, nombre en la empresa, documento en la empresa, rol del usuario) y se crea o se pone al
// día; correr la carga dos veces deja la base igual. No borra nada que la semilla no haya creado.

import { hash, verify } from '@node-rs/argon2';
import type { Prisma, UsuarioEstado } from '../generado/client.js';
import {
  ASEGURADORA,
  CLAVE_PRUEBAS,
  CUENTAS,
  EMPRESA,
  PUESTOS,
  SEDES,
  TRABAJADORES,
  correoDePrueba,
  type CuentaSemilla,
  type RolSemilla,
} from './datos-etapa-0.js';

export type ClienteTransaccion = Prisma.TransactionClient;

/** Entornos en los que se permite cargar la semilla. Nunca en producción. */
const ENTORNOS_PERMITIDOS = ['local', 'pruebas'] as const;

/**
 * Falla si el entorno no permite datos de prueba. Exige APP_ENTORNO local o pruebas (`.env.example`)
 * y rechaza el despliegue de producción de Vercel aunque APP_ENTORNO diga otra cosa.
 */
export function verificarEntornoSemilla(entorno: NodeJS.ProcessEnv): void {
  const app = entorno.APP_ENTORNO?.trim() ?? '';
  if (!(ENTORNOS_PERMITIDOS as readonly string[]).includes(app)) {
    throw new Error(
      `La semilla solo se carga con APP_ENTORNO=local o APP_ENTORNO=pruebas (valor actual: «${app || 'vacío'}»). Nunca en producción.`,
    );
  }
  if (entorno.VERCEL_ENV === 'production') {
    throw new Error('La semilla no se carga en el despliegue de producción de Vercel.');
  }
}

/**
 * Riesgo conocido de la semilla (#143, hallazgo B4 de la revisión de calidad de la etapa 0): el
 * superadmin queda con la clave de prueba, que está en `.env.example`, y sin app autenticadora. En
 * su primer ingreso la API le muestra el QR para registrarla (decisión #7): quien ingrese primero
 * con esa clave registra su propia app y entra a la consola. Por eso la semilla solo corre con
 * APP_ENTORNO local o pruebas y nunca en producción (verificarEntornoSemilla). Volver a cargarla no
 * borra la app ya registrada. La carga imprime este aviso.
 */
export function avisoSuperadminSemilla(): string {
  const superadmin = CUENTAS.find((c) => c.rol === 'superadmin');
  return (
    `Aviso: el superadmin de la semilla (${superadmin?.nro_documento ?? ''}, ${superadmin?.email ?? ''}) ` +
    'queda con la clave de prueba y sin app autenticadora; quien ingrese primero registra la suya. ' +
    'Si una API publicada (por ejemplo, una vista previa de Vercel) usa esta base, ingresa tú primero ' +
    'como superadmin y registra la app, o cambia esa clave.'
  );
}

/**
 * Hash argon2id (RN-SEG-02). Usa los valores por defecto de la librería: argon2id, 19 MiB y 2 pasadas
 * (mínimo de OWASP). La prueba de integración comprueba que el hash empiece por `$argon2id$`.
 */
export function hashClave(clave: string): Promise<string> {
  return hash(clave);
}

/** true si el hash guardado corresponde a la clave de prueba. Un hash que no es argon2 cuenta como distinto. */
async function esClaveDePrueba(hashGuardado: string): Promise<boolean> {
  try {
    return await verify(hashGuardado, CLAVE_PRUEBAS);
  } catch {
    return false;
  }
}

export interface ResumenSemilla {
  aseguradoras: number;
  empresas: number;
  sedes: number;
  puestos: number;
  trabajadores: number;
  cuentas_de_gestion: number;
}

export interface PersonaACargar {
  empresa_id: string | null;
  aseguradora_id: string | null;
  sede_id: string | null;
  puesto_id: string | null;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string;
  origen: 'importacion' | 'emifast' | 'manual';
  rol: 'trabajador' | RolSemilla;
  /**
   * usuario_rol.sede_id de cada fila del rol: obligatorio para el supervisor (RN-SEG-08), que puede
   * tener una fila por sede (P-154 #316); `[null]` para los demás roles.
   */
  sedes_del_rol: readonly (string | null)[];
}

/**
 * Carga FeSeguros, Empresa Andina, sus 4 sedes, 14 puestos, 48 trabajadores y las cuentas de gestión.
 * Debe correr dentro de una transacción: si algo falla, no queda nada a medias.
 */
export async function cargarSemillaEtapa0(tx: ClienteTransaccion): Promise<ResumenSemilla> {
  const aseguradora = await tx.aseguradora.upsert({
    where: { ruc: ASEGURADORA.ruc },
    create: { ...ASEGURADORA, estado: 'activa' },
    update: { ...ASEGURADORA, estado: 'activa' },
  });

  const datosEmpresa = {
    ...EMPRESA,
    aseguradora_id: aseguradora.id,
    origen: 'emifast',
    estado: 'activa',
    eliminado_en: null,
  } as const;
  const empresa = await tx.empresa.upsert({
    where: { ruc: EMPRESA.ruc },
    create: datosEmpresa,
    update: datosEmpresa,
  });

  const sedes = new Map<string, string>();
  for (const sede of SEDES) {
    const id = await idPorNombre(tx, 'sede', empresa.id, sede.nombre);
    const datos = { nombre: sede.nombre, region: sede.region, activa: true, eliminado_en: null };
    const fila =
      id === null
        ? await tx.sede.create({ data: { ...datos, empresa_id: empresa.id } })
        : await tx.sede.update({ where: { id }, data: datos });
    sedes.set(sede.nombre, fila.id);
  }

  const puestos = new Map<string, string>();
  for (const puesto of PUESTOS) {
    const id = await idPorNombre(tx, 'puesto', empresa.id, puesto.nombre);
    const fila =
      id === null
        ? await tx.puesto.create({ data: { ...puesto, empresa_id: empresa.id } })
        : await tx.puesto.update({ where: { id }, data: puesto });
    puestos.set(puesto.nombre, fila.id);
  }

  const buscar = (mapa: Map<string, string>, nombre: string | undefined, que: string) => {
    if (nombre === undefined) return null;
    const id = mapa.get(nombre);
    if (id === undefined)
      throw new Error(`La semilla usa ${que} «${nombre}», que no está definido.`);
    return id;
  };

  const personas: PersonaACargar[] = [
    ...TRABAJADORES.map((t): PersonaACargar => ({
      empresa_id: empresa.id,
      aseguradora_id: null,
      sede_id: buscar(sedes, t.sede, 'la sede'),
      puesto_id: buscar(puestos, t.puesto, 'el puesto'),
      nro_documento: t.nro_documento,
      nombres: t.nombres,
      apellido_paterno: t.apellido_paterno,
      apellido_materno: t.apellido_materno ?? null,
      email: correoDePrueba(t.nombres, t.apellido_paterno),
      origen: 'importacion',
      rol: 'trabajador',
      sedes_del_rol: [null],
    })),
    ...CUENTAS.map((c) => cuentaACargar(c, empresa.id, aseguradora.id, sedes, puestos, buscar)),
  ];

  for (const persona of personas) await cargarPersona(tx, persona);

  return {
    aseguradoras: 1,
    empresas: 1,
    sedes: sedes.size,
    puestos: puestos.size,
    trabajadores: TRABAJADORES.length,
    cuentas_de_gestion: CUENTAS.length,
  };
}

function cuentaACargar(
  cuenta: CuentaSemilla,
  empresaId: string,
  aseguradoraId: string,
  sedes: Map<string, string>,
  puestos: Map<string, string>,
  buscar: (mapa: Map<string, string>, nombre: string | undefined, que: string) => string | null,
): PersonaACargar {
  const deEmpresa = cuenta.rol === 'admin_empresa' || cuenta.rol === 'supervisor';
  const sedeId = buscar(sedes, cuenta.sede, 'la sede');
  return {
    // empresa_id nulo solo para superadmin y admin_aseguradora (03-modelo-de-datos.md).
    empresa_id: deEmpresa ? empresaId : null,
    aseguradora_id: cuenta.rol === 'admin_aseguradora' ? aseguradoraId : null,
    sede_id: sedeId,
    puesto_id: buscar(puestos, cuenta.puesto, 'el puesto'),
    nro_documento: cuenta.nro_documento,
    nombres: cuenta.nombres,
    apellido_paterno: cuenta.apellido_paterno,
    apellido_materno: cuenta.apellido_materno ?? null,
    email: cuenta.email,
    // La admin inicial de Empresa Andina llega con la empresa desde Emifast (07-api-rest.md).
    origen: cuenta.rol === 'admin_empresa' ? 'emifast' : 'manual',
    rol: cuenta.rol,
    sedes_del_rol:
      cuenta.rol !== 'supervisor'
        ? [null]
        : cuenta.sedes_supervisadas === undefined
          ? [sedeId]
          : cuenta.sedes_supervisadas.map((s) => buscar(sedes, s, 'la sede')),
  };
}

/** Busca por nombre con el mismo criterio del índice único de RN-ORG-04 (sin mayúsculas ni tildes). */
async function idPorNombre(
  tx: ClienteTransaccion,
  tabla: 'sede' | 'puesto',
  empresaId: string,
  nombre: string,
): Promise<string | null> {
  const filas =
    tabla === 'sede'
      ? await tx.$queryRaw<{ id: string }[]>`
          SELECT id::text FROM sede
          WHERE empresa_id = ${empresaId}::uuid AND lower(sin_tildes(nombre)) = lower(sin_tildes(${nombre}))`
      : await tx.$queryRaw<{ id: string }[]>`
          SELECT id::text FROM puesto
          WHERE empresa_id = ${empresaId}::uuid AND lower(sin_tildes(nombre)) = lower(sin_tildes(${nombre}))`;
  return filas[0]?.id ?? null;
}

export async function cargarPersona(tx: ClienteTransaccion, p: PersonaACargar): Promise<void> {
  const existente = await tx.usuario.findFirst({
    where: { empresa_id: p.empresa_id, tipo_documento: 'dni', nro_documento: p.nro_documento },
    select: { id: true, password_hash: true },
  });

  // Rehacer el hash solo si la clave guardada ya no es la de prueba: así la segunda carga no cambia nada.
  const hashVigente =
    existente?.password_hash != null && (await esClaveDePrueba(existente.password_hash))
      ? existente.password_hash
      : await hashClave(CLAVE_PRUEBAS);

  const estado: UsuarioEstado = 'activo';
  const datos = {
    empresa_id: p.empresa_id,
    aseguradora_id: p.aseguradora_id,
    sede_id: p.sede_id,
    puesto_id: p.puesto_id,
    tipo_documento: 'dni',
    nro_documento: p.nro_documento,
    nombres: p.nombres,
    apellido_paterno: p.apellido_paterno,
    apellido_materno: p.apellido_materno,
    email: p.email,
    password_hash: hashVigente,
    pin_hash: null,
    debe_cambiar_password: false,
    estado,
    origen: p.origen,
    intentos_fallidos: 0,
    bloqueado_hasta: null,
    eliminado_en: null,
  } as const;

  const usuario =
    existente === null
      ? await tx.usuario.create({ data: datos, select: { id: true } })
      : await tx.usuario.update({ where: { id: existente.id }, data: datos, select: { id: true } });

  const rol = await tx.rol.findUniqueOrThrow({ where: { clave: p.rol }, select: { id: true } });
  // Una fila por sede del rol; la segunda carga reutiliza las filas y no duplica nada.
  const asignados = await tx.usuarioRol.findMany({
    where: { usuario_id: usuario.id, rol_id: rol.id },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  for (const [i, sedeId] of p.sedes_del_rol.entries()) {
    const asignado = asignados[i];
    if (asignado === undefined) {
      await tx.usuarioRol.create({
        data: { usuario_id: usuario.id, rol_id: rol.id, sede_id: sedeId },
      });
    } else {
      await tx.usuarioRol.update({
        where: { id: asignado.id },
        data: { sede_id: sedeId, aprueba_activacion: false },
      });
    }
  }
  const sobrantes = asignados.slice(p.sedes_del_rol.length).map((a) => a.id);
  if (sobrantes.length > 0) await tx.usuarioRol.deleteMany({ where: { id: { in: sobrantes } } });
}
