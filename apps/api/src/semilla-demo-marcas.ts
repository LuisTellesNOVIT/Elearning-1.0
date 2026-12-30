// Deja lista la demostración de la marca de salud (T-172 #625) sobre una base que ya tiene la semilla:
// `pnpm --filter @novit/db semilla:demo-marcas`. Con `--simular` lo hace y lo deshace. Se puede repetir.
// Usa DATABASE_URL (el dueño de las tablas), exige APP_ENTORNO=local o pruebas y lee las claves de
// DEMO_MARCAS_CLAVE y DEMO_MARCAS_PIN.
import 'reflect-metadata';
import { ejecutarDemoGrandia, ejecutarDemoMarcas } from '@novit/db/semilla';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { logrosDeEmpresas } from './logros/semilla-logros.js';

async function ejecutar(): Promise<void> {
  const simular = process.argv.includes('--simular');
  cargarEntornoLocal();
  // `--marca=grandia` carga esa marca (T-180 #636); sin él, la de salud.
  const cargar = process.argv.includes('--marca=grandia')
    ? ejecutarDemoGrandia
    : ejecutarDemoMarcas;
  const r = await cargar(logrosDeEmpresas, simular);
  process.stdout.write(
    `${simular ? 'Simulación, no se guardó nada:\n' : ''}${JSON.stringify(r, null, 2)}\n`,
  );
}

ejecutar().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  },
);
