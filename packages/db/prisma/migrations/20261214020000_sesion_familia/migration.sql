-- Familia de la sesión (#143, hallazgos B1 y B3 de la revisión de calidad de la etapa 0).
-- Cada rotación del refresh crea una fila nueva de sesion_acceso; todas las de un mismo inicio de
-- sesión comparten familia_id (el id de la primera). El token de acceso lleva la familia en «sid» y
-- la API lo acepta solo mientras la familia tenga una fila sin revocar: cerrar sesión, revocar todas
-- o reusar un refresh copiado lo invalidan en la siguiente solicitud, sin esperar sus 15 minutos.

ALTER TABLE "sesion_acceso" ADD COLUMN "familia_id" UUID;

-- Las sesiones abiertas antes de esta migración son su propia familia (su sid ya es su id).
UPDATE "sesion_acceso" SET "familia_id" = "id" WHERE "familia_id" IS NULL;

ALTER TABLE "sesion_acceso" ALTER COLUMN "familia_id" SET NOT NULL;

-- Una fila creada sin familia es una familia nueva (la API siempre la indica).
ALTER TABLE "sesion_acceso" ALTER COLUMN "familia_id" SET DEFAULT gen_random_uuid();

CREATE INDEX "sesion_acceso_familia_id_idx" ON "sesion_acceso"("familia_id");
