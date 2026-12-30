import { Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type ConfigConActivaciones,
  type ConfigPractica,
  configPracticaVigente,
  CURSOS_CON_LISTA,
  fechaDeLima,
  listaPractica,
  MENSAJES_PRACTICA,
  nuevasActivaciones,
  validarConfigPractica,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorValidacion } from '../comun/errores-negocio.js';
import { sinPermiso } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { ConfigPracticaRespuesta, GuardarConfigPracticaDto } from './practicas.dto.js';
import { cursosDeLaEmpresa, cursosGeneralesDe } from '../cursos/alcance-marca.js';
import { aseguradoraDeNovit } from '../organizacion/aseguradora-de-novit.js';

type Dueno = { empresa_id: string } | { aseguradora_id: string };

const SELECCION = {
  activa: true,
  cursos: true,
  activaciones: true,
  plazo_dias: true,
  quien_registra: true,
  repeticion_dias: true,
  vigencia: true,
  avisar_correo: true,
} as const;

/**
 * Configuración de la práctica en el puesto (T-170 #621, RN-PRA-01 y RN-PRA-02), como la del repaso: el
 * admin de aseguradora y NOVIT editan la general; el admin de empresa, la suya, que la reemplaza. Todo
 * cambio queda auditado.
 */
@Injectable()
export class ConfiguracionPracticaService {
  constructor(private readonly bd: BaseDatos) {}

  obtener(alcance: AlcanceSolicitud): Promise<ConfigPracticaRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => leer(tx, await duenoDe(tx, alcance)));
  }

  async guardar(
    alcance: AlcanceSolicitud,
    dto: GuardarConfigPracticaDto,
    ip: string | null,
    ahora = new Date(),
  ): Promise<ConfigPracticaRespuesta> {
    const r = validarConfigPractica({
      activa: dto.activa,
      cursos: dto.cursos,
      plazo_dias: dto.plazo_dias,
      quien_registra: dto.quien_registra,
      repeticion_dias: dto.repeticion_dias,
      vigencia: dto.vigencia,
      avisar_correo: dto.avisar_correo,
    });
    if (!r.ok) throw errorValidacion(r.errores.map((e) => ({ ...e, codigo: 'RN-PRA-02' })));
    const { valor } = r;
    return this.bd.conAlcance(alcance, async (tx) => {
      const dueno = await duenoDe(tx, alcance);
      const disponibles = new Set((await cursosDisponibles(tx, dueno)).map((c) => c.codigo));
      if (valor.cursos.some((c) => !disponibles.has(c))) {
        throw errorValidacion([
          { campo: 'cursos', codigo: 'RN-PRA-02', mensaje: MENSAJES_PRACTICA.cursoSinLista },
        ]);
      }
      const { vigente, propia } = await vigenteDe(tx, dueno);
      const datos = {
        ...valor,
        activaciones: nuevasActivaciones(vigente, valor, fechaDeLima(ahora)),
        actualizado_por: alcance.usuario_id,
      };
      const guardada = await tx.practicaConfig.upsert({
        where: 'empresa_id' in dueno ? dueno : { aseguradora_id: dueno.aseguradora_id },
        create: { ...dueno, ...datos },
        update: datos,
        select: { id: true },
      });
      await this.auditar(tx, alcance, dueno, 'configurar', guardada.id, ip, propia, valor);
      return leer(tx, dueno);
    });
  }

  /** La empresa deja la suya y vuelve a la general. */
  usarGeneral(alcance: AlcanceSolicitud, ip: string | null): Promise<ConfigPracticaRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const dueno = await duenoDe(tx, alcance);
      if (!('empresa_id' in dueno)) throw sinPermiso();
      const fila = await tx.practicaConfig.findFirst({
        where: dueno,
        select: { id: true, ...SELECCION },
      });
      if (fila !== null) {
        const { id, ...antes } = fila;
        await tx.practicaConfig.delete({ where: { id } });
        await this.auditar(tx, alcance, dueno, 'usar_general', id, ip, valores(antes), null);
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
    antes: ConfigPractica | null,
    despues: ConfigPractica | null,
  ): Promise<void> {
    await registrarAuditoria(tx, {
      usuario_id: alcance.usuario_id,
      empresa_id: 'empresa_id' in dueno ? dueno.empresa_id : null,
      accion: `practica.${accion}`,
      entidad: 'practica_config',
      entidad_id: id,
      ...(antes === null ? {} : { antes: { ...antes } }),
      ...(despues === null ? {} : { despues: { ...despues } }),
      ip,
    });
  }
}

/** Solo los valores que se configuran, sin las fechas de activación. */
const valores = (c: ConfigPractica): ConfigPractica => ({
  activa: c.activa,
  cursos: c.cursos,
  plazo_dias: c.plazo_dias,
  quien_registra: c.quien_registra,
  repeticion_dias: c.repeticion_dias,
  vigencia: c.vigencia,
  avisar_correo: c.avisar_correo,
});

type Fila = ConfigPractica & { activaciones: unknown };

function conActivaciones(f: Fila | null | undefined): ConfigConActivaciones | null {
  if (f == null) return null;
  const a = typeof f.activaciones === 'object' && f.activaciones !== null ? f.activaciones : {};
  const fechas = Object.entries(a).filter((x): x is [string, string] => typeof x[1] === 'string');
  return { ...valores(f), activaciones: Object.fromEntries(fechas) };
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
  return { aseguradora_id: alcance.marca?.id ?? (await aseguradoraDeNovit(tx)) };
}

/** Cursos publicados del catálogo general que ya tienen lista de pasos (RN-PRA-03). */
export async function cursosDisponibles(
  tx: TransaccionPrisma,
  dueno: Dueno | null,
): Promise<{ id: string; codigo: string; titulo: string }[]> {
  return tx.curso.findMany({
    where: {
      empresa_id: null,
      // T-172 (#625): los que ve su dueño; sin dueño (tareas del sistema), todos.
      ...(dueno === null
        ? {}
        : 'empresa_id' in dueno
          ? await cursosDeLaEmpresa(tx, dueno.empresa_id)
          : await cursosGeneralesDe(tx, dueno.aseguradora_id)),
      codigo: { in: [...CURSOS_CON_LISTA] },
      estado: 'publicado',
      eliminado_en: null,
    },
    orderBy: { titulo: 'asc' },
    select: { id: true, codigo: true, titulo: true },
  });
}

async function vigenteDe(tx: TransaccionPrisma, dueno: Dueno) {
  const seleccion = { ...SELECCION, actualizado_en: true, actualizado_por: true };
  const propia =
    'empresa_id' in dueno
      ? await tx.practicaConfig.findFirst({ where: dueno, select: seleccion })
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
  const deAseguradora = await tx.practicaConfig.findFirst({
    where: { aseguradora_id: aseguradoraId },
    select: seleccion,
  });
  const { creado_en } = await tx.aseguradora.findUniqueOrThrow({
    where: { id: aseguradoraId },
    select: { creado_en: true },
  });
  return {
    aseguradoraId,
    propia: conActivaciones('empresa_id' in dueno ? propia : deAseguradora),
    fila: propia ?? deAseguradora,
    origen: propia !== null ? 'empresa' : deAseguradora !== null ? 'aseguradora' : 'inicial',
    vigente: configPracticaVigente(
      conActivaciones(propia),
      conActivaciones(deAseguradora),
      fechaDeLima(creado_en),
    ),
  } as const;
}

async function leer(tx: TransaccionPrisma, dueno: Dueno): Promise<ConfigPracticaRespuesta> {
  const { vigente, fila, origen, aseguradoraId } = await vigenteDe(tx, dueno);
  const general = 'aseguradora_id' in dueno;
  const cursos = await cursosDisponibles(tx, dueno);
  return {
    ...valores(vigente),
    origen,
    general,
    actualizado_en: fila?.actualizado_en.toISOString() ?? null,
    empresas_con_propia: general
      ? await tx.practicaConfig.count({ where: { empresa: { aseguradora_id: aseguradoraId } } })
      : 0,
    cursos_disponibles: cursos.map(({ codigo, titulo }) => ({
      codigo,
      titulo,
      pasos: listaPractica(codigo)?.pasos.length ?? 0,
    })),
  };
}

/** Configuración vigente de cada empresa activa (listas, reporte, Inicio y avisos). */
export async function configuracionesDePractica(
  tx: TransaccionPrisma,
  empresaIds: readonly string[],
): Promise<Map<string, ConfigConActivaciones>> {
  const empresas = await tx.empresa.findMany({
    where: { id: { in: [...empresaIds] }, estado: 'activa', eliminado_en: null },
    select: { id: true, aseguradora_id: true },
  });
  const aseguradoras = await tx.aseguradora.findMany({
    where: { id: { in: [...new Set(empresas.map((e) => e.aseguradora_id))] } },
    select: { id: true, creado_en: true },
  });
  const filas = await tx.practicaConfig.findMany({
    where: {
      OR: [
        { empresa_id: { in: empresas.map((e) => e.id) } },
        { aseguradora_id: { in: aseguradoras.map((a) => a.id) } },
      ],
    },
    select: { empresa_id: true, aseguradora_id: true, ...SELECCION },
  });
  const deEmpresa = new Map(filas.map((f) => [f.empresa_id, f]));
  const deAseguradora = new Map(filas.map((f) => [f.aseguradora_id, f]));
  const desde = new Map(aseguradoras.map((a) => [a.id, a.creado_en]));
  return new Map(
    empresas.map((e) => [
      e.id,
      configPracticaVigente(
        conActivaciones(deEmpresa.get(e.id)),
        conActivaciones(deAseguradora.get(e.aseguradora_id)),
        fechaDeLima(desde.get(e.aseguradora_id) ?? new Date(0)),
      ),
    ]),
  );
}
