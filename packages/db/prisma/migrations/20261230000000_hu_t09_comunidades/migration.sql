-- HU-T09 · Comunidades (#87). Decisión #113: el trabajador nombrado moderador revisa los reportes de
-- las comunidades que modera (comunidad.moderar con alcance «comunidades que modera», 05 §4). La API
-- lo limita a las comunidades donde miembro_comunidad.rol = moderador y la RLS de reporte_contenido
-- (rls_modera_comunidad, T-33 #262) ya lo exige en la base.
INSERT INTO "rol_permiso" ("rol_id", "permiso_id")
SELECT r."id", p."id"
FROM "rol" r
JOIN "permiso" p ON p."clave" = 'comunidad.moderar'
WHERE r."clave" = 'trabajador' AND r."empresa_id" IS NULL
ON CONFLICT DO NOTHING;
