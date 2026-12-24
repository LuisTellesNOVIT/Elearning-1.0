-- T-135 (#562): plantillas de correo por rol (RN-NOT-08), momento de envío configurable (RN-NOT-09) y
-- automatizaciones de base en cada empresa. Solo agrega: el código anterior no lee nada de esto, así
-- que se aplica antes de cambiar de versión.

-- 1. Lo que NOVIT, la aseguradora o la empresa cambian de un correo del catálogo.
CREATE TABLE "plantilla_ajuste" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plantilla_id" UUID NOT NULL,
    "empresa_id" UUID,
    "aseguradora_id" UUID,
    "asunto" VARCHAR(150),
    "mensaje" TEXT,
    "boton" VARCHAR(40),
    "activa" BOOLEAN,
    "config" JSONB,
    "actualizado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plantilla_ajuste_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "plantilla_ajuste_empresa_id_idx" ON "plantilla_ajuste"("empresa_id");
CREATE INDEX "plantilla_ajuste_aseguradora_id_idx" ON "plantilla_ajuste"("aseguradora_id");
CREATE INDEX "plantilla_ajuste_actualizado_por_idx" ON "plantilla_ajuste"("actualizado_por");
-- NULLS NOT DISTINCT: una sola fila de la plataforma por plantilla.
CREATE UNIQUE INDEX "plantilla_ajuste_plantilla_id_empresa_id_aseguradora_id_key" ON "plantilla_ajuste"("plantilla_id", "empresa_id", "aseguradora_id") NULLS NOT DISTINCT;

ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_plantilla_id_fkey" FOREIGN KEY ("plantilla_id") REFERENCES "plantilla_mensaje"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_aseguradora_id_fkey" FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_actualizado_por_fkey" FOREIGN KEY ("actualizado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_un_alcance"
    CHECK ("empresa_id" IS NULL OR "aseguradora_id" IS NULL);
-- RN-NOT-08: el texto lo cambia solo NOVIT, en la fila de la plataforma.
ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_texto_plataforma"
    CHECK (("empresa_id" IS NULL AND "aseguradora_id" IS NULL)
        OR ("asunto" IS NULL AND "mensaje" IS NULL AND "boton" IS NULL));
ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_textos"
    CHECK (("asunto" IS NULL OR btrim("asunto") <> '')
        AND ("mensaje" IS NULL OR char_length(btrim("mensaje")) BETWEEN 1 AND 2000)
        AND ("boton" IS NULL OR btrim("boton") <> ''));
ALTER TABLE "plantilla_ajuste" ADD CONSTRAINT "plantilla_ajuste_config_objeto"
    CHECK ("config" IS NULL OR jsonb_typeof("config") = 'object');

-- RLS (RN-SEG-08): la fila de la plataforma la lee cualquier contexto y la escribe solo el superadmin;
-- las de una empresa o una aseguradora, por su alcance.
GRANT SELECT, INSERT, UPDATE, DELETE ON "plantilla_ajuste" TO novit_app;
ALTER TABLE "plantilla_ajuste" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "plantilla_ajuste_lectura" ON "plantilla_ajuste" FOR SELECT TO novit_app
    USING (
        "public"."rls_nivel"() = 'todo'
        OR ("empresa_id" IS NULL AND "aseguradora_id" IS NULL AND "public"."rls_nivel"() IS NOT NULL)
        OR ("empresa_id" IS NOT NULL AND "public"."rls_empresa_en_alcance"("empresa_id"))
        OR ("aseguradora_id" IS NOT NULL AND "public"."rls_nivel"() = 'aseguradora' AND "aseguradora_id" = "public"."rls_aseguradora_id"())
    );
CREATE POLICY "plantilla_ajuste_escritura" ON "plantilla_ajuste" FOR ALL TO novit_app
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

-- 2. Permiso plantilla.gestionar (05, sección 4).
INSERT INTO "permiso" ("clave", "modulo", "descripcion") VALUES
    ('plantilla.gestionar', 'plantilla', 'Ver los correos de cada rol, activarlos y configurar cuándo salen; el texto, solo NOVIT.')
ON CONFLICT ("clave") DO NOTHING;

INSERT INTO "rol_permiso" ("rol_id", "permiso_id")
SELECT r."id", p."id"
FROM "rol" r
JOIN "permiso" p ON p."clave" = 'plantilla.gestionar'
WHERE r."clave" IN ('admin_empresa', 'admin_aseguradora', 'superadmin') AND r."empresa_id" IS NULL
ON CONFLICT DO NOTHING;

-- 3. Los 5 correos de automatización, que hasta hoy solo cargaba la semilla: un ambiente sin ella también
-- los necesita. Si la fila ya existe, no se toca (su texto sirve a WhatsApp).
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('automatizacion_matricula_creada', 'correo'::"canal_envio", 'Tienes un curso nuevo: {{curso}}', 'Hola, {{nombre}}.

Tu empresa te matriculó en el curso {{curso}}. Empieza aquí: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('automatizacion_curso_por_vencer', 'correo'::"canal_envio", 'Tu curso {{curso}} vence pronto', 'Hola, {{nombre}}.

El plazo para terminar el curso {{curso}} vence el {{fecha_limite}}. Continúa aquí: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('automatizacion_certificado_por_vencer', 'correo'::"canal_envio", 'Tu certificado de {{curso}} vence el {{vence_en}}', 'Hola, {{nombre}}.

Tu certificado de {{curso}} vence el {{vence_en}}. Completa tu recertificación aquí: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('automatizacion_inactividad', 'correo'::"canal_envio", 'Te esperamos en la Escuela de Prevención', 'Hola, {{nombre}}.

Hace {{dias}} días que no avanzas en {{curso}}. Continúa aquí: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('automatizacion_curso_desaprobado', 'correo'::"canal_envio", 'Puedes volver a intentar {{curso}}', 'Hola, {{nombre}}.

No aprobaste la evaluación de {{curso}}. Repasa las lecciones y vuelve a intentarlo: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;

-- 4. Los 20 correos nuevos del catálogo. El mismo texto que la semilla (PLANTILLAS_T135 de
-- datos-etapa-4.ts; lo compara migracion-t135.test.ts). Si la fila ya existe, no se toca.
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('bienvenida', 'correo'::"canal_envio", '¡Bienvenido a la Escuela de Prevención, {{nombre}}!', 'Hola, {{nombre}}.

Tu cuenta de {{empresa}} ya está activa.

Tienes {{cantidad}} cursos esperándote. Cada uno toma unos 18 minutos y puedes hacerlo desde tu celular.

Ver mis cursos: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('ruta_asignada', 'correo'::"canal_envio", 'Tienes una ruta nueva: {{ruta}}', 'Hola, {{nombre}}.

Tu empresa te asignó la ruta {{ruta}}, con {{cantidad}} cursos en orden.

Empieza por {{curso}}. Al aprobarlo se abre el siguiente.

Ver mi ruta: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('curso_aprobado', 'correo'::"canal_envio", '¡Aprobaste {{curso}}!', 'Hola, {{nombre}}.

Felicitaciones: aprobaste {{curso}} con nota {{nota}}.

Tu certificado ya está listo y vale hasta el {{vence_en}}.

Ver mi certificado: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('ruta_completada', 'correo'::"canal_envio", '¡Completaste la ruta {{ruta}}!', 'Hola, {{nombre}}.

Aprobaste los {{cantidad}} cursos de la ruta {{ruta}}.

Gracias por cuidarte y cuidar a tu equipo.

Ver mis logros: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('certificado_vencido', 'correo'::"canal_envio", 'Tu certificado de {{curso}} venció', 'Hola, {{nombre}}.

Tu certificado de {{curso}} venció el {{vence_en}}.

Completa la recertificación para volver a estar al día.

Recertificarme: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('supervisor_resumen', 'correo'::"canal_envio", 'Tu equipo esta semana: {{porcentaje}} % al día', 'Hola, {{nombre}}.

{{al_dia}} de {{total}} trabajadores de tu equipo están al día.

Esta semana se aprobaron {{aprobados}} cursos y hay {{atrasados}} trabajadores atrasados.

Ver mi equipo: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('supervisor_atrasados', 'correo'::"canal_envio", '{{atrasados}} trabajadores de tu equipo están atrasados', 'Hola, {{nombre}}.

{{atrasados}} trabajadores de tu equipo no terminaron sus cursos a tiempo.

Conversa con ellos y ayúdalos a ponerse al día.

Ver quiénes son: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('supervisor_certificados', 'correo'::"canal_envio", '{{cantidad}} certificados de tu equipo vencen pronto', 'Hola, {{nombre}}.

{{cantidad}} certificados de tu equipo vencen en los próximos {{dias}} días.

Cada trabajador ya tiene asignada su recertificación.

Ver certificados: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('supervisor_sin_intentos', 'correo'::"canal_envio", '{{trabajador}} necesita ayuda con {{curso}}', 'Hola, {{nombre}}.

{{trabajador}} usó todos sus intentos en la evaluación de {{curso}}.

Refuerza el tema con el trabajador y coordina con tu admin un intento extra.

Ver el caso: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('empresa_resumen', 'correo'::"canal_envio", '{{empresa}}: {{porcentaje}} % de cumplimiento esta semana', 'Hola, {{nombre}}.

{{al_dia}} de {{total}} trabajadores están al día con sus cursos obligatorios.

Se aprobaron {{aprobados}} cursos y hay {{atrasados}} trabajadores atrasados.

Ver mi tablero: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('obligatorios_vencidos', 'correo'::"canal_envio", '{{atrasados}} trabajadores con cursos obligatorios vencidos', 'Hola, {{nombre}}.

{{atrasados}} trabajadores de {{empresa}} no terminaron a tiempo un curso obligatorio.

Puedes enviarles un recordatorio desde Reportes.

Ver la lista: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('empresa_sin_intentos', 'correo'::"canal_envio", '{{trabajador}} ya no tiene intentos en {{curso}}', 'Hola, {{nombre}}.

{{trabajador}} usó todos sus intentos en la evaluación de {{curso}}.

Puedes darle un intento extra desde Calificaciones.

Revisar el caso: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('importacion_lista', 'correo'::"canal_envio", 'Tu importación terminó: {{correctos}} trabajadores cargados', 'Hola, {{nombre}}.

Cargamos {{correctos}} trabajadores y {{errores}} filas tienen errores.

Descarga el Excel con los errores, corrígelo y vuelve a subirlo.

Ver el resultado: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('poliza_por_vencer', 'correo'::"canal_envio", 'Tu póliza SCTR {{poliza}} vence el {{vence_en}}', 'Hola, {{nombre}}.

La póliza SCTR {{poliza}} de {{empresa}} vence el {{vence_en}}.

Coordina la renovación con tu ejecutivo de FeSeguros.

Ver mi empresa: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('cartera_resumen', 'correo'::"canal_envio", 'Tus empresas en {{periodo}}: {{porcentaje}} % de cumplimiento', 'Hola, {{nombre}}.

{{total}} empresas activas, con {{porcentaje}} % de cumplimiento promedio.

{{atrasados}} empresas necesitan seguimiento.

Ver el tablero: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('empresa_bajo_cumplimiento', 'correo'::"canal_envio", '{{empresa}} bajó a {{porcentaje}} % de cumplimiento', 'Hola, {{nombre}}.

{{empresa}} tiene {{porcentaje}} % de cumplimiento en sus cursos obligatorios.

Contacta a su admin para ayudarle a ponerse al día.

Ver la empresa: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('polizas_por_vencer', 'correo'::"canal_envio", '{{cantidad}} pólizas SCTR vencen pronto', 'Hola, {{nombre}}.

{{cantidad}} empresas tienen una póliza SCTR que vence en los próximos {{dias}} días.

Ver las empresas: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('integracion_caida', 'correo'::"canal_envio", 'La integración de {{integracion}} necesita revisión', 'Hola, {{nombre}}.

La integración de {{integracion}} dejó de responder el {{fecha}}.

Último error: {{motivo}}.

Ver Integraciones: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('correos_fallidos', 'correo'::"canal_envio", '{{cantidad}} correos no llegaron ayer', 'Hola, {{nombre}}.

{{cantidad}} correos rebotaron o fallaron ayer.

Revisa las direcciones no válidas para que nadie pierda sus avisos.

Ver los envíos: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('plataforma_resumen', 'correo'::"canal_envio", 'La plataforma esta semana: {{activos}} trabajadores activos', 'Hola, {{nombre}}.

{{total}} empresas, {{activos}} trabajadores activos y {{aprobados}} cursos aprobados.

Se enviaron {{cantidad}} correos.

Ver el tablero: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;

-- 5. Automatizaciones de base: una por evento en cada empresa que no tenga ya una de ese evento.
-- vigente_desde: desde cuándo cuenta lo que ocurre, para no avisar por hechos antiguos.
ALTER TABLE "automatizacion" ADD COLUMN "vigente_desde" TIMESTAMPTZ(6);
-- de_base: la empresa no la ha cambiado, así que su estado y sus días son los vigentes de NOVIT o del
-- catálogo (RN-NOT-09). Las que ya existían son de la empresa: quedan en false.
ALTER TABLE "automatizacion" ADD COLUMN "de_base" BOOLEAN NOT NULL DEFAULT false;

-- Falta «inactividad» a propósito: el código anterior no conoce vigente_desde y le escribiría de golpe
-- a toda matrícula parada hace más de 7 días. La crea la primera evaluación diaria del código nuevo
-- (asegurarAutomatizacionesBase).
INSERT INTO "automatizacion" ("empresa_id", "nombre", "evento", "dias", "plantilla_id", "activa", "vigente_desde", "de_base")
SELECT e."id", b."nombre", b."evento", b."dias", p."id", b."activa", CURRENT_TIMESTAMP, true
FROM (VALUES
    ('automatizacion_matricula_creada', 'matricula_creada'::"evento_automatizacion", 'Curso asignado', 0, true),
    ('automatizacion_curso_por_vencer', 'curso_por_vencer'::"evento_automatizacion", 'Curso por vencer', 3, true),
    ('automatizacion_curso_desaprobado', 'curso_desaprobado'::"evento_automatizacion", 'Curso desaprobado', 0, true),
    ('automatizacion_certificado_por_vencer', 'certificado_por_vencer'::"evento_automatizacion", 'Certificado por vencer (segundo aviso)', 7, false)
) AS b("clave", "evento", "nombre", "dias", "activa")
JOIN "plantilla_mensaje" p ON p."clave" = b."clave" AND p."canal" = 'correo'
CROSS JOIN "empresa" e
WHERE e."eliminado_en" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "automatizacion" a WHERE a."empresa_id" = e."id" AND a."evento" = b."evento");
