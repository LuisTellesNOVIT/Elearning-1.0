'use client';
import { Alerta, Boton } from '@novit/ui';
import { type SubmitEvent, useId, useState } from 'react';
import { ErrorApi, type Importacion, pedir } from './api';
import { useMarca, useTexto } from '../../../components/marca';

const ESPERA_MS = 1500;
const MAXIMO_CONSULTAS = 200;

const esperar = (ms: number) =>
  new Promise<void>((resolver) => {
    setTimeout(resolver, ms);
  });

/**
 * Importación masiva (RN-USR-07, decisión #11): solo la plantilla oficial .xlsx, hasta 5,000
 * filas. Las filas se validan en cola; al terminar se muestra el resultado y el Excel de errores.
 */
export function ImportarUsuarios({ alTerminar }: { alTerminar: () => void }) {
  const tx = useTexto();
  const marca = useMarca();
  const idArchivo = useId();
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Importacion | null>(null);

  async function subir(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = new FormData(evento.currentTarget);
    const archivo = formulario.get('archivo');
    if (!(archivo instanceof File) || archivo.size === 0) {
      setError('Elige el archivo .xlsx con la plantilla.');
      return;
    }
    setSubiendo(true);
    setError(null);
    setResultado(null);
    try {
      const datos = new FormData();
      datos.set('archivo', archivo);
      let importacion = await pedir<Importacion>('/usuarios/importaciones', {
        method: 'POST',
        body: datos,
      });
      for (let i = 0; importacion.estado === 'validando' && i < MAXIMO_CONSULTAS; i++) {
        await esperar(ESPERA_MS);
        importacion = await pedir<Importacion>(`/usuarios/importaciones/${importacion.id}`);
      }
      setResultado(importacion);
      alTerminar();
    } catch (e) {
      setError(e instanceof ErrorApi ? (e.campo('archivo') ?? e.message) : 'Ocurrió un error.');
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <section className="usuarios-importar" aria-labelledby={`${idArchivo}-titulo`}>
      <h2 id={`${idArchivo}-titulo`} className="usuarios-subtitulo">
        Importar usuarios
      </h2>
      <p className="fs-campo__ayuda">
        {tx(
          'Completa una fila por trabajador en la hoja Usuarios. Solo se acepta la plantilla oficial .xlsx, hasta 5,000 filas por carga. Las filas con error no se importan.',
        )}
      </p>
      <a
        className="fs-boton fs-boton--secundario"
        href={`/plantillas/plantilla-usuarios${marca.tipo === 'iafas' ? `-${marca.clave}` : ''}.xlsx`}
        download
      >
        Descargar plantilla
      </a>
      <form
        className="usuarios-importar__formulario"
        onSubmit={(evento) => {
          void subir(evento);
        }}
      >
        <div className="fs-campo">
          <label htmlFor={idArchivo} className="fs-campo__etiqueta">
            Archivo .xlsx
          </label>
          <input
            id={idArchivo}
            name="archivo"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="fs-campo__control"
            aria-invalid={error !== null || undefined}
          />
        </div>
        <Boton type="submit" cargando={subiendo}>
          {subiendo ? 'Validando…' : 'Subir archivo'}
        </Boton>
      </form>
      <div aria-live="polite">
        {error !== null ? (
          <Alerta tono="error" role="alert">
            {error}
          </Alerta>
        ) : null}
        {resultado !== null && resultado.estado === 'importada' ? (
          <Alerta
            tono={resultado.con_error > 0 ? 'advertencia' : 'exito'}
            titulo={`${resultado.creados.toLocaleString('es-PE')} usuarios creados`}
          >
            {resultado.con_error > 0 ? (
              <>
                {resultado.con_error} filas con error no se importaron.{' '}
                {resultado.url_errores ? (
                  <a href={resultado.url_errores} download>
                    Descargar Excel de errores
                  </a>
                ) : null}
              </>
            ) : (
              'Todas las filas se importaron.'
            )}
          </Alerta>
        ) : null}
        {resultado !== null && resultado.estado !== 'importada' ? (
          <Alerta tono="error">
            {resultado.estado === 'validando'
              ? 'La importación sigue en proceso. Vuelve a revisar en unos minutos.'
              : 'No pudimos procesar el archivo. Inténtalo de nuevo.'}
          </Alerta>
        ) : null}
      </div>
    </section>
  );
}
