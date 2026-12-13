import axe from 'axe-core';

/**
 * Reglas de axe-core (WCAG 2.0, 2.1 A y AA) que fallan en el nodo. El contraste se verifica
 * aparte, con los colores de la marca (marca.test.ts), porque jsdom no calcula estilos.
 */
export async function violacionesAccesibilidad(nodo: Element): Promise<string[]> {
  const resultado = await axe.run(nodo, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  return resultado.violations.map((v) => `${v.id}: ${v.help}`);
}
