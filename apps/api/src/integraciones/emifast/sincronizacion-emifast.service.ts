import { createHash } from 'node:crypto';
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../../observabilidad/monitor-programaciones.js';
import { type TransaccionPrisma } from '@novit/db';
import {
  esperaParaSincronizar,
  MENSAJES_EMIFAST,
  siguienteRetornoDiario,
  siguienteSincronizacion,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { ErrorApi } from '../../comun/error-api.js';
import { conflicto, errorValidacion } from '../../comun/errores-negocio.js';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../../notificaciones/notificaciones.service.js';
import { noEncontrado } from '../../seguridad/alcance.js';
import { CLIENTE_EMIFAST, type ClienteEmifast } from './cliente-emifast.js';
import { EmpresasEmifastService } from './empresas-emifast.service.js';
import {
  contextoEmifast,
  type IntegracionEmifast,
  IntegracionesEmifast,
  type LlamadaEmifast,
} from './integracion-emifast.js';
import { LotesEmifastService } from './lotes-emifast.service.js';

/** Cola de la sincronización cada 6 horas (RN-INT-14). */
export const TEMA_SINCRONIZACION_EMIFAST = 'emifast-sincronizacion';

/**
 * Cola del retorno diario de las 23:59 (RN-INT-13). Es un tema propio (T-39 #288): el mensaje de
 * un `schedule` de Vercel no lleva la carga que publica el código, así que la tarea se distingue
 * por el tema y no por la carga.
 */
export const TEMA_RETORNO_EMIFAST = 'emifast-retorno';

export type TareaEmifast = 'sincronizacion' | 'retorno';

/** Tema de cada tarea periódica de Emifast. */
export const TEMAS_TAREAS_EMIFAST: Readonly<Record<TareaEmifast, string>> = {
  sincronizacion: TEMA_SINCRONIZACION_EMIFAST,
  retorno: TEMA_RETORNO_EMIFAST,
};

export interface CargaSincronizacionEmifast {
  /** Momento programado (ISO 8601) cuando la tarea se reprograma sola (cola en memoria). */
  programada_para?: string;
}

export interface ResumenSincronizacion {
  id: string;
  integracion_id: string;
  origen: 'programada' | 'manual' | 'webhook';
  estado: 'pendiente' | 'procesando' | 'lista' | 'fallida';
  inicio: string;
  fin: string | null;
  empresas: number;
  altas: number;
  bajas: number;
  certificados_enviados: number;
  errores: number;
  /** Errores reprocesados que quedaron resueltos en esta corrida. */
  resueltos: number;
}

export interface SincronizacionHistorial extends Omit<ResumenSincronizacion, 'resueltos'> {
  detalle_errores: { entidad: string; referencia: string; mensaje: string; resuelto: boolean }[];
}

/** UUID estable a partir de un texto (Idempotency-Key de los retornos). */
export function uuidDe(texto: string): string {
  const b = createHash('sha256').update(`emifast:${texto}`).digest().subarray(0, 16);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x50, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const dia = (f: Date): string => f.toISOString().slice(0, 10);

/**
 * Sincronización con Emifast (RN-INT-13 a RN-INT-15; decisión #33, P-121 #220):
 * - Retorno diario a las 23:59: certificados emitidos pendientes (certificado.emifast_enviado_en
 *   nulo en empresas de origen emifast) y el % de cumplimiento de cada empresa (RN-REP-04).
 * - Cada 6 horas y con «Sincronizar ahora» (máx. 1 cada 10 min): reprocesa sincronizacion_error y
 *   reenvía los retornos pendientes.
 * Sin webhook_url los retornos quedan pendientes. Un flujo de retorno desactivado no envía nada.
 *
 * Cada tarea tiene su tema (TEMAS_TAREAS_EMIFAST). En la cola en memoria las dos se reprograman
 * solas. En Vercel las dispara la plataforma (`schedules` de vercel.json, T-39 #288) y el mensaje
 * llega sin carga propia: el tema basta para saber qué tarea correr.
 */
@Injectable()
export class SincronizacionEmifastService implements OnModuleInit {
  private readonly logger = new Logger(SincronizacionEmifastService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly integraciones: IntegracionesEmifast,
    private readonly lotes: LotesEmifastService,
    private readonly empresas: EmpresasEmifastService,
    @Inject(CLIENTE_EMIFAST) private readonly cliente: ClienteEmifast,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  async onModuleInit(): Promise<void> {
    for (const [tarea, tema] of Object.entries(TEMAS_TAREAS_EMIFAST) as [TareaEmifast, string][]) {
      this.colas.registrarProcesador<CargaSincronizacionEmifast | null | undefined>(
        tema,
        async (carga) => {
          await this.procesarTarea(tarea, carga);
        },
      );
    }
    if (!this.colas.tareasPeriodicasEnPlataforma) {
      const ahora = new Date();
      await this.programar('sincronizacion', ahora);
      await this.programar('retorno', ahora);
    }
  }

  /** Corre la tarea del tema. La carga de un `schedule` de Vercel no se usa (puede venir vacía). */
  async procesarTarea(
    tarea: TareaEmifast,
    carga?: CargaSincronizacionEmifast | null,
  ): Promise<void> {
    const ahora = this.reloj.ahora();
    try {
      await vigilar(this.monitor, TEMAS_TAREAS_EMIFAST[tarea], async () => {
        if (tarea === 'retorno') await this.retornoDiario(ahora);
        else await this.sincronizacionProgramada(ahora);
      });
    } finally {
      if (!this.colas.tareasPeriodicasEnPlataforma) {
        const programada = new Date(carga?.programada_para ?? ahora.toISOString());
        await this.programar(tarea, programada > ahora ? programada : ahora).catch(
          (error: unknown) => {
            this.logger.error('No se pudo programar la siguiente tarea de Emifast.', error);
          },
        );
      }
    }
  }

  private async programar(tarea: TareaEmifast, desde: Date): Promise<void> {
    const cuando =
      tarea === 'retorno' ? siguienteRetornoDiario(desde) : siguienteSincronizacion(desde);
    const programada_para = cuando.toISOString();
    const tema = TEMAS_TAREAS_EMIFAST[tarea];
    await this.colas.encolar(tema, { programada_para } satisfies CargaSincronizacionEmifast, {
      claveIdempotencia: `${tema}:${programada_para}`,
      retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      periodica: true,
    });
  }

  // ── Tareas programadas ──────────────────────────────────────────────────────

  /** Cada 6 horas (RN-INT-14, CP-EMI-11): una sincronización por integración conectada. */
  async sincronizacionProgramada(
    ahora: Date,
    integracionIds?: readonly string[],
  ): Promise<ResumenSincronizacion[]> {
    const salida: ResumenSincronizacion[] = [];
    for (const i of await this.activas(ahora, integracionIds)) {
      salida.push(await this.ejecutar(i, 'programada', ahora, false));
    }
    return salida;
  }

  /** 23:59 de Lima (RN-INT-13, CP-EMI-09): certificados pendientes y cumplimiento de cada empresa. */
  async retornoDiario(
    ahora: Date,
    integracionIds?: readonly string[],
  ): Promise<ResumenSincronizacion[]> {
    const salida: ResumenSincronizacion[] = [];
    for (const i of await this.activas(ahora, integracionIds)) {
      salida.push(await this.ejecutar(i, 'programada', ahora, true));
    }
    return salida;
  }

  /** Integraciones conectadas; `ids` limita la corrida (tarea-emifast, pruebas). */
  private async activas(
    ahora: Date,
    ids: readonly string[] | undefined,
  ): Promise<IntegracionEmifast[]> {
    const todas = await this.integraciones.activas(ahora);
    return ids === undefined || ids.length === 0 ? todas : todas.filter((i) => ids.includes(i.id));
  }

  // ── «Sincronizar ahora» (POST /integraciones/emifast/sincronizar) ───────────

  /** RN-INT-14 (CP-EMI-10): máximo 1 cada 10 minutos; antes, 429 LIMITE con Retry-After. */
  async manual(aseguradoraId: string | undefined): Promise<ResumenSincronizacion> {
    const ahora = this.reloj.ahora();
    const integracion = await this.elegir(aseguradoraId, ahora);
    if (!integracion.activa) {
      throw conflicto('Activa la integración Emifast para sincronizar.');
    }
    // Un candado por integración: dos pulsaciones a la vez no crean dos sincronizaciones.
    const id = await this.bd.conSistema(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`emifast-manual:${integracion.id}`}))`;
      const ultima = await tx.sincronizacionEmifast.findFirst({
        where: { integracion_id: integracion.id, origen: 'manual' },
        orderBy: { inicio: 'desc' },
        select: { inicio: true },
      });
      const espera = esperaParaSincronizar(ultima?.inicio ?? null, ahora);
      if (espera > 0) {
        throw new ErrorApi(
          'LIMITE',
          MENSAJES_EMIFAST.sincronizarLimite,
          HttpStatus.TOO_MANY_REQUESTS,
          undefined,
          { 'Retry-After': String(espera) },
        );
      }
      const s = await tx.sincronizacionEmifast.create({
        data: {
          integracion_id: integracion.id,
          origen: 'manual',
          estado: 'procesando',
          inicio: ahora,
        },
        select: { id: true },
      });
      return s.id;
    });
    return this.ejecutar(integracion, 'manual', ahora, false, id);
  }

  /** La Emifast de la aseguradora; sin aseguradora, la única que hay. */
  private async elegir(
    aseguradoraId: string | undefined,
    ahora: Date,
  ): Promise<IntegracionEmifast> {
    const filas = await this.bd.conSistema((tx) =>
      tx.integracion.findMany({
        where: {
          tipo: 'emifast',
          aseguradora_id: aseguradoraId ?? { not: null },
        },
        select: { id: true },
        take: 2,
      }),
    );
    if (filas.length === 0) throw noEncontrado();
    if (filas.length > 1) {
      throw errorValidacion([
        { campo: 'aseguradora_id', codigo: 'RN-INT-01', mensaje: 'Elige la aseguradora.' },
      ]);
    }
    const i = await this.integraciones.porId((filas[0] as { id: string }).id, ahora);
    if (i === null) throw noEncontrado();
    return i;
  }

  // ── Una corrida ─────────────────────────────────────────────────────────────

  private async ejecutar(
    i: IntegracionEmifast,
    origen: 'programada' | 'manual',
    ahora: Date,
    conCumplimiento: boolean,
    idExistente?: string,
  ): Promise<ResumenSincronizacion> {
    const llamada: LlamadaEmifast = {
      integracionId: i.id,
      aseguradoraId: i.aseguradoraId,
      idempotencyKey: null,
    };
    const contexto = contextoEmifast(llamada);
    const id =
      idExistente ??
      (
        await this.bd.conContexto(contexto, (tx) =>
          tx.sincronizacionEmifast.create({
            data: { integracion_id: i.id, origen, estado: 'procesando', inicio: ahora },
            select: { id: true },
          }),
        )
      ).id;
    let resueltos = 0;
    let fallos = 0;
    let enviados = 0;
    let empresas = 0;
    try {
      // 1. Reprocesa los registros con error de las filas (RN-INT-15).
      const pendientes = await this.bd.conContexto(contexto, (tx) =>
        tx.sincronizacionError.findMany({
          where: { resuelto: false, entidad: { in: ['trabajador', 'baja'] } },
          orderBy: { creado_en: 'asc' },
          select: { id: true, entidad: true, referencia: true },
        }),
      );
      for (const e of pendientes) {
        if (await this.lotes.reprocesarError(llamada, e)) resueltos += 1;
      }
      // 2. Retornos pendientes (RN-INT-13).
      const certificados = await this.enviarCertificados(i, contexto, id, ahora);
      enviados += certificados.enviados;
      fallos += certificados.fallos;
      resueltos += certificados.resueltos;
      const cumplimiento = await this.enviarCumplimiento(i, contexto, id, ahora, conCumplimiento);
      empresas += cumplimiento.empresas;
      fallos += cumplimiento.fallos;
      resueltos += cumplimiento.resueltos;
      await this.bd.conContexto(contexto, (tx) =>
        tx.sincronizacionEmifast.update({
          where: { id },
          data: {
            estado: 'lista',
            fin: this.reloj.ahora(),
            empresas,
            certificados_enviados: enviados,
            errores: fallos,
          },
        }),
      );
    } catch (error) {
      this.logger.error(
        `La sincronización ${id} de Emifast falló.`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.bd.conContexto(contexto, (tx) =>
        tx.sincronizacionEmifast.update({
          where: { id },
          data: { estado: 'fallida', fin: this.reloj.ahora(), errores: fallos + 1 },
        }),
      );
      if (origen === 'manual') throw error;
    }
    if (fallos > 0) {
      await this.lotes.marcarRequiereRevision(i.id, {
        tipo: 'sincronizacion',
        id,
        errores: fallos,
      });
    }
    const s = await this.bd.conContexto(contexto, (tx) =>
      tx.sincronizacionEmifast.findUniqueOrThrow({ where: { id } }),
    );
    return { ...aResumen(s), resueltos };
  }

  /** Certificados pendientes de las empresas de origen emifast, uno por empresa (RN-INT-13). */
  private async enviarCertificados(
    i: IntegracionEmifast,
    contexto: ReturnType<typeof contextoEmifast>,
    sincronizacionId: string,
    ahora: Date,
  ): Promise<{ enviados: number; fallos: number; resueltos: number }> {
    if (i.flujos.get('emifast.certificados_retorno') === false) {
      return { enviados: 0, fallos: 0, resueltos: 0 };
    }
    if (i.webhookUrl === null || i.secreto === null)
      return { enviados: 0, fallos: 0, resueltos: 0 };
    const url = i.webhookUrl;
    const secreto = i.secreto;
    const pendientes = await this.bd.conContexto(contexto, (tx) =>
      tx.certificado.findMany({
        where: {
          emifast_enviado_en: null,
          estado: { not: 'revocado' },
          empresa: { origen: 'emifast', aseguradora_id: i.aseguradoraId, eliminado_en: null },
        },
        orderBy: [{ emitido_en: 'asc' }, { codigo: 'asc' }],
        select: {
          id: true,
          codigo: true,
          nota: true,
          emitido_en: true,
          vence_en: true,
          empresa: { select: { id: true, ruc: true, emifast_id: true } },
          usuario: { select: { tipo_documento: true, nro_documento: true } },
          curso: { select: { codigo: true, titulo: true } },
        },
      }),
    );
    const porEmpresa = new Map<string, typeof pendientes>();
    for (const c of pendientes) {
      porEmpresa.set(c.empresa.id, [...(porEmpresa.get(c.empresa.id) ?? []), c]);
    }
    let enviados = 0;
    let fallos = 0;
    let resueltos = 0;
    for (const lista of porEmpresa.values()) {
      const empresa = (lista[0] as (typeof pendientes)[number]).empresa;
      const ids = lista.map((c) => c.id);
      const r = await this.cliente.enviar({
        url,
        secreto,
        evento: 'certificados.emitidos',
        idempotencyKey: uuidDe(`certificados:${ids.join(',')}`),
        datos: {
          empresa: { ruc: empresa.ruc, emifast_id: empresa.emifast_id },
          certificados: lista.map((c) => ({
            codigo: c.codigo,
            tipo_documento: c.usuario.tipo_documento,
            nro_documento: c.usuario.nro_documento,
            curso_codigo: c.curso.codigo,
            curso: c.curso.titulo,
            nota: Number(c.nota.toString()),
            emitido_en: dia(c.emitido_en),
            vence_en: dia(c.vence_en),
          })),
        },
      });
      await this.bd.conContexto(contexto, async (tx) => {
        if (r.ok) {
          // Se marca solo con 2xx (RN-INT-13).
          await tx.certificado.updateMany({
            where: { id: { in: ids } },
            data: { emifast_enviado_en: ahora },
          });
          const cerrados = await tx.sincronizacionError.updateMany({
            where: { resuelto: false, entidad: 'certificado', referencia: { in: ids } },
            data: { resuelto: true },
          });
          resueltos += cerrados.count;
          enviados += ids.length;
        } else {
          fallos += await registrarFallos(
            tx,
            sincronizacionId,
            'certificado',
            lista.map((c) => ({ referencia: c.id, mensaje: `${c.codigo}: ${r.detalle}` })),
          );
        }
      });
    }
    return { enviados, fallos, resueltos };
  }

  /**
   * % de cumplimiento SST por empresa (RN-INT-13, RN-REP-04): completo, una vez por día y empresa.
   * Fuera del retorno diario solo se reenvían los que fallaron.
   */
  private async enviarCumplimiento(
    i: IntegracionEmifast,
    contexto: ReturnType<typeof contextoEmifast>,
    sincronizacionId: string,
    ahora: Date,
    todos: boolean,
  ): Promise<{ empresas: number; fallos: number; resueltos: number }> {
    if (i.flujos.get('emifast.cumplimiento_retorno') === false) {
      return { empresas: 0, fallos: 0, resueltos: 0 };
    }
    if (i.webhookUrl === null || i.secreto === null)
      return { empresas: 0, fallos: 0, resueltos: 0 };
    const url = i.webhookUrl;
    const secreto = i.secreto;
    const empresaIds = await this.bd.conContexto(contexto, async (tx) => {
      if (todos) {
        const e = await tx.empresa.findMany({
          where: {
            origen: 'emifast',
            aseguradora_id: i.aseguradoraId,
            estado: 'activa',
            eliminado_en: null,
          },
          orderBy: { ruc: 'asc' },
          select: { id: true },
        });
        return e.map((x) => x.id);
      }
      const errores = await tx.sincronizacionError.findMany({
        where: { resuelto: false, entidad: 'cumplimiento' },
        select: { referencia: true },
      });
      return [...new Set(errores.map((x) => x.referencia.split(':')[0] ?? ''))].filter(
        (x) => x !== '',
      );
    });
    let empresas = 0;
    let fallos = 0;
    let resueltos = 0;
    for (const empresaId of empresaIds) {
      const c = await this.empresas.cumplimientoDe(contexto, { id: empresaId }, ahora);
      if (c === null) continue;
      const r = await this.cliente.enviar({
        url,
        secreto,
        evento: 'cumplimiento.actualizado',
        idempotencyKey: uuidDe(`cumplimiento:${empresaId}:${c.fecha}`),
        datos: { ...c },
      });
      await this.bd.conContexto(contexto, async (tx) => {
        if (r.ok) {
          empresas += 1;
          const cerrados = await tx.sincronizacionError.updateMany({
            where: {
              resuelto: false,
              entidad: 'cumplimiento',
              referencia: { startsWith: `${empresaId}:` },
            },
            data: { resuelto: true },
          });
          resueltos += cerrados.count;
        } else {
          fallos += await registrarFallos(tx, sincronizacionId, 'cumplimiento', [
            { referencia: `${empresaId}:${c.fecha}`, mensaje: `${c.ruc}: ${r.detalle}` },
          ]);
        }
      });
    }
    return { empresas, fallos, resueltos };
  }

  // ── GET /integraciones/emifast/sincronizaciones (RN-INT-15) ─────────────────

  async historial(aseguradoraId: string | undefined): Promise<SincronizacionHistorial[]> {
    const i = await this.elegir(aseguradoraId, this.reloj.ahora());
    return this.bd.conSistema(async (tx) => {
      const filas = await tx.sincronizacionEmifast.findMany({
        where: { integracion_id: i.id },
        orderBy: [{ inicio: 'desc' }, { id: 'desc' }],
        take: 20,
        include: {
          errores_registros: {
            orderBy: { creado_en: 'asc' },
            take: 50,
            select: { entidad: true, referencia: true, mensaje: true, resuelto: true },
          },
        },
      });
      return filas.map((s) => ({ ...aResumenBase(s), detalle_errores: s.errores_registros }));
    });
  }
}

/** Un error por referencia: si ya hay uno sin resolver, no se repite. */
async function registrarFallos(
  tx: TransaccionPrisma,
  sincronizacionId: string,
  entidad: 'certificado' | 'cumplimiento',
  fallos: { referencia: string; mensaje: string }[],
): Promise<number> {
  for (const f of fallos) {
    const hay = await tx.sincronizacionError.count({
      where: { resuelto: false, entidad, referencia: f.referencia },
    });
    if (hay > 0) continue;
    await tx.sincronizacionError.create({
      data: {
        sincronizacion_id: sincronizacionId,
        entidad,
        referencia: f.referencia.slice(0, 80),
        mensaje: f.mensaje.slice(0, 300),
      },
    });
  }
  // Cuenta los fallos de esta corrida, aunque su error ya estuviera abierto.
  return fallos.length;
}

type FilaSincronizacion = {
  id: string;
  integracion_id: string;
  origen: 'programada' | 'manual' | 'webhook';
  estado: 'pendiente' | 'procesando' | 'lista' | 'fallida';
  inicio: Date;
  fin: Date | null;
  empresas: number;
  altas: number;
  bajas: number;
  certificados_enviados: number;
  errores: number;
};

function aResumenBase(s: FilaSincronizacion): Omit<ResumenSincronizacion, 'resueltos'> {
  return {
    id: s.id,
    integracion_id: s.integracion_id,
    origen: s.origen,
    estado: s.estado,
    inicio: s.inicio.toISOString(),
    fin: s.fin?.toISOString() ?? null,
    empresas: s.empresas,
    altas: s.altas,
    bajas: s.bajas,
    certificados_enviados: s.certificados_enviados,
    errores: s.errores,
  };
}

const aResumen = (s: FilaSincronizacion): Omit<ResumenSincronizacion, 'resueltos'> =>
  aResumenBase(s);
