import { Inject, Injectable, Logger } from '@nestjs/common';
import { asegurarAutomatizacionesBase, type TransaccionPrisma } from '@novit/db';
import {
  type CandidatoAutomatizacion,
  diasDeLima,
  enlaceDelCorreo,
  ESTADOS_EN_MARCHA,
  type EventoAutomatizacion,
  fechaCorta,
  fechaDeLima,
  plantillaCorreo,
  seDispara,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { esViolacionUnica } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { imagenDeCurso } from '../imagen-curso.js';
import { automatizacionesVigentes } from '../plantillas/momento-correo.js';
import { idDeClave, Notificaciones } from '../notificaciones.service.js';
import { armarMensaje } from '../reglas-envio.js';

/** Resultado de una evaluación (para el registro, la tarea a mano y las pruebas). */
export interface ResumenAutomatizaciones {
  /** Automatizaciones activas evaluadas. */
  automatizaciones: number;
  /** Mensajes nuevos pedidos al servicio de notificaciones (correo, WhatsApp o solo la campana). */
  pedidos: number;
  /** Envíos que seguían en cola sin tomarse y se volvieron a encolar (no son mensajes nuevos). */
  reencolados: number;
  /** Pedidos que fallaron: el día siguiente se reintentan (no quedó nada guardado). */
  fallidos: number;
}

interface Automatizacion {
  id: string;
  empresa_id: string;
  evento: EventoAutomatizacion;
  dias: number | null;
  creado_en: Date;
  vigente_desde: Date | null;
  plantilla: { clave: string; asunto: string | null };
}

/** Matrícula o certificado candidato, con su trabajador y su curso. */
interface Candidato extends CandidatoAutomatizacion {
  referencia_id: string;
  usuario_id: string;
  nombres: string;
  curso_id: string;
  curso: string;
  /** T-135 (#562): datos que aprovecha el diseño del correo. */
  duracion_min: number;
  portada: string | null;
  avance_pct?: number;
}

const RESUMEN_VACIO: ResumenAutomatizaciones = {
  automatizaciones: 0,
  pedidos: 0,
  reencolados: 0,
  fallidos: 0,
};

const DIA_MS = 86_400_000;

/** Trabajador destinatario (P-112, punto 2): activo y sin borrar. */
const TRABAJADOR_ACTIVO = { estado: 'activo', eliminado_en: null } as const;

/** Matrículas que no hace la empresa: la autoinscripción y la recertificación automática. */
const SIN_EMPRESA = ['autoinscripcion', 'recertificacion'] as const;

const SELECCION_MATRICULA = {
  id: true,
  estado: true,
  creado_en: true,
  fecha_limite: true,
  usuario_id: true,
  curso_id: true,
  usuario: { select: { nombres: true } },
  avance_pct: true,
  curso: { select: { titulo: true, duracion_min: true, portada_url: true } },
} as const;

/**
 * Ejecución de las automatizaciones (HU-A08 #81; P-112 #211 y P-113 #212).
 *
 * - `barrer`: la evaluación diaria de las 07:00 de Lima (automatizaciones.tarea.ts). Revisa cada
 *   automatización activa de las empresas activas y pide un mensaje por cada matrícula o certificado
 *   que cumple su condición (seDispara, @novit/reglas).
 * - `alEvento`: matricula_creada y curso_desaprobado con 0 días salen por evento, sin esperar al
 *   día siguiente (P-112, punto 4). Si el evento se pierde, el barrido lo recupera.
 * - El destinatario es siempre el trabajador activo de la matrícula o del certificado; nunca un
 *   pre_matriculado, invitado o inactivo, ni nadie de una empresa suspendida (RN-ORG-03).
 * - Una sola vez: el pedido lleva la automatización y la referencia, y el servicio de notificaciones
 *   fija con ellas el id del envío y de la campana (envio_mensaje.automatizacion_id y referencia_id,
 *   con su único parcial de T-25 #223). Aunque la cola entregue el evento dos veces, o el barrido
 *   corra dos veces el mismo día, el trabajador recibe un solo mensaje.
 * - El canal lo decide RN-NOT-01 en cada envío (WhatsApp si lo aceptó y la plantilla está aprobada;
 *   si no, correo; si no, solo la app) y RN-NOT-02 hace esperar hasta las 07:00 lo que se pide de
 *   noche. Nada de esto es de la activación: no rige RN-ACT-06.
 */
@Injectable()
export class EjecucionAutomatizacionesService {
  private readonly logger = new Logger('Automatizaciones');

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** Evaluación diaria. `empresas` limita la corrida (pruebas y `tarea:automatizaciones`). */
  async barrer(
    ahora: Date = new Date(),
    empresas?: readonly string[],
  ): Promise<ResumenAutomatizaciones> {
    const automatizaciones = await this.bd.conSistema(async (tx) => {
      // T-135 (#562): completa las automatizaciones de base que falten, sin avisar por lo anterior.
      await asegurarAutomatizacionesBase(tx, ahora, empresas);
      return leerAutomatizaciones(tx, {
        ...(empresas === undefined ? {} : { empresa_id: { in: [...empresas] } }),
      });
    });
    const resumen = { ...RESUMEN_VACIO, automatizaciones: automatizaciones.length };
    for (const a of automatizaciones) {
      try {
        const candidatos = await this.bd.conSistema((tx) => candidatosDe(tx, a, ahora));
        await this.pedirPara(a, candidatos, ahora, resumen);
      } catch (error) {
        // Una automatización que falla no detiene a las demás; mañana se vuelve a evaluar.
        this.logger.error(`No se pudo evaluar la automatización ${a.id}.`, error);
        resumen.fallidos += 1;
      }
    }
    return resumen;
  }

  /**
   * P-112 (#211), punto 4: matricula_creada y curso_desaprobado con 0 días, en el momento. Recibe
   * las matrículas del evento y evalúa las automatizaciones activas de ese evento de sus empresas.
   */
  async alEvento(
    evento: 'matricula_creada' | 'curso_desaprobado',
    matriculaIds: readonly string[],
    ahora: Date = new Date(),
  ): Promise<ResumenAutomatizaciones> {
    if (matriculaIds.length === 0) return { ...RESUMEN_VACIO };
    const { automatizaciones, matriculas } = await this.bd.conSistema(async (tx) => {
      const matriculas = await leerMatriculas(tx, evento, { id: { in: [...matriculaIds] } });
      const empresas = [...new Set(matriculas.map((m) => m.empresa_id))];
      const automatizaciones =
        empresas.length === 0
          ? []
          : (await leerAutomatizaciones(tx, { empresa_id: { in: empresas }, evento })).filter(
              (a) => (a.dias ?? 0) === 0,
            );
      return { automatizaciones, matriculas };
    });
    const resumen = { ...RESUMEN_VACIO, automatizaciones: automatizaciones.length };
    for (const a of automatizaciones) {
      const suyas = matriculas.filter((m) => m.empresa_id === a.empresa_id);
      const candidatos = suyas.filter((c) =>
        seDispara(a.evento, a.dias, c, a.creado_en, ahora, a.vigente_desde),
      );
      await this.pedirPara(a, candidatos, ahora, resumen);
    }
    return resumen;
  }

  /** Pide el mensaje de cada candidato que aún no lo recibió. */
  private async pedirPara(
    a: Automatizacion,
    candidatos: readonly Candidato[],
    ahora: Date,
    resumen: ResumenAutomatizaciones,
  ): Promise<void> {
    const pendientes = await this.bd.conSistema((tx) => sinMensaje(tx, a.id, candidatos));
    const web = this.config.WEB_ORIGEN.replace(/\/$/, '');
    for (const c of pendientes) {
      const enlace = `/cursos/${c.curso_id}`;
      const variables = {
        nombre: c.nombres,
        curso: c.curso,
        enlace:
          plantillaCorreo(a.plantilla.clave) === undefined
            ? `${web}${enlace}`
            : enlaceDelCorreo(a.plantilla.clave, web, { curso_id: c.curso_id }),
        fecha_limite: c.fecha_limite == null ? '' : fechaCorta(c.fecha_limite),
        vence_en: c.vence_en == null ? '' : fechaCorta(c.vence_en),
        dias: String(diasDelMensaje(a, c, ahora)),
        duracion: String(c.duracion_min),
        ...(c.avance_pct !== undefined ? { avance: String(Math.round(c.avance_pct)) } : {}),
        ...imagenDeCurso(c.portada),
      };
      try {
        const r = await this.notificaciones.enviar({
          plantilla: a.plantilla.clave,
          usuario_id: c.usuario_id,
          empresa_id: a.empresa_id,
          variables,
          origen: 'aviso',
          audiencia: 'trabajador',
          automatizacion: { id: a.id, referencia_id: c.referencia_id },
          campana: {
            tipo: 'automatizacion',
            titulo: recortar(
              armarMensaje({ asunto: a.plantilla.asunto, cuerpo: '' }, variables).asunto,
              120,
            ),
            enlace,
          },
        });
        if (r.existente === true) {
          resumen.reencolados += 1;
        } else {
          resumen.pedidos += 1;
        }
      } catch (error) {
        // Dos evaluaciones a la vez: la otra ya lo pidió (id fijo o único parcial de T-25).
        if (esViolacionUnica(error)) continue;
        this.logger.error(
          `No se pudo pedir el mensaje de la automatización ${a.id} para ${c.referencia_id}.`,
          error,
        );
        resumen.fallidos += 1;
      }
    }
  }
}

// ── Lecturas ────────────────────────────────────────────────────────────────

/**
 * Automatizaciones activas de empresas activas (RN-ORG-03, decisión #146). Las de base que la empresa no
 * cambió, con el estado y los días vigentes de NOVIT (RN-NOT-09).
 */
async function leerAutomatizaciones(
  tx: TransaccionPrisma,
  where: Record<string, unknown>,
): Promise<Automatizacion[]> {
  const filas = await tx.automatizacion.findMany({
    where: {
      ...where,
      OR: [{ activa: true }, { de_base: true }],
      empresa: { estado: 'activa', eliminado_en: null },
    },
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      empresa_id: true,
      evento: true,
      activa: true,
      de_base: true,
      dias: true,
      creado_en: true,
      vigente_desde: true,
      plantilla: { select: { clave: true, asunto: true } },
    },
  });
  return (await automatizacionesVigentes(tx, filas)).filter((a) => a.corre);
}

/** Matrículas del evento con lo que necesita seDispara, de trabajadores activos. */
async function leerMatriculas(
  tx: TransaccionPrisma,
  evento: EventoAutomatizacion,
  where: Record<string, unknown>,
): Promise<(Candidato & { empresa_id: string })[]> {
  const filas = await tx.matricula.findMany({
    where: {
      ...where,
      usuario: TRABAJADOR_ACTIVO,
      // «Tu empresa te matriculó…»: solo cuando lo matricula la empresa (RN-NOT-08, T-135 #562).
      ...(evento === 'matricula_creada' ? { AND: [{ origen: { notIn: [...SIN_EMPRESA] } }] } : {}),
    },
    select: { ...SELECCION_MATRICULA, empresa_id: true },
  });
  const ids = filas.map((f) => f.id);
  const avances =
    evento === 'inactividad' && ids.length > 0
      ? await tx.progresoLeccion.groupBy({
          by: ['matricula_id'],
          where: { matricula_id: { in: ids } },
          _max: { actualizado_en: true },
        })
      : [];
  const ultimoAvance = new Map(avances.map((p) => [p.matricula_id, p._max.actualizado_en]));
  const intentos =
    evento === 'curso_desaprobado' && ids.length > 0
      ? await tx.intento.groupBy({
          by: ['matricula_id'],
          where: { matricula_id: { in: ids }, enviado_en: { not: null } },
          _max: { enviado_en: true },
        })
      : [];
  const ultimoIntento = new Map(intentos.map((i) => [i.matricula_id, i._max.enviado_en]));
  return filas.map((f) => ({
    referencia_id: f.id,
    empresa_id: f.empresa_id,
    usuario_id: f.usuario_id,
    nombres: f.usuario.nombres,
    curso_id: f.curso_id,
    curso: f.curso.titulo,
    duracion_min: f.curso.duracion_min,
    portada: f.curso.portada_url,
    avance_pct: Number(f.avance_pct),
    estado: f.estado,
    creado_en: f.creado_en,
    fecha_limite: f.fecha_limite,
    ultimo_avance: ultimoAvance.get(f.id) ?? null,
    desaprobado_en: ultimoIntento.get(f.id) ?? null,
  }));
}

/** La bienvenida que no llegó no cuenta: el trabajador aún no sabe de sus cursos. */
const NO_LLEGO = ['fallido', 'rebotado', 'cancelado'] as const;

/**
 * T-144 (#576): la bienvenida ya dice cuántos cursos esperan al trabajador, así que «Curso asignado» no
 * se repite por los que tenía cuando se pidió. Si la bienvenida no salió, el aviso sale igual.
 */
async function sinBienvenida(
  tx: TransaccionPrisma,
  candidatos: readonly Candidato[],
): Promise<Candidato[]> {
  if (candidatos.length === 0) return [];
  const envios = await tx.envioMensaje.findMany({
    where: {
      usuario_id: { in: [...new Set(candidatos.map((c) => c.usuario_id))] },
      plantilla: { clave: 'bienvenida' },
      estado: { notIn: [...NO_LLEGO] },
    },
    select: { usuario_id: true, creado_en: true },
  });
  const bienvenida = new Map(envios.map((e) => [e.usuario_id, e.creado_en]));
  return candidatos.filter((c) => {
    const cuando = bienvenida.get(c.usuario_id);
    return cuando === undefined || c.creado_en == null || c.creado_en > cuando;
  });
}

/** Candidatos de una automatización que cumplen su condición hoy (P-112, punto 1). */
async function candidatosDe(
  tx: TransaccionPrisma,
  a: Automatizacion,
  ahora: Date,
): Promise<Candidato[]> {
  const hoy = fechaDeLima(ahora);
  const hasta = new Date(hoy.getTime() + (a.dias ?? 0) * DIA_MS);
  const base = { empresa_id: a.empresa_id };
  let candidatos: Candidato[];
  switch (a.evento) {
    case 'matricula_creada':
      candidatos = await leerMatriculas(tx, a.evento, {
        ...base,
        estado: { in: [...ESTADOS_EN_MARCHA] },
        creado_en: { gte: a.vigente_desde ?? a.creado_en },
        // T-135 (#562): una ruta avisa con un solo correo (ruta_asignada), no uno por curso. Con días
        // es otro mensaje (un recordatorio posterior) y sale igual.
        ...((a.dias ?? 0) === 0 ? { origen: { not: 'ruta' } } : {}),
      });
      if ((a.dias ?? 0) === 0) candidatos = await sinBienvenida(tx, candidatos);
      break;
    case 'curso_por_vencer':
      candidatos = await leerMatriculas(tx, a.evento, {
        ...base,
        estado: { notIn: ['aprobado', 'vencido', 'cerrado'] },
        fecha_limite: { gte: hoy, lte: hasta },
      });
      break;
    case 'inactividad':
      // Sin al menos `dias` desde la creación no puede llevar `dias` sin avanzar.
      candidatos = await leerMatriculas(tx, a.evento, {
        ...base,
        estado: { in: [...ESTADOS_EN_MARCHA] },
        creado_en: { lt: new Date(ahora.getTime() - ((a.dias ?? 0) - 1) * DIA_MS) },
      });
      break;
    case 'curso_desaprobado':
      candidatos = await leerMatriculas(tx, a.evento, {
        ...base,
        estado: 'desaprobado',
        actualizado_en: { gte: a.vigente_desde ?? a.creado_en },
      });
      break;
    case 'certificado_por_vencer':
      candidatos = await leerCertificados(tx, a.empresa_id, hoy, hasta);
      break;
  }
  return candidatos.filter((c) =>
    seDispara(a.evento, a.dias, c, a.creado_en, ahora, a.vigente_desde),
  );
}

/** Certificados vigentes o por vencer que vencen entre hoy y `hasta`, de trabajadores activos. */
async function leerCertificados(
  tx: TransaccionPrisma,
  empresaId: string,
  hoy: Date,
  hasta: Date,
): Promise<Candidato[]> {
  const filas = await tx.certificado.findMany({
    where: {
      empresa_id: empresaId,
      estado: { in: ['vigente', 'por_vencer'] },
      vence_en: { gte: hoy, lte: hasta },
      usuario: TRABAJADOR_ACTIVO,
    },
    select: {
      id: true,
      estado: true,
      emitido_en: true,
      vence_en: true,
      usuario_id: true,
      curso_id: true,
      usuario: { select: { nombres: true } },
      curso: { select: { titulo: true, duracion_min: true, portada_url: true } },
    },
  });
  // P-112, punto 1: sin aviso si ya hay un certificado más nuevo del mismo curso (recertificó).
  const nuevos =
    filas.length === 0
      ? []
      : await tx.certificado.findMany({
          where: {
            empresa_id: empresaId,
            usuario_id: { in: [...new Set(filas.map((f) => f.usuario_id))] },
            estado: { not: 'revocado' },
          },
          select: { usuario_id: true, curso_id: true, emitido_en: true, id: true },
        });
  return filas.map((f) => ({
    referencia_id: f.id,
    usuario_id: f.usuario_id,
    nombres: f.usuario.nombres,
    curso_id: f.curso_id,
    curso: f.curso.titulo,
    duracion_min: f.curso.duracion_min,
    portada: f.curso.portada_url,
    estado: f.estado,
    vence_en: f.vence_en,
    renovado: nuevos.some(
      (n) =>
        n.id !== f.id &&
        n.usuario_id === f.usuario_id &&
        n.curso_id === f.curso_id &&
        n.emitido_en.getTime() > f.emitido_en.getTime(),
    ),
  }));
}

/**
 * Candidatos que aún no tienen su mensaje: ni envío ni campana de esa automatización. Un envío que
 * quedó en cola sin tomarse (se pidió de noche y el proceso no llegó a las 07:00) vuelve a pedirse:
 * el servicio de notificaciones lo encola otra vez sin crear otro.
 */
async function sinMensaje<T extends Candidato>(
  tx: TransaccionPrisma,
  automatizacionId: string,
  candidatos: readonly T[],
): Promise<T[]> {
  if (candidatos.length === 0) return [];
  const refs = candidatos.map((c) => c.referencia_id);
  const envios = await tx.envioMensaje.findMany({
    where: { automatizacion_id: automatizacionId, referencia_id: { in: refs } },
    select: { referencia_id: true, estado: true, intentos: true },
  });
  const porReferencia = new Map(envios.map((e) => [e.referencia_id, e]));
  const marcas = new Map(
    refs.map((r) => [idDeClave(`automatizacion:${automatizacionId}:${r}`, 'notificacion'), r]),
  );
  const campanas = await tx.notificacion.findMany({
    where: { id: { in: [...marcas.keys()] } },
    select: { id: true },
  });
  const conCampana = new Set(campanas.map((c) => marcas.get(c.id)));
  return candidatos.filter((c) => {
    const envio = porReferencia.get(c.referencia_id);
    if (envio !== undefined) return envio.estado === 'en_cola' && envio.intentos === 0;
    return !conCampana.has(c.referencia_id);
  });
}

/** {{dias}} del mensaje: los días sin avanzar en inactividad; los de la regla en los demás. */
function diasDelMensaje(a: Automatizacion, c: Candidato, ahora: Date): number {
  if (a.evento !== 'inactividad') return a.dias ?? 0;
  const desde = c.ultimo_avance ?? c.creado_en;
  return desde === undefined ? (a.dias ?? 0) : diasDeLima(desde, ahora);
}

function recortar(texto: string, largo: number): string {
  return texto.length <= largo ? texto : `${texto.slice(0, largo - 1).trimEnd()}…`;
}
