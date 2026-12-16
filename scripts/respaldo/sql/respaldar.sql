-- Copia consistente de la base (T-62 #381). La ejecuta respaldar.sh con psql.
-- Abre una transacción de solo lectura, exporta su instantánea y corre pg_dump con ella; la firma
-- (filas, md5 y seguridad) se calcula en la misma transacción, así describe exactamente lo copiado
-- aunque la aplicación siga escribiendo.
\set ON_ERROR_STOP 1

BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY;
SELECT pg_catalog.pg_export_snapshot() AS instantanea \gset
\setenv RESPALDO_INSTANTANEA :instantanea
-- psql no se detiene si \! falla: respaldar.sh exige el archivo .volcado-ok.
\! pg_dump --snapshot="$RESPALDO_INSTANTANEA" --format=custom --file="$RESPALDO_CARPETA/base.dump" --dbname="$RESPALDO_DATABASE_URL" && touch "$RESPALDO_CARPETA/.volcado-ok"

\ir firma.sql

-- Roles que nombran los permisos, las políticas y los privilegios por defecto (por ejemplo,
-- novit_app o neondb_owner en Neon). restaurar.sh crea los que falten antes de pg_restore.
\o :archivo_roles
SELECT DISTINCT r.rolname FROM pg_catalog.pg_roles r WHERE r.oid IN (
    SELECT a.grantee FROM pg_catalog.pg_class c, pg_catalog.aclexplode(c.relacl) a
    UNION SELECT a.grantor FROM pg_catalog.pg_class c, pg_catalog.aclexplode(c.relacl) a
    UNION SELECT a.grantee FROM pg_catalog.pg_namespace s, pg_catalog.aclexplode(s.nspacl) a
    UNION SELECT a.grantor FROM pg_catalog.pg_namespace s, pg_catalog.aclexplode(s.nspacl) a
    UNION SELECT a.grantee FROM pg_catalog.pg_proc p, pg_catalog.aclexplode(p.proacl) a
    UNION SELECT a.grantee FROM pg_catalog.pg_type t, pg_catalog.aclexplode(t.typacl) a
    UNION SELECT d.defaclrole FROM pg_catalog.pg_default_acl d
    UNION SELECT a.grantee FROM pg_catalog.pg_default_acl d, pg_catalog.aclexplode(d.defaclacl) a
    UNION SELECT unnest(p.polroles) FROM pg_catalog.pg_policy p
)
AND r.rolname NOT LIKE 'pg\_%'
ORDER BY 1;
\o

\o :archivo_manifiesto
SELECT 'fecha_utc=' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
UNION ALL SELECT 'servidor=' || current_setting('server_version')
UNION ALL SELECT 'base=' || current_database();
\o

COMMIT;
