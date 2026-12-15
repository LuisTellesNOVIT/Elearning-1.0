'use client';
/**
 * Editor de una ruta (HU-A07, #80), con la estructura del «Constructor de rutas» del prototipo:
 * configuración y cursos del catálogo a la izquierda; a la derecha la cabecera de la ruta, sus cursos
 * en orden con su prerrequisito (RN-RUT-04) y, una vez guardada, sus asignaciones (RN-RUT-02).
 *
 * - De 1 a 30 cursos sin repetir (RN-RUT-01); el prerrequisito solo ofrece cursos anteriores y se
 *   quita si al reordenar deja de serlo. La API valida igual (422).
 * - Estados (08, P-111 #210): se guarda en borrador, «Activar ruta», «Archivar ruta» y «Activar otra
 *   vez». Solo una ruta activa se asigna.
 */
import { Alerta, Boton, CampoSeleccion, CampoTexto, Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import type { CursoCatalogo } from '../../../../lib/cursos';
import {
  catalogoPublicado,
  crearRuta,
  duracionLegible,
  editarRuta,
  ErrorApi,
  ESTADOS_RUTA,
  type EstadoRuta,
  obtenerRuta,
  type PasoEditor,
  plural,
  type Ruta,
} from '../api';
import estilos from '../rutas.module.css';
import { Asignaciones } from './asignaciones';

const MAXIMO_CURSOS = 30;

/** Búsqueda sin mayúsculas ni tildes. */
const normalizarBusqueda = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function PantallaEditorRuta({ id }: { id: string }) {
  return (
    <PortalConSesion portal="admin" titulo="Constructor de rutas">
      {() => <Editor id={id === 'nueva' ? null : id} />}
    </PortalConSesion>
  );
}

const pasosDe = (r: Ruta): PasoEditor[] =>
  r.cursos.map((c) => ({
    curso_id: c.curso_id,
    titulo: c.curso.titulo,
    codigo: c.curso.codigo,
    duracion_min: c.curso.duracion_min,
    prerrequisito_curso_id: c.prerrequisito_curso_id,
  }));

/** Quita los prerrequisitos que ya no son un curso anterior (RN-RUT-04). */
const sinPrerrequisitosInvalidos = (pasos: PasoEditor[]): PasoEditor[] =>
  pasos.map((p, i) =>
    p.prerrequisito_curso_id !== null &&
    !pasos.slice(0, i).some((q) => q.curso_id === p.prerrequisito_curso_id)
      ? { ...p, prerrequisito_curso_id: null }
      : p,
  );

function Editor({ id }: { id: string | null }) {
  const [ruta, setRuta] = useState<Ruta | null>(null);
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [pasos, setPasos] = useState<PasoEditor[]>([]);
  const [catalogo, setCatalogo] = useState<CursoCatalogo[] | null>(null);
  const [buscar, setBuscar] = useState('');
  const [cargando, setCargando] = useState(id !== null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<EstadoRuta | 'guardar' | null>(null);

  const aplicar = useCallback((r: Ruta) => {
    setRuta(r);
    setNombre(r.nombre);
    setDescripcion(r.descripcion ?? '');
    setPasos(pasosDe(r));
  }, []);

  useEffect(() => {
    catalogoPublicado()
      .then((c) => {
        setCatalogo(c.datos);
      })
      .catch(() => {
        setCatalogo([]);
      });
    if (id === null) return;
    obtenerRuta(id)
      .then(aplicar)
      .catch((e: unknown) => {
        setError(
          e instanceof ErrorApi
            ? e
            : new ErrorApi(0, 'ERROR', 'No pudimos cargar la ruta. Inténtalo de nuevo.'),
        );
      })
      .finally(() => {
        setCargando(false);
      });
  }, [id, aplicar]);

  const enRuta = useMemo(() => new Set(pasos.map((p) => p.curso_id)), [pasos]);
  const disponibles = useMemo(() => {
    const q = normalizarBusqueda(buscar);
    return (catalogo ?? []).filter(
      (c) =>
        q === '' ||
        normalizarBusqueda(c.titulo).includes(q) ||
        normalizarBusqueda(c.codigo).includes(q),
    );
  }, [catalogo, buscar]);
  const duracion = pasos.reduce((t, p) => t + p.duracion_min, 0);

  function agregar(c: CursoCatalogo) {
    if (enRuta.has(c.id) || pasos.length >= MAXIMO_CURSOS) return;
    setPasos((ps) => [
      ...ps,
      {
        curso_id: c.id,
        titulo: c.titulo,
        codigo: c.codigo,
        duracion_min: c.duracion_min,
        prerrequisito_curso_id: null,
      },
    ]);
  }

  function mover(i: number, delta: -1 | 1) {
    setPasos((ps) => {
      const j = i + delta;
      if (j < 0 || j >= ps.length) return ps;
      const nuevos = [...ps];
      const [movido] = nuevos.splice(i, 1);
      if (movido === undefined) return ps;
      nuevos.splice(j, 0, movido);
      return sinPrerrequisitosInvalidos(nuevos);
    });
  }

  function quitar(i: number) {
    setPasos((ps) => sinPrerrequisitosInvalidos(ps.filter((_, k) => k !== i)));
  }

  function prerrequisito(i: number, valor: string) {
    setPasos((ps) =>
      ps.map((p, k) =>
        k === i ? { ...p, prerrequisito_curso_id: valor === '' ? null : valor } : p,
      ),
    );
  }

  async function guardar(estado?: EstadoRuta) {
    setGuardando(estado ?? 'guardar');
    setError(null);
    setAviso(null);
    const cuerpo = {
      nombre: nombre.trim(),
      descripcion: descripcion.trim() === '' ? null : descripcion.trim(),
      cursos: pasos.map((p) => ({
        curso_id: p.curso_id,
        prerrequisito_curso_id: p.prerrequisito_curso_id,
      })),
    };
    try {
      if (ruta === null) {
        const creada = await crearRuta(cuerpo);
        const final = estado === 'activa' ? await editarRuta(creada.id, { estado }) : creada;
        aplicar(final);
        // Sin volver a montar la pantalla, para que se vea el aviso (Next sincroniza el router).
        window.history.replaceState(null, '', `/admin/rutas/${final.id}`);
        setAviso(estado === 'activa' ? 'Ruta guardada y activada.' : 'Ruta guardada en borrador.');
      } else {
        const r = await editarRuta(ruta.id, estado === undefined ? cuerpo : { ...cuerpo, estado });
        aplicar(r);
        setAviso(
          estado === 'activa'
            ? ruta.estado === 'archivada'
              ? 'La ruta está activa otra vez: vuelve a matricular a quienes la tienen asignada.'
              : 'Ruta activada. Ya puedes asignarla.'
            : estado === 'archivada'
              ? 'Ruta archivada: deja de matricular y sus matrículas siguen igual.'
              : 'Cambios guardados.',
        );
      }
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No pudimos guardar la ruta.'));
    } finally {
      setGuardando(null);
    }
  }

  function alEnviar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    void guardar();
  }

  if (cargando) {
    return (
      <p role="status" aria-busy="true" className={estilos.vacio}>
        Cargando la ruta…
      </p>
    );
  }
  if (id !== null && ruta === null) {
    return (
      <div className={estilos.pantalla}>
        <Alerta tono="error">{error?.message ?? 'No encontramos la ruta.'}</Alerta>
        <Link href="/admin/rutas" className={estilos.enlace}>
          ← Volver a las rutas
        </Link>
      </div>
    );
  }

  const estado = ruta?.estado ?? 'borrador';
  const errorCursos = error?.campo('cursos') ?? null;
  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <div className={estilos.pantalla}>
      <Link href="/admin/rutas" className={estilos.enlace}>
        ← Volver a las rutas
      </Link>
      <div aria-live="polite">
        {aviso ? <Alerta tono="exito">{aviso}</Alerta> : null}
        {errorGeneral ? <Alerta tono="error">{errorGeneral}</Alerta> : null}
      </div>

      <div className={estilos.columnas}>
        <form className={estilos.lateral} onSubmit={alEnviar} aria-labelledby="titulo-config">
          <h2 id="titulo-config" className={estilos.tarjetaTitulo}>
            Configuración
          </h2>
          <CampoTexto
            etiqueta="Nombre de la ruta"
            placeholder="Ej: Inducción operativa"
            maxLength={100}
            value={nombre}
            error={error?.campo('nombre')}
            onChange={(e) => {
              setNombre(e.target.value);
            }}
          />
          <div className="fs-campo">
            <label htmlFor="descripcion-ruta" className="fs-campo__etiqueta">
              Descripción (opcional)
            </label>
            <textarea
              id="descripcion-ruta"
              className="fs-campo__control"
              rows={3}
              maxLength={1000}
              value={descripcion}
              onChange={(e) => {
                setDescripcion(e.target.value);
              }}
            />
          </div>

          <div className={estilos.catalogo}>
            <h3 className={estilos.subtitulo}>Agregar cursos del catálogo</h3>
            <CampoTexto
              type="search"
              etiqueta="Buscar curso"
              placeholder="Título o código"
              value={buscar}
              onChange={(e) => {
                setBuscar(e.target.value);
              }}
            />
            {catalogo === null ? (
              <p role="status" className={estilos.secundario}>
                Cargando cursos…
              </p>
            ) : disponibles.length === 0 ? (
              <p className={estilos.secundario}>No hay cursos publicados con esa búsqueda.</p>
            ) : (
              <ul className={estilos.listaCatalogo} aria-label="Cursos publicados">
                {disponibles.map((c) => (
                  <li key={c.id} className={estilos.filaCatalogo}>
                    <span className={estilos.filaTexto}>
                      <span className={estilos.filaTitulo}>{c.titulo}</span>
                      <span className={estilos.secundario}>
                        {c.categoria.nombre} · {duracionLegible(c.duracion_min)}
                        {c.propio ? ' · Propio' : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      className={estilos.botonAgregar}
                      aria-label={`Agregar ${c.titulo}`}
                      disabled={enRuta.has(c.id) || pasos.length >= MAXIMO_CURSOS}
                      onClick={() => {
                        agregar(c);
                      }}
                    >
                      {enRuta.has(c.id) ? '✓' : '+'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={estilos.botones}>
            <Boton type="submit" cargando={guardando === 'guardar'} disabled={guardando !== null}>
              {ruta === null ? 'Guardar borrador' : 'Guardar cambios'}
            </Boton>
            {estado === 'borrador' ? (
              <Boton
                variante="secundario"
                cargando={guardando === 'activa'}
                disabled={guardando !== null}
                onClick={() => void guardar('activa')}
              >
                Activar ruta
              </Boton>
            ) : null}
            {estado === 'activa' ? (
              <Boton
                variante="secundario"
                cargando={guardando === 'archivada'}
                disabled={guardando !== null}
                onClick={() => void guardar('archivada')}
              >
                Archivar ruta
              </Boton>
            ) : null}
            {estado === 'archivada' ? (
              <Boton
                variante="secundario"
                cargando={guardando === 'activa'}
                disabled={guardando !== null}
                onClick={() => void guardar('activa')}
              >
                Activar otra vez
              </Boton>
            ) : null}
          </div>
        </form>

        <div className={estilos.principal}>
          <section className={estilos.cabeceraRuta} aria-labelledby="titulo-ruta">
            <Etiqueta tono={ESTADOS_RUTA[estado].tono}>{ESTADOS_RUTA[estado].etiqueta}</Etiqueta>
            <h2 id="titulo-ruta" className={estilos.nombreRuta}>
              {nombre.trim() === '' ? 'Ruta sin nombre' : nombre}
            </h2>
            <p className={estilos.resumenRuta}>
              {plural(pasos.length, 'curso', 'cursos')} · {duracionLegible(duracion)}
            </p>
          </section>

          <section aria-labelledby="titulo-cursos-ruta" className={estilos.bloque}>
            <h3 id="titulo-cursos-ruta" className={estilos.subtitulo}>
              Cursos de la ruta, en orden
            </h3>
            {errorCursos ? <Alerta tono="error">{errorCursos}</Alerta> : null}
            {pasos.length === 0 ? (
              <div className={estilos.rutaVacia}>
                <p className={estilos.vacioTitulo}>Tu ruta está vacía</p>
                <p>Agrega cursos desde el catálogo.</p>
              </div>
            ) : (
              <ol className={estilos.pasos} aria-label="Cursos de la ruta">
                {pasos.map((p, i) => (
                  <li key={p.curso_id} className={estilos.paso}>
                    <span className={estilos.numero} aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className={estilos.pasoCuerpo}>
                      <span className={estilos.filaTitulo}>{p.titulo}</span>
                      <span className={estilos.secundario}>
                        {p.codigo} · {duracionLegible(p.duracion_min)}
                      </span>
                      {i > 0 ? (
                        <CampoSeleccion
                          etiqueta={`Prerrequisito de ${p.titulo}`}
                          marcador="Sin prerrequisito"
                          opciones={pasos.slice(0, i).map((q) => ({
                            valor: q.curso_id,
                            etiqueta: `🔒 Primero aprueba ${q.titulo}`,
                          }))}
                          value={p.prerrequisito_curso_id ?? ''}
                          onChange={(e) => {
                            prerrequisito(i, e.target.value);
                          }}
                        />
                      ) : (
                        <span className={estilos.secundario}>Sin prerrequisito</span>
                      )}
                    </div>
                    <div className={estilos.pasoBotones}>
                      <button
                        type="button"
                        className={estilos.botonIcono}
                        aria-label={`Subir ${p.titulo}`}
                        disabled={i === 0}
                        onClick={() => {
                          mover(i, -1);
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className={estilos.botonIcono}
                        aria-label={`Bajar ${p.titulo}`}
                        disabled={i === pasos.length - 1}
                        onClick={() => {
                          mover(i, 1);
                        }}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className={`${estilos.botonIcono} ${estilos.botonQuitar}`}
                        aria-label={`Quitar ${p.titulo}`}
                        onClick={() => {
                          quitar(i);
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className={estilos.secundario}>
              De 1 a {MAXIMO_CURSOS} cursos. Quitar un curso o cambiar el orden no cierra las
              matrículas que ya existen.
            </p>
          </section>

          {ruta !== null ? <Asignaciones ruta={ruta} /> : null}
        </div>
      </div>
    </div>
  );
}
