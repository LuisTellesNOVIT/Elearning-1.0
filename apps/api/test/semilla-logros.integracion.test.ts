import 'reflect-metadata';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  crearClientePrisma,
  type TransaccionPrisma,
} from '@novit/db';
import { cargarSemilla, DNI, EMPRESA, serializarSemilla } from '@novit/db/semilla';
import { describe, expect, it } from 'vitest';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import { InsigniasService } from '../src/logros/insignias.service.js';
import { ACCION_RETROACTIVO, LogrosService } from '../src/logros/logros.service.js';
import { PuntosService } from '../src/logros/puntos.service.js';

// #354 (RN-LOG-07): la semilla de Empresa Andina termina con las insignias retroactivas, sin avisos y
// con la marca del job en registro_auditoria; cargarla dos veces no duplica nada. Todo en una
// transacción que se deshace al final: la semilla como dueña de las tablas (como su comando) y el
// retroactivo con el contexto del sistema y la RLS (como `logrosDeSemilla`).

class Deshacer extends Error {}

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

async function insigniasDeNorma(tx: TransaccionPrisma): Promise<string[]> {
  const filas = await tx.insigniaUsuario.findMany({
    where: { usuario: { nro_documento: DNI.norma, empresa: { ruc: EMPRESA.ruc } } },
    select: { insignia: { select: { clave: true } } },
  });
  return filas.map((f) => f.insignia.clave).sort();
}

async function conteos(tx: TransaccionPrisma) {
  const empresa = { usuario: { empresa: { ruc: EMPRESA.ruc } } };
  return {
    insignias: await tx.insigniaUsuario.count({ where: empresa }),
    puntos: await tx.registroPuntos.count({ where: empresa }),
    avisos: await tx.notificacion.count({ where: empresa }),
    marcas: await tx.registroAuditoria.count({ where: { accion: ACCION_RETROACTIVO } }),
  };
}

describe('Semilla con logros retroactivos (#354, RN-LOG-07)', { timeout: 900_000 }, () => {
  it('RN-LOG-07: tras la semilla Norma tiene sus insignias, sin avisos; la segunda carga no duplica', async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    const ahora = new Date('2026-12-15T15:00:00Z');
    const cliente = crearClientePrisma(url);
    const logros = new LogrosService(
      new BaseDatos(undefined),
      new PuntosService(),
      new InsigniasService(),
    );
    const semilla = async (tx: TransaccionPrisma) => {
      await tx.$executeRawUnsafe('RESET ROLE');
      await cargarSemilla(tx, ahora);
      await aplicarAlcance(tx, CONTEXTO_SISTEMA);
    };
    let fin: unknown;
    try {
      await cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          // Como en una base recién sembrada antes de #354: sin insignias de Empresa Andina. La marca
          // no se puede quitar (registro_auditoria es de solo inserción, RN-SEG-12).
          await tx.insigniaUsuario.deleteMany({
            where: { usuario: { empresa: { ruc: EMPRESA.ruc } } },
          });
          await semilla(tx);
          expect(await insigniasDeNorma(tx)).toEqual([]);
          // Solo Empresa Andina: no se toca a las personas de otras pruebas que corren en paralelo.
          const andina = [(await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } })).id];
          const antes = await conteos(tx);
          const resumen = await logros.retroactivoEnTransaccion(tx, ahora, andina);
          const primera = await conteos(tx);

          // Norma (45392423), con 3 certificados, ya no ve «0 de 9».
          const deNorma = await insigniasDeNorma(tx);
          expect(deNorma).toEqual(expect.arrayContaining(['a_la_primera', 'primer_certificado']));
          expect(resumen.insignias).toBeGreaterThan(0);
          expect(primera.insignias).toBeGreaterThan(antes.insignias);
          // Sin avisos en la campana (RN-LOG-07) y con la marca que el job revisa.
          expect(primera.avisos).toBe(antes.avisos);
          expect(primera.marcas).toBe(Math.max(antes.marcas, 1));

          // Segunda carga completa: nada se duplica y la marca sigue siendo una.
          await semilla(tx);
          const otra = await logros.retroactivoEnTransaccion(tx, ahora, andina);
          expect(otra.insignias).toBe(0);
          expect(await conteos(tx)).toEqual(primera);
          expect(await insigniasDeNorma(tx)).toEqual(deNorma);
          throw new Deshacer();
        },
        { timeout: 900_000 },
      );
    } catch (error) {
      fin = error;
    } finally {
      await cliente.$disconnect();
    }
    if (!(fin instanceof Deshacer)) throw fin;
  });
});
