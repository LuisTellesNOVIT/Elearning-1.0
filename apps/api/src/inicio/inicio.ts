/**
 * Reglas de presentación de Inicio (HU-T02, #62) con las propuestas de #154 y #155 (etapa 1).
 * Funciones puras: no leen la base.
 */

/** Lo mínimo de una matrícula propia que deciden los bloques de Inicio. */
export interface MatriculaDeInicio {
  estado: string;
  obligatorio: boolean;
  fecha_limite: string | null;
  curso: { titulo: string };
}

/**
 * «Cursos obligatorios pendientes» (#154): las matrículas obligatorias para el trabajador (curso
 * obligatorio asignado por la empresa) que no están aprobadas, por fecha límite; las que no tienen
 * fecha van al final. Las cerradas ya no llegan (decisión #10).
 */
export function pendientesObligatorios<T extends MatriculaDeInicio>(matriculas: readonly T[]): T[] {
  return matriculas
    .filter((m) => m.obligatorio && m.estado !== 'aprobado' && m.estado !== 'cerrado')
    .sort(
      (a, b) =>
        (a.fecha_limite ?? '9999-12-31').localeCompare(b.fecha_limite ?? '9999-12-31') ||
        a.curso.titulo.localeCompare(b.curso.titulo, 'es'),
    );
}

/** Actividad de una matrícula: la última vez que guardó avance en una lección. */
export interface ActividadMatricula {
  matricula_id: string;
  actualizado_en: Date;
}

/**
 * «Continúa donde lo dejaste» (#155): de las matrículas en_curso, la de actividad más reciente.
 * Sin actividad registrada se toma la que empezó más recientemente.
 */
export function matriculaParaContinuar<
  T extends { id: string; estado: string; iniciado_en: string | null; creado_en: string },
>(matriculas: readonly T[], actividad: readonly ActividadMatricula[]): T | null {
  const enCurso = matriculas.filter((m) => m.estado === 'en_curso');
  if (enCurso.length === 0) return null;
  const ultima = new Map<string, number>();
  for (const a of actividad) {
    const t = a.actualizado_en.getTime();
    if (t > (ultima.get(a.matricula_id) ?? -Infinity)) ultima.set(a.matricula_id, t);
  }
  const momento = (m: T) => ultima.get(m.id) ?? new Date(m.iniciado_en ?? m.creado_en).getTime();
  return (
    [...enCurso].sort((a, b) => momento(b) - momento(a) || a.id.localeCompare(b.id))[0] ?? null
  );
}
