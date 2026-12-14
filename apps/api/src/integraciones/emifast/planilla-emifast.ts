import { Logger } from '@nestjs/common';
import type { ContextoRls, TransaccionPrisma } from '@novit/db';
import {
  type CodigoErrorFila,
  type ErrorFilaEmifast,
  MENSAJES_FILA,
  normalizarCelular,
  normalizarCorreo,
  type TrabajadorEmifast,
  validarFilaEmifast,
  validarMatriculaPorEmpresa,
} from '@novit/reglas';
import { MatriculaService } from '../../matricula/matricula.service.js';
import { correoEnLimiteEnTransaccion, emitirInvitacion } from '../../usuarios/alta.js';
import type { InvitacionPendiente } from './avisos-emifast.js';

/**
 * Una fila de la planilla de Emifast (RN-ACT-01, RN-INT-11, RN-INT-18, RN-INT-19, RN-RUT-02,
 * RN-ACT-11). La usan el lote en cola y el reproceso de sincronizacion_error (RN-INT-15), que vuelve
 * a aplicar la fila desde el cuerpo original del lote.
 *
 * - Crea o actualiza el usuario por empresa + documento (decisión #39), siempre con rol trabajador
 *   (decisión #38). Sin correo queda pre_matriculado y no se le envía nada (decisión #37); con correo
 *   queda invitado y recibe la invitación por correo (RN-INT-19).
 * - Sede y puesto se crean si no existen; un puesto sin nivel queda operativo (decisión #38).
 * - Queda en planilla_trabajador de la póliza del lote; el lote solo agrega o actualiza (decisión #34).
 * - Matricula en el curso base de la aseguradora y en los cursos indicados (origen emifast), y en las
 *   rutas activas asignadas a su puesto, área, sede o a la persona (origen ruta, P-110 #209), sin
 *   duplicar (RN-PRO-01) ni repetir un curso aprobado y vigente (RN-RUT-03).
 * - Concilia la inclusión SCTR de una solicitud aprobada con ese documento (RN-ACT-11).
 */
export interface CursoEmifast {
  id: string;
  empresa_id: string | null;
  version: number;
  estado: 'borrador' | 'publicado' | 'archivado';
  obligatorio: boolean;
  evaluacion: { nota_minima: { toString(): string } } | null;
}

export interface ContextoPlanilla {
  contexto: ContextoRls;
  empresaId: string;
  polizaId: string;
  loteId: string;
  /** Fecha del lote en Lima (DATE). */
  hoy: Date;
  ahora: Date;
  cursoBase: CursoEmifast | null;
  /** Cachés por lote: nombre en minúscula → id. */
  sedes: Map<string, string>;
  puestos: Map<string, string>;
  cursos: Map<string, CursoEmifast | null>;
  rolTrabajador: string;
}

export interface ResultadoFila {
  /** Los datos válidos de la fila (nombre para cerrar errores anteriores). */
  trabajador: TrabajadorEmifast | null;
  nro_documento: string;
  usuarioId: string | null;
  creado: boolean;
  actualizado: boolean;
  matriculas: number;
  errores: Omit<ErrorFilaEmifast, 'fila'>[];
  invitacion: InvitacionPendiente | null;
}

const SELECCION_CURSO = {
  id: true,
  empresa_id: true,
  version: true,
  estado: true,
  obligatorio: true,
  evaluacion: { select: { nota_minima: true } },
} as const;

const logger = new Logger('PlanillaEmifast');

/** Celular de Emifast («+51987654321», «987 654 321») como lo guarda RN-USR-04, o null. */
export function celularDeEmifast(valor: string): string | null {
  let d = valor.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('51')) d = d.slice(2);
  const r = normalizarCelular(d);
  return r.ok ? r.valor : null;
}

const error = (nro: string, codigo: CodigoErrorFila): Omit<ErrorFilaEmifast, 'fila'> => ({
  nro_documento: nro,
  codigo,
  mensaje: MENSAJES_FILA[codigo],
});

export async function cursoBaseDe(
  tx: TransaccionPrisma,
  aseguradoraId: string,
): Promise<CursoEmifast | null> {
  const a = await tx.aseguradora.findUnique({
    where: { id: aseguradoraId },
    select: { curso_base: { select: SELECCION_CURSO } },
  });
  return a?.curso_base ?? null;
}

async function sedeId(tx: TransaccionPrisma, c: ContextoPlanilla, nombre: string): Promise<string> {
  const llave = nombre.toLowerCase();
  const enCache = c.sedes.get(llave);
  if (enCache !== undefined) return enCache;
  const existente = await tx.sede.findFirst({
    where: {
      empresa_id: c.empresaId,
      eliminado_en: null,
      nombre: { equals: nombre, mode: 'insensitive' },
    },
    select: { id: true },
  });
  const id =
    existente?.id ??
    (
      await tx.sede.create({
        data: { empresa_id: c.empresaId, nombre },
        select: { id: true },
      })
    ).id;
  c.sedes.set(llave, id);
  return id;
}

async function puestoId(
  tx: TransaccionPrisma,
  c: ContextoPlanilla,
  nombre: string,
  nivel: TrabajadorEmifast['nivel'],
): Promise<string> {
  const llave = nombre.toLowerCase();
  const enCache = c.puestos.get(llave);
  if (enCache !== undefined) return enCache;
  const existente = await tx.puesto.findFirst({
    where: { empresa_id: c.empresaId, nombre: { equals: nombre, mode: 'insensitive' } },
    select: { id: true },
  });
  const id =
    existente?.id ??
    (
      await tx.puesto.create({
        data: { empresa_id: c.empresaId, nombre, nivel, alto_riesgo: false },
        select: { id: true },
      })
    ).id;
  c.puestos.set(llave, id);
  return id;
}

/** Curso por código (RN-CUR-08): del catálogo general o propio de la empresa, publicado. */
async function cursoPorCodigo(
  tx: TransaccionPrisma,
  c: ContextoPlanilla,
  codigo: string,
): Promise<CursoEmifast | null> {
  if (c.cursos.has(codigo)) return c.cursos.get(codigo) ?? null;
  const curso = await tx.curso.findFirst({
    where: {
      codigo,
      eliminado_en: null,
      estado: 'publicado',
      OR: [{ empresa_id: null }, { empresa_id: c.empresaId }],
    },
    orderBy: { empresa_id: { sort: 'asc', nulls: 'last' } },
    select: SELECCION_CURSO,
  });
  c.cursos.set(codigo, curso);
  return curso;
}

/** Matricula sin duplicar (RN-PRO-01) ni repetir lo aprobado y vigente (RN-RUT-03). */
async function matricular(
  tx: TransaccionPrisma,
  c: ContextoPlanilla,
  usuario: {
    id: string;
    estado: 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
  },
  curso: CursoEmifast,
  origen: 'emifast' | 'ruta',
  fechaLimite: Date | null,
): Promise<boolean> {
  const existentes = (
    await tx.matricula.findMany({
      where: { usuario_id: usuario.id, curso_id: curso.id },
      select: { estado: true, certificados: { select: { estado: true } } },
    })
  ).map((m) => ({
    estado: m.estado,
    certificado_revocado: m.certificados.some((x) => x.estado === 'revocado'),
  }));
  const regla = validarMatriculaPorEmpresa(
    curso,
    { estado: usuario.estado, es_trabajador: true },
    existentes,
  );
  if (!regla.ok) return false;
  const creadas = await MatriculaService.crearVariasEnTransaccion(tx, {
    curso,
    trabajadores: [{ usuario_id: usuario.id, empresa_id: c.empresaId }],
    origen,
    fecha_limite: fechaLimite,
  });
  return creadas.length > 0;
}

/** RN-RUT-02 (P-110 #209): rutas activas asignadas a su puesto, área, sede o a la persona. */
async function matricularEnRutas(
  tx: TransaccionPrisma,
  c: ContextoPlanilla,
  usuario: {
    id: string;
    estado: 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
    puesto_id: string | null;
    area_id: string | null;
    sede_id: string | null;
  },
): Promise<number> {
  const objetivos = [
    ...(usuario.puesto_id === null
      ? []
      : [{ tipo: 'puesto' as const, objetivo_id: usuario.puesto_id }]),
    ...(usuario.area_id === null ? [] : [{ tipo: 'area' as const, objetivo_id: usuario.area_id }]),
    ...(usuario.sede_id === null ? [] : [{ tipo: 'sede' as const, objetivo_id: usuario.sede_id }]),
    { tipo: 'usuario' as const, objetivo_id: usuario.id },
  ];
  const asignaciones = await tx.rutaAsignacion.findMany({
    where: { OR: objetivos, ruta: { empresa_id: c.empresaId, estado: 'activa' } },
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: {
      plazo_dias: true,
      ruta: {
        select: {
          cursos: { orderBy: { orden: 'asc' }, select: { curso: { select: SELECCION_CURSO } } },
        },
      },
    },
  });
  let creadas = 0;
  for (const a of asignaciones) {
    const limite =
      a.plazo_dias === null ? null : new Date(c.hoy.getTime() + a.plazo_dias * 86_400_000);
    for (const { curso } of a.ruta.cursos) {
      if (await matricular(tx, c, usuario, curso, 'ruta', limite)) creadas += 1;
    }
  }
  return creadas;
}

/** Procesa una fila. Los errores de una fila no detienen el lote (RN-INT-15). */
export async function procesarFila(
  tx: TransaccionPrisma,
  c: ContextoPlanilla,
  fila: unknown,
): Promise<ResultadoFila> {
  const v = validarFilaEmifast(fila);
  const base: ResultadoFila = {
    trabajador: null,
    nro_documento: v.nro_documento,
    usuarioId: null,
    creado: false,
    actualizado: false,
    matriculas: 0,
    errores: [],
    invitacion: null,
  };
  if (!v.ok) {
    return {
      ...base,
      errores: [
        {
          nro_documento: v.nro_documento,
          codigo: v.error.codigo as CodigoErrorFila,
          mensaje: v.error.mensaje,
        },
      ],
    };
  }
  const t = v.valor;
  const r: ResultadoFila = { ...base, trabajador: t };

  // Correo y celular: si no sirven, la persona entra igual, sin ese dato (RN-INT-15).
  let email: string | null = null;
  if (t.email !== null) {
    const e = normalizarCorreo(t.email);
    if (e.ok) email = e.valor;
    else r.errores.push(error(t.nro_documento, 'CORREO_INVALIDO'));
  }
  let celular: string | null = null;
  if (t.celular !== null) {
    celular = celularDeEmifast(t.celular);
    if (celular === null) r.errores.push(error(t.nro_documento, 'CELULAR_INVALIDO'));
  }

  const sede = t.sede === null ? null : await sedeId(tx, c, t.sede);
  const puesto = t.puesto === null ? null : await puestoId(tx, c, t.puesto, t.nivel);

  const existente = await tx.usuario.findFirst({
    where: {
      empresa_id: c.empresaId,
      tipo_documento: t.tipo_documento,
      nro_documento: t.nro_documento,
    },
    select: {
      id: true,
      estado: true,
      email: true,
      celular: true,
      eliminado_en: true,
      roles: { select: { rol: { select: { clave: true } } } },
    },
  });
  if (existente !== null && (existente.estado === 'inactivo' || existente.eliminado_en !== null)) {
    // Una baja no se reactiva desde la planilla: lo decide la empresa (RN-USR-06).
    return { ...r, errores: [...r.errores, error(t.nro_documento, 'TRABAJADOR_DE_BAJA')] };
  }

  // Correo usable para invitar: no repetido en la empresa (decisión #116) ni en 2 cuentas (#117).
  const correoUsable = async (excepto?: string): Promise<string | null> => {
    if (email === null) return null;
    const repetido = await tx.usuario.count({
      where: {
        empresa_id: c.empresaId,
        email,
        pin_hash: null,
        ...(excepto === undefined ? {} : { id: { not: excepto } }),
      },
    });
    if (repetido > 0) {
      r.errores.push(error(t.nro_documento, 'CORREO_DUPLICADO'));
      return null;
    }
    if (await correoEnLimiteEnTransaccion(tx, c.contexto, email, excepto)) {
      r.errores.push(error(t.nro_documento, 'CORREO_LIMITE'));
      return null;
    }
    return email;
  };

  let usuario: {
    id: string;
    estado: 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
    puesto_id: string | null;
    area_id: string | null;
    sede_id: string | null;
  };
  if (existente === null) {
    const correo = await correoUsable();
    const creado = await tx.usuario.create({
      data: {
        empresa_id: c.empresaId,
        sede_id: sede,
        puesto_id: puesto,
        tipo_documento: t.tipo_documento,
        nro_documento: t.nro_documento,
        nombres: t.nombres,
        apellido_paterno: t.apellido_paterno,
        apellido_materno: t.apellido_materno,
        email: correo,
        celular,
        debe_cambiar_password: false,
        // RN-ACT-01 y RN-INT-19 (decisión #37).
        estado: correo === null ? 'pre_matriculado' : 'invitado',
        origen: 'emifast',
      },
      select: {
        id: true,
        empresa_id: true,
        estado: true,
        puesto_id: true,
        area_id: true,
        sede_id: true,
        nombres: true,
      },
    });
    await tx.usuarioRol.create({ data: { usuario_id: creado.id, rol_id: c.rolTrabajador } });
    if (correo !== null) {
      r.invitacion = {
        usuarioId: creado.id,
        empresaId: c.empresaId,
        nombres: creado.nombres,
        invitacion: await emitirInvitacion(tx, creado, null, c.ahora),
      };
    }
    r.creado = true;
    usuario = creado;
  } else {
    // Actualiza nombres, sede y puesto. El correo solo se agrega a quien aún no se activó y no
    // tiene uno: la cuenta activa es de la persona (RN-INT-19).
    const agregaCorreo = existente.estado === 'pre_matriculado' && existente.email === null;
    const correo = agregaCorreo ? await correoUsable(existente.id) : null;
    const actualizado = await tx.usuario.update({
      where: { id: existente.id },
      data: {
        nombres: t.nombres,
        apellido_paterno: t.apellido_paterno,
        ...(t.apellido_materno !== null ? { apellido_materno: t.apellido_materno } : {}),
        ...(sede !== null ? { sede_id: sede } : {}),
        ...(puesto !== null ? { puesto_id: puesto } : {}),
        ...(existente.celular === null && celular !== null ? { celular } : {}),
        ...(correo !== null ? { email: correo, estado: 'invitado' as const } : {}),
      },
      select: {
        id: true,
        empresa_id: true,
        estado: true,
        puesto_id: true,
        area_id: true,
        sede_id: true,
        nombres: true,
      },
    });
    // Decisión #38: quien viene en la planilla se capacita con rol trabajador.
    if (!existente.roles.some((x) => x.rol.clave === 'trabajador')) {
      await tx.usuarioRol.create({ data: { usuario_id: existente.id, rol_id: c.rolTrabajador } });
    }
    if (correo !== null) {
      r.invitacion = {
        usuarioId: actualizado.id,
        empresaId: c.empresaId,
        nombres: actualizado.nombres,
        invitacion: await emitirInvitacion(tx, actualizado, null, c.ahora),
      };
    }
    r.actualizado = true;
    usuario = actualizado;
  }
  r.usuarioId = usuario.id;

  // Planilla de la póliza del lote (decisión #34). Volver a la planilla quita la baja de esa póliza.
  const altaEn = t.fecha_alta === null ? c.hoy : new Date(`${t.fecha_alta}T00:00:00Z`);
  await tx.planillaTrabajador.upsert({
    where: { poliza_id_usuario_id: { poliza_id: c.polizaId, usuario_id: usuario.id } },
    create: { poliza_id: c.polizaId, usuario_id: usuario.id, alta_en: altaEn, lote_id: c.loteId },
    update: { baja_en: null, lote_id: c.loteId },
  });

  // RN-ACT-11: la inclusión SCTR de una solicitud aprobada se concilia sola.
  await tx.solicitudAcceso.updateMany({
    where: {
      empresa_id: c.empresaId,
      tipo_documento: t.tipo_documento,
      nro_documento: t.nro_documento,
      inclusion_sctr: { in: ['pendiente', 'enviada_emifast', 'descartado'] },
    },
    data: { inclusion_sctr: 'incluido' },
  });

  // RN-ACT-01 y RN-INT-19: curso base, cursos indicados y rutas.
  if (c.cursoBase !== null && c.cursoBase.estado === 'publicado') {
    if (await matricular(tx, c, usuario, c.cursoBase, 'emifast', null)) r.matriculas += 1;
  }
  for (const codigo of t.cursos) {
    const curso = await cursoPorCodigo(tx, c, codigo);
    if (curso === null) {
      r.errores.push({
        nro_documento: t.nro_documento,
        codigo: 'CURSO_NO_EXISTE',
        mensaje: `${MENSAJES_FILA.CURSO_NO_EXISTE} (${codigo})`,
      });
      continue;
    }
    if (await matricular(tx, c, usuario, curso, 'emifast', null)) r.matriculas += 1;
  }
  r.matriculas += await matricularEnRutas(tx, c, usuario);
  return r;
}

/**
 * Corre la fila en un SAVEPOINT: un error inesperado de una fila no deshace las demás del lote
 * (RN-INT-15). Se registra como FILA_INVALIDA.
 */
export async function procesarFilaAislada(
  tx: TransaccionPrisma,
  c: ContextoPlanilla,
  fila: unknown,
): Promise<ResultadoFila> {
  await tx.$executeRaw`SAVEPOINT emifast_fila`;
  try {
    const r = await procesarFila(tx, c, fila);
    await tx.$executeRaw`RELEASE SAVEPOINT emifast_fila`;
    return r;
  } catch (e) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT emifast_fila`;
    logger.error(
      `No se pudo procesar una fila del lote ${c.loteId}.`,
      e instanceof Error ? e.stack : String(e),
    );
    const v = validarFilaEmifast(fila);
    return {
      trabajador: null,
      nro_documento: v.nro_documento,
      usuarioId: null,
      creado: false,
      actualizado: false,
      matriculas: 0,
      errores: [error(v.nro_documento, 'FILA_INVALIDA')],
      invitacion: null,
    };
  }
}

/** trabajadores_planilla = filas de la planilla sin baja (03 §4.13). */
export async function recontarPlanilla(tx: TransaccionPrisma, polizaId: string): Promise<number> {
  const n = await tx.planillaTrabajador.count({ where: { poliza_id: polizaId, baja_en: null } });
  await tx.polizaSctr.update({ where: { id: polizaId }, data: { trabajadores_planilla: n } });
  return n;
}
