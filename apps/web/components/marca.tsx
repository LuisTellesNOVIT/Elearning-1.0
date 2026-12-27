'use client';
/** Marca de la aseguradora en las pantallas (T-173 #626, RN-ORG-07). La resolución está en lib/marca.ts. */
import { CLAVE_MARCA_PREDETERMINADA, marcaPorClave, MARCAS, type MarcaPortal } from '@novit/reglas';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import {
  claveDeRuta,
  marcaGuardada,
  marcaPuesta,
  ponerMarca,
  resolverMarca,
  suscribirMarca,
  textoEnPantalla,
} from '../lib/marca';
import { llamarApi } from '../lib/sesion';

/** Clave elegida (null: la predeterminada sin elegir). La de la ruta también vale en el servidor. */
export function useClaveMarca(): string | null {
  const deRuta = claveDeRuta(usePathname());
  const puesta = useSyncExternalStore(suscribirMarca, marcaPuesta, () => null);
  return deRuta ?? puesta;
}

export function useMarca(): MarcaPortal {
  return marcaPorClave(useClaveMarca());
}

/**
 * Texto con las palabras de la marca: en SANNA «trabajador» se lee «afiliado» y «empresa», «plan». En
 * FeSeguros devuelve el mismo texto.
 */
export function useTexto(): (texto: string) => string {
  const m = useMarca();
  return useCallback((texto: string) => textoEnPantalla(texto, m), [m]);
}

/** Marca que viene en un dato público (certificado, encuesta, activación); no se recuerda. */
export function useMarcaDe(clave: string | undefined): void {
  useEffect(() => {
    if (clave !== undefined) ponerMarca(clave);
  }, [clave]);
}

const PREDETERMINADA = marcaPorClave(null);

/** Título de la pestaña con el nombre del portal de la marca. */
export function tituloConMarca(titulo: string, m: MarcaPortal): string {
  let sinMarca = titulo;
  for (const otra of Object.values(MARCAS)) {
    sinMarca = sinMarca.replace(otra.nombrePortal, PREDETERMINADA.nombrePortal);
  }
  return sinMarca.replace(PREDETERMINADA.nombrePortal, m.nombrePortal);
}

const useEfectoPrevio = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Va una vez en la página: aplica la marca al navegar sin recarga, el título y el color del navegador. */
export function MarcaDocumento() {
  const ruta = usePathname();
  const m = useMarca();

  useEfectoPrevio(() => {
    const r = resolverMarca(ruta, window.location.search, marcaGuardada());
    ponerMarca(r.clave, r.guardar !== 'no');
  }, [ruta]);

  useEffect(() => {
    // Next escribe el título de cada página al navegar; se vuelve a leer cuando cambia.
    const ajustar = () => {
      const titulo = tituloConMarca(document.title, m);
      if (titulo !== document.title) document.title = titulo;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', m.colores.primario);
    };
    ajustar();
    const observador = new MutationObserver(ajustar);
    observador.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observador.disconnect();
    };
  }, [m]);

  return null;
}

/**
 * `/ingresar` sin marca: si la base tiene una sola aseguradora activa, usa su login (en producción
 * existe una sola). Con varias, o si la API no responde, queda FeSeguros.
 */
export function MarcaUnica() {
  const router = useRouter();
  useEffect(() => {
    void llamarApi<{ clave: string }[]>('/marcas', { metodo: 'GET' }).then((r) => {
      const unica = r.ok && Array.isArray(r.datos) && r.datos.length === 1 ? r.datos[0] : null;
      if (unica && unica.clave !== CLAVE_MARCA_PREDETERMINADA && claveDeRuta(`/${unica.clave}`)) {
        router.replace(`/${unica.clave}/ingresar`);
      }
    });
  }, [router]);
  return null;
}
