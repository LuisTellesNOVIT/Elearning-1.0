import type { TransaccionPrisma } from '@novit/db';
import {
  type AjustePlataforma,
  type ConfigCorreo,
  configDelCorreo,
  correoActivo,
  type DuenoAjuste,
  duenoDelAjuste,
  eventoDelCorreo,
  type EventoAutomatizacion,
  type PlantillaCorreo,
  plantillaCorreo,
} from '@novit/reglas';

/** Estado y momento vigentes de un correo para una empresa, una aseguradora o la plataforma. */
export interface MomentoCorreo {
  /** RN-NOT-08: si el correo sale. */
  activa: boolean;
  /** RN-NOT-09: días, umbral o frecuencia; null si el correo sale en el momento del hecho. */
  config: ConfigCorreo | null;
}

/** Ajuste de una empresa o una aseguradora, ya con sus automatizaciones. */
export interface AjustePropio {
  activa: boolean | null;
  config: unknown;
}

const CAMPO_DUENO = { empresa: 'empresa_id', aseguradora: 'aseguradora_id' } as const;

/** Filas de NOVIT (sin empresa ni aseguradora), por clave de plantilla. */
export async function ajustesDePlataforma(
  tx: TransaccionPrisma,
  claves?: readonly string[],
): Promise<Map<string, AjustePlataforma>> {
  const filas = await tx.plantillaAjuste.findMany({
    where: {
      empresa_id: null,
      aseguradora_id: null,
      ...(claves === undefined ? {} : { plantilla: { clave: { in: [...claves] } } }),
    },
    select: {
      asunto: true,
      mensaje: true,
      boton: true,
      activa: true,
      config: true,
      plantilla: { select: { clave: true } },
    },
  });
  return new Map(filas.map(({ plantilla, ...f }) => [plantilla.clave, f]));
}

/** Clave del correo del catálogo de un evento de automatización. */
const claveDelEvento = (evento: EventoAutomatizacion): string => `automatizacion_${evento}`;

/** Lo guardado de una automatización que decide si sale y cuándo. */
export interface AutomatizacionGuardada {
  evento: EventoAutomatizacion;
  de_base: boolean;
  activa: boolean;
  dias: number | null;
}

/**
 * RN-NOT-09 (T-135 #562): automatizaciones con su estado y sus días vigentes. Una `de_base` que la
 * empresa no ha cambiado usa los de NOVIT o, si no los tocó, los del catálogo; las demás, los suyos.
 * `corre`: si la evaluación la toma. Es `activa`, salvo que NOVIT haya apagado un correo que el catálogo
 * trae encendido: el correo no sale, pero el aviso sigue en la campana (RN-NOT-08).
 */
export async function automatizacionesVigentes<T extends AutomatizacionGuardada>(
  tx: TransaccionPrisma,
  filas: readonly T[],
): Promise<(T & { corre: boolean })[]> {
  const claves = [...new Set(filas.filter((f) => f.de_base).map((f) => claveDelEvento(f.evento)))];
  const ajustes =
    claves.length === 0
      ? new Map<string, AjustePlataforma>()
      : await ajustesDePlataforma(tx, claves);
  return filas.map((f) => {
    const p = f.de_base ? plantillaCorreo(claveDelEvento(f.evento)) : undefined;
    if (p === undefined) return { ...f, corre: f.activa };
    const novit = ajustes.get(p.clave) ?? null;
    const config = configDelCorreo(p, novit, null);
    const activa = correoActivo(p, novit, null);
    return {
      ...f,
      activa,
      dias: config?.tipo === 'dias' ? config.valor : f.dias,
      corre: activa || (novit?.activa === false && p.inicia),
    };
  });
}

/**
 * Ajustes propios de las empresas o aseguradoras `ids`, por id y clave. En los correos de
 * automatización de una empresa manda su automatización (HU-A08): la activa más antigua del evento o,
 * si no hay ninguna activa, la más antigua. Si esa es de base y sin cambios, no hay ajuste propio.
 */
export async function ajustesPropios(
  tx: TransaccionPrisma,
  dueno: Exclude<DuenoAjuste, 'plataforma'>,
  ids: readonly string[],
  plantillas: readonly PlantillaCorreo[],
): Promise<Map<string, Map<string, AjustePropio>>> {
  const mapa = new Map<string, Map<string, AjustePropio>>(ids.map((id) => [id, new Map()]));
  const campo = CAMPO_DUENO[dueno];
  const filas = await tx.plantillaAjuste.findMany({
    where: {
      [campo]: { in: [...ids] },
      plantilla: { clave: { in: plantillas.map((p) => p.clave) } },
    },
    select: {
      empresa_id: true,
      aseguradora_id: true,
      activa: true,
      config: true,
      plantilla: { select: { clave: true } },
    },
  });
  for (const f of filas) {
    mapa.get(f[campo] ?? '')?.set(f.plantilla.clave, { activa: f.activa, config: f.config });
  }
  if (dueno !== 'empresa') return mapa;
  const eventos = new Map<EventoAutomatizacion, string>();
  for (const p of plantillas) {
    const evento = eventoDelCorreo(p);
    if (evento !== null) eventos.set(evento, p.clave);
  }
  if (eventos.size === 0) return mapa;
  const guardadas = await tx.automatizacion.findMany({
    where: { empresa_id: { in: [...ids] }, evento: { in: [...eventos.keys()] } },
    orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
    select: { empresa_id: true, evento: true, de_base: true, activa: true, dias: true },
  });
  const automatizaciones = await automatizacionesVigentes(tx, guardadas);
  // La última escrita gana: la activa más antigua.
  automatizaciones.sort((a, b) => Number(a.activa) - Number(b.activa));
  for (const a of automatizaciones) {
    const clave = eventos.get(a.evento) ?? '';
    if (a.de_base) {
      mapa.get(a.empresa_id)?.delete(clave);
      continue;
    }
    mapa.get(a.empresa_id)?.set(clave, {
      activa: a.activa,
      config: a.dias === null ? null : { tipo: 'dias', valor: a.dias },
    });
  }
  return mapa;
}

/**
 * RN-NOT-08 y RN-NOT-09: estado y momento de un correo para cada empresa o aseguradora de `ids`, en
 * dos o tres consultas. Los ids son de quien configura ese correo (`duenoDelAjuste`): empresas en los
 * roles trabajador, supervisor y admin_empresa; aseguradoras en admin_aseguradora. En los de
 * superadmin y «todos» solo manda NOVIT: todos los ids reciben lo mismo.
 */
export async function momentosDelCorreo(
  tx: TransaccionPrisma,
  clave: string,
  ids: readonly string[],
): Promise<Map<string, MomentoCorreo>> {
  const p = plantillaCorreo(clave);
  if (p === undefined) throw new Error(`«${clave}» no está en el catálogo de correos.`);
  const plataforma = (await ajustesDePlataforma(tx, [clave])).get(clave) ?? null;
  const dueno = duenoDelAjuste(p);
  const propios =
    dueno === 'plataforma' || ids.length === 0 ? null : await ajustesPropios(tx, dueno, ids, [p]);
  return new Map(
    ids.map((id) => {
      const propia = propios?.get(id)?.get(clave) ?? null;
      return [
        id,
        {
          activa: correoActivo(p, plataforma, propia),
          config: configDelCorreo(p, plataforma, propia),
        },
      ];
    }),
  );
}

/** Lo mismo para una sola empresa o aseguradora; sin id, lo que fija NOVIT para la plataforma. */
export async function momentoDelCorreo(
  tx: TransaccionPrisma,
  clave: string,
  id: string | null = null,
): Promise<MomentoCorreo> {
  if (id !== null) {
    const m = (await momentosDelCorreo(tx, clave, [id])).get(id);
    if (m !== undefined) return m;
  }
  const p = plantillaCorreo(clave);
  if (p === undefined) throw new Error(`«${clave}» no está en el catálogo de correos.`);
  const plataforma = (await ajustesDePlataforma(tx, [clave])).get(clave) ?? null;
  return {
    activa: correoActivo(p, plataforma, null),
    config: configDelCorreo(p, plataforma, null),
  };
}
