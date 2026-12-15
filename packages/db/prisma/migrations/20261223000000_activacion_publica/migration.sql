-- HU-T14 (#77): autoactivación por DNI. Sin tablas ni columnas nuevas.
--
-- 1. Dos funciones SECURITY DEFINER más para los pasos públicos (como las de la sección 5 de
--    20261221000000_etapa_3_integrar): sin sesión, novit_app no ve ninguna fila, y los pasos que
--    llegan con un desafio_id o con el token del enlace de aprobación necesitan saber de qué empresa
--    son para seguir con el contexto de esa empresa y el camino público. Devuelven solo eso.
-- 2. Las plantillas de correo de la activación en todo ambiente (la semilla no corre en los
--    despliegues), con los mismos textos que PLANTILLAS_ETAPA_3 (packages/db/src/semilla/
--    datos-etapa-3.ts); lo comprueba packages/db/src/semilla/migracion-activacion.test.ts. Si la fila
--    ya existe (semilla cargada antes), no se toca. Ninguna tiene variante de WhatsApp (RN-ACT-06,
--    CP-ACT-16).

-- POST /public/activacion/{desafio_id}/… (RN-ACT-04 a RN-ACT-08, P-124 #224): la empresa y el
-- enlace de una activación que no terminó. desafio_id es el activacion.id.
CREATE FUNCTION "public"."activacion_desafio"(p_activacion_id uuid)
    RETURNS TABLE ("empresa_id" uuid, "enlace_id" uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT e."empresa_id", a."enlace_id"
    FROM "public"."activacion" a
    JOIN "public"."enlace_activacion" e ON e."id" = a."enlace_id"
    WHERE a."id" = p_activacion_id AND a."paso" <> 'completada'
    $$;

-- GET /public/activacion/enlace/{token} (RN-ACT-10, RN-SEG-13, decisión #111): con el SHA-256 del
-- token de un enlace del aprobado por solicitud, la empresa y si sirve todavía. Nada más.
CREATE FUNCTION "public"."activacion_token_aprobado"(p_token_hash text)
    RETURNS TABLE ("token_id" uuid, "empresa_id" uuid, "vigente" boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT t."id", t."empresa_id",
           t."usado_en" IS NULL AND t."anulado_en" IS NULL AND t."expira_en" > now()
    FROM "public"."token_acceso" t
    WHERE lower(btrim(p_token_hash)) ~ '^[0-9a-f]{64}$'
      AND t."token_hash" = lower(btrim(p_token_hash))
      AND t."tipo" = 'solicitud_aprobada'
      AND t."empresa_id" IS NOT NULL
    $$;

REVOKE ALL ON FUNCTION "public"."activacion_desafio"(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."activacion_token_aprobado"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."activacion_desafio"(uuid) TO novit_app;
GRANT EXECUTE ON FUNCTION "public"."activacion_token_aprobado"(text) TO novit_app;

-- Plantillas de la activación (RN-ACT-04, RN-ACT-05, RN-ACT-06, RN-ACT-07, RN-ACT-09, RN-ACT-03).
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('activacion_codigo', 'correo'::"canal_envio", 'Tu código para activar tu cuenta', 'Hola, {{nombre}}.

Tu código de verificación es {{codigo}}. Vence en {{minutos}} minutos.

Si no estás activando tu cuenta en la Escuela de Prevención, ignora este correo.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('activacion_alerta_identidad', 'correo'::"canal_envio", 'Alerta de activación: {{documento}}', 'Se detuvo la activación de la cuenta del documento {{documento}} de {{empresa}}.
Motivo: {{motivo}}.

Revisa el caso en Activación. La activación de ese documento queda bloqueada {{minutos}} minutos.', true),
    ('activacion_correo_limite', 'correo'::"canal_envio", 'Un trabajador no pudo registrar su correo', 'El trabajador con documento {{documento}} intentó registrar un correo que ya usan 2 cuentas.

Puedes registrarlo en una charla desde Activación (modo charla).', true),
    ('solicitud_codigo', 'correo'::"canal_envio", 'Tu código para pedir acceso', 'Hola:

Tu código para verificar tu correo es {{codigo}}. Vence en {{minutos}} minutos.

Si no estás pidiendo acceso a la Escuela de Prevención, ignora este correo.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('solicitud_recibida', 'correo'::"canal_envio", 'Nueva solicitud de acceso: {{nombre}}', '{{nombre}} ({{documento}}, {{cargo}}, {{sede}}) pidió acceso a la Escuela de Prevención.

Apruébala o recházala en Activación → Solicitudes: {{enlace}}', true),
    ('solicitud_reenvio_enlace', 'correo'::"canal_envio", 'Tu enlace para crear tu PIN', 'Hola, {{nombre}}.

Este es tu nuevo enlace personal para crear tu PIN (vence el {{vence_en}}):
{{enlace}}

El enlace anterior ya no sirve.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('pin_recuperacion', 'correo'::"canal_envio", 'Tu código para crear un PIN nuevo', 'Hola, {{nombre}}.

Tu código es {{codigo}}. Vence en {{minutos}} minutos.

Si no pediste cambiar tu PIN, ignora este correo.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;
