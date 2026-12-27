import { Injectable, Logger } from '@nestjs/common';
import { MARCA_MUESTRA, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  avisoDeNivel,
  type ClaveInsignia,
  conVocabulario,
  descripcionMovimiento,
  esColaboradorDestacado,
  estaAlDia,
  INSIGNIAS,
  INSIGNIAS_RETROACTIVAS,
  nivelPorPuntos,
  PUNTOS_POR_MOTIVO,
  semanaDeLima,
  TIPO_AVISO_NIVEL,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { cargarCumplimiento } from '../reportes/pares-cumplimiento.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { avisar, InsigniasService, obligatoriosPorUsuario, rachaDe } from './insignias.service.js';
import type { LogrosRespuesta } from './logros.dto.js';
import { PuntosService } from './puntos.service.js';

/** Insignias que se revisan al aprobar un curso (con el certificado emitido, P-159: «Al día»). */
const AL_APROBAR: readonly ClaveInsignia[] = [
  'primer_certificado',
  'maratonista',
  'a_la_primera',
  'puntaje_perfecto',
  'ruta_completa',
  'al_dia',
];

/** Acción de auditoría que marca el proceso retroactivo de RN-LOG-07 como hecho. */
export const ACCION_RETROACTIVO = 'logros.retroactivo';
const MOVIMIENTOS = 20;

/** Matrícula que pasó a aprobado (RN-LOG-02). */
export interface Aprobacion {
  usuario_id: string;
  matricula_id: string;
}

export interface ResumenDiaria {
  empresas: number;
  al_dia: number;
  colaborador_destacado: number;
  retroactivo: ResumenRetroactivo | null;
}

export interface ResumenRetroactivo {
  usuarios: number;
  puntos: number;
  insignias: number;
}

/**
 * Logros (HU-T10 #88; RN-LOG-01 a RN-LOG-08; P-133 #254, P-159 #323):
 * - Ganchos después de confirmar la lección completada (RN-LOG-01) y la matrícula aprobada (RN-LOG-02),
 *   con sus insignias y el aviso de nivel. Corren con el contexto del sistema (quien aprueba puede
 *   ser el admin o un job) y un fallo se registra sin deshacer lo de quien llamó: el proceso
 *   retroactivo y los únicos de registro_puntos lo reparan sin duplicar.
 * - Job diario de las 00:30 (P-159): «Al día» y «Colaborador destacado».
 * - Proceso retroactivo (RN-LOG-07): puntos e insignias de lo ya hecho, sin avisos.
 * - GET /me/logros (RN-LOG-08): solo lo propio.
 */
@Injectable()
export class LogrosService {
  private readonly logger = new Logger('Logros');

  constructor(
    private readonly bd: BaseDatos,
    private readonly puntos: PuntosService,
    private readonly insignias: InsigniasService,
  ) {}

  // ── Ganchos ──────────────────────────────────────────────────────────────

  /**
   * RN-LOG-01: +50 la primera vez que la lección pasa a completada en la matrícula (referencia
   * progreso_leccion.id) y la insignia de racha. La vista previa no guarda progreso, así que no suma.
   */
  async trasLeccion(
    usuarioId: string,
    progresoLeccionId: string,
    ahora = new Date(),
  ): Promise<void> {
    try {
      await this.bd.conSistema((tx) =>
        this.conNivel(tx, usuarioId, async () => {
          await this.puntos.otorgarPuntos(
            tx,
            usuarioId,
            { motivo: 'leccion', referenciaId: progresoLeccionId },
            ahora,
          );
          await this.insignias.revisar(tx, usuarioId, ['racha_6_semanas'], { ahora, avisar: true });
        }),
      );
    } catch (error) {
      this.logger.error(
        `No se pudieron otorgar los puntos de la lección ${progresoLeccionId}.`,
        error,
      );
    }
  }

  /**
   * RN-LOG-02: +200 por cada matrícula que pasó a aprobado (también la recertificación) y las
   * insignias de aprobar, incluida «Al día» al emitirse el certificado (P-159). Revocar o anular
   * después no descuenta: el libro de puntos es solo de inserción.
   */
  async trasAprobar(aprobaciones: readonly Aprobacion[], ahora = new Date()): Promise<void> {
    for (const a of aprobaciones) {
      try {
        await this.bd.conSistema((tx) =>
          this.conNivel(tx, a.usuario_id, async () => {
            await this.puntos.otorgarPuntos(
              tx,
              a.usuario_id,
              { motivo: 'curso_aprobado', referenciaId: a.matricula_id },
              ahora,
            );
            await this.insignias.revisar(tx, a.usuario_id, AL_APROBAR, { ahora, avisar: true });
          }),
        );
      } catch (error) {
        this.logger.error(
          `No se pudieron otorgar los logros de la matrícula ${a.matricula_id}.`,
          error,
        );
      }
    }
  }

  /** «Mentor» (RN-LOG-06): lo llama la comunidad (HU-T09 #87) después de confirmar un comentario. */
  async trasComentar(usuarioId: string, ahora = new Date()): Promise<void> {
    try {
      await this.bd.conSistema((tx) =>
        this.insignias.revisar(tx, usuarioId, ['mentor'], { ahora, avisar: true }),
      );
    } catch (error) {
      this.logger.error(`No se pudo revisar la insignia «Mentor» de ${usuarioId}.`, error);
    }
  }

  /** RN-LOG-04 y RN-LOG-06: la racha pagada el lunes puede completar las 6 semanas. */
  async trasRacha(tx: TransaccionPrisma, usuarioId: string, ahora: Date): Promise<void> {
    await this.insignias.revisar(tx, usuarioId, ['racha_6_semanas'], { ahora, avisar: true });
  }

  /**
   * RN-LOG-05 y RN-LOG-08: corre `trabajo` y, si los puntos de la persona cruzaron un umbral, deja el
   * aviso de su nuevo nivel. Un candado por persona pone en fila a dos ganchos simultáneos para que el
   * aviso salga una sola vez.
   */
  async conNivel(
    tx: TransaccionPrisma,
    usuarioId: string,
    trabajo: () => Promise<void>,
  ): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`logros:${usuarioId}`}))`;
    const antes = await this.puntos.total(tx, usuarioId);
    await trabajo();
    const despues = await this.puntos.total(tx, usuarioId);
    const aviso = avisoDeNivel(antes, despues);
    if (aviso !== null) await avisar(tx, usuarioId, [{ tipo: TIPO_AVISO_NIVEL, titulo: aviso }]);
  }

  // ── Job diario de las 00:30 (P-159 #323) ────────────────────────────────

  /**
   * «Al día» y «Colaborador destacado» en cada empresa activa (o en las de `empresas`), con aviso en
   * la campana. Una transacción por empresa: un error en una no deshace las demás. La primera corrida
   * programada después del despliegue hace antes el proceso retroactivo, sin avisos (RN-LOG-07); una
   * corrida limitada a `empresas` (a mano o en pruebas) no lo dispara.
   */
  async diaria(ahora: Date, empresas?: readonly string[]): Promise<ResumenDiaria> {
    const retroactivo = empresas === undefined ? await this.retroactivoPendiente(ahora) : null;
    const ids = await this.bd.conSistema((tx) =>
      tx.empresa.findMany({
        where: {
          estado: 'activa',
          ...(empresas === undefined ? {} : { id: { in: [...empresas] } }),
        },
        select: { id: true },
        orderBy: { id: 'asc' },
      }),
    );
    const resumen: ResumenDiaria = {
      empresas: 0,
      al_dia: 0,
      colaborador_destacado: 0,
      retroactivo,
    };
    for (const { id } of ids) {
      try {
        const r = await this.bd.conSistema((tx) => this.diariaDeEmpresa(tx, id, ahora));
        resumen.empresas += 1;
        resumen.al_dia += r.al_dia;
        resumen.colaborador_destacado += r.colaborador_destacado;
      } catch (error) {
        this.logger.error(
          `No se pudieron revisar las insignias diarias de la empresa ${id}.`,
          error,
        );
      }
    }
    return resumen;
  }

  private async diariaDeEmpresa(
    tx: TransaccionPrisma,
    empresaId: string,
    ahora: Date,
  ): Promise<{ al_dia: number; colaborador_destacado: number }> {
    const activos = new Set(
      (
        await tx.usuario.findMany({
          where: { empresa_id: empresaId, estado: 'activo', eliminado_en: null },
          select: { id: true },
        })
      ).map((u) => u.id),
    );
    let alDia = 0;
    let destacados = 0;
    const datos = await cargarCumplimiento(tx, {
      empresa: null,
      empresaIds: [empresaId],
      usuarioIds: null,
    });
    for (const [usuarioId, o] of obligatoriosPorUsuario(datos.pares)) {
      if (!activos.has(usuarioId) || !estaAlDia(o)) continue;
      const nuevas = await this.insignias.otorgar(tx, usuarioId, ['al_dia'], {
        ahora,
        avisar: true,
      });
      alDia += nuevas.length;
    }
    // RN-COM-10: la misma función del ranking de la pantalla Comunidades.
    const ranking = await tx.$queryRaw<{ posicion: number; usuario_id: string; puntos: number }[]>`
      SELECT posicion, usuario_id, puntos FROM comunidad_ranking(${empresaId}::uuid, ${ahora})`;
    for (const r of ranking) {
      if (!activos.has(r.usuario_id) || !esColaboradorDestacado(r.posicion, r.puntos)) continue;
      const nuevas = await this.insignias.otorgar(tx, r.usuario_id, ['colaborador_destacado'], {
        ahora,
        avisar: true,
      });
      destacados += nuevas.length;
    }
    return { al_dia: alDia, colaborador_destacado: destacados };
  }

  // ── Proceso retroactivo (RN-LOG-07) ──────────────────────────────────────

  /** Corre el retroactivo una sola vez: la marca es su registro en registro_auditoria. */
  private async retroactivoPendiente(ahora: Date): Promise<ResumenRetroactivo | null> {
    const hecho = await this.bd.conSistema((tx) =>
      tx.registroAuditoria.count({ where: { accion: ACCION_RETROACTIVO } }),
    );
    if (hecho > 0) return null;
    const resumen = await this.retroactivo(ahora);
    await this.bd.conSistema((tx) =>
      registrarAuditoria(tx, {
        accion: ACCION_RETROACTIVO,
        entidad: 'insignia',
        despues: { ...resumen },
      }),
    );
    return resumen;
  }

  /**
   * RN-LOG-07 en la transacción de quien llama (#354): la semilla, fuera de producción, lo corre al
   * terminar de cargar para que las insignias de lo ya hecho se vean sin esperar al job de las 00:30.
   * Mismo proceso, sin avisos; deja la marca de registro_auditoria si aún no está, así el job no lo
   * repite. Correrlo otra vez no duplica nada (únicos de registro_puntos e insignia_usuario).
   * `empresas` limita a esas empresas; sin `dejarMarca` las demás siguen pendientes del job (T-172).
   */
  async retroactivoEnTransaccion(
    tx: TransaccionPrisma,
    ahora: Date,
    empresas?: readonly string[],
    dejarMarca = true,
  ): Promise<ResumenRetroactivo> {
    const porEmpresa = empresas === undefined ? {} : { empresa_id: { in: [...empresas] } };
    const usuarios = await tx.usuario.findMany({
      where: { ...porEmpresa, eliminado_en: null, matriculas: { some: {} } },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const resumen: ResumenRetroactivo = { usuarios: 0, puntos: 0, insignias: 0 };
    for (const { id } of usuarios) {
      const r = await this.retroactivoDe(tx, id, ahora);
      resumen.usuarios += 1;
      resumen.puntos += r.puntos;
      resumen.insignias += r.insignias;
    }
    if (
      dejarMarca &&
      (await tx.registroAuditoria.count({ where: { accion: ACCION_RETROACTIVO } })) === 0
    ) {
      await registrarAuditoria(tx, {
        accion: ACCION_RETROACTIVO,
        entidad: 'insignia',
        despues: { ...resumen },
      });
    }
    return resumen;
  }

  /**
   * RN-LOG-07 (P-133 #254, P-159 #323): +50 por cada lección completada y +200 por cada matrícula
   * aprobada (también las vencidas), con la fecha en que ocurrieron, y las insignias de lo ya hecho
   * menos «Colaborador destacado», sin avisos. Las rachas y la comunidad empiezan con el despliegue.
   * Correrlo otra vez no cambia nada (únicos de registro_puntos e insignia_usuario). `empresas`
   * limita a esas empresas (pruebas y reproceso).
   */
  async retroactivo(ahora: Date, empresas?: readonly string[]): Promise<ResumenRetroactivo> {
    const porEmpresa = empresas === undefined ? {} : { empresa_id: { in: [...empresas] } };
    const usuarios = await this.bd.conSistema((tx) =>
      tx.usuario.findMany({
        where: { ...porEmpresa, eliminado_en: null, matriculas: { some: {} } },
        select: { id: true },
        orderBy: { id: 'asc' },
      }),
    );
    const resumen: ResumenRetroactivo = { usuarios: 0, puntos: 0, insignias: 0 };
    for (const { id } of usuarios) {
      try {
        const r = await this.bd.conSistema((tx) => this.retroactivoDe(tx, id, ahora));
        resumen.usuarios += 1;
        resumen.puntos += r.puntos;
        resumen.insignias += r.insignias;
      } catch (error) {
        this.logger.error(`No se pudo correr el proceso retroactivo de logros de ${id}.`, error);
      }
    }
    return resumen;
  }

  private async retroactivoDe(
    tx: TransaccionPrisma,
    usuarioId: string,
    ahora: Date,
  ): Promise<{ puntos: number; insignias: number }> {
    const lecciones = await tx.progresoLeccion.findMany({
      where: { estado: 'completada', matricula: { usuario_id: usuarioId } },
      select: { id: true, completada_en: true, actualizado_en: true },
    });
    const aprobadas = await tx.matricula.findMany({
      where: {
        usuario_id: usuarioId,
        estado: { in: ['aprobado', 'vencido'] },
        nota_final: { not: null },
      },
      select: { id: true, completado_en: true, actualizado_en: true },
    });
    const datos = [
      ...lecciones.map((l) => ({
        usuario_id: usuarioId,
        puntos: PUNTOS_POR_MOTIVO.leccion,
        motivo: 'leccion' as const,
        referencia_id: l.id,
        creado_en: l.completada_en ?? l.actualizado_en,
      })),
      ...aprobadas.map((m) => ({
        usuario_id: usuarioId,
        puntos: PUNTOS_POR_MOTIVO.curso_aprobado,
        motivo: 'curso_aprobado' as const,
        referencia_id: m.id,
        creado_en: m.completado_en ?? m.actualizado_en,
      })),
    ];
    const puntos =
      datos.length === 0
        ? 0
        : (await tx.registroPuntos.createMany({ data: datos, skipDuplicates: true })).count;
    const insignias = await this.insignias.revisar(tx, usuarioId, INSIGNIAS_RETROACTIVAS, {
      ahora,
      avisar: false,
    });
    return { puntos, insignias: insignias.length };
  }

  // ── GET /me/logros (RN-LOG-08) ───────────────────────────────────────────

  /**
   * Logros propios: puntos, nivel y lo que falta, racha, las 9 insignias y los últimos 20 movimientos.
   * Siempre del usuario de la sesión (un usuario_id en la petición se ignora); la RLS de
   * registro_puntos e insignia_usuario deja ver solo lo propio.
   */
  async misLogros(alcance: AlcanceSolicitud, ahora = new Date()): Promise<LogrosRespuesta> {
    const usuarioId = alcance.usuario_id;
    return this.bd.conAlcance(alcance, async (tx) => {
      const total = await this.puntos.total(tx, usuarioId);
      const nivel = nivelPorPuntos(total);
      const persona = await tx.usuario.findUnique({
        where: { id: usuarioId },
        select: { empresa: { select: { aseguradora: { select: { tipo: true } } } } },
      });
      // T-172 (#625): «Líder en prevención» o «Referente SST» no van en un plan de salud.
      const decir = (texto: string) => conVocabulario(texto, persona?.empresa?.aseguradora.tipo);
      const racha = await rachaDe(tx, usuarioId, ahora, 520);
      const semanaActiva =
        (await tx.progresoLeccion.count({
          where: {
            estado: 'completada',
            completada_en: { gte: new Date(`${semanaDeLima(ahora)}T05:00:00Z`), lte: ahora },
            matricula: { usuario_id: usuarioId },
          },
        })) > 0;
      const obtenidas = await tx.insigniaUsuario.findMany({
        where: { usuario_id: usuarioId },
        select: { obtenida_en: true, insignia: { select: { clave: true } } },
      });
      const fechas = new Map(obtenidas.map((o) => [o.insignia.clave, o.obtenida_en]));
      const movimientos = await tx.registroPuntos.findMany({
        where: { usuario_id: usuarioId },
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        take: MOVIMIENTOS,
        select: {
          id: true,
          puntos: true,
          motivo: true,
          referencia_id: true,
          semana: true,
          creado_en: true,
        },
      });
      const titulos = await titulosDeReferencias(tx, movimientos);
      const titulo = (id: string | null): string | null => {
        const leido = id === null ? null : (titulos.get(id) ?? null);
        // En un plan de salud la ficha ya dice «Contenido de demostración».
        return persona?.empresa?.aseguradora.tipo === 'iafas'
          ? (leido?.replace(`${MARCA_MUESTRA} `, '') ?? null)
          : leido;
      };
      return {
        puntos: total,
        nivel: {
          numero: nivel.nivel.numero,
          nombre: decir(nivel.nivel.nombre),
          desde: nivel.nivel.desde,
        },
        siguiente_nivel:
          nivel.siguiente === null
            ? null
            : {
                numero: nivel.siguiente.numero,
                nombre: decir(nivel.siguiente.nombre),
                desde: nivel.siguiente.desde,
              },
        faltan: nivel.faltan,
        racha_semanas: racha,
        semana_activa: semanaActiva,
        insignias: INSIGNIAS.map((i) => {
          const fecha = fechas.get(i.clave);
          return {
            clave: i.clave,
            nombre: decir(i.nombre),
            descripcion: decir(i.descripcion),
            obtenida: fecha !== undefined,
            obtenida_en: fecha?.toISOString() ?? null,
          };
        }),
        insignias_obtenidas: INSIGNIAS.filter((i) => fechas.has(i.clave)).length,
        insignias_total: INSIGNIAS.length,
        movimientos: movimientos.map((m) => ({
          id: m.id,
          motivo: m.motivo,
          puntos: m.puntos,
          descripcion: descripcionMovimiento(m.motivo, {
            titulo: titulo(m.referencia_id),
            semana: m.semana?.toISOString().slice(0, 10) ?? null,
          }),
          creado_en: m.creado_en.toISOString(),
        })),
      };
    });
  }
}

/** Título de la lección (motivo leccion) o del curso (motivo curso_aprobado) de cada movimiento. */
async function titulosDeReferencias(
  tx: TransaccionPrisma,
  movimientos: readonly { motivo: string; referencia_id: string | null }[],
): Promise<Map<string, string>> {
  const de = (motivo: string) =>
    movimientos.flatMap((m) =>
      m.motivo === motivo && m.referencia_id !== null ? [m.referencia_id] : [],
    );
  const titulos = new Map<string, string>();
  const lecciones = de('leccion');
  if (lecciones.length > 0) {
    for (const p of await tx.progresoLeccion.findMany({
      where: { id: { in: lecciones } },
      select: { id: true, leccion: { select: { titulo: true } } },
    })) {
      titulos.set(p.id, p.leccion.titulo);
    }
  }
  const matriculas = de('curso_aprobado');
  if (matriculas.length > 0) {
    for (const m of await tx.matricula.findMany({
      where: { id: { in: matriculas } },
      select: { id: true, curso: { select: { titulo: true } } },
    })) {
      titulos.set(m.id, m.curso.titulo);
    }
  }
  return titulos;
}
