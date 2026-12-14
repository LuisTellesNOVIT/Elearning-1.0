-- HU-E01 (#76): plantillas de correo que la API de Emifast envía en todo ambiente. La semilla
-- (datos-etapa-3.ts) las carga en desarrollo y pruebas, pero los despliegues no corren la semilla.
-- Mismos textos que PLANTILLAS_ETAPA_3. Si la fila ya existe (semilla cargada antes), no se toca.
-- - kit_arranque: Kit de arranque al admin de la empresa, solo por correo (RN-ACT-16, RN-ACT-06).
-- - empresa_sin_admin: aviso al admin de la aseguradora y a NOVIT cuando una empresa de Emifast queda
--   sin admin (RN-INT-10, RN-INT-12, RN-USR-09, P-122 #221).

INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('kit_arranque', 'correo'::"canal_envio", 'Kit de arranque de {{empresa}} en la Escuela de Prevención', 'Hola, {{nombre}}.

Tus trabajadores ya pueden activar su cuenta con el QR o el enlace de tu empresa: {{enlace}}
Adjuntamos el afiche y el instructivo para compartir.', true),
    ('empresa_sin_admin', 'correo'::"canal_envio", '{{empresa}} no tiene admin en la Escuela de Prevención', 'Hola, {{nombre}}:

{{motivo}}
Empresa: {{empresa}} (RUC {{ruc}}).
Nombra un admin nuevo para la empresa desde la consola:
{{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;
