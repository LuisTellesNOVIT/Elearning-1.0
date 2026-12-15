-- HU-S05 (#79): plantilla del aviso «sin arranque» (RN-ACT-15, decisión #41, P-149 #295). Un correo por
-- empresa a cada admin de la aseguradora, solo por correo (RN-ACT-06). La semilla (datos-etapa-3.ts)
-- la carga en desarrollo y pruebas, pero los despliegues no corren la semilla. Mismo texto que
-- PLANTILLAS_ETAPA_3: reemplaza el borrador de T-25 (#223), que listaba varias empresas en un correo.

INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('activacion_sin_arranque', 'correo'::"canal_envio", '{{empresa}} sigue sin arranque en la Escuela de Prevención', 'Hola, {{nombre}}:

{{empresa}} (RUC {{ruc}}) tiene {{porcentaje}} % de activación {{dias}} días después de emitida su póliza {{poliza}}: {{activados}} de {{total}} trabajadores de la planilla.
Llama al admin de la empresa ({{contacto}}) para ayudarla a arrancar. Revisa el detalle en Activación por empresa:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO UPDATE
    SET "asunto" = EXCLUDED."asunto", "cuerpo" = EXCLUDED."cuerpo", "activa" = true,
        "actualizado_en" = now();
