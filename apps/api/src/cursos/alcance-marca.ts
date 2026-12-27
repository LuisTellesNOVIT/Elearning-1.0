/**
 * T-172 (#625) · Cursos al alcance de una aseguradora. Un curso del catálogo general sin
 * `aseguradora_id` es de todas; con ella, solo de esa. La RLS ya lo aplica en los niveles empresa y
 * aseguradora; estos filtros lo repiten para las consultas que corren con el alcance de NOVIT o del
 * sistema, que ven todo el catálogo.
 */

/** Los cursos propios de la empresa y los generales de su aseguradora o de todas. */
export function cursosDeLaEmpresa(empresaId: string) {
  return {
    OR: [
      { empresa_id: empresaId },
      { empresa_id: null, aseguradora_id: null },
      { empresa_id: null, aseguradora: { empresas: { some: { id: empresaId } } } },
    ],
  };
}

/** Los cursos generales de la aseguradora y los que son de todas. */
export function cursosGeneralesDe(aseguradoraId: string) {
  return {
    empresa_id: null,
    OR: [{ aseguradora_id: null }, { aseguradora_id: aseguradoraId }],
  };
}
