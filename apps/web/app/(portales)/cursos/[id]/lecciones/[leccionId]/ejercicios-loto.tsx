'use client';
/**
 * Ejercicios interactivos de LOTO (T-152 #587): encontrar el peligro, ordenar los pasos y decidir
 * viendo la consecuencia. Son de práctica: no cambian la nota. Cada uno se completa al resolverlo,
 * que es su final (RN-PRO-02).
 *
 * La lección es de texto y su título («Ejercicio: …») elige el ejercicio (lib/clase-leccion.ts). Su
 * contenido es el mismo ejercicio escrito: si NOVIT cambia el título, se ve como lectura.
 */
import { useEffect, useRef, useState } from 'react';
import estilos from './ejercicios-loto.module.css';
import { ESCENA_PELIGROS, escenaDecision } from './escenas-loto';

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

interface Punto {
  nombre: string;
  /** Centro y tamaño, en % de la escena. */
  caja: [number, number, number, number];
  peligro: boolean;
  titulo: string;
  texto: string;
}

const PUNTOS: readonly Punto[] = [
  {
    nombre: 'Tablero eléctrico',
    caja: [12.5, 42, 19, 47],
    peligro: true,
    titulo: 'Hay tarjeta, pero no hay candado.',
    texto: 'La tarjeta avisa, pero no impide que alguien suba el interruptor.',
  },
  {
    nombre: 'Válvula de aire',
    caja: [32.5, 46.5, 14, 23],
    peligro: true,
    titulo: 'La llave quedó puesta en el candado.',
    texto: 'Cualquiera puede abrirlo. La llave la tiene solo quien puso el candado.',
  },
  {
    nombre: 'Manómetro',
    caja: [32.5, 17.6, 12, 20],
    peligro: true,
    titulo: 'Todavía hay presión en la línea.',
    texto:
      'Falta liberar la energía acumulada: el aire puede mover el equipo aunque no haya corriente.',
  },
  {
    nombre: 'Carga levantada',
    caja: [63, 36, 19, 29],
    peligro: true,
    titulo: 'La carga quedó suspendida, sin asegurar.',
    texto: 'El peso también es energía. Hay que asegurar lo que pueda caer.',
  },
  {
    nombre: 'Extintor',
    caja: [94, 62, 9, 30],
    peligro: false,
    titulo: 'El extintor está bien.',
    texto: 'Está en su lugar y a la vista. Sigue buscando.',
  },
  {
    nombre: 'Elena, técnica',
    caja: [81.5, 67, 13, 50],
    peligro: false,
    titulo: 'Elena usa su casco y su chaleco.',
    texto: 'Aquí no está el problema. Mira lo que la rodea.',
  },
];
const PELIGROS = PUNTOS.filter((p) => p.peligro).length;

function Peligros({ onFinal }: { onFinal: () => void }) {
  const [tocados, setTocados] = useState<readonly Punto[]>([]);
  const [ultimo, setUltimo] = useState<Punto | null>(null);
  const encontrados = tocados.filter((p) => p.peligro);
  const hallados = encontrados.length;
  const resuelto = hallados === PELIGROS;
  useFinal(resuelto, onFinal);

  return (
    <>
      <h3>Hay 4 peligros antes de empezar el trabajo</h3>
      <p>
        Elena va a cambiar la faja del transportador. Toca en la escena lo que puede causar un
        accidente: cada peligro que encuentres quedará en verde y con su número.
      </p>
      <div className={estilos.escena}>
        <svg
          viewBox="0 0 800 460"
          role="img"
          aria-label="Taller con un tablero eléctrico, una tubería de aire, un transportador, una carga suspendida y una técnica"
          dangerouslySetInnerHTML={{ __html: ESCENA_PELIGROS }}
        />
        {PUNTOS.map((p) => {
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
            >
              {visto && p.peligro ? (
                <span aria-hidden="true">{encontrados.indexOf(p) + 1}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {ultimo ? (
        <Aviso
          tono={ultimo.peligro ? 'bien' : 'neutro'}
          titulo={
            ultimo.peligro ? `✓ Peligro encontrado: ${ultimo.nombre}.` : 'Esto no es un peligro.'
          }
          texto={`${ultimo.titulo} ${ultimo.texto}`}
        />
      ) : (
        <Aviso titulo="Mira con calma." texto="Empieza por donde entra la energía." />
      )}
      {hallados > 0 ? (
        <ol className={estilos.lista} aria-label="Peligros encontrados">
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
        texto={resuelto ? '✓ Encontraste los 4 peligros' : `${hallados} de ${PELIGROS} peligros`}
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

const PASOS = [
  {
    titulo: 'Prepárate',
    texto: 'Identifica todas las energías y avisa al equipo',
    porque: 'Primero identifica las energías y avisa. Si no, podrías olvidar una.',
  },
  {
    titulo: 'Apaga',
    texto: 'Detén el equipo con su parada normal',
    porque: 'Antes de cortar la energía, detén el equipo con su parada normal.',
  },
  {
    titulo: 'Aísla',
    texto: 'Corta cada fuente de energía',
    porque: 'El candado va sobre una fuente ya cortada. Falta aislar.',
  },
  {
    titulo: 'Bloquea y etiqueta',
    texto: 'Pon tu candado y tu tarjeta',
    porque: 'La fuente ya está aislada. Asegúrala antes de seguir, para que nadie la conecte.',
  },
  {
    titulo: 'Libera',
    texto: 'Descarga la energía acumulada',
    porque:
      'Todavía puede quedar presión, un resorte tenso o carga eléctrica. Libérala antes de verificar.',
  },
  {
    titulo: 'Verifica',
    texto: 'Mide e intenta arrancar, con todos lejos',
    porque: 'Falta comprobar que el equipo no arranca.',
  },
] as const;
const MEZCLA = [3, 5, 0, 4, 2, 1] as const;

function Pasos({ onFinal }: { onFinal: () => void }) {
  const [hechos, setHechos] = useState(0);
  const [errores, setErrores] = useState(0);
  const [aviso, setAviso] = useState<{ tono: Tono; titulo: string; texto: string } | null>(null);
  const resuelto = hechos === PASOS.length;
  useFinal(resuelto, onFinal);

  return (
    <>
      <h3>¿Qué haces primero?</h3>
      <p>
        Toca los pasos en el orden correcto. Si te equivocas, verás por qué ese paso no va todavía.
      </p>
      {aviso ? <Aviso {...aviso} /> : <Aviso titulo="Empieza." texto="Elige el primer paso." />}
      <div className={estilos.ordenar}>
        <div className={estilos.opciones}>
          {MEZCLA.map((i) => {
            const p = PASOS[i];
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
                      hechos + 1 === PASOS.length
                        ? 'Recién ahora puedes trabajar.'
                        : 'Sigue con el próximo paso.',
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

interface Opcion {
  texto: string;
  correcta?: boolean;
  /** Qué le pasa al candado en el dibujo. */
  sinCandado?: boolean;
  titulo: string;
  porque: string;
}

const DECISIONES: readonly { pregunta: string; camisa: string; opciones: readonly Opcion[] }[] = [
  {
    pregunta:
      'El candado de Raúl sigue puesto, pero Raúl ya se fue. Producción te pide encender la faja ahora.',
    camisa: '#2F7FA6',
    opciones: [
      {
        texto: 'Corto el candado y enciendo la faja',
        sinCandado: true,
        titulo: 'Raúl estaba detrás de la faja.',
        porque:
          'No se había ido: volvió por una herramienta. Al cortar su candado, le quitaste su única protección.',
      },
      {
        texto: 'Pido que ubiquen a Raúl y aviso al supervisor',
        correcta: true,
        titulo: 'La faja sigue detenida y nadie queda expuesto.',
        porque:
          'Ubican a Raúl, revisan la zona y el supervisor autoriza el retiro especial después de verificar.',
      },
      {
        texto: 'Enciendo desde otro tablero, sin tocar el candado',
        titulo: 'La faja arranca con el candado puesto.',
        porque:
          'Quien confió en ese bloqueo quedó expuesto. El candado se respeta en todas las fuentes.',
      },
    ],
  },
  {
    pregunta: 'Termina tu turno y el trabajo sigue. Llega Elena para reemplazarte.',
    camisa: '#E9722E',
    opciones: [
      {
        texto: 'Le entrego mi llave a Elena y me voy',
        titulo: 'Elena trabaja sin candado propio.',
        porque: 'La llave es personal. Si alguien retira tu candado, nada protege a Elena.',
      },
      {
        texto: 'Retiro mi candado para que ella ponga el suyo',
        sinCandado: true,
        titulo: 'El equipo quedó sin bloqueo por un momento.',
        porque: 'Alguien lo encendió justo en ese momento. Ese vacío es el que hay que evitar.',
      },
      {
        texto: 'Espero a que ponga el suyo y retiro el mío',
        correcta: true,
        titulo: 'El equipo nunca quedó sin bloqueo.',
        porque: 'Elena ya está protegida cuando tú retiras tu candado.',
      },
    ],
  },
];

function Decidir({ onFinal }: { onFinal: () => void }) {
  const [n, setN] = useState(0);
  const [elegida, setElegida] = useState<Opcion | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const seguir = useRef<HTMLButtonElement>(null);
  const actual = DECISIONES[n];
  const mal = elegida !== null && elegida.correcta !== true;
  const ultima = n === DECISIONES.length - 1;
  const resuelto = ultima && elegida?.correcta === true;
  useFinal(resuelto, onFinal);
  useEffect(() => {
    if (elegida) seguir.current?.focus({ preventScroll: true });
  }, [elegida]);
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
          <svg
            viewBox="0 0 800 460"
            role="img"
            aria-label={elegida ? elegida.titulo : 'La faja está detenida y bloqueada'}
            dangerouslySetInnerHTML={{
              __html: escenaDecision({
                mal,
                sinCandado: elegida?.sinCandado === true,
                camisa: actual.camisa,
              }),
            }}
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
        <Aviso titulo="¿Qué haces?" texto="Piensa quién podría estar expuesto." />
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
          texto="✓ Resolviste las 2 decisiones"
          onRepetir={() => {
            ir(0);
          }}
        />
      ) : null}
    </>
  );
}

const EJERCICIOS = { peligros: Peligros, pasos: Pasos, decidir: Decidir };

export function EjercicioLoto({
  ejercicio,
  onFinal,
}: {
  ejercicio: keyof typeof EJERCICIOS;
  onFinal: () => void;
}) {
  const Componente = EJERCICIOS[ejercicio];
  return (
    <article className={estilos.ejercicio}>
      <Componente onFinal={onFinal} />
      <p className={estilos.nota}>Este ejercicio es de práctica: no cambia tu nota.</p>
    </article>
  );
}
