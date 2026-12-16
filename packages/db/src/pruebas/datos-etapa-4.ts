import type { TransaccionPrisma as Tx } from '../index.js';

// Datos de prueba de la etapa 4 (T-33, #262) para las pruebas de integración de RLS y esquema: dos
// aseguradoras y dos empresas de FeSeguros (Andina y Arequipa), con una fila en cada tabla de la
// etapa 4. En Andina hay comunidades de cada tipo, una archivada y una cerrada, con miembros y una
// moderadora, para probar la membresía (decisión #112), la moderación (decisión #113) y la sede del
// supervisor (P-158, #322). Se insertan como dueño dentro de una transacción que la prueba deshace;
// ids, RUC y documentos son propios de estas pruebas.

export const PREFIJO = '00000000-0000-4000-8000-000000262';
export const id = (n: number): string => `${PREFIJO}${n.toString().padStart(3, '0')}`;

export const FESEGUROS = id(1);
export const SUR = id(2);
export const ADMIN_FESEGUROS = id(3);
export const SUPERADMIN = id(4);
export const ADMIN_SUR = id(5);
export const EMIFAST_FESEGUROS = id(6);

export const ANDINA = id(10);
export const LIMA = id(11); // sede Planta Lima
export const MINERA = id(12); // sede Unidad Minera Sur
export const CARLOS = id(13); // admin de Andina
export const ROSA = id(14); // supervisora: trabaja en Planta Lima (usuario.sede_id)
export const JUAN = id(15); // trabajador de Planta Lima
export const PEDRO = id(16); // trabajador de Unidad Minera Sur
export const ANA = id(17); // trabajadora de Planta Lima, moderadora de «Seguridad en planta»
export const LUIS = id(18); // trabajador de Unidad Minera Sur
export const MARTA = id(19); // trabajadora inactiva, con puntos: fuera del ranking

export const AREQUIPA = id(20);
export const SEDE_AREQUIPA = id(21);
export const JOSE = id(22);

export const CATEGORIA = id(40);
export const CURSO = id(41);

// Comunidades de Andina.
export const TEMA = id(100); // abierta: Juan, Pedro, Ana (moderadora), Rosa, Luis
export const SEDE_LIMA = id(101); // sede Planta Lima: Juan, Ana, Rosa
export const SEDE_MINERA = id(102); // sede Unidad Minera Sur: Pedro, Luis
export const ARCHIVADA = id(103); // tema archivada: Juan
export const CERRADA = id(104); // tema cerrada: Pedro

export const P_LIMA = id(110); // pregunta de Juan en Planta Lima
export const P_MINERA = id(111); // pregunta de Pedro en Unidad Minera Sur
export const P_ENCUESTA = id(112); // encuesta de Ana en «Seguridad en planta»
export const P_EVENTO = id(113); // evento de Carlos en «Seguridad en planta»
export const P_ANUNCIO = id(114); // anuncio con confirmación de Carlos
export const P_ARCHIVADA = id(115); // pregunta de Juan en la archivada
export const C_MINERA = id(120); // comentario de Luis en P_MINERA
export const C_ENCUESTA = id(121); // comentario de Juan en P_ENCUESTA
export const REACCION = id(130); // Pedro en P_ENCUESTA
export const VOTO = id(131); // Pedro en P_ENCUESTA
export const ASISTENCIA = id(132); // Juan en P_EVENTO
export const LECTURA = id(133); // Juan en P_ANUNCIO
export const R_ENCUESTA = id(140); // Juan reporta P_ENCUESTA (la modera Ana)
export const R_MINERA = id(141); // Pedro reporta C_MINERA (sede Unidad Minera Sur)
export const R_LIMA = id(142); // Ana reporta P_LIMA (sede Planta Lima)
export const INSIGNIA_JUAN = id(150);
export const INSIGNIA_PEDRO = id(151);
export const LEAD_FESEGUROS = id(160);
export const LEAD_SUR = id(161);
export const NOTA_FESEGUROS = id(170);
export const NOTA_SUR = id(171);
export const CAMBIO_JUAN = id(180);
export const CAMBIO_PEDRO = id(181);

// Arequipa: una fila en cada tabla de comunidades y logros.
export const AQP = {
  comunidad: id(200),
  miembro: id(201),
  publicacion: id(210),
  comentario: id(220),
  reaccion: id(230),
  voto: id(231),
  asistencia: id(232),
  lectura: id(233),
  reporte: id(240),
  insignia: id(250),
  puntos: id(260),
  cambio: id(280),
};

/** Puntos de comunidad dentro de la ventana de 30 días (RN-COM-10): usuario, puntos, hace días. */
export const PUNTOS_COMUNIDAD: readonly (readonly [string, number, number])[] = [
  [PEDRO, 15, 1],
  [PEDRO, 15, 2],
  [PEDRO, 15, 3],
  [JUAN, 15, 1],
  [JUAN, 15, 5],
  [ANA, 15, 2],
  [ROSA, 15, 4],
  [MARTA, 15, 1],
  [MARTA, 15, 2],
  [MARTA, 15, 3],
  [MARTA, 15, 4],
  // Fuera de la ventana: no cuentan.
  [ANA, 15, 31],
  [ANA, 15, 40],
];

export async function datosEtapa4(tx: Tx): Promise<void> {
  const sql = (s: string) => tx.$executeRawUnsafe(s);
  await sql(`
    INSERT INTO aseguradora (id, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
    VALUES ('${FESEGUROS}', 'FeSeguros S.A.', '20262262621', 'Escuela de Prevención',
            'escuela.rls262.prueba.pe', 'https://prueba.pe/logo.png', '#287DA1', 'activa'),
           ('${SUR}', 'Seguros del Sur S.A.', '20262262622', 'Prevención Sur',
            'sur.rls262.prueba.pe', 'https://prueba.pe/sur.png', '#1F6F8B', 'activa')`);
  await sql(`
    INSERT INTO integracion (id, tipo, aseguradora_id, activa, config, secretos_cifrados, estado) VALUES
      ('${EMIFAST_FESEGUROS}', 'emifast', '${FESEGUROS}', true, '{}', '\\x00', 'conectada')`);
  await sql(`
    INSERT INTO empresa (id, aseguradora_id, razon_social, ruc, rubro, origen, estado) VALUES
      ('${ANDINA}', '${FESEGUROS}', 'Empresa Andina S.A.C.', '20262262623', 'mineria', 'emifast', 'activa'),
      ('${AREQUIPA}', '${FESEGUROS}', 'Constructora Arequipa S.A.', '20262262624', 'construccion', 'manual', 'activa')`);
  await sql(`
    INSERT INTO sede (id, empresa_id, nombre) VALUES
      ('${LIMA}', '${ANDINA}', 'Planta Lima'), ('${MINERA}', '${ANDINA}', 'Unidad Minera Sur'),
      ('${SEDE_AREQUIPA}', '${AREQUIPA}', 'Obra Cayma')`);
  await sql(`
    INSERT INTO usuario (id, empresa_id, aseguradora_id, sede_id, tipo_documento, nro_documento, nombres,
                         apellido_paterno, apellido_materno, debe_cambiar_password, estado, origen)
    VALUES
      ('${CARLOS}', '${ANDINA}', NULL, NULL, 'dni', '48262001', 'Carlos', 'Huamán', NULL, false, 'activo', 'manual'),
      ('${ROSA}', '${ANDINA}', NULL, '${LIMA}', 'dni', '48262002', 'Rosa', 'Delgado', 'Paz', false, 'activo', 'manual'),
      ('${JUAN}', '${ANDINA}', NULL, '${LIMA}', 'dni', '48262003', 'Juan Alberto', 'Quispe', 'Mamani', false, 'activo', 'emifast'),
      ('${PEDRO}', '${ANDINA}', NULL, '${MINERA}', 'dni', '48262004', 'Pedro', 'Ccama', 'Ñahui', false, 'activo', 'emifast'),
      ('${ANA}', '${ANDINA}', NULL, '${LIMA}', 'dni', '48262005', 'Ana', 'Torres', NULL, false, 'activo', 'emifast'),
      ('${LUIS}', '${ANDINA}', NULL, '${MINERA}', 'dni', '48262006', 'Luis', 'Paredes', NULL, false, 'activo', 'emifast'),
      ('${MARTA}', '${ANDINA}', NULL, '${LIMA}', 'dni', '48262007', 'Marta', 'Vargas', NULL, false, 'inactivo', 'emifast'),
      ('${JOSE}', '${AREQUIPA}', NULL, '${SEDE_AREQUIPA}', 'dni', '48262008', 'José', 'Mamani', NULL, false, 'activo', 'manual'),
      ('${ADMIN_FESEGUROS}', NULL, '${FESEGUROS}', NULL, 'dni', '48262009', 'Valeria', 'Ruiz', NULL, false, 'activo', 'manual'),
      ('${ADMIN_SUR}', NULL, '${SUR}', NULL, 'dni', '48262010', 'Ernesto', 'Salinas', NULL, false, 'activo', 'manual'),
      ('${SUPERADMIN}', NULL, NULL, NULL, 'dni', '48262011', 'Jorge', 'Salas', NULL, false, 'activo', 'manual')`);
  await sql(
    `INSERT INTO categoria (id, nombre, orden) VALUES ('${CATEGORIA}', 'Prueba T-33 RLS', 95)`,
  );
  await sql(`
    INSERT INTO curso (id, empresa_id, categoria_id, codigo, titulo, descripcion, portada_url,
                       duracion_min, nivel, obligatorio, alto_riesgo, estado)
    VALUES ('${CURSO}', NULL, '${CATEGORIA}', 'R4A', 'Altura de prueba RLS etapa 4', 'D', '/p.jpg', 30,
            'basico', true, true, 'publicado')`);

  await sql(`
    INSERT INTO comunidad (id, empresa_id, nombre, tipo, sede_id, curso_id, abierta, estado, archivada_en) VALUES
      ('${TEMA}', '${ANDINA}', 'Seguridad en planta', 'tema', NULL, NULL, true, 'activa', NULL),
      ('${SEDE_LIMA}', '${ANDINA}', 'Planta Lima', 'sede', '${LIMA}', NULL, false, 'activa', NULL),
      ('${SEDE_MINERA}', '${ANDINA}', 'Unidad Minera Sur', 'sede', '${MINERA}', NULL, false, 'activa', NULL),
      ('${ARCHIVADA}', '${ANDINA}', 'Brigada 2025', 'tema', NULL, NULL, false, 'archivada', now() - interval '10 days'),
      ('${CERRADA}', '${ANDINA}', 'Comité SST', 'tema', NULL, NULL, false, 'activa', NULL),
      ('${AQP.comunidad}', '${AREQUIPA}', 'Obra Cayma', 'curso', NULL, '${CURSO}', false, 'activa', NULL)`);
  const miembros: [string, string, string][] = [
    [TEMA, JUAN, 'miembro'],
    [TEMA, PEDRO, 'miembro'],
    [TEMA, ANA, 'moderador'],
    [TEMA, ROSA, 'miembro'],
    [TEMA, LUIS, 'miembro'],
    [SEDE_LIMA, JUAN, 'miembro'],
    [SEDE_LIMA, ANA, 'miembro'],
    [SEDE_LIMA, ROSA, 'miembro'],
    [SEDE_MINERA, PEDRO, 'miembro'],
    [SEDE_MINERA, LUIS, 'miembro'],
    [ARCHIVADA, JUAN, 'miembro'],
    [CERRADA, PEDRO, 'miembro'],
  ];
  await sql(`
    INSERT INTO miembro_comunidad (comunidad_id, usuario_id, rol) VALUES
      ${miembros.map(([c, u, r]) => `('${c}', '${u}', '${r}')`).join(', ')},
      ('${AQP.comunidad}', '${JOSE}', 'miembro')`);
  await sql(
    `UPDATE miembro_comunidad SET id = '${AQP.miembro}' WHERE comunidad_id = '${AQP.comunidad}'`,
  );

  await sql(`
    INSERT INTO publicacion (id, comunidad_id, autor_id, tipo, texto, opciones_encuesta, cierra_en,
                             evento_fecha, evento_lugar, evento_cupos, requiere_confirmacion) VALUES
      ('${P_LIMA}', '${SEDE_LIMA}', '${JUAN}', 'pregunta', '¿Dónde se guardan los arneses?', NULL, NULL, NULL, NULL, NULL, false),
      ('${P_MINERA}', '${SEDE_MINERA}', '${PEDRO}', 'pregunta', '¿Quién revisa las líneas de vida?', NULL, NULL, NULL, NULL, NULL, false),
      ('${P_ENCUESTA}', '${TEMA}', '${ANA}', 'encuesta', '¿Qué charla prefieren?', '["EPP", "Altura"]', now() + interval '7 days', NULL, NULL, NULL, false),
      ('${P_EVENTO}', '${TEMA}', '${CARLOS}', 'evento', 'Simulacro de evacuación', NULL, NULL, now() + interval '5 days', 'Patio central', 30, false),
      ('${P_ANUNCIO}', '${TEMA}', '${CARLOS}', 'anuncio', 'Nuevo procedimiento de bloqueo', NULL, NULL, NULL, NULL, NULL, true),
      ('${P_ARCHIVADA}', '${ARCHIVADA}', '${JUAN}', 'pregunta', '¿Quedan chalecos?', NULL, NULL, NULL, NULL, NULL, false),
      ('${AQP.publicacion}', '${AQP.comunidad}', '${JOSE}', 'encuesta', '¿Horario de la charla?', '["Mañana", "Tarde"]', now() + interval '7 days', NULL, NULL, NULL, false)`);
  await sql(`
    INSERT INTO comentario (id, publicacion_id, autor_id, texto) VALUES
      ('${C_MINERA}', '${P_MINERA}', '${LUIS}', 'El supervisor de turno.'),
      ('${C_ENCUESTA}', '${P_ENCUESTA}', '${JUAN}', 'Altura, por favor.'),
      ('${AQP.comentario}', '${AQP.publicacion}', '${JOSE}', 'En la mañana.')`);
  await sql(`
    INSERT INTO reaccion (id, publicacion_id, usuario_id) VALUES
      ('${REACCION}', '${P_ENCUESTA}', '${PEDRO}'), ('${AQP.reaccion}', '${AQP.publicacion}', '${JOSE}')`);
  await sql(`
    INSERT INTO voto_encuesta (id, publicacion_id, usuario_id, opcion) VALUES
      ('${VOTO}', '${P_ENCUESTA}', '${PEDRO}', 1), ('${AQP.voto}', '${AQP.publicacion}', '${JOSE}', 0)`);
  await sql(`
    INSERT INTO asistencia_evento (id, publicacion_id, usuario_id) VALUES ('${ASISTENCIA}', '${P_EVENTO}', '${JUAN}')`);
  await sql(`
    INSERT INTO lectura_anuncio (id, publicacion_id, usuario_id, leido_en) VALUES ('${LECTURA}', '${P_ANUNCIO}', '${JUAN}', now())`);
  // Arequipa: un evento y un anuncio para su asistencia y su lectura.
  await sql(`
    INSERT INTO publicacion (id, comunidad_id, autor_id, tipo, texto, evento_fecha, requiere_confirmacion) VALUES
      ('${id(211)}', '${AQP.comunidad}', '${JOSE}', 'evento', 'Charla de altura', now() + interval '3 days', false),
      ('${id(212)}', '${AQP.comunidad}', '${JOSE}', 'anuncio', 'Uso obligatorio de casco', NULL, true)`);
  await sql(`
    INSERT INTO asistencia_evento (id, publicacion_id, usuario_id) VALUES ('${AQP.asistencia}', '${id(211)}', '${JOSE}')`);
  await sql(`
    INSERT INTO lectura_anuncio (id, publicacion_id, usuario_id, leido_en) VALUES ('${AQP.lectura}', '${id(212)}', '${JOSE}', now())`);
  await sql(`
    INSERT INTO reporte_contenido (id, publicacion_id, comentario_id, usuario_id, motivo) VALUES
      ('${R_ENCUESTA}', '${P_ENCUESTA}', NULL, '${JUAN}', 'spam'),
      ('${R_MINERA}', NULL, '${C_MINERA}', '${PEDRO}', 'ofensivo'),
      ('${R_LIMA}', '${P_LIMA}', NULL, '${ANA}', 'informacion_falsa'),
      ('${AQP.reporte}', '${AQP.publicacion}', NULL, '${JOSE}', 'otro')`);

  await sql(`
    INSERT INTO insignia_usuario (id, usuario_id, insignia_id, obtenida_en)
    SELECT v.id::uuid, v.usuario::uuid, i.id, now() FROM (VALUES
      ('${INSIGNIA_JUAN}', '${JUAN}'), ('${INSIGNIA_PEDRO}', '${PEDRO}'), ('${AQP.insignia}', '${JOSE}')) AS v(id, usuario)
    JOIN insignia i ON i.clave = 'primer_certificado'`);
  await sql(`
    INSERT INTO registro_puntos (usuario_id, puntos, motivo, referencia_id, creado_en) VALUES
      ${PUNTOS_COMUNIDAD.map(([u, p, dias], i) => `('${u}', ${p}, 'comunidad', '${id(600 + i)}', now() - interval '${dias} days')`).join(',\n      ')}`);
  await sql(`
    INSERT INTO registro_puntos (id, usuario_id, puntos, motivo, referencia_id, creado_en) VALUES
      ('${AQP.puntos}', '${JOSE}', 75, 'comunidad', '${id(699)}', now() - interval '1 day')`);

  await sql(`
    INSERT INTO lead (id, aseguradora_id, empresa_nombre, ruc, contacto_nombre, email, celular,
                      rango_trabajadores, acepta_privacidad, estado) VALUES
      ('${LEAD_FESEGUROS}', '${FESEGUROS}', 'Transportes Lima S.A.C.', '20262262625', 'Lucía Ramos',
       'lucia.ramos@example.com', '987654321', '11_50', true, 'nuevo'),
      ('${LEAD_SUR}', '${SUR}', 'Pesquera Tacna S.A.', NULL, 'Mario Quispe',
       'mario.quispe@example.com', '987654322', '51_200', true, 'nuevo')`);
  await sql(`
    INSERT INTO lead_nota (id, lead_id, usuario_id, texto) VALUES
      ('${NOTA_FESEGUROS}', '${LEAD_FESEGUROS}', '${ADMIN_FESEGUROS}', 'Llamar el lunes.'),
      ('${NOTA_SUR}', '${LEAD_SUR}', '${ADMIN_SUR}', 'Pidió cotización.')`);
  await sql(`
    INSERT INTO cambio_correo (id, usuario_id, correo_nuevo, otp_hash, otp_expira_en) VALUES
      ('${CAMBIO_JUAN}', '${JUAN}', 'juan.nuevo@example.com', repeat('a', 64), now() + interval '10 minutes'),
      ('${CAMBIO_PEDRO}', '${PEDRO}', 'pedro.nuevo@example.com', repeat('b', 64), now() + interval '10 minutes'),
      ('${AQP.cambio}', '${JOSE}', 'jose.nuevo@example.com', repeat('c', 64), now() + interval '10 minutes')`);
}
