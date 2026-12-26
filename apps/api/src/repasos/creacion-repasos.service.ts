import { Inject, Injectable, Logger } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  type ConfigRepaso,
  cursoConRepaso,
  DIAS_DE_GRACIA,
  enlaceDelCorreo,
  fechaCorta,
  fechaDeLima,
  idsSorteados,
  repasoQueToca,
  rutaDelCorreo,
  sortearPreguntas,
  venceRepaso,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { esViolacionUnica } from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { imagenDeCurso } from '../notificaciones/imagen-curso.js';
import { Notificaciones } from '../notificaciones/notificaciones.service.js';
import { esHorarioNocturno } from '../notificaciones/reglas-envio.js';
import { configuracionesVigentes } from './configuracion-repaso.service.js';

const PLANTILLA = 'repaso_disponible';
const DIA_MS = 86_400_000;

export interface ResumenRepasos {
  creados: number;
  avisados: number;
  cerrados: number;
  fallidos: number;
}

interface Candidato {
  matricula_id: string;
  empresa_id: string;
  usuario_id: string;
  curso_id: string;
  dia: number;
}

/**
 * JOB del repaso (T-160 #601, RN-RPS-03 y RN-RPS-04). Cada corrida cierra los repasos con el plazo
 * cumplido, crea los que tocan hoy y avisa los que faltan avisar. Idempotente: un repaso por matrícula y
 * día (único en la base) y un aviso por repaso (clave de idempotencia). Entre las 21:00 y las 07:00 solo
 * cierra.
 */
@Injectable()
export class CreacionRepasosService {
  private readonly logger = new Logger('Repasos');

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async correr(ahora = new Date(), empresaIds?: readonly string[]): Promise<ResumenRepasos> {
    const r: ResumenRepasos = { creados: 0, avisados: 0, cerrados: 0, fallidos: 0 };
    const deEmpresas = empresaIds === undefined ? {} : { empresa_id: { in: [...empresaIds] } };
    const { count } = await this.bd.conSistema((tx) =>
      tx.repaso.updateMany({
        where: { estado: 'pendiente', vence_en: { lt: ahora }, ...deEmpresas },
        data: { estado: 'no_respondido' },
      }),
    );
    r.cerrados = count;
    if (esHorarioNocturno(ahora)) return r;

    const hoy = fechaDeLima(ahora);
    const configs = await this.bd.conSistema((tx) => configuracionesVigentes(tx, empresaIds));
    const candidatos = await this.bd.conSistema((tx) => candidatosDeHoy(tx, configs, hoy));
    for (const c of candidatos) {
      const config = configs.get(c.empresa_id);
      if (config === undefined) continue;
      try {
        if (await this.bd.conSistema((tx) => crear(tx, c, config, hoy))) r.creados += 1;
      } catch (error) {
        // Dos corridas a la vez: la otra ya lo creó.
        if (esViolacionUnica(error)) continue;
        r.fallidos += 1;
        this.logger.error(`No se pudo crear el repaso de ${c.matricula_id}.`, error);
      }
    }
    await this.avisar(ahora, deEmpresas, r);
    return r;
  }

  /** Avisa los creados sin avisar: campana siempre y correo si la configuración lo pide. */
  private async avisar(
    ahora: Date,
    deEmpresas: { empresa_id?: { in: string[] } },
    r: ResumenRepasos,
  ): Promise<void> {
    const filas = await this.bd.conSistema((tx) =>
      tx.repaso.findMany({
        where: { estado: 'pendiente', avisado_en: null, vence_en: { gte: ahora }, ...deEmpresas },
        orderBy: { creado_en: 'asc' },
        select: {
          id: true,
          dia: true,
          empresa_id: true,
          usuario_id: true,
          avisar_correo: true,
          preguntas: true,
          vence_en: true,
          usuario: { select: { nombres: true } },
          curso: { select: { titulo: true, portada_url: true } },
        },
      }),
    );
    for (const f of filas) {
      const parametros = { repaso_id: f.id };
      const titulo = `Tienes un repaso corto de ${f.curso.titulo}`.slice(0, 120);
      const enlace = rutaDelCorreo(PLANTILLA, parametros);
      try {
        if (f.avisar_correo) {
          await this.notificaciones.enviar({
            plantilla: PLANTILLA,
            usuario_id: f.usuario_id,
            empresa_id: f.empresa_id,
            variables: {
              nombre: f.usuario.nombres,
              curso: f.curso.titulo,
              dias: String(f.dia),
              cantidad: String(idsSorteados(f.preguntas).length),
              vence_en: fechaCorta(fechaDeLima(f.vence_en)),
              enlace: enlaceDelCorreo(PLANTILLA, this.config.WEB_ORIGEN, parametros),
              ...imagenDeCurso(f.curso.portada_url),
            },
            origen: 'aviso',
            audiencia: 'trabajador',
            canales: ['correo'],
            clave_idempotencia: `repaso:${f.id}`,
            campana: { tipo: 'repaso', titulo, enlace },
          });
        }
        await this.bd.conSistema(async (tx) => {
          const { count } = await tx.repaso.updateMany({
            where: { id: f.id, avisado_en: null },
            data: { avisado_en: ahora },
          });
          if (count === 1 && !f.avisar_correo) {
            await tx.notificacion.create({
              data: { usuario_id: f.usuario_id, tipo: 'repaso', titulo, enlace },
            });
          }
        });
        r.avisados += 1;
      } catch (error) {
        // La corrida siguiente lo vuelve a intentar.
        r.fallidos += 1;
        this.logger.error(`No se pudo avisar el repaso ${f.id}.`, error);
      }
    }
  }
}

/** RN-RPS-03: certificados cuyo repaso toca hoy; de cada trabajador y curso, solo el más reciente. */
async function candidatosDeHoy(
  tx: TransaccionPrisma,
  configs: ReadonlyMap<string, ConfigRepaso>,
  hoy: Date,
): Promise<Candidato[]> {
  const activas = [...configs].filter(([, c]) => c.activo);
  const dias = new Set(activas.flatMap(([, c]) => c.dias));
  if (dias.size === 0) return [];
  const fechas = [...dias].flatMap((d) =>
    Array.from(
      { length: DIAS_DE_GRACIA + 1 },
      (_, k) => new Date(hoy.getTime() - (d + k) * DIA_MS),
    ),
  );
  const filas = await tx.certificado.findMany({
    where: {
      empresa_id: { in: activas.map(([id]) => id) },
      emitido_en: { in: fechas },
      estado: { in: ['vigente', 'por_vencer'] },
      usuario: { estado: 'activo', eliminado_en: null },
      curso: { estado: 'publicado', eliminado_en: null },
    },
    select: {
      matricula_id: true,
      empresa_id: true,
      usuario_id: true,
      curso_id: true,
      emitido_en: true,
      curso: { select: { id: true, alto_riesgo: true } },
    },
  });
  const tocan = filas.flatMap((f) => {
    const config = configs.get(f.empresa_id);
    if (config === undefined || !cursoConRepaso(config, f.curso)) return [];
    const dia = repasoQueToca(config.dias, f.emitido_en, hoy);
    return dia === null ? [] : [{ ...f, dia }];
  });
  if (tocan.length === 0) return [];
  const usuarios = [...new Set(tocan.map((t) => t.usuario_id))];
  const [ultimos, hechos] = [
    await tx.certificado.findMany({
      where: { usuario_id: { in: usuarios }, estado: { not: 'revocado' } },
      select: { usuario_id: true, curso_id: true, emitido_en: true },
    }),
    await tx.repaso.findMany({
      where: { matricula_id: { in: tocan.map((t) => t.matricula_id) } },
      select: { matricula_id: true, dia: true },
    }),
  ];
  const ultimo = new Map<string, number>();
  for (const u of ultimos) {
    const k = `${u.usuario_id}|${u.curso_id}`;
    ultimo.set(k, Math.max(ultimo.get(k) ?? 0, u.emitido_en.getTime()));
  }
  const ya = new Set(hechos.map((h) => `${h.matricula_id}|${String(h.dia)}`));
  return tocan
    .filter(
      (t) =>
        ultimo.get(`${t.usuario_id}|${t.curso_id}`) === t.emitido_en.getTime() &&
        !ya.has(`${t.matricula_id}|${String(t.dia)}`),
    )
    .map(({ matricula_id, empresa_id, usuario_id, curso_id, dia }) => ({
      matricula_id,
      empresa_id,
      usuario_id,
      curso_id,
      dia,
    }));
}

/** Crea el repaso con preguntas que no salieron en los anteriores del curso. Sin banco, no se crea. */
async function crear(
  tx: TransaccionPrisma,
  c: Candidato,
  config: ConfigRepaso,
  hoy: Date,
): Promise<boolean> {
  const banco = await tx.pregunta.findMany({
    where: { banco: { curso_id: c.curso_id }, eliminado_en: null },
    orderBy: { creado_en: 'asc' },
    select: {
      id: true,
      tipo: true,
      enunciado: true,
      retroalimentacion: true,
      alternativas: {
        orderBy: { letra: 'asc' },
        select: { id: true, letra: true, texto: true, es_correcta: true },
      },
    },
  });
  if (banco.length === 0) return false;
  const anteriores = await tx.repaso.findMany({
    where: { usuario_id: c.usuario_id, curso_id: c.curso_id },
    orderBy: { creado_en: 'asc' },
    select: { preguntas: true },
  });
  const preguntas = sortearPreguntas(
    banco,
    config.preguntas,
    Math.random,
    anteriores.map((a) => idsSorteados(a.preguntas)),
  );
  await tx.repaso.create({
    data: {
      ...c,
      preguntas: preguntas.map((p) => ({
        ...p,
        alternativas: p.alternativas.map((a) => ({ ...a })),
      })),
      avisar_correo: config.avisar_correo,
      vence_en: venceRepaso(hoy, config.plazo_dias),
    },
  });
  return true;
}
