-- Etapa 2 · Certificar (issue #192, T-23). Una sola migración con las tablas de 03-modelo-de-datos.md
-- §4.6 (certificado, recertificacion, exportacion), §4.10 (plantilla_mensaje, notificacion,
-- envio_mensaje; automatizacion llega con HU-A08 en la etapa 3) y §4.11 (reporte_programado,
-- ejecucion_reporte), con los nombres tal como están, para que las historias de la etapa 2 no choquen
-- en el esquema. Absorbe #152 (T-17).
--
-- 1. Enums, tablas, índices y claves foráneas (generado con `prisma migrate diff` y ajustado):
--    - certificado.empresa_id: no está en 03, pero DF §9 manda que toda tabla de negocio lleve
--      empresa_id; así la RLS no depende de un join. Es copia de la matrícula (FK compuesta).
--    - Propuestas pendientes de NOVIT, que se ajustan en otra migración si NOVIT elige otra cosa:
--      usuario.correo_invalido_en y envio_estado.cancelado (P-104, #202) y
--      exportacion_tipo.reporte_avance_xlsx (P-101, #199).
--    - integracion: único (tipo, aseguradora_id) NULLS NOT DISTINCT (decisión #133, #152).
-- 2. Reglas que Prisma no expresa: formato del código (RN-CER-03, decisión #27), rangos y CHECK.
-- 3. Coherencia: la matrícula de una recertificación es del mismo trabajador y curso (RN-CER-05).
-- 4. Row Level Security con el patrón de las etapas 0 y 1 (#52, #164): permisos para novit_app (y,
--    por herencia, para novit_api, #142), políticas por empresa y alcance; sin contexto, 0 filas.
-- 5. Verificación pública (GET /verificar/{codigo}, RN-CER-01): función SECURITY DEFINER que
--    devuelve solo los campos públicos de un código, sin abrir la tabla.

-- CreateEnum
CREATE TYPE "certificado_estado" AS ENUM ('vigente', 'por_vencer', 'vencido', 'revocado');

-- CreateEnum
CREATE TYPE "exportacion_tipo" AS ENUM ('calificaciones_xlsx', 'calificaciones_csv', 'reporte_avance_pdf', 'informe_encuesta_pdf', 'reporte_avance_xlsx');

-- CreateEnum
CREATE TYPE "trabajo_estado" AS ENUM ('pendiente', 'procesando', 'lista', 'fallida');

-- CreateEnum
CREATE TYPE "canal_envio" AS ENUM ('correo', 'whatsapp');

-- CreateEnum
CREATE TYPE "envio_estado" AS ENUM ('en_cola', 'enviado', 'entregado', 'leido', 'rebotado', 'fallido', 'cancelado');

-- CreateEnum
CREATE TYPE "reporte_tipo" AS ENUM ('avance', 'encuesta', 'calificaciones');

-- CreateEnum
CREATE TYPE "frecuencia" AS ENUM ('semanal', 'mensual');

-- CreateEnum
CREATE TYPE "formato_reporte" AS ENUM ('pdf', 'excel', 'pdf_excel');

-- DropIndex (#152, decisión #133: el único de integracion pasa a (tipo, aseguradora_id))
DROP INDEX "integracion_tipo_key";

-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "correo_invalido_en" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "certificado" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "matricula_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "curso_id" UUID NOT NULL,
    "codigo" VARCHAR(32) NOT NULL,
    "nota" DECIMAL(4,1) NOT NULL,
    "emitido_en" DATE NOT NULL,
    "vence_en" DATE NOT NULL,
    "estado" "certificado_estado" NOT NULL,
    "pdf_key" TEXT NOT NULL,
    "hash_verificacion" CHAR(64) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recertificacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "certificado_anterior_id" UUID NOT NULL,
    "matricula_nueva_id" UUID NOT NULL,
    "generada_en" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recertificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exportacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "tipo" "exportacion_tipo" NOT NULL,
    "filtros" JSONB,
    "estado" "trabajo_estado" NOT NULL,
    "archivo_key" TEXT,
    "filas" INTEGER,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exportacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plantilla_mensaje" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "clave" VARCHAR(50) NOT NULL,
    "canal" "canal_envio" NOT NULL,
    "asunto" VARCHAR(150),
    "cuerpo" TEXT NOT NULL,
    "meta_template" VARCHAR(80),
    "activa" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plantilla_mensaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "enlace" VARCHAR(200),
    "leida_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "envio_mensaje" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID,
    "usuario_id" UUID,
    "plantilla_id" UUID NOT NULL,
    "canal" "canal_envio" NOT NULL,
    "destino" VARCHAR(120) NOT NULL,
    "estado" "envio_estado" NOT NULL,
    "proveedor_id" VARCHAR(120),
    "error" TEXT,
    "intentos" SMALLINT NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "envio_mensaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reporte_programado" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "tipo" "reporte_tipo" NOT NULL,
    "frecuencia" "frecuencia" NOT NULL,
    "formato" "formato_reporte" NOT NULL,
    "destinatarios" VARCHAR(120)[],
    "canal" "canal_envio" NOT NULL,
    "proxima_ejecucion" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reporte_programado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ejecucion_reporte" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reporte_id" UUID NOT NULL,
    "estado" "trabajo_estado" NOT NULL,
    "archivo_key" TEXT,
    "error" TEXT,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ejecucion_reporte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "certificado_matricula_id_key" ON "certificado"("matricula_id");

-- CreateIndex
CREATE UNIQUE INDEX "certificado_codigo_key" ON "certificado"("codigo");

-- CreateIndex
CREATE INDEX "certificado_empresa_id_idx" ON "certificado"("empresa_id");

-- CreateIndex
CREATE INDEX "certificado_usuario_id_curso_id_idx" ON "certificado"("usuario_id", "curso_id");

-- CreateIndex
CREATE INDEX "certificado_curso_id_idx" ON "certificado"("curso_id");

-- CreateIndex
CREATE INDEX "certificado_vence_en_idx" ON "certificado"("vence_en");

-- CreateIndex
CREATE INDEX "certificado_estado_idx" ON "certificado"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "recertificacion_certificado_anterior_id_key" ON "recertificacion"("certificado_anterior_id");

-- CreateIndex
CREATE UNIQUE INDEX "recertificacion_matricula_nueva_id_key" ON "recertificacion"("matricula_nueva_id");

-- CreateIndex
CREATE INDEX "exportacion_empresa_id_idx" ON "exportacion"("empresa_id");

-- CreateIndex
CREATE INDEX "exportacion_usuario_id_idx" ON "exportacion"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "plantilla_mensaje_clave_key" ON "plantilla_mensaje"("clave");

-- CreateIndex
CREATE INDEX "notificacion_usuario_id_creado_en_idx" ON "notificacion"("usuario_id", "creado_en");

-- CreateIndex
CREATE INDEX "envio_mensaje_empresa_id_idx" ON "envio_mensaje"("empresa_id");

-- CreateIndex
CREATE INDEX "envio_mensaje_usuario_id_idx" ON "envio_mensaje"("usuario_id");

-- CreateIndex
CREATE INDEX "envio_mensaje_plantilla_id_idx" ON "envio_mensaje"("plantilla_id");

-- CreateIndex
CREATE INDEX "envio_mensaje_estado_idx" ON "envio_mensaje"("estado");

-- CreateIndex
CREATE INDEX "reporte_programado_empresa_id_idx" ON "reporte_programado"("empresa_id");

-- CreateIndex
CREATE INDEX "reporte_programado_proxima_ejecucion_idx" ON "reporte_programado"("proxima_ejecucion");

-- CreateIndex
CREATE INDEX "ejecucion_reporte_reporte_id_idx" ON "ejecucion_reporte"("reporte_id");

-- CreateIndex
-- Decisión #133 (#152): NULLS NOT DISTINCT, para que las filas de plataforma (aseguradora_id nulo)
-- tampoco se repitan: una sola de correo, WhatsApp y token de seguridad, y una de Emifast por
-- aseguradora.
CREATE UNIQUE INDEX "integracion_tipo_aseguradora_id_key" ON "integracion"("tipo", "aseguradora_id") NULLS NOT DISTINCT;

-- CreateIndex
CREATE UNIQUE INDEX "matricula_id_empresa_id_usuario_id_curso_id_key" ON "matricula"("id", "empresa_id", "usuario_id", "curso_id");

-- AddForeignKey
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_matricula_id_empresa_id_usuario_id_curso_id_fkey" FOREIGN KEY ("matricula_id", "empresa_id", "usuario_id", "curso_id") REFERENCES "matricula"("id", "empresa_id", "usuario_id", "curso_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "recertificacion" ADD CONSTRAINT "recertificacion_certificado_anterior_id_fkey" FOREIGN KEY ("certificado_anterior_id") REFERENCES "certificado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recertificacion" ADD CONSTRAINT "recertificacion_matricula_nueva_id_fkey" FOREIGN KEY ("matricula_nueva_id") REFERENCES "matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exportacion" ADD CONSTRAINT "exportacion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exportacion" ADD CONSTRAINT "exportacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacion" ADD CONSTRAINT "notificacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_mensaje" ADD CONSTRAINT "envio_mensaje_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_mensaje" ADD CONSTRAINT "envio_mensaje_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_mensaje" ADD CONSTRAINT "envio_mensaje_usuario_id_empresa_id_fkey" FOREIGN KEY ("usuario_id", "empresa_id") REFERENCES "usuario"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "envio_mensaje" ADD CONSTRAINT "envio_mensaje_plantilla_id_fkey" FOREIGN KEY ("plantilla_id") REFERENCES "plantilla_mensaje"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reporte_programado" ADD CONSTRAINT "reporte_programado_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ejecucion_reporte" ADD CONSTRAINT "ejecucion_reporte_reporte_id_fkey" FOREIGN KEY ("reporte_id") REFERENCES "reporte_programado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===========================================================================
-- 2. Reglas que Prisma no expresa
-- ===========================================================================

-- RN-CER-03 (decisiones #15 y #27): FS-<CÓDIGO CURSO>-<AÑO>-<8 caracteres Crockford base32>, sin I,
-- L, O ni U. El código del curso tiene de 2 a 6 caracteres (RN-CUR-08). Único: certificado_codigo_key
-- (CP-CER-04).
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_codigo_formato"
    CHECK ("codigo" ~ '^FS-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$');
-- SHA-256 en hexadecimal (03: hash_verificacion CHAR(64)).
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_hash_verificacion_formato"
    CHECK ("hash_verificacion" ~ '^[0-9a-f]{64}$');
-- Convenciones (sección 2): notas de 0 a 20. RN-CER-02: vence después de emitirse.
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_nota_rango" CHECK ("nota" BETWEEN 0 AND 20);
ALTER TABLE "certificado" ADD CONSTRAINT "certificado_vigencia_valida" CHECK ("vence_en" > "emitido_en");

ALTER TABLE "exportacion" ADD CONSTRAINT "exportacion_filas_rango" CHECK ("filas" >= 0);

-- 03: el asunto es solo del correo.
ALTER TABLE "plantilla_mensaje" ADD CONSTRAINT "plantilla_mensaje_asunto_solo_correo"
    CHECK ("canal" = 'correo' OR "asunto" IS NULL);

-- RN-NOT-03: intentos del envío (el primero y hasta 3 reintentos).
ALTER TABLE "envio_mensaje" ADD CONSTRAINT "envio_mensaje_intentos_rango" CHECK ("intentos" BETWEEN 0 AND 4);

-- reporte_programado.destinatarios es NOT NULL en la especificación y lleva al menos uno.
ALTER TABLE "reporte_programado" ALTER COLUMN "destinatarios" SET NOT NULL;
ALTER TABLE "reporte_programado" ADD CONSTRAINT "reporte_programado_destinatarios_no_vacio"
    CHECK (cardinality("destinatarios") >= 1);

-- ===========================================================================
-- 3. Coherencia
-- ===========================================================================
-- La empresa, el trabajador y el curso del certificado son los de su matrícula: lo garantiza la FK
-- compuesta certificado_matricula_id_empresa_id_usuario_id_curso_id_fkey (no depende de la RLS).

-- RN-CER-05 (decisión #25): la matrícula de una recertificación es otra matrícula del mismo
-- trabajador, curso y empresa que el certificado anterior, con origen recertificacion. El trigger
-- corre con los permisos de quien escribe: si la RLS oculta el certificado o la matrícula, rechaza la
-- fila (falla cerrado).
CREATE FUNCTION "public"."recertificacion_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "public"."certificado" c
        JOIN "public"."matricula" m ON m."id" = NEW."matricula_nueva_id"
        WHERE c."id" = NEW."certificado_anterior_id"
          AND m."id" <> c."matricula_id"
          AND m."empresa_id" = c."empresa_id"
          AND m."usuario_id" = c."usuario_id"
          AND m."curso_id" = c."curso_id"
          AND m."origen" = 'recertificacion'
    ) THEN
        RAISE EXCEPTION 'La matrícula de la recertificación debe ser del mismo trabajador y curso que el certificado anterior, con origen recertificacion (RN-CER-05)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER "recertificacion_coherente"
    BEFORE INSERT OR UPDATE OF "certificado_anterior_id", "matricula_nueva_id" ON "recertificacion"
    FOR EACH ROW EXECUTE FUNCTION "public"."recertificacion_coherente"();

-- ===========================================================================
-- 4. Row Level Security (#52)
-- ===========================================================================
-- Como en las etapas 0 y 1, la base aísla por empresa y por aseguradora. La sede del supervisor y
-- «lo propio» del trabajador en certificados, exportaciones y reportes los filtra el guard de alcance
-- de la API (RN-SEG-08, decisión #58); las notificaciones, en cambio, son siempre de una sola persona
-- y la base las filtra por usuario. Los jobs entre empresas (job diario de certificados, envíos y
-- reportes programados) usan el contexto del sistema (nivel «todo»), igual que evaluacion-cierre.

GRANT SELECT, INSERT, UPDATE, DELETE ON
    "certificado", "recertificacion", "exportacion", "plantilla_mensaje", "notificacion",
    "envio_mensaje", "reporte_programado", "ejecucion_reporte"
TO novit_app;

-- Hijas sin empresa_id: heredan el alcance de su padre (pasa por la RLS del padre).
CREATE FUNCTION "public"."rls_certificado_visible"(p_certificado_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."certificado" c WHERE c."id" = p_certificado_id) $$;

CREATE FUNCTION "public"."rls_reporte_programado_visible"(p_reporte_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."reporte_programado" r WHERE r."id" = p_reporte_id) $$;

ALTER TABLE "certificado" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recertificacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exportacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "plantilla_mensaje" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notificacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "envio_mensaje" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reporte_programado" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ejecucion_reporte" ENABLE ROW LEVEL SECURITY;

-- Certificado (RN-SEG-08): por su empresa_id. La aseguradora ve los de sus empresas y el superadmin
-- todos. La matrícula debe estar a la vista de quien escribe.
CREATE POLICY "certificado_alcance" ON "certificado" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id")
                AND "public"."rls_matricula_visible"("matricula_id"));

-- Recertificación: hereda del certificado anterior; la matrícula nueva también debe estar a la vista.
CREATE POLICY "recertificacion_alcance" ON "recertificacion" FOR ALL TO novit_app
    USING ("public"."rls_certificado_visible"("certificado_anterior_id"))
    WITH CHECK ("public"."rls_certificado_visible"("certificado_anterior_id")
                AND "public"."rls_matricula_visible"("matricula_nueva_id"));

-- Exportaciones y reportes programados: por empresa. Quien pide la exportación debe estar a la vista.
CREATE POLICY "exportacion_alcance" ON "exportacion" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id")
                AND "public"."rls_usuario_visible"("usuario_id"));

CREATE POLICY "reporte_programado_alcance" ON "reporte_programado" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));

CREATE POLICY "ejecucion_reporte_alcance" ON "ejecucion_reporte" FOR ALL TO novit_app
    USING ("public"."rls_reporte_programado_visible"("reporte_id"))
    WITH CHECK ("public"."rls_reporte_programado_visible"("reporte_id"));

-- Plantillas: catálogo de NOVIT. Se leen con cualquier contexto; solo «todo» las modifica.
CREATE POLICY "plantilla_mensaje_lectura" ON "plantilla_mensaje" FOR SELECT TO novit_app
    USING ("public"."rls_nivel"() IS NOT NULL);
CREATE POLICY "plantilla_mensaje_escritura" ON "plantilla_mensaje" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');

-- Notificaciones (campana): cada persona ve, marca y borra solo las suyas. Las crea el servicio de
-- notificaciones con el contexto del sistema (T-24) o la propia persona.
CREATE POLICY "notificacion_propia" ON "notificacion" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo'
           OR ("public"."rls_nivel"() IS NOT NULL AND "usuario_id" = "public"."rls_usuario_id"()))
    WITH CHECK ("public"."rls_nivel"() = 'todo'
                OR ("public"."rls_nivel"() IS NOT NULL AND "usuario_id" = "public"."rls_usuario_id"()));

-- Envíos: por empresa. Los avisos internos (empresa_id nulo) solo los ve «todo»: rls_empresa_en_alcance
-- devuelve false para una empresa nula en cualquier otro nivel. El destinatario debe estar a la vista.
CREATE POLICY "envio_mensaje_alcance" ON "envio_mensaje" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id")
                AND ("usuario_id" IS NULL OR "public"."rls_usuario_visible"("usuario_id")));

-- ===========================================================================
-- 5. Verificación pública de certificados (RN-CER-01, RN-CER-03; GET /verificar/{codigo})
-- ===========================================================================
-- La verificación no tiene sesión: con novit_app y sin contexto la tabla no devuelve nada. Esta
-- función corre con los permisos de su dueño (quien corre las migraciones, que no está sujeto a la
-- RLS) y devuelve solo los campos públicos de UN código exacto: código, estado, nombre del trabajador,
-- curso y fechas. Nunca el documento, la empresa, la nota ni los ids. No hay búsqueda parcial: un
-- código que no cumple el formato no devuelve nada. El límite de 30 consultas por minuto por IP lo
-- aplica la API (RN-CER-03, decisión #27).
CREATE FUNCTION "public"."verificar_certificado"(p_codigo text)
    RETURNS TABLE (
        "codigo" varchar,
        "estado" "public"."certificado_estado",
        "trabajador" text,
        "curso" varchar,
        "emitido_en" date,
        "vence_en" date
    )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT c."codigo", c."estado",
           concat_ws(' ', u."nombres", u."apellido_paterno", u."apellido_materno"),
           cu."titulo", c."emitido_en", c."vence_en"
    FROM "public"."certificado" c
    JOIN "public"."usuario" u ON u."id" = c."usuario_id"
    JOIN "public"."curso" cu ON cu."id" = c."curso_id"
    WHERE upper(btrim(p_codigo)) ~ '^FS-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$'
      AND c."codigo" = upper(btrim(p_codigo))
    $$;

REVOKE ALL ON FUNCTION "public"."verificar_certificado"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."verificar_certificado"(text) TO novit_app;
