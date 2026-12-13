-- Etapa 1 · Aprender (issue #164, T-18). Una sola migración con las tablas de 03-modelo-de-datos.md
-- §4.2 (catálogo y contenido), §4.4 (matrícula y progreso) y §4.5 (banco de preguntas y evaluación),
-- con los nombres tal como están, para que las historias de la etapa 1 no choquen en el esquema.
--
-- 1. Enums, tablas, índices y claves foráneas (generado con `prisma migrate diff` y ajustado).
-- 2. Índices y restricciones de las reglas que Prisma no expresa: RN-CUR-01, RN-CUR-08, RN-BAN-05,
--    rangos de notas, porcentajes y estrellas, y la FK pendiente aseguradora.curso_base_id (#16).
-- 3. Triggers de coherencia entre empresas (matrícula y banco con la empresa de su curso).
-- 4. Row Level Security con el mismo patrón de la etapa 0 (#52): permisos para novit_app (y, por
--    herencia, para novit_api, #142), políticas por empresa y alcance, y catálogo general legible
--    desde cualquier empresa y escrito solo por el superadmin (decisión #21).

-- CreateEnum
CREATE TYPE "curso_nivel" AS ENUM ('basico', 'intermedio', 'avanzado');

-- CreateEnum
CREATE TYPE "curso_estado" AS ENUM ('borrador', 'publicado', 'archivado');

-- CreateEnum
CREATE TYPE "leccion_tipo" AS ENUM ('video', 'pdf', 'presentacion', 'texto', 'scorm', 'enlace', 'sesion_vivo');

-- CreateEnum
CREATE TYPE "recurso_tipo" AS ENUM ('video', 'pdf', 'imagen', 'scorm', 'otro');

-- CreateEnum
CREATE TYPE "scorm_version" AS ENUM ('1.2', '2004');

-- CreateEnum
CREATE TYPE "scorm_estado" AS ENUM ('procesando', 'listo', 'error');

-- CreateEnum
CREATE TYPE "matricula_origen" AS ENUM ('ruta', 'admin', 'autoinscripcion', 'emifast', 'recertificacion');

-- CreateEnum
CREATE TYPE "matricula_estado" AS ENUM ('no_iniciado', 'en_curso', 'completado', 'aprobado', 'desaprobado', 'vencido', 'cerrado');

-- CreateEnum
CREATE TYPE "progreso_estado" AS ENUM ('pendiente', 'en_curso', 'completada');

-- CreateEnum
CREATE TYPE "resena_estado" AS ENUM ('publicada', 'oculta');

-- CreateEnum
CREATE TYPE "pregunta_tipo" AS ENUM ('unica', 'multiple', 'verdadero_falso');

-- CreateEnum
CREATE TYPE "dificultad" AS ENUM ('facil', 'media', 'dificil');

-- CreateEnum
CREATE TYPE "pregunta_origen" AS ENUM ('manual', 'importacion');

-- CreateEnum
CREATE TYPE "importacion_estado" AS ENUM ('validando', 'lista', 'importada', 'fallida', 'cancelada');

-- CreateEnum
CREATE TYPE "politica_repetidas" AS ENUM ('omitir', 'reemplazar');

-- CreateEnum
CREATE TYPE "fila_estado" AS ENUM ('valida', 'repetida', 'error');

-- CreateEnum
CREATE TYPE "intento_estado" AS ENUM ('en_curso', 'enviado', 'expirado', 'anulado');

-- CreateTable
CREATE TABLE "categoria" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" VARCHAR(60) NOT NULL,
    "orden" SMALLINT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "curso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID,
    "categoria_id" UUID NOT NULL,
    "codigo" VARCHAR(6) NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "descripcion" TEXT NOT NULL,
    "portada_url" TEXT NOT NULL,
    "duracion_min" SMALLINT NOT NULL,
    "nivel" "curso_nivel" NOT NULL,
    "obligatorio" BOOLEAN NOT NULL,
    "alto_riesgo" BOOLEAN NOT NULL,
    "estado" "curso_estado" NOT NULL,
    "version" SMALLINT NOT NULL DEFAULT 1,
    "publicado_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "curso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modulo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "curso_id" UUID NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "orden" SMALLINT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "modulo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leccion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "modulo_id" UUID NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "tipo" "leccion_tipo" NOT NULL,
    "duracion_min" SMALLINT NOT NULL,
    "orden" SMALLINT NOT NULL,
    "recurso_id" UUID,
    "contenido_texto" TEXT,
    "url" TEXT,
    "permite_offline" BOOLEAN NOT NULL,
    "hash_contenido" CHAR(64) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leccion_material" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "leccion_id" UUID NOT NULL,
    "recurso_id" UUID NOT NULL,
    "orden" SMALLINT NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leccion_material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID,
    "tipo" "recurso_tipo" NOT NULL,
    "s3_key" TEXT NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "mime" VARCHAR(100) NOT NULL,
    "bytes" BIGINT NOT NULL,
    "duracion_seg" INTEGER,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subtitulo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recurso_id" UUID NOT NULL,
    "idioma" "idioma" NOT NULL,
    "vtt_key" TEXT NOT NULL,
    "transcripcion" TEXT,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subtitulo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paquete_scorm" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recurso_id" UUID NOT NULL,
    "version_scorm" "scorm_version" NOT NULL,
    "punto_entrada" TEXT NOT NULL,
    "estado" "scorm_estado" NOT NULL,
    "error" TEXT,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paquete_scorm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matricula" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "curso_id" UUID NOT NULL,
    "origen" "matricula_origen" NOT NULL,
    "estado" "matricula_estado" NOT NULL,
    "avance_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "fecha_limite" DATE,
    "nota_minima" DECIMAL(4,1) NOT NULL,
    "version_curso" SMALLINT NOT NULL,
    "iniciado_en" TIMESTAMPTZ(6),
    "completado_en" TIMESTAMPTZ(6),
    "nota_final" DECIMAL(4,1),
    "intentos_usados" SMALLINT NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "matricula_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "progreso_leccion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "matricula_id" UUID NOT NULL,
    "leccion_id" UUID NOT NULL,
    "estado" "progreso_estado" NOT NULL,
    "posicion_seg" INTEGER NOT NULL DEFAULT 0,
    "pct_visto" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "completada_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "progreso_leccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scorm_ejecucion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "matricula_id" UUID NOT NULL,
    "leccion_id" UUID NOT NULL,
    "lesson_location" TEXT,
    "suspend_data" TEXT,
    "completion_status" VARCHAR(20),
    "success_status" VARCHAR(20),
    "score_raw" DECIMAL(7,2),
    "total_time" VARCHAR(30),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scorm_ejecucion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nota_personal" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "leccion_id" UUID NOT NULL,
    "segundo" INTEGER,
    "texto" VARCHAR(1000) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nota_personal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resena_curso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "curso_id" UUID NOT NULL,
    "estrellas" SMALLINT NOT NULL,
    "comentario" VARCHAR(600),
    "estado" "resena_estado" NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resena_curso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "banco_preguntas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID,
    "curso_id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banco_preguntas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pregunta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "banco_id" UUID NOT NULL,
    "tipo" "pregunta_tipo" NOT NULL,
    "dificultad" "dificultad" NOT NULL,
    "enunciado" VARCHAR(500) NOT NULL,
    "retroalimentacion" VARCHAR(500),
    "origen" "pregunta_origen" NOT NULL,
    "importacion_id" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "pregunta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alternativa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "pregunta_id" UUID NOT NULL,
    "letra" CHAR(1) NOT NULL,
    "texto" VARCHAR(250) NOT NULL,
    "es_correcta" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alternativa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "importacion_banco" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "banco_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "archivo_key" TEXT NOT NULL,
    "estado" "importacion_estado" NOT NULL,
    "filas_total" INTEGER NOT NULL DEFAULT 0,
    "filas_validas" INTEGER NOT NULL DEFAULT 0,
    "filas_error" INTEGER NOT NULL DEFAULT 0,
    "filas_repetidas" INTEGER NOT NULL DEFAULT 0,
    "politica_repetidas" "politica_repetidas" NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "importacion_banco_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "importacion_fila" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "importacion_id" UUID NOT NULL,
    "nro_fila" INTEGER NOT NULL,
    "datos" JSONB NOT NULL,
    "estado" "fila_estado" NOT NULL,
    "errores" JSONB,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "importacion_fila_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "curso_id" UUID NOT NULL,
    "banco_id" UUID NOT NULL,
    "cantidad_sorteo" SMALLINT NOT NULL,
    "nota_minima" DECIMAL(4,1) NOT NULL DEFAULT 14.0,
    "intentos_max" SMALLINT NOT NULL DEFAULT 3,
    "espera_horas" SMALLINT NOT NULL DEFAULT 24,
    "tiempo_limite_min" SMALLINT,
    "mostrar_respuestas" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intento" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "evaluacion_id" UUID NOT NULL,
    "matricula_id" UUID NOT NULL,
    "nro" SMALLINT NOT NULL,
    "preguntas_sorteadas" JSONB NOT NULL,
    "estado" "intento_estado" NOT NULL,
    "iniciado_en" TIMESTAMPTZ(6) NOT NULL,
    "enviado_en" TIMESTAMPTZ(6),
    "nota" DECIMAL(4,1),
    "aprobado" BOOLEAN,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "respuesta_intento" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "intento_id" UUID NOT NULL,
    "pregunta_id" UUID NOT NULL,
    "alternativas_marcadas" UUID[],
    "correcta" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "respuesta_intento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categoria_nombre_key" ON "categoria"("nombre");

-- CreateIndex
CREATE INDEX "curso_categoria_id_idx" ON "curso"("categoria_id");

-- CreateIndex
CREATE INDEX "curso_estado_idx" ON "curso"("estado");

-- CreateIndex
-- RN-CUR-08 (decisión #15): código único en el catálogo general; en cada empresa, el índice siguiente.
CREATE UNIQUE INDEX "curso_codigo_key" ON "curso"("codigo") WHERE (empresa_id IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "curso_empresa_id_codigo_key" ON "curso"("empresa_id", "codigo");

-- CreateIndex
-- RN-CUR-01: el catálogo general (empresa_id nulo) tampoco repite títulos.
CREATE UNIQUE INDEX "curso_empresa_id_titulo_key" ON "curso"("empresa_id", "titulo") NULLS NOT DISTINCT;

-- CreateIndex
CREATE UNIQUE INDEX "modulo_curso_id_orden_key" ON "modulo"("curso_id", "orden");

-- CreateIndex
CREATE INDEX "leccion_modulo_id_orden_idx" ON "leccion"("modulo_id", "orden");

-- CreateIndex
CREATE INDEX "leccion_recurso_id_idx" ON "leccion"("recurso_id");

-- CreateIndex
CREATE INDEX "leccion_material_recurso_id_idx" ON "leccion_material"("recurso_id");

-- CreateIndex
CREATE UNIQUE INDEX "leccion_material_leccion_id_orden_key" ON "leccion_material"("leccion_id", "orden");

-- CreateIndex
CREATE UNIQUE INDEX "recurso_s3_key_key" ON "recurso"("s3_key");

-- CreateIndex
CREATE INDEX "recurso_empresa_id_idx" ON "recurso"("empresa_id");

-- CreateIndex
CREATE INDEX "subtitulo_recurso_id_idx" ON "subtitulo"("recurso_id");

-- CreateIndex
CREATE INDEX "paquete_scorm_recurso_id_idx" ON "paquete_scorm"("recurso_id");

-- CreateIndex
CREATE INDEX "matricula_usuario_id_curso_id_idx" ON "matricula"("usuario_id", "curso_id");

-- CreateIndex
CREATE INDEX "matricula_empresa_id_idx" ON "matricula"("empresa_id");

-- CreateIndex
CREATE INDEX "matricula_curso_id_idx" ON "matricula"("curso_id");

-- CreateIndex
CREATE INDEX "matricula_estado_idx" ON "matricula"("estado");

-- CreateIndex
-- RN-PRO-01 (decisiones #25 y #10): una sola matrícula abierta por trabajador y curso. aprobado,
-- vencido y cerrado quedan fuera, para que convivan la aprobada y la de recertificación.
CREATE UNIQUE INDEX "matricula_usuario_id_curso_id_abierta_key" ON "matricula"("usuario_id", "curso_id") WHERE (estado IN ('no_iniciado', 'en_curso', 'completado', 'desaprobado'));

-- CreateIndex
CREATE INDEX "progreso_leccion_leccion_id_idx" ON "progreso_leccion"("leccion_id");

-- CreateIndex
CREATE UNIQUE INDEX "progreso_leccion_matricula_id_leccion_id_key" ON "progreso_leccion"("matricula_id", "leccion_id");

-- CreateIndex
CREATE INDEX "scorm_ejecucion_leccion_id_idx" ON "scorm_ejecucion"("leccion_id");

-- CreateIndex
CREATE UNIQUE INDEX "scorm_ejecucion_matricula_id_leccion_id_key" ON "scorm_ejecucion"("matricula_id", "leccion_id");

-- CreateIndex
CREATE INDEX "nota_personal_usuario_id_leccion_id_idx" ON "nota_personal"("usuario_id", "leccion_id");

-- CreateIndex
CREATE INDEX "nota_personal_leccion_id_idx" ON "nota_personal"("leccion_id");

-- CreateIndex
CREATE INDEX "resena_curso_curso_id_idx" ON "resena_curso"("curso_id");

-- CreateIndex
CREATE UNIQUE INDEX "resena_curso_usuario_id_curso_id_key" ON "resena_curso"("usuario_id", "curso_id");

-- CreateIndex
CREATE UNIQUE INDEX "banco_preguntas_curso_id_key" ON "banco_preguntas"("curso_id");

-- CreateIndex
CREATE INDEX "banco_preguntas_empresa_id_idx" ON "banco_preguntas"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "banco_preguntas_id_curso_id_key" ON "banco_preguntas"("id", "curso_id");

-- CreateIndex
CREATE INDEX "pregunta_banco_id_idx" ON "pregunta"("banco_id");

-- CreateIndex
CREATE INDEX "pregunta_importacion_id_idx" ON "pregunta"("importacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "alternativa_pregunta_id_letra_key" ON "alternativa"("pregunta_id", "letra");

-- CreateIndex
CREATE INDEX "importacion_banco_banco_id_idx" ON "importacion_banco"("banco_id");

-- CreateIndex
CREATE INDEX "importacion_banco_usuario_id_idx" ON "importacion_banco"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "importacion_fila_importacion_id_nro_fila_key" ON "importacion_fila"("importacion_id", "nro_fila");

-- CreateIndex
CREATE UNIQUE INDEX "evaluacion_curso_id_key" ON "evaluacion"("curso_id");

-- CreateIndex
CREATE INDEX "evaluacion_banco_id_idx" ON "evaluacion"("banco_id");

-- CreateIndex
CREATE INDEX "intento_matricula_id_nro_idx" ON "intento"("matricula_id", "nro");

-- CreateIndex
CREATE INDEX "intento_evaluacion_id_idx" ON "intento"("evaluacion_id");

-- CreateIndex
CREATE INDEX "respuesta_intento_pregunta_id_idx" ON "respuesta_intento"("pregunta_id");

-- CreateIndex
CREATE UNIQUE INDEX "respuesta_intento_intento_id_pregunta_id_key" ON "respuesta_intento"("intento_id", "pregunta_id");

-- CreateIndex
CREATE INDEX "aseguradora_curso_base_id_idx" ON "aseguradora"("curso_base_id");

-- AddForeignKey
ALTER TABLE "aseguradora" ADD CONSTRAINT "aseguradora_curso_base_id_fkey" FOREIGN KEY ("curso_base_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curso" ADD CONSTRAINT "curso_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curso" ADD CONSTRAINT "curso_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categoria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modulo" ADD CONSTRAINT "modulo_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leccion" ADD CONSTRAINT "leccion_modulo_id_fkey" FOREIGN KEY ("modulo_id") REFERENCES "modulo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leccion" ADD CONSTRAINT "leccion_recurso_id_fkey" FOREIGN KEY ("recurso_id") REFERENCES "recurso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leccion_material" ADD CONSTRAINT "leccion_material_leccion_id_fkey" FOREIGN KEY ("leccion_id") REFERENCES "leccion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leccion_material" ADD CONSTRAINT "leccion_material_recurso_id_fkey" FOREIGN KEY ("recurso_id") REFERENCES "recurso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurso" ADD CONSTRAINT "recurso_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subtitulo" ADD CONSTRAINT "subtitulo_recurso_id_fkey" FOREIGN KEY ("recurso_id") REFERENCES "recurso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paquete_scorm" ADD CONSTRAINT "paquete_scorm_recurso_id_fkey" FOREIGN KEY ("recurso_id") REFERENCES "recurso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matricula" ADD CONSTRAINT "matricula_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matricula" ADD CONSTRAINT "matricula_usuario_id_empresa_id_fkey" FOREIGN KEY ("usuario_id", "empresa_id") REFERENCES "usuario"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "matricula" ADD CONSTRAINT "matricula_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "progreso_leccion" ADD CONSTRAINT "progreso_leccion_matricula_id_fkey" FOREIGN KEY ("matricula_id") REFERENCES "matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "progreso_leccion" ADD CONSTRAINT "progreso_leccion_leccion_id_fkey" FOREIGN KEY ("leccion_id") REFERENCES "leccion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scorm_ejecucion" ADD CONSTRAINT "scorm_ejecucion_matricula_id_fkey" FOREIGN KEY ("matricula_id") REFERENCES "matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scorm_ejecucion" ADD CONSTRAINT "scorm_ejecucion_leccion_id_fkey" FOREIGN KEY ("leccion_id") REFERENCES "leccion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nota_personal" ADD CONSTRAINT "nota_personal_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nota_personal" ADD CONSTRAINT "nota_personal_leccion_id_fkey" FOREIGN KEY ("leccion_id") REFERENCES "leccion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resena_curso" ADD CONSTRAINT "resena_curso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resena_curso" ADD CONSTRAINT "resena_curso_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banco_preguntas" ADD CONSTRAINT "banco_preguntas_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banco_preguntas" ADD CONSTRAINT "banco_preguntas_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pregunta" ADD CONSTRAINT "pregunta_banco_id_fkey" FOREIGN KEY ("banco_id") REFERENCES "banco_preguntas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pregunta" ADD CONSTRAINT "pregunta_importacion_id_fkey" FOREIGN KEY ("importacion_id") REFERENCES "importacion_banco"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alternativa" ADD CONSTRAINT "alternativa_pregunta_id_fkey" FOREIGN KEY ("pregunta_id") REFERENCES "pregunta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importacion_banco" ADD CONSTRAINT "importacion_banco_banco_id_fkey" FOREIGN KEY ("banco_id") REFERENCES "banco_preguntas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importacion_banco" ADD CONSTRAINT "importacion_banco_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "importacion_fila" ADD CONSTRAINT "importacion_fila_importacion_id_fkey" FOREIGN KEY ("importacion_id") REFERENCES "importacion_banco"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluacion" ADD CONSTRAINT "evaluacion_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluacion" ADD CONSTRAINT "evaluacion_banco_id_curso_id_fkey" FOREIGN KEY ("banco_id", "curso_id") REFERENCES "banco_preguntas"("id", "curso_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "intento" ADD CONSTRAINT "intento_evaluacion_id_fkey" FOREIGN KEY ("evaluacion_id") REFERENCES "evaluacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intento" ADD CONSTRAINT "intento_matricula_id_fkey" FOREIGN KEY ("matricula_id") REFERENCES "matricula"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "respuesta_intento" ADD CONSTRAINT "respuesta_intento_intento_id_fkey" FOREIGN KEY ("intento_id") REFERENCES "intento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "respuesta_intento" ADD CONSTRAINT "respuesta_intento_pregunta_id_fkey" FOREIGN KEY ("pregunta_id") REFERENCES "pregunta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===========================================================================
-- 2. Reglas que Prisma no expresa
-- ===========================================================================

-- respuesta_intento.alternativas_marcadas es NOT NULL en la especificación (una respuesta en blanco
-- es una lista vacía).
ALTER TABLE "respuesta_intento" ALTER COLUMN "alternativas_marcadas" SET NOT NULL;

-- RN-CUR-08 (decisión #15): código de 2 a 6 caracteres A-Z0-9 en mayúsculas. La unicidad está en
-- curso_codigo_key (catálogo general) y curso_empresa_id_codigo_key (cada empresa); que una empresa
-- no use un código del catálogo general lo valida la API (409).
ALTER TABLE "curso" ADD CONSTRAINT "curso_codigo_formato" CHECK ("codigo" ~ '^[A-Z0-9]{2,6}$');

-- Convenciones (sección 2): notas de 0 a 20 y porcentajes de 0 a 100.
ALTER TABLE "matricula" ADD CONSTRAINT "matricula_avance_pct_rango" CHECK ("avance_pct" BETWEEN 0 AND 100);
ALTER TABLE "matricula" ADD CONSTRAINT "matricula_nota_minima_rango" CHECK ("nota_minima" BETWEEN 0 AND 20);
ALTER TABLE "matricula" ADD CONSTRAINT "matricula_nota_final_rango" CHECK ("nota_final" BETWEEN 0 AND 20);
ALTER TABLE "matricula" ADD CONSTRAINT "matricula_intentos_usados_rango" CHECK ("intentos_usados" >= 0);
ALTER TABLE "progreso_leccion" ADD CONSTRAINT "progreso_leccion_pct_visto_rango" CHECK ("pct_visto" BETWEEN 0 AND 100);
ALTER TABLE "evaluacion" ADD CONSTRAINT "evaluacion_nota_minima_rango" CHECK ("nota_minima" BETWEEN 0 AND 20);
ALTER TABLE "intento" ADD CONSTRAINT "intento_nota_rango" CHECK ("nota" BETWEEN 0 AND 20);

-- RN-PRO-09: de 1 a 5 estrellas.
ALTER TABLE "resena_curso" ADD CONSTRAINT "resena_curso_estrellas_rango" CHECK ("estrellas" BETWEEN 1 AND 5);

-- Alternativas A · B · C · D (03-modelo-de-datos.md §4.5).
ALTER TABLE "alternativa" ADD CONSTRAINT "alternativa_letra_valida" CHECK ("letra" IN ('A', 'B', 'C', 'D'));

-- RN-BAN-05: enunciado único en el banco sin distinguir mayúsculas, tildes ni espacios dobles. La
-- función es IMMUTABLE (sin_tildes fija el diccionario, etapa 0) y sirve en el índice; la API usa la
-- misma para responder 409 «Esta pregunta ya existe en el banco.» antes de insertar. Las preguntas con
-- borrado lógico quedan fuera: una pregunta eliminada se puede volver a crear.
CREATE FUNCTION "public"."normalizar_enunciado"(texto text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT lower("public"."sin_tildes"(regexp_replace(btrim(texto), '\s+', ' ', 'g'))) $$;

CREATE UNIQUE INDEX "pregunta_banco_id_enunciado_key" ON "pregunta"("banco_id", "public"."normalizar_enunciado"("enunciado"))
    WHERE "eliminado_en" IS NULL;

-- ===========================================================================
-- 3. Coherencia entre empresas
-- ===========================================================================
-- Los triggers corren con los permisos de quien escribe: con novit_app, si la RLS oculta el curso
-- (de otra empresa), no lo encuentran y rechazan la fila (falla cerrado).

-- La matrícula es de un curso del catálogo general o de la misma empresa. Que la empresa sea la del
-- usuario lo garantiza la FK compuesta matricula_usuario_id_empresa_id_fkey.
CREATE FUNCTION "public"."matricula_curso_de_la_empresa"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = NEW."curso_id"
          AND (c."empresa_id" IS NULL OR c."empresa_id" = NEW."empresa_id")
    ) THEN
        RAISE EXCEPTION 'El curso de la matrícula no es del catálogo general ni de la empresa del trabajador'
            USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER "matricula_curso_de_la_empresa"
    BEFORE INSERT OR UPDATE OF "curso_id", "empresa_id" ON "matricula"
    FOR EACH ROW EXECUTE FUNCTION "public"."matricula_curso_de_la_empresa"();

-- RN-BAN-01 (decisión #21): el banco es de la empresa de su curso; nulo en un curso del catálogo
-- general. Ninguna empresa crea un banco para un curso general.
CREATE FUNCTION "public"."banco_preguntas_empresa_del_curso"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = NEW."curso_id" AND c."empresa_id" IS NOT DISTINCT FROM NEW."empresa_id"
    ) THEN
        RAISE EXCEPTION 'El banco de preguntas debe ser de la misma empresa que su curso (RN-BAN-01)'
            USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER "banco_preguntas_empresa_del_curso"
    BEFORE INSERT OR UPDATE OF "curso_id", "empresa_id" ON "banco_preguntas"
    FOR EACH ROW EXECUTE FUNCTION "public"."banco_preguntas_empresa_del_curso"();

-- Un curso no cambia de empresa: su banco, sus matrículas y sus certificados dependen de ella.
CREATE FUNCTION "public"."curso_empresa_fija"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'Un curso no cambia de empresa' USING ERRCODE = '23514';
END
$$;

CREATE TRIGGER "curso_empresa_fija"
    BEFORE UPDATE OF "empresa_id" ON "curso"
    FOR EACH ROW
    WHEN (OLD."empresa_id" IS DISTINCT FROM NEW."empresa_id")
    EXECUTE FUNCTION "public"."curso_empresa_fija"();

-- Decisión #16: el curso base de la aseguradora es un curso del catálogo general.
CREATE FUNCTION "public"."aseguradora_curso_base_general"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."curso_base_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."curso" c WHERE c."id" = NEW."curso_base_id" AND c."empresa_id" IS NULL
    ) THEN
        RAISE EXCEPTION 'El curso base de la aseguradora debe ser del catálogo general (decisión #16)'
            USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER "aseguradora_curso_base_general"
    BEFORE INSERT OR UPDATE OF "curso_base_id" ON "aseguradora"
    FOR EACH ROW EXECUTE FUNCTION "public"."aseguradora_curso_base_general"();

-- ===========================================================================
-- 4. Row Level Security (#52)
-- ===========================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON
    "categoria", "curso", "modulo", "leccion", "leccion_material", "recurso", "subtitulo",
    "paquete_scorm", "matricula", "progreso_leccion", "scorm_ejecucion", "nota_personal",
    "resena_curso", "banco_preguntas", "pregunta", "alternativa", "importacion_banco",
    "importacion_fila", "evaluacion", "intento", "respuesta_intento"
TO novit_app;

-- Filas del catálogo general (empresa_id nulo): las lee cualquier contexto válido; las de una empresa,
-- su alcance. Sin contexto, nada (falla cerrado).
CREATE FUNCTION "public"."rls_catalogo_legible"(p_empresa_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT "public"."rls_nivel"() IS NOT NULL
       AND (p_empresa_id IS NULL OR "public"."rls_empresa_en_alcance"(p_empresa_id))
    $$;

-- Escritura: el catálogo general solo con el nivel «todo» (superadmin y procesos del sistema,
-- decisión #21); lo de una empresa, su alcance. Qué rol de la empresa puede escribir lo decide la API.
CREATE FUNCTION "public"."rls_catalogo_escribible"(p_empresa_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN p_empresa_id IS NULL THEN "public"."rls_nivel"() = 'todo'
                ELSE "public"."rls_empresa_en_alcance"(p_empresa_id) END
    $$;

-- Tablas hijas sin empresa_id: heredan el alcance de su padre. «Visible» pasa por la RLS del padre;
-- «editable» exige además poder escribir en la empresa (o en el catálogo general) del curso o banco.
CREATE FUNCTION "public"."rls_curso_visible"(p_curso_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."curso" c WHERE c."id" = p_curso_id) $$;

CREATE FUNCTION "public"."rls_curso_editable"(p_curso_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (SELECT 1 FROM "public"."curso" c
                   WHERE c."id" = p_curso_id AND "public"."rls_catalogo_escribible"(c."empresa_id"))
    $$;

CREATE FUNCTION "public"."rls_modulo_editable"(p_modulo_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (SELECT 1 FROM "public"."modulo" m JOIN "public"."curso" c ON c."id" = m."curso_id"
                   WHERE m."id" = p_modulo_id AND "public"."rls_catalogo_escribible"(c."empresa_id"))
    $$;

CREATE FUNCTION "public"."rls_leccion_visible"(p_leccion_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."leccion" l WHERE l."id" = p_leccion_id) $$;

CREATE FUNCTION "public"."rls_leccion_editable"(p_leccion_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (SELECT 1 FROM "public"."leccion" l
                   JOIN "public"."modulo" m ON m."id" = l."modulo_id"
                   JOIN "public"."curso" c ON c."id" = m."curso_id"
                   WHERE l."id" = p_leccion_id AND "public"."rls_catalogo_escribible"(c."empresa_id"))
    $$;

CREATE FUNCTION "public"."rls_recurso_visible"(p_recurso_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."recurso" r WHERE r."id" = p_recurso_id) $$;

CREATE FUNCTION "public"."rls_recurso_editable"(p_recurso_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (SELECT 1 FROM "public"."recurso" r
                   WHERE r."id" = p_recurso_id AND "public"."rls_catalogo_escribible"(r."empresa_id"))
    $$;

CREATE FUNCTION "public"."rls_banco_visible"(p_banco_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."banco_preguntas" b WHERE b."id" = p_banco_id) $$;

CREATE FUNCTION "public"."rls_banco_editable"(p_banco_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (SELECT 1 FROM "public"."banco_preguntas" b
                   WHERE b."id" = p_banco_id AND "public"."rls_catalogo_escribible"(b."empresa_id"))
    $$;

CREATE FUNCTION "public"."rls_pregunta_visible"(p_pregunta_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."pregunta" p WHERE p."id" = p_pregunta_id) $$;

CREATE FUNCTION "public"."rls_pregunta_editable"(p_pregunta_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (SELECT 1 FROM "public"."pregunta" p
                   JOIN "public"."banco_preguntas" b ON b."id" = p."banco_id"
                   WHERE p."id" = p_pregunta_id AND "public"."rls_catalogo_escribible"(b."empresa_id"))
    $$;

CREATE FUNCTION "public"."rls_importacion_visible"(p_importacion_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."importacion_banco" i WHERE i."id" = p_importacion_id) $$;

CREATE FUNCTION "public"."rls_matricula_visible"(p_matricula_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."matricula" m WHERE m."id" = p_matricula_id) $$;

CREATE FUNCTION "public"."rls_intento_visible"(p_intento_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."intento" i WHERE i."id" = p_intento_id) $$;

ALTER TABLE "categoria" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "curso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "modulo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leccion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leccion_material" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recurso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subtitulo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "paquete_scorm" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "matricula" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "progreso_leccion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "scorm_ejecucion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nota_personal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resena_curso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "banco_preguntas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pregunta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "alternativa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "importacion_banco" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "importacion_fila" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "evaluacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "intento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "respuesta_intento" ENABLE ROW LEVEL SECURITY;

-- Categorías: catálogo de NOVIT. Se leen con cualquier contexto; solo «todo» las modifica.
CREATE POLICY "categoria_lectura" ON "categoria" FOR SELECT TO novit_app
    USING ("public"."rls_nivel"() IS NOT NULL);
CREATE POLICY "categoria_escritura" ON "categoria" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo')
    WITH CHECK ("public"."rls_nivel"() = 'todo');

-- Cursos, recursos y bancos: catálogo general legible por todos, escrito solo por «todo»; los
-- propios de una empresa, solo en su alcance (decisión #21, CP-SEG-09).
CREATE POLICY "curso_lectura" ON "curso" FOR SELECT TO novit_app
    USING ("public"."rls_catalogo_legible"("empresa_id"));
CREATE POLICY "curso_escritura" ON "curso" FOR ALL TO novit_app
    USING ("public"."rls_catalogo_escribible"("empresa_id"))
    WITH CHECK ("public"."rls_catalogo_escribible"("empresa_id"));

CREATE POLICY "recurso_lectura" ON "recurso" FOR SELECT TO novit_app
    USING ("public"."rls_catalogo_legible"("empresa_id"));
CREATE POLICY "recurso_escritura" ON "recurso" FOR ALL TO novit_app
    USING ("public"."rls_catalogo_escribible"("empresa_id"))
    WITH CHECK ("public"."rls_catalogo_escribible"("empresa_id"));

CREATE POLICY "banco_preguntas_lectura" ON "banco_preguntas" FOR SELECT TO novit_app
    USING ("public"."rls_catalogo_legible"("empresa_id"));
CREATE POLICY "banco_preguntas_escritura" ON "banco_preguntas" FOR ALL TO novit_app
    USING ("public"."rls_catalogo_escribible"("empresa_id"))
    WITH CHECK ("public"."rls_catalogo_escribible"("empresa_id"));

-- Contenido del curso: hereda del curso (módulo), del módulo (lección) y de la lección (material).
-- Lo que se enlaza (recurso) también debe estar a la vista de quien escribe.
CREATE POLICY "modulo_lectura" ON "modulo" FOR SELECT TO novit_app
    USING ("public"."rls_curso_visible"("curso_id"));
CREATE POLICY "modulo_escritura" ON "modulo" FOR ALL TO novit_app
    USING ("public"."rls_curso_editable"("curso_id"))
    WITH CHECK ("public"."rls_curso_editable"("curso_id"));

CREATE POLICY "leccion_lectura" ON "leccion" FOR SELECT TO novit_app
    USING (EXISTS (SELECT 1 FROM "public"."modulo" m WHERE m."id" = "modulo_id"));
CREATE POLICY "leccion_escritura" ON "leccion" FOR ALL TO novit_app
    USING ("public"."rls_modulo_editable"("modulo_id"))
    WITH CHECK ("public"."rls_modulo_editable"("modulo_id")
                AND ("recurso_id" IS NULL OR "public"."rls_recurso_visible"("recurso_id")));

CREATE POLICY "leccion_material_lectura" ON "leccion_material" FOR SELECT TO novit_app
    USING ("public"."rls_leccion_visible"("leccion_id"));
CREATE POLICY "leccion_material_escritura" ON "leccion_material" FOR ALL TO novit_app
    USING ("public"."rls_leccion_editable"("leccion_id"))
    WITH CHECK ("public"."rls_leccion_editable"("leccion_id")
                AND "public"."rls_recurso_visible"("recurso_id"));

CREATE POLICY "subtitulo_lectura" ON "subtitulo" FOR SELECT TO novit_app
    USING ("public"."rls_recurso_visible"("recurso_id"));
CREATE POLICY "subtitulo_escritura" ON "subtitulo" FOR ALL TO novit_app
    USING ("public"."rls_recurso_editable"("recurso_id"))
    WITH CHECK ("public"."rls_recurso_editable"("recurso_id"));

CREATE POLICY "paquete_scorm_lectura" ON "paquete_scorm" FOR SELECT TO novit_app
    USING ("public"."rls_recurso_visible"("recurso_id"));
CREATE POLICY "paquete_scorm_escritura" ON "paquete_scorm" FOR ALL TO novit_app
    USING ("public"."rls_recurso_editable"("recurso_id"))
    WITH CHECK ("public"."rls_recurso_editable"("recurso_id"));

-- Banco y evaluación: heredan del banco o del curso. El banco y la evaluación de un curso general son
-- de NOVIT: una empresa los ve, pero no los modifica (RN-BAN-01, decisión #21; la API responde 403).
CREATE POLICY "pregunta_lectura" ON "pregunta" FOR SELECT TO novit_app
    USING ("public"."rls_banco_visible"("banco_id"));
CREATE POLICY "pregunta_escritura" ON "pregunta" FOR ALL TO novit_app
    USING ("public"."rls_banco_editable"("banco_id"))
    WITH CHECK ("public"."rls_banco_editable"("banco_id")
                AND ("importacion_id" IS NULL OR "public"."rls_importacion_visible"("importacion_id")));

CREATE POLICY "alternativa_lectura" ON "alternativa" FOR SELECT TO novit_app
    USING ("public"."rls_pregunta_visible"("pregunta_id"));
CREATE POLICY "alternativa_escritura" ON "alternativa" FOR ALL TO novit_app
    USING ("public"."rls_pregunta_editable"("pregunta_id"))
    WITH CHECK ("public"."rls_pregunta_editable"("pregunta_id"));

CREATE POLICY "importacion_banco_alcance" ON "importacion_banco" FOR ALL TO novit_app
    USING ("public"."rls_banco_editable"("banco_id"))
    WITH CHECK ("public"."rls_banco_editable"("banco_id")
                AND "public"."rls_usuario_visible"("usuario_id"));

CREATE POLICY "importacion_fila_alcance" ON "importacion_fila" FOR ALL TO novit_app
    USING ("public"."rls_importacion_visible"("importacion_id"))
    WITH CHECK ("public"."rls_importacion_visible"("importacion_id"));

CREATE POLICY "evaluacion_lectura" ON "evaluacion" FOR SELECT TO novit_app
    USING ("public"."rls_curso_visible"("curso_id"));
CREATE POLICY "evaluacion_escritura" ON "evaluacion" FOR ALL TO novit_app
    USING ("public"."rls_curso_editable"("curso_id"))
    WITH CHECK ("public"."rls_curso_editable"("curso_id"));

-- Matrícula: por su empresa_id (la del trabajador). El curso debe estar a la vista de la empresa
-- (también lo exige el trigger matricula_curso_de_la_empresa).
CREATE POLICY "matricula_alcance" ON "matricula" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id")
                AND "public"."rls_curso_visible"("curso_id"));

-- Progreso, ejecución SCORM e intentos: heredan de la matrícula; respuestas, del intento.
CREATE POLICY "progreso_leccion_alcance" ON "progreso_leccion" FOR ALL TO novit_app
    USING ("public"."rls_matricula_visible"("matricula_id"))
    WITH CHECK ("public"."rls_matricula_visible"("matricula_id")
                AND "public"."rls_leccion_visible"("leccion_id"));

CREATE POLICY "scorm_ejecucion_alcance" ON "scorm_ejecucion" FOR ALL TO novit_app
    USING ("public"."rls_matricula_visible"("matricula_id"))
    WITH CHECK ("public"."rls_matricula_visible"("matricula_id")
                AND "public"."rls_leccion_visible"("leccion_id"));

CREATE POLICY "intento_alcance" ON "intento" FOR ALL TO novit_app
    USING ("public"."rls_matricula_visible"("matricula_id"))
    WITH CHECK ("public"."rls_matricula_visible"("matricula_id")
                AND EXISTS (SELECT 1 FROM "public"."evaluacion" e WHERE e."id" = "evaluacion_id"));

CREATE POLICY "respuesta_intento_alcance" ON "respuesta_intento" FOR ALL TO novit_app
    USING ("public"."rls_intento_visible"("intento_id"))
    WITH CHECK ("public"."rls_intento_visible"("intento_id")
                AND "public"."rls_pregunta_visible"("pregunta_id"));

-- Notas personales: apuntes privados. Solo su autor (y el contexto del sistema) las ve y escribe.
CREATE POLICY "nota_personal_propia" ON "nota_personal" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo'
           OR ("public"."rls_nivel"() IS NOT NULL AND "usuario_id" = "public"."rls_usuario_id"()))
    WITH CHECK (("public"."rls_nivel"() = 'todo'
                 OR ("public"."rls_nivel"() IS NOT NULL AND "usuario_id" = "public"."rls_usuario_id"()))
                AND "public"."rls_leccion_visible"("leccion_id"));

-- Reseñas: por la empresa de su autor (una empresa no ve el nombre ni el cargo de trabajadores de
-- otra). El promedio entre empresas de un curso general lo calcula el contexto del sistema.
CREATE POLICY "resena_curso_alcance" ON "resena_curso" FOR ALL TO novit_app
    USING ("public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK ("public"."rls_usuario_visible"("usuario_id")
                AND "public"."rls_curso_visible"("curso_id"));
