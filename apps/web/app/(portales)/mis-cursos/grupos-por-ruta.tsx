/**
 * Mis cursos agrupado por ruta (T-133, pedido de NOVIT del 24/12/2026): un bloque por ruta activa del
 * trabajador, con su avance y sus cursos en el orden de la ruta. Un curso que está en varias rutas se
 * muestra en cada una; los que no son de ninguna van al final, en «Otros cursos».
 */
import { BarraProgreso } from '@novit/ui';
import tarjetas from '../../../components/tarjeta-curso.module.css';
import { duracion, type MiMatricula } from '../../../lib/cursos';
import type { MiRuta } from '../../../lib/rutas';
import estilos from './grupos-por-ruta.module.css';
import { TarjetaMiCurso } from './tarjeta-mi-curso';

interface CursoDeGrupo {
  matricula: MiMatricula;
  /** Lugar en la ruta, desde 1; los filtros no lo cambian. */
  paso: number | null;
}

export interface Grupo {
  id: string;
  /** null: los cursos que no son de ninguna ruta. */
  ruta: MiRuta | null;
  cursos: CursoDeGrupo[];
}

/** Reparte las matrículas visibles entre las rutas; un grupo sin cursos visibles no se muestra. */
export function agruparPorRuta(
  matriculas: readonly MiMatricula[],
  rutas: readonly MiRuta[],
): Grupo[] {
  const porCurso = new Map(matriculas.map((m) => [m.curso.id, m]));
  const enRuta = new Set(rutas.flatMap((r) => r.cursos.map((c) => c.id)));
  const grupos: Grupo[] = rutas.map((ruta) => ({
    id: ruta.id,
    ruta,
    cursos: ruta.cursos.flatMap((c, i) => {
      const matricula = porCurso.get(c.id);
      return matricula ? [{ matricula, paso: i + 1 }] : [];
    }),
  }));
  grupos.push({
    id: 'otros',
    ruta: null,
    cursos: matriculas
      .filter((m) => !enRuta.has(m.curso.id))
      .map((matricula) => ({ matricula, paso: null })),
  });
  return grupos.filter((g) => g.cursos.length > 0);
}

const cantidad = (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`);

export function GruposPorRuta({ grupos }: { grupos: readonly Grupo[] }) {
  return (
    <ul className={estilos.grupos} aria-label="Mis cursos">
      {grupos.map((g) => (
        <li key={g.id}>
          <BloqueGrupo grupo={g} />
        </li>
      ))}
    </ul>
  );
}

function BloqueGrupo({ grupo: { id, ruta, cursos } }: { grupo: Grupo }) {
  const nombre = ruta?.nombre ?? 'Otros cursos';
  return (
    <details className={estilos.grupo} data-grupo={id} open>
      <summary className={estilos.cabecera}>
        <span className={estilos.flecha} aria-hidden="true" />
        <span className={estilos.textos}>
          {ruta ? <span className={estilos.marca}>Ruta</span> : null}
          <h2 className={estilos.nombre}>{nombre}</h2>
          <span className={estilos.meta}>
            {ruta
              ? `${cantidad(ruta.cursos_total)} · ${duracion(ruta.duracion_min)}`
              : `${cantidad(cursos.length)} fuera de tus rutas`}
          </span>
        </span>
        {ruta ? (
          <span className={estilos.avance}>
            <span className={estilos.avanceTexto}>
              {ruta.cursos_aprobados} de {ruta.cursos_total} aprobados
            </span>
            <BarraProgreso valor={ruta.avance_pct} etiqueta={`Avance de la ruta ${nombre}`} />
          </span>
        ) : null}
      </summary>
      <ol className={`${tarjetas.grilla} ${estilos.cursos}`} aria-label={`Cursos de ${nombre}`}>
        {cursos.map(({ matricula, paso }) => (
          <li key={matricula.id} value={paso ?? undefined}>
            <TarjetaMiCurso matricula={matricula} paso={paso} nivelTitulo={3} />
          </li>
        ))}
      </ol>
    </details>
  );
}
