'use client';
import { LIMITES_REPASO, MENSAJES_REPASO, PLAZOS_REPASO, PREGUNTAS_REPASO } from '@novit/reglas';
import { Alerta, Boton, Icono, Ventana } from '@novit/ui';
import { type ReactNode, type SubmitEvent, useId, useState } from 'react';
import { Interruptor } from '../plantillas-correo/interruptor';
import { ErrorApi } from '../usuarios/api';
import {
  type AlcanceRepaso,
  type ConfiguracionRepaso,
  guardarConfiguracion,
  usarGeneral,
  type ValoresRepaso,
} from './api';
import { CalendarioRepasos, CelularRepaso } from './vista-repaso';
import estilos from './repasos.module.css';

const ALCANCES: readonly { valor: AlcanceRepaso; texto: string }[] = [
  { valor: 'todos', texto: 'Todos' },
  { valor: 'alto_riesgo', texto: 'Solo alto riesgo' },
  { valor: 'elegidos', texto: 'Los que elija' },
];

const valoresDe = (c: ConfiguracionRepaso): ValoresRepaso => ({
  activo: c.activo,
  dias: c.dias,
  preguntas: c.preguntas,
  alcance: c.alcance,
  curso_ids: c.curso_ids,
  plazo_dias: c.plazo_dias,
  avisar_correo: c.avisar_correo,
});

/** Lo que se guarda: sin cursos si el alcance no es «Los que elija». */
const normal = (v: ValoresRepaso): ValoresRepaso => ({
  ...v,
  curso_ids: v.alcance === 'elegidos' ? [...v.curso_ids].sort() : [],
});

const mensajeDe = (e: unknown) =>
  e instanceof ErrorApi
    ? (e.campos[0]?.mensaje ?? e.message)
    : 'No pudimos guardar los cambios. Inténtalo de nuevo.';

export function ConfiguracionRepasos({ inicial }: { inicial: ConfiguracionRepaso }) {
  const [guardada, setGuardada] = useState(inicial);
  const [v, setV] = useState<ValoresRepaso>(() => valoresDe(inicial));
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [preguntando, setPreguntando] = useState(false);
  const cambios = JSON.stringify(normal(v)) !== JSON.stringify(normal(valoresDe(guardada)));

  const cambiar = (parte: Partial<ValoresRepaso>) => {
    setV({ ...v, ...parte });
    setAviso(null);
  };

  async function enviar(pedido: () => Promise<ConfiguracionRepaso>, exito: string) {
    setOcupado(true);
    setAviso(null);
    try {
      const r = await pedido();
      setGuardada(r);
      setV(valoresDe(r));
      setAviso({ tono: 'exito', texto: exito });
    } catch (e) {
      setAviso({ tono: 'error', texto: mensajeDe(e) });
    } finally {
      setOcupado(false);
      setPreguntando(false);
    }
  }

  function guardar() {
    if (v.alcance === 'elegidos' && v.curso_ids.length === 0) {
      setAviso({ tono: 'error', texto: MENSAJES_REPASO.cursos });
      return;
    }
    void enviar(
      () => guardarConfiguracion(normal(v)),
      'Guardado. Vale para los repasos que aún no se crean.',
    );
  }

  return (
    <div className={estilos.configuracion}>
      <Origen
        c={guardada}
        alVolver={() => {
          setPreguntando(true);
        }}
      />
      <div className={estilos.dos}>
        <section className={estilos.panel} aria-label="Configuración del repaso">
          <Fila titulo="Repaso activado" ayuda="Al desactivarlo, no se crean repasos nuevos.">
            <Interruptor
              encendido={v.activo}
              etiqueta="Repaso activado"
              alCambiar={() => {
                cambiar({ activo: !v.activo });
              }}
            />
          </Fila>
          <div className={estilos.opciones} inert={!v.activo} data-apagado={!v.activo || undefined}>
            <Dias
              dias={v.dias}
              alCambiar={(dias) => {
                cambiar({ dias });
              }}
            />
            <Fila
              titulo="Preguntas por repaso"
              ayuda="Salen del banco del curso, distintas cada vez."
              debajo
            >
              <Botones
                etiqueta="Preguntas por repaso"
                opciones={PREGUNTAS_REPASO.map((n) => ({ valor: n, texto: String(n) }))}
                valor={v.preguntas}
                alElegir={(preguntas) => {
                  cambiar({ preguntas });
                }}
              />
            </Fila>
            <Fila titulo="Cursos con repaso" ayuda="Solo cuentan los cursos aprobados." debajo>
              <Botones
                etiqueta="Cursos con repaso"
                opciones={ALCANCES}
                valor={v.alcance}
                alElegir={(alcance) => {
                  cambiar({ alcance });
                }}
              />
              {v.alcance === 'todos' ? null : (
                <Cursos
                  cursos={guardada.cursos}
                  valores={v}
                  alCambiar={(curso_ids) => {
                    cambiar({ curso_ids });
                  }}
                />
              )}
            </Fila>
            <Fila
              titulo="Plazo para responder"
              ayuda="Pasado el plazo, el repaso se cierra como «no respondido»."
              debajo
            >
              <Botones
                etiqueta="Plazo para responder"
                opciones={PLAZOS_REPASO.map((n) => ({ valor: n, texto: `${String(n)} días` }))}
                valor={v.plazo_dias}
                alElegir={(plazo_dias) => {
                  cambiar({ plazo_dias });
                }}
              />
            </Fila>
            <Fila
              titulo="Avisar por correo"
              ayuda="El texto se edita en «Plantillas de correo». En la campana avisa siempre."
            >
              <Interruptor
                encendido={v.avisar_correo}
                etiqueta="Avisar por correo"
                alCambiar={() => {
                  cambiar({ avisar_correo: !v.avisar_correo });
                }}
              />
            </Fila>
          </div>
          <div className={estilos.guardar}>
            {aviso === null ? null : <Alerta tono={aviso.tono}>{aviso.texto}</Alerta>}
            <div className={estilos.botones}>
              <Boton onClick={guardar} cargando={ocupado && !preguntando} disabled={!cambios}>
                Guardar cambios
              </Boton>
              {cambios ? (
                <Boton
                  variante="secundario"
                  disabled={ocupado}
                  onClick={() => {
                    setV(valoresDe(guardada));
                    setAviso(null);
                  }}
                >
                  Descartar
                </Boton>
              ) : null}
            </div>
          </div>
        </section>
        <CelularRepaso valores={v} />
      </div>
      <CalendarioRepasos valores={v} />
      <Ventana
        abierta={preguntando}
        titulo="¿Volver a la configuración general?"
        descripcion="Tu empresa dejará la suya y seguirá la de tu aseguradora, también cuando cambie."
        alCerrar={() => {
          setPreguntando(false);
        }}
        acciones={
          <>
            <Boton
              variante="secundario"
              onClick={() => {
                setPreguntando(false);
              }}
            >
              Cancelar
            </Boton>
            <Boton
              cargando={ocupado}
              onClick={() => void enviar(usarGeneral, 'Tu empresa sigue la configuración general.')}
            >
              Usar la general
            </Boton>
          </>
        }
      />
    </div>
  );
}

/** De quién es lo que se ve (RN-RPS-01). */
function Origen({ c, alVolver }: { c: ConfiguracionRepaso; alVolver: () => void }) {
  if (c.general) {
    const n = c.empresas_con_propia;
    return (
      <p className={estilos.origen}>
        <Icono nombre="info" tamano={20} />
        <span>
          <strong>Configuración general.</strong> Vale para todas las empresas
          {n === 0
            ? '. Cada una puede ajustar la suya.'
            : `, menos ${n === 1 ? '1 que tiene' : `${String(n)} que tienen`} la suya.`}
        </span>
      </p>
    );
  }
  return c.origen === 'empresa' ? (
    <p className={estilos.origen}>
      <Icono nombre="info" tamano={20} />
      <span>
        <strong>Tu empresa tiene su propia configuración.</strong>
      </span>
      <Boton variante="secundario" onClick={alVolver}>
        Usar la general
      </Boton>
    </p>
  ) : (
    <p className={estilos.origen}>
      <Icono nombre="info" tamano={20} />
      <span>
        <strong>Tu empresa sigue la configuración general.</strong> Si la cambias aquí, tu empresa
        tendrá la suya.
      </span>
    </p>
  );
}

function Fila({
  titulo,
  ayuda,
  debajo = false,
  children,
}: {
  titulo: string;
  ayuda: string;
  /** El control ocupa su propia línea. */
  debajo?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={estilos.fila} data-debajo={debajo || undefined}>
      <div>
        <strong>{titulo}</strong>
        <small>{ayuda}</small>
      </div>
      {children}
    </div>
  );
}

function Botones<T extends string | number>({
  etiqueta,
  opciones,
  valor,
  alElegir,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T;
  alElegir: (v: T) => void;
}) {
  return (
    <div className={estilos.grupo} role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === valor}
          onClick={() => {
            alElegir(o.valor);
          }}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

function Dias({ dias, alCambiar }: { dias: number[]; alCambiar: (dias: number[]) => void }) {
  const id = useId();
  const [nuevo, setNuevo] = useState('');
  const [error, setError] = useState<string | null>(null);

  function agregar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const n = Number(nuevo);
    if (nuevo.trim() === '' || !Number.isInteger(n) || n < 1 || n > LIMITES_REPASO.diasMaximo) {
      setError('Escribe un número de 1 a 365.');
    } else if (dias.includes(n)) {
      setError(MENSAJES_REPASO.diasRepetidos);
    } else {
      alCambiar([...dias, n].sort((a, b) => a - b));
      setNuevo('');
      setError(null);
    }
  }

  return (
    <Fila
      titulo="Días después de aprobar"
      ayuda="De 1 a 5 repasos, entre 1 y 365 días. Si vuelve a aprobar, se cuenta desde la fecha más reciente."
      debajo
    >
      <div className={estilos.grupo}>
        {dias.map((d) => (
          <span key={d} className={estilos.dia}>
            {d === 1 ? '1 día' : `${String(d)} días`}
            <button
              type="button"
              aria-label={`Quitar ${d === 1 ? '1 día' : `${String(d)} días`}`}
              onClick={() => {
                if (dias.length === 1) {
                  setError(
                    'Debe quedar al menos un repaso. Para no enviar ninguno, desactívalo arriba.',
                  );
                  return;
                }
                setError(null);
                alCambiar(dias.filter((x) => x !== d));
              }}
            >
              <Icono nombre="cerrar" tamano={16} />
            </button>
          </span>
        ))}
        {dias.length < LIMITES_REPASO.repasosMaximo ? (
          <form className={estilos.nuevoDia} onSubmit={agregar} noValidate>
            <input
              className="fs-campo__control"
              inputMode="numeric"
              placeholder="Días"
              aria-label="Días del nuevo repaso"
              aria-invalid={error !== null || undefined}
              aria-describedby={error === null ? undefined : id}
              value={nuevo}
              onChange={(e) => {
                setNuevo(e.target.value);
              }}
            />
            <Boton type="submit" variante="secundario">
              Agregar
            </Boton>
          </form>
        ) : null}
      </div>
      {error === null ? null : (
        <p id={id} role="alert" className={estilos.error}>
          {error}
        </p>
      )}
    </Fila>
  );
}

function Cursos({
  cursos,
  valores,
  alCambiar,
}: {
  cursos: ConfiguracionRepaso['cursos'];
  valores: ValoresRepaso;
  alCambiar: (ids: string[]) => void;
}) {
  if (valores.alcance === 'alto_riesgo') {
    const riesgo = cursos.filter((c) => c.alto_riesgo);
    return (
      <p className={estilos.apoyo}>
        {riesgo.length === 0
          ? 'Hoy ningún curso está marcado como de alto riesgo.'
          : `${String(riesgo.length)} de ${String(cursos.length)} cursos: ${riesgo.map((c) => c.titulo).join(', ')}.`}
      </p>
    );
  }
  const elegidos = new Set(valores.curso_ids);
  return (
    <fieldset className={estilos.cursos}>
      <legend>
        {elegidos.size === 1 ? '1 curso elegido' : `${String(elegidos.size)} cursos elegidos`}
      </legend>
      {cursos.map((c) => (
        <label key={c.id}>
          <input
            type="checkbox"
            checked={elegidos.has(c.id)}
            onChange={(e) => {
              alCambiar(
                e.target.checked
                  ? [...valores.curso_ids, c.id]
                  : valores.curso_ids.filter((x) => x !== c.id),
              );
            }}
          />
          <span>
            {c.titulo}
            {c.alto_riesgo ? <small> · alto riesgo</small> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
