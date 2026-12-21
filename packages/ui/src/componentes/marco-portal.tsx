'use client';
/**
 * Marco común de los tres portales (T-09, #56): enlace para saltar al contenido, menú lateral
 * con la marca (RN-ORG-07), barra superior con el título y, en el celular, el menú desplegable
 * y el menú inferior del trabajador (como en el prototipo).
 *
 * En pantallas de menos de 768 px el menú lateral se oculta y lo abre el botón «Menú». Al abrirlo,
 * el foco entra al menú, Tab no sale de él y el resto de la página queda `inert`. Se cierra con
 * Escape, «Cerrar menú», el velo o al elegir una opción (en los tres primeros casos el foco
 * vuelve al botón), y también al pasar a escritorio.
 *
 * T-89 (#465; P-185 #464): arriba a la derecha, la foto (o las iniciales) y el nombre de la persona
 * abren el menú de la cuenta con «Mi perfil» y «Cerrar sesión». En escritorio, la hamburguesa
 * «Ocultar menú» pliega el menú lateral a solo íconos (cada opción conserva su nombre como texto
 * accesible y lo muestra en un globo al pasar el mouse o al enfocarla); la elección se guarda en el
 * navegador. En el celular no cambia: sigue el menú inferior.
 *
 * T-92 (#470, renovación visual aprobada por NOVIT el 20/12/2026): el menú lateral va en azul noche
 * con el logo blanco; el del admin se agrupa en Resumen, Personas, Formación, Seguimiento y Empresa;
 * el menú inferior del trabajador lleva Inicio, Cursos, Catálogo, Certificados y «Más», que abre
 * Comunidades, Logros, Rutas, Mi rendimiento y Perfil.
 *
 * T-100 (#489): la marca del menú lateral es la ficha de la muestra aprobada (logo o iniciales de la
 * empresa, su nombre en negrita y «Escuela de Prevención»); plegado, la ficha queda en su cuadro.
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Icono } from '../iconos.js';
import { type EmpresaMarca, type MarcaAseguradora, nombreVisibleEmpresa } from '../marca.js';
import {
  esRutaActiva,
  opcionesMenuInferior,
  opcionesMenuMas,
  seccionesMenu,
  type OpcionMenu,
  type Portal,
} from '../menus.js';
import { EnlaceSaltar } from './basicos.js';
import { LogoAseguradora, MarcaPortal, PieOperador } from './marca-portal.js';
import { MenuUsuario } from './menu-usuario.js';

/** Propiedades mínimas que recibe el componente de enlace (por defecto, `<a>`; en la web, `next/link`). */
export interface PropsEnlace {
  href: string;
  className?: string;
  'aria-current'?: 'page';
  /** Opción de un menú (menú de la cuenta, T-89 #465). */
  role?: 'menuitem';
  tabIndex?: number;
  onClick?: () => void;
  children: ReactNode;
}

export type ComponenteEnlace = ComponentType<PropsEnlace>;

function EnlaceNativo({ children, ...resto }: PropsEnlace) {
  return <a {...resto}>{children}</a>;
}

/** Ancho desde el que se muestra el menú lateral fijo (igual que en `estilos.css`). */
export const CONSULTA_ESCRITORIO = '(min-width: 768px)';

/** Clave del navegador donde se guarda el menú lateral plegado (T-89 #465). */
export const CLAVE_MENU_PLEGADO = 'novit.menu-plegado';

/** Ruta de «Mi perfil» de cada portal (menú de la cuenta). */
export const RUTA_PERFIL: Readonly<Record<Portal, string>> = {
  trabajador: '/perfil',
  admin: '/admin/perfil',
  consola: '/consola/perfil',
};

export interface UsuarioMarco {
  nombre: string;
  /** Rol o cargo que se muestra bajo el nombre, p. ej. «Operario de planta». */
  detalle: string;
  /** URL firmada de la foto de perfil (P-185 #464); sin foto, las iniciales. */
  foto?: string | null;
}

function leerPlegado(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_MENU_PLEGADO) === 'si';
  } catch {
    return false;
  }
}

/** Si el navegador no guarda (modo privado estricto), la elección vale mientras dure la página. */
let plegadoSinAlmacen: boolean | null = null;
const oyentesPlegado = new Set<() => void>();

function guardarPlegado(plegado: boolean): void {
  try {
    if (plegado) window.localStorage.setItem(CLAVE_MENU_PLEGADO, 'si');
    else window.localStorage.removeItem(CLAVE_MENU_PLEGADO);
    plegadoSinAlmacen = null;
  } catch {
    plegadoSinAlmacen = plegado;
  }
  for (const oyente of oyentesPlegado) oyente();
}

function suscribirPlegado(oyente: () => void): () => void {
  oyentesPlegado.add(oyente);
  return () => {
    oyentesPlegado.delete(oyente);
  };
}

/** El servidor no conoce el navegador: dibuja el menú desplegado y el cliente lo ajusta. */
const plegadoEnServidor = () => false;
const plegadoEnNavegador = () => plegadoSinAlmacen ?? leerPlegado();

export interface MenuLateralProps {
  opciones: readonly OpcionMenu[];
  rutaActual: string;
  Enlace?: ComponenteEnlace;
  alElegir?: () => void;
  etiqueta?: string;
}

export function MenuLateral({
  opciones,
  rutaActual,
  Enlace = EnlaceNativo,
  alElegir,
  etiqueta = 'Menú principal',
}: MenuLateralProps) {
  const base = useId();
  const secciones = seccionesMenu(opciones);
  const item = (opcion: OpcionMenu) => (
    <li key={opcion.ruta}>
      <Enlace
        href={opcion.ruta}
        className="fs-menu__opcion"
        aria-current={esRutaActiva(opcion.ruta, rutaActual) ? 'page' : undefined}
        onClick={alElegir}
      >
        <Icono nombre={opcion.icono} />
        <span>{opcion.etiqueta}</span>
      </Enlace>
    </li>
  );
  const agrupado = secciones.some((seccion) => seccion.grupo !== null);
  return (
    <nav aria-label={etiqueta} className="fs-menu">
      {agrupado ? (
        <ul className="fs-menu__secciones">
          {secciones.map((seccion, indice) => {
            const idGrupo = `${base}-grupo-${indice}`;
            return (
              <li
                key={seccion.grupo ?? 'otros'}
                className={
                  seccion.grupo
                    ? 'fs-menu__seccion'
                    : 'fs-menu__seccion fs-menu__seccion--sin-grupo'
                }
              >
                {seccion.grupo ? (
                  <p id={idGrupo} className="fs-menu__grupo">
                    {seccion.grupo}
                  </p>
                ) : null}
                <ul
                  className="fs-menu__lista"
                  aria-labelledby={seccion.grupo ? idGrupo : undefined}
                >
                  {seccion.opciones.map(item)}
                </ul>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="fs-menu__lista">{opciones.map(item)}</ul>
      )}
    </nav>
  );
}

interface MenuInferiorProps {
  opciones: readonly OpcionMenu[];
  rutaActual: string;
  Enlace: ComponenteEnlace;
}

/**
 * Menú inferior del trabajador en el celular (T-92 #470): cuatro accesos y «Más», un botón que abre
 * las demás opciones encima de la barra. Se cierra con Escape (el foco vuelve a «Más»), al tocar
 * fuera o al elegir una opción. Si la pantalla actual está en «Más», el botón se ve activo.
 */
function MenuInferior({ opciones, rutaActual, Enlace }: MenuInferiorProps) {
  const [abierto, setAbierto] = useState(false);
  const idPanel = useId();
  const contenedor = useRef<HTMLElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const principales = opcionesMenuInferior(opciones);
  const mas = opcionesMenuMas(opciones);
  const masActiva = mas.some((opcion) => esRutaActiva(opcion.ruta, rutaActual));

  useEffect(() => {
    if (!abierto) return;
    contenedor.current?.querySelector<HTMLElement>('.fs-menu-mas a[href]')?.focus();
    function alPulsarFuera(evento: PointerEvent) {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false);
    }
    function alPresionarTecla(evento: globalThis.KeyboardEvent) {
      if (evento.key !== 'Escape') return;
      setAbierto(false);
      boton.current?.focus();
    }
    document.addEventListener('pointerdown', alPulsarFuera);
    document.addEventListener('keydown', alPresionarTecla);
    return () => {
      document.removeEventListener('pointerdown', alPulsarFuera);
      document.removeEventListener('keydown', alPresionarTecla);
    };
  }, [abierto]);

  return (
    <nav ref={contenedor} aria-label="Menú inferior" className="fs-menu-inferior">
      <ul className="fs-menu-inferior__lista">
        {principales.map((opcion) => (
          <li key={opcion.ruta}>
            <Enlace
              href={opcion.ruta}
              className="fs-menu-inferior__opcion"
              aria-current={esRutaActiva(opcion.ruta, rutaActual) ? 'page' : undefined}
            >
              <Icono nombre={opcion.icono} tamano={22} />
              <span>{opcion.etiquetaCorta}</span>
            </Enlace>
          </li>
        ))}
        {mas.length > 0 ? (
          <li>
            <button
              ref={boton}
              type="button"
              className="fs-menu-inferior__opcion"
              aria-expanded={abierto}
              aria-controls={idPanel}
              data-actual={masActiva}
              onClick={() => {
                setAbierto((valor) => !valor);
              }}
            >
              <Icono nombre="mas" tamano={22} />
              <span>Más</span>
            </button>
          </li>
        ) : null}
      </ul>
      {mas.length > 0 ? (
        <div id={idPanel} className="fs-menu-mas" hidden={!abierto}>
          <ul className="fs-menu-mas__lista">
            {mas.map((opcion) => (
              <li key={opcion.ruta}>
                <Enlace
                  href={opcion.ruta}
                  className="fs-menu-mas__opcion"
                  aria-current={esRutaActiva(opcion.ruta, rutaActual) ? 'page' : undefined}
                  onClick={() => {
                    setAbierto(false);
                  }}
                >
                  <Icono nombre={opcion.icono} tamano={20} />
                  <span>{opcion.etiqueta}</span>
                </Enlace>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </nav>
  );
}

export interface MarcoPortalProps {
  portal: Portal;
  /** Opciones ya filtradas por permisos (`filtrarMenu`). */
  opciones: readonly OpcionMenu[];
  rutaActual: string;
  /** Título de la pantalla; se muestra como encabezado principal (h1). */
  titulo: string;
  usuario: UsuarioMarco;
  empresa?: EmpresaMarca | null;
  aseguradora?: MarcaAseguradora;
  /** En la consola, de quién es la ficha del menú: NOVIT o la aseguradora (T-100 #489). */
  consola?: 'novit' | 'aseguradora';
  Enlace?: ComponenteEnlace;
  /**
   * Buscador de la barra superior (T-85 #440): un botón `fs-buscador__boton`, que se ve en menos de
   * 1024 px, y el formulario `fs-buscador`, que ahí se abre en una fila propia.
   */
  buscador?: ReactNode;
  /** Acciones de la barra superior, antes del menú de la cuenta (p. ej. notificaciones). */
  acciones?: ReactNode;
  /** «Cerrar sesión» del menú de la cuenta (T-89 #465). */
  alCerrarSesion?: () => void;
  children: ReactNode;
}

export function MarcoPortal({
  portal,
  opciones,
  rutaActual,
  titulo,
  usuario,
  empresa,
  aseguradora,
  consola,
  Enlace = EnlaceNativo,
  buscador,
  acciones,
  alCerrarSesion,
  children,
}: MarcoPortalProps) {
  const [abierto, setAbierto] = useState(false);
  const plegado = useSyncExternalStore(suscribirPlegado, plegadoEnNavegador, plegadoEnServidor);
  const idMenu = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const lateral = useRef<HTMLElement>(null);
  const devolverFoco = useRef(false);

  // El foco vuelve al botón después del render que quita `inert` del contenido.
  const cerrar = useCallback((conFoco: boolean) => {
    devolverFoco.current = conFoco;
    setAbierto(false);
  }, []);

  useEffect(() => {
    if (abierto || !devolverFoco.current) return;
    devolverFoco.current = false;
    boton.current?.focus();
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const panel = lateral.current;
    const enfocables = () =>
      panel
        ? Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
        : [];
    // Al abrir, el foco entra a la primera opción del menú; mientras está abierto, Tab no sale.
    panel?.querySelector<HTMLElement>('nav a[href]')?.focus();

    function alPresionarTecla(evento: globalThis.KeyboardEvent) {
      if (evento.key === 'Escape') {
        cerrar(true);
        return;
      }
      if (evento.key !== 'Tab') return;
      const lista = enfocables();
      const primero = lista[0];
      const ultimo = lista[lista.length - 1];
      if (!primero || !ultimo) return;
      const activo = document.activeElement;
      if (evento.shiftKey && (activo === primero || !panel?.contains(activo))) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && (activo === ultimo || !panel?.contains(activo))) {
        evento.preventDefault();
        primero.focus();
      }
    }

    // Si la pantalla pasa a escritorio (p. ej. al girar una tableta), el menú desplegable deja
    // de existir: se cierra y se libera el foco, que queda en el menú lateral ya visible.
    const escritorio =
      typeof window.matchMedia === 'function' ? window.matchMedia(CONSULTA_ESCRITORIO) : null;
    function alCambiarAncho() {
      if (escritorio?.matches) cerrar(false);
    }
    alCambiarAncho();

    document.addEventListener('keydown', alPresionarTecla);
    escritorio?.addEventListener('change', alCambiarAncho);
    return () => {
      document.removeEventListener('keydown', alPresionarTecla);
      escritorio?.removeEventListener('change', alCambiarAncho);
    };
  }, [abierto, cerrar]);

  return (
    <div className={`fs-marco fs-marco--${portal}`} data-plegado={plegado}>
      <EnlaceSaltar />
      <aside
        ref={lateral}
        id={idMenu}
        className="fs-marco__lateral"
        data-abierto={abierto}
        aria-label="Menú del portal"
      >
        <button
          type="button"
          className="fs-marco__cerrar-menu"
          onClick={() => {
            cerrar(true);
          }}
        >
          <Icono nombre="cerrar" tamano={20} />
          <span>Cerrar menú</span>
        </button>
        <MarcaPortal
          portal={portal}
          empresa={empresa}
          aseguradora={aseguradora}
          consola={consola}
          tema="oscuro"
        />
        <MenuLateral
          opciones={opciones}
          rutaActual={rutaActual}
          Enlace={Enlace}
          alElegir={() => {
            cerrar(false);
          }}
        />
        <PieOperador />
      </aside>
      {abierto ? (
        <div
          className="fs-marco__velo"
          aria-hidden="true"
          onClick={() => {
            cerrar(true);
          }}
        />
      ) : null}
      {/* Con el menú del celular abierto, el fondo no se puede usar ni recorrer. */}
      <div className="fs-marco__principal" inert={abierto}>
        <header className="fs-marco__cabecera">
          <button
            ref={boton}
            type="button"
            className="fs-marco__boton-menu"
            aria-expanded={abierto}
            aria-controls={idMenu}
            onClick={() => {
              setAbierto((valor) => !valor);
            }}
          >
            <Icono nombre="menu" tamano={20} />
            <span>Menú</span>
          </button>
          {/* Escritorio: pliega el menú lateral a solo íconos y lo vuelve a desplegar. */}
          <button
            type="button"
            className="fs-marco__boton-plegar"
            aria-expanded={!plegado}
            aria-controls={idMenu}
            onClick={() => {
              guardarPlegado(!plegado);
            }}
          >
            <Icono nombre="menu" tamano={20} />
            <span className="fs-solo-lector">{plegado ? 'Mostrar menú' : 'Ocultar menú'}</span>
          </button>
          <span className="fs-marco__logo-movil">
            <LogoAseguradora aseguradora={aseguradora} alto={24} />
            {/* Logo de la empresa a la derecha y más pequeño (RN-ORG-07, P-117 #216). */}
            {portal !== 'consola' && empresa?.logo_url ? (
              <img
                className="fs-marco__logo-empresa-movil"
                src={empresa.logo_url}
                alt={`Logo de ${nombreVisibleEmpresa(empresa)}`}
                height={18}
              />
            ) : null}
          </span>
          <h1 className="fs-marco__titulo">{titulo}</h1>
          {buscador}
          <div className="fs-marco__acciones">
            {acciones}
            <MenuUsuario
              nombre={usuario.nombre}
              detalle={usuario.detalle}
              foto={usuario.foto}
              rutaPerfil={RUTA_PERFIL[portal]}
              alCerrarSesion={alCerrarSesion}
              Enlace={Enlace}
            />
          </div>
        </header>
        <main id="contenido" tabIndex={-1} className="fs-marco__contenido">
          {children}
        </main>
        {portal === 'trabajador' && opciones.length > 0 ? (
          <MenuInferior opciones={opciones} rutaActual={rutaActual} Enlace={Enlace} />
        ) : null}
      </div>
    </div>
  );
}
