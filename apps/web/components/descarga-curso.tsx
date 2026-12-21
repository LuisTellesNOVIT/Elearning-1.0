'use client';
/**
 * «⬇ Descargar para ver offline» en el detalle del curso (HU-T13 #86, RN-PRO-07; P-118 #217; T-90 #466). Muestra
 * el tamaño antes de confirmar, el avance de la descarga y, al terminar, «✓ Disponible sin conexión»
 * con «3 de 5 lecciones disponibles sin conexión». Si el curso no tiene lecciones descargables, no
 * aparece.
 */
import { MENSAJES_DESCARGA, tamanoLegible, textoLeccionesDisponibles } from '@novit/reglas';
import { Alerta } from '@novit/ui';
import { useState } from 'react';
import {
  borrarDescarga,
  type CursoDescargado,
  type DescargaPreparada,
  descargarCurso,
  ErrorDescarga,
  prepararDescarga,
} from '../lib/descargas';
import estilos from './cursos.module.css';

type Paso =
  | { tipo: 'inicio' }
  | { tipo: 'preparando' }
  | { tipo: 'confirmar'; preparada: DescargaPreparada }
  | { tipo: 'descargando'; hechas: number; total: number };

export function DescargaCurso({
  usuarioId,
  cursoId,
  titulo,
  descargables,
  descargado,
  ocupado = false,
  onCambio,
}: {
  usuarioId: string;
  cursoId: string;
  titulo: string;
  descargables: number;
  descargado: CursoDescargado | null;
  /** Hay una descarga de los obligatorios en marcha (T-85 #440). */
  ocupado?: boolean;
  onCambio: () => void;
}) {
  const [paso, setPaso] = useState<Paso>({ tipo: 'inicio' });
  const [error, setError] = useState<string | null>(null);

  if (descargables === 0 && descargado === null) return null;

  const fallo = (e: unknown) => {
    setPaso({ tipo: 'inicio' });
    setError(e instanceof ErrorDescarga ? e.message : MENSAJES_DESCARGA.fallo);
  };

  async function preparar() {
    setError(null);
    setPaso({ tipo: 'preparando' });
    try {
      setPaso({ tipo: 'confirmar', preparada: await prepararDescarga(cursoId) });
    } catch (e) {
      fallo(e);
    }
  }

  async function descargar(preparada: DescargaPreparada) {
    setPaso({ tipo: 'descargando', hechas: 0, total: preparada.lecciones.length });
    try {
      await descargarCurso(usuarioId, preparada, (hechas, n) => {
        setPaso({ tipo: 'descargando', hechas, total: n });
      });
      setPaso({ tipo: 'inicio' });
      onCambio();
    } catch (e) {
      fallo(e);
    }
  }

  async function quitar() {
    await borrarDescarga(usuarioId, cursoId);
    onCambio();
  }

  if (descargado) {
    return (
      <div className={estilos.descarga}>
        <p className={estilos.descargaLista}>
          {MENSAJES_DESCARGA.disponible}
          <span className={estilos.descargaDetalle}>
            {textoLeccionesDisponibles(descargado.lecciones.length, descargado.lecciones_total)} ·{' '}
            {tamanoLegible(descargado.bytes)}
          </span>
        </p>
        <button
          type="button"
          className={estilos.descargaQuitar}
          aria-label={`Quitar la descarga de ${titulo}`}
          onClick={() => void quitar()}
        >
          Quitar descarga
        </button>
      </div>
    );
  }

  return (
    <div className={estilos.descarga}>
      {paso.tipo === 'confirmar' ? (
        <div className={estilos.descargaConfirmar} role="group" aria-label={`Descargar ${titulo}`}>
          <p>
            Se guardarán en tu celular {paso.preparada.lecciones.length} de {paso.preparada.total}{' '}
            {paso.preparada.total === 1 ? 'lección' : 'lecciones'} (
            {tamanoLegible(paso.preparada.bytes)}).
          </p>
          <div className={estilos.descargaBotones}>
            <button
              type="button"
              className="fs-boton fs-boton--primario"
              onClick={() => void descargar(paso.preparada)}
            >
              Descargar {tamanoLegible(paso.preparada.bytes)}
            </button>
            <button
              type="button"
              className="fs-boton fs-boton--secundario"
              onClick={() => {
                setPaso({ tipo: 'inicio' });
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={estilos.descargaBoton}
          aria-label={`Descargar ${titulo} para ver offline`}
          disabled={ocupado || paso.tipo !== 'inicio'}
          onClick={() => void preparar()}
        >
          {paso.tipo === 'preparando'
            ? 'Calculando el tamaño…'
            : paso.tipo === 'descargando'
              ? `Descargando ${paso.hechas} de ${paso.total} lecciones…`
              : MENSAJES_DESCARGA.boton}
        </button>
      )}
      {error ? (
        <div role="alert">
          <Alerta tono="error">{error}</Alerta>
        </div>
      ) : null}
    </div>
  );
}
