import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../observabilidad/monitor-programaciones.js';
import {
  semanaDeLima,
  semanaDeRachaPagada,
  semanaAnterior,
  siguienteCorridaLogros,
  siguienteCorridaRacha,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { MembresiaComunidades, type ResumenMembresia } from '../comunidades/membresia.service.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { LogrosService, type ResumenDiaria } from './logros.service.js';
import { PuntosService } from './puntos.service.js';

/** Temas de cola (nombres lógicos de CONSUMIDORES_VERCEL y PROGRAMACIONES_VERCEL). */
export const TEMA_LOGROS_RACHA = 'logros-racha';
export const TEMA_LOGROS_DIARIA = 'logros-diaria';

export interface CargaTareaLogros {
  programada_para?: string;
}

export interface ResumenRacha {
  semana: string;
  revisados: number;
  pagados: number;
}

/** Resumen del job diario: miembros de comunidades (RN-COM-09) e insignias diarias (P-159). */
export interface ResumenLogrosDiaria {
  membresia: ResumenMembresia;
  insignias: ResumenDiaria;
}

/** Semanas hacia atrás que se miran para contar la racha que se paga (basta con 2 seguidas). */
const SEMANAS_REVISADAS = 2;

/**
 * Jobs de logros y comunidades (T-33 #262):
 * - Lunes 00:15 de Lima (RN-LOG-04, P-133 #254): +100 a quien cerró una semana activa (al menos una
 *   lección completada) que lleva su racha a 2 o más semanas. Idempotente por (usuario, semana).
 * - Diario 00:30 de Lima (P-159 #323): sincroniza los miembros de las comunidades (RN-COM-09) y otorga
 *   las insignias diarias «Al día» y «Colaborador destacado» (HU-T10 #88), con aviso en la campana.
 *   La primera corrida después del despliegue hace antes el proceso retroactivo (RN-LOG-07).
 * Corren con el contexto del sistema (jobs entre empresas). La encuesta rápida no necesita cierre:
 * la cierra su `cierra_en` (RN-COM-04).
 */
@Injectable()
export class LogrosTareas implements OnModuleInit {
  private readonly logger = new Logger('LogrosTareas');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly bd: BaseDatos,
    private readonly puntos: PuntosService,
    private readonly membresia: MembresiaComunidades,
    private readonly logros: LogrosService,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaTareaLogros>(TEMA_LOGROS_RACHA, async (carga) => {
      await this.correr(TEMA_LOGROS_RACHA, carga, (a) => this.racha(a), siguienteCorridaRacha);
    });
    this.colas.registrarProcesador<CargaTareaLogros>(TEMA_LOGROS_DIARIA, async (carga) => {
      await this.correr(TEMA_LOGROS_DIARIA, carga, (a) => this.diaria(a), siguienteCorridaLogros);
    });
    if (!this.colas.tareasPeriodicasEnPlataforma) {
      await this.programar(TEMA_LOGROS_RACHA, siguienteCorridaRacha(new Date()));
      await this.programar(TEMA_LOGROS_DIARIA, siguienteCorridaLogros(new Date()));
    }
  }

  private async correr(
    tema: string,
    carga: CargaTareaLogros,
    tarea: (ahora: Date) => Promise<unknown>,
    siguiente: (desde: Date) => Date,
  ): Promise<void> {
    if (this.colas.tareasPeriodicasEnPlataforma) {
      await vigilar(this.monitor, tema, () => tarea(new Date()));
      return;
    }
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      await vigilar(this.monitor, tema, () => tarea(ahora));
    } finally {
      await this.programar(tema, siguiente(programada > ahora ? programada : ahora)).catch(
        (e: unknown) => {
          this.logger.error(`No se pudo programar la siguiente corrida de ${tema}.`, e);
        },
      );
    }
  }

  private async programar(tema: string, cuando: Date): Promise<void> {
    const programada_para = cuando.toISOString();
    await this.colas.encolar(tema, { programada_para } satisfies CargaTareaLogros, {
      claveIdempotencia: `${tema}:${programada_para}`,
      retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      periodica: true,
    });
  }

  /**
   * RN-LOG-04: paga la racha de la semana que cerró antes de `ahora`. Mira las semanas de Lima con
   * lecciones completadas de quienes completaron alguna en la semana cerrada. `empresas` limita la
   * corrida a esas empresas (corrida a mano y pruebas).
   */
  async racha(ahora: Date, empresas?: readonly string[]): Promise<ResumenRacha> {
    const cerrada = semanaAnterior(semanaDeLima(ahora));
    const desde = new Date(
      Date.parse(`${cerrada}T05:00:00Z`) - (SEMANAS_REVISADAS - 1) * 7 * 86_400_000,
    );
    const hasta = new Date(Date.parse(`${cerrada}T05:00:00Z`) + 7 * 86_400_000);
    return this.bd.conSistema(async (tx) => {
      const filas = await tx.progresoLeccion.findMany({
        where: {
          estado: 'completada',
          completada_en: { gte: desde, lt: hasta },
          matricula: {
            usuario: {
              eliminado_en: null,
              ...(empresas === undefined ? {} : { empresa_id: { in: [...empresas] } }),
            },
          },
        },
        select: { completada_en: true, matricula: { select: { usuario_id: true } } },
      });
      const semanas = new Map<string, Set<string>>();
      for (const f of filas) {
        if (f.completada_en === null) continue;
        const usuario = f.matricula.usuario_id;
        const conjunto = semanas.get(usuario) ?? new Set<string>();
        conjunto.add(semanaDeLima(f.completada_en));
        semanas.set(usuario, conjunto);
      }
      let pagados = 0;
      for (const [usuario, activas] of semanas) {
        const semana = semanaDeRachaPagada(activas, ahora);
        if (semana === null) continue;
        // RN-LOG-05 y RN-LOG-06 (HU-T10): el aviso de nivel y la insignia de 6 semanas.
        await this.logros.conNivel(tx, usuario, async () => {
          const r = await this.puntos.otorgarPuntos(
            tx,
            usuario,
            { motivo: 'racha', semana },
            ahora,
          );
          if (r.otorgados) pagados += 1;
        });
        await this.logros.trasRacha(tx, usuario, ahora);
      }
      return { semana: cerrada, revisados: semanas.size, pagados };
    });
  }

  /**
   * P-159 (#323): job diario de las 00:30. Sincroniza los miembros de las comunidades y después
   * revisa «Al día» y «Colaborador destacado» (HU-T10). `empresas` limita las insignias a esas
   * empresas (corrida a mano y pruebas).
   */
  async diaria(ahora: Date, empresas?: readonly string[]): Promise<ResumenLogrosDiaria> {
    const membresia = await this.sincronizarMiembros(empresas);
    const insignias = await this.logros.diaria(ahora, empresas);
    return { membresia, insignias };
  }

  /** RN-COM-09: sincronización de miembros de las comunidades de cada empresa. */
  private async sincronizarMiembros(
    empresasLimitadas?: readonly string[],
  ): Promise<ResumenMembresia> {
    const empresas = await this.bd.conSistema((tx) =>
      tx.comunidad.findMany({
        where: {
          estado: 'activa',
          ...(empresasLimitadas === undefined
            ? {}
            : { empresa_id: { in: [...empresasLimitadas] } }),
        },
        distinct: ['empresa_id'],
        select: { empresa_id: true },
      }),
    );
    let resumen: ResumenMembresia = { comunidades: 0, agregados: 0, quitados: 0 };
    for (const { empresa_id } of empresas) {
      // Una transacción por empresa: un error en una no deshace lo de las demás.
      try {
        const r = await this.bd.conSistema((tx) =>
          this.membresia.sincronizarEmpresa(tx, empresa_id),
        );
        resumen = {
          comunidades: resumen.comunidades + r.comunidades,
          agregados: resumen.agregados + r.agregados,
          quitados: resumen.quitados + r.quitados,
        };
      } catch (e) {
        this.logger.error(`No se pudo sincronizar las comunidades de la empresa ${empresa_id}.`, e);
      }
    }
    return resumen;
  }
}
