import {
  CATALOGO_CORREOS,
  configDelCorreo,
  eventoDeClave,
  type EventoAutomatizacion,
  plantillaCorreo,
} from '@novit/reglas';
import type { TransaccionPrisma } from './alcance.js';

/** Automatización con la que empieza cada empresa (T-135 #562): una por evento del catálogo. */
export interface EventoBase {
  clave: string;
  evento: EventoAutomatizacion;
  nombre: string;
  dias: number;
  activa: boolean;
}

export const AUTOMATIZACIONES_BASE: readonly EventoBase[] = CATALOGO_CORREOS.flatMap((p) => {
  const evento = eventoDeClave(p.clave);
  return evento === null
    ? []
    : [
        {
          clave: p.clave,
          evento,
          nombre: p.nombre,
          dias: p.config?.tipo === 'dias' ? p.config.valor : 0,
          activa: p.inicia,
        },
      ];
});

/**
 * T-135 (#562): crea en cada empresa las automatizaciones de base que le faltan, sin tocar los eventos
 * que ya tienen una. Se llama al crear una empresa y al empezar la evaluación diaria, que completa a
 * las que existían. `vigente_desde` = `ahora`: ninguna avisa por lo ocurrido antes de crearse.
 * Quedan `de_base`: mientras la empresa no las cambie, rigen el estado y los días de NOVIT.
 * Idempotente; el bloqueo evita que dos evaluaciones a la vez las dupliquen. Devuelve cuántas creó.
 */
export async function asegurarAutomatizacionesBase(
  tx: TransaccionPrisma,
  ahora: Date,
  empresas?: readonly string[],
): Promise<number> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('t135_automatizaciones_base', 0))`;
  const filas = await tx.empresa.findMany({
    where: {
      eliminado_en: null,
      ...(empresas === undefined ? {} : { id: { in: [...empresas] } }),
    },
    select: { id: true, automatizaciones: { select: { evento: true } } },
  });
  const faltan = filas.flatMap((e) =>
    AUTOMATIZACIONES_BASE.filter((b) => !e.automatizaciones.some((a) => a.evento === b.evento)).map(
      (b) => ({ empresa_id: e.id, base: b }),
    ),
  );
  if (faltan.length === 0) return 0;
  const plantillas = await tx.plantillaMensaje.findMany({
    where: { clave: { in: AUTOMATIZACIONES_BASE.map((b) => b.clave) }, canal: 'correo' },
    select: {
      id: true,
      clave: true,
      ajustes: {
        where: { empresa_id: null, aseguradora_id: null },
        select: { activa: true, config: true },
      },
    },
  });
  const porClave = new Map(plantillas.map((p) => [p.clave, p]));
  const data = faltan.flatMap(({ empresa_id, base }) => {
    const plantilla = porClave.get(base.clave);
    // Una base sin sembrar no tiene las plantillas de automatización: se completa después.
    if (plantilla === undefined) return [];
    // Los valores de NOVIT (RN-NOT-08 y RN-NOT-09) mandan sobre los del catálogo.
    const correo = plantillaCorreo(base.clave);
    const ajuste = plantilla.ajustes[0] ?? null;
    const config = correo === undefined ? null : configDelCorreo(correo, ajuste, null);
    return [
      {
        empresa_id,
        plantilla_id: plantilla.id,
        nombre: base.nombre,
        evento: base.evento,
        dias: config?.tipo === 'dias' ? config.valor : base.dias,
        activa: ajuste?.activa ?? base.activa,
        vigente_desde: ahora,
        de_base: true,
      },
    ];
  });
  if (data.length === 0) return 0;
  return (await tx.automatizacion.createMany({ data })).count;
}
