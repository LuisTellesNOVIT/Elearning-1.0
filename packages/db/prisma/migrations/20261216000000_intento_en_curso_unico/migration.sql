-- HU-T06 (#66) · RN-EVA-07: un solo intento en_curso por matrícula. El servicio ya bloquea la
-- matrícula al iniciar; el índice lo garantiza también ante dos inicios simultáneos.
CREATE UNIQUE INDEX "intento_matricula_id_en_curso_key" ON "intento"("matricula_id") WHERE (estado = 'en_curso'::intento_estado);
