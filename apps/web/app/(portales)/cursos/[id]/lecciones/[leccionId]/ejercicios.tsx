'use client';
/**
 * Ejercicios interactivos (T-152 #587, T-155 #592): encontrar el peligro, ordenar los pasos y decidir
 * viendo la consecuencia. Son de práctica: no cambian la nota. Cada uno se completa al resolverlo,
 * que es su final (RN-PRO-02).
 *
 * La lección es de texto y su título («Ejercicio: …») elige el ejercicio (lib/clase-leccion.ts). Sus
 * datos y dibujos están en `public/ejercicios/<código del curso>/`. El contenido de la lección es el
 * mismo ejercicio escrito: se muestra si el curso no tiene datos o no se pudieron cargar.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { claveEjercicio } from '../../../../../../lib/clase-leccion';
import {
  cargarEjercicios,
  type EjerciciosCurso,
  mezclar,
  type Opcion,
  type Punto,
} from '../../../../../../lib/ejercicios';
import { useMarca } from '../../../../../../components/marca';
import { LeccionTexto } from './contenidos';
import estilos from './ejercicios.module.css';

type Tono = 'mal' | 'bien' | 'neutro' | undefined;

function Aviso({ tono, titulo, texto }: { tono?: Tono; titulo: string; texto: string }) {
  const caja = useRef<HTMLParagraphElement>(null);
  // En celular la explicación puede quedar fuera de la vista o bajo la barra fija de la lección.
  useEffect(() => {
    if (tono) caja.current?.scrollIntoView({ block: 'nearest' });
  }, [tono, titulo, texto]);
  return (
    <p ref={caja} role="status" className={estilos.aviso} data-tono={tono}>
      <strong>{titulo}</strong> {texto}
    </p>
  );
}

function Pie({ texto, onRepetir }: { texto: string; onRepetir: (() => void) | null }) {
  return (
    <div className={estilos.pie}>
      <strong>{texto}</strong>
      {onRepetir ? (
        <button type="button" className="fs-boton fs-boton--secundario" onClick={onRepetir}>
          Repetir el ejercicio
        </button>
      ) : null}
    </div>
  );
}

/** Avisa una sola vez que el ejercicio se resolvió. */
function useFinal(resuelto: boolean, onFinal: () => void) {
  const avisado = useRef(false);
  useEffect(() => {
    if (!resuelto || avisado.current) return;
    avisado.current = true;
    onFinal();
  }, [resuelto, onFinal]);
}

interface Propiedades<K extends 'peligros' | 'pasos' | 'decidir'> {
  datos: EjerciciosCurso[K];
  ruta: (archivo: string) => string;
  onFinal: () => void;
}

/** En una IAFAS lo que se busca es un riesgo para la salud (T-173 #626). */
function useRiesgo(): (texto: string) => string {
  const { tipo } = useMarca();
  return (texto) =>
    tipo === 'iafas'
      ? texto.replaceAll('peligro', 'riesgo').replaceAll('Peligro', 'Riesgo')
      : texto;
}

function Peligros({ datos, ruta, onFinal }: Propiedades<'peligros'>) {
  const riesgo = useRiesgo();
  const total = datos.puntos.filter((p) => p.peligro).length;
  const [tocados, setTocados] = useState<readonly Punto[]>([]);
  const [ultimo, setUltimo] = useState<Punto | null>(null);
  const encontrados = tocados.filter((p) => p.peligro);
  const hallados = encontrados.length;
  const resuelto = hallados === total;
  useFinal(resuelto, onFinal);

  return (
    <>
      <h3>{riesgo(datos.titulo)}</h3>
      <p>
        {datos.intro}{' '}
        {riesgo(
          'Toca en la escena cada peligro: el que encuentres quedará en verde y con su número.',
        )}
      </p>
      <div className={estilos.escena}>
        {/* eslint-disable-next-line @next/next/no-img-element -- dibujo propio, ya liviano */}
        <img src={ruta(datos.imagen)} alt={datos.alt} />
        {datos.puntos.map((p) => {
          const [x, y, ancho, alto] = p.caja;
          const visto = tocados.includes(p);
          return (
            <button
              key={p.nombre}
              type="button"
              aria-label={p.nombre}
              aria-pressed={visto}
              data-tono={visto ? (p.peligro ? 'bien' : 'neutro') : undefined}
              style={{ left: `${x}%`, top: `${y}%`, width: `${ancho}%`, height: `${alto}%` }}
              onClick={() => {
                setUltimo(p);
                if (!visto) setTocados([...tocados, p]);
              }}
            />
          );
        })}
        {/* Los números van encima de todas las zonas: en 360 px dos zonas vecinas se pisan. */}
        {encontrados.map((p, i) => {
          const [x, y, ancho, alto] = p.caja;
          return (
            <div
              key={p.nombre}
              className={estilos.marca}
              aria-hidden="true"
              style={{ left: `${x}%`, top: `${y}%`, width: `${ancho}%`, height: `${alto}%` }}
            >
              <span>{i + 1}</span>
            </div>
          );
        })}
      </div>
      {ultimo ? (
        <Aviso
          tono={ultimo.peligro ? 'bien' : 'neutro'}
          titulo={
            ultimo.peligro
              ? `${riesgo('✓ Peligro encontrado')}: ${ultimo.nombre}.`
              : riesgo('Esto no es un peligro.')
          }
          texto={`${ultimo.titulo} ${ultimo.texto}`}
        />
      ) : (
        <Aviso titulo="Mira con calma." texto={datos.pista} />
      )}
      {hallados > 0 ? (
        <ol className={estilos.lista} aria-label={riesgo('Peligros encontrados')}>
          {encontrados.map((p) => (
            <li key={p.nombre}>
              <div>
                <strong>{p.nombre}.</strong> {p.titulo} <span>{p.texto}</span>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      <Pie
        texto={
          resuelto
            ? riesgo(`✓ Encontraste los ${String(total)} peligros`)
            : riesgo(`${hallados} de ${total} peligros`)
        }
        onRepetir={
          resuelto
            ? () => {
                setTocados([]);
                setUltimo(null);
              }
            : null
        }
      />
    </>
  );
}

function Pasos({ datos, onFinal }: Propiedades<'pasos'>) {
  const PASOS = datos.pasos;
  const orden = useMemo(() => mezclar(PASOS.length), [PASOS.length]);
  const [hechos, setHechos] = useState(0);
  const [errores, setErrores] = useState(0);
  const [aviso, setAviso] = useState<{ tono: Tono; titulo: string; texto: string } | null>(null);
  const resuelto = hechos === PASOS.length;
  useFinal(resuelto, onFinal);

  return (
    <>
      <h3>{datos.titulo}</h3>
      <p>
        {datos.intro} Toca los pasos en el orden correcto. Si te equivocas, verás por qué ese paso
        no va todavía.
      </p>
      {aviso ? <Aviso {...aviso} /> : <Aviso titulo="Empieza." texto="Elige el primer paso." />}
      <div className={estilos.ordenar}>
        <div className={estilos.opciones}>
          {orden.map((i) => {
            const p = PASOS[i];
            if (!p) return null;
            return (
              <button
                key={p.titulo}
                type="button"
                disabled={i < hechos}
                onClick={() => {
                  if (i !== hechos) {
                    setErrores(errores + 1);
                    setAviso({
                      tono: 'mal',
                      titulo: 'Todavía no.',
                      texto: PASOS[hechos]?.porque ?? '',
                    });
                    return;
                  }
                  setHechos(hechos + 1);
                  setAviso({
                    tono: 'bien',
                    titulo: `${p.titulo}: correcto.`,
                    texto:
                      hechos + 1 === PASOS.length ? datos.cierre : 'Sigue con el próximo paso.',
                  });
                }}
              >
                <strong>{p.titulo}</strong>
                <span>{p.texto}</span>
              </button>
            );
          })}
        </div>
        <ol className={estilos.riel} aria-label="Tu orden">
          {PASOS.map((p, i) => (
            <li key={p.titulo} data-hecho={i < hechos || undefined}>
              <span aria-hidden="true">{i < hechos ? '✓' : i + 1}</span>
              {i < hechos ? p.titulo : `Paso ${i + 1}`}
            </li>
          ))}
        </ol>
      </div>
      <Pie
        texto={
          !resuelto
            ? `${hechos} de ${PASOS.length} pasos`
            : errores === 0
              ? '✓ Lo lograste al primer intento'
              : `✓ Lo lograste con ${errores} ${errores === 1 ? 'error' : 'errores'}`
        }
        onRepetir={
          resuelto
            ? () => {
                setHechos(0);
                setErrores(0);
                setAviso(null);
              }
            : null
        }
      />
    </>
  );
}

function Decidir({ datos, ruta, onFinal }: Propiedades<'decidir'>) {
  const DECISIONES = datos.decisiones;
  const [n, setN] = useState(0);
  const [elegida, setElegida] = useState<Opcion | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const seguir = useRef<HTMLButtonElement>(null);
  const actual = DECISIONES[n];
  const mal = elegida !== null && !elegida.correcta;
  const ultima = n === DECISIONES.length - 1;
  const resuelto = ultima && elegida?.correcta === true;
  useFinal(resuelto, onFinal);
  useEffect(() => {
    if (elegida) seguir.current?.focus({ preventScroll: true });
  }, [elegida]);
  // Las consecuencias se piden antes, para que el dibujo cambie al instante.
  useEffect(() => {
    for (const o of actual?.opciones ?? []) new Image().src = ruta(o.imagen);
  }, [actual, ruta]);
  if (!actual) return null;

  const ir = (destino: number) => {
    setElegida(null);
    setN(destino);
    titulo.current?.focus();
  };

  return (
    <>
      <p className={estilos.numero}>
        Decisión {n + 1} de {DECISIONES.length}
      </p>
      <h3 ref={titulo} tabIndex={-1}>
        {actual.pregunta}
      </h3>
      <div className={estilos.decidir}>
        <div className={estilos.escena} data-sacude={mal || undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element -- dibujo propio, ya liviano */}
          <img
            src={ruta(elegida ? elegida.imagen : actual.imagen)}
            alt={elegida ? elegida.titulo : actual.alt}
          />
        </div>
        <div className={estilos.opciones}>
          {actual.opciones.map((o) => (
            <button
              key={o.texto}
              type="button"
              aria-pressed={elegida === o}
              disabled={elegida !== null}
              data-tono={elegida !== o ? undefined : o.correcta ? 'bien' : 'mal'}
              onClick={() => {
                setElegida(o);
              }}
            >
              {o.texto}
            </button>
          ))}
        </div>
      </div>
      {elegida ? (
        <Aviso tono={mal ? 'mal' : 'bien'} titulo={elegida.titulo} texto={elegida.porque} />
      ) : (
        <Aviso titulo="¿Qué haces?" texto="Piensa en lo que puede pasar después." />
      )}
      {elegida && !resuelto ? (
        <button
          ref={seguir}
          type="button"
          className="fs-boton fs-boton--primario"
          onClick={() => {
            ir(mal ? n : n + 1);
          }}
        >
          {mal ? 'Volver a decidir' : 'Siguiente decisión →'}
        </button>
      ) : null}
      {resuelto ? (
        <Pie
          texto={`✓ Resolviste las ${String(DECISIONES.length)} decisiones`}
          onRepetir={() => {
            ir(0);
          }}
        />
      ) : null}
    </>
  );
}

export function Ejercicio({
  codigo,
  ejercicio,
  html,
  onFinal,
}: {
  codigo: string;
  ejercicio: claveEjercicio;
  /** El ejercicio escrito. */
  html: string;
  onFinal: () => void;
}) {
  const [datos, setDatos] = useState<EjerciciosCurso | 'cargando' | null>('cargando');
  useEffect(() => {
    let vigente = true;
    void cargarEjercicios(codigo).then((d) => {
      if (vigente) setDatos(d);
    });
    return () => {
      vigente = false;
    };
  }, [codigo]);
  const ruta = useMemo(() => (archivo: string) => `/ejercicios/${codigo}/${archivo}`, [codigo]);

  if (datos === 'cargando') {
    return (
      <p role="status" className={estilos.ejercicio}>
        Cargando el ejercicio…
      </p>
    );
  }
  if (datos === null) return <LeccionTexto html={html} onFinal={onFinal} />;
  return (
    <article className={estilos.ejercicio}>
      {ejercicio === 'peligros' ? (
        <Peligros datos={datos.peligros} ruta={ruta} onFinal={onFinal} />
      ) : ejercicio === 'pasos' ? (
        <Pasos datos={datos.pasos} ruta={ruta} onFinal={onFinal} />
      ) : (
        <Decidir datos={datos.decidir} ruta={ruta} onFinal={onFinal} />
      )}
      <p className={estilos.nota}>Este ejercicio es de práctica: no cambia tu nota.</p>
    </article>
  );
}
