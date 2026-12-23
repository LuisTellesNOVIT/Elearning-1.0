// Pasa un curso general de 4 módulos y 20 lecciones a 2 partes y 6 lecciones (T-125, T-127).
//
// Excepción a RN-CUR-05 autorizada por NOVIT el 23/12/2026 solo para RCP, SST, EPP, ALT, LOTO e INC
// y para datos de prueba: elimina 14 lecciones con avance de matrículas terminadas. Las matrículas terminadas y sus
// certificados no cambian; las no iniciadas y en curso conservan el avance de lo que no cambió y se
// recalculan. Las notas personales no se borran: pasan a un video del curso con contenido nuevo.
import type { Prisma } from '../generado/client.js';
import { huellaLeccion } from './huella-leccion.js';
import type { CursoEnPartes, LeccionParte } from './partes.js';
import { guardarRecurso } from './semilla-videos.js';

type Tx = Prisma.TransactionClient;

export interface ResultadoPartes {
  accion: 'reorganizado' | 'al_dia' | 'distinto';
  lecciones: number;
  retiradas: number;
  avances_borrados: number;
  notas_movidas: number;
  matriculas_recalculadas: number;
  /** Todo lo que había antes, para guardarlo en un archivo. */
  respaldo: unknown;
}

const NADA = {
  lecciones: 0,
  retiradas: 0,
  avances_borrados: 0,
  notas_movidas: 0,
  matriculas_recalculadas: 0,
  respaldo: null,
};
const ABIERTAS = ['no_iniciado', 'en_curso'] as const;

export async function reorganizarCurso(
  tx: Tx,
  { codigo, partes }: CursoEnPartes,
): Promise<ResultadoPartes> {
  const todas = partes.flatMap((p) => p.lecciones);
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
              notas_personales: true,
              _count: { select: { ejecuciones: true } },
            },
          },
        },
      },
      matriculas: { select: { id: true, estado: true, avance_pct: true, version_curso: true } },
    },
  });
  if (curso === null) return { accion: 'distinto', ...NADA };
  const titulosPartes = curso.modulos.map((m) => m.titulo);
  if (titulosPartes.join() === partes.map((p) => p.titulo).join()) {
    return { accion: 'al_dia', ...NADA };
  }

  // Solo la estructura original: si alguien la editó en la consola, no se toca.
  const actuales = curso.modulos.flatMap((m) => m.lecciones);
  const porTitulo = new Map(actuales.map((l) => [l.titulo, l]));
  const modulos = partes.map((p) => curso.modulos.find((m) => m.titulo === p.desde));
  if (
    curso.modulos.length !== 4 ||
    actuales.length !== 20 ||
    modulos.includes(undefined) ||
    todas.some((l) => !porTitulo.has(l.desde)) ||
    actuales.some((l) => l._count.ejecuciones > 0)
  ) {
    return { accion: 'distinto', ...NADA };
  }
  const buscar = (l: LeccionParte) => {
    const fila = porTitulo.get(l.desde);
    if (fila === undefined) throw new Error(`Falta la lección ${l.desde}.`);
    return fila;
  };

  const seQuedan = todas.map((l) => buscar(l).id);
  const seVan = actuales.map((l) => l.id).filter((id) => !seQuedan.includes(id));
  const nueva = todas.find((l) => l.video !== undefined);
  if (nueva === undefined) throw new Error('Falta la lección del video nuevo.');
  const { count: notas_movidas } = await tx.notaPersonal.updateMany({
    where: { leccion_id: { in: seVan } },
    data: { leccion_id: buscar(nueva).id, segundo: null },
  });
  const { count: deRetiradas } = await tx.progresoLeccion.deleteMany({
    where: { leccion_id: { in: seVan } },
  });
  await tx.leccionMaterial.deleteMany({ where: { leccion_id: { in: seVan } } });
  await tx.leccion.deleteMany({ where: { id: { in: seVan } } });
  const idsModulos = modulos.map((m) => m?.id ?? '');
  await tx.modulo.deleteMany({ where: { curso_id: curso.id, id: { notIn: idsModulos } } });

  for (const [i, parte] of partes.entries()) {
    await tx.modulo.update({
      where: { id: idsModulos[i] ?? '' },
      data: { titulo: parte.titulo, orden: i + 1 },
    });
    for (const [j, l] of parte.lecciones.entries()) {
      const fila = buscar(l);
      const datos = {
        titulo: l.titulo,
        tipo: fila.tipo,
        duracion_min: l.duracion_min,
        contenido_texto: l.contenido_texto ?? null,
        url: null,
        permite_offline: fila.permite_offline,
      };
      const recurso = l.video?.s3_key ?? fila.recurso?.s3_key ?? null;
      await tx.leccion.update({
        where: { id: fila.id },
        data: {
          ...datos,
          orden: j + 1,
          recurso_id: l.video ? await guardarRecurso(tx, l.video) : fila.recurso_id,
          hash_contenido: huellaLeccion({ ...datos, recurso }),
        },
      });
    }
  }

  // RN-CUR-05: versión nueva; las matrículas abiertas dejan pendiente lo que cambió.
  const { version } = await tx.curso.update({
    where: { id: curso.id },
    data: {
      version: { increment: 1 },
      duracion_min: todas.reduce((n, l) => n + l.duracion_min, 0),
    },
    select: { version: true },
  });
  const cambiaron = todas.filter((l) => l.contenido_texto ?? l.video).map((l) => buscar(l).id);
  const abiertas = curso.matriculas.filter((m) => ABIERTAS.some((e) => e === m.estado));
  const { count: deCambiadas } = await tx.progresoLeccion.deleteMany({
    where: { leccion_id: { in: cambiaron }, matricula_id: { in: abiertas.map((m) => m.id) } },
  });
  for (const m of abiertas) {
    const hechas = await tx.progresoLeccion.count({
      where: { matricula_id: m.id, leccion_id: { in: seQuedan }, estado: 'completada' },
    });
    await tx.matricula.update({
      where: { id: m.id },
      data: { version_curso: version, avance_pct: Math.round((hechas / todas.length) * 100) },
    });
  }

  return {
    accion: 'reorganizado',
    lecciones: todas.length,
    retiradas: seVan.length,
    avances_borrados: deRetiradas + deCambiadas,
    notas_movidas,
    matriculas_recalculadas: abiertas.length,
    respaldo: curso,
  };
}
