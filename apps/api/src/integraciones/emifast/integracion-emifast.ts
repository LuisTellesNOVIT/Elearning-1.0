import { Inject, Injectable } from '@nestjs/common';
import type { ContextoRls, TransaccionPrisma } from '@novit/db';
import { FLUJOS_EMIFAST } from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { esViolacionUnica } from '../../comun/errores-negocio.js';
import { CIFRADO_SECRETOS, type CifradoSecretos } from '../../seguridad/cifrado-secretos.js';
import { leerSecretos } from '../secretos-integracion.js';

/** La integración Emifast que llama, ya autenticada (GuardEmifast). */
export interface LlamadaEmifast {
  integracionId: string;
  aseguradoraId: string;
  /** Idempotency-Key de la solicitud (UUID), si la trajo. */
  idempotencyKey: string | null;
  /**
   * T-167 (#614, RN-INT-21): el lote sale de una planilla cargada por Excel en la consola, no de
   * Emifast. Sigue las mismas reglas, pero no depende de los flujos de la integración, no cuenta como
   * sincronización, no la deja en requiere_revision ni avisa a Emifast.
   */
  excel?: CargaPorExcel;
}

/** Quién cargó la planilla por Excel, para la auditoría (RN-SEG-12). Sin datos de los trabajadores. */
export interface CargaPorExcel {
  usuarioId: string;
  ip: string | null;
  archivo: string;
  totalFilas: number;
  filasConError: number;
}

/** Datos de la integración Emifast que necesita la API (03 §4.14 integracion). */
export interface IntegracionEmifast {
  id: string;
  aseguradoraId: string;
  activa: boolean;
  estado: 'conectada' | 'requiere_revision' | 'desactivada';
  clientId: string | null;
  webhookUrl: string | null;
  /** client_secret actual (firma los webhooks salientes). */
  secreto: string | null;
  /** Secretos que validan X-Firma: el actual y el anterior durante 24 horas (RN-INT-02). */
  secretosVigentes: string[];
  flujos: Map<string, boolean>;
}

export type ClaveFlujoEmifast = (typeof FLUJOS_EMIFAST)[number]['clave'];

/**
 * Contexto de RLS de la API de Emifast (decisión #133): nivel aseguradora con su integración. Solo
 * ve las empresas de su aseguradora, y lote_emifast, sincronizacion_emifast y sincronizacion_error
 * de su integración.
 */
export function contextoEmifast(d: { integracionId: string; aseguradoraId: string }): ContextoRls {
  return { nivel: 'aseguradora', aseguradoraId: d.aseguradoraId, integracionId: d.integracionId };
}

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

@Injectable()
export class IntegracionesEmifast {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(CIFRADO_SECRETOS) private readonly cifrado: CifradoSecretos | null,
  ) {}

  /** integracion solo la ve el nivel «todo»: se lee con el contexto del sistema. */
  async porId(id: string, ahora: Date): Promise<IntegracionEmifast | null> {
    return this.bd.conSistema((tx) => this.leer(tx, { id }, ahora));
  }

  async porClientId(clientId: string, ahora: Date): Promise<IntegracionEmifast | null> {
    return this.bd.conSistema((tx) =>
      this.leer(tx, { config: { path: ['client_id'], equals: clientId } }, ahora),
    );
  }

  /**
   * Id de la integración Emifast de la aseguradora. lote_emifast exige una: si la aseguradora aún no
   * la tiene, se crea desactivada y sin credenciales, así Emifast no puede entrar con ella
   * (T-167 #614, RN-INT-21).
   */
  async asegurar(aseguradoraId: string): Promise<string> {
    const buscar = () =>
      this.bd.conSistema((tx) =>
        tx.integracion.findFirst({
          where: { tipo: 'emifast', aseguradora_id: aseguradoraId },
          select: { id: true },
        }),
      );
    const existente = await buscar();
    if (existente !== null) return existente.id;
    try {
      const { id } = await this.bd.conSistema((tx) =>
        tx.integracion.create({
          data: {
            tipo: 'emifast',
            aseguradora_id: aseguradoraId,
            activa: false,
            estado: 'desactivada',
            config: { url_base: null, hora_retorno: '23:59' },
            secretos_cifrados: new Uint8Array(0),
          },
          select: { id: true },
        }),
      );
      return id;
    } catch (e) {
      // Doble clic: la otra solicitud la creó primero.
      const otra = esViolacionUnica(e) ? await buscar() : null;
      if (otra === null) throw e;
      return otra.id;
    }
  }

  /** Todas las Emifast activas (tareas programadas). */
  async activas(ahora: Date): Promise<IntegracionEmifast[]> {
    const ids = await this.bd.conSistema((tx) =>
      tx.integracion.findMany({
        where: { tipo: 'emifast', activa: true, aseguradora_id: { not: null } },
        select: { id: true },
        orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
      }),
    );
    const salida: IntegracionEmifast[] = [];
    for (const { id } of ids) {
      const i = await this.porId(id, ahora);
      if (i !== null) salida.push(i);
    }
    return salida;
  }

  private async leer(
    tx: TransaccionPrisma,
    where: Record<string, unknown>,
    ahora: Date,
  ): Promise<IntegracionEmifast | null> {
    const f = await tx.integracion.findFirst({
      where: { tipo: 'emifast', aseguradora_id: { not: null }, ...where },
      select: {
        id: true,
        aseguradora_id: true,
        activa: true,
        estado: true,
        config: true,
        secretos_cifrados: true,
        flujos: { select: { clave: true, activo: true } },
      },
    });
    if (f === null || f.aseguradora_id === null) return null;
    let secretos: ReturnType<typeof leerSecretos> = { valores: {}, anteriores: {} };
    try {
      secretos = leerSecretos(this.cifrado, f.id, f.secretos_cifrados);
    } catch {
      // Sin clave de cifrado o con otra: Emifast no puede autenticarse.
    }
    const actual = texto(secretos.valores.client_secret);
    const anteriores = (secretos.anteriores.client_secret ?? [])
      .filter((a) => new Date(a.vence_en).getTime() > ahora.getTime())
      .map((a) => a.valor);
    const config = (f.config ?? {}) as Record<string, unknown>;
    const flujos = new Map<string, boolean>(FLUJOS_EMIFAST.map((d) => [d.clave, d.defecto]));
    for (const x of f.flujos) flujos.set(x.clave, x.activo);
    return {
      id: f.id,
      aseguradoraId: f.aseguradora_id,
      activa: f.activa,
      estado: f.estado,
      clientId: texto(config.client_id),
      webhookUrl: texto(config.webhook_url),
      secreto: actual,
      secretosVigentes: [...(actual === null ? [] : [actual]), ...anteriores],
      flujos,
    };
  }
}
