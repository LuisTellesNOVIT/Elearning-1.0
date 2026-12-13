-- Migración de la etapa 0 · Cimientos (issue #51).
-- Tablas: 4.1 Organización e identidad (más token_acceso, decisión #115), 4.14 integracion,
-- integracion_flujo y conexion_sso, y 4.15 registro_auditoria de 03-modelo-de-datos.md. Generada con
-- `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script`; lo que Prisma
-- no expresa está al final, en «SQL propio».

-- RN-ORG-04: comparar nombres sin tildes. unaccent() no es IMMUTABLE y no sirve en un índice;
-- sin_tildes() fija el diccionario y sí lo es.
CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA "public";

CREATE FUNCTION "public"."sin_tildes"(texto text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$ SELECT "public"."unaccent"('"public"."unaccent"'::regdictionary, texto) $$;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "aseguradora_estado" AS ENUM ('activa', 'suspendida');

-- CreateEnum
CREATE TYPE "empresa_rubro" AS ENUM ('mineria', 'construccion', 'industria', 'servicios', 'otro');

-- CreateEnum
CREATE TYPE "empresa_origen" AS ENUM ('manual', 'emifast', 'lead');

-- CreateEnum
CREATE TYPE "empresa_estado" AS ENUM ('activa', 'suspendida', 'baja');

-- CreateEnum
CREATE TYPE "puesto_nivel" AS ENUM ('operativo', 'supervision', 'jefatura', 'gerencia');

-- CreateEnum
CREATE TYPE "tipo_documento" AS ENUM ('dni', 'ce', 'pasaporte');

-- CreateEnum
CREATE TYPE "usuario_estado" AS ENUM ('pre_matriculado', 'invitado', 'activo', 'bloqueado', 'inactivo');

-- CreateEnum
CREATE TYPE "usuario_origen" AS ENUM ('manual', 'importacion', 'emifast', 'sso', 'solicitud');

-- CreateEnum
CREATE TYPE "idioma" AS ENUM ('es', 'qu');

-- CreateEnum
CREATE TYPE "canal_2fa" AS ENUM ('correo', 'whatsapp', 'app');

-- CreateEnum
CREATE TYPE "integracion_tipo" AS ENUM ('correo', 'whatsapp', 'emifast', 'token_2fa');

-- CreateEnum
CREATE TYPE "integracion_estado" AS ENUM ('conectada', 'requiere_revision', 'desactivada');

-- CreateEnum
CREATE TYPE "sso_proveedor" AS ENUM ('microsoft', 'google');

-- CreateEnum
CREATE TYPE "token_acceso_tipo" AS ENUM ('invitacion', 'recuperacion');

-- CreateTable
CREATE TABLE "aseguradora" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "razon_social" VARCHAR(150) NOT NULL,
    "ruc" CHAR(11) NOT NULL,
    "nombre_portal" VARCHAR(80) NOT NULL,
    "dominio" VARCHAR(120) NOT NULL,
    "logo_url" TEXT NOT NULL,
    "logo_blanco_url" TEXT,
    "color_primario" CHAR(7) NOT NULL,
    "whatsapp_soporte" VARCHAR(15),
    "curso_base_id" UUID,
    "estado" "aseguradora_estado" NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aseguradora_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "empresa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "aseguradora_id" UUID NOT NULL,
    "razon_social" VARCHAR(150) NOT NULL,
    "ruc" CHAR(11) NOT NULL,
    "rubro" "empresa_rubro" NOT NULL,
    "nro_poliza_sctr" VARCHAR(30),
    "origen" "empresa_origen" NOT NULL,
    "emifast_id" VARCHAR(40),
    "estado" "empresa_estado" NOT NULL,
    "logo_url" TEXT,
    "nombre_portal" VARCHAR(60),
    "nota_minima" DECIMAL(4,1) NOT NULL DEFAULT 14.0,
    "vigencia_certificado_meses" SMALLINT NOT NULL DEFAULT 12,
    "alerta_vencimiento_dias" SMALLINT NOT NULL DEFAULT 30,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "empresa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sede" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "region" VARCHAR(40),
    "direccion" VARCHAR(200),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "sede_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "area" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "area_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puesto" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "nivel" "puesto_nivel" NOT NULL,
    "alto_riesgo" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "puesto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuario" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID,
    "aseguradora_id" UUID,
    "sede_id" UUID,
    "area_id" UUID,
    "puesto_id" UUID,
    "tipo_documento" "tipo_documento" NOT NULL,
    "nro_documento" VARCHAR(12) NOT NULL,
    "nombres" VARCHAR(80) NOT NULL,
    "apellido_paterno" VARCHAR(40) NOT NULL,
    "apellido_materno" VARCHAR(40),
    "email" VARCHAR(120),
    "celular" VARCHAR(15),
    "correo_verificado_en" TIMESTAMPTZ(6),
    "acepta_whatsapp" BOOLEAN NOT NULL DEFAULT false,
    "fecha_aceptacion_whatsapp" TIMESTAMPTZ(6),
    "whatsapp_registrado_por" UUID,
    "password_hash" TEXT,
    "pin_hash" TEXT,
    "totp_secreto" TEXT,
    "codigos_recuperacion" JSONB,
    "debe_cambiar_password" BOOLEAN NOT NULL,
    "estado" "usuario_estado" NOT NULL,
    "origen" "usuario_origen" NOT NULL,
    "intentos_fallidos" SMALLINT NOT NULL DEFAULT 0,
    "bloqueado_hasta" TIMESTAMPTZ(6),
    "ultimo_acceso" TIMESTAMPTZ(6),
    "idioma" "idioma" NOT NULL DEFAULT 'es',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rol" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID,
    "clave" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "es_sistema" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permiso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "clave" VARCHAR(60) NOT NULL,
    "modulo" VARCHAR(30) NOT NULL,
    "descripcion" VARCHAR(200) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permiso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rol_permiso" (
    "rol_id" UUID NOT NULL,
    "permiso_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rol_permiso_pkey" PRIMARY KEY ("rol_id","permiso_id")
);

-- CreateTable
CREATE TABLE "usuario_rol" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "rol_id" UUID NOT NULL,
    "sede_id" UUID,
    "aprueba_activacion" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_rol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "codigo_verificacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "canal" "canal_2fa" NOT NULL,
    "codigo_hash" TEXT NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "intentos" SMALLINT NOT NULL DEFAULT 0,
    "usado_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigo_verificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispositivo_confiable" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "huella" VARCHAR(128) NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "ultimo_uso" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispositivo_confiable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesion_acceso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "refresh_hash" TEXT NOT NULL,
    "ip" INET,
    "user_agent" VARCHAR(300),
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "revocada_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sesion_acceso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "token_acceso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "empresa_id" UUID,
    "tipo" "token_acceso_tipo" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "usado_en" TIMESTAMPTZ(6),
    "anulado_en" TIMESTAMPTZ(6),
    "emitido_por" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "token_acceso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integracion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tipo" "integracion_tipo" NOT NULL,
    "aseguradora_id" UUID,
    "activa" BOOLEAN NOT NULL,
    "config" JSONB NOT NULL,
    "secretos_cifrados" BYTEA NOT NULL,
    "estado" "integracion_estado" NOT NULL,
    "ultima_prueba_en" TIMESTAMPTZ(6),
    "ultima_prueba_ok" BOOLEAN,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integracion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integracion_flujo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "integracion_id" UUID NOT NULL,
    "clave" VARCHAR(60) NOT NULL,
    "activo" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integracion_flujo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conexion_sso" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "proveedor" "sso_proveedor" NOT NULL,
    "dominio_permitido" VARCHAR(120) NOT NULL,
    "activa" BOOLEAN NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conexion_sso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registro_auditoria" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID,
    "usuario_id" UUID,
    "accion" VARCHAR(60) NOT NULL,
    "entidad" VARCHAR(40) NOT NULL,
    "entidad_id" UUID,
    "antes" JSONB,
    "despues" JSONB,
    "ip" INET,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registro_auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "aseguradora_ruc_key" ON "aseguradora"("ruc");

-- CreateIndex
CREATE UNIQUE INDEX "aseguradora_dominio_key" ON "aseguradora"("dominio");

-- CreateIndex
CREATE UNIQUE INDEX "empresa_ruc_key" ON "empresa"("ruc");

-- CreateIndex
CREATE UNIQUE INDEX "empresa_emifast_id_key" ON "empresa"("emifast_id");

-- CreateIndex
CREATE INDEX "empresa_aseguradora_id_idx" ON "empresa"("aseguradora_id");

-- CreateIndex
CREATE INDEX "empresa_nro_poliza_sctr_idx" ON "empresa"("nro_poliza_sctr");

-- CreateIndex
CREATE INDEX "empresa_estado_idx" ON "empresa"("estado");

-- CreateIndex
CREATE INDEX "sede_empresa_id_idx" ON "sede"("empresa_id");

-- CreateIndex
CREATE INDEX "area_empresa_id_idx" ON "area"("empresa_id");

-- CreateIndex
CREATE INDEX "puesto_empresa_id_idx" ON "puesto"("empresa_id");

-- CreateIndex
CREATE INDEX "usuario_aseguradora_id_idx" ON "usuario"("aseguradora_id");

-- CreateIndex
CREATE INDEX "usuario_sede_id_idx" ON "usuario"("sede_id");

-- CreateIndex
CREATE INDEX "usuario_area_id_idx" ON "usuario"("area_id");

-- CreateIndex
CREATE INDEX "usuario_puesto_id_idx" ON "usuario"("puesto_id");

-- CreateIndex
CREATE INDEX "usuario_whatsapp_registrado_por_idx" ON "usuario"("whatsapp_registrado_por");

-- CreateIndex
CREATE INDEX "usuario_celular_idx" ON "usuario"("celular");

-- CreateIndex
CREATE INDEX "usuario_estado_idx" ON "usuario"("estado");

-- CreateIndex
-- RN-USR-01, decisiones #4 y #118: único por empresa y tipo de documento. NULLS NOT DISTINCT hace que
-- las cuentas sin empresa (superadmin, admin_aseguradora) tampoco repitan documento entre ellas.
CREATE UNIQUE INDEX "usuario_empresa_id_tipo_documento_nro_documento_key" ON "usuario"("empresa_id", "tipo_documento", "nro_documento") NULLS NOT DISTINCT;

-- CreateIndex
-- Destino de la FK compuesta de token_acceso (usuario_id, empresa_id).
CREATE UNIQUE INDEX "usuario_id_empresa_id_key" ON "usuario"("id", "empresa_id");

-- CreateIndex
-- Decisiones #5, #110 y #116: el correo es único dentro de cada empresa entre las cuentas que ingresan
-- con correo y contraseña (pin_hash nulo); NULLS NOT DISTINCT lo hace único también entre las cuentas
-- sin empresa. Las autoactivadas con PIN quedan fuera: el límite de 2 cuentas por correo en total lo
-- cuenta la API (RN-ACT-05, decisión #117).
CREATE UNIQUE INDEX "usuario_empresa_id_email_key" ON "usuario"("empresa_id", "email") NULLS NOT DISTINCT WHERE (pin_hash IS NULL AND email IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "rol_clave_key" ON "rol"("clave");

-- CreateIndex
CREATE INDEX "rol_empresa_id_idx" ON "rol"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "permiso_clave_key" ON "permiso"("clave");

-- CreateIndex
CREATE INDEX "rol_permiso_permiso_id_idx" ON "rol_permiso"("permiso_id");

-- CreateIndex
CREATE INDEX "usuario_rol_usuario_id_idx" ON "usuario_rol"("usuario_id");

-- CreateIndex
CREATE INDEX "usuario_rol_rol_id_idx" ON "usuario_rol"("rol_id");

-- CreateIndex
CREATE INDEX "usuario_rol_sede_id_idx" ON "usuario_rol"("sede_id");

-- CreateIndex
CREATE INDEX "codigo_verificacion_usuario_id_idx" ON "codigo_verificacion"("usuario_id");

-- CreateIndex
CREATE INDEX "dispositivo_confiable_usuario_id_idx" ON "dispositivo_confiable"("usuario_id");

-- CreateIndex
CREATE INDEX "dispositivo_confiable_huella_idx" ON "dispositivo_confiable"("huella");

-- CreateIndex
CREATE UNIQUE INDEX "sesion_acceso_refresh_hash_key" ON "sesion_acceso"("refresh_hash");

-- CreateIndex
CREATE INDEX "sesion_acceso_usuario_id_idx" ON "sesion_acceso"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "token_acceso_token_hash_key" ON "token_acceso"("token_hash");

-- CreateIndex
CREATE INDEX "token_acceso_usuario_id_tipo_creado_en_idx" ON "token_acceso"("usuario_id", "tipo", "creado_en");

-- CreateIndex
CREATE INDEX "token_acceso_empresa_id_idx" ON "token_acceso"("empresa_id");

-- CreateIndex
CREATE INDEX "token_acceso_tipo_idx" ON "token_acceso"("tipo");

-- CreateIndex
CREATE INDEX "token_acceso_emitido_por_idx" ON "token_acceso"("emitido_por");

-- CreateIndex
CREATE UNIQUE INDEX "integracion_tipo_key" ON "integracion"("tipo");

-- CreateIndex
CREATE INDEX "integracion_aseguradora_id_idx" ON "integracion"("aseguradora_id");

-- CreateIndex
CREATE INDEX "integracion_flujo_integracion_id_idx" ON "integracion_flujo"("integracion_id");

-- CreateIndex
CREATE INDEX "conexion_sso_empresa_id_idx" ON "conexion_sso"("empresa_id");

-- CreateIndex
CREATE INDEX "registro_auditoria_empresa_id_idx" ON "registro_auditoria"("empresa_id");

-- CreateIndex
CREATE INDEX "registro_auditoria_usuario_id_idx" ON "registro_auditoria"("usuario_id");

-- CreateIndex
CREATE INDEX "registro_auditoria_accion_idx" ON "registro_auditoria"("accion");

-- AddForeignKey
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_aseguradora_id_fkey" FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sede" ADD CONSTRAINT "sede_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "area" ADD CONSTRAINT "area_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "puesto" ADD CONSTRAINT "puesto_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_aseguradora_id_fkey" FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_puesto_id_fkey" FOREIGN KEY ("puesto_id") REFERENCES "puesto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_whatsapp_registrado_por_fkey" FOREIGN KEY ("whatsapp_registrado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol" ADD CONSTRAINT "rol_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_permiso_id_fkey" FOREIGN KEY ("permiso_id") REFERENCES "permiso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "codigo_verificacion" ADD CONSTRAINT "codigo_verificacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispositivo_confiable" ADD CONSTRAINT "dispositivo_confiable_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesion_acceso" ADD CONSTRAINT "sesion_acceso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "token_acceso" ADD CONSTRAINT "token_acceso_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "token_acceso" ADD CONSTRAINT "token_acceso_usuario_id_empresa_id_fkey" FOREIGN KEY ("usuario_id", "empresa_id") REFERENCES "usuario"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "token_acceso" ADD CONSTRAINT "token_acceso_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "token_acceso" ADD CONSTRAINT "token_acceso_emitido_por_fkey" FOREIGN KEY ("emitido_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integracion" ADD CONSTRAINT "integracion_aseguradora_id_fkey" FOREIGN KEY ("aseguradora_id") REFERENCES "aseguradora"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integracion_flujo" ADD CONSTRAINT "integracion_flujo_integracion_id_fkey" FOREIGN KEY ("integracion_id") REFERENCES "integracion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conexion_sso" ADD CONSTRAINT "conexion_sso_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_auditoria" ADD CONSTRAINT "registro_auditoria_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_auditoria" ADD CONSTRAINT "registro_auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- SQL propio
-- ---------------------------------------------------------------------------

-- RN-ORG-04: nombre de sede, área y puesto único dentro de la empresa sin distinguir mayúsculas
-- ni tildes. Incluye las sedes con borrado lógico: es la opción más estricta que da la regla.
CREATE UNIQUE INDEX "sede_empresa_id_nombre_key" ON "sede"("empresa_id", lower("public"."sin_tildes"("nombre")));
CREATE UNIQUE INDEX "area_empresa_id_nombre_key" ON "area"("empresa_id", lower("public"."sin_tildes"("nombre")));
CREATE UNIQUE INDEX "puesto_empresa_id_nombre_key" ON "puesto"("empresa_id", lower("public"."sin_tildes"("nombre")));

-- Convenciones (sección 2): los correos se guardan siempre en minúscula.
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_email_minuscula" CHECK ("email" = lower("email"));

-- Decisión #115: token_acceso.empresa_id es una copia de usuario.empresa_id para la RLS (#52). La FK
-- compuesta (usuario_id, empresa_id) la valida cuando no es nula; este trigger cubre el caso nulo
-- (un token sin empresa para un usuario que sí la tiene, o al revés). Si la RLS de #52 oculta el
-- usuario, la consulta no lo encuentra y el trigger rechaza el token: falla cerrado.
CREATE FUNCTION "public"."token_acceso_empresa_del_usuario"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM "public"."usuario" u
        WHERE u."id" = NEW."usuario_id" AND u."empresa_id" IS NOT DISTINCT FROM NEW."empresa_id"
    ) THEN
        RAISE EXCEPTION 'token_acceso.empresa_id no coincide con la empresa del usuario %', NEW."usuario_id"
            USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER "token_acceso_empresa_del_usuario"
    BEFORE INSERT OR UPDATE OF "usuario_id", "empresa_id" ON "token_acceso"
    FOR EACH ROW EXECUTE FUNCTION "public"."token_acceso_empresa_del_usuario"();

-- Roles del sistema (05-enums-y-catalogos.md, sección 1). Sin roles personalizados (decisión #6).
INSERT INTO "rol" ("clave", "nombre", "es_sistema") VALUES
    ('trabajador', 'Trabajador', true),
    ('supervisor', 'Supervisor', true),
    ('admin_empresa', 'Admin empresa', true),
    ('admin_aseguradora', 'Admin aseguradora', true),
    ('superadmin', 'Superadmin NOVIT', true);

-- Catálogo de permisos (05-enums-y-catalogos.md, sección 4; decisión #58): 41 claves.
INSERT INTO "permiso" ("clave", "modulo", "descripcion") VALUES
    ('usuario.gestionar', 'usuario', 'Crear, editar y desactivar usuarios, reenviar invitaciones y asignar roles.'),
    ('usuario.importar', 'usuario', 'Importar usuarios desde Excel.'),
    ('curso.gestionar', 'curso', 'Crear y editar cursos, módulos, lecciones y recursos.'),
    ('curso.publicar', 'curso', 'Publicar cursos.'),
    ('banco.gestionar', 'banco', 'Ver y editar el banco de preguntas de un curso.'),
    ('banco.importar', 'banco', 'Importar preguntas al banco desde Excel.'),
    ('evaluacion.configurar', 'evaluacion', 'Configurar la evaluación final de un curso.'),
    ('evaluacion.intento_extra', 'evaluacion', 'Dar un intento extra en la evaluación final.'),
    ('evaluacion.anular_intento', 'evaluacion', 'Anular un intento de la evaluación final con motivo.'),
    ('calificacion.ver', 'calificacion', 'Ver las calificaciones.'),
    ('calificacion.exportar', 'calificacion', 'Exportar las calificaciones.'),
    ('encuesta.configurar', 'encuesta', 'Configurar la encuesta de satisfacción y sus categorías.'),
    ('encuesta.ver_resultados', 'encuesta', 'Ver los resultados y el informe de la encuesta de satisfacción.'),
    ('comunidad.moderar', 'comunidad', 'Revisar los reportes de contenido de las comunidades.'),
    ('comunidad.gestionar', 'comunidad', 'Crear y editar comunidades, sus miembros y moderadores.'),
    ('reporte.ver', 'reporte', 'Ver el reporte de avance.'),
    ('tablero.ver', 'tablero', 'Ver el tablero.'),
    ('reporte.programar', 'reporte', 'Programar el envío de reportes.'),
    ('lead.gestionar', 'lead', 'Atender, convertir y exportar los leads de la aseguradora.'),
    ('integracion.gestionar', 'integracion', 'Configurar, probar y rotar las integraciones de la plataforma.'),
    ('certificado.revocar', 'certificado', 'Revocar certificados.'),
    ('activacion.aprobar', 'activacion', 'Aprobar o rechazar solicitudes de acceso.'),
    ('empresa.listar', 'empresa', 'Listar empresas.'),
    ('empresa.crear', 'empresa', 'Crear empresas.'),
    ('empresa.ver', 'empresa', 'Ver la ficha de una empresa.'),
    ('empresa.configurar', 'empresa', 'Editar los datos y la personalización de una empresa.'),
    ('empresa.suspender', 'empresa', 'Suspender o reactivar empresas.'),
    ('organizacion.gestionar', 'organizacion', 'Crear, editar y eliminar sedes, áreas y puestos.'),
    ('usuario.ver', 'usuario', 'Ver la lista de usuarios.'),
    ('ruta.gestionar', 'ruta', 'Crear y asignar rutas de aprendizaje.'),
    ('matricula.gestionar', 'matricula', 'Matricular trabajadores en cursos.'),
    ('certificado.ver', 'certificado', 'Descargar certificados.'),
    ('automatizacion.gestionar', 'automatizacion', 'Configurar automatizaciones y ver los envíos.'),
    ('reporte.exportar', 'reporte', 'Exportar el reporte de avance y el cumplimiento SUNAFIL.'),
    ('activacion.ver', 'activacion', 'Ver el avance de la activación y las solicitudes de acceso.'),
    ('activacion.desbloquear', 'activacion', 'Desbloquear la activación de un trabajador.'),
    ('activacion.reenviar_enlace', 'activacion', 'Reenviar el enlace de activación a un trabajador.'),
    ('activacion.kit', 'activacion', 'Descargar el kit de activación.'),
    ('charla.gestionar', 'charla', 'Registrar charlas y su asistencia.'),
    ('activacion.aseguradora', 'activacion', 'Ver la activación de las empresas de la aseguradora y enviar inclusiones a Emifast.'),
    ('sso.gestionar', 'sso', 'Configurar el inicio de sesión con Microsoft o Google.');

-- Permisos de cada rol del sistema según la matriz aprobada (decisión #58). El alcance
-- (propio, sede, empresa, aseguradora, todo) lo aplica la API según el rol (RN-SEG-08).
-- activacion.aprobar del supervisor solo vale si usuario_rol.aprueba_activacion es true.
INSERT INTO "rol_permiso" ("rol_id", "permiso_id")
SELECT r."id", p."id"
FROM (VALUES
    ('admin_empresa', 'usuario.gestionar'),
    ('superadmin', 'usuario.gestionar'),
    ('admin_empresa', 'usuario.importar'),
    ('superadmin', 'usuario.importar'),
    ('admin_empresa', 'curso.gestionar'),
    ('superadmin', 'curso.gestionar'),
    ('admin_empresa', 'curso.publicar'),
    ('superadmin', 'curso.publicar'),
    ('admin_empresa', 'banco.gestionar'),
    ('superadmin', 'banco.gestionar'),
    ('admin_empresa', 'banco.importar'),
    ('superadmin', 'banco.importar'),
    ('admin_empresa', 'evaluacion.configurar'),
    ('superadmin', 'evaluacion.configurar'),
    ('admin_empresa', 'evaluacion.intento_extra'),
    ('superadmin', 'evaluacion.intento_extra'),
    ('admin_empresa', 'evaluacion.anular_intento'),
    ('superadmin', 'evaluacion.anular_intento'),
    ('supervisor', 'calificacion.ver'),
    ('admin_empresa', 'calificacion.ver'),
    ('admin_aseguradora', 'calificacion.ver'),
    ('superadmin', 'calificacion.ver'),
    ('admin_empresa', 'calificacion.exportar'),
    ('admin_aseguradora', 'calificacion.exportar'),
    ('superadmin', 'calificacion.exportar'),
    ('admin_empresa', 'encuesta.configurar'),
    ('superadmin', 'encuesta.configurar'),
    ('admin_empresa', 'encuesta.ver_resultados'),
    ('admin_aseguradora', 'encuesta.ver_resultados'),
    ('superadmin', 'encuesta.ver_resultados'),
    ('supervisor', 'comunidad.moderar'),
    ('admin_empresa', 'comunidad.moderar'),
    ('admin_empresa', 'comunidad.gestionar'),
    ('supervisor', 'reporte.ver'),
    ('admin_empresa', 'reporte.ver'),
    ('admin_aseguradora', 'reporte.ver'),
    ('superadmin', 'reporte.ver'),
    ('supervisor', 'tablero.ver'),
    ('admin_empresa', 'tablero.ver'),
    ('admin_aseguradora', 'tablero.ver'),
    ('superadmin', 'tablero.ver'),
    ('admin_empresa', 'reporte.programar'),
    ('superadmin', 'reporte.programar'),
    ('admin_aseguradora', 'lead.gestionar'),
    ('superadmin', 'lead.gestionar'),
    ('superadmin', 'integracion.gestionar'),
    ('superadmin', 'certificado.revocar'),
    ('supervisor', 'activacion.aprobar'),
    ('admin_empresa', 'activacion.aprobar'),
    ('admin_aseguradora', 'empresa.listar'),
    ('superadmin', 'empresa.listar'),
    ('admin_aseguradora', 'empresa.crear'),
    ('superadmin', 'empresa.crear'),
    ('admin_empresa', 'empresa.ver'),
    ('admin_aseguradora', 'empresa.ver'),
    ('superadmin', 'empresa.ver'),
    ('admin_empresa', 'empresa.configurar'),
    ('admin_aseguradora', 'empresa.configurar'),
    ('superadmin', 'empresa.configurar'),
    ('superadmin', 'empresa.suspender'),
    ('admin_empresa', 'organizacion.gestionar'),
    ('superadmin', 'organizacion.gestionar'),
    ('supervisor', 'usuario.ver'),
    ('admin_empresa', 'usuario.ver'),
    ('admin_aseguradora', 'usuario.ver'),
    ('superadmin', 'usuario.ver'),
    ('admin_empresa', 'ruta.gestionar'),
    ('superadmin', 'ruta.gestionar'),
    ('admin_empresa', 'matricula.gestionar'),
    ('superadmin', 'matricula.gestionar'),
    ('trabajador', 'certificado.ver'),
    ('admin_empresa', 'certificado.ver'),
    ('superadmin', 'certificado.ver'),
    ('admin_empresa', 'automatizacion.gestionar'),
    ('superadmin', 'automatizacion.gestionar'),
    ('admin_empresa', 'reporte.exportar'),
    ('admin_aseguradora', 'reporte.exportar'),
    ('superadmin', 'reporte.exportar'),
    ('supervisor', 'activacion.ver'),
    ('admin_empresa', 'activacion.ver'),
    ('admin_aseguradora', 'activacion.ver'),
    ('superadmin', 'activacion.ver'),
    ('admin_empresa', 'activacion.desbloquear'),
    ('superadmin', 'activacion.desbloquear'),
    ('supervisor', 'activacion.reenviar_enlace'),
    ('admin_empresa', 'activacion.reenviar_enlace'),
    ('admin_empresa', 'activacion.kit'),
    ('admin_aseguradora', 'activacion.kit'),
    ('superadmin', 'activacion.kit'),
    ('supervisor', 'charla.gestionar'),
    ('admin_empresa', 'charla.gestionar'),
    ('admin_aseguradora', 'activacion.aseguradora'),
    ('superadmin', 'activacion.aseguradora'),
    ('admin_empresa', 'sso.gestionar'),
    ('superadmin', 'sso.gestionar')
) AS m ("rol", "permiso")
JOIN "rol" r ON r."clave" = m."rol"
JOIN "permiso" p ON p."clave" = m."permiso";
