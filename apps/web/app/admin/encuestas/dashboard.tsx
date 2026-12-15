import type { ReactNode } from 'react';
import { useId } from 'react';
import { estrellas, etiquetaNps, NUMERO, type Resultados, sobreCinco, textoNps } from './api';
import estilos from './encuestas.module.css';

const pct = (p: number | null): string => (p === null ? '—' : `${p} %`);
const ancho = (p: number | null): string => `${Math.max(0, Math.min(100, p ?? 0))}%`;

function Panel({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={estilos.panel} aria-labelledby={id}>
      <h3 id={id} className={estilos.panelTitulo}>
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Dashboard de la encuesta (DF §5.11): NPS, tasa de respuesta, satisfacción, categorías, cursos y comentarios. */
export function Dashboard({ r }: { r: Resultados }) {
  const idNps = useId();
  const idTasa = useId();
  const idSat = useId();
  const n = r.nps;
  return (
    <div className={estilos.dashboard}>
      <div className={estilos.kpis}>
        <section className={`${estilos.kpi} ${estilos.kpiNps}`} aria-labelledby={idNps}>
          <h3 id={idNps} className={estilos.kpiTitulo}>
            NPS · Satisfacción global
          </h3>
          <p className={estilos.kpiFila}>
            <span className={estilos.kpiValor}>{textoNps(n.nps)}</span>
            <span className={estilos.kpiEtiqueta}>{etiquetaNps(n.nps)}</span>
          </p>
          <div className={estilos.barraNps} aria-hidden="true">
            <span className={estilos.promotores} style={{ width: ancho(n.pct_promotores) }} />
            <span className={estilos.pasivos} style={{ width: ancho(n.pct_pasivos) }} />
            <span className={estilos.detractores} style={{ width: ancho(n.pct_detractores) }} />
          </div>
          <p className={estilos.leyendaNps}>
            <span>
              <span aria-hidden="true">🟢 </span>
              {pct(n.pct_promotores)} Promotores
            </span>
            <span>
              <span aria-hidden="true">🟡 </span>
              {pct(n.pct_pasivos)} Pasivos
            </span>
            <span>
              <span aria-hidden="true">🔴 </span>
              {pct(n.pct_detractores)} Detractores
            </span>
          </p>
        </section>
        <section className={estilos.kpi} aria-labelledby={idTasa}>
          <h3 id={idTasa} className={estilos.kpiTitulo}>
            Tasa de respuesta
          </h3>
          <p className={estilos.kpiValorOscuro}>{pct(r.tasa_respuesta)}</p>
          <p className={estilos.kpiNota}>
            {NUMERO.format(r.respondidas)} de {NUMERO.format(r.envios)} encuestas
          </p>
          <div className={estilos.pista} aria-hidden="true">
            <span className={estilos.relleno} style={{ width: ancho(r.tasa_respuesta) }} />
          </div>
        </section>
        <section className={estilos.kpi} aria-labelledby={idSat}>
          <h3 id={idSat} className={estilos.kpiTitulo}>
            Satisfacción promedio
          </h3>
          <p className={estilos.kpiValorOscuro}>
            {r.satisfaccion === null ? '—' : `${r.satisfaccion.toFixed(1)}/5`}
          </p>
          <p className={estilos.estrellas} aria-hidden="true">
            {estrellas(r.satisfaccion)}
          </p>
        </section>
      </div>

      <div className={estilos.paneles}>
        <Panel titulo="Promedio por categoría">
          {r.categorias.length === 0 ? (
            <p className={estilos.vacio}>Aún no hay categorías.</p>
          ) : (
            <ul className={estilos.barras}>
              {r.categorias.map((c) => (
                <li key={c.categoria_id} className={estilos.barraFila}>
                  <div className={estilos.barraTexto}>
                    <span className={estilos.barraNombre}>
                      {c.nombre}{' '}
                      <span className={estilos.barraDetalle}>
                        ({c.preguntas} {c.preguntas === 1 ? 'pregunta' : 'preguntas'})
                      </span>
                    </span>
                    <span className={estilos.barraValor}>{sobreCinco(c.promedio)}</span>
                  </div>
                  <div className={estilos.pista} aria-hidden="true">
                    <span
                      className={estilos.relleno}
                      style={{ width: ancho(c.promedio === null ? 0 : c.promedio * 20) }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel titulo="Cursos mejor / peor evaluados">
          {r.cursos.length === 0 ? (
            <p className={estilos.vacio}>Aún no hay respuestas.</p>
          ) : (
            <ul className={estilos.barras}>
              {r.cursos.map((c) => (
                <li key={c.curso_id} className={estilos.barraFila}>
                  <div className={estilos.barraTexto}>
                    <span className={estilos.barraNombre}>
                      {c.titulo}{' '}
                      <span className={estilos.barraDetalle}>
                        ({NUMERO.format(c.respuestas)}{' '}
                        {c.respuestas === 1 ? 'respuesta' : 'respuestas'})
                      </span>
                    </span>
                    <span className={estilos.barraValor}>{sobreCinco(c.puntaje)}</span>
                  </div>
                  <div className={estilos.pista} aria-hidden="true">
                    <span className={estilos.relleno} style={{ width: ancho(c.puntaje * 20) }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {r.comentarios === null ? null : (
        <Panel titulo="Comentarios recientes">
          {r.comentarios.length === 0 ? (
            <p className={estilos.vacio}>Aún no hay comentarios.</p>
          ) : (
            <ul className={estilos.comentarios}>
              {r.comentarios.map((c, i) => (
                <li key={`${c.respondido_en}-${i}`} className={estilos.comentario}>
                  {c.puntaje === null ? null : (
                    <span className={estilos.estrellas} aria-hidden="true">
                      {estrellas(c.puntaje)}
                    </span>
                  )}
                  <p className={estilos.comentarioTexto}>“{c.texto}”</p>
                  <p className={estilos.comentarioAutor}>
                    {c.autor} · {c.curso}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}
