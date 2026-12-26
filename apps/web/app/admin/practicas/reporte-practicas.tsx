'use client';
/** Quién ya lo demostró, por curso y por sede, y qué paso reforzar (RN-PRA-09). Sin nombres. */
import { Alerta, Cargando, Silueta, Vacio } from '@novit/ui';
import { leerReporte, type ReportePracticas as Reporte } from './api';
import { useCarga } from './carga';
import estilos from './practicas.module.css';

export function ReportePracticas() {
  const { datos, error } = useCarga(leerReporte, 'No pudimos cargar los resultados.');
  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando los resultados…">
        <Silueta forma="tarjeta" alto={260} />
      </Cargando>
    );
  }
  if (datos.cursos.length === 0) {
    return (
      <Vacio
        icono="practicas"
        texto="Todavía no hay prácticas. Aparecen cuando un trabajador aprueba un curso con práctica."
      />
    );
  }
  return (
    <div className={estilos.reporte}>
      {datos.cursos.map((c) => (
        <Curso key={c.curso.codigo} c={c} datos={datos} />
      ))}
    </div>
  );
}

const pct = (n: number, total: number) => (total === 0 ? 0 : (n / total) * 100);

function Curso({ c, datos }: { c: Reporte['cursos'][number]; datos: Reporte }) {
  const id = `practica-${c.curso.codigo}`;
  const m = c.mas_reforzado;
  return (
    <section className={estilos.panel} aria-labelledby={id}>
      <h2 id={id} className={estilos.titulo}>
        {c.curso.titulo}
      </h2>
      <dl className={estilos.cifras}>
        <div data-estado="demostrada">
          <dt>Demostrada</dt>
          <dd>
            {c.demostradas} <small>de {c.total}</small>
          </dd>
        </div>
        <div data-estado="por_reforzar">
          <dt>Por reforzar</dt>
          <dd>{c.por_reforzar}</dd>
        </div>
        <div data-estado="pendiente">
          <dt>Pendiente</dt>
          <dd>{c.pendientes}</dd>
        </div>
        <div>
          <dt>Fuera de plazo</dt>
          <dd>{c.fuera_de_plazo}</dd>
        </div>
      </dl>
      <h3 className={estilos.subtitulo}>Por sede</h3>
      <ul className={estilos.sedes}>
        {c.sedes.map((s) => (
          <li key={`${s.empresa}|${s.sede}`}>
            <span>
              <strong>{s.sede}</strong>
              {datos.varias_empresas ? <small>{s.empresa}</small> : null}
            </span>
            <span
              className={estilos.barra}
              role="img"
              aria-label={`${String(s.demostradas)} demostradas, ${String(s.por_reforzar)} por reforzar y ${String(s.pendientes)} pendientes`}
            >
              <i
                data-estado="demostrada"
                style={{ width: `${String(pct(s.demostradas, s.total))}%` }}
              />
              <i
                data-estado="por_reforzar"
                style={{ width: `${String(pct(s.por_reforzar, s.total))}%` }}
              />
            </span>
            <span className={estilos.porcentaje}>{s.demostrada_pct ?? 0} % demostrada</span>
          </li>
        ))}
      </ul>
      <p>
        {m === null ? (
          `Nadie ha tenido pasos por reforzar en los últimos ${String(datos.periodo_dias)} días.`
        ) : (
          <>
            <strong>El paso que más se refuerza:</strong> «{m.titulo}: {m.detalle.toLowerCase()}»,
            en {m.veces} de {m.de} {m.de === 1 ? 'práctica' : 'prácticas'} por reforzar de los
            últimos {datos.periodo_dias} días. Es buen tema para la próxima charla.
          </>
        )}
      </p>
    </section>
  );
}
