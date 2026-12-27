import type { TransaccionPrisma } from '@novit/db';
import {
  type ConfigCorreo,
  configDelCorreo,
  plantillaCorreo,
  textoDelCorreo,
  type TipoAseguradora,
} from '@novit/reglas';
import { cargarCumplimiento, type DatosCumplimiento } from '../../reportes/pares-cumplimiento.js';
import type { PolizaAviso } from './cifras.js';
import { ajustesDePlataforma, ajustesPropios } from '../plantillas/momento-correo.js';

/** Lecturas agrupadas de los avisos programados (RN-NOT-12, T-135 #562): ninguna por trabajador. */

export const AVISOS_EMPRESA = [
  'supervisor_resumen',
  'supervisor_atrasados',
  'supervisor_certificados',
  'empresa_resumen',
  'obligatorios_vencidos',
  'poliza_por_vencer',
  'supervisor_practicas',
  'empresa_practicas',
] as const;
/** Los que no necesitan las cifras de cumplimiento. */
export const AVISOS_SIN_CIFRAS: ReadonlySet<string> = new Set([
  'poliza_por_vencer',
  'supervisor_practicas',
  'empresa_practicas',
]);
export const AVISOS_ASEGURADORA = [
  'cartera_resumen',
  'empresa_bajo_cumplimiento',
  'polizas_por_vencer',
] as const;
export const AVISOS_PLATAFORMA = ['correos_fallidos', 'plataforma_resumen'] as const;

export type AvisoEmpresa = (typeof AVISOS_EMPRESA)[number];
export type AvisoAseguradora = (typeof AVISOS_ASEGURADORA)[number];
export type AvisoPlataforma = (typeof AVISOS_PLATAFORMA)[number];
export type ClaveAviso =
  AvisoEmpresa | AvisoAseguradora | AvisoPlataforma | 'certificado_vencido' | 'integracion_caida';

/**
 * Límite de una corrida para las pruebas: solo estas aseguradoras (con sus empresas) y estos
 * superadmins. La tarea corre siempre sin límite.
 */
export interface AmbitoAvisos {
  aseguradoras: readonly string[];
  superadmins: readonly string[];
  /** Nombre de su propia serie de corridas (la marca de la última): no se mezcla con la tarea. */
  serie: string;
}

export interface EmpresaAviso {
  id: string;
  aseguradora_id: string;
  razon_social: string;
  estado: string;
  alerta_vencimiento_dias: number;
  tipo: 'cliente' | 'plan_salud';
  aseguradora: { tipo: TipoAseguradora };
}

export interface Destinatario {
  id: string;
  nombres: string;
  empresa_id: string | null;
  aseguradora_id: string | null;
  roles: { sede_id: string | null; rol: { clave: string } }[];
}

export interface Contexto {
  /** Empresas no dadas de baja: las del consolidado del Tablero, también las suspendidas. */
  empresas: EmpresaAviso[];
  /** Momento vigente (RN-NOT-09) de un aviso para una empresa, una aseguradora o la plataforma. */
  config: (clave: ClaveAviso, dueno: string | null) => ConfigCorreo | null;
  /** Asunto vigente, para el título de la campana. */
  asunto: (clave: ClaveAviso) => string;
}

const plantilla = (clave: ClaveAviso) => {
  const p = plantillaCorreo(clave);
  if (p === undefined) throw new Error(`«${clave}» no está en el catálogo de correos.`);
  return p;
};

/** Empresas y configuración vigente de los avisos, en cuatro consultas. */
export async function leerContexto(
  tx: TransaccionPrisma,
  ambito: AmbitoAvisos | undefined,
): Promise<Contexto> {
  const empresas = await tx.empresa.findMany({
    where: {
      eliminado_en: null,
      ...(ambito === undefined ? {} : { aseguradora_id: { in: [...ambito.aseguradoras] } }),
    },
    select: {
      id: true,
      aseguradora_id: true,
      razon_social: true,
      estado: true,
      alerta_vencimiento_dias: true,
      tipo: true,
      aseguradora: { select: { tipo: true } },
    },
    orderBy: [{ razon_social: 'asc' }, { id: 'asc' }],
  });
  const plataforma = await ajustesDePlataforma(tx);
  const deEmpresa = await ajustesPropios(
    tx,
    'empresa',
    empresas.map((e) => e.id),
    AVISOS_EMPRESA.map(plantilla),
  );
  const deAseguradora = await ajustesPropios(
    tx,
    'aseguradora',
    [...new Set(empresas.map((e) => e.aseguradora_id))],
    AVISOS_ASEGURADORA.map(plantilla),
  );
  const propio = (clave: string, dueno: string | null) =>
    dueno === null
      ? null
      : ((deEmpresa.get(dueno) ?? deAseguradora.get(dueno))?.get(clave) ?? null);
  return {
    empresas,
    config: (clave, dueno) =>
      configDelCorreo(plantilla(clave), plataforma.get(clave) ?? null, propio(clave, dueno)),
    asunto: (clave) => textoDelCorreo(plantilla(clave), plataforma.get(clave) ?? null).asunto,
  };
}

/** Usuarios activos con un rol que recibe avisos, de estas empresas y aseguradoras. */
export async function leerDestinatarios(
  tx: TransaccionPrisma,
  d: { empresas: readonly string[]; aseguradoras: readonly string[] },
): Promise<Destinatario[]> {
  return tx.usuario.findMany({
    where: {
      estado: 'activo',
      eliminado_en: null,
      OR: [
        {
          empresa_id: { in: [...d.empresas] },
          roles: { some: { rol: { clave: { in: ['supervisor', 'admin_empresa'] } } } },
        },
        {
          empresa_id: null,
          aseguradora_id: { in: [...d.aseguradoras] },
          aseguradora: { estado: 'activa' },
          roles: { some: { rol: { clave: 'admin_aseguradora' } } },
        },
      ],
    },
    select: SELECCION_DESTINATARIO,
    orderBy: { id: 'asc' },
  });
}

export async function leerSuperadmins(
  tx: TransaccionPrisma,
  ambito: AmbitoAvisos | undefined,
): Promise<Destinatario[]> {
  return tx.usuario.findMany({
    where: {
      estado: 'activo',
      eliminado_en: null,
      roles: { some: { rol: { clave: 'superadmin' } } },
      ...(ambito === undefined ? {} : { id: { in: [...ambito.superadmins] } }),
    },
    select: SELECCION_DESTINATARIO,
    orderBy: { id: 'asc' },
  });
}

const SELECCION_DESTINATARIO = {
  id: true,
  nombres: true,
  empresa_id: true,
  aseguradora_id: true,
  roles: { select: { sede_id: true, rol: { select: { clave: true } } } },
} as const;

/** Los pares y las aprobaciones del Tablero (RN-REP-04) de varias empresas. */
export const leerCumplimiento = (
  tx: TransaccionPrisma,
  empresaIds: string[],
): Promise<DatosCumplimiento> =>
  cargarCumplimiento(tx, { empresa: null, empresaIds, usuarioIds: null });

/** Pólizas no anuladas de las empresas, agrupadas. */
export async function leerPolizas(
  tx: TransaccionPrisma,
  empresas: readonly string[],
): Promise<Map<string, PolizaAviso[]>> {
  const filas: PolizaAviso[] = await tx.polizaSctr.findMany({
    where: { empresa_id: { in: [...empresas] }, estado: { not: 'anulada' } },
    select: {
      id: true,
      empresa_id: true,
      numero: true,
      vigencia_desde: true,
      vigencia_hasta: true,
      estado: true,
      creado_en: true,
    },
  });
  const mapa = new Map<string, PolizaAviso[]>();
  for (const p of filas) mapa.set(p.empresa_id, [...(mapa.get(p.empresa_id) ?? []), p]);
  return mapa;
}

/**
 * Certificados en «Vencido» que vencieron entre dos días (inclusive), de trabajadores activos y sin
 * otro más nuevo del mismo curso (ya recertificó).
 */
export async function leerCertificadosVencidos(
  tx: TransaccionPrisma,
  d: { empresas: readonly string[]; desde: Date; hasta: Date },
) {
  const filas = await tx.certificado.findMany({
    where: {
      empresa_id: { in: [...d.empresas] },
      estado: 'vencido',
      vence_en: { gte: d.desde, lte: d.hasta },
      usuario: { estado: 'activo', eliminado_en: null },
    },
    select: {
      id: true,
      empresa_id: true,
      usuario_id: true,
      curso_id: true,
      emitido_en: true,
      vence_en: true,
      usuario: { select: { nombres: true } },
      curso: { select: { titulo: true, portada_url: true } },
    },
    orderBy: [{ vence_en: 'asc' }, { id: 'asc' }],
  });
  if (filas.length === 0) return [];
  const otros = await tx.certificado.findMany({
    where: {
      empresa_id: { in: [...d.empresas] },
      usuario_id: { in: [...new Set(filas.map((f) => f.usuario_id))] },
      estado: { in: ['vigente', 'por_vencer'] },
    },
    select: { usuario_id: true, curso_id: true },
  });
  const vigentes = new Set(otros.map((o) => `${o.usuario_id}|${o.curso_id}`));
  return filas.filter((f) => !vigentes.has(`${f.usuario_id}|${f.curso_id}`));
}

/** Avisos que no cuentan como correos fallidos: si fallan, no generan otro aviso (sin bucle). */
export const FUERA_DE_FALLIDOS = ['correos_fallidos', 'integracion_caida'];

/** Correos rebotados o fallidos entre dos instantes. */
export const contarFallidos = (
  tx: TransaccionPrisma,
  d: { desde: Date; antesDe: Date },
): Promise<number> =>
  tx.envioMensaje.count({
    where: {
      canal: 'correo',
      estado: { in: ['rebotado', 'fallido'] },
      actualizado_en: { gte: d.desde, lt: d.antesDe },
      plantilla: { clave: { notIn: FUERA_DE_FALLIDOS } },
    },
  });

/** Correos que salieron, pedidos entre dos instantes. */
export const contarEnviados = (
  tx: TransaccionPrisma,
  d: { desde: Date; antesDe: Date },
): Promise<number> =>
  tx.envioMensaje.count({
    where: {
      canal: 'correo',
      estado: { in: ['enviado', 'entregado', 'leido'] },
      creado_en: { gte: d.desde, lt: d.antesDe },
    },
  });
