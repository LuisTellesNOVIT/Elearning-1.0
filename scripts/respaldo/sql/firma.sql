-- Firma de la base para comparar el origen con la restauración (T-62 #381). La incluyen
-- respaldar.sql (dentro de la instantánea de pg_dump) y verificar.sh (sobre la base restaurada).
-- Variables de psql: archivo_datos, archivo_seguridad.
--
-- 1. Datos: por tabla del esquema public, la cantidad de filas y un md5 de las filas (md5 de cada
--    fila en texto, ordenados). Coinciden solo si cada fila es idéntica.
-- 2. Seguridad: RLS por tabla, políticas, triggers, funciones propias y permisos de los roles que
--    no son dueños. Si la auditoría solo inserción (#53) o la RLS (#52) no se restauraron, difiere.
--    No incluye dueños: la restauración usa --no-owner y el dueño puede ser otro usuario.

-- El texto de las filas depende de estos ajustes: se fijan para que origen y destino coincidan.
SET TimeZone = 'UTC';
SET DateStyle = 'ISO, YMD';
SET IntervalStyle = 'postgres';
SET extra_float_digits = 1;
SET bytea_output = 'hex';

\pset format unaligned
\pset tuples_only on
\pset footer off
\pset fieldsep '|'

\o :archivo_datos
SELECT c.relname,
       (xpath('/row/n/text()', x))[1]::text,
       (xpath('/row/h/text()', x))[1]::text
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL query_to_xml(
    format(
        'SELECT count(*) AS n, coalesce(md5(string_agg(md5(t::text), %L ORDER BY md5(t::text))), %L) AS h FROM %I.%I t',
        '', '-', n.nspname, c.relname),
    false, true, '') AS x
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY c.relname COLLATE "C";

\o :archivo_seguridad
SELECT tipo, nombre, detalle FROM (
    SELECT 'rls' AS tipo, c.relname::text AS nombre,
           c.relrowsecurity::text || ',' || c.relforcerowsecurity::text AS detalle
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  UNION ALL
    -- PostgreSQL vuelve a escribir la expresión de una política al restaurarla (por ejemplo,
    -- mueve los ::text dentro de ARRAY[...]): se compara sin conversiones de tipo, paréntesis ni
    -- espacios, que no cambian a qué filas aplica.
    SELECT 'politica', tablename || '.' || policyname,
           permissive || ',' || cmd || ',' || array_to_string(roles, ',') || ',' ||
           md5(regexp_replace(regexp_replace(coalesce(qual, ''),
               '::[a-z_]+( varying| precision| with(out)? time zone)?(\[\])?', '', 'g'), '[()[:space:]]', '', 'g')) || ',' ||
           md5(regexp_replace(regexp_replace(coalesce(with_check, ''),
               '::[a-z_]+( varying| precision| with(out)? time zone)?(\[\])?', '', 'g'), '[()[:space:]]', '', 'g'))
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
  UNION ALL
    SELECT 'trigger', c.relname || '.' || t.tgname,
           t.tgenabled::text || ',' || pg_catalog.pg_get_triggerdef(t.oid)
    FROM pg_catalog.pg_trigger t
    JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT t.tgisinternal
  UNION ALL
    SELECT 'funcion', p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')',
           p.prosecdef::text || ',' || md5(p.prosrc)
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d
                      WHERE d.classid = 'pg_catalog.pg_proc'::regclass AND d.objid = p.oid
                        AND d.deptype = 'e')
  UNION ALL
    SELECT 'permiso', c.relname || '.' ||
           CASE a.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_catalog.pg_get_userbyid(a.grantee) END,
           string_agg(a.privilege_type, ',' ORDER BY a.privilege_type)
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL pg_catalog.aclexplode(c.relacl) a
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
      AND a.grantee <> c.relowner
    GROUP BY c.relname, a.grantee
  UNION ALL
    SELECT 'esquema', 'public.' || r.rolname,
           pg_catalog.has_schema_privilege(r.oid, 'public', 'USAGE')::text
    FROM pg_catalog.pg_roles r
    WHERE r.rolname IN ('novit_app', 'novit_api')
) firma
ORDER BY tipo COLLATE "C", nombre COLLATE "C", detalle COLLATE "C";

\o
