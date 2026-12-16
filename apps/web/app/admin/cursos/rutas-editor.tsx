'use client';
/**
 * Rutas de las pantallas del editor de cursos, del banco y de la evaluación. Las usan el portal del
 * admin (HU-A03 a HU-A05) y «Catálogo global» de la consola (HU-S02, #91), que abre las mismas
 * pantallas para los cursos del catálogo general (P-139, #260).
 */
import { createContext, useContext } from 'react';

/** RN-CUR-05 · Aviso de la consola al guardar el banco o la evaluación de un curso general (P-139). */
export const AVISO_CATALOGO_GLOBAL =
  'Este cambio aplica a todas las empresas. Quien ya está cursando conserva su versión.';

export interface RutasEditor {
  /** Lista de cursos a la que vuelve el editor. */
  lista: string;
  etiquetaLista: string;
  curso: (id: string) => string;
  evaluacion: (cursoId: string) => string;
  banco: (cursoId: string) => string;
  /** null en la consola: los matriculados se ven por empresa, en el portal del admin. */
  matriculados: ((cursoId: string) => string) | null;
  /** Consola › Catálogo global: solo bancos generales y el aviso al guardar. */
  catalogoGlobal: boolean;
}

export const RUTAS_ADMIN: RutasEditor = {
  lista: '/admin/cursos',
  etiquetaLista: 'Cursos',
  curso: (id) => `/admin/cursos/${id}`,
  evaluacion: (id) => `/admin/cursos/${id}/evaluacion`,
  banco: () => '/admin/banco-de-preguntas',
  matriculados: (id) => `/admin/cursos/${id}/matriculados`,
  catalogoGlobal: false,
};

export const RUTAS_CONSOLA: RutasEditor = {
  lista: '/consola/catalogo-global',
  etiquetaLista: 'Catálogo global',
  curso: (id) => `/consola/catalogo-global/${id}`,
  evaluacion: (id) => `/consola/catalogo-global/${id}/evaluacion`,
  banco: (id) => `/consola/catalogo-global/${id}/banco`,
  matriculados: null,
  catalogoGlobal: true,
};

const ContextoRutas = createContext<RutasEditor>(RUTAS_ADMIN);

export const ProveedorRutasEditor = ContextoRutas.Provider;

export const useRutasEditor = (): RutasEditor => useContext(ContextoRutas);
