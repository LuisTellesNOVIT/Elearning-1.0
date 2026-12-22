'use client';
/**
 * Lo que el trabajador ve sin conexión (HU-T13 #86, P-118 #217; CP-PRO-21): sus cursos descargados,
 * con «3 de 5 lecciones disponibles sin conexión», y la franja «2 cursos listos sin conexión ·
 * Última sincronización 9:38» del prototipo.
 */
import { MENSAJES_DESCARGA, tamanoLegible, textoLeccionesDisponibles } from '@novit/reglas';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { type CursoDescargado, cursosDescargados } from '../lib/descargas';
import { EVENTO_SINCRONIZACION, ultimaSincronizacion } from '../lib/reproductor';
import estilos from './cursos.module.css';
import { TarjetaCurso } from './tarjeta-curso';
import tarjetas from './tarjeta-curso.module.css';

function suscribir(avisar: () => void): () => void {
  window.addEventListener(EVENTO_SINCRONIZACION, avisar);
  window.addEventListener('storage', avisar);
  return () => {
    window.removeEventListener(EVENTO_SINCRONIZACION, avisar);
    window.removeEventListener('storage', avisar);
  };
}

/** Hora de la última sincronización; se actualiza cuando se envía el avance (RN-PRO-06). */
export function useUltimaSincronizacion(): string | null {
  const texto = useSyncExternalStore(
    suscribir,
    () => ultimaSincronizacion() ?? '',
    () => '',
  );
  return texto === '' ? null : texto;
}

/** «2 cursos listos sin conexión · Última sincronización 9:38». */
export function EstadoDescargas({ cursos }: { cursos: readonly CursoDescargado[] }) {
  const sincronizacion = useUltimaSincronizacion();
  if (cursos.length === 0) return null;
  const listos =
    cursos.length === 1
      ? '1 curso listo sin conexión'
      : `${cursos.length} cursos listos sin conexión`;
  return (
    <p className={estilos.estadoOffline}>
      {listos}
      {sincronizacion ? ` · ${sincronizacion}` : ''}
    </p>
  );
}

/** Cursos descargados por el usuario, para la pantalla sin conexión. */
export function CursosDescargados({ usuarioId }: { usuarioId: string }) {
  const cursos = cursosDescargados(usuarioId);
  if (cursos.length === 0) {
    return (
      <div className={estilos.vacio}>
        <p className={estilos.vacioTitulo}>No tienes cursos descargados.</p>
        <p>
          Cuando tengas señal, pulsa «{MENSAJES_DESCARGA.boton.replace('⬇ ', '')}» en Mis cursos
          para estudiar sin conexión.
        </p>
      </div>
    );
  }
  return (
    <div className={estilos.pantalla}>
      <EstadoDescargas cursos={cursos} />
      <ul className={tarjetas.grilla} aria-label="Cursos descargados">
        {cursos.map((c) => (
          <li key={c.curso_id}>
            <TarjetaCurso
              id={c.curso_id}
              titulo={c.titulo}
              portada={c.portada_url}
              categoria={c.categoria}
              obligatorio={c.obligatorio}
              datos={[textoLeccionesDisponibles(c.lecciones.length, c.lecciones_total)]}
            >
              <p className={tarjetas.descargado}>
                {MENSAJES_DESCARGA.disponible}
                {` · ${tamanoLegible(c.bytes)}`}
              </p>
              <Link
                className={tarjetas.accion}
                href={`/cursos/${c.curso_id}`}
                aria-label={`Abrir ${c.titulo}`}
              >
                Abrir curso →
              </Link>
            </TarjetaCurso>
          </li>
        ))}
      </ul>
    </div>
  );
}
