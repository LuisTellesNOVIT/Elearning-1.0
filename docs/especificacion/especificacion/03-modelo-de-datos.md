# Modelo de datos

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.3 · 12 de diciembre de 2026

15 módulos y 89 tablas en PostgreSQL 18 (Prisma). Cada módulo corresponde a un módulo de NestJS.

## 1. Stack

| Capa | Decisión |
| --- | --- |
| Frontend | Next.js 16.5.1 (App Router) + React 19.3.1 + TypeScript, la última versión estable (decisión #1). PWA instalable con service worker para descarga offline de lecciones. UI en español (es-PE). |
| Backend | NestJS 12.6.3 + TypeScript sobre Node.js 24, la última versión estable (decisión #1). API REST /v1 con OpenAPI 3 generado desde los DTO (class-validator). Módulos Nest = módulos de este documento. |
| Base de datos | PostgreSQL 18 (decisión #1). ORM Prisma 7. Migraciones versionadas. Zona horaria del servidor UTC; fechas en TIMESTAMPTZ; la UI muestra hora de Lima (America/Lima). Mientras se aloja en Vercel, la base está en Neon (una rama por ambiente y por PR); la CI usa PostgreSQL 18 en un contenedor de GitHub; sin Docker en local (decisión #2). |
| Colas y tareas | Envíos de correo/WhatsApp, importaciones de Excel, exportaciones, sincronización Emifast, recordatorios y reportes programados, detrás de una interfaz propia de colas. En Vercel, Vercel Queues; al migrar a AWS, Redis 7 + BullMQ (decisión #2, #98). |
| Archivos | Almacenamiento privado (videos, PDF, SCORM, certificados, exportaciones). URLs firmadas de 15 minutos; nunca públicas. En Vercel, Vercel Blob privado; al migrar a AWS, Amazon S3 (decisión #2, #98). Hasta la migración a AWS los videos se reproducen en el MP4 original con la implementación de prueba de la interfaz Transcodificador; HLS llega con AWS Elemental MediaConvert, S3 y CloudFront (#161). El contenido SCORM se sirve aislado (#184); el dominio propio para paquetes de varias páginas, con ventanas emergentes o que buscan la API solo en window.parent llega con la migración (#187). La migración a AWS (#98) salió de la etapa 2 y queda sin etapa hasta que NOVIT dé acceso a AWS. |
| Correo y WhatsApp | Correo por un proveedor con API: Resend mientras se aloja en Vercel y Amazon SES al migrar a AWS (decisión #2, #98). Meta WhatsApp Cloud API (plantillas aprobadas). Ambos detrás de un servicio Notificaciones con reintentos. |
| Autenticación | JWT de acceso (15 min) + refresh token rotativo (30 días) en cookie httpOnly. Contraseñas con argon2id. Verificación en dos pasos (2FA) por código de 6 dígitos o app autenticadora (TOTP). |
| Multiempresa | Jerarquía aseguradora → empresa → sede. Toda tabla de negocio lleva empresa_id; un guard de NestJS filtra por el alcance del token y PostgreSQL aplica Row Level Security como segunda barrera. |

## 2. Convenciones

- Toda tabla tiene id UUID (PK, gen_random_uuid()), creado_en y actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(); se omiten abajo salvo cuando aportan significado.
- Borrado lógico con eliminado_en TIMESTAMPTZ NULL en las tablas marcadas «borrado lógico»; las consultas por defecto excluyen eliminados.
- Nombres en snake_case, en español, en singular. Las claves foráneas se llaman <tabla>_id y tienen índice.
- Los enum se crean como tipos ENUM de PostgreSQL con los valores del documento «Enums y catálogos».
- Notas de 0 a 20 en NUMERIC(4,1). Porcentajes en NUMERIC(5,2) de 0 a 100. Montos no aplican en esta versión.
- Textos visibles al usuario en VARCHAR con largo máximo; textos largos en TEXT. Correos siempre en minúscula.
- Credenciales y tokens de integración se guardan cifrados (AES-256-GCM, clave en KMS); nunca se devuelven completos por la API.

## 3. Fuera de alcance (no construir)

- licencia, plan, suscripcion, pago, comprobante (licencias y planes personales B2C)
- tarea_par, rubrica, entrega_par, revision_par (evaluación entre pares)
- meta_semanal, plan personal («Mi plan») y calendario
- transcripción/tutor con IA, generación de preguntas con IA
- sincronización con Odoo
- «Entrar como soporte», planes, renovaciones y pagos en la consola de clientes (decisión #45)
- sesiones en vivo (leccion_tipo sesion_vivo) (decisión #18) y portal público de FeSeguros (solo el formulario insertable, decisión #46)
- sincronización con un sistema de RR.HH. o de planilla, API y webhooks de la empresa, y SSO por SAML 2.0 o LDAP/AD (decisión #131)

## 4. Módulos y tablas

Columnas: campo · tipo · llave (PK, FK, UQ, IX) · nulo (S/N) · notas.

### 4.1 Organización e identidad

Estructura multiempresa: la aseguradora (FeSeguros) agrupa a sus empresas cliente; cada empresa tiene sedes, áreas, puestos y usuarios. Incluye roles, permisos y acceso, con los enlaces de un solo uso (decisión #115). Las importaciones de usuarios no tienen tabla: el archivo, el resultado por fila y el Excel de errores se guardan en el almacenamiento privado (importaciones-usuarios/{id}/) (RN-USR-07, decisión #136).

#### `aseguradora` — Aseguradora partner

Partner que distribuye la plataforma a sus asegurados. Hoy: FeSeguros. Define la marca del portal y recibe los leads.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `id` | UUID | PK | N |  |
| `clave` | VARCHAR(30) | UQ | N | Marca en la ruta /{clave}/ingresar y en el registro de marcas (@novit/reglas). Minúsculas, números y guion (CHECK). La predeterminada es feseguros (RN-ORG-09, T-172 #625). |
| `tipo` | enum aseguradora_tipo |  | N | seguros · iafas. Default seguros. Decide las palabras de la interfaz, los correos y los documentos (RN-ORG-09, T-172 #625). |
| `razon_social` | VARCHAR(150) |  | N | p. ej. FeSeguros S.A. |
| `ruc` | CHAR(11) | UQ | N | RUC de 11 dígitos (RN-ORG-01). |
| `nombre_portal` | VARCHAR(80) |  | N | Nombre visible: «Escuela de Prevención». |
| `dominio` | VARCHAR(120) | UQ | N | Subdominio del portal, p. ej. escuela.fesegurosperu.com. |
| `logo_url` | TEXT |  | N | Logo a color; también logo_blanco_url. |
| `color_primario` | CHAR(7) |  | N | Hex, p. ej. #287DA1. |
| `whatsapp_soporte` | VARCHAR(15) |  | S | Número de ayuda que se muestra en el login. |
| `curso_base_id` | UUID | FK | S | → curso del catálogo general en el que se matricula a todo trabajador que llega de Emifast o por solicitud (RN-ACT-01, RN-ACT-10). En el piloto, «Seguridad y Salud en el Trabajo (SST)» (decisión #16). |
| `estado` | enum aseguradora_estado |  | N | activa · suspendida. |

#### `empresa` — Empresa cliente

Empresa asegurada que capacita a sus trabajadores. Unidad de aislamiento de datos (multi-tenant). · borrado lógico

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `aseguradora_id` | UUID | FK | N | → aseguradora. |
| `tipo` | enum empresa_tipo |  | N | cliente · plan_salud. Default cliente. Un plan de salud no tiene RUC ni rubro (CHECK empresa_ruc_y_rubro_segun_tipo) (RN-ORG-09, T-172 #625). |
| `plan_id` | UUID | FK | S | → empresa de tipo plan_salud que contrató una empresa cliente de una IAFAS. Nulo en seguros y en los planes (CHECK empresa_plan_solo_cliente). FK compuesta con aseguradora_id: no cruza marcas; el trigger empresa_plan_coherente exige que lo contratado sea un plan (RN-ORG-10, T-172 #625). |
| `razon_social` | VARCHAR(150) |  | N |  |
| `ruc` | CHAR(11) | UQ | S | Único en toda la plataforma (RN-ORG-01). Obligatorio en una empresa cliente y nulo en un plan de salud (T-172 #625). |
| `rubro` | enum empresa_rubro |  | S | mineria · construccion · industria · servicios · otro. Obligatorio en una empresa cliente y nulo en un plan de salud (T-172 #625). |
| `nro_poliza_sctr` | VARCHAR(30) | IX | S | Póliza SCTR vigente traída de Emifast. |
| `origen` | enum empresa_origen |  | N | manual · emifast · lead (RN-INT-12). |
| `emifast_id` | VARCHAR(40) | UQ | S | Id de la empresa en Emifast. |
| `estado` | enum empresa_estado | IX | N | activa · suspendida · baja. Máquina en 08-maquinas-de-estado.md: activa ⇄ suspendida con POST /empresas/{id}/suspender, solo el superadmin; baja no se alcanza desde la consola (P-136, #257). |
| `logo_url` | TEXT |  | S | Logo propio (Personalización). Guarda la clave del archivo en el almacenamiento privado, no una URL; cada respuesta entrega una URL firmada de 15 minutos. PNG, JPG o WebP de hasta 1 MB y de 64 a 2,000 px por lado (RN-ORG-07, P-117 #216). |
| `nombre_portal` | VARCHAR(60) |  | S | Nombre visible del portal de la empresa; en el menú lateral va en la ficha de la empresa y debajo va «Escuela de Prevención». Vacío = razón social (RN-ORG-07, decisión #42). Orden de la ficha aprobado por NOVIT en P-187 (#491), 21/12/2026. |
| `nota_minima` | NUMERIC(4,1) |  | N | Default 14.0 (RN-EVA-04). |
| `vigencia_certificado_meses` | SMALLINT |  | N | Default 12 (RN-CER-02). |
| `alerta_vencimiento_dias` | SMALLINT |  | N | Default 30. |

#### `sede` — Sede / centro de trabajo

Obra, planta, mina u oficina de la empresa. · borrado lógico

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N | → empresa. |
| `nombre` | VARCHAR(80) |  | N | Único dentro de la empresa (RN-ORG-04). Una sede eliminada (baja lógica) sigue ocupando su nombre (RN-ORG-05, decisión #136). |
| `region` | VARCHAR(40) |  | S | Departamento del Perú. |
| `direccion` | VARCHAR(200) |  | S |  |
| `activa` | BOOLEAN |  | N | Default true. |

#### `area` — Área

Unidad organizativa: Operaciones, Mantenimiento, Administración. Sin borrado lógico: eliminar un área la borra y sus usuarios inactivos quedan sin área (RN-ORG-05, decisión #136).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `nombre` | VARCHAR(80) |  | N | Único dentro de la empresa. |

#### `puesto` — Puesto / cargo

Cargo del trabajador. Determina rutas y cursos obligatorios (RN-RUT-02). Sin borrado lógico: eliminar un puesto lo borra y sus usuarios inactivos quedan sin puesto (RN-ORG-05, decisión #136).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `nombre` | VARCHAR(80) |  | N | p. ej. Operario de planta, Jefe de obra, Gerente. |
| `nivel` | enum puesto_nivel |  | N | operativo · supervision · jefatura · gerencia. |
| `alto_riesgo` | BOOLEAN |  | N | Si true, exige cursos de alto riesgo. |

#### `usuario` — Usuario

Toda persona con acceso: trabajador de cualquier nivel (operario, jefe, gerente) o administrador. · borrado lógico

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | S | → empresa. Nulo solo para superadmin y admin_aseguradora. |
| `aseguradora_id` | UUID | FK | S | Para admin_aseguradora. |
| `sede_id` | UUID | FK | S | → sede. |
| `area_id` | UUID | FK | S | → area. |
| `puesto_id` | UUID | FK | S | → puesto. |
| `titular_id` | UUID | FK | S | → usuario titular de la familia, de la misma empresa (FK compuesta con empresa_id). Nulo en el titular y en quien no tiene familia registrada. Un solo nivel (trigger usuario_titular_coherente) (RN-ORG-09, T-172 #625). |
| `parentesco` | enum parentesco |  | S | conyuge · hijo · padre_madre · otro. Va junto con titular_id: los dos o ninguno (CHECK usuario_familia_completa). |
| `tipo_documento` | enum tipo_documento |  | N | dni · ce · pasaporte. |
| `nro_documento` | VARCHAR(12) | UQ | N | UQ (empresa_id, tipo_documento, nro_documento): único por empresa y tipo de documento, no en toda la plataforma; la misma persona puede tener una cuenta separada en cada empresa (RN-USR-01, decisión #4). NULLS NOT DISTINCT: entre las cuentas sin empresa (superadmin y admin_aseguradora) cada documento es único (decisión #118). DNI = 8 dígitos. |
| `nombres` | VARCHAR(80) |  | N |  |
| `apellido_paterno` | VARCHAR(40) |  | N | Primer apellido. 2 a 40 caracteres (RN-USR-02, decisión #136). |
| `apellido_materno` | VARCHAR(40) |  | S | Segundo apellido. Se usa para verificar la identidad en la autoactivación (RN-ACT-04). 2 a 40 caracteres (RN-USR-02, decisión #136). |
| `email` | VARCHAR(120) | UQ | S | Minúscula; opcional para operarios (ingresan con documento) (RN-USR-03). Índice: `UNIQUE (empresa_id, email) NULLS NOT DISTINCT WHERE pin_hash IS NULL AND email IS NOT NULL`. Entre las cuentas que ingresan con correo y contraseña el correo es único dentro de cada empresa y, por NULLS NOT DISTINCT, también entre las cuentas sin empresa (superadmin y admin_aseguradora) (decisión #116). La condición email IS NOT NULL es necesaria porque NULLS NOT DISTINCT también trataría como iguales los correos nulos: sin ella, una empresa no podría tener más de una cuenta con contraseña y sin correo. Las cuentas autoactivadas con DNI + PIN, aunque luego reciban el rol supervisor o admin_empresa, quedan fuera del índice (decisiones #5 y #110). Un mismo correo puede estar como máximo en 2 cuentas en total, con contraseña o con PIN; ese límite lo controla la API (RN-ACT-05, decisión #117). |
| `celular` | VARCHAR(15) | IX | S | Formato E.164 +519XXXXXXXX (RN-USR-04). |
| `foto_url` | TEXT |  | S | Foto de perfil (P-185, #464). Guarda la clave del archivo en el almacenamiento privado (empresas/{empresa_id}/usuarios/{id}/foto/…), no una URL; cada respuesta entrega una URL firmada de 15 minutos. JPG o PNG de hasta 5 MB, recortada en cuadrado. Nula = sin foto: se muestran las iniciales. La ven la misma empresa y quienes la administran (RN-SEG-08). |
| `correo_verificado_en` | TIMESTAMPTZ |  | S | Fecha en que validó el código enviado a su correo en la autoactivación (RN-ACT-06). También se actualiza al confirmar un cambio de correo desde el perfil (cambio_correo), y así «Olvidé mi PIN» llega al correo nuevo (RN-ACT-07, P-155 #319). |
| `acepta_whatsapp` | BOOLEAN |  | N | Consentimiento para recibir WhatsApp (RN-NOT-05). |
| `fecha_aceptacion_whatsapp` | TIMESTAMPTZ |  | S |  |
| `whatsapp_registrado_por` | UUID | FK | S | → usuario que registró el consentimiento: el admin en el alta o en el Excel, o el propio trabajador en su perfil (RN-NOT-05, decisión #12). |
| `password_hash` | TEXT |  | S | argon2id. Nulo si solo entra con SSO o con PIN. |
| `pin_hash` | TEXT |  | S | PIN de 6 dígitos con argon2id; para trabajadores autoactivados (RN-ACT-07). |
| `totp_secreto` | TEXT |  | S | Secreto de la app autenticadora, cifrado. El superadmin lo registra con un QR en su primer ingreso (RN-SEG-04, decisión #7). |
| `codigos_recuperacion` | JSONB |  | S | 10 códigos de recuperación de un solo uso, guardados con hash (argon2id); se entregan al registrar la app autenticadora y el código usado deja de valer (RN-SEG-04, decisión #7). |
| `debe_cambiar_password` | BOOLEAN |  | N | true en el primer ingreso. Mientras sea true, la API solo atiende GET /me, POST /me/password y POST /auth/logout (RN-SEG-02, decisión #130). |
| `estado` | enum usuario_estado | IX | N | pre_matriculado · invitado · activo · bloqueado · inactivo. |
| `origen` | enum usuario_origen |  | N | manual · importacion · emifast · sso · solicitud. |
| `intentos_fallidos` | SMALLINT |  | N | Bloqueo temporal al llegar a 5 (RN-SEG-03). |
| `bloqueado_hasta` | TIMESTAMPTZ |  | S | Ahora + 15 min al llegar a 5 intentos fallidos (RN-SEG-03) o al tercer código 2FA incorrecto (RN-SEG-06, decisión #130). |
| `ultimo_acceso` | TIMESTAMPTZ |  | S |  |
| `idioma` | enum idioma |  | N | es · qu. Default es. La interfaz queda solo en español; qu se usa para subtítulos (decisión #47). |
| `correo_invalido_en` | TIMESTAMPTZ |  | S | Rebote permanente del correo; mientras tenga valor no se le envían correos, RN-NOT-01 pasa al siguiente canal y se limpia cuando cambia el correo (RN-NOT-03, P-104 #202). Lo crea la migración de la etapa 2 (T-23, #192). |
| `privacidad_aceptada_en` | TIMESTAMPTZ |  | S | Aceptación de la política de privacidad (Ley 29733) al crear el PIN (RN-ACT-08, P-123 #222). Lo crea la migración de la etapa 3 (T-25, #223). |
| `privacidad_version` | VARCHAR(20) |  | S | Versión del texto aceptado (RN-ACT-08, P-123 #222). |

#### `rol` — Rol

Roles del sistema (no editables) y roles personalizados por empresa.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | S | Nulo = rol del sistema. |
| `clave` | VARCHAR(40) | UQ | N | trabajador · supervisor · admin_empresa · admin_aseguradora · superadmin. |
| `nombre` | VARCHAR(60) |  | N |  |
| `es_sistema` | BOOLEAN |  | N |  |

#### `permiso` — Permiso

Acción concreta (catálogo cerrado del sistema).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `clave` | VARCHAR(60) | UQ | N | p. ej. banco.importar, calificacion.exportar. |
| `modulo` | VARCHAR(30) |  | N |  |
| `descripcion` | VARCHAR(200) |  | N |  |

#### `rol_permiso` — Permiso de rol

Relación N:M rol–permiso.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `rol_id` | UUID | FK | N |  |
| `permiso_id` | UUID | FK | N | PK compuesta (rol_id, permiso_id). |

#### `usuario_rol` — Rol de usuario

Roles asignados a un usuario, con alcance opcional por sede. Un supervisor o admin que también se capacita lleva además el rol trabajador; los permisos se suman (decisión #58).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `rol_id` | UUID | FK | N |  |
| `sede_id` | UUID | FK | S | Nulo = toda la empresa (RN-SEG-08). Obligatorio para el rol supervisor (decisión #58). Un supervisor puede tener varias filas de supervisor con sedes distintas: su alcance es la suma de esas sedes (RN-SEG-08, P-154 #316), y para moderar las comunidades de tipo sede cuentan todas (RN-COM-09, P-158 #322). |
| `aprueba_activacion` | BOOLEAN |  | N | Default false. Solo para el rol supervisor: el admin_empresa lo habilita a cada supervisor por separado para aprobar solicitudes de acceso (activacion.aprobar); cada cambio queda auditado (RN-ACT-10, decisión #58). |

#### `codigo_verificacion` — Código de verificación (2FA)

Código de un solo uso enviado por correo o WhatsApp al iniciar sesión.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `canal` | enum canal_2fa |  | N | correo · whatsapp · app. |
| `codigo_hash` | TEXT |  | N | Hash del código de 6 dígitos; nunca en claro. |
| `expira_en` | TIMESTAMPTZ |  | N | creado_en + 5 min (RN-SEG-05). |
| `intentos` | SMALLINT |  | N | Máx. 3 (RN-SEG-06). |
| `usado_en` | TIMESTAMPTZ |  | S |  |

#### `dispositivo_confiable` — Dispositivo recordado

Dispositivo que no pide 2FA por 30 días.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `huella` | VARCHAR(128) | IX | N | Hash de user-agent + id de dispositivo. |
| `expira_en` | TIMESTAMPTZ |  | N | +30 días (RN-SEG-07). |
| `ultimo_uso` | TIMESTAMPTZ |  | S |  |

#### `sesion_acceso` — Sesión

Refresh tokens emitidos; permite cerrar sesión en todos los dispositivos. Cada rotación del refresh crea una fila nueva de la misma familia (decisión #146).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `familia_id` | UUID | IX | N | Familia del inicio de sesión: el id de su primera sesión, que heredan las rotaciones del refresh. El token de acceso la lleva y vale mientras la familia tenga un refresh sin revocar ni vencer; cerrar sesión revoca la familia completa (RN-SEG-09, decisión #146). |
| `refresh_hash` | TEXT | UQ | N |  |
| `ip` | INET |  | S |  |
| `user_agent` | VARCHAR(300) |  | S |  |
| `expira_en` | TIMESTAMPTZ |  | N |  |
| `revocada_en` | TIMESTAMPTZ |  | S |  |

#### `token_acceso` — Enlace de un solo uso

Enlaces personales de un solo uso: invitación, recuperación de contraseña (RN-SEG-13, decisión #115) y enlace del aprobado por solicitud (RN-ACT-10, decisión #111). Solo se guarda el hash del token; solo vale el último de cada tipo y usuario, y los reenvíos se cuentan por filas, sin contador. Row Level Security por empresa_id. Índice (usuario_id, tipo, creado_en) para contar los envíos de la última hora.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N | → usuario dueño del enlace. |
| `empresa_id` | UUID | FK | S | → empresa. Copia de usuario.empresa_id, para la Row Level Security. Nulo para superadmin y admin_aseguradora (decisión #115). |
| `tipo` | enum token_acceso_tipo | IX | N | invitacion · recuperacion · solicitud_aprobada (decisión #115). solicitud_aprobada es el enlace personal del aprobado por solicitud para crear su PIN (RN-ACT-10) y llega con una migración posterior a la de la etapa 0 (decisión #111). |
| `token_hash` | TEXT | UQ | N | SHA-256 de un token aleatorio de 256 bits (base64url). El token en claro solo va en el enlace; nunca se guarda (decisión #115). |
| `expira_en` | TIMESTAMPTZ |  | N | invitacion: creado_en + 7 días (RN-USR-05); recuperacion: creado_en + 1 hora (RN-SEG-14) (decisión #115); solicitud_aprobada: creado_en + 7 días (RN-ACT-10, decisión #111). |
| `usado_en` | TIMESTAMPTZ |  | S | Se marca al activar la cuenta, restablecer la contraseña o crear el PIN con el enlace de aprobación (decisión #111): un solo uso (RN-SEG-13). |
| `anulado_en` | TIMESTAMPTZ |  | S | Se marca al emitir otro del mismo tipo para el mismo usuario, al activarse la cuenta por otra vía (decisión #37) o al dar de baja al usuario (RN-SEG-13). |
| `emitido_por` | UUID | FK | S | → usuario (admin) que lo reenvió o copió. Nulo si lo pidió la propia persona o lo emitió el sistema (decisión #115). |
| `creado_en` | TIMESTAMPTZ | IX | N | Momento de emisión. Índice (usuario_id, tipo, creado_en): los reenvíos de la última hora se cuentan por filas (RN-USR-05, RN-SEG-14, decisión #115). |

#### `cambio_correo` — Pedido de cambio de correo del perfil

Pedido de cambio de correo hecho con PATCH /me y confirmado con POST /me/correo/confirmar (P-155, #319). Un pedido nuevo anula el anterior sin confirmar: solo vale la fila más reciente del usuario sin confirmar. Los pedidos de la última hora se cuentan por filas, con el índice (usuario_id, creado_en): máximo 3 por hora por usuario (RN-ACT-06). Row Level Security: solo la propia persona. Se borra a los 7 días, como verificacion_correo. Lo borra la depuración diaria de las 03:00 de Lima, la de registro_auditoria (RN-SEG-12), en la misma transacción y sin sumar una programación (P-165, #348). La crea la migración de la etapa 4 (T-33, #262).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N | → usuario que pide el cambio. |
| `correo_nuevo` | VARCHAR(120) |  | N | Minúsculas. RN-USR-03 y RN-ACT-05 se revisan al pedir el código y otra vez al confirmarlo (P-155, #319). |
| `otp_hash` | TEXT |  | N | Código de 6 dígitos enviado al correo nuevo, nunca en claro. Solo vale el último (RN-ACT-06). |
| `otp_expira_en` | TIMESTAMPTZ |  | N | +10 min (RN-ACT-06). |
| `otp_intentos` | SMALLINT |  | N | Máx. 3 por código; al tercer error hay que pedir otro (P-142, #271). |
| `confirmado_en` | TIMESTAMPTZ |  | S | Al confirmar: se cambia usuario.email y se guarda usuario.correo_verificado_en (P-155, #319). |
| `creado_en` | TIMESTAMPTZ | IX | N | Momento del pedido. Índice (usuario_id, creado_en) para contar los pedidos de la última hora (P-155, #319). |

### 4.2 Catálogo y contenido

Cursos → módulos → lecciones, con recursos, videos con subtítulos y paquetes SCORM. Los cursos pueden ser del catálogo general NOVIT o propios de la empresa.

#### `categoria` — Categoría

Temática del curso: Seguridad, Salud, Emergencias, Cumplimiento.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `nombre` | VARCHAR(60) | UQ | N |  |
| `orden` | SMALLINT |  | N |  |

#### `curso` — Curso

Unidad de capacitación con evaluación final y certificado. · borrado lógico

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | S | Nulo = curso del catálogo general (visible para todas las empresas de su marca; ver aseguradora_id). |
| `aseguradora_id` | UUID | FK | S | → aseguradora a la que se reserva un curso general. Nulo = todas, o curso propio de una empresa (CHECK curso_marca_solo_general). No se reserva si otra aseguradora ya lo usa (trigger curso_marca_sin_uso_ajeno) (RN-ORG-09, T-172 #625). |
| `aseguradora_tipo` | enum aseguradora_tipo |  | S | Curso general que comparten todas las aseguradoras de un tipo: los de prevención son de FeSeguros y de Grandia, y una IAFAS no los ve. Solo con empresa_id y aseguradora_id nulos (CHECK curso_tipo_solo_compartido); no se limita si una aseguradora de otro tipo ya lo usa (trigger curso_tipo_sin_uso_ajeno) (RN-ORG-09, T-178 #634). |
| `sensible` | BOOLEAN |  | N | Default false. El gestor del plan y el asesor ven de este curso solo cantidades. Solo en un curso reservado a una marca (CHECK curso_sensible_de_una_marca) (RN-SEG-15, T-172 #625). |
| `categoria_id` | UUID | FK | N |  |
| `codigo` | VARCHAR(6) | UQ | N | 2 a 6 caracteres A-Z0-9 en mayúsculas (SST, EPP, ALT, LOTO, INC, RCP). Único entre el catálogo general y los cursos de cada empresa: índice único parcial (codigo) WHERE empresa_id IS NULL, índice único (empresa_id, codigo) y la API rechaza en una empresa un código del catálogo general. No cambia una vez publicado (RN-CUR-08, decisión #15). No se libera: un curso archivado o eliminado lo conserva (decisión #171). |
| `titulo` | VARCHAR(120) |  | N | Único por empresa (RN-CUR-01). |
| `descripcion` | TEXT |  | N |  |
| `portada_url` | TEXT |  | N | Foto real 16:9 (RN-CUR-03). El archivo original se guarda tal cual y se recorta a 16:9 solo al mostrarlo (decisión #171). |
| `duracion_min` | SMALLINT |  | N | Suma de lecciones; recalculada al publicar. |
| `nivel` | enum curso_nivel |  | N | basico · intermedio · avanzado. |
| `obligatorio` | BOOLEAN |  | N | Obligatorio para un trabajador cuando además su matrícula la asignó la empresa (origen ruta, admin, emifast o recertificacion); la autoinscripción solo se ofrece en cursos con obligatorio = false (RN-PRO-10, decisión #154). |
| `alto_riesgo` | BOOLEAN |  | N | Trabajos en altura, LOTO, espacios confinados… |
| `estado` | enum curso_estado | IX | N | borrador · anunciado · publicado · archivado. Transiciones en 08-maquinas-de-estado.md; no vuelve a borrador (decisión #157). |
| `version` | SMALLINT |  | N | Se incrementa en cada operación que cambia el contenido de una lección de un curso publicado; título, descripción, portada y materiales no la cambian (decisión #158). Cada matrícula guarda la suya en matricula.version_curso (RN-CUR-05, decisión #23). |
| `publicado_en` | TIMESTAMPTZ |  | S |  |
| `instructor_nombre` | VARCHAR(120) |  | S | Ficha del curso: instructor que muestra el detalle del curso, por ejemplo «Ing. Lucía Paredes». Sin dato no se muestra (RN-CUR-11; P-178 #433, punto 2; T-80 #435). |
| `instructor_cargo` | VARCHAR(120) |  | S | Línea bajo el nombre del instructor (cargo o especialidad). Exige instructor_nombre (RN-CUR-11, T-80 #435). |
| `aprendizajes` | TEXT[] |  | N | «Lo que aprenderás»: hasta 8 puntos de hasta 200 caracteres, sin repetidos; sin dato, vacío (CHECK de cantidad en SQL; RN-CUR-11, T-80 #435). |
| `habilidades` | TEXT[] |  | N | «Habilidades que ganarás»: hasta 10 de hasta 40 caracteres, sin repetidos; sin dato, vacío (CHECK de cantidad en SQL; RN-CUR-11, T-80 #435). |
| `video_presentacion_recurso_id` | UUID | FK | S | → recurso de tipo video de la misma empresa del curso: video de presentación del detalle del curso. Se descarga solo cuando el trabajador lo reproduce (RN-CUR-11, T-80 #435). |

Los campos de la ficha (instructor, aprendizajes, habilidades y video de presentación) son datos generales: cambiarlos no crea versión (decisión #158). El «Historial de versiones» del editor no agrega tablas: lee la versión 1 del primer registro curso.publicar (o curso.publicado_en, o curso.creado_en si nunca se publicó) y cada versión siguiente del registro curso.version de registro_auditoria (P-178 #433, punto 12; T-80 #435).

#### `modulo` — Módulo

Agrupa lecciones dentro de un curso.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `curso_id` | UUID | FK | N |  |
| `titulo` | VARCHAR(120) |  | N |  |
| `orden` | SMALLINT |  | N | Único dentro del curso. |

#### `leccion` — Lección

Unidad mínima de contenido.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `modulo_id` | UUID | FK | N |  |
| `titulo` | VARCHAR(120) |  | N |  |
| `tipo` | enum leccion_tipo |  | N | video · pdf · presentacion · texto · scorm · enlace · sesion_vivo. sesion_vivo queda fuera de esta versión y no aparece en el editor (decisión #18). |
| `duracion_min` | SMALLINT |  | N |  |
| `orden` | SMALLINT |  | N |  |
| `recurso_id` | UUID | FK | S | → recurso principal (video, pdf, presentacion, scorm). |
| `contenido_texto` | TEXT |  | S | Solo tipo texto: HTML saneado con lista blanca de etiquetas, hasta 50,000 caracteres (RN-CUR-09, decisión #17). |
| `url` | TEXT |  | S | Solo tipo enlace: https obligatorio (RN-CUR-09, decisión #17). |
| `permite_offline` | BOOLEAN |  | N | Descargable en la PWA (RN-PRO-07). |
| `hash_contenido` | CHAR(64) |  | N | Huella del contenido de la lección. Al publicar una versión nueva, si no cambió se conserva el avance (RN-CUR-05, decisión #23). |

#### `leccion_material` — Material de la lección

Imágenes, archivos y PDF de apoyo de una lección; se muestran en «Materiales» del reproductor (RN-CUR-09, decisión #17).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `leccion_id` | UUID | FK | N | → leccion. |
| `recurso_id` | UUID | FK | N | → recurso. |
| `orden` | SMALLINT |  | N | Único dentro de la lección. |
| `nombre` | VARCHAR(200) |  | N | Nombre visible del material. |

#### `recurso` — Recurso / archivo

Archivo guardado en el almacenamiento privado de archivos (ver §1).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | S |  |
| `tipo` | enum recurso_tipo |  | N | video · pdf · imagen · scorm · otro. |
| `s3_key` | TEXT | UQ | N |  |
| `nombre` | VARCHAR(200) |  | N |  |
| `mime` | VARCHAR(100) |  | N |  |
| `bytes` | BIGINT |  | N | Límite por tipo (RN-CUR-06). Imágenes 5 MB y materiales de apoyo 50 MB (decisión #171). |
| `duracion_seg` | INTEGER |  | S | Solo video. |

#### `subtitulo` — Subtítulos

Pista de subtítulos (WebVTT) y transcripción de un video.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `recurso_id` | UUID | FK | N |  |
| `idioma` | enum idioma |  | N | Uno por idioma y video: un idioma repetido responde 409 CONFLICTO (decisión #159). |
| `vtt_key` | TEXT |  | N |  |
| `transcripcion` | TEXT |  | S | Texto plano para «Ver transcripción». |

#### `paquete_scorm` — Paquete SCORM

Curso externo SCORM 1.2 / 2004 subido como ZIP.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `recurso_id` | UUID | FK | N |  |
| `version_scorm` | enum scorm_version |  | N | 1.2 · 2004 (3.ª y 4.ª edición). Sin xAPI ni cmi5 (RN-CUR-10, decisión #19). |
| `punto_entrada` | TEXT |  | N | Del imsmanifest.xml. |
| `estado` | enum scorm_estado |  | N | procesando · listo · error. |
| `error` | TEXT |  | S | Motivo que muestra el editor (decisión #171). |

### 4.3 Rutas de aprendizaje

Secuencias de cursos asignadas por puesto, con prerrequisitos.

#### `ruta` — Ruta

Conjunto ordenado de cursos para un perfil.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `nombre` | VARCHAR(100) |  | N |  |
| `descripcion` | TEXT |  | S |  |
| `estado` | enum ruta_estado |  | N | borrador · activa · archivada. |

#### `ruta_curso` — Curso de la ruta

Curso dentro de la ruta.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `ruta_id` | UUID | FK | N |  |
| `curso_id` | UUID | FK | N |  |
| `orden` | SMALLINT |  | N |  |
| `prerrequisito_curso_id` | UUID | FK | S | Debe estar aprobado antes (RN-RUT-04). |

#### `ruta_asignacion` — Asignación de ruta

Quién debe seguir la ruta: por puesto, área, sede o persona. No guarda el resultado de la asignación: cada corrida queda en registro_auditoria (acción ruta.asignacion_matricular) y GET /rutas/{id}/asignaciones lo calcula (P-143, #276).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `ruta_id` | UUID | FK | N |  |
| `tipo` | enum asignacion_tipo |  | N | puesto · area · sede · usuario. |
| `objetivo_id` | UUID |  | N | Id del puesto/área/sede/usuario. |
| `plazo_dias` | SMALLINT |  | S | matricula.fecha_limite = fecha en que se crea la matrícula + plazo_dias; nulo = sin fecha límite (P-110, #209). El día de creación se cuenta en hora de Lima (P-143, #276). |

### 4.4 Matrícula y progreso

Inscripción del trabajador a un curso, avance por lección, notas personales y reseñas.

#### `matricula` — Matrícula

Relación trabajador–curso. Una sola matrícula activa por trabajador y curso (RN-PRO-01).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |
| `curso_id` | UUID | FK | N |  |
| `origen` | enum matricula_origen |  | N | ruta · admin · autoinscripcion · emifast · recertificacion. autoinscripcion: el trabajador se inscribe solo con POST /me/matriculas (RN-PRO-10, decisión #20). |
| `estado` | enum matricula_estado | IX | N | no_iniciado · en_curso · completado · aprobado · desaprobado · vencido · cerrado. cerrado: baja del trabajador (RN-USR-06, decisión #10). |
| `avance_pct` | NUMERIC(5,2) |  | N | 0–100 (RN-PRO-03). |
| `fecha_limite` | DATE |  | S |  |
| `nota_minima` | NUMERIC(4,1) |  | N | Copia al crear la matrícula: empresa.nota_minima en cursos del catálogo general y evaluacion.nota_minima en cursos propios. Un cambio posterior no afecta a quien ya está cursando (RN-EVA-04, decisión #21). |
| `version_curso` | SMALLINT |  | N | Versión del curso con la que cursa (RN-CUR-05, decisión #23). |
| `iniciado_en` | TIMESTAMPTZ |  | S |  |
| `completado_en` | TIMESTAMPTZ |  | S | Todas las lecciones vistas. |
| `nota_final` | NUMERIC(4,1) |  | S | Nota de la evaluación final (RN-EVA-08). |
| `intentos_usados` | SMALLINT |  | N |  |

#### `progreso_leccion` — Progreso de lección

Avance granular por lección; UQ (matricula_id, leccion_id).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `matricula_id` | UUID | FK | N |  |
| `leccion_id` | UUID | FK | N |  |
| `estado` | enum progreso_estado |  | N | pendiente · en_curso · completada. |
| `posicion_seg` | INTEGER |  | N | Último segundo visto del video (reanudar). |
| `pct_visto` | NUMERIC(5,2) |  | N | Se completa al 90 % (RN-PRO-02). |
| `completada_en` | TIMESTAMPTZ |  | S | En lecciones de tipo enlace registra cuándo lo abrió (RN-PRO-02, decisión #18); al abrirlo se guarda también pct_visto = 100 y la lección pasa a completada al pulsar «Marcar como completada» (decisión #178). |

#### `scorm_ejecucion` — Estado de ejecución SCORM

Datos del paquete SCORM de una lección para retomarlo donde quedó. UQ (matricula_id, leccion_id). El puntaje interno se guarda solo como dato: no cuenta para la nota ni para aprobar (RN-CUR-10, decisión #19).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `matricula_id` | UUID | FK | N | → matricula. |
| `leccion_id` | UUID | FK | N | → leccion. |
| `lesson_location` | TEXT |  | S | cmi.core.lesson_location (1.2) o cmi.location (2004). |
| `suspend_data` | TEXT |  | S | cmi.suspend_data. |
| `completion_status` | VARCHAR(20) |  | S | cmi.completion_status (en 1.2, cmi.core.lesson_status). completed o passed completan la lección; failed e incomplete no (RN-PRO-02, decisión #178). |
| `success_status` | VARCHAR(20) |  | S | cmi.success_status. En 2004, passed también completa la lección (decisión #178). |
| `score_raw` | NUMERIC(7,2) |  | S | Puntaje interno del paquete. Solo informativo. |
| `total_time` | VARCHAR(30) |  | S | Tiempo acumulado que informa el paquete. |
| `actualizado_en` | TIMESTAMPTZ |  | N | Último guardado del paquete. |

#### `nota_personal` — Nota del trabajador

Apuntes privados; pueden anclarse a un minuto del video.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `leccion_id` | UUID | FK | N |  |
| `segundo` | INTEGER |  | S | Nulo = nota general de la lección. |
| `texto` | VARCHAR(1000) |  | N |  |

#### `resena_curso` — Reseña

Valoración pública del curso (estrellas + comentario). Cada empresa ve solo las de sus trabajadores (decisión #174).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `curso_id` | UUID | FK | N | UQ (usuario_id, curso_id) (RN-PRO-09). |
| `estrellas` | SMALLINT |  | N | 1–5. |
| `comentario` | VARCHAR(600) |  | S | Se cuenta sin los espacios de los lados; vacío se guarda como nulo (decisión #174). |
| `estado` | enum resena_estado |  | N | publicada · oculta (moderación). Editar la reseña conserva su estado (decisión #174). |

### 4.5 Banco de preguntas y evaluación

Cada curso tiene su banco de preguntas. La evaluación final sortea N preguntas del banco en cada intento. Los bancos se crean a mano o se importan desde Excel.

#### `banco_preguntas` — Banco de preguntas

Banco asociado a un curso: cada curso tiene un solo banco. El del curso propio es de su empresa y el del curso del catálogo general es el banco único de NOVIT; ninguna empresa crea un banco propio para un curso general (RN-BAN-01, decisión #21).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | S | Nulo = banco del catálogo general. |
| `curso_id` | UUID | FK | N | UQ (curso_id): un solo banco por curso. empresa_id es el de su curso: nulo en un curso del catálogo general, cuya empresa no tiene banco propio (RN-BAN-01, decisión #21). |
| `nombre` | VARCHAR(120) |  | N | Por defecto el título del curso: el banco se crea solo al crear el curso (decisión #159). |

#### `pregunta` — Pregunta

Pregunta reutilizable del banco. · borrado lógico

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `banco_id` | UUID | FK | N |  |
| `tipo` | enum pregunta_tipo |  | N | unica · multiple · verdadero_falso. |
| `dificultad` | enum dificultad |  | N | facil · media · dificil. |
| `enunciado` | VARCHAR(500) |  | N | Único dentro del banco, sin distinguir mayúsculas (RN-BAN-05). |
| `retroalimentacion` | VARCHAR(500) |  | S | Se muestra al trabajador al terminar el intento. |
| `origen` | enum pregunta_origen |  | N | manual · importacion. Al reemplazar una repetida en la importación, la original pasa a borrado lógico y la nueva queda con origen importacion (decisión #169). |
| `importacion_id` | UUID | FK | S | → importacion_banco. |

#### `alternativa` — Alternativa

Opción de respuesta. 3–4 por pregunta; 2 fijas en V/F (RN-BAN-03).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `pregunta_id` | UUID | FK | N |  |
| `letra` | CHAR(1) |  | N | A · B · C · D. |
| `texto` | VARCHAR(250) |  | N |  |
| `es_correcta` | BOOLEAN |  | N |  |

#### `importacion_banco` — Importación desde Excel

Carga de preguntas con la plantilla .xlsx oficial. Su id es la Idempotency-Key cuando llega (decisión #169).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `banco_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N | Quién importó. |
| `archivo_key` | TEXT |  | N | Archivo original en el almacenamiento de archivos. |
| `estado` | enum importacion_estado |  | N | validando · lista · importada · fallida · cancelada. Un archivo que no es la plantilla queda en fallida (decisión #169). |
| `filas_total` | INTEGER |  | N |  |
| `filas_validas` | INTEGER |  | N |  |
| `filas_error` | INTEGER |  | N |  |
| `filas_repetidas` | INTEGER |  | N |  |
| `politica_repetidas` | enum politica_repetidas |  | N | omitir · reemplazar. |

#### `importacion_fila` — Fila de importación

Resultado de validar cada fila del Excel.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `importacion_id` | UUID | FK | N |  |
| `nro_fila` | INTEGER |  | N | Fila del Excel (desde 2). |
| `datos` | JSONB |  | N | Valores leídos. |
| `estado` | enum fila_estado |  | N | valida · repetida · error. |
| `errores` | JSONB |  | S | [{columna, codigo, mensaje}] (RN-BAN-10). mensaje en minúscula con la columna al final: «falta la respuesta correcta (columna H)» (decisión #169). |

#### `evaluacion` — Evaluación final

Configuración del examen final de un curso. La de un curso del catálogo general es de NOVIT y solo la edita el superadmin (decisión #21). Cambiarla no crea versión del curso (decisión #176).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `curso_id` | UUID | FK | N | UQ: una evaluación final por curso. |
| `banco_id` | UUID | FK | N | → banco_preguntas. Solo el banco de su curso; otro responde 409 CONFLICTO (RN-BAN-01, decisión #176). |
| `cantidad_sorteo` | SMALLINT |  | N | Preguntas por intento; ≤ preguntas del banco (RN-EVA-01). |
| `nota_minima` | NUMERIC(4,1) |  | N | Default empresa.nota_minima (14). Solo se usa en cursos propios de la empresa; se copia en matricula.nota_minima (decisión #21). 11.0 a 20.0 con un decimal; un cambio vale para las matrículas nuevas (decisión #176). |
| `intentos_max` | SMALLINT |  | N | Fijo en 3: otro valor responde 422 (RN-EVA-05, decisión #153). |
| `espera_horas` | SMALLINT |  | N | Entre intentos; fijo en 24: otro valor responde 422 (decisión #153). |
| `tiempo_limite_min` | SMALLINT |  | S | Nulo = sin límite; si no, de 5 a 180 minutos (RN-EVA-06, decisión #153). |
| `mostrar_respuestas` | BOOLEAN |  | N | Muestra correctas al terminar. Default false (RN-EVA-09, decisión #153). |

#### `intento` — Intento

Rendición de la evaluación por un trabajador. Índice único parcial (matricula_id) WHERE estado = 'en_curso': un solo intento en curso por matrícula (RN-EVA-07, decisión #182).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `evaluacion_id` | UUID | FK | N |  |
| `matricula_id` | UUID | FK | N |  |
| `nro` | SMALLINT |  | N | 1..intentos_max; cuenta solo los intentos no anulados (decisión #182). |
| `preguntas_sorteadas` | JSONB |  | N | Copia completa de lo sorteado, en el orden barajado: por pregunta, pregunta_id, tipo, enunciado, retroalimentacion y alternativas [{id, letra, texto, es_correcta}]. Editar o borrar el banco no cambia lo rendido (RN-EVA-02, RN-BAN-06, decisión #182). Los intentos con el formato anterior (solo ids y orden) se siguen leyendo. |
| `estado` | enum intento_estado |  | N | en_curso · enviado · expirado · anulado. enviado y expirado consumen intento; anulado no (RN-EVA-05, decisión #22). |
| `iniciado_en` | TIMESTAMPTZ |  | N |  |
| `enviado_en` | TIMESTAMPTZ |  | S |  |
| `nota` | NUMERIC(4,1) |  | S | 0–20 (RN-EVA-03). |
| `aprobado` | BOOLEAN |  | S |  |

#### `respuesta_intento` — Respuesta

Respuesta a una pregunta del intento.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `intento_id` | UUID | FK | N |  |
| `pregunta_id` | UUID | FK | N |  |
| `alternativas_marcadas` | UUID[] |  | N |  |
| `correcta` | BOOLEAN |  | N | Múltiple: correcta solo si marca exactamente las correctas (RN-EVA-03). |

#### `repaso_config` — Configuración del repaso

Configuración general de la aseguradora o propia de una empresa (RN-RPS-01 y RN-RPS-02, T-160 #601). Sin fila rigen los valores iniciales.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `aseguradora_id` | UUID | FK, UQ | S | Fila de la configuración general. |
| `empresa_id` | UUID | FK, UQ | S | Fila propia de una empresa. CHECK: exactamente una de las dos. |
| `activo` | BOOLEAN |  | N |  |
| `dias` | SMALLINT[] |  | N | Días después de aprobar: 1 a 5 valores de 1 a 365. |
| `preguntas` | SMALLINT |  | N | 1, 2, 3 o 5. |
| `alcance` | enum repaso_alcance |  | N |  |
| `curso_ids` | UUID[] |  | N | Solo con alcance elegidos. |
| `plazo_dias` | SMALLINT |  | N | 3, 7 o 15. |
| `avisar_correo` | BOOLEAN |  | N |  |
| `actualizado_por` | UUID | FK | N | → usuario que hizo el último cambio. |

#### `repaso` — Repaso

Un repaso enviado a un trabajador después de aprobar (T-160 #601). No cambia la nota ni el certificado (RN-RPS-06).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N | Empresa, trabajador y curso son los de la matrícula (llave compuesta). |
| `usuario_id` | UUID | FK | N |  |
| `curso_id` | UUID | FK | N |  |
| `matricula_id` | UUID | FK | N | UQ (matricula_id, dia). |
| `dia` | SMALLINT |  | N | Día configurado: 7 = a los 7 días de aprobar. |
| `preguntas` | JSONB |  | N | Copia al crearlo, con la forma de intento.preguntas_sorteadas. |
| `respuestas` | JSONB |  | N | [{pregunta_id, marcadas, correcta}]. |
| `estado` | enum repaso_estado |  | N |  |
| `avisar_correo` | BOOLEAN |  | N | Copia de la configuración al crearlo. |
| `avisado_en` | TIMESTAMPTZ |  | S |  |
| `vence_en` | TIMESTAMPTZ |  | N | Fin del último día del plazo, en hora de Lima. |
| `respondido_en` | TIMESTAMPTZ |  | S | Solo en estado respondido. |

#### `practica_config` — Configuración de la práctica en el puesto

Configuración general de la aseguradora o propia de una empresa (RN-PRA-01 y RN-PRA-02, T-170 #621). Sin fila rigen los valores iniciales, con la práctica activa desde que se creó la aseguradora.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `aseguradora_id` | UUID | FK, UQ | S | Fila de la configuración general. |
| `empresa_id` | UUID | FK, UQ | S | Fila propia de una empresa. CHECK: exactamente una de las dos. |
| `activa` | BOOLEAN |  | N |  |
| `cursos` | VARCHAR(6)[] |  | N | Códigos de los cursos con práctica; al menos uno (RN-PRA-03). |
| `activaciones` | JSONB |  | N | {código: fecha}: desde cuándo tiene práctica cada curso, para contar el plazo (RN-PRA-04). |
| `plazo_dias` | SMALLINT |  | N | 7, 15, 30 o 60. |
| `quien_registra` | enum practica_quien_registra |  | N |  |
| `repeticion_dias` | SMALLINT |  | N | 3, 7 o 15. |
| `vigencia` | enum practica_vigencia |  | N |  |
| `avisar_correo` | BOOLEAN |  | N | Falso: el aviso de los lunes sale solo en la campana. |
| `actualizado_por` | UUID | FK | S | → usuario que hizo el último cambio; nulo si la creó la migración. |

#### `practica` — Práctica registrada

Una práctica en el puesto observada y registrada (T-170 #621). No se edita ni se borra: la aplicación solo puede leer e insertar (RN-PRA-08). «Pendiente» y «Fuera de plazo» no se guardan: se calculan al consultar (RN-PRA-04), por eso no hay máquina de estados. No cambia la nota ni el certificado (RN-PRA-10).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N | Empresa, trabajador y curso son los de la matrícula (llave compuesta). |
| `usuario_id` | UUID | FK | N | Trabajador observado. CHECK: distinto de registrado_por. |
| `curso_id` | UUID | FK | N |  |
| `matricula_id` | UUID | FK | N |  |
| `certificado_id` | UUID | FK | N | Certificado con el que se registró; si se revoca, la práctica deja de contar. |
| `registrado_por` | UUID | FK | N | UQ (registrado_por, clave). |
| `clave` | UUID |  | N | La genera el celular al abrir la lista: un reintento no crea otra. |
| `resultado` | enum practica_resultado |  | N |  |
| `pasos` | JSONB |  | N | Copia de la lista: [{id, titulo, detalle, critico, bien}]. |
| `nota` | VARCHAR(200) |  | S | «¿Qué debe mejorar?»; solo por_reforzar. |
| `vigente_hasta` | DATE |  | S | Último día en que vale; solo demostrada. |
| `proxima_en` | DATE |  | S | Día de la próxima práctica; solo por_reforzar. |

### 4.6 Calificaciones y certificación

Certificado al aprobar, con vigencia de 1 año y recertificación. La vista de calificaciones y su exportación a Excel se arman sobre matrícula + intento + certificado.

#### `certificado` — Certificado

Constancia verificable por código y QR.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `matricula_id` | UUID | FK | N | UQ por emisión. |
| `usuario_id` | UUID | FK | N |  |
| `curso_id` | UUID | FK | N |  |
| `codigo` | VARCHAR(32) | UQ | N | Formato <PREFIJO DE LA MARCA>-<CÓDIGO CURSO>-<AÑO>-<8 caracteres aleatorios>, p. ej. FS-SST-2026-7KQ2M9XA; prefijos FS, SN y GR (CHECK certificado_codigo_formato, T-172 #625) (RN-CER-03, decisiones #15 y #27). |
| `nota` | NUMERIC(4,1) |  | N |  |
| `emitido_en` | DATE |  | N | Fecha de aprobación, en hora de Lima (P-103, #201). |
| `vence_en` | DATE | IX | N | emitido_en + vigencia (12 meses) (RN-CER-02). En una recertificación, el nuevo vale desde su propia emisión (decisión #25). |
| `estado` | enum certificado_estado | IX | N | vigente · por_vencer · vencido · revocado. |
| `pdf_key` | TEXT |  | N | Ruta fija certificados/{id}.pdf; el PDF se genera en cola o al pedirlo (RN-CER-01, P-103 #201). |
| `hash_verificacion` | CHAR(64) |  | N | SHA-256 de código, documento, curso, nota, emisión y vencimiento, para validar autenticidad (P-103, #201). |
| `emifast_enviado_en` | TIMESTAMPTZ |  | S | Retorno a Emifast confirmado con 2xx; nulo en una empresa de origen emifast = retorno pendiente (RN-INT-13, P-121 #220). Lo crea la migración de la etapa 3 (T-25, #223). |

#### `recertificacion` — Recertificación

Nueva matrícula generada al acercarse el vencimiento.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `certificado_anterior_id` | UUID | FK | N |  |
| `matricula_nueva_id` | UUID | FK | N |  |
| `generada_en` | TIMESTAMPTZ |  | N | Al entrar en «por vencer» (RN-CER-05). |

#### `exportacion` — Exportación

Archivo generado a pedido (Excel de calificaciones, CSV filtrado, PDF de reportes).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N | Quien la pidió: solo esa persona la ve (P-128, #231). |
| `tipo` | enum exportacion_tipo |  | N | calificaciones_xlsx · calificaciones_csv · reporte_avance_pdf · informe_encuesta_pdf · reporte_avance_xlsx (P-101, #199). |
| `filtros` | JSONB |  | S | Filtros aplicados (null = todo). |
| `estado` | enum trabajo_estado |  | N | pendiente · procesando · lista · fallida. |
| `archivo_key` | TEXT |  | S |  |
| `filas` | INTEGER |  | S |  |
| `expira_en` | TIMESTAMPTZ |  | N | +24 h. |

### 4.7 Encuestas de satisfacción

Encuesta configurable por empresa: preguntas con categoría de evaluación obligatoria, disparadores automáticos y envío por correo/WhatsApp con enlace personal.

#### `categoria_evaluacion` — Categoría de evaluación

Agrupa preguntas para promediar resultados.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `nombre` | VARCHAR(50) |  | N | Único por empresa (RN-ENC-02). Semillas: Contenido, Instructor, Plataforma, Aplicación en el trabajo, Satisfacción general. |
| `orden` | SMALLINT |  | N |  |

#### `encuesta` — Encuesta

Plantilla de encuesta de satisfacción de la empresa. Toda empresa tiene una desde su creación, inactiva hasta que el admin la active. Si la encuesta ya tiene respuestas, editarla crea una nueva y deja la anterior con activa = false: una empresa puede tener varias, una sola activa (único parcial empresa_id WHERE activa) (RN-ENC-01, RN-ENC-03, P-115 #214).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `nombre` | VARCHAR(100) |  | N |  |
| `activa` | BOOLEAN |  | N |  |
| `disparadores` | enum disparador_encuesta[] |  | N | al_terminar_curso · al_aprobar_examen · al_emitir_certificado. |
| `canales` | enum canal_envio[] |  | N | correo · whatsapp. |
| `recordatorio_dias` | SMALLINT |  | S | 2, 3, 5 o nulo (sin recordatorio). |
| `vigencia_enlace_dias` | SMALLINT |  | N | Default 15. |

#### `pregunta_encuesta` — Pregunta de encuesta

Pregunta con su categoría y tipo de respuesta.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `encuesta_id` | UUID | FK | N |  |
| `categoria_id` | UUID | FK | N | Obligatoria (RN-ENC-01). |
| `texto` | VARCHAR(200) |  | N |  |
| `tipo_respuesta` | enum tipo_respuesta_encuesta |  | N | estrellas · caritas · nps. |
| `orden` | SMALLINT |  | N |  |

#### `envio_encuesta` — Envío de encuesta

Invitación personal a responder; una por trabajador y curso (RN-ENC-05).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `encuesta_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |
| `curso_id` | UUID | FK | N | UQ (encuesta_id, usuario_id, curso_id). |
| `token_hash` | CHAR(64) | UQ | N | SHA-256 del token aleatorio de 256 bits en base64url (RN-ENC-06); el token solo viaja en el enlace (P-114, #213). |
| `disparador` | enum disparador_encuesta |  | N |  |
| `estado` | enum envio_encuesta_estado |  | N | programado · enviado · abierto · respondido · vencido. |
| `enviado_en` | TIMESTAMPTZ |  | S |  |
| `recordado_en` | TIMESTAMPTZ |  | S | Máx. 1 recordatorio. |
| `expira_en` | TIMESTAMPTZ |  | N |  |

#### `respuesta_encuesta` — Respuesta de encuesta

Respuesta enviada (privada: solo admin de la empresa y NOVIT).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `envio_id` | UUID | FK | N | UQ: una respuesta por envío. |
| `comentario` | VARCHAR(1000) |  | S |  |
| `respondido_en` | TIMESTAMPTZ |  | N |  |
| `canal_respuesta` | enum canal_respuesta |  | N | enlace · plataforma. |

#### `respuesta_item` — Valor por pregunta

Valor numérico de cada pregunta.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `respuesta_id` | UUID | FK | N |  |
| `pregunta_id` | UUID | FK | N |  |
| `valor` | SMALLINT |  | N | estrellas 1–5 · caritas 1–3 · nps 0–10 (RN-ENC-08). |

### 4.8 Comunidades

Espacios de conversación por tema o sede: preguntas, anuncios, encuestas rápidas, eventos y prácticas, con moderación.

#### `comunidad` — Comunidad

Grupo temático, por sede o por curso. La crea, edita y archiva el admin_empresa (RN-COM-09, decisión #44), y la puede reactivar (decisión #112). Lectura del supervisor (P-158, #322): además de las comunidades donde es miembro, lee las de tipo sede de las sedes de sus roles (usuario_rol.sede_id), aunque no sea miembro, y las modera; la política de lectura (RLS) de comunidad y de su contenido lo incluye (T-33, #262). La membresía sigue con usuario.sede_id.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `nombre` | VARCHAR(80) |  | N |  |
| `descripcion` | VARCHAR(300) |  | S |  |
| `tipo` | enum comunidad_tipo |  | N | tema · sede · curso. |
| `sede_id` | UUID | FK | S | Obligatorio en el tipo sede; si falta, 422 (RN-COM-09, P-132, #253). |
| `curso_id` | UUID | FK | S | Obligatorio en el tipo curso: un curso publicado, general o propio; si falta, 422 (RN-COM-09, P-132, #253). |
| `abierta` | BOOLEAN |  | N | true = incluye a todos los usuarios activos de la empresa. Las de tipo sede y curso agregan y quitan solas a sus integrantes; las cerradas de tipo tema tienen miembros asignados por el admin (RN-COM-09, decisión #44). Solo vale para el tipo tema; en sede y curso se ignora. Miembros: solo usuarios activo o bloqueado; en sede, todos los activos con esa sede_id, de cualquier rol; en curso, quienes tienen una matrícula de ese curso que no está cerrado. El admin_empresa no es miembro, pero administra y publica en todas las de su empresa (RN-COM-09, P-132, #253). |
| `estado` | enum comunidad_estado |  | N | activa · archivada. Default activa. DELETE /comunidades/{id} la archiva y PATCH con estado = activa la reactiva; solo el admin_empresa (RN-COM-09, decisión #112). |
| `archivada_en` | TIMESTAMPTZ |  | S | Momento en que se archivó (RN-COM-09, decisión #112). |

#### `miembro_comunidad` — Miembro

Usuario en la comunidad.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `comunidad_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |
| `rol` | enum miembro_rol |  | N | miembro · moderador. Los moderadores los nombra el admin_empresa (decisión #44) y revisan los reportes de contenido de su comunidad (RN-COM-07, decisión #113). |

#### `publicacion` — Publicación

Entrada del feed. · borrado lógico

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `comunidad_id` | UUID | FK | N |  |
| `autor_id` | UUID | FK | N |  |
| `tipo` | enum publicacion_tipo |  | N | pregunta · anuncio · encuesta · evento · practica. |
| `texto` | VARCHAR(2000) |  | N |  |
| `imagen_key` | TEXT |  | S | Clave que devuelve POST /comunidades/{id}/imagenes: JPG o PNG de hasta 5 MB, en el almacenamiento privado, con URL firmada de 15 minutos (RN-COM-01, P-132, #253). |
| `curso_id` | UUID | FK | S | Curso relacionado. |
| `opciones_encuesta` | JSONB |  | S | 2–4 opciones (solo tipo encuesta) (RN-COM-04). |
| `cierra_en` | TIMESTAMPTZ |  | S | Solo tipo encuesta: cierre de la votación, de 1 a 30 días desde la publicación; 7 por defecto (RN-COM-04, decisión #44). |
| `evento_fecha` | TIMESTAMPTZ |  | S | Futura al publicar; después de esa fecha «Asistiré» no se marca ni se retira (RN-COM-05, P-132, #253). |
| `evento_lugar` | VARCHAR(120) |  | S |  |
| `evento_cupos` | INTEGER |  | S | Nulo = sin límite (RN-COM-05, P-132, #253). |
| `requiere_confirmacion` | BOOLEAN |  | N | Anuncio con «Leído» (RN-COM-06). |
| `resuelta` | BOOLEAN |  | N | Pregunta resuelta. |
| `mejor_respuesta_id` | UUID | FK | S | → comentario. |
| `estado` | enum publicacion_estado |  | N | publicada · oculta · eliminada. oculta: 3 reportes abiertos o un reporte «Revisado»; eliminada: DELETE /publicaciones/{id} (RN-COM-07, RN-COM-09, P-132, #253). |

#### `comentario` — Comentario

Respuesta a una publicación (un nivel de anidación). · borrado lógico

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `publicacion_id` | UUID | FK | N |  |
| `autor_id` | UUID | FK | N |  |
| `padre_id` | UUID | FK | S | Respuesta a otro comentario. |
| `texto` | VARCHAR(1000) |  | N |  |
| `estado` | enum publicacion_estado |  | N | publicada · oculta · eliminada. Mismo enum de la publicación: RN-COM-07 se aplica igual a publicaciones y comentarios; el autor ve «Oculto por moderación» (P-132, #253). |

#### `reaccion` — Reacción «útil»

Me gusta / útil; UQ (usuario_id, publicacion_id).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `publicacion_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |

#### `voto_encuesta` — Voto

Voto en encuesta rápida; UQ (publicacion_id, usuario_id).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `publicacion_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |
| `opcion` | SMALLINT |  | N | Índice de la opción. |

#### `asistencia_evento` — Asistencia a evento

Confirmación «Asistiré».

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `publicacion_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |

#### `lectura_anuncio` — Lectura de anuncio

Confirmación de lectura de anuncios obligatorios.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `publicacion_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |
| `leido_en` | TIMESTAMPTZ |  | N |  |

#### `reporte_contenido` — Reporte de contenido

Denuncia de una publicación o comentario. Un reporte por persona y contenido: únicos parciales (usuario_id, publicacion_id) y (usuario_id, comentario_id); repetirlo responde 409. Quién resolvió y cuándo queda en registro_auditoria, sin columnas nuevas (P-132, #253).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `publicacion_id` | UUID | FK | S |  |
| `comentario_id` | UUID | FK | S |  |
| `usuario_id` | UUID | FK | N |  |
| `motivo` | enum motivo_reporte |  | N | ofensivo · informacion_falsa · spam · otro. |
| `estado` | enum reporte_estado |  | N | abierto · revisado · descartado. revisado confirma el reporte y el contenido queda oculto; descartado lo vuelve a mostrar (RN-COM-07, P-132, #253). |

### 4.9 Logros

Insignias y puntos que motivan el avance.

#### `insignia` — Insignia

Logro desbloqueable. Semilla de 9 insignias con su regla en JSON; el ícono se elige en la web por clave (RN-LOG-06, P-133, #254).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `clave` | VARCHAR(40) | UQ | N |  |
| `nombre` | VARCHAR(60) |  | N |  |
| `descripcion` | VARCHAR(200) |  | N |  |
| `regla` | JSONB |  | N | Condición, p. ej. {"cursos_aprobados":5}. |

#### `insignia_usuario` — Insignia obtenida

UQ (usuario_id, insignia_id).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `insignia_id` | UUID | FK | N |  |
| `obtenida_en` | TIMESTAMPTZ |  | N |  |

#### `registro_puntos` — Movimiento de puntos

Libro mayor de puntos (solo inserción). Únicos parciales: (usuario_id, motivo, referencia_id) cuando referencia_id no es nulo, y (usuario_id, semana) cuando motivo = racha; así un reintento no duplica puntos (P-133, #254).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `puntos` | SMALLINT |  | N | Positivo. +50 lección, +200 curso aprobado, +15 comunidad y +100 racha (RN-LOG-01 a RN-LOG-04, P-133, #254). |
| `motivo` | enum motivo_puntos |  | N | leccion · curso_aprobado · racha · comunidad. |
| `referencia_id` | UUID |  | S | progreso_leccion.id (leccion), matricula.id (curso_aprobado), publicación o comentario (comunidad); nulo en racha (P-133, #254). |
| `semana` | DATE |  | S | Lunes de la semana, solo para racha (RN-LOG-04, P-133, #254). |

### 4.10 Notificaciones y automatizaciones

Mensajes por correo, WhatsApp y dentro de la app; reglas automáticas de recordatorio.

#### `plantilla_mensaje` — Plantilla de mensaje

Texto de cada mensaje por canal. Las de WhatsApp deben estar aprobadas por Meta.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `clave` | VARCHAR(50) | UQ | N | p. ej. recordatorio_curso, codigo_acceso, encuesta_satisfaccion. UQ (clave, canal): una plantilla por clave y canal; las variantes de WhatsApp no llevan sufijo en la clave (P-113, #212). |
| `canal` | enum canal_envio |  | N |  |
| `asunto` | VARCHAR(150) |  | S | Solo correo. |
| `cuerpo` | TEXT |  | N | Variables {{nombre}}, {{curso}}… |
| `meta_template` | VARCHAR(80) |  | S | Nombre aprobado en Meta. Lo registra NOVIT al desplegar o desde la base; la consola solo lo muestra y, mientras no esté aprobado, el aviso sale por correo (P-105; P-130, #239). |
| `activa` | BOOLEAN |  | N |  |

#### `plantilla_ajuste` — Ajuste de plantilla de correo

Lo que NOVIT, una aseguradora o una empresa cambian de un correo del catálogo (RN-NOT-08 y RN-NOT-09, T-135 #562). Sin fila vale el catálogo.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `plantilla_id` | UUID | FK | N | → plantilla_mensaje (canal correo). UQ (plantilla_id, empresa_id, aseguradora_id) NULLS NOT DISTINCT. |
| `empresa_id` | UUID | FK | S | Fila de una empresa. |
| `aseguradora_id` | UUID | FK | S | Fila de una aseguradora. CHECK: nunca con empresa_id; ambas nulas = fila de la plataforma (NOVIT). |
| `asunto` | VARCHAR(150) |  | S | Solo en la fila de la plataforma (CHECK). Nulo = el del catálogo. |
| `mensaje` | TEXT |  | S | Solo en la fila de la plataforma (CHECK). De 1 a 2,000 caracteres. |
| `boton` | VARCHAR(40) |  | S | Solo en la fila de la plataforma (CHECK). |
| `activa` | BOOLEAN |  | S | Nulo = sin cambio. En los correos de automatización de una empresa manda automatizacion.activa. |
| `config` | JSONB |  | S | Momento de envío (RN-NOT-09): { tipo, valor } o { tipo, frecuencia, dia, hora }. |
| `actualizado_por` | UUID | FK | N | → usuario que hizo el último cambio. |

#### `notificacion` — Notificación en la app

Campana del usuario.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N |  |
| `tipo` | VARCHAR(40) |  | N |  |
| `titulo` | VARCHAR(120) |  | N |  |
| `enlace` | VARCHAR(200) |  | S | Ruta interna. |
| `leida_en` | TIMESTAMPTZ |  | S |  |

#### `envio_mensaje` — Envío de mensaje

Cada correo o WhatsApp enviado, con su estado de entrega.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | S |  |
| `usuario_id` | UUID | FK | S |  |
| `plantilla_id` | UUID | FK | N |  |
| `canal` | enum canal_envio |  | N |  |
| `destino` | VARCHAR(120) |  | N | Correo o celular. |
| `estado` | enum envio_estado | IX | N | en_cola · enviado · entregado · leido · rebotado · fallido · cancelado (integración desactivada, RN-INT-04, P-104 #202; empresa suspendida, RN-ORG-03, P-126 #227). |
| `proveedor_id` | VARCHAR(120) |  | S | Id del proveedor de correo o de Meta. |
| `error` | TEXT |  | S |  |
| `intentos` | SMALLINT |  | N | Máx. 3 reintentos (RN-NOT-03). |
| `automatizacion_id` | UUID | FK | S | → automatizacion que generó el envío. UQ parcial (automatizacion_id, referencia_id) WHERE automatizacion_id IS NOT NULL: una automatización envía como máximo un mensaje por matrícula o certificado (P-112, #211). Lo crea la migración de la etapa 3 (T-25, #223). |
| `referencia_id` | UUID |  | S | Matrícula o certificado que disparó la automatización (P-112, #211). |

#### `automatizacion` — Automatización

Regla «cuando pasa X, enviar Y».

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `nombre` | VARCHAR(100) |  | N |  |
| `evento` | enum evento_automatizacion |  | N | matricula_creada · curso_por_vencer · certificado_por_vencer · inactividad · curso_desaprobado. |
| `dias` | SMALLINT |  | S | Desfase en días, de 0 a 90: 0 = en el momento en matricula_creada y curso_desaprobado; obligatorio de 1 a 90 en curso_por_vencer, certificado_por_vencer e inactividad (P-112, #211). |
| `plantilla_id` | UUID | FK | N | → variante de correo del mensaje elegido del catálogo del evento; el canal se decide en cada envío entre las variantes de esa clave (RN-NOT-01, P-113 #212). |
| `activa` | BOOLEAN |  | N | No hay DELETE: se desactiva con activa = false (P-112, #211). |
| `vigente_desde` | TIMESTAMPTZ |  | S | Solo en las automatizaciones de base (RN-NOT-09): no se envía por lo ocurrido antes de este momento. Nulo en las que crea el admin: cuentan desde su creación (T-135 #562). |
| `de_base` | BOOLEAN |  | N | Solo en las automatizaciones de base (RN-NOT-09): true mientras la empresa no la cambie; su estado y sus días son los vigentes de NOVIT o del catálogo. Por defecto false (T-135 #562). |

### 4.11 Reportes

Reportes de avance para la empresa, programables por correo/WhatsApp.

#### `reporte_programado` — Reporte programado

Envío periódico del reporte de avance.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `tipo` | enum reporte_tipo |  | N | avance · encuesta · calificaciones. En la etapa 2 solo avance (P-102, #200). |
| `frecuencia` | enum frecuencia |  | N | semanal · mensual. |
| `formato` | enum formato_reporte |  | N | pdf · excel · pdf_excel. |
| `destinatarios` | VARCHAR(120)[] |  | N | 1 a 10 correos o 1 a 10 celulares de usuarios activos que aceptaron WhatsApp, según el canal (RN-REP-02, P-102 #200). |
| `canal` | enum canal_envio |  | N |  |
| `proxima_ejecucion` | TIMESTAMPTZ |  | N |  |

#### `ejecucion_reporte` — Ejecución

Cada generación de un reporte programado.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `reporte_id` | UUID | FK | N |  |
| `estado` | enum trabajo_estado |  | N |  |
| `archivo_key` | TEXT |  | S |  |
| `error` | TEXT |  | S |  |

### 4.12 Leads FeSeguros

Solicitudes que llegan desde el portal público de FeSeguros (empresas interesadas en SCTR + capacitación).

#### `lead` — Lead

Contacto comercial recibido por el formulario.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `aseguradora_id` | UUID | FK | N |  |
| `empresa_nombre` | VARCHAR(150) |  | N |  |
| `ruc` | CHAR(11) |  | S | Opcional; validado si viene (RN-LEA-02). |
| `contacto_nombre` | VARCHAR(100) |  | N |  |
| `cargo` | VARCHAR(80) |  | S |  |
| `email` | VARCHAR(120) |  | N |  |
| `celular` | VARCHAR(15) |  | N |  |
| `rango_trabajadores` | enum rango_trabajadores |  | N | 1_10 · 11_50 · 51_200 · 201_500 · mas_500. |
| `mensaje` | VARCHAR(1000) |  | S |  |
| `acepta_privacidad` | BOOLEAN |  | N | Obligatorio true (Ley 29733) (RN-LEA-01). |
| `estado` | enum lead_estado | IX | N | nuevo · en_seguimiento · convertido · descartado. |
| `asesor_id` | UUID | FK | S | → usuario. |
| `empresa_id` | UUID | FK | S | Empresa creada al convertir. |
| `empresa_existente_id` | UUID | FK | S | → empresa. Se llena al recibir el lead si el RUC ya es de una empresa de la plataforma; la bandeja muestra «Ya es cliente» con enlace a la empresa (RN-LEA-02, P-137, #258). |
| `motivo_descarte` | VARCHAR(300) |  | S | Obligatorio al descartar; también queda como nota (RN-LEA-03, P-137, #258). |
| `utm` | JSONB |  | S |  |

#### `lead_nota` — Seguimiento

Nota o cambio de estado del lead. Cada cambio de estado y de asesor crea una nota automática; las notas del asesor tienen de 1 a 1,000 caracteres y no se editan ni se borran (P-137, #258).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `lead_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N |  |
| `texto` | VARCHAR(1000) |  | N |  |

### 4.13 Activación de trabajadores

Autoservicio por DNI: la planilla SCTR que envía Emifast es la lista de matrícula. El trabajador se activa solo desde el QR o enlace de su empresa; los que no están en planilla piden acceso; el supervisor registra charlas; la empresa gana el sello de cumplimiento.

#### `poliza_sctr` — Póliza SCTR

Póliza emitida en Emifast. Define la planilla vigente y el enlace de activación.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N | → empresa. |
| `numero` | VARCHAR(30) | UQ | N | Número de póliza en Emifast. |
| `emifast_id` | VARCHAR(40) | UQ | S |  |
| `emitida_en` | DATE |  | S | Fecha de emisión que envía Emifast. Si no llega, se usa vigencia_desde (RN-ACT-15, decisión #41). |
| `vigencia_desde` | DATE |  | N |  |
| `vigencia_hasta` | DATE |  | N |  |
| `estado` | enum poliza_estado | IX | N | vigente · vencida · anulada. |
| `trabajadores_planilla` | INTEGER |  | N | Denominador del % de activación (RN-ACT-13): número de planilla_trabajador con baja_en nulo (decisión #34). |

#### `planilla_trabajador` — Trabajador en planilla

Relación póliza–trabajador recibida de Emifast. Permite conciliar inclusiones y calcular la activación.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `poliza_id` | UUID | FK | N | → poliza_sctr. |
| `usuario_id` | UUID | FK | N | → usuario. UQ (poliza_id, usuario_id). |
| `alta_en` | DATE |  | N |  |
| `baja_en` | DATE |  | S | Nulo = sigue en planilla. |
| `lote_id` | UUID | FK | S | → lote_emifast que lo trajo. |

#### `enlace_activacion` — Enlace y QR de activación

Uno permanente por empresa, que apunta a la póliza vigente. Va en la constancia SCTR, el afiche y el mensaje para compartir (RN-ACT-02, decisión #35).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK, UQ | N | Un enlace por empresa (decisión #35). |
| `poliza_id` | UUID | FK | N | → poliza_sctr vigente. Con dos pólizas vigentes, la de vigencia_desde más reciente. Se actualiza al renovar (decisión #35). |
| `codigo` | VARCHAR(20) | UQ | N | Código corto A-Z0-9-, p. ej. ANDINA (RN-ACT-02). |
| `url` | TEXT |  | N | https://escuela.fesegurosperu.com/a/{codigo}. |
| `qr_png_key` | TEXT |  | N | QR en el almacenamiento de archivos (PNG 600 px y SVG). |
| `activo` | BOOLEAN |  | N | false mientras la empresa no tiene póliza vigente (hueco entre pólizas) (RN-ACT-02, decisión #35). |
| `escaneos` | INTEGER |  | N | Contador de aperturas. |

#### `activacion` — Proceso de activación

Estado de la autoactivación de un trabajador. Guarda intentos, código y origen.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `usuario_id` | UUID | FK | N | → usuario. UQ. |
| `enlace_id` | UUID | FK | N | → enlace_activacion. |
| `canal_origen` | enum canal_activacion |  | N | qr_constancia · enlace_empresa · afiche · directo · solicitud. Sin o= o con otro valor, directo (P-123, #222). |
| `paso` | enum activacion_paso | IX | N | dni · identidad · correo · codigo · pin · completada · bloqueada. La de un aprobado por solicitud se crea al aprobar, con canal_origen = solicitud y paso = pin (RN-ACT-10, decisión #111). |
| `intentos_identidad` | SMALLINT |  | N | Máx. 3 (RN-ACT-04). |
| `bloqueado_hasta` | TIMESTAMPTZ |  | S | +30 min al fallar 3 veces. |
| `correo` | VARCHAR(120) | IX | S | Correo en verificación (minúsculas). Máx. 2 cuentas por correo (RN-ACT-05). |
| `otp_hash` | TEXT |  | S | Código de 6 dígitos, nunca en claro. En la fila ya completada guarda también el código de «Olvidé mi PIN», con los demás campos otp_* y las reglas de RN-ACT-06 (P-144, #278). |
| `otp_expira_en` | TIMESTAMPTZ |  | S | +10 min (RN-ACT-06). |
| `otp_intentos` | SMALLINT |  | N | Máx. 3 por código. |
| `otp_reenvios` | SMALLINT |  | N | Máx. 3 por hora. El primer código no es un reenvío (P-144, #278). |
| `completada_en` | TIMESTAMPTZ |  | S |  |
| `ip` | INET |  | S |  |
| `user_agent` | VARCHAR(300) |  | S |  |

#### `solicitud_acceso` — Solicitud de acceso

Pedido de quien escaneó el QR pero no está en la planilla SCTR. La aprueba el admin de la empresa.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `enlace_id` | UUID | FK | N |  |
| `tipo_documento` | enum tipo_documento |  | N | dni · ce · pasaporte. DNI por defecto (decisión #39). |
| `nro_documento` | VARCHAR(12) | IX | N | Una sola pendiente por empresa y documento (RN-ACT-09). Validación de RN-USR-01 (decisión #39). |
| `nombres` | VARCHAR(80) |  | N |  |
| `apellido_paterno` | VARCHAR(40) |  | N |  |
| `apellido_materno` | VARCHAR(40) |  | S |  |
| `cargo` | VARCHAR(60) |  | N |  |
| `sede_id` | UUID | FK | N | → sede. La elige el trabajador en el formulario; permite que un supervisor habilitado vea las solicitudes de su sede (decisión #58). |
| `correo` | VARCHAR(120) |  | N | Verificado con código antes de enviar. |
| `estado` | enum solicitud_estado | IX | N | pendiente · aprobada · rechazada · vencida. |
| `resuelto_por` | UUID | FK | S | → usuario (admin_empresa o supervisor habilitado, RN-ACT-10). |
| `resuelto_en` | TIMESTAMPTZ |  | S |  |
| `motivo_rechazo` | VARCHAR(200) |  | S |  |
| `usuario_id` | UUID | FK | S | Usuario creado al aprobar. |
| `inclusion_sctr` | enum inclusion_estado | IX | N | no_aplica · pendiente · enviada_emifast · incluido · descartado (RN-ACT-11). Transiciones en 08; el envío y el descarte, con su motivo, quedan en la auditoría (P-120, #219). El motivo del descarte tiene de 3 a 200 caracteres y la auditoría (inclusion.descartar) guarda el estado anterior (P-149, #295). |

#### `verificacion_correo` — Verificación de correo de la solicitud

Código que verifica el correo de quien pide acceso fuera de planilla, antes de crear la solicitud (RN-ACT-09, P-124 #224). Se borra a los 7 días. Con RLS por empresa y acceso solo por el camino público.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N | → empresa del enlace. |
| `tipo_documento` | enum tipo_documento |  | N | dni · ce · pasaporte. |
| `nro_documento` | VARCHAR(12) | IX | N | 3 envíos por hora por documento (RN-ACT-06). |
| `correo` | VARCHAR(120) |  | N | Minúsculas. Límite de 2 cuentas revisado al pedir el código (RN-ACT-05). |
| `otp_hash` | TEXT |  | N | Código de 6 dígitos, nunca en claro. Solo vale el último. |
| `otp_expira_en` | TIMESTAMPTZ |  | N | +10 min (RN-ACT-06). |
| `otp_intentos` | SMALLINT |  | N | Máx. 3 por código. |
| `verificado_en` | TIMESTAMPTZ |  | S | Al validar el código; la solicitud se crea en la misma llamada. |

#### `charla` — Sesión de charla

Capacitación grupal registrada por un supervisor para trabajadores sin celular o sin señal (modo charla).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `sede_id` | UUID | FK | S |  |
| `curso_id` | UUID | FK | N | Curso proyectado. |
| `responsable_id` | UUID | FK | N | → usuario supervisor o admin_empresa. |
| `fecha` | TIMESTAMPTZ |  | N |  |
| `duracion_min` | SMALLINT |  | N | 5 a 240. Las horas de la charla salen de aquí (P-119, #218). |
| `tipo` | enum charla_tipo |  | N | induccion · capacitacion · entrenamiento · simulacro, como en la RM 050-2013-TR (decisión #40, P-119 #218). |
| `tema` | VARCHAR(200) |  | N | Decisión #40, P-119 (#218). |
| `capacitador` | VARCHAR(120) |  | N | Nombre de quien dicta la charla (decisión #40, P-119 #218). |
| `lista_firmada_key` | TEXT |  | S | Lista de asistencia firmada escaneada (PDF, JPG o PNG, hasta 10 MB) en el almacenamiento privado. No es obligatoria para cerrar; sin ella el reporte de cumplimiento marca «Sin lista firmada» (P-119, #218). |
| `estado` | enum charla_estado | IX | N | abierta · cerrada · anulada. |
| `cerrada_en` | TIMESTAMPTZ |  | S |  |

#### `charla_asistente` — Asistente de charla

Trabajador de la planilla registrado por DNI en una charla.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `charla_id` | UUID | FK | N |  |
| `usuario_id` | UUID | FK | N | UQ (charla_id, usuario_id). |
| `registrado_por` | UUID | FK | N |  |
| `registrado_en` | TIMESTAMPTZ |  | N |  |

#### `sello_cumplimiento` — Sello de cumplimiento

Reconocimiento «Capacitación SST al día» por empresa y póliza (RN-ACT-14).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `poliza_id` | UUID | FK | N | Póliza vigente. En una renovación continua el sello pasa a la póliza nueva (RN-ACT-02, decisión #35). |
| `estado` | enum sello_estado | IX | N | en_progreso · otorgado · perdido. |
| `pct_activacion` | NUMERIC(5,2) |  | N | Último cálculo. |
| `otorgado_en` | TIMESTAMPTZ |  | S |  |
| `perdido_en` | TIMESTAMPTZ |  | S |  |
| `dias_bajo_umbral` | SMALLINT |  | N | Días seguidos < 80 %. |
| `ultimo_calculo` | TIMESTAMPTZ |  | N | Job diario 02:00. |

### 4.14 Integraciones

Servicios externos configurados por el superadmin: correo, WhatsApp, Emifast (SCTR) y token de seguridad (2FA). También SSO Microsoft/Google.

#### `integracion` — Integración

Configuración de cada servicio externo (una fila por tipo y alcance): único (tipo, aseguradora_id) con NULLS NOT DISTINCT, de modo que correo, WhatsApp y token de seguridad tienen una sola fila de plataforma (aseguradora_id nulo) y Emifast una por aseguradora (decisión #133). La migración que reemplaza el único en tipo va en una tarea aparte, antes de HU-E01 (#152).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `tipo` | enum integracion_tipo | UQ | N | correo · whatsapp · emifast · token_2fa. UQ (tipo, aseguradora_id) NULLS NOT DISTINCT (decisión #133). |
| `aseguradora_id` | UUID | FK | S | Emifast se configura por aseguradora. Nulo = fila de plataforma (correo, WhatsApp y token de seguridad); entra en el único con tipo (decisión #133). |
| `activa` | BOOLEAN |  | N | Estado inicial al desplegar: correo y token de seguridad nacen activos y conectados; WhatsApp y Emifast, desactivados (RN-INT-01, P-130 #239). |
| `config` | JSONB |  | N | Parámetros no secretos (remitente, número, URL, vigencia del código…). token_2fa: vigencia (3 a 10 min) y dígitos (6 a 8), que lee el 2FA del login (RN-INT-07, P-106 #204). Emifast: webhook_url de retorno (RN-INT-13, P-121 #220). |
| `secretos_cifrados` | BYTEA |  | N | Claves y tokens cifrados (RN-INT-02). |
| `estado` | enum integracion_estado |  | N | conectada · requiere_revision · desactivada. |
| `ultima_prueba_en` | TIMESTAMPTZ |  | S |  |
| `ultima_prueba_ok` | BOOLEAN |  | S |  |

#### `integracion_flujo` — Flujo de integración

Qué se envía o recibe por la integración (interruptores).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `integracion_id` | UUID | FK | N |  |
| `clave` | VARCHAR(60) |  | N | p. ej. emifast.trabajadores_entrada, whatsapp.encuesta_satisfaccion. |
| `activo` | BOOLEAN |  | N |  |

#### `sincronizacion_emifast` — Sincronización Emifast

Cada corrida de sincronización (programada o webhook).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `integracion_id` | UUID | FK | N |  |
| `origen` | enum sync_origen |  | N | programada · manual · webhook. |
| `estado` | enum trabajo_estado |  | N |  |
| `empresas` | INTEGER |  | N |  |
| `altas` | INTEGER |  | N |  |
| `bajas` | INTEGER |  | N |  |
| `certificados_enviados` | INTEGER |  | N |  |
| `errores` | INTEGER |  | N |  |
| `inicio` | TIMESTAMPTZ |  | N |  |
| `fin` | TIMESTAMPTZ |  | S |  |

#### `sincronizacion_error` — Error de sincronización

Registro que no se pudo procesar.

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `sincronizacion_id` | UUID | FK | N |  |
| `entidad` | VARCHAR(30) |  | N | empresa · trabajador · certificado. |
| `referencia` | VARCHAR(80) |  | N | RUC, DNI o código. |
| `mensaje` | VARCHAR(300) |  | N | p. ej. «DNI inválido en planilla». |
| `resuelto` | BOOLEAN |  | N | No se edita el registro: reprocesar vuelve a aplicar la fila desde lote_emifast.payload_key y, si pasa, queda true (RN-INT-15, P-121 #220). |

#### `lote_emifast` — Lote recibido de Emifast

Cada llamada de Emifast a la API de entrada (cliente, trabajadores o bajas).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `integracion_id` | UUID | FK | N |  |
| `empresa_id` | UUID | FK | S | Nulo si la empresa no existía y se rechazó. |
| `poliza_id` | UUID | FK | S | → poliza_sctr. Póliza del poliza_numero de la cabecera en los lotes de trabajadores, para trazabilidad (RN-INT-11, decisión #34). Nulo en los demás lotes. |
| `idempotency_key` | UUID | UQ | N | Reenvío del mismo lote devuelve el resultado original (RN-INT-17). |
| `tipo` | enum lote_tipo |  | N | empresa · trabajadores · bajas. |
| `estado` | enum lote_estado | IX | N | recibido · procesando · procesado · procesado_con_errores · rechazado. rechazado queda sin uso: un envío rechazado no guarda lote (P-145, #281). |
| `recibidos` | INTEGER |  | N | Máx. 1,000 (RN-INT-18). |
| `creados` | INTEGER |  | N |  |
| `actualizados` | INTEGER |  | N |  |
| `matriculas` | INTEGER |  | N |  |
| `errores` | JSONB |  | S | [{fila, nro_documento, codigo, mensaje}]. |
| `payload_key` | TEXT |  | N | Cuerpo original en el almacenamiento de archivos (auditoría). |

#### `conexion_sso` — Conexión SSO

Inicio de sesión con Microsoft o Google por empresa. Una aplicación de NOVIT por proveedor: su identificador y su clave van en variables de entorno, nunca en esta tabla ni en el repositorio (RN-SEG-10, decisión #132). Microsoft y Google son los únicos proveedores; SAML 2.0 y LDAP/AD están fuera de alcance (decisión #131).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | N |  |
| `proveedor` | enum sso_proveedor |  | N | microsoft · google. |
| `dominio_permitido` | VARCHAR(120) |  | N | p. ej. andina.pe. Se guarda en minúscula y se compara exacto: andina.pe no acepta planta.andina.pe. La API rechaza una conexión repetida (misma empresa, proveedor y dominio) con 409 CONFLICTO; el mismo dominio puede estar en dos empresas (decisión #132). |
| `activa` | BOOLEAN |  | N |  |

### 4.15 Auditoría

Rastro inmutable de acciones sensibles.

#### `registro_auditoria` — Registro de auditoría

Solo inserción. Se borra al cumplir 2 años con la depuración diaria de las 03:00 de Lima (RN-SEG-12, decisión #102).

| Campo | Tipo | Llave | Nulo | Notas |
| --- | --- | --- | --- | --- |
| `empresa_id` | UUID | FK | S |  |
| `usuario_id` | UUID | FK | S |  |
| `accion` | VARCHAR(60) | IX | N | p. ej. banco.importar, integracion.rotar_secreto, calificacion.exportar, activacion.reenviar_kit, inclusion.descartar (P-149, #295). |
| `entidad` | VARCHAR(40) |  | N |  |
| `entidad_id` | UUID |  | S |  |
| `antes` | JSONB |  | S |  |
| `despues` | JSONB |  | S |  |
| `ip` | INET |  | S |  |

## 5. Relaciones principales

| Origen | Cardinalidad | Destino | Significado |
| --- | --- | --- | --- |
| aseguradora | 1—N | empresa | FeSeguros agrupa a sus empresas aseguradas. |
| empresa | 1—N | sede · area · puesto · usuario | Toda la data de negocio cuelga de la empresa. |
| usuario | N—M | rol | Vía usuario_rol, con alcance por sede. |
| curso | 1—N | modulo → leccion | Jerarquía de contenido. |
| curso | 1—N | aseguradora | Curso base de cada aseguradora (aseguradora.curso_base_id, decisión #16). |
| leccion | 1—N | leccion_material | Materiales de apoyo de la lección (decisión #17). |
| curso | 1—1 | banco_preguntas | Un banco por curso; el de un curso general es de NOVIT (decisión #21). |
| banco_preguntas | 1—N | pregunta → alternativa | Preguntas reutilizables. |
| curso | 1—1 | evaluacion | Evaluación final que sortea del banco. |
| usuario | N—M | curso | Vía matricula. |
| matricula | 1—N | progreso_leccion · intento | Avance y rendiciones. |
| matricula | 1—0..1 | certificado | Al aprobar. |
| encuesta | 1—N | pregunta_encuesta | Cada pregunta con categoria_evaluacion. |
| envio_encuesta | 1—0..1 | respuesta_encuesta | Un envío, una respuesta. |
| comunidad | 1—N | publicacion → comentario | Feed y conversación. |
| aseguradora | 1—N | lead | Leads del portal público. |
| integracion | 1—N | sincronizacion_emifast | Historial de corridas. |
| empresa | 1—N | poliza_sctr → planilla_trabajador | La planilla de cada póliza es la lista de matrícula. |
| empresa | 1—1 | enlace_activacion | Un enlace y QR permanentes por empresa, que apuntan a la póliza vigente (decisión #35). |
| usuario | 1—0..1 | activacion | Autoactivación por DNI. |
| empresa | 1—N | solicitud_acceso | Pedidos de personas fuera de planilla. |
| charla | 1—N | charla_asistente | Asistencia registrada por DNI. |
| empresa | 1—N | sello_cumplimiento | Uno por póliza. |
| usuario | 1—N | usuario | Titular y sus familiares (usuario.titular_id, T-172 #625). |
| aseguradora | 1—N | curso | Cursos generales reservados a una marca (curso.aseguradora_id, T-172 #625). |
| empresa | 1—N | empresa | Plan de salud y las empresas cliente que lo contrataron (empresa.plan_id, T-172 #625). |
