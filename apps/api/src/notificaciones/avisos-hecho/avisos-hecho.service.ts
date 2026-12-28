import { Inject, Injectable, Logger } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  concordar,
  enlaceDelCorreo,
  fechaCorta,
  nivelPrivacidad,
  plantillaCorreo,
  rutaDelCorreo,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { esViolacionUnica } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { cursosAprobadosDe, rutasActivasDe } from '../../rutas/prerrequisitos.js';
import { imagenDeCurso } from '../imagen-curso.js';
import { Notificaciones, type SolicitudEnvio } from '../notificaciones.service.js';
import { armarMensaje, type AudienciaEnvio } from '../reglas-envio.js';
import type { HechoAviso } from './avisos-hecho.tarea.js';

/** Un aviso listo para pedir. La clave lo hace único: el mismo hecho nunca avisa dos veces. */
interface Aviso {
  plantilla: string;
  clave: string;
  usuario_id: string;
  empresa_id: string | null;
  audiencia: AudienciaEnvio;
  variables: Record<string, string>;
  /** Parámetros de la página del botón (DESTINOS_CORREO). */
  parametros?: Record<string, string>;
  /** Tipo de la campana; sin él no se crea (el hecho ya deja otra). */
  campana?: string;
  canales?: SolicitudEnvio['canales'];
}

const ACTIVO = { estado: 'activo', eliminado_en: null } as const;
const TRABAJADOR = { roles: { some: { rol: { clave: 'trabajador' } } } } as const;
const PERSONA = {
  id: true,
  nombres: true,
  apellido_paterno: true,
  apellido_materno: true,
  empresa_id: true,
  sede_id: true,
} as const;

const nombreCompleto = (u: {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
}): string => [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

/**
 * Avisos que salen por un hecho (T-135 #562, RN-NOT-08): bienvenida, ruta_asignada, curso_aprobado,
 * ruta_completada, supervisor_sin_intentos, empresa_sin_intentos, importacion_lista e importacion_fallida.
 *
 * - Corren en la cola, con los datos del momento: si el hecho ya no vale (ruta archivada, intento
 *   extra habilitado), no avisan.
 * - Solo a personas activas. La empresa suspendida (RN-ORG-03), el horario (RN-NOT-02), el canal
 *   (RN-NOT-01) y si el correo está activo los resuelve el servicio de notificaciones.
 * - Cada aviso lleva su clave de idempotencia: una segunda entrega no repite el correo ni la campana.
 */
@Injectable()
export class AvisosHechoService {
  private readonly logger = new Logger('AvisosHecho');

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** Si algún aviso falla, los demás salen igual y la cola reintenta: los ya hechos no se repiten. */
  async procesar(carga: HechoAviso): Promise<void> {
    const avisos = await this.bd.conSistema((tx) => avisosDe(tx, carga));
    let fallidos = 0;
    for (const a of avisos) {
      try {
        await this.pedir(a);
      } catch (error) {
        // Dos entregas a la vez: la otra ya lo pidió.
        if (esViolacionUnica(error)) continue;
        fallidos += 1;
        this.logger.error(
          `No se pudo pedir el aviso ${a.plantilla} (${a.clave}).`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    if (fallidos > 0) throw new Error(`Fallaron ${String(fallidos)} avisos de ${carga.hecho}.`);
  }

  private async pedir(a: Aviso): Promise<void> {
    const variables = {
      ...a.variables,
      enlace: enlaceDelCorreo(a.plantilla, this.config.WEB_ORIGEN, a.parametros),
    };
    await this.notificaciones.enviar({
      plantilla: a.plantilla,
      usuario_id: a.usuario_id,
      empresa_id: a.empresa_id,
      variables,
      origen: 'aviso',
      audiencia: a.audiencia,
      clave_idempotencia: a.clave,
      ...(a.canales === undefined ? {} : { canales: a.canales }),
      ...(a.campana === undefined
        ? {}
        : {
            campana: {
              tipo: a.campana,
              titulo: tituloCampana(a.plantilla, variables),
              enlace: rutaDelCorreo(a.plantilla, a.parametros),
            },
          }),
    });
  }
}

/** La campana lleva el asunto del catálogo, como en las automatizaciones. */
function tituloCampana(clave: string, variables: Readonly<Record<string, string>>): string {
  const asunto = concordar(plantillaCorreo(clave)?.asunto ?? '', variables);
  const titulo = armarMensaje({ asunto, cuerpo: '' }, variables).asunto;
  return titulo.length <= 120 ? titulo : `${titulo.slice(0, 119).trimEnd()}…`;
}

function avisosDe(tx: TransaccionPrisma, h: HechoAviso): Promise<Aviso[]> {
  switch (h.hecho) {
    case 'cuenta_activada':
      return bienvenida(tx, h.usuario_id);
    case 'ruta_asignada':
      return rutaAsignada(tx, h.asignacion_id, h.usuario_ids);
    case 'curso_aprobado':
      return cursoAprobado(tx, h.matricula_ids);
    case 'sin_intentos':
      return sinIntentos(tx, h.matricula_ids);
    case 'importacion_terminada':
      return importacionLista(tx, h);
    case 'importacion_fallida':
      return importacionFallida(tx, h);
  }
}

// ── Trabajador ──────────────────────────────────────────────────────────────

async function bienvenida(tx: TransaccionPrisma, usuarioId: string): Promise<Aviso[]> {
  const u = await tx.usuario.findFirst({
    where: { id: usuarioId, ...ACTIVO, ...TRABAJADOR },
    select: { ...PERSONA, empresa: { select: { razon_social: true, nombre_portal: true } } },
  });
  if (u === null || u.empresa === null) return [];
  const pendientes = await tx.matricula.findMany({
    where: {
      usuario_id: u.id,
      estado: { in: ['no_iniciado', 'en_curso', 'completado'] },
      curso: { eliminado_en: null },
    },
    distinct: ['curso_id'],
    select: { curso_id: true },
  });
  return [
    {
      plantilla: 'bienvenida',
      clave: `bienvenida:${u.id}`,
      usuario_id: u.id,
      empresa_id: u.empresa_id,
      audiencia: 'trabajador',
      variables: {
        nombre: u.nombres,
        empresa: u.empresa.nombre_portal?.trim() || u.empresa.razon_social,
        cantidad: String(pendientes.length),
      },
      campana: 'activacion',
      // RN-ACT-06: nada de la activación sale por WhatsApp.
      canales: ['correo'],
    },
  ];
}

async function rutaAsignada(
  tx: TransaccionPrisma,
  asignacionId: string,
  usuarioIds: readonly string[],
): Promise<Aviso[]> {
  // La asignación quitada o la ruta archivada mientras tanto ya no avisan (P-111 #210).
  const a = await tx.rutaAsignacion.findUnique({
    where: { id: asignacionId },
    select: {
      ruta: {
        select: {
          id: true,
          nombre: true,
          estado: true,
          empresa_id: true,
          cursos: {
            where: { curso: { eliminado_en: null } },
            orderBy: { orden: 'asc' },
            select: { curso: { select: { id: true, titulo: true } } },
          },
        },
      },
    },
  });
  if (a?.ruta.estado !== 'activa') return [];
  const { ruta } = a;
  const cursos = ruta.cursos.map((c) => c.curso);
  const [primero] = cursos;
  if (primero === undefined) return [];
  const usuarios = await tx.usuario.findMany({
    where: { id: { in: [...usuarioIds] }, empresa_id: ruta.empresa_id, ...ACTIVO },
    select: PERSONA,
  });
  const aprobadas = await tx.matricula.findMany({
    where: {
      usuario_id: { in: usuarios.map((u) => u.id) },
      curso_id: { in: cursos.map((c) => c.id) },
      estado: 'aprobado',
    },
    select: { usuario_id: true, curso_id: true },
  });
  const hechos = new Set(aprobadas.map((m) => `${m.usuario_id}|${m.curso_id}`));
  return usuarios.map((u) => ({
    plantilla: 'ruta_asignada',
    clave: `ruta_asignada:${asignacionId}:${u.id}`,
    usuario_id: u.id,
    empresa_id: ruta.empresa_id,
    audiencia: 'trabajador' as const,
    variables: {
      nombre: u.nombres,
      ruta: ruta.nombre,
      cantidad: String(cursos.length),
      // Empieza por el primero que aún no aprueba.
      curso: (cursos.find((c) => !hechos.has(`${u.id}|${c.id}`)) ?? primero).titulo,
      cursos: cursos.map((c) => c.titulo).join('\n'),
    },
    parametros: { ruta_id: ruta.id },
    campana: 'ruta',
  }));
}

/**
 * RN-CER-01: «¡Aprobaste {curso}!», cuando su certificado ya existe. Sin campana: al emitirlo ya queda
 * «Ya tienes tu certificado de {curso}». Con el último curso de una ruta, además «Completaste la ruta».
 */
async function cursoAprobado(
  tx: TransaccionPrisma,
  matriculaIds: readonly string[],
): Promise<Aviso[]> {
  const certificados = await tx.certificado.findMany({
    where: {
      matricula_id: { in: [...matriculaIds] },
      estado: { not: 'revocado' },
      usuario: ACTIVO,
    },
    select: {
      id: true,
      nota: true,
      vence_en: true,
      matricula_id: true,
      curso_id: true,
      usuario: { select: PERSONA },
      curso: { select: { titulo: true, portada_url: true } },
    },
  });
  const avisos: Aviso[] = [];
  for (const c of certificados) {
    avisos.push({
      plantilla: 'curso_aprobado',
      clave: `curso_aprobado:${c.id}`,
      usuario_id: c.usuario.id,
      empresa_id: c.usuario.empresa_id,
      audiencia: 'trabajador',
      variables: {
        nombre: c.usuario.nombres,
        nombre_completo: nombreCompleto(c.usuario),
        curso: c.curso.titulo,
        nota: String(Number(c.nota.toString())),
        vence_en: fechaCorta(c.vence_en),
        ...imagenDeCurso(c.curso.portada_url),
      },
    });
    avisos.push(...(await rutasCompletadas(tx, c.usuario, c.curso_id, c.matricula_id)));
  }
  return avisos;
}

/**
 * Rutas activas de la persona que quedaron completas al aprobar esta matrícula. Cuenta como la
 * insignia «Ruta completa»: cada curso aprobado alguna vez y sin los eliminados. Si el curso ya se
 * había aprobado antes (recertificación), la ruta no se completa otra vez.
 */
async function rutasCompletadas(
  tx: TransaccionPrisma,
  u: { id: string; nombres: string; empresa_id: string | null },
  cursoId: string,
  matriculaId: string,
): Promise<Aviso[]> {
  const rutas = (await rutasActivasDe(tx, u.id)).filter((r) =>
    r.cursos.some((c) => c.curso_id === cursoId),
  );
  if (rutas.length === 0) return [];
  const antes = await tx.matricula.count({
    where: {
      usuario_id: u.id,
      curso_id: cursoId,
      id: { not: matriculaId },
      estado: { in: ['aprobado', 'vencido'] },
    },
  });
  if (antes > 0) return [];
  const aprobados = await cursosAprobadosDe(tx, u.id);
  const titulos = new Map(
    (
      await tx.curso.findMany({
        where: {
          id: { in: rutas.flatMap((r) => r.cursos.map((c) => c.curso_id)) },
          eliminado_en: null,
        },
        select: { id: true, titulo: true },
      })
    ).map((c) => [c.id, c.titulo]),
  );
  return rutas.flatMap((r) => {
    const cursos = r.cursos.filter((c) => titulos.has(c.curso_id));
    if (cursos.length === 0 || !cursos.every((c) => aprobados.has(c.curso_id))) return [];
    return [
      {
        plantilla: 'ruta_completada',
        clave: `ruta_completada:${r.id}:${u.id}`,
        usuario_id: u.id,
        empresa_id: u.empresa_id,
        audiencia: 'trabajador' as const,
        variables: {
          nombre: u.nombres,
          ruta: r.nombre,
          cantidad: String(cursos.length),
          cursos: cursos.map((c) => titulos.get(c.curso_id) ?? '').join('\n'),
        },
        campana: 'ruta',
      },
    ];
  });
}

// ── Supervisor y admin de empresa ───────────────────────────────────────────

/**
 * Agotó los intentos (RN-EVA-05): al supervisor de su sede (o de toda la empresa, RN-SEG-08) y a cada
 * admin de su empresa. Quien tiene los dos roles recibe solo el de admin, que puede dar el intento
 * extra. Si agota también el intento extra, es otro hecho y avisa otra vez.
 */
async function sinIntentos(
  tx: TransaccionPrisma,
  matriculaIds: readonly string[],
): Promise<Aviso[]> {
  const leidas = await tx.matricula.findMany({
    where: { id: { in: [...matriculaIds] }, estado: 'desaprobado', usuario: ACTIVO },
    select: {
      id: true,
      empresa_id: true,
      curso_id: true,
      intentos_usados: true,
      usuario: { select: PERSONA },
      curso: { select: { titulo: true, sensible: true } },
      empresa: { select: { tipo: true, aseguradora: { select: { tipo: true } } } },
    },
  });
  // RN-SEG-15: el aviso dice quién no aprobó y qué curso; de uno reservado no sale.
  const matriculas = leidas.filter((m) => {
    const nivel = nivelPrivacidad({
      alcance: 'empresa',
      tipo_aseguradora: m.empresa.aseguradora.tipo,
      tipo_empresa: m.empresa.tipo,
    });
    return nivel === 'detalle' || (nivel === 'sensibles' && !m.curso.sensible);
  });
  if (matriculas.length === 0) return [];
  const responsables = await tx.usuario.findMany({
    where: {
      empresa_id: { in: [...new Set(matriculas.map((m) => m.empresa_id))] },
      ...ACTIVO,
      roles: { some: { rol: { clave: { in: ['supervisor', 'admin_empresa'] } } } },
    },
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      nombres: true,
      empresa_id: true,
      roles: { select: { sede_id: true, rol: { select: { clave: true } } } },
    },
  });
  return matriculas.flatMap((m) =>
    responsables.flatMap((r): Aviso[] => {
      // A quien agotó sus propios intentos ya le avisa su automatización de curso desaprobado.
      if (r.empresa_id !== m.empresa_id || r.id === m.usuario.id) return [];
      const admin = r.roles.some((x) => x.rol.clave === 'admin_empresa');
      const supervisa = r.roles.some(
        (x) =>
          x.rol.clave === 'supervisor' && (x.sede_id === null || x.sede_id === m.usuario.sede_id),
      );
      if (!admin && !supervisa) return [];
      return [
        {
          plantilla: admin ? 'empresa_sin_intentos' : 'supervisor_sin_intentos',
          clave: `sin_intentos:${m.id}:${String(m.intentos_usados)}:${r.id}`,
          usuario_id: r.id,
          empresa_id: m.empresa_id,
          audiencia: 'administracion',
          variables: {
            nombre: r.nombres,
            trabajador: nombreCompleto(m.usuario),
            curso: m.curso.titulo,
          },
          parametros: admin ? { curso_id: m.curso_id } : { trabajador_id: m.usuario.id },
          campana: 'evaluacion',
        },
      ];
    }),
  );
}

async function importacionLista(
  tx: TransaccionPrisma,
  h: Extract<HechoAviso, { hecho: 'importacion_terminada' }>,
): Promise<Aviso[]> {
  const u = await tx.usuario.findFirst({
    where: { id: h.usuario_id, ...ACTIVO },
    select: PERSONA,
  });
  if (u === null) return [];
  return [
    {
      plantilla: 'importacion_lista',
      clave: `importacion_lista:${h.importacion_id}`,
      usuario_id: u.id,
      empresa_id: u.empresa_id,
      audiencia: 'administracion',
      variables: {
        nombre: u.nombres,
        correctos: String(h.correctos),
        errores: String(h.errores),
      },
      campana: 'importacion',
    },
  ];
}

/** T-143 (#575): la carga se detuvo. Las filas anteriores al error ya quedaron guardadas. */
async function importacionFallida(
  tx: TransaccionPrisma,
  h: Extract<HechoAviso, { hecho: 'importacion_fallida' }>,
): Promise<Aviso[]> {
  const u = await tx.usuario.findFirst({
    where: { id: h.usuario_id, ...ACTIVO },
    select: PERSONA,
  });
  if (u === null) return [];
  return [
    {
      plantilla: 'importacion_fallida',
      clave: `importacion_fallida:${h.importacion_id}`,
      usuario_id: u.id,
      empresa_id: u.empresa_id,
      audiencia: 'administracion',
      variables: { nombre: u.nombres, archivo: h.archivo },
      campana: 'importacion',
    },
  ];
}
