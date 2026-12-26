-- T-160 (#601): repaso configurable después de aprobar (RN-RPS-01 a RN-RPS-07). Solo agrega: el código
-- anterior no lee nada de esto, así que se aplica antes de cambiar de versión.

CREATE TYPE "repaso_alcance" AS ENUM ('todos', 'alto_riesgo', 'elegidos');
CREATE TYPE "repaso_estado" AS ENUM ('pendiente', 'respondido', 'no_respondido');

-- 1. La configuración general es de la aseguradora; la de una empresa la reemplaza.
CREATE TABLE "repaso_config" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "aseguradora_id" UUID,
    "empresa_id" UUID,
    "activo" BOOLEAN NOT NULL,
    "dias" SMALLINT[] NOT NULL,
    "preguntas" SMALLINT NOT NULL,
    "alcance" "repaso_alcance" NOT NULL,
    "curso_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "plazo_dias" SMALLINT NOT NULL,
    "avisar_correo" BOOLEAN NOT NULL,
    "actualizado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repaso_config_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "repaso_config_aseguradora_id_key" ON "repaso_config"("aseguradora_id");
CREATE UNIQUE INDEX "repaso_config_empresa_id_key" ON "repaso_config"("empresa_id");
CREATE INDEX "repaso_config_actualizado_por_idx" ON "repaso_config"("actualizado_por");

ALTER TABLE "repaso_config" ADD CONSTRAINT "repaso_config_aseguradora_id_fkey" FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "repaso_config" ADD CONSTRAINT "repaso_config_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "repaso_config" ADD CONSTRAINT "repaso_config_actualizado_por_fkey" FOREIGN KEY ("actualizado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "repaso_config" ADD CONSTRAINT "repaso_config_un_dueno"
    CHECK (("aseguradora_id" IS NULL) <> ("empresa_id" IS NULL));
-- RN-RPS-02
ALTER TABLE "repaso_config" ADD CONSTRAINT "repaso_config_valores"
    CHECK (cardinality("dias") BETWEEN 1 AND 5
        AND 1 <= ALL ("dias") AND 365 >= ALL ("dias")
        AND "preguntas" IN (1, 2, 3, 5)
        AND "plazo_dias" IN (3, 7, 15)
        AND ("alcance" <> 'elegidos' OR cardinality("curso_ids") >= 1));

-- 2. Cada repaso enviado, con la copia de sus preguntas.
CREATE TABLE "repaso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "curso_id" UUID NOT NULL,
    "matricula_id" UUID NOT NULL,
    "dia" SMALLINT NOT NULL,
    "preguntas" JSONB NOT NULL,
    "respuestas" JSONB NOT NULL DEFAULT '[]',
    "estado" "repaso_estado" NOT NULL DEFAULT 'pendiente',
    "avisar_correo" BOOLEAN NOT NULL,
    "avisado_en" TIMESTAMPTZ(6),
    "vence_en" TIMESTAMPTZ(6) NOT NULL,
    "respondido_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repaso_pkey" PRIMARY KEY ("id")
);

-- RN-RPS-03: uno por matrícula y día configurado.
CREATE UNIQUE INDEX "repaso_matricula_id_dia_key" ON "repaso"("matricula_id", "dia");
CREATE INDEX "repaso_usuario_id_curso_id_idx" ON "repaso"("usuario_id", "curso_id");
CREATE INDEX "repaso_empresa_id_creado_en_idx" ON "repaso"("empresa_id", "creado_en");
CREATE INDEX "repaso_curso_id_idx" ON "repaso"("curso_id");
CREATE INDEX "repaso_estado_vence_en_idx" ON "repaso"("estado", "vence_en");

ALTER TABLE "repaso" ADD CONSTRAINT "repaso_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "repaso" ADD CONSTRAINT "repaso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "repaso" ADD CONSTRAINT "repaso_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Empresa, trabajador y curso son los de la matrícula, como en certificado.
ALTER TABLE "repaso" ADD CONSTRAINT "repaso_matricula_id_empresa_id_usuario_id_curso_id_fkey" FOREIGN KEY ("matricula_id", "empresa_id", "usuario_id", "curso_id") REFERENCES "matricula"("id", "empresa_id", "usuario_id", "curso_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "repaso" ADD CONSTRAINT "repaso_dia_valido" CHECK ("dia" BETWEEN 1 AND 365);
ALTER TABLE "repaso" ADD CONSTRAINT "repaso_json"
    CHECK (jsonb_typeof("preguntas") = 'array' AND jsonb_typeof("respuestas") = 'array');
ALTER TABLE "repaso" ADD CONSTRAINT "repaso_respondido_con_fecha"
    CHECK (("estado" = 'respondido') = ("respondido_en" IS NOT NULL));

-- 3. RLS (RN-SEG-08). La configuración general la lee también la empresa de esa aseguradora.
GRANT SELECT, INSERT, UPDATE, DELETE ON "repaso_config", "repaso" TO novit_app;
ALTER TABLE "repaso_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "repaso" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "repaso_config_lectura" ON "repaso_config" FOR SELECT TO novit_app
    USING (
        "public"."rls_nivel"() = 'todo'
        OR ("empresa_id" IS NOT NULL AND "public"."rls_empresa_en_alcance"("empresa_id"))
        OR ("aseguradora_id" IS NOT NULL AND EXISTS (
            SELECT 1 FROM "public"."aseguradora" a WHERE a."id" = "repaso_config"."aseguradora_id"))
    );
CREATE POLICY "repaso_config_escritura" ON "repaso_config" FOR ALL TO novit_app
    USING (
        "public"."rls_nivel"() = 'todo'
        OR ("empresa_id" IS NOT NULL AND "public"."rls_nivel"() = 'empresa' AND "public"."rls_empresa_en_alcance"("empresa_id"))
        OR ("aseguradora_id" IS NOT NULL AND "public"."rls_nivel"() = 'aseguradora' AND "aseguradora_id" = "public"."rls_aseguradora_id"())
    )
    WITH CHECK (
        "public"."rls_nivel"() = 'todo'
        OR ("empresa_id" IS NOT NULL AND "public"."rls_nivel"() = 'empresa' AND "public"."rls_empresa_en_alcance"("empresa_id"))
        OR ("aseguradora_id" IS NOT NULL AND "public"."rls_nivel"() = 'aseguradora' AND "aseguradora_id" = "public"."rls_aseguradora_id"())
    );
CREATE POLICY "repaso_alcance" ON "repaso" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id") AND "public"."rls_propio_de"("usuario_id")
           AND "public"."rls_usuario_en_sedes"("usuario_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id") AND "public"."rls_propio_de"("usuario_id")
                AND "public"."rls_usuario_en_sedes"("usuario_id"));

-- 4. Correo del repaso. El mismo texto que la semilla (PLANTILLAS_T160 de datos-etapa-4.ts; lo compara
-- migracion-t160.test.ts). Si la fila ya existe, no se toca.
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('repaso_disponible', 'correo'::"canal_envio", 'Un repaso corto de {{curso}}', 'Hola, {{nombre}}.

Ya pasaron {{dias}} días desde que aprobaste {{curso}}. Repasa lo aprendido con {{cantidad}} preguntas cortas.

No cambia tu nota ni tu certificado. Puedes responder hasta el {{vence_en}}.

Responder el repaso: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;
