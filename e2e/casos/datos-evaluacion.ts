/**
 * Datos y llamadas de la evaluación final para los casos de HU-T06 (#66): un curso propio de
 * Empresa Andina con su banco y su evaluación, un trabajador matriculado con todas las lecciones
 * vistas, y las llamadas a la API para rendir. Las correctas se leen de la base (el trabajador no
 * las recibe antes de enviar, RN-EVA-09).
 */
import { expect } from '@playwright/test';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearUsuario } from './datos.js';
import { api, tokenDe } from './datos-acceso.js';
import { crearCursoConBanco, preguntasNumeradas, type Tipo } from './datos-banco.js';

export const HORA = 3_600_000;

export interface Rendicion {
  curso: string;
  banco: string;
  evaluacion: string;
  preguntas: string[];
  usuario: string;
  matricula: string;
}

export interface PreguntaVista {
  pregunta_id: string;
  numero: number;
  tipo: string;
  enunciado: string;
  alternativas: { id: string; texto: string; es_correcta?: boolean }[];
  marcadas: string[];
  correcta?: boolean;
  retroalimentacion?: string | null;
}

export interface IntentoVisto {
  id: string;
  nro: number;
  estado: string;
  total: number;
  respondidas: number;
  preguntas: PreguntaVista[];
  resultado: {
    nota: number;
    aprobado: boolean;
    correctas: number;
    total: number;
    mostrar_respuestas: boolean;
  } | null;
  matricula: {
    estado: string;
    nota_final: number | null;
    intentos_usados: number;
    intentos_restantes: number;
    puede_rendir_desde: string | null;
  };
}

export const trabajadorDe = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

/** Matrícula de un trabajador en el curso, con todas las lecciones vistas (RN-PRO-05). */
export async function matricularCompleto(
  empresa: string,
  usuario: string,
  curso: string,
  o: { estado?: 'completado' | 'en_curso'; avance?: number; nota_minima?: number } = {},
): Promise<string> {
  const m = await bd().matricula.create({
    data: {
      empresa_id: empresa,
      usuario_id: usuario,
      curso_id: curso,
      origen: 'admin',
      estado: o.estado ?? 'completado',
      avance_pct: o.avance ?? 100,
      nota_minima: o.nota_minima ?? 14,
      version_curso: 1,
    },
    select: { id: true },
  });
  return m.id;
}

/** Curso publicado de Andina con su banco y su evaluación, y un trabajador listo para rendir. */
export async function prepararRendicion(
  andina: Andina,
  o: {
    titulo?: string;
    preguntas?: number;
    sorteo?: number;
    tiempo?: number | null;
    mostrar?: boolean;
    tipo?: Tipo;
    estado?: 'completado' | 'en_curso';
    avance?: number;
    nombres?: string;
    paterno?: string;
  } = {},
): Promise<Rendicion> {
  const c = await crearCursoConBanco({
    empresa: andina.empresa,
    titulo: `${o.titulo ?? 'Bloqueo y etiquetado de energías'} ${correoUnico('c').slice(0, 8)}`,
    sorteo: o.sorteo ?? 10,
    preguntas: preguntasNumeradas(o.preguntas ?? 10, 'Pregunta de bloqueo').map((p) => ({
      ...p,
      tipo: o.tipo ?? 'unica',
    })),
  });
  await bd().curso.update({ where: { id: c.curso }, data: { estado: 'publicado' } });
  const evaluacion = await bd().evaluacion.update({
    where: { curso_id: c.curso },
    data: { tiempo_limite_min: o.tiempo ?? null, mostrar_respuestas: o.mostrar ?? true },
    select: { id: true },
  });
  const usuario = await trabajadorDe(andina.empresa, o.nombres ?? 'Juan', o.paterno ?? 'Pérez');
  const matricula = await matricularCompleto(andina.empresa, usuario, c.curso, {
    estado: o.estado,
    avance: o.avance,
  });
  return {
    curso: c.curso,
    banco: c.banco,
    evaluacion: evaluacion.id,
    preguntas: c.preguntas,
    usuario,
    matricula,
  };
}

export async function iniciar(usuario: string, matricula: string): Promise<IntentoVisto> {
  const r = await api('POST', `/matriculas/${matricula}/intentos`, {
    token: await tokenDe(usuario),
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  return r.cuerpo as unknown as IntentoVisto;
}

/** Ids de las alternativas correctas de cada pregunta, según la copia del intento. */
async function correctasDe(
  intento: string,
): Promise<Map<string, { buenas: string[]; mala: string }>> {
  const fila = await bd().intento.findUniqueOrThrow({
    where: { id: intento },
    select: { preguntas_sorteadas: true },
  });
  const sorteo = fila.preguntas_sorteadas as unknown as {
    pregunta_id: string;
    alternativas: { id: string; es_correcta: boolean }[];
  }[];
  return new Map(
    sorteo.map((p) => [
      p.pregunta_id,
      {
        buenas: p.alternativas.filter((a) => a.es_correcta).map((a) => a.id),
        mala: p.alternativas.find((a) => !a.es_correcta)?.id ?? '',
      },
    ]),
  );
}

/**
 * Responde las primeras `hasta` preguntas (todas, por omisión): las primeras `correctas` bien y el
 * resto mal.
 */
export async function responder(
  usuario: string,
  intento: IntentoVisto,
  correctas: number,
  hasta = intento.preguntas.length,
): Promise<void> {
  const claves = await correctasDe(intento.id);
  const respuestas = intento.preguntas.slice(0, hasta).map((p, k) => {
    const c = claves.get(p.pregunta_id);
    if (!c) throw new Error(`La pregunta ${p.pregunta_id} no está en el intento.`);
    return { pregunta_id: p.pregunta_id, alternativas: k < correctas ? c.buenas : [c.mala] };
  });
  const r = await api('PUT', `/intentos/${intento.id}/respuestas`, {
    token: await tokenDe(usuario),
    cuerpo: { respuestas },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
}

export async function enviar(usuario: string, intento: string): Promise<IntentoVisto> {
  const r = await api('POST', `/intentos/${intento}/enviar`, { token: await tokenDe(usuario) });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo as unknown as IntentoVisto;
}

/** Inicia, responde `correctas` de todas y envía. */
export async function rendir(r: Rendicion, correctas: number): Promise<IntentoVisto> {
  const i = await iniciar(r.usuario, r.matricula);
  await responder(r.usuario, i, correctas);
  return enviar(r.usuario, i.id);
}

/** Corre el reloj hacia atrás: los intentos de la matrícula se iniciaron y enviaron hace `horas`. */
export async function retroceder(matricula: string, horas: number): Promise<void> {
  for (const i of await bd().intento.findMany({ where: { matricula_id: matricula } })) {
    const d = horas * HORA;
    await bd().intento.update({
      where: { id: i.id },
      data: {
        iniciado_en: new Date(i.iniciado_en.getTime() - d),
        enviado_en: i.enviado_en === null ? null : new Date(i.enviado_en.getTime() - d),
        creado_en: new Date(i.creado_en.getTime() - d),
      },
    });
  }
}

/** Tres intentos desaprobados (el último hace `horasUltimo`): la matrícula queda desaprobada. */
export async function agotarIntentos(r: Rendicion, horasUltimo = 1): Promise<void> {
  for (let k = 0; k < 3; k++) {
    await retroceder(r.matricula, 25);
    await rendir(r, 3);
  }
  await retroceder(r.matricula, horasUltimo);
  expect((await bd().matricula.findUniqueOrThrow({ where: { id: r.matricula } })).estado).toBe(
    'desaprobado',
  );
}

export const estadoEvaluacion = async (usuario: string, matricula: string) =>
  api('GET', `/matriculas/${matricula}/evaluacion`, { token: await tokenDe(usuario) });

/** Fecha y hora de Lima como las muestra el mensaje de espera (RN-EVA-05). */
export function fechaYHoraLima(d: Date): { fecha: string; hora: string } {
  const partes = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Lima',
  }).formatToParts(d);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? '';
  return { fecha: `${v('day')}/${v('month')}/${v('year')}`, hora: `${v('hour')}:${v('minute')}` };
}
