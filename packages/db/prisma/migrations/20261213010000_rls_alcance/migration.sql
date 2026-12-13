-- Aislamiento de datos por empresa con Row Level Security (issue #52).
-- RN-SEG-08 (alcance por rol, segunda barrera en la base), RN-ORG-02 (la aseguradora solo ve sus
-- empresas) y CP-SEG-09 (la consulta directa con el rol de la app no devuelve datos de otra empresa).
--
-- Cómo funciona:
-- - La API ejecuta cada consulta de un usuario dentro de una transacción que hace
--   `SET LOCAL ROLE novit_app` y fija el contexto con set_config(..., true) (`ejecutarConAlcance` en
--   packages/db/src/alcance.ts). Sin contexto, novit_app no ve ni escribe ninguna fila: falla cerrado.
-- - Variables del contexto: app.nivel (todo | aseguradora | empresa), app.empresa_id,
--   app.aseguradora_id y app.usuario_id. La base aísla por empresa y por aseguradora; la sede del
--   supervisor y «lo propio» del trabajador los filtra el guard de alcance de la API, porque áreas,
--   puestos y comunidades se comparten dentro de la empresa (decisión #58).
-- - El dueño de las tablas (quien corre las migraciones y las semillas) no está sujeto a la RLS: no
--   se usa FORCE ROW LEVEL SECURITY.

-- ---------------------------------------------------------------------------
-- 1. Rol de la aplicación
-- ---------------------------------------------------------------------------

-- Sin LOGIN ni clave: nada secreto en el repositorio. El usuario que conecta la API (y corre esta
-- migración) queda como miembro para poder hacer SET ROLE.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'novit_app') THEN
        CREATE ROLE novit_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;
    IF NOT pg_catalog.pg_has_role(current_user, 'novit_app', 'SET') THEN
        EXECUTE format('GRANT novit_app TO %I', current_user);
    END IF;
END
$$;

GRANT USAGE ON SCHEMA "public" TO novit_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    "aseguradora", "empresa", "sede", "area", "puesto", "usuario", "rol", "permiso", "rol_permiso",
    "usuario_rol", "codigo_verificacion", "dispositivo_confiable", "sesion_acceso", "token_acceso",
    "integracion", "integracion_flujo", "conexion_sso"
TO novit_app;

-- Auditoría: solo se agrega y se lee (RN-SEG-12). El bloqueo para el dueño es parte de #53.
GRANT SELECT, INSERT ON "registro_auditoria" TO novit_app;

-- ---------------------------------------------------------------------------
-- 2. Contexto de la sesión
-- ---------------------------------------------------------------------------

CREATE FUNCTION "public"."rls_nivel"() RETURNS text
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT CASE WHEN current_setting('app.nivel', true) IN ('todo', 'aseguradora', 'empresa')
                      THEN current_setting('app.nivel', true) END $$;

CREATE FUNCTION "public"."rls_empresa_id"() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT nullif(current_setting('app.empresa_id', true), '')::uuid $$;

CREATE FUNCTION "public"."rls_aseguradora_id"() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT nullif(current_setting('app.aseguradora_id', true), '')::uuid $$;

CREATE FUNCTION "public"."rls_usuario_id"() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT nullif(current_setting('app.usuario_id', true), '')::uuid $$;

-- ¿La empresa está dentro del alcance del contexto? Una empresa nula solo la ve el nivel «todo».
-- En el nivel «aseguradora» la consulta a empresa pasa por la RLS de empresa (RN-ORG-02).
CREATE FUNCTION "public"."rls_empresa_en_alcance"(p_empresa_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT CASE "public"."rls_nivel"()
        WHEN 'todo' THEN true
        WHEN 'empresa' THEN p_empresa_id IS NOT NULL AND p_empresa_id = "public"."rls_empresa_id"()
        WHEN 'aseguradora' THEN p_empresa_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM "public"."empresa" e
            WHERE e."id" = p_empresa_id AND e."aseguradora_id" = "public"."rls_aseguradora_id"())
        ELSE false
    END
    $$;

-- ¿El usuario es visible en el contexto? Pasa por la RLS de usuario. Para las tablas de identidad
-- que no tienen empresa_id (pendiente de #51): usuario_rol, codigo_verificacion,
-- dispositivo_confiable y sesion_acceso se filtran por la empresa de su usuario.
CREATE FUNCTION "public"."rls_usuario_visible"(p_usuario_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."usuario" u WHERE u."id" = p_usuario_id) $$;

-- ---------------------------------------------------------------------------
-- 3. Políticas. RLS en todas las tablas de la etapa 0; sin política, novit_app no ve nada.
-- ---------------------------------------------------------------------------

ALTER TABLE "aseguradora" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "empresa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sede" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "area" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "puesto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "usuario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rol" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "permiso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rol_permiso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "usuario_rol" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "codigo_verificacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dispositivo_confiable" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sesion_acceso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "token_acceso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integracion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integracion_flujo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "conexion_sso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registro_auditoria" ENABLE ROW LEVEL SECURITY;

-- Aseguradora: cada contexto lee la suya (marca del portal); solo «todo» la modifica.
CREATE POLICY "aseguradora_lectura" ON "aseguradora" FOR SELECT TO novit_app
    USING (
        "public"."rls_nivel"() = 'todo'
        OR "id" = "public"."rls_aseguradora_id"()
        OR EXISTS (SELECT 1 FROM "public"."empresa" e
                   WHERE e."aseguradora_id" = "aseguradora"."id"
                     AND e."id" = "public"."rls_empresa_id"()));
CREATE POLICY "aseguradora_escritura" ON "aseguradora" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');

-- Empresa (RN-ORG-02): la propia, las de la aseguradora o todas.
CREATE POLICY "empresa_alcance" ON "empresa" FOR ALL TO novit_app
    USING (
        "public"."rls_nivel"() = 'todo'
        OR ("public"."rls_nivel"() = 'aseguradora' AND "aseguradora_id" = "public"."rls_aseguradora_id"())
        OR ("public"."rls_nivel"() = 'empresa' AND "id" = "public"."rls_empresa_id"()))
    WITH CHECK (
        "public"."rls_nivel"() = 'todo'
        OR ("public"."rls_nivel"() = 'aseguradora' AND "aseguradora_id" = "public"."rls_aseguradora_id"())
        OR ("public"."rls_nivel"() = 'empresa' AND "id" = "public"."rls_empresa_id"()));

-- Tablas con empresa_id obligatorio.
CREATE POLICY "sede_alcance" ON "sede" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "area_alcance" ON "area" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "puesto_alcance" ON "puesto" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "conexion_sso_alcance" ON "conexion_sso" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));

-- Usuario: los de la empresa en alcance y, además, uno mismo (superadmin y admin_aseguradora no
-- tienen empresa). Nadie se mueve a sí mismo a otra empresa.
CREATE POLICY "usuario_alcance" ON "usuario" FOR ALL TO novit_app
    USING (
        "public"."rls_empresa_en_alcance"("empresa_id")
        OR ("public"."rls_nivel"() IS NOT NULL AND "id" = "public"."rls_usuario_id"()))
    WITH CHECK (
        "public"."rls_empresa_en_alcance"("empresa_id")
        OR ("public"."rls_nivel"() IS NOT NULL AND "id" = "public"."rls_usuario_id"()
            AND "empresa_id" IS NOT DISTINCT FROM "public"."rls_empresa_id"()));

-- Roles y permisos: catálogo del sistema. Se lee con cualquier contexto; solo «todo» lo modifica.
CREATE POLICY "rol_lectura" ON "rol" FOR SELECT TO novit_app
    USING ("public"."rls_nivel"() IS NOT NULL
           AND ("empresa_id" IS NULL OR "public"."rls_empresa_en_alcance"("empresa_id")));
CREATE POLICY "rol_escritura" ON "rol" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');
CREATE POLICY "permiso_lectura" ON "permiso" FOR SELECT TO novit_app
    USING ("public"."rls_nivel"() IS NOT NULL);
CREATE POLICY "permiso_escritura" ON "permiso" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');
CREATE POLICY "rol_permiso_lectura" ON "rol_permiso" FOR SELECT TO novit_app
    USING ("public"."rls_nivel"() IS NOT NULL);
CREATE POLICY "rol_permiso_escritura" ON "rol_permiso" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');

-- Roles de un usuario: por la empresa de su usuario. La sede debe estar en el alcance, y solo
-- «todo» asigna admin_aseguradora o superadmin (RN-USR-08, decisiones #7 y #58).
CREATE POLICY "usuario_rol_alcance" ON "usuario_rol" FOR ALL TO novit_app
    USING ("public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK (
        "public"."rls_usuario_visible"("usuario_id")
        AND ("sede_id" IS NULL OR EXISTS (SELECT 1 FROM "public"."sede" s WHERE s."id" = "sede_id"))
        AND ("public"."rls_nivel"() = 'todo' OR EXISTS (
            SELECT 1 FROM "public"."rol" r
            WHERE r."id" = "rol_id" AND r."clave" IN ('trabajador', 'supervisor', 'admin_empresa'))));

-- Identidad sin empresa_id: por la empresa de su usuario.
CREATE POLICY "codigo_verificacion_alcance" ON "codigo_verificacion" FOR ALL TO novit_app
    USING ("public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK ("public"."rls_usuario_visible"("usuario_id"));
CREATE POLICY "dispositivo_confiable_alcance" ON "dispositivo_confiable" FOR ALL TO novit_app
    USING ("public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK ("public"."rls_usuario_visible"("usuario_id"));
CREATE POLICY "sesion_acceso_alcance" ON "sesion_acceso" FOR ALL TO novit_app
    USING ("public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK ("public"."rls_usuario_visible"("usuario_id"));

-- Tokens: por empresa_id; los de cuentas sin empresa, por su usuario.
CREATE POLICY "token_acceso_alcance" ON "token_acceso" FOR ALL TO novit_app
    USING (CASE WHEN "empresa_id" IS NULL THEN "public"."rls_usuario_visible"("usuario_id")
                ELSE "public"."rls_empresa_en_alcance"("empresa_id") END)
    WITH CHECK (CASE WHEN "empresa_id" IS NULL THEN "public"."rls_usuario_visible"("usuario_id")
                     ELSE "public"."rls_empresa_en_alcance"("empresa_id") END);

-- Integraciones de plataforma: solo superadmin (integracion.gestionar) y los procesos del sistema.
CREATE POLICY "integracion_todo" ON "integracion" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');
CREATE POLICY "integracion_flujo_todo" ON "integracion_flujo" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');

-- Auditoría: se lee lo de la empresa en alcance y lo propio; los registros sin empresa, solo «todo».
CREATE POLICY "registro_auditoria_lectura" ON "registro_auditoria" FOR SELECT TO novit_app
    USING (
        "public"."rls_empresa_en_alcance"("empresa_id")
        OR ("public"."rls_nivel"() IS NOT NULL AND "usuario_id" = "public"."rls_usuario_id"()));
CREATE POLICY "registro_auditoria_insercion" ON "registro_auditoria" FOR INSERT TO novit_app
    WITH CHECK (
        "public"."rls_nivel"() IS NOT NULL
        AND ("empresa_id" IS NULL OR "public"."rls_empresa_en_alcance"("empresa_id")));

-- ---------------------------------------------------------------------------
-- 4. Tokens de acceso frente a la RLS (pendientes de #51)
-- ---------------------------------------------------------------------------

-- El trigger `token_acceso_empresa_del_usuario` sigue con los permisos de quien inserta: si la RLS
-- oculta al usuario, no lo encuentra y rechaza el token (falla cerrado). Por eso un token se emite
-- desde un contexto que ve al usuario: el admin desde el de su empresa y los flujos públicos
-- (`/auth/recuperar`) desde el contexto del sistema (nivel «todo»), que la API usa solo después de
-- identificar la cuenta por el dominio del portal.

-- Caso borde B3 (revisión de #51): si cambia usuario.empresa_id (por ejemplo, una cuenta sin
-- empresa pasa a tener una), sus tokens pendientes se anulan. La FK compuesta mueve los tokens con
-- empresa a la nueva, y los que tenían empresa nula se quedarían así; anularlos evita un enlace
-- vigente con una empresa que ya no es la del usuario.
CREATE FUNCTION "public"."usuario_anula_tokens_al_cambiar_empresa"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE "public"."token_acceso"
    SET "anulado_en" = now(), "actualizado_en" = now()
    WHERE "usuario_id" = NEW."id" AND "usado_en" IS NULL AND "anulado_en" IS NULL;
    RETURN NULL;
END
$$;

CREATE TRIGGER "usuario_anula_tokens_al_cambiar_empresa"
    AFTER UPDATE OF "empresa_id" ON "usuario"
    FOR EACH ROW
    WHEN (OLD."empresa_id" IS DISTINCT FROM NEW."empresa_id")
    EXECUTE FUNCTION "public"."usuario_anula_tokens_al_cambiar_empresa"();
