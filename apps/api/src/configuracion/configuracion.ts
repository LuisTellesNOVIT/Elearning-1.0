import { z } from 'zod';

/**
 * Variables de entorno de la API. Todas están documentadas en `.env.example`.
 * Se validan al arrancar: si algo falta o es inválido, la API no inicia y dice qué corregir.
 */
const textoOpcional = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

/** Por qué cada servicio local no sirve en un despliegue y qué usar en su lugar. */
const SERVICIOS_LOCALES = {
  COLAS_DRIVER: 'los trabajos en memoria se pierden al terminar el proceso. Usa «vercel».',
  ARCHIVOS_DRIVER: 'el disco del despliegue es temporal. Usa «vercel» o «s3».',
  CORREO_DRIVER: 'los correos no se enviarían a nadie. Usa «resend».',
} as const;

/** Clave de 32 bytes en base64 (AES-256-GCM). */
const claveCifrado = textoOpcional.refine(
  (v) => v === undefined || Buffer.from(v, 'base64').length === 32,
  'SECRETOS_CLAVE_CIFRADO debe ser una clave de 32 bytes en base64.',
);

const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * T-56 (#375): el proveedor OIDC simulado solo existe en la e2e y en la CI. Nunca en Vercel (el
 * ambiente de calidad es Vercel Production con APP_ENTORNO=pruebas) ni en producción.
 */
export function simuladoPermitido(c: {
  VERCEL?: string | undefined;
  APP_ENTORNO?: 'local' | 'pruebas' | 'produccion' | undefined;
  SSO_OIDC_SIMULADO_URL?: string | undefined;
}): boolean {
  if (c.SSO_OIDC_SIMULADO_URL === undefined) return false;
  if (c.VERCEL !== undefined || (c.APP_ENTORNO ?? 'local') !== 'local') return false;
  // Una URL inválida ya la informa su propio error de formato.
  if (!URL.canParse(c.SSO_OIDC_SIMULADO_URL)) return true;
  const url = new URL(c.SSO_OIDC_SIMULADO_URL);
  return url.protocol === 'http:' && HOSTS_LOCALES.has(url.hostname);
}

/** T-55 (#374). */
export const MENSAJE_CONTROLES_PRUEBA =
  'CONTROLES_PRUEBA=1 solo se permite con APP_ENTORNO=local, fuera de Vercel: el reloj y los proveedores controlables no existen en pruebas ni en producción.';

const esquema = z
  .object({
    /** Vercel define VERCEL=1 en el build y en la ejecución. */
    VERCEL: textoOpcional,
    /** Vercel lo define: «production», «preview» o «development». Solo se usa para advertir (#366). */
    VERCEL_ENV: textoOpcional,
    /** Por defecto «local», salvo en Vercel, donde es obligatorio. */
    APP_ENTORNO: z.enum(['local', 'pruebas', 'produccion']).optional(),
    PORT: z.coerce.number().int().positive().optional(),
    API_PUERTO: z.coerce.number().int().positive().default(4000),
    API_URL_PUBLICA: z.url().default('http://localhost:4000'),
    WEB_ORIGEN: z.url().default('http://localhost:3000'),

    COLAS_DRIVER: z.enum(['local', 'vercel']).default('local'),

    ARCHIVOS_DRIVER: z.enum(['local', 's3', 'vercel']).default('local'),
    ARCHIVOS_LOCAL_DIRECTORIO: z.string().default('.local/archivos'),
    ARCHIVOS_LOCAL_SECRETO: textoOpcional,
    S3_ENDPOINT: textoOpcional,
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: textoOpcional,
    S3_ACCESS_KEY_ID: textoOpcional,
    S3_SECRET_ACCESS_KEY: textoOpcional,
    S3_FORZAR_RUTA: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    BLOB_READ_WRITE_TOKEN: textoOpcional,

    CORREO_DRIVER: z.enum(['local', 'resend']).default('local'),
    CORREO_REMITENTE: textoOpcional,
    CORREO_PRUEBAS: z
      .string()
      .optional()
      .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim().toLowerCase()))
      .pipe(z.email('CORREO_PRUEBAS debe ser un correo válido.').optional()),
    /**
     * T-135 (#562, RN-NOT-10): «1» cuando el dominio de los remitentes está verificado en el proveedor
     * (#382). Sin ella no se puede apagar el modo de pruebas del correo.
     */
    CORREO_DOMINIO_VERIFICADO: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.enum(['0', '1']).optional(),
    ),
    CORREO_LOCAL_DIRECTORIO: z.string().default('.local/correos'),
    RESEND_API_KEY: textoOpcional,
    /**
     * Secreto «whsec_…» con el que el proveedor firma sus avisos (POST /v1/webhooks/correo, rebotes
     * de RN-NOT-03; P-106 #204). Sin él, el webhook responde 401 a todo.
     */
    CORREO_WEBHOOK_SECRETO: textoOpcional,
    /**
     * T-61 (#380): destinatarios de las alertas al equipo NOVIT (5xx, schedules, colas y Emifast),
     * separados por comas. Salen con el proveedor de correo de la API y no pasan por CORREO_PRUEBAS:
     * no llevan datos personales (P-174 #406). Sin la variable, las alertas solo quedan en el log.
     */
    ALERTAS_CORREO: z
      .string()
      .optional()
      .transform((v) =>
        (v ?? '')
          .split(',')
          .map((c) => c.trim().toLowerCase())
          .filter((c) => c !== ''),
      )
      .pipe(z.array(z.email('ALERTAS_CORREO debe ser una lista de correos separados por comas.'))),

    /**
     * WhatsApp Business (HU-S04 #75). «meta»: Cloud API de Meta; «local»: guarda cada mensaje como
     * JSON, sin red. Por defecto «meta» en Vercel y en producción, y «local» en el resto. Las
     * credenciales no van aquí: las carga el superadmin en la consola, cifradas (RN-INT-02).
     */
    WHATSAPP_DRIVER: z.enum(['local', 'meta']).optional(),
    WHATSAPP_LOCAL_DIRECTORIO: z.string().default('.local/whatsapp'),
    /**
     * Celular de pruebas de NOVIT (9 dígitos). Fuera de producción, con «meta», todo WhatsApp va a
     * ese número; sin él no sale ninguno.
     */
    WHATSAPP_PRUEBAS: z
      .string()
      .optional()
      .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.replace(/\D/g, '')))
      .pipe(
        z
          .string()
          .regex(/^9\d{8}$/, 'WHATSAPP_PRUEBAS debe ser un celular de 9 dígitos.')
          .optional(),
      ),
    /**
     * Verificación de SPF, DKIM y DMARC (RN-INT-05). «real»: DNS público; «local»: registros del
     * archivo DNS_LOCAL_ARCHIVO. Por defecto «real» en Vercel y en producción.
     */
    DNS_DRIVER: z.enum(['local', 'real']).optional(),
    DNS_LOCAL_ARCHIVO: z.string().default('.local/dns.json'),
    /**
     * Retorno a Emifast (HU-E01 #76, RN-INT-13 y RN-INT-14): «http» envía los webhooks firmados a la
     * webhook_url de la integración; «local» los guarda como JSON en EMIFAST_LOCAL_DIRECTORIO y
     * responde 2xx, sin red. Por defecto «http» en Vercel y en producción.
     */
    EMIFAST_DRIVER: z.enum(['local', 'http']).optional(),
    EMIFAST_LOCAL_DIRECTORIO: z.string().default('.local/emifast'),

    /**
     * Captcha del formulario de leads (RN-LEA-01, HU-S03 #92). «prueba»: acepta solo el token
     * «prueba-captcha-ok», sin red (local y CI); «turnstile»: Cloudflare Turnstile, el sugerido en
     * #46, con TURNSTILE_SECRETO. Por defecto «turnstile» en Vercel y en producción, donde «prueba»
     * no se permite. Sin TURNSTILE_SECRETO todo captcha se rechaza.
     */
    CAPTCHA_DRIVER: z.enum(['prueba', 'turnstile']).optional(),
    TURNSTILE_SECRETO: textoOpcional,

    /** PostgreSQL de la API (packages/db). Sin ella la API arranca, pero no consulta datos. */
    DATABASE_URL: textoOpcional,
    /** Clave con la que se cifran los secretos en reposo y el estado del SSO (RN-INT-02, #61). */
    SECRETOS_CLAVE_CIFRADO: claveCifrado,
    /** Aplicaciones OAuth de NOVIT para el SSO (RN-SEG-10, #61, P-70 #132). */
    SSO_MICROSOFT_CLIENT_ID: textoOpcional,
    SSO_MICROSOFT_CLIENT_SECRET: textoOpcional,
    SSO_GOOGLE_CLIENT_ID: textoOpcional,
    SSO_GOOGLE_CLIENT_SECRET: textoOpcional,
    /**
     * T-56 (#375): proveedor OpenID Connect simulado de la e2e (`e2e/casos/oidc-simulado.ts`). Con
     * ella, Microsoft y Google usan sus rutas en lugar de las reales. Solo con APP_ENTORNO=local,
     * fuera de Vercel y en localhost: en el ambiente de calidad y en producción la API no arranca.
     */
    SSO_OIDC_SIMULADO_URL: textoOpcional.pipe(
      z.url('SSO_OIDC_SIMULADO_URL debe ser una URL.').optional(),
    ),
    /** Firma HS256 de los tokens de acceso (RN-SEG-09, #59). Mínimo 32 caracteres. */
    JWT_SECRETO: textoOpcional,
    /** Cifrado AES-256-GCM de usuario.totp_secreto (RN-SEG-04, decisión #7). Mínimo 32 caracteres. */
    TOTP_CLAVE_CIFRADO: textoOpcional,
    /** Solo local y pruebas: los códigos por correo son 000000 (ver codigosFijosActivos). */
    CODIGOS_FIJOS: z.enum(['0', '1']).optional(),
    /**
     * T-55 (#374): reloj, cola y proveedores de mensajes controlables de la e2e
     * (`dist/api-controlada.js`). Solo con APP_ENTORNO=local y fuera de Vercel.
     */
    CONTROLES_PRUEBA: z.enum(['0', '1']).optional(),
  })
  .superRefine((c, ctx) => {
    const enVercel = c.VERCEL !== undefined;
    if (enVercel && (c.APP_ENTORNO === undefined || c.APP_ENTORNO === 'local')) {
      ctx.addIssue({
        code: 'custom',
        path: ['APP_ENTORNO'],
        message: 'En Vercel define APP_ENTORNO como «pruebas» o «produccion».',
      });
    }
    if (
      c.CODIGOS_FIJOS === '1' &&
      (c.APP_ENTORNO === 'produccion' || (enVercel && c.APP_ENTORNO === undefined))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['CODIGOS_FIJOS'],
        message: 'CODIGOS_FIJOS=1 no se permite en producción.',
      });
    }
    if (c.SSO_OIDC_SIMULADO_URL !== undefined && !simuladoPermitido(c)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SSO_OIDC_SIMULADO_URL'],
        message:
          'SSO_OIDC_SIMULADO_URL solo se permite en la e2e: APP_ENTORNO=local, fuera de Vercel y con una URL de localhost (#375).',
      });
    }
    // T-55 (#374): el reloj y los proveedores controlables no existen en pruebas ni en producción,
    // tampoco en el ambiente de calidad (Vercel con APP_ENTORNO=pruebas).
    if (
      c.CONTROLES_PRUEBA === '1' &&
      (enVercel || (c.APP_ENTORNO !== undefined && c.APP_ENTORNO !== 'local'))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['CONTROLES_PRUEBA'],
        message: MENSAJE_CONTROLES_PRUEBA,
      });
    }
    for (const variable of ['JWT_SECRETO', 'TOTP_CLAVE_CIFRADO'] as const) {
      const valor = c[variable];
      if (valor !== undefined && valor.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: [variable],
          message: `${variable} debe tener al menos 32 caracteres.`,
        });
      }
    }
    if (!enVercel && c.APP_ENTORNO !== 'produccion') return;
    const donde = enVercel ? 'En Vercel' : 'En producción';
    // Sin secretos fijos, cada instancia generaría los suyos y las sesiones no servirían entre ellas.
    for (const variable of ['JWT_SECRETO', 'TOTP_CLAVE_CIFRADO'] as const) {
      if (c[variable] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [variable],
          message: `${donde} ${variable} es obligatorio (#59).`,
        });
      }
    }
    if (c.CAPTCHA_DRIVER === 'prueba') {
      ctx.addIssue({
        code: 'custom',
        path: ['CAPTCHA_DRIVER'],
        message: `${donde} CAPTCHA_DRIVER no puede ser «prueba»: cualquiera podría enviar leads. Usa «turnstile».`,
      });
    }
    // Ambiente de calidad en Vercel sin proveedor de correo: con los códigos fijos en 000000 nadie
    // necesita leer los correos, así que se guardan en /tmp y no se envían. Nunca en producción.
    const correoSinEnvio = enVercel && c.APP_ENTORNO === 'pruebas' && c.CODIGOS_FIJOS === '1';
    for (const variable of ['COLAS_DRIVER', 'ARCHIVOS_DRIVER', 'CORREO_DRIVER'] as const) {
      if (variable === 'CORREO_DRIVER' && correoSinEnvio) continue;
      if (c[variable] === 'local') {
        ctx.addIssue({
          code: 'custom',
          path: [variable],
          message: `${donde} ${variable} no puede ser «local»: ${SERVICIOS_LOCALES[variable]}`,
        });
      }
    }
  })
  .transform((c) => {
    const real = c.VERCEL !== undefined || c.APP_ENTORNO === 'produccion';
    return {
      ...c,
      APP_ENTORNO: c.APP_ENTORNO ?? ('local' as const),
      // En Vercel solo /tmp admite escritura.
      CORREO_LOCAL_DIRECTORIO:
        c.VERCEL !== undefined && c.CORREO_LOCAL_DIRECTORIO === '.local/correos'
          ? '/tmp/correos'
          : c.CORREO_LOCAL_DIRECTORIO,
      WHATSAPP_DRIVER: c.WHATSAPP_DRIVER ?? (real ? ('meta' as const) : ('local' as const)),
      DNS_DRIVER: c.DNS_DRIVER ?? (real ? ('real' as const) : ('local' as const)),
      EMIFAST_DRIVER: c.EMIFAST_DRIVER ?? (real ? ('http' as const) : ('local' as const)),
      CAPTCHA_DRIVER: c.CAPTCHA_DRIVER ?? (real ? ('turnstile' as const) : ('prueba' as const)),
    };
  });

export type Configuracion = z.output<typeof esquema> & { puerto: number };

export const CONFIGURACION = Symbol('CONFIGURACION');

/**
 * T-52 (#366, calidad B4 en #97): advertencias que no impiden arrancar. Hoy el despliegue
 * «Production» de Vercel es el ambiente de calidad de NOVIT, con APP_ENTORNO=pruebas y
 * CODIGOS_FIJOS=1, así que no se bloquea por VERCEL_ENV (las semillas sí lo hacen). En su lugar,
 * cada arranque deja una advertencia clara para que nadie lance así la producción real.
 */
export function advertenciasConfiguracion(
  c: Pick<Configuracion, 'VERCEL_ENV' | 'APP_ENTORNO' | 'CODIGOS_FIJOS' | 'CORREO_DRIVER'>,
): string[] {
  if (c.VERCEL_ENV !== 'production' || c.APP_ENTORNO !== 'pruebas') return [];
  const lanzamiento =
    'Antes del lanzamiento real define APP_ENTORNO=produccion y quita CODIGOS_FIJOS.';
  const advertencias: string[] = [];
  if (c.CODIGOS_FIJOS === '1') {
    advertencias.push(
      `Ambiente de pruebas en el despliegue de producción de Vercel: códigos fijos activos (000000). ${lanzamiento}`,
    );
  } else {
    advertencias.push(
      `Ambiente de pruebas en el despliegue de producción de Vercel (APP_ENTORNO=pruebas). ${lanzamiento}`,
    );
  }
  if (c.CORREO_DRIVER === 'local') {
    advertencias.push(
      'Ambiente de pruebas en el despliegue de producción de Vercel: los correos no se envían (CORREO_DRIVER=local).',
    );
  }
  return advertencias;
}

export function cargarConfiguracion(entorno: NodeJS.ProcessEnv = process.env): Configuracion {
  const resultado = esquema.safeParse(entorno);
  if (!resultado.success) {
    const detalle = resultado.error.issues
      .map((i) => `- ${i.path.join('.') || 'configuración'}: ${i.message}`)
      .join('\n');
    throw new Error(`La configuración de la API es inválida. Revisa tu .env:\n${detalle}`);
  }
  // Vercel y otros proveedores inyectan PORT; en local se usa API_PUERTO.
  return { ...resultado.data, puerto: resultado.data.PORT ?? resultado.data.API_PUERTO };
}
