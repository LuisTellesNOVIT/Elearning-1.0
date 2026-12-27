'use client';
/**
 * «Ficha del curso» en el editor (T-80 #435; P-178 #433, punto 2; RN-CUR-11; prototipo
 * `is.adminEditor`): instructor, «Lo que aprenderás», habilidades y video de presentación. Todo es
 * opcional: lo vacío no se muestra al trabajador. Guardar no crea versión (decisión #158).
 */
import { LIMITES_FICHA } from '@novit/reglas';
import { Alerta, Boton, CampoTexto, Tarjeta } from '@novit/ui';
import { type SubmitEvent, useId, useState } from 'react';
import { type Curso, enviarJson, ErrorApi, pedir } from '../api';
import estilos from '../cursos.module.css';
import { SelectorArchivo } from './selector-archivo';
import { useTexto } from '../../../../components/marca';

/** Un punto por línea. */
const lineas = (texto: string): string[] =>
  texto
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');

/** Habilidades separadas por comas. */
const porComas = (texto: string): string[] =>
  texto
    .split(',')
    .map((h) => h.trim())
    .filter((h) => h !== '');

export function FichaCurso({
  curso,
  editable,
  alGuardar,
}: {
  curso: Curso;
  editable: boolean;
  alGuardar: (curso: Curso, texto: string) => void;
}) {
  const tx = useTexto();
  const idAprendizajes = useId();
  const [datos, setDatos] = useState({
    instructor_nombre: curso.instructor_nombre ?? '',
    instructor_cargo: curso.instructor_cargo ?? '',
    aprendizajes: curso.aprendizajes.join('\n'),
    habilidades: curso.habilidades.join(', '),
  });
  const [error, setError] = useState<ErrorApi | null>(null);
  const [errorVideo, setErrorVideo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const nuevo = await pedir<Curso>(
        `/cursos/${curso.id}`,
        enviarJson('PATCH', {
          instructor_nombre: datos.instructor_nombre,
          instructor_cargo: datos.instructor_cargo,
          aprendizajes: lineas(datos.aprendizajes),
          habilidades: porComas(datos.habilidades),
        }),
      );
      setDatos({
        instructor_nombre: nuevo.instructor_nombre ?? '',
        instructor_cargo: nuevo.instructor_cargo ?? '',
        aprendizajes: nuevo.aprendizajes.join('\n'),
        habilidades: nuevo.habilidades.join(', '),
      });
      alGuardar(nuevo, 'Guardamos la ficha del curso.');
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No se pudo guardar.'));
    } finally {
      setEnviando(false);
    }
  }

  async function usarVideo(recursoId: string | null) {
    setErrorVideo(null);
    try {
      alGuardar(
        await pedir<Curso>(
          `/cursos/${curso.id}`,
          enviarJson('PATCH', { video_presentacion_recurso_id: recursoId }),
        ),
        recursoId === null
          ? 'Quitamos el video de presentación.'
          : 'Guardamos el video de presentación.',
      );
    } catch (e) {
      setErrorVideo(
        e instanceof ErrorApi ? (e.campos[0]?.mensaje ?? e.message) : 'No se pudo usar el video.',
      );
    }
  }

  const general = error !== null && error.campos.length === 0 ? error.message : null;
  const errorAprendizajes = error?.campo('aprendizajes') ?? null;

  return (
    <Tarjeta titulo="Ficha del curso" nivelTitulo={2}>
      <p className={estilos.ayuda}>
        {tx('Opcional. Lo que dejes vacío no se muestra al trabajador en el detalle del curso.')}
      </p>
      <form className={estilos.formulario} onSubmit={(e) => void guardar(e)} noValidate>
        {general !== null ? (
          <Alerta tono="error" role="alert">
            {general}
          </Alerta>
        ) : null}
        <div className={estilos.rejilla}>
          <CampoTexto
            etiqueta="Instructor"
            maxLength={LIMITES_FICHA.instructor}
            disabled={!editable}
            placeholder="Ing. Lucía Paredes"
            value={datos.instructor_nombre}
            error={error?.campo('instructor_nombre')}
            onChange={(e) => {
              setDatos({ ...datos, instructor_nombre: e.target.value });
            }}
          />
          <CampoTexto
            etiqueta="Cargo o especialidad del instructor"
            maxLength={LIMITES_FICHA.instructor}
            disabled={!editable}
            placeholder={tx('Instructora · Especialista SST')}
            value={datos.instructor_cargo}
            error={error?.campo('instructor_cargo')}
            onChange={(e) => {
              setDatos({ ...datos, instructor_cargo: e.target.value });
            }}
          />
        </div>
        <div className="fs-campo">
          <label htmlFor={idAprendizajes} className="fs-campo__etiqueta">
            Lo que aprenderás
          </label>
          <textarea
            id={idAprendizajes}
            className={`fs-campo__control ${estilos.areaTexto}`}
            rows={4}
            disabled={!editable}
            aria-describedby={`${idAprendizajes}-ayuda`}
            aria-invalid={errorAprendizajes !== null || undefined}
            value={datos.aprendizajes}
            onChange={(e) => {
              setDatos({ ...datos, aprendizajes: e.target.value });
            }}
          />
          <p id={`${idAprendizajes}-ayuda`} className={estilos.ayuda}>
            Un punto por línea: hasta {LIMITES_FICHA.aprendizajes} de {LIMITES_FICHA.aprendizaje}{' '}
            caracteres.
          </p>
          {errorAprendizajes !== null ? (
            <p className={estilos.error} role="alert">
              {errorAprendizajes}
            </p>
          ) : null}
        </div>
        <CampoTexto
          etiqueta="Habilidades que ganarás"
          disabled={!editable}
          placeholder="Primeros auxilios, Uso del DEA"
          ayuda={`Sepáralas con comas: hasta ${String(LIMITES_FICHA.habilidades)} de ${String(LIMITES_FICHA.habilidad)} caracteres.`}
          value={datos.habilidades}
          error={error?.campo('habilidades')}
          onChange={(e) => {
            setDatos({ ...datos, habilidades: e.target.value });
          }}
        />
        {editable ? (
          <div className={estilos.acciones}>
            <Boton type="submit" cargando={enviando}>
              Guardar ficha
            </Boton>
          </div>
        ) : null}
      </form>

      <h3 className={estilos.subtitulo}>Video de presentación</h3>
      {curso.video_presentacion !== null ? (
        <div className={estilos.videoFicha}>
          <video
            className={estilos.portada}
            src={curso.video_presentacion.url}
            controls
            preload="none"
            aria-label={`Video de presentación: ${curso.video_presentacion.nombre}`}
          />
          <p className={estilos.detalle}>{curso.video_presentacion.nombre}</p>
          {editable ? (
            <Boton variante="secundario" onClick={() => void usarVideo(null)}>
              Quitar video
            </Boton>
          ) : null}
        </div>
      ) : !editable ? (
        <p className={estilos.detalle}>Sin video de presentación.</p>
      ) : null}
      {editable ? (
        <SelectorArchivo
          cursoId={curso.id}
          tipo="video"
          texto={
            curso.video_presentacion !== null
              ? 'Arrastra aquí otro video para reemplazarlo o'
              : 'Arrastra aquí el video de presentación o'
          }
          ayuda="MP4 de hasta 2048 MB. Recomendamos 720p como máximo para que se vea bien con conexión lenta."
          error={errorVideo}
          alSubir={(recurso) => void usarVideo(recurso.id)}
          alFallar={setErrorVideo}
        />
      ) : null}
    </Tarjeta>
  );
}
