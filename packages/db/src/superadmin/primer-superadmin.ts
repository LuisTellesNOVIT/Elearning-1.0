import {
  esTipoDocumento,
  MAXIMO_CUENTAS_POR_CORREO,
  MENSAJE_CORREO_LIMITE,
  normalizarApellido,
  normalizarCorreo,
  normalizarDocumento,
  normalizarNombres,
  type Resultado,
  TIPOS_DOCUMENTO,
  type TipoDocumento,
} from '@novit/reglas';
import { aplicarAlcance, CONTEXTO_SISTEMA, type TransaccionPrisma } from '../alcance.js';
import { registrarAuditoria } from '../auditoria.js';
import type { PrismaClient } from '../generado/client.js';
import { emitirInvitacion, enlaceInvitacion } from '../invitacion.js';

// T-46 (#313): alta del primer superadmin en producción, sin la semilla (que está bloqueada en
// producción porque sus claves son públicas). NOVIT lo ejecuta desde su terminal con el
// DATABASE_URL de producción. Crea la cuenta «invitado» con rol superadmin y una invitación de
// 7 días (RN-USR-05); la persona define su contraseña en /activar/{token} (POST /auth/activar, #306).
// Se niega si ya hay un superadmin activo o invitado: los siguientes se crean desde la aplicación.

/** Acción de auditoría: la misma del alta de usuarios, con `metodo: 'comando'` en `despues`. */
export const ACCION_ALTA_SUPERADMIN = 'usuario.crear';
export const METODO_COMANDO = 'comando';

export const MENSAJE_YA_HAY_SUPERADMIN =
  'Ya existe un superadmin activo o invitado. Los siguientes superadmin se crean desde la aplicación.';
export const MENSAJE_DOCUMENTO_EN_USO =
  'Ya existe una cuenta de plataforma (sin empresa) con ese documento.';
export const MENSAJE_CORREO_EN_USO =
  'Ya existe una cuenta de plataforma (sin empresa) con ese correo.';
export const MENSAJE_WEB_ORIGEN =
  'Indica en --web-origen la dirección de la web con https, sin ruta (p. ej. https://novit-learning.vercel.app).';
export const MENSAJE_TIPO_DOCUMENTO = `El tipo de documento debe ser ${TIPOS_DOCUMENTO.join(', ')}.`;

// P-171 (#371, T-67 #387): `--reemitir` vuelve a emitir el enlace del único superadmin invitado
// cuando venció sin usarse y no hay ningún superadmin activo que pueda reenviarlo desde «Equipo».

/** Acción de auditoría del reenvío: la misma de «Reenviar invitación», con `metodo: 'comando'`. */
export const ACCION_REENVIO_SUPERADMIN = 'usuario.reenviar_invitacion';

export const MENSAJE_REEMITIR_SOLO_WEB =
  'Con --reemitir solo se indica --web-origen: no cambia los datos de la persona.';
export const MENSAJE_REEMITIR_HAY_ACTIVO =
  'Ya hay un superadmin activo: que reenvíe la invitación desde «Equipo».';
export const MENSAJE_REEMITIR_SIN_INVITADO =
  'No hay ningún superadmin invitado: ejecuta el comando sin --reemitir para crear el primero.';
export const MENSAJE_REEMITIR_VARIOS_INVITADOS =
  'Hay más de un superadmin invitado: el comando solo reemite el enlace cuando hay uno.';
export const MENSAJE_REEMITIR_ENLACE_VIGENTE =
  'El enlace del superadmin invitado sigue vigente: úsalo antes de que venza.';

/** Argumentos del comando, en el orden en que se muestran en la ayuda. */
export const ARGUMENTOS = [
  'tipo-documento',
  'documento',
  'nombres',
  'apellido-paterno',
  'apellido-materno',
  'correo',
  'web-origen',
] as const;
type Argumento = (typeof ARGUMENTOS)[number];
const OBLIGATORIOS: readonly Argumento[] = [
  'tipo-documento',
  'documento',
  'nombres',
  'apellido-paterno',
  'correo',
  'web-origen',
];

export const AYUDA = [
  'Uso:',
  '  pnpm --filter @novit/db run crear-superadmin -- \\',
  '    --tipo-documento dni --documento 40123456 \\',
  '    --nombres "Carla" --apellido-paterno "Medina" --apellido-materno "Soto" \\',
  '    --correo carla.medina@novit.pe --web-origen https://novit-learning.vercel.app',
  '',
  'Usa la base de la variable DATABASE_URL de tu terminal (no lee el archivo .env).',
  '--apellido-materno es opcional. --tipo-documento: dni, ce o pasaporte.',
  '',
  'Si el enlace del único superadmin invitado venció sin usarse (y no hay superadmin activo):',
  '  pnpm --filter @novit/db run crear-superadmin -- --reemitir \\',
  '    --web-origen https://novit-learning.vercel.app',
].join('\n');

/** Error del comando: mensajes en español para la consola. Nada se escribió en la base. */
export class ErrorPrimerSuperadmin extends Error {
  constructor(readonly errores: readonly string[]) {
    super(errores.join('\n'));
    this.name = 'ErrorPrimerSuperadmin';
  }
}

export interface DatosPrimerSuperadmin {
  tipo_documento: TipoDocumento;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string;
  web_origen: string;
}

/**
 * Lee `--clave valor` y `--clave=valor`. Ignora el `--` que pnpm puede dejar pasar. Devuelve
 * `ayuda: true` con `--ayuda` o `--help`.
 */
export function analizarArgumentos(argv: readonly string[]): {
  valores: Partial<Record<Argumento, string>>;
  ayuda: boolean;
  reemitir: boolean;
} {
  const valores: Partial<Record<Argumento, string>> = {};
  const errores: string[] = [];
  let ayuda = false;
  let reemitir = false;
  for (let i = 0; i < argv.length; i++) {
    const actual = argv[i] ?? '';
    if (actual === '--') continue;
    if (actual === '--ayuda' || actual === '--help' || actual === '-h') {
      ayuda = true;
      continue;
    }
    if (actual === '--reemitir' || actual.startsWith('--reemitir=')) {
      // P-171: opción sin valor.
      if (actual !== '--reemitir') errores.push('--reemitir no lleva valor.');
      else if (reemitir) errores.push('--reemitir está repetido.');
      reemitir = true;
      continue;
    }
    if (!actual.startsWith('--')) {
      errores.push(`Argumento no reconocido: «${actual}».`);
      continue;
    }
    const igual = actual.indexOf('=');
    const clave = actual.slice(2, igual === -1 ? undefined : igual);
    if (!(ARGUMENTOS as readonly string[]).includes(clave)) {
      errores.push(`Argumento no reconocido: «--${clave}».`);
      if (igual === -1 && argv[i + 1] !== undefined && !argv[i + 1]?.startsWith('--')) i++;
      continue;
    }
    let valor: string | undefined;
    if (igual !== -1) valor = actual.slice(igual + 1);
    else if (argv[i + 1] !== undefined && !argv[i + 1]?.startsWith('--')) valor = argv[++i];
    if (valor === undefined) {
      errores.push(`Falta el valor de --${clave}.`);
      continue;
    }
    if (valores[clave as Argumento] !== undefined) {
      errores.push(`--${clave} está repetido.`);
      continue;
    }
    valores[clave as Argumento] = valor;
  }
  if (errores.length > 0) throw new ErrorPrimerSuperadmin(errores);
  return { valores, ayuda, reemitir };
}

/** Origen https de la web (http solo para localhost), sin ruta ni barra final. */
export function normalizarWebOrigen(valor: string): string | null {
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
  if (url.username !== '' || url.password !== '') return null;
  if ((url.pathname !== '/' && url.pathname !== '') || url.search !== '' || url.hash !== '') {
    return null;
  }
  return url.origin;
}

/**
 * Valida los datos con las mismas reglas del alta de usuarios: RN-USR-01 (documento), nombres y
 * apellidos (RN-USR-02) y RN-USR-03 (correo, obligatorio para una cuenta de gestión que entra con
 * contraseña). Devuelve todos los errores a la vez.
 */
export function validarDatosPrimerSuperadmin(
  valores: Partial<Record<Argumento, string>>,
): DatosPrimerSuperadmin {
  const errores: string[] = [];
  for (const clave of OBLIGATORIOS) {
    if ((valores[clave] ?? '').trim() === '') errores.push(`Falta --${clave}.`);
  }
  const campo = <T>(nombre: string, r: Resultado<T>): T | null => {
    if (r.ok) return r.valor;
    errores.push(`--${nombre}: ${r.error.mensaje}`);
    return null;
  };

  const tipoTexto = (valores['tipo-documento'] ?? '').trim().toLowerCase();
  let tipo: TipoDocumento | null = null;
  if (tipoTexto !== '') {
    if (esTipoDocumento(tipoTexto)) tipo = tipoTexto;
    else errores.push(`--tipo-documento: ${MENSAJE_TIPO_DOCUMENTO}`);
  }
  const documento = valores.documento ?? '';
  const nro =
    tipo !== null && documento.trim() !== ''
      ? campo('documento', normalizarDocumento(tipo, documento))
      : null;
  const nombres =
    (valores.nombres ?? '').trim() === ''
      ? null
      : campo('nombres', normalizarNombres(valores.nombres ?? ''));
  const paterno =
    (valores['apellido-paterno'] ?? '').trim() === ''
      ? null
      : campo('apellido-paterno', normalizarApellido(valores['apellido-paterno'] ?? ''));
  const maternoTexto = (valores['apellido-materno'] ?? '').trim();
  const materno =
    maternoTexto === '' ? null : campo('apellido-materno', normalizarApellido(maternoTexto));
  const email =
    (valores.correo ?? '').trim() === ''
      ? null
      : campo('correo', normalizarCorreo(valores.correo ?? ''));
  let web: string | null = null;
  if ((valores['web-origen'] ?? '').trim() !== '') {
    web = normalizarWebOrigen(valores['web-origen'] ?? '');
    if (web === null) errores.push(`--web-origen: ${MENSAJE_WEB_ORIGEN}`);
  }

  if (
    errores.length > 0 ||
    tipo === null ||
    nro === null ||
    nombres === null ||
    paterno === null ||
    email === null ||
    web === null
  ) {
    throw new ErrorPrimerSuperadmin(errores);
  }
  return {
    tipo_documento: tipo,
    nro_documento: nro,
    nombres,
    apellido_paterno: paterno,
    apellido_materno: materno,
    email,
    web_origen: web,
  };
}

/**
 * P-171: con `--reemitir` solo vale `--web-origen` (obligatorio); cualquier dato de la persona se
 * rechaza, porque la reemisión no lo cambia.
 */
export function validarReemision(valores: Partial<Record<Argumento, string>>): {
  web_origen: string;
} {
  const errores: string[] = [];
  if (ARGUMENTOS.some((clave) => clave !== 'web-origen' && valores[clave] !== undefined)) {
    errores.push(MENSAJE_REEMITIR_SOLO_WEB);
  }
  const texto = (valores['web-origen'] ?? '').trim();
  let web: string | null = null;
  if (texto === '') errores.push('Falta --web-origen.');
  else {
    web = normalizarWebOrigen(texto);
    if (web === null) errores.push(`--web-origen: ${MENSAJE_WEB_ORIGEN}`);
  }
  if (errores.length > 0 || web === null) throw new ErrorPrimerSuperadmin(errores);
  return { web_origen: web };
}

/** Superadmin vigente: activo o invitado y no eliminado. */
export async function haySuperadminVigente(tx: TransaccionPrisma): Promise<boolean> {
  const n = await tx.usuario.count({
    where: {
      eliminado_en: null,
      estado: { in: ['activo', 'invitado'] },
      roles: { some: { rol: { clave: 'superadmin' } } },
    },
  });
  return n > 0;
}

export interface SuperadminInvitado {
  usuario_id: string;
  token: string;
  expira_en: Date;
  enlace: string;
}

/**
 * Inserta la cuenta (sin empresa ni aseguradora), su rol superadmin, la invitación y la auditoría.
 * No comprueba si ya hay otro superadmin: eso lo hace `crearPrimerSuperadmin`.
 */
export async function insertarSuperadminInvitado(
  tx: TransaccionPrisma,
  d: DatosPrimerSuperadmin,
  ahora: Date = new Date(),
): Promise<SuperadminInvitado> {
  // Decisiones #4 y #118: el documento no se repite entre las cuentas sin empresa (el índice único
  // usa NULLS NOT DISTINCT); decisión #116: tampoco el correo entre cuentas con contraseña.
  const errores: string[] = [];
  const documento = await tx.usuario.count({
    where: { empresa_id: null, tipo_documento: d.tipo_documento, nro_documento: d.nro_documento },
  });
  if (documento > 0) errores.push(`--documento: ${MENSAJE_DOCUMENTO_EN_USO}`);
  const correo = await tx.usuario.count({
    where: { empresa_id: null, email: d.email, pin_hash: null },
  });
  if (correo > 0) errores.push(`--correo: ${MENSAJE_CORREO_EN_USO}`);
  // RN-ACT-05, RN-USR-03 (decisión #117): un correo, como máximo en 2 cuentas de la plataforma.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`correo-limite:${d.email}`}))`;
  const cuentas = await tx.usuario.count({ where: { email: d.email, eliminado_en: null } });
  if (correo === 0 && cuentas >= MAXIMO_CUENTAS_POR_CORREO) {
    errores.push(`--correo: ${MENSAJE_CORREO_LIMITE}`);
  }
  if (errores.length > 0) throw new ErrorPrimerSuperadmin(errores);

  const rol = await tx.rol.findUnique({ where: { clave: 'superadmin' }, select: { id: true } });
  if (rol === null) {
    throw new ErrorPrimerSuperadmin([
      'Falta el rol superadmin en el catálogo: aplica primero las migraciones de la base.',
    ]);
  }
  const usuario = await tx.usuario.create({
    data: {
      empresa_id: null,
      aseguradora_id: null,
      tipo_documento: d.tipo_documento,
      nro_documento: d.nro_documento,
      nombres: d.nombres,
      apellido_paterno: d.apellido_paterno,
      apellido_materno: d.apellido_materno,
      email: d.email,
      debe_cambiar_password: false,
      estado: 'invitado',
      origen: 'manual',
    },
    select: { id: true, empresa_id: true },
  });
  await tx.usuarioRol.create({ data: { usuario_id: usuario.id, rol_id: rol.id } });
  const invitacion = await emitirInvitacion(tx, usuario, null, ahora);
  await registrarAuditoria(tx, {
    usuario_id: null,
    empresa_id: null,
    accion: ACCION_ALTA_SUPERADMIN,
    entidad: 'usuario',
    entidad_id: usuario.id,
    despues: {
      estado: 'invitado',
      origen: 'manual',
      roles: [{ clave: 'superadmin' }],
      metodo: METODO_COMANDO,
    },
  });
  return {
    usuario_id: usuario.id,
    token: invitacion.token,
    expira_en: invitacion.expira_en,
    enlace: enlaceInvitacion(d.web_origen, invitacion.token),
  };
}

/** Candado del comando: dos ejecuciones simultáneas no crean dos superadmin. */
const CANDADO_PRIMER_SUPERADMIN = 'primer-superadmin';

/**
 * El alta completa dentro de una transacción ya abierta, con el contexto del sistema de la RLS
 * (#52): sirve tanto con el dueño de las tablas como con un rol sujeto a la RLS, que de otro modo
 * no vería al superadmin existente.
 */
export async function crearPrimerSuperadminEnTransaccion(
  tx: TransaccionPrisma,
  d: DatosPrimerSuperadmin,
  ahora: Date = new Date(),
): Promise<SuperadminInvitado> {
  await aplicarAlcance(tx, CONTEXTO_SISTEMA);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${CANDADO_PRIMER_SUPERADMIN}))`;
  if (await haySuperadminVigente(tx)) throw new ErrorPrimerSuperadmin([MENSAJE_YA_HAY_SUPERADMIN]);
  return insertarSuperadminInvitado(tx, d, ahora);
}

export interface EnlaceReemitido extends SuperadminInvitado {
  nombres: string;
  apellido_paterno: string;
  tipo_documento: string;
  nro_documento: string;
  email: string | null;
  /** Enlaces pendientes (vencidos) que la reemisión anuló. */
  anulados: number;
}

/**
 * P-171 (#371): reemite el enlace del único superadmin invitado. Se niega si hay un superadmin
 * activo (que lo reenvíe desde «Equipo», HU-S06), si no hay exactamente un invitado o si su enlace
 * sigue vigente. Anula los anteriores, emite uno de 7 días (RN-USR-05) y lo audita como reenvío
 * con `metodo: 'comando'`. No cambia los datos de la persona.
 */
export async function reemitirEnlaceSuperadminEnTransaccion(
  tx: TransaccionPrisma,
  webOrigen: string,
  ahora: Date = new Date(),
): Promise<EnlaceReemitido> {
  await aplicarAlcance(tx, CONTEXTO_SISTEMA);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${CANDADO_PRIMER_SUPERADMIN}))`;
  const superadmin = { roles: { some: { rol: { clave: 'superadmin' } } } } as const;
  const activos = await tx.usuario.count({
    where: { eliminado_en: null, estado: 'activo', ...superadmin },
  });
  if (activos > 0) throw new ErrorPrimerSuperadmin([MENSAJE_REEMITIR_HAY_ACTIVO]);
  const invitados = await tx.usuario.findMany({
    where: { eliminado_en: null, estado: 'invitado', ...superadmin },
    select: { id: true },
    take: 2,
  });
  const [invitado] = invitados;
  if (invitado === undefined) throw new ErrorPrimerSuperadmin([MENSAJE_REEMITIR_SIN_INVITADO]);
  if (invitados.length > 1) throw new ErrorPrimerSuperadmin([MENSAJE_REEMITIR_VARIOS_INVITADOS]);
  const vigentes = await tx.tokenAcceso.count({
    where: {
      usuario_id: invitado.id,
      tipo: 'invitacion',
      usado_en: null,
      anulado_en: null,
      expira_en: { gt: ahora },
    },
  });
  if (vigentes > 0) throw new ErrorPrimerSuperadmin([MENSAJE_REEMITIR_ENLACE_VIGENTE]);
  return insertarEnlaceReemitido(tx, invitado.id, webOrigen, ahora);
}

/**
 * La parte de `--reemitir` que escribe: anula los enlaces anteriores del usuario, emite uno de
 * 7 días y deja el reenvío en `registro_auditoria`. No comprueba las condiciones de P-171: eso lo
 * hace `reemitirEnlaceSuperadminEnTransaccion`.
 */
export async function insertarEnlaceReemitido(
  tx: TransaccionPrisma,
  usuarioId: string,
  webOrigen: string,
  ahora: Date = new Date(),
): Promise<EnlaceReemitido> {
  const u = await tx.usuario.findUniqueOrThrow({
    where: { id: usuarioId },
    select: {
      id: true,
      empresa_id: true,
      nombres: true,
      apellido_paterno: true,
      tipo_documento: true,
      nro_documento: true,
      email: true,
    },
  });
  const invitacion = await emitirInvitacion(tx, u, null, ahora);
  await registrarAuditoria(tx, {
    usuario_id: null,
    empresa_id: u.empresa_id,
    accion: ACCION_REENVIO_SUPERADMIN,
    entidad: 'usuario',
    entidad_id: u.id,
    despues: {
      canal: 'copiar',
      expira_en: invitacion.expira_en.toISOString(),
      metodo: METODO_COMANDO,
    },
  });
  return {
    usuario_id: u.id,
    token: invitacion.token,
    expira_en: invitacion.expira_en,
    enlace: enlaceInvitacion(webOrigen, invitacion.token),
    nombres: u.nombres,
    apellido_paterno: u.apellido_paterno,
    tipo_documento: u.tipo_documento,
    nro_documento: u.nro_documento,
    email: u.email,
    anulados: invitacion.anuladas.length,
  };
}

/** P-171: la reemisión en su propia transacción; si algo falla, no queda nada escrito. */
export async function reemitirEnlaceSuperadmin(
  cliente: PrismaClient,
  webOrigen: string,
  ahora: Date = new Date(),
): Promise<EnlaceReemitido> {
  return cliente.$transaction((tx) => reemitirEnlaceSuperadminEnTransaccion(tx, webOrigen, ahora));
}

/** Transacción completa: si algo falla, no queda nada escrito. */
export async function crearPrimerSuperadmin(
  cliente: PrismaClient,
  d: DatosPrimerSuperadmin,
  ahora: Date = new Date(),
): Promise<SuperadminInvitado> {
  return cliente.$transaction((tx) => crearPrimerSuperadminEnTransaccion(tx, d, ahora));
}

/**
 * Quita de un texto la URL de la base y cualquier credencial de una URL postgresql://, para que el
 * comando nunca muestre el DATABASE_URL (ni en un error del controlador de PostgreSQL).
 */
export function ocultarSecretos(texto: string, urlBase: string | undefined): string {
  let limpio = texto;
  if (urlBase !== undefined && urlBase.trim() !== '') {
    limpio = limpio.split(urlBase).join('[DATABASE_URL omitido]');
    try {
      const clave = decodeURIComponent(new URL(urlBase).password);
      if (clave.length >= 4) limpio = limpio.split(clave).join('[omitido]');
    } catch {
      // URL inválida: ya se reemplazó el texto completo.
    }
  }
  return limpio.replace(/(postgres(?:ql)?:\/\/)[^\s@/]*@/gi, '$1[omitido]@');
}

/** Host de la base, para confirmar a cuál se conecta sin mostrar usuario ni clave. */
export function hostDeLaBase(urlBase: string): string {
  try {
    return new URL(urlBase).hostname || '(sin host)';
  } catch {
    return '(URL inválida)';
  }
}
