-- T-80 · Ficha del curso (#435; P-178 #433, puntos 2 y 12; RN-CUR-11). Campos opcionales del curso:
-- instructor, «Lo que aprenderás», «Habilidades que ganarás» y video de presentación. Sin dato no se
-- muestran. Cambiarlos no crea versión (decisión #158): son datos generales, como la descripción.
-- El «Historial de versiones» se lee de registro_auditoria (curso.version) y no agrega tablas.

-- AlterTable
ALTER TABLE "curso" ADD COLUMN     "aprendizajes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "habilidades" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "instructor_cargo" VARCHAR(120),
ADD COLUMN     "instructor_nombre" VARCHAR(120),
ADD COLUMN     "video_presentacion_recurso_id" UUID;

-- Las listas sin dato quedan vacías, nunca nulas (como las demás listas del modelo).
ALTER TABLE "curso" ALTER COLUMN "aprendizajes" SET NOT NULL;
ALTER TABLE "curso" ALTER COLUMN "habilidades" SET NOT NULL;

-- RN-CUR-11: hasta 8 puntos en «Lo que aprenderás» y hasta 10 habilidades (la API valida el largo
-- de cada uno: 200 y 40 caracteres).
ALTER TABLE "curso" ADD CONSTRAINT "curso_aprendizajes_check" CHECK (cardinality("aprendizajes") <= 8);
ALTER TABLE "curso" ADD CONSTRAINT "curso_habilidades_check" CHECK (cardinality("habilidades") <= 10);

-- CreateIndex
CREATE INDEX "curso_video_presentacion_recurso_id_idx" ON "curso"("video_presentacion_recurso_id");

-- AddForeignKey
ALTER TABLE "curso" ADD CONSTRAINT "curso_video_presentacion_recurso_id_fkey" FOREIGN KEY ("video_presentacion_recurso_id") REFERENCES "recurso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
