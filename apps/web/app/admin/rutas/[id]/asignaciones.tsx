'use client';
/**
 * Asignaciones de la ruta (HU-A07, #80; RN-RUT-02, P-110 #209, P-111 #210, P-143 #276): a un
 * puesto, área, sede o persona, con plazo opcional en días. La matrícula se hace en cola: la fila
 * dice «En cola» hasta que termina y después cuántas matrículas creó y a quiénes omitió, con el
 * motivo. «Quitar» deja de matricular a quienes lleguen después y no cierra matrículas.
 */
import { Alerta, Boton, CampoSeleccion, CampoTexto, Cargando, Silueta } from '@novit/ui';
import { type SubmitEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { Referencia } from '../../usuarios/api';
import {
  type Asignacion,
  asignarRuta,
  buscarTrabajadores,
  ErrorApi,
  listarAreas,
  listarAsignaciones,
  listarPuestos,
  listarSedes,
  plural,
  quitarAsignacion,
  type Ruta,
  TIPOS_ASIGNACION,
  type TipoAsignacion,
} from '../api';
import estilos from '../rutas.module.css';
import { useTexto } from '../../../../components/marca';

const OPCIONES_TIPO = (Object.keys(TIPOS_ASIGNACION) as TipoAsignacion[]).map((t) => ({
  valor: t,
  etiqueta: TIPOS_ASIGNACION[t],
}));

/** Cada cuánto se vuelve a mirar una asignación en cola. */
const ESPERA_COLA_MS = 1500;

export function Asignaciones({ ruta }: { ruta: Ruta }) {
  const tx = useTexto();
  const [lista, setLista] = useState<Asignacion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [quitando, setQuitando] = useState<string | null>(null);
  const vigente = useRef(true);

  const cargar = useCallback(async () => {
    try {
      const r = await listarAsignaciones(ruta.id);
      if (vigente.current) setLista(r.datos);
    } catch (e) {
      if (vigente.current) {
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar las asignaciones.');
      }
    }
  }, [ruta.id]);

  useEffect(() => {
    vigente.current = true;
    const t = window.setTimeout(() => void cargar(), 0);
    return () => {
      vigente.current = false;
      window.clearTimeout(t);
    };
  }, [cargar, ruta.estado, ruta.actualizado_en]);

  // Mientras alguna esté en cola, se vuelve a mirar.
  const enCola = lista?.some((a) => a.proceso === 'en_cola') ?? false;
  useEffect(() => {
    if (!enCola) return;
    const t = window.setTimeout(() => void cargar(), ESPERA_COLA_MS);
    return () => {
      window.clearTimeout(t);
    };
  }, [enCola, lista, cargar]);

  async function quitar(a: Asignacion) {
    setQuitando(a.id);
    setAviso(null);
    try {
      await quitarAsignacion(ruta.id, a.id);
      setAviso(
        `Se quitó la asignación a ${a.objetivo.nombre}. Sus matrículas siguen igual y ya no se matricula a quienes lleguen después.`,
      );
      await cargar();
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos quitar la asignación.');
    } finally {
      setQuitando(null);
    }
  }

  return (
    <section aria-labelledby="titulo-asignaciones" className={estilos.bloque}>
      <h3 id="titulo-asignaciones" className={estilos.subtitulo}>
        Asignaciones
      </h3>
      <div aria-live="polite">{aviso ? <Alerta tono="exito">{aviso}</Alerta> : null}</div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      {ruta.estado === 'activa' ? (
        <FormularioAsignacion
          ruta={ruta}
          alAsignar={(a) => {
            setAviso(
              tx(
                `Ruta asignada a ${a.objetivo.nombre}. Matriculamos a sus trabajadores en unos momentos.`,
              ),
            );
            setError(null);
            void cargar();
          }}
        />
      ) : (
        <p className={estilos.secundario}>
          {ruta.estado === 'borrador'
            ? 'Activa la ruta antes de asignarla.'
            : 'La ruta está archivada: no matricula a nadie. Actívala otra vez para asignarla.'}
        </p>
      )}

      {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
      {lista === null && error === null ? (
        <Cargando texto="Cargando asignaciones…">
          <Silueta forma="bloque" alto={56} />
          <Silueta lineas={3} />
        </Cargando>
      ) : lista === null ? null : lista.length === 0 ? (
        <p className={estilos.secundario}>Todavía no asignaste esta ruta.</p>
      ) : (
        <ul className={estilos.asignaciones} aria-label="Asignaciones de la ruta">
          {lista.map((a) => (
            <li key={a.id} className={estilos.asignacion} data-asignacion={a.objetivo.nombre}>
              <div className={estilos.pasoCuerpo}>
                <span className={estilos.filaTitulo}>
                  {tx(TIPOS_ASIGNACION[a.tipo])}: {a.objetivo.nombre}
                </span>
                <span className={estilos.secundario}>
                  {a.plazo_dias === null
                    ? 'Sin plazo'
                    : `Plazo de ${plural(a.plazo_dias, 'día', 'días')}`}
                </span>
                {a.proceso === 'en_cola' ? (
                  <span role="status" className={estilos.secundario}>
                    En cola: matriculando…
                  </span>
                ) : (
                  <>
                    <span className={estilos.resultado}>
                      {plural(a.matriculas_creadas, 'matrícula creada', 'matrículas creadas')}
                      {a.matriculas_omitidas > 0
                        ? ` · ${plural(a.matriculas_omitidas, 'omitida', 'omitidas')}`
                        : ''}
                    </span>
                    {a.omitidas.length > 0 ? (
                      <details className={estilos.omitidas}>
                        <summary>Ver omitidas</summary>
                        <ul>
                          {a.omitidas.map((o) => (
                            <li key={`${o.usuario_id}-${o.curso_id}`}>
                              {o.nombre} · {o.curso}: {o.motivo}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </>
                )}
              </div>
              <Boton
                variante="secundario"
                className={estilos.botonQuitarAsignacion}
                cargando={quitando === a.id}
                disabled={quitando !== null}
                aria-label={`Quitar la asignación a ${a.objetivo.nombre}`}
                onClick={() => void quitar(a)}
              >
                Quitar
              </Boton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FormularioAsignacion({
  ruta,
  alAsignar,
}: {
  ruta: Ruta;
  alAsignar: (a: Asignacion) => void;
}) {
  const tx = useTexto();
  const [tipo, setTipo] = useState<TipoAsignacion>('puesto');
  const [opciones, setOpciones] = useState<Referencia[] | null>(null);
  const [objetivo, setObjetivo] = useState('');
  const [buscar, setBuscar] = useState('');
  const [plazo, setPlazo] = useState('');
  const [error, setError] = useState<ErrorApi | null>(null);
  const [enviando, setEnviando] = useState(false);

  function cambiarTipo(nuevo: TipoAsignacion) {
    // Elegir el mismo tipo no vuelve a pedir las opciones: no se limpian.
    if (nuevo === tipo) return;
    setTipo(nuevo);
    setOpciones(nuevo === 'usuario' ? [] : null);
    setObjetivo('');
    setBuscar('');
  }

  useEffect(() => {
    if (tipo === 'usuario') return;
    let activa = true;
    const pedido =
      tipo === 'puesto' ? listarPuestos() : tipo === 'area' ? listarAreas() : listarSedes();
    pedido
      .then((r) => {
        if (activa) setOpciones(r.map((x) => ({ id: x.id, nombre: x.nombre })));
      })
      .catch(() => {
        if (activa) setOpciones([]);
      });
    return () => {
      activa = false;
    };
  }, [tipo]);

  // Persona: búsqueda por nombre o documento entre los trabajadores de la empresa.
  useEffect(() => {
    if (tipo !== 'usuario') return;
    const q = buscar.trim();
    let activa = true;
    const t = window.setTimeout(() => {
      if (q.length < 2) {
        setOpciones([]);
        return;
      }
      buscarTrabajadores(q)
        .then((r) => {
          if (!activa) return;
          setOpciones(
            r.datos.map((u) => ({
              id: u.id,
              nombre: `${[u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ')} · ${u.nro_documento}`,
            })),
          );
        })
        .catch(() => {
          if (activa) setOpciones([]);
        });
    }, 250);
    return () => {
      activa = false;
      window.clearTimeout(t);
    };
  }, [tipo, buscar]);

  async function enviar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (objetivo === '') {
      setError(new ErrorApi(422, 'VALIDACION', 'Elige a quién asignar la ruta.'));
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const a = await asignarRuta(ruta.id, {
        tipo,
        objetivo_id: objetivo,
        plazo_dias: plazo.trim() === '' ? null : Number(plazo),
      });
      setObjetivo('');
      setPlazo('');
      setBuscar('');
      alAsignar(a);
    } catch (err) {
      setError(
        err instanceof ErrorApi ? err : new ErrorApi(0, 'ERROR', 'No pudimos asignar la ruta.'),
      );
    } finally {
      setEnviando(false);
    }
  }

  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;
  return (
    <form
      className={estilos.formAsignar}
      onSubmit={(e) => void enviar(e)}
      aria-label="Asignar la ruta"
    >
      <CampoSeleccion
        etiqueta="Asignar a"
        opciones={OPCIONES_TIPO.map((o) => ({ ...o, etiqueta: tx(o.etiqueta) }))}
        value={tipo}
        onChange={(e) => {
          cambiarTipo(e.target.value as TipoAsignacion);
        }}
      />
      {tipo === 'usuario' ? (
        <CampoTexto
          type="search"
          etiqueta={tx('Buscar trabajador')}
          placeholder="Nombre o documento"
          value={buscar}
          onChange={(e) => {
            setBuscar(e.target.value);
          }}
        />
      ) : null}
      <CampoSeleccion
        etiqueta={tipo === 'usuario' ? tx('Trabajador') : tx(TIPOS_ASIGNACION[tipo])}
        marcador={opciones === null ? 'Cargando…' : 'Elige una opción'}
        opciones={(opciones ?? []).map((o) => ({ valor: o.id, etiqueta: o.nombre }))}
        value={objetivo}
        error={error?.campo('objetivo_id')}
        onChange={(e) => {
          setObjetivo(e.target.value);
        }}
      />
      <CampoTexto
        type="number"
        inputMode="numeric"
        min={1}
        max={3650}
        etiqueta="Plazo en días (opcional)"
        ayuda="Fecha límite: el día de la matrícula más el plazo."
        value={plazo}
        error={error?.campo('plazo_dias')}
        onChange={(e) => {
          setPlazo(e.target.value);
        }}
      />
      {errorGeneral ? <Alerta tono="error">{errorGeneral}</Alerta> : null}
      <Boton type="submit" cargando={enviando}>
        Asignar
      </Boton>
    </form>
  );
}
