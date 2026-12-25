-- T-143 (#575): correo a quien subió el Excel de trabajadores cuando la carga se detiene por un error
-- (RN-USR-07, RN-NOT-08). El mismo texto que la semilla (PLANTILLAS_T143 de datos-etapa-4.ts; lo compara
-- migracion-t143.test.ts). Solo agrega: el código anterior no usa esta clave.
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('importacion_fallida', 'correo'::"canal_envio", 'No pudimos terminar tu importación de trabajadores', 'Hola, {{nombre}}.

La carga se detuvo antes de terminar. Es posible que algunos trabajadores sí se hayan cargado.

Revisa la lista de usuarios y vuelve a subir el archivo. Los que ya están no se duplican.

Ver usuarios: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;
