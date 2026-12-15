-- HU-A14 (#78): plantillas de correo del panel de activación de la empresa. La semilla no corre en
-- los despliegues: la migración las carga en todo ambiente con los mismos textos de la semilla
-- (datos-etapa-3.ts). Solo correo: ningún aviso de la activación sale por WhatsApp (RN-ACT-06,
-- CP-ACT-16).
--  · solicitud_recordatorio: recordatorio de las 48 h al admin (RN-ACT-09).
--  · solicitud_aprobada / solicitud_rechazada: resolución de la solicitud (RN-ACT-10).
--  · activacion_seguimiento: avance de los lunes con el mensaje para reenviar (RN-ACT-15).
--  · activacion_enlace: «Reenviar enlace» del panel (RN-ACT-15).
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('solicitud_recordatorio', 'correo'::"canal_envio", 'Tienes una solicitud de acceso por revisar', 'La solicitud de {{nombre}} ({{documento}}) espera tu revisión desde hace 48 horas.
Si no se revisa, vence el {{vence_en}}.

{{enlace}}', true),
    ('solicitud_aprobada', 'correo'::"canal_envio", 'Tu acceso a la Escuela de Prevención fue aprobado', 'Hola, {{nombre}}.

Tu empresa aprobó tu acceso. Crea tu PIN con este enlace personal (vence el {{vence_en}} y sirve una sola vez):
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('solicitud_rechazada', 'correo'::"canal_envio", 'Tu solicitud de acceso no fue aprobada', 'Hola, {{nombre}}.

Tu empresa no aprobó tu solicitud de acceso. Motivo: {{motivo}}.
Si crees que es un error, consulta con tu empresa.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('activacion_seguimiento', 'correo'::"canal_envio", 'Activación de {{empresa}}: {{porcentaje}} %', 'Hola, {{nombre}}.

{{activados}} de {{total}} trabajadores de la planilla ya activaron su cuenta o fueron a una charla ({{porcentaje}} %).
Faltan {{faltan}}. Revisa quiénes en Activación: {{enlace}}

Mensaje listo para reenviar a los que faltan:
{{mensaje}}', true),
    ('activacion_enlace', 'correo'::"canal_envio", 'Activa tu capacitación SST en {{empresa}}', 'Hola, {{nombre}}.

Tu empresa te inscribió en la Escuela de Prevención. Actívala desde tu celular con tu DNI (toma 1 minuto):
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;

-- activacion_seguimiento ya pudo existir por la semilla de la etapa 3 sin el mensaje para reenviar.
UPDATE "plantilla_mensaje"
SET "cuerpo" = 'Hola, {{nombre}}.

{{activados}} de {{total}} trabajadores de la planilla ya activaron su cuenta o fueron a una charla ({{porcentaje}} %).
Faltan {{faltan}}. Revisa quiénes en Activación: {{enlace}}

Mensaje listo para reenviar a los que faltan:
{{mensaje}}'
WHERE "clave" = 'activacion_seguimiento' AND "canal" = 'correo' AND "cuerpo" NOT LIKE '%{{mensaje}}%';
