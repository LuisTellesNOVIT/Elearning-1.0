import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import { fechaDeLima } from '@novit/reglas';
import { depurarTexto } from '../../comun/depurar-registro.js';
import type { AmbitoAvisos } from './lecturas.js';

/**
 * Integraciones caídas (integracion_caida, RN-NOT-12; T-135 #562). Una integración activa está caída si:
 * - quedó en «Requiere revisión» (08 · Integración): falló «Probar conexión» o Emifast dejó errores; o
 * - sus últimos FALLOS_SEGUIDOS envíos (correo o WhatsApp) de las dos últimas horas fallaron y ninguno
 *   salió después.
 * Se avisa una vez por caída: el episodio abierto queda en registro_auditoria (no hay una tabla para esto en
 * 03) y se cierra cuando la integración vuelve a funcionar o se desactiva.
 */

export const ACCION_CAIDA = 'aviso.integracion_caida';
export const FALLOS_SEGUIDOS = 3;
const VENTANA_MS = 2 * 3_600_000;
const NOMBRE = { correo: 'correo', whatsapp: 'WhatsApp', emifast: 'Emifast' } as const;

export type TipoCaida = keyof typeof NOMBRE;
type Origen = 'estado' | 'envios';

export interface CambioIntegracion {
  id: string;
  tipo: TipoCaida;
  nombre: string;
  /** true: se cayó; false: se recuperó (solo se cierra el episodio). */
  caida: boolean;
  origen: Origen;
  fecha: Date;
  motivo: string;
  /** Identifica el episodio en la clave de idempotencia: el cambio anterior registrado. */
  episodio: string;
}

interface EnvioReciente {
  estado: string;
  error: string | null;
  actualizado_en: Date;
}

const SALIO = new Set(['enviado', 'entregado', 'leido']);

/** Fallos desde el último envío que salió, del más reciente al más antiguo. */
export function fallosSeguidos(recientes: readonly EnvioReciente[]): EnvioReciente[] {
  const ultimo = recientes.findIndex((e) => SALIO.has(e.estado));
  return (ultimo === -1 ? recientes : recientes.slice(0, ultimo)).filter((e) => e.error !== null);
}

/** «Último error: {{motivo}}.»: una línea, sin datos personales ni punto final. */
export function motivoLegible(texto: string): string {
  const limpio = depurarTexto(texto).replace(/\s+/g, ' ').trim().slice(0, 200);
  return limpio.replace(/[.\s]+$/, '') || 'sin detalle';
}

/** Integraciones que cambiaron desde el último episodio registrado. */
export async function cambiosDeIntegraciones(
  tx: TransaccionPrisma,
  ahora: Date,
  ambito: AmbitoAvisos | undefined,
): Promise<CambioIntegracion[]> {
  const integraciones = await tx.integracion.findMany({
    where: {
      tipo: { in: ['correo', 'whatsapp', 'emifast'] },
      ...(ambito === undefined
        ? {}
        : {
            OR: [{ aseguradora_id: null }, { aseguradora_id: { in: [...ambito.aseguradoras] } }],
          }),
    },
    select: { id: true, tipo: true, activa: true, estado: true, actualizado_en: true },
    orderBy: { id: 'asc' },
  });
  if (integraciones.length === 0) return [];
  const registros = await tx.registroAuditoria.findMany({
    where: { accion: ACCION_CAIDA, entidad_id: { in: integraciones.map((i) => i.id) } },
    orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
    distinct: ['entidad_id'],
    select: { id: true, entidad_id: true, creado_en: true, despues: true },
  });
  const ultimos = new Map(registros.map((r) => [r.entidad_id, r]));
  const cambios: CambioIntegracion[] = [];
  for (const i of integraciones) {
    const tipo = i.tipo as TipoCaida;
    const previo = ultimos.get(i.id);
    const abierto = (previo?.despues ?? null) as { caida?: boolean; origen?: Origen } | null;
    const activa = i.activa && i.estado !== 'desactivada';
    const recientes =
      activa && tipo !== 'emifast'
        ? await tx.envioMensaje.findMany({
            where: {
              canal: tipo,
              actualizado_en: { gte: new Date(ahora.getTime() - VENTANA_MS), lte: ahora },
              OR: [{ estado: { in: [...SALIO] as never } }, { error: { not: null } }],
              estado: { in: ['en_cola', 'fallido', 'enviado', 'entregado', 'leido'] },
            },
            orderBy: [{ actualizado_en: 'desc' }, { id: 'desc' }],
            take: 200,
            select: { estado: true, error: true, actualizado_en: true },
          })
        : [];
    const fallos = fallosSeguidos(recientes);
    const enRevision = activa && i.estado === 'requiere_revision';
    const caida = enRevision || (activa && fallos.length >= FALLOS_SEGUIDOS);
    const base = {
      id: i.id,
      tipo,
      nombre: NOMBRE[tipo],
      episodio: previo?.id ?? 'primero',
    };
    if (caida && abierto?.caida !== true) {
      cambios.push({
        ...base,
        caida: true,
        origen: enRevision ? 'estado' : 'envios',
        fecha: fechaDeLima(
          enRevision ? i.actualizado_en : (fallos.at(-1)?.actualizado_en ?? ahora),
        ),
        motivo: motivoLegible(
          enRevision ? await motivoDeRevision(tx, i.id, tipo) : (fallos[0]?.error ?? ''),
        ),
      });
    } else if (!caida && abierto?.caida === true) {
      // Sin envíos nuevos no se sabe si volvió: el episodio sigue abierto y no se avisa otra vez.
      const recuperada = !activa || abierto.origen === 'estado' || haySalida(recientes);
      if (recuperada) {
        cambios.push({ ...base, caida: false, origen: 'estado', fecha: ahora, motivo: '' });
      }
    }
  }
  return cambios;
}

const haySalida = (recientes: readonly EnvioReciente[]): boolean =>
  recientes.some((e) => SALIO.has(e.estado));

/** Lo que respondió la última prueba fallida (RN-INT-03) o, en Emifast, los registros con error. */
async function motivoDeRevision(
  tx: TransaccionPrisma,
  id: string,
  tipo: TipoCaida,
): Promise<string> {
  const prueba = await tx.registroAuditoria.findFirst({
    where: { accion: 'integracion.probar', entidad_id: id },
    orderBy: { creado_en: 'desc' },
    select: { despues: true },
  });
  const r = prueba?.despues as { ok?: boolean; resultado?: unknown } | null | undefined;
  if (r?.ok === false && typeof r.resultado === 'string') return r.resultado;
  return tipo === 'emifast' ? 'hay registros con error por revisar' : 'requiere revisión';
}

export const registrarCambio = (tx: TransaccionPrisma, c: CambioIntegracion): Promise<unknown> =>
  registrarAuditoria(tx, {
    accion: ACCION_CAIDA,
    entidad: 'integracion',
    entidad_id: c.id,
    despues: { caida: c.caida, origen: c.origen, ...(c.caida ? { motivo: c.motivo } : {}) },
  });
