import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { FullResult, Reporter, Suite } from '@playwright/test/reporter';
import { CASOS_ACTIVOS } from './activos.js';
import { type EstadoCaso, evaluarCasos, leerCasos } from './evaluar.js';
import { CARPETA_FEATURES } from './rutas.js';

/** Resume los casos CP en la consola y en la página de la CI, y falla si alguno no cuadra. */
export default class ReporteCasos implements Reporter {
  private suite: Suite | undefined;

  onBegin(_config: unknown, suite: Suite): void {
    this.suite = suite;
  }

  onEnd(resultado: FullResult): Promise<{ status: FullResult['status'] }> {
    const casos = readdirSync(CARPETA_FEATURES)
      .filter((f) => f.endsWith('.feature'))
      .sort()
      .flatMap((f) =>
        leerCasos(basename(f, '.feature'), readFileSync(join(CARPETA_FEATURES, f), 'utf8')),
      );

    const resultados = new Map<string, EstadoCaso[]>();
    for (const prueba of this.suite?.allTests() ?? []) {
      const codigo = prueba.tags.find((t) => t.startsWith('@CP-'))?.slice(1);
      if (codigo === undefined) continue;
      const salida = prueba.outcome();
      const estado =
        salida === 'skipped' ? 'pendiente' : salida === 'unexpected' ? 'fallido' : 'aprobado';
      resultados.set(codigo, [...(resultados.get(codigo) ?? []), estado]);
    }

    // En local se puede ejecutar solo una parte; en la CI deben estar todos.
    const { estados, problemas } = evaluarCasos(
      casos,
      CASOS_ACTIVOS,
      resultados,
      Boolean(process.env.CI),
    );

    const contar = (archivo: string | null, estado: EstadoCaso) =>
      casos.filter(
        (c) => (archivo === null || c.archivo === archivo) && estados.get(c.codigo) === estado,
      ).length;
    const fila = (nombre: string, archivo: string | null) =>
      `| ${nombre} | ${contar(archivo, 'aprobado')} | ${contar(archivo, 'fallido')} | ${contar(archivo, 'pendiente')} |`;
    const resumen = [
      `## Casos de prueba CP: ${contar(null, 'pendiente')} de ${casos.length} pendientes`,
      '',
      '| Archivo | Aprobados | Fallidos | Pendientes |',
      '| --- | ---: | ---: | ---: |',
      ...[...new Set(casos.map((c) => c.archivo))].map((a) => fila(a, a)),
      fila('**Total**', null),
      '',
      'Pendiente significa que la función o sus pasos aún no están construidos: no es un aprobado.',
      ...(problemas.length > 0 ? ['', '### Problemas', '', ...problemas.map((p) => `- ${p}`)] : []),
      '',
    ].join('\n');

    console.log(`\n${resumen}`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumen);

    return Promise.resolve({ status: problemas.length > 0 ? 'failed' : resultado.status });
  }
}
