import 'reflect-metadata';
import { verificarEntornoSemilla } from '@novit/db/semilla';
import { BaseDatos } from './base-datos/base-datos.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { logrosDeSemilla } from './logros/semilla-logros.js';

/**
 * Último paso de `pnpm --filter @novit/db semilla` (#354): las insignias retroactivas de RN-LOG-07 de
 * la semilla de Empresa Andina, sin esperar al job de las 00:30. Exige APP_ENTORNO=local o pruebas,
 * como la semilla: nunca en producción.
 */
async function ejecutar(): Promise<void> {
  cargarEntornoLocal();
  verificarEntornoSemilla(process.env);
  const bd = new BaseDatos(process.env.DATABASE_URL);
  const r = await logrosDeSemilla(bd, new Date());
  process.stdout.write(
    `Logros de la semilla (RN-LOG-07): ${String(r.insignias)} insignias y ${String(r.puntos)} ` +
      `movimientos de puntos nuevos de ${String(r.usuarios)} personas.\n`,
  );
}

ejecutar().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  },
);
