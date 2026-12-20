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
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Icono } from '../iconos.js';
import { type EmpresaMarca, type MarcaAseguradora, nombreVisibleEmpresa } from '../marca.js';
import { esRutaActiva, opcionesMenuInferior, type OpcionMenu, type Portal } from '../menus.js';
import { Avatar, EnlaceSaltar } from './basicos.js';
import { LogoAseguradora, MarcaPortal, PieOperador } from './marca-portal.js';

/** Propiedades mínimas que recibe el componente de enlace (por defecto, `<a>`; en la web, `next/link`). */
export interface PropsEnlace {
  href: string;
  className?: string;
  'aria-current'?: 'page';
  onClick?: () => void;
  children: ReactNode;
}

export type ComponenteEnlace = ComponentType<PropsEnlace>;

function EnlaceNativo({ children, ...resto }: PropsEnlace) {
  return <a {...resto}>{children}</a>;
}

/** Ancho desde el que se muestra el menú lateral fijo (igual que en `estilos.css`). */
export const CONSULTA_ESCRITORIO = '(min-width: 768px)';

export interface UsuarioMarco {
  nombre: string;
  /** Rol o cargo que se muestra bajo el nombre, p. ej. «Operario de planta». */
  detalle: string;
}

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
  return (
    <nav aria-label={etiqueta} className="fs-menu">
      <ul className="fs-menu__lista">
        {opciones.map((opcion) => {
          const activa = esRutaActiva(opcion.ruta, rutaActual);
          return (
            <li key={opcion.ruta}>
              <Enlace
                href={opcion.ruta}
                className="fs-menu__opcion"
                aria-current={activa ? 'page' : undefined}
                onClick={alElegir}
              >
                <Icono nombre={opcion.icono} />
                <span>{opcion.etiqueta}</span>
              </Enlace>
            </li>
          );
        })}
      </ul>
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
  Enlace?: ComponenteEnlace;
  /**
   * Buscador de la barra superior (T-85 #440): un botón `fs-buscador__boton`, que se ve en menos de
   * 1024 px, y el formulario `fs-buscador`, que ahí se abre en una fila propia.
   */
  buscador?: ReactNode;
  /** Acciones de la barra superior (notificaciones, cerrar sesión…). */
  acciones?: ReactNode;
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
  Enlace = EnlaceNativo,
  buscador,
  acciones,
  children,
}: MarcoPortalProps) {
  const [abierto, setAbierto] = useState(false);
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

  const inferior = portal === 'trabajador' ? opcionesMenuInferior(opciones) : [];

  return (
    <div className={`fs-marco fs-marco--${portal}`}>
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
        <MarcaPortal portal={portal} empresa={empresa} aseguradora={aseguradora} />
        <MenuLateral
          opciones={opciones}
          rutaActual={rutaActual}
          Enlace={Enlace}
          alElegir={() => {
            cerrar(false);
          }}
        />
        <div className="fs-marco__usuario">
          <Avatar nombre={usuario.nombre} />
          <div>
            <p className="fs-marco__usuario-nombre">{usuario.nombre}</p>
            <p className="fs-marco__usuario-detalle">{usuario.detalle}</p>
          </div>
        </div>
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
          {acciones ? <div className="fs-marco__acciones">{acciones}</div> : null}
        </header>
        <main id="contenido" tabIndex={-1} className="fs-marco__contenido">
          {children}
        </main>
        {inferior.length > 0 ? (
          <nav aria-label="Menú inferior" className="fs-menu-inferior">
            <ul className="fs-menu-inferior__lista">
              {inferior.map((opcion) => (
                <li key={opcion.ruta}>
                  <Enlace
                    href={opcion.ruta}
                    className="fs-menu-inferior__opcion"
                    aria-current={esRutaActiva(opcion.ruta, rutaActual) ? 'page' : undefined}
                  >
                    <Icono nombre={opcion.icono} tamano={20} />
                    <span>{opcion.etiquetaCorta}</span>
                  </Enlace>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>
    </div>
  );
}
