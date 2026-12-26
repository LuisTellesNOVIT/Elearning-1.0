'use client';
/**
 * Repaso del trabajador (T-160 #601; aprobado por NOVIT el 25/12/2026 con una muestra): una pregunta a
 * la vez, con la corrección al momento y un enlace a las lecturas del curso si falló. No cambia la nota
 * (RN-RPS-06). Se puede dejar a medias: sigue en la primera sin responder.
 */
import { Alerta, Boton, Cargando, Icono, Silueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import { tituloLimpio } from '../../../../lib/clase-leccion';
import { rutaLeccion } from '../../../../lib/cursos';
import {
  abrirRepaso,
  type PreguntaRepaso,
  type Repaso,
  responderRepaso,
} from '../../../../lib/repasos';
import estilos from './repaso.module.css';

export function PantallaRepaso({ id }: { id: string }) {
  return (
    <PortalConSesion portal="trabajador" titulo="Repaso">
      {() => <ContenidoRepaso id={id} />}
    </PortalConSesion>
  );
}

const primeraSinResponder = (r: Repaso) => {
  const i = r.preguntas.findIndex((p) => p.correccion === null);
  return i === -1 ? r.preguntas.length : i;
};

export function ContenidoRepaso({ id }: { id: string }) {
  const [repaso, setRepaso] = useState<Repaso | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actual, setActual] = useState(0);

  useEffect(() => {
    let vigente = true;
    void abrirRepaso(id).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setRepaso(r.datos);
        setActual(primeraSinResponder(r.datos));
      } else {
        setError(r.estado === 404 ? 'Este repaso no existe o no es tuyo.' : r.error.mensaje);
      }
    });
    return () => {
      vigente = false;
    };
  }, [id]);

  if (error !== null) {
    return (
      <div className={estilos.pantalla}>
        <Alerta tono="advertencia">{error}</Alerta>
        <Link href="/inicio">Ir a Inicio</Link>
      </div>
    );
  }
  if (repaso === null) {
    return (
      <Cargando texto="Abriendo tu repaso…" className={estilos.pantalla}>
        <Silueta ancho="40%" alto={24} />
        <Silueta forma="tarjeta" alto={280} />
      </Cargando>
    );
  }
  const pregunta = repaso.estado === 'no_respondido' ? undefined : repaso.preguntas[actual];
  if (pregunta === undefined) return <Final repaso={repaso} />;
  return (
    <Pregunta
      key={pregunta.pregunta_id}
      repaso={repaso}
      pregunta={pregunta}
      numero={actual + 1}
      alResponder={setRepaso}
      alSeguir={() => {
        setActual(actual + 1);
      }}
    />
  );
}

function Pregunta({
  repaso,
  pregunta,
  numero,
  alResponder,
  alSeguir,
}: {
  repaso: Repaso;
  pregunta: PreguntaRepaso;
  numero: number;
  alResponder: (r: Repaso) => void;
  alSeguir: () => void;
}) {
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const varias = pregunta.tipo === 'multiple';
  const { correccion } = pregunta;
  const total = repaso.preguntas.length;

  // Al pasar a la siguiente, el lector de pantalla empieza por la pregunta nueva.
  useEffect(() => {
    if (numero > 1) titulo.current?.focus();
  }, [numero]);

  async function responder(alternativas: string[]) {
    if (enviando) return;
    setEnviando(true);
    setError(null);
    const r = await responderRepaso(repaso.id, {
      pregunta_id: pregunta.pregunta_id,
      alternativas,
    });
    if (r.ok) alResponder(r.datos);
    else {
      setError(r.error.mensaje);
      setMarcadas(varias ? alternativas : []);
    }
    setEnviando(false);
  }

  function tocar(id: string) {
    if (varias) {
      setMarcadas(marcadas.includes(id) ? marcadas.filter((m) => m !== id) : [...marcadas, id]);
      return;
    }
    // Con una sola correcta, tocar es responder: un paso menos en el celular.
    setMarcadas([id]);
    void responder([id]);
  }

  return (
    <section className={estilos.pantalla} aria-labelledby="pregunta-repaso">
      <p className={estilos.paso}>
        <span>
          Repaso · {numero} de {total}
        </span>
      </p>
      <div className={estilos.tarjeta}>
        <h2 id="pregunta-repaso" ref={titulo} tabIndex={-1} className={estilos.enunciado}>
          {pregunta.enunciado}
        </h2>
        {varias && correccion === null ? (
          <p className={estilos.apoyo}>Puede haber más de una respuesta. Marca y confirma.</p>
        ) : null}
        <ul className={estilos.opciones}>
          {pregunta.alternativas.map((a) => {
            const elegida = (correccion?.marcadas ?? marcadas).includes(a.id);
            const buena = correccion?.correctas.includes(a.id) ?? false;
            const estado = correccion === null ? null : buena ? 'buena' : elegida ? 'mala' : 'otra';
            return (
              <li key={a.id}>
                <button
                  type="button"
                  className={estilos.opcion}
                  data-estado={estado ?? undefined}
                  aria-pressed={elegida}
                  aria-disabled={correccion !== null || enviando || undefined}
                  onClick={() => {
                    if (correccion === null && !enviando) tocar(a.id);
                  }}
                >
                  <span>{a.texto}</span>
                  {estado === 'buena' ? (
                    <span className={estilos.marca}>
                      <Icono nombre="exito" tamano={20} /> Correcta
                    </span>
                  ) : estado === 'mala' ? (
                    <span className={estilos.marca}>
                      <Icono nombre="error" tamano={20} /> Tu respuesta
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        {varias && correccion === null ? (
          <Boton
            tamano="grande"
            disabled={marcadas.length === 0}
            cargando={enviando}
            onClick={() => void responder(marcadas)}
          >
            Confirmar respuesta
          </Boton>
        ) : null}
        {error === null ? null : <Alerta tono="error">{error}</Alerta>}
        <div role="status" className={estilos.estado}>
          {correccion === null ? null : (
            <div
              className={estilos.correccion}
              data-tono={correccion.correcta ? 'exito' : 'advertencia'}
            >
              <strong>{correccion.correcta ? '¡Correcto!' : 'No era esa.'}</strong>
              {correccion.explicacion ? <p>{correccion.explicacion}</p> : null}
              {correccion.correcta ? null : <Lecturas repaso={repaso} />}
            </div>
          )}
        </div>
        {correccion === null ? null : (
          <Boton tamano="grande" onClick={alSeguir}>
            {numero < total ? 'Siguiente pregunta' : 'Terminar repaso'}
          </Boton>
        )}
      </div>
      <p className={estilos.apoyo}>{repaso.curso.titulo} · no cambia tu nota</p>
    </section>
  );
}

function Lecturas({ repaso }: { repaso: Repaso }) {
  if (repaso.lecturas.length === 0) return null;
  return (
    <>
      <p>Repásalo en la lectura del curso:</p>
      <ul className={estilos.lecturas}>
        {repaso.lecturas.map((l) => (
          <li key={l.id}>
            <Link href={rutaLeccion(repaso.curso.id, l.id)}>{tituloLimpio(l.titulo)}</Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Final({ repaso }: { repaso: Repaso }) {
  const buenas = repaso.preguntas.filter((p) => p.correccion?.correcta).length;
  const total = repaso.preguntas.length;
  const cerrado = repaso.estado === 'no_respondido';
  return (
    <section className={estilos.pantalla} aria-labelledby="final-repaso">
      <div className={estilos.tarjeta}>
        <span className={estilos.iconoFinal} data-cerrado={cerrado || undefined} aria-hidden="true">
          <Icono nombre={cerrado ? 'reloj' : 'check'} tamano={30} />
        </span>
        <h2 id="final-repaso" className={estilos.enunciado}>
          {cerrado ? 'El plazo de este repaso terminó' : 'Terminaste tu repaso'}
        </h2>
        <p>
          {cerrado
            ? `No pasa nada: tu nota y tu certificado de ${repaso.curso.titulo} siguen igual.`
            : `Recordaste ${String(buenas)} de ${String(total)} de ${repaso.curso.titulo}. Tu nota y tu certificado siguen igual.`}
        </p>
        {!cerrado && buenas < total ? <Lecturas repaso={repaso} /> : null}
        <Link href="/inicio" className="fs-boton fs-boton--primario fs-boton--grande">
          Volver a Inicio
        </Link>
      </div>
    </section>
  );
}
