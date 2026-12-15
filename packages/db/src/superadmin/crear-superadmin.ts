// T-46 (#313): `pnpm --filter @novit/db run crear-superadmin -- --tipo-documento dni ...`.
// Lo ejecuta NOVIT desde su terminal con el DATABASE_URL de producción en el entorno (README,
// «Primer superadmin en producción»). A diferencia de la semilla, funciona con APP_ENTORNO=produccion.
// No lee el .env: así nunca toma por error la base de desarrollo. No muestra el DATABASE_URL.

import { crearClientePrisma } from '../conexion.js';
import {
  analizarArgumentos,
  AYUDA,
  crearPrimerSuperadmin,
  ErrorPrimerSuperadmin,
  hostDeLaBase,
  ocultarSecretos,
  validarDatosPrimerSuperadmin,
} from './primer-superadmin.js';

const FALTA_URL =
  'Falta DATABASE_URL en esta terminal. Defínela solo para esta sesión (no en un archivo) y vuelve a ejecutar el comando.';

function fechaLima(fecha: Date): string {
  return fecha.toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

async function principal(): Promise<number> {
  const { valores, ayuda } = analizarArgumentos(process.argv.slice(2));
  if (ayuda) {
    console.log(AYUDA);
    return 0;
  }
  const datos = validarDatosPrimerSuperadmin(valores);
  const url = process.env.DATABASE_URL;
  if (url === undefined || url.trim() === '') throw new ErrorPrimerSuperadmin([FALTA_URL]);

  console.log(`Base de datos: ${hostDeLaBase(url)} (la URL completa no se muestra).`);
  const cliente = crearClientePrisma(url);
  try {
    const r = await crearPrimerSuperadmin(cliente, datos);
    console.log('');
    console.log(
      `Superadmin invitado: ${datos.nombres} ${datos.apellido_paterno} (${datos.tipo_documento.toUpperCase()} ${datos.nro_documento}, ${datos.email}).`,
    );
    console.log(
      `Enlace de activación (un solo uso; vence el ${fechaLima(r.expira_en)}, hora de Lima):`,
    );
    console.log(`  ${r.enlace}`);
    console.log('');
    console.log(
      'Ábrelo en el navegador, define la contraseña y, en el primer ingreso, registra la app autenticadora.',
    );
    console.log('No compartas el enlace: quien lo abra primero define la contraseña.');
    return 0;
  } finally {
    await cliente.$disconnect();
  }
}

principal().then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (error: unknown) => {
    const url = process.env.DATABASE_URL;
    if (error instanceof ErrorPrimerSuperadmin) {
      console.error('No se creó el superadmin:');
      for (const e of error.errores) console.error(`  - ${ocultarSecretos(e, url)}`);
      console.error('');
      console.error(AYUDA);
    } else {
      const mensaje = error instanceof Error ? error.message : String(error);
      console.error(`No se creó el superadmin: ${ocultarSecretos(mensaje, url)}`);
    }
    process.exitCode = 1;
  },
);
