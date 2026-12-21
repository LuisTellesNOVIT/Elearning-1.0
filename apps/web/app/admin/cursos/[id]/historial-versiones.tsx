'use client';
/**
 * «Historial de versiones» del editor (T-80 #435; P-178 #433, punto 12; prototipo `is.adminEditor`):
 * lista de solo lectura con cada versión del curso y su fecha, desde la auditoría
 * (GET /gestion/cursos/{id}/versiones). No permite volver a una versión anterior.
 */
import { Alerta, Cargando, Silueta } from '@novit/ui';
import { useEffect, useId, useRef, useState } from 'react';
import { ErrorApi, pedir, type VersionCurso } from '../api';
import estilos from '../cursos.module.css';

/** «09/12/2026, 10:30» en hora de Lima. */
export function fechaHoraLima(iso: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Lima',
  }).format(new Date(iso));
}

export function HistorialVersiones({ cursoId }: { cursoId: string }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`${estilos.enlace} ${estilos.botonEnlace}`}
        onClick={() => {
          setAbierto(true);
        }}
      >
        Historial de versiones
      </button>
      {abierto ? (
        <DialogoVersiones
          cursoId={cursoId}
          onCerrar={() => {
            setAbierto(false);
          }}
        />
      ) : null}
    </>
  );
}

function DialogoVersiones({ cursoId, onCerrar }: { cursoId: string; onCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [versiones, setVersiones] = useState<VersionCurso[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d !== null && !d.open && typeof d.showModal === 'function') d.showModal();
  }, []);

  useEffect(() => {
    let vigente = true;
    pedir<{ datos: VersionCurso[] }>(`/gestion/cursos/${cursoId}/versiones`)
      .then((r) => {
        if (vigente) setVersiones(r.datos);
      })
      .catch((e: unknown) => {
        if (vigente) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el historial.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [cursoId]);

  return (
    <dialog ref={ref} className={estilos.dialogo} aria-labelledby={titulo} onClose={onCerrar}>
      <div className={estilos.dialogoCabecera}>
        <h2 id={titulo} className={estilos.dialogoTitulo}>
          Historial de versiones
        </h2>
        <button
          type="button"
          className={estilos.botonIcono}
          aria-label="Cerrar"
          onClick={() => {
            if (ref.current?.open) ref.current.close();
            else onCerrar();
          }}
        >
          ✕
        </button>
      </div>
      <p className={estilos.ayuda}>
        Cada cambio en el contenido de las lecciones de un curso publicado crea una versión nueva.
      </p>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : versiones === null ? (
        <Cargando texto="Cargando el historial…">
          <Silueta forma="bloque" alto={56} />
          <Silueta lineas={3} />
        </Cargando>
      ) : (
        <ol className={estilos.versiones} aria-label="Versiones del curso">
          {versiones.map((v) => (
            <li key={v.version}>
              <span className={estilos.versionNumero}>
                Versión {v.version}
                {v.actual ? ' · actual' : ''}
              </span>
              <span className={estilos.detalle}>
                {v.fecha !== null ? fechaHoraLima(v.fecha) : 'Sin fecha registrada'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </dialog>
  );
}
