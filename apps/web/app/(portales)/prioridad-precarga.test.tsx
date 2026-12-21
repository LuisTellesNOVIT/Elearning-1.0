import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { PrecargaApi } from '../../components/precarga-api';
import { rutaCurso, rutaResenas } from '../../lib/cursos';
import type { RutaPrecarga } from '../../lib/precarga';
import { rutaReproducir } from '../../lib/reproductor';
import PaginaCurso from './cursos/[id]/page';
import PaginaLeccion from './cursos/[id]/lecciones/[leccionId]/page';
import PaginaMiPerfil from './perfil/page';

/** Rutas que la página precarga (props de su <PrecargaApi>). */
function rutasPrecargadas(nodo: ReactNode): RutaPrecarga[] {
  const hijos = isValidElement<{ children?: ReactNode }>(nodo) ? [nodo.props.children].flat() : [];
  const precarga = hijos.find(
    (h): h is ReactElement<{ rutas: RutaPrecarga[] }> =>
      isValidElement(h) && h.type === PrecargaApi,
  );
  if (!precarga) throw new Error('La página no tiene <PrecargaApi>.');
  return precarga.props.rutas;
}

/** Rutas con prioridad baja y rutas con la prioridad de siempre. */
function porPrioridad(rutas: RutaPrecarga[]) {
  const baja: string[] = [];
  const normal: string[] = [];
  for (const r of rutas) {
    if (typeof r === 'string') normal.push(r);
    else (r.prioridad === 'baja' ? baja : normal).push(r.ruta);
  }
  return { baja, normal };
}

describe('T-98 (#485, P-173): prioridad baja en los GET precargados que no son críticos', () => {
  it('Perfil: el resumen (logros, matrículas y certificados) va con prioridad baja; las preferencias, que muestran «Cargando…», no', () => {
    expect(porPrioridad(rutasPrecargadas(PaginaMiPerfil()))).toEqual({
      baja: ['/me/logros', '/me/matriculas', '/me/certificados'],
      normal: ['/me/preferencias'],
    });
  });

  it('Detalle del curso: las reseñas van con prioridad baja; el curso, no', async () => {
    const pagina = await PaginaCurso({
      params: Promise.resolve({ id: 'curso-1' }),
      searchParams: Promise.resolve({}),
    });
    expect(porPrioridad(rutasPrecargadas(pagina))).toEqual({
      baja: [rutaResenas('curso-1')],
      normal: [rutaCurso('curso-1')],
    });
  });

  it('Reproductor: el detalle del curso va con prioridad baja; la lección, no', async () => {
    const pagina = await PaginaLeccion({
      params: Promise.resolve({ id: 'curso-1', leccionId: 'leccion-1' }),
    });
    expect(porPrioridad(rutasPrecargadas(pagina))).toEqual({
      baja: [rutaCurso('curso-1')],
      normal: [rutaReproducir('leccion-1')],
    });
  });
});
