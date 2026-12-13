'use client';
/**
 * Paquete SCORM 1.2 o 2004 (HU-T05 #65, RN-CUR-10, decisión #19), aislado (T-19 #184, hallazgo A1
 * de #94, RN-SEG-08).
 *
 * El contenido corre en un `<iframe sandbox>` sin `allow-same-origin` (y la API lo entrega con la
 * CSP `sandbox` equivalente): su origen es opaco, así que no lee las cookies ni llama a `/v1` con
 * la sesión del trabajador. La API de SCORM (`API` / `API_1484_11`) la instala dentro del
 * contenido el entorno que la API inyecta en cada página; el estado guardado en scorm_ejecucion le
 * llega en el fragmento de la URL del marco (no sale del navegador), para retomar donde quedó. El entorno avisa cada cambio, Commit y
 * cierre por `postMessage`: este visor solo acepta los mensajes de su propio marco, con origen
 * opaco y el formato exacto (`validarMensajeScorm`), y es el único que guarda el progreso. Las dos
 * comprobaciones de quién envía (marco propio y origen opaco) las cubre la e2e del puente (T-21 #189,
 * M4 de #94): un sitio que abre la lección o un marco anidado en el paquete no guardan avance.
 *
 * Los guardados pasan por una cola (T-21 #189, B6 de #94): uno solo en vuelo; los avisos que llegan
 * mientras tanto se unen y se envía el último estado. El guardado al salir siempre se envía.
 *
 * Sin `onAvance` (vista previa del editor, HU-A03) el paquete corre igual, pero no se guarda nada.
 */
import {
  crearColaGuardado,
  type EstadoScorm,
  SANDBOX_CONTENIDO_SCORM,
  urlMarcoScorm,
  validarMensajeScorm,
} from '@novit/reglas';
import { useEffect, useRef } from 'react';
import estilos from './visor-scorm.module.css';

export interface ScormParaVisor {
  version: '1.2' | '2004';
  url: string;
  estado: EstadoScorm | null;
}

export function VisorScorm({
  scorm,
  titulo,
  alumno,
  onAvance,
}: {
  scorm: ScormParaVisor;
  titulo: string;
  alumno: { id: string; nombre: string };
  /** Guarda el avance; si devuelve una promesa, la cola espera a que termine antes del siguiente. */
  onAvance?: (avance: { scorm: EstadoScorm }, alSalir?: boolean) => unknown;
}) {
  const marco = useRef<HTMLIFrameElement>(null);
  const avanceRef = useRef(onAvance);
  useEffect(() => {
    avanceRef.current = onAvance;
  });

  useEffect(() => {
    const iframe = marco.current;
    if (iframe === null) return;
    let pendiente: EstadoScorm | null = null;
    const cola = crearColaGuardado<EstadoScorm>((estado, alSalir) =>
      avanceRef.current?.({ scorm: estado }, alSalir),
    );
    const alMensaje = (evento: MessageEvent) => {
      // Solo el contenido de este marco, y solo si de verdad está aislado (origen opaco).
      if (evento.source === null || evento.source !== iframe.contentWindow) return;
      if (evento.origin !== 'null') return;
      const mensaje = validarMensajeScorm(evento.data);
      if (mensaje === null) return;
      pendiente = mensaje.estado;
      if (mensaje.tipo === 'guardar') cola.guardar(mensaje.estado);
    };
    window.addEventListener('message', alMensaje);
    // El paquete se carga recién con la configuración en el fragmento: el entorno la lee al iniciar.
    iframe.src = urlMarcoScorm(scorm.url, {
      version: scorm.version,
      estado: scorm.estado,
      alumno,
      origen: window.location.origin,
    });
    const alSalir = () => {
      if (pendiente !== null) cola.guardar(pendiente, true);
    };
    window.addEventListener('pagehide', alSalir);
    return () => {
      window.removeEventListener('message', alMensaje);
      window.removeEventListener('pagehide', alSalir);
      alSalir();
    };
    // Una sesión por lección: el estado inicial es el de la apertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scorm.url]);

  return (
    <iframe
      ref={marco}
      className={estilos.scorm}
      title={`Contenido SCORM: ${titulo}`}
      sandbox={SANDBOX_CONTENIDO_SCORM}
      referrerPolicy="no-referrer"
      allow="fullscreen"
    />
  );
}
