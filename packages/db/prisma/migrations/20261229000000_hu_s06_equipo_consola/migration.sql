-- HU-S06 (#325, P-157 #321): «Equipo» de la consola. Clave de permiso nueva de la matriz de
-- 05-enums-y-catalogos.md, sección 4: solo el superadmin crea, desactiva y reinvita a los
-- admin_aseguradora y a los demás superadmin (GET · POST /consola/usuarios,
-- POST /consola/usuarios/{id}/desactivar y /reenviar-invitacion). Sin tablas nuevas.
INSERT INTO "permiso" ("clave", "modulo", "descripcion") VALUES
    ('equipo.gestionar', 'usuario', 'Crear, desactivar y reinvitar a los admin de aseguradora y superadmin desde «Equipo» de la consola.')
ON CONFLICT ("clave") DO NOTHING;

INSERT INTO "rol_permiso" ("rol_id", "permiso_id")
SELECT r."id", p."id"
FROM "rol" r
JOIN "permiso" p ON p."clave" = 'equipo.gestionar'
WHERE r."clave" = 'superadmin' AND r."empresa_id" IS NULL
ON CONFLICT DO NOTHING;
