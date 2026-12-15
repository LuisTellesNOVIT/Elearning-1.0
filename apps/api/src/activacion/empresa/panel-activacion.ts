import { HttpStatus } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  diaDeLima,
  esRenovacionContinua,
  estadoTrabajadorActivacion,
  type EstadoTrabajadorActivacion,
  MENSAJES_PANEL,
  polizaVigente,
  porcentajeActivacion,
  type Sello,
  siguienteSello,
  type TipoDocumento,
} from '@novit/reglas';
import { ErrorApi } from '../../comun/error-api.js';
import { noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';

/**
 * Datos del panel de activación (HU-A14 #78): empresa y sedes del alcance, póliza vigente, planilla
 * con el estado de cada trabajador (RN-ACT-13) y el sello de la empresa (RN-ACT-14). Lo usan el
 * panel, el reporte de cumplimiento, el job de las 02:00 y el seguimiento de los lunes, con la misma
 * función de RN-ACT-13 que usará la aseguradora (HU-S05).
 */

/** Empresa del panel y, para el supervisor, sus sedes (RN-SEG-08). */
export interface AlcancePanel {
  empresaId: string;
  /** null = toda la empresa. */
  sedes: string[] | null;
}

const elegirEmpresa = (): ErrorApi =>
  new ErrorApi('VALIDACION', MENSAJES_PANEL.elegirEmpresa, HttpStatus.UNPROCESSABLE_ENTITY, [
    { campo: 'empresa_id', codigo: 'RN-SEG-08', mensaje: MENSAJES_PANEL.elegirEmpresa },
  ]);

/**
 * RN-SEG-08: el supervisor ve su sede, el admin de empresa la suya, AA las de su aseguradora y SA
 * todas; AA y SA eligen la empresa con `empresa_id` (422 sin ella). Otra empresa, fuera del
 * alcance o dada de baja, responde 404.
 */
export async function resolverAlcancePanel(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  empresaPedida: string | undefined,
): Promise<AlcancePanel> {
  const pedida = empresaPedida?.toLowerCase();
  switch (alcance.alcance) {
    case 'empresa':
    case 'sede': {
      const propia = alcance.empresa_id;
      if (propia === null) throw sinPermiso();
      if (pedida !== undefined && pedida !== propia) throw noEncontrado();
      return { empresaId: propia, sedes: alcance.alcance === 'sede' ? alcance.sedes : null };
    }
    case 'aseguradora':
    case 'todo': {
      if (pedida === undefined) throw elegirEmpresa();
      const empresa = await tx.empresa.findFirst({
        where: {
          id: pedida,
          eliminado_en: null,
          ...(alcance.alcance === 'aseguradora'
            ? { aseguradora_id: alcance.aseguradora_id ?? '' }
            : {}),
        },
        select: { id: true },
      });
      if (empresa === null) throw noEncontrado();
      return { empresaId: empresa.id, sedes: null };
    }
    case 'propio':
      throw sinPermiso();
  }
}

export interface PolizaPanel {
  id: string;
  numero: string;
  vigencia_desde: Date;
  vigencia_hasta: Date;
  estado: 'vigente' | 'vencida' | 'anulada';
  emitida_en: Date | null;
}

/** RN-ACT-02: póliza vigente de la empresa el día de Lima de `ahora`, o null. */
export async function polizaVigenteDe(
  tx: TransaccionPrisma,
  empresaId: string,
  ahora: Date,
): Promise<PolizaPanel | null> {
  const polizas = await tx.polizaSctr.findMany({
    where: { empresa_id: empresaId },
    select: {
      id: true,
      numero: true,
      vigencia_desde: true,
      vigencia_hasta: true,
      estado: true,
      emitida_en: true,
    },
  });
  return polizaVigente(polizas, diaDeLima(ahora));
}

export interface TrabajadorPanel {
  usuario_id: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  tipo_documento: TipoDocumento;
  nro_documento: string;
  sede_id: string | null;
  sede: string | null;
  cargo: string | null;
  usuario_estado: 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
  tiene_correo: boolean;
  activacion: {
    paso: string;
    bloqueado_hasta: Date | null;
    canal_origen: string;
  } | null;
  charlas: Date[];
  curso_base_aprobado: boolean;
  certificado: boolean;
  estado: EstadoTrabajadorActivacion;
}

/** Nombre «Quispe Mamani, Juan Alberto», como el registro de capacitaciones. */
export const nombreCompleto = (t: {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
}): string => `${[t.apellido_paterno, t.apellido_materno].filter(Boolean).join(' ')}, ${t.nombres}`;

/**
 * Planilla vigente (baja_en nulo) de la póliza con el estado de cada trabajador. Con `sedes`, solo los
 * de esas sedes (supervisor). Lee por listas de identificadores, no por relaciones filtradas: con la
 * RLS por fila es más rápido (ver alcance-reporte.ts).
 */
export async function cargarPlanilla(
  tx: TransaccionPrisma,
  d: {
    empresaId: string;
    polizaId: string;
    sedes: string[] | null;
    cursoBaseId: string | null;
    ahora: Date;
  },
): Promise<TrabajadorPanel[]> {
  const filas = await tx.planillaTrabajador.findMany({
    where: { poliza_id: d.polizaId, baja_en: null },
    select: { usuario_id: true },
  });
  const ids = filas.map((f) => f.usuario_id);
  if (ids.length === 0) return [];
  const usuarios = await tx.usuario.findMany({
    where: {
      id: { in: ids },
      empresa_id: d.empresaId,
      eliminado_en: null,
      ...(d.sedes === null ? {} : { sede_id: { in: d.sedes } }),
    },
    select: {
      id: true,
      nombres: true,
      apellido_paterno: true,
      apellido_materno: true,
      tipo_documento: true,
      nro_documento: true,
      sede_id: true,
      sede: { select: { nombre: true } },
      puesto: { select: { nombre: true } },
      estado: true,
      email: true,
    },
  });
  const visibles = usuarios.map((u) => u.id);
  if (visibles.length === 0) return [];
  const [activaciones, asistencias, aprobadas, certificados] = await Promise.all([
    tx.activacion.findMany({
      where: { usuario_id: { in: visibles } },
      select: { usuario_id: true, paso: true, bloqueado_hasta: true, canal_origen: true },
    }),
    tx.charlaAsistente.findMany({
      where: { usuario_id: { in: visibles }, charla: { estado: 'cerrada' } },
      select: { usuario_id: true, charla: { select: { fecha: true } } },
    }),
    d.cursoBaseId === null
      ? Promise.resolve([])
      : tx.matricula.findMany({
          where: { usuario_id: { in: visibles }, curso_id: d.cursoBaseId, estado: 'aprobado' },
          select: { usuario_id: true },
        }),
    d.cursoBaseId === null
      ? Promise.resolve([])
      : tx.certificado.findMany({
          where: {
            usuario_id: { in: visibles },
            curso_id: d.cursoBaseId,
            estado: { in: ['vigente', 'por_vencer'] },
          },
          select: { usuario_id: true },
        }),
  ]);
  const activacion = new Map(activaciones.map((a) => [a.usuario_id, a]));
  const charlas = new Map<string, Date[]>();
  for (const a of asistencias) {
    charlas.set(a.usuario_id, [...(charlas.get(a.usuario_id) ?? []), a.charla.fecha]);
  }
  const aprobado = new Set(aprobadas.map((m) => m.usuario_id));
  const certificado = new Set(certificados.map((c) => c.usuario_id));
  return usuarios.map((u) => {
    const a = activacion.get(u.id) ?? null;
    const datos = {
      usuario_estado: u.estado,
      activacion: a === null ? null : { paso: a.paso, bloqueado_hasta: a.bloqueado_hasta },
      charlas: charlas.get(u.id) ?? [],
      curso_base_aprobado: aprobado.has(u.id),
    };
    return {
      usuario_id: u.id,
      nombres: u.nombres,
      apellido_paterno: u.apellido_paterno,
      apellido_materno: u.apellido_materno,
      tipo_documento: u.tipo_documento,
      nro_documento: u.nro_documento,
      sede_id: u.sede_id,
      sede: u.sede?.nombre ?? null,
      cargo: u.puesto?.nombre ?? null,
      usuario_estado: u.estado,
      tiene_correo: u.email !== null,
      activacion:
        a === null
          ? null
          : { paso: a.paso, bloqueado_hasta: a.bloqueado_hasta, canal_origen: a.canal_origen },
      charlas: datos.charlas,
      curso_base_aprobado: datos.curso_base_aprobado,
      certificado: certificado.has(u.id),
      estado: estadoTrabajadorActivacion(datos, d.ahora),
    };
  });
}

/** RN-ACT-13 sobre la planilla cargada (la misma función que el job y la aseguradora). */
export function porcentajeDePlanilla(planilla: readonly TrabajadorPanel[], ahora: Date) {
  return porcentajeActivacion({
    planilla: planilla.map((t) => ({
      usuario_id: t.usuario_id,
      baja_en: null,
      usuario_estado: t.usuario_estado,
    })),
    asistencias: planilla.flatMap((t) =>
      t.charlas.map((fecha) => ({ usuario_id: t.usuario_id, charla_estado: 'cerrada' as const, fecha })),
    ),
    // Denominador: la planilla vigente con baja_en nulo (decisión #34), contada aquí.
    trabajadoresPlanilla: planilla.length,
    hoy: diaDeLima(ahora),
  });
}

export interface SelloCalculado extends Sello {
  otorgado_en: Date | null;
  porcentaje: number;
  activados: number;
  total: number;
  /** Transición de 08 que ocurrió en este cálculo. */
  transicion: 'otorgado' | 'perdido' | null;
}

/**
 * RN-ACT-14: recalcula el sello de la empresa con la planilla completa de la póliza vigente.
 *
 * - Al instante (panel, cierre de charla, aprobación; `nuevoDia: false`): puede otorgarlo, nunca suma
 *   un día ni lo quita (CP-ACT-14).
 * - Job de las 02:00 (`nuevoDia: true`): suma un día bajo el 80 % y lo pierde al séptimo
 *   (CP-ACT-32). Una segunda corrida el mismo día de Lima no suma otro día.
 *
 * En una renovación continua el sello pasa a la póliza nueva (decisión #35). Corre con el contexto del
 * sistema: la RLS del supervisor no ve las charlas de otras sedes y el sello es de toda la empresa.
 */
export async function recalcularSello(
  txSistema: TransaccionPrisma,
  empresaId: string,
  ahora: Date,
  opciones: { nuevoDia: boolean },
): Promise<SelloCalculado | null> {
  const poliza = await polizaVigenteDe(txSistema, empresaId, ahora);
  if (poliza === null) return null;
  const aseguradora = await txSistema.empresa.findUniqueOrThrow({
    where: { id: empresaId },
    select: { aseguradora: { select: { curso_base_id: true } } },
  });
  const planilla = await cargarPlanilla(txSistema, {
    empresaId,
    polizaId: poliza.id,
    sedes: null,
    cursoBaseId: aseguradora.aseguradora.curso_base_id,
    ahora,
  });
  const pct = porcentajeDePlanilla(planilla, ahora);
  await txSistema.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sello:${empresaId}`}))`;
  let actual = await txSistema.selloCumplimiento.findUnique({
    where: { empresa_id_poliza_id: { empresa_id: empresaId, poliza_id: poliza.id } },
  });
  if (actual === null) actual = await heredarSello(txSistema, empresaId, poliza, ahora);
  const mismoDia =
    actual !== null &&
    diaDeLima(actual.ultimo_calculo).getTime() === diaDeLima(ahora).getTime() &&
    actual.creado_en.getTime() !== actual.ultimo_calculo.getTime();
  const nuevoDia = opciones.nuevoDia && !mismoDia;
  const siguiente = siguienteSello(
    actual === null ? null : { estado: actual.estado, dias_bajo_umbral: actual.dias_bajo_umbral },
    pct.porcentaje,
    { nuevoDia },
  );
  const otorgado_en =
    siguiente.transicion === 'otorgado' ? ahora : (actual?.otorgado_en ?? null);
  const perdido_en = siguiente.transicion === 'perdido' ? ahora : (actual?.perdido_en ?? null);
  // Al instante solo se escribe si cambia el estado (o si no había sello): ultimo_calculo queda como
  // la marca de la corrida diaria, que así no suma dos días el mismo día.
  const escribir = opciones.nuevoDia || actual === null || siguiente.transicion !== null;
  if (escribir) {
    const datos = {
      estado: siguiente.estado,
      pct_activacion: pct.porcentaje,
      otorgado_en,
      perdido_en,
      dias_bajo_umbral: siguiente.dias_bajo_umbral,
      ultimo_calculo: ahora,
    };
    await txSistema.selloCumplimiento.upsert({
      where: { empresa_id_poliza_id: { empresa_id: empresaId, poliza_id: poliza.id } },
      create: { empresa_id: empresaId, poliza_id: poliza.id, ...datos, creado_en: ahora },
      update: datos,
    });
  }
  return {
    estado: siguiente.estado,
    dias_bajo_umbral: siguiente.dias_bajo_umbral,
    otorgado_en,
    porcentaje: pct.porcentaje,
    activados: pct.activados,
    total: pct.total,
    transicion: siguiente.transicion,
  };
}

/**
 * Decisión #35: en una renovación continua (CP-ACT-18) la póliza nueva empieza con el sello de la
 * anterior; después de un hueco, en progreso.
 */
async function heredarSello(
  tx: TransaccionPrisma,
  empresaId: string,
  poliza: PolizaPanel,
  ahora: Date,
) {
  const anteriores = await tx.selloCumplimiento.findMany({
    where: { empresa_id: empresaId, poliza_id: { not: poliza.id } },
    include: { poliza: { select: { vigencia_hasta: true, vigencia_desde: true } } },
    orderBy: { poliza: { vigencia_desde: 'desc' } },
    take: 1,
  });
  const previo = anteriores[0];
  if (previo === undefined || !esRenovacionContinua(previo.poliza, poliza)) return null;
  return tx.selloCumplimiento.create({
    data: {
      empresa_id: empresaId,
      poliza_id: poliza.id,
      estado: previo.estado,
      pct_activacion: previo.pct_activacion,
      otorgado_en: previo.otorgado_en,
      perdido_en: previo.perdido_en,
      dias_bajo_umbral: previo.dias_bajo_umbral,
      ultimo_calculo: previo.ultimo_calculo,
      creado_en: ahora,
    },
  });
}

/** Sello guardado de la póliza vigente (o el heredado), sin recalcular. */
export async function selloGuardado(
  tx: TransaccionPrisma,
  empresaId: string,
  polizaId: string,
) {
  return tx.selloCumplimiento.findUnique({
    where: { empresa_id_poliza_id: { empresa_id: empresaId, poliza_id: polizaId } },
  });
}
