// Carga los cursos y las rutas de salud para afiliados (T-174 #627) en una base que ya tiene la semilla y
// la aseguradora de salud (tipo `iafas`) con sus planes. Los cursos quedan reservados para esa marca.
// Aditivo: no toca otros cursos, rutas ni matrículas, no asigna nada y no genera avisos. Si alguien editó
// uno de estos cursos o rutas en la consola, lo respeta. Debe correr dentro de una transacción.
import type { Prisma } from '../generado/client.js';
import { CATEGORIAS_SALUD } from './datos-etapa-1.js';
import { CURSOS_ANUNCIADOS, CURSOS_SALUD, CURSOS_SENSIBLES, PARTES_SALUD } from './datos-salud.js';
import { RUTAS_SALUD } from './rutas-salud.js';
import { cargarSemillaCatalogo } from './semilla-catalogo.js';
import { agregarEjercicios } from './semilla-ejercicios.js';
import type { ResultadoNuevo } from './semilla-nuevos.js';
import { rehacerCurso } from './semilla-rehacer.js';

type Tx = Prisma.TransactionClient;

export interface ResultadoAnunciado {
  codigo: string;
  curso: 'anunciado' | 'existente';
}

export interface ResultadoRutaSalud {
  plan: string;
  ruta: string;
  accion: 'creada' | 'existente';
}

/** La marca indicada o la única de salud de esta base. Sin ella los cursos se verían en todas las marcas: no se carga nada. */
async function marcaDeSalud(tx: Tx, clave?: string): Promise<string> {
  const marcas = await tx.aseguradora.findMany({
    where: { tipo: 'iafas', clave },
    select: { id: true },
  });
  const [marca] = marcas;
  if (marca === undefined || marcas.length > 1) {
    throw new Error(
      `Se necesita una sola aseguradora de tipo «iafas» y hay ${String(marcas.length)}. No se cargó nada.`,
    );
  }
  return marca.id;
}

export async function cargarCursosSalud(
  tx: Tx,
  clave?: string,
): Promise<(ResultadoNuevo | ResultadoAnunciado)[]> {
  const aseguradora_id = await marcaDeSalud(tx, clave);
  // Una categoría por ruta. Van después de las de siempre y solo las ve la marca que tiene sus cursos.
  await tx.categoria.createMany({
    data: CATEGORIAS_SALUD.map((nombre, i) => ({ nombre, orden: 11 + i })),
    skipDuplicates: true,
  });
  const { cursos } = await cargarSemillaCatalogo(tx, { cursos: CURSOS_SALUD, rutas: [] });
  const resultado: (ResultadoNuevo | ResultadoAnunciado)[] = [];
  for (const partes of PARTES_SALUD) {
    const c = cursos.find((x) => x.codigo === partes.codigo);
    resultado.push({
      codigo: partes.codigo,
      curso: c?.accion ?? 'distinto',
      partes: (await rehacerCurso(tx, partes)).accion,
      ejercicios: (await agregarEjercicios(tx, partes.codigo)).accion,
      preguntas: c?.preguntas ?? 0,
    });
  }
  await tx.curso.updateMany({
    where: { id: { in: CURSOS_SALUD.map((c) => c.id) }, aseguradora_id: null },
    data: { aseguradora_id },
  });
  // RN-SEG-15: el gestor del plan y el asesor ven solo cantidades de estos cursos.
  await tx.curso.updateMany({
    where: { aseguradora_id, codigo: { in: [...CURSOS_SENSIBLES] }, sensible: false },
    data: { sensible: true },
  });

  for (const { categoria, portada, aprendizajes, habilidades, ...ficha } of CURSOS_ANUNCIADOS) {
    // RN-CUR-01 y RN-CUR-08: si el código o el título ya existen, no se toca.
    const [existe] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id::text FROM curso
      WHERE codigo = ${ficha.codigo} OR id = ${ficha.id}::uuid
        OR (empresa_id IS NULL AND normalizar_enunciado(titulo) = normalizar_enunciado(${ficha.titulo}))`;
    if (existe === undefined) {
      const { id: categoria_id } = await tx.categoria.findFirstOrThrow({
        where: { nombre: categoria },
        select: { id: true },
      });
      await tx.curso.create({
        data: {
          ...ficha,
          aseguradora_id,
          categoria_id,
          portada_url: portada,
          aprendizajes: [...(aprendizajes ?? [])],
          habilidades: [...(habilidades ?? [])],
          estado: 'anunciado',
        },
      });
    }
    resultado.push({
      codigo: ficha.codigo,
      curso: existe === undefined ? 'anunciado' : 'existente',
    });
  }
  return resultado;
}

/** Las rutas en cada plan de salud de la marca. Va después de los cursos; una ruta que ya existe no se toca. */
export async function cargarRutasSalud(tx: Tx, clave?: string): Promise<ResultadoRutaSalud[]> {
  const aseguradora_id = await marcaDeSalud(tx, clave);
  const planes = await tx.empresa.findMany({
    where: {
      aseguradora_id,
      eliminado_en: null,
      // Y las empresas cliente que contrataron un plan (RN-ORG-10).
      OR: [{ tipo: 'plan_salud' }, { plan_id: { not: null } }],
    },
    orderBy: { razon_social: 'asc' },
    select: { id: true, razon_social: true },
  });
  const cursos = new Map(
    (
      await tx.curso.findMany({
        where: {
          id: { in: CURSOS_SALUD.map((c) => c.id) },
          estado: 'publicado',
          eliminado_en: null,
        },
        select: { id: true, codigo: true },
      })
    ).map((c) => [c.codigo, c.id]),
  );
  const resultado: ResultadoRutaSalud[] = [];
  for (const plan of planes) {
    for (const { nombre, descripcion, cursos: codigos } of RUTAS_SALUD) {
      const [existe] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id::text FROM ruta WHERE empresa_id = ${plan.id}::uuid
          AND normalizar_enunciado(nombre) = normalizar_enunciado(${nombre})`;
      if (existe === undefined) {
        const ids = codigos.map((codigo) => {
          const id = cursos.get(codigo);
          // RN-RUT-01: una ruta solo lleva cursos publicados.
          if (id === undefined) throw new Error(`«${nombre}» necesita publicado ${codigo}.`);
          return id;
        });
        const { id: ruta_id } = await tx.ruta.create({
          data: { empresa_id: plan.id, nombre, descripcion, estado: 'activa' },
          select: { id: true },
        });
        for (const [i, curso_id] of ids.entries()) {
          await tx.rutaCurso.create({ data: { ruta_id, curso_id, orden: i + 1 } });
        }
      }
      resultado.push({
        plan: plan.razon_social,
        ruta: nombre,
        accion: existe === undefined ? 'creada' : 'existente',
      });
    }
  }
  return resultado;
}
