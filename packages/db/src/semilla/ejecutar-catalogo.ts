// Comando del catálogo del prototipo (T-87, #458): `pnpm --filter @novit/db semilla:catalogo`.
// Con `--simular` hace toda la carga y la deshace: muestra qué crearía y no guarda nada.
// Usa DATABASE_URL (el dueño de las tablas) y exige APP_ENTORNO=local o pruebas, igual que la semilla
// base, que no se ejecuta aquí: debe estar cargada antes.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import { cargarSemillaCatalogo, type ResumenSemillaCatalogo } from './semilla-catalogo.js';
import { verificarEntornoSemilla } from './semilla.js';

class Simulacion extends Error {
  constructor(readonly resumen: ResumenSemillaCatalogo) {
    super('Simulación: no se guardó nada.');
  }
}

const ACCION_CURSO = {
  creado: 'nuevo',
  al_dia: 'ya cargado, al día',
  completado: 'ya cargado, sin ediciones: se agregan las preguntas que faltaban',
  editado: 'editado después de cargarlo: no se toca',
} as const;

function imprimir(r: ResumenSemillaCatalogo): void {
  for (const c of r.cursos) {
    console.log(
      `  Curso ${c.codigo.padEnd(6)} ${c.titulo} (${ACCION_CURSO[c.accion]})` +
        (c.accion === 'creado' ? `: ${c.lecciones} lecciones y ${c.preguntas} preguntas` : '') +
        (c.accion === 'completado' ? `: ${c.agregadas} preguntas agregadas` : ''),
    );
  }
  for (const ruta of r.rutas) {
    console.log(
      ruta.accion === 'creada'
        ? `  Ruta «${ruta.nombre}» (nueva, sin asignar): ${ruta.cursos.join(' → ')}`
        : `  Ruta «${ruta.nombre}» (ya existe: no se toca)`,
    );
  }
  const nuevos = r.cursos.filter((c) => c.accion === 'creado').length;
  const nuevas = r.rutas.filter((x) => x.accion === 'creada').length;
  const agregadas = r.cursos.reduce((n, c) => n + c.agregadas, 0);
  console.log(
    `  Total: ${nuevos} cursos nuevos, ${agregadas} preguntas agregadas a bancos ya cargados ` +
      `y ${nuevas} rutas nuevas.`,
  );
}

async function principal(): Promise<void> {
  const argumentos = process.argv.slice(2).filter((a) => a !== '--');
  const desconocido = argumentos.find((a) => a !== '--simular');
  if (desconocido !== undefined) {
    throw new Error(`Opción desconocida: ${desconocido}. La única opción es --simular.`);
  }
  const simular = argumentos.includes('--simular');

  // Igual que ejecutar.ts: el .env de la raíz si existe; el entorno tiene prioridad.
  const envRaiz = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);
  verificarEntornoSemilla(process.env);
  if (!contenidoMuestraPermitido(process.env)) {
    throw new Error('El catálogo es contenido de muestra y CONTENIDO_MUESTRA_PERMITIDO=false.');
  }

  const cliente = crearClientePrisma();
  try {
    // Contra una base remota son miles de idas y vueltas: hasta 15 minutos.
    const resumen = await cliente.$transaction(
      async (tx) => {
        const r = await cargarSemillaCatalogo(tx);
        if (simular) throw new Simulacion(r);
        return r;
      },
      { timeout: 900_000, maxWait: 30_000 },
    );
    console.log('Catálogo del prototipo cargado:');
    imprimir(resumen);
  } catch (error) {
    if (!(error instanceof Simulacion)) throw error;
    console.log('Simulación: esto haría la carga. No se guardó nada.');
    imprimir(error.resumen);
  } finally {
    await cliente.$disconnect();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
