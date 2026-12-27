'use client';
/**
 * Detalle de una comunidad en el portal de administración (T-50 #361, P-166 #351; HU-T09 #87;
 * RN-COM-06, RN-COM-09; decisiones #44, #112 y #113).
 *
 * - Editar nombre, descripción y, en las de tema, si es abierta (PATCH /comunidades/{id}).
 * - Archivar (DELETE) y reactivar (PATCH estado = activa); una archivada queda solo de lectura y
 *   desaparece para trabajadores y supervisores (08: activa ⇄ archivada).
 * - Miembros: en las cerradas de tema el admin los agrega y los quita; en las demás se arman solos.
 *   Moderadores: el admin nombra y quita moderadores entre los miembros.
 * - Anuncios con su % de lectura, que no cuenta al autor (RN-COM-06, CP-COM-07).
 * Los errores muestran el mensaje de la API tal cual (MENSAJES_COMUNIDAD, P-166 punto 1).
 */
import {
  Alerta,
  BarraProgreso,
  Boton,
  CampoTexto,
  Cargando,
  Casilla,
  Etiqueta,
  Silueta,
} from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useCallback, useEffect, useRef, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  agregarMiembro,
  anunciosDe,
  archivarComunidad,
  buscarCandidatos,
  type Candidato,
  type Comunidad,
  detalleTipo,
  editarComunidad,
  eligeMiembros,
  ErrorApi,
  type Miembro,
  miembrosDe,
  nombrarModerador,
  type Publicacion,
  quitarMiembro,
  quitarModerador,
  reactivarComunidad,
} from '../api';
import estilos from '../comunidades.module.css';
import '../../comun/tabla-adaptable.css';
import tabla from '../../comun/tabla.module.css';
import { fechaHora, plural } from '../formato';
import { useTexto } from '../../../../components/marca';

export function PantallaDetalleComunidad({ id }: { id: string }) {
  return (
    <PortalConSesion portal="admin" titulo="Comunidades">
      {() => <Detalle id={id} />}
    </PortalConSesion>
  );
}

interface Aviso {
  tono: 'exito' | 'error';
  texto: string;
}

const mensajeDe = (e: unknown, alterno: string) => (e instanceof ErrorApi ? e.message : alterno);

function Detalle({ id }: { id: string }) {
  const tx = useTexto();
  const [comunidad, setComunidad] = useState<Comunidad | null>(null);
  const [anuncios, setAnuncios] = useState<Publicacion[]>([]);
  const [miembros, setMiembros] = useState<Miembro[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  // WCAG 2.4.3 (T-52 #366, B3): al cancelar o guardar, el foco vuelve a «Editar».
  const devolverFoco = useRef(false);

  useEffect(() => {
    if (!editando && devolverFoco.current) {
      devolverFoco.current = false;
      document.getElementById(ID_BOTON_EDITAR)?.focus();
    }
  }, [editando]);

  const cargar = useCallback(async () => {
    try {
      const [feed, lista] = await Promise.all([anunciosDe(id), miembrosDe(id)]);
      setComunidad(feed.comunidad);
      setAnuncios(feed.datos);
      setMiembros(lista.datos);
      setError(null);
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos cargar la comunidad.'));
    }
  }, [id]);

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(), 0);
    return () => {
      window.clearTimeout(t);
    };
  }, [cargar]);

  /** Ejecuta una acción, muestra su resultado y recarga la comunidad. */
  async function ejecutar(clave: string, accion: () => Promise<unknown>, exito: string) {
    setOcupado(clave);
    try {
      await accion();
      setAviso({ tono: 'exito', texto: exito });
      await cargar();
    } catch (e) {
      setAviso({ tono: 'error', texto: mensajeDe(e, 'No pudimos guardar el cambio.') });
    } finally {
      setOcupado(null);
    }
  }

  if (comunidad === null) {
    return (
      <div className={estilos.pantalla}>
        <Link href="/admin/comunidades" className={estilos.volver}>
          ← Comunidades
        </Link>
        {error ? (
          <Alerta tono="error">{error}</Alerta>
        ) : (
          <Cargando texto="Cargando comunidad…">
            <Silueta forma="bloque" alto={56} />
            <Silueta lineas={3} />
          </Cargando>
        )}
      </div>
    );
  }

  const activa = comunidad.estado === 'activa';
  const archivar = () => {
    if (
      !window.confirm(
        tx(
          `¿Archivar «${comunidad.nombre}»? Desaparece para trabajadores y supervisores y su contenido queda solo de lectura. Puedes reactivarla después.`,
        ),
      )
    ) {
      return;
    }
    void ejecutar(
      'archivar',
      () => archivarComunidad(comunidad.id),
      tx('Comunidad archivada: ya no la ven los trabajadores ni los supervisores.'),
    );
  };

  return (
    <div className={estilos.pantalla}>
      <Link href="/admin/comunidades" className={estilos.volver}>
        ← Comunidades
      </Link>

      <section className={estilos.tarjeta} aria-labelledby="titulo-comunidad">
        <div className={estilos.encabezadoDetalle}>
          <div>
            <h2 id="titulo-comunidad" className={estilos.nombreComunidad}>
              {comunidad.nombre}
            </h2>
            <p className={estilos.datos}>
              <span>{detalleTipo(comunidad)}</span>
              <span aria-hidden="true">·</span>
              <span>{plural(comunidad.miembros, 'miembro', 'miembros')}</span>
              <Etiqueta tono={activa ? 'exito' : 'neutro'}>
                {activa ? 'Activa' : 'Archivada'}
              </Etiqueta>
            </p>
          </div>
          <div className={estilos.acciones}>
            {activa ? (
              <>
                {editando ? null : (
                  <Boton
                    id={ID_BOTON_EDITAR}
                    variante="secundario"
                    className={estilos.accion}
                    onClick={() => {
                      setEditando(true);
                    }}
                  >
                    Editar
                  </Boton>
                )}
                <Boton
                  variante="peligro"
                  className={estilos.accion}
                  cargando={ocupado === 'archivar'}
                  disabled={ocupado !== null}
                  onClick={archivar}
                >
                  Archivar
                </Boton>
              </>
            ) : (
              <Boton
                className={estilos.accion}
                cargando={ocupado === 'reactivar'}
                disabled={ocupado !== null}
                onClick={() =>
                  void ejecutar(
                    'reactivar',
                    () => reactivarComunidad(comunidad.id),
                    'Comunidad reactivada: sus miembros la vuelven a ver.',
                  )
                }
              >
                Reactivar
              </Boton>
            )}
          </div>
        </div>
        {comunidad.descripcion ? <p className={estilos.texto}>{comunidad.descripcion}</p> : null}
        {activa ? null : (
          <Alerta tono="info">
            {tx(
              'Esta comunidad está archivada: no aparece para trabajadores ni supervisores y su contenido queda solo de lectura.',
            )}
          </Alerta>
        )}
      </section>

      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      {editando && activa ? (
        <FormularioEditar
          comunidad={comunidad}
          alTerminar={(c) => {
            devolverFoco.current = true;
            setEditando(false);
            if (c) {
              setComunidad(c);
              setAviso({ tono: 'exito', texto: 'Cambios guardados.' });
              void cargar();
            }
          }}
        />
      ) : null}

      <Miembros comunidad={comunidad} miembros={miembros} ocupado={ocupado} ejecutar={ejecutar} />

      <Anuncios anuncios={anuncios} />
    </div>
  );
}

const ID_BOTON_EDITAR = 'boton-editar-comunidad';
const ID_NOMBRE_EDITAR = 'nombre-editar-comunidad';

/** Edición de la comunidad. Al abrirse, el foco pasa al campo «Nombre» (WCAG 2.4.3, T-52 #366). */
function FormularioEditar({
  comunidad,
  alTerminar,
}: {
  comunidad: Comunidad;
  alTerminar: (c: Comunidad | null) => void;
}) {
  const tx = useTexto();
  const [nombre, setNombre] = useState(comunidad.nombre);
  const [descripcion, setDescripcion] = useState(comunidad.descripcion ?? '');
  const [abierta, setAbierta] = useState(comunidad.abierta);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    document.getElementById(ID_NOMBRE_EDITAR)?.focus();
  }, []);

  async function enviar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    try {
      const c = await editarComunidad(comunidad.id, {
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || null,
        ...(comunidad.tipo === 'tema' ? { abierta } : {}),
      });
      alTerminar(c);
    } catch (err) {
      setError(
        err instanceof ErrorApi
          ? err
          : new ErrorApi(0, 'ERROR', 'No pudimos guardar los cambios. Inténtalo de nuevo.'),
      );
      setGuardando(false);
    }
  }

  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-editar-comunidad">
      <h2 id="titulo-editar-comunidad" className={estilos.tituloSeccion}>
        Editar comunidad
      </h2>
      {error && error.campos.length === 0 ? <Alerta tono="error">{error.message}</Alerta> : null}
      <form className={estilos.formulario} onSubmit={(e) => void enviar(e)} noValidate>
        <CampoTexto
          id={ID_NOMBRE_EDITAR}
          etiqueta="Nombre"
          required
          maxLength={80}
          value={nombre}
          error={error?.campo('nombre') ?? undefined}
          onChange={(e) => {
            setNombre(e.target.value);
          }}
        />
        <div className={estilos.campoArea}>
          <label htmlFor="descripcion-editar-comunidad">Descripción (opcional)</label>
          <textarea
            id="descripcion-editar-comunidad"
            className={`fs-campo__control ${estilos.textarea}`}
            maxLength={300}
            value={descripcion}
            onChange={(e) => {
              setDescripcion(e.target.value);
            }}
          />
          {error?.campo('descripcion') ? (
            <p className="fs-campo__error">{error.campo('descripcion')}</p>
          ) : null}
        </div>
        {comunidad.tipo === 'tema' ? (
          <Casilla
            etiqueta={tx('Abierta: todos los usuarios activos de la empresa son miembros')}
            checked={abierta}
            onChange={(e) => {
              setAbierta(e.target.checked);
            }}
          />
        ) : null}
        <div className={estilos.botones}>
          <Boton type="submit" cargando={guardando}>
            Guardar cambios
          </Boton>
          <Boton
            type="button"
            variante="secundario"
            onClick={() => {
              alTerminar(null);
            }}
          >
            Cancelar
          </Boton>
        </div>
      </form>
    </section>
  );
}

/** Cómo se arman los miembros de la comunidad (decisión #44, P-132 #253). */
function reglaMiembros(c: Comunidad): string {
  if (eligeMiembros(c)) return 'Comunidad cerrada: tú eliges a sus miembros.';
  if (c.tipo === 'sede')
    return `Sus miembros son los usuarios activos de ${c.sede?.nombre ?? 'la sede'} y se actualizan solos. El supervisor de la sede la modera.`;
  if (c.tipo === 'curso')
    return `Sus miembros son quienes tienen una matrícula no cerrada en ${c.curso?.titulo ?? 'el curso'} y se actualizan solos.`;
  return 'Comunidad abierta: todos los usuarios activos de la empresa son miembros y se actualizan solos.';
}

function Miembros({
  comunidad,
  miembros,
  ocupado,
  ejecutar,
}: {
  comunidad: Comunidad;
  miembros: Miembro[] | null;
  ocupado: string | null;
  ejecutar: (clave: string, accion: () => Promise<unknown>, exito: string) => Promise<void>;
}) {
  const tx = useTexto();
  const activa = comunidad.estado === 'activa';
  const elige = eligeMiembros(comunidad) && activa;
  const moderadores = (miembros ?? []).filter((m) => m.rol === 'moderador').length;
  return (
    <section className={estilos.tarjetaTabla} aria-labelledby="titulo-miembros">
      <div className={estilos.barraTabla}>
        <div>
          <h2 id="titulo-miembros" className={estilos.tituloSeccion}>
            Miembros y moderadores
          </h2>
          <p className={estilos.secundario}>
            {tx(reglaMiembros(comunidad))} Los moderadores ({moderadores}) publican anuncios y
            eventos y revisan los reportes.
          </p>
        </div>
      </div>
      {elige ? (
        <AgregarMiembro
          comunidad={comunidad}
          miembros={miembros ?? []}
          ocupado={ocupado}
          ejecutar={ejecutar}
        />
      ) : null}
      {miembros === null ? (
        <Cargando texto="Cargando miembros…">
          <Silueta forma="bloque" alto={56} />
          <Silueta lineas={3} />
        </Cargando>
      ) : miembros.length === 0 ? (
        <p className={estilos.vacio}>Esta comunidad aún no tiene miembros.</p>
      ) : (
        <div className={`fs-tabla-contenedor ${tabla.interior}`}>
          <table className="fs-tabla">
            <caption className={estilos.oculto}>Miembros ({miembros.length})</caption>
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">{tx('Sede')}</th>
                <th scope="col">Rol</th>
                <th scope="col">
                  <span className={estilos.oculto}>Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {miembros.map((m) => {
                const modera = m.rol === 'moderador';
                return (
                  <tr key={m.usuario_id} data-miembro={m.nombre}>
                    <td data-etiqueta="Nombre">
                      <strong>{m.nombre}</strong>
                    </td>
                    <td data-etiqueta={tx('Sede')}>{m.sede ?? '—'}</td>
                    <td data-etiqueta="Rol">
                      {modera ? <Etiqueta tono="info">Moderador</Etiqueta> : 'Miembro'}
                    </td>
                    <td>
                      {activa ? (
                        <div className={estilos.acciones}>
                          <Boton
                            variante="secundario"
                            className={estilos.accion}
                            cargando={ocupado === `rol:${m.usuario_id}`}
                            disabled={ocupado !== null}
                            aria-label={`${modera ? 'Quitar moderador' : 'Nombrar moderador'}: ${m.nombre}`}
                            onClick={() =>
                              void ejecutar(
                                `rol:${m.usuario_id}`,
                                () =>
                                  modera
                                    ? quitarModerador(comunidad.id, m.usuario_id)
                                    : nombrarModerador(comunidad.id, m.usuario_id),
                                modera
                                  ? `${m.nombre} ya no es moderador; sigue como miembro.`
                                  : `${m.nombre} ahora es moderador de la comunidad.`,
                              )
                            }
                          >
                            {modera ? 'Quitar moderador' : 'Nombrar moderador'}
                          </Boton>
                          {elige ? (
                            <Boton
                              variante="texto"
                              className={estilos.accion}
                              cargando={ocupado === `quitar:${m.usuario_id}`}
                              disabled={ocupado !== null}
                              aria-label={`Quitar de la comunidad: ${m.nombre}`}
                              onClick={() =>
                                void ejecutar(
                                  `quitar:${m.usuario_id}`,
                                  () => quitarMiembro(comunidad.id, m.usuario_id),
                                  `${m.nombre} ya no es miembro de la comunidad.`,
                                )
                              }
                            >
                              Quitar de la comunidad
                            </Boton>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Búsqueda de usuarios de la empresa para una comunidad cerrada de tema (P-132: activos). */
function AgregarMiembro({
  comunidad,
  miembros,
  ocupado,
  ejecutar,
}: {
  comunidad: Comunidad;
  miembros: Miembro[];
  ocupado: string | null;
  ejecutar: (clave: string, accion: () => Promise<unknown>, exito: string) => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<Candidato[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buscando = q.trim().length >= 2;
  useEffect(() => {
    if (!buscando) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      buscarCandidatos(q)
        .then((r) => {
          if (!vigente) return;
          setResultados(r);
          setError(null);
        })
        .catch((e: unknown) => {
          if (vigente) setError(mensajeDe(e, 'No pudimos buscar usuarios.'));
        });
    }, 250);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [q, buscando]);

  const yaMiembros = new Set(miembros.map((m) => m.usuario_id));
  const candidatos = (resultados ?? []).filter((u) => !yaMiembros.has(u.id));
  return (
    <div className={estilos.agregar}>
      <label htmlFor="buscar-miembro" className={estilos.tituloSeccion}>
        Agregar miembro
      </label>
      <div className={estilos.buscador}>
        <input
          id="buscar-miembro"
          type="search"
          className={`fs-campo__control ${estilos.buscar}`}
          placeholder="Busca por nombre o documento"
          maxLength={80}
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
          }}
        />
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      {!buscando || resultados === null ? null : candidatos.length === 0 ? (
        <p className={estilos.secundario}>No hay usuarios por agregar con esa búsqueda.</p>
      ) : (
        <ul className={estilos.lista} aria-label="Usuarios encontrados">
          {candidatos.map((u) => {
            const nombre = `${u.nombres} ${u.apellido_paterno}`;
            return (
              <li key={u.id} className={`${estilos.item} ${estilos.fila}`}>
                <span>
                  <strong>{nombre}</strong>
                  <span className={estilos.secundario}>
                    {u.nro_documento}
                    {u.sede ? ` · ${u.sede.nombre}` : ''}
                  </span>
                </span>
                <Boton
                  variante="secundario"
                  className={estilos.accion}
                  cargando={ocupado === `agregar:${u.id}`}
                  disabled={ocupado !== null}
                  aria-label={`Agregar a la comunidad: ${nombre}`}
                  onClick={() =>
                    void ejecutar(
                      `agregar:${u.id}`,
                      () => agregarMiembro(comunidad.id, u.id),
                      `${nombre} ahora es miembro de la comunidad.`,
                    ).then(() => {
                      setQ('');
                    })
                  }
                >
                  Agregar
                </Boton>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Anuncios y su % de lectura (RN-COM-06, CP-COM-07): no cuenta al autor. */
function Anuncios({ anuncios }: { anuncios: Publicacion[] }) {
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-anuncios">
      <h2 id="titulo-anuncios" className={estilos.tituloSeccion}>
        Anuncios
      </h2>
      {anuncios.length === 0 ? (
        <p className={estilos.secundario}>
          Aún no hay anuncios. Los publican el admin y los moderadores desde la comunidad.
        </p>
      ) : (
        <ul className={estilos.lista} aria-label="Anuncios de la comunidad">
          {anuncios.map((a) => (
            <li key={a.id} className={estilos.item} data-anuncio={a.id}>
              <p className={estilos.secundario}>
                {a.autor.nombre} · {fechaHora(a.creado_en)}
              </p>
              <p className={estilos.texto}>{a.texto}</p>
              {a.anuncio?.requiere_confirmacion && a.anuncio.porcentaje_lectura !== null ? (
                <>
                  <BarraProgreso
                    valor={a.anuncio.porcentaje_lectura}
                    etiqueta={`Lectura del anuncio de ${a.autor.nombre}`}
                  />
                  <p className={estilos.secundario}>
                    {a.anuncio.porcentaje_lectura} % de lectura · {a.anuncio.lecturas} de{' '}
                    {plural(a.anuncio.miembros, 'miembro', 'miembros')} confirmaron «Leído»
                  </p>
                </>
              ) : (
                <p className={estilos.secundario}>Sin confirmación de lectura.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
