// Vercel (Services, preset NestJS) sirve el contenido de dist/ como raíz de la función
// (/var/task/main.js), sin el package.json de apps/api. Sin "type": "module" a su lado,
// Node carga main.js como CommonJS y falla con «Cannot use import statement outside a module».
// Este paso deja un package.json mínimo en dist/ para que Node lo trate como módulo ES (#55).
import { writeFileSync } from 'node:fs';

writeFileSync(
  new URL('../dist/package.json', import.meta.url),
  `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
);
