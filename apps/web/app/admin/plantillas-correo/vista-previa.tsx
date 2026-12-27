'use client';
/**
 * Vista previa del correo (T-135 #562) con `armarCorreo` de @novit/reglas: el mismo HTML que envía la
 * API, con datos de ejemplo. Va en un iframe aislado: sin `allow-scripts` no se ejecuta nada;
 * `allow-same-origin` solo sirve para medir su alto desde aquí.
 */
import { Icono } from '@novit/ui';
import { useMarca } from '../../../components/marca';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ModoPruebas, Plantilla } from './api';
import { type Borrador, correoDeMuestra } from './borrador';
import estilos from './plantillas-correo.module.css';

/** Ancho real con el que se dibuja el correo; después se ajusta al espacio disponible. */
const ANCHO = { celular: 375, computadora: 660 } as const;
type Equipo = keyof typeof ANCHO;

/** El valor, cuando deja de cambiar: el iframe no se recarga con cada tecla. */
function usePausado<T>(valor: T, ms: number): T {
  const [pausado, setPausado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => {
      setPausado(valor);
    }, ms);
    return () => {
      clearTimeout(t);
    };
  }, [valor, ms]);
  return pausado;
}

export function VistaPrevia({
  plantilla,
  borrador,
  modo,
}: {
  plantilla: Plantilla;
  borrador: Borrador;
  modo: ModoPruebas;
}) {
  const marca = useMarca();
  const [equipo, setEquipo] = useState<Equipo>('celular');
  const [ancho, setAncho] = useState(0);
  const [alto, setAlto] = useState(640);
  const pantalla = useRef<HTMLDivElement>(null);
  const marco = useRef<HTMLIFrameElement>(null);
  const correo = useMemo(
    () => correoDeMuestra(plantilla, borrador, window.location.origin, marca.clave),
    [plantilla, borrador, marca.clave],
  );
  const html = usePausado(correo.html, 180);

  useEffect(() => {
    const nodo = pantalla.current;
    if (!nodo || typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(([e]) => {
      if (e) setAncho(e.contentRect.width);
    });
    observador.observe(nodo);
    return () => {
      observador.disconnect();
    };
  }, []);

  /** El correo es la tabla que sigue al texto oculto de la bandeja. */
  function medir() {
    const tabla = marco.current?.contentDocument?.querySelector('body > table');
    const h = tabla?.getBoundingClientRect().height ?? 0;
    if (h > 0) setAlto(Math.ceil(h));
  }
  // Al cambiar el ancho el texto se acomoda y cambia el alto.
  useEffect(medir, [equipo, ancho]);

  const escala = ancho === 0 ? 1 : Math.min(1, ancho / ANCHO[equipo]);
  const para = modo.activo
    ? `${modo.correo ?? 'el buzón de pruebas'} (prueba)`
    : 'el usuario que corresponde';

  return (
    <section className={estilos.vista} aria-label="Vista previa">
      <div className={estilos.equipos} role="group" aria-label="Ver el correo en">
        {(['celular', 'computadora'] as const).map((e) => (
          <button
            key={e}
            type="button"
            aria-pressed={equipo === e}
            onClick={() => {
              setEquipo(e);
            }}
          >
            <Icono nombre={e} tamano={16} />
            {e === 'celular' ? 'Celular' : 'Computadora'}
          </button>
        ))}
      </div>
      <div
        className={`${estilos.marco} ${equipo === 'celular' ? estilos.marcoCelular : ''} ${
          plantilla.activa ? '' : estilos.marcoApagado
        }`}
      >
        <div className={estilos.bandeja}>
          <span>{marca.nombrePortal}</span>
          <strong>{correo.asunto}</strong>
          <small className={modo.activo ? estilos.paraPrueba : estilos.paraUsuario}>
            Para: {para}
          </small>
        </div>
        <div
          ref={pantalla}
          className={estilos.pantallaCorreo}
          // Se desplaza con el teclado.
          tabIndex={0}
          role="region"
          aria-label="Contenido del correo"
        >
          <div style={{ height: alto * escala, overflow: 'hidden' }}>
            <iframe
              ref={marco}
              title={`Vista previa de «${plantilla.nombre}»`}
              sandbox="allow-same-origin"
              srcDoc={html}
              tabIndex={-1}
              style={{
                width: escala < 1 ? ANCHO[equipo] : '100%',
                height: alto,
                transform: `scale(${String(escala)})`,
              }}
              onLoad={medir}
            />
          </div>
        </div>
      </div>
      {plantilla.activa ? null : (
        <p className={estilos.apagadoNota}>Está desactivada: este correo no se envía.</p>
      )}
    </section>
  );
}
