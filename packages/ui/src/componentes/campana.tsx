'use client';
/**
 * Campana de notificaciones de la cabecera de los tres portales (prototipo NOVIT Learning; 07 §12;
 * T-24 #193). Solo presenta: la web le pasa las notificaciones de GET /me/notificaciones y marca
 * con PATCH /me/notificaciones/{id}/leida.
 *
 * El botón dice cuántas hay sin leer. Al abrirlo, el panel «Notificaciones» lista las más recientes
 * con «Marcar todo como leído» (P-126 #227, punto 1). Se cierra con Escape (el foco vuelve al botón),
 * al hacer clic fuera o al elegir una notificación. En el celular el panel ocupa el ancho de la
 * pantalla menos los márgenes.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Icono } from '../iconos.js';
import { Etiqueta, type Tono } from './basicos.js';
import type { ComponenteEnlace, PropsEnlace } from './marco-portal.js';

export interface NotificacionCampana {
  id: string;
  tipo: string;
  titulo: string;
  enlace: string | null;
  creado_en: string;
  leida_en: string | null;
}

export interface CampanaNotificacionesProps {
  /** `null` mientras carga. */
  notificaciones: readonly NotificacionCampana[] | null;
  noLeidas: number;
  error?: string | null;
  /** Al abrir el panel (p. ej. para volver a pedir la lista). */
  alAbrir?: () => void;
  alMarcarLeida: (id: string) => void;
  alMarcarTodas: () => void;
  Enlace?: ComponenteEnlace;
  /** Momento de referencia para «hace 1 h» (en las pruebas). */
  ahora?: Date;
}

/** Etiqueta del tipo de aviso (chip del prototipo). */
const ETIQUETAS: Record<string, { texto: string; tono: Tono | 'neutro' }> = {
  vencimiento: { texto: 'Vencimiento', tono: 'error' },
  certificado: { texto: 'Certificado', tono: 'exito' },
  logro: { texto: 'Logro', tono: 'exito' },
  comunidad: { texto: 'Comunidad', tono: 'info' },
  reporte: { texto: 'Reporte', tono: 'info' },
  exportacion: { texto: 'Exportación', tono: 'info' },
  novedades: { texto: 'Novedades', tono: 'neutro' },
  // HU-S05 (#79): «sin arranque» a los admin de la aseguradora (RN-ACT-15).
  activacion: { texto: 'Activación', tono: 'advertencia' },
};

export function etiquetaDeTipo(tipo: string): { texto: string; tono: Tono | 'neutro' } {
  return ETIQUETAS[tipo] ?? { texto: 'Aviso', tono: 'neutro' };
}

/** «hace 10 min», «hace 1 h», «ayer» o la fecha, como en el prototipo. */
export function haceCuanto(fecha: string, ahora: Date = new Date()): string {
  const instante = new Date(fecha);
  const minutos = Math.max(0, Math.floor((ahora.getTime() - instante.getTime()) / 60_000));
  if (minutos < 1) return 'ahora';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  if (horas < 48) return 'ayer';
  return instante.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'short',
  });
}

function EnlaceNativo({ children, ...resto }: PropsEnlace) {
  return <a {...resto}>{children}</a>;
}

export function CampanaNotificaciones({
  notificaciones,
  noLeidas,
  error,
  alAbrir,
  alMarcarLeida,
  alMarcarTodas,
  Enlace = EnlaceNativo,
  ahora,
}: CampanaNotificacionesProps) {
  const [abierto, setAbierto] = useState(false);
  const idPanel = useId();
  const idTitulo = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    function alTeclear(evento: globalThis.KeyboardEvent) {
      if (evento.key !== 'Escape') return;
      setAbierto(false);
      boton.current?.focus();
    }
    function alPulsar(evento: MouseEvent | TouchEvent) {
      if (raiz.current && !raiz.current.contains(evento.target as Node)) setAbierto(false);
    }
    document.addEventListener('keydown', alTeclear);
    document.addEventListener('mousedown', alPulsar);
    document.addEventListener('touchstart', alPulsar);
    return () => {
      document.removeEventListener('keydown', alTeclear);
      document.removeEventListener('mousedown', alPulsar);
      document.removeEventListener('touchstart', alPulsar);
    };
  }, [abierto]);

  const etiquetaBoton = noLeidas === 0 ? 'Notificaciones' : `Notificaciones, ${noLeidas} sin leer`;

  return (
    <div className="fs-campana" ref={raiz}>
      <button
        ref={boton}
        type="button"
        className="fs-campana__boton"
        aria-label={etiquetaBoton}
        aria-expanded={abierto}
        aria-controls={idPanel}
        onClick={() => {
          const abrir = !abierto;
          setAbierto(abrir);
          if (abrir) alAbrir?.();
        }}
      >
        <Icono nombre="campana" tamano={18} />
        {noLeidas > 0 ? <span className="fs-campana__punto" aria-hidden="true" /> : null}
      </button>
      <section
        id={idPanel}
        className="fs-campana__panel"
        aria-labelledby={idTitulo}
        hidden={!abierto}
      >
        <header className="fs-campana__cabecera">
          <h2 id={idTitulo} className="fs-campana__titulo">
            Notificaciones
          </h2>
          <button
            type="button"
            className="fs-campana__marcar"
            disabled={noLeidas === 0}
            onClick={() => {
              alMarcarTodas();
            }}
          >
            Marcar todo como leído
          </button>
        </header>
        {error ? (
          <p className="fs-campana__vacio" role="alert">
            {error}
          </p>
        ) : notificaciones === null ? (
          <p className="fs-campana__vacio" role="status">
            Cargando…
          </p>
        ) : notificaciones.length === 0 ? (
          <p className="fs-campana__vacio">No tienes notificaciones.</p>
        ) : (
          <ul className="fs-campana__lista">
            {notificaciones.map((n) => {
              const leida = n.leida_en !== null;
              const etiqueta = etiquetaDeTipo(n.tipo);
              const contenido = (
                <>
                  <span className="fs-campana__marca" data-leida={leida} aria-hidden="true" />
                  <span className="fs-campana__texto">
                    <span className="fs-campana__mensaje" data-leida={leida}>
                      {leida ? null : <span className="fs-solo-lector">Sin leer: </span>}
                      {n.titulo}
                    </span>
                    <span className="fs-campana__hora">
                      <time dateTime={n.creado_en}>{haceCuanto(n.creado_en, ahora)}</time>
                    </span>
                  </span>
                  <Etiqueta tono={etiqueta.tono} className="fs-campana__etiqueta">
                    {etiqueta.texto}
                  </Etiqueta>
                </>
              );
              const elegir = () => {
                if (!leida) alMarcarLeida(n.id);
                setAbierto(false);
              };
              return (
                <li key={n.id} className="fs-campana__item" data-leida={leida}>
                  {n.enlace ? (
                    <Enlace href={n.enlace} className="fs-campana__opcion" onClick={elegir}>
                      {contenido}
                    </Enlace>
                  ) : (
                    <button type="button" className="fs-campana__opcion" onClick={elegir}>
                      {contenido}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
