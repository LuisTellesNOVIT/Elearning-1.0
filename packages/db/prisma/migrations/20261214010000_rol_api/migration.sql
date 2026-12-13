-- Rol de conexión de la API (issue #142, hallazgo M1 de la revisión de calidad de la etapa 0 en #93).
-- Complementa la RLS de #52 (RN-SEG-08, CP-SEG-09).
--
-- Hasta ahora la API conectaba como dueña de las tablas y la RLS solo aplicaba porque cada
-- transacción hace `SET LOCAL ROLE novit_app`. Con `novit_api` la API conecta con un rol que:
-- - tiene LOGIN, pero esta migración NO le pone contraseña: cada ambiente se la asigna aparte
--   (README, «Rol de conexión de la API»). Sin contraseña no puede iniciar sesión por clave;
-- - no es dueño de ninguna tabla, no es superusuario y no tiene BYPASSRLS: la RLS siempre le aplica;
-- - es miembro de `novit_app` con INHERIT y SET: hereda sus permisos y sus políticas (TO novit_app),
--   así que, aunque una consulta no haga el SET ROLE, la base sigue aislando por empresa y sin
--   contexto no devuelve ninguna fila.
-- Las migraciones y las semillas siguen corriendo con el dueño (`DATABASE_URL_UNPOOLED` en Vercel).
--
-- Es idempotente: si el rol ya existe (otra base del mismo servidor, o creado a mano en Neon), solo
-- completa lo que falte y falla si tiene atributos peligrosos, en lugar de cambiarlos en silencio.

DO $$
DECLARE
    r pg_catalog.pg_roles%ROWTYPE;
BEGIN
    SELECT * INTO r FROM pg_catalog.pg_roles WHERE rolname = 'novit_api';
    IF NOT FOUND THEN
        CREATE ROLE novit_api LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
            NOREPLICATION;
    ELSE
        IF r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication THEN
            RAISE EXCEPTION 'El rol novit_api ya existe con atributos que saltan la RLS o administran '
                'la base (SUPERUSER, BYPASSRLS, CREATEROLE, CREATEDB o REPLICATION). Quítaselos '
                'antes de migrar (issue #142).';
        END IF;
        IF NOT r.rolcanlogin THEN
            ALTER ROLE novit_api LOGIN;
        END IF;
        IF NOT r.rolinherit THEN
            ALTER ROLE novit_api INHERIT;
        END IF;
    END IF;

    -- Miembro de novit_app: hereda sus permisos y puede hacer SET ROLE novit_app.
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members m
        WHERE m.roleid = 'novit_app'::regrole AND m.member = 'novit_api'::regrole
          AND m.inherit_option AND m.set_option
    ) THEN
        GRANT novit_app TO novit_api WITH INHERIT TRUE, SET TRUE;
    END IF;

    -- Ningún otro rol: en particular, nunca el del dueño de las tablas.
    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members m
        WHERE m.member = 'novit_api'::regrole AND m.roleid <> 'novit_app'::regrole
    ) THEN
        RAISE EXCEPTION 'El rol novit_api es miembro de otros roles además de novit_app. Revoca '
            'esas membresías antes de migrar (issue #142).';
    END IF;
END
$$;
