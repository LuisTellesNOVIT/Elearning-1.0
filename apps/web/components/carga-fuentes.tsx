'use client';
/** Bug #400: activa Roboto cuando la pantalla ya hidrató (lib/fuentes.ts). */
import { useEffect } from 'react';
import { activarFuentes } from '../lib/fuentes';

export function CargaFuentes() {
  useEffect(() => {
    activarFuentes();
  }, []);
  return null;
}
