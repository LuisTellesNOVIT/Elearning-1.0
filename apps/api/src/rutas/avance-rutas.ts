import type { TransaccionPrisma } from '@novit/db';
import {
  avanceRuta,
  calificacionTrabajadorCurso,
  type EstadoVisible,
  promedioAvanceRuta,
  type TipoAsignacion,
} from '@novit/reglas';

/** Ruta activa con los cursos que cuentan en su avance (sin los eliminados, P-147 #293). */
export interface RutaParaAvance {
  id: string;
  empresa_id: string;
  curso_ids: readonly string[];
}

/** Columna del usuario que compara cada tipo de asignación (RN-RUT-02, P-110 #209). */
const CAMPO_POR_TIPO = {
  usuario: 'id',
  puesto: 'puesto_id',
  area: 'area_id',
  sede: 'sede_id',
} as const satisfies Record<TipoAsignacion, string>;

const agrupar = <T>(filas: readonly T[], clave: (fila: T) => string): Map<string, T[]> => {
  const grupos = new Map<string, T[]>();
  for (const f of filas) {
    const k = clave(f);
    const grupo = grupos.get(k);
    if (grupo === undefined) grupos.set(k, [f]);
    else grupo.push(f);
  }
  return grupos;
};

const par = (f: { usuario_id: string; curso_id: string }): string =>
  `${f.usuario_id}|${f.curso_id}`;

/**
 * Avance de cada ruta activa en la lista del admin (T-82 #437; P-178 #433, punto 3): promedio del
 * avance que ve en «Mis rutas» (P-147 #293) cada trabajador activo que la tiene asignada por su
 * puesto, área, sede o persona, contado una sola vez. Una ruta sin trabajadores activos asignados
 * no aparece en el resultado.
 *
 * Cuatro consultas en total, sin importar cuántas rutas, trabajadores o cursos haya, y se une en
 * memoria (como `cargarCumplimiento`, #74). Cada lectura se limita a las empresas de las rutas, que
 * ya vienen del alcance (RN-SEG-08); la RLS lo repite.
 */
export async function avancePorRuta(
  tx: TransaccionPrisma,
  rutas: readonly RutaParaAvance[],
  /** Con menos asignados no se da el promedio (RN-SEG-15). */
  minimo = 1,
): Promise<Map<string, number>> {
  const resultado = new Map<string, number>();
  if (rutas.length === 0) return resultado;
  const asignaciones = agrupar(
    await tx.rutaAsignacion.findMany({
      where: { ruta_id: { in: rutas.map((r) => r.id) } },
      select: { ruta_id: true, tipo: true, objetivo_id: true },
    }),
    (a) => a.ruta_id,
  );
  const conAsignacion = rutas.filter((r) => asignaciones.has(r.id));
  if (conAsignacion.length === 0) return resultado;

  const empresas = { in: [...new Set(conAsignacion.map((r) => r.empresa_id))] };
  const usuarios = agrupar(
    await tx.usuario.findMany({
      where: {
        empresa_id: empresas,
        estado: 'activo',
        eliminado_en: null,
        roles: { some: { rol: { clave: 'trabajador' } } },
      },
      select: { id: true, empresa_id: true, puesto_id: true, area_id: true, sede_id: true },
    }),
    (u) => u.empresa_id ?? '',
  );
  if (usuarios.size === 0) return resultado;

  const cursos = { in: [...new Set(conAsignacion.flatMap((r) => r.curso_ids))] };
  // Las mismas filas que «Mis cursos» y «Mis rutas»: sin las cerradas ni sus certificados.
  const matriculas = await tx.matricula.findMany({
    where: { empresa_id: empresas, curso_id: cursos, estado: { not: 'cerrado' } },
    select: { id: true, usuario_id: true, curso_id: true, estado: true, creado_en: true },
  });
  const visibles = new Set(matriculas.map((m) => m.id));
  const certificados = agrupar(
    (
      await tx.certificado.findMany({
        where: { empresa_id: empresas, curso_id: cursos },
        select: {
          id: true,
          matricula_id: true,
          usuario_id: true,
          curso_id: true,
          estado: true,
          emitido_en: true,
          vence_en: true,
        },
      })
    ).filter((c) => visibles.has(c.matricula_id)),
    par,
  );

  // Estado visible de cada trabajador y curso (RN-CER-07). Sin los intentos: solo separan «En curso»
  // de «Desaprobado», y ninguno de los dos cuenta como aprobado en la ruta.
  const estados = new Map<string, EstadoVisible | null>();
  for (const [clave, grupo] of agrupar(matriculas, par)) {
    const calificacion = calificacionTrabajadorCurso(
      grupo.map((m) => ({ ...m, nota_minima: 0 })),
      certificados.get(clave),
    );
    estados.set(clave, calificacion?.estado ?? null);
  }

  for (const ruta of conAsignacion) {
    const destinos = new Set(
      (asignaciones.get(ruta.id) ?? []).map((a) => `${a.tipo}|${a.objetivo_id}`),
    );
    const asignados = (usuarios.get(ruta.empresa_id) ?? []).filter((u) =>
      Object.entries(CAMPO_POR_TIPO).some(([tipo, campo]) =>
        destinos.has(`${tipo}|${u[campo] ?? ''}`),
      ),
    );
    if (asignados.length < minimo) continue;
    const promedio = promedioAvanceRuta(
      asignados.map(
        (u) =>
          avanceRuta(
            ruta.curso_ids.map(
              (curso_id) => estados.get(par({ usuario_id: u.id, curso_id })) ?? null,
            ),
          ).avance_pct,
      ),
    );
    if (promedio !== null) resultado.set(ruta.id, promedio);
  }
  return resultado;
}
