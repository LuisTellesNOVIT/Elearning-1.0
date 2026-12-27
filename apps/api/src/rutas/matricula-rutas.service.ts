import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CONTEXTO_SISTEMA, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  fechaLimiteRuta,
  MENSAJES_MATRICULA_EMPRESA,
  type TipoAsignacion,
  validarMatriculaPorEmpresa,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { AvisosPorHecho } from '../notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import { EventosAutomatizacion } from '../notificaciones/automatizaciones/automatizaciones.tarea.js';
import { MatriculaService } from '../matricula/matricula.service.js';
import { asignacionesDe } from './prerrequisitos.js';

/**
 * RN-RUT-02 (P-110 #209, P-111 #210): la matrícula por ruta, en cola. Matricula con origen `ruta` a
 * los trabajadores no inactivos (pre_matriculado, invitado, activo o bloqueado) que coinciden con
 * cada asignación de una ruta activa, sin duplicar (RN-PRO-01) ni matricular en un curso aprobado y
 * vigente (RN-RUT-03). Con `plazo_dias`, fecha_limite = día en Lima + plazo (CP-RUT-07); si la misma
 * matrícula viene de dos asignaciones, vale la primera que la creó.
 *
 * Corre:
 * - al crear la asignación (`asignacion`);
 * - al activar otra vez una ruta archivada (`ruta`) o al agregarle cursos (`ruta` con `curso_ids`);
 * - al crear un usuario (alta manual, Excel, Emifast o solicitud aprobada) y al cambiarle el
 *   puesto, el área o la sede (`usuario`, evento `usuario.puesto_cambiado` y equivalentes).
 *
 * Cada corrida deja su resultado en registro_auditoria (`ruta.asignacion_matricular`): GET
 * /rutas/{id}/asignaciones informa de ahí cuántas matrículas creó y cuántas omitió (P-143, #276).
 * Es idempotente: una segunda entrega solo crea lo que falte.
 */

/** Tema de la cola (nombre lógico; en Vercel se publica con el de su perfil, T-36 #266). */
export const TEMA_MATRICULA_RUTAS = 'rutas-matricula';

/** Acción de auditoría con el resultado de una corrida de la asignación. */
export const ACCION_MATRICULA_RUTA = 'ruta.asignacion_matricular';

/** Omitidos que se guardan con nombre y motivo por corrida (el total va aparte). */
export const OMITIDOS_GUARDADOS = 100;

/** Eventos del usuario que lo matriculan en las rutas que lo alcanzan (P-110, #209). */
export type EventoUsuarioRuta =
  'usuario.creado' | 'usuario.puesto_cambiado' | 'usuario.area_cambiada' | 'usuario.sede_cambiada';

export type CargaMatriculaRutas =
  | { tipo: 'asignacion'; asignacion_id: string }
  | { tipo: 'ruta'; ruta_id: string; curso_ids?: string[] }
  | { tipo: 'usuario'; usuario_id: string; evento: EventoUsuarioRuta };

/** Omisión de una corrida, como la de POST /matriculas (P-129, #235). */
export interface OmisionRuta {
  usuario_id: string;
  nombre: string;
  curso_id: string;
  curso: string;
  regla: string;
  motivo: string;
}

export interface ResultadoCorrida {
  evento: 'asignacion' | 'ruta' | EventoUsuarioRuta;
  creadas: number;
  omitidas: number;
  omitidos: OmisionRuta[];
  /** Personas a las que esta corrida les dio la ruta: reciben un solo aviso (T-135 #562). */
  asignados: string[];
  /** Matrículas de cursos agregados a una ruta que ya tenían: avisan como curso asignado. */
  agregadas: string[];
}

interface AsignacionACorrer {
  id: string;
  tipo: TipoAsignacion;
  objetivo_id: string;
  plazo_dias: number | null;
  creado_en: Date;
}

const SELECCION_CURSO = {
  id: true,
  titulo: true,
  empresa_id: true,
  version: true,
  estado: true,
  obligatorio: true,
  eliminado_en: true,
  evaluacion: { select: { nota_minima: true } },
} as const;

const nombreDe = (u: {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
}): string => [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

@Injectable()
export class MatriculaRutasService implements OnModuleInit {
  private readonly logger = new Logger(MatriculaRutasService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly avisos: AvisosPorHecho,
    private readonly automatizaciones: EventosAutomatizacion,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<CargaMatriculaRutas>(TEMA_MATRICULA_RUTAS, async (carga) => {
      await this.procesar(carga);
    });
  }

  /** Encola una corrida. La asignación usa su id como clave: no se encola dos veces. */
  async encolar(carga: CargaMatriculaRutas): Promise<void> {
    await this.colas.encolar(
      TEMA_MATRICULA_RUTAS,
      carga,
      carga.tipo === 'asignacion' ? { claveIdempotencia: carga.asignacion_id } : {},
    );
  }

  /**
   * Para quien crea o cambia usuarios (Usuarios, Emifast, Activación): llamar después de confirmar
   * la transacción. Si la cola falla, matricula en el momento para no perder la matrícula.
   */
  async alCambiarUsuario(usuarioId: string, evento: EventoUsuarioRuta): Promise<void> {
    const carga: CargaMatriculaRutas = { tipo: 'usuario', usuario_id: usuarioId, evento };
    try {
      await this.encolar(carga);
    } catch (error) {
      this.logger.error(
        `No se pudo encolar la matrícula por ruta del usuario ${usuarioId}; se hace en el momento.`,
        error instanceof Error ? error.stack : String(error),
      );
      try {
        await this.procesar(carga);
      } catch (fallo) {
        // El usuario ya quedó guardado: no se deshace por esto. Se reintenta con el próximo cambio.
        this.logger.error(
          `Tampoco se pudo matricular por ruta al usuario ${usuarioId}. Revísalo a mano.`,
          fallo instanceof Error ? fallo.stack : String(fallo),
        );
      }
    }
  }

  /** Procesador del tema. Devuelve el resultado de cada asignación que corrió (para las pruebas). */
  async procesar(carga: CargaMatriculaRutas): Promise<Map<string, ResultadoCorrida>> {
    const resultados = await this.bd.conContexto(
      CONTEXTO_SISTEMA,
      async (tx) => {
        switch (carga.tipo) {
          case 'asignacion':
            return this.porAsignacion(tx, carga.asignacion_id);
          case 'ruta':
            return this.porRuta(tx, carga.ruta_id, carga.curso_ids);
          case 'usuario':
            return this.porUsuario(tx, carga.usuario_id, carga.evento);
        }
      },
      { timeout: 120_000 },
    );
    await this.avisarTrasConfirmar(resultados);
    return resultados;
  }

  /**
   * T-135 (#562): después de confirmar, un correo por la ruta («Tienes una ruta nueva»), no uno por
   * curso. Los cursos agregados después a una ruta que ya tenían avisan cada uno como asignado.
   */
  async avisarTrasConfirmar(
    corridas: Iterable<readonly [string, Pick<ResultadoCorrida, 'asignados' | 'agregadas'>]>,
  ): Promise<void> {
    for (const [asignacionId, r] of corridas) {
      await this.avisos.rutaAsignada(asignacionId, r.asignados);
      await this.automatizaciones.matriculasCreadas(r.agregadas);
    }
  }

  /**
   * Para quien ya tiene una transacción abierta con el usuario recién creado o cambiado (Emifast,
   * solicitud aprobada): matricula en ella, sin cola. Al confirmar, quien llama pasa el resultado a
   * `avisarTrasConfirmar`.
   */
  async matricularUsuarioEnTransaccion(
    tx: TransaccionPrisma,
    usuarioId: string,
    evento: EventoUsuarioRuta,
  ): Promise<Map<string, ResultadoCorrida>> {
    return this.porUsuario(tx, usuarioId, evento);
  }

  private async porAsignacion(
    tx: TransaccionPrisma,
    asignacionId: string,
  ): Promise<Map<string, ResultadoCorrida>> {
    const resultados = new Map<string, ResultadoCorrida>();
    // Una asignación quitada antes de que corra la cola ya no matricula (P-111, #210).
    const a = await tx.rutaAsignacion.findUnique({
      where: { id: asignacionId },
      select: {
        id: true,
        tipo: true,
        objetivo_id: true,
        plazo_dias: true,
        ruta_id: true,
        creado_en: true,
      },
    });
    if (a === null) return resultados;
    const ruta = await this.rutaActiva(tx, a.ruta_id);
    if (ruta === null) return resultados;
    resultados.set(
      a.id,
      await this.correr(tx, ruta, a, ruta.cursos, null, 'asignacion', { siempre: true }),
    );
    return resultados;
  }

  private async porRuta(
    tx: TransaccionPrisma,
    rutaId: string,
    cursoIds: readonly string[] | undefined,
  ): Promise<Map<string, ResultadoCorrida>> {
    const resultados = new Map<string, ResultadoCorrida>();
    const ruta = await this.rutaActiva(tx, rutaId);
    if (ruta === null) return resultados;
    const cursos =
      cursoIds === undefined ? ruta.cursos : ruta.cursos.filter((c) => cursoIds.includes(c.id));
    if (cursos.length === 0) return resultados;
    const asignaciones = await tx.rutaAsignacion.findMany({
      where: { ruta_id: ruta.id },
      orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
      select: { id: true, tipo: true, objetivo_id: true, plazo_dias: true, creado_en: true },
    });
    for (const a of asignaciones) {
      resultados.set(
        a.id,
        await this.correr(tx, ruta, a, cursos, null, 'ruta', { agregados: cursoIds !== undefined }),
      );
    }
    return resultados;
  }

  private async porUsuario(
    tx: TransaccionPrisma,
    usuarioId: string,
    evento: EventoUsuarioRuta,
  ): Promise<Map<string, ResultadoCorrida>> {
    const resultados = new Map<string, ResultadoCorrida>();
    const u = await tx.usuario.findFirst({
      where: { id: usuarioId, eliminado_en: null },
      select: { id: true, empresa_id: true, puesto_id: true, area_id: true, sede_id: true },
    });
    if (u === null || u.empresa_id === null) return resultados;
    // En el orden en que se crearon: con dos asignaciones, vale el plazo de la primera (P-110).
    const asignaciones = await tx.rutaAsignacion.findMany({
      where: { ruta: { empresa_id: u.empresa_id, estado: 'activa' }, OR: asignacionesDe(u) },
      orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        tipo: true,
        objetivo_id: true,
        plazo_dias: true,
        ruta_id: true,
        creado_en: true,
      },
    });
    const rutas = new Map<string, Awaited<ReturnType<MatriculaRutasService['rutaActiva']>>>();
    for (const a of asignaciones) {
      if (!rutas.has(a.ruta_id)) rutas.set(a.ruta_id, await this.rutaActiva(tx, a.ruta_id));
      const ruta = rutas.get(a.ruta_id) ?? null;
      if (ruta === null) continue;
      resultados.set(a.id, await this.correr(tx, ruta, a, ruta.cursos, [u.id], evento));
    }
    return resultados;
  }

  private async rutaActiva(tx: TransaccionPrisma, rutaId: string) {
    const ruta = await tx.ruta.findFirst({
      where: { id: rutaId, estado: 'activa' },
      select: {
        id: true,
        empresa_id: true,
        cursos: { orderBy: { orden: 'asc' }, select: { curso: { select: SELECCION_CURSO } } },
      },
    });
    if (ruta === null) return null;
    return {
      id: ruta.id,
      empresa_id: ruta.empresa_id,
      cursos: ruta.cursos.map((c) => c.curso),
    };
  }

  /**
   * Una corrida de una asignación: a quienes coinciden (o solo a `soloUsuarios`), en cada curso.
   * Deja el resultado en la auditoría si creó u omitió algo (o siempre, en la primera corrida).
   */
  private async correr(
    tx: TransaccionPrisma,
    ruta: { id: string; empresa_id: string },
    a: AsignacionACorrer,
    cursos: readonly {
      id: string;
      titulo: string;
      empresa_id: string | null;
      version: number;
      estado: 'borrador' | 'anunciado' | 'publicado' | 'archivado';
      obligatorio: boolean;
      eliminado_en: Date | null;
      evaluacion: { nota_minima: { toString(): string } } | null;
    }[],
    soloUsuarios: readonly string[] | null,
    evento: ResultadoCorrida['evento'],
    opciones: { siempre?: boolean; agregados?: boolean } = {},
  ): Promise<ResultadoCorrida> {
    const campos: Record<TipoAsignacion, string> = {
      puesto: 'puesto_id',
      area: 'area_id',
      sede: 'sede_id',
      usuario: 'id',
    };
    const campo = campos[a.tipo];
    const usuarios = await tx.usuario.findMany({
      where: {
        empresa_id: ruta.empresa_id,
        eliminado_en: null,
        estado: { not: 'inactivo' },
        [campo]: a.objetivo_id,
        roles: { some: { rol: { clave: 'trabajador' } } },
        ...(soloUsuarios === null ? {} : { id: { in: [...soloUsuarios] } }),
      },
      select: {
        id: true,
        estado: true,
        nombres: true,
        apellido_paterno: true,
        apellido_materno: true,
        puesto_id: true,
        area_id: true,
        sede_id: true,
      },
      orderBy: [{ apellido_paterno: 'asc' }, { nombres: 'asc' }, { id: 'asc' }],
    });
    const ahora = new Date();
    const fechaLimite = fechaLimiteRuta(ahora, a.plazo_dias);
    const ids = usuarios.map((u) => u.id);
    let creadas = 0;
    const omitidos: OmisionRuta[] = [];
    const matriculados = new Set<string>();
    const creadasIds: string[] = [];
    for (const curso of cursos) {
      if (ids.length === 0) break;
      const omitir = (u: (typeof usuarios)[number], regla: string, motivo: string) => {
        omitidos.push({
          usuario_id: u.id,
          nombre: nombreDe(u),
          curso_id: curso.id,
          curso: curso.titulo,
          regla,
          motivo,
        });
      };
      if (curso.eliminado_en !== null) continue;
      const existentes = await tx.matricula.findMany({
        where: { curso_id: curso.id, usuario_id: { in: ids } },
        select: { usuario_id: true, estado: true, certificados: { select: { estado: true } } },
      });
      const aCrear: { usuario_id: string; empresa_id: string }[] = [];
      for (const u of usuarios) {
        const regla = validarMatriculaPorEmpresa(
          curso,
          { estado: u.estado, es_trabajador: true },
          existentes
            .filter((m) => m.usuario_id === u.id)
            .map((m) => ({
              estado: m.estado,
              // RN-CER-06 (P-97): con el certificado revocado se puede matricular otra vez.
              certificado_revocado: m.certificados.some((c) => c.estado === 'revocado'),
            })),
        );
        if (regla.ok) aCrear.push({ usuario_id: u.id, empresa_id: ruta.empresa_id });
        else omitir(u, regla.error.regla, regla.error.mensaje);
      }
      const nuevas = await MatriculaService.crearVariasEnTransaccion(tx, {
        curso,
        trabajadores: aCrear,
        origen: 'ruta',
        fecha_limite: fechaLimite,
      });
      creadas += nuevas.length;
      for (const m of nuevas) {
        matriculados.add(m.usuario_id);
        creadasIds.push(m.id);
      }
      // RN-PRO-01: otra corrida se adelantó con alguno; el índice único lo saltó.
      const hechas = new Set(nuevas.map((m) => m.usuario_id));
      for (const t of aCrear) {
        const u = usuarios.find((x) => x.id === t.usuario_id);
        if (!hechas.has(t.usuario_id) && u !== undefined) {
          omitir(u, 'RN-PRO-01', MENSAJES_MATRICULA_EMPRESA.yaMatriculado);
        }
      }
    }
    // T-135 (#562): a quién le llega la ruta. Al asignarla, a quienes no la tenían ya por otra
    // asignación; en los demás casos (cambio de puesto, ruta reactivada), a quienes matriculó.
    const otras =
      evento === 'asignacion'
        ? await tx.rutaAsignacion.findMany({
            where: { ruta_id: ruta.id, creado_en: { lt: a.creado_en }, id: { not: a.id } },
            select: { tipo: true, objetivo_id: true },
          })
        : [];
    const yaLaTenia = (u: (typeof usuarios)[number]): boolean =>
      asignacionesDe({ ...u, empresa_id: ruta.empresa_id }).some((v) =>
        otras.some((o) => o.tipo === v.tipo && o.objetivo_id === v.objetivo_id),
      );
    const asignados =
      opciones.agregados === true
        ? []
        : usuarios
            .filter(
              (u) =>
                u.estado === 'activo' &&
                (evento === 'asignacion' ? !yaLaTenia(u) : matriculados.has(u.id)),
            )
            .map((u) => u.id);
    const resultado: ResultadoCorrida = {
      evento,
      creadas,
      omitidas: omitidos.length,
      omitidos: omitidos.slice(0, OMITIDOS_GUARDADOS),
      asignados,
      agregadas: opciones.agregados === true ? creadasIds : [],
    };
    if (opciones.siempre === true || creadas > 0) {
      await registrarAuditoria(tx, {
        usuario_id: null,
        empresa_id: ruta.empresa_id,
        accion: ACCION_MATRICULA_RUTA,
        entidad: 'ruta_asignacion',
        entidad_id: a.id,
        despues: {
          ruta_id: ruta.id,
          evento: resultado.evento,
          creadas: resultado.creadas,
          omitidas: resultado.omitidas,
          omitidos: resultado.omitidos.map((o) => ({ ...o })),
        },
      });
    }
    return resultado;
  }
}
