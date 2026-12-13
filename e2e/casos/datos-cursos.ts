/**
 * Cursos, matrículas e intentos para los casos de HU-T03 (#63), creados como dueño de las tablas
 * (sin RLS), igual que la semilla. Códigos y categorías únicos por escenario: los escenarios corren
 * en paralelo y se repiten sin limpiar. Los cursos propios van en la empresa del escenario.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { bd } from './datos.js';

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Código de 6 caracteres A-Z0-9 que no repite los de la semilla (RN-CUR-08). */
export const codigoUnico = (): string =>
  `E${Array.from({ length: 5 }, () => LETRAS[randomInt(0, LETRAS.length)]).join('')}`;

/** Categoría con nombre único (categoria.nombre es único). */
export async function crearCategoria(nombre: string): Promise<{ id: string; nombre: string }> {
  const unico = `${nombre} ${randomUUID().slice(0, 6)}`;
  const c = await bd().categoria.create({ data: { nombre: unico, orden: 60 } });
  return { id: c.id, nombre: unico };
}

export interface CursoE2e {
  id: string;
  codigo: string;
  titulo: string;
  evaluacion: string | null;
  /** Lecciones en el orden del temario. */
  lecciones: string[];
}

export async function crearCurso(d: {
  titulo: string;
  categoria: string;
  /** Empresa del curso propio; null = catálogo general. */
  empresa: string | null;
  estado?: 'borrador' | 'publicado' | 'archivado';
  obligatorio?: boolean;
  /** Lecciones de texto en un módulo. */
  lecciones?: number;
  /** Módulos con la cantidad de lecciones de cada uno (en lugar de `lecciones`). */
  modulos?: number[];
  conEvaluacion?: boolean;
}): Promise<CursoE2e> {
  const estado = d.estado ?? 'publicado';
  const codigo = codigoUnico();
  const curso = await bd().curso.create({
    data: {
      empresa_id: d.empresa,
      categoria_id: d.categoria,
      codigo,
      titulo: d.titulo,
      descripcion: `Curso de prueba: ${d.titulo}.`,
      portada_url: '/muestra/cursos/sst.jpg',
      duracion_min: 90,
      nivel: 'basico',
      obligatorio: d.obligatorio ?? false,
      alto_riesgo: false,
      estado,
      publicado_en: estado === 'borrador' ? null : new Date(),
    },
  });
  let evaluacion: string | null = null;
  if (d.conEvaluacion === true) {
    const banco = await bd().bancoPreguntas.create({
      data: { empresa_id: d.empresa, curso_id: curso.id, nombre: d.titulo },
    });
    evaluacion = (
      await bd().evaluacion.create({
        data: {
          curso_id: curso.id,
          banco_id: banco.id,
          cantidad_sorteo: 10,
          nota_minima: 14,
          intentos_max: 3,
          espera_horas: 24,
          mostrar_respuestas: true,
        },
      })
    ).id;
  }
  const lecciones: string[] = [];
  const modulos = d.modulos ?? ((d.lecciones ?? 0) > 0 ? [d.lecciones ?? 0] : []);
  let numero = 0;
  for (const [i, cantidad] of modulos.entries()) {
    const modulo = await bd().modulo.create({
      data: { curso_id: curso.id, titulo: `Módulo ${i + 1}`, orden: i + 1 },
    });
    for (let j = 1; j <= cantidad; j += 1) {
      numero += 1;
      const leccion = await bd().leccion.create({
        data: {
          modulo_id: modulo.id,
          titulo: `Lección ${numero}`,
          tipo: 'texto',
          duracion_min: 10,
          orden: j,
          contenido_texto: 'Contenido de prueba.',
          permite_offline: false,
          hash_contenido: randomUUID().replaceAll('-', '').padEnd(64, '0'),
        },
      });
      lecciones.push(leccion.id);
    }
  }
  return { id: curso.id, codigo, titulo: d.titulo, evaluacion, lecciones };
}

export type EstadoMatricula =
  'no_iniciado' | 'en_curso' | 'completado' | 'aprobado' | 'desaprobado' | 'vencido' | 'cerrado';

export async function crearMatricula(d: {
  empresa: string;
  usuario: string;
  curso: string;
  estado: EstadoMatricula;
  origen?: 'admin' | 'autoinscripcion';
  avance?: number;
  nota_final?: number | null;
}): Promise<string> {
  return (
    await bd().matricula.create({
      data: {
        empresa_id: d.empresa,
        usuario_id: d.usuario,
        curso_id: d.curso,
        origen: d.origen ?? 'admin',
        estado: d.estado,
        avance_pct: d.avance ?? 0,
        nota_minima: 14,
        version_curso: 1,
        nota_final: d.nota_final ?? null,
      },
    })
  ).id;
}

/** Intento enviado y calificado (RN-EVA-03). */
export async function crearIntento(d: {
  evaluacion: string;
  matricula: string;
  nota: number;
  enviado_en: Date;
}): Promise<void> {
  await bd().intento.create({
    data: {
      evaluacion_id: d.evaluacion,
      matricula_id: d.matricula,
      nro: 1,
      preguntas_sorteadas: [],
      estado: 'enviado',
      iniciado_en: new Date(d.enviado_en.getTime() - 20 * 60_000),
      enviado_en: d.enviado_en,
      nota: d.nota,
      aprobado: d.nota >= 14,
    },
  });
}

/** Matrículas de un usuario en un curso, de la más antigua a la más reciente. */
export async function matriculasDe(
  usuario: string,
  curso: string,
): Promise<{ id: string; estado: string; origen: string }[]> {
  return bd().matricula.findMany({
    where: { usuario_id: usuario, curso_id: curso },
    orderBy: { creado_en: 'asc' },
    select: { id: true, estado: true, origen: true },
  });
}

/** Lecciones completadas de una matrícula (RN-PRO-02); la de HU-T05 (#65) las guarda al ver. */
export async function completarLecciones(matricula: string, lecciones: string[]): Promise<void> {
  for (const leccion of lecciones) {
    await bd().progresoLeccion.create({
      data: {
        matricula_id: matricula,
        leccion_id: leccion,
        estado: 'completada',
        pct_visto: 100,
        completada_en: new Date(),
      },
    });
  }
}

/** Reseña guardada directamente en la base (RN-PRO-09). */
export async function crearResena(d: {
  usuario: string;
  curso: string;
  estrellas: number;
  comentario?: string | null;
  estado?: 'publicada' | 'oculta';
}): Promise<void> {
  await bd().resenaCurso.create({
    data: {
      usuario_id: d.usuario,
      curso_id: d.curso,
      estrellas: d.estrellas,
      comentario: d.comentario ?? null,
      estado: d.estado ?? 'publicada',
    },
  });
}
