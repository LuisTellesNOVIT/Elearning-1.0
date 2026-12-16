import { randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { bd } from '../casos/datos.js';
import {
  crearEmpresaEmifast,
  emifast,
  type Emifast,
  type EmpresaEmifast,
  prepararEmifast,
} from '../casos/datos-emifast.js';
import { CARPETA_RESULTADOS, tablaMarkdown } from './comun.js';

/**
 * T-66 (#385, §11): «50 empresas y 10,000 usuarios activos; lotes de Emifast de 1,000 trabajadores
 * en menos de 2 minutos».
 *
 * 1. Genera la escala inicial por la propia API de Emifast, como llegaría en producción: 50 empresas
 *    (PUT /emifast/empresas/{ruc}) con 200 trabajadores cada una (POST …/trabajadores), y deja a los
 *    10,000 como activos (estado `activo`, correo verificado y PIN), como si ya se hubieran activado.
 * 2. Mide lotes de 1,000 trabajadores, desde el POST (202) hasta que GET /emifast/lotes/{id}
 *    responde `procesado`, tres veces cada caso:
 *    - alta inicial: 1,000 trabajadores nuevos en una empresa nueva;
 *    - renovación: la planilla de una de las 50 empresas, con sus 200 trabajadores y 800 nuevos.
 *
 * Si la base tiene pg_stat_statements, cuenta además las sentencias SQL de cada lote para estimar el
 * efecto de la latencia de red de Neon, que en local no existe (LEEME.md).
 */

const EMPRESAS = Number(process.env.E2E_ESCALA_EMPRESAS ?? 50);
const TRABAJADORES_POR_EMPRESA = Number(process.env.E2E_ESCALA_TRABAJADORES ?? 200);
const TAMANO_LOTE = 1000;
const LIMITE_MS = 120_000;
const REPETICIONES_LOTE = 3;

const NOMBRES = ['Norma', 'Juan', 'Rosa', 'Luis', 'Carmen', 'Jorge', 'Lucía', 'Pedro', 'Elena'];
const APELLIDOS = ['Quispe', 'Mamani', 'Huamán', 'Flores', 'Condori', 'Ramos', 'Chávez', 'Rojas'];
const PUESTOS = ['Operario de planta', 'Ayudante de almacén', 'Supervisor SST', 'Electricista'];
const elegir = <T>(lista: readonly T[]): T => lista[randomInt(lista.length)] as T;

/** DNI únicos en toda la corrida: un lote con un DNI repetido terminaría con errores. */
const usados = new Set<string>();
function dniNuevo(): string {
  for (;;) {
    const dni = String(randomInt(10_000_000, 99_999_999));
    if (!usados.has(dni)) {
      usados.add(dni);
      return dni;
    }
  }
}

const trabajador = (dni = dniNuevo()) => ({
  nro_documento: dni,
  nombres: elegir(NOMBRES),
  apellido_paterno: elegir(APELLIDOS),
  apellido_materno: elegir(APELLIDOS),
  sede: elegir(['Planta Lima', 'Unidad Minera Sur']),
  puesto: elegir(PUESTOS),
  nivel: 'operativo',
});

type Trabajador = ReturnType<typeof trabajador>;

async function enviarLote(e: Emifast, destino: EmpresaEmifast, filas: Trabajador[]) {
  const r = await emifast(e, 'POST', `/empresas/${destino.ruc}/trabajadores`, {
    poliza_numero: destino.poliza,
    trabajadores: filas,
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(202);
  return String(r.cuerpo.lote_id);
}

/** Espera a que el lote termine (procesado o procesado_con_errores), hasta `limite` ms. */
async function esperar(e: Emifast, loteId: string, limite: number) {
  const inicio = Date.now();
  for (;;) {
    const r = await emifast(e, 'GET', `/lotes/${loteId}`);
    const estado = String(r.cuerpo.estado);
    if (estado.startsWith('procesado')) return r.cuerpo;
    if (Date.now() - inicio > limite) throw new Error(`El lote ${loteId} sigue en «${estado}».`);
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
}

/** Sentencias ejecutadas en la base según pg_stat_statements, o null si no está instalada. */
async function sentencias(): Promise<number | null> {
  try {
    const filas = await bd().$queryRawUnsafe<{ total: bigint }[]>(
      'SELECT coalesce(sum(calls), 0)::bigint AS total FROM pg_stat_statements',
    );
    return Number(filas[0]?.total ?? 0);
  } catch {
    return null;
  }
}

test('§11: lote de Emifast de 1,000 trabajadores con 50 empresas y 10,000 usuarios (T-66 #385)', async () => {
  test.setTimeout(60 * 60_000);
  const e = await prepararEmifast();

  // 1. Escala inicial: las 50 empresas, con sus planillas en paralelo.
  const inicioGeneracion = Date.now();
  const empresas: { destino: EmpresaEmifast; trabajadores: Trabajador[] }[] = [];
  for (let i = 0; i < EMPRESAS; i++) {
    const destino = await crearEmpresaEmifast(e);
    const trabajadores = Array.from({ length: TRABAJADORES_POR_EMPRESA }, () => trabajador());
    empresas.push({ destino, trabajadores });
  }
  const lotes = await Promise.all(
    empresas.map(({ destino, trabajadores }) => enviarLote(e, destino, trabajadores)),
  );
  for (const id of lotes) {
    const lote = await esperar(e, id, 30 * 60_000);
    expect(lote.estado, JSON.stringify(lote.errores)).toBe('procesado');
  }
  const ids = empresas.map((x) => x.destino.empresa);
  const activados = await bd().usuario.updateMany({
    where: { empresa_id: { in: ids }, estado: 'pre_matriculado' },
    data: {
      estado: 'activo',
      correo_verificado_en: new Date(),
      pin_hash: 'pin-de-escala-no-sirve-para-ingresar',
    },
  });
  const generacionMs = Date.now() - inicioGeneracion;
  const totales = {
    empresas: await bd().empresa.count(),
    usuarios: await bd().usuario.count(),
    activos: await bd().usuario.count({ where: { estado: 'activo' } }),
    matriculas: await bd().matricula.count(),
    planilla: await bd().planillaTrabajador.count(),
  };
  console.log(
    `Escala generada en ${(generacionMs / 1000).toFixed(1)} s: ${activados.count} activados; ` +
      JSON.stringify(totales),
  );
  expect(totales.empresas).toBeGreaterThanOrEqual(EMPRESAS);
  expect(totales.activos).toBeGreaterThanOrEqual(EMPRESAS * TRABAJADORES_POR_EMPRESA);

  // 2. Los lotes medidos, uno detrás del otro: tres de cada caso.
  const casos: { caso: string; destino: EmpresaEmifast; filas: Trabajador[] }[] = [];
  for (let i = 0; i < REPETICIONES_LOTE; i++) {
    casos.push({
      caso: `Alta inicial: 1,000 nuevos en una empresa nueva (${i + 1})`,
      destino: await crearEmpresaEmifast(e),
      filas: Array.from({ length: TAMANO_LOTE }, () => trabajador()),
    });
  }
  for (const [i, existente] of empresas.slice(0, REPETICIONES_LOTE).entries()) {
    casos.push({
      caso: `Renovación: ${existente.trabajadores.length} que ya están y el resto nuevos (${i + 1})`,
      destino: existente.destino,
      filas: [
        ...existente.trabajadores,
        ...Array.from({ length: TAMANO_LOTE - existente.trabajadores.length }, () => trabajador()),
      ],
    });
  }
  const filas: Record<string, string | number>[] = [];
  for (const { caso, destino, filas: trabajadores } of casos) {
    const antes = await sentencias();
    const inicio = Date.now();
    const id = await enviarLote(e, destino, trabajadores);
    const recibidoMs = Date.now() - inicio;
    const lote = await esperar(e, id, 10 * 60_000);
    const totalMs = Date.now() - inicio;
    const despues = await sentencias();
    const sql = antes === null || despues === null ? null : despues - antes;
    const fila = {
      caso,
      estado: String(lote.estado),
      'POST 202 (s)': (recibidoMs / 1000).toFixed(2),
      'hasta procesado (s)': (totalMs / 1000).toFixed(1),
      creados: Number(lote.creados),
      actualizados: Number(lote.actualizados),
      matrículas: Number(lote.matriculas),
      'sentencias SQL': sql ?? '—',
      cumple: totalMs < LIMITE_MS ? 'sí' : 'no',
    };
    filas.push(fila);
    console.log(JSON.stringify(fila));
    expect(lote.estado, JSON.stringify(lote.errores)).toBe('procesado');
    expect.soft(totalMs, `${caso}: ${totalMs} ms`).toBeLessThan(LIMITE_MS);
  }
  mkdirSync(CARPETA_RESULTADOS, { recursive: true });
  const informe =
    `Escala: ${JSON.stringify(totales)}; generada en ${(generacionMs / 1000).toFixed(1)} s ` +
    `(${EMPRESAS} lotes de ${TRABAJADORES_POR_EMPRESA}).\n\n${tablaMarkdown(filas)}\n`;
  writeFileSync(join(CARPETA_RESULTADOS, 'escala-emifast.md'), informe);
  console.log(`\n${informe}`);
});
