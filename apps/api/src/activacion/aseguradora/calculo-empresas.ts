import type { TransaccionPrisma } from '@novit/db';
import {
  diasDesdeEmision,
  estadoActivacionEmpresa,
  fechaEmision,
  INCLUSIONES_ABIERTAS,
  type EstadoActivacionEmpresa,
  polizaVigente,
  porcentajeActivacion,
} from '@novit/reglas';

/**
 * Activación de cada empresa con póliza vigente (HU-S05 #79): % de RN-ACT-13 con la función única de
 * @novit/reglas (la misma del panel de la empresa, HU-A14, y del job), estado de la fila (P-149 #295)
 * y la gente fuera de planilla (RN-ACT-11). La usan GET /aseguradora/activacion, con la RLS de la
 * sesión, y el job de «sin arranque» (RN-ACT-15), con el contexto del sistema.
 */
export interface ActivacionEmpresa {
  empresa_id: string;
  razon_social: string;
  ruc: string;
  aseguradora: { id: string; nombre: string };
  poliza: {
    id: string;
    numero: string;
    emitida_en: Date;
    dias_desde_emision: number;
  };
  trabajadores_planilla: number;
  activados: number;
  porcentaje: number;
  fuera_de_planilla: number;
  estado: EstadoActivacionEmpresa;
  sello_otorgado: boolean;
  contacto: { nombre: string; email: string | null; celular: string | null } | null;
  tiene_enlace: boolean;
}

/** 12 meses antes de `hoy` (RN-ACT-13: charlas de los últimos 12 meses). */
const haceUnAnio = (hoy: Date): Date =>
  new Date(Date.UTC(hoy.getUTCFullYear() - 1, hoy.getUTCMonth(), hoy.getUTCDate()));

export async function calcularActivacionEmpresas(
  tx: TransaccionPrisma,
  filtro: { aseguradoraId?: string; empresaIds?: readonly string[]; soloActivas?: boolean },
  hoy: Date,
): Promise<ActivacionEmpresa[]> {
  const empresas = await tx.empresa.findMany({
    where: {
      eliminado_en: null,
      ...(filtro.aseguradoraId === undefined ? {} : { aseguradora_id: filtro.aseguradoraId }),
      ...(filtro.empresaIds === undefined ? {} : { id: { in: [...filtro.empresaIds] } }),
      ...(filtro.soloActivas === true ? { estado: 'activa' as const } : {}),
    },
    select: {
      id: true,
      razon_social: true,
      ruc: true,
      aseguradora: { select: { id: true, nombre_portal: true, razon_social: true } },
      enlace_activacion: { select: { id: true } },
      polizas: {
        where: { estado: { not: 'anulada' } },
        select: {
          id: true,
          numero: true,
          emitida_en: true,
          vigencia_desde: true,
          vigencia_hasta: true,
          estado: true,
          trabajadores_planilla: true,
          sellos: { select: { estado: true } },
        },
      },
      usuarios: {
        where: {
          eliminado_en: null,
          estado: { in: ['activo', 'invitado'] },
          roles: { some: { rol: { clave: 'admin_empresa' } } },
        },
        select: {
          nombres: true,
          apellido_paterno: true,
          email: true,
          celular: true,
          estado: true,
          creado_en: true,
        },
        orderBy: { creado_en: 'asc' },
      },
    },
    orderBy: { razon_social: 'asc' },
  });

  const conPoliza = empresas.flatMap((e) => {
    const poliza = polizaVigente(e.polizas, hoy);
    return poliza === null ? [] : [{ e, poliza }];
  });
  if (conPoliza.length === 0) return [];

  const idsPoliza = conPoliza.map((x) => x.poliza.id);
  const idsEmpresa = conPoliza.map((x) => x.e.id);
  const planilla = await tx.planillaTrabajador.findMany({
    where: { poliza_id: { in: idsPoliza }, baja_en: null },
    select: {
      poliza_id: true,
      usuario_id: true,
      baja_en: true,
      usuario: { select: { estado: true } },
    },
  });
  const asistencias = await tx.charlaAsistente.findMany({
    where: {
      charla: { empresa_id: { in: idsEmpresa }, estado: 'cerrada', fecha: { gt: haceUnAnio(hoy) } },
      usuario_id: { in: [...new Set(planilla.map((p) => p.usuario_id))] },
    },
    select: { usuario_id: true, charla: { select: { estado: true, fecha: true } } },
  });
  const fuera = await tx.solicitudAcceso.groupBy({
    by: ['empresa_id'],
    where: {
      empresa_id: { in: idsEmpresa },
      estado: 'aprobada',
      inclusion_sctr: { in: [...INCLUSIONES_ABIERTAS] },
    },
    _count: { _all: true },
  });
  const fueraPorEmpresa = new Map(fuera.map((f) => [f.empresa_id, f._count._all]));
  const planillaPorPoliza = new Map<string, typeof planilla>();
  for (const p of planilla) {
    const lista = planillaPorPoliza.get(p.poliza_id) ?? [];
    lista.push(p);
    planillaPorPoliza.set(p.poliza_id, lista);
  }
  const asistenciasCharla = asistencias.map((a) => ({
    usuario_id: a.usuario_id,
    charla_estado: a.charla.estado,
    fecha: a.charla.fecha,
  }));

  return conPoliza.map(({ e, poliza }) => {
    const filas = planillaPorPoliza.get(poliza.id) ?? [];
    const pct = porcentajeActivacion({
      planilla: filas.map((f) => ({
        usuario_id: f.usuario_id,
        baja_en: f.baja_en,
        usuario_estado: f.usuario.estado,
      })),
      asistencias: asistenciasCharla,
      trabajadoresPlanilla: poliza.trabajadores_planilla,
      hoy,
    });
    const sello = poliza.sellos[0]?.estado ?? null;
    // El contacto: el primer admin activo; si ninguno aceptó aún, el primero invitado.
    const admin = e.usuarios.find((u) => u.estado === 'activo') ?? e.usuarios[0] ?? null;
    return {
      empresa_id: e.id,
      razon_social: e.razon_social,
      ruc: e.ruc ?? '',
      aseguradora: { id: e.aseguradora.id, nombre: e.aseguradora.razon_social },
      poliza: {
        id: poliza.id,
        numero: poliza.numero,
        emitida_en: fechaEmision(poliza),
        dias_desde_emision: diasDesdeEmision(poliza, hoy),
      },
      trabajadores_planilla: pct.total,
      activados: pct.activados,
      porcentaje: pct.porcentaje,
      fuera_de_planilla: fueraPorEmpresa.get(e.id) ?? 0,
      estado: estadoActivacionEmpresa({ poliza, porcentaje: pct.porcentaje, sello, hoy }),
      sello_otorgado: sello === 'otorgado',
      contacto:
        admin === null
          ? null
          : {
              nombre: `${admin.nombres} ${admin.apellido_paterno}`,
              email: admin.email,
              celular: admin.celular,
            },
      tiene_enlace: e.enlace_activacion !== null,
    };
  });
}
