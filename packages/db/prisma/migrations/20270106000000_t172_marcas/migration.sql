-- T-172 (#625): más de una aseguradora («marca») en la misma base. En producción cada base tiene una
-- sola; con una sola, todo se comporta como antes. Solo agrega columnas, relaja dos obligatorias y
-- reemplaza políticas y funciones, así que se aplica antes de cambiar de versión.

CREATE TYPE "aseguradora_tipo" AS ENUM ('seguros', 'iafas');
CREATE TYPE "empresa_tipo" AS ENUM ('cliente', 'plan_salud');
CREATE TYPE "parentesco" AS ENUM ('conyuge', 'hijo', 'padre_madre', 'otro');
-- «Próximamente». El valor nuevo no se usa en esta migración: PostgreSQL no lo permite en la misma
-- transacción que lo agrega.
ALTER TYPE "curso_estado" ADD VALUE 'anunciado';

-- ===========================================================================
-- 1. Aseguradora: clave y tipo
-- ===========================================================================
ALTER TABLE "aseguradora" ADD COLUMN "clave" VARCHAR(30);
ALTER TABLE "aseguradora" ADD COLUMN "tipo" "aseguradora_tipo" NOT NULL DEFAULT 'seguros';
-- La que ya existe es FeSeguros. Si una base de pruebas tuviera más, la más antigua lleva la clave y
-- las otras una provisional.
UPDATE "aseguradora" a
SET "clave" = CASE WHEN o.n = 1 THEN 'feseguros' ELSE 'marca-' || o.n END
FROM (SELECT "id", row_number() OVER (ORDER BY "creado_en", "id") AS n FROM "aseguradora") o
WHERE o."id" = a."id";
ALTER TABLE "aseguradora" ALTER COLUMN "clave" SET NOT NULL;
-- Una fila sin clave recibe una provisional, válida y única; la definitiva la pone NOVIT.
ALTER TABLE "aseguradora" ALTER COLUMN "clave" SET DEFAULT ('marca-'::text || substr(md5((gen_random_uuid())::text), 1, 12));
CREATE UNIQUE INDEX "aseguradora_clave_key" ON "aseguradora"("clave");
-- Va en la ruta /<clave>/ingresar.
ALTER TABLE "aseguradora" ADD CONSTRAINT "aseguradora_clave_formato"
    CHECK ("clave" ~ '^[a-z][a-z0-9-]{1,29}$');

-- ===========================================================================
-- 2. Empresa: un plan de salud ocupa el lugar de la empresa, sin RUC ni rubro
-- ===========================================================================
ALTER TABLE "empresa" ADD COLUMN "tipo" "empresa_tipo" NOT NULL DEFAULT 'cliente';
ALTER TABLE "empresa" ALTER COLUMN "ruc" DROP NOT NULL;
ALTER TABLE "empresa" ALTER COLUMN "rubro" DROP NOT NULL;
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_ruc_y_rubro_segun_tipo"
    CHECK (CASE "tipo" WHEN 'plan_salud' THEN "ruc" IS NULL AND "rubro" IS NULL
                       ELSE "ruc" IS NOT NULL AND "rubro" IS NOT NULL END);

-- ===========================================================================
-- 3. Familia: el titular y sus dependientes adultos, de la misma empresa
-- ===========================================================================
ALTER TABLE "usuario" ADD COLUMN "titular_id" UUID;
ALTER TABLE "usuario" ADD COLUMN "parentesco" "parentesco";
CREATE INDEX "usuario_titular_id_empresa_id_idx" ON "usuario"("titular_id", "empresa_id");
-- NO ACTION: un titular con familia no se mueve solo a otra empresa.
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_titular_id_empresa_id_fkey"
    FOREIGN KEY ("titular_id", "empresa_id") REFERENCES "usuario"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_familia_completa"
    CHECK (("titular_id" IS NULL) = ("parentesco" IS NULL)
           AND ("titular_id" IS NULL OR ("titular_id" <> "id" AND "empresa_id" IS NOT NULL)));

-- Un solo nivel: el titular no depende de otro y quien tiene dependientes no pasa a depender.
CREATE FUNCTION "public"."usuario_titular_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM "public"."usuario" t WHERE t."id" = NEW."titular_id" AND t."titular_id" IS NOT NULL)
       OR EXISTS (SELECT 1 FROM "public"."usuario" d WHERE d."titular_id" = NEW."id") THEN
        RAISE EXCEPTION 'El titular de una familia no depende de otro titular'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "usuario_titular_coherente"
    BEFORE INSERT OR UPDATE OF "titular_id" ON "usuario"
    FOR EACH ROW WHEN (NEW."titular_id" IS NOT NULL)
    EXECUTE FUNCTION "public"."usuario_titular_coherente"();

-- ===========================================================================
-- 4. Curso general de una sola marca
-- ===========================================================================
-- Nulo = de todas las marcas. Un curso propio de una empresa ya tiene la marca de su empresa.
ALTER TABLE "curso" ADD COLUMN "aseguradora_id" UUID;
CREATE INDEX "curso_aseguradora_id_idx" ON "curso"("aseguradora_id");
ALTER TABLE "curso" ADD CONSTRAINT "curso_aseguradora_id_fkey"
    FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "curso" ADD CONSTRAINT "curso_marca_solo_general"
    CHECK ("aseguradora_id" IS NULL OR "empresa_id" IS NULL);

-- ¿La empresa puede usar el curso? Es suyo, o es del catálogo general de todas las marcas o de la suya.
-- Corre con los permisos de quien escribe: lo que la RLS oculta no se encuentra (falla cerrado).
CREATE FUNCTION "public"."curso_al_alcance_de_empresa"(p_curso_id uuid, p_empresa_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = p_curso_id
          AND (c."empresa_id" = p_empresa_id
               OR (c."empresa_id" IS NULL
                   AND (c."aseguradora_id" IS NULL
                        OR c."aseguradora_id" = (SELECT e."aseguradora_id" FROM "public"."empresa" e
                                                 WHERE e."id" = p_empresa_id)))))
    $$;

CREATE OR REPLACE FUNCTION "public"."matricula_curso_de_la_empresa"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT "public"."curso_al_alcance_de_empresa"(NEW."curso_id", NEW."empresa_id") THEN
        RAISE EXCEPTION 'El curso de la matrícula no es del catálogo general ni de la empresa del trabajador'
            USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION "public"."ruta_curso_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_empresa uuid;
BEGIN
    SELECT r."empresa_id" INTO v_empresa FROM "public"."ruta" r WHERE r."id" = NEW."ruta_id";
    IF v_empresa IS NULL
       OR NOT "public"."curso_al_alcance_de_empresa"(NEW."curso_id", v_empresa)
       OR (NEW."prerrequisito_curso_id" IS NOT NULL
           AND NOT "public"."curso_al_alcance_de_empresa"(NEW."prerrequisito_curso_id", v_empresa)) THEN
        RAISE EXCEPTION 'El curso de la ruta debe ser del catálogo general o de la empresa de la ruta (RN-RUT-01)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION "public"."charla_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT "public"."curso_al_alcance_de_empresa"(NEW."curso_id", NEW."empresa_id") THEN
        RAISE EXCEPTION 'El curso de la charla debe ser del catálogo general o de su empresa (RN-ACT-12)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION "public"."comunidad_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."curso_id" IS NOT NULL
       AND NOT "public"."curso_al_alcance_de_empresa"(NEW."curso_id", NEW."empresa_id") THEN
        RAISE EXCEPTION 'El curso de la comunidad debe ser del catálogo general o de su empresa (RN-COM-09)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION "public"."publicacion_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_empresa uuid;
BEGIN
    SELECT c."empresa_id" INTO v_empresa FROM "public"."comunidad" c WHERE c."id" = NEW."comunidad_id";
    IF v_empresa IS NULL OR NOT EXISTS (
        SELECT 1 FROM "public"."usuario" u WHERE u."id" = NEW."autor_id" AND u."empresa_id" = v_empresa
    ) THEN
        RAISE EXCEPTION 'El autor debe ser de la empresa de la comunidad (RN-COM-09)'
            USING ERRCODE = '23514';
    END IF;
    IF NEW."curso_id" IS NOT NULL
       AND NOT "public"."curso_al_alcance_de_empresa"(NEW."curso_id", v_empresa) THEN
        RAISE EXCEPTION 'El curso de la publicación debe ser del catálogo general o de su empresa'
            USING ERRCODE = '23514';
    END IF;
    IF NEW."mejor_respuesta_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."comentario" k
        WHERE k."id" = NEW."mejor_respuesta_id" AND k."publicacion_id" = NEW."id"
    ) THEN
        RAISE EXCEPTION 'La mejor respuesta debe ser un comentario de la publicación (RN-COM-03)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

-- Decisión #16: el curso base es del catálogo general y no es de otra marca.
CREATE OR REPLACE FUNCTION "public"."aseguradora_curso_base_general"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."curso_base_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = NEW."curso_base_id" AND c."empresa_id" IS NULL
          AND (c."aseguradora_id" IS NULL OR c."aseguradora_id" = NEW."id")
    ) THEN
        RAISE EXCEPTION 'El curso base de la aseguradora debe ser del catálogo general (decisión #16)'
            USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END
$$;

-- Un curso no se reserva para una marca si otra ya lo usa: sus matrículas quedarían sin curso.
CREATE FUNCTION "public"."curso_marca_sin_uso_ajeno"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "public"."matricula" m JOIN "public"."empresa" e ON e."id" = m."empresa_id"
        WHERE m."curso_id" = NEW."id" AND e."aseguradora_id" <> NEW."aseguradora_id"
    ) OR EXISTS (
        SELECT 1 FROM "public"."ruta_curso" rc
        JOIN "public"."ruta" r ON r."id" = rc."ruta_id"
        JOIN "public"."empresa" e ON e."id" = r."empresa_id"
        WHERE NEW."id" IN (rc."curso_id", rc."prerrequisito_curso_id") AND e."aseguradora_id" <> NEW."aseguradora_id"
    ) OR EXISTS (
        SELECT 1 FROM "public"."aseguradora" a
        WHERE a."curso_base_id" = NEW."id" AND a."id" <> NEW."aseguradora_id"
    ) THEN
        RAISE EXCEPTION 'El curso ya lo usa otra aseguradora' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "curso_marca_sin_uso_ajeno"
    BEFORE UPDATE OF "aseguradora_id" ON "curso"
    FOR EACH ROW
    WHEN (NEW."aseguradora_id" IS NOT NULL AND OLD."aseguradora_id" IS DISTINCT FROM NEW."aseguradora_id")
    EXECUTE FUNCTION "public"."curso_marca_sin_uso_ajeno"();

-- ===========================================================================
-- 5. RLS: ninguna marca lee el catálogo de otra (RN-SEG-08, RN-ORG-02)
-- ===========================================================================
-- Marca del contexto. Con «empresa» sale de la empresa, no de app.aseguradora_id. En las políticas va
-- como (SELECT …), para que se calcule una vez por consulta y no por fila.
CREATE FUNCTION "public"."rls_marca_id"() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT CASE "public"."rls_nivel"()
        WHEN 'aseguradora' THEN "public"."rls_aseguradora_id"()
        WHEN 'empresa' THEN (SELECT e."aseguradora_id" FROM "public"."empresa" e
                             WHERE e."id" = "public"."rls_empresa_id"())
    END
    $$;

DROP POLICY "curso_lectura" ON "curso";
CREATE POLICY "curso_lectura" ON "curso" FOR SELECT TO novit_app
    USING ("public"."rls_catalogo_legible"("empresa_id")
           AND ("aseguradora_id" IS NULL
                OR (SELECT "public"."rls_nivel"()) = 'todo'
                OR "aseguradora_id" = (SELECT "public"."rls_marca_id"())));

-- El banco es de su curso: módulos, lecciones, evaluación, preguntas y alternativas ya heredan.
DROP POLICY "banco_preguntas_lectura" ON "banco_preguntas";
CREATE POLICY "banco_preguntas_lectura" ON "banco_preguntas" FOR SELECT TO novit_app
    USING ("public"."rls_catalogo_legible"("empresa_id")
           AND ("empresa_id" IS NOT NULL
                OR (SELECT "public"."rls_nivel"()) = 'todo'
                OR "public"."rls_curso_visible"("curso_id")));

-- Un recurso general se puede usar en varios cursos y no guarda su marca: es ajeno si se usa y todos
-- los cursos que lo usan son de otra. Corre con los permisos del dueño, porque quien pregunta no ve
-- esos cursos; solo devuelve el booleano.
CREATE FUNCTION "public"."rls_recurso_de_otra_marca"(p_recurso_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT coalesce(bool_and(u."aseguradora_id" IS NOT NULL
                             AND u."aseguradora_id" IS DISTINCT FROM "public"."rls_marca_id"()), false)
    FROM (
        SELECT c."aseguradora_id" FROM "public"."leccion" l
        JOIN "public"."modulo" m ON m."id" = l."modulo_id"
        JOIN "public"."curso" c ON c."id" = m."curso_id"
        WHERE l."recurso_id" = p_recurso_id
        UNION ALL
        SELECT c."aseguradora_id" FROM "public"."leccion_material" lm
        JOIN "public"."leccion" l ON l."id" = lm."leccion_id"
        JOIN "public"."modulo" m ON m."id" = l."modulo_id"
        JOIN "public"."curso" c ON c."id" = m."curso_id"
        WHERE lm."recurso_id" = p_recurso_id
        UNION ALL
        SELECT c."aseguradora_id" FROM "public"."curso" c
        WHERE c."video_presentacion_recurso_id" = p_recurso_id
    ) u
    $$;
REVOKE ALL ON FUNCTION "public"."rls_recurso_de_otra_marca"(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."rls_recurso_de_otra_marca"(uuid) TO novit_app;

DROP POLICY "recurso_lectura" ON "recurso";
CREATE POLICY "recurso_lectura" ON "recurso" FOR SELECT TO novit_app
    USING ("public"."rls_catalogo_legible"("empresa_id")
           AND ("empresa_id" IS NOT NULL
                OR (SELECT "public"."rls_nivel"()) = 'todo'
                OR NOT "public"."rls_recurso_de_otra_marca"("id")));

-- ===========================================================================
-- 6. Caminos públicos
-- ===========================================================================
-- Marcas activas (GET /marcas): antes de iniciar sesión solo se conoce la ruta. Solo lo público.
CREATE FUNCTION "public"."marcas_activas"()
    RETURNS TABLE (
        "id" uuid,
        "clave" varchar,
        "tipo" "public"."aseguradora_tipo",
        "razon_social" varchar,
        "nombre_portal" varchar,
        "whatsapp_soporte" varchar
    )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT a."id", a."clave", a."tipo", a."razon_social", a."nombre_portal", a."whatsapp_soporte"
    FROM "public"."aseguradora" a
    WHERE a."estado" = 'activa'
    ORDER BY a."creado_en", a."id"
    $$;
REVOKE ALL ON FUNCTION "public"."marcas_activas"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."marcas_activas"() TO novit_app;

-- RN-CER-03: la verificación pública dice además de qué marca es el certificado.
DROP FUNCTION "public"."verificar_certificado"(text);
CREATE FUNCTION "public"."verificar_certificado"(p_codigo text)
    RETURNS TABLE (
        "codigo" varchar,
        "estado" "public"."certificado_estado",
        "trabajador" text,
        "curso" varchar,
        "emitido_en" date,
        "vence_en" date,
        "marca" varchar
    )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT c."codigo", c."estado",
           concat_ws(' ', u."nombres", u."apellido_paterno", u."apellido_materno"),
           cu."titulo", c."emitido_en", c."vence_en", a."clave"
    FROM "public"."certificado" c
    JOIN "public"."usuario" u ON u."id" = c."usuario_id"
    JOIN "public"."curso" cu ON cu."id" = c."curso_id"
    JOIN "public"."empresa" e ON e."id" = c."empresa_id"
    JOIN "public"."aseguradora" a ON a."id" = e."aseguradora_id"
    WHERE upper(btrim(p_codigo)) ~ '^FS-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$'
      AND c."codigo" = upper(btrim(p_codigo))
    $$;
REVOKE ALL ON FUNCTION "public"."verificar_certificado"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."verificar_certificado"(text) TO novit_app;

-- RN-LEA-02: «Ya es cliente» solo si el RUC es de una empresa de la misma aseguradora.
CREATE OR REPLACE FUNCTION "public"."lead_publico_crear"(
    p_aseguradora_id uuid, p_empresa_nombre text, p_ruc text, p_contacto_nombre text, p_cargo text,
    p_email text, p_celular text, p_rango_trabajadores "public"."rango_trabajadores", p_mensaje text,
    p_acepta_privacidad boolean, p_utm jsonb) RETURNS uuid
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    INSERT INTO "public"."lead" (
        "aseguradora_id", "empresa_nombre", "ruc", "contacto_nombre", "cargo", "email", "celular",
        "rango_trabajadores", "mensaje", "acepta_privacidad", "estado", "empresa_existente_id", "utm")
    SELECT a."id", btrim(p_empresa_nombre), nullif(btrim(p_ruc), ''), btrim(p_contacto_nombre),
           nullif(btrim(p_cargo), ''), lower(btrim(p_email)), btrim(p_celular), p_rango_trabajadores,
           nullif(btrim(p_mensaje), ''), p_acepta_privacidad, 'nuevo',
           (SELECT e."id" FROM "public"."empresa" e
            WHERE e."ruc" = nullif(btrim(p_ruc), '') AND e."aseguradora_id" = a."id"),
           p_utm
    FROM "public"."aseguradora" a
    WHERE a."id" = p_aseguradora_id AND a."estado" = 'activa'
    RETURNING "id"
    $$;
