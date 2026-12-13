// Se ejecuta en el build del servicio «api» de Vercel (vercel.json):
//   pnpm --filter @novit/db run migrate:despliegue
import { migrarDespliegue } from './migracion-despliegue.js';

process.exitCode = migrarDespliegue();
