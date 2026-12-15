-- HU-A14 (#78), hallazgo B3 de calidad (#96): el correo de los lunes al 100 % decía «Faltan 0…» y
-- «Mensaje listo para reenviar a los que faltan». Ahora el «Faltan» y el mensaje para reenviar van
-- en {{mensaje}}, que al 100 % dice solo «¡Todo tu equipo está activado!» (RN-ACT-15, P-150 #303).
-- Mismo texto que la semilla (datos-etapa-3.ts). Solo correo (RN-ACT-06, CP-ACT-16).
UPDATE "plantilla_mensaje"
SET "cuerpo" = 'Hola, {{nombre}}.

{{activados}} de {{total}} trabajadores de la planilla ya activaron su cuenta o fueron a una charla ({{porcentaje}} %).
{{mensaje}}

Revisa el detalle en Activación: {{enlace}}'
WHERE "clave" = 'activacion_seguimiento' AND "canal" = 'correo';
