/**
 * Marca que muestra la web (T-173 #626, RN-ORG-07): una sola aplicación atiende a varias aseguradoras y
 * cada una ve su nombre, sus colores y su login. La paleta, el lema y las palabras vienen de
 * `@novit/reglas` (marcas/).
 *
 * Cómo se decide, en orden:
 * 1. La dirección: `/sanna`, `/sanna/ingresar`.
 * 2. `?marca=sanna`, que llevan los enlaces de recuperar contraseña y de olvidé mi PIN.
 * 3. La última usada en este navegador: la guardan el login de la marca y GET /me.
 * 4. Sin nada de eso, FeSeguros. `/ingresar` siempre empieza en la predeterminada.
 *
 * `GUION_MARCA` lo resuelve en el <head> y pone `data-marca` en <html> antes de pintar: no se ven los
 * colores de la otra marca mientras llega el JavaScript.
 */
import {
  CLAVE_MARCA_PREDETERMINADA,
  type LogoMarca,
  MARCAS,
  type MarcaPortal,
  textoDeMarca,
} from '@novit/reglas';
import { llamarApi } from './sesion';
import type { MarcaAseguradora } from '@novit/ui';
import { variablesDeColor } from '@novit/ui';

/** Clave de localStorage con la última marca usada. */
export const CLAVE_MARCA_GUARDADA = 'novit-marca';

/** Marcas con paleta propia, para las rutas `/<clave>/ingresar`. */
export const CLAVES_MARCA = Object.keys(MARCAS);

/**
 * Lo que la paleta no trae: tonos claros que FeSeguros tiene fijos en el CSS (`var(--tinte-…, #…)`) y,
 * en SANNA, los botones tipo píldora, la letra de los títulos y el verde de su logo, que es solo de
 * acento: con texto blanco encima no llega al contraste mínimo.
 */
const EXTRAS: Readonly<Record<string, string>> = {
  sanna: [
    '--tinte-suave: #E3F3E8;',
    '--tinte-medio: #D2E8D8;',
    '--primario-degradado: #2A7B40;',
    // El menú y las franjas son del mismo verde que los botones: lo que se marca encima va en blanco o
    // en un verde más oscuro, y los bordes claros sobre blanco necesitan más tono que el texto claro.
    '--menu-activo-fondo: #FFFFFF;',
    '--menu-activo-texto: #216534;',
    '--menu-encima: #216534;',
    '--menu-globo: #216534;',
    '--pista-sobre-marca: rgb(0 0 0 / 30%);',
    '--apoyo-sobre-marca: 1;',
    '--sobre-ambar: #12301C;',
    '--borde-claro: #A9D3B5;',
    '--texto-sobre-marca: #F0F8F2;',
    '--etiqueta-sobre-foto: #2A7B40;',
    '--impreso-apoyo: #4F6355;',
    '--impreso-texto: #1C1C1C;',
    '--impreso-enlace: #216534;',
    '--impreso-banda: #2A7B40;',
    '--marco-celular: #12301C;',
    '--vista-fondo: #E3F3E8;',
    '--vista-fondo-claro: #EFF8F2;',
    '--vista-borde: #A9D3B5;',
    '--radio-boton: 999px;',
    "--fuente-titulos: 'Geist', 'Avenir Next', 'Century Gothic', Arial, sans-serif;",
  ].join('\n'),
  // T-178 (#634): el azul de Grandia en menú y cabeceras; su magenta, solo en los botones principales.
  grandia: [
    '--tinte-suave: #E6ECF8;',
    '--tinte-medio: #D5DFF2;',
    '--primario-degradado: #0A4AA8;',
    '--boton-fondo: #C6007E;',
    '--boton-encima: #A30068;',
    '--boton-letra: #FFFFFF;',
    '--menu-activo-fondo: #1B4A99;',
    '--impreso-apoyo: #4E5D78;',
    '--impreso-texto: #0F1F3D;',
    '--impreso-enlace: #002D72;',
    '--impreso-banda: #002D72;',
    '--texto-sobre-marca: #D9E4F7;',
    '--marco-celular: #00122F;',
    '--vista-fondo: #E4EAF5;',
    '--vista-fondo-claro: #EEF3FB;',
    '--vista-borde: #A9BBDB;',
  ].join('\n'),
};

/** Letra de los títulos de SANNA (Geist, licencia OFL). El navegador la pide solo si se usa. */
const CSS_LETRA =
  "@font-face {\nfont-family: 'Geist';\nsrc: url('/fuentes/geist-latin.woff2') format('woff2');\nfont-weight: 100 900;\nfont-display: swap;\n}";

/** En pantalla, el logo de SANNA va en SVG; el registro trae el PNG de los correos. */
const LOGOS: Readonly<Record<string, LogoMarca>> = {
  sanna: {
    color: '/marca/sanna-logo.svg',
    blanco: '/marca/sanna-logo-blanco.svg',
    ancho: 1174,
    alto: 382,
  },
};

const conocida = (clave: string | null | undefined): clave is string =>
  clave != null && CLAVES_MARCA.includes(clave);

/** Colores de una página propia de la marca cuando el navegador no ejecuta JavaScript. */
export const cssSinGuion = (m: MarcaPortal): string =>
  `html:root {\n${variablesDeColor(m.colores)}\n--color-acento: ${m.acento};\n${EXTRAS[m.clave] ?? ''}\n}`;

/** Colores de cada marca distinta de la predeterminada, que va en `:root`. */
export const CSS_MARCAS = Object.values(MARCAS)
  .filter((m) => m.clave !== CLAVE_MARCA_PREDETERMINADA)
  .map(
    (m) =>
      `html[data-marca='${m.clave}'] {\n${variablesDeColor(m.colores)}\n--color-acento: ${m.acento};\n${EXTRAS[m.clave] ?? ''}\n}\n` +
      // Lo que el HTML trae escrito con otra marca no se ve hasta que la pantalla responde.
      `html[data-marca='${m.clave}'] [data-marca-html]:not([data-marca-html='${m.clave}']) {\nvisibility: hidden;\n}`,
  )
  .concat(CSS_LETRA)
  .join('\n');

/** Marca de la dirección, o null si la ruta no es de una marca. */
export function claveDeRuta(ruta: string | null): string | null {
  const primera = ruta?.split('/')[1];
  return conocida(primera) ? primera : null;
}

export interface MarcaResuelta {
  clave: string | null;
  /** Qué hacer con la guardada: recordarla, olvidarla o dejarla. */
  guardar: 'si' | 'olvidar' | 'no';
}

/** Mismo criterio que `GUION_MARCA`; lo usa la navegación sin recarga. `marca.test.ts` los compara. */
export function resolverMarca(
  ruta: string,
  consulta: string,
  guardada: string | null,
): MarcaResuelta {
  const deRuta = claveDeRuta(ruta);
  if (deRuta) return { clave: deRuta, guardar: ruta.split('/')[2] === 'ingresar' ? 'si' : 'no' };
  const pedida = new URLSearchParams(consulta).get('marca');
  if (conocida(pedida)) return { clave: pedida, guardar: 'si' };
  if (/^\/ingresar\/?$/.test(ruta)) return { clave: null, guardar: 'olvidar' };
  return { clave: conocida(guardada) ? guardada : null, guardar: 'no' };
}

/** Guion en línea del <head> (ES5): pone `data-marca` antes de pintar. */
export const GUION_MARCA = `(function () {
  var claves = ${JSON.stringify(CLAVES_MARCA)};
  var guardada = '${CLAVE_MARCA_GUARDADA}';
  var partes = location.pathname.split('/');
  var pedida = (/[?&]marca=([a-z0-9-]+)/.exec(location.search) || [])[1];
  var clave = null;
  function vale(c) {
    return claves.indexOf(c) >= 0;
  }
  try {
    if (vale(partes[1])) {
      clave = partes[1];
      if (partes[2] === 'ingresar') localStorage.setItem(guardada, clave);
    } else if (vale(pedida)) {
      clave = pedida;
      // El superadmin abre un enlace con la compañía puesta (lib/compania.ts).
      if (partes[1] === 'consola') sessionStorage.setItem('novit-compania', clave);
      localStorage.setItem(guardada, clave);
    } else if (/^\\/ingresar\\/?$/.test(location.pathname)) {
      localStorage.removeItem(guardada);
    } else {
      if (partes[1] === 'consola' || partes[1] === 'admin') clave = sessionStorage.getItem('novit-compania');
      if (!vale(clave)) clave = localStorage.getItem(guardada);
    }
  } catch (e) {}
  if (vale(clave)) document.documentElement.setAttribute('data-marca', clave);
})();`;

const oyentes = new Set<() => void>();

export function suscribirMarca(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** Marca puesta en <html>; null si es la predeterminada sin elegir. */
export const marcaPuesta = (): string | null => document.documentElement.getAttribute('data-marca');

export function marcaGuardada(): string | null {
  try {
    const clave = window.localStorage.getItem(CLAVE_MARCA_GUARDADA);
    return conocida(clave) ? clave : null;
  } catch {
    return null;
  }
}

/** RN-ORG-10: quien usa la página es de una empresa cliente de la IAFAS; cambian las palabras. */
export const empresaClientePuesta = (): boolean =>
  document.documentElement.getAttribute('data-empresa') === 'cliente';

function ponerEmpresaCliente(es: boolean): void {
  if (es === empresaClientePuesta()) return;
  if (es) document.documentElement.setAttribute('data-empresa', 'cliente');
  else document.documentElement.removeAttribute('data-empresa');
  for (const oyente of oyentes) oyente();
}

/** Cambia la marca de la página. Con `guardar`, también la de las próximas visitas. */
export function ponerMarca(clave: string | null | undefined, guardar = false): void {
  const nueva = conocida(clave) ? clave : null;
  if (guardar) {
    try {
      if (nueva === null) window.localStorage.removeItem(CLAVE_MARCA_GUARDADA);
      else window.localStorage.setItem(CLAVE_MARCA_GUARDADA, nueva);
    } catch {
      // Sin almacenamiento, la marca vale mientras dure la página.
    }
  }
  if (nueva === marcaPuesta()) return;
  if (nueva === null) document.documentElement.removeAttribute('data-marca');
  else document.documentElement.setAttribute('data-marca', nueva);
  for (const oyente of oyentes) oyente();
}

/**
 * Marca del usuario según GET /me. FeSeguros solo se anota si antes se eligió una marca: quien entra por
 * `/ingresar` vuelve a `/ingresar`. El superadmin no tiene aseguradora y conserva la elegida.
 */
export function marcaDelPerfil(
  aseguradora: { clave: string } | null | undefined,
  empresa?: { tipo?: string } | null,
): void {
  if (!aseguradora) return;
  ponerEmpresaCliente(empresa?.tipo === 'cliente' && MARCAS[aseguradora.clave]?.tipo === 'iafas');
  if (aseguradora.clave === CLAVE_MARCA_PREDETERMINADA && marcaGuardada() === null) {
    ponerMarca(null);
    return;
  }
  ponerMarca(aseguradora.clave, true);
}

/**
 * Marca de la cuenta en las páginas sin portal (impresos, descargas, cambio de contraseña), que se
 * pueden abrir directo de un correo. Si no se puede consultar, queda la que recuerda el navegador.
 */
export async function aplicarMarcaDeSesion(token: string): Promise<void> {
  const r = await llamarApi<{
    aseguradora?: { clave: string } | null;
    empresa?: { tipo?: string } | null;
  }>('/me', {
    metodo: 'GET',
    token,
  });
  if (r.ok) marcaDelPerfil(r.datos.aseguradora, r.datos.empresa);
}

/** Login al que se vuelve al cerrar sesión o cuando esta vence. */
export function rutaIngresar(clave: string | null = marcaEnUso()): string {
  return conocida(clave) ? `/${clave}/ingresar` : '/ingresar';
}

/** Añade la marca a un enlace de las pantallas de acceso, para que no dependa del navegador. */
export function conMarca(ruta: string, clave: string | null = marcaEnUso()): string {
  return conocida(clave) ? `${ruta}?marca=${clave}` : ruta;
}

function marcaEnUso(): string | null {
  return typeof document === 'undefined' ? null : marcaPuesta();
}

/** Palabras que `textoDeMarca` no cubre y que se leen en las pantallas de una IAFAS. */
type Reemplazo = string | ((coincidencia: string, ...grupos: string[]) => string);
const EN_IAFAS: readonly (readonly [RegExp, Reemplazo])[] = [
  [/\bAdmin(?:istrador)? de empresa\b|\bAdmin empresa\b/g, 'Gestor del plan'],
  [/\bAdmins de la empresa\b/g, 'Gestores del plan'],
  [/\bAdmin de la empresa\b/g, 'Gestor del plan'],
  [/\b([Tt])odas las empresas\b/g, '$1odos los planes'],
  [/\btu administrador\b/g, 'tu gestor del plan'],
  [/\b([Tt])odas las sedes\b/g, '$1odos los grupos'],
  [/\bal cliente\b/g, 'al plan'],
  [/\bdel cliente\b/g, 'del plan'],
  [/\buna sede\b/g, 'un grupo'],
  [/\bde la sede\b/g, 'del grupo'],
  [/\b([Ll])a sede\b/g, (_: string, l: string) => (l === 'L' ? 'El grupo' : 'el grupo')],
  [/\b([Ll])as sedes\b/g, '$1os grupos'],
  [/\b([Ss])ede(s?)\b/g, (_: string, s: string, p: string) => (s === 'S' ? 'Grupo' : 'grupo') + p],
  [/\b[Pp]anel de empresa\b/g, 'panel del plan'],
  [/^Activa$/, 'Activo'],
  [/^Suspendida$/, 'Suspendido'],
  [/\bPuestos\b/g, 'Perfiles'],
  [/\bpuestos\b/g, 'perfiles'],
  [/\bPuesto\b/g, 'Perfil'],
  [/\bpuesto\b/g, 'perfil'],
  [/\bseguridad y salud en el trabajo\b/g, 'salud'],
];

/** En una empresa cliente de la IAFAS, la empresa y sus sedes se llaman así (RN-ORG-10). */
const EN_EMPRESA_CLIENTE: readonly (readonly [RegExp, Reemplazo])[] = [
  [/\bAdmin(?:istrador)? de empresa\b|\bAdmin empresa\b/g, 'Administrador de la empresa cliente'],
  [/\bseguridad y salud en el trabajo\b/g, 'salud'],
];

/** Texto escrito para FeSeguros, dicho con las palabras y los nombres de la marca. */
export function textoEnPantalla(texto: string, m: MarcaPortal): string {
  if (m.tipo !== 'iafas') return textoDeMarca(texto, m);
  let dicho = texto;
  for (const [de, a] of m.empresaCliente === true ? EN_EMPRESA_CLIENTE : EN_IAFAS) {
    dicho = typeof a === 'string' ? dicho.replace(de, a) : dicho.replace(de, a);
  }
  return textoDeMarca(dicho, m);
}

/** La marca como la esperan los componentes de `@novit/ui`. */
export function aseguradoraDe(m: MarcaPortal): MarcaAseguradora {
  const logo = LOGOS[m.clave] ?? m.logo;
  return {
    razon_social: m.nombre,
    nombre_portal: m.nombrePortal,
    logo_url: logo?.color ?? null,
    logo_blanco_url: logo?.blanco ?? null,
    color_primario: m.colores.primario,
    ...(logo ? { logo_ancho: logo.ancho, logo_alto: logo.alto } : {}),
  };
}
