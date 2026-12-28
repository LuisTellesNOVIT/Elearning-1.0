-- T-172 (#625): privacidad de los cursos de salud (RN-SEG-15) y empresas cliente de una IAFAS
-- (RN-ORG-10). Solo agrega columnas y comprobaciones: las filas de antes no cambian.

-- Curso sensible: el gestor del plan y el asesor ven solo cantidades. Es de una marca, nunca de todas.
ALTER TABLE "curso" ADD COLUMN "sensible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "curso" ADD CONSTRAINT "curso_sensible_de_una_marca"
    CHECK (NOT "sensible" OR "aseguradora_id" IS NOT NULL);

-- Plan de salud que contrató una empresa cliente. La FK compuesta impide cruzar marcas.
ALTER TABLE "empresa" ADD COLUMN "plan_id" UUID;
CREATE UNIQUE INDEX "empresa_id_aseguradora_id_key" ON "empresa"("id", "aseguradora_id");
CREATE INDEX "empresa_plan_id_aseguradora_id_idx" ON "empresa"("plan_id", "aseguradora_id");
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_plan_id_aseguradora_id_fkey"
    FOREIGN KEY ("plan_id", "aseguradora_id") REFERENCES "empresa"("id", "aseguradora_id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_plan_solo_cliente"
    CHECK ("plan_id" IS NULL OR ("tipo" = 'cliente' AND "plan_id" <> "id"));

-- Lo contratado es un plan, y un plan con empresas no deja de serlo.
CREATE FUNCTION "public"."empresa_plan_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF (NEW."plan_id" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "public"."empresa" p
                        WHERE p."id" = NEW."plan_id" AND p."tipo" = 'plan_salud'))
       OR (NEW."tipo" <> 'plan_salud'
           AND EXISTS (SELECT 1 FROM "public"."empresa" c WHERE c."plan_id" = NEW."id")) THEN
        RAISE EXCEPTION 'La empresa cliente contrata un plan de salud de su aseguradora (RN-ORG-10)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "empresa_plan_coherente"
    BEFORE INSERT OR UPDATE OF "plan_id", "tipo" ON "empresa"
    FOR EACH ROW EXECUTE FUNCTION "public"."empresa_plan_coherente"();
