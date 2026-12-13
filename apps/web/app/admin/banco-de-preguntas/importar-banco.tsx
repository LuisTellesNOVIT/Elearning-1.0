'use client';
import { Alerta, Boton } from '@novit/ui';
import { type ChangeEvent, useId, useState } from 'react';
import { descargar, ErrorApi, type Importacion, pedir } from './api';
import estilos from './banco.module.css';

const ESPERA_MS = 1000;
const MAXIMO_CONSULTAS = 300;

const esperar = (ms: number) =>
  new Promise<void>((resolver) => {
    setTimeout(resolver, ms);
  });

const ESTADO_FILA = {
  valida: { etiqueta: 'Lista', clase: 'filaLista' },
  repetida: { etiqueta: 'Repetida', clase: 'filaRepetida' },
  error: { etiqueta: 'Con error', clase: 'filaError' },
} as const;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * «⬆ Importar desde Excel» en dos pasos (RN-BAN-08 a RN-BAN-11): 1) descargar la plantilla oficial
 * y subir el archivo; la API valida cada fila en cola y muestra la vista previa sin guardar nada.
 * 2) elegir omitir o reemplazar las repetidas e importar solo las válidas, o cancelar (#159).
 */
export function ImportarBanco({
  bancoId,
  bancoNombre,
  alCerrar,
  alImportar,
}: {
  bancoId: string;
  bancoNombre: string;
  alCerrar: () => void;
  alImportar: (mensaje: string) => void;
}) {
  const id = useId();
  const [importacion, setImportacion] = useState<Importacion | null>(null);
  const [politica, setPolitica] = useState<'omitir' | 'reemplazar'>('omitir');
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mensajeDe = (e: unknown) =>
    e instanceof ErrorApi ? (e.campo('archivo') ?? e.message) : 'Ocurrió un error.';

  async function bajarPlantilla() {
    setError(null);
    try {
      await descargar('/bancos/plantilla.xlsx', 'plantilla-banco-preguntas.xlsx');
    } catch (e) {
      setError(mensajeDe(e));
    }
  }

  async function subir(evento: ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0];
    evento.target.value = '';
    if (archivo === undefined) return;
    setOcupado('Validando el archivo…');
    setError(null);
    try {
      const datos = new FormData();
      datos.set('archivo', archivo);
      let actual = await pedir<Importacion>(`/bancos/${bancoId}/importaciones`, {
        method: 'POST',
        body: datos,
        headers: { 'idempotency-key': crypto.randomUUID() },
      });
      for (let i = 0; actual.estado === 'validando' && i < MAXIMO_CONSULTAS; i++) {
        await esperar(ESPERA_MS);
        actual = await pedir<Importacion>(`/importaciones/${actual.id}`);
      }
      if (actual.estado === 'fallida') {
        setError(actual.mensaje ?? 'No pudimos leer el archivo.');
        return;
      }
      setPolitica('omitir');
      setImportacion(actual);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  async function cancelarVista(cerrar: boolean) {
    const actual = importacion;
    setImportacion(null);
    setError(null);
    if (actual?.estado === 'lista') {
      await pedir(`/importaciones/${actual.id}/cancelar`, { method: 'POST' }).catch(
        () => undefined,
      );
    }
    if (cerrar) alCerrar();
  }

  async function importar() {
    if (importacion === null) return;
    setOcupado('Importando…');
    setError(null);
    try {
      const r = await pedir<Importacion>(`/importaciones/${importacion.id}/confirmar`, {
        method: 'POST',
        body: JSON.stringify({ politica_repetidas: politica }),
      });
      const importadas = r.resumen?.importadas ?? 0;
      alImportar(
        `Se ${importadas === 1 ? 'importó' : 'importaron'} ${plural(importadas, 'pregunta', 'preguntas')} a ${bancoNombre}.`,
      );
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  async function bajarErrores() {
    if (importacion === null) return;
    try {
      await descargar(`/importaciones/${importacion.id}/errores.xlsx`, 'filas-con-error.xlsx');
    } catch (e) {
      setError(mensajeDe(e));
    }
  }

  const aImportar =
    importacion === null
      ? 0
      : importacion.filas_validas + (politica === 'reemplazar' ? importacion.filas_repetidas : 0);

  return (
    <section className={estilos.panel} aria-labelledby={`${id}-titulo`}>
      <div className={estilos.panelCabecera}>
        <h3 id={`${id}-titulo`} className={estilos.formularioTitulo}>
          Importar preguntas desde Excel a {bancoNombre}
        </h3>
        <button
          type="button"
          className={estilos.cerrar}
          aria-label="Cerrar"
          onClick={() => {
            void cancelarVista(true);
          }}
        >
          ✕
        </button>
      </div>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      {ocupado !== null ? <Alerta tono="info">{ocupado}</Alerta> : null}

      {importacion === null ? (
        <div className={estilos.pasos}>
          <div className={estilos.paso}>
            <p className={estilos.pasoNumero}>PASO 1</p>
            <p className={estilos.pasoTitulo}>Descarga la plantilla y llénala</p>
            <p className={estilos.ayuda}>
              Una pregunta por fila: tipo, dificultad, enunciado, alternativas A–D, respuesta
              correcta (letra) y retroalimentación. Incluye instrucciones y un ejemplo de cada tipo.
            </p>
            <button
              type="button"
              className={estilos.enlacePlantilla}
              onClick={() => {
                void bajarPlantilla();
              }}
            >
              📗 plantilla-banco-preguntas.xlsx
            </button>
          </div>
          <div className={estilos.paso}>
            <p className={estilos.pasoNumero}>PASO 2</p>
            <p className={estilos.pasoTitulo}>Sube el archivo</p>
            <label className={estilos.subida} htmlFor={`${id}-archivo`}>
              Arrastra tu .xlsx aquí o <b>elige un archivo</b>
              <input
                id={`${id}-archivo`}
                type="file"
                name="archivo"
                accept=".xlsx"
                className={estilos.archivo}
                disabled={ocupado !== null}
                onChange={(e) => {
                  void subir(e);
                }}
              />
            </label>
            <p className={estilos.ayuda}>Hasta 500 preguntas por archivo (5 MB).</p>
          </div>
        </div>
      ) : (
        <div className={estilos.vista}>
          <p className={estilos.archivoLeido}>
            📗 <b>{importacion.archivo}</b> ·{' '}
            {plural(importacion.filas_total, 'fila leída', 'filas leídas')}
            <Boton
              variante="texto"
              onClick={() => {
                void cancelarVista(false);
              }}
            >
              Cambiar archivo
            </Boton>
          </p>
          <p className={estilos.totales} aria-label="Resumen de la vista previa">
            <span className={estilos.totalLista}>
              ✓ {plural(importacion.filas_validas, 'lista', 'listas')}
            </span>
            <span className={estilos.totalRepetida}>
              {plural(importacion.filas_repetidas, 'repetida', 'repetidas')}
            </span>
            <span className={estilos.totalError}>✕ {importacion.filas_error} con error</span>
          </p>
          <div className={estilos.tablaContenedor}>
            <table className={estilos.tabla}>
              <caption className={estilos.oculto}>Vista previa de la importación</caption>
              <thead>
                <tr>
                  <th scope="col">Fila</th>
                  <th scope="col">Enunciado</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {importacion.filas.map((f) => (
                  <tr key={f.nro_fila}>
                    <td data-etiqueta="Fila">{f.nro_fila}</td>
                    <td data-etiqueta="Enunciado">
                      <div>
                        {f.enunciado || '—'}
                        {f.motivo !== null ? <p className={estilos.motivo}>{f.motivo}</p> : null}
                      </div>
                    </td>
                    <td data-etiqueta="Tipo">{f.tipo || '—'}</td>
                    <td data-etiqueta="Estado">
                      <span className={estilos[ESTADO_FILA[f.estado].clase]}>
                        {ESTADO_FILA[f.estado].etiqueta}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={estilos.accionesImportar}>
            {importacion.filas_repetidas > 0 ? (
              <label className={estilos.politica}>
                Preguntas repetidas
                <select
                  className="fs-campo__control"
                  value={politica}
                  onChange={(e) => {
                    setPolitica(e.target.value === 'reemplazar' ? 'reemplazar' : 'omitir');
                  }}
                >
                  <option value="omitir">Omitir</option>
                  <option value="reemplazar">Reemplazar</option>
                </select>
              </label>
            ) : null}
            {importacion.filas_error > 0 ? (
              <Boton
                variante="secundario"
                onClick={() => {
                  void bajarErrores();
                }}
              >
                Descargar filas con error
              </Boton>
            ) : null}
            <div className={estilos.acciones}>
              <Boton
                variante="secundario"
                onClick={() => {
                  void cancelarVista(true);
                }}
              >
                Cancelar
              </Boton>
              <Boton
                disabled={aImportar === 0}
                cargando={ocupado !== null}
                onClick={() => {
                  void importar();
                }}
              >
                Importar {plural(aImportar, 'pregunta', 'preguntas')}
              </Boton>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
