// Carga de la semilla de la etapa 2 (issue #192). Requiere las de las etapas 0 y 1. Idempotente: cada
// certificado se busca por su matrícula (único «por emisión»), la recertificación por su certificado
// anterior, la plantilla por su clave y la integración por (tipo, aseguradora_id). Correr la carga
// dos veces deja la base igual.
//
// Los estados de los certificados son los del Excel a la fecha de corte 04/12/2026 (la CORTE de la
// semilla de la etapa 1). Si después corre el job diario en un ambiente, los estados avanzan con la
// fecha real (RN-CER-04): la semilla no lo impide ni lo deshace.

import { createHash } from 'node:crypto';
import type { CertificadoEstado, Prisma } from '../generado/client.js';
import { ASEGURADORA, EMPRESA } from './datos-etapa-0.js';
import { CALIFICACIONES, type CodigoCurso, type FilaCalificacion } from './datos-etapa-1.js';
import {
  ALERTA_DIAS,
  FECHA_CORTE,
  INTEGRACIONES,
  PLANTILLAS,
  VIGENCIA_MESES,
} from './datos-etapa-2.js';

type Tx = Prisma.TransactionClient;

export interface ResumenSemillaEtapa2 {
  certificados: number;
  recertificaciones: number;
  plantillas: number;
  integraciones: number;
}

const DIA = 24 * 60 * 60 * 1000;
/** Alfabeto Crockford base32 de RN-CER-03 (el mismo de @novit/reglas). */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export interface CertificadoSemilla {
  dni: string;
  curso: CodigoCurso;
  nota: number;
  /** AAAA-MM-DD: «Fecha de evaluación» del Excel. */
  emitido_en: string;
  /** AAAA-MM-DD: «Vence recertificación» del Excel (emisión + 12 meses). */
  vence_en: string;
  estado: Exclude<CertificadoEstado, 'revocado'>;
  codigo: string;
  hash_verificacion: string;
}

/** emitido + meses, en el mismo día (o el último del mes), como RN-CER-02. */
export function sumarMeses(iso: string, meses: number): string {
  const f = new Date(`${iso}T00:00:00Z`);
  const total = f.getUTCMonth() + meses;
  const anio = f.getUTCFullYear() + Math.floor(total / 12);
  const mes = total % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(f.getUTCDate(), ultimo))).toISOString().slice(0, 10);
}

/** RN-CER-04 a la fecha de corte: vencido si vence_en < corte; por vencer si faltan ≤ 30 días. */
export function estadoACorte(vence: string): Exclude<CertificadoEstado, 'revocado'> {
  const dias = Math.round(
    (Date.parse(`${vence}T00:00:00Z`) - Date.parse(`${FECHA_CORTE}T00:00:00Z`)) / DIA,
  );
  if (dias < 0) return 'vencido';
  if (dias <= ALERTA_DIAS) return 'por_vencer';
  return 'vigente';
}

/**
 * Código fijo de la semilla con el formato de #27 (el Excel trae 4 dígitos, p. ej. FS-RCP-2025-2041):
 * los 8 caracteres salen del SHA-256 del trabajador y el curso, para que la segunda carga no cambie
 * nada.
 */
export function codigoSemilla(dni: string, curso: string, anio: string, prefijo = 'FS'): string {
  const huella = createHash('sha256').update(`semilla-etapa-2|${dni}|${curso}`).digest();
  let sufijo = '';
  for (let i = 0; i < 8; i++) sufijo += CROCKFORD.charAt((huella[i] as number) & 31);
  return `${prefijo}-${curso}-${anio}-${sufijo}`;
}

/** Los 168 certificados del Excel: filas Aprobado, Por vencer y Vencido. */
export function certificadosDelExcel(
  filas: readonly FilaCalificacion[] = CALIFICACIONES,
): CertificadoSemilla[] {
  return filas.flatMap(([dni, curso, , nota, , estado, fecha]) => {
    if (estado !== 'aprobado' && estado !== 'por_vencer' && estado !== 'vencido') return [];
    if (nota === null || fecha === null) {
      throw new Error(`La fila ${dni} ${curso} del Excel no tiene nota o fecha de evaluación.`);
    }
    const vence = sumarMeses(fecha, VIGENCIA_MESES);
    const codigo = codigoSemilla(dni, curso, fecha.slice(0, 4));
    return [
      {
        dni,
        curso,
        nota,
        emitido_en: fecha,
        vence_en: vence,
        estado: estado === 'aprobado' ? 'vigente' : estado,
        codigo,
        hash_verificacion: createHash('sha256')
          .update(`${codigo}|${dni}|${curso}|${nota}|${fecha}|${vence}`)
          .digest('hex'),
      },
    ];
  });
}

/**
 * Momento en que el certificado entró en «por vencer» (00:05 de Lima, 05:05 UTC, del día vence_en −
 * alerta): ahí se generó la matrícula de recertificación (RN-CER-05).
 */
export const generadaEn = (vence: string): Date =>
  new Date(Date.parse(`${vence}T05:05:00Z`) - ALERTA_DIAS * DIA);

/**
 * Carga certificados, recertificaciones, plantillas e integraciones. Debe correr dentro de una
 * transacción y después de cargarSemillaEtapa0 y cargarSemillaEtapa1.
 */
export async function cargarSemillaEtapa2(tx: Tx): Promise<ResumenSemillaEtapa2> {
  const plantillas = await cargarPlantillas(tx);
  const integraciones = await cargarIntegraciones(tx);
  const { certificados, recertificaciones } = await cargarCertificados(tx);
  return { certificados, recertificaciones, plantillas, integraciones };
}

async function cargarPlantillas(tx: Tx): Promise<number> {
  for (const p of PLANTILLAS) {
    const datos = { canal: p.canal, asunto: p.asunto, cuerpo: p.cuerpo, activa: p.activa };
    await tx.plantillaMensaje.upsert({
      where: { clave_canal: { clave: p.clave, canal: p.canal } },
      create: { clave: p.clave, ...datos, meta_template: null },
      update: datos,
    });
  }
  return PLANTILLAS.length;
}

/** Crea las filas que falten; las que ya existen no se tocan (su configuración es del superadmin). */
async function cargarIntegraciones(tx: Tx): Promise<number> {
  const aseguradora = await tx.aseguradora.findUniqueOrThrow({
    where: { ruc: ASEGURADORA.ruc },
    select: { id: true },
  });
  for (const i of INTEGRACIONES) {
    const aseguradora_id = i.de_aseguradora ? aseguradora.id : null;
    const existente = await tx.integracion.findFirst({
      where: { tipo: i.tipo, aseguradora_id },
      select: { id: true },
    });
    if (existente !== null) continue;
    await tx.integracion.create({
      data: {
        tipo: i.tipo,
        aseguradora_id,
        activa: i.activa,
        estado: i.activa ? 'conectada' : 'desactivada',
        config: i.config as Prisma.InputJsonObject,
        // Sin secretos en el repositorio: cada ambiente los carga con «Rotar» (RN-INT-02).
        secretos_cifrados: new Uint8Array(0),
      },
    });
  }
  return INTEGRACIONES.length;
}

async function cargarCertificados(
  tx: Tx,
): Promise<{ certificados: number; recertificaciones: number }> {
  const empresa = await tx.empresa.findUniqueOrThrow({
    where: { ruc: EMPRESA.ruc },
    select: { id: true, nota_minima: true },
  });
  const cursos = await tx.curso.findMany({
    where: { empresa_id: null, codigo: { in: [...new Set(CALIFICACIONES.map((f) => f[1]))] } },
    select: { id: true, codigo: true, version: true },
  });
  const cursoPorCodigo = new Map(cursos.map((c) => [c.codigo, c]));
  const usuarios = await tx.usuario.findMany({
    where: { empresa_id: empresa.id, nro_documento: { in: CALIFICACIONES.map((f) => f[0]) } },
    select: { id: true, nro_documento: true },
  });
  const usuarioPorDni = new Map(usuarios.map((u) => [u.nro_documento, u.id]));

  let recertificaciones = 0;
  const lista = certificadosDelExcel();
  for (const c of lista) {
    const usuarioId = usuarioPorDni.get(c.dni);
    const curso = cursoPorCodigo.get(c.curso);
    if (usuarioId === undefined || curso === undefined) {
      throw new Error(
        `Falta el trabajador ${c.dni} o el curso ${c.curso}: carga antes las etapas 0 y 1.`,
      );
    }
    // La matrícula aprobada (o vencida) de la etapa 1: la primera del trabajador en el curso que no
    // es de recertificación.
    const matricula = await tx.matricula.findFirstOrThrow({
      where: {
        empresa_id: empresa.id,
        usuario_id: usuarioId,
        curso_id: curso.id,
        origen: { not: 'recertificacion' },
      },
      orderBy: { creado_en: 'asc' },
      select: { id: true },
    });
    const datos = {
      codigo: c.codigo,
      nota: c.nota,
      emitido_en: new Date(`${c.emitido_en}T00:00:00Z`),
      vence_en: new Date(`${c.vence_en}T00:00:00Z`),
      estado: c.estado,
      pdf_key: `certificados/semilla/${c.codigo}.pdf`,
      hash_verificacion: c.hash_verificacion,
      creado_en: new Date(`${c.emitido_en}T15:00:00Z`),
    };
    const certificado = await tx.certificado.upsert({
      where: { matricula_id: matricula.id },
      create: {
        ...datos,
        empresa_id: empresa.id,
        matricula_id: matricula.id,
        usuario_id: usuarioId,
        curso_id: curso.id,
      },
      update: datos,
      select: { id: true },
    });

    // #166 y #25: los «Por vencer» y los «Vencido» tienen su matrícula de recertificación sin iniciar.
    if (c.estado === 'vigente') continue;
    recertificaciones++;
    const generada = generadaEn(c.vence_en);
    const existente = await tx.recertificacion.findUnique({
      where: { certificado_anterior_id: certificado.id },
      select: { matricula_nueva_id: true },
    });
    const datosMatricula = {
      origen: 'recertificacion',
      estado: 'no_iniciado',
      avance_pct: 0,
      fecha_limite: null,
      // RN-EVA-04 (decisión #21): curso del catálogo general, nota mínima de la empresa.
      nota_minima: empresa.nota_minima,
      version_curso: curso.version,
      iniciado_en: null,
      completado_en: null,
      nota_final: null,
      intentos_usados: 0,
      creado_en: generada,
    } as const;
    if (existente === null) {
      const nueva = await tx.matricula.create({
        data: {
          ...datosMatricula,
          empresa_id: empresa.id,
          usuario_id: usuarioId,
          curso_id: curso.id,
        },
        select: { id: true },
      });
      await tx.recertificacion.create({
        data: {
          certificado_anterior_id: certificado.id,
          matricula_nueva_id: nueva.id,
          generada_en: generada,
          creado_en: generada,
        },
      });
    } else {
      // Vuelve a los datos de la semilla, sin lo que se haya cursado después (como la etapa 1).
      const m = existente.matricula_nueva_id;
      await tx.respuestaIntento.deleteMany({ where: { intento: { matricula_id: m } } });
      await tx.intento.deleteMany({ where: { matricula_id: m } });
      await tx.progresoLeccion.deleteMany({ where: { matricula_id: m } });
      await tx.scormEjecucion.deleteMany({ where: { matricula_id: m } });
      await tx.matricula.update({
        where: { id: existente.matricula_nueva_id },
        data: datosMatricula,
      });
      await tx.recertificacion.update({
        where: { certificado_anterior_id: certificado.id },
        data: { generada_en: generada },
      });
    }
  }
  return { certificados: lista.length, recertificaciones };
}
