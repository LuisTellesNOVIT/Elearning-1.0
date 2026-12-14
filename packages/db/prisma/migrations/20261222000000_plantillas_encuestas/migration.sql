-- HU-A11 (#82): plantillas de la encuesta de satisfacción en todo ambiente. Como en
-- 20261218000000_plantillas_notificaciones, la semilla de la etapa 3 (PLANTILLAS_ETAPA_3 en
-- packages/db/src/semilla/datos-etapa-3.ts) solo corre en desarrollo y pruebas; sin estas filas el
-- envío de la encuesta (RN-ENC-12) y su recordatorio (RN-ENC-07) no podrían salir. Mismos textos que
-- la semilla. Si la fila ya existe (semilla cargada antes), no se toca. Las de WhatsApp quedan
-- inactivas y sin meta_template hasta la aprobación de Meta (RN-NOT-04).

INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('encuesta_satisfaccion', 'correo'::"canal_envio", '¿Qué te pareció el curso {{curso}}?', 'Hola, {{nombre}}.

Cuéntanos qué te pareció el curso {{curso}}. Responde aquí: {{enlace}}
El enlace vence el {{vence_en}}.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('encuesta_recordatorio', 'correo'::"canal_envio", 'Recuerda responder la encuesta del curso {{curso}}', 'Hola, {{nombre}}.

Aún puedes responder la encuesta del curso {{curso}}: {{enlace}}
El enlace vence el {{vence_en}}.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('encuesta_satisfaccion', 'whatsapp'::"canal_envio", NULL, 'Hola, {{nombre}}. ¿Qué te pareció el curso {{curso}}? Responde aquí: {{enlace}}', false),
    ('encuesta_recordatorio', 'whatsapp'::"canal_envio", NULL, 'Hola, {{nombre}}. Aún puedes responder la encuesta del curso {{curso}}: {{enlace}}', false)
ON CONFLICT ("clave", "canal") DO NOTHING;
