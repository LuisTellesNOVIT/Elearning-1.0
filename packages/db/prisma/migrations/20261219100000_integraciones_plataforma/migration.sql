-- HU-S04 (#75): filas de integración de la plataforma en todo ambiente (03 §4.14, decisión #133).
-- La semilla (#192) las carga solo en desarrollo y pruebas, y los despliegues no corren la semilla.
-- Sin ellas la consola de Integraciones no tendría qué mostrar ni el token de seguridad qué leer.
-- Si la fila ya existe (semilla cargada antes o configurada por el superadmin), no se toca.
--
-- Estado inicial (P-129):
--   · correo: activa y conectada. El correo de la plataforma ya sale desde la etapa 0 con el
--     proveedor del entorno (RESEND_API_KEY); desactivarla aquí cortaría los avisos al desplegar.
--   · token_2fa: activa y conectada. El 2FA rige siempre (RN-SEG-04) y no tiene interruptor.
--   · whatsapp: desactivada hasta que NOVIT cargue sus claves y Meta apruebe las plantillas.
--   · emifast (una por aseguradora): desactivada hasta HU-E01 (P-106 #204).
-- Sin secretos: cada ambiente los carga con «Rotar» (RN-INT-02).

INSERT INTO "integracion" ("tipo", "aseguradora_id", "activa", "estado", "config", "secretos_cifrados")
VALUES
    ('correo'::"integracion_tipo", NULL, true, 'conectada'::"integracion_estado",
     '{"remitente_trabajador": "no-responder@{dominio_portal}", "remitente_administrador": "notificaciones@novitlearning.pe"}'::jsonb,
     '\x'::bytea),
    ('whatsapp'::"integracion_tipo", NULL, false, 'desactivada'::"integracion_estado",
     '{"numero": null}'::jsonb, '\x'::bytea),
    ('token_2fa'::"integracion_tipo", NULL, true, 'conectada'::"integracion_estado",
     '{"vigencia_min": 5, "digitos": 6, "intentos": 3, "recordar_dispositivo_dias": 30}'::jsonb,
     '\x'::bytea)
ON CONFLICT DO NOTHING;

INSERT INTO "integracion" ("tipo", "aseguradora_id", "activa", "estado", "config", "secretos_cifrados")
SELECT 'emifast'::"integracion_tipo", a."id", false, 'desactivada'::"integracion_estado",
       '{"url_base": null, "hora_retorno": "23:59"}'::jsonb, '\x'::bytea
FROM "aseguradora" a
ON CONFLICT DO NOTHING;

-- RN-INT-07: el correo del 2FA dice la vigencia que fija el token de seguridad (3 a 10 minutos).
UPDATE "plantilla_mensaje"
SET "cuerpo" = 'Tu código de verificación es {{codigo}}.

Vence en {{minutos}} minutos. Si no intentaste ingresar, ignora este correo y cambia tu contraseña.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning'
WHERE "clave" = 'codigo_2fa'
  AND "cuerpo" = 'Tu código de verificación es {{codigo}}.

Vence en 5 minutos. Si no intentaste ingresar, ignora este correo y cambia tu contraseña.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning';
