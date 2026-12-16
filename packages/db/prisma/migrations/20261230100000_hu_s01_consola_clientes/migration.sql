-- HU-S01 (#90, P-160 #330): consola de clientes. Sin tablas nuevas. Plantilla del aviso a quien ya
-- tenía contraseña en la empresa y recibe el rol admin_empresa con «Nombrar admin»
-- (POST /empresas/{id}/admin). Solo por correo. El mismo texto que la semilla
-- (PLANTILLAS_HU_S01 de datos-etapa-4.ts; lo compara migracion-hu-s01.test.ts).
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('admin_nombrado', 'correo'::"canal_envio", 'Ahora eres admin de {{empresa}}', 'Hola, {{nombre}}:

Te nombraron admin de {{empresa}} en la Escuela de Prevención.
Ingresa con tu contraseña de siempre para ver el panel de tu empresa:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;
