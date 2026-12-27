import { randomUUID } from 'node:crypto';
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { type ContextoRls, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  diaDeLima,
  ESTADOS_ABIERTOS,
  type ErrorFilaEmifast,
  estadoFinalLote,
  type EstadoLoteEmifast,
  MAXIMO_LOTE_EMIFAST,
  MENSAJES_EMIFAST,
  MENSAJES_FILA,
  rucValido,
  MENSAJE_RUC_INVALIDO,
  transicionIntegracionValida,
  transicionLoteValida,
  transicionUsuario,
  validarBajaEmifast,
  validarFilaEmifast,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { requestIdActual } from '../../comun/contexto-solicitud.js';
import { encolarTrasConfirmar } from '../../comun/encolar-tras-confirmar.js';
import { ErrorApi } from '../../comun/error-api.js';
import { conflicto, errorValidacion, esViolacionUnica } from '../../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import { ServicioAlertas } from '../../observabilidad/alertas.service.js';
import { MatriculaRutasService } from '../../rutas/matricula-rutas.service.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../../notificaciones/notificaciones.service.js';
import { AvisosEmifast, type InvitacionPendiente } from './avisos-emifast.js';
import { CLIENTE_EMIFAST, type ClienteEmifast } from './cliente-emifast.js';
import {
  type ClaveFlujoEmifast,
  contextoEmifast,
  IntegracionesEmifast,
  type LlamadaEmifast,
} from './integracion-emifast.js';
import {
  type ContextoPlanilla,
  cursoBaseDe,
  procesarFilaAislada,
  recontarPlanilla,
  type ResultadoFila,
} from './planilla-emifast.js';

/** Cola del proceso de la planilla (RN-INT-11). Su consumidor de Vercel: consumidores-vercel.ts. */
export const TEMA_LOTES_EMIFAST = 'emifast-lotes';

export interface CargaLoteEmifast {
  lote_id: string;
  integracion_id: string;
  aseguradora_id: string;
  /** T-167 (#614): lote de una planilla cargada por Excel (RN-INT-21). */
  origen?: 'excel';
  /** Lotes del mismo Excel que faltan: se procesan uno tras otro, para no crear puestos repetidos. */
  siguientes?: string[];
}

/** Filas por transacción: un lote de 1,000 no corre en una sola. */
const FILAS_POR_TRANSACCION = 50;
const TIEMPO_TRANSACCION_MS = 120_000;

export interface ResultadoLoteDto {
  lote_id: string;
  tipo: 'empresa' | 'trabajadores' | 'bajas';
  estado: EstadoLoteEmifast;
  recibidos: number;
  creados: number;
  actualizados: number;
  matriculas: number;
  errores: ErrorFilaEmifast[];
}

/** Error guardado en lote_emifast.errores (con el id de su sincronizacion_error, que no sale). */
type ErrorGuardado = ErrorFilaEmifast & { error_id?: string };

export const clavePayload = (integracionId: string, loteId: string): string =>
  `emifast/${integracionId}/lotes/${loteId}.json`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const errorEmpresaNoExiste = (): ErrorApi =>
  new ErrorApi('EMPRESA_NO_EXISTE', MENSAJES_EMIFAST.empresaNoExiste, HttpStatus.NOT_FOUND);
export const errorPolizaNoExiste = (): ErrorApi =>
  new ErrorApi('POLIZA_NO_EXISTE', MENSAJES_EMIFAST.polizaNoExiste, HttpStatus.NOT_FOUND);

export function exigirRuc(ruc: string): void {
  if (!rucValido(ruc)) {
    throw errorValidacion([{ campo: 'ruc', codigo: 'RN-ORG-01', mensaje: MENSAJE_RUC_INVALIDO }]);
  }
}

/** Referencia de sincronizacion_error de una fila: «<lote>:<fila>:<documento>» (≤ 80). */
export const referenciaFila = (loteId: string, fila: number, doc: string): string =>
  `${loteId}:${String(fila)}:${doc}`.slice(0, 80);

export function leerReferenciaFila(ref: string): { loteId: string; fila: number } | null {
  const [loteId, fila] = ref.split(':');
  if (loteId === undefined || !UUID.test(loteId) || fila === undefined || !/^\d+$/.test(fila)) {
    return null;
  }
  return { loteId, fila: Number(fila) };
}

const nombreCompleto = (t: { nombres: string; apellido_paterno: string }): string =>
  `${t.nombres} ${t.apellido_paterno}`;

const mensajeError = (e: ErrorFilaEmifast, nombre: string | null): string =>
  `${e.codigo}: ${e.mensaje}${nombre === null ? '' : ` · ${nombre}`}`.slice(0, 300);

/**
 * Lotes de Emifast (03 §4.14 lote_emifast; 08 · Lote Emifast): la planilla de trabajadores
 * (RN-INT-11, en cola), las bajas (RN-INT-12) y el resultado de cada lote (RN-INT-15). Idempotency-Key
 * por lote: el mismo envío devuelve la misma respuesta y no duplica nada (RN-INT-17).
 */
@Injectable()
export class LotesEmifastService implements OnModuleInit {
  private readonly logger = new Logger(LotesEmifastService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly integraciones: IntegracionesEmifast,
    private readonly avisos: AvisosEmifast,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(CLIENTE_EMIFAST) private readonly cliente: ClienteEmifast,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
    private readonly rutas: MatriculaRutasService,
    // T-61 (#380): alerta al equipo NOVIT cuando la integración pasa a requiere_revision.
    @Optional() private readonly alertas?: ServicioAlertas,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<CargaLoteEmifast>(TEMA_LOTES_EMIFAST, async (carga) => {
      await this.procesarLote(carga);
      const [siguiente, ...siguientes] = carga.siguientes ?? [];
      if (siguiente !== undefined)
        await this.encolarLote({ ...carga, lote_id: siguiente, siguientes });
    });
  }

  private encolarLote(carga: CargaLoteEmifast) {
    return this.colas.encolar(TEMA_LOTES_EMIFAST, carga, {
      claveIdempotencia: `emifast-lote-${carga.lote_id}`,
    });
  }

  /**
   * T-167 (#614): encola los lotes de un Excel ya registrados, en cadena. Repetirlo no duplica nada: un
   * lote terminado no se vuelve a procesar.
   */
  async encolarEnCadena(llamada: LlamadaEmifast, loteIds: readonly string[]): Promise<void> {
    const [primero, ...siguientes] = loteIds;
    if (primero === undefined) return;
    await this.encolarLote({
      lote_id: primero,
      integracion_id: llamada.integracionId,
      aseguradora_id: llamada.aseguradoraId,
      origen: 'excel',
      siguientes,
    });
  }

  /** Un flujo de entrada desactivado en la consola no acepta envíos (RN-INT-01, RN-INT-04). */
  async exigirFlujo(llamada: LlamadaEmifast, clave: ClaveFlujoEmifast): Promise<void> {
    // RN-INT-21 (T-167 #614): la carga por Excel es el respaldo de Emifast; un flujo apagado no la frena.
    if (llamada.excel !== undefined) return;
    const i = await this.integraciones.porId(llamada.integracionId, this.reloj.ahora());
    if (i === null || i.flujos.get(clave) === false) {
      throw conflicto(MENSAJES_EMIFAST.flujoDesactivado);
    }
  }

  // ── Idempotencia (RN-INT-17) ───────────────────────────────────────────────

  /**
   * Lote ya recibido con esta Idempotency-Key. Si la clave es de otro envío (otro tipo, otra empresa
   * u otro cuerpo) responde 409. Un lote de otra integración no se ve (RLS): su clave choca al guardar.
   */
  async loteRepetido(
    llamada: LlamadaEmifast,
    tipo: 'empresa' | 'trabajadores' | 'bajas',
    cuerpo: Buffer,
    empresaId: string | null,
  ): Promise<{ id: string; estado: EstadoLoteEmifast } | null> {
    const clave = llamada.idempotencyKey;
    if (clave === null) return null;
    const lote = await this.bd.conContexto(contextoEmifast(llamada), (tx) =>
      tx.loteEmifast.findUnique({
        where: { idempotency_key: clave },
        select: { id: true, tipo: true, estado: true, empresa_id: true, payload_key: true },
      }),
    );
    if (lote === null) return null;
    const guardado = await this.almacen.leer(lote.payload_key);
    if (
      lote.tipo !== tipo ||
      (empresaId !== null && lote.empresa_id !== empresaId) ||
      guardado === null ||
      !guardado.equals(cuerpo)
    ) {
      throw conflicto(MENSAJES_EMIFAST.idempotencyKeyUsada);
    }
    return { id: lote.id, estado: lote.estado };
  }

  /** Empresa por RUC en el alcance de la integración (su aseguradora). */
  async empresaPorRuc(
    tx: TransaccionPrisma,
    ruc: string,
  ): Promise<{ id: string; aseguradora_id: string; razon_social: string; ruc: string } | null> {
    const e = await tx.empresa.findFirst({
      where: { ruc, eliminado_en: null },
      select: { id: true, aseguradora_id: true, razon_social: true },
    });
    return e === null ? null : { ...e, ruc };
  }

  // ── POST /emifast/empresas/{ruc}/trabajadores (RN-INT-11, RN-INT-18, RN-INT-20) ──

  async recibirTrabajadores(
    llamada: LlamadaEmifast,
    ruc: string,
    cuerpoCrudo: Buffer,
    cuerpo: unknown,
  ): Promise<{ lote_id: string; recibidos: number }> {
    await this.exigirFlujo(llamada, 'emifast.trabajadores_entrada');
    exigirRuc(ruc);
    const c = (typeof cuerpo === 'object' && cuerpo !== null ? cuerpo : {}) as {
      poliza_numero?: unknown;
      trabajadores?: unknown;
    };
    const filas = Array.isArray(c.trabajadores) ? (c.trabajadores as unknown[]) : null;
    // RN-INT-18: más de 1,000 → 413, sin crear nada.
    if (filas !== null && filas.length > MAXIMO_LOTE_EMIFAST) {
      throw new ErrorApi(
        'ARCHIVO_GRANDE',
        MENSAJES_EMIFAST.loteGrande,
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    const poliza = typeof c.poliza_numero === 'string' ? c.poliza_numero.trim() : '';
    const campos = [
      ...(poliza === '' || poliza.length > 30
        ? [
            {
              campo: 'poliza_numero',
              codigo: 'RN-INT-11',
              mensaje: MENSAJES_EMIFAST.polizaObligatoria,
            },
          ]
        : []),
      ...(filas === null || filas.length === 0
        ? [{ campo: 'trabajadores', codigo: 'RN-INT-18', mensaje: MENSAJES_EMIFAST.loteVacio }]
        : []),
    ];
    if (campos.length > 0) throw errorValidacion(campos);
    const recibidos = (filas as unknown[]).length;

    const repetido = await this.loteRepetido(llamada, 'trabajadores', cuerpoCrudo, null);
    if (repetido !== null) return { lote_id: repetido.id, recibidos };

    const contexto = contextoEmifast(llamada);
    const loteId = randomUUID();
    const payloadKey = clavePayload(llamada.integracionId, loteId);
    // RN-INT-20 y RN-INT-11: sin empresa o sin póliza no se crea nada (CP-EMI-06, CP-EMI-12).
    const destino = await this.bd.conContexto(contexto, async (tx) => {
      const empresa = await this.empresaPorRuc(tx, ruc);
      if (empresa === null) throw errorEmpresaNoExiste();
      const p = await tx.polizaSctr.findFirst({
        where: { numero: poliza, empresa_id: empresa.id },
        select: { id: true },
      });
      if (p === null) throw errorPolizaNoExiste();
      return { empresaId: empresa.id, polizaId: p.id };
    });
    await this.almacen.guardar(payloadKey, cuerpoCrudo, 'application/json');
    try {
      await this.bd.conContexto(contexto, (tx) =>
        tx.loteEmifast.create({
          data: {
            id: loteId,
            integracion_id: llamada.integracionId,
            empresa_id: destino.empresaId,
            poliza_id: destino.polizaId,
            idempotency_key: llamada.idempotencyKey ?? randomUUID(),
            tipo: 'trabajadores',
            estado: 'recibido',
            recibidos,
            payload_key: payloadKey,
          },
        }),
      );
    } catch (e) {
      await this.almacen.eliminar(payloadKey);
      if (!esViolacionUnica(e)) throw e;
      // Dos envíos simultáneos con la misma clave, o la clave de otra integración.
      const otro = await this.loteRepetido(llamada, 'trabajadores', cuerpoCrudo, null);
      if (otro === null) throw conflicto(MENSAJES_EMIFAST.idempotencyKeyUsada);
      return { lote_id: otro.id, recibidos };
    }
    // Los lotes de un Excel se encolan juntos al final (encolarEnCadena).
    if (llamada.excel !== undefined) return { lote_id: loteId, recibidos };
    await encolarTrasConfirmar(
      () =>
        this.encolarLote({
          lote_id: loteId,
          integracion_id: llamada.integracionId,
          aseguradora_id: llamada.aseguradoraId,
        }),
      async () => {
        await this.bd.conContexto(contexto, (tx) =>
          tx.loteEmifast.delete({ where: { id: loteId } }),
        );
        await this.almacen.eliminar(payloadKey);
      },
      this.logger,
      `el lote de Emifast ${loteId}`,
    );
    return { lote_id: loteId, recibidos };
  }

  /** Proceso en cola del lote de trabajadores (08: recibido → procesando → procesado[_con_errores]). */
  async procesarLote(carga: CargaLoteEmifast): Promise<void> {
    const llamada = {
      integracionId: carga.integracion_id,
      aseguradoraId: carga.aseguradora_id,
      idempotencyKey: null,
    };
    const porExcel = carga.origen === 'excel';
    const contexto = contextoEmifast(llamada);
    const ahora = this.reloj.ahora();
    const lote = await this.bd.conContexto(contexto, async (tx) => {
      const l = await tx.loteEmifast.findUnique({
        where: { id: carga.lote_id },
        select: {
          id: true,
          estado: true,
          tipo: true,
          empresa_id: true,
          poliza_id: true,
          payload_key: true,
          creado_en: true,
        },
      });
      if (l === null || l.tipo !== 'trabajadores') return null;
      if (l.estado === 'recibido') {
        if (!transicionLoteValida('recibido', 'procesando')) return null;
        await tx.loteEmifast.update({ where: { id: l.id }, data: { estado: 'procesando' } });
        return { ...l, estado: 'procesando' as const };
      }
      return l;
    });
    // Ya terminado (entrega repetida): no se vuelve a procesar.
    if (lote === null || lote.estado !== 'procesando') return;
    if (lote.empresa_id === null || lote.poliza_id === null) return;
    const payload = await this.almacen.leer(lote.payload_key);
    const filas = payload === null ? [] : filasDe(payload);

    const c = await this.contextoPlanilla(contexto, {
      empresaId: lote.empresa_id,
      polizaId: lote.poliza_id,
      loteId: lote.id,
      aseguradoraId: carga.aseguradora_id,
      ahora,
    });
    const errores: ErrorGuardado[] = [];
    const resultados: { fila: number; r: ResultadoFila }[] = [];
    const vistos = new Set<string>();
    let creados = 0;
    let actualizados = 0;
    let matriculas = 0;
    const invitaciones: InvitacionPendiente[] = [];
    for (let i = 0; i < filas.length; i += FILAS_POR_TRANSACCION) {
      const tramo = filas.slice(i, i + FILAS_POR_TRANSACCION);
      const salida = await this.bd.conContexto(
        contexto,
        async (tx) => {
          const res: { fila: number; r: ResultadoFila | null; repetido: string | null }[] = [];
          for (const [j, fila] of tramo.entries()) {
            const numero = i + j + 1;
            const v = validarFilaEmifast(fila);
            if (v.ok) {
              const llave = `${v.valor.tipo_documento}:${v.valor.nro_documento}`;
              if (vistos.has(llave)) {
                res.push({ fila: numero, r: null, repetido: v.nro_documento });
                continue;
              }
              vistos.add(llave);
            }
            res.push({ fila: numero, r: await procesarFilaAislada(tx, c, fila), repetido: null });
          }
          return res;
        },
        { timeout: TIEMPO_TRANSACCION_MS },
      );
      for (const s of salida) {
        if (s.r === null) {
          errores.push({
            fila: s.fila,
            nro_documento: s.repetido ?? '',
            codigo: 'DOCUMENTO_REPETIDO',
            mensaje: MENSAJES_FILA.DOCUMENTO_REPETIDO,
          });
          continue;
        }
        resultados.push({ fila: s.fila, r: s.r });
        if (s.r.creado) creados += 1;
        if (s.r.actualizado) actualizados += 1;
        matriculas += s.r.matriculas;
        await this.rutas.avisarTrasConfirmar(s.r.corridasRuta);
        if (s.r.invitacion !== null) invitaciones.push(s.r.invitacion);
        for (const e of s.r.errores) errores.push({ fila: s.fila, ...e });
      }
    }

    // Invitaciones antes de cerrar el lote: si el proceso se corta, el reintento las envía.
    const pendientes = await this.invitacionesDelLote(
      contexto,
      lote.id,
      lote.creado_en,
      invitaciones,
    );
    for (const p of pendientes) {
      await this.avisos.invitacion(
        contexto,
        `emifast-lote:${lote.id}:invitacion:${p.usuarioId}`,
        p,
      );
    }

    const estado = estadoFinalLote(errores.length);
    const guardados = await this.bd.conContexto(
      contexto,
      async (tx) => {
        await recontarPlanilla(tx, c.polizaId);
        // RN-INT-21: un Excel no es una sincronización de Emifast; sus errores van en su propio Excel.
        const sincronizacion = porExcel
          ? null
          : await tx.sincronizacionEmifast.create({
              data: {
                integracion_id: llamada.integracionId,
                origen: 'webhook',
                estado: 'lista',
                empresas: 1,
                altas: creados,
                errores: errores.length,
                inicio: lote.creado_en,
                fin: this.reloj.ahora(),
              },
              select: { id: true },
            });
        // RN-INT-15 (P-121 #220): un envío nuevo cierra el error anterior de ese documento.
        await this.cerrarErroresAnteriores(
          tx,
          resultados.flatMap(({ r }) =>
            r.trabajador === null
              ? []
              : [{ doc: r.trabajador.nro_documento, nombre: nombreCompleto(r.trabajador) }],
          ),
        );
        const nombres = new Map(
          resultados.map(({ fila, r }) => [
            fila,
            r.trabajador === null ? nombreDeFila(filas[fila - 1]) : nombreCompleto(r.trabajador),
          ]),
        );
        const conId: ErrorGuardado[] = [];
        for (const e of errores) {
          if (sincronizacion === null) {
            conId.push(e);
            continue;
          }
          const fila = await tx.sincronizacionError.create({
            data: {
              sincronizacion_id: sincronizacion.id,
              entidad: 'trabajador',
              referencia: referenciaFila(lote.id, e.fila, e.nro_documento),
              mensaje: mensajeError(e, nombres.get(e.fila) ?? nombreDeFila(filas[e.fila - 1])),
            },
            select: { id: true },
          });
          conId.push({ ...e, error_id: fila.id });
        }
        if (!transicionLoteValida('procesando', estado)) throw new Error('Transición de lote.');
        await tx.loteEmifast.update({
          where: { id: lote.id },
          data: {
            estado,
            creados,
            actualizados,
            matriculas,
            errores: conId as never,
          },
        });
        return conId;
      },
      { timeout: TIEMPO_TRANSACCION_MS },
    );
    // RN-INT-21: ni requiere_revision ni lote.procesado; Emifast no envió este lote.
    if (porExcel) return;
    if (guardados.length > 0) {
      await this.marcarRequiereRevision(llamada.integracionId, {
        tipo: 'planilla',
        id: lote.id,
        errores: guardados.length,
      });
    }
    await this.webhookLote(llamada, {
      lote_id: lote.id,
      tipo: 'trabajadores',
      estado,
      recibidos: filas.length,
      creados,
      actualizados,
      matriculas,
      errores: guardados.map(sinId),
    });
  }

  async contextoPlanilla(
    contexto: ContextoRls,
    d: { empresaId: string; polizaId: string; loteId: string; aseguradoraId: string; ahora: Date },
  ): Promise<ContextoPlanilla> {
    const { cursoBase, rol } = await this.bd.conContexto(contexto, async (tx) => ({
      cursoBase: await cursoBaseDe(tx, d.aseguradoraId),
      rol: await tx.rol.findFirstOrThrow({
        where: { clave: 'trabajador', empresa_id: null },
        select: { id: true },
      }),
    }));
    return {
      contexto,
      empresaId: d.empresaId,
      polizaId: d.polizaId,
      loteId: d.loteId,
      hoy: diaDeLima(d.ahora),
      ahora: d.ahora,
      cursoBase,
      sedes: new Map(),
      puestos: new Map(),
      cursos: new Map(),
      rolTrabajador: rol.id,
      rutas: this.rutas,
    };
  }

  /**
   * Invitaciones del lote: las emitidas ahora y, en un reintento, las de quienes el lote creó como
   * invitados (su primera pasada no llegó a enviarlas). AvisosEmifast no repite las ya enviadas.
   */
  private async invitacionesDelLote(
    contexto: ContextoRls,
    loteId: string,
    creadoEn: Date,
    emitidas: InvitacionPendiente[],
  ): Promise<InvitacionPendiente[]> {
    const conToken = new Set(emitidas.map((e) => e.usuarioId));
    const otras = await this.bd.conContexto(contexto, (tx) =>
      tx.planillaTrabajador.findMany({
        where: {
          lote_id: loteId,
          usuario: { estado: 'invitado', origen: 'emifast', creado_en: { gte: creadoEn } },
        },
        select: { usuario: { select: { id: true, empresa_id: true, nombres: true } } },
      }),
    );
    return [
      ...emitidas,
      ...otras
        .filter((o) => !conToken.has(o.usuario.id) && o.usuario.empresa_id !== null)
        .map((o) => ({
          usuarioId: o.usuario.id,
          empresaId: o.usuario.empresa_id as string,
          nombres: o.usuario.nombres,
          invitacion: null,
        })),
    ];
  }

  /** Cierra errores sin resolver de esos documentos o, si el documento era inválido, de ese nombre. */
  async cerrarErroresAnteriores(
    tx: TransaccionPrisma,
    personas: readonly { doc: string; nombre: string }[],
  ): Promise<number> {
    let cerrados = 0;
    for (const p of personas) {
      const r = await tx.sincronizacionError.updateMany({
        where: {
          resuelto: false,
          entidad: 'trabajador',
          OR: [
            { referencia: { endsWith: `:${p.doc}` } },
            { mensaje: { endsWith: ` · ${p.nombre}` } },
          ],
        },
        data: { resuelto: true },
      });
      cerrados += r.count;
    }
    return cerrados;
  }

  /**
   * RN-INT-15: con registros inválidos la integración pasa a requiere_revision (08 · Integración).
   * Al pasar, avisa al equipo NOVIT (T-61 #380); si ya estaba en revisión no repite la alerta.
   * `origen` dice qué lo provocó (planilla, bajas o sincronización), para la alerta.
   */
  async marcarRequiereRevision(
    integracionId: string,
    origen: { tipo: 'planilla' | 'bajas' | 'sincronizacion'; id?: string; errores?: number } = {
      tipo: 'planilla',
    },
  ): Promise<void> {
    const paso = await this.bd.conSistema(async (tx) => {
      const i = await tx.integracion.findUnique({
        where: { id: integracionId },
        select: { estado: true },
      });
      if (i !== null && transicionIntegracionValida(i.estado, 'requiere_revision')) {
        await tx.integracion.update({
          where: { id: integracionId },
          data: { estado: 'requiere_revision' },
        });
        return true;
      }
      return false;
    });
    if (paso && this.alertas !== undefined) {
      await this.alertas.avisar({
        tipo: 'emifast_revision',
        clave: `emifast_revision:${integracionId}`,
        titulo: 'La integración de Emifast pasó a requiere_revision',
        detalle: {
          Integración: integracionId,
          Origen: origen.tipo,
          [origen.tipo === 'sincronizacion' ? 'Sincronización' : 'Lote']: origen.id,
          'Registros con error': origen.errores,
          request_id: requestIdActual(),
          'Qué revisar':
            'Consola › Integraciones › Emifast: errores de sincronización y lotes procesados con errores.',
        },
      });
    }
  }

  /** Webhook lote.procesado (RN-INT-13). Si no llega, Emifast consulta GET /emifast/lotes/{id}. */
  private async webhookLote(llamada: LlamadaEmifast, datos: ResultadoLoteDto): Promise<void> {
    const i = await this.integraciones.porId(llamada.integracionId, this.reloj.ahora());
    if (i === null || i.webhookUrl === null || i.secreto === null) return;
    const r = await this.cliente.enviar({
      url: i.webhookUrl,
      evento: 'lote.procesado',
      idempotencyKey: datos.lote_id,
      datos: { ...datos },
      secreto: i.secreto,
    });
    if (!r.ok) this.logger.warn(`lote.procesado ${datos.lote_id}: ${r.detalle}`);
  }

  // ── GET /emifast/lotes/{id} (RN-INT-15) ────────────────────────────────────

  async obtener(llamada: LlamadaEmifast, id: string): Promise<ResultadoLoteDto> {
    const noExiste = new ErrorApi(
      'NO_ENCONTRADO',
      MENSAJES_EMIFAST.loteNoExiste,
      HttpStatus.NOT_FOUND,
    );
    if (!UUID.test(id)) throw noExiste;
    const lote = await this.bd.conContexto(contextoEmifast(llamada), (tx) =>
      tx.loteEmifast.findUnique({ where: { id } }),
    );
    if (lote === null) throw noExiste;
    return aResultado(lote);
  }

  // ── POST /emifast/empresas/{ruc}/bajas (RN-INT-12, RN-USR-06, RN-USR-09) ───

  async bajas(
    llamada: LlamadaEmifast,
    ruc: string,
    cuerpoCrudo: Buffer,
    cuerpo: unknown,
  ): Promise<ResultadoLoteDto> {
    await this.exigirFlujo(llamada, 'emifast.bajas_entrada');
    exigirRuc(ruc);
    const c = (typeof cuerpo === 'object' && cuerpo !== null ? cuerpo : {}) as {
      trabajadores?: unknown;
    };
    const filas = Array.isArray(c.trabajadores) ? (c.trabajadores as unknown[]) : null;
    if (filas !== null && filas.length > MAXIMO_LOTE_EMIFAST) {
      throw new ErrorApi(
        'ARCHIVO_GRANDE',
        MENSAJES_EMIFAST.loteGrande,
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    if (filas === null || filas.length === 0) {
      throw errorValidacion([
        { campo: 'trabajadores', codigo: 'RN-INT-12', mensaje: MENSAJES_EMIFAST.loteVacio },
      ]);
    }
    const contexto = contextoEmifast(llamada);
    const empresa = await this.bd.conContexto(contexto, (tx) => this.empresaPorRuc(tx, ruc));
    if (empresa === null) throw errorEmpresaNoExiste();

    const repetido = await this.loteRepetido(llamada, 'bajas', cuerpoCrudo, empresa.id);
    if (repetido !== null) return this.obtener(llamada, repetido.id);

    const ahora = this.reloj.ahora();
    const hoy = diaDeLima(ahora);
    const loteId = randomUUID();
    const payloadKey = clavePayload(llamada.integracionId, loteId);
    await this.almacen.guardar(payloadKey, cuerpoCrudo, 'application/json');
    let adminsAntes = 0;
    let resultado: { errores: ErrorGuardado[]; bajas: number; adminDeBaja: boolean };
    try {
      resultado = await this.bd.conContexto(
        contexto,
        async (tx) => {
          await tx.loteEmifast.create({
            data: {
              id: loteId,
              integracion_id: llamada.integracionId,
              empresa_id: empresa.id,
              idempotency_key: llamada.idempotencyKey ?? randomUUID(),
              tipo: 'bajas',
              estado: 'procesando',
              recibidos: filas.length,
              payload_key: payloadKey,
            },
          });
          adminsAntes = await adminsActivos(tx, empresa.id);
          const errores: ErrorGuardado[] = [];
          let bajas = 0;
          let adminDeBaja = false;
          const polizas = new Set<string>();
          for (const [i, fila] of filas.entries()) {
            const r = await this.aplicarBaja(tx, empresa.id, fila, hoy, ahora, polizas);
            if (r.error !== null) errores.push({ fila: i + 1, ...r.error });
            if (r.aplicada) bajas += 1;
            if (r.eraAdmin) adminDeBaja = true;
          }
          for (const p of polizas) await recontarPlanilla(tx, p);
          const sincronizacion = await tx.sincronizacionEmifast.create({
            data: {
              integracion_id: llamada.integracionId,
              origen: 'webhook',
              estado: 'lista',
              empresas: 1,
              bajas,
              errores: errores.length,
              inicio: ahora,
              fin: this.reloj.ahora(),
            },
            select: { id: true },
          });
          const conId: ErrorGuardado[] = [];
          for (const e of errores) {
            const f = await tx.sincronizacionError.create({
              data: {
                sincronizacion_id: sincronizacion.id,
                entidad: 'baja',
                referencia: referenciaFila(loteId, e.fila, e.nro_documento),
                mensaje: mensajeError(e, null),
              },
              select: { id: true },
            });
            conId.push({ ...e, error_id: f.id });
          }
          await tx.loteEmifast.update({
            where: { id: loteId },
            data: {
              estado: estadoFinalLote(errores.length),
              actualizados: bajas,
              errores: conId as never,
            },
          });
          return { errores: conId, bajas, adminDeBaja };
        },
        { timeout: TIEMPO_TRANSACCION_MS },
      );
    } catch (e) {
      await this.almacen.eliminar(payloadKey);
      if (!esViolacionUnica(e)) throw e;
      const otro = await this.loteRepetido(llamada, 'bajas', cuerpoCrudo, empresa.id);
      if (otro === null) throw conflicto(MENSAJES_EMIFAST.idempotencyKeyUsada);
      return this.obtener(llamada, otro.id);
    }
    if (resultado.errores.length > 0) {
      await this.marcarRequiereRevision(llamada.integracionId, {
        tipo: 'bajas',
        errores: resultado.errores.length,
      });
    }
    // RN-INT-12 (decisión #109): la baja se aplica igual; se avisa al admin de la aseguradora y a NOVIT.
    if (resultado.adminDeBaja && adminsAntes > 0) {
      const quedan = await this.bd.conContexto(contexto, (tx) => adminsActivos(tx, empresa.id));
      if (quedan === 0) {
        await this.avisos.empresaSinAdmin({
          clave: `emifast-lote:${loteId}:sin-admin`,
          aseguradoraId: llamada.aseguradoraId,
          empresaId: empresa.id,
          razonSocial: empresa.razon_social,
          ruc: empresa.ruc,
          motivo:
            'Emifast dio de baja al último admin activo de la empresa. Los trabajadores siguen ingresando, pero nadie administra la empresa.',
        });
      }
    }
    return this.obtener(llamada, loteId);
  }

  /** Baja de un trabajador (RN-USR-06): inactivo, sin sesiones ni invitaciones, matrículas cerradas. */
  private async aplicarBaja(
    tx: TransaccionPrisma,
    empresaId: string,
    fila: unknown,
    hoy: Date,
    ahora: Date,
    polizas: Set<string>,
  ): Promise<{
    error: Omit<ErrorFilaEmifast, 'fila'> | null;
    aplicada: boolean;
    eraAdmin: boolean;
  }> {
    const v = validarBajaEmifast(fila);
    if (!v.ok) {
      return {
        error: {
          nro_documento: v.nro_documento,
          codigo: 'DOCUMENTO_INVALIDO',
          mensaje: v.error.mensaje,
        },
        aplicada: false,
        eraAdmin: false,
      };
    }
    const u = await tx.usuario.findFirst({
      where: {
        empresa_id: empresaId,
        tipo_documento: v.valor.tipo_documento,
        nro_documento: v.valor.nro_documento,
        eliminado_en: null,
      },
      select: { id: true, estado: true, roles: { select: { rol: { select: { clave: true } } } } },
    });
    if (u === null) {
      return {
        error: {
          nro_documento: v.nro_documento,
          codigo: 'TRABAJADOR_NO_EXISTE',
          mensaje: MENSAJES_FILA.TRABAJADOR_NO_EXISTE,
        },
        aplicada: false,
        eraAdmin: false,
      };
    }
    // Ya de baja: el mismo pedido no cambia nada.
    if (u.estado === 'inactivo') return { error: null, aplicada: false, eraAdmin: false };
    const t = transicionUsuario(u.estado, 'inactivo');
    if (!t.ok) {
      return {
        error: {
          nro_documento: v.nro_documento,
          codigo: 'FILA_INVALIDA',
          mensaje: t.error.mensaje,
        },
        aplicada: false,
        eraAdmin: false,
      };
    }
    const eraAdmin = u.estado === 'activo' && u.roles.some((r) => r.rol.clave === 'admin_empresa');
    await tx.usuario.update({ where: { id: u.id }, data: { estado: 'inactivo' } });
    await tx.tokenAcceso.updateMany({
      where: { usuario_id: u.id, usado_en: null, anulado_en: null },
      data: { anulado_en: ahora },
    });
    await tx.sesionAcceso.updateMany({
      where: { usuario_id: u.id, revocada_en: null },
      data: { revocada_en: ahora },
    });
    // 08 · Matrícula: las abiertas pasan a cerrado, sin nota (decisión #10). Los certificados quedan.
    await tx.matricula.updateMany({
      where: { usuario_id: u.id, estado: { in: [...ESTADOS_ABIERTOS] } },
      data: { estado: 'cerrado' },
    });
    const planilla = await tx.planillaTrabajador.findMany({
      where: { usuario_id: u.id, baja_en: null },
      select: { id: true, poliza_id: true },
    });
    for (const p of planilla) polizas.add(p.poliza_id);
    await tx.planillaTrabajador.updateMany({
      where: { usuario_id: u.id, baja_en: null },
      data: { baja_en: hoy },
    });
    // RN-ACT-11: la inclusión pendiente de quien se da de baja pasa a descartado.
    await tx.solicitudAcceso.updateMany({
      where: { usuario_id: u.id, inclusion_sctr: { in: ['pendiente', 'enviada_emifast'] } },
      data: { inclusion_sctr: 'descartado' },
    });
    await registrarAuditoria(tx, {
      usuario_id: null,
      empresa_id: empresaId,
      accion: 'usuario.desactivar',
      entidad: 'usuario',
      entidad_id: u.id,
      antes: { estado: u.estado },
      despues: { estado: 'inactivo', origen: 'emifast' },
      ip: null,
    });
    return { error: null, aplicada: true, eraAdmin };
  }

  // ── Reproceso de sincronizacion_error (RN-INT-15, P-121 #220) ───────────────

  /**
   * Vuelve a aplicar la fila desde el cuerpo original del lote. Si pasa, el error queda resuelto;
   * si vuelve a fallar, sigue sin resolver. Devuelve si quedó resuelto.
   */
  async reprocesarError(
    llamada: LlamadaEmifast,
    error: { id: string; entidad: string; referencia: string },
  ): Promise<boolean> {
    const ref = leerReferenciaFila(error.referencia);
    if (ref === null || (error.entidad !== 'trabajador' && error.entidad !== 'baja')) return false;
    const contexto = contextoEmifast(llamada);
    const lote = await this.bd.conContexto(contexto, (tx) =>
      tx.loteEmifast.findUnique({
        where: { id: ref.loteId },
        select: { id: true, tipo: true, empresa_id: true, poliza_id: true, payload_key: true },
      }),
    );
    if (lote === null || lote.empresa_id === null) return false;
    const payload = await this.almacen.leer(lote.payload_key);
    if (payload === null) return false;
    const filas = filasDe(payload);
    const fila = filas[ref.fila - 1];
    if (fila === undefined) return false;
    const ahora = this.reloj.ahora();

    if (error.entidad === 'baja') {
      const empresaId = lote.empresa_id;
      const resuelto = await this.bd.conContexto(contexto, async (tx) => {
        const polizas = new Set<string>();
        const r = await this.aplicarBaja(tx, empresaId, fila, diaDeLima(ahora), ahora, polizas);
        for (const p of polizas) await recontarPlanilla(tx, p);
        if (r.error !== null) return false;
        await tx.sincronizacionError.update({ where: { id: error.id }, data: { resuelto: true } });
        return true;
      });
      return resuelto;
    }

    if (lote.poliza_id === null) return false;
    const c = await this.contextoPlanilla(contexto, {
      empresaId: lote.empresa_id,
      polizaId: lote.poliza_id,
      loteId: lote.id,
      aseguradoraId: llamada.aseguradoraId,
      ahora,
    });
    const r = await this.bd.conContexto(
      contexto,
      async (tx) => {
        const res = await procesarFilaAislada(tx, c, fila);
        await recontarPlanilla(tx, c.polizaId);
        if (res.errores.length === 0) {
          await tx.sincronizacionError.update({
            where: { id: error.id },
            data: { resuelto: true },
          });
        }
        return res;
      },
      { timeout: TIEMPO_TRANSACCION_MS },
    );
    await this.rutas.avisarTrasConfirmar(r.corridasRuta);
    if (r.invitacion !== null) {
      await this.avisos.invitacion(
        contexto,
        `emifast-lote:${lote.id}:invitacion:${r.invitacion.usuarioId}`,
        r.invitacion,
      );
    }
    return r.errores.length === 0;
  }
}

/** admin_empresa activos de la empresa (RN-USR-09). */
async function adminsActivos(tx: TransaccionPrisma, empresaId: string): Promise<number> {
  return tx.usuario.count({
    where: {
      empresa_id: empresaId,
      estado: 'activo',
      eliminado_en: null,
      roles: { some: { rol: { clave: 'admin_empresa' } } },
    },
  });
}

function filasDe(payload: Buffer): unknown[] {
  try {
    const c = JSON.parse(payload.toString('utf8')) as { trabajadores?: unknown };
    return Array.isArray(c.trabajadores) ? (c.trabajadores as unknown[]) : [];
  } catch {
    return [];
  }
}

function nombreDeFila(fila: unknown): string | null {
  if (typeof fila !== 'object' || fila === null) return null;
  const f = fila as { nombres?: unknown; apellido_paterno?: unknown };
  if (typeof f.nombres !== 'string' || typeof f.apellido_paterno !== 'string') return null;
  const n = f.nombres.trim().replace(/\s+/g, ' ');
  const a = f.apellido_paterno.trim().replace(/\s+/g, ' ');
  return n === '' || a === '' ? null : `${n} ${a}`;
}

const sinId = ({ error_id: _id, ...e }: ErrorGuardado): ErrorFilaEmifast => e;

export function aResultado(lote: {
  id: string;
  tipo: 'empresa' | 'trabajadores' | 'bajas';
  estado: EstadoLoteEmifast;
  recibidos: number;
  creados: number;
  actualizados: number;
  matriculas: number;
  errores: unknown;
}): ResultadoLoteDto {
  const errores = Array.isArray(lote.errores) ? (lote.errores as ErrorGuardado[]).map(sinId) : [];
  return {
    lote_id: lote.id,
    tipo: lote.tipo,
    estado: lote.estado,
    recibidos: lote.recibidos,
    creados: lote.creados,
    actualizados: lote.actualizados,
    matriculas: lote.matriculas,
    errores,
  };
}
