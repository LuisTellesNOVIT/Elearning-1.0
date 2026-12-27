'use client';
/**
 * «Mi familia» (T-173 #626): el titular de un plan de salud ve a sus familiares inscritos y cuántos
 * cursos llevan. Los datos vienen en GET /me (`familia`); un familiar no recibe los de los demás.
 */
import { Avatar } from '@novit/ui';
import estilos from './mi-familia.module.css';
import type { Familia } from './portal-con-sesion';

const PARENTESCO: Readonly<Record<string, string>> = {
  conyuge: 'Cónyuge',
  hijo: 'Hijo o hija',
  padre_madre: 'Padre o madre',
  otro: 'Otro familiar',
};

const cursos = (n: number) => `${String(n)} ${n === 1 ? 'curso' : 'cursos'}`;

/** «2 cursos aprobados y 1 en curso». */
export function avanceFamiliar(aprobados: number, enCurso: number): string {
  if (aprobados === 0 && enCurso === 0) return 'Aún no empieza ningún curso';
  if (aprobados === 0) return `${cursos(enCurso)} en marcha`;
  const hechos = `${cursos(aprobados)} ${aprobados === 1 ? 'aprobado' : 'aprobados'}`;
  return enCurso === 0 ? hechos : `${hechos} y ${String(enCurso)} en marcha`;
}

export function MiFamilia({ familia }: { familia?: Familia | null | undefined }) {
  if (!familia?.titular) return null;
  const { integrantes } = familia;
  return (
    <section className={estilos.familia} aria-labelledby="titulo-mi-familia">
      <h2 id="titulo-mi-familia" className={estilos.titulo}>
        Mi familia
      </h2>
      {integrantes.length === 0 ? (
        <p className={estilos.ayuda}>
          Aún no hay familiares inscritos en tu plan. Pide a tu gestor del plan que los agregue.
        </p>
      ) : (
        <>
          <p className={estilos.ayuda}>Así van en sus cursos las personas de tu plan.</p>
          <ul className={estilos.lista}>
            {integrantes.map((i) => (
              <li key={i.id}>
                <Avatar nombre={i.nombre} />
                <div className={estilos.datos}>
                  <span className={estilos.nombre}>{i.nombre}</span>
                  <span className={estilos.detalle}>
                    {i.parentesco === null ? 'Tú' : (PARENTESCO[i.parentesco] ?? 'Familiar')} ·{' '}
                    {avanceFamiliar(i.cursos_aprobados, i.cursos_en_curso)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
