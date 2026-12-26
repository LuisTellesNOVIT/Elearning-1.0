import { calcularVenceEn } from '../certificacion/certificado.js';
import { exito, fallo, type Resultado } from '../resultado.js';
import { CURSOS_CON_LISTA, listaPractica, type PasoPractica } from './listas.js';

/**
 * Práctica en el puesto (T-170 #621, aprobada por NOVIT el 26/12/2026; RN-PRA-01 a RN-PRA-10). El
 * supervisor ve al trabajador hacer la tarea y marca cada paso. No cambia la nota ni el certificado y no
 * autoriza a operar equipos. Las fechas van como Date a la medianoche UTC del día de Lima (@db.Date).
 */

export type QuienRegistra = 'supervisor_y_admin' | 'supervisor';
export type VigenciaPractica = 'certificado' | 'seis_meses';
/** Resultado de un registro. */
export type ResultadoPractica = 'demostrada' | 'por_reforzar';
/** Estado de un trabajador en un curso: se calcula, no se guarda (RN-PRA-04). */
export type EstadoPractica = 'pendiente' | ResultadoPractica;

export interface ConfigPractica {
  activa: boolean;
  /** Códigos de curso con lista de pasos (LISTAS_PRACTICA). */
  cursos: string[];
  plazo_dias: number;
  quien_registra: QuienRegistra;
  repeticion_dias: number;
  vigencia: VigenciaPractica;
  avisar_correo: boolean;
}

/** Día en que cada curso empezó a tener práctica, por código («AAAA-MM-DD»). */
export type ActivacionesPractica = Readonly<Record<string, string>>;

/** RN-PRA-01: los valores con que empieza mientras nadie los cambie. */
export const CONFIG_PRACTICA_INICIAL: Readonly<ConfigPractica> = {
  activa: true,
  cursos: ['LOTO'],
  plazo_dias: 30,
  quien_registra: 'supervisor_y_admin',
  repeticion_dias: 7,
  vigencia: 'certificado',
  avisar_correo: true,
};

export const PLAZOS_PRACTICA: readonly number[] = [7, 15, 30, 60];
export const REPETICIONES_PRACTICA: readonly number[] = [3, 7, 15];
/** Largo máximo de «¿Qué debe mejorar?». */
export const LARGO_NOTA_PRACTICA = 200;

/** Texto fijo de las pantallas (RN-PRA-10). */
export const AVISO_PRACTICA =
  'Este registro no cambia tu nota ni tu certificado, y no te autoriza a operar equipos.';
/** El mismo aviso para quien registra. */
export const AVISO_PRACTICA_REGISTRO =
  'Este registro no cambia la nota ni el certificado, y no autoriza a operar equipos.';
/** RN-PRA-06: al marcar «A reforzar» un paso crítico. */
export const ALTO_PASO_CRITICO = {
  titulo: 'Detén la tarea.',
  texto: 'Corrijan este paso antes de seguir.',
} as const;

export const MENSAJES_PRACTICA = {
  plazo: 'Elige un plazo de 7, 15, 30 o 60 días.',
  repeticion: 'Elige 3, 7 o 15 días para repetir.',
  cursos: 'Elige al menos un curso.',
  cursoSinLista: 'Uno de los cursos elegidos todavía no tiene lista de pasos.',
  faltanPasos: 'Marca todos los pasos antes de guardar.',
  nota: 'Escribe hasta 200 caracteres.',
  propia: 'Nadie registra su propia práctica.',
  deSupervisor: 'La práctica de un supervisor la registra el admin de empresa.',
  soloSupervisor: 'En tu empresa, la práctica la registra el supervisor de la sede.',
  noDisponible: 'Este trabajador no tiene una práctica por registrar en este curso.',
  claveUsada: 'Esta práctica ya se guardó con otros datos. Vuelve a la lista y ábrela de nuevo.',
} as const;

export interface ErrorConfigPractica {
  campo: keyof ConfigPractica;
  mensaje: string;
}

/** RN-PRA-02: valida la configuración y la devuelve ordenada y sin repetidos. */
export function validarConfigPractica(
  c: ConfigPractica,
): { ok: true; valor: ConfigPractica } | { ok: false; errores: ErrorConfigPractica[] } {
  const errores: ErrorConfigPractica[] = [];
  if (c.cursos.length === 0) {
    errores.push({ campo: 'cursos', mensaje: MENSAJES_PRACTICA.cursos });
  } else if (c.cursos.some((x) => !CURSOS_CON_LISTA.includes(x))) {
    errores.push({ campo: 'cursos', mensaje: MENSAJES_PRACTICA.cursoSinLista });
  }
  if (!PLAZOS_PRACTICA.includes(c.plazo_dias)) {
    errores.push({ campo: 'plazo_dias', mensaje: MENSAJES_PRACTICA.plazo });
  }
  if (!REPETICIONES_PRACTICA.includes(c.repeticion_dias)) {
    errores.push({ campo: 'repeticion_dias', mensaje: MENSAJES_PRACTICA.repeticion });
  }
  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, valor: { ...c, cursos: [...new Set(c.cursos)].sort() } };
}

export interface ConfigConActivaciones extends ConfigPractica {
  activaciones: ActivacionesPractica;
}

/**
 * RN-PRA-01: manda la de la empresa; si no tiene, la de su aseguradora; si no, la inicial, activa desde
 * que existe la aseguradora.
 */
export function configPracticaVigente(
  deEmpresa: ConfigConActivaciones | null | undefined,
  deAseguradora: ConfigConActivaciones | null | undefined,
  aseguradoraDesde: Date,
): ConfigConActivaciones {
  if (deEmpresa != null) return deEmpresa;
  if (deAseguradora != null) return deAseguradora;
  const cursos = [...CONFIG_PRACTICA_INICIAL.cursos];
  const desde = isoDia(aseguradoraDesde);
  return {
    ...CONFIG_PRACTICA_INICIAL,
    cursos,
    activaciones: Object.fromEntries(cursos.map((c) => [c, desde])),
  };
}

export const cursoConPractica = (c: ConfigPractica, codigo: string): boolean =>
  c.activa && c.cursos.includes(codigo) && listaPractica(codigo) !== undefined;

/**
 * RN-PRA-04: al guardar, un curso que ya tenía práctica conserva su fecha y uno que se activa (o se
 * vuelve a activar) empieza hoy. Así nadie queda fuera de plazo el día que se activa.
 */
export function nuevasActivaciones(
  antes: ConfigConActivaciones,
  despues: ConfigPractica,
  hoy: Date,
): Record<string, string> {
  if (!despues.activa) return {};
  return Object.fromEntries(
    despues.cursos.map((c) => [
      c,
      (cursoConPractica(antes, c) ? antes.activaciones[c] : undefined) ?? isoDia(hoy),
    ]),
  );
}

// ── Estado (RN-PRA-04 y RN-PRA-07) ───────────────────────────────────────────

const DIA_MS = 86_400_000;
export const isoDia = (d: Date): string => d.toISOString().slice(0, 10);
const deIso = (d: string): Date => new Date(`${d}T00:00:00Z`);
export const masDias = (d: Date, dias: number): Date => new Date(d.getTime() + dias * DIA_MS);
const mayor = (...fechas: Date[]): Date => new Date(Math.max(...fechas.map((f) => f.getTime())));

export interface CertificadoPractica {
  emitido_en: Date;
}

export interface UltimaPractica {
  resultado: ResultadoPractica;
  /** Día de Lima del registro. */
  registrada: Date;
  /** Último día en que vale; solo en demostrada. */
  vigente_hasta: Date | null;
  /** Día de la próxima práctica; solo en por reforzar. */
  proxima_en: Date | null;
  /** Su certificado fue revocado: el registro ya no cuenta. */
  certificado_revocado: boolean;
}

export interface SituacionPractica {
  estado: EstadoPractica;
  /** Último día para demostrarla (pendiente) o para repetirla (por reforzar). */
  hasta: Date | null;
  /** Pasó `hasta`. Sigue pendiente y no bloquea nada. */
  fuera_de_plazo: boolean;
}

/**
 * RN-PRA-04 y RN-PRA-07: estado de un trabajador con certificado vigente o por vencer en un curso con
 * práctica, según su último registro. El plazo cuenta desde lo más reciente entre la emisión del
 * certificado, el día en que se activó la práctica del curso y el día en que venció la anterior.
 */
export function situacionPractica(d: {
  certificado: CertificadoPractica;
  activada: string | undefined;
  plazo_dias: number;
  ultima: UltimaPractica | null;
  hoy: Date;
}): SituacionPractica {
  const { ultima, hoy, certificado } = d;
  const cuenta = ultima !== null && !ultima.certificado_revocado;
  if (cuenta && ultima.resultado === 'demostrada' && ultima.vigente_hasta !== null) {
    if (ultima.vigente_hasta >= hoy) {
      return { estado: 'demostrada', hasta: null, fuera_de_plazo: false };
    }
  }
  // «Por reforzar» vale para el certificado con que se registró: al volver a aprobar, empieza de nuevo.
  if (cuenta && ultima.resultado === 'por_reforzar' && ultima.proxima_en !== null) {
    if (ultima.registrada >= certificado.emitido_en) {
      const hasta = ultima.proxima_en;
      return { estado: 'por_reforzar', hasta, fuera_de_plazo: hoy > hasta };
    }
  }
  const desde = mayor(
    certificado.emitido_en,
    ...(d.activada === undefined ? [] : [deIso(d.activada)]),
    ...(cuenta && ultima.vigente_hasta !== null ? [ultima.vigente_hasta] : []),
  );
  const hasta = masDias(desde, d.plazo_dias);
  return { estado: 'pendiente', hasta, fuera_de_plazo: hoy > hasta };
}

// ── Registro (RN-PRA-05 a RN-PRA-08) ─────────────────────────────────────────

export interface PasoMarcado {
  id: string;
  bien: boolean;
}
/** Copia del paso en el registro: cambiar la lista no altera lo registrado. */
export interface PasoRegistrado extends PasoPractica {
  bien: boolean;
}

/** RN-PRA-06: todos los pasos de la lista, una vez cada uno y ninguno de más. */
export function validarPasos(
  codigo: string,
  marcados: readonly PasoMarcado[],
): Resultado<PasoRegistrado[]> {
  const pasos = listaPractica(codigo)?.pasos ?? [];
  const porId = new Map(marcados.map((m) => [m.id, m.bien]));
  const completos = pasos.length > 0 && marcados.length === pasos.length;
  const registrados = pasos.flatMap((p) => {
    const bien = porId.get(p.id);
    return bien === undefined ? [] : [{ ...p, bien }];
  });
  if (!completos || registrados.length !== pasos.length) {
    return fallo({
      regla: 'RN-PRA-06',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_PRACTICA.faltanPasos,
    });
  }
  return exito(registrados);
}

/**
 * RN-PRA-07: resultado y fechas del registro. Una demostrada vale hasta que vence el certificado o, si
 * así se configuró, 6 meses, nunca más que el certificado.
 */
export function resultadoPractica(
  pasos: readonly PasoRegistrado[],
  c: Pick<ConfigPractica, 'vigencia' | 'repeticion_dias'>,
  hoy: Date,
  certificadoVence: Date,
): { resultado: ResultadoPractica; vigente_hasta: Date | null; proxima_en: Date | null } {
  if (pasos.some((p) => !p.bien)) {
    return {
      resultado: 'por_reforzar',
      vigente_hasta: null,
      proxima_en: masDias(hoy, c.repeticion_dias),
    };
  }
  const seisMeses = calcularVenceEn(hoy, 6);
  return {
    resultado: 'demostrada',
    vigente_hasta:
      c.vigencia === 'seis_meses' && seisMeses < certificadoVence ? seisMeses : certificadoVence,
    proxima_en: null,
  };
}

export interface QuienPractica {
  id: string;
  /** Tiene el rol admin_empresa en la empresa del trabajador. */
  admin: boolean;
  /** Sedes donde es supervisor. */
  sedes: readonly string[];
}

/**
 * RN-PRA-05: por qué esta persona no puede registrar la práctica de otra, o null si puede. Con «Solo
 * supervisor», el admin de empresa registra únicamente la de los supervisores.
 */
export function motivoNoRegistra(
  quien: QuienPractica,
  trabajador: { id: string; sede_id: string | null; supervisor: boolean },
  regla: QuienRegistra,
): string | null {
  if (quien.id === trabajador.id) return MENSAJES_PRACTICA.propia;
  if (trabajador.supervisor) return quien.admin ? null : MENSAJES_PRACTICA.deSupervisor;
  if (trabajador.sede_id !== null && quien.sedes.includes(trabajador.sede_id)) return null;
  if (quien.admin && regla === 'supervisor_y_admin') return null;
  return MENSAJES_PRACTICA.soloSupervisor;
}

/** Lee `practica.pasos`; lo que no tenga la forma esperada se ignora. */
export function leerPasos(json: unknown): PasoRegistrado[] {
  if (!Array.isArray(json)) return [];
  return (json as unknown[]).flatMap((x) => {
    if (typeof x !== 'object' || x === null) return [];
    const { id, titulo, detalle, critico, bien } = x as Record<string, unknown>;
    if (typeof id !== 'string' || typeof titulo !== 'string' || typeof bien !== 'boolean')
      return [];
    return [
      {
        id,
        titulo,
        detalle: typeof detalle === 'string' ? detalle : '',
        critico: critico === true,
        bien,
      },
    ];
  });
}

// ── Reporte (RN-PRA-09) ──────────────────────────────────────────────────────

export interface CifrasPractica {
  total: number;
  demostradas: number;
  por_reforzar: number;
  pendientes: number;
  /** De las pendientes y por reforzar. */
  fuera_de_plazo: number;
  /** % demostrado, entero; nulo sin trabajadores. */
  demostrada_pct: number | null;
}

export function cifrasPractica(
  lista: readonly Pick<SituacionPractica, 'estado' | 'fuera_de_plazo'>[],
): CifrasPractica {
  const n = (e: EstadoPractica) => lista.filter((x) => x.estado === e).length;
  const demostradas = n('demostrada');
  return {
    total: lista.length,
    demostradas,
    por_reforzar: n('por_reforzar'),
    pendientes: n('pendiente'),
    fuera_de_plazo: lista.filter((x) => x.fuera_de_plazo).length,
    demostrada_pct: lista.length === 0 ? null : Math.round((100 * demostradas) / lista.length),
  };
}

export interface PasoMasReforzado {
  id: string;
  titulo: string;
  detalle: string;
  veces: number;
  /** Prácticas por reforzar del periodo. */
  de: number;
}

/** El paso que más se marcó «A reforzar»; con empate, el primero de la tarea. */
export function pasoMasReforzado(
  registros: readonly (readonly PasoRegistrado[])[],
): PasoMasReforzado | null {
  const conFallas = registros.filter((r) => r.some((p) => !p.bien));
  const porId = new Map<string, PasoMasReforzado>();
  for (const r of conFallas) {
    for (const p of r) {
      const fila = porId.get(p.id) ?? {
        id: p.id,
        titulo: p.titulo,
        detalle: p.detalle,
        veces: 0,
        de: conFallas.length,
      };
      if (!p.bien) fila.veces += 1;
      porId.set(p.id, fila);
    }
  }
  return [...porId.values()].reduce<PasoMasReforzado | null>(
    (mejor, p) => (p.veces > (mejor?.veces ?? 0) ? p : mejor),
    null,
  );
}
