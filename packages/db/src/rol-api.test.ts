import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROL_API, ROL_APP } from './index.js';

// Rol de conexión de la API (#142). Sin base de datos: lo que se puede comprobar en el texto de las
// migraciones. El comportamiento en PostgreSQL lo prueba rol-api.integracion.test.ts.

const carpeta = resolve(import.meta.dirname, '../prisma/migrations');
const migraciones = readdirSync(carpeta, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => ({
    nombre: e.name,
    sql: readFileSync(resolve(carpeta, e.name, 'migration.sql'), 'utf8'),
  }));

/** Quita los comentarios de línea del SQL. */
const sinComentarios = (sql: string) => sql.replace(/--.*$/gm, '');

describe('Rol de conexión de la API sin contraseña en el repositorio (#142)', () => {
  it('ninguna migración asigna contraseñas a un rol', () => {
    for (const { nombre, sql } of migraciones) {
      const roles = sinComentarios(sql).match(/\b(CREATE|ALTER)\s+(ROLE|USER)\b[^;]*/gi) ?? [];
      for (const sentencia of roles) expect(sentencia, nombre).not.toMatch(/PASSWORD/i);
    }
  });

  it('una migración crea novit_api con LOGIN, sin BYPASSRLS y como miembro de novit_app', () => {
    const migracion = migraciones.find((m) => m.nombre.endsWith('_rol_api'));
    expect(migracion).toBeDefined();
    const sql = sinComentarios(migracion?.sql ?? '');
    expect(ROL_API).toBe('novit_api');
    expect(sql).toMatch(
      new RegExp(`CREATE ROLE ${ROL_API} LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB`),
    );
    expect(sql).toContain(`GRANT ${ROL_APP} TO ${ROL_API} WITH INHERIT TRUE, SET TRUE`);
    // Nunca le da atributos que saltan la RLS, ni al crearlo ni al completarlo.
    expect(sql).not.toMatch(/ALTER ROLE novit_api[^;]*\b(BYPASSRLS|SUPERUSER|CREATEROLE)\b/);
  });
});
