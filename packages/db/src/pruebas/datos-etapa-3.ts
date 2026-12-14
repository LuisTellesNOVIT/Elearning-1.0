import type { TransaccionPrisma as Tx } from '../index.js';

// Datos de prueba de la etapa 3 (T-25, #223) para las pruebas de integración de RLS y esquema: tres
// empresas (dos de FeSeguros y una de Seguros del Sur) con una fila en cada tabla de la etapa 3, más
// lo de Unidad Minera Sur dentro de Andina para las sedes del supervisor. Se insertan como dueño dentro
// de una transacción que la prueba deshace; ids, RUC y documentos son propios de estas pruebas.

export const PREFIJO = '00000000-0000-4000-8000-000000223';
export const id = (n: number): string => `${PREFIJO}${n.toString().padStart(3, '0')}`;

export const FESEGUROS = id(1);
export const SUR = id(2);
export const ADMIN_FESEGUROS = id(3);
export const SUPERADMIN = id(4);
export const EMIFAST_FESEGUROS = id(5);
export const EMIFAST_SUR = id(6);

export const ANDINA = id(10);
export const LIMA = id(11); // sede Planta Lima de Andina
export const SUR_ANDINA = id(12); // sede Unidad Minera Sur de Andina
export const CARLOS = id(13); // admin de Andina
export const ROSA = id(14); // supervisora de Planta Lima
export const JUAN = id(15); // trabajador pre_matriculado de Planta Lima
export const PEDRO = id(16); // trabajador de Unidad Minera Sur
export const PUESTO = id(17);

export const AREQUIPA = id(20);
export const SEDE_AREQUIPA = id(21);
export const JOSE = id(22);

export const MINERA_SUR = id(30);
export const SEDE_MINERA = id(31);
export const LUCIA = id(32);

export const CATEGORIA = id(40);
export const CURSO_SST = id(41);
export const CURSO_ALT = id(42);
export const PLANTILLA = id(43);

export const TOKEN_JUAN = 'a'.repeat(64);
export const TOKEN_PEDRO = 'b'.repeat(64);

/** Bloque de datos de una empresa: ids base, base+1, … */
export const bloque = (base: number) => ({
  ruta: id(base),
  ruta_curso: id(base + 1),
  ruta_asignacion: id(base + 2),
  categoria: id(base + 3),
  encuesta: id(base + 4),
  pregunta: id(base + 5),
  envio: id(base + 6),
  respuesta: id(base + 7),
  item: id(base + 8),
  automatizacion: id(base + 9),
  poliza: id(base + 10),
  planilla: id(base + 11),
  enlace: id(base + 12),
  activacion: id(base + 13),
  solicitud: id(base + 14),
  verificacion: id(base + 15),
  charla: id(base + 16),
  asistente: id(base + 17),
  sello: id(base + 18),
  sincronizacion: id(base + 19),
  sincronizacion_error: id(base + 20),
  lote: id(base + 21),
});
export const DE_ANDINA = bloque(100);
export const DE_AREQUIPA = bloque(200);
export const DE_MINERA = bloque(300);
// Lo de Unidad Minera Sur dentro de Andina (para las sedes del supervisor).
export const ENVIO_PEDRO = id(400);
export const ACTIVACION_PEDRO = id(401);
export const SOLICITUD_SUR = id(402);
export const CHARLA_SUR = id(403);
export const ASISTENTE_SUR = id(404);
export const PLANILLA_PEDRO = id(405);

/** Datos de una empresa en todas las tablas de la etapa 3. */
async function deEmpresa(
  tx: Tx,
  b: ReturnType<typeof bloque>,
  e: {
    empresa: string;
    sede: string;
    trabajador: string;
    registra: string;
    integracion: string;
    codigo: string;
    poliza: string;
    token: string;
    documento: string;
  },
): Promise<void> {
  const sql = (s: string) => tx.$executeRawUnsafe(s);
  await sql(
    `INSERT INTO ruta (id, empresa_id, nombre, estado) VALUES ('${b.ruta}', '${e.empresa}', 'Inducción operativa', 'activa')`,
  );
  await sql(
    `INSERT INTO ruta_curso (id, ruta_id, curso_id, orden) VALUES ('${b.ruta_curso}', '${b.ruta}', '${CURSO_SST}', 1)`,
  );
  await sql(
    `INSERT INTO ruta_asignacion (id, ruta_id, tipo, objetivo_id) VALUES ('${b.ruta_asignacion}', '${b.ruta}', 'usuario', '${e.trabajador}')`,
  );
  await sql(
    `INSERT INTO categoria_evaluacion (id, empresa_id, nombre, orden) VALUES ('${b.categoria}', '${e.empresa}', 'Contenido', 1)`,
  );
  await sql(`INSERT INTO encuesta (id, empresa_id, nombre, activa, disparadores, canales, recordatorio_dias)
             VALUES ('${b.encuesta}', '${e.empresa}', 'Satisfacción', true, ARRAY['al_terminar_curso']::disparador_encuesta[],
                     ARRAY['correo']::canal_envio[], 3)`);
  await sql(`INSERT INTO pregunta_encuesta (id, encuesta_id, categoria_id, texto, tipo_respuesta, orden)
             VALUES ('${b.pregunta}', '${b.encuesta}', '${b.categoria}', '¿Recomendarías el curso?', 'nps', 1)`);
  await sql(`INSERT INTO envio_encuesta (id, encuesta_id, usuario_id, curso_id, token_hash, disparador, estado, enviado_en, expira_en)
             VALUES ('${b.envio}', '${b.encuesta}', '${e.trabajador}', '${CURSO_SST}', '${e.token}', 'al_terminar_curso',
                     'respondido', now(), now() + interval '15 days')`);
  await sql(`INSERT INTO respuesta_encuesta (id, envio_id, respondido_en, canal_respuesta)
             VALUES ('${b.respuesta}', '${b.envio}', now(), 'enlace')`);
  await sql(
    `INSERT INTO respuesta_item (id, respuesta_id, pregunta_id, valor) VALUES ('${b.item}', '${b.respuesta}', '${b.pregunta}', 9)`,
  );
  await sql(`INSERT INTO automatizacion (id, empresa_id, nombre, evento, dias, plantilla_id, activa)
             VALUES ('${b.automatizacion}', '${e.empresa}', 'Por vencer', 'certificado_por_vencer', 30, '${PLANTILLA}', true)`);
  await sql(`INSERT INTO poliza_sctr (id, empresa_id, numero, vigencia_desde, vigencia_hasta, estado, trabajadores_planilla)
             VALUES ('${b.poliza}', '${e.empresa}', '${e.poliza}', (now() AT TIME ZONE 'America/Lima')::date - 30,
                     (now() AT TIME ZONE 'America/Lima')::date + 300, 'vigente', 1)`);
  await sql(`INSERT INTO lote_emifast (id, integracion_id, empresa_id, poliza_id, idempotency_key, tipo, estado, recibidos, payload_key)
             VALUES ('${b.lote}', '${e.integracion}', '${e.empresa}', '${b.poliza}', '${b.lote}', 'trabajadores', 'procesado', 1, 'lotes/${b.lote}.json')`);
  await sql(`INSERT INTO planilla_trabajador (id, poliza_id, usuario_id, alta_en, lote_id)
             VALUES ('${b.planilla}', '${b.poliza}', '${e.trabajador}', '2026-01-01', '${b.lote}')`);
  await sql(`INSERT INTO enlace_activacion (id, empresa_id, poliza_id, codigo, url, qr_png_key, activo)
             VALUES ('${b.enlace}', '${e.empresa}', '${b.poliza}', '${e.codigo}', 'https://prueba.pe/a/${e.codigo}',
                     'qr/${e.codigo}.png', true)`);
  await sql(`INSERT INTO activacion (id, usuario_id, enlace_id, canal_origen, paso)
             VALUES ('${b.activacion}', '${e.trabajador}', '${b.enlace}', 'qr_constancia', 'identidad')`);
  await sql(`INSERT INTO solicitud_acceso (id, empresa_id, enlace_id, tipo_documento, nro_documento, nombres, apellido_paterno,
                                           cargo, sede_id, correo, estado, inclusion_sctr)
             VALUES ('${b.solicitud}', '${e.empresa}', '${b.enlace}', 'dni', '${e.documento}', 'Ana', 'Ríos', 'Ayudante',
                     '${e.sede}', 'ana.rios@example.com', 'pendiente', 'no_aplica')`);
  await sql(`INSERT INTO verificacion_correo (id, empresa_id, tipo_documento, nro_documento, correo, otp_hash, otp_expira_en)
             VALUES ('${b.verificacion}', '${e.empresa}', 'dni', '${e.documento}', 'ana.rios@example.com', repeat('f', 64),
                     now() + interval '10 minutes')`);
  await sql(`INSERT INTO charla (id, empresa_id, sede_id, curso_id, responsable_id, fecha, duracion_min, tipo, tema, capacitador, estado)
             VALUES ('${b.charla}', '${e.empresa}', '${e.sede}', '${CURSO_SST}', '${e.registra}', now() - interval '2 days', 30,
                     'induccion', 'Uso de EPP', 'Ing. Luis Paredes', 'cerrada')`);
  await sql(`INSERT INTO charla_asistente (id, charla_id, usuario_id, registrado_por, registrado_en)
             VALUES ('${b.asistente}', '${b.charla}', '${e.trabajador}', '${e.registra}', now())`);
  await sql(`INSERT INTO sello_cumplimiento (id, empresa_id, poliza_id, estado, pct_activacion, ultimo_calculo)
             VALUES ('${b.sello}', '${e.empresa}', '${b.poliza}', 'en_progreso', 78, now())`);
  await sql(`INSERT INTO sincronizacion_emifast (id, integracion_id, origen, estado, inicio)
             VALUES ('${b.sincronizacion}', '${e.integracion}', 'webhook', 'lista', now())`);
  await sql(`INSERT INTO sincronizacion_error (id, sincronizacion_id, entidad, referencia, mensaje)
             VALUES ('${b.sincronizacion_error}', '${b.sincronizacion}', 'trabajador', '${e.documento}', 'Documento inválido')`);
}

export async function datosEtapa3(tx: Tx): Promise<void> {
  const sql = (s: string) => tx.$executeRawUnsafe(s);
  await sql(`
    INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
    VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20223223221', 'Escuela de Prevención',
            'escuela.rls223.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa'),
           ('${SUR}', 'Seguros del Sur S.A.', '20223223222', 'Prevención Sur',
            'sur.rls223.prueba.pe', 'https://prueba.pe/sur.png', '#1F6F8B', 'activa')`);
  await sql(`
    INSERT INTO integracion (id, tipo, aseguradora_id, activa, config, secretos_cifrados, estado) VALUES
      ('${EMIFAST_FESEGUROS}', 'emifast', '${FESEGUROS}', true, '{}', '\\x00', 'conectada'),
      ('${EMIFAST_SUR}', 'emifast', '${SUR}', true, '{}', '\\x00', 'conectada')`);
  await sql(`
    INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
      ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20223223223', 'mineria', 'emifast', 'activa'),
      ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20223223224', 'construccion', 'emifast', 'activa'),
      ('${MINERA_SUR}', '${SUR}', 'Minera del Sur S.A.', '20223223225', 'mineria', 'emifast', 'activa')`);
  await sql(`
    INSERT INTO sede (id, empresa_id, nombre) VALUES
      ('${LIMA}', '${ANDINA}', 'Planta Lima'), ('${SUR_ANDINA}', '${ANDINA}', 'Unidad Minera Sur'),
      ('${SEDE_AREQUIPA}', '${AREQUIPA}', 'Obra Cayma'), ('${SEDE_MINERA}', '${MINERA_SUR}', 'Tacna')`);
  await sql(`
    INSERT INTO puesto (id, empresa_id, nombre, nivel, alto_riesgo)
    VALUES ('${PUESTO}', '${ANDINA}', 'Electricista', 'operativo', true)`);
  await sql(`
    INSERT INTO usuario (id, empresa_id, aseguradora_id, sede_id, tipo_documento, nro_documento, nombres,
                         apellido_paterno, apellido_materno, debe_cambiar_password, estado, origen)
    VALUES
      ('${CARLOS}', '${ANDINA}', NULL, '${LIMA}', 'dni', '48223001', 'Carlos', 'Huamán', NULL, false, 'activo', 'manual'),
      ('${ROSA}', '${ANDINA}', NULL, '${LIMA}', 'dni', '48223002', 'Rosa', 'Delgado', 'Paz', false, 'activo', 'manual'),
      ('${JUAN}', '${ANDINA}', NULL, '${LIMA}', 'dni', '48223003', 'Juan Alberto', 'Quispe', 'Mamani', false, 'pre_matriculado', 'emifast'),
      ('${PEDRO}', '${ANDINA}', NULL, '${SUR_ANDINA}', 'dni', '48223004', 'Pedro', 'Ccama', 'Ñahui', false, 'pre_matriculado', 'emifast'),
      ('${JOSE}', '${AREQUIPA}', NULL, '${SEDE_AREQUIPA}', 'dni', '48223005', 'José', 'Mamani', NULL, false, 'pre_matriculado', 'emifast'),
      ('${LUCIA}', '${MINERA_SUR}', NULL, '${SEDE_MINERA}', 'dni', '48223006', 'Lucía', 'Condori', NULL, false, 'pre_matriculado', 'emifast'),
      ('${ADMIN_FESEGUROS}', NULL, '${FESEGUROS}', NULL, 'dni', '48223007', 'Valeria', 'Ruiz', NULL, false, 'activo', 'manual'),
      ('${SUPERADMIN}', NULL, NULL, NULL, 'dni', '48223008', 'Jorge', 'Salas', NULL, false, 'activo', 'manual')`);
  await sql(
    `INSERT INTO categoria (id, nombre, orden) VALUES ('${CATEGORIA}', 'Prueba T-25 RLS', 94)`,
  );
  await sql(`
    INSERT INTO curso (id, empresa_id, categoria_id, codigo, titulo, descripcion, portada_url,
                       duracion_min, nivel, obligatorio, alto_riesgo, estado)
    VALUES ('${CURSO_SST}', NULL, '${CATEGORIA}', 'R3S', 'SST de prueba RLS etapa 3', 'D', '/p.jpg', 30,
            'basico', true, false, 'publicado'),
           ('${CURSO_ALT}', NULL, '${CATEGORIA}', 'R3A', 'Altura de prueba RLS etapa 3', 'D', '/p.jpg', 30,
            'basico', true, true, 'publicado')`);
  await sql(`
    INSERT INTO plantilla_mensaje (id, clave, canal, asunto, cuerpo, activa)
    VALUES ('${PLANTILLA}', 'prueba_rls_t25', 'correo', 'Asunto', 'Hola, {{nombre}}', true)`);
  await deEmpresa(tx, DE_ANDINA, {
    empresa: ANDINA,
    sede: LIMA,
    trabajador: JUAN,
    registra: ROSA,
    integracion: EMIFAST_FESEGUROS,
    codigo: 'RLS223-ANDINA',
    poliza: 'SCTR-T25-0001',
    token: TOKEN_JUAN,
    documento: '70223001',
  });
  await deEmpresa(tx, DE_AREQUIPA, {
    empresa: AREQUIPA,
    sede: SEDE_AREQUIPA,
    trabajador: JOSE,
    registra: JOSE,
    integracion: EMIFAST_FESEGUROS,
    codigo: 'RLS223-AQP',
    poliza: 'SCTR-T25-0002',
    token: 'c'.repeat(64),
    documento: '70223002',
  });
  await deEmpresa(tx, DE_MINERA, {
    empresa: MINERA_SUR,
    sede: SEDE_MINERA,
    trabajador: LUCIA,
    registra: LUCIA,
    integracion: EMIFAST_SUR,
    codigo: 'RLS223-SUR',
    poliza: 'SCTR-T25-0003',
    token: 'd'.repeat(64),
    documento: '70223003',
  });
  // Pedro, de Unidad Minera Sur (Andina): fuera de las sedes de Rosa.
  await sql(`INSERT INTO planilla_trabajador (id, poliza_id, usuario_id, alta_en)
             VALUES ('${PLANILLA_PEDRO}', '${DE_ANDINA.poliza}', '${PEDRO}', '2026-01-01')`);
  await sql(`INSERT INTO envio_encuesta (id, encuesta_id, usuario_id, curso_id, token_hash, disparador, estado, expira_en)
             VALUES ('${ENVIO_PEDRO}', '${DE_ANDINA.encuesta}', '${PEDRO}', '${CURSO_SST}', '${TOKEN_PEDRO}',
                     'al_terminar_curso', 'enviado', now() + interval '15 days')`);
  await sql(`INSERT INTO activacion (id, usuario_id, enlace_id, canal_origen, paso)
             VALUES ('${ACTIVACION_PEDRO}', '${PEDRO}', '${DE_ANDINA.enlace}', 'afiche', 'correo')`);
  await sql(`INSERT INTO solicitud_acceso (id, empresa_id, enlace_id, tipo_documento, nro_documento, nombres, apellido_paterno,
                                           cargo, sede_id, correo, estado, inclusion_sctr)
             VALUES ('${SOLICITUD_SUR}', '${ANDINA}', '${DE_ANDINA.enlace}', 'dni', '70223009', 'Elsa', 'Puma', 'Ayudante',
                     '${SUR_ANDINA}', 'elsa.puma@example.com', 'pendiente', 'no_aplica')`);
  await sql(`INSERT INTO charla (id, empresa_id, sede_id, curso_id, responsable_id, fecha, duracion_min, tipo, tema, capacitador, estado)
             VALUES ('${CHARLA_SUR}', '${ANDINA}', '${SUR_ANDINA}', '${CURSO_SST}', '${CARLOS}', now() - interval '1 day', 45,
                     'capacitacion', 'Bloqueo de energías', 'Ing. Luis Paredes', 'cerrada')`);
  await sql(`INSERT INTO charla_asistente (id, charla_id, usuario_id, registrado_por, registrado_en)
             VALUES ('${ASISTENTE_SUR}', '${CHARLA_SUR}', '${PEDRO}', '${CARLOS}', now())`);
}
