'use client';
import type { TipoSubida } from '@novit/reglas';
import { type DragEvent, useId, useState } from 'react';
import { ACEPTA, ErrorApi, type Recurso, revisarArchivo, subirArchivo } from '../api';
import estilos from '../cursos.module.css';

interface Props {
  cursoId: string;
  tipo: TipoSubida;
  texto: string;
  ayuda: string;
  error?: string | null;
  alSubir: (recurso: Recurso, archivo: File) => void;
  alFallar: (mensaje: string) => void;
}

/**
 * Zona para arrastrar o elegir un archivo del curso (RN-CUR-06): revisa tipo y tamaño en el
 * navegador, sube directo al almacenamiento y confirma con la API.
 */
export function SelectorArchivo({ cursoId, tipo, texto, ayuda, error, alSubir, alFallar }: Props) {
  const id = useId();
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [encima, setEncima] = useState(false);

  async function subir(archivo: File | undefined) {
    if (archivo === undefined) return;
    const problema = revisarArchivo(tipo, archivo);
    if (problema !== null) {
      alFallar(problema);
      return;
    }
    setSubiendo(archivo.name);
    try {
      alSubir(await subirArchivo(cursoId, tipo, archivo), archivo);
    } catch (e) {
      alFallar(
        e instanceof ErrorApi
          ? (e.campos[0]?.mensaje ?? e.message)
          : 'No se pudo subir el archivo.',
      );
    } finally {
      setSubiendo(null);
    }
  }

  function soltar(evento: DragEvent<HTMLDivElement>) {
    evento.preventDefault();
    setEncima(false);
    void subir(evento.dataTransfer.files[0]);
  }

  return (
    <div>
      <div
        className={encima ? `${estilos.zona} ${estilos.zonaActiva}` : estilos.zona}
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => {
          setEncima(false);
        }}
        onDrop={soltar}
      >
        {subiendo !== null ? (
          <span role="status">Subiendo {subiendo}…</span>
        ) : (
          <span>
            {texto}{' '}
            <label htmlFor={id} className={estilos.enlace}>
              explora archivos
            </label>
          </span>
        )}
        <input
          id={id}
          type="file"
          accept={ACEPTA[tipo]}
          className={estilos.oculto}
          aria-describedby={`${id}-ayuda`}
          disabled={subiendo !== null}
          onChange={(e) => {
            void subir(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      <p id={`${id}-ayuda`} className={estilos.ayuda}>
        {ayuda}
      </p>
      {error ? (
        <p className={estilos.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
