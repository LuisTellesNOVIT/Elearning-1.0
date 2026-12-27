'use client';
/**
 * Compañía con la que trabaja el superadmin de NOVIT (T-173 #626; NOVIT, 27/12/2026): puede ver todas,
 * pero elige una y no se mezclan. Si hay varias, la elige en una pantalla con sus tarjetas y la cambia
 * en el selector de la cabecera; si la base tiene una sola, no aparece ninguna de las dos.
 */
import { marcaPorClave, type MarcaPortal } from '@novit/reglas';
import { Alerta, Boton, Cargando, LogoAseguradora } from '@novit/ui';
import { type CSSProperties, useCallback, useEffect, useState } from 'react';
import {
  companiaElegida,
  conCompania,
  olvidarCompania,
  recordarCompania,
  registroDeRuta,
  rutaSinRegistro,
} from '../lib/compania';
import { aseguradoraDe, ponerMarca } from '../lib/marca';
import { llamarApi, tokenVigente } from '../lib/sesion';
import { opcionesDeMarca } from './menu-marca';
import estilos from './compania.module.css';

export interface Compania {
  clave: string;
  razon_social: string;
}

const AVISO = 'novit-compania-aviso';
const RUTA_INICIAL = '/consola/tablero';

/** Las compañías activas no cambian mientras dura la página. */
let conocidas: Compania[] | null = null;
/** Registros que ya se comprobó que son de la compañía elegida. */
const comprobados = new Set<string>();

/** Solo para las pruebas: cada una empieza como una página recién abierta. */
export function reiniciarCompanias(): void {
  conocidas = null;
  comprobados.clear();
}

function tomarAviso(): string | null {
  try {
    return window.sessionStorage.getItem(AVISO);
  } catch {
    return null;
  }
}

function dejarAviso(texto: string | null): void {
  try {
    if (texto === null) window.sessionStorage.removeItem(AVISO);
    else window.sessionStorage.setItem(AVISO, texto);
  } catch {
    // Sin almacenamiento se cambia igual, sin el aviso.
  }
}

/** Página nueva: no queda en memoria ningún dato de la compañía anterior. */
export const navegar = {
  a: (url: string) => {
    window.location.replace(url);
  },
};

function abrirCon(clave: string, ruta: string): void {
  recordarCompania(clave);
  ponerMarca(clave, true);
  navegar.a(conCompania(`${window.location.origin}${ruta}`, clave));
}

/** Ruta que se abre al cambiar: la misma lista, si la otra compañía la tiene; si no, el tablero. */
export function rutaAlCambiar(ruta: string, m: Pick<MarcaPortal, 'tipo'>): string {
  const lista = rutaSinRegistro(ruta);
  const existe = opcionesDeMarca(
    [{ etiqueta: '', ruta: lista, icono: 'tablero', permiso: null }],
    m,
    true,
  );
  return existe.length > 0 ? lista : RUTA_INICIAL;
}

export type EstadoCompania =
  | { fase: 'no-aplica' }
  | { fase: 'cargando' }
  | { fase: 'error'; reintentar: () => void }
  | { fase: 'elegir'; companias: Compania[]; elegir: (clave: string) => void }
  | {
      fase: 'lista';
      companias: Compania[];
      actual: string | null;
      aviso: string | null;
      cambiar: (clave: string) => void;
    };

/** `aplica`: el perfil es del superadmin y está en la consola; null mientras no se sabe quién es. */
export function useCompania(aplica: boolean | null, ruta: string): EstadoCompania {
  const [companias, setCompanias] = useState(conocidas);
  const [recordadaAqui, setElegida] = useState<string | null>(null);
  const unica = companias?.length === 1 ? (companias[0]?.clave ?? null) : null;
  const elegida =
    unica ?? (recordadaAqui !== null && companiaElegida() !== null ? recordadaAqui : null);
  const [comprobado, setComprobado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);
  const registro = registroDeRuta(ruta);

  useEffect(() => {
    // Quien no es superadmin trabaja con la suya: lo que haya quedado en la pestaña no cuenta.
    if (aplica === false) olvidarCompania();
  }, [aplica]);

  useEffect(() => {
    if (aplica !== true || companias !== null) return;
    let vigente = true;
    void llamarApi<Compania[]>('/marcas', { metodo: 'GET' }).then((r) => {
      if (!vigente) return;
      if (!r.ok || !Array.isArray(r.datos) || r.datos.length === 0) {
        setError(true);
        return;
      }
      conocidas = r.datos;
      setError(false);
      setCompanias(r.datos);
    });
    return () => {
      vigente = false;
    };
  }, [aplica, companias, intento]);

  // En cada pantalla: la compañía recordada, sus colores y la dirección para compartirla.
  useEffect(() => {
    if (aplica !== true || companias === null) return;
    if (unica !== null) {
      olvidarCompania();
      ponerMarca(unica, true);
      return;
    }
    const recordada = companiaElegida();
    if (recordada === null || !companias.some((c) => c.clave === recordada)) {
      olvidarCompania();
      return;
    }
    // Una sección que esta compañía no tiene (Leads, con una de salud) lleva al Tablero.
    if (rutaAlCambiar(ruta, marcaPorClave(recordada)) !== rutaSinRegistro(ruta)) {
      abrirCon(recordada, RUTA_INICIAL);
      return;
    }
    ponerMarca(recordada, true);
    // La compañía vive en sessionStorage y solo se conoce en el navegador, después de pintar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setElegida(recordada);
    const url = conCompania(window.location.href, recordada);
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, '', url);
    }
    const pendiente = tomarAviso();
    if (pendiente !== null) {
      setAviso(pendiente);
      dejarAviso(null);
    }
  }, [aplica, companias, unica, ruta]);

  // Un enlace a un registro de otra compañía cambia a esa antes de mostrar nada.
  const varias = companias !== null && companias.length > 1;
  useEffect(() => {
    if (aplica !== true || !varias || registro === null || comprobados.has(registro)) return;
    const vigente = { valor: true };
    void (async () => {
      const token = (await tokenVigente())?.token;
      const r = await llamarApi<{ clave: string | null }>(`/marcas/registro/${registro}`, {
        metodo: 'GET',
        ...(token === undefined ? {} : { token }),
      });
      if (!vigente.valor) return;
      const clave = r.ok ? r.datos.clave : null;
      const otra = companias.find((c) => c.clave === clave);
      if (otra !== undefined && otra.clave !== companiaElegida()) {
        dejarAviso(`Este registro es de ${otra.razon_social}. Ahora trabajas con esa compañía.`);
        abrirCon(otra.clave, ruta);
        return;
      }
      comprobados.add(registro);
      setComprobado(registro);
    })();
    return () => {
      vigente.valor = false;
    };
  }, [aplica, varias, companias, registro, ruta]);

  // «Atrás» puede reponer la página completa de la compañía anterior: se vuelve a esa, sin mezclar.
  useEffect(() => {
    if (elegida === null || !varias) return;
    const alMostrar = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      recordarCompania(elegida);
      ponerMarca(elegida, true);
    };
    window.addEventListener('pageshow', alMostrar);
    return () => {
      window.removeEventListener('pageshow', alMostrar);
    };
  }, [elegida, varias]);

  const cambiar = useCallback(
    (clave: string) => {
      if (clave !== companiaElegida()) abrirCon(clave, rutaAlCambiar(ruta, marcaPorClave(clave)));
    },
    [ruta],
  );

  if (aplica !== true) return { fase: 'no-aplica' };
  if (error) {
    return {
      fase: 'error',
      reintentar: () => {
        setError(false);
        setIntento((n) => n + 1);
      },
    };
  }
  if (companias === null) return { fase: 'cargando' };
  if (varias && registro !== null && registro !== comprobado && !comprobados.has(registro)) {
    return { fase: 'cargando' };
  }
  if (elegida === null) {
    // Aún no corre el efecto que lee la recordada.
    const recordada = companiaElegida();
    if (companias.some((c) => c.clave === recordada)) return { fase: 'cargando' };
    return { fase: 'elegir', companias, elegir: cambiar };
  }
  return { fase: 'lista', companias, actual: elegida, aviso, cambiar };
}

/** Pantalla con una tarjeta por compañía, con su logo y sus colores. */
export function ElegirCompania({
  companias,
  elegir,
  alCerrarSesion,
}: {
  companias: readonly Compania[];
  elegir: (clave: string) => void;
  alCerrarSesion: () => void;
}) {
  return (
    <main className={estilos.pantalla}>
      <div className={estilos.caja}>
        <h1 className={estilos.titulo}>¿Con qué compañía vas a trabajar?</h1>
        <p className={estilos.detalle}>
          Verás y crearás solo lo de esa compañía. Puedes cambiarla cuando quieras desde la
          cabecera.
        </p>
        <ul className={estilos.tarjetas}>
          {companias.map((c) => {
            const m = marcaPorClave(c.clave);
            return (
              <li key={c.clave}>
                <button
                  type="button"
                  className={estilos.tarjeta}
                  style={{ '--color-tarjeta': m.colores.primario } as CSSProperties}
                  onClick={() => {
                    elegir(c.clave);
                  }}
                >
                  <span className={estilos.logo}>
                    <LogoAseguradora aseguradora={aseguradoraDe(m)} alto={44} />
                  </span>
                  <span className={estilos.portal}>{m.nombrePortal}</span>
                  <span className={estilos.entrar}>Trabajar con {c.razon_social}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <Boton variante="secundario" onClick={alCerrarSesion}>
          Cerrar sesión
        </Boton>
      </div>
    </main>
  );
}

/** Selector siempre visible en la cabecera de la consola; con una sola compañía no existe. */
export function SelectorCompania({
  companias,
  actual,
  cambiar,
}: {
  companias: readonly Compania[];
  actual: string | null;
  cambiar: (clave: string) => void;
}) {
  if (companias.length < 2 || actual === null) return null;
  return (
    <label className={estilos.selector}>
      <span className={estilos.etiqueta}>Compañía</span>
      <select
        aria-label="Compañía"
        value={actual}
        onChange={(e) => {
          cambiar(e.target.value);
        }}
      >
        {companias.map((c) => (
          <option key={c.clave} value={c.clave}>
            {c.razon_social}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Lo que se muestra mientras no hay compañía elegida; null cuando ya se puede trabajar. */
export function PasoCompania({
  estado,
  alCerrarSesion,
}: {
  estado: EstadoCompania;
  alCerrarSesion: () => void;
}) {
  if (estado.fase === 'elegir') {
    return (
      <ElegirCompania
        companias={estado.companias}
        elegir={estado.elegir}
        alCerrarSesion={alCerrarSesion}
      />
    );
  }
  if (estado.fase === 'error') {
    return (
      <main className="contenedor">
        <Alerta tono="error">No pudimos cargar las compañías.</Alerta>
        <Boton onClick={estado.reintentar}>Reintentar</Boton>
      </main>
    );
  }
  if (estado.fase === 'cargando') {
    return (
      <main className="contenedor" aria-busy="true">
        <Cargando texto="Cargando…" />
      </main>
    );
  }
  return null;
}
