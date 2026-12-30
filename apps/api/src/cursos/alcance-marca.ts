import type { TransaccionPrisma } from '@novit/db';

/**
 * T-172 (#625) · Cursos al alcance de una aseguradora. Un curso del catálogo general sin
 * `aseguradora_id` ni `aseguradora_tipo` es de todas; con la primera, solo de esa; con el segundo, de las
 * de ese tipo: FeSeguros y Grandia comparten los cursos de seguridad (T-178 #634). La RLS ya lo aplica en
 * los niveles empresa y aseguradora; estos filtros lo repiten para las consultas que corren con el
 * alcance de NOVIT o del sistema, que ven todo el catálogo.
 */
interface Marca {
  id: string;
  tipo: 'seguros' | 'iafas';
}

const generales = (marca: Marca | null) => ({
  empresa_id: null,
  OR: [
    { aseguradora_id: null, aseguradora_tipo: null },
    ...(marca === null ? [] : [{ aseguradora_id: marca.id }, { aseguradora_tipo: marca.tipo }]),
  ],
});

/** Los cursos propios de la empresa y los generales a su alcance. */
export async function cursosDeLaEmpresa(tx: TransaccionPrisma, empresaId: string) {
  const empresa = await tx.empresa.findUnique({
    where: { id: empresaId },
    select: { aseguradora: { select: { id: true, tipo: true } } },
  });
  return { OR: [{ empresa_id: empresaId }, generales(empresa?.aseguradora ?? null)] };
}

/** Los cursos generales al alcance de la aseguradora. */
export async function cursosGeneralesDe(tx: TransaccionPrisma, aseguradoraId: string) {
  return generales(
    await tx.aseguradora.findUnique({
      where: { id: aseguradoraId },
      select: { id: true, tipo: true },
    }),
  );
}
