export type EstadoCaso = 'aprobado' | 'fallido' | 'pendiente';

export interface Caso {
  /** Código del caso, por ejemplo «CP-EVA-01». */
  codigo: string;
  /** Nombre del .feature, sin extensión. */
  archivo: string;
}

export interface Evaluacion {
  estados: Map<string, EstadoCaso>;
  /** Motivos por los que la ejecución no puede darse por buena. */
  problemas: string[];
}

/**
 * Etiqueta de un caso que otro reemplazó (09-casos-de-prueba.md, T-58 #377): conserva su código en
 * la especificación, pero no se ejecuta ni se cuenta. Playwright lo excluye en playwright.config.ts.
 */
export const ETIQUETA_REEMPLAZADO = '@reemplazado';

/**
 * Extrae los casos de un .feature. Cada escenario debe llevar exactamente una etiqueta @CP-….
 * Los escenarios con @reemplazado no se devuelven.
 */
export function leerCasos(archivo: string, contenido: string): Caso[] {
  const casos: Caso[] = [];
  let etiquetas: string[] = [];
  let reemplazado = false;
  for (const linea of contenido.split('\n').map((l) => l.trim())) {
    if (linea.startsWith('@')) {
      const todas = linea.split(/\s+/);
      etiquetas.push(...todas.filter((e) => e.startsWith('@CP-')));
      reemplazado ||= todas.includes(ETIQUETA_REEMPLAZADO);
    } else if (/^(Escenario|Ejemplo|Esquema del escenario)\b.*:/.test(linea)) {
      const [etiqueta] = etiquetas;
      if (etiqueta === undefined || etiquetas.length > 1) {
        throw new Error(`${archivo}: «${linea}» debe tener una sola etiqueta @CP-….`);
      }
      if (!reemplazado) casos.push({ codigo: etiqueta.slice(1), archivo });
      etiquetas = [];
      reemplazado = false;
    }
  }
  return casos;
}

/**
 * Cruza los casos de la especificación con los activos y con lo que ejecutó Playwright.
 * Un caso solo cuenta como aprobado si está activo y todas sus pruebas pasaron.
 */
export function evaluarCasos(
  casos: readonly Caso[],
  activos: readonly string[],
  resultados: ReadonlyMap<string, readonly EstadoCaso[]>,
  exigirTodos: boolean,
): Evaluacion {
  const estados = new Map<string, EstadoCaso>();
  const problemas: string[] = [];
  const conocidos = new Set(casos.map((c) => c.codigo));

  if (conocidos.size !== casos.length) problemas.push('Hay códigos CP repetidos en los .feature.');
  for (const codigo of activos) {
    if (!conocidos.has(codigo))
      problemas.push(`${codigo} está activo, pero no existe en los .feature.`);
  }
  for (const codigo of conocidos) {
    const obtenidos = resultados.get(codigo) ?? [];
    if (obtenidos.length === 0 && exigirTodos) {
      problemas.push(`${codigo} no llegó a Playwright.`);
    }
    const estado = resumir(obtenidos);
    const activo = activos.includes(codigo);
    if (activo && estado === 'pendiente' && (exigirTodos || obtenidos.length > 0)) {
      problemas.push(`${codigo} está activo, pero no se ejecutó completo: revisa sus pasos.`);
    }
    if (!activo && estado !== 'pendiente') {
      problemas.push(`${codigo} ya tiene todos sus pasos: agrégalo a casos/activos.ts.`);
    }
    estados.set(codigo, activo || estado === 'fallido' ? estado : 'pendiente');
  }
  return { estados, problemas };
}

function resumir(obtenidos: readonly EstadoCaso[]): EstadoCaso {
  if (obtenidos.includes('fallido')) return 'fallido';
  if (obtenidos.length === 0 || obtenidos.includes('pendiente')) return 'pendiente';
  return 'aprobado';
}
