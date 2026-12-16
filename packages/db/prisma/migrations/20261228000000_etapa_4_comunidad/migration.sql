-- Etapa 4 · Comunidad y consola (issue #262, T-33). Una sola migración con las tablas de
-- 03-modelo-de-datos.md §4.8 (comunidad, miembro_comunidad, publicacion, comentario, reaccion,
-- voto_encuesta, asistencia_evento, lectura_anuncio, reporte_contenido), §4.9 (insignia,
-- insignia_usuario, registro_puntos), §4.12 (lead, lead_nota) y §4.1 (cambio_correo, P-155 #319), con
-- los nombres tal como están, para que las historias de la etapa 4 no choquen en el esquema (#51).
--
-- 1. Enums, tablas, índices y claves foráneas (generado con `prisma migrate diff` y ajustado):
--    - Respuestas de NOVIT ya incorporadas en 03: comentario.estado con publicacion_estado y los únicos
--      parciales de reporte_contenido (P-132, #253); registro_puntos.semana y sus únicos parciales
--      (P-133, #254); lead.empresa_existente_id y lead.motivo_descarte (P-137, #258).
--    - cambio_correo (P-155, #319): el pedido de cambio de correo de PATCH /me.
--    - FK compuesta para que la sede de una comunidad sea de su empresa.
-- 2. Reglas que Prisma no expresa: largos de RN-COM-01, RN-COM-08 y de las notas del lead, campos por
--    tipo de comunidad y de publicación (RN-COM-04, RN-COM-09), exactamente un contenido por reporte
--    (P-132), puntos y semana de racha (RN-LOG-04, P-133), privacidad del lead (RN-LEA-01).
-- 3. Coherencia entre empresas que no cubre una FK (triggers que fallan cerrados).
-- 4. Row Level Security con el patrón de las etapas 0 a 3 (#52): comunidades por empresa y por
--    membresía (decisiones #112 y #113, P-158 #322), logros solo de la propia persona (RN-LOG-08),
--    leads por aseguradora y el pedido de cambio de correo solo de su dueño (P-155).
-- 5. Funciones SECURITY DEFINER: el ranking de RN-COM-10 (solo el top 10 agregado) y el camino
--    público de POST /public/leads (solo inserta).
-- 6. Catálogos que existen en todo ambiente: las 9 insignias (RN-LOG-06, P-133) y las plantillas de
--    la etapa 4. Proceso retroactivo de puntos (RN-LOG-07), que corre al desplegar.

-- CreateEnum
CREATE TYPE "comunidad_tipo" AS ENUM ('tema', 'sede', 'curso');

-- CreateEnum
CREATE TYPE "comunidad_estado" AS ENUM ('activa', 'archivada');

-- CreateEnum
CREATE TYPE "miembro_rol" AS ENUM ('miembro', 'moderador');

-- CreateEnum
CREATE TYPE "publicacion_tipo" AS ENUM ('pregunta', 'anuncio', 'encuesta', 'evento', 'practica');

-- CreateEnum
CREATE TYPE "publicacion_estado" AS ENUM ('publicada', 'oculta', 'eliminada');

-- CreateEnum
CREATE TYPE "motivo_reporte" AS ENUM ('ofensivo', 'informacion_falsa', 'spam', 'otro');

-- CreateEnum
CREATE TYPE "reporte_estado" AS ENUM ('abierto', 'revisado', 'descartado');

-- CreateEnum
CREATE TYPE "motivo_puntos" AS ENUM ('leccion', 'curso_aprobado', 'racha', 'comunidad');

-- CreateEnum
CREATE TYPE "rango_trabajadores" AS ENUM ('1_10', '11_50', '51_200', '201_500', 'mas_500');

-- CreateEnum
CREATE TYPE "lead_estado" AS ENUM ('nuevo', 'en_seguimiento', 'convertido', 'descartado');

-- CreateTable
CREATE TABLE "comunidad" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "descripcion" VARCHAR(300),
    "tipo" "comunidad_tipo" NOT NULL,
    "sede_id" UUID,
    "curso_id" UUID,
    "abierta" BOOLEAN NOT NULL,
    "estado" "comunidad_estado" NOT NULL DEFAULT 'activa',
    "archivada_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comunidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "miembro_comunidad" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "comunidad_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "rol" "miembro_rol" NOT NULL DEFAULT 'miembro',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "miembro_comunidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publicacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "comunidad_id" UUID NOT NULL,
    "autor_id" UUID NOT NULL,
    "tipo" "publicacion_tipo" NOT NULL,
    "texto" VARCHAR(2000) NOT NULL,
    "imagen_key" TEXT,
    "curso_id" UUID,
    "opciones_encuesta" JSONB,
    "cierra_en" TIMESTAMPTZ(6),
    "evento_fecha" TIMESTAMPTZ(6),
    "evento_lugar" VARCHAR(120),
    "evento_cupos" INTEGER,
    "requiere_confirmacion" BOOLEAN NOT NULL DEFAULT false,
    "resuelta" BOOLEAN NOT NULL DEFAULT false,
    "mejor_respuesta_id" UUID,
    "estado" "publicacion_estado" NOT NULL DEFAULT 'publicada',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "publicacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comentario" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publicacion_id" UUID NOT NULL,
    "autor_id" UUID NOT NULL,
    "padre_id" UUID,
    "texto" VARCHAR(1000) NOT NULL,
    "estado" "publicacion_estado" NOT NULL DEFAULT 'publicada',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "comentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reaccion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publicacion_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reaccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voto_encuesta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publicacion_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "opcion" SMALLINT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voto_encuesta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asistencia_evento" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publicacion_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asistencia_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lectura_anuncio" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publicacion_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "leido_en" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lectura_anuncio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reporte_contenido" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "publicacion_id" UUID,
    "comentario_id" UUID,
    "usuario_id" UUID NOT NULL,
    "motivo" "motivo_reporte" NOT NULL,
    "estado" "reporte_estado" NOT NULL DEFAULT 'abierto',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reporte_contenido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insignia" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "clave" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "descripcion" VARCHAR(200) NOT NULL,
    "regla" JSONB NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "insignia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insignia_usuario" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "insignia_id" UUID NOT NULL,
    "obtenida_en" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "insignia_usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registro_puntos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "puntos" SMALLINT NOT NULL,
    "motivo" "motivo_puntos" NOT NULL,
    "referencia_id" UUID,
    "semana" DATE,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registro_puntos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "aseguradora_id" UUID NOT NULL,
    "empresa_nombre" VARCHAR(150) NOT NULL,
    "ruc" CHAR(11),
    "contacto_nombre" VARCHAR(100) NOT NULL,
    "cargo" VARCHAR(80),
    "email" VARCHAR(120) NOT NULL,
    "celular" VARCHAR(15) NOT NULL,
    "rango_trabajadores" "rango_trabajadores" NOT NULL,
    "mensaje" VARCHAR(1000),
    "acepta_privacidad" BOOLEAN NOT NULL,
    "estado" "lead_estado" NOT NULL DEFAULT 'nuevo',
    "asesor_id" UUID,
    "empresa_id" UUID,
    "empresa_existente_id" UUID,
    "motivo_descarte" VARCHAR(300),
    "utm" JSONB,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_nota" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lead_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "texto" VARCHAR(1000) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_nota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cambio_correo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "correo_nuevo" VARCHAR(120) NOT NULL,
    "otp_hash" TEXT NOT NULL,
    "otp_expira_en" TIMESTAMPTZ(6) NOT NULL,
    "otp_intentos" SMALLINT NOT NULL DEFAULT 0,
    "confirmado_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cambio_correo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "comunidad_empresa_id_idx" ON "comunidad"("empresa_id");

-- CreateIndex
CREATE INDEX "comunidad_sede_id_idx" ON "comunidad"("sede_id");

-- CreateIndex
CREATE INDEX "comunidad_curso_id_idx" ON "comunidad"("curso_id");

-- CreateIndex
CREATE INDEX "comunidad_estado_idx" ON "comunidad"("estado");

-- CreateIndex
CREATE INDEX "miembro_comunidad_usuario_id_idx" ON "miembro_comunidad"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "miembro_comunidad_comunidad_id_usuario_id_key" ON "miembro_comunidad"("comunidad_id", "usuario_id");

-- CreateIndex
CREATE INDEX "publicacion_comunidad_id_creado_en_idx" ON "publicacion"("comunidad_id", "creado_en");

-- CreateIndex
CREATE INDEX "publicacion_autor_id_idx" ON "publicacion"("autor_id");

-- CreateIndex
CREATE INDEX "publicacion_curso_id_idx" ON "publicacion"("curso_id");

-- CreateIndex
CREATE INDEX "publicacion_mejor_respuesta_id_idx" ON "publicacion"("mejor_respuesta_id");

-- CreateIndex
CREATE INDEX "publicacion_estado_idx" ON "publicacion"("estado");

-- CreateIndex
CREATE INDEX "comentario_publicacion_id_creado_en_idx" ON "comentario"("publicacion_id", "creado_en");

-- CreateIndex
CREATE INDEX "comentario_autor_id_idx" ON "comentario"("autor_id");

-- CreateIndex
CREATE INDEX "comentario_padre_id_idx" ON "comentario"("padre_id");

-- CreateIndex
CREATE INDEX "reaccion_publicacion_id_idx" ON "reaccion"("publicacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reaccion_usuario_id_publicacion_id_key" ON "reaccion"("usuario_id", "publicacion_id");

-- CreateIndex
CREATE INDEX "voto_encuesta_usuario_id_idx" ON "voto_encuesta"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "voto_encuesta_publicacion_id_usuario_id_key" ON "voto_encuesta"("publicacion_id", "usuario_id");

-- CreateIndex
CREATE INDEX "asistencia_evento_usuario_id_idx" ON "asistencia_evento"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "asistencia_evento_publicacion_id_usuario_id_key" ON "asistencia_evento"("publicacion_id", "usuario_id");

-- CreateIndex
CREATE INDEX "lectura_anuncio_usuario_id_idx" ON "lectura_anuncio"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "lectura_anuncio_publicacion_id_usuario_id_key" ON "lectura_anuncio"("publicacion_id", "usuario_id");

-- CreateIndex
CREATE INDEX "reporte_contenido_publicacion_id_idx" ON "reporte_contenido"("publicacion_id");

-- CreateIndex
CREATE INDEX "reporte_contenido_comentario_id_idx" ON "reporte_contenido"("comentario_id");

-- CreateIndex
CREATE INDEX "reporte_contenido_estado_idx" ON "reporte_contenido"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "reporte_contenido_usuario_id_publicacion_id_key" ON "reporte_contenido"("usuario_id", "publicacion_id") WHERE (publicacion_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "reporte_contenido_usuario_id_comentario_id_key" ON "reporte_contenido"("usuario_id", "comentario_id") WHERE (comentario_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "insignia_clave_key" ON "insignia"("clave");

-- CreateIndex
CREATE INDEX "insignia_usuario_insignia_id_idx" ON "insignia_usuario"("insignia_id");

-- CreateIndex
CREATE UNIQUE INDEX "insignia_usuario_usuario_id_insignia_id_key" ON "insignia_usuario"("usuario_id", "insignia_id");

-- CreateIndex
CREATE INDEX "registro_puntos_usuario_id_creado_en_idx" ON "registro_puntos"("usuario_id", "creado_en");

-- CreateIndex
CREATE INDEX "registro_puntos_motivo_creado_en_idx" ON "registro_puntos"("motivo", "creado_en");

-- CreateIndex
CREATE UNIQUE INDEX "registro_puntos_usuario_id_motivo_referencia_id_key" ON "registro_puntos"("usuario_id", "motivo", "referencia_id") WHERE (referencia_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "registro_puntos_usuario_id_semana_key" ON "registro_puntos"("usuario_id", "semana") WHERE (motivo = 'racha'::motivo_puntos);

-- CreateIndex
CREATE INDEX "lead_aseguradora_id_creado_en_idx" ON "lead"("aseguradora_id", "creado_en");

-- CreateIndex
CREATE INDEX "lead_estado_idx" ON "lead"("estado");

-- CreateIndex
CREATE INDEX "lead_asesor_id_idx" ON "lead"("asesor_id");

-- CreateIndex
CREATE INDEX "lead_empresa_id_idx" ON "lead"("empresa_id");

-- CreateIndex
CREATE INDEX "lead_empresa_existente_id_idx" ON "lead"("empresa_existente_id");

-- CreateIndex
CREATE INDEX "lead_ruc_idx" ON "lead"("ruc");

-- CreateIndex
CREATE INDEX "lead_nota_lead_id_creado_en_idx" ON "lead_nota"("lead_id", "creado_en");

-- CreateIndex
CREATE INDEX "lead_nota_usuario_id_idx" ON "lead_nota"("usuario_id");

-- CreateIndex
CREATE INDEX "cambio_correo_usuario_id_creado_en_idx" ON "cambio_correo"("usuario_id", "creado_en");

-- CreateIndex
CREATE INDEX "cambio_correo_creado_en_idx" ON "cambio_correo"("creado_en");

-- AddForeignKey
ALTER TABLE "comunidad" ADD CONSTRAINT "comunidad_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comunidad" ADD CONSTRAINT "comunidad_sede_id_empresa_id_fkey" FOREIGN KEY ("sede_id", "empresa_id") REFERENCES "sede"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "comunidad" ADD CONSTRAINT "comunidad_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "miembro_comunidad" ADD CONSTRAINT "miembro_comunidad_comunidad_id_fkey" FOREIGN KEY ("comunidad_id") REFERENCES "comunidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "miembro_comunidad" ADD CONSTRAINT "miembro_comunidad_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_comunidad_id_fkey" FOREIGN KEY ("comunidad_id") REFERENCES "comunidad"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_mejor_respuesta_id_fkey" FOREIGN KEY ("mejor_respuesta_id") REFERENCES "comentario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comentario" ADD CONSTRAINT "comentario_publicacion_id_fkey" FOREIGN KEY ("publicacion_id") REFERENCES "publicacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comentario" ADD CONSTRAINT "comentario_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comentario" ADD CONSTRAINT "comentario_padre_id_fkey" FOREIGN KEY ("padre_id") REFERENCES "comentario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reaccion" ADD CONSTRAINT "reaccion_publicacion_id_fkey" FOREIGN KEY ("publicacion_id") REFERENCES "publicacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reaccion" ADD CONSTRAINT "reaccion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voto_encuesta" ADD CONSTRAINT "voto_encuesta_publicacion_id_fkey" FOREIGN KEY ("publicacion_id") REFERENCES "publicacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voto_encuesta" ADD CONSTRAINT "voto_encuesta_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asistencia_evento" ADD CONSTRAINT "asistencia_evento_publicacion_id_fkey" FOREIGN KEY ("publicacion_id") REFERENCES "publicacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asistencia_evento" ADD CONSTRAINT "asistencia_evento_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lectura_anuncio" ADD CONSTRAINT "lectura_anuncio_publicacion_id_fkey" FOREIGN KEY ("publicacion_id") REFERENCES "publicacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lectura_anuncio" ADD CONSTRAINT "lectura_anuncio_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reporte_contenido" ADD CONSTRAINT "reporte_contenido_publicacion_id_fkey" FOREIGN KEY ("publicacion_id") REFERENCES "publicacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reporte_contenido" ADD CONSTRAINT "reporte_contenido_comentario_id_fkey" FOREIGN KEY ("comentario_id") REFERENCES "comentario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reporte_contenido" ADD CONSTRAINT "reporte_contenido_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insignia_usuario" ADD CONSTRAINT "insignia_usuario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insignia_usuario" ADD CONSTRAINT "insignia_usuario_insignia_id_fkey" FOREIGN KEY ("insignia_id") REFERENCES "insignia"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_puntos" ADD CONSTRAINT "registro_puntos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_aseguradora_id_fkey" FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_asesor_id_fkey" FOREIGN KEY ("asesor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_empresa_existente_id_fkey" FOREIGN KEY ("empresa_existente_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_nota" ADD CONSTRAINT "lead_nota_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_nota" ADD CONSTRAINT "lead_nota_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambio_correo" ADD CONSTRAINT "cambio_correo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ===========================================================================
-- 2. Reglas que Prisma no expresa
-- ===========================================================================

-- RN-COM-09 (P-132, #253): el tipo sede exige sede_id y el tipo curso exige curso_id; los demás tipos
-- no los llevan. Archivar deja la fecha (decisión #112).
ALTER TABLE "comunidad" ADD CONSTRAINT "comunidad_sede_por_tipo"
    CHECK (("tipo" = 'sede') = ("sede_id" IS NOT NULL));
ALTER TABLE "comunidad" ADD CONSTRAINT "comunidad_curso_por_tipo"
    CHECK (("tipo" = 'curso') = ("curso_id" IS NOT NULL));
ALTER TABLE "comunidad" ADD CONSTRAINT "comunidad_archivada_con_fecha"
    CHECK ("estado" <> 'archivada' OR "archivada_en" IS NOT NULL);
ALTER TABLE "comunidad" ADD CONSTRAINT "comunidad_nombre_no_vacio" CHECK (char_length(btrim("nombre")) >= 1);

-- RN-COM-01: texto de 1 a 2,000 caracteres. RN-COM-04: opciones y cierre solo en la encuesta, que los
-- exige. RN-COM-05: el evento exige fecha y sus cupos, si los hay, son positivos. RN-COM-06: «Leído»
-- solo en anuncios. RN-COM-03: resuelta = tiene mejor respuesta, solo en preguntas. RN-COM-09
-- (P-132, P-142 #271): eliminada = tiene eliminado_en.
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_texto_largo" CHECK (char_length(btrim("texto")) >= 1);
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_encuesta_campos"
    CHECK (("tipo" = 'encuesta') = ("cierra_en" IS NOT NULL)
           AND ("tipo" = 'encuesta') = ("opciones_encuesta" IS NOT NULL));
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_opciones_encuesta_rango"
    CHECK ("opciones_encuesta" IS NULL
           OR (jsonb_typeof("opciones_encuesta") = 'array'
               AND jsonb_array_length("opciones_encuesta") BETWEEN 2 AND 4));
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_evento_campos"
    CHECK ("tipo" <> 'evento' OR "evento_fecha" IS NOT NULL);
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_evento_cupos_rango"
    CHECK ("evento_cupos" IS NULL OR "evento_cupos" >= 1);
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_confirmacion_solo_anuncio"
    CHECK (NOT "requiere_confirmacion" OR "tipo" = 'anuncio');
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_resuelta_con_mejor_respuesta"
    CHECK ("resuelta" = ("mejor_respuesta_id" IS NOT NULL)
           AND ("mejor_respuesta_id" IS NULL OR "tipo" = 'pregunta'));
ALTER TABLE "publicacion" ADD CONSTRAINT "publicacion_eliminada_con_fecha"
    CHECK (("estado" = 'eliminada') = ("eliminado_en" IS NOT NULL));

-- RN-COM-08: texto de 1 a 1,000 caracteres. P-132 (#253): mismo estado que la publicación.
ALTER TABLE "comentario" ADD CONSTRAINT "comentario_texto_largo" CHECK (char_length(btrim("texto")) >= 1);
ALTER TABLE "comentario" ADD CONSTRAINT "comentario_eliminado_con_fecha"
    CHECK (("estado" = 'eliminada') = ("eliminado_en" IS NOT NULL));
ALTER TABLE "comentario" ADD CONSTRAINT "comentario_padre_distinto" CHECK ("padre_id" IS NULL OR "padre_id" <> "id");

-- RN-COM-04: índice de una de 2 a 4 opciones. Único (publicacion_id, usuario_id):
-- voto_encuesta_publicacion_id_usuario_id_key. RN-COM-05 y RN-COM-06 (CP-COM-07): únicos
-- asistencia_evento_publicacion_id_usuario_id_key y lectura_anuncio_publicacion_id_usuario_id_key.
-- Reacción: reaccion_usuario_id_publicacion_id_key (03:763).
ALTER TABLE "voto_encuesta" ADD CONSTRAINT "voto_encuesta_opcion_rango" CHECK ("opcion" BETWEEN 0 AND 3);

-- RN-COM-07 (P-132, #253): exactamente uno de los dos contenidos.
ALTER TABLE "reporte_contenido" ADD CONSTRAINT "reporte_contenido_un_contenido"
    CHECK (num_nonnulls("publicacion_id", "comentario_id") = 1);

-- RN-LOG-06: clave del ícono de la web. RN-LOG-01 a RN-LOG-04 (P-133, #254): puntos positivos; la
-- racha lleva el lunes de su semana y no lleva referencia; los demás motivos llevan referencia.
ALTER TABLE "insignia" ADD CONSTRAINT "insignia_clave_formato" CHECK ("clave" ~ '^[a-z0-9_]{3,40}$');
ALTER TABLE "registro_puntos" ADD CONSTRAINT "registro_puntos_puntos_positivos" CHECK ("puntos" > 0);
ALTER TABLE "registro_puntos" ADD CONSTRAINT "registro_puntos_semana_solo_racha"
    CHECK (("motivo" = 'racha') = ("semana" IS NOT NULL));
ALTER TABLE "registro_puntos" ADD CONSTRAINT "registro_puntos_referencia_por_motivo"
    CHECK (("motivo" = 'racha') = ("referencia_id" IS NULL));
ALTER TABLE "registro_puntos" ADD CONSTRAINT "registro_puntos_semana_lunes"
    CHECK ("semana" IS NULL OR extract(isodow FROM "semana") = 1);

-- RN-LEA-01: privacidad aceptada (Ley 29733). RN-LEA-02: RUC de 11 dígitos. RN-LEA-03 (P-137): el
-- descarte lleva motivo. RN-LEA-04: el convertido lleva su empresa. Correos en minúscula.
ALTER TABLE "lead" ADD CONSTRAINT "lead_acepta_privacidad" CHECK ("acepta_privacidad" = true);
ALTER TABLE "lead" ADD CONSTRAINT "lead_ruc_formato" CHECK ("ruc" IS NULL OR "ruc" ~ '^[0-9]{11}$');
ALTER TABLE "lead" ADD CONSTRAINT "lead_email_minuscula" CHECK ("email" = lower("email"));
ALTER TABLE "lead" ADD CONSTRAINT "lead_descarte_con_motivo"
    CHECK ("estado" <> 'descartado' OR char_length(btrim(coalesce("motivo_descarte", ''))) >= 1);
ALTER TABLE "lead" ADD CONSTRAINT "lead_convertido_con_empresa"
    CHECK ("estado" <> 'convertido' OR "empresa_id" IS NOT NULL);
-- P-137 (#258): notas de 1 a 1,000 caracteres.
ALTER TABLE "lead_nota" ADD CONSTRAINT "lead_nota_texto_largo" CHECK (char_length(btrim("texto")) >= 1);

-- P-155 (#319): correo en minúscula y hasta 3 intentos del código (RN-ACT-06).
ALTER TABLE "cambio_correo" ADD CONSTRAINT "cambio_correo_correo_minuscula" CHECK ("correo_nuevo" = lower("correo_nuevo"));
ALTER TABLE "cambio_correo" ADD CONSTRAINT "cambio_correo_otp_intentos_rango" CHECK ("otp_intentos" BETWEEN 0 AND 3);

-- ===========================================================================
-- 3. Coherencia entre empresas
-- ===========================================================================
-- Como en la etapa 3: la persona y el curso que nombra la fila son de la empresa de su comunidad. Los
-- triggers corren con los permisos de quien escribe: si la RLS oculta el padre, rechazan la fila.

-- Comunidad: el curso es del catálogo general o de su empresa (RN-COM-09).
CREATE FUNCTION "public"."comunidad_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."curso_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = NEW."curso_id" AND (c."empresa_id" IS NULL OR c."empresa_id" = NEW."empresa_id")
    ) THEN
        RAISE EXCEPTION 'El curso de la comunidad debe ser del catálogo general o de su empresa (RN-COM-09)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "comunidad_coherente"
    BEFORE INSERT OR UPDATE OF "empresa_id", "curso_id" ON "comunidad"
    FOR EACH ROW EXECUTE FUNCTION "public"."comunidad_coherente"();

-- Miembro: es de la empresa de la comunidad (RN-COM-09).
CREATE FUNCTION "public"."miembro_comunidad_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."comunidad" c
        JOIN "public"."usuario" u ON u."id" = NEW."usuario_id"
        WHERE c."id" = NEW."comunidad_id" AND u."empresa_id" = c."empresa_id"
    ) THEN
        RAISE EXCEPTION 'El miembro debe ser de la empresa de la comunidad (RN-COM-09)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "miembro_comunidad_coherente"
    BEFORE INSERT OR UPDATE OF "comunidad_id", "usuario_id" ON "miembro_comunidad"
    FOR EACH ROW EXECUTE FUNCTION "public"."miembro_comunidad_coherente"();

-- Publicación: el autor es de la empresa de la comunidad, el curso relacionado es del catálogo general
-- o de esa empresa y la mejor respuesta es un comentario de la misma publicación (RN-COM-03).
CREATE FUNCTION "public"."publicacion_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_empresa uuid;
BEGIN
    SELECT c."empresa_id" INTO v_empresa FROM "public"."comunidad" c WHERE c."id" = NEW."comunidad_id";
    IF v_empresa IS NULL OR NOT EXISTS (
        SELECT 1 FROM "public"."usuario" u WHERE u."id" = NEW."autor_id" AND u."empresa_id" = v_empresa
    ) THEN
        RAISE EXCEPTION 'El autor debe ser de la empresa de la comunidad (RN-COM-09)'
            USING ERRCODE = '23514';
    END IF;
    IF NEW."curso_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = NEW."curso_id" AND (c."empresa_id" IS NULL OR c."empresa_id" = v_empresa)
    ) THEN
        RAISE EXCEPTION 'El curso de la publicación debe ser del catálogo general o de su empresa'
            USING ERRCODE = '23514';
    END IF;
    IF NEW."mejor_respuesta_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."comentario" k
        WHERE k."id" = NEW."mejor_respuesta_id" AND k."publicacion_id" = NEW."id"
    ) THEN
        RAISE EXCEPTION 'La mejor respuesta debe ser un comentario de la publicación (RN-COM-03)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "publicacion_coherente"
    BEFORE INSERT OR UPDATE OF "comunidad_id", "autor_id", "curso_id", "mejor_respuesta_id" ON "publicacion"
    FOR EACH ROW EXECUTE FUNCTION "public"."publicacion_coherente"();

-- Comentario: el autor es de la empresa de la comunidad y la respuesta es a un comentario de la misma
-- publicación (RN-COM-08).
CREATE FUNCTION "public"."comentario_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."publicacion" p
        JOIN "public"."comunidad" c ON c."id" = p."comunidad_id"
        JOIN "public"."usuario" u ON u."id" = NEW."autor_id"
        WHERE p."id" = NEW."publicacion_id" AND u."empresa_id" = c."empresa_id"
    ) THEN
        RAISE EXCEPTION 'El autor debe ser de la empresa de la comunidad (RN-COM-09)'
            USING ERRCODE = '23514';
    END IF;
    IF NEW."padre_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."comentario" k
        WHERE k."id" = NEW."padre_id" AND k."publicacion_id" = NEW."publicacion_id"
    ) THEN
        RAISE EXCEPTION 'La respuesta debe ser a un comentario de la misma publicación (RN-COM-08)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "comentario_coherente"
    BEFORE INSERT OR UPDATE OF "publicacion_id", "autor_id", "padre_id" ON "comentario"
    FOR EACH ROW EXECUTE FUNCTION "public"."comentario_coherente"();

-- Reacción, voto, «Asistiré» y «Leído»: la persona es de la empresa de la comunidad.
CREATE FUNCTION "public"."interaccion_comunidad_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."publicacion" p
        JOIN "public"."comunidad" c ON c."id" = p."comunidad_id"
        JOIN "public"."usuario" u ON u."id" = NEW."usuario_id"
        WHERE p."id" = NEW."publicacion_id" AND u."empresa_id" = c."empresa_id"
    ) THEN
        RAISE EXCEPTION 'La persona debe ser de la empresa de la comunidad (RN-COM-09)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "reaccion_coherente"
    BEFORE INSERT OR UPDATE OF "publicacion_id", "usuario_id" ON "reaccion"
    FOR EACH ROW EXECUTE FUNCTION "public"."interaccion_comunidad_coherente"();
CREATE TRIGGER "voto_encuesta_coherente"
    BEFORE INSERT OR UPDATE OF "publicacion_id", "usuario_id" ON "voto_encuesta"
    FOR EACH ROW EXECUTE FUNCTION "public"."interaccion_comunidad_coherente"();
CREATE TRIGGER "asistencia_evento_coherente"
    BEFORE INSERT OR UPDATE OF "publicacion_id", "usuario_id" ON "asistencia_evento"
    FOR EACH ROW EXECUTE FUNCTION "public"."interaccion_comunidad_coherente"();
CREATE TRIGGER "lectura_anuncio_coherente"
    BEFORE INSERT OR UPDATE OF "publicacion_id", "usuario_id" ON "lectura_anuncio"
    FOR EACH ROW EXECUTE FUNCTION "public"."interaccion_comunidad_coherente"();

-- Reporte: quien reporta es de la empresa de la comunidad del contenido (RN-COM-07).
CREATE FUNCTION "public"."reporte_contenido_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."publicacion" p
        JOIN "public"."comunidad" c ON c."id" = p."comunidad_id"
        JOIN "public"."usuario" u ON u."id" = NEW."usuario_id"
        WHERE u."empresa_id" = c."empresa_id"
          AND p."id" = coalesce(NEW."publicacion_id",
                                (SELECT k."publicacion_id" FROM "public"."comentario" k WHERE k."id" = NEW."comentario_id"))
    ) THEN
        RAISE EXCEPTION 'Quien reporta debe ser de la empresa de la comunidad (RN-COM-07)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "reporte_contenido_coherente"
    BEFORE INSERT OR UPDATE OF "publicacion_id", "comentario_id", "usuario_id" ON "reporte_contenido"
    FOR EACH ROW EXECUTE FUNCTION "public"."reporte_contenido_coherente"();

-- ===========================================================================
-- 4. Row Level Security (#52)
-- ===========================================================================
-- Como en las etapas 0 a 3, la base aísla por empresa y por aseguradora, y los jobs entre empresas
-- (sincronización de miembros, racha del lunes, logros diarios y proceso retroactivo) usan el contexto
-- del sistema (nivel «todo»). No hay valores nuevos en el contexto: las comunidades leen los de la
-- etapa 3 para distinguir a quién atienden (`contextoRls` de la API):
-- - nivel «empresa» sin sedes ni «propio» (admin_empresa): todas las comunidades de su empresa,
--   también las archivadas; es el único contexto de empresa que las crea y administra (RN-COM-09).
-- - «propio» (trabajador): solo las comunidades activas donde es miembro (decisión #112).
-- - sedes (supervisor): las activas donde es miembro y, además, las de tipo sede de las sedes que
--   supervisa (usuario_rol.sede_id), aunque no sea miembro (P-158, #322).
-- - nivel «aseguradora» y camino público: ninguna.
-- Quién publica qué tipo, quién modera y quién elimina lo valida la API (RN-COM-02, RN-COM-03,
-- RN-COM-07, RN-COM-09); la base asegura que nadie lee ni escribe fuera de las comunidades que ve,
-- que nadie publica, comenta, reacciona, vota, confirma o reporta a nombre de otro, y que los reportes
-- ajenos solo los ven quienes moderan esa comunidad (decisión #113, P-158).

GRANT SELECT, INSERT, UPDATE ON "comunidad", "publicacion", "comentario", "lectura_anuncio", "lead" TO novit_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    "miembro_comunidad", "reaccion", "voto_encuesta", "asistencia_evento", "cambio_correo"
TO novit_app;
GRANT SELECT, INSERT, UPDATE ON "reporte_contenido" TO novit_app;
-- Catálogo de solo lectura; libro de puntos e insignias obtenidas solo de inserción (RN-LOG-06,
-- P-133); las notas del lead no se editan ni se borran (P-137, #258).
GRANT SELECT ON "insignia" TO novit_app;
GRANT SELECT, INSERT ON "insignia_usuario", "registro_puntos", "lead_nota" TO novit_app;

-- Contexto de gestión de la empresa: nivel «empresa» sin sedes, sin «propio» y fuera del camino público.
CREATE FUNCTION "public"."rls_contexto_gestion"() RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT coalesce("public"."rls_nivel"() = 'empresa', false) AND NOT "public"."rls_propio"()
       AND "public"."rls_sedes"() IS NULL AND NOT "public"."rls_camino_publico"()
    $$;

-- ¿La persona de la sesión es miembro de la comunidad (con cualquier rol, o moderador)? Corre con los
-- permisos del dueño para que la política de comunidad no dependa de la de miembro_comunidad, que a su
-- vez depende de comunidad. Solo responde por la persona de la sesión.
CREATE FUNCTION "public"."rls_es_miembro"(p_comunidad_id uuid, p_solo_moderador boolean DEFAULT false) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT EXISTS (
        SELECT 1 FROM "public"."miembro_comunidad" m
        WHERE m."comunidad_id" = p_comunidad_id AND m."usuario_id" = "public"."rls_usuario_id"()
          AND (NOT p_solo_moderador OR m."rol" = 'moderador'))
    $$;
REVOKE ALL ON FUNCTION "public"."rls_es_miembro"(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."rls_es_miembro"(uuid, boolean) TO novit_app;

-- ¿El contexto lee la comunidad? (decisión #112, P-158 #322)
CREATE FUNCTION "public"."rls_comunidad_legible"(
    p_id uuid, p_empresa_id uuid, p_tipo "public"."comunidad_tipo", p_sede_id uuid,
    p_estado "public"."comunidad_estado") RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT CASE
        WHEN "public"."rls_nivel"() = 'todo' THEN true
        WHEN "public"."rls_nivel"() IS DISTINCT FROM 'empresa' OR "public"."rls_camino_publico"()
             OR p_empresa_id IS DISTINCT FROM "public"."rls_empresa_id"() THEN false
        WHEN "public"."rls_contexto_gestion"() THEN true
        ELSE p_estado = 'activa' AND (
            "public"."rls_es_miembro"(p_id)
            OR (p_tipo = 'sede' AND "public"."rls_sedes"() IS NOT NULL
                AND coalesce(p_sede_id = ANY ("public"."rls_sedes"()), false)))
    END
    $$;

-- ¿El contexto modera la comunidad? Sistema y admin de su empresa; el supervisor, las de tipo sede de
-- sus sedes (P-158, #322); el trabajador o el supervisor nombrado moderador, las suyas (decisión #113).
-- Corre con los permisos del dueño (lee la comunidad sin pasar por su RLS) y solo devuelve el booleano.
CREATE FUNCTION "public"."rls_modera_comunidad"(p_comunidad_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT CASE
        WHEN "public"."rls_nivel"() = 'todo' THEN true
        ELSE EXISTS (
            SELECT 1 FROM "public"."comunidad" c
            WHERE c."id" = p_comunidad_id
              AND "public"."rls_nivel"() = 'empresa' AND NOT "public"."rls_camino_publico"()
              AND c."empresa_id" = "public"."rls_empresa_id"()
              AND ("public"."rls_contexto_gestion"()
                   OR (c."tipo" = 'sede' AND "public"."rls_sedes"() IS NOT NULL
                       AND c."sede_id" = ANY ("public"."rls_sedes"()))
                   OR "public"."rls_es_miembro"(c."id", true)))
    END
    $$;
REVOKE ALL ON FUNCTION "public"."rls_modera_comunidad"(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."rls_modera_comunidad"(uuid) TO novit_app;

-- Hijas sin empresa_id: heredan el alcance del padre (pasan por la RLS del padre).
CREATE FUNCTION "public"."rls_comunidad_visible"(p_comunidad_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."comunidad" c WHERE c."id" = p_comunidad_id) $$;
CREATE FUNCTION "public"."rls_publicacion_visible"(p_publicacion_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."publicacion" p WHERE p."id" = p_publicacion_id) $$;
CREATE FUNCTION "public"."rls_comentario_visible"(p_comentario_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."comentario" k WHERE k."id" = p_comentario_id) $$;
CREATE FUNCTION "public"."rls_lead_visible"(p_lead_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."lead" l WHERE l."id" = p_lead_id) $$;
-- Comunidad del contenido reportado (pasa por la RLS de publicación y comentario).
CREATE FUNCTION "public"."rls_comunidad_del_contenido"(p_publicacion_id uuid, p_comentario_id uuid) RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT p."comunidad_id" FROM "public"."publicacion" p
    WHERE p."id" = coalesce(p_publicacion_id,
                            (SELECT k."publicacion_id" FROM "public"."comentario" k WHERE k."id" = p_comentario_id))
    $$;
-- La persona de la sesión (o el sistema): para escribir a nombre propio.
CREATE FUNCTION "public"."rls_es_la_sesion"(p_usuario_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT "public"."rls_nivel"() = 'todo'
        OR (p_usuario_id IS NOT NULL AND p_usuario_id = "public"."rls_usuario_id"())
    $$;

ALTER TABLE "comunidad" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "miembro_comunidad" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "publicacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "comentario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reaccion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voto_encuesta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "asistencia_evento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lectura_anuncio" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reporte_contenido" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "insignia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "insignia_usuario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registro_puntos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lead_nota" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cambio_correo" ENABLE ROW LEVEL SECURITY;

-- Comunidades (HU-T09): las lee quien corresponde; las crea, edita y archiva solo el admin de su
-- empresa (RN-COM-09). Su curso debe estar a la vista.
CREATE POLICY "comunidad_lectura" ON "comunidad" FOR SELECT TO novit_app
    USING ("public"."rls_comunidad_legible"("id", "empresa_id", "tipo", "sede_id", "estado"));
CREATE POLICY "comunidad_gestion" ON "comunidad" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo'
           OR ("public"."rls_contexto_gestion"() AND "empresa_id" = "public"."rls_empresa_id"()))
    WITH CHECK (("public"."rls_nivel"() = 'todo'
                 OR ("public"."rls_contexto_gestion"() AND "empresa_id" = "public"."rls_empresa_id"()))
                AND ("curso_id" IS NULL OR "public"."rls_curso_visible"("curso_id")));

-- Miembros: los ve quien ve la comunidad; los asigna el admin y la sincronización (RN-COM-09).
CREATE POLICY "miembro_comunidad_lectura" ON "miembro_comunidad" FOR SELECT TO novit_app
    USING ("public"."rls_comunidad_visible"("comunidad_id"));
CREATE POLICY "miembro_comunidad_gestion" ON "miembro_comunidad" FOR ALL TO novit_app
    USING (("public"."rls_nivel"() = 'todo' OR "public"."rls_contexto_gestion"())
           AND "public"."rls_comunidad_visible"("comunidad_id"))
    WITH CHECK (("public"."rls_nivel"() = 'todo' OR "public"."rls_contexto_gestion"())
                AND "public"."rls_comunidad_visible"("comunidad_id")
                AND "public"."rls_usuario_visible"("usuario_id"));

-- Publicaciones y comentarios: dentro de las comunidades a la vista; se crean solo a nombre propio.
-- Ocultar, resolver y eliminar (RN-COM-03, RN-COM-07, RN-COM-09) los autoriza la API.
CREATE POLICY "publicacion_lectura" ON "publicacion" FOR SELECT TO novit_app
    USING ("public"."rls_comunidad_visible"("comunidad_id"));
CREATE POLICY "publicacion_insercion" ON "publicacion" FOR INSERT TO novit_app
    WITH CHECK ("public"."rls_comunidad_visible"("comunidad_id") AND "public"."rls_es_la_sesion"("autor_id")
                AND ("curso_id" IS NULL OR "public"."rls_curso_visible"("curso_id")));
CREATE POLICY "publicacion_edicion" ON "publicacion" FOR UPDATE TO novit_app
    USING ("public"."rls_comunidad_visible"("comunidad_id"))
    WITH CHECK ("public"."rls_comunidad_visible"("comunidad_id")
                AND ("curso_id" IS NULL OR "public"."rls_curso_visible"("curso_id")));
CREATE POLICY "comentario_lectura" ON "comentario" FOR SELECT TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id"));
CREATE POLICY "comentario_insercion" ON "comentario" FOR INSERT TO novit_app
    WITH CHECK ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("autor_id"));
CREATE POLICY "comentario_edicion" ON "comentario" FOR UPDATE TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id"))
    WITH CHECK ("public"."rls_publicacion_visible"("publicacion_id"));

-- Reacción, voto, «Asistiré» y «Leído»: se leen dentro de las publicaciones a la vista (conteos y
-- % de lectura, RN-COM-06); cada persona marca, cambia y retira solo lo suyo (RN-COM-04, RN-COM-05).
CREATE POLICY "reaccion_lectura" ON "reaccion" FOR SELECT TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id"));
CREATE POLICY "reaccion_propia" ON "reaccion" FOR ALL TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"))
    WITH CHECK ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"));
CREATE POLICY "voto_encuesta_lectura" ON "voto_encuesta" FOR SELECT TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id"));
CREATE POLICY "voto_encuesta_propio" ON "voto_encuesta" FOR ALL TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"))
    WITH CHECK ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"));
CREATE POLICY "asistencia_evento_lectura" ON "asistencia_evento" FOR SELECT TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id"));
CREATE POLICY "asistencia_evento_propia" ON "asistencia_evento" FOR ALL TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"))
    WITH CHECK ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"));
CREATE POLICY "lectura_anuncio_lectura" ON "lectura_anuncio" FOR SELECT TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id"));
CREATE POLICY "lectura_anuncio_propia" ON "lectura_anuncio" FOR ALL TO novit_app
    USING ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"))
    WITH CHECK ("public"."rls_publicacion_visible"("publicacion_id") AND "public"."rls_es_la_sesion"("usuario_id"));

-- Reportes (RN-COM-07, decisión #113, P-158 #322): cada persona ve y crea los suyos; los de otros solo
-- los ve y resuelve quien modera la comunidad del contenido.
CREATE POLICY "reporte_contenido_lectura" ON "reporte_contenido" FOR SELECT TO novit_app
    USING (("publicacion_id" IS NULL OR "public"."rls_publicacion_visible"("publicacion_id"))
           AND ("comentario_id" IS NULL OR "public"."rls_comentario_visible"("comentario_id"))
           AND ("public"."rls_es_la_sesion"("usuario_id")
                OR "public"."rls_modera_comunidad"("public"."rls_comunidad_del_contenido"("publicacion_id", "comentario_id"))));
CREATE POLICY "reporte_contenido_insercion" ON "reporte_contenido" FOR INSERT TO novit_app
    WITH CHECK (("publicacion_id" IS NULL OR "public"."rls_publicacion_visible"("publicacion_id"))
                AND ("comentario_id" IS NULL OR "public"."rls_comentario_visible"("comentario_id"))
                AND "public"."rls_es_la_sesion"("usuario_id"));
CREATE POLICY "reporte_contenido_moderacion" ON "reporte_contenido" FOR UPDATE TO novit_app
    USING ("public"."rls_modera_comunidad"("public"."rls_comunidad_del_contenido"("publicacion_id", "comentario_id")))
    WITH CHECK ("public"."rls_modera_comunidad"("public"."rls_comunidad_del_contenido"("publicacion_id", "comentario_id")));

-- Logros (HU-T10, RN-LOG-08): el catálogo lo lee cualquier contexto (sin contexto, nada, como
-- plantilla_mensaje); puntos e insignias solo la propia persona y el sistema. El ranking de otras
-- personas va por comunidad_ranking (sección 5).
CREATE POLICY "insignia_lectura" ON "insignia" FOR SELECT TO novit_app
    USING ("public"."rls_nivel"() IS NOT NULL);
CREATE POLICY "insignia_usuario_propia" ON "insignia_usuario" FOR ALL TO novit_app
    USING ("public"."rls_es_la_sesion"("usuario_id") AND "public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK ("public"."rls_es_la_sesion"("usuario_id") AND "public"."rls_usuario_visible"("usuario_id"));
CREATE POLICY "registro_puntos_propio" ON "registro_puntos" FOR ALL TO novit_app
    USING ("public"."rls_es_la_sesion"("usuario_id") AND "public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK ("public"."rls_es_la_sesion"("usuario_id") AND "public"."rls_usuario_visible"("usuario_id"));

-- Leads (HU-S03, RN-ORG-02): el admin de su aseguradora y el superadmin; nadie más (ni la API de
-- Emifast, que también tiene nivel «aseguradora»). Las notas heredan del lead y se escriben a nombre
-- propio. POST /public/leads va por lead_publico_crear (sección 5).
CREATE POLICY "lead_alcance" ON "lead" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo'
           OR ("public"."rls_nivel"() = 'aseguradora' AND "public"."rls_integracion_id"() IS NULL
               AND "aseguradora_id" = "public"."rls_aseguradora_id"()))
    WITH CHECK ("public"."rls_nivel"() = 'todo'
                OR ("public"."rls_nivel"() = 'aseguradora' AND "public"."rls_integracion_id"() IS NULL
                    AND "aseguradora_id" = "public"."rls_aseguradora_id"()));
CREATE POLICY "lead_nota_alcance" ON "lead_nota" FOR ALL TO novit_app
    USING ("public"."rls_lead_visible"("lead_id"))
    WITH CHECK ("public"."rls_lead_visible"("lead_id") AND "public"."rls_es_la_sesion"("usuario_id"));

-- Cambio de correo (HU-T12, P-155 #319): solo su dueño y el sistema (borrado a los 7 días).
CREATE POLICY "cambio_correo_propio" ON "cambio_correo" FOR ALL TO novit_app
    USING ("public"."rls_es_la_sesion"("usuario_id") AND "public"."rls_usuario_visible"("usuario_id"))
    WITH CHECK ("public"."rls_es_la_sesion"("usuario_id") AND "public"."rls_usuario_visible"("usuario_id"));

-- ===========================================================================
-- 5. Funciones SECURITY DEFINER
-- ===========================================================================
-- Corren con los permisos de su dueño y devuelven solo lo que necesita cada endpoint.

-- GET /comunidades/ranking (RN-COM-10, P-132 #253): los 10 usuarios activos de la empresa con más
-- puntos de motivo comunidad en los 30 días anteriores a p_ahora, con nombre, sede y puntos. Empate:
-- primero quien llegó antes a ese puntaje (su último movimiento de la ventana). Solo para el sistema o
-- un contexto de esa misma empresa; si no, no devuelve nada. Nunca devuelve filas de registro_puntos.
CREATE FUNCTION "public"."comunidad_ranking"(p_empresa_id uuid, p_ahora timestamptz DEFAULT now())
    RETURNS TABLE (
        "posicion" integer,
        "usuario_id" uuid,
        "nombres" varchar,
        "apellido_paterno" varchar,
        "sede" varchar,
        "puntos" integer
    )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    WITH suma AS (
        SELECT rp."usuario_id", sum(rp."puntos")::integer AS puntos, max(rp."creado_en") AS alcanzado
        FROM "public"."registro_puntos" rp
        JOIN "public"."usuario" u ON u."id" = rp."usuario_id"
        WHERE rp."motivo" = 'comunidad'
          AND rp."creado_en" > p_ahora - interval '30 days' AND rp."creado_en" <= p_ahora
          AND u."empresa_id" = p_empresa_id AND u."estado" = 'activo' AND u."eliminado_en" IS NULL
          AND ("public"."rls_nivel"() = 'todo'
               OR ("public"."rls_nivel"() = 'empresa' AND NOT "public"."rls_camino_publico"()
                   AND p_empresa_id = "public"."rls_empresa_id"()))
        GROUP BY rp."usuario_id"
    )
    SELECT (row_number() OVER (ORDER BY s.puntos DESC, s.alcanzado ASC, s."usuario_id"))::integer,
           s."usuario_id", u."nombres", u."apellido_paterno", se."nombre", s.puntos
    FROM suma s
    JOIN "public"."usuario" u ON u."id" = s."usuario_id"
    LEFT JOIN "public"."sede" se ON se."id" = u."sede_id"
    ORDER BY 1
    LIMIT 10
    $$;

-- POST /public/leads (RN-LEA-01, RN-LEA-02, P-137 #258): solo inserta un lead «nuevo» de la
-- aseguradora y devuelve su id. Marca «Ya es cliente» si el RUC es de una empresa de la plataforma,
-- sin devolverla. Captcha, límite por IP y validaciones de formato los aplica la API; la base exige
-- la privacidad aceptada (lead_acepta_privacidad).
CREATE FUNCTION "public"."lead_publico_crear"(
    p_aseguradora_id uuid, p_empresa_nombre text, p_ruc text, p_contacto_nombre text, p_cargo text,
    p_email text, p_celular text, p_rango_trabajadores "public"."rango_trabajadores", p_mensaje text,
    p_acepta_privacidad boolean, p_utm jsonb) RETURNS uuid
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    INSERT INTO "public"."lead" (
        "aseguradora_id", "empresa_nombre", "ruc", "contacto_nombre", "cargo", "email", "celular",
        "rango_trabajadores", "mensaje", "acepta_privacidad", "estado", "empresa_existente_id", "utm")
    SELECT a."id", btrim(p_empresa_nombre), nullif(btrim(p_ruc), ''), btrim(p_contacto_nombre),
           nullif(btrim(p_cargo), ''), lower(btrim(p_email)), btrim(p_celular), p_rango_trabajadores,
           nullif(btrim(p_mensaje), ''), p_acepta_privacidad, 'nuevo',
           (SELECT e."id" FROM "public"."empresa" e WHERE e."ruc" = nullif(btrim(p_ruc), '')),
           p_utm
    FROM "public"."aseguradora" a
    WHERE a."id" = p_aseguradora_id AND a."estado" = 'activa'
    RETURNING "id"
    $$;

REVOKE ALL ON FUNCTION "public"."comunidad_ranking"(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."lead_publico_crear"(uuid, text, text, text, text, text, text, "public"."rango_trabajadores", text, boolean, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."comunidad_ranking"(uuid, timestamptz) TO novit_app;
GRANT EXECUTE ON FUNCTION "public"."lead_publico_crear"(uuid, text, text, text, text, text, text, "public"."rango_trabajadores", text, boolean, jsonb) TO novit_app;

-- RN-LOG-07 (P-133, #254): puntos de lo ya hecho, sin avisos. +50 por cada lección completada de una
-- matrícula (referencia progreso_leccion.id, RN-LOG-01) y +200 por cada matrícula aprobada, también
-- las que hoy están vencidas (referencia matricula.id, RN-LOG-02), con la fecha en que ocurrieron.
-- Idempotente por los únicos de registro_puntos: correrlo otra vez no cambia nada. Solo lo ejecutan el
-- dueño (esta migración y la semilla) y el sistema; las insignias de lo ya hecho las agrega HU-T10.
CREATE FUNCTION "public"."logros_retroactivo"() RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_lecciones integer;
    v_cursos integer;
BEGIN
    INSERT INTO "public"."registro_puntos" ("usuario_id", "puntos", "motivo", "referencia_id", "creado_en")
    SELECT m."usuario_id", 50, 'leccion', pl."id", coalesce(pl."completada_en", pl."actualizado_en")
    FROM "public"."progreso_leccion" pl
    JOIN "public"."matricula" m ON m."id" = pl."matricula_id"
    WHERE pl."estado" = 'completada'
    ON CONFLICT ("usuario_id", "motivo", "referencia_id") WHERE "referencia_id" IS NOT NULL DO NOTHING;
    GET DIAGNOSTICS v_lecciones = ROW_COUNT;

    INSERT INTO "public"."registro_puntos" ("usuario_id", "puntos", "motivo", "referencia_id", "creado_en")
    SELECT m."usuario_id", 200, 'curso_aprobado', m."id", coalesce(m."completado_en", m."actualizado_en")
    FROM "public"."matricula" m
    WHERE m."estado" IN ('aprobado', 'vencido') AND m."nota_final" IS NOT NULL
    ON CONFLICT ("usuario_id", "motivo", "referencia_id") WHERE "referencia_id" IS NOT NULL DO NOTHING;
    GET DIAGNOSTICS v_cursos = ROW_COUNT;

    RETURN v_lecciones + v_cursos;
END
$$;
REVOKE ALL ON FUNCTION "public"."logros_retroactivo"() FROM PUBLIC;

-- ===========================================================================
-- 6. Catálogos en todo ambiente y proceso retroactivo
-- ===========================================================================

-- RN-LOG-06 (P-133 #254, P-159 #323): las 9 insignias. Mismos datos que INSIGNIAS de @novit/reglas
-- (esquema-etapa-4.integracion.test.ts los compara). Si ya existen, no se tocan.
INSERT INTO "insignia" ("clave", "nombre", "descripcion", "regla") VALUES
    ('primer_certificado', 'Primer certificado', 'Obtuviste tu primer certificado.', '{"certificados_emitidos": 1}'),
    ('racha_6_semanas', 'Racha de 6 semanas', 'Completaste lecciones 6 semanas seguidas.', '{"racha_semanas": 6}'),
    ('maratonista', 'Maratonista', 'Aprobaste 10 cursos distintos.', '{"cursos_aprobados": 10}'),
    ('a_la_primera', 'A la primera', 'Aprobaste una evaluación final en el primer intento.', '{"aprobada_en_intento": 1}'),
    ('puntaje_perfecto', 'Puntaje perfecto', 'Sacaste 20 de 20 en una evaluación final.', '{"nota_final": 20}'),
    ('mentor', 'Mentor', 'Comentaste en 25 preguntas distintas de otras personas.', '{"preguntas_comentadas": 25}'),
    ('ruta_completa', 'Ruta completa', 'Aprobaste todos los cursos de una ruta asignada.', '{"ruta_completa": true}'),
    ('colaborador_destacado', 'Colaborador destacado', 'Entraste al top 10 del ranking de colaboradores de tu empresa.', '{"ranking_top": 10, "puntos_comunidad_minimos": 1}'),
    ('al_dia', 'Al día', 'Tienes todos tus cursos obligatorios con certificado vigente.', '{"obligatorios_al_dia": true, "obligatorios_minimos": 1}')
ON CONFLICT ("clave") DO NOTHING;

-- Plantillas de la etapa 4 (propuesta de T-33; los textos los revisa NOVIT). Mismos textos que
-- PLANTILLAS_ETAPA_4 de la semilla (packages/db/src/semilla/datos-etapa-4.ts). Las de WhatsApp quedan
-- inactivas y sin meta_template hasta la aprobación de Meta (#31, RN-NOT-04). El cambio de correo
-- sale solo por correo (P-135 #256, P-155 #319).
INSERT INTO "plantilla_mensaje" ("clave", "canal", "asunto", "cuerpo", "activa") VALUES
    ('lead_nuevo', 'correo'::"canal_envio", 'Nuevo lead: {{empresa}}', 'Hola, {{nombre}}:

Llegó una solicitud nueva desde el formulario de {{portal}}.
Empresa: {{empresa}}
Contacto: {{contacto}} · {{celular}} · {{correo}}
Trabajadores: {{rango}}

Revísala en la bandeja de leads: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('lead_nuevo_cliente', 'correo'::"canal_envio", 'Nuevo lead de un cliente: {{empresa}}', 'Hola, {{nombre}}:

Llegó una solicitud nueva desde el formulario de {{portal}}. Esta empresa ya es cliente de la plataforma.
Empresa: {{empresa}} (RUC {{ruc}})
Contacto: {{contacto}} · {{celular}} · {{correo}}
Trabajadores: {{rango}}

Revísala en la bandeja de leads: {{enlace}}

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('lead_nuevo', 'whatsapp'::"canal_envio", NULL, 'Nuevo lead de {{empresa}} ({{rango}} trabajadores). Contacto: {{contacto}}. Revísalo en la bandeja de leads: {{enlace}}', false),
    ('lead_nuevo_cliente', 'whatsapp'::"canal_envio", NULL, 'Nuevo lead de {{empresa}}, que ya es cliente ({{rango}} trabajadores). Contacto: {{contacto}}. Revísalo en la bandeja de leads: {{enlace}}', false),
    ('correo_cambio_codigo', 'correo'::"canal_envio", 'Confirma tu nuevo correo', 'Hola, {{nombre}}.

Para confirmar este correo en tu cuenta de la Escuela de Prevención, ingresa el código {{codigo}}. Vence en {{minutos}} minutos.

Si no pediste este cambio, ignora este correo.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true),
    ('correo_cambio_aviso', 'correo'::"canal_envio", 'Cambiaste el correo de tu cuenta', 'Hola, {{nombre}}.

El correo de tu cuenta de la Escuela de Prevención cambió a {{correo_nuevo}} el {{fecha}}.

Si no fuiste tú, comunícate con el administrador de tu empresa.

Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning', true)
ON CONFLICT ("clave", "canal") DO NOTHING;

-- RN-LOG-07: el proceso único corre al desplegar esta migración.
SELECT "public"."logros_retroactivo"();
