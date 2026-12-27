// Carga de la semilla de la etapa 1 (issue #164). Requiere la de la etapa 0 (FeSeguros, Empresa Andina
// y sus 48 trabajadores). Idempotente: el contenido se busca por su clave natural (nombre de categoría,
// código del curso general, orden del módulo y de la lección, s3_key, curso del banco, enunciado
// normalizado, letra de la alternativa) y se crea o se pone al día; cada matrícula se busca por
// trabajador y curso y vuelve a los datos del Excel, con su progreso, intentos y respuestas rehechos.
// Correr la carga dos veces deja la base igual. No borra nada que no cuelgue de sus propias matrículas.

import { createHash, randomUUID } from 'node:crypto';
import type { MatriculaEstado, Prisma } from '../generado/client.js';
import { EMPRESA, ASEGURADORA } from './datos-etapa-0.js';
import {
  CALIFICACIONES,
  CATEGORIAS,
  CODIGO_CURSO_BASE,
  CURSOS,
  EVALUACION_SEMILLA,
  LECCIONES_POR_CURSO,
  LECCIONES_POR_MODULO,
  RECURSOS_MUESTRA,
  SUBTITULO_MUESTRA,
  leccionesDelModulo,
  muestra,
  type CursoSemilla,
  type FilaCalificacion,
  type LeccionSemilla,
  type TipoLeccionSemilla,
} from './datos-etapa-1.js';
import { huellaLeccion } from './huella-leccion.js';
import { cargarVideos } from './semilla-videos.js';

type Tx = Prisma.TransactionClient;

export interface ResumenSemillaEtapa1 {
  categorias: number;
  cursos: number;
  lecciones: number;
  preguntas: number;
  matriculas: number;
  intentos: number;
}

/** Fecha de publicación de los cursos de la semilla (fija, para que la segunda carga no cambie nada). */
const PUBLICADO_EN = new Date('2025-10-01T13:00:00Z');
/** Fecha de corte del Excel (04/12/2026): las matrículas en curso empezaron antes. */
const CORTE = new Date('2026-12-04T15:00:00Z');
const DIA = 24 * 60 * 60 * 1000;
const HORA = 60 * 60 * 1000;

export interface PreguntaCargada {
  id: string;
  tipo: 'unica' | 'multiple' | 'verdadero_falso';
  enunciado: string;
  retroalimentacion: string | null;
  /** Ids de las alternativas en orden A, B, C, D. */
  alternativas: string[];
  correctas: string[];
  /** Copia de las alternativas para el intento (RN-BAN-06, HU-T06 #66). */
  copia: { id: string; letra: string; texto: string; es_correcta: boolean }[];
}

/** Un curso con sus módulos y lecciones ya armados: los 6 de la semilla o los 12 del catálogo (#458). */
export interface CursoConContenido extends Omit<CursoSemilla, 'modulos'> {
  contenido: readonly { titulo: string; lecciones: readonly LeccionSemilla[] }[];
}

export interface CursoCargado {
  id: string;
  evaluacion_id: string;
  /** Ids de las lecciones en orden, con su tipo (20 en los cursos de la semilla). */
  lecciones: { id: string; tipo: TipoLeccionSemilla }[];
  preguntas: PreguntaCargada[];
}

/**
 * Carga categorías, cursos del catálogo general con contenido, banco y evaluación, el curso base de
 * FeSeguros y las matrículas de Empresa Andina. Debe correr dentro de una transacción.
 */
export async function cargarSemillaEtapa1(tx: Tx): Promise<ResumenSemillaEtapa1> {
  const categorias = new Map<string, string>();
  for (const c of CATEGORIAS) {
    const fila = await tx.categoria.upsert({
      where: { nombre: c.nombre },
      create: c,
      update: { orden: c.orden },
    });
    categorias.set(c.nombre, fila.id);
  }

  const recursos = {
    video: await recursoGeneral(tx, 'video', RECURSOS_MUESTRA.video),
    pdf: await recursoGeneral(tx, 'pdf', RECURSOS_MUESTRA.pdf),
  };
  const subtitulo = await tx.subtitulo.findFirst({
    where: { recurso_id: recursos.video, idioma: 'es' },
    select: { id: true },
  });
  const datosSubtitulo = {
    recurso_id: recursos.video,
    idioma: 'es',
    ...SUBTITULO_MUESTRA,
  } as const;
  if (subtitulo === null) await tx.subtitulo.create({ data: datosSubtitulo });
  else await tx.subtitulo.update({ where: { id: subtitulo.id }, data: datosSubtitulo });

  const cursos = new Map<string, CursoCargado>();
  for (const curso of CURSOS) {
    const categoriaId = categorias.get(curso.categoria);
    if (categoriaId === undefined) throw new Error(`Categoría «${curso.categoria}» no definida.`);
    if (curso.modulos.length * LECCIONES_POR_MODULO !== LECCIONES_POR_CURSO) {
      throw new Error(`El curso ${curso.codigo} debe tener ${LECCIONES_POR_CURSO} lecciones.`);
    }
    const contenido = curso.modulos.map((tema) => ({
      titulo: muestra(tema),
      lecciones: leccionesDelModulo(tema),
    }));
    cursos.set(curso.codigo, await cargarCurso(tx, { ...curso, contenido }, categoriaId, recursos));
  }

  await cargarVideos(tx);

  // Decisión #16: el curso base de FeSeguros es SST.
  const base = cursos.get(CODIGO_CURSO_BASE);
  if (base === undefined) throw new Error('Falta el curso base en la semilla.');
  await tx.aseguradora.update({
    where: { ruc: ASEGURADORA.ruc },
    data: { curso_base_id: base.id },
  });

  const { matriculas, intentos } = await cargarMatriculas(tx, cursos);

  return {
    categorias: categorias.size,
    cursos: cursos.size,
    lecciones: [...cursos.values()].reduce((n, c) => n + c.lecciones.length, 0),
    preguntas: [...cursos.values()].reduce((n, c) => n + c.preguntas.length, 0),
    matriculas,
    intentos,
  };
}

async function recursoGeneral(
  tx: Tx,
  tipo: 'video' | 'pdf',
  r: (typeof RECURSOS_MUESTRA)[keyof typeof RECURSOS_MUESTRA],
): Promise<string> {
  const datos = {
    empresa_id: null,
    tipo,
    nombre: r.nombre,
    mime: r.mime,
    bytes: r.bytes,
    duracion_seg: r.duracion_seg,
  };
  const fila = await tx.recurso.upsert({
    where: { s3_key: r.s3_key },
    create: { ...datos, s3_key: r.s3_key },
    update: datos,
    select: { id: true },
  });
  return fila.id;
}

/** Reparte los minutos del curso entre sus lecciones; la suma es exactamente duracion_min. */
export function duraciones(total: number, cantidad: number): number[] {
  const base = Math.floor(total / cantidad);
  const resto = total - base * cantidad;
  return Array.from({ length: cantidad }, (_, i) => base + (i < resto ? 1 : 0));
}

/**
 * Crea o actualiza un curso del catálogo general con sus módulos, lecciones, banco y evaluación.
 * `id` fija el id del curso al crearlo; sin él lo genera la base (semilla de la etapa 1).
 */
export async function cargarCurso(
  tx: Tx,
  curso: CursoConContenido,
  categoriaId: string,
  recursos: { video: string; pdf: string },
  id?: string,
): Promise<CursoCargado> {
  const datosCurso = {
    categoria_id: categoriaId,
    titulo: curso.titulo,
    descripcion: curso.descripcion,
    // Ficha del curso (T-80 #435, RN-CUR-11). Sin instructor ni video: los entrega NOVIT.
    aprendizajes: [...(curso.aprendizajes ?? [])] as string[],
    habilidades: [...(curso.habilidades ?? [])] as string[],
    portada_url: curso.portada,
    duracion_min: curso.duracion_min,
    nivel: curso.nivel,
    obligatorio: curso.obligatorio,
    alto_riesgo: curso.alto_riesgo,
    estado: 'publicado',
    version: 1,
    publicado_en: PUBLICADO_EN,
    eliminado_en: null,
  } as const;
  const existente = await tx.curso.findFirst({
    where: { empresa_id: null, codigo: curso.codigo },
    select: { id: true },
  });
  const { id: cursoId } =
    existente === null
      ? await tx.curso.create({
          data: { ...datosCurso, id, empresa_id: null, codigo: curso.codigo },
          select: { id: true },
        })
      : await tx.curso.update({
          where: { id: existente.id },
          data: datosCurso,
          select: { id: true },
        });

  const minutos = duraciones(
    curso.duracion_min,
    curso.contenido.reduce((n, m) => n + m.lecciones.length, 0),
  );
  const lecciones: CursoCargado['lecciones'] = [];
  for (const [i, { titulo, lecciones: delModulo }] of curso.contenido.entries()) {
    const modulo = await tx.modulo.upsert({
      where: { curso_id_orden: { curso_id: cursoId, orden: i + 1 } },
      create: { curso_id: cursoId, orden: i + 1, titulo },
      update: { titulo },
      select: { id: true },
    });
    for (const [j, leccion] of delModulo.entries()) {
      const recursoId =
        leccion.tipo === 'video' ? recursos.video : leccion.tipo === 'pdf' ? recursos.pdf : null;
      const datos = {
        titulo: leccion.titulo,
        tipo: leccion.tipo,
        duracion_min: minutos[lecciones.length] ?? 0,
        recurso_id: recursoId,
        contenido_texto: leccion.contenido_texto,
        url: leccion.url,
        permite_offline: leccion.permite_offline,
      };
      const hash_contenido = huellaLeccion({
        ...datos,
        recurso:
          leccion.tipo === 'video'
            ? RECURSOS_MUESTRA.video.s3_key
            : leccion.tipo === 'pdf'
              ? RECURSOS_MUESTRA.pdf.s3_key
              : null,
        recurso_id: undefined,
      });
      const fila = await tx.leccion.findFirst({
        where: { modulo_id: modulo.id, orden: j + 1 },
        select: { id: true },
      });
      const { id } =
        fila === null
          ? await tx.leccion.create({
              data: { ...datos, hash_contenido, modulo_id: modulo.id, orden: j + 1 },
              select: { id: true },
            })
          : await tx.leccion.update({
              where: { id: fila.id },
              data: { ...datos, hash_contenido },
              select: { id: true },
            });
      lecciones.push({ id, tipo: leccion.tipo });
      // La lectura en PDF también aparece en «Materiales» del reproductor (RN-CUR-09).
      if (leccion.tipo === 'pdf') {
        await tx.leccionMaterial.upsert({
          where: { leccion_id_orden: { leccion_id: id, orden: 1 } },
          create: {
            leccion_id: id,
            orden: 1,
            recurso_id: recursos.pdf,
            nombre: RECURSOS_MUESTRA.pdf.nombre,
          },
          update: { recurso_id: recursos.pdf, nombre: RECURSOS_MUESTRA.pdf.nombre },
        });
      }
    }
  }

  // RN-BAN-01: un banco por curso; el del catálogo general es de NOVIT (empresa_id nulo).
  const banco = await tx.bancoPreguntas.upsert({
    where: { curso_id: cursoId },
    create: { curso_id: cursoId, empresa_id: null, nombre: muestra(curso.titulo) },
    update: { empresa_id: null, nombre: muestra(curso.titulo) },
    select: { id: true },
  });
  // Preguntas y alternativas en lote (T-104, #498): con 60 por banco, una consulta por fila hacía
  // lenta la carga. RN-BAN-05: una pregunta ya cargada se reconoce por su enunciado normalizado.
  const enunciados = curso.preguntas.map((p) => p.enunciado);
  const claves = await tx.$queryRaw<{ clave: string }[]>`
    SELECT normalizar_enunciado(e) AS clave
    FROM unnest(${enunciados}::text[]) WITH ORDINALITY AS t(e, n) ORDER BY n`;
  const existentes = new Map(
    (
      await tx.$queryRaw<{ id: string; clave: string }[]>`
        SELECT id::text, normalizar_enunciado(enunciado) AS clave FROM pregunta
        WHERE banco_id = ${banco.id}::uuid AND eliminado_en IS NULL ORDER BY creado_en DESC, id DESC`
    ).map((f) => [f.clave, f.id]),
  );
  const filas = curso.preguntas.map((p, i) => {
    const existente = existentes.get(claves[i]?.clave ?? '');
    const datos = {
      tipo: p.tipo,
      dificultad: p.dificultad,
      enunciado: p.enunciado,
      retroalimentacion: p.retroalimentacion,
      origen: 'manual',
      importacion_id: null,
    } as const;
    return { p, id: existente ?? randomUUID(), nueva: existente === undefined, datos };
  });
  await tx.pregunta.createMany({
    data: filas.filter((f) => f.nueva).map((f) => ({ ...f.datos, id: f.id, banco_id: banco.id })),
  });
  for (const f of filas.filter((x) => !x.nueva)) {
    await tx.pregunta.update({ where: { id: f.id }, data: f.datos, select: { id: true } });
  }
  const alternativasPlanas = filas.flatMap((f) =>
    f.p.alternativas.map((texto, k) => ({
      pregunta_id: f.id,
      letra: 'ABCD'[k] ?? 'D',
      texto,
      es_correcta: f.p.correctas.includes(k),
    })),
  );
  const guardadas = await tx.$queryRaw<{ id: string; pregunta_id: string; letra: string }[]>`
    INSERT INTO alternativa (pregunta_id, letra, texto, es_correcta)
    SELECT * FROM unnest(
      ${alternativasPlanas.map((a) => a.pregunta_id)}::uuid[],
      ${alternativasPlanas.map((a) => a.letra)}::text[],
      ${alternativasPlanas.map((a) => a.texto)}::text[],
      ${alternativasPlanas.map((a) => a.es_correcta)}::boolean[])
    ON CONFLICT (pregunta_id, letra) DO UPDATE
      SET texto = EXCLUDED.texto, es_correcta = EXCLUDED.es_correcta, actualizado_en = now()
    RETURNING id::text, pregunta_id::text, letra::text`;
  const idAlternativa = new Map(guardadas.map((g) => [`${g.pregunta_id}|${g.letra}`, g.id]));
  const preguntas: PreguntaCargada[] = filas.map(({ p, id }) => {
    const copia = p.alternativas.map((texto, k) => {
      const letra = 'ABCD'[k] ?? 'D';
      const alternativa = idAlternativa.get(`${id}|${letra}`);
      if (alternativa === undefined) throw new Error(`Alternativa ${letra} de ${id} sin guardar.`);
      return { id: alternativa, letra, texto, es_correcta: p.correctas.includes(k) };
    });
    return {
      id,
      tipo: p.tipo,
      enunciado: p.enunciado,
      retroalimentacion: p.retroalimentacion,
      alternativas: copia.map((c) => c.id),
      correctas: copia.filter((c) => c.es_correcta).map((c) => c.id),
      copia,
    };
  });

  const evaluacion = await tx.evaluacion.upsert({
    where: { curso_id: cursoId },
    create: { ...EVALUACION_SEMILLA, curso_id: cursoId, banco_id: banco.id },
    update: { ...EVALUACION_SEMILLA, banco_id: banco.id },
    select: { id: true },
  });

  return { id: cursoId, evaluacion_id: evaluacion.id, lecciones, preguntas };
}

/** Generador pseudoaleatorio con semilla: la semilla carga siempre las mismas respuestas. */
function aleatorio(semilla: string): () => number {
  let estado = createHash('sha256').update(semilla).digest().readUInt32LE(0);
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function barajar<T>(lista: readonly T[], azar: () => number): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
  }
  return copia;
}

/** Estado de la matrícula para una fila del Excel (máquina de estados de la matrícula, decisión #29). */
export function estadoMatricula(fila: FilaCalificacion): MatriculaEstado {
  const [, , , , intentos, estado] = fila;
  switch (estado) {
    case 'no_iniciado':
    case 'en_curso':
    case 'aprobado':
    case 'vencido':
      return estado;
    // «Por vencer» es un estado del certificado (etapa 2): la matrícula está aprobada.
    case 'por_vencer':
      return 'aprobado';
    // Desaprobado solo con los 3 intentos agotados; antes, completado con nota bajo la mínima.
    case 'desaprobado':
      return (intentos ?? 0) >= EVALUACION_SEMILLA.intentos_max ? 'desaprobado' : 'completado';
  }
}

/**
 * Notas de los intentos de una fila: el último es la nota final del Excel (la mejor, RN-EVA-08) y los
 * anteriores quedaron por debajo de la mínima y de la final.
 */
export function notasDeIntentos(nota: number, intentos: number): number[] {
  return Array.from({ length: intentos }, (_, k) =>
    k === intentos - 1
      ? nota
      : Math.max(0, Math.min(EVALUACION_SEMILLA.nota_minima - 1, nota - (intentos - k))),
  );
}

/** Datos de los intentos enviados de una matrícula; `evaluado` es el momento del último. */
export interface DatosIntentos {
  /** Fija el sorteo: la misma clave da los mismos intentos. */
  clave: string;
  preguntas: readonly PreguntaCargada[];
  evaluacion_id: string;
  matricula_id: string;
  notas: readonly number[];
  nota_minima: number;
  evaluado: Date;
}

/** Intentos enviados con sus respuestas, tal como los guarda la API (RN-EVA-02, RN-BAN-06). */
export function armarIntentos(d: DatosIntentos): {
  intentos: Prisma.IntentoCreateManyInput[];
  respuestas: Prisma.RespuestaIntentoCreateManyInput[];
} {
  const intentos: Prisma.IntentoCreateManyInput[] = [];
  const respuestas: Prisma.RespuestaIntentoCreateManyInput[] = [];
  const n = d.notas.length;
  const sorteo = EVALUACION_SEMILLA.cantidad_sorteo;
  const orden = barajar(d.preguntas, aleatorio(d.clave));
  for (const [k, notaIntento] of d.notas.entries()) {
    const azar = aleatorio(`${d.clave}|${k + 1}`);
    const enviado_en = new Date(d.evaluado.getTime() - (n - 1 - k) * 3 * DIA);
    const iniciado = new Date(enviado_en.getTime() - HORA / 3);
    const delIntento = orden.slice(k * sorteo, (k + 1) * sorteo);
    if (delIntento.length !== sorteo) {
      throw new Error(
        `El banco de ${d.clave} no alcanza para ${String(k + 1)} intentos sin repetir.`,
      );
    }
    const sorteadas = barajar(delIntento, azar).map((p) => ({
      pregunta: p,
      alternativas: p.tipo === 'verdadero_falso' ? p.alternativas : barajar(p.alternativas, azar),
    }));
    const intentoId = randomUUID();
    intentos.push({
      id: intentoId,
      evaluacion_id: d.evaluacion_id,
      matricula_id: d.matricula_id,
      nro: k + 1,
      // Copia de lo sorteado (RN-BAN-06): el formato que escribe la API al iniciar (HU-T06, #66).
      preguntas_sorteadas: sorteadas.map((s) => ({
        pregunta_id: s.pregunta.id,
        tipo: s.pregunta.tipo,
        enunciado: s.pregunta.enunciado,
        retroalimentacion: s.pregunta.retroalimentacion,
        alternativas: s.alternativas.map((id) => {
          const a = s.pregunta.copia.find((c) => c.id === id);
          if (a === undefined) throw new Error(`Alternativa ${id} sin copia.`);
          return a;
        }),
      })),
      estado: 'enviado',
      iniciado_en: iniciado,
      enviado_en,
      nota: notaIntento,
      aprobado: notaIntento >= d.nota_minima,
      creado_en: iniciado,
      actualizado_en: enviado_en,
    });
    for (const [posicion, s] of sorteadas.entries()) {
      const correcta = posicion < notaIntento;
      const incorrectas = s.pregunta.alternativas.filter((a) => !s.pregunta.correctas.includes(a));
      const marcadas = correcta
        ? s.pregunta.correctas
        : s.pregunta.tipo === 'multiple'
          ? s.pregunta.correctas.slice(0, 1)
          : incorrectas.slice(0, 1);
      respuestas.push({
        intento_id: intentoId,
        pregunta_id: s.pregunta.id,
        alternativas_marcadas: marcadas,
        correcta,
        creado_en: enviado_en,
        actualizado_en: enviado_en,
      });
    }
  }
  return { intentos, respuestas };
}

async function cargarMatriculas(
  tx: Tx,
  cursos: Map<string, CursoCargado>,
): Promise<{ matriculas: number; intentos: number }> {
  const empresa = await tx.empresa.findUniqueOrThrow({
    where: { ruc: EMPRESA.ruc },
    select: { id: true, nota_minima: true },
  });
  const dnis = [...new Set(CALIFICACIONES.map((f) => f[0]))];
  const usuarios = await tx.usuario.findMany({
    where: { empresa_id: empresa.id, tipo_documento: 'dni', nro_documento: { in: dnis } },
    select: { id: true, nro_documento: true },
  });
  const usuarioPorDni = new Map(usuarios.map((u) => [u.nro_documento, u.id]));
  const idsCursos = [...cursos.values()].map((c) => c.id);
  const existentes = await tx.matricula.findMany({
    where: {
      empresa_id: empresa.id,
      usuario_id: { in: usuarios.map((u) => u.id) },
      curso_id: { in: idsCursos },
    },
    select: { id: true, usuario_id: true, curso_id: true },
    orderBy: { creado_en: 'asc' },
  });
  const matriculaPorClave = new Map<string, string>();
  for (const m of existentes) {
    const clave = `${m.usuario_id}|${m.curso_id}`;
    if (!matriculaPorClave.has(clave)) matriculaPorClave.set(clave, m.id);
  }

  const progresos: Prisma.ProgresoLeccionCreateManyInput[] = [];
  const intentos: Prisma.IntentoCreateManyInput[] = [];
  const respuestas: Prisma.RespuestaIntentoCreateManyInput[] = [];
  const ids: string[] = [];

  for (const [indice, fila] of CALIFICACIONES.entries()) {
    const [dni, codigo, avance, nota, nroIntentos, , fecha] = fila;
    const usuarioId = usuarioPorDni.get(dni);
    if (usuarioId === undefined) {
      throw new Error(`El trabajador ${dni} del Excel no está en la semilla de la etapa 0.`);
    }
    const curso = cursos.get(codigo);
    if (curso === undefined) throw new Error(`El curso ${codigo} no está en la semilla.`);

    // Fechas: la evaluación del Excel es la del último intento; los anteriores, cada 3 días antes.
    const n = nroIntentos ?? 0;
    const evaluado = fecha === null ? null : new Date(`${fecha}T15:00:00Z`);
    const primerIntento =
      evaluado === null ? null : new Date(evaluado.getTime() - (n - 1) * 3 * DIA);
    const completado_en =
      avance === 100 && primerIntento !== null ? new Date(primerIntento.getTime() - DIA) : null;
    const iniciado_en =
      avance === 0
        ? null
        : completado_en !== null
          ? new Date(completado_en.getTime() - 10 * DIA)
          : new Date(CORTE.getTime() - (8 + (indice % 10)) * DIA);
    const creado_en =
      iniciado_en === null
        ? new Date('2026-11-02T14:00:00Z')
        : new Date(iniciado_en.getTime() - 5 * DIA);

    const datos = {
      origen: 'admin',
      estado: estadoMatricula(fila),
      avance_pct: avance,
      fecha_limite: null,
      // RN-EVA-04 (decisión #21): en cursos del catálogo general, la nota mínima de la empresa.
      nota_minima: empresa.nota_minima,
      version_curso: 1,
      iniciado_en,
      completado_en,
      nota_final: nota,
      intentos_usados: n,
      creado_en,
    } as const;
    const clave = `${usuarioId}|${curso.id}`;
    const existente = matriculaPorClave.get(clave);
    const { id: matriculaId } =
      existente === undefined
        ? await tx.matricula.create({
            data: { ...datos, empresa_id: empresa.id, usuario_id: usuarioId, curso_id: curso.id },
            select: { id: true },
          })
        : await tx.matricula.update({
            where: { id: existente },
            data: datos,
            select: { id: true },
          });
    matriculaPorClave.set(clave, matriculaId);
    ids.push(matriculaId);

    // Progreso: las primeras lecciones completadas según el avance (RN-PRO-03: 5 % por lección) y,
    // si está en curso, la siguiente empezada.
    const completadas = Math.round((avance * LECCIONES_POR_CURSO) / 100);
    const inicio = iniciado_en ?? creado_en;
    const fin = completado_en ?? new Date(CORTE.getTime() - DIA);
    for (const [i, leccion] of curso.lecciones.entries()) {
      if (i < completadas) {
        const momento = new Date(
          inicio.getTime() +
            ((fin.getTime() - inicio.getTime()) * (i + 1)) / Math.max(completadas, 1),
        );
        progresos.push({
          matricula_id: matriculaId,
          leccion_id: leccion.id,
          estado: 'completada',
          posicion_seg: leccion.tipo === 'video' ? RECURSOS_MUESTRA.video.duracion_seg : 0,
          pct_visto: 100,
          completada_en: momento,
          creado_en: momento,
          actualizado_en: momento,
        });
      } else if (i === completadas && avance > 0) {
        progresos.push({
          matricula_id: matriculaId,
          leccion_id: leccion.id,
          estado: 'en_curso',
          posicion_seg: leccion.tipo === 'video' ? 24 : 0,
          pct_visto: 40,
          completada_en: null,
          creado_en: fin,
          actualizado_en: fin,
        });
      }
    }

    // Intentos enviados con sus respuestas: cada intento congela 20 de las 60 preguntas del banco,
    // barajadas y sin repetir las de los intentos anteriores de la matrícula (RN-EVA-02, P-188 #496),
    // y la nota es el número de correctas (20 preguntas, RN-EVA-03).
    if (nota !== null && evaluado !== null) {
      const hechos = armarIntentos({
        clave: `${dni}|${codigo}`,
        preguntas: curso.preguntas,
        evaluacion_id: curso.evaluacion_id,
        matricula_id: matriculaId,
        notas: notasDeIntentos(nota, n),
        nota_minima: Number(empresa.nota_minima),
        evaluado,
      });
      intentos.push(...hechos.intentos);
      respuestas.push(...hechos.respuestas);
    }
  }

  // Se rehace lo que cuelga de las matrículas de la semilla: así la segunda carga deja lo mismo.
  await tx.respuestaIntento.deleteMany({ where: { intento: { matricula_id: { in: ids } } } });
  await tx.intento.deleteMany({ where: { matricula_id: { in: ids } } });
  await tx.progresoLeccion.deleteMany({ where: { matricula_id: { in: ids } } });
  await tx.progresoLeccion.createMany({ data: progresos });
  await tx.intento.createMany({ data: intentos });
  await tx.respuestaIntento.createMany({ data: respuestas });

  return { matriculas: ids.length, intentos: intentos.length };
}
