/**
 * Marca FeSeguros del portal «Escuela de Prevención» (T-09, #56).
 *
 * RN-ORG-07: la marca del portal (logo, colores y nombre) la define la aseguradora. La empresa
 * solo aporta su logo, que se muestra junto al de la aseguradora, y su nombre visible
 * (`empresa.nombre_portal`); no puede cambiar los colores ni el logo de la aseguradora.
 *
 * Los colores salen del prototipo «NOVIT Learning». Los tonos de texto y de borde de control se
 * eligieron para cumplir el contraste de WCAG 2.1 AA (ver `contraste` y sus pruebas).
 */
export const marca = {
  nombrePortal: 'Escuela de Prevención',
  operador: 'NOVIT Learning',
  colores: {
    /** Azul FeSeguros: botones, barras y acentos. Con texto blanco da 4.63:1. */
    primario: '#287DA1',
    /** Hover de botones, enlaces y texto de la opción activa del menú (6.70:1 sobre blanco). */
    primarioOscuro: '#1F6283',
    /**
     * Escala del azul FeSeguros de la renovación visual (T-92 #470, aprobada por NOVIT el
     * 20/12/2026): noche y profundo para el menú lateral y los encabezados oscuros; claro y velo
     * para fondos suaves, pistas de barra y la opción resaltada.
     */
    noche: '#0B2A3A',
    profundo: '#123F55',
    claro: '#AED4E6',
    velo: '#EEF6FA',
    texto: '#132F3E',
    textoSecundario: '#52697B',
    /** Texto de las opciones del menú lateral oscuro (10.75:1 sobre noche). */
    menuTexto: '#C9DEEA',
    /** Títulos de grupo del menú lateral oscuro, como en la muestra aprobada (T-100 #489). */
    menuGrupo: '#7FA3B8',
    /** «Escuela de Prevención» bajo el nombre de la empresa, en la ficha del menú (T-100 #489). */
    menuApoyo: '#8FB3C7',
    /**
     * Ficha de la empresa del menú lateral: `rgb(255 255 255 / 6%)` sobre el azul noche, ya mezclado
     * (T-100 #489). Sirve para comprobar el contraste del texto que va encima.
     */
    menuFicha: '#1A3746',
    /** Bordes decorativos (tarjetas, separadores). No sirve para límites de controles. */
    borde: '#E3EAF1',
    /** Borde de campos y casillas: 3.34:1 sobre blanco (WCAG 1.4.11, mínimo 3:1). */
    bordeControl: '#7A8FA3',
    superficie: '#FFFFFF',
    fondo: '#F3F6F9',
    /** Fondo de la opción activa, chips informativos y filas resaltadas: el velo. */
    fondoResaltado: '#EEF6FA',
    /** Verde de barras completas. Solo para elementos no textuales (3.12:1). */
    exito: '#16A673',
    exitoTexto: '#0E7A56',
    exitoFondo: '#E3F6EF',
    /** Ámbar de barras «aviso» y puntos. Solo para elementos no textuales. */
    advertencia: '#F59E0B',
    advertenciaTexto: '#9A4A07',
    advertenciaFondo: '#FFF3E0',
    errorTexto: '#B4303A',
    errorFondo: '#FDECEE',
    /** Indicador de foco del teclado. */
    foco: '#1F6283',
  },
  tipografia: {
    familia: "'Roboto', 'Helvetica Neue', Arial, sans-serif",
    /** Jerarquía de la muestra aprobada: título de pantalla, de bloque, texto y apoyo. */
    tamanos: {
      titulo: '1.625rem',
      tituloMovil: '1.375rem',
      bloque: '1.0625rem',
      texto: '0.9375rem',
      apoyo: '0.75rem',
      cifra: '1.875rem',
    },
  },
  /** Radios de 10 a 20 px (controles pequeños, botones y campos, tarjetas, ventanas). */
  radios: { s: '10px', m: '12px', l: '16px', xl: '20px' },
  /** Sombras suaves con el azul noche. */
  sombras: {
    suave: '0 1px 2px rgb(var(--rgb-noche) / 6%), 0 6px 20px rgb(var(--rgb-noche) / 6%)',
    alta: '0 2px 4px rgb(var(--rgb-noche) / 8%), 0 16px 40px rgb(var(--rgb-noche) / 12%)',
    primario: '0 4px 12px rgb(var(--rgb-primario) / 28%)',
  },
  /** Espaciado en pasos de 4 y 8 px. */
  espacios: { 1: '4px', 2: '8px', 3: '12px', 4: '16px', 5: '20px', 6: '24px', 8: '32px' },
} as const;

export type Marca = typeof marca;
export type ColorMarca = keyof Marca['colores'];

/**
 * Datos de marca de la aseguradora, con los nombres de la tabla `aseguradora`
 * (03-modelo-de-datos.md). Por defecto, FeSeguros. Sin archivo de logo se muestra su nombre en texto
 * (T-173 #626).
 */
export interface MarcaAseguradora {
  razon_social: string;
  nombre_portal: string;
  logo_url: string | null;
  logo_blanco_url: string | null;
  /** Tamaño real del archivo del logo, para reservar su espacio. Por defecto, el de FeSeguros. */
  logo_ancho?: number;
  logo_alto?: number;
  color_primario: string;
}

/**
 * Archivos de logo de FeSeguros que muestra la web, servidos desde `public/marca/`. Bug #400: son
 * copias para pantalla, a 3 veces el alto mayor en que se muestran (46 px) y con paleta, de 8 KB cada
 * una. Los originales (`feseguros-logo.png` y `feseguros-logo-blanco.png`, 1153 × 262) siguen siendo
 * los de la marca: los usan los PDF de la API, que exigen que coincidan con el archivo.
 */
export const logosFeSeguros = {
  color: '/marca/feseguros-logo-pantalla.png',
  blanco: '/marca/feseguros-logo-blanco-pantalla.png',
  /** Tamaño real de los PNG, para reservar el espacio y evitar saltos al cargar. */
  ancho: 607,
  alto: 138,
} as const;

export const aseguradoraFeSeguros: MarcaAseguradora = {
  razon_social: 'FeSeguros',
  nombre_portal: marca.nombrePortal,
  logo_url: logosFeSeguros.color,
  logo_blanco_url: logosFeSeguros.blanco,
  color_primario: marca.colores.primario,
};

/**
 * Datos de la empresa que intervienen en la marca, con los nombres de la tabla `empresa`.
 * A propósito no incluye colores: la empresa no los puede cambiar (RN-ORG-07).
 */
export interface EmpresaMarca {
  razon_social: string;
  nombre_portal?: string | null;
  logo_url?: string | null;
}

/** Largo máximo de `empresa.nombre_portal` (RN-ORG-07, decisión #42). */
export const NOMBRE_PORTAL_EMPRESA_MAX = 60;

/**
 * RN-ORG-07: nombre visible del portal de la empresa, que va como texto secundario bajo
 * «Escuela de Prevención». Si `nombre_portal` está vacío, se usa la razón social.
 */
export function nombreVisibleEmpresa(empresa: EmpresaMarca): string {
  const nombre = empresa.nombre_portal?.trim() ?? '';
  return nombre === '' ? empresa.razon_social.trim() : nombre;
}

/** Formas societarias que no cuentan para las iniciales (S.A.C., S.A., E.I.R.L., S.R.L.…). */
const FORMA_SOCIETARIA =
  /[\s,]+(?:s\.?\s*a\.?\s*c\.?\s*s\.?|s\.?\s*a\.?\s*[ac]\.?|s\.?\s*c\.?\s*r\.?\s*l\.?|s\.?\s*r\.?\s*l\.?|e\.?\s*i\.?\s*r\.?\s*l\.?|s\.?\s*a\.?|s\.?\s*en\s*c\.?|ltda\.?|c[ií]a\.?)\s*$/iu;

/** Palabras que no son significativas para las iniciales. */
const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', '&']);

/**
 * Iniciales que se muestran en la ficha del menú lateral cuando la empresa no tiene logo
 * (T-100 #489): la primera letra de las dos primeras palabras significativas de su nombre visible,
 * sin la forma societaria («S.A.C.», «S.A.», «E.I.R.L.»…) ni artículos o preposiciones.
 * «Empresa Andina S.A.C.» → «EA»; un nombre de una sola palabra da una sola inicial.
 */
export function inicialesEmpresa(nombre: string): string {
  let limpio = nombre.trim();
  for (let previo = ''; previo !== limpio;) {
    previo = limpio;
    limpio = limpio.replace(FORMA_SOCIETARIA, '').trim();
  }
  const iniciales = limpio
    .split(/[\s\-–—/]+/u)
    .filter((palabra) => !PALABRAS_VACIAS.has(palabra.toLocaleLowerCase('es-PE')))
    .map((palabra) => /[\p{L}\p{N}]/u.exec(palabra)?.[0])
    .filter((letra): letra is string => letra !== undefined)
    .slice(0, 2)
    .join('');
  return iniciales.toLocaleUpperCase('es-PE');
}

function aKebab(nombre: string): string {
  return nombre.replace(/[A-Z]/g, (letra) => `-${letra.toLowerCase()}`);
}

/** «#287DA1» → «40 125 161», para usar el color con transparencia: `rgb(var(--rgb-primario) / 18%)`. */
function canales(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `${String((n >> 16) & 255)} ${String((n >> 8) & 255)} ${String(n & 255)}`;
}

/** Solo los colores de una marca: lo que cambia de una aseguradora a otra (T-173 #626). */
export function variablesDeColor(colores: Readonly<Record<ColorMarca, string>>): string {
  return [
    ...Object.entries(colores).map(([nombre, valor]) => `--color-${aKebab(nombre)}: ${valor};`),
    `--rgb-noche: ${canales(colores.noche)};`,
    `--rgb-primario: ${canales(colores.primario)};`,
  ].join('\n');
}

/**
 * Variables CSS de la marca para inyectarlas en `:root`: `--color-…`, `--fuente-base` y, desde la
 * renovación visual (T-92 #470), `--texto-…` (tamaños), `--radio-…`, `--sombra-…` y `--espacio-…`.
 */
export function variablesCss(m: Marca = marca): string {
  const grupo = (prefijo: string, valores: Record<string, string>) =>
    Object.entries(valores).map(([nombre, valor]) => `--${prefijo}-${aKebab(nombre)}: ${valor};`);
  return [
    variablesDeColor(m.colores),
    `--fuente-base: ${m.tipografia.familia};`,
    ...grupo('texto', m.tipografia.tamanos),
    ...grupo('radio', m.radios),
    ...grupo('sombra', m.sombras),
    ...grupo('espacio', m.espacios),
  ].join('\n');
}

function luminancia(hex: string): number {
  const valor = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (valor === undefined) throw new Error(`Color no válido: ${hex}`);
  const n = Number.parseInt(valor, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((canal) => {
    const c = canal / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relación de contraste de WCAG 2.1 entre dos colores hexadecimales (de 1 a 21). */
export function contraste(primerPlano: string, fondo: string): number {
  const a = luminancia(primerPlano);
  const b = luminancia(fondo);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Combinaciones de texto y fondo que usan los componentes. Todas deben llegar a 4.5:1
 * (WCAG 1.4.3, texto normal); las pruebas lo verifican.
 */
export const combinacionesDeTexto: readonly (readonly [ColorMarca, ColorMarca, string])[] = [
  ['texto', 'superficie', 'Texto sobre blanco'],
  ['texto', 'velo', 'Texto sobre el velo'],
  ['textoSecundario', 'velo', 'Texto secundario sobre el velo (pista, tarjeta resaltada)'],
  ['superficie', 'noche', 'Texto blanco sobre el menú lateral y los encabezados oscuros'],
  ['superficie', 'profundo', 'Texto blanco sobre el encabezado profundo'],
  ['claro', 'noche', 'Texto de apoyo sobre el encabezado oscuro'],
  ['claro', 'profundo', 'Texto de apoyo sobre el azul profundo'],
  ['menuTexto', 'noche', 'Opciones del menú lateral oscuro'],
  ['menuGrupo', 'noche', 'Títulos de grupo del menú lateral oscuro'],
  ['superficie', 'menuFicha', 'Nombre de la empresa en la ficha del menú lateral'],
  ['menuApoyo', 'menuFicha', '«Escuela de Prevención» en la ficha del menú lateral'],
  ['profundo', 'superficie', 'Iniciales de la empresa en el cuadro blanco de la ficha'],
  ['primarioOscuro', 'velo', 'Etiqueta informativa y enlaces sobre el velo'],
  ['texto', 'fondo', 'Texto sobre el fondo de página'],
  ['textoSecundario', 'superficie', 'Texto secundario sobre blanco'],
  ['textoSecundario', 'fondo', 'Texto secundario sobre el fondo de página'],
  ['superficie', 'primario', 'Botón primario'],
  ['superficie', 'primarioOscuro', 'Botón primario en hover'],
  ['superficie', 'errorTexto', 'Botón de peligro'],
  ['primarioOscuro', 'superficie', 'Enlaces y botón secundario'],
  ['primarioOscuro', 'fondo', 'Enlaces sobre el fondo de página'],
  ['primarioOscuro', 'fondoResaltado', 'Opción activa del menú'],
  ['exitoTexto', 'exitoFondo', 'Etiqueta y alerta de éxito'],
  ['advertenciaTexto', 'advertenciaFondo', 'Etiqueta y alerta de advertencia'],
  ['errorTexto', 'errorFondo', 'Etiqueta y alerta de error'],
  ['errorTexto', 'superficie', 'Mensaje de error de un campo'],
  ['primarioOscuro', 'fondoResaltado', 'Etiqueta y alerta informativa'],
  ['texto', 'fondoResaltado', 'Texto sobre el fondo resaltado (chip activo, fila propia)'],
];

/** Elementos no textuales (WCAG 1.4.11): deben llegar a 3:1 sobre su fondo. */
export const combinacionesNoTextuales: readonly (readonly [ColorMarca, ColorMarca, string])[] = [
  ['bordeControl', 'superficie', 'Borde de campos y casillas'],
  ['bordeControl', 'fondo', 'Borde de campos sobre el fondo de página'],
  ['foco', 'superficie', 'Indicador de foco'],
  ['foco', 'fondo', 'Indicador de foco sobre el fondo de página'],
  ['primario', 'superficie', 'Barra de progreso'],
  ['exito', 'superficie', 'Barra de progreso completa'],
  ['primario', 'velo', 'Barra de progreso sobre su pista'],
  ['bordeControl', 'velo', 'Borde de campos sobre el velo'],
];
