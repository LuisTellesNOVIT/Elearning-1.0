/**
 * Casos CP-… que la CI exige en verde. Al construir una historia, agrega aquí sus casos
 * junto con sus pasos en `casos/pasos/`. Los demás quedan pendientes, nunca aprobados.
 */
export const CASOS_ACTIVOS: readonly string[] = [
  // HU-A02 · Usuarios, sedes y puestos (#60)
  'CP-USR-01',
  'CP-USR-02',
  'CP-USR-03',
  'CP-USR-04',
  'CP-USR-06',
  'CP-USR-07',
  // #306 · Aceptar la invitación (POST /auth/activar y /activar/[token]).
  'CP-USR-08',
  'CP-USR-09',
  'CP-USR-10',
  'CP-USR-11',
  'CP-USR-13',
  'CP-USR-14',
  'CP-USR-15',
  'CP-SEG-09',
  // HU-T01 · Acceso e inicio de sesión (#59).
  'CP-SEG-01',
  'CP-SEG-02',
  'CP-SEG-03',
  'CP-SEG-04',
  'CP-SEG-05',
  'CP-SEG-06',
  'CP-SEG-07',
  'CP-SEG-08',
  'CP-SEG-11',
  'CP-SEG-12',
  'CP-SEG-13',
  'CP-SEG-19',
  'CP-SEG-20',
  'CP-SEG-21',
  // T-56 · SSO con el proveedor OIDC simulado (#375): pasos en casos/pasos/acceso-y-seguridad-sso.ts.
  'CP-SEG-14',
  'CP-SEG-15',
  'CP-SEG-18',
  // T-14 · Ajustes del acceso (#143): empresa suspendida (RN-ORG-03).
  'CP-ORG-03',
  // HU-A04 · Banco de preguntas (#68). CP-BAN-13 se cierra con HU-T06 (#66) y CP-BAN-10 y CP-BAN-14
  // con HU-A05 (#69), más abajo.
  'CP-BAN-01',
  'CP-BAN-02',
  'CP-BAN-04',
  'CP-BAN-05',
  'CP-BAN-06',
  'CP-BAN-07',
  'CP-BAN-08',
  'CP-BAN-09',
  'CP-BAN-11',
  'CP-BAN-12',
  // HU-T03 · Mis cursos y catálogo (#63). CP-PRO-16, CP-CUR-11 y CP-CUR-12 se activaron con T-53
  // (#372): pasos en casos/pasos/cursos-trabajador.ts.
  'CP-PRO-07',
  'CP-PRO-11',
  'CP-SEG-22',
  'CP-PRO-16',
  'CP-CUR-11',
  'CP-CUR-12',
  // HU-T02 · Inicio (#62). CP-PRO-14 y CP-PRO-15 (este también a 360 px) se activaron con T-53
  // (#372): pasos en casos/pasos/cursos-trabajador.ts.
  'CP-PRO-14',
  'CP-PRO-15',
  // HU-T04 · Detalle del curso y reseña (#64). CP-CUR-13 y CP-PRO-17 se activaron con T-53 (#372):
  // pasos en casos/pasos/detalle-curso.ts.
  'CP-PRO-05',
  'CP-PRO-06',
  'CP-CUR-13',
  'CP-PRO-17',
  // HU-A03 · Cursos, editor y SCORM (#67). Pendiente: CP-CUR-07 (HLS, #161). CP-CUR-10 se activa
  // con HU-T08 (#70), más abajo. CP-CUR-14 se activó con T-53 (#372) en casos/pasos/cursos-gestion.ts.
  'CP-CUR-01',
  'CP-CUR-02',
  'CP-CUR-03',
  'CP-CUR-04',
  'CP-CUR-06',
  'CP-CUR-08',
  'CP-CUR-09',
  'CP-CUR-14',
  // HU-A05 · Evaluación final (configurar) (#69).
  'CP-EVA-09',
  'CP-BAN-10',
  'CP-BAN-14',
  // HU-T05 · Reproductor de lecciones (#65). CP-CUR-07 (HLS) espera a #161 y CP-PRO-04 (sin conexión)
  // pasó a HU-T13 (#162). CP-PRO-18, 19 y 20 se activaron con T-53 (#372): pasos en
  // casos/pasos/reproductor-avance.ts.
  'CP-PRO-01',
  'CP-PRO-02',
  'CP-PRO-08',
  'CP-PRO-09',
  'CP-PRO-10',
  'CP-PRO-13',
  'CP-PRO-18',
  'CP-PRO-19',
  'CP-PRO-20',
  // HU-T06 · Evaluación final (rendir) (#66). CP-EVA-05 se cierra con HU-A06 (#72) y CP-EVA-02 con
  // HU-T08 (#70), más abajo.
  'CP-PRO-03',
  'CP-EVA-01',
  'CP-EVA-03',
  'CP-EVA-04',
  'CP-EVA-06',
  'CP-EVA-07',
  'CP-EVA-08',
  'CP-EVA-10',
  'CP-EVA-11',
  'CP-EVA-12',
  'CP-EVA-13',
  'CP-EVA-14',
  'CP-EVA-15',
  'CP-EVA-16',
  // T-103 · Sorteo sin repetir entre intentos (#497, P-188 #496, RN-EVA-02).
  'CP-EVA-17',
  'CP-EVA-18',
  'CP-BAN-13',
  // T-20 · Hallazgos M3 de la revisión de la etapa 1 (#185, #94). CP-CUR-05 prueba la matrícula
  // nueva con la autoinscripción y con la del admin (POST /matriculas, T-26 #233).
  'CP-CUR-05',
  'CP-BAN-03',
  // HU-A01 · Tablero (#71): la parte del Tablero de CP-REP-03 y CP-REP-05 (la del reporte de avance
  // la agrega HU-A10, #74). CP-REP-06 (aprobado en P-108 #206) se activó con T-30 (#245, #95 B7);
  // pruebas/tablero.spec.ts sigue probando su pantalla en 1280 y 360 px.
  'CP-REP-03',
  'CP-REP-04',
  'CP-REP-05',
  'CP-REP-06',
  // HU-A10 · Reportes (#74): la parte del reporte de avance de CP-REP-03 y CP-REP-05 (arriba), y
  // CP-REP-01, 02 y 07 a 11, aprobados en #206 (P-99 a P-102).
  'CP-REP-01',
  'CP-REP-02',
  'CP-REP-07',
  'CP-REP-08',
  'CP-REP-09',
  'CP-REP-10',
  'CP-REP-11',
  // T-69 · Tablero de la consola (#410, decisión de NOVIT en #45): pasos en
  // casos/pasos/tablero-consola.ts.
  'CP-REP-12',
  // T-83 · «Por curso» y «Certificados y vencimientos» (#438; P-178 #433, P-183 #454).
  'CP-REP-13',
  'CP-REP-14',
  'CP-REP-15',
  // T-73 · Inicio con comunidades y logros (#418; DF §4.2, decisión #155; P-175 #425): pasos en
  // casos/pasos/inicio-comunidades.ts.
  'CP-INI-01',
  'CP-INI-02',
  // T-79 · Recordatorios manuales (#434; P-178 #433, P-180 #443): pasos en casos/pasos/recordatorios.ts.
  'CP-NOT-16',
  'CP-NOT-17',
  'CP-NOT-18',
  // T-135 · Plantillas de correo por rol (#562): pasos en casos/pasos/plantillas-correo.ts.
  'CP-NOT-19',
  'CP-NOT-20',
  'CP-NOT-21',
  'CP-NOT-22',
  'CP-NOT-23',
  'CP-NOT-24',
  'CP-NOT-25',
  // Avisos por hecho (#562): pasos en casos/pasos/avisos-por-hecho.ts.
  'CP-NOT-26',
  'CP-NOT-27',
  'CP-NOT-28',
  'CP-NOT-29',
  'CP-NOT-30',
  'CP-NOT-31',
  'CP-NOT-32',
  'CP-NOT-33',
  // T-26 · Matrícula por la empresa: POST /matriculas y «Matricular trabajadores» (#233, P-82 #160).
  // CP-PRO-07 (arriba) matricula ahora con POST /matriculas.
  'CP-PRO-12',
  // HU-A06 · Calificaciones (#72). La parte «Requieren acción» de CP-CER-02 se prueba en
  // pruebas/calificaciones.spec.ts y en la integración; el escenario entero espera al job de
  // vencimiento (HU-T08). CP-CAL-09 se activó con T-30 (#245, #95 B7) con datos propios: una empresa
  // con David Pari y 247 calificaciones, porque CP-CAL-01 a 05 leen la semilla en paralelo.
  'CP-CAL-01',
  'CP-CAL-02',
  'CP-CAL-03',
  'CP-CAL-04',
  'CP-CAL-05',
  'CP-CAL-06',
  'CP-CAL-07',
  'CP-CAL-08',
  'CP-CAL-09',
  'CP-CAL-10',
  'CP-EVA-05',
  // HU-T08 · Certificados (trabajador) (#70). CP-CER-11 a 14 los aprobó NOVIT en P-108 (#206).
  'CP-EVA-02',
  'CP-CUR-10',
  'CP-CER-01',
  'CP-CER-02',
  'CP-CER-03',
  'CP-CER-04',
  'CP-CER-05',
  'CP-CER-07',
  'CP-CER-08',
  'CP-CER-09',
  'CP-CER-10',
  'CP-CER-11',
  'CP-CER-12',
  'CP-CER-13',
  'CP-CER-14',
  // HU-A09 · Certificados (admin) (#73). CP-CER-15 a 17 los aprobó NOVIT en P-108 (#206). El
  // superadmin revoca (CP-CER-06) en Consola › Clientes › Certificados (T-71 #412, decisión #45).
  'CP-CER-06',
  'CP-CER-15',
  'CP-CER-16',
  'CP-CER-17',
  // HU-S04 · Integraciones de la plataforma (#75). CP-NOT-04, 05 y 06 se activaron con T-30 (#245,
  // #95 B7): el job diario de certificados genera sus avisos. CP-NOT-08 usa un trabajador
  // activo, como dice su «Dado» desde P-131 (#248; #95 M4). CP-NOT-01, 02, 03 y 09, CP-INT-05 y
  // CP-INT-10 se activaron con T-55 (#374): corren en la API controlada del escenario
  // (casos/api-controlada.ts), con el reloj de las notificaciones, la cola y los proveedores bajo
  // control del paso; pasos en casos/pasos/notificaciones.ts y leads-e-integraciones.ts. CP-INT-09
  // (leads) va con HU-S03 (#92), más abajo.
  'CP-NOT-01',
  'CP-NOT-02',
  'CP-NOT-03',
  'CP-NOT-09',
  'CP-INT-05',
  'CP-INT-10',
  'CP-INT-01',
  'CP-INT-02',
  'CP-INT-03',
  'CP-INT-04',
  'CP-INT-06',
  'CP-INT-07',
  'CP-INT-08',
  'CP-INT-11',
  // CP-INT-12 (etapa 2, P-106 #204: Emifast sin API) lo reemplaza HU-E01 (#76): Emifast ya se
  // prueba, se activa y sincroniza. Lo cubren CP-EMI-10 y la prueba de integración de la API.
  'CP-INT-13',
  'CP-NOT-07',
  'CP-NOT-04',
  'CP-NOT-05',
  'CP-NOT-06',
  'CP-NOT-08',
  // HU-T14 · Autoactivación por DNI (#77). CP-ORG-13 (logo de la empresa en la activación) cierra
  // con esta pantalla (P-141 #269).
  'CP-ACT-03',
  'CP-ACT-04',
  'CP-ACT-05',
  'CP-ACT-06',
  'CP-ACT-07',
  'CP-ACT-08',
  'CP-ACT-09',
  'CP-ACT-10',
  'CP-ACT-20',
  'CP-ACT-21',
  'CP-ACT-23',
  'CP-ACT-25',
  'CP-ACT-26',
  'CP-ACT-27',
  'CP-ACT-28',
  'CP-ORG-13',
  // HU-A14 · Activación, lado admin de empresa (#78): panel, solicitudes, charlas, sello, job del
  // lunes y reporte SUNAFIL. CP-ACT-24 (sin arranque) es de HU-S05 #79.
  'CP-ACT-11',
  'CP-ACT-13',
  'CP-ACT-14',
  'CP-ACT-16',
  'CP-ACT-22',
  'CP-ACT-29',
  'CP-ACT-30',
  'CP-ACT-31',
  'CP-ACT-32',
  'CP-ACT-33',
  'CP-ACT-34',
  // HU-A11 · Encuestas, lado admin (#82): configuración, categorías, disparadores, recordatorio,
  // dashboard, informe PDF y resumen por WhatsApp.
  'CP-ENC-01',
  'CP-ENC-02',
  'CP-ENC-03',
  'CP-ENC-06',
  'CP-ENC-07',
  'CP-ENC-08',
  'CP-ENC-09',
  'CP-ENC-10',
  'CP-ENC-11',
  'CP-ENC-12',
  'CP-ENC-13',
  'CP-ENC-14',
  'CP-ENC-15',
  'CP-ENC-16',
  'CP-ENC-17',
  // HU-T07 · Encuesta de satisfacción, lado trabajador (#84): por enlace y dentro de la plataforma.
  'CP-ENC-04',
  'CP-ENC-05',
  'CP-ENC-18',
  'CP-ENC-19',
  'CP-ENC-20',
  // HU-A07 · Rutas de aprendizaje, lado admin (#80). CP-RUT-12 y CP-RUT-13, de HU-T11 (#85), más abajo.
  'CP-RUT-01',
  'CP-RUT-02',
  'CP-RUT-03',
  'CP-RUT-04',
  'CP-RUT-05',
  'CP-RUT-06',
  'CP-RUT-07',
  'CP-RUT-08',
  'CP-RUT-09',
  'CP-RUT-10',
  'CP-RUT-11',
  // HU-T11 · Rutas, lado trabajador (#85).
  'CP-RUT-12',
  'CP-RUT-13',
  // T-82 · Avance por ruta en la lista del admin (#437; P-178 #433, P-181 #449).
  'CP-RUT-14',
  // HU-A08 · Automatizaciones (#81). Casos de P-125 (#237); la evaluación de las 07:00 y la segunda
  // entrega del evento corren con tarea-automatizaciones y el momento del escenario.
  'CP-NOT-10',
  'CP-NOT-11',
  'CP-NOT-12',
  'CP-NOT-13',
  'CP-NOT-14',
  'CP-NOT-15',
  // HU-A13 · Personalización (#83). CP-ORG-13 lo activa HU-T14 (#77) con la activación por DNI
  // (P-141 #269); lo demás de ese caso se prueba en pruebas/personalizacion.spec.ts y en la API.
  'CP-ORG-07',
  'CP-ORG-08',
  'CP-ORG-09',
  'CP-ORG-14',
  // HU-T13 · Móvil y modo offline (#86). CP-PRO-21 a 24 los aprobó NOVIT en P-125 (#225).
  'CP-PRO-04',
  'CP-PRO-21',
  'CP-PRO-22',
  'CP-PRO-23',
  'CP-PRO-24',
  // HU-E01 · API de entrada para Emifast (#76). Pasos en casos/pasos/emifast.ts; CP-EMI-14 (QR o
  // invitación, #306) en casos/pasos/activacion-emifast.ts (T-45 #308).
  'CP-EMI-01',
  'CP-EMI-02',
  'CP-EMI-03',
  'CP-EMI-04',
  'CP-EMI-05',
  'CP-EMI-06',
  'CP-EMI-07',
  'CP-EMI-08',
  'CP-EMI-09',
  'CP-EMI-10',
  'CP-EMI-11',
  'CP-EMI-12',
  'CP-EMI-13',
  'CP-EMI-14',
  'CP-EMI-15',
  'CP-EMI-16',
  'CP-EMI-17',
  'CP-EMI-18',
  'CP-EMI-19',
  'CP-EMI-20',
  'CP-EMI-21',
  // T-167 · Cliente y usuarios por Excel (#614): pasos en casos/pasos/planilla-excel.ts. CP-EMI-23 y
  // CP-EMI-26 se prueban en apps/api/test/planilla-excel.integracion.test.ts.
  'CP-EMI-22',
  'CP-EMI-24',
  'CP-EMI-25',
  'CP-ACT-01',
  'CP-ACT-02',
  'CP-ACT-17',
  // T-45 (#308, hallazgo A2 de #96): renovación continua, hueco y dos pólizas vigentes (RN-ACT-02).
  // Pasos en casos/pasos/activacion-emifast.ts.
  'CP-ACT-18',
  'CP-ACT-19',
  // HU-S05 · Activación por empresa (#79): vista de la aseguradora, inclusiones SCTR y aviso de
  // «sin arranque» (P-149 #295).
  'CP-ACT-12',
  'CP-ACT-15',
  'CP-ACT-24',
  'CP-ACT-35',
  'CP-ACT-36',
  'CP-ACT-37',
  // HU-S02 · Catálogo global de cursos (#91; P-139 #260).
  'CP-CUR-15',
  'CP-CUR-16',
  'CP-CUR-17',
  // HU-S06 · Equipo de la consola (#325, P-157 #321). Pasos en casos/pasos/equipo-consola.ts. CP-USR-24
  // se activó con T-55 (#374): la carrera entre los dos últimos superadmin corre en la API
  // controlada del escenario, que cuenta solo a sus dos superadmin (la base compartida tiene los de
  // los demás escenarios), con el candado y la consulta reales.
  'CP-USR-22',
  'CP-USR-23',
  'CP-USR-24',
  'CP-USR-25',
  // T-81 · «Ver perfil» y «Avance» en Usuarios (#436; P-178 #433, P-184 #456): pasos en
  // casos/pasos/perfil-usuario.ts.
  'CP-USR-26',
  'CP-USR-27',
  // T-89 · Foto de perfil (#465, P-185 #464). Pasos en casos/pasos/foto-perfil.ts.
  'CP-USR-28',
  'CP-USR-29',
  'CP-USR-30',
  // T-48 · Selector «Sede» en Modo charla (#324, P-154 #316). Pasos en casos/pasos/activacion-admin.ts.
  'CP-ACT-38',
  // T-49 · Contenido SCORM del admin (#340, P-161 #339). Pasos en casos/pasos/contenido-scorm.ts.
  'CP-CUR-18',
  // HU-T10 · Logros y Mi rendimiento (#88; P-159 #323). Pasos en casos/pasos/logros.ts. CP-LOG-03 (tope diario de comunidad)
  // usa las publicaciones y los comentarios de HU-T09 (#87).
  'CP-LOG-01',
  'CP-LOG-02',
  'CP-LOG-03',
  'CP-LOG-04',
  'CP-LOG-05',
  'CP-LOG-06',
  'CP-LOG-07',
  'CP-LOG-08',
  // HU-T12 · Perfil y preferencias (#89; P-135 #256, P-142 #271, P-155 #319). Pasos en
  // casos/pasos/perfil.ts. CP-USR-19 usa el paso 3 corregido con P-165 (#348, opción a; T-51 #362).
  'CP-USR-16',
  'CP-USR-18',
  'CP-USR-19',
  'CP-USR-20',
  'CP-USR-21',
  // HU-S01 · Consola de clientes (#90, P-136 #257, P-156 #320, P-160 #330). Pasos en
  // casos/pasos/consola-clientes.ts.
  'CP-ORG-01',
  'CP-ORG-02',
  'CP-ORG-10',
  'CP-ORG-11',
  'CP-ORG-15',
  'CP-ORG-16',
  'CP-ORG-17',
  'CP-ORG-18',
  'CP-ORG-19',
  // T-59 · Reenvío de la invitación al admin activo con PIN (#378, P-168 #368). Pasos en
  // casos/pasos/reenvio-admin-pin.ts.
  'CP-ORG-20',
  // HU-T09 · Comunidades (#87; P-132 #253, P-158 #322). Pasos en casos/pasos/comunidades.ts.
  'CP-COM-01',
  'CP-COM-02',
  'CP-COM-03',
  'CP-COM-04',
  'CP-COM-05',
  'CP-COM-06',
  'CP-COM-07',
  'CP-COM-08',
  'CP-COM-09',
  'CP-COM-10',
  'CP-COM-11',
  'CP-COM-12',
  'CP-COM-13',
  'CP-COM-14',
  'CP-COM-15',
  'CP-COM-16',
  'CP-COM-17',
  'CP-COM-18',
  'CP-COM-19',
  'CP-COM-20',
  'CP-COM-21',
  // T-74 · Comunidad del curso, «Preguntar en la comunidad» y «Rendir evaluación →» (#419): pasos en
  // casos/pasos/comunidad-curso.ts.
  'CP-COM-22',
  // T-84 · «📋 Historial» del reproductor y «Moderan:» (#439, P-178 #433): pasos en
  // casos/pasos/historial-moderadores.ts.
  'CP-COM-23',
  'CP-COM-24',
  // T-80 · Ficha del curso e historial de versiones (#435; P-178 #433, puntos 2 y 12): pasos en
  // casos/pasos/ficha-curso.ts.
  'CP-CUR-19',
  'CP-CUR-20',
  // T-85 · Recomendados por puesto, buscador de la cabecera y «Descargar obligatorios» (#440; P-178
  // #433, puntos 8 a 10): pasos en casos/pasos/recomendados-y-buscador.ts.
  'CP-CUR-21',
  'CP-CUR-22',
  'CP-PRO-25',
  // HU-S03 · Leads (#92, P-137 #258, P-138 #259). Pasos en casos/pasos/leads.ts. El «a las 10:00» de
  // CP-LEA-06 (RN-NOT-02) se prueba con el reloj fijo en apps/api/test/leads.integracion.test.ts.
  'CP-LEA-01',
  'CP-LEA-02',
  'CP-LEA-03',
  'CP-LEA-04',
  'CP-LEA-05',
  'CP-LEA-06',
  'CP-LEA-07',
  'CP-LEA-08',
  'CP-LEA-09',
  'CP-LEA-10',
  'CP-LEA-11',
  'CP-INT-09',
  // T-54 · Casos pendientes de organización, usuarios y auditoría (#373). Pasos en
  // casos/pasos/auditoria.ts (CP-SEG-16 y CP-SEG-17), alcance-supervisor.ts (CP-SEG-10 y CP-ORG-12),
  // estructura-organizacion.ts (CP-ORG-04, 05 y 06) y usuarios-baja-e-invitacion.ts (CP-USR-05, 12
  // y 17). CP-USR-05 reveló que la baja manual no cerraba las matrículas abiertas (RN-USR-06).
  'CP-SEG-16',
  'CP-SEG-10',
  'CP-SEG-17',
  'CP-ORG-04',
  'CP-ORG-05',
  'CP-ORG-06',
  'CP-ORG-12',
  'CP-USR-05',
  'CP-USR-12',
  'CP-USR-17',
  // T-160 · Repaso después de aprobar (#601): pasos en casos/pasos/repasos.ts. CP-RPS-06 y CP-RPS-07 se
  // prueban con el reloj fijo en apps/api/test/repasos.integracion.test.ts.
  'CP-RPS-01',
  'CP-RPS-02',
  'CP-RPS-03',
  'CP-RPS-04',
  'CP-RPS-05',
  // T-170 · Práctica en el puesto (#621): pasos en casos/pasos/practicas.ts. CP-PRA-04, CP-PRA-05 y
  // CP-PRA-11 se prueban con el reloj fijo en la integración de la API.
  'CP-PRA-01',
  'CP-PRA-02',
  'CP-PRA-03',
  'CP-PRA-06',
  'CP-PRA-07',
  'CP-PRA-08',
  'CP-PRA-09',
  'CP-PRA-10',
];
