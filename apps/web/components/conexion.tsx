'use client';
/**
 * Estado de la conexión en los portales (HU-T13 #86, P-118 #217): sin red el portal abre con el
 * perfil guardado y las pantallas muestran lo descargado; lo que necesita la API se ve deshabilitado
 * con «Necesitas conexión».
 */
import { MENSAJES_DESCARGA } from '@novit/reglas';
import { createContext, useContext } from 'react';

export interface EstadoConexion {
  /** El portal abrió sin red (sesión sin comprobar) o el navegador perdió la conexión. */
  sinConexion: boolean;
  /** Id del usuario dueño de las descargas de este celular. */
  usuarioId: string | null;
}

export const ContextoConexion = createContext<EstadoConexion>({
  sinConexion: false,
  usuarioId: null,
});

export const useConexion = (): EstadoConexion => useContext(ContextoConexion);

/** Aviso junto a una acción que necesita la API (evaluación, reseñas, notas, SCORM, enlaces). */
export function NecesitasConexion({ id }: { id?: string }) {
  return (
    <span id={id} className="aviso-sin-conexion">
      {MENSAJES_DESCARGA.necesitasConexion}
    </span>
  );
}
