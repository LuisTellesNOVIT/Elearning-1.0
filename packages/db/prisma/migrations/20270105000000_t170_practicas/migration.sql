-- T-170 (#621): práctica en el puesto (RN-PRA-01 a RN-PRA-10). Solo agrega: el código anterior no lee
-- nada de esto, así que se aplica antes de cambiar de versión.

CREATE TYPE "practica_quien_registra" AS ENUM ('supervisor_y_admin', 'supervisor');
CREATE TYPE "practica_vigencia" AS ENUM ('certificado', 'seis_meses');
CREATE TYPE "practica_resultado" AS ENUM ('demostrada', 'por_reforzar');

-- 1. La configuración general es de la aseguradora; la de una empresa la reemplaza.
CREATE TABLE "practica_config" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "aseguradora_id" UUID,
    "empresa_id" UUID,
    "activa" BOOLEAN NOT NULL,
    "cursos" VARCHAR(6)[] NOT NULL,
    "activaciones" JSONB NOT NULL,
    "plazo_dias" SMALLINT NOT NULL,
    "quien_registra" "practica_quien_registra" NOT NULL,
    "repeticion_dias" SMALLINT NOT NULL,
    "vigencia" "practica_vigencia" NOT NULL,
    "avisar_correo" BOOLEAN NOT NULL,
    "actualizado_por" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "practica_config_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "practica_config_aseguradora_id_key" ON "practica_config"("aseguradora_id");
CREATE UNIQUE INDEX "practica_config_empresa_id_key" ON "practica_config"("empresa_id");
CREATE INDEX "practica_config_actualizado_por_idx" ON "practica_config"("actualizado_por");

ALTER TABLE "practica_config" ADD CONSTRAINT "practica_config_aseguradora_id_fkey" FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "practica_config" ADD CONSTRAINT "practica_config_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "practica_config" ADD CONSTRAINT "practica_config_actualizado_por_fkey" FOREIGN KEY ("actualizado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "practica_config" ADD CONSTRAINT "practica_config_un_dueno"
    CHECK (("aseguradora_id" IS NULL) <> ("empresa_id" IS NULL));
-- RN-PRA-02
ALTER TABLE "practica_config" ADD CONSTRAINT "practica_config_valores"
    CHECK (cardinality("cursos") >= 1
        AND "plazo_dias" IN (7, 15, 30, 60)
        AND "repeticion_dias" IN (3, 7, 15)
        AND jsonb_typeof("activaciones") = 'object');

-- 2. Cada práctica registrada, con la copia de sus pasos. No se edita ni se borra (RN-PRA-08).
CREATE TABLE "practica" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "curso_id" UUID NOT NULL,
    "matricula_id" UUID NOT NULL,
    "certificado_id" UUID NOT NULL,
    "registrado_por" UUID NOT NULL,
    "clave" UUID NOT NULL,
    "resultado" "practica_resultado" NOT NULL,
    "pasos" JSONB NOT NULL,
    "nota" VARCHAR(200),
    "vigente_hasta" DATE,
    "proxima_en" DATE,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "practica_pkey" PRIMARY KEY ("id")
);

-- RN-PRA-08: un doble clic o un reintento no crea otra.
CREATE UNIQUE INDEX "practica_registrado_por_clave_key" ON "practica"("registrado_por", "clave");
CREATE INDEX "practica_usuario_id_curso_id_creado_en_idx" ON "practica"("usuario_id", "curso_id", "creado_en");
CREATE INDEX "practica_empresa_id_creado_en_idx" ON "practica"("empresa_id", "creado_en");
CREATE INDEX "practica_curso_id_idx" ON "practica"("curso_id");
CREATE INDEX "practica_matricula_id_idx" ON "practica"("matricula_id");
CREATE INDEX "practica_certificado_id_idx" ON "practica"("certificado_id");

ALTER TABLE "practica" ADD CONSTRAINT "practica_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "practica" ADD CONSTRAINT "practica_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "practica" ADD CONSTRAINT "practica_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "practica" ADD CONSTRAINT "practica_certificado_id_fkey" FOREIGN KEY ("certificado_id") REFERENCES "certificado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "practica" ADD CONSTRAINT "practica_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Empresa, trabajador y curso son los de la matrícula, como en certificado.
ALTER TABLE "practica" ADD CONSTRAINT "practica_matricula_id_empresa_id_usuario_id_curso_id_fkey" FOREIGN KEY ("matricula_id", "empresa_id", "usuario_id", "curso_id") REFERENCES "matricula"("id", "empresa_id", "usuario_id", "curso_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- RN-PRA-05: nadie registra la suya.
ALTER TABLE "practica" ADD CONSTRAINT "practica_no_propia" CHECK ("usuario_id" <> "registrado_por");
ALTER TABLE "practica" ADD CONSTRAINT "practica_pasos"
    CHECK (jsonb_typeof("pasos") = 'array' AND jsonb_array_length("pasos") >= 1);
-- RN-PRA-07: una demostrada tiene vigencia; una por reforzar, próxima fecha.
ALTER TABLE "practica" ADD CONSTRAINT "practica_fechas"
    CHECK (("resultado" = 'demostrada') = ("vigente_hasta" IS NOT NULL)
        AND ("resultado" = 'por_reforzar') = ("proxima_en" IS NOT NULL));

-- 3. RLS (RN-SEG-08). La configuración, como repaso_config. La práctica solo se lee y se inserta.
GRANT SELECT, INSERT, UPDATE, DELETE ON "practica_config" TO novit_app;
GRANT SELECT, INSERT ON "practica" TO novit_app;
ALTER TABLE "practica_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "practica" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "practica_config_lectura" ON "practica_config" FOR SELECT TO novit_app
    USING (
        "public"."rls_nivel"() = 'todo'
        OR ("empresa_id" IS NOT NULL AND "public"."rls_empresa_en_alcance"("empresa_id"))
        OR ("aseguradora_id" IS NOT NULL AND EXISTS (
            SELECT 1 FROM "public"."aseguradora" a WHERE a."id" = "practica_config"."aseguradora_id"))
    );
CREATE POLICY "practica_config_escritura" ON "practica_config" FOR ALL TO novit_app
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
CREATE POLICY "practica_lectura" ON "practica" FOR SELECT TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id") AND "public"."rls_propio_de"("usuario_id")
           AND "public"."rls_usuario_en_sedes"("usuario_id"));
-- Registran el supervisor (sus sedes) y el admin de empresa, a su nombre y nunca la propia: ni la
-- aseguradora, ni NOVIT, ni el trabajador (RN-PRA-05).
CREATE POLICY "practica_registro" ON "practica" FOR INSERT TO novit_app
    WITH CHECK ("public"."rls_nivel"() = 'empresa' AND NOT "public"."rls_propio"()
                AND "public"."rls_empresa_en_alcance"("empresa_id")
                AND "public"."rls_usuario_en_sedes"("usuario_id")
                AND "registrado_por" = "public"."rls_usuario_id"()
                AND "usuario_id" <> "public"."rls_usuario_id"());

-- 4. Permiso practica.registrar (05, sección 4).
INSERT INTO "permiso" ("clave", "modulo", "descripcion") VALUES
    ('practica.registrar', 'practica', 'Registrar la práctica en el puesto de los trabajadores a su cargo.')
ON CONFLICT ("clave") DO NOTHING;

INSERT INTO "rol_permiso" ("rol_id", "permiso_id")
SELECT r."id", p."id"
FROM "rol" r
JOIN "permiso" p ON p."clave" = 'practica.registrar'
WHERE r."clave" IN ('supervisor', 'admin_empresa') AND r."empresa_id" IS NULL
ON CONFLICT DO NOTHING;

-- 5. Las aseguradoras que ya existen empiezan con los valores iniciales (RN-PRA-01) y el plazo cuenta
-- desde hoy: quien aprobó hace meses no aparece fuera de plazo el primer día (RN-PRA-04).
INSERT INTO "practica_config" ("aseguradora_id", "activa", "cursos", "activaciones", "plazo_dias",
    "quien_registra", "repeticion_dias", "vigencia", "avisar_correo")
SELECT "id", true, ARRAY['LOTO'],
    jsonb_build_object('LOTO', to_char(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima', 'YYYY-MM-DD')),
    30, 'supervisor_y_admin', 7, 'certificado', true
FROM "aseguradora"
ON CONFLICT ("aseguradora_id") DO NOTHING;

-- 6. Correos de los lunes. El mismo texto que la semilla (PLANTILLAS_T170 de datos-etapa-4.ts; lo compara
-- migracion-t170.test.ts). Si la fila ya existe, no se toca.
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('supervisor_practicas', 'correo'::"canal_envio", 'Tienes {{cantidad}} prácticas en el puesto por registrar', 'Hola, {{nombre}}.

Pendientes: {{pendientes}}. Por reforzar: {{reforzar}}. Fuera de plazo: {{fuera}}.

Observa a cada trabajador hacer la tarea y marca los pasos desde tu celular. Toma dos o tres minutos.

Ver las prácticas: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('empresa_practicas', 'correo'::"canal_envio", '{{cantidad}} prácticas en el puesto esperan tu atención', 'Hola, {{nombre}}.

Son de sedes de {{empresa}} sin supervisor o de los mismos supervisores.

Pendientes: {{pendientes}}. Por reforzar: {{reforzar}}. Fuera de plazo: {{fuera}}.

Ver las prácticas: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;
