-- Etapa 3 · Integrar y operar (issue #223, T-25). Una sola migración con las tablas de
-- 03-modelo-de-datos.md §4.3 (ruta, ruta_curso, ruta_asignacion), §4.7 (categoria_evaluacion,
-- encuesta, pregunta_encuesta, envio_encuesta, respuesta_encuesta, respuesta_item), §4.10
-- (automatizacion), §4.13 (poliza_sctr, planilla_trabajador, enlace_activacion, activacion,
-- solicitud_acceso, verificacion_correo, charla, charla_asistente, sello_cumplimiento) y §4.14
-- (sincronizacion_emifast, sincronizacion_error, lote_emifast), con los nombres tal como están, para
-- que las historias de la etapa 3 no choquen en el esquema (#51).
--
-- 1. Enums, tablas, índices y claves foráneas (generado con `prisma migrate diff` y ajustado):
--    - token_acceso_tipo.solicitud_aprobada (decisión #111, RN-SEG-13).
--    - Respuestas de NOVIT que ya están en 03 y 05: plantilla_mensaje único (clave, canal), con las
--      variantes de WhatsApp sin el sufijo «_whatsapp» (P-113, #212); envio_mensaje.automatizacion_id
--      y referencia_id con su único parcial (P-112, #211); envio_encuesta.token_hash (P-114, #213);
--      una sola encuesta activa por empresa (P-115, #214); charla.tipo, tema, capacitador y
--      lista_firmada_key con el enum charla_tipo (decisión #40, P-119 #218);
--      certificado.emifast_enviado_en (P-121, #220); usuario.privacidad_aceptada_en y
--      privacidad_version (P-123, #222); verificacion_correo (P-124, #224).
--    - inclusion_estado usa «descartado»: «(RN-ACT-11)» de 05 es una nota (ENUMS_CORREGIDOS, #51).
--    - FK compuestas para que la póliza, la sede, el enlace y el responsable sean de la empresa de la
--      fila (enlace_activacion, sello_cumplimiento, solicitud_acceso, charla y lote_emifast).
-- 2. Reglas que Prisma no expresa: formato del código del enlace (RN-ACT-02), duración de la charla
--    (RN-ACT-12), valor de la respuesta (RN-ENC-06), categoría única sin mayúsculas ni tildes
--    (RN-ENC-02), lote de hasta 1,000 (RN-INT-18), rangos y correos en minúscula.
-- 3. Coherencia entre empresas que no cubre una FK (triggers que fallan cerrados).
-- 4. Row Level Security con el patrón de las etapas 0, 1 y 2 (#52, #164, #192), más tres afinamientos
--    del contexto: sedes del supervisor en Activación (decisión #58), «lo propio» del trabajador en
--    sus envíos de encuesta y el contexto de la API de Emifast, acotado a la aseguradora de su
--    integración (decisión #133). El camino público solo ve verificacion_correo.
-- 5. Caminos públicos sin sesión (/public/activacion/… y /e/{token}): funciones SECURITY DEFINER que
--    devuelven solo lo que necesita cada paso, como verificar_certificado de la etapa 2.

-- CreateEnum
CREATE TYPE "ruta_estado" AS ENUM ('borrador', 'activa', 'archivada');

-- CreateEnum
CREATE TYPE "asignacion_tipo" AS ENUM ('puesto', 'area', 'sede', 'usuario');

-- CreateEnum
CREATE TYPE "disparador_encuesta" AS ENUM ('al_terminar_curso', 'al_aprobar_examen', 'al_emitir_certificado');

-- CreateEnum
CREATE TYPE "tipo_respuesta_encuesta" AS ENUM ('estrellas', 'caritas', 'nps');

-- CreateEnum
CREATE TYPE "envio_encuesta_estado" AS ENUM ('programado', 'enviado', 'abierto', 'respondido', 'vencido');

-- CreateEnum
CREATE TYPE "canal_respuesta" AS ENUM ('enlace', 'plataforma');

-- CreateEnum
CREATE TYPE "evento_automatizacion" AS ENUM ('matricula_creada', 'curso_por_vencer', 'certificado_por_vencer', 'inactividad', 'curso_desaprobado');

-- CreateEnum
CREATE TYPE "poliza_estado" AS ENUM ('vigente', 'vencida', 'anulada');

-- CreateEnum
CREATE TYPE "canal_activacion" AS ENUM ('qr_constancia', 'enlace_empresa', 'afiche', 'directo', 'solicitud');

-- CreateEnum
CREATE TYPE "activacion_paso" AS ENUM ('dni', 'identidad', 'correo', 'codigo', 'pin', 'completada', 'bloqueada');

-- CreateEnum
CREATE TYPE "solicitud_estado" AS ENUM ('pendiente', 'aprobada', 'rechazada', 'vencida');

-- CreateEnum
CREATE TYPE "inclusion_estado" AS ENUM ('no_aplica', 'pendiente', 'enviada_emifast', 'incluido', 'descartado');

-- CreateEnum
CREATE TYPE "charla_estado" AS ENUM ('abierta', 'cerrada', 'anulada');

-- CreateEnum
CREATE TYPE "charla_tipo" AS ENUM ('induccion', 'capacitacion', 'entrenamiento', 'simulacro');

-- CreateEnum
CREATE TYPE "sello_estado" AS ENUM ('en_progreso', 'otorgado', 'perdido');

-- CreateEnum
CREATE TYPE "sync_origen" AS ENUM ('programada', 'manual', 'webhook');

-- CreateEnum
CREATE TYPE "lote_tipo" AS ENUM ('empresa', 'trabajadores', 'bajas');

-- CreateEnum
CREATE TYPE "lote_estado" AS ENUM ('recibido', 'procesando', 'procesado', 'procesado_con_errores', 'rechazado');

-- AlterEnum
ALTER TYPE "token_acceso_tipo" ADD VALUE 'solicitud_aprobada';

-- DropIndex
DROP INDEX "plantilla_mensaje_clave_key";

-- P-113 (#212): la variante de WhatsApp lleva la misma clave que la de correo; el único pasa a
-- (clave, canal) (plantilla_mensaje_clave_canal_key, más abajo).
UPDATE "plantilla_mensaje" SET "clave" = regexp_replace("clave", '_whatsapp$', ''), "actualizado_en" = now()
WHERE "canal" = 'whatsapp' AND "clave" LIKE '%\_whatsapp';

-- AlterTable
ALTER TABLE "certificado" ADD COLUMN     "emifast_enviado_en" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "envio_mensaje" ADD COLUMN     "automatizacion_id" UUID,
ADD COLUMN     "referencia_id" UUID;

-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "privacidad_aceptada_en" TIMESTAMPTZ(6),
ADD COLUMN     "privacidad_version" VARCHAR(20);

-- CreateTable
CREATE TABLE "ruta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "descripcion" TEXT,
    "estado" "ruta_estado" NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ruta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ruta_curso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ruta_id" UUID NOT NULL,
    "curso_id" UUID NOT NULL,
    "orden" SMALLINT NOT NULL,
    "prerrequisito_curso_id" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ruta_curso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ruta_asignacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ruta_id" UUID NOT NULL,
    "tipo" "asignacion_tipo" NOT NULL,
    "objetivo_id" UUID NOT NULL,
    "plazo_dias" SMALLINT,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ruta_asignacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categoria_evaluacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(50) NOT NULL,
    "orden" SMALLINT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categoria_evaluacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encuesta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "activa" BOOLEAN NOT NULL,
    "disparadores" "disparador_encuesta"[],
    "canales" "canal_envio"[],
    "recordatorio_dias" SMALLINT,
    "vigencia_enlace_dias" SMALLINT NOT NULL DEFAULT 15,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "encuesta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pregunta_encuesta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "encuesta_id" UUID NOT NULL,
    "categoria_id" UUID NOT NULL,
    "texto" VARCHAR(200) NOT NULL,
    "tipo_respuesta" "tipo_respuesta_encuesta" NOT NULL,
    "orden" SMALLINT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pregunta_encuesta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "envio_encuesta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "encuesta_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "curso_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "disparador" "disparador_encuesta" NOT NULL,
    "estado" "envio_encuesta_estado" NOT NULL,
    "enviado_en" TIMESTAMPTZ(6),
    "recordado_en" TIMESTAMPTZ(6),
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "envio_encuesta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "respuesta_encuesta" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "envio_id" UUID NOT NULL,
    "comentario" VARCHAR(1000),
    "respondido_en" TIMESTAMPTZ(6) NOT NULL,
    "canal_respuesta" "canal_respuesta" NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "respuesta_encuesta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "respuesta_item" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "respuesta_id" UUID NOT NULL,
    "pregunta_id" UUID NOT NULL,
    "valor" SMALLINT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "respuesta_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automatizacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "evento" "evento_automatizacion" NOT NULL,
    "dias" SMALLINT,
    "plantilla_id" UUID NOT NULL,
    "activa" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automatizacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "poliza_sctr" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "numero" VARCHAR(30) NOT NULL,
    "emifast_id" VARCHAR(40),
    "emitida_en" DATE,
    "vigencia_desde" DATE NOT NULL,
    "vigencia_hasta" DATE NOT NULL,
    "estado" "poliza_estado" NOT NULL,
    "trabajadores_planilla" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "poliza_sctr_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planilla_trabajador" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "poliza_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "alta_en" DATE NOT NULL,
    "baja_en" DATE,
    "lote_id" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planilla_trabajador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enlace_activacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "poliza_id" UUID NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "url" TEXT NOT NULL,
    "qr_png_key" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL,
    "escaneos" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enlace_activacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "enlace_id" UUID NOT NULL,
    "canal_origen" "canal_activacion" NOT NULL,
    "paso" "activacion_paso" NOT NULL,
    "intentos_identidad" SMALLINT NOT NULL DEFAULT 0,
    "bloqueado_hasta" TIMESTAMPTZ(6),
    "correo" VARCHAR(120),
    "otp_hash" TEXT,
    "otp_expira_en" TIMESTAMPTZ(6),
    "otp_intentos" SMALLINT NOT NULL DEFAULT 0,
    "otp_reenvios" SMALLINT NOT NULL DEFAULT 0,
    "completada_en" TIMESTAMPTZ(6),
    "ip" INET,
    "user_agent" VARCHAR(300),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solicitud_acceso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "enlace_id" UUID NOT NULL,
    "tipo_documento" "tipo_documento" NOT NULL,
    "nro_documento" VARCHAR(12) NOT NULL,
    "nombres" VARCHAR(80) NOT NULL,
    "apellido_paterno" VARCHAR(40) NOT NULL,
    "apellido_materno" VARCHAR(40),
    "cargo" VARCHAR(60) NOT NULL,
    "sede_id" UUID NOT NULL,
    "correo" VARCHAR(120) NOT NULL,
    "estado" "solicitud_estado" NOT NULL,
    "resuelto_por" UUID,
    "resuelto_en" TIMESTAMPTZ(6),
    "motivo_rechazo" VARCHAR(200),
    "usuario_id" UUID,
    "inclusion_sctr" "inclusion_estado" NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitud_acceso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verificacion_correo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "tipo_documento" "tipo_documento" NOT NULL,
    "nro_documento" VARCHAR(12) NOT NULL,
    "correo" VARCHAR(120) NOT NULL,
    "otp_hash" TEXT NOT NULL,
    "otp_expira_en" TIMESTAMPTZ(6) NOT NULL,
    "otp_intentos" SMALLINT NOT NULL DEFAULT 0,
    "verificado_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verificacion_correo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "charla" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "sede_id" UUID,
    "curso_id" UUID NOT NULL,
    "responsable_id" UUID NOT NULL,
    "fecha" TIMESTAMPTZ(6) NOT NULL,
    "duracion_min" SMALLINT NOT NULL,
    "tipo" "charla_tipo" NOT NULL,
    "tema" VARCHAR(200) NOT NULL,
    "capacitador" VARCHAR(120) NOT NULL,
    "lista_firmada_key" TEXT,
    "estado" "charla_estado" NOT NULL,
    "cerrada_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "charla_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "charla_asistente" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "charla_id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "registrado_por" UUID NOT NULL,
    "registrado_en" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "charla_asistente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sello_cumplimiento" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "poliza_id" UUID NOT NULL,
    "estado" "sello_estado" NOT NULL,
    "pct_activacion" DECIMAL(5,2) NOT NULL,
    "otorgado_en" TIMESTAMPTZ(6),
    "perdido_en" TIMESTAMPTZ(6),
    "dias_bajo_umbral" SMALLINT NOT NULL DEFAULT 0,
    "ultimo_calculo" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sello_cumplimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sincronizacion_emifast" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "integracion_id" UUID NOT NULL,
    "origen" "sync_origen" NOT NULL,
    "estado" "trabajo_estado" NOT NULL,
    "empresas" INTEGER NOT NULL DEFAULT 0,
    "altas" INTEGER NOT NULL DEFAULT 0,
    "bajas" INTEGER NOT NULL DEFAULT 0,
    "certificados_enviados" INTEGER NOT NULL DEFAULT 0,
    "errores" INTEGER NOT NULL DEFAULT 0,
    "inicio" TIMESTAMPTZ(6) NOT NULL,
    "fin" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sincronizacion_emifast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sincronizacion_error" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sincronizacion_id" UUID NOT NULL,
    "entidad" VARCHAR(30) NOT NULL,
    "referencia" VARCHAR(80) NOT NULL,
    "mensaje" VARCHAR(300) NOT NULL,
    "resuelto" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sincronizacion_error_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lote_emifast" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "integracion_id" UUID NOT NULL,
    "empresa_id" UUID,
    "poliza_id" UUID,
    "idempotency_key" UUID NOT NULL,
    "tipo" "lote_tipo" NOT NULL,
    "estado" "lote_estado" NOT NULL,
    "recibidos" INTEGER NOT NULL,
    "creados" INTEGER NOT NULL DEFAULT 0,
    "actualizados" INTEGER NOT NULL DEFAULT 0,
    "matriculas" INTEGER NOT NULL DEFAULT 0,
    "errores" JSONB,
    "payload_key" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lote_emifast_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ruta_empresa_id_idx" ON "ruta"("empresa_id");

-- CreateIndex
CREATE INDEX "ruta_curso_curso_id_idx" ON "ruta_curso"("curso_id");

-- CreateIndex
CREATE INDEX "ruta_curso_prerrequisito_curso_id_idx" ON "ruta_curso"("prerrequisito_curso_id");

-- CreateIndex
CREATE UNIQUE INDEX "ruta_curso_ruta_id_curso_id_key" ON "ruta_curso"("ruta_id", "curso_id");

-- CreateIndex
CREATE UNIQUE INDEX "ruta_curso_ruta_id_orden_key" ON "ruta_curso"("ruta_id", "orden");

-- CreateIndex
CREATE INDEX "ruta_asignacion_ruta_id_idx" ON "ruta_asignacion"("ruta_id");

-- CreateIndex
CREATE INDEX "ruta_asignacion_tipo_objetivo_id_idx" ON "ruta_asignacion"("tipo", "objetivo_id");

-- CreateIndex
CREATE INDEX "categoria_evaluacion_empresa_id_idx" ON "categoria_evaluacion"("empresa_id");

-- CreateIndex
CREATE INDEX "encuesta_empresa_id_idx" ON "encuesta"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "encuesta_empresa_id_activa_key" ON "encuesta"("empresa_id") WHERE (activa);

-- CreateIndex
CREATE INDEX "pregunta_encuesta_encuesta_id_idx" ON "pregunta_encuesta"("encuesta_id");

-- CreateIndex
CREATE INDEX "pregunta_encuesta_categoria_id_idx" ON "pregunta_encuesta"("categoria_id");

-- CreateIndex
CREATE UNIQUE INDEX "envio_encuesta_token_hash_key" ON "envio_encuesta"("token_hash");

-- CreateIndex
CREATE INDEX "envio_encuesta_usuario_id_idx" ON "envio_encuesta"("usuario_id");

-- CreateIndex
CREATE INDEX "envio_encuesta_curso_id_idx" ON "envio_encuesta"("curso_id");

-- CreateIndex
CREATE INDEX "envio_encuesta_estado_idx" ON "envio_encuesta"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "envio_encuesta_encuesta_id_usuario_id_curso_id_key" ON "envio_encuesta"("encuesta_id", "usuario_id", "curso_id");

-- CreateIndex
CREATE UNIQUE INDEX "respuesta_encuesta_envio_id_key" ON "respuesta_encuesta"("envio_id");

-- CreateIndex
CREATE INDEX "respuesta_item_pregunta_id_idx" ON "respuesta_item"("pregunta_id");

-- CreateIndex
CREATE UNIQUE INDEX "respuesta_item_respuesta_id_pregunta_id_key" ON "respuesta_item"("respuesta_id", "pregunta_id");

-- CreateIndex
CREATE INDEX "automatizacion_empresa_id_idx" ON "automatizacion"("empresa_id");

-- CreateIndex
CREATE INDEX "automatizacion_plantilla_id_idx" ON "automatizacion"("plantilla_id");

-- CreateIndex
CREATE UNIQUE INDEX "poliza_sctr_numero_key" ON "poliza_sctr"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "poliza_sctr_emifast_id_key" ON "poliza_sctr"("emifast_id");

-- CreateIndex
CREATE INDEX "poliza_sctr_empresa_id_idx" ON "poliza_sctr"("empresa_id");

-- CreateIndex
CREATE INDEX "poliza_sctr_estado_idx" ON "poliza_sctr"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "poliza_sctr_id_empresa_id_key" ON "poliza_sctr"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "planilla_trabajador_usuario_id_idx" ON "planilla_trabajador"("usuario_id");

-- CreateIndex
CREATE INDEX "planilla_trabajador_lote_id_idx" ON "planilla_trabajador"("lote_id");

-- CreateIndex
CREATE UNIQUE INDEX "planilla_trabajador_poliza_id_usuario_id_key" ON "planilla_trabajador"("poliza_id", "usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "enlace_activacion_empresa_id_key" ON "enlace_activacion"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "enlace_activacion_codigo_key" ON "enlace_activacion"("codigo");

-- CreateIndex
CREATE INDEX "enlace_activacion_poliza_id_idx" ON "enlace_activacion"("poliza_id");

-- CreateIndex
CREATE UNIQUE INDEX "enlace_activacion_id_empresa_id_key" ON "enlace_activacion"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "activacion_usuario_id_key" ON "activacion"("usuario_id");

-- CreateIndex
CREATE INDEX "activacion_enlace_id_idx" ON "activacion"("enlace_id");

-- CreateIndex
CREATE INDEX "activacion_paso_idx" ON "activacion"("paso");

-- CreateIndex
CREATE INDEX "activacion_correo_idx" ON "activacion"("correo");

-- CreateIndex
CREATE INDEX "solicitud_acceso_empresa_id_idx" ON "solicitud_acceso"("empresa_id");

-- CreateIndex
CREATE INDEX "solicitud_acceso_enlace_id_idx" ON "solicitud_acceso"("enlace_id");

-- CreateIndex
CREATE INDEX "solicitud_acceso_sede_id_idx" ON "solicitud_acceso"("sede_id");

-- CreateIndex
CREATE INDEX "solicitud_acceso_nro_documento_idx" ON "solicitud_acceso"("nro_documento");

-- CreateIndex
CREATE INDEX "solicitud_acceso_estado_idx" ON "solicitud_acceso"("estado");

-- CreateIndex
CREATE INDEX "solicitud_acceso_inclusion_sctr_idx" ON "solicitud_acceso"("inclusion_sctr");

-- CreateIndex
CREATE INDEX "solicitud_acceso_usuario_id_idx" ON "solicitud_acceso"("usuario_id");

-- CreateIndex
CREATE INDEX "solicitud_acceso_resuelto_por_idx" ON "solicitud_acceso"("resuelto_por");

-- CreateIndex
CREATE UNIQUE INDEX "solicitud_acceso_pendiente_key" ON "solicitud_acceso"("empresa_id", "tipo_documento", "nro_documento") WHERE (estado = 'pendiente'::solicitud_estado);

-- CreateIndex
CREATE INDEX "verificacion_correo_empresa_id_idx" ON "verificacion_correo"("empresa_id");

-- CreateIndex
CREATE INDEX "verificacion_correo_nro_documento_idx" ON "verificacion_correo"("nro_documento");

-- CreateIndex
CREATE INDEX "verificacion_correo_creado_en_idx" ON "verificacion_correo"("creado_en");

-- CreateIndex
CREATE INDEX "charla_empresa_id_idx" ON "charla"("empresa_id");

-- CreateIndex
CREATE INDEX "charla_sede_id_idx" ON "charla"("sede_id");

-- CreateIndex
CREATE INDEX "charla_curso_id_idx" ON "charla"("curso_id");

-- CreateIndex
CREATE INDEX "charla_responsable_id_idx" ON "charla"("responsable_id");

-- CreateIndex
CREATE INDEX "charla_estado_idx" ON "charla"("estado");

-- CreateIndex
CREATE INDEX "charla_asistente_usuario_id_idx" ON "charla_asistente"("usuario_id");

-- CreateIndex
CREATE INDEX "charla_asistente_registrado_por_idx" ON "charla_asistente"("registrado_por");

-- CreateIndex
CREATE UNIQUE INDEX "charla_asistente_charla_id_usuario_id_key" ON "charla_asistente"("charla_id", "usuario_id");

-- CreateIndex
CREATE INDEX "sello_cumplimiento_poliza_id_idx" ON "sello_cumplimiento"("poliza_id");

-- CreateIndex
CREATE INDEX "sello_cumplimiento_estado_idx" ON "sello_cumplimiento"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "sello_cumplimiento_empresa_id_poliza_id_key" ON "sello_cumplimiento"("empresa_id", "poliza_id");

-- CreateIndex
CREATE INDEX "sincronizacion_emifast_integracion_id_inicio_idx" ON "sincronizacion_emifast"("integracion_id", "inicio");

-- CreateIndex
CREATE INDEX "sincronizacion_error_sincronizacion_id_idx" ON "sincronizacion_error"("sincronizacion_id");

-- CreateIndex
CREATE INDEX "sincronizacion_error_resuelto_idx" ON "sincronizacion_error"("resuelto");

-- CreateIndex
CREATE UNIQUE INDEX "lote_emifast_idempotency_key_key" ON "lote_emifast"("idempotency_key");

-- CreateIndex
CREATE INDEX "lote_emifast_integracion_id_idx" ON "lote_emifast"("integracion_id");

-- CreateIndex
CREATE INDEX "lote_emifast_empresa_id_idx" ON "lote_emifast"("empresa_id");

-- CreateIndex
CREATE INDEX "lote_emifast_poliza_id_idx" ON "lote_emifast"("poliza_id");

-- CreateIndex
CREATE INDEX "lote_emifast_estado_idx" ON "lote_emifast"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "envio_mensaje_automatizacion_id_referencia_id_key" ON "envio_mensaje"("automatizacion_id", "referencia_id") WHERE (automatizacion_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "plantilla_mensaje_clave_canal_key" ON "plantilla_mensaje"("clave", "canal");

-- CreateIndex
CREATE UNIQUE INDEX "sede_id_empresa_id_key" ON "sede"("id", "empresa_id");

-- AddForeignKey
ALTER TABLE "envio_mensaje" ADD CONSTRAINT "envio_mensaje_automatizacion_id_fkey" FOREIGN KEY ("automatizacion_id") REFERENCES "automatizacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ruta" ADD CONSTRAINT "ruta_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ruta_curso" ADD CONSTRAINT "ruta_curso_ruta_id_fkey" FOREIGN KEY ("ruta_id") REFERENCES "ruta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ruta_curso" ADD CONSTRAINT "ruta_curso_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ruta_curso" ADD CONSTRAINT "ruta_curso_prerrequisito_curso_id_fkey" FOREIGN KEY ("prerrequisito_curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ruta_asignacion" ADD CONSTRAINT "ruta_asignacion_ruta_id_fkey" FOREIGN KEY ("ruta_id") REFERENCES "ruta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categoria_evaluacion" ADD CONSTRAINT "categoria_evaluacion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encuesta" ADD CONSTRAINT "encuesta_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pregunta_encuesta" ADD CONSTRAINT "pregunta_encuesta_encuesta_id_fkey" FOREIGN KEY ("encuesta_id") REFERENCES "encuesta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pregunta_encuesta" ADD CONSTRAINT "pregunta_encuesta_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categoria_evaluacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_encuesta" ADD CONSTRAINT "envio_encuesta_encuesta_id_fkey" FOREIGN KEY ("encuesta_id") REFERENCES "encuesta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_encuesta" ADD CONSTRAINT "envio_encuesta_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envio_encuesta" ADD CONSTRAINT "envio_encuesta_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "respuesta_encuesta" ADD CONSTRAINT "respuesta_encuesta_envio_id_fkey" FOREIGN KEY ("envio_id") REFERENCES "envio_encuesta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "respuesta_item" ADD CONSTRAINT "respuesta_item_respuesta_id_fkey" FOREIGN KEY ("respuesta_id") REFERENCES "respuesta_encuesta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "respuesta_item" ADD CONSTRAINT "respuesta_item_pregunta_id_fkey" FOREIGN KEY ("pregunta_id") REFERENCES "pregunta_encuesta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automatizacion" ADD CONSTRAINT "automatizacion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automatizacion" ADD CONSTRAINT "automatizacion_plantilla_id_fkey" FOREIGN KEY ("plantilla_id") REFERENCES "plantilla_mensaje"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "poliza_sctr" ADD CONSTRAINT "poliza_sctr_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planilla_trabajador" ADD CONSTRAINT "planilla_trabajador_poliza_id_fkey" FOREIGN KEY ("poliza_id") REFERENCES "poliza_sctr"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planilla_trabajador" ADD CONSTRAINT "planilla_trabajador_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planilla_trabajador" ADD CONSTRAINT "planilla_trabajador_lote_id_fkey" FOREIGN KEY ("lote_id") REFERENCES "lote_emifast"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enlace_activacion" ADD CONSTRAINT "enlace_activacion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enlace_activacion" ADD CONSTRAINT "enlace_activacion_poliza_id_empresa_id_fkey" FOREIGN KEY ("poliza_id", "empresa_id") REFERENCES "poliza_sctr"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "activacion" ADD CONSTRAINT "activacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activacion" ADD CONSTRAINT "activacion_enlace_id_fkey" FOREIGN KEY ("enlace_id") REFERENCES "enlace_activacion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud_acceso" ADD CONSTRAINT "solicitud_acceso_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud_acceso" ADD CONSTRAINT "solicitud_acceso_enlace_id_empresa_id_fkey" FOREIGN KEY ("enlace_id", "empresa_id") REFERENCES "enlace_activacion"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitud_acceso" ADD CONSTRAINT "solicitud_acceso_sede_id_empresa_id_fkey" FOREIGN KEY ("sede_id", "empresa_id") REFERENCES "sede"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "solicitud_acceso" ADD CONSTRAINT "solicitud_acceso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitud_acceso" ADD CONSTRAINT "solicitud_acceso_resuelto_por_fkey" FOREIGN KEY ("resuelto_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verificacion_correo" ADD CONSTRAINT "verificacion_correo_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charla" ADD CONSTRAINT "charla_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charla" ADD CONSTRAINT "charla_sede_id_empresa_id_fkey" FOREIGN KEY ("sede_id", "empresa_id") REFERENCES "sede"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "charla" ADD CONSTRAINT "charla_responsable_id_empresa_id_fkey" FOREIGN KEY ("responsable_id", "empresa_id") REFERENCES "usuario"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "charla" ADD CONSTRAINT "charla_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "curso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charla_asistente" ADD CONSTRAINT "charla_asistente_charla_id_fkey" FOREIGN KEY ("charla_id") REFERENCES "charla"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charla_asistente" ADD CONSTRAINT "charla_asistente_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charla_asistente" ADD CONSTRAINT "charla_asistente_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sello_cumplimiento" ADD CONSTRAINT "sello_cumplimiento_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sello_cumplimiento" ADD CONSTRAINT "sello_cumplimiento_poliza_id_empresa_id_fkey" FOREIGN KEY ("poliza_id", "empresa_id") REFERENCES "poliza_sctr"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sincronizacion_emifast" ADD CONSTRAINT "sincronizacion_emifast_integracion_id_fkey" FOREIGN KEY ("integracion_id") REFERENCES "integracion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sincronizacion_error" ADD CONSTRAINT "sincronizacion_error_sincronizacion_id_fkey" FOREIGN KEY ("sincronizacion_id") REFERENCES "sincronizacion_emifast"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_emifast" ADD CONSTRAINT "lote_emifast_integracion_id_fkey" FOREIGN KEY ("integracion_id") REFERENCES "integracion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_emifast" ADD CONSTRAINT "lote_emifast_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lote_emifast" ADD CONSTRAINT "lote_emifast_poliza_id_empresa_id_fkey" FOREIGN KEY ("poliza_id", "empresa_id") REFERENCES "poliza_sctr"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ===========================================================================
-- 2. Reglas que Prisma no expresa
-- ===========================================================================

-- RN-RUT-01: orden desde 1. RN-RUT-04: un curso no es su propio prerrequisito (que sea un curso
-- anterior de la ruta lo valida la API con 422, P-109 #208). P-110 (#209): plazo positivo.
ALTER TABLE "ruta_curso" ADD CONSTRAINT "ruta_curso_orden_rango" CHECK ("orden" >= 1);
ALTER TABLE "ruta_curso" ADD CONSTRAINT "ruta_curso_prerrequisito_distinto"
    CHECK ("prerrequisito_curso_id" IS NULL OR "prerrequisito_curso_id" <> "curso_id");
ALTER TABLE "ruta_asignacion" ADD CONSTRAINT "ruta_asignacion_plazo_dias_rango"
    CHECK ("plazo_dias" IS NULL OR "plazo_dias" >= 1);

-- RN-ENC-02: nombre único por empresa, sin mayúsculas ni tildes (como RN-ORG-04).
CREATE UNIQUE INDEX "categoria_evaluacion_empresa_id_nombre_key"
    ON "categoria_evaluacion"("empresa_id", lower("public"."sin_tildes"("nombre")));

-- RN-ENC-04: uno o varios disparadores; al menos un canal. RN-ENC-07: recordatorio a los 2, 3 o 5
-- días o ninguno. RN-ENC-06: vigencia positiva (15 por defecto).
ALTER TABLE "encuesta" ADD CONSTRAINT "encuesta_disparadores_no_vacio" CHECK (cardinality("disparadores") >= 1);
ALTER TABLE "encuesta" ADD CONSTRAINT "encuesta_canales_no_vacio" CHECK (cardinality("canales") >= 1);
ALTER TABLE "encuesta" ADD CONSTRAINT "encuesta_recordatorio_dias_valido"
    CHECK ("recordatorio_dias" IS NULL OR "recordatorio_dias" IN (2, 3, 5));
ALTER TABLE "encuesta" ADD CONSTRAINT "encuesta_vigencia_enlace_dias_rango" CHECK ("vigencia_enlace_dias" >= 1);

-- RN-ENC-06 (P-114, #213): SHA-256 en hexadecimal, como token_acceso.
ALTER TABLE "envio_encuesta" ADD CONSTRAINT "envio_encuesta_token_hash_formato"
    CHECK ("token_hash" ~ '^[0-9a-f]{64}$');

-- RN-ENC-06 y RN-ENC-08: el valor está entre 0 y 10; el rango de cada tipo lo valida la API.
ALTER TABLE "respuesta_item" ADD CONSTRAINT "respuesta_item_valor_rango" CHECK ("valor" BETWEEN 0 AND 10);

-- P-112 (#211): desfase de 0 a 90 días, obligatorio de 1 a 90 en los eventos con anticipación.
ALTER TABLE "automatizacion" ADD CONSTRAINT "automatizacion_dias_rango"
    CHECK ("dias" IS NULL OR "dias" BETWEEN 0 AND 90);
ALTER TABLE "automatizacion" ADD CONSTRAINT "automatizacion_dias_obligatorios"
    CHECK ("evento" NOT IN ('curso_por_vencer', 'certificado_por_vencer', 'inactividad')
           OR ("dias" IS NOT NULL AND "dias" >= 1));

-- RN-ACT-02: vigencia válida. RN-ACT-13: denominador no negativo.
ALTER TABLE "poliza_sctr" ADD CONSTRAINT "poliza_sctr_vigencia_valida" CHECK ("vigencia_hasta" >= "vigencia_desde");
ALTER TABLE "poliza_sctr" ADD CONSTRAINT "poliza_sctr_trabajadores_planilla_rango" CHECK ("trabajadores_planilla" >= 0);

ALTER TABLE "planilla_trabajador" ADD CONSTRAINT "planilla_trabajador_baja_valida"
    CHECK ("baja_en" IS NULL OR "baja_en" >= "alta_en");

-- RN-ACT-02: código corto A-Z0-9-, de 3 a 20 caracteres. Único: enlace_activacion_codigo_key; uno por
-- empresa: enlace_activacion_empresa_id_key (decisión #35).
ALTER TABLE "enlace_activacion" ADD CONSTRAINT "enlace_activacion_codigo_formato"
    CHECK ("codigo" ~ '^[A-Z0-9-]{3,20}$');
ALTER TABLE "enlace_activacion" ADD CONSTRAINT "enlace_activacion_escaneos_rango" CHECK ("escaneos" >= 0);

-- RN-ACT-04 y RN-ACT-06: intentos y reenvíos. Correos en minúscula (convenciones, sección 2).
ALTER TABLE "activacion" ADD CONSTRAINT "activacion_intentos_identidad_rango" CHECK ("intentos_identidad" BETWEEN 0 AND 3);
ALTER TABLE "activacion" ADD CONSTRAINT "activacion_otp_intentos_rango" CHECK ("otp_intentos" BETWEEN 0 AND 3);
ALTER TABLE "activacion" ADD CONSTRAINT "activacion_otp_reenvios_rango" CHECK ("otp_reenvios" >= 0);
ALTER TABLE "activacion" ADD CONSTRAINT "activacion_correo_minuscula" CHECK ("correo" = lower("correo"));

ALTER TABLE "solicitud_acceso" ADD CONSTRAINT "solicitud_acceso_correo_minuscula" CHECK ("correo" = lower("correo"));

ALTER TABLE "verificacion_correo" ADD CONSTRAINT "verificacion_correo_correo_minuscula" CHECK ("correo" = lower("correo"));
ALTER TABLE "verificacion_correo" ADD CONSTRAINT "verificacion_correo_otp_intentos_rango" CHECK ("otp_intentos" BETWEEN 0 AND 3);

-- RN-ACT-12: duración de 5 a 240 minutos. Único (charla_id, usuario_id): charla_asistente_charla_id_usuario_id_key.
ALTER TABLE "charla" ADD CONSTRAINT "charla_duracion_min_rango" CHECK ("duracion_min" BETWEEN 5 AND 240);

-- RN-ACT-13 y RN-ACT-14: porcentaje de 0 a 100 y días seguidos bajo el umbral.
ALTER TABLE "sello_cumplimiento" ADD CONSTRAINT "sello_cumplimiento_pct_activacion_rango" CHECK ("pct_activacion" BETWEEN 0 AND 100);
ALTER TABLE "sello_cumplimiento" ADD CONSTRAINT "sello_cumplimiento_dias_bajo_umbral_rango" CHECK ("dias_bajo_umbral" >= 0);

-- RN-INT-18: lotes de hasta 1,000 registros (la API responde 413 antes). Contadores no negativos.
ALTER TABLE "lote_emifast" ADD CONSTRAINT "lote_emifast_recibidos_rango" CHECK ("recibidos" BETWEEN 0 AND 1000);
ALTER TABLE "lote_emifast" ADD CONSTRAINT "lote_emifast_contadores_rango"
    CHECK ("creados" >= 0 AND "actualizados" >= 0 AND "matriculas" >= 0);
ALTER TABLE "sincronizacion_emifast" ADD CONSTRAINT "sincronizacion_emifast_contadores_rango"
    CHECK ("empresas" >= 0 AND "altas" >= 0 AND "bajas" >= 0 AND "certificados_enviados" >= 0 AND "errores" >= 0);

-- ===========================================================================
-- 3. Coherencia entre empresas
-- ===========================================================================
-- Lo que no cubre una FK compuesta: la fila hija y la persona o el catálogo que nombra son de la misma
-- empresa. Los triggers corren con los permisos de quien escribe: si la RLS oculta el padre, no lo
-- encuentran y rechazan la fila (falla cerrado). Errores 23514, como recertificacion_coherente.

-- Ruta: sus cursos son del catálogo general o de la empresa de la ruta.
CREATE FUNCTION "public"."ruta_curso_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."ruta" r JOIN "public"."curso" c ON c."id" = NEW."curso_id"
        WHERE r."id" = NEW."ruta_id" AND (c."empresa_id" IS NULL OR c."empresa_id" = r."empresa_id")
    ) OR (NEW."prerrequisito_curso_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."ruta" r JOIN "public"."curso" c ON c."id" = NEW."prerrequisito_curso_id"
        WHERE r."id" = NEW."ruta_id" AND (c."empresa_id" IS NULL OR c."empresa_id" = r."empresa_id")
    )) THEN
        RAISE EXCEPTION 'El curso de la ruta debe ser del catálogo general o de la empresa de la ruta (RN-RUT-01)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "ruta_curso_coherente"
    BEFORE INSERT OR UPDATE OF "ruta_id", "curso_id", "prerrequisito_curso_id" ON "ruta_curso"
    FOR EACH ROW EXECUTE FUNCTION "public"."ruta_curso_coherente"();

-- Asignación: el puesto, el área, la sede o la persona son de la empresa de la ruta (RN-RUT-02).
CREATE FUNCTION "public"."ruta_asignacion_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_empresa uuid;
    v_ok boolean;
BEGIN
    SELECT r."empresa_id" INTO v_empresa FROM "public"."ruta" r WHERE r."id" = NEW."ruta_id";
    v_ok := CASE NEW."tipo"
        WHEN 'puesto' THEN EXISTS (SELECT 1 FROM "public"."puesto" x WHERE x."id" = NEW."objetivo_id" AND x."empresa_id" = v_empresa)
        WHEN 'area' THEN EXISTS (SELECT 1 FROM "public"."area" x WHERE x."id" = NEW."objetivo_id" AND x."empresa_id" = v_empresa)
        WHEN 'sede' THEN EXISTS (SELECT 1 FROM "public"."sede" x WHERE x."id" = NEW."objetivo_id" AND x."empresa_id" = v_empresa)
        WHEN 'usuario' THEN EXISTS (SELECT 1 FROM "public"."usuario" x WHERE x."id" = NEW."objetivo_id" AND x."empresa_id" = v_empresa)
    END;
    IF v_empresa IS NULL OR NOT coalesce(v_ok, false) THEN
        RAISE EXCEPTION 'El objetivo de la asignación debe ser un % de la empresa de la ruta (RN-RUT-02)', NEW."tipo"
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "ruta_asignacion_coherente"
    BEFORE INSERT OR UPDATE OF "ruta_id", "tipo", "objetivo_id" ON "ruta_asignacion"
    FOR EACH ROW EXECUTE FUNCTION "public"."ruta_asignacion_coherente"();

-- Encuesta: la categoría de la pregunta es de la empresa de la encuesta (RN-ENC-01).
CREATE FUNCTION "public"."pregunta_encuesta_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."encuesta" e JOIN "public"."categoria_evaluacion" c ON c."id" = NEW."categoria_id"
        WHERE e."id" = NEW."encuesta_id" AND c."empresa_id" = e."empresa_id"
    ) THEN
        RAISE EXCEPTION 'La categoría de la pregunta debe ser de la empresa de la encuesta (RN-ENC-01)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "pregunta_encuesta_coherente"
    BEFORE INSERT OR UPDATE OF "encuesta_id", "categoria_id" ON "pregunta_encuesta"
    FOR EACH ROW EXECUTE FUNCTION "public"."pregunta_encuesta_coherente"();

-- Envío: el trabajador es de la empresa de la encuesta (RN-ENC-05).
CREATE FUNCTION "public"."envio_encuesta_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."encuesta" e JOIN "public"."usuario" u ON u."id" = NEW."usuario_id"
        WHERE e."id" = NEW."encuesta_id" AND u."empresa_id" = e."empresa_id"
    ) THEN
        RAISE EXCEPTION 'El trabajador del envío debe ser de la empresa de la encuesta (RN-ENC-05)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "envio_encuesta_coherente"
    BEFORE INSERT OR UPDATE OF "encuesta_id", "usuario_id" ON "envio_encuesta"
    FOR EACH ROW EXECUTE FUNCTION "public"."envio_encuesta_coherente"();

-- Respuesta: cada valor es de una pregunta de la encuesta con la que se creó el envío (RN-ENC-03,
-- P-115 #214).
CREATE FUNCTION "public"."respuesta_item_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "public"."respuesta_encuesta" r
        JOIN "public"."envio_encuesta" e ON e."id" = r."envio_id"
        JOIN "public"."pregunta_encuesta" p ON p."id" = NEW."pregunta_id"
        WHERE r."id" = NEW."respuesta_id" AND p."encuesta_id" = e."encuesta_id"
    ) THEN
        RAISE EXCEPTION 'La pregunta debe ser de la encuesta del envío (RN-ENC-03)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "respuesta_item_coherente"
    BEFORE INSERT OR UPDATE OF "respuesta_id", "pregunta_id" ON "respuesta_item"
    FOR EACH ROW EXECUTE FUNCTION "public"."respuesta_item_coherente"();

-- Planilla: el trabajador es de la empresa de la póliza (RN-INT-18, decisión #34).
CREATE FUNCTION "public"."planilla_trabajador_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."poliza_sctr" p JOIN "public"."usuario" u ON u."id" = NEW."usuario_id"
        WHERE p."id" = NEW."poliza_id" AND u."empresa_id" = p."empresa_id"
    ) OR (NEW."lote_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."poliza_sctr" p JOIN "public"."lote_emifast" l ON l."id" = NEW."lote_id"
        WHERE p."id" = NEW."poliza_id" AND l."empresa_id" = p."empresa_id"
    )) THEN
        RAISE EXCEPTION 'El trabajador y el lote de la planilla deben ser de la empresa de la póliza (RN-INT-18)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "planilla_trabajador_coherente"
    BEFORE INSERT OR UPDATE OF "poliza_id", "usuario_id", "lote_id" ON "planilla_trabajador"
    FOR EACH ROW EXECUTE FUNCTION "public"."planilla_trabajador_coherente"();

-- Activación: el trabajador es de la empresa del enlace (RN-ACT-03, decisión #35).
CREATE FUNCTION "public"."activacion_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."enlace_activacion" e JOIN "public"."usuario" u ON u."id" = NEW."usuario_id"
        WHERE e."id" = NEW."enlace_id" AND u."empresa_id" = e."empresa_id"
    ) THEN
        RAISE EXCEPTION 'El trabajador de la activación debe ser de la empresa del enlace (RN-ACT-03)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "activacion_coherente"
    BEFORE INSERT OR UPDATE OF "usuario_id", "enlace_id" ON "activacion"
    FOR EACH ROW EXECUTE FUNCTION "public"."activacion_coherente"();

-- Solicitud: el usuario creado al aprobar es de la empresa de la solicitud (RN-ACT-10).
CREATE FUNCTION "public"."solicitud_acceso_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW."usuario_id" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "public"."usuario" u WHERE u."id" = NEW."usuario_id" AND u."empresa_id" = NEW."empresa_id"
    ) THEN
        RAISE EXCEPTION 'El usuario de la solicitud debe ser de su empresa (RN-ACT-10)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "solicitud_acceso_coherente"
    BEFORE INSERT OR UPDATE OF "empresa_id", "usuario_id" ON "solicitud_acceso"
    FOR EACH ROW EXECUTE FUNCTION "public"."solicitud_acceso_coherente"();

-- Charla: el curso es del catálogo general o de la empresa (RN-ACT-12).
CREATE FUNCTION "public"."charla_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."curso" c
        WHERE c."id" = NEW."curso_id" AND (c."empresa_id" IS NULL OR c."empresa_id" = NEW."empresa_id")
    ) THEN
        RAISE EXCEPTION 'El curso de la charla debe ser del catálogo general o de su empresa (RN-ACT-12)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "charla_coherente"
    BEFORE INSERT OR UPDATE OF "empresa_id", "curso_id" ON "charla"
    FOR EACH ROW EXECUTE FUNCTION "public"."charla_coherente"();

-- Asistente: el trabajador y quien lo registra son de la empresa de la charla (RN-ACT-12).
CREATE FUNCTION "public"."charla_asistente_coherente"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."charla" c
        JOIN "public"."usuario" u ON u."id" = NEW."usuario_id"
        JOIN "public"."usuario" r ON r."id" = NEW."registrado_por"
        WHERE c."id" = NEW."charla_id" AND u."empresa_id" = c."empresa_id" AND r."empresa_id" = c."empresa_id"
    ) THEN
        RAISE EXCEPTION 'El asistente y quien lo registra deben ser de la empresa de la charla (RN-ACT-12)'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER "charla_asistente_coherente"
    BEFORE INSERT OR UPDATE OF "charla_id", "usuario_id", "registrado_por" ON "charla_asistente"
    FOR EACH ROW EXECUTE FUNCTION "public"."charla_asistente_coherente"();

-- ===========================================================================
-- 4. Row Level Security (#52)
-- ===========================================================================
-- Como en las etapas 0 a 2, la base aísla por empresa y por aseguradora, y los jobs entre empresas
-- (activación de las 02:00, sello, seguimiento del lunes, retorno a Emifast, encuestas y
-- automatizaciones) usan el contexto del sistema (nivel «todo»). Esta etapa suma al contexto de
-- `ejecutarConAlcance` (packages/db/src/alcance.ts) cuatro valores opcionales que solo leen las
-- políticas de las tablas nuevas; las de las etapas anteriores no cambian:
-- - app.sedes: sedes del supervisor (alcance «sede», decisión #58). En Activación (activacion,
--   solicitud_acceso, charla y charla_asistente) solo ve lo de sus sedes.
-- - app.propio: alcance «propio» del trabajador. En sus envíos de encuesta (y su activación) solo ve
--   lo suyo; las respuestas son privadas (RN-ENC-11).
-- - app.integracion_id: contexto de la API de Emifast (nivel «aseguradora» con la aseguradora de su
--   integración, decisión #133). Solo él, el superadmin y el sistema ven lote_emifast,
--   sincronizacion_emifast y sincronizacion_error; el admin de aseguradora, no.
-- - app.camino = 'publico': pasos públicos de la activación, con la empresa del enlace. Es el único
--   contexto de empresa que ve verificacion_correo (P-124, #224).

GRANT SELECT, INSERT, UPDATE, DELETE ON
    "ruta", "ruta_curso", "ruta_asignacion", "categoria_evaluacion", "encuesta", "pregunta_encuesta",
    "envio_encuesta", "respuesta_encuesta", "respuesta_item", "automatizacion", "poliza_sctr",
    "planilla_trabajador", "enlace_activacion", "activacion", "solicitud_acceso",
    "verificacion_correo", "charla", "charla_asistente", "sello_cumplimiento",
    "sincronizacion_emifast", "sincronizacion_error", "lote_emifast"
TO novit_app;

-- Contexto adicional. Un valor ausente o vacío no restringe nada (las etapas anteriores no lo fijan).
CREATE FUNCTION "public"."rls_sedes"() RETURNS uuid[]
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT CASE WHEN coalesce(current_setting('app.sedes', true), '') = '' THEN NULL
                      ELSE string_to_array(current_setting('app.sedes', true), ',')::uuid[] END $$;

CREATE FUNCTION "public"."rls_propio"() RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT coalesce(current_setting('app.propio', true), '') = 'true' $$;

CREATE FUNCTION "public"."rls_integracion_id"() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT nullif(current_setting('app.integracion_id', true), '')::uuid $$;

CREATE FUNCTION "public"."rls_camino_publico"() RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT coalesce(current_setting('app.camino', true), '') = 'publico' $$;

-- ¿La sede está entre las del supervisor? Sin sedes en el contexto, sí. Una sede nula, no.
CREATE FUNCTION "public"."rls_sede_en_alcance"(p_sede_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT "public"."rls_sedes"() IS NULL OR coalesce(p_sede_id = ANY ("public"."rls_sedes"()), false) $$;

-- «Lo propio»: sin alcance propio, cualquiera de la empresa; con él, solo la persona de la sesión.
CREATE FUNCTION "public"."rls_propio_de"(p_usuario_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT NOT "public"."rls_propio"() OR p_usuario_id = "public"."rls_usuario_id"() $$;

-- La integración es visible para el sistema y el superadmin, y para el contexto de la API de Emifast
-- solo si es la suya y es de su aseguradora (decisión #133). integracion solo la ve «todo», por eso
-- esta comprobación corre con los permisos del dueño; no devuelve nada más que el booleano.
CREATE FUNCTION "public"."rls_integracion_en_alcance"(p_integracion_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT CASE "public"."rls_nivel"()
        WHEN 'todo' THEN true
        WHEN 'aseguradora' THEN p_integracion_id = "public"."rls_integracion_id"() AND EXISTS (
            SELECT 1 FROM "public"."integracion" i
            WHERE i."id" = p_integracion_id AND i."tipo" = 'emifast'
              AND i."aseguradora_id" = "public"."rls_aseguradora_id"())
        ELSE false
    END
    $$;
REVOKE ALL ON FUNCTION "public"."rls_integracion_en_alcance"(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."rls_integracion_en_alcance"(uuid) TO novit_app;

-- Hijas sin empresa_id: heredan el alcance del padre (pasan por la RLS del padre).
CREATE FUNCTION "public"."rls_ruta_visible"(p_ruta_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."ruta" r WHERE r."id" = p_ruta_id) $$;
CREATE FUNCTION "public"."rls_encuesta_visible"(p_encuesta_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."encuesta" e WHERE e."id" = p_encuesta_id) $$;
CREATE FUNCTION "public"."rls_categoria_evaluacion_visible"(p_categoria_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."categoria_evaluacion" c WHERE c."id" = p_categoria_id) $$;
CREATE FUNCTION "public"."rls_envio_encuesta_visible"(p_envio_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."envio_encuesta" e WHERE e."id" = p_envio_id) $$;
CREATE FUNCTION "public"."rls_respuesta_encuesta_visible"(p_respuesta_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."respuesta_encuesta" r WHERE r."id" = p_respuesta_id) $$;
CREATE FUNCTION "public"."rls_poliza_visible"(p_poliza_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."poliza_sctr" p WHERE p."id" = p_poliza_id) $$;
CREATE FUNCTION "public"."rls_enlace_visible"(p_enlace_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."enlace_activacion" e WHERE e."id" = p_enlace_id) $$;
CREATE FUNCTION "public"."rls_charla_visible"(p_charla_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."charla" c WHERE c."id" = p_charla_id) $$;
CREATE FUNCTION "public"."rls_sincronizacion_visible"(p_sincronizacion_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$ SELECT EXISTS (SELECT 1 FROM "public"."sincronizacion_emifast" s WHERE s."id" = p_sincronizacion_id) $$;
-- El usuario está a la vista y, si el contexto trae sedes, es de una de ellas (decisión #58).
CREATE FUNCTION "public"."rls_usuario_en_sedes"(p_usuario_id uuid) RETURNS boolean
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT EXISTS (SELECT 1 FROM "public"."usuario" u
                   WHERE u."id" = p_usuario_id AND "public"."rls_sede_en_alcance"(u."sede_id"))
    $$;

ALTER TABLE "ruta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ruta_curso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ruta_asignacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "categoria_evaluacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encuesta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pregunta_encuesta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "envio_encuesta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "respuesta_encuesta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "respuesta_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "automatizacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "poliza_sctr" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planilla_trabajador" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "enlace_activacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "activacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "solicitud_acceso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "verificacion_correo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "charla" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "charla_asistente" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sello_cumplimiento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sincronizacion_emifast" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sincronizacion_error" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "lote_emifast" ENABLE ROW LEVEL SECURITY;

-- Rutas (HU-A07, HU-T11): por empresa; sus cursos deben estar a la vista de quien escribe.
CREATE POLICY "ruta_alcance" ON "ruta" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "ruta_curso_alcance" ON "ruta_curso" FOR ALL TO novit_app
    USING ("public"."rls_ruta_visible"("ruta_id"))
    WITH CHECK ("public"."rls_ruta_visible"("ruta_id")
                AND "public"."rls_curso_visible"("curso_id")
                AND ("prerrequisito_curso_id" IS NULL OR "public"."rls_curso_visible"("prerrequisito_curso_id")));
CREATE POLICY "ruta_asignacion_alcance" ON "ruta_asignacion" FOR ALL TO novit_app
    USING ("public"."rls_ruta_visible"("ruta_id"))
    WITH CHECK ("public"."rls_ruta_visible"("ruta_id"));

-- Encuestas (HU-A11, HU-T07): por empresa. Los envíos, sus respuestas y sus valores heredan de la
-- encuesta y, con alcance propio, son solo del trabajador de la sesión.
CREATE POLICY "categoria_evaluacion_alcance" ON "categoria_evaluacion" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "encuesta_alcance" ON "encuesta" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "pregunta_encuesta_alcance" ON "pregunta_encuesta" FOR ALL TO novit_app
    USING ("public"."rls_encuesta_visible"("encuesta_id"))
    WITH CHECK ("public"."rls_encuesta_visible"("encuesta_id")
                AND "public"."rls_categoria_evaluacion_visible"("categoria_id"));
CREATE POLICY "envio_encuesta_alcance" ON "envio_encuesta" FOR ALL TO novit_app
    USING ("public"."rls_encuesta_visible"("encuesta_id") AND "public"."rls_propio_de"("usuario_id"))
    WITH CHECK ("public"."rls_encuesta_visible"("encuesta_id") AND "public"."rls_propio_de"("usuario_id")
                AND "public"."rls_usuario_visible"("usuario_id")
                AND "public"."rls_curso_visible"("curso_id"));
CREATE POLICY "respuesta_encuesta_alcance" ON "respuesta_encuesta" FOR ALL TO novit_app
    USING ("public"."rls_envio_encuesta_visible"("envio_id"))
    WITH CHECK ("public"."rls_envio_encuesta_visible"("envio_id"));
CREATE POLICY "respuesta_item_alcance" ON "respuesta_item" FOR ALL TO novit_app
    USING ("public"."rls_respuesta_encuesta_visible"("respuesta_id"))
    WITH CHECK ("public"."rls_respuesta_encuesta_visible"("respuesta_id"));

-- Automatizaciones (HU-A08): por empresa. Las plantillas las lee cualquier contexto (etapa 2).
CREATE POLICY "automatizacion_alcance" ON "automatizacion" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));

-- Activación (HU-T14, HU-A14, HU-S05): pólizas, enlace y sello por empresa; la planilla hereda de la
-- póliza. La activación, las solicitudes, las charlas y sus asistentes, además, por las sedes del
-- supervisor (decisión #58).
CREATE POLICY "poliza_sctr_alcance" ON "poliza_sctr" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "planilla_trabajador_alcance" ON "planilla_trabajador" FOR ALL TO novit_app
    USING ("public"."rls_poliza_visible"("poliza_id"))
    WITH CHECK ("public"."rls_poliza_visible"("poliza_id") AND "public"."rls_usuario_visible"("usuario_id"));
CREATE POLICY "enlace_activacion_alcance" ON "enlace_activacion" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));
CREATE POLICY "activacion_alcance" ON "activacion" FOR ALL TO novit_app
    USING ("public"."rls_usuario_en_sedes"("usuario_id") AND "public"."rls_propio_de"("usuario_id"))
    WITH CHECK ("public"."rls_usuario_en_sedes"("usuario_id") AND "public"."rls_propio_de"("usuario_id")
                AND "public"."rls_enlace_visible"("enlace_id"));
CREATE POLICY "solicitud_acceso_alcance" ON "solicitud_acceso" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id") AND "public"."rls_sede_en_alcance"("sede_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id") AND "public"."rls_sede_en_alcance"("sede_id"));
CREATE POLICY "charla_alcance" ON "charla" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id") AND "public"."rls_sede_en_alcance"("sede_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id") AND "public"."rls_sede_en_alcance"("sede_id")
                AND "public"."rls_curso_visible"("curso_id"));
CREATE POLICY "charla_asistente_alcance" ON "charla_asistente" FOR ALL TO novit_app
    USING ("public"."rls_charla_visible"("charla_id"))
    WITH CHECK ("public"."rls_charla_visible"("charla_id") AND "public"."rls_usuario_visible"("usuario_id"));
CREATE POLICY "sello_cumplimiento_alcance" ON "sello_cumplimiento" FOR ALL TO novit_app
    USING ("public"."rls_empresa_en_alcance"("empresa_id"))
    WITH CHECK ("public"."rls_empresa_en_alcance"("empresa_id"));

-- Verificación del correo de la solicitud (P-124, #224): solo el camino público, con la empresa del
-- enlace, y el sistema (borrado a los 7 días). El admin de la empresa no la ve.
CREATE POLICY "verificacion_correo_camino_publico" ON "verificacion_correo" FOR ALL TO novit_app
    USING ("public"."rls_nivel"() = 'todo'
           OR ("public"."rls_camino_publico"() AND "public"."rls_empresa_en_alcance"("empresa_id")))
    WITH CHECK ("public"."rls_nivel"() = 'todo'
                OR ("public"."rls_camino_publico"() AND "public"."rls_empresa_en_alcance"("empresa_id")));

-- Emifast (HU-E01, HU-S04): superadmin, sistema y el contexto de la API de Emifast de esa integración.
-- Un lote con empresa además exige que la empresa esté en su alcance (su aseguradora).
CREATE POLICY "sincronizacion_emifast_alcance" ON "sincronizacion_emifast" FOR ALL TO novit_app
    USING ("public"."rls_integracion_en_alcance"("integracion_id"))
    WITH CHECK ("public"."rls_integracion_en_alcance"("integracion_id"));
CREATE POLICY "sincronizacion_error_alcance" ON "sincronizacion_error" FOR ALL TO novit_app
    USING ("public"."rls_sincronizacion_visible"("sincronizacion_id"))
    WITH CHECK ("public"."rls_sincronizacion_visible"("sincronizacion_id"));
CREATE POLICY "lote_emifast_alcance" ON "lote_emifast" FOR ALL TO novit_app
    USING ("public"."rls_integracion_en_alcance"("integracion_id")
           AND ("empresa_id" IS NULL OR "public"."rls_empresa_en_alcance"("empresa_id")))
    WITH CHECK ("public"."rls_integracion_en_alcance"("integracion_id")
                AND ("empresa_id" IS NULL OR "public"."rls_empresa_en_alcance"("empresa_id")));

-- ===========================================================================
-- 5. Caminos públicos sin sesión
-- ===========================================================================
-- Sin sesión, novit_app no ve ninguna fila. Estas funciones corren con los permisos de su dueño
-- (quien corre las migraciones, que no está sujeto a la RLS) y hacen una sola consulta acotada: un
-- código, un documento o un token exacto, nunca una búsqueda parcial. Devuelven solo lo que necesita
-- el paso: nada de documentos, correos, hashes ni datos de otros trabajadores. Los límites por IP y
-- los tiempos constantes los aplica la API (RN-ACT-03). Después de identificar el enlace, los pasos
-- públicos que escriben (activacion, verificacion_correo, solicitud_acceso) corren con el contexto
-- de la empresa del enlace y app.camino = 'publico'.

-- RN-ACT-03: «JUAN A. Q. M.»: el primer nombre en mayúsculas y las iniciales del resto, con la misma
-- regla que enmascararNombre de @novit/reglas.
CREATE FUNCTION "public"."enmascarar_nombre"(p_nombres text, p_paterno text, p_materno text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path = pg_catalog, pg_temp
    AS $$
    WITH partes AS (
        SELECT p, n FROM unnest(regexp_split_to_array(
            btrim(concat_ws(' ', p_nombres, p_paterno, p_materno)), '\s+')) WITH ORDINALITY AS t(p, n)
        WHERE p <> ''
    )
    SELECT string_agg(CASE WHEN n = 1 THEN upper(p COLLATE "und-x-icu")
                           ELSE upper(left(p, 1) COLLATE "und-x-icu") || '.' END, ' ' ORDER BY n)
    FROM partes
    $$;

-- RN-ACT-04: el apellido sin tildes, mayúsculas ni espacios dobles (como normalizarApellido).
CREATE FUNCTION "public"."normalizar_apellido"(p_texto text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    SET search_path = pg_catalog, pg_temp
    AS $$ SELECT lower("public"."sin_tildes"(regexp_replace(btrim(p_texto), '\s+', ' ', 'g')) COLLATE "und-x-icu") $$;

-- GET /public/activacion/{codigo} (RN-ACT-02): empresa, póliza vigente y si el enlace activa cuentas
-- hoy (hora de Lima). Durante un hueco entre pólizas activo = false (decisión #35).
CREATE FUNCTION "public"."activacion_enlace"(p_codigo text)
    RETURNS TABLE (
        "enlace_id" uuid,
        "empresa_id" uuid,
        "codigo" varchar,
        "empresa" varchar,
        "nombre_portal" varchar,
        "logo_url" text,
        "poliza_numero" varchar,
        "vigencia_hasta" date,
        "activo" boolean
    )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT e."id", e."empresa_id", e."codigo", em."razon_social", em."nombre_portal", em."logo_url",
           p."numero", p."vigencia_hasta",
           e."activo" AND p."id" IS NOT NULL
    FROM "public"."enlace_activacion" e
    JOIN "public"."empresa" em ON em."id" = e."empresa_id" AND em."eliminado_en" IS NULL
    LEFT JOIN LATERAL (
        SELECT x."id", x."numero", x."vigencia_hasta"
        FROM "public"."poliza_sctr" x
        WHERE x."empresa_id" = e."empresa_id" AND x."estado" <> 'anulada'
          AND x."vigencia_desde" <= (now() AT TIME ZONE 'America/Lima')::date
          AND x."vigencia_hasta" >= (now() AT TIME ZONE 'America/Lima')::date
        ORDER BY x."vigencia_desde" DESC
        LIMIT 1
    ) p ON true
    WHERE upper(btrim(p_codigo)) ~ '^[A-Z0-9-]{3,20}$'
      AND e."codigo" = upper(btrim(p_codigo))
    $$;

-- POST /public/activacion/{codigo}/buscar (RN-ACT-03, decisiones #36, #39 y #111): busca un documento
-- exacto en la planilla vigente del enlace (baja_en nulo) y entre los aprobados por solicitud de su
-- empresa. Devuelve el resultado, el usuario solo si fue encontrado y el nombre enmascarado. Un enlace
-- inactivo no devuelve nada (la API responde 410).
CREATE FUNCTION "public"."activacion_buscar_documento"(
        p_enlace_id uuid, p_tipo_documento "public"."tipo_documento", p_nro_documento text)
    RETURNS TABLE ("resultado" text, "usuario_id" uuid, "nombre_enmascarado" text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
DECLARE
    v_enlace "public"."enlace_activacion"%ROWTYPE;
    v_usuario "public"."usuario"%ROWTYPE;
    v_planilla boolean := false;
    v_solicitud boolean := false;
BEGIN
    SELECT * INTO v_enlace FROM "public"."enlace_activacion" e WHERE e."id" = p_enlace_id AND e."activo";
    IF NOT FOUND THEN
        RETURN;
    END IF;
    SELECT * INTO v_usuario FROM "public"."usuario" u
    WHERE u."empresa_id" = v_enlace."empresa_id" AND u."tipo_documento" = p_tipo_documento
      AND u."nro_documento" = btrim(p_nro_documento) AND u."eliminado_en" IS NULL
      AND u."estado" <> 'inactivo';
    IF FOUND THEN
        v_planilla := EXISTS (
            SELECT 1 FROM "public"."planilla_trabajador" pt
            WHERE pt."poliza_id" = v_enlace."poliza_id" AND pt."usuario_id" = v_usuario."id"
              AND pt."baja_en" IS NULL);
        v_solicitud := EXISTS (
            SELECT 1 FROM "public"."solicitud_acceso" s
            WHERE s."empresa_id" = v_enlace."empresa_id" AND s."usuario_id" = v_usuario."id"
              AND s."estado" = 'aprobada');
    END IF;
    IF NOT (v_planilla OR v_solicitud) THEN
        RETURN QUERY SELECT 'no_en_planilla'::text, NULL::uuid, NULL::text;
    ELSIF v_usuario."estado" IN ('activo', 'bloqueado') THEN
        RETURN QUERY SELECT 'ya_activo'::text, NULL::uuid, NULL::text;
    ELSIF NOT v_planilla THEN
        RETURN QUERY SELECT 'aprobado_por_solicitud'::text, NULL::uuid,
            "public"."enmascarar_nombre"(v_usuario."nombres", v_usuario."apellido_paterno", v_usuario."apellido_materno");
    ELSE
        RETURN QUERY SELECT 'encontrado'::text, v_usuario."id",
            "public"."enmascarar_nombre"(v_usuario."nombres", v_usuario."apellido_paterno", v_usuario."apellido_materno");
    END IF;
END
$$;

-- POST /public/activacion/{desafio_id}/identidad (RN-ACT-04): compara el apellido escrito con el
-- segundo apellido (o el primero si no tiene) sin revelarlo. Solo para un trabajador con una
-- activación en curso; si no, NULL.
CREATE FUNCTION "public"."activacion_apellido_coincide"(p_activacion_id uuid, p_apellido text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT "public"."normalizar_apellido"(coalesce(nullif(btrim(u."apellido_materno"), ''), u."apellido_paterno"))
           = "public"."normalizar_apellido"(p_apellido)
    FROM "public"."activacion" a
    JOIN "public"."usuario" u ON u."id" = a."usuario_id"
    WHERE a."id" = p_activacion_id AND a."paso" NOT IN ('completada', 'bloqueada')
    $$;

-- RN-ACT-05 (decisión #117): cuántas cuentas de toda la plataforma usan el correo. Solo el número.
CREATE FUNCTION "public"."activacion_cuentas_con_correo"(p_correo text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT count(*)::integer FROM "public"."usuario" u
    WHERE u."email" = lower(btrim(p_correo)) AND u."eliminado_en" IS NULL
    $$;

-- GET · POST /e/{token} (RN-ENC-06, P-114 #213): con el SHA-256 del token, el envío, su estado y su
-- vencimiento, la empresa (para responder con su contexto), el curso y las preguntas de la encuesta
-- con la que se creó el envío. Nada del trabajador ni de otras respuestas.
CREATE FUNCTION "public"."encuesta_por_token"(p_token_hash text)
    RETURNS TABLE (
        "envio_id" uuid,
        "empresa_id" uuid,
        "estado" "public"."envio_encuesta_estado",
        "expira_en" timestamptz,
        "encuesta" varchar,
        "curso" varchar,
        "preguntas" jsonb
    )
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
    SELECT ev."id", en."empresa_id", ev."estado", ev."expira_en", en."nombre", c."titulo",
           coalesce((SELECT jsonb_agg(jsonb_build_object(
                         'id', p."id", 'texto', p."texto", 'tipo_respuesta', p."tipo_respuesta",
                         'orden', p."orden", 'categoria', ce."nombre") ORDER BY p."orden")
                     FROM "public"."pregunta_encuesta" p
                     JOIN "public"."categoria_evaluacion" ce ON ce."id" = p."categoria_id"
                     WHERE p."encuesta_id" = en."id"), '[]'::jsonb)
    FROM "public"."envio_encuesta" ev
    JOIN "public"."encuesta" en ON en."id" = ev."encuesta_id"
    JOIN "public"."curso" c ON c."id" = ev."curso_id"
    WHERE lower(btrim(p_token_hash)) ~ '^[0-9a-f]{64}$'
      AND ev."token_hash" = lower(btrim(p_token_hash))
    $$;

REVOKE ALL ON FUNCTION "public"."activacion_enlace"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."activacion_buscar_documento"(uuid, "public"."tipo_documento", text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."activacion_apellido_coincide"(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."activacion_cuentas_con_correo"(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."encuesta_por_token"(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."activacion_enlace"(text) TO novit_app;
GRANT EXECUTE ON FUNCTION "public"."activacion_buscar_documento"(uuid, "public"."tipo_documento", text) TO novit_app;
GRANT EXECUTE ON FUNCTION "public"."activacion_apellido_coincide"(uuid, text) TO novit_app;
GRANT EXECUTE ON FUNCTION "public"."activacion_cuentas_con_correo"(text) TO novit_app;
GRANT EXECUTE ON FUNCTION "public"."encuesta_por_token"(text) TO novit_app;
