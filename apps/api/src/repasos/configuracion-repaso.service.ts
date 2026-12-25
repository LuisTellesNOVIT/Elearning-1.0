import { Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type ConfigRepaso,
  configRepasoVigente,
  MENSAJES_REPASO,
  validarConfigRepaso,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorValidacion } from '../comun/errores-negocio.js';
import { sinPermiso } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { ConfigRepasoRespuesta, GuardarConfigRepasoDto } from './repasos.dto.js';

type Dueno = { empresa_id: string } | { aseguradora_id: string };

export const SELECCION_CONFIG = {
  activo: true,
  dias: true,
  preguntas: true,
  alcance: true,
  curso_ids: true,
  plazo_dias: true,
  avisar_correo: true,
} as const;

/**
 * Configuración del repaso (T-160 #601, RN-RPS-01 y RN-RPS-02): el admin de aseguradora y NOVIT editan
 * la general; el admin de empresa, la suya, que la reemplaza. Un cambio vale para los repasos que aún
 * no se crean. Todo cambio queda auditado.
 */
@Injectable()
export class ConfiguracionRepasoService {
  constructor(private readonly bd: BaseDatos) {}

  obtener(alcance: AlcanceSolicitud): Promise<ConfigRepasoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => leer(tx, await duenoDe(tx, alcance)));
  }

  async guardar(
    alcance: AlcanceSolicitud,
    dto: GuardarConfigRepasoDto,
    ip: string | null,
  ): Promise<ConfigRepasoRespuesta> {
    const r = validarConfigRepaso({
      activo: dto.activo,
      dias: dto.dias,
      preguntas: dto.preguntas,
      alcance: dto.alcance,
      curso_ids: dto.curso_ids.map((c) => c.toLowerCase()),
      plazo_dias: dto.plazo_dias,
      avisar_correo: dto.avisar_correo,
    });
    if (!r.ok) throw errorValidacion(r.errores.map((e) => ({ ...e, codigo: 'RN-RPS-02' })));
    const { valor } = r;
    return await this.bd.conAlcance(alcance, async (tx) => {
      const dueno = await duenoDe(tx, alcance);
      if (valor.alcance === 'elegidos') {
        const suyos = new Set((await cursosDe(tx, dueno)).map((c) => c.id));
        if (valor.curso_ids.some((id) => !suyos.has(id))) {
          throw errorValidacion([
            { campo: 'curso_ids', codigo: 'RN-RPS-02', mensaje: MENSAJES_REPASO.cursoAjeno },
          ]);
        }
      }
      const antes = await tx.repasoConfig.findFirst({ where: dueno, select: SELECCION_CONFIG });
      const guardada = await tx.repasoConfig.upsert({
        where: 'empresa_id' in dueno ? dueno : { aseguradora_id: dueno.aseguradora_id },
        create: { ...dueno, ...valor, actualizado_por: alcance.usuario_id },
        update: { ...valor, actualizado_por: alcance.usuario_id },
        select: { id: true },
      });
      await this.auditar(tx, alcance, dueno, 'configurar', guardada.id, ip, antes, valor);
      return leer(tx, dueno);
    });
  }

  /** La empresa deja la suya y vuelve a la general. */
  usarGeneral(alcance: AlcanceSolicitud, ip: string | null): Promise<ConfigRepasoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const dueno = await duenoDe(tx, alcance);
      if (!('empresa_id' in dueno)) throw sinPermiso();
      const fila = await tx.repasoConfig.findFirst({
        where: dueno,
        select: { id: true, ...SELECCION_CONFIG },
      });
      if (fila !== null) {
        const { id, ...antes } = fila;
        await tx.repasoConfig.delete({ where: { id } });
        await this.auditar(tx, alcance, dueno, 'usar_general', id, ip, antes, null);
      }
      return leer(tx, dueno);
    });
  }

  private async auditar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    dueno: Dueno,
    accion: string,
    id: string,
    ip: string | null,
    antes: ConfigRepaso | null,
    despues: ConfigRepaso | null,
  ): Promise<void> {
    await registrarAuditoria(tx, {
      usuario_id: alcance.usuario_id,
      empresa_id: 'empresa_id' in dueno ? dueno.empresa_id : null,
      accion: `repaso.${accion}`,
      entidad: 'repaso_config',
      entidad_id: id,
      ...(antes === null ? {} : { antes: { ...antes } }),
      ...(despues === null ? {} : { despues: { ...despues } }),
      ip,
    });
  }
}

/** De quién es la configuración que ve y edita la persona. */
async function duenoDe(tx: TransaccionPrisma, alcance: AlcanceSolicitud): Promise<Dueno> {
  if (alcance.alcance === 'empresa' && alcance.empresa_id !== null) {
    return { empresa_id: alcance.empresa_id };
  }
  if (alcance.alcance === 'aseguradora' && alcance.aseguradora_id !== null) {
    return { aseguradora_id: alcance.aseguradora_id };
  }
  if (alcance.alcance !== 'todo') throw sinPermiso();
  // NOVIT opera la plataforma para una aseguradora: la primera creada.
  const a = await tx.aseguradora.findFirst({
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  if (a === null) throw sinPermiso();
  return { aseguradora_id: a.id };
}

/** Cursos publicados que se pueden elegir: el catálogo general y, para una empresa, los suyos. */
function cursosDe(tx: TransaccionPrisma, dueno: Dueno) {
  return tx.curso.findMany({
    where: {
      estado: 'publicado',
      eliminado_en: null,
      OR: [
        { empresa_id: null },
        ...('empresa_id' in dueno ? [{ empresa_id: dueno.empresa_id }] : []),
      ],
    },
    orderBy: { titulo: 'asc' },
    select: { id: true, titulo: true, alto_riesgo: true },
  });
}

async function leer(tx: TransaccionPrisma, dueno: Dueno): Promise<ConfigRepasoRespuesta> {
  const seleccion = { ...SELECCION_CONFIG, actualizado_en: true };
  const propia =
    'empresa_id' in dueno
      ? await tx.repasoConfig.findFirst({ where: dueno, select: seleccion })
      : null;
  const aseguradoraId =
    'aseguradora_id' in dueno
      ? dueno.aseguradora_id
      : (
          await tx.empresa.findUniqueOrThrow({
            where: { id: dueno.empresa_id },
            select: { aseguradora_id: true },
          })
        ).aseguradora_id;
  const deAseguradora = await tx.repasoConfig.findFirst({
    where: { aseguradora_id: aseguradoraId },
    select: seleccion,
  });
  const fila = propia ?? deAseguradora;
  const c = configRepasoVigente(propia, deAseguradora);
  const general = 'aseguradora_id' in dueno;
  return {
    activo: c.activo,
    dias: c.dias,
    preguntas: c.preguntas,
    alcance: c.alcance,
    curso_ids: c.curso_ids,
    plazo_dias: c.plazo_dias,
    avisar_correo: c.avisar_correo,
    origen: propia !== null ? 'empresa' : deAseguradora !== null ? 'aseguradora' : 'inicial',
    general,
    actualizado_en: fila?.actualizado_en.toISOString() ?? null,
    empresas_con_propia: general
      ? await tx.repasoConfig.count({ where: { empresa: { aseguradora_id: aseguradoraId } } })
      : 0,
    cursos: await cursosDe(tx, dueno),
  };
}

/** Configuración vigente de cada empresa activa (tarea de RN-RPS-03). */
export async function configuracionesVigentes(
  tx: TransaccionPrisma,
  empresaIds?: readonly string[],
): Promise<Map<string, ConfigRepaso>> {
  const empresas = await tx.empresa.findMany({
    where: {
      estado: 'activa',
      eliminado_en: null,
      ...(empresaIds === undefined ? {} : { id: { in: [...empresaIds] } }),
    },
    select: { id: true, aseguradora_id: true },
  });
  const filas = await tx.repasoConfig.findMany({
    select: { empresa_id: true, aseguradora_id: true, ...SELECCION_CONFIG },
  });
  const deEmpresa = new Map(filas.map((f) => [f.empresa_id, f]));
  const deAseguradora = new Map(filas.map((f) => [f.aseguradora_id, f]));
  return new Map(
    empresas.map((e) => [
      e.id,
      configRepasoVigente(deEmpresa.get(e.id), deAseguradora.get(e.aseguradora_id)),
    ]),
  );
}
