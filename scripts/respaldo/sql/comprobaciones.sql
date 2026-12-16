-- Comprobaciones activas en la base restaurada (T-62 #381, criterio 3 de #381). Todo se deshace:
-- cada prueba corre en un bloque que termina en error o en ROLLBACK.
\set ON_ERROR_STOP 1

-- 1. Auditoría solo inserción (#53, RN-SEG-12): TRUNCATE y UPDATE fallan también para el dueño.
DO $$
DECLARE
    bloqueado boolean := false;
BEGIN
    BEGIN
        TRUNCATE "registro_auditoria";
    EXCEPTION WHEN insufficient_privilege THEN
        bloqueado := true;
    END;
    IF NOT bloqueado THEN
        RAISE EXCEPTION 'registro_auditoria admitió TRUNCATE: la auditoría solo inserción (#53) no quedó en la base restaurada';
    END IF;

    IF EXISTS (SELECT 1 FROM "registro_auditoria") THEN
        bloqueado := false;
        BEGIN
            UPDATE "registro_auditoria" SET "creado_en" = "creado_en"
            WHERE ctid = (SELECT ctid FROM "registro_auditoria" LIMIT 1);
        EXCEPTION WHEN insufficient_privilege THEN
            bloqueado := true;
        END;
        IF NOT bloqueado THEN
            RAISE EXCEPTION 'registro_auditoria admitió UPDATE: la auditoría solo inserción (#53) no quedó en la base restaurada';
        END IF;
    END IF;
END
$$;

-- 2. RLS por empresa (#52, CP-SEG-09): novit_app sin contexto no ve ninguna empresa ni usuario.
BEGIN;
SET LOCAL ROLE novit_app;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "empresa") OR EXISTS (SELECT 1 FROM "usuario") THEN
        RAISE EXCEPTION 'novit_app ve filas sin contexto: la RLS (#52) no quedó en la base restaurada';
    END IF;
END
$$;
ROLLBACK;

-- 3. novit_api no salta la RLS (#142).
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles
               WHERE rolname = 'novit_api' AND (rolsuper OR rolbypassrls)) THEN
        RAISE EXCEPTION 'novit_api es superusuario o tiene BYPASSRLS (#142)';
    END IF;
END
$$;
