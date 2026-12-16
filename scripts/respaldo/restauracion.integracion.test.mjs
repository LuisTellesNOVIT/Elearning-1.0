// Prueba de integración de la copia y la restauración (T-62 #381) contra un PostgreSQL de pruebas.
//
// Uso: RESPALDO_PRUEBAS_URL=postgresql://…/ci node --test scripts/respaldo/restauracion.integracion.test.mjs
//   RESPALDO_PRUEBAS_URL es una base de PRUEBAS ya migrada y con la semilla (la de la CI o una
//   temporal local, nunca la de Neon del .env). El usuario debe poder crear bases: la prueba crea
//   bases t62_* en el mismo servidor y las borra al final. Sin la variable, la prueba se omite.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { promisify } from 'node:util';

const ejecutar = promisify(execFile);
const DIR = resolve(import.meta.dirname);
const ORIGEN = process.env.RESPALDO_PRUEBAS_URL;
const CLAVE = randomBytes(48).toString('base64');

function urlDe(base) {
  const url = new URL(ORIGEN);
  url.pathname = `/${base}`;
  return url.toString();
}

async function psql(url, sql) {
  const { stdout } = await ejecutar('psql', [
    '-X',
    '-A',
    '-t',
    '-q',
    '-v',
    'ON_ERROR_STOP=1',
    '-d',
    url,
    '-c',
    sql,
  ]);
  return stdout.trim();
}

/** Corre un script y devuelve { codigo, salida } sin lanzar si falla. */
async function script(nombre, args, env) {
  try {
    const { stdout, stderr } = await ejecutar(join(DIR, nombre), args, {
      env: { ...process.env, GITHUB_ACTIONS: '', ...env },
      maxBuffer: 20 * 1024 * 1024,
    });
    return { codigo: 0, salida: stdout + stderr };
  } catch (error) {
    return { codigo: error.code, salida: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

describe(
  'T-62 copia diaria y restauración probada',
  { skip: !ORIGEN && 'sin RESPALDO_PRUEBAS_URL' },
  () => {
    const bases = [];
    let carpeta;
    let copia;

    async function baseNueva() {
      const nombre = `t62_${process.pid}_${bases.length}`;
      await psql(ORIGEN, `DROP DATABASE IF EXISTS ${nombre}`);
      await psql(ORIGEN, `CREATE DATABASE ${nombre}`);
      bases.push(nombre);
      return urlDe(nombre);
    }

    async function restaurar(destino, clave = CLAVE) {
      return script('restaurar.sh', [copia], {
        RESPALDO_CLAVE: clave,
        RESTAURAR_DATABASE_URL: destino,
        RESPALDO_DATABASE_URL: ORIGEN,
      });
    }

    before(async () => {
      carpeta = await mkdtemp(join(tmpdir(), 't62-integracion-'));
      const r = await script('respaldar.sh', [carpeta], {
        RESPALDO_DATABASE_URL: ORIGEN,
        RESPALDO_CLAVE: CLAVE,
      });
      assert.equal(r.codigo, 0, r.salida);
      const archivos = (await readdir(carpeta)).filter((a) => a.endsWith('.tar.enc'));
      assert.equal(archivos.length, 1);
      copia = join(carpeta, archivos[0]);
      assert.ok(r.salida.trim().endsWith(copia), 'la última línea es la ruta de la copia');
      assert.equal(r.salida.includes(ORIGEN), false, 'nunca imprime la URL de la base');
    });

    after(async () => {
      for (const base of bases) await psql(ORIGEN, `DROP DATABASE IF EXISTS ${base} WITH (FORCE)`);
      if (carpeta) await rm(carpeta, { recursive: true, force: true });
    });

    it('restaura en una base vacía: datos, seguridad, auditoría y RLS coinciden', async () => {
      const destino = await baseNueva();
      const r = await restaurar(destino);
      assert.equal(r.codigo, 0, r.salida);
      assert.match(r.salida, /Datos: coinciden las \d+ tablas y sus \d+ filas/);
      assert.match(r.salida, /Seguridad: coinciden RLS, políticas, triggers, funciones y permisos/);
      assert.match(r.salida, /Restauración completa y verificada/);
      // La semilla llegó entera: la empresa de la semilla y su auditoría.
      assert.equal(
        await psql(destino, "SELECT count(*) FROM empresa WHERE ruc = '20512345671'"),
        '1',
      );
      assert.equal(
        await psql(destino, 'SELECT count(*) FROM registro_auditoria'),
        await psql(ORIGEN, 'SELECT count(*) FROM registro_auditoria'),
      );
    });

    it('se niega a restaurar en una base que ya tiene tablas', async () => {
      const destino = await baseNueva();
      await psql(destino, 'CREATE TABLE ajena (id int)');
      const r = await restaurar(destino);
      assert.notEqual(r.codigo, 0);
      assert.match(r.salida, /La base destino no está vacía/);
    });

    it('se niega a restaurar sobre la base de origen', async () => {
      const r = await restaurar(ORIGEN);
      assert.notEqual(r.codigo, 0);
      assert.match(r.salida, /es la misma base que RESPALDO_DATABASE_URL/);
    });

    it('con otra clave no descifra ni toca la base destino', async () => {
      const destino = await baseNueva();
      const r = await restaurar(destino, randomBytes(48).toString('base64'));
      assert.notEqual(r.codigo, 0);
      assert.match(r.salida, /no es la que la cifró o el archivo está alterado/);
      assert.equal(
        await psql(destino, "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'"),
        '0',
      );
    });

    it('sin secretos falla con un mensaje que nombra la variable', async () => {
      const sinUrl = await script('respaldar.sh', [carpeta], {
        RESPALDO_DATABASE_URL: '',
        RESPALDO_CLAVE: CLAVE,
      });
      assert.notEqual(sinUrl.codigo, 0);
      assert.match(sinUrl.salida, /Falta la variable RESPALDO_DATABASE_URL/);
      const sinClave = await script('respaldar.sh', [carpeta], {
        RESPALDO_DATABASE_URL: ORIGEN,
        RESPALDO_CLAVE: '',
      });
      assert.notEqual(sinClave.codigo, 0);
      assert.match(sinClave.salida, /Falta la variable RESPALDO_CLAVE/);
    });

    describe('verificar.sh detecta una restauración que no coincide', () => {
      let carpetaCopia;
      before(async () => {
        // La copia descifrada, para llamar a verificar.sh directamente.
        carpetaCopia = await mkdtemp(join(tmpdir(), 't62-copia-'));
        await ejecutar(
          'node',
          [join(DIR, 'cifrado.mjs'), 'descifrar', copia, join(carpetaCopia, 'c.tar')],
          {
            env: { ...process.env, RESPALDO_CLAVE: CLAVE },
          },
        );
        await ejecutar('tar', ['-C', carpetaCopia, '-xf', join(carpetaCopia, 'c.tar')]);
      });
      after(async () => {
        await rm(carpetaCopia, { recursive: true, force: true });
      });

      async function restaurarYAlterar(sql) {
        const destino = await baseNueva();
        assert.equal((await restaurar(destino)).codigo, 0);
        await psql(destino, sql);
        const [sub] = (await readdir(carpetaCopia)).filter((a) => a.startsWith('novit-respaldo-'));
        return script('verificar.sh', [destino, join(carpetaCopia, sub)], {});
      }

      it('una fila cambiada', async () => {
        const r = await restaurarYAlterar(
          "UPDATE sede SET nombre = nombre || ' (alterada)' WHERE ctid = (SELECT ctid FROM sede LIMIT 1)",
        );
        assert.notEqual(r.codigo, 0);
        assert.match(r.salida, /Tablas con datos distintos/);
        assert.match(r.salida, /^[-+]sede\|/m);
      });

      it('sin la auditoría solo inserción (#53)', async () => {
        const r = await restaurarYAlterar(
          'DROP TRIGGER registro_auditoria_sin_vaciado ON registro_auditoria',
        );
        assert.notEqual(r.codigo, 0);
        assert.match(r.salida, /registro_auditoria\.registro_auditoria_sin_vaciado/);
      });

      it('sin la RLS de una tabla (#52)', async () => {
        const r = await restaurarYAlterar('ALTER TABLE empresa DISABLE ROW LEVEL SECURITY');
        assert.notEqual(r.codigo, 0);
        assert.match(r.salida, /^-rls\|empresa\|true/m);
      });
    });

    describe('comprobaciones activas (sql/comprobaciones.sql)', () => {
      async function comprobar(sql) {
        const destino = await baseNueva();
        assert.equal((await restaurar(destino)).codigo, 0);
        await psql(destino, sql);
        try {
          await ejecutar('psql', [
            '-X',
            '-q',
            '-v',
            'ON_ERROR_STOP=1',
            '-d',
            destino,
            '-f',
            join(DIR, 'sql/comprobaciones.sql'),
          ]);
          return '';
        } catch (error) {
          return String(error.stderr);
        }
      }

      it('fallan si registro_auditoria admite TRUNCATE', async () => {
        const error = await comprobar(
          'DROP TRIGGER registro_auditoria_sin_vaciado ON registro_auditoria',
        );
        assert.match(error, /registro_auditoria admitió TRUNCATE/);
      });

      it('fallan si registro_auditoria admite UPDATE', async () => {
        const error = await comprobar(
          'DROP TRIGGER registro_auditoria_sin_cambios ON registro_auditoria',
        );
        assert.match(error, /registro_auditoria admitió UPDATE/);
      });

      it('fallan si novit_app ve filas sin contexto', async () => {
        const error = await comprobar('ALTER TABLE empresa DISABLE ROW LEVEL SECURITY');
        assert.match(error, /novit_app ve filas sin contexto/);
      });
    });
  },
);
