/**
 * Consumidores de Vercel Queues (#141, T-36 #266). Todos los temas que la API encola se consumen en
 * una sola función: el servicio `colas` de vercel.json, con raíz `apps/api/`, publica
 * `salida-colas/index.js` (armado por scripts/empaquetar-vercel.mjs) y declara en esa función un
 * disparador `queue/v2beta` por tema, cada uno con su `retryAfterSeconds` y su `maxDeliveries`.
 * La función recibe el tema de cada mensaje en `metadata.topicName` y lo entrega al procesador del
 * tema (consumidor-colas.ts).
 *
 * Por qué una sola función: el plan Hobby de Vercel admite como máximo 12 funciones por despliegue
 * (`exceeded_serverless_functions_per_deployment`) y un servicio por tema llegó a 13 en #241.
 * Vercel admite varios disparadores en una función: `experimentalTriggers` es un arreglo, el builder
 * (`getLambdaOptionsFromFunction` de @vercel/build-utils) le pone a cada disparador `queue/v2beta`
 * el mismo `consumer` de la función, y el builder de Python de Vercel genera una sola función con
 * un disparador por suscripción («When a module registers several subscribers, the generated
 * function consumes all of them», docs de Vercel Queues, Python SDK). La API sigue siendo una
 * función aparte: un disparador en ella la volvería privada.
 *
 * Un tema nuevo es solo una entrada más en esta lista y un disparador más en la función `colas`: no
 * suma funciones. test/despliegue-vercel.test.ts exige que vercel.json y esta lista coincidan,
 * test/colas-temas.test.ts que todo tema con procesador en la API esté aquí, y
 * scripts/verificar-funciones-vercel.mjs (CI) que vercel.json no pase de LIMITE_FUNCIONES_VERCEL.
 */
export interface ConsumidorVercel {
  tema: string;
  /** Segundos antes de reintentar una entrega fallida (`retryAfterSeconds`). */
  reintentarTrasSegundos: number;
  /** Entregas como máximo; luego el mensaje se descarta (`maxDeliveries`). */
  entregasMaximas: number;
}

export const CONSUMIDORES_VERCEL: readonly ConsumidorVercel[] = [
  // T-24 (#193): cada correo del servicio de notificaciones (invitación, 2FA, recuperación y los
  // avisos de la etapa 2). Los reintentos de RN-NOT-03 (1, 5 y 30 min) y la espera hasta las 07:00
  // de RN-NOT-02 los encola el propio servicio con retraso; estos son solo para una caída del
  // proceso o de la base. Idempotente por envio_mensaje.id.
  { tema: 'notificaciones-envio', reintentarTrasSegundos: 60, entregasMaximas: 5 },
  // RN-USR-07: procesa el Excel. Si el proceso se corta, la importación queda «validando» y el
  // reintento la retoma; los usuarios ya creados salen como duplicados en el Excel de errores.
  { tema: 'usuarios-importacion', reintentarTrasSegundos: 120, entregasMaximas: 3 },
  // RN-SEG-12, decisión #102: depuración diaria de la auditoría, disparada por la programación.
  { tema: 'auditoria-depuracion', reintentarTrasSegundos: 300, entregasMaximas: 5 },
  // RN-BAN-10 (HU-A04, #68): valida las filas del Excel del banco. En la última entrega fallida la
  // importación pasa a «fallida» (ENTREGAS_IMPORTACION_BANCO).
  { tema: 'banco-importacion', reintentarTrasSegundos: 60, entregasMaximas: 3 },
  // RN-CUR-10 (HU-A03, #67): descomprime y valida el paquete SCORM. Idempotente.
  { tema: 'cursos-scorm', reintentarTrasSegundos: 120, entregasMaximas: 3 },
  // RN-CUR-07 (HU-A03, #67): transcodificación a HLS; pendiente del servicio de video (#161).
  { tema: 'cursos-transcodificacion', reintentarTrasSegundos: 300, entregasMaximas: 3 },
  // RN-EVA-06 (HU-T06, #66): cierra y califica los intentos vencidos, disparado por la programación.
  // Idempotente: el siguiente ciclo retoma lo que quedó.
  { tema: 'evaluacion-cierre', reintentarTrasSegundos: 120, entregasMaximas: 3 },
  // RN-CER-08 y RN-CER-09 (HU-A06, #72): genera el Excel o el CSV de calificaciones y, con más de
  // 5,000 filas, avisa por correo. En la última entrega fallida queda «fallida» (ENTREGAS_EXPORTACION).
  { tema: 'calificaciones-exportacion', reintentarTrasSegundos: 60, entregasMaximas: 3 },
  // RN-CER-01 (HU-T08, #70): arma y guarda el PDF del certificado emitido. Idempotente; si no llega a
  // generarse, GET /certificados/{id}/pdf lo genera al pedirlo (P-103 #201).
  { tema: 'certificados-pdf', reintentarTrasSegundos: 120, entregasMaximas: 3 },
  // RN-CER-04 y RN-CER-05 (HU-T08, #70): job diario de vencimientos, disparado por la programación.
  // Idempotente: una segunda entrega el mismo día no cambia nada ni avisa otra vez.
  { tema: 'certificados-vencimientos', reintentarTrasSegundos: 300, entregasMaximas: 3 },
  // RN-REP-02 y RN-REP-03 (HU-A10, #74): PDF y Excel del reporte de avance, cada corrida de un envío
  // programado y el barrido diario de las programaciones vencidas. En la última entrega fallida la
  // exportación o la corrida quedan «fallida» (ENTREGAS_REPORTES).
  { tema: 'reportes-avance', reintentarTrasSegundos: 120, entregasMaximas: 3 },
];

/**
 * Tareas periódicas que en Vercel dispara la plataforma (`schedules` de vercel.json): a la hora
 * indicada publica un mensaje en el tema, que atiende su consumidor.
 */
export interface ProgramacionVercel {
  nombre: string;
  tema: string;
  /** Expresión cron de 5 campos, evaluada en `zonaHoraria`. */
  cron: string;
  zonaHoraria: string;
}

export const PROGRAMACIONES_VERCEL: readonly ProgramacionVercel[] = [
  {
    nombre: 'auditoria-depuracion',
    tema: 'auditoria-depuracion',
    cron: '0 3 * * *',
    zonaHoraria: 'America/Lima',
  },
  {
    nombre: 'evaluacion-cierre',
    tema: 'evaluacion-cierre',
    cron: '*/15 * * * *',
    zonaHoraria: 'America/Lima',
  },
  // RN-CER-04 (HU-T08, #70): una vez al día, 00:05 de Lima (unas 30 ejecuciones al mes, #94 B3).
  {
    nombre: 'certificados-vencimientos',
    tema: 'certificados-vencimientos',
    cron: '5 0 * * *',
    zonaHoraria: 'America/Lima',
  },
  // RN-REP-02 (HU-A10, #74): una vez al día, 08:00 de Lima, la hora de los envíos programados (unas
  // 30 ejecuciones al mes, #94 B3). Barre las programaciones con proxima_ejecucion vencida.
  {
    nombre: 'reportes-programados',
    tema: 'reportes-avance',
    cron: '0 8 * * *',
    zonaHoraria: 'America/Lima',
  },
];

/** Servicio de vercel.json cuya única función consume todos los temas. */
export const SERVICIO_CONSUMIDOR = 'colas';

/** Carpeta (relativa a apps/api) con la salida de la función consumidora. */
export const SALIDA_CONSUMIDOR = 'salida-colas';

/** Funciones por despliegue que admite el plan Hobby de Vercel (T-36 #266). */
export const LIMITE_FUNCIONES_VERCEL = 12;

export const TEMAS_CON_RUTA_DE_ENTREGA: ReadonlySet<string> = new Set(
  CONSUMIDORES_VERCEL.map((c) => c.tema),
);
