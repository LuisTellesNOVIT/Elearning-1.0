// Carga de la semilla de la etapa 3 (issue #223, T-25). Requiere las de las etapas 0, 1 y 2.
// Idempotente: cada fila se busca por su clave natural (número de póliza, código del enlace, documento,
// (póliza, trabajador), (encuesta, trabajador, curso), nombre de la ruta, clave y canal de la
// plantilla). Correr la carga dos veces deja la base igual: lo que se haya hecho después en un
// ambiente con estos datos (activar a Juan, aprobar la solicitud) vuelve al estado de la semilla.

import { createHash } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { Prisma } from '../generado/client.js';
import { ASEGURADORA, CUENTAS, EMPRESA, PUESTOS, TRABAJADORES } from './datos-etapa-0.js';
import { CALIFICACIONES } from './datos-etapa-1.js';
import { FECHA_CORTE } from './datos-etapa-2.js';
import {
  CATEGORIAS_ENCUESTA,
  CHARLA,
  CLIENT_ID_EMIFAST_PRUEBAS,
  COMENTARIOS,
  CORREO_CUADRILLA,
  ENCUESTA,
  ENLACE,
  ENVIOS_ENCUESTA,
  PIN_PRUEBAS,
  PLANILLA_TOTAL,
  PLANTILLAS_ETAPA_3,
  POLIZA,
  PORCENTAJE_ACTIVACION,
  RESPUESTAS_ENCUESTA,
  RUTA,
  SEDES_PLANILLA,
  SOLICITUDES,
  TRABAJADORES_NUEVOS,
  ULTIMO_CALCULO,
  VALORES_NPS,
  VERSION_PRIVACIDAD,
} from './datos-etapa-3.js';

type Tx = Prisma.TransactionClient;

export interface ResumenSemillaEtapa3 {
  planilla: number;
  activados_o_en_charla: number;
  porcentaje: number;
  trabajadores_nuevos: number;
  solicitudes: number;
  envios_encuesta: number;
  respuestas_encuesta: number;
  plantillas: number;
}

const DIA = 24 * 60 * 60 * 1000;
const fecha = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

/** Los 27 trabajadores de la etapa 0 que van a la planilla: los operativos de las sedes de la planilla. */
export function trabajadoresEnPlanilla(): string[] {
  const nivel = new Map(PUESTOS.map((p) => [p.nombre, p.nivel]));
  return TRABAJADORES.filter(
    (t) =>
      (SEDES_PLANILLA as readonly string[]).includes(t.sede) && nivel.get(t.puesto) === 'operativo',
  ).map((t) => t.nro_documento);
}

/** SHA-256 fijo del token de un envío (P-114, #213): nadie conoce el token, pero no cambia entre cargas. */
export const tokenHashSemilla = (dni: string, curso: string): string =>
  createHash('sha256').update(`semilla-etapa-3|encuesta|${dni}|${curso}`).digest('hex');

export interface EnvioSemilla {
  dni: string;
  curso: string;
  enviado_en: Date;
  expira_en: Date;
  /** Índice de la respuesta (0 a 24) o null si no respondió. */
  respuesta: number | null;
}

/**
 * Los 34 envíos: las aprobaciones más recientes del Excel hasta la fecha de corte (una por trabajador y
 * curso), enviadas a las 10:00 de Lima del día de la evaluación (disparador al_aprobar_examen). Las 25
 * más recientes respondieron al día siguiente.
 */
export function enviosDeLaEncuesta(): EnvioSemilla[] {
  const aprobaciones = CALIFICACIONES.filter(
    (f) => (f[5] === 'aprobado' || f[5] === 'por_vencer') && f[6] !== null && f[6] <= FECHA_CORTE,
  )
    .map((f) => ({ dni: f[0], curso: f[1], fecha: f[6] as string }))
    .sort((a, b) =>
      a.fecha === b.fecha
        ? `${a.dni}${a.curso}`.localeCompare(`${b.dni}${b.curso}`)
        : b.fecha.localeCompare(a.fecha),
    )
    .slice(0, ENVIOS_ENCUESTA);
  return aprobaciones.map((a, i) => {
    const enviado = new Date(`${a.fecha}T15:00:00Z`);
    return {
      dni: a.dni,
      curso: a.curso,
      enviado_en: enviado,
      expira_en: new Date(enviado.getTime() + ENCUESTA.vigencia_enlace_dias * DIA),
      respuesta: i < RESPUESTAS_ENCUESTA ? i : null,
    };
  });
}

/** PIN de prueba: rehace el hash solo si el guardado ya no corresponde (la segunda carga no cambia nada). */
async function hashPin(guardado: string | null | undefined): Promise<string> {
  if (guardado != null) {
    try {
      if (await verify(guardado, PIN_PRUEBAS)) return guardado;
    } catch {
      // Un hash que no es argon2 cuenta como distinto.
    }
  }
  return hash(PIN_PRUEBAS);
}

/**
 * Carga la etapa 3 de Empresa Andina. Debe correr dentro de una transacción y después de las etapas 0,
 * 1 y 2.
 */
export async function cargarSemillaEtapa3(tx: Tx): Promise<ResumenSemillaEtapa3> {
  const empresa = await tx.empresa.findUniqueOrThrow({
    where: { ruc: EMPRESA.ruc },
    select: { id: true, aseguradora_id: true },
  });
  const sedes = new Map(
    (
      await tx.sede.findMany({
        where: { empresa_id: empresa.id },
        select: { id: true, nombre: true },
      })
    ).map((s) => [s.nombre, s.id]),
  );
  const puestos = new Map(
    (
      await tx.puesto.findMany({
        where: { empresa_id: empresa.id },
        select: { id: true, nombre: true },
      })
    ).map((p) => [p.nombre, p.id]),
  );
  const sedeId = (nombre: string): string => {
    const id = sedes.get(nombre);
    if (id === undefined) throw new Error(`Falta la sede «${nombre}»: carga antes la etapa 0.`);
    return id;
  };
  const puestoId = (nombre: string): string => {
    const id = puestos.get(nombre);
    if (id === undefined) throw new Error(`Falta el puesto «${nombre}»: carga antes la etapa 0.`);
    return id;
  };
  const cursos = new Map(
    (
      await tx.curso.findMany({
        where: {
          empresa_id: null,
          codigo: { in: ['SST', 'ALT', ...CALIFICACIONES.map((f) => f[1])] },
        },
        select: { id: true, codigo: true },
      })
    ).map((c) => [c.codigo, c.id]),
  );
  const cursoId = (codigo: string): string => {
    const id = cursos.get(codigo);
    if (id === undefined) throw new Error(`Falta el curso ${codigo}: carga antes la etapa 1.`);
    return id;
  };
  const cuenta = async (rol: 'admin_empresa' | 'supervisor') => {
    const c = CUENTAS.find((x) => x.rol === rol);
    if (c === undefined) throw new Error(`La semilla de la etapa 0 no tiene ${rol}.`);
    return tx.usuario.findFirstOrThrow({
      where: { empresa_id: empresa.id, nro_documento: c.nro_documento },
      select: { id: true },
    });
  };
  const admin = await cuenta('admin_empresa');
  const supervisora = await cuenta('supervisor');
  const rolTrabajador = await tx.rol.findUniqueOrThrow({
    where: { clave: 'trabajador' },
    select: { id: true },
  });

  // Póliza y enlace (RN-ACT-02).
  const datosPoliza = {
    empresa_id: empresa.id,
    emitida_en: fecha(POLIZA.emitida_en),
    vigencia_desde: fecha(POLIZA.vigencia_desde),
    vigencia_hasta: fecha(POLIZA.vigencia_hasta),
    estado: 'vigente',
    trabajadores_planilla: PLANILLA_TOTAL,
  } as const;
  const poliza = await tx.polizaSctr.upsert({
    where: { numero: POLIZA.numero },
    create: { numero: POLIZA.numero, ...datosPoliza },
    update: datosPoliza,
    select: { id: true },
  });
  const datosEnlace = {
    empresa_id: empresa.id,
    poliza_id: poliza.id,
    url: ENLACE.url,
    qr_png_key: ENLACE.qr_png_key,
    activo: true,
    escaneos: 0,
  };
  const enlace = await tx.enlaceActivacion.upsert({
    where: { codigo: ENLACE.codigo },
    create: { codigo: ENLACE.codigo, ...datosEnlace },
    update: datosEnlace,
    select: { id: true },
  });

  // Trabajadores nuevos de Emifast.
  const nuevos = new Map<string, string>();
  for (const t of TRABAJADORES_NUEVOS) {
    const existente = await tx.usuario.findFirst({
      where: { empresa_id: empresa.id, tipo_documento: 'dni', nro_documento: t.nro_documento },
      select: { id: true, pin_hash: true },
    });
    const activado = t.situacion === 'activado';
    const verificado = new Date('2026-11-25T14:00:00Z');
    const datos = {
      empresa_id: empresa.id,
      aseguradora_id: null,
      sede_id: sedeId(t.sede),
      puesto_id: puestoId(t.puesto),
      area_id: null,
      tipo_documento: 'dni',
      nro_documento: t.nro_documento,
      nombres: t.nombres,
      apellido_paterno: t.apellido_paterno,
      apellido_materno: t.apellido_materno,
      // CP-ACT-01: llegan sin correo ni celular; las 2 cuentas activadas comparten el de CP-ACT-06.
      email: activado ? CORREO_CUADRILLA : null,
      correo_verificado_en: activado ? verificado : null,
      celular: null,
      password_hash: null,
      pin_hash: activado ? await hashPin(existente?.pin_hash) : null,
      privacidad_aceptada_en: activado ? verificado : null,
      privacidad_version: activado ? VERSION_PRIVACIDAD : null,
      debe_cambiar_password: false,
      estado: activado ? 'activo' : 'pre_matriculado',
      origen: 'emifast',
      intentos_fallidos: 0,
      bloqueado_hasta: null,
      eliminado_en: null,
    } as const;
    const usuario =
      existente === null
        ? await tx.usuario.create({ data: datos, select: { id: true } })
        : await tx.usuario.update({
            where: { id: existente.id },
            data: datos,
            select: { id: true },
          });
    nuevos.set(t.nro_documento, usuario.id);
    await asegurarRolTrabajador(tx, usuario.id, rolTrabajador.id);
    if (activado) {
      await cargarActivacion(tx, usuario.id, enlace.id, {
        canal_origen: 'enlace_empresa',
        paso: 'completada',
        correo: CORREO_CUADRILLA,
        completada_en: verificado,
      });
    } else {
      // Sin activación en curso: vuelve al estado de la semilla si alguien la empezó.
      await tx.activacion.deleteMany({ where: { usuario_id: usuario.id } });
    }
  }

  // Planilla (decisión #34): 27 de la etapa 0 más los 13 nuevos.
  const deEtapa0 = await tx.usuario.findMany({
    where: { empresa_id: empresa.id, nro_documento: { in: trabajadoresEnPlanilla() } },
    select: { id: true },
  });
  const enPlanilla = [...deEtapa0.map((u) => u.id), ...nuevos.values()];
  if (enPlanilla.length !== PLANILLA_TOTAL) {
    throw new Error(
      `La planilla debe tener ${PLANILLA_TOTAL} trabajadores y tiene ${enPlanilla.length}.`,
    );
  }
  for (const usuario_id of enPlanilla) {
    await tx.planillaTrabajador.upsert({
      where: { poliza_id_usuario_id: { poliza_id: poliza.id, usuario_id } },
      create: { poliza_id: poliza.id, usuario_id, alta_en: fecha(POLIZA.vigencia_desde) },
      update: { alta_en: fecha(POLIZA.vigencia_desde), baja_en: null, lote_id: null },
    });
  }
  await tx.planillaTrabajador.deleteMany({
    where: { poliza_id: poliza.id, usuario_id: { notIn: enPlanilla } },
  });

  // Charla cerrada con los 2 «en charla» (RN-ACT-12). Se identifica por empresa, fecha y tema.
  const enCharla = TRABAJADORES_NUEVOS.filter((t) => t.situacion === 'en_charla').map(
    (t) => nuevos.get(t.nro_documento) as string,
  );
  const datosCharla = {
    empresa_id: empresa.id,
    sede_id: sedeId(CHARLA.sede),
    curso_id: cursoId(CHARLA.curso),
    responsable_id: supervisora.id,
    fecha: new Date(CHARLA.fecha),
    duracion_min: CHARLA.duracion_min,
    tipo: CHARLA.tipo,
    tema: CHARLA.tema,
    capacitador: CHARLA.capacitador,
    lista_firmada_key: null,
    estado: 'cerrada',
    cerrada_en: new Date(new Date(CHARLA.fecha).getTime() + CHARLA.duracion_min * 60_000),
  } as const;
  const charlaExistente = await tx.charla.findFirst({
    where: { empresa_id: empresa.id, fecha: datosCharla.fecha, tema: CHARLA.tema },
    select: { id: true },
  });
  const charla =
    charlaExistente === null
      ? await tx.charla.create({ data: datosCharla, select: { id: true } })
      : await tx.charla.update({
          where: { id: charlaExistente.id },
          data: datosCharla,
          select: { id: true },
        });
  for (const usuario_id of enCharla) {
    const datos = { registrado_por: supervisora.id, registrado_en: datosCharla.fecha };
    await tx.charlaAsistente.upsert({
      where: { charla_id_usuario_id: { charla_id: charla.id, usuario_id } },
      create: { charla_id: charla.id, usuario_id, ...datos },
      update: datos,
    });
  }
  await tx.charlaAsistente.deleteMany({
    where: { charla_id: charla.id, usuario_id: { notIn: enCharla } },
  });

  // Sello en progreso al 78 % (RN-ACT-14).
  const datosSello = {
    estado: 'en_progreso',
    pct_activacion: PORCENTAJE_ACTIVACION,
    otorgado_en: null,
    perdido_en: null,
    dias_bajo_umbral: 0,
    ultimo_calculo: new Date(ULTIMO_CALCULO),
  } as const;
  await tx.selloCumplimiento.upsert({
    where: { empresa_id_poliza_id: { empresa_id: empresa.id, poliza_id: poliza.id } },
    create: { empresa_id: empresa.id, poliza_id: poliza.id, ...datosSello },
    update: datosSello,
  });

  // Solicitudes (RN-ACT-09 a RN-ACT-11).
  for (const s of SOLICITUDES) {
    let usuarioId: string | null = null;
    if (s.estado === 'aprobada') {
      const datos = {
        empresa_id: empresa.id,
        sede_id: sedeId(s.sede),
        puesto_id: null,
        tipo_documento: 'dni',
        nro_documento: s.nro_documento,
        nombres: s.nombres,
        apellido_paterno: s.apellido_paterno,
        apellido_materno: s.apellido_materno,
        // El correo se verificó al pedir el acceso (P-124, #224). Le falta crear su PIN.
        email: s.correo,
        correo_verificado_en: new Date(s.creado_en),
        password_hash: null,
        pin_hash: null,
        debe_cambiar_password: false,
        estado: 'pre_matriculado',
        origen: 'solicitud',
        intentos_fallidos: 0,
        bloqueado_hasta: null,
        eliminado_en: null,
      } as const;
      const existente = await tx.usuario.findFirst({
        where: { empresa_id: empresa.id, tipo_documento: 'dni', nro_documento: s.nro_documento },
        select: { id: true },
      });
      const usuario =
        existente === null
          ? await tx.usuario.create({ data: datos, select: { id: true } })
          : await tx.usuario.update({
              where: { id: existente.id },
              data: datos,
              select: { id: true },
            });
      usuarioId = usuario.id;
      await asegurarRolTrabajador(tx, usuario.id, rolTrabajador.id);
      await cargarActivacion(tx, usuario.id, enlace.id, {
        canal_origen: 'solicitud',
        paso: 'pin',
        correo: s.correo,
        completada_en: null,
      });
    }
    const datos = {
      empresa_id: empresa.id,
      enlace_id: enlace.id,
      tipo_documento: 'dni',
      nro_documento: s.nro_documento,
      nombres: s.nombres,
      apellido_paterno: s.apellido_paterno,
      apellido_materno: s.apellido_materno,
      cargo: s.cargo,
      sede_id: sedeId(s.sede),
      correo: s.correo,
      estado: s.estado,
      resuelto_por: s.estado === 'aprobada' ? admin.id : null,
      resuelto_en: s.resuelto_en === null ? null : new Date(s.resuelto_en),
      motivo_rechazo: null,
      usuario_id: usuarioId,
      inclusion_sctr: s.estado === 'aprobada' ? 'pendiente' : 'no_aplica',
      creado_en: new Date(s.creado_en),
    } as const;
    const existente = await tx.solicitudAcceso.findFirst({
      where: { empresa_id: empresa.id, tipo_documento: 'dni', nro_documento: s.nro_documento },
      orderBy: { creado_en: 'asc' },
      select: { id: true },
    });
    if (existente === null) await tx.solicitudAcceso.create({ data: datos });
    else await tx.solicitudAcceso.update({ where: { id: existente.id }, data: datos });
  }

  await cargarRuta(tx, empresa.id, cursoId, puestoId(RUTA.puesto));
  const encuesta = await cargarEncuesta(tx, empresa.id, cursoId);
  const plantillas = await cargarPlantillas(tx);
  await cargarEmifast(tx, empresa.aseguradora_id);

  return {
    planilla: enPlanilla.length,
    activados_o_en_charla:
      deEtapa0.length + TRABAJADORES_NUEVOS.filter((t) => t.situacion !== 'pre_matriculado').length,
    porcentaje: PORCENTAJE_ACTIVACION,
    trabajadores_nuevos: TRABAJADORES_NUEVOS.length,
    solicitudes: SOLICITUDES.length,
    envios_encuesta: encuesta.envios,
    respuestas_encuesta: encuesta.respuestas,
    plantillas,
  };
}

async function asegurarRolTrabajador(tx: Tx, usuarioId: string, rolId: string): Promise<void> {
  const asignado = await tx.usuarioRol.findFirst({
    where: { usuario_id: usuarioId, rol_id: rolId },
    select: { id: true },
  });
  if (asignado === null) {
    await tx.usuarioRol.create({ data: { usuario_id: usuarioId, rol_id: rolId, sede_id: null } });
  }
}

async function cargarActivacion(
  tx: Tx,
  usuarioId: string,
  enlaceId: string,
  a: {
    canal_origen: 'enlace_empresa' | 'solicitud';
    paso: 'completada' | 'pin';
    correo: string;
    completada_en: Date | null;
  },
): Promise<void> {
  const datos = {
    enlace_id: enlaceId,
    canal_origen: a.canal_origen,
    paso: a.paso,
    intentos_identidad: 0,
    bloqueado_hasta: null,
    correo: a.correo,
    otp_hash: null,
    otp_expira_en: null,
    otp_intentos: 0,
    otp_reenvios: 0,
    completada_en: a.completada_en,
    ip: null,
    user_agent: null,
  };
  await tx.activacion.upsert({
    where: { usuario_id: usuarioId },
    create: { usuario_id: usuarioId, ...datos },
    update: datos,
  });
}

/** Ruta «Inducción operativa» (CP-EMI-02, CP-RUT-04), asignada al puesto Electricista. */
async function cargarRuta(
  tx: Tx,
  empresaId: string,
  cursoId: (codigo: string) => string,
  puestoElectricista: string,
): Promise<void> {
  const existente = await tx.ruta.findFirst({
    where: { empresa_id: empresaId, nombre: RUTA.nombre },
    select: { id: true },
  });
  const datos = {
    empresa_id: empresaId,
    nombre: RUTA.nombre,
    descripcion: RUTA.descripcion,
    estado: 'activa',
  } as const;
  const ruta =
    existente === null
      ? await tx.ruta.create({ data: datos, select: { id: true } })
      : await tx.ruta.update({ where: { id: existente.id }, data: datos, select: { id: true } });
  // Se rehacen sus cursos y asignaciones (los únicos (ruta, orden) impiden reordenar en el lugar).
  await tx.rutaCurso.deleteMany({ where: { ruta_id: ruta.id } });
  for (const c of RUTA.cursos) {
    await tx.rutaCurso.create({
      data: {
        ruta_id: ruta.id,
        curso_id: cursoId(c.codigo),
        orden: c.orden,
        prerrequisito_curso_id: c.prerrequisito === null ? null : cursoId(c.prerrequisito),
      },
    });
  }
  await tx.rutaAsignacion.deleteMany({ where: { ruta_id: ruta.id } });
  await tx.rutaAsignacion.create({
    data: { ruta_id: ruta.id, tipo: 'puesto', objetivo_id: puestoElectricista, plazo_dias: null },
  });
}

/** Encuesta activa de Andina con sus 5 categorías, preguntas, envíos y respuestas (P-115, #214). */
async function cargarEncuesta(
  tx: Tx,
  empresaId: string,
  cursoId: (codigo: string) => string,
): Promise<{ envios: number; respuestas: number }> {
  const categorias = new Map<string, string>();
  for (const [i, c] of CATEGORIAS_ENCUESTA.entries()) {
    const existente = await tx.$queryRaw<{ id: string }[]>`
      SELECT id::text FROM categoria_evaluacion
      WHERE empresa_id = ${empresaId}::uuid AND lower(sin_tildes(nombre)) = lower(sin_tildes(${c.nombre}))`;
    const datos = { empresa_id: empresaId, nombre: c.nombre, orden: i + 1 };
    const fila =
      existente[0] === undefined
        ? await tx.categoriaEvaluacion.create({ data: datos, select: { id: true } })
        : await tx.categoriaEvaluacion.update({
            where: { id: existente[0].id },
            data: datos,
            select: { id: true },
          });
    categorias.set(c.nombre, fila.id);
  }

  const datosEncuesta = {
    empresa_id: empresaId,
    nombre: ENCUESTA.nombre,
    activa: true,
    disparadores: [ENCUESTA.disparador],
    canales: [...ENCUESTA.canales],
    recordatorio_dias: ENCUESTA.recordatorio_dias,
    vigencia_enlace_dias: ENCUESTA.vigencia_enlace_dias,
  };
  const existente = await tx.encuesta.findFirst({
    where: { empresa_id: empresaId, nombre: ENCUESTA.nombre },
    select: { id: true },
  });
  // Una sola activa por empresa (P-115): las demás versiones quedan inactivas.
  await tx.encuesta.updateMany({
    where: {
      empresa_id: empresaId,
      activa: true,
      ...(existente ? { id: { not: existente.id } } : {}),
    },
    data: { activa: false },
  });
  const encuesta =
    existente === null
      ? await tx.encuesta.create({ data: datosEncuesta, select: { id: true } })
      : await tx.encuesta.update({
          where: { id: existente.id },
          data: datosEncuesta,
          select: { id: true },
        });

  const preguntas: { id: string; tipo: string }[] = [];
  for (const [i, c] of CATEGORIAS_ENCUESTA.entries()) {
    const datos = {
      encuesta_id: encuesta.id,
      categoria_id: categorias.get(c.nombre) as string,
      texto: c.pregunta,
      tipo_respuesta: c.tipo,
      orden: i + 1,
    };
    const p = await tx.preguntaEncuesta.findFirst({
      where: { encuesta_id: encuesta.id, orden: i + 1 },
      select: { id: true },
    });
    const fila =
      p === null
        ? await tx.preguntaEncuesta.create({ data: datos, select: { id: true } })
        : await tx.preguntaEncuesta.update({
            where: { id: p.id },
            data: datos,
            select: { id: true },
          });
    preguntas.push({ id: fila.id, tipo: c.tipo });
  }

  const usuarios = new Map(
    (
      await tx.usuario.findMany({
        where: {
          empresa_id: empresaId,
          nro_documento: { in: TRABAJADORES.map((t) => t.nro_documento) },
        },
        select: { id: true, nro_documento: true },
      })
    ).map((u) => [u.nro_documento, u.id]),
  );
  const envios = enviosDeLaEncuesta();
  for (const e of envios) {
    const usuario_id = usuarios.get(e.dni);
    if (usuario_id === undefined)
      throw new Error(`Falta el trabajador ${e.dni}: carga la etapa 0.`);
    const curso_id = cursoId(e.curso);
    const respondido = e.respuesta !== null;
    const datos = {
      token_hash: tokenHashSemilla(e.dni, e.curso),
      disparador: ENCUESTA.disparador,
      estado: respondido
        ? 'respondido'
        : e.expira_en.getTime() < Date.parse(`${FECHA_CORTE}T05:00:00Z`)
          ? 'vencido'
          : 'enviado',
      enviado_en: e.enviado_en,
      recordado_en: respondido
        ? null
        : new Date(e.enviado_en.getTime() + ENCUESTA.recordatorio_dias * DIA),
      expira_en: e.expira_en,
    } as const;
    const envio = await tx.envioEncuesta.upsert({
      where: {
        encuesta_id_usuario_id_curso_id: { encuesta_id: encuesta.id, usuario_id, curso_id },
      },
      create: { encuesta_id: encuesta.id, usuario_id, curso_id, ...datos },
      update: datos,
      select: { id: true },
    });
    await tx.respuestaItem.deleteMany({ where: { respuesta: { envio_id: envio.id } } });
    await tx.respuestaEncuesta.deleteMany({ where: { envio_id: envio.id } });
    if (e.respuesta === null) continue;
    const n = e.respuesta;
    const respuesta = await tx.respuestaEncuesta.create({
      data: {
        envio_id: envio.id,
        comentario: n < COMENTARIOS.length ? COMENTARIOS[n] : null,
        respondido_en: new Date(e.enviado_en.getTime() + DIA),
        canal_respuesta: 'enlace',
      },
      select: { id: true },
    });
    await tx.respuestaItem.createMany({
      data: preguntas.map((p, j) => ({
        respuesta_id: respuesta.id,
        pregunta_id: p.id,
        // Estrellas: alternan 5 y 4 (4.5/5). NPS: VALORES_NPS (NPS 72, 9.0 → 4.5/5).
        valor: p.tipo === 'nps' ? (VALORES_NPS[n] as number) : (n + j) % 2 === 0 ? 5 : 4,
      })),
    });
  }
  // Envíos de la encuesta que ya no están en la semilla (de otra carga): se quitan con lo suyo.
  const tokens = envios.map((e) => tokenHashSemilla(e.dni, e.curso));
  const sobrantes = await tx.envioEncuesta.findMany({
    where: { encuesta_id: encuesta.id, token_hash: { notIn: tokens } },
    select: { id: true },
  });
  if (sobrantes.length > 0) {
    const ids = sobrantes.map((s) => s.id);
    await tx.respuestaItem.deleteMany({ where: { respuesta: { envio_id: { in: ids } } } });
    await tx.respuestaEncuesta.deleteMany({ where: { envio_id: { in: ids } } });
    await tx.envioEncuesta.deleteMany({ where: { id: { in: ids } } });
  }
  return { envios: envios.length, respuestas: RESPUESTAS_ENCUESTA };
}

async function cargarPlantillas(tx: Tx): Promise<number> {
  for (const p of PLANTILLAS_ETAPA_3) {
    const datos = { asunto: p.asunto, cuerpo: p.cuerpo, activa: p.activa };
    await tx.plantillaMensaje.upsert({
      where: { clave_canal: { clave: p.clave, canal: p.canal } },
      create: { clave: p.clave, canal: p.canal, ...datos, meta_template: null },
      update: datos,
    });
  }
  return PLANTILLAS_ETAPA_3.length;
}

/** client_id de prueba en la fila Emifast de FeSeguros si no tiene uno; el resto no se toca (RN-INT-01). */
async function cargarEmifast(tx: Tx, aseguradoraId: string): Promise<void> {
  const aseguradora = await tx.aseguradora.findUniqueOrThrow({
    where: { ruc: ASEGURADORA.ruc },
    select: { id: true },
  });
  if (aseguradora.id !== aseguradoraId) return;
  const fila = await tx.integracion.findFirst({
    where: { tipo: 'emifast', aseguradora_id: aseguradora.id },
    select: { id: true, config: true },
  });
  if (fila === null)
    throw new Error('Falta la integración Emifast de FeSeguros: carga la etapa 2.');
  const config = (fila.config ?? {}) as Record<string, unknown>;
  if (typeof config.client_id === 'string' && config.client_id !== '') return;
  await tx.integracion.update({
    where: { id: fila.id },
    data: { config: { ...config, client_id: CLIENT_ID_EMIFAST_PRUEBAS } },
  });
}
