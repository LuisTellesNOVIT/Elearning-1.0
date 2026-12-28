'use client';
import {
  Alerta,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  Casilla,
  Etiqueta,
  Silueta,
  Tarjeta,
} from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useCallback, useEffect, useId, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  type Categoria,
  type Curso,
  enviarJson,
  ErrorApi,
  ESTADOS,
  NIVELES,
  type NivelCurso,
  pedir,
} from '../api';
import estilos from '../cursos.module.css';
import { useRutasEditor } from '../rutas-editor';
import { EditorModulos } from './editor-modulos';
import { FichaCurso } from './ficha-editor';
import { HistorialVersiones } from './historial-versiones';
import { SelectorArchivo } from './selector-archivo';
import { useMarca, useTexto } from '../../../../components/marca';
import { textoDeRuta } from '../../../../lib/clase-leccion';

export type Aviso = { tono: 'exito' | 'error' | 'info'; texto: string } | null;

/**
 * Editor del curso (HU-A03, #67): datos generales, portada, módulos y lecciones, y su estado. T-80
 * (#435): la ficha del curso (RN-CUR-11) y el «Historial de versiones» (P-178 #433).
 */
export function PantallaEditorCurso({ id }: { id: string }) {
  return (
    <PortalConSesion portal="admin" titulo="Editor de curso">
      {() => <EditorCurso id={id} />}
    </PortalConSesion>
  );
}

/** Contenido del editor; lo reutiliza Consola › Catálogo global (HU-S02, #91). */
export function EditorCurso({ id }: { id: string }) {
  const router = useRouter();
  const rutas = useRutasEditor();
  const deSalud = useMarca().tipo === 'iafas';
  const [curso, setCurso] = useState<Curso | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);

  const cargar = useCallback(async () => {
    try {
      setCurso(await pedir<Curso>(`/gestion/cursos/${id}`));
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el curso.');
    }
  }, [id]);

  useEffect(() => {
    pedir<Curso>(`/gestion/cursos/${id}`)
      .then(setCurso)
      .catch((e: unknown) => {
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el curso.');
      });
  }, [id]);

  if (curso === null) {
    return error !== null ? (
      <Alerta tono="error" role="alert">
        {error}
      </Alerta>
    ) : (
      <Cargando texto="Cargando el curso…">
        <Silueta forma="bloque" alto={48} />
        <Silueta forma="tarjeta" alto={320} />
      </Cargando>
    );
  }

  async function cambiarEstado(accion: 'publicar' | 'archivar' | 'eliminar') {
    if (curso === null) return;
    setAviso(null);
    try {
      if (accion === 'eliminar') {
        if (
          !window.confirm(`¿Eliminar el curso «${curso.titulo}»? Esta acción no se puede deshacer.`)
        )
          return;
        await pedir(`/cursos/${curso.id}`, { method: 'DELETE' });
        router.push(rutas.lista);
        return;
      }
      if (
        accion === 'archivar' &&
        !window.confirm(
          `¿Archivar «${curso.titulo}»? No admitirá matrículas nuevas; quienes ya lo cursan pueden terminarlo.`,
        )
      )
        return;
      setCurso(await pedir<Curso>(`/cursos/${curso.id}/${accion}`, { method: 'POST' }));
      setAviso({
        tono: 'exito',
        texto: accion === 'publicar' ? 'El curso quedó publicado.' : 'El curso quedó archivado.',
      });
    } catch (e) {
      setAviso({ tono: 'error', texto: e instanceof ErrorApi ? e.message : 'Ocurrió un error.' });
    }
  }

  const estado = ESTADOS[curso.estado];
  const editable = curso.editable;
  // En un curso del catálogo general la API responde 403 a la evaluación: el gestor del plan no ve el enlace.
  const verEvaluacion = editable || !deSalud;
  const publicadoAlgunaVez = curso.publicado_en !== null || curso.estado !== 'borrador';

  return (
    <div className={estilos.pantalla}>
      <div className={estilos.cabecera}>
        <Link href={rutas.lista} className={estilos.enlace}>
          ← {rutas.etiquetaLista}
        </Link>
        <Etiqueta tono={estado.tono}>{estado.etiqueta.toUpperCase()}</Etiqueta>
        {publicadoAlgunaVez ? (
          <span className={estilos.detalle}>Versión {curso.version}</span>
        ) : null}
        <div className={estilos.cabeceraBotones}>
          {/* T-80 (#435; P-178 #433, punto 12): solo lectura, desde la auditoría. */}
          <HistorialVersiones cursoId={curso.id} />
          {editable ? (
            <>
              {curso.estado === 'borrador' ? (
                <Boton variante="secundario" onClick={() => void cambiarEstado('eliminar')}>
                  Eliminar
                </Boton>
              ) : null}
              {curso.estado === 'publicado' ? (
                <Boton variante="secundario" onClick={() => void cambiarEstado('archivar')}>
                  Archivar
                </Boton>
              ) : null}
              {curso.estado === 'archivado' && curso.matriculas_activas === 0 ? (
                <Boton variante="secundario" onClick={() => void cambiarEstado('eliminar')}>
                  Eliminar
                </Boton>
              ) : null}
              {curso.estado !== 'publicado' ? (
                <Boton onClick={() => void cambiarEstado('publicar')}>
                  {curso.estado === 'archivado' ? 'Volver a publicar' : 'Publicar'}
                </Boton>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <div aria-live="polite">
        {aviso !== null ? (
          <Alerta tono={aviso.tono} role={aviso.tono === 'error' ? 'alert' : undefined}>
            {aviso.texto}
          </Alerta>
        ) : null}
      </div>

      {!editable ? (
        <Alerta tono="info">
          Este curso es del catálogo general: lo puedes ver, pero solo NOVIT lo edita.
        </Alerta>
      ) : null}

      {editable && curso.estado === 'publicado' ? (
        <Alerta tono="info" titulo="Curso publicado">
          Si cambias el contenido de una lección, agregas o eliminas una, se crea la versión{' '}
          {curso.version + 1}: quienes lo están cursando conservan lo que no cambió y retoman lo
          nuevo. Quienes ya lo terminaron no se ven afectados.
        </Alerta>
      ) : null}

      {editable && curso.estado !== 'publicado' && curso.faltantes.length > 0 ? (
        <Alerta tono="advertencia" titulo="Para publicar falta">
          <ul className={estilos.faltantes}>
            {curso.faltantes.map((f) => (
              <li key={`${f.campo}-${f.codigo}`}>{sinPrefijo(f.mensaje)}</li>
            ))}
          </ul>
        </Alerta>
      ) : null}

      <div className={estilos.columnas}>
        <div className={estilos.columnaPrincipal}>
          <InformacionGeneral
            curso={curso}
            editable={editable}
            codigoFijo={publicadoAlgunaVez}
            alGuardar={(nuevo) => {
              setCurso(nuevo);
              setAviso({ tono: 'exito', texto: 'Guardamos los cambios del curso.' });
            }}
          />
          <FichaCurso
            key={`ficha-${curso.id}`}
            curso={curso}
            editable={editable}
            alGuardar={(nuevo, texto) => {
              setCurso(nuevo);
              setAviso({ tono: 'exito', texto });
            }}
          />
          <EditorModulos
            curso={curso}
            editable={editable}
            alCambiar={(texto) => {
              if (texto !== null) setAviso(texto);
              void cargar();
            }}
          />
        </div>
        <Tarjeta titulo="Resumen" nivelTitulo={2} className={estilos.lateral}>
          <dl className={estilos.resumen}>
            <dt>Código</dt>
            <dd>{curso.codigo}</dd>
            <dt>Duración</dt>
            <dd>{curso.duracion_min} min</dd>
            <dt>Matrículas activas</dt>
            <dd>{curso.matriculas_activas ?? '—'}</dd>
            <dt>Banco de preguntas</dt>
            <dd>
              {curso.preguntas_en_banco} preguntas
              {curso.cantidad_sorteo !== null ? ` · sortea ${String(curso.cantidad_sorteo)}` : ''}
            </dd>
            {rutas.catalogoGlobal ? (
              <dd>
                <Link href={rutas.banco(curso.id)}>Editar banco de preguntas →</Link>
              </dd>
            ) : null}
            {verEvaluacion ? (
              <>
                <dt>Evaluación</dt>
                <dd>
                  <Link href={rutas.evaluacion(curso.id)}>Configurar evaluación →</Link>
                </dd>
              </>
            ) : null}
            {rutas.matriculados !== null ? (
              <>
                <dt>Matriculados</dt>
                <dd>
                  <Link href={rutas.matriculados(curso.id)}>Ver matriculados →</Link>
                </dd>
              </>
            ) : null}
          </dl>
        </Tarjeta>
      </div>
    </div>
  );
}

function InformacionGeneral({
  curso,
  editable,
  codigoFijo,
  alGuardar,
}: {
  curso: Curso;
  editable: boolean;
  codigoFijo: boolean;
  alGuardar: (curso: Curso) => void;
}) {
  const tx = useTexto();
  const idDescripcion = useId();
  const [categorias, setCategorias] = useState<Categoria[]>([curso.categoria]);
  const [datos, setDatos] = useState({
    titulo: curso.titulo,
    codigo: curso.codigo,
    categoria_id: curso.categoria.id,
    nivel: curso.nivel,
    descripcion: curso.descripcion,
    obligatorio: curso.obligatorio,
    alto_riesgo: curso.alto_riesgo,
  });
  const [error, setError] = useState<ErrorApi | null>(null);
  const [errorPortada, setErrorPortada] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!editable) return;
    pedir<Categoria[]>('/gestion/categorias')
      .then(setCategorias)
      .catch(() => undefined);
  }, [editable]);

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const cambios = codigoFijo ? { ...datos, codigo: undefined } : datos;
      alGuardar(await pedir<Curso>(`/cursos/${curso.id}`, enviarJson('PATCH', cambios)));
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No se pudo guardar.'));
    } finally {
      setEnviando(false);
    }
  }

  async function usarPortada(recursoId: string) {
    setErrorPortada(null);
    try {
      alGuardar(
        await pedir<Curso>(
          `/cursos/${curso.id}`,
          enviarJson('PATCH', { portada_recurso_id: recursoId }),
        ),
      );
    } catch (e) {
      setErrorPortada(
        e instanceof ErrorApi ? (e.campos[0]?.mensaje ?? e.message) : 'No se pudo usar la portada.',
      );
    }
  }

  const general = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <Tarjeta titulo="Información general" nivelTitulo={2}>
      <form className={estilos.formulario} onSubmit={(e) => void guardar(e)} noValidate>
        {general !== null ? (
          <Alerta tono="error" role="alert">
            {general}
          </Alerta>
        ) : null}
        <CampoTexto
          etiqueta="Título"
          required
          maxLength={120}
          disabled={!editable}
          value={datos.titulo}
          error={error?.campo('titulo')}
          onChange={(e) => {
            setDatos({ ...datos, titulo: e.target.value });
          }}
        />
        <div className="fs-campo">
          <label htmlFor={idDescripcion} className="fs-campo__etiqueta">
            Descripción
          </label>
          <textarea
            id={idDescripcion}
            className={`fs-campo__control ${estilos.areaTexto}`}
            rows={4}
            maxLength={2000}
            disabled={!editable}
            value={editable ? datos.descripcion : textoDeRuta(datos.descripcion)}
            onChange={(e) => {
              setDatos({ ...datos, descripcion: e.target.value });
            }}
          />
        </div>
        <div className={estilos.rejilla}>
          <CampoTexto
            etiqueta="Código"
            maxLength={6}
            disabled={!editable || codigoFijo}
            ayuda={
              codigoFijo
                ? 'No se puede cambiar en un curso publicado.'
                : 'De 2 a 6 letras mayúsculas o números.'
            }
            value={datos.codigo}
            error={error?.campo('codigo')}
            onChange={(e) => {
              setDatos({ ...datos, codigo: e.target.value.toUpperCase() });
            }}
          />
          <CampoSeleccion
            etiqueta="Categoría"
            disabled={!editable}
            opciones={categorias.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
            value={datos.categoria_id}
            onChange={(e) => {
              setDatos({ ...datos, categoria_id: e.target.value });
            }}
          />
          <CampoSeleccion
            etiqueta="Nivel"
            disabled={!editable}
            opciones={(Object.keys(NIVELES) as NivelCurso[]).map((n) => ({
              valor: n,
              etiqueta: NIVELES[n],
            }))}
            value={datos.nivel}
            onChange={(e) => {
              setDatos({ ...datos, nivel: e.target.value as NivelCurso });
            }}
          />
        </div>
        <Casilla
          etiqueta="Curso obligatorio"
          disabled={!editable}
          checked={datos.obligatorio}
          onChange={(e) => {
            setDatos({ ...datos, obligatorio: e.target.checked });
          }}
        />
        <Casilla
          etiqueta={tx('Para puestos de alto riesgo')}
          disabled={!editable}
          checked={datos.alto_riesgo}
          onChange={(e) => {
            setDatos({ ...datos, alto_riesgo: e.target.checked });
          }}
        />
        {editable ? (
          <div className={estilos.acciones}>
            <Boton type="submit" cargando={enviando}>
              Guardar
            </Boton>
          </div>
        ) : null}
      </form>

      <h3 className={estilos.subtitulo}>Portada</h3>
      {curso.portada !== null ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada del almacenamiento.
        <img className={estilos.portada} src={curso.portada} alt={`Portada de ${curso.titulo}`} />
      ) : null}
      {editable ? (
        <SelectorArchivo
          cursoId={curso.id}
          tipo="portada"
          texto="Arrastra aquí la imagen de portada o"
          ayuda="JPG, PNG o WebP de al menos 1280×720 píxeles y hasta 5 MB. Se recorta a 16:9."
          error={errorPortada}
          alSubir={(recurso) => void usarPortada(recurso.id)}
          alFallar={setErrorPortada}
        />
      ) : null}
    </Tarjeta>
  );
}

/** «Para publicar falta: portada.» → «Portada»: el título del aviso ya lo dice. */
function sinPrefijo(mensaje: string): string {
  const resto = mensaje.replace(/^Para publicar falta: /, '').replace(/\.$/, '');
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}
