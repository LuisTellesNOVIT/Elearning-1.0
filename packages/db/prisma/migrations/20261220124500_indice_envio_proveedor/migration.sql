-- T-30 (#245, hallazgo B11 de #95): los webhooks de correo y de WhatsApp buscan el envío por
-- proveedor_id (webhook-correo.service.ts y webhook-whatsapp.service.ts).
CREATE INDEX "envio_mensaje_proveedor_id_idx" ON "envio_mensaje"("proveedor_id");
