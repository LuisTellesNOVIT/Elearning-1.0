'use client';
/** Cuántos respondieron y qué conviene reforzar en la charla (RN-RPS-07). Sin nombres de personas. */
import { Alerta, BarraProgreso, Cargando, Silueta, Vacio } from '@novit/ui';
import { useEffect, useState } from 'react';
import { ErrorApi } from '../usuarios/api';
import { type Cifras, leerResultados, type ResultadosRepaso } from './api';
import estilos from './repasos.module.css';
import { useTexto } from '../../../components/marca';

export function ResultadosRepasos() {
  const tx = useTexto();
  const [datos, setDatos] = useState<ResultadosRepaso | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const vista = { vigente: true };
    leerResultados().then(
      (r) => {
        if (vista.vigente) setDatos(r);
      },
      (e: unknown) => {
        if (vista.vigente) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los resultados.');
        }
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, []);

  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando los resultados…">
        <Silueta forma="tarjeta" alto={110} />
        <Silueta forma="tarjeta" alto={240} />
      </Cargando>
    );
  }
  if (datos.resumen.enviados === 0) {
    return (
      <Vacio
        icono="reloj"
        texto={tx(
          'Todavía no hay repasos. El primero llega unos días después de que un trabajador apruebe un curso.',
        )}
      />
    );
  }
  return (
    <div className={estilos.resultados}>
      <p className={estilos.apoyo}>Repasos de los últimos {datos.periodo_dias} días.</p>
      <Resumen c={datos.resumen} />
      <section className={estilos.panel} aria-labelledby="para-la-charla">
        <h2 id="para-la-charla" className={estilos.subtitulo}>
          Para reforzar en la charla
        </h2>
        {datos.mas_falladas.length === 0 ? (
          <p className={estilos.apoyo}>Nadie ha fallado una pregunta todavía.</p>
        ) : (
          <ol className={estilos.falladas}>
            {datos.mas_falladas.map((p) => (
              <li key={p.pregunta_id}>
                <p>
                  <strong>{p.enunciado}</strong>
                </p>
                <p className={estilos.fallas}>
                  {p.fallas === 1 ? 'Falló 1' : `Fallaron ${String(p.fallas)}`} de{' '}
                  {String(p.respuestas)} · {p.curso}
                </p>
                {p.explicacion === null ? null : <p>{p.explicacion}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className={estilos.panel} aria-labelledby="por-curso">
        <h2 id="por-curso" className={estilos.subtitulo}>
          Cuánto recuerdan por curso
        </h2>
        <ul className={estilos.porCurso}>
          {datos.cursos.map((c) => (
            <li key={c.curso.id}>
              <span>
                <strong>{c.curso.titulo}</strong>
                <small>
                  Respondieron {c.respondidos} de {c.enviados}
                </small>
              </span>
              {c.aciertos_pct === null ? (
                <small>Sin respuestas todavía</small>
              ) : (
                <BarraProgreso
                  valor={c.aciertos_pct}
                  etiqueta={`Respuestas correctas de ${c.curso.titulo}`}
                  tono={c.aciertos_pct < 60 ? 'advertencia' : 'exito'}
                />
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Resumen({ c }: { c: Cifras }) {
  return (
    <dl className={estilos.cifras}>
      <div>
        <dt>Respondidos</dt>
        <dd>
          {c.respondidos} <small>de {c.enviados}</small>
        </dd>
      </div>
      <div>
        <dt>Por responder</dt>
        <dd>{c.pendientes}</dd>
      </div>
      <div>
        <dt>No respondidos</dt>
        <dd>{c.no_respondidos}</dd>
      </div>
      <div>
        <dt>Respuestas correctas</dt>
        <dd>{c.aciertos_pct === null ? '—' : `${String(c.aciertos_pct)} %`}</dd>
      </div>
    </dl>
  );
}
