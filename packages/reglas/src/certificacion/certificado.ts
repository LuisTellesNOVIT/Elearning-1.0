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
 * FS-<CÓDIGO CURSO>-<AÑO>-<8 caracteres Crockford base32>. Es el mismo patrón del CHECK
 * certificado_codigo_formato de la migración de la etapa 2.
 */
export const PATRON_CODIGO_CERTIFICADO = /^FS-[A-Z0-9]{2,6}-[0-9]{4}-[0-9A-HJKMNP-TV-Z]{8}$/;

export const esCodigoCertificado = (codigo: string): boolean =>
  PATRON_CODIGO_CERTIFICADO.test(codigo);

/** Bytes aleatorios criptográficamente seguros (Web Crypto, disponible en Node 24). */
function bytesSeguros(cantidad: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(cantidad));
}

/**
 * RN-CER-03: genera el código del certificado, p. ej. FS-SST-2026-7KQ2M9XA. Cada carácter del sufijo
 * sale de 5 bits de un byte aleatorio (256 es múltiplo de 32: sin sesgo). Los códigos no son
 * consecutivos (CP-CER-04); la unicidad la garantiza el índice certificado_codigo_key y, ante un
 * choque, la API genera otro.
 *
 * `bytes` permite fijar el azar en las pruebas y en la semilla; necesita al menos 8 bytes.
 */
export function generarCodigoCertificado(
  codigoCurso: string,
  anio: number,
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
  return `FS-${codigoCurso}-${anio}-${sufijo}`;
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
