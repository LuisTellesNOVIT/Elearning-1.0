'use client';
import { useSyncExternalStore } from 'react';
import { useMarca } from './marca';
import estilos from './instalar-iphone.module.css';

/**
 * iPhone o iPad sin la plataforma instalada. El iPad se presenta como una Mac, pero con pantalla
 * táctil. Abierta desde su ícono, la página ya va a pantalla completa y no hay nada que instalar.
 */
export function puedeInstalarEnIphone(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  const esApple =
    /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1);
  if (!esApple) return false;
  const instalada =
    (navigator as { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  return !instalada;
}

const sinCambios = () => () => undefined;

/**
 * «Instalar en tu iPhone» (T-140 #571, CP-PRO-21): los pasos de Safari, porque el iPhone no ofrece un
 * botón de instalación a las páginas. En los demás equipos no se muestra.
 */
export function InstalarIphone() {
  const visible = useSyncExternalStore(sinCambios, puedeInstalarEnIphone, () => false);
  const marca = useMarca();
  // El ícono instalable es el de la marca predeterminada (T-173 #626).
  if (!visible || marca.tipo === 'iafas') return null;
  return (
    <details className={estilos.instalar}>
      <summary>Instalar en tu iPhone o iPad</summary>
      <p>Tendrás el ícono de la Escuela de Prevención en tu pantalla de inicio.</p>
      <ol>
        <li>Abre esta página en Safari.</li>
        <li>
          Toca «Compartir», el cuadrado con una flecha hacia arriba. Si no lo ves, toca primero los
          tres puntos.
        </li>
        <li>Baja y elige «Agregar a inicio».</li>
        <li>Toca «Agregar» y abre la plataforma desde su ícono.</li>
      </ol>
      <p>La primera vez tendrás que ingresar otra vez.</p>
    </details>
  );
}
