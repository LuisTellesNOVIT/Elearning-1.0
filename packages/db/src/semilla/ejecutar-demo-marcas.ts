// Carga de la demostración de la marca de salud (T-172 #625) como dueño de las tablas y en una sola
// transacción: si algo falla no queda a medias. La llama apps/api/src/semilla-demo-marcas.ts, que pone los
// logros en `alTerminar`: ese código solo recibe la transacción, ya con la RLS del contexto del sistema.
import { aplicarAlcance, CONTEXTO_SISTEMA, type TransaccionPrisma } from '../alcance.js';
import { crearClientePrisma } from '../conexion.js';
import { contenidoMuestraPermitido } from '../contenido-muestra.js';
import { GRANDIA_DEMO } from './datos-demo-grandia.js';
import { MARCA_DEMO } from './datos-demo-marcas.js';
import { cargarDemoGrandia, type ResumenDemoGrandia } from './semilla-demo-grandia.js';
import {
  cargarDemoMarcas,
  type ClavesDemo,
  type ResumenDemoMarcas,
  VARIABLE_CLAVE,
  VARIABLE_PIN,
} from './semilla-demo-marcas.js';
import { verificarEntornoSemilla } from './semilla.js';

/** Deshace la transacción y conserva lo que se habría hecho. */
class Simulacion<T> extends Error {
  constructor(readonly resultado: T) {
    super('Simulación: no se guardó nada.');
  }
}

type AlTerminar<T> = (
  tx: TransaccionPrisma,
  ahora: Date,
  empresas: readonly string[],
) => Promise<T>;

export const ejecutarDemoMarcas = <T>(
  alTerminar: AlTerminar<T>,
  simular = false,
): Promise<ResumenDemoMarcas & { logros: T }> =>
  ejecutarDemo(MARCA_DEMO.clave, cargarDemoMarcas, alTerminar, simular);

/** La de Grandia (T-180 #636), con las mismas variables para las claves. */
export const ejecutarDemoGrandia = <T>(
  alTerminar: AlTerminar<T>,
  simular = false,
): Promise<ResumenDemoGrandia & { logros: T }> =>
  ejecutarDemo(GRANDIA_DEMO.clave, cargarDemoGrandia, alTerminar, simular);

/** Usa DATABASE_URL y exige APP_ENTORNO=local o pruebas. Con `simular` lo hace y lo deshace. */
async function ejecutarDemo<R extends object, T>(
  marca: string,
  cargar: (tx: TransaccionPrisma, ahora: Date, secretos: ClavesDemo) => Promise<R>,
  alTerminar: AlTerminar<T>,
  simular: boolean,
): Promise<R & { logros: T }> {
  verificarEntornoSemilla(process.env);
  if (!contenidoMuestraPermitido(process.env)) {
    throw new Error('Es contenido de muestra y CONTENIDO_MUESTRA_PERMITIDO=false.');
  }
  const cliente = crearClientePrisma();
  try {
    return await cliente.$transaction(
      async (tx) => {
        const ahora = new Date();
        const resumen = await cargar(tx, ahora, {
          clave: process.env[VARIABLE_CLAVE],
          pin: process.env[VARIABLE_PIN],
        });
        const planes = await tx.empresa.findMany({
          where: { aseguradora: { clave: marca } },
          select: { id: true },
          orderBy: { razon_social: 'asc' },
        });
        await aplicarAlcance(tx, CONTEXTO_SISTEMA);
        const logros = await alTerminar(
          tx,
          ahora,
          planes.map((e) => e.id),
        );
        const hecho = { ...resumen, logros };
        if (simular) throw new Simulacion(hecho);
        return hecho;
      },
      // Unas 9,100 consultas seguidas: con 100 ms de ida y vuelta a la base son 15 minutos.
      { timeout: 3_600_000, maxWait: 30_000 },
    );
  } catch (error) {
    if (error instanceof Simulacion) {
      return error.resultado as R & { logros: T };
    }
    throw error;
  } finally {
    await cliente.$disconnect();
  }
}
