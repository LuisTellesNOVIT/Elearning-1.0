'use client';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Casilla, Tarjeta } from '@novit/ui';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import {
  type Curso,
  enviarJson,
  ErrorApi,
  type Leccion,
  type Modulo,
  pedir,
  type Recurso,
  type ResultadoEdicion,
  SUBIDA_DE_TIPO,
  tamanoLegible,
  TIPOS_LECCION,
  type TipoLeccion,
} from '../api';
import { tituloEnEditor } from '../../../../lib/clase-leccion';
import { VisorScorm } from '../../../../components/visor-scorm';
import estilos from '../cursos.module.css';
import type { Aviso } from './editor-curso';
import { SelectorArchivo } from './selector-archivo';

interface Props {
  curso: Curso;
  editable: boolean;
  alCambiar: (aviso: Aviso) => void;
}

/** La vista previa corre el paquete en el visor aislado del reproductor, sin guardar nada (T-19 #184). */
const ALUMNO_VISTA_PREVIA = { id: 'vista-previa', nombre: 'Vista previa' };

const mensajeDe = (e: unknown, defecto: string) =>
  e instanceof ErrorApi ? (e.campos[0]?.mensaje ?? e.message) : defecto;

/** Aviso de RN-CUR-05 tras un cambio que creó versión. */
function avisoVersion(r: ResultadoEdicion, texto: string): Aviso {
  if (!r.version_nueva) return { tono: 'exito', texto };
  const n = r.matriculas_actualizadas;
  return {
    tono: 'info',
    texto: `${texto} Se creó la versión ${String(r.version)}${
      n > 0 ? `: ${String(n)} ${n === 1 ? 'matrícula pasó' : 'matrículas pasaron'} a ella.` : '.'
    }`,
  };
}

/** Lección de este módulo pedida con ?leccion={id} en la URL (T-49 #340). */
function leccionDestino(lecciones: Leccion[]): Leccion | undefined {
  if (typeof window === 'undefined') return undefined;
  const id = new URLSearchParams(window.location.search).get('leccion');
  return id === null ? undefined : lecciones.find((l) => l.id === id);
}

/** Módulos y lecciones del curso (RN-CUR-09) con el aviso de versión (RN-CUR-05). */
export function EditorModulos({ curso, editable, alCambiar }: Props) {
  const [nuevoModulo, setNuevoModulo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ejecutar(accion: () => Promise<Aviso>) {
    setError(null);
    try {
      alCambiar(await accion());
    } catch (e) {
      setError(mensajeDe(e, 'Ocurrió un error.'));
    }
  }

  async function agregarModulo(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const titulo = nuevoModulo ?? '';
    await ejecutar(async () => {
      await pedir(`/cursos/${curso.id}/modulos`, enviarJson('POST', { titulo }));
      setNuevoModulo(null);
      return { tono: 'exito', texto: `Agregamos el módulo «${titulo.trim()}».` };
    });
  }

  return (
    <Tarjeta titulo="Módulos y lecciones" nivelTitulo={2}>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      {curso.modulos.length === 0 ? (
        <p className={estilos.vacio}>Este curso aún no tiene módulos.</p>
      ) : null}
      <ol className={estilos.modulos}>
        {curso.modulos.map((m) => (
          <ModuloEditable
            key={m.id}
            curso={curso}
            modulo={m}
            total={curso.modulos.length}
            editable={editable}
            ejecutar={ejecutar}
          />
        ))}
      </ol>
      {editable ? (
        nuevoModulo === null ? (
          <Boton
            variante="secundario"
            onClick={() => {
              setNuevoModulo('');
            }}
          >
            + Agregar módulo
          </Boton>
        ) : (
          <form className={estilos.enLinea} onSubmit={(e) => void agregarModulo(e)}>
            <CampoTexto
              etiqueta="Nombre del módulo"
              required
              maxLength={120}
              value={nuevoModulo}
              onChange={(e) => {
                setNuevoModulo(e.target.value);
              }}
            />
            <Boton type="submit">Agregar</Boton>
            <Boton
              type="button"
              variante="secundario"
              onClick={() => {
                setNuevoModulo(null);
              }}
            >
              Cancelar
            </Boton>
          </form>
        )
      ) : null}
    </Tarjeta>
  );
}

function ModuloEditable({
  curso,
  modulo,
  total,
  editable,
  ejecutar,
}: {
  curso: Curso;
  modulo: Modulo;
  total: number;
  editable: boolean;
  ejecutar: (accion: () => Promise<Aviso>) => Promise<void>;
}) {
  // «Abrir en el editor» de Contenido SCORM (T-49 #340, P-161 #339) llega con ?leccion={id}: si el
  // curso se puede editar, la lección empieza con su formulario abierto, y la vista va a ella.
  const [leccionAbierta, setLeccionAbierta] = useState<Leccion | 'nueva' | null>(() =>
    editable ? (leccionDestino(modulo.lecciones) ?? null) : null,
  );
  const destinoAtendido = useRef(false);

  useEffect(() => {
    if (destinoAtendido.current) return;
    destinoAtendido.current = true;
    const destino = leccionDestino(modulo.lecciones);
    if (destino === undefined) return;
    const fila = document.getElementById(`leccion-${destino.id}`);
    fila?.scrollIntoView({ block: 'start' });
    fila?.focus({ preventScroll: true });
  }, [modulo.lecciones]);

  const mover = (orden: number) =>
    ejecutar(async () => {
      await pedir(`/modulos/${modulo.id}`, enviarJson('PATCH', { orden }));
      return null;
    });

  const eliminar = () =>
    ejecutar(async () => {
      if (!window.confirm(`¿Eliminar el módulo «${modulo.titulo}» con sus lecciones?`)) return null;
      const r = await pedir<ResultadoEdicion>(`/modulos/${modulo.id}`, { method: 'DELETE' });
      return avisoVersion(r, 'Eliminamos el módulo.');
    });

  const eliminarLeccion = (l: Leccion) =>
    ejecutar(async () => {
      if (!window.confirm(`¿Eliminar la lección «${l.titulo}»?`)) return null;
      const r = await pedir<ResultadoEdicion>(`/lecciones/${l.id}`, { method: 'DELETE' });
      return avisoVersion(r, 'Eliminamos la lección.');
    });

  return (
    <li className={estilos.modulo}>
      <div className={estilos.moduloCabecera}>
        <h3 className={estilos.moduloTitulo}>
          Módulo {modulo.orden} · {modulo.titulo}
        </h3>
        {editable ? (
          <div className={estilos.botonesFila}>
            <Boton
              variante="secundario"
              disabled={modulo.orden === 1}
              aria-label={`Subir el módulo ${modulo.titulo}`}
              onClick={() => void mover(modulo.orden - 1)}
            >
              ↑
            </Boton>
            <Boton
              variante="secundario"
              disabled={modulo.orden === total}
              aria-label={`Bajar el módulo ${modulo.titulo}`}
              onClick={() => void mover(modulo.orden + 1)}
            >
              ↓
            </Boton>
            <Boton variante="secundario" onClick={() => void eliminar()}>
              Eliminar módulo
            </Boton>
          </div>
        ) : null}
      </div>
      <ol className={estilos.lecciones}>
        {modulo.lecciones.map((l) => (
          <li key={l.id} id={`leccion-${l.id}`} tabIndex={-1} className={estilos.leccion}>
            <span className={estilos.leccionTipo}>
              {l.tipo === 'sesion_vivo' ? 'Sesión en vivo' : TIPOS_LECCION[l.tipo]}
            </span>
            <span className={estilos.leccionTitulo}>{tituloEnEditor(l.titulo)}</span>
            <span className={estilos.detalle}>{l.duracion_min} min</span>
            {l.materiales.length > 0 ? (
              <span className={estilos.detalle}>
                {l.materiales.length} {l.materiales.length === 1 ? 'material' : 'materiales'}
              </span>
            ) : null}
            {editable ? (
              <span className={estilos.botonesFila}>
                <Boton
                  variante="secundario"
                  onClick={() => {
                    setLeccionAbierta(l);
                  }}
                >
                  Editar<span className={estilos.oculto}> {tituloEnEditor(l.titulo)}</span>
                </Boton>
                <Boton variante="secundario" onClick={() => void eliminarLeccion(l)}>
                  Eliminar<span className={estilos.oculto}> {tituloEnEditor(l.titulo)}</span>
                </Boton>
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {leccionAbierta !== null ? (
        <FormularioLeccion
          curso={curso}
          moduloId={modulo.id}
          leccion={leccionAbierta === 'nueva' ? null : leccionAbierta}
          alCerrar={(aviso) => {
            setLeccionAbierta(null);
            if (aviso !== undefined) void ejecutar(() => Promise.resolve(aviso));
          }}
        />
      ) : editable ? (
        <Boton
          variante="secundario"
          onClick={() => {
            setLeccionAbierta('nueva');
          }}
        >
          + Agregar lección
        </Boton>
      ) : null}
    </li>
  );
}

interface MaterialEnEdicion {
  recurso_id: string;
  nombre: string;
  archivo: string;
}

/** Alta y edición de una lección con su contenido principal y sus materiales (RN-CUR-09). */
function FormularioLeccion({
  curso,
  moduloId,
  leccion,
  alCerrar,
}: {
  curso: Curso;
  moduloId: string;
  leccion: Leccion | null;
  alCerrar: (aviso?: Aviso) => void;
}) {
  const idTexto = useId();
  const tipoInicial: TipoLeccion =
    leccion === null || leccion.tipo === 'sesion_vivo' ? 'video' : leccion.tipo;
  const [tipo, setTipo] = useState<TipoLeccion>(tipoInicial);
  const [titulo, setTitulo] = useState(leccion?.titulo ?? '');
  const [duracion, setDuracion] = useState(String(leccion?.duracion_min ?? 5));
  const [texto, setTexto] = useState(leccion?.contenido_texto ?? '');
  const [url, setUrl] = useState(leccion?.url ?? '');
  const [recurso, setRecurso] = useState<Recurso | null>(leccion?.recurso ?? null);
  const [offline, setOffline] = useState(leccion?.permite_offline ?? false);
  const [materiales, setMateriales] = useState<MaterialEnEdicion[]>(
    leccion?.materiales.map((m) => ({
      recurso_id: m.recurso.id,
      nombre: m.nombre,
      archivo: m.recurso.nombre,
    })) ?? [],
  );
  const [error, setError] = useState<ErrorApi | null>(null);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [errorMaterial, setErrorMaterial] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const paquete = recurso?.paquetes_scorm[0] ?? null;
  const [vistaPrevia, setVistaPrevia] = useState(false);

  // RN-CUR-10: el paquete se procesa en cola; se consulta su estado hasta que termine.
  useEffect(() => {
    if (recurso === null || paquete?.estado !== 'procesando') return;
    const temporizador = setTimeout(() => {
      pedir<Recurso>(`/recursos/${recurso.id}`)
        .then(setRecurso)
        .catch(() => undefined);
    }, 1500);
    return () => {
      clearTimeout(temporizador);
    };
  }, [recurso, paquete?.estado]);

  async function alSubirPrincipal(r: Recurso) {
    setErrorArchivo(null);
    if (tipo !== 'scorm') {
      setRecurso(r);
      return;
    }
    try {
      setRecurso(await pedir<Recurso>('/scorm', enviarJson('POST', { recurso_id: r.id })));
    } catch (e) {
      setErrorArchivo(mensajeDe(e, 'No se pudo registrar el paquete.'));
    }
  }

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEnviando(true);
    setError(null);
    const contenido =
      tipo === 'texto'
        ? { contenido_texto: texto }
        : tipo === 'enlace'
          ? { url: url.trim() }
          : recurso !== null
            ? { recurso_id: recurso.id }
            : {};
    const cuerpo = {
      titulo,
      tipo,
      duracion_min: Number.parseInt(duracion, 10) || 0,
      permite_offline: offline,
      materiales: materiales.map((m) => ({ recurso_id: m.recurso_id, nombre: m.nombre })),
      ...contenido,
    };
    try {
      const r =
        leccion === null
          ? await pedir<ResultadoEdicion>(
              `/modulos/${moduloId}/lecciones`,
              enviarJson('POST', cuerpo),
            )
          : await pedir<ResultadoEdicion>(`/lecciones/${leccion.id}`, enviarJson('PATCH', cuerpo));
      alCerrar(
        avisoVersion(r, leccion === null ? 'Agregamos la lección.' : 'Guardamos la lección.'),
      );
    } catch (e) {
      setError(
        e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No se pudo guardar la lección.'),
      );
      setEnviando(false);
    }
  }

  const tipoSubida = SUBIDA_DE_TIPO[tipo];
  const errorRecurso = error?.campo('recurso_id') ?? null;
  const general = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <form className={estilos.formularioLeccion} onSubmit={(e) => void guardar(e)} noValidate>
      <h4 className={estilos.subtitulo}>
        {leccion === null ? 'Nueva lección' : `Editar «${leccion.titulo}»`}
      </h4>
      {general !== null ? (
        <Alerta tono="error" role="alert">
          {general}
        </Alerta>
      ) : null}
      {curso.estado === 'publicado' && leccion !== null ? (
        <p className={estilos.ayuda}>
          Cambiar el contenido principal crea la versión {curso.version + 1}. El título, la duración
          y los materiales no crean versión.
        </p>
      ) : null}
      <div className={estilos.rejilla}>
        <CampoTexto
          etiqueta="Título de la lección"
          required
          maxLength={120}
          value={titulo}
          error={error?.campo('titulo')}
          onChange={(e) => {
            setTitulo(e.target.value);
          }}
        />
        <CampoSeleccion
          etiqueta="Tipo de lección"
          opciones={(Object.keys(TIPOS_LECCION) as TipoLeccion[]).map((t) => ({
            valor: t,
            etiqueta: TIPOS_LECCION[t],
          }))}
          value={tipo}
          error={error?.campo('tipo')}
          onChange={(e) => {
            setTipo(e.target.value as TipoLeccion);
            setRecurso(null);
            setErrorArchivo(null);
          }}
        />
        <CampoTexto
          etiqueta="Duración (min)"
          type="number"
          min={0}
          max={600}
          value={duracion}
          error={error?.campo('duracion_min')}
          onChange={(e) => {
            setDuracion(e.target.value);
          }}
        />
      </div>

      {tipo === 'texto' ? (
        <div className="fs-campo">
          <label htmlFor={idTexto} className="fs-campo__etiqueta">
            Texto de la lección
          </label>
          <textarea
            id={idTexto}
            className={`fs-campo__control ${estilos.areaTexto}`}
            rows={8}
            value={texto}
            aria-invalid={error?.campo('contenido_texto') ? true : undefined}
            aria-describedby={`${idTexto}-ayuda`}
            onChange={(e) => {
              setTexto(e.target.value);
            }}
          />
          <p id={`${idTexto}-ayuda`} className={estilos.ayuda}>
            Hasta 50,000 caracteres. Admite párrafos, negritas, listas y enlaces.
          </p>
          {error?.campo('contenido_texto') ? (
            <p className={estilos.error} role="alert">
              {error.campo('contenido_texto')}
            </p>
          ) : null}
        </div>
      ) : null}

      {tipo === 'enlace' ? (
        <CampoTexto
          etiqueta="Enlace"
          type="url"
          placeholder="https://"
          value={url}
          error={error?.campo('url')}
          onChange={(e) => {
            setUrl(e.target.value);
          }}
        />
      ) : null}

      {tipoSubida !== undefined ? (
        <div>
          {recurso !== null ? (
            <p className={estilos.archivo}>
              <strong>{recurso.nombre}</strong> · {tamanoLegible(recurso.bytes)}
              {paquete !== null ? (
                <span role="status">
                  {' · '}
                  {paquete.estado === 'procesando'
                    ? 'Procesando el paquete…'
                    : paquete.estado === 'listo'
                      ? `SCORM ${paquete.version_scorm ?? ''} listo`
                      : 'El paquete tiene errores'}
                </span>
              ) : null}
            </p>
          ) : null}
          {paquete?.estado === 'error' ? (
            <Alerta tono="error" titulo="Motivo">
              {paquete.error}
            </Alerta>
          ) : null}
          {recurso !== null &&
          paquete?.estado === 'listo' &&
          paquete.url_vista_previa !== null &&
          paquete.version_scorm !== null ? (
            <>
              <Boton
                variante="texto"
                aria-expanded={vistaPrevia}
                onClick={() => {
                  setVistaPrevia((v) => !v);
                }}
              >
                {vistaPrevia ? 'Cerrar la vista previa' : 'Vista previa del paquete'}
              </Boton>
              {vistaPrevia ? (
                <VisorScorm
                  scorm={{
                    version: paquete.version_scorm,
                    url: paquete.url_vista_previa,
                    estado: null,
                  }}
                  titulo={recurso.nombre}
                  alumno={ALUMNO_VISTA_PREVIA}
                />
              ) : null}
            </>
          ) : null}
          <SelectorArchivo
            cursoId={curso.id}
            tipo={tipoSubida}
            texto={
              recurso === null
                ? 'Arrastra aquí el archivo o'
                : 'Para reemplazarlo, arrastra otro archivo o'
            }
            ayuda={AYUDA_SUBIDA[tipoSubida] ?? ''}
            error={errorArchivo ?? errorRecurso}
            alSubir={(r) => void alSubirPrincipal(r)}
            alFallar={setErrorArchivo}
          />
        </div>
      ) : null}

      <Casilla
        etiqueta="Se puede descargar para verla sin conexión"
        checked={offline}
        onChange={(e) => {
          setOffline(e.target.checked);
        }}
      />

      <fieldset className={estilos.materiales}>
        <legend className={estilos.subtitulo}>Materiales de apoyo</legend>
        {materiales.length === 0 ? <p className={estilos.ayuda}>Sin materiales.</p> : null}
        <ul className={estilos.listaMateriales}>
          {materiales.map((m, i) => (
            <li key={m.recurso_id} className={estilos.material}>
              <CampoTexto
                etiqueta={`Nombre del material ${String(i + 1)}`}
                value={m.nombre}
                maxLength={150}
                ayuda={m.archivo}
                error={error?.campo(`materiales.${String(i)}.nombre`)}
                onChange={(e) => {
                  setMateriales(
                    materiales.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)),
                  );
                }}
              />
              <Boton
                type="button"
                variante="secundario"
                onClick={() => {
                  setMateriales(materiales.filter((_, j) => j !== i));
                }}
              >
                Quitar<span className={estilos.oculto}> {m.nombre}</span>
              </Boton>
            </li>
          ))}
        </ul>
        <SelectorArchivo
          cursoId={curso.id}
          tipo="otro"
          texto="Agrega un material de apoyo (PDF, imagen u otro archivo):"
          ayuda="Hasta 50 MB por archivo."
          error={errorMaterial}
          alSubir={(r) => {
            setErrorMaterial(null);
            setMateriales([
              ...materiales,
              { recurso_id: r.id, nombre: r.nombre.replace(/\.[^.]+$/, ''), archivo: r.nombre },
            ]);
          }}
          alFallar={setErrorMaterial}
        />
      </fieldset>

      <div className={estilos.acciones}>
        <Boton type="submit" cargando={enviando} disabled={paquete?.estado === 'procesando'}>
          Guardar lección
        </Boton>
        <Boton
          type="button"
          variante="secundario"
          onClick={() => {
            alCerrar();
          }}
        >
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

/**
 * P-170 (#370, T-67 #387): hasta la migración a AWS (#98) se reproduce el MP4 original, sin HLS;
 * por eso se recomienda 720p como máximo, sin bloquear la subida.
 */
const AYUDA_SUBIDA: Partial<Record<string, string>> = {
  video:
    'MP4 de hasta 2048 MB. Recomendamos 720p como máximo para que se vea bien con conexión lenta.',
  pdf: 'PDF de hasta 50 MB.',
  presentacion: 'PPTX, PPT o PDF de hasta 100 MB.',
  scorm: 'ZIP SCORM 1.2 o 2004 de hasta 500 MB, con imsmanifest.xml en la raíz.',
};
