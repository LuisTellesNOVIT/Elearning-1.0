import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Lecciones del editor (HU-A03, #67): RN-CUR-09 (un contenido principal por tipo, texto saneado de
 * hasta 50,000 caracteres, enlace https) y decisión #18 (sesion_vivo fuera del editor).
 */

export type TipoLeccion = 'video' | 'pdf' | 'presentacion' | 'texto' | 'scorm' | 'enlace';

/** Tipos del selector del editor: sin sesion_vivo (decisión #18). */
export const TIPOS_LECCION_EDITOR: readonly TipoLeccion[] = [
  'video',
  'pdf',
  'presentacion',
  'texto',
  'enlace',
  'scorm',
];

/** Tipos cuyo contenido principal es un archivo (leccion.recurso_id). */
export const TIPOS_CON_RECURSO: readonly TipoLeccion[] = ['video', 'pdf', 'presentacion', 'scorm'];

export const LARGO_MAXIMO_TEXTO = 50_000;

/** Propuestos (RN-CUR-09 fija la regla, no los textos). */
export const MENSAJES_LECCION = {
  textoLargo: 'El texto de la lección no puede superar 50,000 caracteres.',
  textoVacio: 'Escribe el texto de la lección.',
  enlaceHttps: 'El enlace debe empezar con https://.',
  recursoFalta: 'Sube el archivo de la lección.',
  sesionVivo: 'Las sesiones en vivo no están disponibles en esta versión.',
  titulo: 'Ingresa un título de 1 a 120 caracteres.',
  duracion: 'La duración debe ser de 0 a 600 minutos.',
} as const;

const falla = (mensaje: string): Resultado<never> =>
  fallo({ regla: 'RN-CUR-09', codigo: 'VALIDACION', mensaje });

/** Título de módulo o lección: 1 a 120 caracteres (VARCHAR(120) del modelo). */
export function normalizarTituloLeccion(titulo: string): Resultado<string> {
  const limpio = titulo.trim().replace(/\s+/g, ' ');
  if (limpio.length < 1 || limpio.length > 120) return falla(MENSAJES_LECCION.titulo);
  return exito(limpio);
}

/** RN-CUR-09 · `url` de una lección de enlace: https obligatorio. */
export function validarEnlaceHttps(url: string): Resultado<string> {
  const limpio = url.trim();
  try {
    const u = new URL(limpio);
    if (u.protocol !== 'https:' || u.hostname === '') return falla(MENSAJES_LECCION.enlaceHttps);
    return exito(u.toString());
  } catch {
    return falla(MENSAJES_LECCION.enlaceHttps);
  }
}

/**
 * RN-CUR-09 · Texto de la lección: se mide lo que escribió el autor (50,000 caracteres como
 * máximo) y se guarda saneado con la lista blanca de etiquetas.
 */
export function validarTextoLeccion(html: string): Resultado<string> {
  if (html.length > LARGO_MAXIMO_TEXTO) return falla(MENSAJES_LECCION.textoLargo);
  const limpio = sanearHtml(html);
  if (limpio.replace(/<[^>]*>/g, '').trim() === '') return falla(MENSAJES_LECCION.textoVacio);
  return exito(limpio);
}

// ── Saneamiento de HTML con lista blanca (RN-CUR-09) ────────────────────────

/** Etiquetas permitidas en el texto de una lección. Todo lo demás se quita. */
export const ETIQUETAS_PERMITIDAS: ReadonlySet<string> = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'a',
  'code',
  'pre',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

const VACIAS = new Set(['br', 'hr']);

/** Etiquetas que se quitan junto con todo su contenido. */
const CON_CONTENIDO_PELIGROSO = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'textarea',
  'select',
  'svg',
  'math',
  'title',
  'head',
  'frameset',
  'frame',
  'applet',
]);

const TOKEN =
  /<!--[\s\S]*?(?:-->|$)|<![^>]*>?|<\?[^>]*>?|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
const ATRIBUTO = /([^\s"'=<>`/]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function escaparTexto(texto: string): string {
  return texto
    .replace(/&(?!(?:#\d{1,7}|#x[0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escaparAtributo(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Solo enlaces https:// y mailto:, escritos tal cual (sin entidades ni espacios engañosos). */
function hrefSeguro(valor: string): string | null {
  const v = valor.trim();
  if (/^https:\/\/[^\s]+$/i.test(v) || /^mailto:[^\s]+$/i.test(v)) return v;
  return null;
}

/**
 * RN-CUR-09 · Reescribe el HTML desde cero con la lista blanca: quita etiquetas y atributos no
 * permitidos (on*, style, src…), elimina script, style, iframe y similares con su contenido, deja
 * en los enlaces solo href https o mailto (que abren en otra pestaña) y cierra las etiquetas
 * abiertas. El resultado nunca contiene una etiqueta que no esté en la lista.
 */
export function sanearHtml(html: string): string {
  const salida: string[] = [];
  const abiertas: string[] = [];
  let saltarHasta: string | null = null;

  for (const m of html.matchAll(TOKEN)) {
    const token = m[0];
    const nombre = m[1]?.toLowerCase();
    if (saltarHasta !== null) {
      if (nombre === saltarHasta && token.startsWith('</')) saltarHasta = null;
      continue;
    }
    if (token.startsWith('<!') || token.startsWith('<?')) continue;
    if (nombre === undefined) {
      salida.push(escaparTexto(token));
      continue;
    }
    const cierre = token.startsWith('</');
    if (!cierre && CON_CONTENIDO_PELIGROSO.has(nombre)) {
      if (!token.endsWith('/>')) saltarHasta = nombre;
      continue;
    }
    if (!ETIQUETAS_PERMITIDAS.has(nombre)) continue;
    if (cierre) {
      const i = abiertas.lastIndexOf(nombre);
      if (i === -1) continue;
      while (abiertas.length > i) salida.push(`</${abiertas.pop() ?? ''}>`);
      continue;
    }
    if (VACIAS.has(nombre)) {
      salida.push(`<${nombre}>`);
      continue;
    }
    let atributos = '';
    if (nombre === 'a') {
      for (const a of (m[2] ?? '').matchAll(ATRIBUTO)) {
        if (a[1]?.toLowerCase() !== 'href') continue;
        const href = hrefSeguro(a[2] ?? a[3] ?? a[4] ?? '');
        if (href !== null) {
          atributos = ` href="${escaparAtributo(href)}" target="_blank" rel="noopener noreferrer"`;
        }
        break;
      }
    }
    salida.push(`<${nombre}${atributos}>`);
    abiertas.push(nombre);
  }
  while (abiertas.length > 0) salida.push(`</${abiertas.pop() ?? ''}>`);
  return salida.join('');
}
