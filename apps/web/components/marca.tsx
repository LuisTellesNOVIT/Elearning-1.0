'use client';
/** Marca de la aseguradora en las pantallas (T-173 #626, RN-ORG-07). La resolución está en lib/marca.ts. */
import { appDe } from '../lib/app-instalada';
import {
  CLAVE_MARCA_PREDETERMINADA,
  claveDeEmpresa,
  conVocabulario,
  marcaPorClave,
  MARCAS,
  type MarcaPortal,
} from '@novit/reglas';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import {
  claveDeRuta,
  empresaClientePuesta,
  marcaGuardada,
  marcaPuesta,
  ponerMarca,
  resolverMarca,
  suscribirMarca,
  textoEnPantalla,
} from '../lib/marca';
import { llamarApi } from '../lib/sesion';

const useEfectoPrevio = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Clave elegida (null: la predeterminada sin elegir). La de la ruta también vale en el servidor. */
export function useClaveMarca(): string | null {
  const deRuta = claveDeRuta(usePathname());
  const puesta = useSyncExternalStore(suscribirMarca, marcaPuesta, () => null);
  return deRuta ?? puesta;
}

export function useMarca(): MarcaPortal {
  const clave = useClaveMarca();
  const cliente = useSyncExternalStore(suscribirMarca, empresaClientePuesta, () => false);
  const marca = marcaPorClave(clave);
  return cliente && marca.tipo === 'iafas'
    ? marcaPorClave(
        claveDeEmpresa({ tipo: 'cliente', aseguradora: { clave: marca.clave, tipo: marca.tipo } }),
      )
    : marca;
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
  useEfectoPrevio(() => {
    if (clave !== undefined) ponerMarca(clave);
  }, [clave]);
}

const PREDETERMINADA = marcaPorClave(null);

/**
 * Título de la pestaña con el nombre del portal de la marca. Las páginas solo declaran el suyo
 * («Inicio»): el sufijo se pone aquí, y así ninguna trae en el HTML el nombre de otra marca.
 */
export function tituloConMarca(titulo: string, m: MarcaPortal): string {
  let sinMarca = titulo;
  for (const otra of Object.values(MARCAS)) {
    sinMarca = sinMarca.replace(otra.nombrePortal, PREDETERMINADA.nombrePortal);
  }
  // En una IAFAS los clientes de la consola son los planes.
  if (m.tipo === 'iafas') {
    sinMarca = conVocabulario(
      sinMarca.replace(/\bClientes\b/, 'Planes').replace(/\bdel cliente\b/, 'del plan'),
      m.tipo,
    );
  }
  if (sinMarca !== '' && !sinMarca.includes(' · ')) return `${sinMarca} · ${m.nombrePortal}`;
  return sinMarca.replace(PREDETERMINADA.nombrePortal, m.nombrePortal);
}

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
      const app = appDe(m.clave);
      const poner = (selector: string, atributo: string, valor: string) => {
        const e = document.querySelector(selector);
        if (e && e.getAttribute(atributo) !== valor) e.setAttribute(atributo, valor);
      };
      poner('meta[name="theme-color"]', 'content', m.colores.primario);
      poner('meta[name="application-name"]', 'content', m.nombrePortal);
      poner('meta[name="apple-mobile-web-app-title"]', 'content', m.nombrePortal);
      poner('link[rel="manifest"]', 'href', app.manifiesto);
      poner('link[rel="icon"]', 'href', app.icono);
      poner('link[rel="apple-touch-icon"]', 'href', app.iconoApple);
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
