'use client';
/**
 * Bug #400: activa Roboto cuando la pantalla ya hidrató y llegaron sus datos precargados
 * (lib/fuentes.ts, lib/precarga.ts).
 */
import { useEffect } from 'react';
import { activarFuentes } from '../lib/fuentes';
import { esperarPrecargas } from '../lib/precarga';

export function CargaFuentes() {
  useEffect(() => {
    void esperarPrecargas().then(activarFuentes);
  }, []);
  return null;
}
