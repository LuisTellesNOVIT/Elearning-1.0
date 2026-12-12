/**
 * Tokens de la marca FeSeguros tomados del prototipo «NOVIT Learning».
 * Mínimo para la base técnica; el sistema de componentes se construye en el issue #56.
 */
export const marca = {
  nombrePortal: 'Escuela de Prevención',
  colores: {
    primario: '#287DA1',
    primarioOscuro: '#1F6283',
    texto: '#1B3A4B',
    textoSecundario: '#5A7184',
    borde: '#E4EAF2',
    fondo: '#F6F8FB',
    fondoResaltado: '#E6F3FB',
    exito: '#16A673',
  },
  tipografia: {
    familia: "Verdana, 'DejaVu Sans', Geneva, sans-serif",
  },
} as const;

export type Marca = typeof marca;

/** Variables CSS de la marca, para inyectarlas en `:root`. */
export function variablesCss(m: Marca = marca): string {
  const c = m.colores;
  return [
    `--color-primario: ${c.primario};`,
    `--color-primario-oscuro: ${c.primarioOscuro};`,
    `--color-texto: ${c.texto};`,
    `--color-texto-secundario: ${c.textoSecundario};`,
    `--color-borde: ${c.borde};`,
    `--color-fondo: ${c.fondo};`,
    `--color-fondo-resaltado: ${c.fondoResaltado};`,
    `--color-exito: ${c.exito};`,
    `--fuente-base: ${m.tipografia.familia};`,
  ].join('\n');
}
