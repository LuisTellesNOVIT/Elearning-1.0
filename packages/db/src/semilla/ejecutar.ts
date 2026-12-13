// Comando de la semilla de la etapa 0 (issue #54): `pnpm --filter @novit/db semilla`.
// Usa DATABASE_URL y exige APP_ENTORNO=local o pruebas. Nunca se corre en producción.
// Corre como el usuario de DATABASE_URL, dueño de las tablas, que no está sujeto a la RLS (#52).
// También funciona dentro de `aplicarAlcance(tx, CONTEXTO_SISTEMA)` (semilla.integracion.test.ts).

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { avisoSuperadminSemilla, cargarSemillaEtapa0, verificarEntornoSemilla } from './semilla.js';

// Igual que prisma.config.ts: el .env de la raíz si existe. Las variables ya definidas en el entorno
// tienen prioridad sobre las del archivo.
const envRaiz = resolve(import.meta.dirname, '../../../../.env');
if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);

async function principal(): Promise<void> {
  verificarEntornoSemilla(process.env);
  const cliente = crearClientePrisma();
  try {
    const resumen = await cliente.$transaction((tx) => cargarSemillaEtapa0(tx), {
      timeout: 120_000,
    });
    console.log(
      `Semilla de la etapa 0 cargada: ${resumen.aseguradoras} aseguradora, ${resumen.empresas} empresa, ` +
        `${resumen.sedes} sedes, ${resumen.puestos} puestos, ${resumen.trabajadores} trabajadores y ` +
        `${resumen.cuentas_de_gestion} cuentas de gestión.`,
    );
    // Riesgo documentado de la cuenta superadmin de prueba (#143, B4).
    console.warn(avisoSuperadminSemilla());
  } finally {
    await cliente.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
