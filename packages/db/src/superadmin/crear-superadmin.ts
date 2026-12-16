// T-46 (#313): `pnpm --filter @novit/db run crear-superadmin -- --tipo-documento dni ...`.
// Lo ejecuta NOVIT desde su terminal con el DATABASE_URL de producción en el entorno (README,
// «Primer superadmin en producción»). A diferencia de la semilla, funciona con APP_ENTORNO=produccion.
// No lee el .env: así nunca toma por error la base de desarrollo. No muestra el DATABASE_URL.
// P-171 (#371, T-67 #387): con `--reemitir` vuelve a emitir el enlace vencido del único superadmin
// invitado, si no hay ningún superadmin activo.

import { crearClientePrisma } from '../conexion.js';
import {
  analizarArgumentos,
  AYUDA,
  crearPrimerSuperadmin,
  ErrorPrimerSuperadmin,
  hostDeLaBase,
  ocultarSecretos,
  reemitirEnlaceSuperadmin,
  validarDatosPrimerSuperadmin,
  validarReemision,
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

function imprimirEnlace(enlace: string, expira: Date): void {
  console.log(`Enlace de activación (un solo uso; vence el ${fechaLima(expira)}, hora de Lima):`);
  console.log(`  ${enlace}`);
  console.log('');
  console.log(
    'Ábrelo en el navegador, define la contraseña y, en el primer ingreso, registra la app autenticadora.',
  );
  console.log('No compartas el enlace: quien lo abra primero define la contraseña.');
}

function urlDeLaTerminal(): string {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url.trim() === '') throw new ErrorPrimerSuperadmin([FALTA_URL]);
  return url;
}

async function reemitir(url: string, webOrigen: string): Promise<number> {
  console.log(`Base de datos: ${hostDeLaBase(url)} (la URL completa no se muestra).`);
  const cliente = crearClientePrisma(url);
  try {
    const r = await reemitirEnlaceSuperadmin(cliente, webOrigen);
    const correo = r.email === null ? '' : `, ${r.email}`;
    console.log('');
    console.log(
      `Enlace reemitido para el superadmin invitado: ${r.nombres} ${r.apellido_paterno} (${r.tipo_documento.toUpperCase()} ${r.nro_documento}${correo}).`,
    );
    console.log('Los enlaces anteriores ya no sirven.');
    imprimirEnlace(r.enlace, r.expira_en);
    return 0;
  } finally {
    await cliente.$disconnect();
  }
}

async function principal(): Promise<number> {
  const { valores, ayuda, reemitir: conReemitir } = analizarArgumentos(process.argv.slice(2));
  if (ayuda) {
    console.log(AYUDA);
    return 0;
  }
  if (conReemitir) {
    const { web_origen } = validarReemision(valores);
    return reemitir(urlDeLaTerminal(), web_origen);
  }
  const datos = validarDatosPrimerSuperadmin(valores);
  const url = urlDeLaTerminal();

  console.log(`Base de datos: ${hostDeLaBase(url)} (la URL completa no se muestra).`);
  const cliente = crearClientePrisma(url);
  try {
    const r = await crearPrimerSuperadmin(cliente, datos);
    console.log('');
    console.log(
      `Superadmin invitado: ${datos.nombres} ${datos.apellido_paterno} (${datos.tipo_documento.toUpperCase()} ${datos.nro_documento}, ${datos.email}).`,
    );
    imprimirEnlace(r.enlace, r.expira_en);
    return 0;
  } finally {
    await cliente.$disconnect();
  }
}

function titularError(): string {
  return process.argv.includes('--reemitir')
    ? 'No se reemitió el enlace'
    : 'No se creó el superadmin';
}

principal().then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (error: unknown) => {
    const url = process.env.DATABASE_URL;
    if (error instanceof ErrorPrimerSuperadmin) {
      console.error(`${titularError()}:`);
      for (const e of error.errores) console.error(`  - ${ocultarSecretos(e, url)}`);
      console.error('');
      console.error(AYUDA);
    } else {
      const mensaje = error instanceof Error ? error.message : String(error);
      console.error(`${titularError()}: ${ocultarSecretos(mensaje, url)}`);
    }
    process.exitCode = 1;
  },
);
