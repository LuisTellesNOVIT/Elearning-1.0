'use client';
/**
 * Marcar los pasos y guardar (RN-PRA-06 a RN-PRA-08). La clave se crea al abrir: si falla la conexión, lo
 * marcado sigue aquí y reintentar no guarda dos veces.
 */
import { ALTO_PASO_CRITICO, LARGO_NOTA_PRACTICA } from '@novit/reglas';
import { Alerta, Boton, Cargando, Etiqueta, Silueta } from '@novit/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { diaMes, diaMesLima, ESTADOS_PRACTICA } from '../../../lib/practicas';
import { ErrorApi } from '../usuarios/api';
import {
  abrirPractica,
  type FichaPractica,
  type PracticaRegistrada,
  registrarPractica,
} from './api';
import { useCarga } from './carga';
import estilos from './practicas.module.css';

export function ListaDePasos({
  ficha: f,
  alVolver,
}: {
  ficha: FichaPractica;
  alVolver: () => void;
}) {
  const leer = useCallback(
    () => abrirPractica(f.usuario_id, f.curso.codigo),
    [f.usuario_id, f.curso.codigo],
  );
  const { datos, error, recargar } = useCarga(leer, 'No pudimos abrir la práctica.');
  const [clave] = useState(() => crypto.randomUUID());
  const [marcados, setMarcados] = useState<Partial<Record<string, boolean>>>({});
  const [nota, setNota] = useState('');
  const [fallo, setFallo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [hecha, setHecha] = useState<PracticaRegistrada | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const listo = hecha !== null;

  // Al abrir y al terminar, el foco va al título: quien usa lector de pantalla sabe dónde está.
  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
    window.scrollTo?.({ top: 0 });
  }, [listo]);

  if (hecha !== null) return <Resultado p={hecha} titulo={titulo} alVolver={alVolver} />;

  const pasos = datos?.pasos ?? [];
  const faltan = pasos.filter((p) => marcados[p.id] === undefined).length;
  const reforzar = pasos.some((p) => marcados[p.id] === false);

  async function guardar() {
    setGuardando(true);
    setFallo(null);
    try {
      setHecha(
        await registrarPractica({
          usuario_id: f.usuario_id,
          curso: f.curso.codigo,
          clave,
          pasos: pasos.map((p) => ({ id: p.id, bien: marcados[p.id] === true })),
          ...(reforzar && nota.trim() !== '' ? { nota: nota.trim() } : {}),
        }),
      );
    } catch (e) {
      setFallo(
        e instanceof ErrorApi && e.codigo !== 'SIN_CONEXION'
          ? (e.campos[0]?.mensaje ?? e.message)
          : 'No hay conexión. Lo que marcaste sigue aquí: inténtalo de nuevo cuando tengas señal.',
      );
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <div>
        <Boton variante="secundario" onClick={alVolver} disabled={guardando}>
          <span aria-hidden="true">←</span> Volver
        </Boton>
      </div>
      <div>
        <h2 ref={titulo} tabIndex={-1} className={estilos.titulo}>
          {f.nombre}
        </h2>
        <p className={estilos.apoyo}>{f.curso.titulo}</p>
        <p>Observa cómo hace la tarea y marca cada paso, sin ayudarle.</p>
      </div>
      {error !== null ? (
        <>
          <Alerta tono="error">{error}</Alerta>
          <Boton variante="secundario" onClick={recargar}>
            Intentar de nuevo
          </Boton>
        </>
      ) : datos === null ? (
        <Cargando texto="Cargando los pasos…">
          <Silueta forma="tarjeta" alto={120} />
          <Silueta forma="tarjeta" alto={120} />
        </Cargando>
      ) : (
        <>
          {datos.ultima === null ? null : (
            <p className={estilos.ultima}>
              <strong>
                {datos.ultima.resultado === 'demostrada' ? 'Demostrada' : 'Por reforzar'} el{' '}
                {diaMesLima(datos.ultima.registrado_en)}
              </strong>{' '}
              ante {datos.ultima.registrado_por}.
              {datos.ultima.resultado === 'por_reforzar'
                ? ` Le faltó: ${datos.ultima.pasos
                    .filter((p) => !p.bien)
                    .map((p) => p.titulo)
                    .join(', ')}.`
                : ' Si guardas otra, vale la nueva.'}
              {datos.ultima.nota === null ? null : ` «${datos.ultima.nota}»`}
            </p>
          )}
          <ol className={estilos.pasos}>
            {pasos.map((p, i) => (
              <li key={p.id}>
                <h3 id={`paso-${p.id}`}>
                  {i + 1}. {p.titulo}
                  {p.critico ? <span className={estilos.critico}> · paso crítico</span> : null}
                </h3>
                <p>{p.detalle}</p>
                <div className={estilos.marcas} role="group" aria-labelledby={`paso-${p.id}`}>
                  {([true, false] as const).map((bien) => (
                    <button
                      key={String(bien)}
                      type="button"
                      data-bien={bien}
                      aria-pressed={marcados[p.id] === bien}
                      disabled={guardando}
                      onClick={() => {
                        setMarcados({ ...marcados, [p.id]: bien });
                      }}
                    >
                      {bien ? 'Lo hizo bien' : 'A reforzar'}
                    </button>
                  ))}
                </div>
                <div role="alert">
                  {p.critico && marcados[p.id] === false ? (
                    <p className={estilos.alto}>
                      <strong>{ALTO_PASO_CRITICO.titulo}</strong> {ALTO_PASO_CRITICO.texto}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {reforzar ? (
            <div className={estilos.nota}>
              <label htmlFor="nota-practica">
                <strong>¿Qué debe mejorar?</strong> <span className={estilos.apoyo}>Opcional</span>
              </label>
              <textarea
                id="nota-practica"
                className="fs-campo__control"
                rows={3}
                maxLength={LARGO_NOTA_PRACTICA}
                aria-describedby="nota-practica-ayuda"
                disabled={guardando}
                value={nota}
                onChange={(e) => {
                  setNota(e.target.value);
                }}
              />
              <small id="nota-practica-ayuda" className={estilos.apoyo}>
                El trabajador lo leerá. {nota.length} de {LARGO_NOTA_PRACTICA}
              </small>
            </div>
          ) : null}
          {fallo === null ? null : <Alerta tono="error">{fallo}</Alerta>}
          <Boton
            tamano="grande"
            disabled={faltan > 0}
            cargando={guardando}
            onClick={() => void guardar()}
          >
            {faltan === 0
              ? 'Guardar práctica'
              : faltan === 1
                ? 'Falta 1 paso'
                : `Faltan ${String(faltan)} pasos`}
          </Boton>
        </>
      )}
    </>
  );
}

function Resultado({
  p,
  titulo,
  alVolver,
}: {
  p: PracticaRegistrada;
  titulo: React.RefObject<HTMLHeadingElement | null>;
  alVolver: () => void;
}) {
  const bien = p.resultado === 'demostrada';
  const { etiqueta, tono } = ESTADOS_PRACTICA[p.resultado];
  return (
    <>
      <section className={estilos.resultado}>
        <Etiqueta tono={tono}>{etiqueta}</Etiqueta>
        <h2 ref={titulo} tabIndex={-1} className={estilos.titulo}>
          {bien ? `${p.nombre} demostró la tarea` : `${p.nombre} debe reforzar`}
        </h2>
        {bien ? (
          <p>Los {p.pasos} pasos, bien hechos. Reconoce su buen trabajo.</p>
        ) : (
          <>
            <p>
              <strong>{p.reforzar.join(', ')}</strong>
            </p>
            <p>
              La próxima práctica es el {p.proxima_en === null ? '' : diaMes(p.proxima_en)}. Hasta
              entonces, acompaña esta tarea.
            </p>
          </>
        )}
      </section>
      <Boton tamano="grande" onClick={alVolver}>
        Ver a los demás
      </Boton>
    </>
  );
}
