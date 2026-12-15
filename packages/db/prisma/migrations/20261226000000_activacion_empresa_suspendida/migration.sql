-- T-45 (#308): P-151.3 (#307) y RN-ACT-02. Sin tablas ni columnas nuevas; mismas firmas y permisos.
--
-- 1. activacion_enlace: con la empresa suspendida el enlace no activa cuentas, igual que en un hueco
--    entre pólizas (activo = false → 410 ENLACE_VENCIDO con el mensaje de RN-ACT-02).
-- 2. activacion_buscar_documento: busca en la planilla de la póliza vigente hoy (hora de Lima) y, con
--    dos vigentes, en la de vigencia_desde más reciente (RN-ACT-02), no en enlace_activacion.poliza_id,
--    que ya apunta a una póliza enviada por adelantado. Sin póliza vigente o con la empresa
--    suspendida no devuelve nada (la API responde 410), como con el enlace inactivo.

CREATE OR REPLACE FUNCTION "public"."activacion_enlace"(p_codigo text)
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
           e."activo" AND p."id" IS NOT NULL AND em."estado" <> 'suspendida'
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

CREATE OR REPLACE FUNCTION "public"."activacion_buscar_documento"(
        p_enlace_id uuid, p_tipo_documento "public"."tipo_documento", p_nro_documento text)
    RETURNS TABLE ("resultado" text, "usuario_id" uuid, "nombre_enmascarado" text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp
    AS $$
DECLARE
    v_enlace "public"."enlace_activacion"%ROWTYPE;
    v_usuario "public"."usuario"%ROWTYPE;
    v_poliza uuid;
    v_planilla boolean := false;
    v_solicitud boolean := false;
BEGIN
    SELECT e.* INTO v_enlace FROM "public"."enlace_activacion" e
    JOIN "public"."empresa" em ON em."id" = e."empresa_id" AND em."eliminado_en" IS NULL
    WHERE e."id" = p_enlace_id AND e."activo" AND em."estado" <> 'suspendida';
    IF NOT FOUND THEN
        RETURN;
    END IF;
    SELECT x."id" INTO v_poliza
    FROM "public"."poliza_sctr" x
    WHERE x."empresa_id" = v_enlace."empresa_id" AND x."estado" <> 'anulada'
      AND x."vigencia_desde" <= (now() AT TIME ZONE 'America/Lima')::date
      AND x."vigencia_hasta" >= (now() AT TIME ZONE 'America/Lima')::date
    ORDER BY x."vigencia_desde" DESC
    LIMIT 1;
    IF v_poliza IS NULL THEN
        RETURN;
    END IF;
    SELECT * INTO v_usuario FROM "public"."usuario" u
    WHERE u."empresa_id" = v_enlace."empresa_id" AND u."tipo_documento" = p_tipo_documento
      AND u."nro_documento" = btrim(p_nro_documento) AND u."eliminado_en" IS NULL
      AND u."estado" <> 'inactivo';
    IF FOUND THEN
        v_planilla := EXISTS (
            SELECT 1 FROM "public"."planilla_trabajador" pt
            WHERE pt."poliza_id" = v_poliza AND pt."usuario_id" = v_usuario."id"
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
