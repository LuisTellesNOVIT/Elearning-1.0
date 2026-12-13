-- T-28 (#243), hallazgo A1 de #95 · RN-REP-02 y RN-NOT-04: el reporte programado por WhatsApp sale
-- como documento en la cabecera de la plantilla aprobada por Meta. El cuerpo ya no lleva el enlace a
-- /admin/reportes (quien lo recibe puede no ser administrador). Solo cambia el texto de referencia de
-- la variante; su aprobación en Meta (meta_template, activa) la registra NOVIT como hasta ahora.
UPDATE "plantilla_mensaje"
SET "cuerpo" = 'Reporte de avance de {{empresa}} · {{periodo}}. Va adjunto como documento.',
    "actualizado_en" = now()
WHERE "clave" = 'reporte_programado_whatsapp';
