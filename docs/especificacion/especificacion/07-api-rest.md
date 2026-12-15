# API REST v1

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.3 · 12 de diciembre de 2026

177 endpoints en 17 dominios. Base `/v1`, JSON, JWT con refresh; OpenAPI 3 generado desde los DTO.

## Roles

**TR** Trabajador · **SU** Supervisor · **AE** Admin empresa · **AA** Admin aseguradora · **SA** Superadmin NOVIT · **EF** Emifast (máquina) · **PUB** Público

## 1. Autenticación y 2FA

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| POST | `/auth/login` | Login con correo o documento (DNI, CE o pasaporte, decisión #39) + contraseña o PIN. Responde tokens o {requiere_2fa:true, canal, desafio_id}. Si el documento o el correo y la clave coinciden en más de una empresa, pide elegir la empresa después de validar la clave (decisiones #4 y #116). El selector responde 200 {requiere_empresa:true, empresas:[{id, nombre}]} sin tokens y la web repite el login con empresa_id; con una sola aseguradora, el documento se busca en todas sus empresas (decisión #130). En el primer ingreso entrega los tokens con debe_cambiar_password:true (decisión #130). Empresa suspendida o dada de baja: RN-ORG-03 (decisión #146). Acepta de 9 a 12 dígitos como CE o pasaporte; con 7 dígitos o menos sigue siendo un DNI mal escrito (CP-SEG-02) (P-144, #278). | PUB | RN-SEG-01..03, RN-ORG-03 |
| POST | `/auth/2fa/verificar` | Valida el código de 6 dígitos del desafío; opción recordar_dispositivo. El tercer código incorrecto bloquea la cuenta 15 minutos y responde 423 BLOQUEADO. Recordar el dispositivo vale para todos los roles, incluido el superadmin (decisión #130). | PUB | RN-SEG-05..07 |
| POST | `/auth/2fa/reenviar` | Reenvía el código (1 cada 60 s). No reinicia los intentos del desafío (decisión #130). | PUB | RN-SEG-06 |
| POST | `/auth/refresh` | Rota el refresh token (cookie httpOnly). | PUB | RN-SEG-09 |
| POST | `/auth/logout` | Revoca la sesión actual con todas las rotaciones de su familia (sesion_acceso.familia_id), o todas con ?todas=true; su token de acceso deja de valer de inmediato (decisión #146). | TR SU AE AA SA | RN-SEG-09 |
| POST | `/auth/activar` | Activa la cuenta invitada con el enlace de invitación (token_acceso de tipo invitacion) y define contraseña; marca el enlace como usado. Un enlace vencido, usado o anulado responde 410 ENLACE_VENCIDO (decisión #115). | PUB | RN-USR-05, RN-SEG-02, RN-SEG-13 |
| POST | `/auth/recuperar` | Envía el enlace de recuperación (token_acceso de tipo recuperacion, vence en 1 hora) por correo o WhatsApp. En la etapa 0 solo por correo; WhatsApp desde la etapa 2 (decisión #3). Responde siempre 202, en tiempo constante, exista o no la cuenta; hasta 3 por hora por cuenta. Si el correo está en cuentas de más de una empresa, envía un enlace por empresa (decisiones #115 y #116). | PUB | RN-SEG-14, RN-SEG-13 |
| POST | `/auth/restablecer` | Define la nueva contraseña con el enlace de recuperación; marca el enlace como usado, anula los demás enlaces de recuperación del usuario y revoca los dispositivos recordados (decisión #8). Un enlace vencido, usado o anulado responde 410 ENLACE_VENCIDO (decisión #115). También revoca las sesiones abiertas de la cuenta (decisión #130). | PUB | RN-SEG-02, RN-SEG-07, RN-SEG-13, RN-SEG-14 |
| GET | `/auth/sso/{proveedor}` | Inicia SSO Microsoft/Google. Después pide el 2FA según RN-SEG-04 (decisión #99). Usa la aplicación de NOVIT del proveedor, con sus claves en variables de entorno; si faltan, responde 404 NO_ENCONTRADO (proveedor no disponible) (decisión #132). Recibe empresa_id cuando la persona ya eligió la empresa en el selector (decisión #140). Mientras el login no muestre los botones, el ingreso se inicia con el enlace /v1/auth/sso/microsoft o /v1/auth/sso/google (decisión #140). | PUB | RN-SEG-10, RN-SEG-04 |
| GET | `/auth/sso/{proveedor}/retorno` | Retorno del proveedor SSO: valida el dominio permitido y que el usuario exista en la empresa; luego pide el 2FA según RN-SEG-04 (decisión #8). Exige el correo verificado por el proveedor: email_verified en Google y xms_edov en Microsoft (decisión #132). Redirige a la pantalla /ingresar/sso de la web y ningún token viaja en la URL: sin código, la sesión queda en la cookie httpOnly del refresh (RN-SEG-09) y la web entra al portal del rol (Inicio, Tablero o Consola); con código, la web muestra «Verificación en dos pasos» con «Recordar este dispositivo por 30 días» (RN-SEG-07). Los datos del paso siguiente van en el fragmento de la URL (#…), que no llega al servidor, y la web lo borra al leerlo. Si el correo tiene cuenta en más de una empresa, la web muestra el selector «Elige la empresa» y la persona vuelve a pasar por el proveedor con la empresa elegida. Si se rechaza, la web muestra «No pudimos iniciar tu sesión» con el mensaje de la regla y el enlace «Volver a ingresar»; si la persona canceló o el proveedor falló: «No pudimos completar el ingreso con Microsoft o Google. Inténtalo de nuevo.». Un cliente de la API (no un navegador) recibe el 401, 403 o 423 en JSON (decisión #140). | PUB | RN-SEG-10, RN-SEG-04, RN-SEG-07 |
| GET · POST · PATCH · DELETE | `/sso` | Administra las conexiones SSO de la empresa (conexion_sso): proveedor, dominio permitido y activa (decisión #8). El dominio se guarda en minúscula y se compara exacto. Una conexión repetida (misma empresa, proveedor y dominio) responde 409 CONFLICTO «Ya existe una conexión de ese proveedor para ese dominio.»; el mismo dominio puede estar en dos empresas (decisión #132). Es lo único que muestra la pantalla de Integraciones de la empresa (decisión #131). | AE SA | RN-SEG-10, RN-SEG-08 |
| GET | `/me` | Perfil, roles, alcance y marca del portal. Trae la URL firmada de 15 minutos del logo de la empresa (P-117, #216). | TR SU AE AA SA |  |
| PATCH | `/me` | Edita los datos del propio perfil (decisión #8). Cambiar el correo limpia usuario.correo_invalido_en (RN-NOT-03, P-104 #202). Campos (P-135, #256): «Perfil › Mis datos» muestra nombres, apellidos, documento, empresa, sede, área y puesto sin editar: los cambia el admin. PATCH /me edita solo el correo y el celular; otro campo responde 422 y no cambia nada (CP-USR-18). Correo: se confirma con un código de 6 dígitos que se envía al correo nuevo (vence en 10 minutos, 3 intentos, como RN-ACT-06). PATCH /me con email no cambia el correo: guarda el pedido, envía el código al correo nuevo y responde 202; el cambio lo aplica POST /me/correo/confirmar (P-142, #271); aplica RN-USR-03 (único por empresa, 409 CONFLICTO) y RN-ACT-05 (409 CORREO_LIMITE); al confirmarlo se limpia correo_invalido_en y se avisa al correo anterior. Celular: formato de RN-USR-04; si cambia, acepta_whatsapp vuelve a false y la persona debe aceptarlo de nuevo, porque el consentimiento era para el número anterior. Cada cambio queda auditado. Foto, perfil público y LinkedIn quedan fuera de alcance; el selector de idioma sigue oculto (decisión #47). | TR SU AE AA SA | RN-USR-03, RN-USR-04, RN-ACT-05, RN-ACT-06, RN-NOT-03, RN-NOT-05 |
| POST | `/me/password` | Cambia la propia contraseña; obligatorio en el primer ingreso (debe_cambiar_password). Revoca los dispositivos recordados (decisión #8). Revoca también las demás sesiones de la cuenta. Una contraseña actual errada responde 422 VALIDACION en password_actual: «La contraseña actual no es correcta.», sin sumar intentos de RN-SEG-03. Mientras debe_cambiar_password sea true, toda ruta protegida salvo GET /me, POST /me/password y POST /auth/logout responde 403 SIN_PERMISO «Debes cambiar tu contraseña para continuar.» (decisión #130). «Cambiar contraseña» aparece solo en las cuentas con contraseña; «Mi perfil» con Mis datos y Contraseña está también en el portal del admin (SU y AE) y en la consola (AA y SA) (P-135, #256). | TR SU AE AA SA | RN-SEG-02, RN-SEG-07 |
| POST | `/me/correo/confirmar` | Confirma el correo nuevo que se pidió con PATCH /me: recibe codigo y aplica el cambio con las reglas de P-135 (RN-USR-03, RN-ACT-05, RN-ACT-06). Un código errado responde 422 en codigo y al tercer error hay que pedir otro (P-142, #271). | TR SU AE AA SA | RN-USR-03, RN-ACT-05, RN-ACT-06 |
| POST | `/me/pin` | Cambia el propio PIN con el PIN actual y el nuevo. Valida RN-ACT-07 y cierra las demás sesiones, como POST /me/password. Un PIN actual errado responde 422 VALIDACION en pin_actual, sin sumar intentos de RN-SEG-03. «Cambiar PIN» aparece solo en las cuentas con PIN (P-135, #256). | TR | RN-ACT-07, RN-SEG-03 |

## 2. Aseguradoras y empresas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/aseguradoras/{id}/marca` | Marca pública del portal (logo, colores, nombre, WhatsApp de ayuda). Sin token. | PUB | RN-ORG-07 |
| GET | `/empresas` | Lista empresas del alcance (AA sus empresas, SA todas); filtros estado, rubro, origen y búsqueda por razón social o RUC (sin mayúsculas ni tildes). Orden por razón social; paginación de 50, hasta 100. Indicadores del alcance: clientes activos (empresa.estado = activa), usuarios activos totales (P-127: no dados de baja), usuarios que ingresaron en los últimos 30 días (ultimo_acceso), en número y en % de los activos (el indicador de «uso»), y cumplimiento consolidado (RN-REP-04). Columnas: razón social y RUC, origen, estado, usuarios activos, % que ingresó en 30 días, % de cumplimiento y fecha de alta. Sin planes, pagos, almacenamiento ni «Entrar como soporte» (decisión #45) (P-136, #257). | AA SA | RN-ORG-02, RN-REP-04 |
| POST | `/empresas` | Crea empresa (manual) con los datos de su admin inicial, que queda invitado y recibe el enlace por correo (decisión #101). Cuerpo (P-136, #257): RUC (RN-ORG-01), razón social, rubro y, para el admin inicial, tipo y número de documento, nombres, apellido paterno, apellido materno opcional, correo y celular opcional. Valida RN-USR-01 a RN-USR-04 y RN-ACT-05 (CORREO_LIMITE). La aseguradora es la del admin_aseguradora; para el superadmin, la única que hay (FeSeguros), sin selector mientras haya una sola. Nace activa, origen = manual, con los parámetros por defecto (nota mínima 14.0, vigencia 12 meses, alerta 30 días). El admin queda invitado (RN-ORG-08, RN-USR-05). Lo usa también «Convertir» de leads (P-137, #258). | AA SA | RN-ORG-01, RN-ORG-08, RN-USR-01..05, RN-ACT-05 |
| GET | `/empresas/{id}` | Detalle con indicadores de cumplimiento. Trae los mismos indicadores de la consola, el admin o los admins de la empresa con correo y celular, la póliza SCTR vigente si tiene, y enlaces a Tablero, Reportes y Activación de esa empresa (con empresa_id, P-99 #197). Una empresa fuera del alcance responde 404 NO_ENCONTRADO (P-136, #257). | AE AA SA | RN-REP-04, RN-ORG-02 |
| PATCH | `/empresas/{id}` | Edita datos, nota mínima, vigencia, días de alerta, logo y nombre visible del portal (decisión #42). El logo se sube antes con POST /recursos/subidas y aquí se guarda la clave del archivo (PNG, JPG o WebP, hasta 1 MB y de 64 a 2,000 px por lado, sin SVG); null lo quita. Queda auditado (P-117, #216). | AE AA SA | RN-ORG-06, RN-ORG-07 |
| POST | `/empresas/{id}/suspender` | Suspende o reactiva. Cuerpo { "accion": "suspender" \| "reactivar", "motivo" }; el motivo es obligatorio al suspender (5 a 300 caracteres), si no 422 VALIDACION. Transiciones de empresa.estado (08): activa → suspendida y suspendida → activa; cualquier otra, por ejemplo suspender una ya suspendida, responde 409 TRANSICION_INVALIDA. Queda en registro_auditoria con el motivo y no se avisa a la empresa (RN-ORG-03). La pantalla pide confirmar: «Sus usuarios no podrán ingresar y no se les enviarán mensajes. Sus datos se conservan.» (P-136, #257). | SA | RN-ORG-03 |
| GET | `/sedes · /areas · /puestos` | Lista la estructura de la empresa. El supervisor ve las sedes de su alcance y la lista completa de áreas y puestos de su empresa; el admin_aseguradora, las de sus empresas (decisión #58). | SU AE AA SA | RN-SEG-08 |
| POST · PATCH · DELETE | `/sedes · /areas · /puestos` | Alta, edición y eliminación de la estructura de la empresa. DELETE da de baja lógica la sede, cuyo nombre sigue ocupado, y borra el área o el puesto; sus usuarios inactivos quedan sin área o sin puesto (decisión #136). | AE SA | RN-ORG-04, RN-ORG-05 |

## 3. Usuarios y roles

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/usuarios` | Lista con búsqueda (nombre, DNI), filtros sede, área, puesto, estado, rol. | SU AE AA SA | RN-SEG-08 |
| POST | `/usuarios` | Alta individual; la invitación sale por correo o, sin correo, el admin copia el enlace (decisión #12). Casilla «El trabajador aceptó recibir WhatsApp». Un correo que ya está en 2 cuentas responde 409 CORREO_LIMITE (decisión #117). Sin correo, la respuesta trae el enlace de invitación ({WEB_ORIGEN}/activar/{token}); la invitación del alta no cuenta en el límite de 1 por hora. Un correo repetido entre las cuentas con contraseña de la empresa responde 409 CONFLICTO (decisión #136). | AE SA | RN-USR-01..05, RN-NOT-05, RN-ACT-05 |
| PATCH | `/usuarios/{id}` | Edita datos, puesto, sede y rol. El admin_empresa asigna o quita trabajador, supervisor y admin_empresa dentro de su empresa (decisión #100); habilita activacion.aprobar a un supervisor (decisión #58). No cambia el tipo ni el número de documento. El superadmin también asigna aquí solo los roles de empresa: admin_aseguradora y superadmin responden 403 SIN_PERMISO y se crean en la consola (decisión #136). | AE SA | RN-USR-08, RN-SEG-08, RN-USR-09 |
| POST | `/usuarios/{id}/desactivar` | Baja lógica. | AE SA | RN-USR-06, RN-USR-09 |
| POST | `/usuarios/{id}/reenviar-invitacion` | Reenvía la invitación: emite un enlace nuevo de 7 días y anula el anterior. Uno por hora, contando también «Copiar enlace»: el segundo en la misma hora responde 429 LIMITE (decisión #115). Con canal copiar devuelve el enlace nuevo en vez de enviarlo («Copiar enlace», decisión #12). Un usuario que no está invitado responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.» (decisión #136). | AE SA | RN-USR-05, RN-SEG-13 |
| POST | `/usuarios/importaciones` | Sube el .xlsx de usuarios con la plantilla oficial (multipart); valida en cola (decisión #11). Una fila con un correo que ya está en 2 cuentas es error de fila CORREO_LIMITE (decisión #117). El archivo, el resultado por fila y el Excel de errores se guardan en el almacenamiento privado (importaciones-usuarios/{id}/); la importación se audita como usuario.importar (decisión #136). | AE SA | RN-USR-07, RN-ACT-05 |
| GET | `/usuarios/importaciones/{id}` | Resultado por fila, leído del almacenamiento privado (decisión #136). | AE SA | RN-USR-07 |
| GET | `/roles · /permisos` | Catálogo de roles y permisos. | AE SA |  |

## 4. Cursos y contenido

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/cursos` | Catálogo visible para el usuario (general + propios de la empresa). Por defecto solo los publicados, para los 5 roles; búsqueda q (título y código, sin mayúsculas ni tildes) y filtro categoria_id, sin paginar. Quien tiene curso.gestionar (AE, SA) puede pedir ?estado=borrador\|archivado: el admin_empresa ve así solo los propios de su empresa y el superadmin todos; para los demás roles ese filtro responde 403 SIN_PERMISO (decisión #168). | TR SU AE AA SA | RN-SEG-08, RN-PRO-10, RN-CUR-04 |
| POST | `/cursos` | Crea curso en borrador con su código (decisión #15). | AE SA | RN-CUR-01, RN-CUR-08 |
| GET | `/cursos/{id}` | Detalle con módulos, lecciones y estado del usuario. Un curso en borrador, eliminado o de otra empresa responde 404 NO_ENCONTRADO sin revelar que existe; uno archivado lo ven quienes tienen una matrícula de ese curso que no está cerrada y quien lo gestiona (decisión #168). Trae el avance por lección y la lección de «Continuar curso»: con todas completadas abre la primera (repaso) (decisión #174). | TR SU AE AA SA | RN-RUT-04, RN-CUR-04, RN-SEG-08 |
| PATCH | `/cursos/{id}` | Edita los datos del curso. Cambiar el título, la descripción o la portada no crea versión: la versión la crean los cambios de contenido de las lecciones (decisión #158). | AE SA | RN-CUR-01, RN-CUR-03, RN-CUR-05, RN-CUR-08, RN-BAN-01 |
| DELETE | `/cursos/{id}` | Borrado lógico. Se permite en borrador y en cualquier curso sin matrículas activas (no_iniciado, en_curso, completado o desaprobado); con matrículas activas responde 409 CONFLICTO «El curso tiene matrículas activas. Archívalo en lugar de eliminarlo.». El curso conserva su código (decisiones #157 y #171). El curso base de una aseguradora (aseguradora.curso_base_id) responde 409 CONFLICTO «Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.» (P-139, #260). | AE SA | RN-CUR-04, RN-CUR-08 |
| POST | `/cursos/{id}/publicar` | Publica si cumple requisitos; responde la lista de faltantes si no. Publica un borrador o vuelve a publicar un curso archivado, validando de nuevo los requisitos; en otro estado responde 409 TRANSICION_INVALIDA (decisión #157). | AE SA | RN-CUR-02, RN-BAN-07 |
| POST | `/cursos/{id}/archivar` | Archiva un curso publicado; en otro estado responde 409 TRANSICION_INVALIDA (decisión #157). El curso base de una aseguradora responde 409 CONFLICTO «Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.» (P-139, #260). | AE SA | RN-CUR-04 |
| POST · PATCH · DELETE | `/cursos/{id}/modulos · /modulos/{id}/lecciones` | Estructura y orden. Cada lección con su contenido principal y sus materiales (leccion_material) (decisión #17). En un curso publicado, cada operación que cambia el contenido de una lección crea la versión nueva en esa misma operación (decisión #158). Eliminar una lección con avance de quien ya terminó el curso o con notas personales responde 409 CONFLICTO (decisión #171). | AE SA | RN-CUR-09, RN-CUR-05 |
| POST | `/recursos/subidas` | Pide URL firmada del almacenamiento de archivos para subir archivo; luego POST /recursos/{id}/confirmar. Portada e imágenes hasta 5 MB y materiales de apoyo hasta 50 MB (decisión #171). | AE SA | RN-CUR-06, RN-CUR-03 |
| POST | `/scorm` | Registra un ZIP SCORM 1.2 o 2004 subido y lo procesa en cola (decisión #19). | AE SA | RN-CUR-06, RN-CUR-10 |
| GET | `/recursos/{id}` | Archivo del curso con el estado de su paquete SCORM (procesando, listo o error) y el motivo del error, para el editor (decisión #171). | AE SA | RN-CUR-10 |
| POST | `/recursos/{id}/subtitulos` | Sube los subtítulos de un video: un archivo .vtt por idioma, con transcripción opcional en texto plano. Un idioma repetido en el mismo video responde 409 CONFLICTO (decisión #159). | AE SA |  |
| DELETE | `/subtitulos/{id}` | Elimina una pista de subtítulos (decisión #159). | AE SA |  |
| GET | `/gestion/cursos` | Lista del editor con q y estado: el admin_empresa ve los cursos de su empresa en todo estado y los del catálogo general publicados o archivados, solo de lectura; el superadmin, todos. Columnas MATRICULADOS (matrículas del curso en la empresa del admin) y FINALIZACIÓN (porcentaje de esas matrículas en aprobado; «—» sin matrículas) (decisión #171). Filtro catalogo=general (solo SA): solo los cursos generales, en todo estado, para «Catálogo global» de la consola, con código, título, estado, versión, empresas con matrículas, matriculados y % aprobado. Al abrir un curso, la consola usa las mismas pantallas del editor, del banco (con la importación desde Excel) y de la evaluación del portal del admin. No se construye «Compartir un curso»: un curso general publicado lo ven todas las empresas (P-139, #260). | AE SA | RN-SEG-08 |
| GET | `/gestion/cursos/{id}` | Curso en cualquier estado con módulos, lecciones, materiales y lo que falta para publicar (decisión #171). | AE SA | RN-CUR-02, RN-SEG-08 |
| GET | `/gestion/categorias` | Categorías para el selector del editor (decisión #171). | AE SA |  |
| GET | `/lecciones/{id}/reproducir` | Devuelve, según el tipo, la URL firmada del video (HLS) y sus subtítulos, del archivo (PDF y presentación) o del punto de entrada del paquete (SCORM), y el texto o el enlace (decisión #159), con los materiales y el avance. SU, AE y SA la ven como vista previa, sin guardar avance ni notas; con la matrícula cerrada responde 404 NO_ENCONTRADO como si no estuviera matriculado (decisión #178). | TR SU AE SA | RN-CUR-07, RN-SEG-08 |

## 5. Rutas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET · POST · PATCH | `/rutas` | CRUD de rutas. Estados borrador → activa → archivada → activa (08); no se borra una ruta: se archiva. El prerrequisito de un curso debe ser otro curso anterior (orden menor) de la misma ruta, uno como máximo: si no, 422 «El prerrequisito debe ser un curso anterior de la ruta.». Agregar un curso a una ruta activa matricula en él, en cola, a quienes la tienen asignada; quitarlo o cambiar el orden no cierra matrículas (P-109 #208, P-111 #210). Cursos (422 VALIDACION, campo cursos), al crear y al editar, en cualquier estado: sin cursos «Agrega al menos un curso a la ruta.»; más de 30 «Una ruta tiene como máximo 30 cursos.»; curso repetido «Un curso no puede repetirse en la ruta.»; curso que no está publicado «Elige cursos publicados.». Un curso de otra empresa o eliminado responde 404 NO_ENCONTRADO (RN-SEG-08) (P-143, #276). | AE SA | RN-RUT-01, RN-RUT-02, RN-RUT-04 |
| POST | `/rutas/{id}/asignaciones` | Asigna a puesto, área, sede o usuario; matricula en cola. Solo una ruta activa: en borrador o archivada responde 409 CONFLICTO «Activa la ruta antes de asignarla.». Matricula a los trabajadores no inactivos que coinciden, también a los que lleguen después; con plazo_dias fija matricula.fecha_limite (P-110 #209, P-111 #210). Responde 201 con la asignación y proceso: "en_cola"; el job guarda el resultado de cada corrida en registro_auditoria (acción ruta.asignacion_matricular, entidad ruta_asignacion). La misma ruta asignada otra vez al mismo destino responde 409 CONFLICTO «La ruta ya está asignada a ese destino.»; para cambiar el plazo se quita la asignación y se crea otra. El día de creación se cuenta en hora de Lima (P-143, #276). | AE SA | RN-RUT-02, RN-RUT-03 |
| GET | `/rutas/{id}/asignaciones` | Asignaciones de la ruta con tipo, objetivo, plazo y cuántas matrículas creó (P-111, #210). Por asignación devuelve proceso (en_cola o procesada), matriculas_creadas (suma de todas sus corridas, también las de quienes llegaron después) y las omitidas de la primera corrida (cantidad y hasta 100 con nombre, curso y motivo). La pantalla lo muestra al terminar la cola (P-143, #276). | AE SA | RN-RUT-02 |
| DELETE | `/rutas/{id}/asignaciones/{asignacion_id}` | Quita la asignación: deja de matricular a quienes lleguen después y no cierra matrículas (P-111, #210). | AE SA | RN-RUT-02 |
| GET | `/me/rutas` | Rutas del trabajador con avance. Solo las rutas activas asignadas al trabajador, con sus cursos en orden, su estado y el candado del prerrequisito; las archivadas no aparecen (P-109 #208, P-111 #210). | TR | RN-RUT-04 |

## 6. Matrícula y progreso

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/me/matriculas` | Mis cursos con avance y estado. En la etapa 1 no muestra «Por vencer»: aprobado se ve «Aprobado» y vencido, «Vencido» (decisión #168). | TR | RN-PRO-03, RN-CER-07 |
| POST | `/me/matriculas` | Autoinscripción del trabajador en un curso publicado y visible para su empresa que no le sea obligatorio; origen autoinscripcion (decisión #20). Mensajes del 409: RN-PRO-01, RN-RUT-03, RN-PRO-10 y RN-CUR-04; un curso en borrador, eliminado o de otra empresa responde 404 (decisión #168). | TR | RN-PRO-10, RN-PRO-01, RN-RUT-03, RN-RUT-04, RN-CUR-04 |
| GET | `/me/inicio` | Inicio del trabajador, solo lectura y solo lo propio: pendientes (sus matrículas obligatorias en cualquier estado salvo aprobado y cerrado, con avance y estado visible, por fecha_limite ascendente, sin fecha al final, y luego por título) y continuar (la matrícula en_curso con la actividad más reciente en progreso_leccion, o su iniciado_en si no tiene avance, con la lección de esa fila y actividad_en; null si no tiene matrículas en curso). Sin el rol trabajador responde 403 SIN_PERMISO (decisiones #154, #155 y #180). | TR | RN-PRO-03, RN-CER-07, RN-SEG-08 |
| GET | `/me/logros` | Logros propios: puntos totales, nivel y puntos para el siguiente, racha en semanas, las 9 insignias con obtenida o no y su fecha, y los últimos 20 movimientos. Solo la propia persona; un usuario_id en la petición se ignora. Sin el rol trabajador responde 403 SIN_PERMISO (P-133, #254). | TR | RN-LOG-01..08 |
| GET | `/me/rendimiento` | «Mi rendimiento», solo con datos propios del año en curso (hora de Lima): avance general (lecciones completadas ÷ lecciones de sus matrículas que no están cerrado, en %); promedio de notas (promedio de la nota final, RN-EVA-08, de sus matrículas con nota del año, con un decimal); horas del año (suma de duracion_min de las lecciones que completó en el año, en horas con un decimal); certificados vigentes y por vencer, como en Mis certificados; evolución de sus notas (las últimas 5 notas finales por fecha, con la línea de su nota mínima); notas por curso (curso, estado de Mis cursos, nota final, intentos usados y fecha) y horas por mes de los últimos 6 meses. Sin competencias ni radar, comparaciones con la planta, top 10 %, «#3 en tu planta», puntualidad ni variaciones mensuales; insignias y nivel van en Logros (P-134, #255). | TR | RN-EVA-08, RN-CER-04, RN-SEG-08 |
| POST | `/matriculas` | Matricula usuarios en un curso (lote hasta 1,000). Matricula al resto y responde cuántas se crearon y a quiénes se omitió, con el motivo; 409 solo si es una persona (decisión #104). Cuerpo: curso_id, usuario_ids (1 a 1,000; los repetidos cuentan una vez) y fecha_limite opcional (AAAA-MM-DD); otra cosa responde 422 «Escribe una fecha válida (AAAA-MM-DD).» y no se valida que sea futura (P-129, #235). Solo en un curso publicado: en borrador responde 409 CONFLICTO «Publica el curso antes de matricular.» y archivado, el mensaje de RN-CUR-04; en los dos casos no se crea nada (P-129, #235). Crea en no_iniciado con origen admin, la nota mínima copiada (RN-EVA-04) y la versión del curso (RN-CUR-05). Respuesta 201: creadas, matriculas (id y usuario_id) y omitidas (usuario_id, nombre, regla y motivo); se omite a quien tiene una matrícula abierta (RN-PRO-01), lo aprobó y sigue vigente (RN-RUT-03), está de baja (RN-USR-06) o no tiene el rol trabajador. Los motivos y el 409 de una sola persona le hablan al admin en tercera persona: «Ya está matriculado en este curso.» (RN-PRO-01), «Ya aprobó este curso y sigue vigente.» (RN-RUT-03), «Está dado de baja.» (RN-USR-06) y «No tiene el rol de trabajador.»; con una sola persona, 409 CONFLICTO con ese texto. La autoinscripción mantiene los suyos. Pre-matriculados, invitados y bloqueados sí se matriculan; la pantalla solo ofrece trabajadores (rol trabajador) que no están de baja (P-129, #235). El admin_empresa matricula solo a los trabajadores de su empresa, en cursos propios o del catálogo general; en un curso propio, solo a los de esa empresa. Un curso o un trabajador fuera del alcance (otra empresa o inexistente) responde 404 a todo el envío y no crea nada, aunque los demás sean válidos (RN-SEG-08, P-129 #235). Se usa desde «Matricular trabajadores» en Admin › Cursos › Matriculados (decisión #160). | AE SA | RN-PRO-01, RN-RUT-03, RN-EVA-04, RN-CUR-04, RN-USR-06, RN-SEG-08 |
| PUT | `/matriculas/{id}/lecciones/{leccionId}/progreso` | Guarda posición y % visto, apertura de enlaces y estado SCORM (scorm_ejecucion); idempotente (decisiones #18 y #19). Gana el valor mayor; abrir la primera lección pasa la matrícula a en_curso y el avance 100 %, a completado. El enlace se completa con «Marcar como completada» después de abrirlo (decisión #178). Solo el trabajador matriculado (decisión #178). | TR | RN-PRO-02..06, RN-CUR-10 |
| GET · POST · DELETE | `/lecciones/{id}/notas` | Notas personales (ancladas a segundo o generales). Se borra con DELETE /lecciones/{id}/notas/{notaId} (204); la nota de otra persona responde 404 NO_ENCONTRADO (decisión #178). | TR | RN-PRO-08 |
| PUT | `/cursos/{id}/resena` | Crea o edita mi reseña. Responde 200 al crear y al editar, con creada: true\|false; al editar conserva su estado (decisión #174). | TR | RN-PRO-09 |
| GET | `/cursos/{id}/resenas` | Reseñas públicas paginadas y promedio. Cada empresa ve solo las reseñas de sus trabajadores, y el promedio y el total se calculan sobre ellas; el superadmin ve todas; las ocultas no se muestran (decisión #174). | TR SU AE SA | RN-PRO-09, RN-SEG-08 |

## 7. Banco de preguntas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/bancos` | Bancos por curso con número de preguntas y evaluaciones que los usan. No hay POST /bancos: el banco se crea solo al crear el curso, con el título del curso como nombre (decisión #159). | AE SA | RN-BAN-01, RN-BAN-07 |
| GET | `/bancos/{id}/preguntas` | Preguntas con filtros tipo, dificultad y búsqueda. | AE SA |  |
| POST | `/bancos/{id}/preguntas` | Crea pregunta manual. | AE SA | RN-BAN-02..05, RN-BAN-01 |
| PATCH · DELETE | `/preguntas/{id}` | Edita o elimina (borrado lógico). | AE SA | RN-BAN-06, RN-BAN-01 |
| GET | `/bancos/plantilla.xlsx` | Descarga la plantilla oficial de importación. | AE SA | RN-BAN-08 |
| POST | `/bancos/{id}/importaciones` | Sube el .xlsx; devuelve importación en estado validando. Responde 202. Idempotency-Key opcional (UUID, es el id de la importación; repetirla devuelve la misma importación sin procesar de nuevo). Un archivo que no es la plantilla responde 422 y la importación queda fallida (decisión #169). | AE SA | RN-BAN-08, RN-BAN-01 |
| GET | `/importaciones/{id}` | Vista previa: totales y filas con estado y errores. | AE SA | RN-BAN-09, RN-BAN-10 |
| POST | `/importaciones/{id}/confirmar` | Importa filas válidas; body {politica_repetidas: omitir\ Reemplazar deja la original en borrado lógico y crea la nueva con origen importacion (decisión #169). | reemplazar}. | RN-BAN-09, RN-BAN-06 | RN-BAN-09 |
| POST | `/importaciones/{id}/cancelar` | Cancela la vista previa: lista → cancelada; en otro estado responde 409 TRANSICION_INVALIDA (decisión #159). | AE SA | RN-BAN-09 |
| GET | `/importaciones/{id}/errores.xlsx` | Excel con las filas con error y su motivo. | AE SA | RN-BAN-11 |

## 8. Evaluación

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET · PUT | `/cursos/{id}/evaluacion` | Configura sorteo, nota mínima, intentos, espera y tiempo. En cursos del catálogo general solo el superadmin (decisión #21): GET y PUT responden 403 SIN_PERMISO al admin_empresa (decisión #176). Intentos (3) y espera (24 h) son fijos: otro valor responde 422; tiempo límite vacío o de 5 a 180 minutos y mostrar_respuestas false por defecto (decisión #153). banco_id opcional: si no es el banco del curso responde 409 CONFLICTO. GET sin evaluación responde 200 con configurada: false y los valores por defecto; PUT crea o reemplaza la configuración (200) en cualquier estado del curso, sin crear versión (decisión #176). | AE SA | RN-EVA-01, RN-EVA-04..06, RN-EVA-09, RN-BAN-01, RN-BAN-07 |
| GET | `/matriculas/{id}/evaluacion` | Estado de mi evaluación final: habilitada, motivo si no lo está (RN-PRO-05 o RN-EVA-05, con fecha y hora), intentos_usados, intentos_restantes, puede_rendir_desde, intento_en_curso_id y mejor_nota. Cierra antes el intento vencido (decisiones #159 y #182). | TR | RN-PRO-05, RN-EVA-05, RN-EVA-07, RN-EVA-08 |
| POST | `/matriculas/{id}/intentos` | Inicia intento: sortea preguntas (sin revelar correctas). Guarda en intento.preguntas_sorteadas la copia completa de cada pregunta (decisión #182). Con un intento en curso responde 409: se retoma con GET /intentos/{id} (decisión #159). | TR | RN-PRO-05, RN-EVA-02, RN-EVA-05, RN-EVA-07, RN-BAN-06 |
| GET | `/intentos/{id}` | Intento con sus preguntas en el orden sorteado y las respuestas guardadas, para retomarlo en otro dispositivo. El trabajador lo ve sin las correctas hasta cerrarlo; después, la nota, aprobado y, solo si mostrar_respuestas = true, las correctas y la retroalimentación (decisión #159). El admin_empresa y el superadmin lo ven siempre con las correctas tal como se rindió (decisión #182). | TR AE SA | RN-EVA-07, RN-EVA-09, RN-BAN-06 |
| PUT | `/intentos/{id}/respuestas` | Guarda respuestas parciales (autoguardado). Solo mientras el intento está en_curso; vencido, se cierra como expirado y responde 409 (decisión #182). | TR | RN-EVA-06, RN-EVA-07 |
| POST | `/intentos/{id}/enviar` | Califica y devuelve nota, aprobado y retroalimentación. El servidor mide el tiempo y acepta el envío hasta 30 segundos después del vencimiento; después responde 200 con el intento expirado, calificado con lo respondido (decisión #182). | TR | RN-EVA-03, RN-EVA-04, RN-EVA-06, RN-EVA-09 |
| POST | `/matriculas/{id}/intento-extra` | Habilita un intento adicional, de uno en uno y sin tope, con motivo; se rinde sin esperar 24 horas (decisión #22). La matrícula pasa de desaprobado a completado con un intento disponible; si no está desaprobada o ya tiene uno pendiente responde 409 TRANSICION_INVALIDA (decisión #182). | AE SA | RN-EVA-05 |
| POST | `/intentos/{id}/anular` | Anula un intento en_curso con motivo obligatorio; no consume intento y queda auditado (decisión #22). Un intento ya cerrado responde 409 TRANSICION_INVALIDA (decisión #182). | AE SA | RN-EVA-10, RN-EVA-05 |
| GET | `/cursos/{id}/matriculas` | Matriculados del curso para la pantalla Admin › Cursos › Matriculados, desde donde se habilita el intento extra y se anula un intento en curso: estado, avance, intentos, nota y el intento en curso. 50 por página, búsqueda por nombre o DNI; el admin_empresa ve solo los de su empresa (decisión #182). Devuelve también el estado del curso y su empresa (nula en el catálogo general): en un curso publicado la pantalla ofrece «Matricular trabajadores» (decisión #160). | AE SA | RN-SEG-08, RN-EVA-05, RN-EVA-10 |

## 9. Calificaciones y certificados

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/calificaciones/resumen` | KPIs, distribución de notas y aprobación por curso y sede (acepta los mismos filtros). AA y SA aceptan empresa_id; sin él consolidan todas las empresas del alcance, y una empresa fuera del alcance responde 404 (P-99, #197). Indicadores de P-107 (#205). | SU AE AA SA | RN-CER-07, RN-SEG-08 |
| GET | `/calificaciones` | Lista por trabajador o detalle plano; filtros q, curso_id, sede_id, estado (incluye requieren_accion), page. Una fila por trabajador y curso: manda el certificado más reciente (P-96, #194). 50 por página (P-107, #205). AA y SA aceptan empresa_id (P-99, #197). | SU AE AA SA | RN-CER-07, RN-SEG-08 |
| POST | `/calificaciones/exportaciones` | Genera Excel de todas las calificaciones o CSV filtrado. Responde 202 con la exportación, que se consulta con GET /exportaciones/{id} (P-107, #205). Para AA y SA empresa_id es obligatorio: si falta, 422 «Elige la empresa.» (P-99, #197). | AE AA SA | RN-CER-08, RN-CER-09 |
| GET | `/exportaciones/{id}` | Estado y URL firmada de descarga. Solo la ve quien la pidió; las demás personas reciben 404 NO_ENCONTRADO. Vence a las 24 horas: después responde 410 ENLACE_VENCIDO «El archivo de la exportación venció. Vuelve a exportar.»; cada descarga usa una URL firmada de 15 minutos (P-128, #231). | AE AA SA | RN-CER-09 |
| GET | `/me/certificados` | Mis certificados. Estado (vigente, por vencer, vencido o revocado), código, curso, emisión y vencimiento, con descarga y enlace de verificación; el revocado, sin descarga (P-97 #195, P-103 #201). | TR | RN-CER-01, RN-CER-06 |
| GET | `/certificados` | Certificados del alcance (AE su empresa, SA todo), paginados de a 50, por vence_en ascendente; filtros estado (vigente, por_vencer, vencido, revocado), curso_id, sede_id y q (nombre, documento o código, sin mayúsculas ni tildes). Cada fila trae trabajador, documento, sede, curso, código, nota, emisión, vencimiento y estado (P-98, #196). | AE SA | RN-CER-04, RN-SEG-08 |
| POST | `/certificados/{id}/reenviar` | Reenvía al trabajador «Tu certificado de {curso}» con el PDF adjunto y el enlace de verificación, por el canal de RN-NOT-01; responde 202 y queda en la bitácora de envíos. Sin correo ni WhatsApp: 409 «El trabajador no tiene correo ni WhatsApp registrado.»; revocado: 409 «El certificado fue revocado.»; más de 3 reenvíos del mismo certificado en un día: 429 LIMITE (P-98, #196). | AE SA | RN-CER-01, RN-NOT-01 |
| GET | `/certificados/{id}/pdf` | PDF del certificado. Si el PDF aún no se generó, lo genera en ese momento (P-103, #201). Un revocado responde 409 CONFLICTO «El certificado fue revocado.» (P-97, #195). | TR AE SA | RN-CER-01, RN-CER-06 |
| GET | `/verificar/{codigo}` | Verificación pública (QR). Máximo 30 consultas por minuto por IP (decisión #27). | PUB | RN-CER-01, RN-CER-03 |
| POST | `/certificados/{id}/revocar` | Revoca con motivo. Motivo obligatorio de 10 a 500 caracteres: si falta, 422 «Escribe el motivo de la revocación.». Un certificado vencido o revocado responde 409 TRANSICION_INVALIDA. La matrícula sigue en aprobado (P-97, #195). | SA | RN-CER-06 |

## 10. Encuestas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET · PUT | `/encuestas/actual` | Configuración: preguntas, disparadores, canales, recordatorio. Si la encuesta ya tiene respuestas, PUT crea una encuesta nueva activa y deja la anterior inactiva, con sus preguntas y respuestas; sin respuestas se edita en el lugar. Toda empresa empieza con una encuesta inicial inactiva (P-115, #214). Se crea la primera vez que se usa Encuestas en la empresa (al abrirla o al guardar), con las 5 categorías semilla y una pregunta por categoría, inactiva (P-146, #284). | AE SA | RN-ENC-01, RN-ENC-03, RN-ENC-04 |
| GET · POST · PATCH · DELETE | `/encuestas/categorias` | Categorías de evaluación. Una categoría usada por una pregunta de cualquier versión no se elimina: 409 (P-115, #214). | AE SA | RN-ENC-02 |
| GET | `/encuestas/resultados` | NPS, satisfacción, tasa de respuesta, promedio por categoría, cursos y comentarios. El admin_aseguradora no ve comentarios ni respuestas individuales (decisión #58). Agrega todas las versiones de la encuesta de la empresa; el filtro por periodo usa respondido_en (P-115, #214). Sin desde ni hasta muestra todo (desde la primera respuesta hasta hoy) y la tasa es respuestas / envíos totales; con periodo, la tasa es respondidos / envíos creados en el periodo (P-146, #284). «Enviar por WhatsApp» abre wa.me con indicadores agregados, sin enlace público (P-116, #215). | AE AA SA | RN-ENC-09..11, RN-REP-01 |
| GET | `/e/{token}` | Abre la encuesta pública por enlace personal. | PUB | RN-ENC-06 |
| POST | `/e/{token}` | Envía respuestas. | PUB | RN-ENC-06, RN-ENC-08 |
| GET | `/me/encuestas/pendientes` | Envíos propios no respondidos y no vencidos: {envio_id, curso, expira_en} (P-114, #213). | TR | RN-ENC-05 |
| GET · POST | `/me/encuestas/{envio_id}` | Muestra y responde la encuesta dentro de la plataforma, con las validaciones de /e/{token} y canal_respuesta = plataforma; lo ajeno responde 404. Si responde antes de que salga el correo o el WhatsApp, ya no se envía, ni el recordatorio (P-114, #213). | TR | RN-ENC-05, RN-ENC-06, RN-ENC-08 |
| POST | `/encuestas/informe` | Genera el informe PDF. Lleva: 1 Indicadores clave, 2 Distribución NPS, 3 Promedio por categoría de evaluación, 4 Cursos mejor y peor evaluados y 5 Comentarios destacados (solo admin de empresa y NOVIT, decisión #58). Sin tendencia ni recomendaciones (P-146, #284). | AE AA SA | RN-REP-01 |

## 11. Comunidades

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/comunidades` | Comunidades del usuario. Las archivadas no aparecen para TR y SU; el AE las ve con el filtro estado (decisión #112). El admin_empresa no es miembro, pero ve y administra todas las comunidades de su empresa y publica en ellas. Membresía: solo usuarios activo o bloqueado (P-132, #253). | TR SU AE | RN-COM-09 |
| GET | `/comunidades/ranking` | Ranking de colaboradores por empresa: los 10 usuarios activos con más puntos de motivo comunidad en los últimos 30 días, con nombre, sede y puntos. Empate: primero quien llegó antes a ese puntaje. Se ve en la pantalla Comunidades (P-132, #253). | TR SU AE | RN-COM-10, RN-SEG-08 |
| POST · PATCH · DELETE | `/comunidades` | Crea, edita y archiva comunidades: tipo, sede o curso y abierta (decisión #44). DELETE /comunidades/{id} la archiva (estado = archivada, archivada_en) y PATCH con estado = activa la reactiva (decisión #112). El tipo sede exige sede_id y el tipo curso exige curso_id (curso publicado, general o propio); si no, 422. abierta solo vale para el tipo tema (P-132, #253). | AE | RN-COM-09 |
| GET · POST · DELETE | `/comunidades/{id}/miembros` | Lista, asigna y quita miembros de una comunidad cerrada de tipo tema; las demás se arman solas (decisión #44). | AE | RN-COM-09 |
| GET · POST · DELETE | `/comunidades/{id}/moderadores` | Lista, nombra y quita moderadores (decisión #44). | AE | RN-COM-09 |
| POST | `/comunidades/{id}/imagenes` | Sube la imagen de una publicación y devuelve la imagen_key para POST /comunidades/{id}/publicaciones. Solo miembros de una comunidad activa; quien no es miembro recibe 404 NO_ENCONTRADO. Valida el tipo real del archivo (JPG o PNG, no la extensión) y el tamaño (hasta 5 MB): fuera de eso responde 422 VALIDACION «La imagen debe ser JPG o PNG de hasta 5 MB.» (RN-COM-01 manda sobre el 413). Se guarda en el almacenamiento privado y se entrega con URL firmada de 15 minutos (P-132, #253). | TR SU AE | RN-COM-01, RN-COM-09 |
| GET · POST | `/comunidades/{id}/publicaciones` | Feed (filtros tipo, sin_responder) y crear. La imagen se sube antes con POST /comunidades/{id}/imagenes y aquí se envía su imagen_key. Evento: fecha futura (si no, 422 «La fecha del evento debe ser futura.»); evento_cupos nulo = sin límite. Un anuncio con confirmación avisa a los miembros en la campana (P-132, #253). | TR SU AE | RN-COM-01, RN-COM-02, RN-COM-09 |
| DELETE | `/publicaciones/{id}` | Elimina una publicación: el autor elimina lo suyo; el admin_empresa y los moderadores, lo de su alcance. Pone estado = eliminada y eliminado_en; no hay edición. Los puntos ya ganados se mantienen. Otro usuario recibe 403 SIN_PERMISO (P-132, #253). Sigue la máquina de publicacion.estado (08): eliminar lo ya eliminado responde 409 TRANSICION_INVALIDA (P-142, #271). | TR SU AE | RN-COM-09, RN-LOG-03 |
| POST | `/publicaciones/{id}/comentarios` | Comentar o responder. Avisa al autor de la pregunta en la campana (P-132, #253). | TR SU AE | RN-COM-08, RN-COM-09 |
| DELETE | `/comentarios/{id}` | Elimina un comentario, con las mismas reglas de DELETE /publicaciones/{id}: pone eliminado_en; los puntos ya ganados se mantienen. Otro usuario recibe 403 SIN_PERMISO (P-132, #253). comentario.estado sigue la máquina de publicacion.estado (08): eliminar lo ya eliminado responde 409 TRANSICION_INVALIDA (P-142, #271). | TR SU AE | RN-COM-09, RN-LOG-03 |
| POST · DELETE | `/publicaciones/{id}/reaccion` | Marcar «útil». | TR SU AE |  |
| POST | `/publicaciones/{id}/voto · /asistencia · /lectura` | Votar, «Asistiré», «Leído». Después de la fecha del evento, «Asistiré» responde 409 CONFLICTO «El evento ya pasó.». «Leído» repetido no duplica (P-132, #253). | TR SU AE | RN-COM-04..06, RN-COM-09 |
| DELETE | `/publicaciones/{id}/asistencia` | Retira el «Asistiré» hasta la fecha del evento; después responde 409 CONFLICTO «El evento ya pasó.» (P-132, #253). | TR SU AE | RN-COM-05, RN-COM-09 |
| POST | `/publicaciones/{id}/mejor-respuesta` | Marca resuelta. Avisa al autor de la pregunta en la campana. El supervisor la elige solo en las comunidades de tipo sede de su sede (P-132, #253). | TR SU AE | RN-COM-03 |
| POST | `/reportes-contenido` | Reportar contenido. Publicación o comentario. Un reporte por persona y contenido: repetirlo responde 409 CONFLICTO «Ya reportaste este contenido.»; reportar el propio contenido, 403 SIN_PERMISO (P-132, #253). | TR SU AE | RN-COM-07, RN-COM-09 |
| GET · PATCH | `/reportes-contenido` | Revisa los reportes: los marca revisado o descartado. Si se descartan los reportes de una publicación oculta, vuelve a mostrarse. El supervisor solo en su sede (decisión #44); el trabajador, solo en las comunidades que modera (miembro_comunidad.rol = moderador). Nadie resuelve los reportes de su propio contenido: 403 SIN_PERMISO (decisión #113). «Revisado» confirma el reporte: el contenido queda oculto para todos menos su autor, que ve «Oculto por moderación»; «Descartado» lo vuelve a mostrar. Vale igual para comentarios (comentario.estado). Quién resolvió y cuándo queda en registro_auditoria (P-132, #253). | TR SU AE | RN-COM-07, RN-COM-09 |

## 12. Notificaciones y automatizaciones

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/me/notificaciones` | Campana; PATCH /me/notificaciones/{id}/leida. Devuelve las 20 más recientes y el total de no leídas; «Marcar todo como leído» marca las que se ven con PATCH /me/notificaciones/{id}/leida, sin una ruta nueva (P-126, #227). | TR SU AE AA SA |  |
| PATCH | `/me/preferencias` | Consentimiento WhatsApp (queda quién lo registró, decisión #12). El idioma de la interfaz es solo español (decisión #47). Pantalla mínima «Perfil» › «Notificaciones» con el interruptor «Acepto recibir mensajes por WhatsApp» y el celular sin editar (P-106, #204). GET /me/preferencias devuelve el consentimiento y el celular. La pantalla va en el portal del trabajador; el supervisor y el admin de empresa usan GET/PATCH /me/preferencias hasta que su portal tenga perfil (P-130, #239). Con HU-T12 agrega el rol AA, para que el admin de aseguradora acepte el aviso de leads por WhatsApp; el superadmin no recibe WhatsApp. «Notificaciones» va en Mi perfil de los portales de TR, SU, AE y AA (P-135, #256). | TR SU AE AA | RN-NOT-05 |
| GET · POST · PATCH | `/automatizaciones` | Reglas de recordatorio. El admin elige el evento, dias (0 a 90; obligatorio de 1 a 90 en curso_por_vencer, certificado_por_vencer e inactividad; fuera de rango 422) y un mensaje del catálogo de ese evento, sin texto propio; la pantalla muestra la vista previa en correo y en WhatsApp. No hay DELETE: se desactiva con PATCH (activa = false). Cada empresa empieza sin ninguna (P-112 #211, P-113 #212). | AE SA | RN-NOT-01, RN-NOT-02 |
| GET | `/envios` | Bitácora de envíos con estado de entrega. | AE SA | RN-NOT-03 |

## 13. Reportes

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/reportes/avance` | Datos del reporte de avance. Indicadores, cumplimiento por área, ranking de sedes, cursos críticos y detalle por trabajador de P-100 (#198). AA y SA aceptan empresa_id; sin él consolidan sus empresas (P-99, #197). La vista imprimible del portal usa estos datos (P-101, #199). | SU AE AA SA | RN-REP-01, RN-REP-04 |
| POST | `/reportes/avance/pdf` | Genera el PDF en el servidor, con el diseño de la vista imprimible: crea una exportacion reporte_avance_pdf y responde 202; se consulta con GET /exportaciones/{id}. Lo usan los envíos programados y la API. Para AA y SA empresa_id es obligatorio (P-99 #197, P-101 #199). | AE AA SA | RN-REP-01, RN-REP-03 |
| POST | `/reportes/avance/excel` | Genera el Excel del reporte con las hojas «Indicadores» y «Trabajadores» (detalle completo de P-100): crea una exportacion reporte_avance_xlsx y responde 202; el enlace vence a las 24 horas. Para AA y SA empresa_id es obligatorio (P-99 #197, P-101 #199). | AE AA SA | RN-REP-01, RN-REP-03 |
| GET · POST · DELETE | `/reportes/programados` | Envíos programados. Solo el tipo avance y un canal por programación: correo (1 a 10 correos) o WhatsApp (1 a 10 celulares de usuarios activos de la empresa que aceptaron WhatsApp, con la integración conectada). Sin PATCH: se elimina y se crea otra (P-102, #200). | AE SA | RN-REP-02, RN-NOT-04, RN-NOT-05 |
| GET | `/tablero` | Indicadores del tablero: cumplimiento, trabajadores al día, vencidos y por vencer, avance por sede y cursos críticos, según el alcance (decisión #30). AA y SA aceptan empresa_id; sin él consolidan las empresas del alcance, y una fuera del alcance responde 404 (P-99, #197). «de N activos» cuenta a los usuarios no dados de baja (P-127, #228). | SU AE AA SA | RN-REP-04, RN-SEG-08 |

## 14. Activación de trabajadores · autoservicio por DNI

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/public/activacion/{codigo}` | Datos del enlace: empresa, póliza vigente y marca del portal. Sin token. El enlace es permanente por empresa (decisión #35). Deja la cookie del dispositivo (novit_activacion_equipo) que usa el límite de búsquedas de RN-ACT-03. (P-144, #278). | PUB | RN-ACT-02 |
| POST | `/public/activacion/{codigo}/buscar` | {tipo_documento, nro_documento} → {resultado: encontrado \| ya_activo \| aprobado_por_solicitud \| no_en_planilla, desafio_id, nombre_enmascarado}. Reconoce también a los aprobados por solicitud: con aprobado_por_solicitud devuelve nombre_enmascarado, sin desafio_id, y la pantalla ofrece «Reenviar enlace a mi correo» (decisiones #36, #39 y #111). desafio_id es el activacion.id del trabajador encontrado (o del aprobado por solicitud); con no_en_planilla no se devuelve (P-124, #224). | PUB | RN-ACT-03 |
| POST | `/public/activacion/{codigo}/reenviar-enlace` | {tipo_documento, nro_documento}. Envía al correo verificado de la solicitud aprobada un enlace personal nuevo de 7 días (token_acceso de tipo solicitud_aprobada) y anula el anterior. Responde siempre 202, en tiempo constante; el cuarto reenvío en una hora responde 429 LIMITE (decisión #111). | PUB | RN-ACT-03, RN-SEG-13 |
| GET | `/public/activacion/enlace/{token}` | Valida el enlace de aprobación y devuelve {desafio_id, nombre_enmascarado} para seguir en el paso del PIN (POST /public/activacion/{desafio_id}/pin). Vencido, usado o anulado responde 410 ENLACE_VENCIDO (decisión #111). Deja la cookie de la sesión de activación, como /identidad (P-144, #278). | PUB | RN-ACT-10, RN-SEG-13 |
| POST | `/public/activacion/{desafio_id}/identidad` | {segundo_apellido}. Valida y avanza al paso celular. Con el apellido correcto deja una cookie httpOnly firmada que vence en 30 minutos y solo viaja a /v1/public/activacion. Al tercer error: 423 ACTIVACION_BLOQUEADA «Bloqueamos la activación de este documento por 30 minutos y avisamos a tu empresa.» (P-144, #278). | PUB | RN-ACT-04 |
| POST | `/public/activacion/{desafio_id}/no-soy-yo` | Detiene la activación y alerta al admin de la empresa. | PUB | RN-ACT-04 |
| POST | `/public/activacion/{desafio_id}/correo` | {correo}. Envía el código de 6 dígitos por correo. Exige la cookie de la sesión de activación; sin ella responde 409 TRANSICION_INVALIDA. El primer código no es un reenvío: el 4.º reenvío en la hora responde 429 (P-144, #278). | PUB | RN-ACT-05, RN-ACT-06 |
| POST | `/public/activacion/{desafio_id}/codigo` | {codigo}. Valida el código de 6 dígitos. Exige la cookie de la sesión de activación; sin ella responde 409 TRANSICION_INVALIDA (P-144, #278). | PUB | RN-ACT-06 |
| POST | `/public/activacion/{desafio_id}/pin` | {pin, acepta_privacidad}. Activa la cuenta y devuelve tokens. acepta_privacidad = false responde 422 «Debes aceptar la política de privacidad para continuar.». Guarda privacidad_aceptada_en, privacidad_version y el canal de origen, y devuelve el primer curso (P-123, #222). Exige la cookie de la sesión de activación; sin ella responde 409 TRANSICION_INVALIDA (P-144, #278). | PUB | RN-ACT-07, RN-ACT-08 |
| POST | `/auth/pin/recuperar · /auth/pin/restablecer` | Olvidé mi PIN (P-123, #222). recuperar: {tipo_documento, nro_documento}; responde siempre 202 en tiempo constante «Si tus datos son correctos, te enviamos un código a tu correo. Revisa también Spam.» y envía al correo verificado un código de 6 dígitos con las reglas de RN-ACT-06 (cuarto pedido en una hora: 429 LIMITE). restablecer: valida el código y el PIN nuevo (RN-ACT-07), desbloquea la cuenta bloqueada por RN-SEG-03 y cierra las demás sesiones. Nunca por WhatsApp. Cada pedido es un código; el código se guarda en los campos otp_* de la fila activacion ya completada de la cuenta, y una cuenta con PIN sin fila de activación no lo recupera por esta vía: pide ayuda a su supervisor (P-144, #278). | PUB | RN-ACT-06, RN-ACT-07, RN-SEG-03 |
| POST | `/public/activacion/{codigo}/solicitudes/correo` | {tipo_documento, nro_documento, correo}. Revisa el límite de 2 cuentas (RN-ACT-05), envía el código de 6 dígitos al correo con las reglas de RN-ACT-06 y devuelve verificacion_id (P-124, #224). | PUB | RN-ACT-05, RN-ACT-06, RN-ACT-09 |
| POST | `/public/activacion/{codigo}/solicitudes` | Pide acceso si el documento no está en la planilla: tipo y número de documento, nombres, apellidos, cargo, sede y correo verificado (decisiones #39 y #58). Lleva verificacion_id y el código: valida el código y crea la solicitud en la misma llamada; código incorrecto responde 401 «Código incorrecto. Revisa tu correo (también Spam).» (P-124, #224). | PUB | RN-ACT-05, RN-ACT-06, RN-ACT-09 |
| GET | `/activacion/resumen` | % de activación, embudo, canales de origen, pendientes y estado del sello. | SU AE AA SA | RN-ACT-13, RN-ACT-14 |
| GET | `/activacion/trabajadores` | Planilla con estado de activación; filtros estado, sede, canal. | SU AE AA SA | RN-SEG-08 |
| POST | `/activacion/trabajadores/{usuario_id}/desbloquear` | Quita el bloqueo de 30 min de la activación. | AE SA | RN-ACT-04 |
| POST | `/activacion/trabajadores/{usuario_id}/reenviar-enlace` | Copia el enlace o lo envía al correo del trabajador si lo tiene. | SU AE | RN-ACT-15 |
| GET | `/activacion/solicitudes` | Solicitudes de acceso por estado. | SU AE AA SA | RN-ACT-09 |
| POST | `/activacion/solicitudes/{id}/aprobar · /rechazar` | Resuelve la solicitud. El supervisor solo si el admin le habilitó activacion.aprobar, y en su sede (decisión #58). Al aprobar crea la fila de activacion con paso = pin y el correo lleva un enlace personal de 7 días para crear el PIN (decisiones #36 y #111). Si al aprobar el correo ya está en 2 cuentas responde 409 CORREO_LIMITE y la solicitud sigue pendiente (P-124, #224). | SU AE | RN-ACT-10, RN-ACT-05 |
| GET | `/activacion/kit` | Mensaje para compartir con el equipo, enlace, QR y afiche A4 (PDF). | AE AA SA | RN-ACT-16 |
| POST | `/charlas` | Crea una charla (curso, sede, fecha, duración). Asistentes por documento (decisión #39). Con tipo (induccion, capacitacion, entrenamiento o simulacro), tema y capacitador (decisión #40; P-119, #218). | SU AE | RN-ACT-12 |
| POST · DELETE | `/charlas/{id}/asistentes` | Agrega o quita un asistente por DNI. | SU AE | RN-ACT-12 |
| POST | `/charlas/{id}/cerrar` | Cierra y guarda la asistencia. La lista firmada no es obligatoria para cerrar (P-119, #218). | SU AE | RN-ACT-12 |
| POST | `/charlas/{id}/lista-firmada` | Adjunta la lista de asistencia firmada (PDF o foto JPG o PNG, hasta 10 MB) al almacenamiento privado; se descarga desde la charla y desde el reporte de cumplimiento (P-119, #218). | SU AE | RN-ACT-12, RN-ACT-14 |
| POST | `/charlas/{id}/anular` | Anula una charla abierta (abierta → anulada, 08); en otro estado responde 409 TRANSICION_INVALIDA (supuesto 2 de P-125, #225). | SU AE | RN-ACT-12 |
| GET | `/reportes/cumplimiento-sunafil` | Reporte con registro de capacitaciones y sello (?formato=pdf \| xlsx). Cada charla con tipo, tema, fecha, horas, capacitador, responsable y asistentes; las que no tienen lista firmada, marcadas «Sin lista firmada» (P-119, #218). | AE AA SA | RN-ACT-14, RN-REP-03 |
| GET | `/aseguradora/activacion` | Activación por empresa: %, sello, fuera de planilla, sin arranque. «Sin arranque» avisa a los admin_aseguradora en la app y por correo (decisión #41). | AA SA | RN-ACT-13, RN-ACT-15 |
| POST | `/aseguradora/inclusiones/enviar-emifast` | Mientras no haya API de Emifast, genera el Excel de las inclusiones seleccionadas (RUC, póliza, documento, nombres, apellidos, cargo, sede y fecha de aprobación) y las marca enviada_emifast, con la fecha y quién las envió en la auditoría; con la documentación de Emifast llamará a su interfaz (P-120, #219). | AA SA | RN-ACT-11 |
| POST | `/aseguradora/inclusiones/{id}/descartar` | Descarta una inclusión pendiente o enviada a Emifast, con motivo (P-120, #219). | AA SA | RN-ACT-11 |

## 15. Leads FeSeguros

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| POST | `/public/leads` | Formulario para insertar en el sitio de FeSeguros (captcha y casilla de privacidad). No se construye el portal (decisión #46). El formulario es la página pública /formulario-leads, con la marca de FeSeguros, para insertar con un iframe solo desde los dominios de la aseguradora (frame-ancestors). Campos de RN-LEA-01, más cargo, RUC y mensaje opcionales y los utm de la URL. Al enviar: «¡Gracias! Un asesor de FeSeguros te contactará pronto.». El sexto envío de la misma IP en la hora responde 429 LIMITE «Ya enviaste varias solicitudes. Inténtalo en una hora.». El captcha va detrás de una interfaz (en local y en CI, uno de prueba). Si el RUC ya es cliente se llena lead.empresa_existente_id. Con el flujo «Leads → cotización SCTR» activado, un lead con RUC válido que no es cliente se encola hacia CotizacionEmifast (RN-INT-16) (P-137 #258, P-138 #259). | PUB | RN-LEA-01, RN-LEA-02, RN-INT-16 |
| GET | `/leads` | Bandeja con KPIs y filtros. Indicadores del alcance, sin periodo: recibidos (todos), sin atender (nuevo), en seguimiento y convertidos. Filtros: estado, asesor, rango de trabajadores, «Ya es cliente», fechas de recepción y búsqueda por empresa, RUC o contacto. Orden: los más recientes primero, paginación de 50 (P-137, #258). | AA SA | RN-ORG-02 |
| GET | `/leads/{id}` | Detalle del lead con sus notas, estado, asesor, «Ya es cliente» (lead.empresa_existente_id, con enlace a la empresa) y motivo de descarte. Un lead de otra aseguradora responde 404 NO_ENCONTRADO (P-137, #258). | AA SA | RN-ORG-02, RN-LEA-02 |
| PATCH | `/leads/{id}` | Cambia estado o asesor. Quien lo pasa a en_seguimiento queda como asesor (decisión #46). Descartar exige motivo: sin él, 422 VALIDACION «Indica el motivo del descarte.» y el lead no cambia; se guarda en lead.motivo_descarte y como nota. Cada cambio de estado y de asesor crea una nota automática. Solo se reasigna a un admin_aseguradora activo de la misma aseguradora (si no, 422); el superadmin puede reasignar, pero no queda como asesor (P-137, #258). | AA SA | RN-LEA-03, RN-LEA-05 |
| POST | `/leads/{id}/notas` | Agrega seguimiento. Texto de 1 a 1,000 caracteres; las notas no se editan ni se borran (P-137, #258). | AA SA |  |
| POST | `/leads/{id}/convertir` | Crea empresa y admin. Solo desde en_seguimiento. Usa el formulario y las validaciones del alta manual (POST /empresas, P-136 #257), lleno con los datos del lead; el asesor completa el rubro, el RUC si faltaba y el documento, los nombres y los apellidos del admin. Un RUC que ya es cliente responde 409 CONFLICTO «Ya existe una empresa con ese RUC.» y el lead sigue en seguimiento. En una sola transacción: empresa con origen = lead y la aseguradora del lead, admin invitado, lead.empresa_id, lead.estado = convertido y una nota «Convertido en empresa» (P-137, #258). | AA SA | RN-LEA-04, RN-ORG-01, RN-ORG-08 |
| GET | `/leads/exportar.csv` | Exporta la bandeja. Con los mismos filtros de la bandeja. Columnas: fecha de recepción, empresa, RUC, contacto, cargo, correo, celular, rango, estado, asesor, ya es cliente, motivo de descarte y fecha de conversión. Protegido contra fórmulas, como el CSV de calificaciones (T-30 #245). La exportación queda en la auditoría (P-137, #258). | AA SA |  |

## 16. Integraciones (consola superadmin)

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/integraciones` | Estado de correo, WhatsApp, Emifast y token de seguridad. Correo y token de seguridad nacen activos y conectados; WhatsApp y Emifast, desactivados. Muestra si cada plantilla de WhatsApp está aprobada en Meta, sin editarla: la registra NOVIT (P-130, #239). | SA | RN-INT-01 |
| PATCH | `/integraciones/{tipo}` | Activa, desactiva o edita configuración y flujos. Token de seguridad: vigencia (3 a 10 min) y dígitos (6 a 8) editables; intentos y días del dispositivo recordado fijos (P-106, #204). Emifast: webhook_url de retorno (P-121, #220). | SA | RN-INT-01, RN-INT-04, RN-INT-07 |
| POST | `/integraciones/{tipo}/probar` | Prueba la conexión. | SA | RN-INT-03 |
| POST | `/integraciones/{tipo}/rotar` | Rota el secreto. Emifast: genera uno nuevo y el anterior vale 24 horas. Correo y WhatsApp: recibe la clave nueva del proveedor, la prueba y reemplaza la anterior en el momento (decisión #105). | SA | RN-INT-02 |
| POST | `/integraciones/{tipo}/revelar` | Muestra el secreto (requiere 2FA reciente, < 10 min). Si pasaron más de 10 minutos, pide el código de la app autenticadora (codigo); con el correcto la clave se muestra y la confirmación vale 10 minutos más. Todo queda auditado, sin la clave (P-130, #239). | SA | RN-SEG-11 |
| POST | `/integraciones/emifast/sincronizar` | Sincronización manual: reprocesa sincronizacion_error y reenvía los retornos pendientes a Emifast (decisión #33). Reprocesar vuelve a aplicar cada fila desde el cuerpo original del lote (P-121, #220). En la etapa 2, sin la API de Emifast, responde 409 CONFLICTO (P-106, #204). | SA | RN-INT-14, RN-INT-15 |
| GET | `/integraciones/emifast/sincronizaciones` | Historial y errores por corrida. | SA | RN-INT-15 |
| GET · POST | `/webhooks/whatsapp` | Verificación de Meta (GET) y eventos de entrega y «BAJA» (POST), con X-Hub-Signature-256; sin sesión y fuera del alcance por empresa. Firma inválida: 401 y no cambia nada; un evento repetido no cambia nada (P-106, #204). | PUB | RN-INT-06, RN-NOT-05 |
| POST | `/webhooks/correo` | Rebotes del proveedor de correo (en Vercel, Resend), con su firma; un rebote permanente llena usuario.correo_invalido_en. Firma inválida: 401 y no cambia nada; un evento repetido no cambia nada (P-106 #204, P-104 #202). | PUB | RN-NOT-03 |

## 17. API para Emifast (entrada) · servidor a servidor

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| POST | `/oauth/token` | client_credentials: client_id + client_secret de Emifast → token de 1 hora con alcance emifast:write. | EF | RN-INT-01 |
| PUT | `/emifast/empresas/{ruc}` | Crea o actualiza la empresa cliente con su póliza SCTR (upsert por RUC). Empresa nueva: se crea con su admin inicial invitado; sin correo o con CORREO_LIMITE se crea igual, sin admin, y la respuesta lo dice en admin. Empresa existente: admin se ignora si ya tiene un admin_empresa activo o invitado. No reactiva una empresa suspendida ni dada de baja. El Kit de arranque sale con la primera póliza y al renovar después de un hueco (P-122, #221). Admin sin documento válido, sin nombres o sin correo: la empresa se crea sin admin y la respuesta trae admin: { codigo, mensaje }, con DOCUMENTO_INVALIDO, NOMBRES_INVALIDOS o CORREO_REQUERIDO; se avisa por correo al admin de la aseguradora y a NOVIT (plantilla empresa_sin_admin). El Kit sale también al admin que llega en un PUT posterior a una empresa que ya tenía enlace (P-145, #281). | EF | RN-INT-10, RN-ORG-01, RN-ORG-08, RN-ACT-16 |
| POST | `/emifast/empresas/{ruc}/trabajadores` | Envía la planilla de una póliza (poliza_numero obligatorio en la cabecera, decisión #34; lote hasta 1,000) con documento, nombres y apellidos: crea o actualiza usuarios como pre-matriculados y los matricula en el curso base y en la ruta de su puesto o en los cursos indicados. Solo agrega o actualiza; las bajas van por su endpoint. Matricula también en las rutas asignadas a su puesto, área o sede (P-110, #209). Un trabajador dado de baja no se reactiva: la fila sale con TRABAJADOR_DE_BAJA. Con correo o celular inválido el trabajador se crea igual y la fila lleva el error (P-145, #281). | EF | RN-INT-11, RN-ACT-01, RN-RUT-02 |
| POST | `/emifast/polizas/{numero}/activacion` | Devuelve el enlace corto y el QR (PNG base64 y SVG) de la empresa para imprimirlo en la constancia SCTR. Idempotente: siempre el mismo enlace de la empresa, también al renovar la póliza (decisión #35). | EF | RN-ACT-02 |
| POST | `/emifast/empresas/{ruc}/bajas` | Da de baja trabajadores por DNI. Síncrono (hasta 1,000): responde 200 con el mismo resultado de lote que GET /emifast/lotes/{id}. Un documento que no está en la empresa sale con TRABAJADOR_NO_EXISTE (P-145, #281). | EF | RN-INT-12, RN-USR-09 |
| GET | `/emifast/lotes/{lote_id}` | Resultado del lote: creados, actualizados, matriculados y errores por fila. Códigos de fila: DOCUMENTO_INVALIDO, APELLIDO_REQUERIDO, CURSO_NO_EXISTE, CORREO_INVALIDO, CORREO_LIMITE, CORREO_DUPLICADO, CELULAR_INVALIDO, TRABAJADOR_DE_BAJA, DOCUMENTO_REPETIDO, TRABAJADOR_NO_EXISTE, NOMBRES_INVALIDOS, APELLIDO_INVALIDO y FILA_INVALIDA (P-145, #281). | EF | RN-INT-15 |
| GET | `/emifast/empresas/{ruc}/cumplimiento` | % de cumplimiento SST y certificados (también se envía por webhook diario). | EF | RN-INT-13 |

## Integración Emifast: flujo

Emifast pide un token: POST /v1/oauth/token (client_credentials). Todas las llamadas llevan Authorization: Bearer, Idempotency-Key (UUID por lote) y X-Firma: HMAC-SHA256 del cuerpo con el secreto compartido. Con firma inválida responde 401 NO_AUTENTICADO «La firma X-Firma no corresponde al cuerpo enviado.» y no guarda nada, ni lote ni payload. Con el flujo de entrada desactivado en la consola responde 409 CONFLICTO «Este flujo de Emifast está desactivado en NOVIT Learning.», sin guardar nada (P-145, #281).

1. Cliente: PUT /v1/emifast/empresas/{ruc} con los datos de la empresa y su póliza. Si no existe se crea (origen = emifast) con su admin inicial; si existe se actualiza.
2. Usuarios: POST /v1/emifast/empresas/{ruc}/trabajadores con la planilla de una póliza (poliza_numero en la cabecera; el lote solo agrega o actualiza, decisión #34) (basta DNI, nombres, apellido paterno y materno; correo y celular son opcionales: si no viene correo, el trabajador queda pre-matriculado y se activa solo, decisión #37). Cada trabajador se crea o actualiza por DNI, se le asigna sede y puesto (se crean si no existen; un puesto sin nivel queda operativo, decisión #38) y se matricula: en los cursos enviados en «cursos», o si no vienen, en la ruta asignada a su puesto.
3. La respuesta es 202 con lote_id; el proceso corre en cola. Emifast consulta GET /v1/emifast/lotes/{lote_id} o recibe el webhook lote.procesado.
4. Enlace de activación: POST /v1/emifast/polizas/{numero}/activacion devuelve el enlace corto y el QR permanentes de la empresa (decisión #35); Emifast los imprime en la constancia SCTR que entrega a la empresa.
5. Bajas: POST /v1/emifast/empresas/{ruc}/bajas con la lista de DNI.
6. Retorno: webhook diario certificados.emitidos y cumplimiento.actualizado hacia la URL configurada en Emifast (firmado con HMAC).

## Integración Emifast: ejemplos

### `PUT /v1/emifast/empresas/20512345671`

```json
{
  "razon_social": "Empresa Andina S.A.C.",
  "rubro": "mineria",
  "poliza_sctr": { "numero": "SCTR-2026-004512", "vigencia_desde": "2026-01-01", "vigencia_hasta": "2026-12-31" },
  "emifast_id": "EMP-88412",
  "admin": { "nombres": "María", "apellido_paterno": "Fuentes", "apellido_materno": "Ríos", "email": "maria.fuentes@andina.test", "celular": "+51987654321" },
  "sedes": ["Planta Lima", "Unidad Minera Sur"]
}
→ 200 { "empresa_id": "5b0c…", "creada": false }
```

### `POST /v1/emifast/empresas/20512345671/trabajadores`

```json
{
  "poliza_numero": "SCTR-2026-004512",
  "trabajadores": [
    { "tipo_documento": "dni", "nro_documento": "45392423", "nombres": "Norma", "apellido_paterno": "Quispe", "apellido_materno": "Huamán",
      "celular": null, "email": null, "sede": "Unidad Minera Sur", "puesto": "Supervisor SST",
      "nivel": "supervision", "fecha_alta": "2026-12-01", "cursos": ["SST", "ALT"] },
    { "tipo_documento": "dni", "nro_documento": "4282888A", "nombres": "Juan", "apellido_paterno": "Apaza", "apellido_materno": "Cruz",
      "sede": "Unidad Minera Sur", "puesto": "Electricista" }
  ]
}
→ 202 { "lote_id": "lt_7f3a…", "recibidos": 2 }
```

### `POST /v1/emifast/polizas/SCTR-2026-004512/activacion`

```json
{}
→ 200 { "codigo": "ANDINA", "url": "https://escuela.fesegurosperu.com/a/ANDINA",
        "url_corta": "escuela.fesegurosperu.com/andina",
        "qr_png_base64": "iVBORw0KGgoAAAANS…", "qr_svg": "<svg …>", "vigente_hasta": "2026-12-31" }
```

### `GET /v1/emifast/lotes/lt_7f3a…`

```json
{
  "estado": "procesado", "recibidos": 2, "creados": 1, "actualizados": 0, "matriculas": 2,
  "errores": [ { "fila": 2, "nro_documento": "4282888A", "codigo": "DOCUMENTO_INVALIDO",
                 "mensaje": "El DNI debe tener 8 dígitos." } ]
}
```

## Códigos de error

Cuerpo: `{ "error": { "codigo", "mensaje", "fields"? } }`.

| Código | HTTP | Uso |
| --- | --- | --- |
| `CORREO_LIMITE` | 409 | El correo ya está en 2 cuentas, con contraseña o con PIN; en la autoactivación o en el alta de una cuenta con contraseña (RN-ACT-05, RN-USR-03, decisión #117). |
| `ACTIVACION_BLOQUEADA` | 423 | 3 intentos fallidos de identidad; reintentar en 30 min (RN-ACT-04). Mensaje: «Bloqueamos la activación de este documento por 30 minutos y avisamos a tu empresa.» (P-144, #278). |
| `VALIDACION` | 422 | Campos inválidos; fields[] con campo, código y mensaje en español. |
| `NO_AUTENTICADO` | 401 |  |
| `SIN_PERMISO` | 403 | El rol no tiene permiso para la función o el endpoint (decisión #9). También responde así la cuenta que debe cambiar su contraseña en el primer ingreso (RN-SEG-02, decisión #130), el login de una empresa suspendida (RN-ORG-03, decisión #146) y el SSO rechazado (RN-SEG-10, decisión #140). |
| `NO_ENCONTRADO` | 404 | Registro inexistente o fuera del alcance del usuario; no revela que existe (decisión #9). |
| `POLIZA_NO_EXISTE` | 404 | El lote de Emifast trae un poliza_numero que no existe (RN-INT-11, decisión #34). |
| `CONFLICTO` | 409 | Duplicado o estado no permite la acción. |
| `TRANSICION_INVALIDA` | 409 | Cambio de estado no listado en «Máquinas de estado» (08-maquinas-de-estado.md). |
| `BLOQUEADO` | 423 | Cuenta bloqueada temporalmente. |
| `ENLACE_VENCIDO` | 410 | Encuesta vencida, o enlace de invitación, de recuperación o de aprobación de una solicitud vencido, usado o anulado (RN-SEG-13, decisiones #111 y #115). También el enlace de activación de una empresa sin póliza vigente (RN-ACT-02, P-144 #278). |
| `ARCHIVO_GRANDE` | 413 |  |
| `LIMITE` | 429 | Rate limit; header Retry-After. |
| `ERROR_INTERNO` | 500 | Con request_id para soporte. |
