'use client';
/**
 * Enlace del menú de los portales (bug #400). `next/link` precarga cada ruta del menú apenas se ve,
 * y en 3G esas precargas competían con los datos de la pantalla que se está abriendo. Aquí se
 * precargan recién cuando la página terminó de cargar, y nunca en conexiones lentas o con el ahorro
 * de datos activado. Navegar funciona igual: sin precarga, la ruta se pide al hacer clic.
 */
import type { PropsEnlace } from '@novit/ui';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';

interface InfoConexion {
  effectiveType?: string;
  saveData?: boolean;
}

/** Conexiones en las que no se precarga (Network Information API; Chrome y Android). */
export function conexionLenta(conexion: InfoConexion | undefined): boolean {
  if (!conexion) return false;
  if (conexion.saveData) return true;
  return ['slow-2g', '2g', '3g'].includes(conexion.effectiveType ?? '');
}

let permitida = false;
let programada = false;
const oyentes = new Set<() => void>();

function permitir() {
  const conexion = (navigator as Navigator & { connection?: InfoConexion }).connection;
  if (conexionLenta(conexion)) return;
  permitida = true;
  for (const oyente of oyentes) oyente();
}

/** Después del evento load y de un momento libre del navegador. */
function programar() {
  if (programada) return;
  programada = true;
  const libre = () => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(permitir, { timeout: 2000 });
    else setTimeout(permitir, 200);
  };
  if (document.readyState === 'complete') libre();
  else window.addEventListener('load', libre, { once: true });
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  programar();
  return () => {
    oyentes.delete(oyente);
  };
}

/** true cuando ya se pueden precargar las rutas del menú. */
export function usePrecargaDeEnlaces(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => permitida,
    () => false,
  );
}

export function EnlaceMenu(props: PropsEnlace) {
  const precargar = usePrecargaDeEnlaces();
  return <Link {...props} prefetch={precargar ? null : false} />;
}
