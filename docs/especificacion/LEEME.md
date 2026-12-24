# NOVIT Learning — Paquete de desarrollo para PAX

Versión 2.3 · 12 de diciembre de 2026 · NOVIT

> **Decisiones de NOVIT aplicadas (12/12/2026, #48).** Los `.md`, los `.feature` y `especificacion.json` incluyen las decisiones de las preguntas funcionales, con el issue de origen junto a cada cambio. El `.docx` y el `.pdf` del documento funcional y las páginas de `prototipo/` (por ejemplo, `Modelo de Datos.dc.html` y `API Endpoints.dc.html`) no se regeneraron y quedan desactualizados: manda el `.md`. Las respuestas de NOVIT de P-67 a P-74 (#128, #130 a #133, #136, #140 y #146) se incorporaron con #151, las de P-75 a P-94 (#153 a #159, #162, #166, #168, #169, #171, #174, #176, #178, #180 y #182), con #191, y las de P-96 a P-128 (#194 a #205, #208 a #222, #224, #227, #228 y #231), las decisiones de #98, #161 y #187 y los 77 casos aprobados de #163, #206 y #225, con #234. La de P-82 (#160, matrícula por el admin), con #233. Las de P-129 a P-131 (#235, #239 y #248), con #250. Las de P-132 a P-140 (#253 a #261), con los 26 casos de la etapa 4, con #265. Las de P-142 a P-146 (#271, #276, #278, #281 y #284), con #291. Las de P-147 a P-149 (#293 a #295), con #298. La de P-150 (#303), con #305. La de P-152 (#310, aceptar la invitación), con #306. Las de P-151 (#307) y P-153 (#312), con #308. Las de P-154 a P-159 (#316 y #319 a #323), con #326. Las de P-161 (#339, «Contenido SCORM») y P-162 (#336, asistentes de otras sedes en la charla), con #340: 84 tablas, 188 endpoints y 335 casos, 9 de ellos con la etiqueta `@propuesto`. La de P-160 (#330, nombrar admin a quien ya tiene cuenta), con HU-S01 (#90): agrega CP-ORG-19 con `@propuesto`, 336 casos. La de P-168 (#368, reenviar la invitación al admin activo que solo tiene PIN), con T-59 (#378): RN-USR-05, POST /usuarios/{id}/reenviar-invitacion (AE AA SA) y CP-ORG-20 con `@propuesto`, 337 casos. Las aprobaciones de la puerta de la etapa 4 (#97: los 10 casos que tenían `@propuesto` y los textos «Debe quedar al menos un superadmin activo.» y «Ya pediste 3 códigos. Espera una hora.»), el plazo de 2 años de la auditoría (#102) y CP-INT-12 con `@reemplazado` (lo reemplaza CP-EMI-10), con T-58 (#377): siguen 337 casos, solo CP-ORG-20 con `@propuesto`, y la e2e cuenta 336. Las de P-163 a P-167 (#344, #346, #348, #351 y #355), con #362: corrige y activa CP-USR-19; siguen los totales. La de P-166 (#351, punto 11: pantallas de comunidades del admin), con T-50 (#361): sección 5.15 del documento funcional. Las de P-170 (#370, 720p en el editor; CP-CUR-07 como excepción de la puerta de la etapa 5) y P-171 (#371, `crear-superadmin --reemitir`), con T-67 (#387): RN-CUR-07 y RN-USR-05; siguen los totales. La decisión de NOVIT del 16/12/2026 en #45 (opción A: Tablero de la consola), con T-69 (#410): sección 6.8 del documento funcional, por_empresa en GET /tablero y CP-REP-12 con `@propuesto`, 338 casos; la e2e cuenta 337. El pedido de NOVIT del 16/12/2026 de completar Inicio frente al prototipo, con T-73 (#418): sección 4.2 del documento funcional y CP-INI-01 y CP-INI-02 con `@propuesto` (textos de P-175, #425), 340 casos; la e2e cuenta 339. El mismo pedido para el curso y el reproductor, con T-74 (#419): la comunidad del curso, «Preguntar en la comunidad», «Rendir evaluación →» y CP-COM-22 con `@propuesto`, 341 casos; la e2e cuenta 340. La de P-178 (#433, punto 1: recordatorios manuales) con los detalles de P-180 (#443), con T-79 (#434): RN-NOT-07, POST /recordatorios (AE SA) y CP-NOT-16 a CP-NOT-18 con `@propuesto`, 344 casos; la e2e cuenta 343. La de P-178 (#433, punto 3: avance por ruta en la lista del admin) con los detalles de P-181 (#449), con T-82 (#437): avance_pct en GET /rutas y CP-RUT-14 con `@propuesto`, 345 casos; la e2e cuenta 344. La de P-178 (#433, puntos 6 y 7: historial de mis preguntas en el reproductor y «Moderan:») con P-182 (#450, aprobada el 20/12/2026), con T-84 (#439): filtros curso_id y autor en el feed, moderadores en GET /comunidades y CP-COM-23 y CP-COM-24 con `@propuesto`, 347 casos; la e2e cuenta 346. La de P-178 (#433, puntos 2 y 12), con T-80 (#435): la ficha del curso en `curso` (instructor, «Lo que aprenderás», habilidades y video de presentación; RN-CUR-11), GET /gestion/cursos/{id}/versiones («Historial de versiones») y CP-CUR-19 y CP-CUR-20 con `@propuesto`: 166 reglas, 190 endpoints y 349 casos; la e2e cuenta 348. La de P-178 (#433, punto 4: pestañas «Por curso» y «Certificados y vencimientos» de Reportes) con P-183 (#454), aprobada por NOVIT el 20/12/2026, con T-83 (#438): GET /reportes/cursos y GET /reportes/certificados (SU AE AA SA) y CP-REP-13 a CP-REP-15 con `@propuesto`, 192 endpoints y 352 casos; la e2e cuenta 351. La de P-178 (#433, punto 5: «Ver perfil» y avance por usuario) con P-184 (#456, aprobada el 20/12/2026), con T-81 (#436): GET /usuarios/{id} (SU AE AA SA), avance_pct en GET /usuarios y CP-USR-26 y CP-USR-27 con `@propuesto`, 193 endpoints y 354 casos; la e2e cuenta 353. La de P-178 (#433, puntos 8 a 10), con T-85 (#440): «Recomendados para tu puesto» (RN-RUT-05, recomendados en GET /cursos), el buscador de la cabecera del trabajador, «⬇ Descargar obligatorios» (RN-PRO-07) y CP-CUR-21, CP-CUR-22 y CP-PRO-25 con `@propuesto`: 170 reglas y 357 casos; la e2e cuenta 356. La de P-185 (#464, foto de perfil), aprobada por NOVIT el 20/12/2026, con T-89 (#465): `usuario.foto_url`, POST y DELETE /me/foto (TR SU AE AA SA), `foto_url` en GET /me y en las respuestas que traen al autor, y CP-USR-28 a CP-USR-30 con `@propuesto`: 202 endpoints y 360 casos; la e2e cuenta 359. La de P-188 (#496, sorteo sin repetir entre intentos), aprobada por NOVIT el 21/12/2026, con T-103 (#497): RN-EVA-02 ajustada y CP-EVA-17 y CP-EVA-18 con `@propuesto`, 369 casos; la e2e cuenta 361. NOVIT aprobó el texto de CP-EVA-17 y CP-EVA-18 el 21/12/2026: dejan `@propuesto`. El 22/12/2026 aprobó los 24 casos restantes para la puerta de la etapa 5 (#386): ya ningún caso lleva `@propuesto`. T-135 (#562, plantillas de correo por rol), aprobada por NOVIT el 24/12/2026: RN-NOT-08 a RN-NOT-10 y RN-NOT-12, CP-NOT-19 a CP-NOT-33 y CP-NOT-36 a CP-NOT-43 con `@propuesto`; 171 reglas y 385 casos.

Plataforma de capacitación SST «Escuela de Prevención» que FeSeguros ofrece a las empresas que asegura. Este paquete tiene todo lo que PAX necesita para construirla.

## Cómo usarlo

1. Copia la carpeta completa en `docs/especificacion/` del repositorio.
2. Copia `CLAUDE.md` en la raíz del repositorio.
3. Lee los documentos en el orden de la tabla.

## Contenido

| Orden | Archivo | Qué es |
| --- | --- | --- |
| 1 | `documento-funcional/01-documento-funcional.md` (también `.docx` y `.pdf`) | **Fuente de verdad.** Alcance, roles, historias de usuario con criterios de aceptación, flujos, stack, fases y no funcionales |
| 2 | `especificacion/03-modelo-de-datos.md` | Stack, convenciones, 15 módulos y 85 tablas con campos, tipos y llaves |
| 3 | `especificacion/04-diagrama-er.md` | Diagrama entidad-relación por módulo (Mermaid) |
| 4 | `especificacion/05-enums-y-catalogos.md` | Roles, 67 enums con el significado de cada valor y la matriz de permisos por rol (decisión #58) |
| 5 | `especificacion/06-reglas-de-negocio-y-validacion.md` | 167 reglas RN-MÓDULO-NN con mensaje, capa y código HTTP |
| 6 | `especificacion/07-api-rest.md` | 195 endpoints en 17 dominios, integración Emifast con ejemplos y códigos de error |
| 7 | `especificacion/08-maquinas-de-estado.md` | 19 entidades con estados y transiciones permitidas (Mermaid) |
| 8 | `especificacion/09-casos-de-prueba.md` | 385 casos de aceptación con pasos, resultado esperado y Gherkin, y la cobertura de las reglas |
| — | `especificacion/gherkin/*.feature` | Los mismos casos en Gherkin, uno por módulo, para Playwright o Jest |
| — | `especificacion/especificacion.json` | Todo lo anterior en JSON, para leerlo por programa |
| — | `prototipo/Índice.dc.html` | Prototipos navegables. Abrir con doble clic en Chrome o Edge; funcionan sin internet, salvo las fuentes |
| — | `plantillas/` | Plantilla Excel de importación del banco de preguntas y ejemplo del Excel de calificaciones |

## Prototipos incluidos

- **NOVIT Learning:** la aplicación con tres roles: Alumno, Admin corporativo y Superadmin NOVIT. Se elige el rol en la barra superior.
- **Activación por DNI:** el flujo móvil del trabajador. El caso feliz es DNI 45781236, apellido Mamani, correo juan.quispe@example.com, código 482913 y PIN 274915.
- **Kit de arranque, Constancia SCTR con QR y Reporte de cumplimiento SUNAFIL.**
- **Reporte de avance e Informe de encuesta:** los informes que descarga el cliente.
- **FeSeguros:** el portal público.
- Las páginas de documentación técnica, en versión navegable.

## Reglas para PAX

- Ante una diferencia entre documentos, manda el **documento funcional**; después, las reglas de negocio; el prototipo es solo referencia visual.
- Una regla o un caso de prueba se cita siempre por su código (RN-ACT-05, CP-ACT-03) en commits, PR y pruebas.
- Las dudas se abren como issue con la etiqueta `pregunta-funcional`; no se inventa comportamiento.
- Fuera de alcance: IA, licencias y pagos, «Mi plan», evaluación entre pares e integración con Odoo.
