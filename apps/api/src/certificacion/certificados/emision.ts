import { createHash, randomUUID } from 'node:crypto';
import type { TransaccionPrisma } from '@novit/db';
import {
  calcularVenceEn,
  type EstadoCertificado,
  fechaDeLima,
  generarCodigoCertificado,
  textoHashVerificacion,
  transicionesDelDia,
  transicionMatricula,
} from '@novit/reglas';
import { errorDeRegla } from '../../comun/errores-negocio.js';
import { MatriculaService } from '../../matricula/matricula.service.js';

/**
 * Emisión del certificado y matrícula de recertificación (HU-T08 #70; RN-CER-01 a RN-CER-05 con las
 * propuestas de P-103 #201). Funciones sobre la transacción de quien llama: la emisión va en la misma
 * transacción que deja la matrícula en `aprobado` (POST /intentos/{id}/enviar y el cierre de un
 * intento expirado), y la recertificación en la del job diario. Así nunca queda una matrícula
 * aprobada sin su certificado ni un certificado sin su matrícula.
 */

/** pdf_key fija (P-103, punto 1): el PDF se genera en cola o al pedirlo. */
export const claveDelPdf = (certificadoId: string): string => `certificados/${certificadoId}.pdf`;

/** Intentos de generar un código libre antes de rendirse (40 bits de azar: un choque es raro). */
const INTENTOS_CODIGO = 8;

export interface CertificadoEmitido {
  id: string;
  codigo: string;
  estado: EstadoCertificado;
  usuario_id: string;
  /** HU-T10 (#88): la matrícula aprobada, referencia de los +200 puntos (RN-LOG-02). */
  matricula_id: string;
  /** HU-A11 (#82): el curso del envío de la encuesta al aprobar o al emitir. */
  curso_id: string;
  curso: string;
  /** RN-ORG-03: a una empresa suspendida no se le avisa nada. */
  empresa_activa: boolean;
  /** Matrícula de recertificación creada al emitirlo (solo en lo aprobado antes de la etapa 2). */
  recertificacion_matricula_id: string | null;
}

export interface OpcionesEmision {
  /** Momento de la aprobación: emitido_en es su día en Lima (P-103, punto 1). */
  aprobado_en: Date;
  /**
   * Día de Lima con el que se fija el estado (P-103, punto 2: lo aprobado antes de la etapa 2 queda
   * en el estado que corresponde a hoy). Sin él, el certificado nace vigente.
   */
  hoy?: Date;
}

/**
 * RN-CER-01 a RN-CER-03: emite el certificado de una matrícula aprobada. Idempotente: si la matrícula
 * ya tiene certificado (único «por emisión»), no hace nada y devuelve null.
 */
export async function emitirCertificado(
  tx: TransaccionPrisma,
  matriculaId: string,
  o: OpcionesEmision,
): Promise<CertificadoEmitido | null> {
  const m = await tx.matricula.findUniqueOrThrow({
    where: { id: matriculaId },
    select: {
      id: true,
      empresa_id: true,
      usuario_id: true,
      curso_id: true,
      estado: true,
      nota_final: true,
      certificados: { select: { id: true } },
      usuario: { select: { tipo_documento: true, nro_documento: true } },
      curso: { select: { codigo: true, titulo: true } },
      empresa: {
        select: {
          vigencia_certificado_meses: true,
          alerta_vencimiento_dias: true,
          estado: true,
          aseguradora: { select: { clave: true } },
        },
      },
    },
  });
  if (m.certificados.length > 0) return null;
  if (m.nota_final === null) {
    throw new Error(`La matrícula ${m.id} está aprobada sin nota final.`);
  }
  const nota = Number(m.nota_final.toString());
  const emitido_en = fechaDeLima(o.aprobado_en);
  const vence_en = calcularVenceEn(emitido_en, m.empresa.vigencia_certificado_meses);
  const pasos =
    o.hoy === undefined
      ? []
      : transicionesDelDia('vigente', vence_en, o.hoy, m.empresa.alerta_vencimiento_dias);
  const estado: EstadoCertificado = pasos.at(-1) ?? 'vigente';
  const codigo = await codigoLibre(
    tx,
    m.curso.codigo,
    emitido_en.getUTCFullYear(),
    m.empresa.aseguradora.clave,
  );
  const id = randomUUID();
  const documento = `${m.usuario.tipo_documento}:${m.usuario.nro_documento}`;

  await tx.certificado.create({
    data: {
      id,
      empresa_id: m.empresa_id,
      matricula_id: m.id,
      usuario_id: m.usuario_id,
      curso_id: m.curso_id,
      codigo,
      nota,
      emitido_en,
      vence_en,
      estado,
      pdf_key: claveDelPdf(id),
      hash_verificacion: createHash('sha256')
        .update(
          textoHashVerificacion({
            codigo,
            documento,
            curso_id: m.curso_id,
            nota,
            emitido_en,
            vence_en,
          }),
        )
        .digest('hex'),
    },
  });

  let recertificacion: string | null = null;
  if (estado !== 'vigente') {
    recertificacion = await crearRecertificacion(tx, id, o.aprobado_en);
  }
  if (estado === 'vencido') await vencerMatricula(tx, m.id);

  return {
    id,
    codigo,
    estado,
    usuario_id: m.usuario_id,
    matricula_id: m.id,
    curso_id: m.curso_id,
    curso: m.curso.titulo,
    empresa_activa: m.empresa.estado === 'activa',
    recertificacion_matricula_id: recertificacion,
  };
}

/**
 * RN-CER-03: un código que no use ningún certificado de ninguna empresa. Se consulta con
 * verificar_certificado (SECURITY DEFINER), porque la RLS de quien emite solo ve su empresa. El índice
 * único certificado_codigo_key sigue siendo la garantía final (CP-CER-04).
 */
async function codigoLibre(
  tx: TransaccionPrisma,
  curso: string,
  anio: number,
  marca: string,
): Promise<string> {
  for (let i = 0; i < INTENTOS_CODIGO; i++) {
    const codigo = generarCodigoCertificado(curso, anio, marca);
    const usado = await tx.$queryRaw<{ codigo: string }[]>`
      SELECT codigo FROM verificar_certificado(${codigo})`;
    if (usado.length === 0) return codigo;
  }
  throw new Error('No se encontró un código de certificado libre.');
}

/**
 * RN-CER-05 (decisión #25): crea la matrícula de recertificación (origen recertificacion, no_iniciado)
 * y su registro en recertificacion, sin duplicar. RN-RUT-03 no se aplica a este origen. No se crea si:
 * - ya existe la recertificación de ese certificado (segunda corrida del job, CP-CER-05);
 * - el trabajador ya tiene una matrícula abierta del curso (RN-PRO-01: esa es la que cursa);
 * - el curso ya no admite matrículas nuevas (RN-CUR-04: archivado o eliminado).
 * Devuelve el id de la matrícula creada o null.
 */
export async function crearRecertificacion(
  tx: TransaccionPrisma,
  certificadoId: string,
  ahora: Date,
): Promise<string | null> {
  const c = await tx.certificado.findUniqueOrThrow({
    where: { id: certificadoId },
    select: {
      id: true,
      empresa_id: true,
      usuario_id: true,
      recertificacion: { select: { id: true } },
      curso: {
        select: {
          id: true,
          empresa_id: true,
          version: true,
          estado: true,
          eliminado_en: true,
          evaluacion: { select: { nota_minima: true } },
        },
      },
    },
  });
  if (c.recertificacion !== null) return null;
  if (c.curso.estado !== 'publicado' || c.curso.eliminado_en !== null) return null;
  const abierta = await tx.matricula.findFirst({
    where: {
      usuario_id: c.usuario_id,
      curso_id: c.curso.id,
      estado: { in: ['no_iniciado', 'en_curso', 'completado', 'desaprobado'] },
    },
    select: { id: true },
  });
  if (abierta !== null) return null;
  const { id } = await MatriculaService.crearEnTransaccion(tx, {
    curso: c.curso,
    usuario_id: c.usuario_id,
    empresa_id: c.empresa_id,
    origen: 'recertificacion',
  });
  await tx.recertificacion.create({
    data: { certificado_anterior_id: c.id, matricula_nueva_id: id, generada_en: ahora },
  });
  return id;
}

/** 08 · Matrícula `aprobado → vencido`: cuando vence el certificado que obtuvo esa matrícula. */
export async function vencerMatricula(tx: TransaccionPrisma, matriculaId: string): Promise<void> {
  const m = await tx.matricula.findUniqueOrThrow({
    where: { id: matriculaId },
    select: { estado: true },
  });
  // Otra matrícula (p. ej. cerrada por el admin) no cambia: solo la aprobada que obtuvo el certificado.
  if (m.estado !== 'aprobado') return;
  const paso = transicionMatricula(m.estado, 'vencido');
  if (!paso.ok) throw errorDeRegla(paso.error);
  await tx.matricula.update({ where: { id: matriculaId }, data: { estado: paso.valor } });
}
