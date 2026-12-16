-- Roles que la base restaurada necesita antes de pg_restore (T-62 #381). Los roles son del
-- servidor y pg_dump no los copia. En una rama de Neon del mismo proyecto ya existen; en un
-- PostgreSQL nuevo (simulacro de la CI) se crean aquí, igual que en las migraciones
-- 20261213010000_rls_alcance (novit_app, #52) y 20261214010000_rol_api (novit_api, #142).
-- novit_api queda sin contraseña: cada ambiente se la asigna aparte (README, «Rol de conexión
-- de la API»). Variable de psql: roles (los de roles.txt de la copia, separados por comas).
\set ON_ERROR_STOP 1

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'novit_app') THEN
        CREATE ROLE novit_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;
    IF NOT pg_catalog.pg_has_role(current_user, 'novit_app', 'SET') THEN
        EXECUTE format('GRANT novit_app TO %I', current_user);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'novit_api') THEN
        CREATE ROLE novit_api LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
            NOREPLICATION;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members m
        WHERE m.roleid = 'novit_app'::regrole AND m.member = 'novit_api'::regrole
          AND m.inherit_option AND m.set_option
    ) THEN
        GRANT novit_app TO novit_api WITH INHERIT TRUE, SET TRUE;
    END IF;
END
$$;

-- Cualquier otro rol que nombre la copia (por ejemplo, neondb_owner o neon_superuser al restaurar
-- una copia de Neon fuera de Neon) se crea sin LOGIN ni permisos, solo para que los GRANT apliquen.
SELECT format('CREATE ROLE %I NOLOGIN NOINHERIT', rol)
FROM unnest(string_to_array(:'roles', ',')) AS rol
WHERE rol <> '' AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname = rol)
\gexec
