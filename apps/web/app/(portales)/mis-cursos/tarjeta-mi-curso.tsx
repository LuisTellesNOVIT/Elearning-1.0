/**
 * Tarjeta de una matrícula en Mis cursos (T-109 #515): duración, lecciones, el dato que más importa
 * del curso, avance, estado y acción, sobre la tarjeta compacta común.
 */
import { Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { TarjetaCurso } from '../../../components/tarjeta-curso';
import estilos from '../../../components/tarjeta-curso.module.css';
import {
  accionMatricula,
  duracion,
  etiquetaTarjeta,
  fechaCorta,
  fechaLima,
  type MiMatricula,
  tonoEstado,
} from '../../../lib/cursos';

/** «2 h · 12 lecciones». */
function metaDe({ curso }: MiMatricula): string {
  const n = curso.lecciones_total;
  return `${duracion(curso.duracion_min)} · ${n} ${n === 1 ? 'lección' : 'lecciones'}`;
}

/**
 * Vigencia del certificado o, si no lo hay, la fecha límite y la nota mínima. «Por vencer» ya dice
 * su fecha en la etiqueta del estado (P-96 #194).
 */
export function datoDe(m: MiMatricula): string {
  if (m.certificado?.estado === 'vigente') {
    return `Certificado vigente hasta ${fechaCorta(m.certificado.vence_en)}`;
  }
  if (m.certificado?.estado === 'vencido') {
    return `Tu certificado venció el ${fechaCorta(m.certificado.vence_en)}`;
  }
  return m.fecha_limite
    ? `Fecha límite: ${fechaCorta(m.fecha_limite)} · Nota mínima: ${m.nota_minima}`
    : `Nota mínima para aprobar: ${m.nota_minima}`;
}

export function TarjetaMiCurso({
  matricula: m,
  paso = null,
  nivelTitulo = 2,
}: {
  matricula: MiMatricula;
  /** Lugar del curso en su ruta (T-133). */
  paso?: number | null;
  nivelTitulo?: 2 | 3;
}) {
  const { curso } = m;
  const { codigo } = m.estado_visible;
  const accion = accionMatricula(m);
  return (
    <TarjetaCurso
      id={curso.id}
      titulo={curso.titulo}
      nivelTitulo={nivelTitulo}
      paso={paso}
      portada={curso.portada_url}
      categoria={curso.categoria.nombre}
      obligatorio={m.obligatorio}
      datos={[metaDe(m), datoDe(m)]}
      avance={m.avance_pct}
      estado={codigo}
      avisos={
        <>
          {m.bloqueo.bloqueado ? (
            <p className={estilos.bloqueo}>
              <span aria-hidden="true">🔒 </span>
              {m.bloqueo.mensaje}
            </p>
          ) : null}
          {m.puede_rendir_desde ? (
            <p className={estilos.aviso}>
              Puede volver a rendir el {fechaLima(m.puede_rendir_desde)}
            </p>
          ) : null}
        </>
      }
    >
      <Etiqueta tono={tonoEstado(codigo)}>
        {etiquetaTarjeta(m)}
        {codigo === 'aprobado' && m.nota_final !== null ? ` · Nota ${m.nota_final.toFixed(1)}` : ''}
      </Etiqueta>
      <Link
        className={estilos.accion}
        href={`/cursos/${curso.id}`}
        aria-label={`${accion}: ${curso.titulo}`}
      >
        {accion} →
      </Link>
    </TarjetaCurso>
  );
}
