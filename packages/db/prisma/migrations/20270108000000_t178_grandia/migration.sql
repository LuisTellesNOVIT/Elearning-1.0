-- T-178 (#634): cursos generales compartidos por las aseguradoras de un mismo tipo. FeSeguros y Grandia
-- usan los mismos cursos de seguridad sin duplicarlos, y una IAFAS no los ve. Solo agrega una columna y
-- reemplaza funciones y políticas, así que se aplica antes de cambiar de versión.

-- Nulo = no se comparte por tipo. Con aseguradora_id nulo y sin tipo, el curso sigue siendo de todas.
ALTER TABLE "curso" ADD COLUMN "aseguradora_tipo" "aseguradora_tipo";
ALTER TABLE "curso" ADD CONSTRAINT "curso_tipo_solo_compartido"
    CHECK ("aseguradora_tipo" IS NULL OR ("aseguradora_id" IS NULL AND "empresa_id" IS NULL));

CREATE OR REPLACE FUNCTION "public"."curso_al_alcance_de_empresa"(p_curso_id uuid, p_empresa_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = p_curso_id
          AND (c."empresa_id" = p_empresa_id
               OR (c."empresa_id" IS NULL
                   -- Sin marca ni tipo es de todas: no consulta la empresa, que la RLS puede ocultar.
                   AND ((c."aseguradora_id" IS NULL AND c."aseguradora_tipo" IS NULL)
                        OR EXISTS (SELECT 1 FROM "public"."empresa" e
                                   JOIN "public"."aseguradora" a ON a."id" = e."aseguradora_id"
                                   WHERE e."id" = p_empresa_id
                                     AND (c."aseguradora_id" IS NULL OR c."aseguradora_id" = a."id")
                                     AND (c."aseguradora_tipo" IS NULL OR c."aseguradora_tipo" = a."tipo"))))))
    $$;

-- Un curso no se comparte por tipo si ya lo usa una aseguradora de otro tipo.
CREATE FUNCTION "public"."curso_tipo_sin_uso_ajeno"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "public"."matricula" m
        JOIN "public"."empresa" e ON e."id" = m."empresa_id"
        JOIN "public"."aseguradora" a ON a."id" = e."aseguradora_id"
        WHERE m."curso_id" = NEW."id" AND a."tipo" <> NEW."aseguradora_tipo"
    ) OR EXISTS (
        SELECT 1 FROM "public"."ruta_curso" rc
        JOIN "public"."ruta" r ON r."id" = rc."ruta_id"
        JOIN "public"."empresa" e ON e."id" = r."empresa_id"
        JOIN "public"."aseguradora" a ON a."id" = e."aseguradora_id"
        WHERE NEW."id" IN (rc."curso_id", rc."prerrequisito_curso_id") AND a."tipo" <> NEW."aseguradora_tipo"
    ) OR EXISTS (
        SELECT 1 FROM "public"."aseguradora" a
        WHERE a."curso_base_id" = NEW."id" AND a."tipo" <> NEW."aseguradora_tipo"
    ) THEN
        RAISE EXCEPTION 'El curso ya lo usa otra aseguradora' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "curso_tipo_sin_uso_ajeno"
    BEFORE UPDATE OF "aseguradora_tipo" ON "curso"
    FOR EACH ROW
    WHEN (NEW."aseguradora_tipo" IS NOT NULL AND OLD."aseguradora_tipo" IS DISTINCT FROM NEW."aseguradora_tipo")
    EXECUTE FUNCTION "public"."curso_tipo_sin_uso_ajeno"();

-- RLS: tipo de la marca del contexto. Corre con los permisos del dueño para no evaluar la política de
-- aseguradora por cada curso; solo devuelve el tipo de la propia.
CREATE FUNCTION "public"."rls_marca_tipo"() RETURNS "public"."aseguradora_tipo"
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT a."tipo" FROM "public"."aseguradora" a WHERE a."id" = "public"."rls_marca_id"()
    $$;
REVOKE ALL ON FUNCTION "public"."rls_marca_tipo"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."rls_marca_tipo"() TO novit_app;

DROP POLICY "curso_lectura" ON "curso";
CREATE POLICY "curso_lectura" ON "curso" FOR SELECT TO novit_app
    USING ("public"."rls_catalogo_legible"("empresa_id")
           AND ((SELECT "public"."rls_nivel"()) = 'todo'
                OR (("aseguradora_id" IS NULL OR "aseguradora_id" = (SELECT "public"."rls_marca_id"()))
                    AND ("aseguradora_tipo" IS NULL
                         OR "aseguradora_tipo" = (SELECT "public"."rls_marca_tipo"())))));

CREATE OR REPLACE FUNCTION "public"."rls_recurso_de_otra_marca"(p_recurso_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT coalesce(bool_and(
        (c."aseguradora_id" IS NOT NULL AND c."aseguradora_id" IS DISTINCT FROM "public"."rls_marca_id"())
        OR (c."aseguradora_tipo" IS NOT NULL AND c."aseguradora_tipo" IS DISTINCT FROM "public"."rls_marca_tipo"())
    ), false)
    FROM (
        SELECT m."curso_id" FROM "public"."leccion" l
        JOIN "public"."modulo" m ON m."id" = l."modulo_id"
        WHERE l."recurso_id" = p_recurso_id
        UNION ALL
        SELECT m."curso_id" FROM "public"."leccion_material" lm
        JOIN "public"."leccion" l ON l."id" = lm."leccion_id"
        JOIN "public"."modulo" m ON m."id" = l."modulo_id"
        WHERE lm."recurso_id" = p_recurso_id
        UNION ALL
        SELECT c."id" FROM "public"."curso" c WHERE c."video_presentacion_recurso_id" = p_recurso_id
    ) u JOIN "public"."curso" c ON c."id" = u."curso_id"
    $$;

-- RN-CER-03: prefijo GR de Grandia. Los códigos existentes siguen valiendo.
ALTER TABLE "certificado" DROP CONSTRAINT "certificado_codigo_formato";
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_codigo_formato"
    CHECK ("codigo" ~ '^(FS|SN|GR)-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$');

CREATE OR REPLACE FUNCTION "public"."verificar_certificado"(p_codigo text)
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
    WHERE upper(btrim(p_codigo)) ~ '^(FS|SN|GR)-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$'
      AND c."codigo" = upper(btrim(p_codigo))
    $$;
