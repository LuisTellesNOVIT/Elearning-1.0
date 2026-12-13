'use client';
/**
 * Paquete SCORM 1.2 o 2004 (HU-T05 #65, RN-CUR-10, decisión #19). El paquete busca `window.API`
 * (1.2) o `window.API_1484_11` (2004) en la ventana que lo abre: el reproductor los instala con el
 * estado guardado en scorm_ejecucion para retomarlo donde quedó, y guarda cada Commit y el cierre.
 * El contenido se sirve en el mismo origen que la web (`/v1/scorm-contenido`, HU-A03).
 */
import { type EstadoScorm, SesionScorm } from '@novit/reglas';
import { useEffect, useRef } from 'react';
import type { AvanceEnviado, Reproducir } from '../../../../../../lib/reproductor';
import estilos from './reproductor.module.css';

type VentanaScorm = Window & {
  API?: Record<string, (...args: string[]) => string>;
  API_1484_11?: Record<string, (...args: string[]) => string>;
};

export function VisorScorm({
  scorm,
  titulo,
  alumno,
  onAvance,
}: {
  scorm: NonNullable<Reproducir['scorm']>;
  titulo: string;
  alumno: { id: string; nombre: string };
  onAvance: (avance: AvanceEnviado, alSalir?: boolean) => void;
}) {
  const marco = useRef<HTMLIFrameElement>(null);
  const avanceRef = useRef(onAvance);
  useEffect(() => {
    avanceRef.current = onAvance;
  });

  useEffect(() => {
    const ventana = window as VentanaScorm;
    let ultimo: string | null = null;
    const guardar = (estado: EstadoScorm, alSalir = false) => {
      const texto = JSON.stringify(estado);
      if (texto === ultimo) return;
      ultimo = texto;
      avanceRef.current({ scorm: estado }, alSalir);
    };
    const sesion = new SesionScorm(scorm.version, scorm.estado, alumno, (estado) => {
      guardar(estado);
    });
    if (scorm.version === '1.2') ventana.API = sesion.api12();
    else ventana.API_1484_11 = sesion.api2004();
    // El paquete se carga recién con la API instalada: la busca al iniciar.
    if (marco.current) marco.current.src = scorm.url;
    const alSalir = () => {
      if (sesion.iniciada) guardar(sesion.datos, true);
    };
    window.addEventListener('pagehide', alSalir);
    return () => {
      window.removeEventListener('pagehide', alSalir);
      alSalir();
      delete ventana.API;
      delete ventana.API_1484_11;
    };
    // Una sesión por lección: el estado inicial es el de la apertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scorm.url]);

  return (
    <iframe
      ref={marco}
      className={estilos.scorm}
      title={`Contenido SCORM: ${titulo}`}
      allow="fullscreen"
    />
  );
}
