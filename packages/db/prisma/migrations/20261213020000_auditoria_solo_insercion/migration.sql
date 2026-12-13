-- Auditoría de acciones sensibles (issue #53, RN-SEG-12, decisión #102). Solo SQL propio: la tabla
-- registro_auditoria ya existe desde 20261212000000_etapa_0_cimientos y Prisma no expresa triggers.
--
-- 1. Solo inserción: UPDATE y TRUNCATE se rechazan para cualquier rol, también para el dueño de la
--    tabla. DELETE solo se admite para registros con más de 2 años, el plazo de conservación que
--    confirmó NOVIT (RN-SEG-12, #102); los borra el job diario de depuración
--    (depurarRegistroAuditoria en packages/db/src/auditoria.ts). Para que nadie adelante ese plazo,
--    creado_en siempre es la hora del servidor al insertar.
-- 2. Sin contraseñas, códigos ni secretos: la API los reemplaza por «[omitido]» antes de insertar
--    (packages/db/src/auditoria.ts); si alguno llega igual, la base rechaza la fila. Es la segunda
--    barrera, con la misma regla que PATRON_CLAVE_SENSIBLE.

-- Mismo criterio que esClaveSensible() en TypeScript: el nombre del campo en snake_case y minúscula.
CREATE FUNCTION "public"."auditoria_clave_sensible"(clave text) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
    SELECT lower(replace(regexp_replace(clave, '([a-z0-9])([A-Z])', '\1_\2', 'g'), '-', '_'))
        ~ '(^|_)(password|passwd|contrasena|contraseña|pin|token|otp|secret|secreto|secreta|secretos|apikey|authorization|cookie)(_|$)|(^|_)api_key(_|$)|(^|_)codigos?_(recuperacion|verificacion)(_|$)|_hash$'
$$;

-- Verdadero si el documento trae, en cualquier nivel, un campo sensible con un valor que no es
-- nulo, booleano ni «[omitido]».
CREATE FUNCTION "public"."auditoria_tiene_secretos"(documento jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM jsonb_path_query(documento, 'strict $.** ? (@.type() == "object").keyvalue()') AS par
        WHERE "public"."auditoria_clave_sensible"(par ->> 'key')
          AND jsonb_typeof(par -> 'value') NOT IN ('null', 'boolean')
          AND par -> 'value' <> '"[omitido]"'::jsonb
    )
$$;

CREATE FUNCTION "public"."registro_auditoria_sin_secretos"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF "public"."auditoria_tiene_secretos"(NEW."antes") OR "public"."auditoria_tiene_secretos"(NEW."despues") THEN
        RAISE EXCEPTION 'registro_auditoria no guarda contraseñas, códigos ni secretos (RN-SEG-12)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER "registro_auditoria_sin_secretos"
    BEFORE INSERT ON "registro_auditoria"
    FOR EACH ROW EXECUTE FUNCTION "public"."registro_auditoria_sin_secretos"();

-- creado_en lo fija la base: un registro no puede nacer «viejo» para borrarse antes de los 2 años.
CREATE FUNCTION "public"."registro_auditoria_fecha_servidor"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW."creado_en" := now();
    NEW."actualizado_en" := now();
    RETURN NEW;
END
$$;

CREATE TRIGGER "registro_auditoria_fecha_servidor"
    BEFORE INSERT ON "registro_auditoria"
    FOR EACH ROW EXECUTE FUNCTION "public"."registro_auditoria_fecha_servidor"();

CREATE FUNCTION "public"."registro_auditoria_solo_insercion"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Plazo de conservación de 2 años (RN-SEG-12, #102): solo se borra lo que ya lo cumplió.
    IF TG_OP = 'DELETE' AND OLD."creado_en" < now() - interval '2 years' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'registro_auditoria es de solo inserción: no admite % (solo se borran registros con más de 2 años, RN-SEG-12)', TG_OP
        USING ERRCODE = '42501';
END
$$;

CREATE TRIGGER "registro_auditoria_sin_cambios"
    BEFORE UPDATE OR DELETE ON "registro_auditoria"
    FOR EACH ROW EXECUTE FUNCTION "public"."registro_auditoria_solo_insercion"();

CREATE TRIGGER "registro_auditoria_sin_vaciado"
    BEFORE TRUNCATE ON "registro_auditoria"
    FOR EACH STATEMENT EXECUTE FUNCTION "public"."registro_auditoria_solo_insercion"();
