// Rehace en 2 partes un curso del catálogo que nadie ha empezado (T-130 #551). Reemplaza sus lecciones
// de relleno por video, lectura y caso práctico. Si alguien ya avanzó o tomó notas, o si el curso se
// editó en la consola, no toca nada. El banco, la evaluación y las matrículas se conservan.
import type { Prisma } from '../generado/client.js';
import { CURSOS_CATALOGO } from './datos-catalogo.js';
import { CURSOS_NUEVOS } from './datos-nuevos.js';
import { CURSOS_SALUD } from './datos-salud.js';
import { VIDEOS } from './datos-videos.js';
import { huellaLeccion } from './huella-leccion.js';
import type { CursoRehecho } from './partes.js';
import type { ResultadoPartes } from './semilla-partes.js';
import { guardarRecurso } from './semilla-videos.js';

type Tx = Prisma.TransactionClient;

const NADA = {
  lecciones: 0,
  retiradas: 0,
  avances_borrados: 0,
  notas_movidas: 0,
  matriculas_recalculadas: 0,
  respaldo: null,
};

/** Títulos de las partes y lecciones que deja la carga del catálogo, con el video que agrega T-121. */
function estructuraOriginal(codigo: string): string | null {
  const curso = [...CURSOS_CATALOGO, ...CURSOS_NUEVOS, ...CURSOS_SALUD].find(
    (c) => c.codigo === codigo,
  );
  if (curso === undefined) return null;
  const agregado = VIDEOS.filter((v) => v.curso === codigo && v.crearLeccion).map((v) => v.leccion);
  return JSON.stringify(
    curso.contenido.map((m, i) => [
      m.titulo,
      [...m.lecciones.map((l) => l.titulo), ...(i === 0 ? agregado : [])],
    ]),
  );
}

export async function rehacerCurso(
  tx: Tx,
  { codigo, titulo, partes }: CursoRehecho,
): Promise<ResultadoPartes> {
  const curso = await tx.curso.findFirst({
    where: { codigo, empresa_id: null, eliminado_en: null },
    include: {
      modulos: {
        orderBy: { orden: 'asc' },
        include: {
          lecciones: {
            orderBy: { orden: 'asc' },
            include: {
              recurso: { select: { s3_key: true } },
              materiales: true,
              progresos: true,
              _count: { select: { ejecuciones: true, notas_personales: true } },
            },
          },
        },
      },
      matriculas: { select: { id: true, estado: true, avance_pct: true, version_curso: true } },
    },
  });
  if (curso === null) return { accion: 'distinto', ...NADA };
  if (curso.modulos.map((m) => m.titulo).join() === partes.map((p) => p.titulo).join()) {
    return { accion: 'al_dia', ...NADA };
  }
  const actuales = curso.modulos.flatMap((m) => m.lecciones);
  const estructura = curso.modulos.map((m) => [m.titulo, m.lecciones.map((l) => l.titulo)]);
  // Abrir una lección sin avanzar deja la matrícula en curso con 0 %: no hay nada que perder y la
  // matrícula sigue en curso. Cualquier avance, nota o ejecución sí detiene el cambio.
  const empezado =
    curso.matriculas.some(
      (m) => !['no_iniciado', 'en_curso'].includes(m.estado) || Number(m.avance_pct) > 0,
    ) ||
    actuales.some(
      (l) =>
        l._count.ejecuciones + l._count.notas_personales > 0 ||
        l.progresos.some(
          (p) => Number(p.pct_visto) > 0 || p.posicion_seg > 0 || p.completada_en !== null,
        ),
    );
  if (JSON.stringify(estructura) !== estructuraOriginal(codigo) || empezado) {
    return { accion: 'distinto', ...NADA };
  }

  const ids = actuales.map((l) => l.id);
  await tx.leccionMaterial.deleteMany({ where: { leccion_id: { in: ids } } });
  await tx.progresoLeccion.deleteMany({ where: { leccion_id: { in: ids } } });
  await tx.leccion.deleteMany({ where: { id: { in: ids } } });
  await tx.modulo.deleteMany({ where: { curso_id: curso.id } });

  for (const [i, parte] of partes.entries()) {
    const { id: modulo_id } = await tx.modulo.create({
      data: { curso_id: curso.id, titulo: parte.titulo, orden: i + 1 },
      select: { id: true },
    });
    for (const [j, l] of parte.lecciones.entries()) {
      const datos = {
        titulo: l.titulo,
        tipo: l.video ? 'video' : 'texto',
        duracion_min: l.duracion_min,
        contenido_texto: l.contenido_texto ?? null,
        url: null,
        permite_offline: true,
      } as const;
      await tx.leccion.create({
        data: {
          ...datos,
          modulo_id,
          orden: j + 1,
          recurso_id: l.video ? await guardarRecurso(tx, l.video) : null,
          hash_contenido: huellaLeccion({ ...datos, recurso: l.video?.s3_key ?? null }),
        },
      });
    }
  }

  // RN-CUR-05: versión nueva; las matrículas no iniciadas pasan a ella.
  const todas = partes.flatMap((p) => p.lecciones);
  const { version } = await tx.curso.update({
    where: { id: curso.id },
    data: {
      ...(titulo === undefined ? {} : { titulo }),
      version: { increment: 1 },
      duracion_min: todas.reduce((n, l) => n + l.duracion_min, 0),
    },
    select: { version: true },
  });
  const { count } = await tx.matricula.updateMany({
    where: { curso_id: curso.id },
    data: { version_curso: version },
  });
  return {
    ...NADA,
    accion: 'reorganizado',
    lecciones: todas.length,
    retiradas: actuales.length,
    matriculas_recalculadas: count,
    respaldo: curso,
  };
}
