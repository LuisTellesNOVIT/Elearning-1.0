import { MARCAS, marcaPorClave } from '../marcas/registro.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Certificado: código, vigencia y estados (RN-CER-02 a RN-CER-04, decisiones #25, #26 y #27;
 * `08-maquinas-de-estado.md`, Certificado). Funciones puras compartidas por HU-T08, HU-A06, HU-A09 y
 * el job diario de certificados (T-23, #192).
 */

export type EstadoCertificado = 'vigente' | 'por_vencer' | 'vencido' | 'revocado';

// ── Código (RN-CER-03, decisión #27) ──────────────────────────────────────────

/** Alfabeto Crockford base32: dígitos y letras sin I, L, O ni U. */
export const ALFABETO_CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Largo del sufijo aleatorio del código. */
export const LARGO_SUFIJO_CODIGO = 8;

/**
 * <PREFIJO>-<CÓDIGO CURSO>-<AÑO>-<8 caracteres Crockford base32>. El prefijo es el de una marca del
 * registro: FS, SN (T-172 #625). Es el mismo patrón del CHECK certificado_codigo_formato.
 */
export const PATRON_CODIGO_CERTIFICADO = new RegExp(
  `^(${Object.values(MARCAS)
    .map((m) => m.prefijoCertificado)
    .join('|')})-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$`,
);

export const esCodigoCertificado = (codigo: string): boolean =>
  PATRON_CODIGO_CERTIFICADO.test(codigo);

/** Bytes aleatorios criptográficamente seguros (Web Crypto, disponible en Node 24). */
function bytesSeguros(cantidad: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(cantidad));
}

/**
 * RN-CER-03: genera el código del certificado, p. ej. FS-SST-2026-7KQ2M9XA, con el prefijo de la
 * marca (`aseguradora.clave`) de la empresa que lo emite. Cada carácter del sufijo
 * sale de 5 bits de un byte aleatorio (256 es múltiplo de 32: sin sesgo). Los códigos no son
 * consecutivos (CP-CER-04); la unicidad la garantiza el índice certificado_codigo_key y, ante un
 * choque, la API genera otro.
 *
 * `bytes` permite fijar el azar en las pruebas y en la semilla; necesita al menos 8 bytes.
 */
export function generarCodigoCertificado(
  codigoCurso: string,
  anio: number,
  marca: string | null,
  bytes: (cantidad: number) => Uint8Array = bytesSeguros,
): string {
  if (!/^[A-Z0-9]{2,6}$/.test(codigoCurso)) {
    throw new Error('El código del curso debe tener de 2 a 6 caracteres A-Z0-9 (RN-CUR-08).');
  }
  if (!Number.isInteger(anio) || anio < 1000 || anio > 9999) {
    throw new Error('El año del certificado debe tener 4 dígitos.');
  }
  const azar = bytes(LARGO_SUFIJO_CODIGO);
  if (azar.length < LARGO_SUFIJO_CODIGO) throw new Error('Faltan bytes para el código.');
  let sufijo = '';
  for (let i = 0; i < LARGO_SUFIJO_CODIGO; i++) {
    sufijo += ALFABETO_CROCKFORD.charAt((azar[i] as number) & 31);
  }
  return `${marcaPorClave(marca).prefijoCertificado}-${codigoCurso}-${anio}-${sufijo}`;
}

// ── Fechas ────────────────────────────────────────────────────────────────────
// Las fechas del certificado son DATE: aquí van como Date a la medianoche UTC de ese día, que es como
// las devuelve Prisma (@db.Date).

const DIA_MS = 86_400_000;

/** Día calendario de Lima (UTC−5, sin horario de verano) de un instante, a la medianoche UTC. */
export function fechaDeLima(instante: Date): Date {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instante);
  return new Date(`${partes}T00:00:00Z`);
}

const soloDia = (fecha: Date): number =>
  Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate());

/**
 * RN-CER-02: vence_en = emitido_en + vigencia en meses (12 por defecto, RN-ORG-06). Si el día no
 * existe en el mes de llegada (29/02), queda en el último día de ese mes.
 */
export function calcularVenceEn(emitidoEn: Date, vigenciaMeses = 12): Date {
  if (!Number.isInteger(vigenciaMeses) || vigenciaMeses < 1) {
    throw new Error('La vigencia del certificado debe ser un número entero de meses.');
  }
  const total = emitidoEn.getUTCMonth() + vigenciaMeses;
  const anio = emitidoEn.getUTCFullYear() + Math.floor(total / 12);
  const mes = total % 12;
  const ultimoDia = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(emitidoEn.getUTCDate(), ultimoDia)));
}

/** Días para vencer: vence_en − hoy (negativo si ya venció). Columna «Días para vencer» (RN-CER-08). */
export const diasParaVencer = (venceEn: Date, hoy: Date): number =>
  Math.round((soloDia(venceEn) - soloDia(hoy)) / DIA_MS);

/** Días de alerta por defecto (RN-CER-04, decisión #26). */
export const ALERTA_VENCIMIENTO_DIAS_POR_DEFECTO = 30;

/**
 * RN-CER-04 (decisión #26): estado que corresponde por fechas a un certificado no revocado.
 * - vencido: pasó vence_en (vence_en < hoy).
 * - por_vencer: faltan ≤ N días, con N = empresa.alerta_vencimiento_dias (incluido el mismo día).
 * - vigente: en otro caso.
 * `hoy` es el día de Lima (fechaDeLima), como el job diario de las 00:05.
 */
export function estadoPorFechas(
  venceEn: Date,
  hoy: Date,
  alertaDias = ALERTA_VENCIMIENTO_DIAS_POR_DEFECTO,
): Exclude<EstadoCertificado, 'revocado'> {
  const dias = diasParaVencer(venceEn, hoy);
  if (dias < 0) return 'vencido';
  if (dias <= alertaDias) return 'por_vencer';
  return 'vigente';
}

// ── Estados (08) ──────────────────────────────────────────────────────────────

export const TRANSICIONES_CERTIFICADO: Readonly<
  Record<EstadoCertificado, readonly EstadoCertificado[]>
> = {
  vigente: ['por_vencer', 'revocado'],
  por_vencer: ['vencido', 'revocado'],
  vencido: [],
  revocado: [],
};

export const MENSAJE_TRANSICION_CERTIFICADO = 'El certificado no puede pasar a ese estado.';

/** 08 · Certificado: otra transición responde 409 TRANSICION_INVALIDA. */
export function transicionCertificado(
  de: EstadoCertificado,
  a: EstadoCertificado,
): Resultado<EstadoCertificado> {
  if (TRANSICIONES_CERTIFICADO[de].includes(a)) return exito(a);
  return fallo({
    regla: '08',
    codigo: 'TRANSICION_INVALIDA',
    mensaje: MENSAJE_TRANSICION_CERTIFICADO,
  });
}

/**
 * Job diario (RN-CER-04, RN-CER-05): transiciones que tocan hoy a un certificado, en orden y solo
 * por las de `08`. Un certificado vigente que ya pasó su vence_en (el job no corrió) pasa primero
 * por por_vencer, para que también se cree su recertificación. Revocado y vencido no cambian.
 */
export function transicionesDelDia(
  actual: EstadoCertificado,
  venceEn: Date,
  hoy: Date,
  alertaDias = ALERTA_VENCIMIENTO_DIAS_POR_DEFECTO,
): EstadoCertificado[] {
  const destino = estadoPorFechas(venceEn, hoy, alertaDias);
  if (actual === 'vigente' && destino === 'por_vencer') return ['por_vencer'];
  if (actual === 'vigente' && destino === 'vencido') return ['por_vencer', 'vencido'];
  if (actual === 'por_vencer' && destino === 'vencido') return ['vencido'];
  return [];
}

// ── Presentación (HU-T08 #70; P-97 #195 y P-103 #201) ─────────────────────────

/** Etiqueta del estado del certificado en Mis certificados y en la verificación pública. */
export const ETIQUETA_ESTADO_CERTIFICADO: Readonly<Record<EstadoCertificado, string>> = {
  vigente: 'Vigente',
  por_vencer: 'Por vencer',
  vencido: 'Vencido',
  revocado: 'Revocado',
};

/** Mensajes de HU-T08 que la especificación fija en las respuestas de P-97 y P-103. */
export const MENSAJES_CERTIFICADO = {
  /** P-97 (#195), punto 6: GET /certificados/{id}/pdf de un revocado → 409 CONFLICTO. */
  revocado: 'El certificado fue revocado.',
  /** RN-CER-01, P-98 (#196): reenvío a un trabajador sin correo ni WhatsApp → 409 CONFLICTO. */
  sinCanal: 'El trabajador no tiene correo ni WhatsApp registrado.',
  /** RN-CER-06, P-97 (#195): revocar sin motivo → 422 VALIDACION. */
  motivoRevocacion: 'Escribe el motivo de la revocación.',
} as const;

/** P-97 (#195), punto 6: un certificado revocado no se descarga. */
export const esDescargable = (estado: EstadoCertificado): boolean => estado !== 'revocado';

/** Campana al aprobar (P-103 #201, punto 5). */
export const tituloCertificadoEmitido = (curso: string): string =>
  recortar(`Ya tienes tu certificado de ${curso}`, 120);

/** Campana del aviso de por vencer al trabajador (P-103 #201, punto 4). */
export const tituloCertificadoPorVencer = (curso: string, venceEn: Date): string =>
  recortar(
    `Tu certificado de ${curso} vence el ${fechaCorta(venceEn)}. Ya puedes hacer la recertificación.`,
    120,
  );

/** dd/mm/aaaa de una fecha DATE (medianoche UTC). */
export const fechaCorta = (fecha: Date): string =>
  `${String(fecha.getUTCDate()).padStart(2, '0')}/${String(fecha.getUTCMonth() + 1).padStart(2, '0')}/${fecha.getUTCFullYear()}`;

/** Recorta a `largo` caracteres con «…» (las columnas de la campana son VARCHAR(120)). */
function recortar(texto: string, largo: number): string {
  return texto.length <= largo ? texto : `${texto.slice(0, largo - 1).trimEnd()}…`;
}

/**
 * RN-CER-01: el documento va parcialmente oculto en el PDF (nunca completo). Se ven solo los 3
 * últimos caracteres, p. ej. 45392423 → *****423. Con 3 caracteres o menos se oculta todo.
 */
export function documentoOculto(numero: string): string {
  const limpio = numero.trim();
  if (limpio.length <= 3) return '*'.repeat(limpio.length);
  return `${'*'.repeat(limpio.length - 3)}${limpio.slice(-3)}`;
}

/**
 * Texto que firma hash_verificacion (P-103 #201, punto 1): código, documento, curso, nota, emisión
 * y vencimiento, separados por «|». La API le aplica SHA-256.
 */
export function textoHashVerificacion(d: {
  codigo: string;
  documento: string;
  curso_id: string;
  nota: number;
  emitido_en: Date;
  vence_en: Date;
}): string {
  const dia = (f: Date) => f.toISOString().slice(0, 10);
  return [
    d.codigo,
    d.documento,
    d.curso_id,
    d.nota.toFixed(1),
    dia(d.emitido_en),
    dia(d.vence_en),
  ].join('|');
}

/** Siguiente corrida del job diario: 00:05 de Lima (05:05 UTC) estrictamente después de `desde`. */
export function siguienteCorridaDiaria(desde: Date): Date {
  const hoy = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), 5, 5);
  return new Date(hoy > desde.getTime() ? hoy : hoy + DIA_MS);
}

// ── Certificados del admin (HU-A09 #73; P-97 #195, P-98 #196) ─────────────────

/** GET /certificados: 50 por página (P-98, punto 1). */
export const POR_PAGINA_CERTIFICADOS = 50;

/** POST /certificados/{id}/reenviar: más de 3 reenvíos del mismo certificado en un día → 429 (P-98). */
export const MAX_REENVIOS_POR_DIA = 3;

/** Largo del motivo de la revocación (RN-CER-06). */
export const MOTIVO_REVOCACION_MIN = 10;
export const MOTIVO_REVOCACION_MAX = 500;

/**
 * RN-CER-06: el motivo de la revocación es obligatorio, de 10 a 500 caracteres (sin contar los
 * espacios de los extremos). La especificación da un solo mensaje: «Escribe el motivo de la
 * revocación.» (422 VALIDACION), que se usa también si el motivo es muy corto o muy largo.
 */
export function validarMotivoRevocacion(motivo: unknown): Resultado<string> {
  const limpio = typeof motivo === 'string' ? motivo.trim() : '';
  if (limpio.length < MOTIVO_REVOCACION_MIN || limpio.length > MOTIVO_REVOCACION_MAX) {
    return fallo({
      regla: 'RN-CER-06',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_CERTIFICADO.motivoRevocacion,
    });
  }
  return exito(limpio);
}

/**
 * RN-CER-06 (08 · Certificado): solo vigente y por_vencer pasan a revocado. Un vencido o un ya
 * revocado responde 409 TRANSICION_INVALIDA.
 */
export const revocarCertificado = (de: EstadoCertificado): Resultado<EstadoCertificado> =>
  transicionCertificado(de, 'revocado');

/**
 * RN-NOT-01 aplicado al reenvío (P-98): el trabajador tiene un canal si tiene un correo que no está
 * marcado como no válido (P-104) o un celular con el consentimiento de WhatsApp (RN-NOT-05).
 */
export function tieneCanalDeEnvio(u: {
  email: string | null;
  correo_invalido_en: Date | null;
  celular: string | null;
  acepta_whatsapp: boolean;
}): boolean {
  const correo = u.email !== null && u.email.trim() !== '' && u.correo_invalido_en === null;
  const whatsapp = u.acepta_whatsapp && u.celular !== null && u.celular.trim() !== '';
  return correo || whatsapp;
}

/** Orden de la lista del admin (P-98): vence_en ascendente; a igual fecha, por código. */
export function compararPorVencimiento(
  a: { vence_en: Date; codigo: string },
  b: { vence_en: Date; codigo: string },
): number {
  return a.vence_en.getTime() - b.vence_en.getTime() || a.codigo.localeCompare(b.codigo);
}
