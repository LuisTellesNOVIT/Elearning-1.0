/**
 * Consumidores de Vercel Queues (#141, T-36 #266).
 *
 * Cada tema tiene un nombre lógico (el que usa el código: `banco-importacion`) y un perfil de
 * reintento (PERFILES_COLAS). En Vercel se publica con su nombre físico, `<perfil>-<tema>`
 * (`r60-banco-importacion`, temaFisico), y lo consume el servicio `cola-<perfil>` de vercel.json:
 * su única función (`salida-colas/<perfil>/index.js`, armada por scripts/empaquetar-vercel.mjs)
 * tiene un solo disparador `queue/v2beta` con el tema comodín `<perfil>-*` y el `retryAfterSeconds`
 * y el `maxDeliveries` del perfil. La función recibe el nombre físico en `metadata.topicName`, lo
 * traduce al lógico (temaLogico) y entrega el mensaje a su procesador (consumidor-colas.ts). Las
 * colas en memoria (local y CI) usan el nombre lógico.
 *
 * Límites de Vercel que fijan esta forma (T-36 #266):
 * - El plan Hobby admite 12 funciones por despliegue (LIMITE_FUNCIONES_VERCEL). Con un servicio por
 *   tema se llegó a 13 en #241 y producción dejó de publicarse
 *   (`exceeded_serverless_functions_per_deployment`).
 * - Una función admite un solo disparador `queue/v2beta`: la vista previa de #270 falló con
 *   «experimentalTriggers can only have one item for queue/v2beta». El campo `topic` admite
 *   comodines (`order-*`, documentación de Vercel Queues), y así un disparador cubre varios temas.
 *
 * Cola nueva (etapa 3 en adelante): elige uno de los tres perfiles y agrega una entrada a
 * CONSUMIDORES_VERCEL. No suma funciones ni toca vercel.json, salvo que haga falta un perfil nuevo,
 * que sí es una función más. test/despliegue-vercel.test.ts exige que vercel.json coincida con los
 * perfiles, test/colas-temas.test.ts que todo tema con procesador en la API esté aquí, y
 * scripts/verificar-funciones-vercel.mjs (CI) los límites de Vercel.
 */

/** Perfiles de reintento: cada uno es un servicio y una función de Vercel. */
export const PERFILES_COLAS = {
  /** Trabajos cortos que conviene reintentar pronto. */
  r60: { reintentarTrasSegundos: 60, entregasMaximas: 5 },
  /** Trabajos medianos con estado propio que marcan «fallida» en su última entrega. */
  r120: { reintentarTrasSegundos: 120, entregasMaximas: 3 },
  /** Tareas largas o diarias, idempotentes, que pueden esperar. */
  r300: { reintentarTrasSegundos: 300, entregasMaximas: 5 },
} as const;
export type PerfilCola = keyof typeof PERFILES_COLAS;
export const PERFILES: readonly PerfilCola[] = Object.keys(PERFILES_COLAS) as PerfilCola[];

export interface ConsumidorVercel {
  /** Nombre lógico del tema, el que usa el código y la cola en memoria. */
  tema: string;
  perfil: PerfilCola;
  /** Segundos antes de reintentar una entrega fallida (`retryAfterSeconds` del perfil). */
  reintentarTrasSegundos: number;
  /** Entregas como máximo; luego el mensaje se descarta (`maxDeliveries` del perfil). */
  entregasMaximas: number;
}

const consumidor = (tema: string, perfil: PerfilCola): ConsumidorVercel => ({
  tema,
  perfil,
  ...PERFILES_COLAS[perfil],
});

export const CONSUMIDORES_VERCEL: readonly ConsumidorVercel[] = [
  // T-24 (#193): cada correo del servicio de notificaciones (invitación, 2FA, recuperación y los
  // avisos de la etapa 2). Los reintentos de RN-NOT-03 (1, 5 y 30 min) y la espera hasta las 07:00
  // de RN-NOT-02 los encola el propio servicio con retraso; estos son solo para una caída del
  // proceso o de la base. Idempotente por envio_mensaje.id.
  consumidor('notificaciones-envio', 'r60'),
  // RN-USR-07: procesa el Excel. Si el proceso se corta, la importación queda «validando» y el
  // reintento la retoma; los usuarios ya creados salen como duplicados en el Excel de errores.
  consumidor('usuarios-importacion', 'r120'),
  // RN-SEG-12, decisión #102: depuración diaria de la auditoría, disparada por la programación.
  consumidor('auditoria-depuracion', 'r300'),
  // RN-BAN-10 (HU-A04, #68): valida las filas del Excel del banco. Idempotente: solo actúa si la
  // importación sigue «validando» y reemplaza sus filas en una transacción. En la entrega
  // ENTREGAS_IMPORTACION_BANCO (3) con error la marca «fallida» y la confirma: las entregas 4 y 5
  // del perfil solo llegan si esa entrega se cortó antes (tiempo agotado o caída).
  consumidor('banco-importacion', 'r60'),
  // RN-CUR-10 (HU-A03, #67): descomprime y valida el paquete SCORM. Idempotente.
  consumidor('cursos-scorm', 'r120'),
  // RN-CUR-07 (HU-A03, #67): transcodificación a HLS; pendiente del servicio de video (#161).
  // Idempotente: vuelve a pedir las mismas calidades del mismo archivo.
  consumidor('cursos-transcodificacion', 'r300'),
  // RN-EVA-06 (HU-T06, #66): cierra y califica los intentos vencidos, disparado por la programación.
  // Idempotente: el siguiente ciclo retoma lo que quedó.
  consumidor('evaluacion-cierre', 'r120'),
  // RN-CER-08 y RN-CER-09 (HU-A06, #72): genera el Excel o el CSV de calificaciones y, con más de
  // 5,000 filas, avisa por correo. Idempotente en su estado: no hace nada si ya está «lista» o
  // «fallida», y un reintento sobrescribe el mismo archivo. En la entrega ENTREGAS_EXPORTACION (3)
  // con error queda «fallida» y se confirma, como en banco-importacion.
  consumidor('calificaciones-exportacion', 'r60'),
  // RN-CER-01 (HU-T08, #70): arma y guarda el PDF del certificado emitido. Idempotente; si no llega a
  // generarse, GET /certificados/{id}/pdf lo genera al pedirlo (P-103 #201).
  consumidor('certificados-pdf', 'r120'),
  // RN-CER-04 y RN-CER-05 (HU-T08, #70): job diario de vencimientos, disparado por la programación.
  // Idempotente: una segunda entrega el mismo día no cambia nada ni avisa otra vez.
  consumidor('certificados-vencimientos', 'r300'),
  // RN-REP-02 y RN-REP-03 (HU-A10, #74): PDF y Excel del reporte de avance, cada corrida de un envío
  // programado y el barrido diario de las programaciones vencidas. En la última entrega fallida la
  // exportación o la corrida quedan «fallida» (ENTREGAS_REPORTES).
  consumidor('reportes-avance', 'r120'),
  // HU-A11 (#82): cada paso de un envío de encuesta (RN-ENC-05, RN-ENC-07, RN-ENC-12; espera hasta
  // las 07:00, recordatorio y vencimiento, que se vuelven a encolar por tramos) y el informe PDF
  // (RN-REP-01). Idempotente: cada paso toma la fila del envío con su estado. En la entrega
  // ENTREGAS_ENCUESTAS (3) con error el informe queda «fallida».
  consumidor('encuestas', 'r120'),
  // RN-RUT-02 y RN-RUT-03 (HU-A07, #80): matricula a quienes alcanza una asignación de ruta, a
  // quienes llegan a su puesto, área o sede, y los cursos nuevos de una ruta activa. Idempotente:
  // las matrículas usan skipDuplicates y una entrega repetida solo crea lo que falte.
  consumidor('rutas-matricula', 'r60'),
  // HU-A08 (#81, P-112 #211): evaluación diaria de las automatizaciones (07:00 de Lima) y los eventos
  // matricula_creada y curso_desaprobado. Idempotente: cada automatización avisa una sola vez por
  // matrícula o certificado (automatizacion_id + referencia_id) y la campana tiene id fijo.
  consumidor('automatizaciones', 'r300'),
  // T-135 (#562): avisos por hecho (bienvenida, ruta asignada, curso aprobado, ruta completada, sin
  // intentos e importación terminada). Idempotente: cada aviso lleva su clave y no se repite.
  consumidor('avisos-hecho', 'r60'),
  // RN-INT-11 y RN-INT-15 (HU-E01, #76): procesa la planilla de un lote de Emifast. Idempotente: solo
  // toma el lote en «recibido» o retoma uno «procesando»; cada fila se crea o actualiza por documento.
  consumidor('emifast-lotes', 'r120'),
  // RN-INT-14 (HU-E01, #76): sincronización cada 6 horas, disparada por la programación (T-39 #288).
  // Idempotente: solo reenvía lo pendiente (certificado.emifast_enviado_en nulo, errores abiertos).
  consumidor('emifast-sincronizacion', 'r300'),
  // RN-INT-13 (HU-E01, #76): retorno diario de las 23:59, disparado por la programación. Tema propio
  // (T-39 #288): el mensaje de un `schedule` no lleva carga que distinga la tarea. Idempotente: el
  // cumplimiento usa una Idempotency-Key por empresa y día, y los certificados se marcan al enviarse.
  consumidor('emifast-retorno', 'r300'),
  // RN-ACT-13, RN-ACT-14 y RN-ACT-09 (HU-A14, #78): % y sello de cada empresa, vencimiento de las
  // solicitudes de 7 días y recordatorio de las 48 h, a las 02:00 de Lima. Idempotente: el sello no
  // suma dos días el mismo día de Lima y cada recordatorio lleva clave de idempotencia.
  consumidor('activacion-diaria', 'r300'),
  // RN-ACT-15 (HU-A14, #78): seguimiento de los lunes a las 08:00 de Lima. Idempotente por empresa,
  // semana y admin. La parte «sin arranque» de RN-ACT-15 es de HU-S05 (#79).
  consumidor('activacion-seguimiento', 'r300'),
  // RN-ACT-15 (HU-S05, #79): revisión diaria de «sin arranque» (02:00 de Lima). Idempotente: cada
  // póliza avisa una sola vez a cada admin de la aseguradora (P-149 #295).
  consumidor('activacion-sin-arranque', 'r300'),
  // RN-LOG-04 (T-33 #262): racha semanal de los lunes a las 00:15 de Lima. Idempotente por (usuario,
  // semana): el único parcial de registro_puntos no deja pagar dos veces.
  consumidor('logros-racha', 'r300'),
  // P-159 (#323, T-33 #262): job diario de las 00:30 de Lima, sincronización de miembros de las
  // comunidades (RN-COM-09) y, con HU-T10, insignias diarias. Idempotente: deja la membresía igual al
  // cálculo y cada insignia se otorga una sola vez.
  consumidor('logros-diaria', 'r300'),
  // RN-INT-16 (HU-S03 #92, P-138 #259): cotización SCTR de un lead nuevo hacia CotizacionEmifast.
  // Idempotente: la implementación sin conexión no repite la actividad del mismo lead.
  consumidor('leads-cotizacion', 'r60'),
  // RN-NOT-12 (T-135 #562): avisos programados. Sin programación propia: los encola evaluacion-cierre,
  // que corre cada 15 minutos. Idempotente: cada aviso lleva su clave por destinatario y periodo.
  consumidor('avisos-programados', 'r300'),
  // RN-RPS-03 (T-160 #601): repasos del día. Sin programación propia, como avisos-programados.
  // Idempotente: uno por matrícula y día, y un aviso por repaso.
  consumidor('repasos', 'r300'),
];

/**
 * Tareas periódicas que en Vercel dispara la plataforma (`schedules` de vercel.json): a la hora
 * indicada publica un mensaje en el tema (con su nombre físico), que atiende su consumidor.
 */
export interface ProgramacionVercel {
  nombre: string;
  /** Nombre lógico del tema. */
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
  // HU-A08 (#81, P-112 #211): evaluación diaria de las automatizaciones, 07:00 de Lima (unas 30
  // ejecuciones al mes).
  {
    nombre: 'automatizaciones-diarias',
    tema: 'automatizaciones',
    cron: '0 7 * * *',
    zonaHoraria: 'America/Lima',
  },
  // RN-INT-14 (HU-E01 #76, T-39 #288): sincronización con Emifast cada 6 horas (00:00, 06:00, 12:00
  // y 18:00 de Lima; unas 120 ejecuciones al mes).
  {
    nombre: 'emifast-sincronizacion',
    tema: 'emifast-sincronizacion',
    cron: '0 */6 * * *',
    zonaHoraria: 'America/Lima',
  },
  // RN-INT-13 (HU-E01 #76, T-39 #288): retorno diario a Emifast a las 23:59 de Lima.
  {
    nombre: 'emifast-retorno',
    tema: 'emifast-retorno',
    cron: '59 23 * * *',
    zonaHoraria: 'America/Lima',
  },
  // RN-ACT-13 (HU-A14, #78): job diario de la activación, 02:00 de Lima (unas 30 ejecuciones al mes).
  {
    nombre: 'activacion-diaria',
    tema: 'activacion-diaria',
    cron: '0 2 * * *',
    zonaHoraria: 'America/Lima',
  },
  // RN-ACT-15 (HU-A14, #78): seguimiento semanal, lunes 08:00 de Lima (unas 4 ejecuciones al mes).
  {
    nombre: 'activacion-seguimiento',
    tema: 'activacion-seguimiento',
    cron: '0 8 * * 1',
    zonaHoraria: 'America/Lima',
  },
  // RN-ACT-15 (HU-S05, #79): job diario de las 02:00 de Lima (RN-ACT-13), unas 30 ejecuciones al mes.
  {
    nombre: 'activacion-sin-arranque',
    tema: 'activacion-sin-arranque',
    cron: '0 2 * * *',
    zonaHoraria: 'America/Lima',
  },
  // RN-LOG-04 (T-33 #262): racha, lunes 00:15 de Lima (unas 4 ejecuciones al mes).
  {
    nombre: 'logros-racha',
    tema: 'logros-racha',
    cron: '15 0 * * 1',
    zonaHoraria: 'America/Lima',
  },
  // P-159 (#323, T-33 #262): job diario de logros y comunidades, 00:30 de Lima (unas 30 al mes).
  {
    nombre: 'logros-diaria',
    tema: 'logros-diaria',
    cron: '30 0 * * *',
    zonaHoraria: 'America/Lima',
  },
];

/** Servicio de vercel.json cuya única función consume los temas del perfil. */
export const servicioConsumidor = (perfil: PerfilCola): string => `cola-${perfil}`;

/** Carpeta (relativa a apps/api) con la salida de la función consumidora del perfil. */
export const salidaConsumidor = (perfil: PerfilCola): string => `salida-colas/${perfil}`;

/** Tema comodín del disparador `queue/v2beta` del perfil. */
export const patronDelPerfil = (perfil: PerfilCola): string => `${perfil}-*`;

/** Temas del perfil, en el orden de CONSUMIDORES_VERCEL. */
export const temasDelPerfil = (perfil: PerfilCola): readonly ConsumidorVercel[] =>
  CONSUMIDORES_VERCEL.filter((c) => c.perfil === perfil);

/** Nombre lógico → nombre físico (`<perfil>-<tema>`) de cada tema con consumidor en Vercel. */
export const RUTAS_DE_ENTREGA: ReadonlyMap<string, string> = new Map(
  CONSUMIDORES_VERCEL.map((c) => [c.tema, `${c.perfil}-${c.tema}`]),
);

export const TEMAS_CON_RUTA_DE_ENTREGA: ReadonlySet<string> = new Set(RUTAS_DE_ENTREGA.keys());

const LOGICO_POR_FISICO: ReadonlyMap<string, ConsumidorVercel> = new Map(
  CONSUMIDORES_VERCEL.map((c) => [`${c.perfil}-${c.tema}`, c]),
);

/** Nombre físico con que se publica en Vercel. Lanza si el tema no tiene consumidor. */
export function temaFisico(tema: string): string {
  const fisico = RUTAS_DE_ENTREGA.get(tema);
  if (fisico === undefined) {
    throw new Error(`El tema «${tema}» no está en CONSUMIDORES_VERCEL.`);
  }
  return fisico;
}

/** Tema lógico y perfil de un nombre físico; undefined si no corresponde a ningún consumidor. */
export const temaLogico = (fisico: string): ConsumidorVercel | undefined =>
  LOGICO_POR_FISICO.get(fisico);

/** Funciones por despliegue que admite el plan Hobby de Vercel (T-36 #266). */
export const LIMITE_FUNCIONES_VERCEL = 12;

/** Disparadores `queue/v2beta` por función que admite Vercel (vista previa de #270). */
export const LIMITE_DISPARADORES_COLA_POR_FUNCION = 1;
