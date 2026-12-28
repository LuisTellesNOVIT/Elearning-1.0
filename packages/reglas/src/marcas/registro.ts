/**
 * T-172 (#625): marcas del portal, por `aseguradora.clave`. Es la fuente única de paleta, lema y
 * nombre: la usan la web y la API (correos y PDF). RN-ORG-07: la marca la define la aseguradora, nunca
 * la empresa.
 */
import { conVocabulario, type TipoAseguradora } from './vocabulario.js';

/** Mismas claves que `marca.colores` de `@novit/ui`. */
export interface PaletaMarca {
  primario: string;
  primarioOscuro: string;
  noche: string;
  profundo: string;
  claro: string;
  velo: string;
  texto: string;
  textoSecundario: string;
  menuTexto: string;
  menuGrupo: string;
  menuApoyo: string;
  menuFicha: string;
  borde: string;
  bordeControl: string;
  superficie: string;
  fondo: string;
  fondoResaltado: string;
  exito: string;
  exitoTexto: string;
  exitoFondo: string;
  advertencia: string;
  advertenciaTexto: string;
  advertenciaFondo: string;
  errorTexto: string;
  errorFondo: string;
  foco: string;
}

/** Tonos que solo usan los correos. */
export interface PaletaCorreo {
  borde: string;
  /** Fondo alrededor de la tarjeta. */
  fondo: string;
  /** Pista de una barra de avance sobre el velo. */
  pista: string;
  /** Pista de una barra sobre la franja oscura. */
  pistaOscura: string;
  /** Texto de apoyo sobre la franja oscura. */
  apoyoOscuro: string;
  /** Texto del pie. */
  pie: string;
}

export interface LogoMarca {
  /** Ruta pública de la web, versión a color. */
  color: string;
  blanco: string;
  ancho: number;
  alto: number;
}

export interface MarcaPortal {
  /** `aseguradora.clave`. */
  clave: string;
  tipo: TipoAseguradora;
  /** RN-ORG-10: la lee una empresa cliente de la IAFAS; cambia el vocabulario. */
  empresaCliente?: boolean;
  /**
   * Inicio del código de sus certificados (RN-CER-03), dos letras y único. La base solo admite los de
   * este registro: una marca nueva lo agrega también a certificado_codigo_formato y a
   * verificar_certificado.
   */
  prefijoCertificado: string;
  /** Nombre comercial que se muestra. */
  nombre: string;
  nombrePortal: string;
  lema: string;
  /** Pie de correos y documentos. */
  pie: string;
  operador: string;
  /** Color del logo. Decorativo: no se usa en texto ni en controles, porque puede no dar contraste. */
  acento: string;
  colores: PaletaMarca;
  correo: PaletaCorreo;
  /** Foto de los correos que no traen la de un curso; nula = sin foto. */
  fotoCorreo: string | null;
  /** Nulo: se muestra el nombre en texto. */
  logo: LogoMarca | null;
}

const OPERADOR = 'NOVIT Learning';

/** Estados: iguales en todas las marcas, para que el rojo y el ámbar signifiquen lo mismo. */
const AVISOS = {
  advertencia: '#F59E0B',
  advertenciaTexto: '#9A4A07',
  advertenciaFondo: '#FFF3E0',
  errorTexto: '#B4303A',
  errorFondo: '#FDECEE',
} as const;

const feseguros: MarcaPortal = {
  clave: 'feseguros',
  tipo: 'seguros',
  prefijoCertificado: 'FS',
  nombre: 'FeSeguros',
  nombrePortal: 'Escuela de Prevención',
  lema: 'Aprende a trabajar seguro y vuelve bien a casa.',
  pie: 'Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning',
  operador: OPERADOR,
  acento: '#287DA1',
  colores: {
    primario: '#287DA1',
    primarioOscuro: '#1F6283',
    noche: '#0B2A3A',
    profundo: '#123F55',
    claro: '#AED4E6',
    velo: '#EEF6FA',
    texto: '#132F3E',
    textoSecundario: '#52697B',
    menuTexto: '#C9DEEA',
    menuGrupo: '#7FA3B8',
    menuApoyo: '#8FB3C7',
    menuFicha: '#1A3746',
    borde: '#E3EAF1',
    bordeControl: '#7A8FA3',
    superficie: '#FFFFFF',
    fondo: '#F3F6F9',
    fondoResaltado: '#EEF6FA',
    exito: '#16A673',
    exitoTexto: '#0E7A56',
    exitoFondo: '#E3F6EF',
    ...AVISOS,
    foco: '#1F6283',
  },
  correo: {
    borde: '#DCE5EC',
    fondo: '#E9EFF4',
    pista: '#D7E7EF',
    pistaOscura: '#4C819C',
    apoyoOscuro: '#DCEBF3',
    pie: '#C9DEEA',
  },
  fotoCorreo: '/marca/obra.jpg',
  logo: {
    color: '/marca/feseguros-logo-pantalla.png',
    blanco: '/marca/feseguros-logo-blanco-pantalla.png',
    ancho: 607,
    alto: 138,
  },
};

const sanna: MarcaPortal = {
  clave: 'sanna',
  tipo: 'iafas',
  prefijoCertificado: 'SN',
  nombre: 'SANNA',
  nombrePortal: 'Escuela de Salud',
  lema: 'Aprende a cuidarte y a cuidar a los tuyos.',
  pie: 'Escuela de Salud SANNA · Plataforma operada por NOVIT Learning',
  operador: OPERADOR,
  acento: '#35AD55',
  colores: {
    // Verde liso que fijó NOVIT (27/12/2026): es también el fondo del menú, las cabeceras y las franjas,
    // así que lo que va encima es blanco o casi blanco (AA).
    primario: '#2A7B40',
    primarioOscuro: '#216534',
    noche: '#2A7B40',
    profundo: '#2A7B40',
    claro: '#E3F3E8',
    velo: '#EFF7F1',
    texto: '#1C1C1C',
    textoSecundario: '#4F6355',
    menuTexto: '#F0F8F2',
    menuGrupo: '#E3F3E8',
    menuApoyo: '#DDF0E3',
    menuFicha: '#216534',
    borde: '#DFEAE2',
    bordeControl: '#728C79',
    superficie: '#FFFFFF',
    fondo: '#F7F6F9',
    fondoResaltado: '#EFF7F1',
    // El verde del logo (#35AD55) da 2.89:1 sobre blanco; las barras piden 3:1.
    exito: '#3A9152',
    exitoTexto: '#216534',
    exitoFondo: '#E3F3E8',
    ...AVISOS,
    foco: '#216534',
  },
  correo: {
    borde: '#D8E7DC',
    fondo: '#E8F1EA',
    pista: '#D2E8D8',
    pistaOscura: '#5E9A70',
    apoyoOscuro: '#E3F3E8',
    pie: '#F0F8F2',
  },
  fotoCorreo: null,
  logo: {
    color: '/marca/sanna-logo-pantalla.png',
    blanco: '/marca/sanna-logo-blanco-pantalla.png',
    ancho: 587,
    alto: 191,
  },
};

/** Marca de siempre: la que se usa si una base trae una clave que aún no tiene paleta. */
export const CLAVE_MARCA_PREDETERMINADA = 'feseguros';

export const MARCAS: Readonly<Record<string, MarcaPortal>> = { feseguros, sanna };

/** Formato de `aseguradora.clave` y de la ruta `/<clave>/ingresar`. */
export const CLAVE_MARCA_REGEX = /^[a-z][a-z0-9-]{1,29}$/;

export function esClaveMarca(clave: unknown): clave is string {
  return typeof clave === 'string' && CLAVE_MARCA_REGEX.test(clave);
}

const SUFIJO_CLIENTE = ':cliente';
const DE_CLIENTE: Readonly<Record<string, MarcaPortal>> = Object.fromEntries(
  Object.entries(MARCAS)
    .filter(([, m]) => m.tipo === 'iafas')
    .map(([clave, m]) => [`${clave}${SUFIJO_CLIENTE}`, { ...m, empresaCliente: true }]),
);

/**
 * Clave con la que se arma lo que lee una empresa (RN-ORG-10): en una empresa cliente de una IAFAS
 * cambian las palabras, no la marca. No se guarda ni va en una dirección.
 */
export const claveDeEmpresa = (e: {
  tipo: 'cliente' | 'plan_salud';
  aseguradora: { clave: string; tipo: TipoAseguradora };
}): string =>
  e.tipo === 'cliente' && e.aseguradora.tipo === 'iafas'
    ? `${e.aseguradora.clave}${SUFIJO_CLIENTE}`
    : e.aseguradora.clave;

/** Marca por clave; sin clave o sin paleta propia, la predeterminada. */
export function marcaPorClave(clave: string | null | undefined): MarcaPortal {
  if (clave != null && Object.hasOwn(DE_CLIENTE, clave)) return DE_CLIENTE[clave] ?? feseguros;
  return (clave != null && Object.hasOwn(MARCAS, clave) ? MARCAS[clave] : undefined) ?? feseguros;
}

/**
 * Texto escrito para la marca predeterminada, dicho por otra: su portal, su nombre y su vocabulario. En
 * la predeterminada devuelve el mismo texto.
 */
export function textoDeMarca(texto: string, m: MarcaPortal): string {
  if (m.clave === CLAVE_MARCA_PREDETERMINADA) return texto;
  return conVocabulario(
    texto.replaceAll(feseguros.nombrePortal, m.nombrePortal).replaceAll(feseguros.nombre, m.nombre),
    m.tipo,
    m.empresaCliente,
  );
}

/**
 * Enlace de un correo con su marca: quien lo abre sin sesión ve el ingreso de su portal. Los de la
 * predeterminada no cambian.
 */
export function enlaceConMarca(enlace: string, webOrigen: string, m: MarcaPortal): string {
  const base = webOrigen.replace(/\/$/, '');
  if (m.clave === CLAVE_MARCA_PREDETERMINADA || !enlace.startsWith(`${base}/`)) return enlace;
  if (/[?&]marca=/.test(enlace)) return enlace;
  const [ruta = '', ancla] = enlace.split('#', 2);
  const conMarca = `${ruta}${ruta.includes('?') ? '&' : '?'}marca=${m.clave}`;
  return ancla === undefined ? conMarca : `${conMarca}#${ancla}`;
}
