'use client';
/**
 * Portal de administración › Automatizaciones (HU-A08, #81; prototipo «Matrículas y
 * automatizaciones»). Reglas «cuando pasa X, enviar Y» (DF §5.8; P-112 #211 y P-113 #212):
 *
 * - «Crear nueva regla»: CUANDO (evento y días) → ENTONCES (un mensaje del catálogo del evento), con
 *   la vista previa en correo y en WhatsApp. Sin la condición «SI» del prototipo ni otras acciones:
 *   la especificación solo envía mensajes. El admin no elige el canal (RN-NOT-01).
 * - Lista: regla, estado, envíos, último envío y «Pausar» / «Activar». No hay borrar (P-112).
 * - «Bitácora de envíos» (GET /envios): fecha, destinatario enmascarado, mensaje, canal y estado.
 * La API valida los días y el mensaje (422) y la pantalla muestra su mensaje bajo el campo.
 */
import { textoCuando } from '@novit/reglas';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Cargando, Etiqueta, Silueta } from '@novit/ui';
import { type SubmitEvent, useEffect, useMemo, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import {
  actualizarAutomatizacion,
  type Automatizacion,
  type CatalogoEvento,
  crearAutomatizacion,
  ErrorApi,
  type Evento,
  fechaHoraLima,
  type ListaEnvios,
  listarAutomatizaciones,
  listarEnvios,
  type Mensaje,
  vistaPrevia,
} from './api';
import estilos from './automatizaciones.module.css';
import tabla from '../comun/tabla.module.css';
import { useMarca, useTexto } from '../../../components/marca';

export function PantallaAutomatizaciones() {
  return (
    <PortalConSesion portal="admin" titulo="Automatizaciones">
      {() => <ContenidoAutomatizaciones />}
    </PortalConSesion>
  );
}

interface Formulario {
  /** Automatización en edición, o null al crear. */
  id: string | null;
  nombre: string;
  evento: Evento;
  dias: string;
  plantilla_id: string;
}

const VACIO: Formulario = {
  id: null,
  nombre: '',
  evento: 'matricula_creada',
  dias: '',
  plantilla_id: '',
};

interface Aviso {
  tono: 'exito' | 'error';
  texto: string;
}

function ContenidoAutomatizaciones() {
  const tx = useTexto();
  const [datos, setDatos] = useState<Automatizacion[] | null>(null);
  const [catalogo, setCatalogo] = useState<CatalogoEvento[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [recargaEnvios, setRecargaEnvios] = useState(0);

  useEffect(() => {
    const vista = { vigente: true };
    listarAutomatizaciones().then(
      (r) => {
        if (!vista.vigente) return;
        setDatos(r.datos);
        setCatalogo(r.catalogo);
      },
      (e: unknown) => {
        if (vista.vigente) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar las automatizaciones.');
        }
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, []);

  async function alternar(a: Automatizacion) {
    setOcupado(a.id);
    try {
      const r = await actualizarAutomatizacion(a.id, { activa: !a.activa });
      setDatos((lista) => lista?.map((x) => (x.id === r.id ? r : x)) ?? null);
      setAviso({
        tono: 'exito',
        texto: r.activa ? `«${r.nombre}» está activa.` : `«${r.nombre}» quedó en pausa.`,
      });
    } catch (e) {
      setAviso({
        tono: 'error',
        texto: e instanceof ErrorApi ? e.message : 'No pudimos cambiar la automatización.',
      });
    } finally {
      setOcupado(null);
    }
  }

  const [formulario, setFormulario] = useState<Formulario>(VACIO);

  function editar(a: Automatizacion) {
    setFormulario({
      id: a.id,
      nombre: a.nombre,
      evento: a.evento,
      dias: a.dias === null ? '' : String(a.dias),
      plantilla_id: a.mensaje.plantilla_id,
    });
    document.getElementById('editor-automatizacion')?.scrollIntoView({ block: 'start' });
  }

  return (
    <div className={estilos.pantalla}>
      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      <Editor
        key={formulario.id ?? 'nueva'}
        catalogo={catalogo}
        formulario={formulario}
        setFormulario={setFormulario}
        alGuardar={(a, nueva) => {
          setDatos((lista) =>
            nueva ? [...(lista ?? []), a] : (lista?.map((x) => (x.id === a.id ? a : x)) ?? null),
          );
          setAviso({
            tono: 'exito',
            texto: nueva ? `Se creó «${a.nombre}».` : `Se guardaron los cambios de «${a.nombre}».`,
          });
          setFormulario(VACIO);
        }}
      />

      <section className={estilos.tarjeta} aria-labelledby="titulo-reglas">
        <h2 id="titulo-reglas" className={estilos.oculto}>
          {tx('Automatizaciones de la empresa')}
        </h2>
        {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
        {datos === null && error === null ? (
          <Cargando texto="Cargando automatizaciones…">
            <Silueta forma="bloque" alto={56} />
            <Silueta lineas={3} />
          </Cargando>
        ) : datos === null ? null : datos.length === 0 ? (
          <p className={estilos.vacio}>
            Aún no hay automatizaciones. Crea la primera con «Crear nueva regla».
          </p>
        ) : (
          <div className={`fs-tabla-contenedor ${tabla.interior}`}>
            <table className="fs-tabla">
              <caption className={estilos.oculto}>Automatizaciones ({datos.length})</caption>
              <thead>
                <tr>
                  <th scope="col">Regla</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Envíos</th>
                  <th scope="col">Último envío</th>
                  <th scope="col">
                    <span className={estilos.oculto}>Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.map((a) => (
                  <tr key={a.id} data-automatizacion={a.nombre}>
                    <td data-etiqueta="Regla">
                      <strong>{a.nombre}</strong>
                      <span className={estilos.secundario}>
                        <b>Cuando</b> {tx(textoCuando(a.evento, a.dias))} <b>→</b> enviar «
                        {tx(a.mensaje.asunto)}»
                      </span>
                    </td>
                    <td data-etiqueta="Estado">
                      <Etiqueta tono={a.activa ? 'exito' : 'neutro'}>
                        {a.activa ? 'Activa' : 'Pausada'}
                      </Etiqueta>
                    </td>
                    <td data-etiqueta="Envíos">{a.envios.toLocaleString('es-PE')}</td>
                    <td data-etiqueta="Último envío">
                      {a.ultimo_envio === null ? '—' : fechaHoraLima(a.ultimo_envio)}
                    </td>
                    <td className={estilos.acciones}>
                      <Boton
                        variante="secundario"
                        className={estilos.accion}
                        disabled={ocupado !== null}
                        aria-label={`Editar «${a.nombre}»`}
                        onClick={() => {
                          editar(a);
                        }}
                      >
                        Editar
                      </Boton>
                      <Boton
                        variante="secundario"
                        className={estilos.accion}
                        cargando={ocupado === a.id}
                        disabled={ocupado !== null}
                        aria-label={`${a.activa ? 'Pausar' : 'Activar'} «${a.nombre}»`}
                        onClick={() =>
                          void alternar(a).then(() => {
                            setRecargaEnvios((n) => n + 1);
                          })
                        }
                      >
                        {a.activa ? 'Pausar' : 'Activar'}
                      </Boton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className={estilos.nota}>
        <span aria-hidden="true">💬 </span>Cada mensaje sale por <b>WhatsApp</b>
        {tx(
          ' si el trabajador aceptó recibirlo y la plantilla está aprobada por Meta; si no, por ',
        )}
        <b>correo</b>, y si no tiene ninguno, queda en la campana de la app. Cada regla avisa una
        sola vez por curso o certificado, y nada sale de 21:00 a 07:00.
      </p>

      <Bitacora automatizaciones={datos ?? []} recarga={recargaEnvios} />
    </div>
  );
}

// ── Crear nueva regla ───────────────────────────────────────────────────────

function Editor({
  catalogo,
  formulario,
  setFormulario,
  alGuardar,
}: {
  catalogo: readonly CatalogoEvento[];
  formulario: Formulario;
  setFormulario: (f: Formulario) => void;
  alGuardar: (a: Automatizacion, nueva: boolean) => void;
}) {
  const tx = useTexto();
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const delEvento = catalogo.find((c) => c.evento === formulario.evento);
  const mensajes = delEvento?.mensajes ?? [];
  const mensaje: Mensaje | undefined =
    mensajes.find((m) => m.plantilla_id === formulario.plantilla_id) ?? mensajes[0];
  const dias = formulario.dias.trim() === '' ? null : Number(formulario.dias);
  const diasValidos = dias === null || Number.isInteger(dias) ? dias : null;

  const cambiar = (cambio: Partial<Formulario>) => {
    setFormulario({ ...formulario, ...cambio });
  };

  async function guardar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setErrores({});
    setErrorGeneral(null);
    const datos = {
      nombre: formulario.nombre,
      dias: formulario.dias.trim() === '' ? null : Number(formulario.dias),
      plantilla_id: mensaje?.plantilla_id ?? '',
    };
    try {
      const r =
        formulario.id === null
          ? await crearAutomatizacion({ ...datos, evento: formulario.evento })
          : await actualizarAutomatizacion(formulario.id, datos);
      alGuardar(r, formulario.id === null);
    } catch (error) {
      if (error instanceof ErrorApi && error.campos.length > 0) {
        setErrores(Object.fromEntries(error.campos.map((c) => [c.campo, c.mensaje])));
      } else {
        setErrorGeneral(
          error instanceof ErrorApi ? error.message : 'No pudimos guardar la automatización.',
        );
      }
    } finally {
      setGuardando(false);
    }
  }

  const editando = formulario.id !== null;
  return (
    <section id="editor-automatizacion" className={estilos.editor} aria-labelledby="titulo-editor">
      <h2 id="titulo-editor" className={estilos.titulo}>
        {editando ? 'Editar regla' : 'Crear nueva regla'}
      </h2>
      <p className={estilos.intro}>
        {tx('Cuando ocurra un evento, enviar un mensaje al trabajador — sin escribir código.')}
      </p>
      <form className={estilos.formulario} onSubmit={(e) => void guardar(e)} noValidate>
        <CampoTexto
          etiqueta="Nombre de la regla"
          placeholder="Bienvenida al curso"
          maxLength={100}
          value={formulario.nombre}
          error={errores.nombre ?? null}
          onChange={(e) => {
            cambiar({ nombre: e.target.value });
          }}
        />
        <div className={estilos.fila}>
          <span className={`${estilos.paso} ${estilos.pasoCuando}`} aria-hidden="true">
            CUANDO
          </span>
          <CampoSeleccion
            etiqueta="Evento"
            className={estilos.campoEvento}
            value={formulario.evento}
            disabled={editando}
            ayuda={editando ? 'El evento no cambia: crea otra regla.' : undefined}
            opciones={catalogo.map((c) => ({ valor: c.evento, etiqueta: c.etiqueta }))}
            onChange={(e) => {
              cambiar({ evento: e.target.value as Evento, plantilla_id: '' });
            }}
          />
          <CampoTexto
            etiqueta="Días"
            className={estilos.campoDias}
            type="number"
            inputMode="numeric"
            placeholder={delEvento?.dias_obligatorios === true ? '1 a 90' : '0'}
            ayuda={
              delEvento?.dias_obligatorios === true
                ? 'Obligatorio, de 1 a 90.'
                : 'De 0 a 90; 0 = en el momento.'
            }
            value={formulario.dias}
            error={errores.dias ?? null}
            onChange={(e) => {
              cambiar({ dias: e.target.value });
            }}
          />
          <span className={`${estilos.paso} ${estilos.pasoEntonces}`} aria-hidden="true">
            ENTONCES
          </span>
          <CampoSeleccion
            etiqueta="Mensaje"
            className={estilos.campoMensaje}
            value={mensaje?.plantilla_id ?? ''}
            error={errores.plantilla_id ?? null}
            opciones={mensajes.map((m) => ({ valor: m.plantilla_id, etiqueta: tx(m.asunto) }))}
            onChange={(e) => {
              cambiar({ plantilla_id: e.target.value });
            }}
          />
        </div>
        {errorGeneral ? <Alerta tono="error">{errorGeneral}</Alerta> : null}
        <p className={estilos.previa}>
          Vista previa:{' '}
          <b>
            Cuando {tx(textoCuando(formulario.evento, diasValidos))} → enviar «
            {tx(mensaje?.asunto ?? '—')}
            ».
          </b>
        </p>
        {mensaje ? <VistaMensaje mensaje={mensaje} dias={diasValidos} /> : null}
        <div className={estilos.botones}>
          <Boton type="submit" cargando={guardando}>
            {editando ? 'Guardar cambios' : '+ Crear regla'}
          </Boton>
          {editando ? (
            <Boton
              type="button"
              variante="texto"
              onClick={() => {
                setFormulario(VACIO);
              }}
            >
              Cancelar
            </Boton>
          ) : null}
        </div>
      </form>
    </section>
  );
}

/** Vista previa del mensaje en correo y en WhatsApp (P-113): los textos los define NOVIT. */
function VistaMensaje({ mensaje, dias }: { mensaje: Mensaje; dias: number | null }) {
  const tx = useTexto();
  const deSalud = useMarca().tipo === 'iafas';
  const ver = (texto: string) => vistaPrevia(tx(texto), dias, deSalud);
  return (
    <div className={estilos.vistas}>
      <figure className={estilos.vista} aria-label="Vista previa del correo">
        <figcaption className={estilos.vistaTitulo}>Correo</figcaption>
        <p className={estilos.asunto}>{ver(mensaje.asunto)}</p>
        <p className={estilos.cuerpo}>{ver(mensaje.cuerpo_correo)}</p>
      </figure>
      <figure className={estilos.vista} aria-label="Vista previa del WhatsApp">
        <figcaption className={estilos.vistaTitulo}>WhatsApp</figcaption>
        {mensaje.cuerpo_whatsapp === null ? (
          <p className={estilos.cuerpo}>Este mensaje no tiene versión de WhatsApp.</p>
        ) : (
          <>
            <p className={`${estilos.cuerpo} ${estilos.burbuja}`}>{ver(mensaje.cuerpo_whatsapp)}</p>
            {mensaje.whatsapp_aprobado ? null : (
              <p className={estilos.secundario}>
                Aún sin aprobar por Meta: mientras tanto sale por correo.
              </p>
            )}
          </>
        )}
      </figure>
    </div>
  );
}

// ── Bitácora de envíos (GET /envios) ────────────────────────────────────────

function Bitacora({
  automatizaciones,
  recarga,
}: {
  automatizaciones: readonly Automatizacion[];
  recarga: number;
}) {
  const [filtro, setFiltro] = useState<string>('');
  const [lista, setLista] = useState<ListaEnvios | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);

  useEffect(() => {
    const vista = { vigente: true };
    listarEnvios(1, filtro === '' ? null : filtro).then(
      (r) => {
        if (!vista.vigente) return;
        setLista(r);
        setError(null);
      },
      (e: unknown) => {
        if (vista.vigente) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los envíos.');
        }
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, [filtro, recarga]);

  async function verMas() {
    if (!lista) return;
    setCargandoMas(true);
    try {
      const sig = await listarEnvios(lista.page + 1, filtro === '' ? null : filtro);
      setLista({ ...sig, datos: [...lista.datos, ...sig.datos] });
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar más envíos.');
    } finally {
      setCargandoMas(false);
    }
  }

  const opciones = useMemo(
    () => [
      { valor: '', etiqueta: 'Todos los envíos' },
      ...automatizaciones.map((a) => ({ valor: a.id, etiqueta: a.nombre })),
    ],
    [automatizaciones],
  );

  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-bitacora">
      <div className={estilos.cabeceraBitacora}>
        <h2 id="titulo-bitacora" className={estilos.titulo}>
          Bitácora de envíos
        </h2>
        <CampoSeleccion
          etiqueta="Mostrar"
          className={estilos.filtro}
          value={filtro}
          opciones={opciones}
          onChange={(e) => {
            setFiltro(e.target.value);
          }}
        />
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
      {lista === null && error === null ? (
        <Cargando texto="Cargando envíos…">
          <Silueta forma="bloque" alto={56} />
          <Silueta lineas={3} />
        </Cargando>
      ) : lista === null ? null : lista.total === 0 ? (
        <p className={estilos.vacio}>Aún no hay envíos.</p>
      ) : (
        <div className={`fs-tabla-contenedor ${tabla.interior}`}>
          <table className="fs-tabla">
            <caption className={estilos.oculto}>
              Envíos ({lista.total}), del más reciente al más antiguo
            </caption>
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Destinatario</th>
                <th scope="col">Mensaje</th>
                <th scope="col">Canal</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.datos.map((x) => (
                <tr key={x.id}>
                  <td data-etiqueta="Fecha">{fechaHoraLima(x.creado_en)}</td>
                  <td data-etiqueta="Destinatario">
                    {x.destinatario ?? '—'}
                    <span className={estilos.secundario}>{x.destino}</span>
                  </td>
                  <td data-etiqueta="Mensaje">
                    {x.automatizacion?.nombre ?? x.plantilla}
                    {x.automatizacion ? (
                      <span className={estilos.secundario}>{x.plantilla}</span>
                    ) : null}
                  </td>
                  <td data-etiqueta="Canal">{x.canal === 'whatsapp' ? 'WhatsApp' : 'Correo'}</td>
                  <td data-etiqueta="Estado">
                    <Etiqueta tono={tonoEnvio(x.estado)}>{x.estado_etiqueta}</Etiqueta>
                    {x.intentos > 1 ? (
                      <span className={estilos.secundario}>{x.intentos} intentos</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista && lista.datos.length < lista.total ? (
        <button
          type="button"
          className={estilos.verMas}
          disabled={cargandoMas}
          onClick={() => void verMas()}
        >
          Ver más envíos ({lista.datos.length} de {lista.total})
        </button>
      ) : null}
    </section>
  );
}

function tonoEnvio(estado: string): 'exito' | 'advertencia' | 'error' | 'neutro' {
  if (estado === 'enviado' || estado === 'entregado' || estado === 'leido') return 'exito';
  if (estado === 'en_cola') return 'advertencia';
  if (estado === 'fallido' || estado === 'rebotado') return 'error';
  return 'neutro';
}
