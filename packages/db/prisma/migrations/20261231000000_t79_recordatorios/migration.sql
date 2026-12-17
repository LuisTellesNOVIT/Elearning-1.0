-- T-79 (#434; P-178 #433, punto 1; P-180 #443): recordatorio manual del admin (RN-NOT-07). Sin tablas
-- nuevas: cada recordatorio queda en registro_auditoria (usuario.recordatorio) y en envio_mensaje.
-- Plantilla fija del catálogo en correo y WhatsApp; la de WhatsApp, inactiva y sin meta_template
-- hasta la aprobación de Meta (RN-NOT-04). El mismo texto que la semilla (PLANTILLAS_T79 de
-- datos-etapa-4.ts; lo compara migracion-t79.test.ts). Si la fila ya existe, no se toca.
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('recordatorio_manual', 'correo'::"canal_envio", '{{empresa}} te recuerda completar tus cursos', 'Hola, {{nombre}}.

{{empresa}} te recuerda que tienes cursos pendientes en la Escuela de Prevención. Continúa aquí: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('recordatorio_manual', 'whatsapp'::"canal_envio", NULL, 'Hola, {{nombre}}. {{empresa}} te recuerda que tienes cursos pendientes en la Escuela de Prevención. Continúa aquí: {{enlace}}', false)
ON CONFLICT ("clave", "canal") DO NOTHING;
