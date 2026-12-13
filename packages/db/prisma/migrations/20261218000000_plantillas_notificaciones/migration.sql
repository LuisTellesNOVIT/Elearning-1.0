-- T-24 (#193): catálogo de plantillas de mensajes (03 §4.10) en todo ambiente.
-- La semilla (#192) las carga solo en desarrollo y pruebas, y los despliegues no corren la semilla
-- (test/despliegue-vercel.test.ts). Sin estas filas el servicio de notificaciones no podría enviar la
-- invitación, el 2FA ni la recuperación, que desde T-24 pasan por él con sus textos de hoy.
-- Mismos textos que PLANTILLAS (packages/db/src/semilla/datos-etapa-2.ts); lo comprueba
-- esquema-etapa-2.integracion.test.ts. Si la fila ya existe (semilla cargada antes), no se toca.
-- Las de WhatsApp quedan inactivas y sin meta_template hasta la aprobación de Meta (RN-NOT-04, #31).

INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('certificado_por_vencer', 'correo'::"canal_envio", 'Tu certificado de {{curso}} vence el {{vence_en}}', 'Hola, {{nombre}}:

Tu certificado del curso {{curso}} vence el {{vence_en}}.
Ya tienes asignada la recertificación. Complétala para seguir al día:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('certificados_por_vencer_resumen', 'correo'::"canal_envio", '{{cantidad}} certificados por vencer en {{empresa}}', 'Hola, {{nombre}}:

En {{empresa}} hay {{cantidad}} certificados que vencen en los próximos {{dias}} días.
A cada trabajador se le asignó su recertificación. Revisa el detalle en Calificaciones:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('certificado_reenvio', 'correo'::"canal_envio", 'Tu certificado de {{curso}}', 'Hola, {{nombre}}:

Te enviamos tu certificado del curso {{curso}} (código {{codigo}}), vigente hasta el {{vence_en}}.
Descárgalo o verifícalo aquí:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('exportacion_lista', 'correo'::"canal_envio", 'Tu exportación está lista', 'Hola, {{nombre}}:

La exportación «{{exportacion}}» que pediste está lista. Descárgala con este enlace, que vence en 24 horas:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('reporte_programado', 'correo'::"canal_envio", 'Reporte de avance de {{empresa}} · {{periodo}}', 'Hola:

Te enviamos el reporte de avance de {{empresa}} del periodo {{periodo}}.
También puedes verlo en la plataforma:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('invitacion', 'correo'::"canal_envio", 'Tu invitación a la Escuela de Prevención', 'Hola, {{nombre}}:

Tu empresa te invitó a la Escuela de Prevención de FeSeguros.
Activa tu cuenta con este enlace (vence en {{dias}} días, el {{vence_en}}):
{{enlace}}

Si no esperabas este correo, ignóralo.', true),
    ('codigo_2fa', 'correo'::"canal_envio", 'Tu código para ingresar a la Escuela de Prevención', 'Tu código de verificación es {{codigo}}.

Vence en 5 minutos. Si no intentaste ingresar, ignora este correo y cambia tu contraseña.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('recuperacion_password', 'correo'::"canal_envio", 'Restablece tu contraseña · Escuela de Prevención', 'Recibimos un pedido para restablecer tu contraseña.

{{indicacion}}

{{enlace}}

El enlace vence en 1 hora y sirve una sola vez. Si no lo pediste, ignora este correo.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('certificado_por_vencer_whatsapp', 'whatsapp'::"canal_envio", NULL, 'Hola, {{nombre}}. Tu certificado de {{curso}} vence el {{vence_en}}. Completa tu recertificación en {{enlace}}', false),
    ('certificado_reenvio_whatsapp', 'whatsapp'::"canal_envio", NULL, 'Hola, {{nombre}}. Aquí está tu certificado de {{curso}} (código {{codigo}}): {{enlace}}', false),
    ('reporte_programado_whatsapp', 'whatsapp'::"canal_envio", NULL, 'Reporte de avance de {{empresa}} · {{periodo}}: {{enlace}}', false)
ON CONFLICT ("clave") DO NOTHING;
