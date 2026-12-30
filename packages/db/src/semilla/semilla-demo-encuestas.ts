// Encuesta de satisfacción de cada plan de la demostración (T-172 #625), con respuestas ficticias de quienes
// ya aprobaron. Habla del curso y de la plataforma: ningún comentario cuenta datos de salud de nadie.
import { createHash } from 'node:crypto';
import type { ClienteTransaccion } from './semilla.js';

const DIA = 24 * 60 * 60 * 1000;

const PREGUNTAS = [
  ['Contenido', '¿Qué tan claro y útil fue el curso?', 'estrellas'],
  ['Videos', '¿Cómo calificas los videos y las explicaciones?', 'estrellas'],
  ['Plataforma', '¿Qué tan fácil fue usar la plataforma?', 'caritas'],
  ['Vida diaria', '¿Podrás aplicar lo aprendido en tu día a día?', 'estrellas'],
  ['Satisfacción general', '¿Recomendarías este curso a un familiar o amigo?', 'nps'],
] as const;

export const COMENTARIOS_DEMO: readonly string[] = [
  'Se entiende fácil y lo pude hacer en el bus.',
  'Los videos son cortos, eso ayuda bastante.',
  'Lo vimos en familia después de la cena.',
  'Me gustaría que haya más ejercicios como el de ordenar los pasos.',
  'La letra se lee bien en mi celular.',
  'Las preguntas del final me hicieron repasar.',
  'Un par de videos podrían ir más despacio.',
];

/** Número estable de 0 a 99 por texto: la carga da lo mismo cada vez. */
const azar = (texto: string): number =>
  createHash('sha256').update(`encuesta-demo|${texto}`).digest().readUInt32BE(0) % 100;

/** 8 de cada 10 contestan; casi todos conformes, y unos pocos no tanto. */
function valorDe(tipo: (typeof PREGUNTAS)[number][2], n: number): number {
  if (tipo === 'nps') return n < 45 ? 10 : n < 70 ? 9 : n < 85 ? 8 : n < 93 ? 7 : 5;
  if (tipo === 'caritas') return n < 75 ? 3 : n < 95 ? 2 : 1;
  return n < 55 ? 5 : n < 88 ? 4 : 3;
}

/** Lo que cambia entre una encuesta de salud y una de seguridad (T-180 #636). */
export interface TextosEncuestaDemo {
  nombre: string;
  /** Reemplaza la cuarta pregunta: [categoría, pregunta]. */
  cuarta?: readonly [string, string];
  comentarios: readonly string[];
}

const DE_SALUD: TextosEncuestaDemo = {
  nombre: 'Encuesta de los cursos de salud',
  comentarios: COMENTARIOS_DEMO,
};

/** Solo la primera vez: si el plan ya tiene una encuesta, no la toca. */
export async function cargarEncuestaDemo(
  tx: ClienteTransaccion,
  planId: string,
  hoy: Date,
  textos: TextosEncuestaDemo = DE_SALUD,
): Promise<{ envios: number; respuestas: number }> {
  const r = { envios: 0, respuestas: 0 };
  if ((await tx.encuesta.count({ where: { empresa_id: planId } })) > 0) return r;
  const encuesta = await tx.encuesta.create({
    data: {
      empresa_id: planId,
      nombre: textos.nombre,
      activa: true,
      disparadores: ['al_aprobar_examen'],
      canales: ['correo'],
      recordatorio_dias: null,
      vigencia_enlace_dias: 15,
    },
    select: { id: true },
  });
  const preguntas: { id: string; tipo: (typeof PREGUNTAS)[number][2] }[] = [];
  for (const [i, [suCategoria, suTexto, tipo]] of PREGUNTAS.entries()) {
    const [categoria, texto] = i === 3 && textos.cuarta ? textos.cuarta : [suCategoria, suTexto];
    const c = await tx.categoriaEvaluacion.create({
      data: { empresa_id: planId, nombre: categoria, orden: i + 1 },
      select: { id: true },
    });
    const p = await tx.preguntaEncuesta.create({
      data: {
        encuesta_id: encuesta.id,
        categoria_id: c.id,
        texto,
        tipo_respuesta: tipo,
        orden: i + 1,
      },
      select: { id: true },
    });
    preguntas.push({ id: p.id, tipo });
  }
  const certificados = await tx.certificado.findMany({
    where: { empresa_id: planId, estado: { in: ['vigente', 'por_vencer'] } },
    orderBy: [{ emitido_en: 'desc' }, { codigo: 'asc' }],
    select: {
      usuario_id: true,
      curso_id: true,
      emitido_en: true,
      codigo: true,
      usuario: { select: { nro_documento: true } },
      curso: { select: { codigo: true } },
    },
  });
  for (const c of certificados) {
    const clave = `${c.usuario.nro_documento}|${c.curso.codigo}`;
    // El día siguiente del certificado, a las 9 de Lima.
    const enviado = new Date(c.emitido_en.getTime() + DIA + 14 * 60 * 60_000);
    const expira_en = new Date(enviado.getTime() + 15 * DIA);
    const contesta = azar(`${clave}|contesta`) < 80;
    const respondido = new Date(enviado.getTime() + (1 + (azar(`${clave}|dia`) % 30)) * 3_600_000);
    // Sin envíos abiertos: así la tarea diaria no tiene a quién recordar.
    if (contesta ? respondido > hoy : expira_en > hoy) continue;
    const envio = await tx.envioEncuesta.create({
      data: {
        encuesta_id: encuesta.id,
        usuario_id: c.usuario_id,
        curso_id: c.curso_id,
        token_hash: createHash('sha256').update(`${c.codigo}|${planId}`).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado: contesta ? 'respondido' : 'vencido',
        enviado_en: enviado,
        expira_en,
      },
      select: { id: true },
    });
    r.envios += 1;
    if (!contesta) continue;
    const respuesta = await tx.respuestaEncuesta.create({
      data: {
        envio_id: envio.id,
        comentario: textos.comentarios[azar(`${clave}|comentario`) % 20] ?? null,
        respondido_en: respondido,
        canal_respuesta: 'plataforma',
      },
      select: { id: true },
    });
    await tx.respuestaItem.createMany({
      data: preguntas.map((p, i) => ({
        respuesta_id: respuesta.id,
        pregunta_id: p.id,
        valor: valorDe(p.tipo, azar(`${clave}|${String(i)}`)),
      })),
    });
    r.respuestas += 1;
  }
  return r;
}
