'use client';
/**
 * Menú de la cuenta en la cabecera de los tres portales (T-89 #465; P-185 #464): la foto (o las
 * iniciales) y el nombre de la persona en un botón que abre «Mi perfil» y «Cerrar sesión».
 *
 * Patrón de botón de menú (WAI-ARIA APG): el botón lleva aria-haspopup y aria-expanded; al abrir, el
 * foco pasa a la primera opción; las flechas, Inicio y Fin recorren las opciones; Escape cierra y
 * devuelve el foco al botón; Tab o un clic fuera cierran.
 */
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Icono } from '../iconos.js';
import { Avatar } from './basicos.js';
import type { ComponenteEnlace } from './marco-portal.js';

export interface MenuUsuarioProps {
  nombre: string;
  /** Rol o cargo, bajo el nombre dentro del menú. */
  detalle: string;
  foto?: string | null;
  /** Ruta de «Mi perfil» del portal. */
  rutaPerfil: string;
  alCerrarSesion?: () => void;
  Enlace: ComponenteEnlace;
}

export function MenuUsuario({
  nombre,
  detalle,
  foto,
  rutaPerfil,
  alCerrarSesion,
  Enlace,
}: MenuUsuarioProps) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  const contenedor = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  /** Opción que recibe el foco al abrir: la primera o, con flecha arriba, la última. */
  const enfocarAlAbrir = useRef<'primera' | 'ultima'>('primera');

  const opciones = () =>
    Array.from(lista.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!abierto) return;
    const todas = opciones();
    (enfocarAlAbrir.current === 'ultima' ? todas.at(-1) : todas[0])?.focus();
    // Un clic o un toque fuera del menú lo cierra sin mover el foco.
    function alPulsarFuera(evento: PointerEvent) {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false);
    }
    document.addEventListener('pointerdown', alPulsarFuera);
    return () => {
      document.removeEventListener('pointerdown', alPulsarFuera);
    };
  }, [abierto]);

  function abrir(desde: 'primera' | 'ultima') {
    enfocarAlAbrir.current = desde;
    setAbierto(true);
  }

  function cerrar(devolverFoco: boolean) {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  }

  function alTeclaBoton(evento: KeyboardEvent<HTMLButtonElement>) {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      abrir(evento.key === 'ArrowUp' ? 'ultima' : 'primera');
    }
  }

  function alTeclaMenu(evento: KeyboardEvent<HTMLUListElement>) {
    const todas = opciones();
    const actual = todas.indexOf(document.activeElement as HTMLElement);
    const ir = (i: number) => {
      evento.preventDefault();
      todas[(i + todas.length) % todas.length]?.focus();
    };
    switch (evento.key) {
      case 'ArrowDown':
        ir(actual + 1);
        break;
      case 'ArrowUp':
        ir(actual - 1);
        break;
      case 'Home':
        ir(0);
        break;
      case 'End':
        ir(todas.length - 1);
        break;
      case 'Escape':
        evento.preventDefault();
        cerrar(true);
        break;
      case 'Tab':
        cerrar(false);
        break;
    }
  }

  return (
    <div ref={contenedor} className="fs-usuario">
      <button
        ref={boton}
        type="button"
        className="fs-usuario__boton"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={`${id}-menu`}
        onClick={() => {
          if (abierto) cerrar(false);
          else abrir('primera');
        }}
        onKeyDown={alTeclaBoton}
      >
        <Avatar nombre={nombre} foto={foto} />
        <span className="fs-usuario__nombre">{nombre}</span>
        <Icono nombre="abajo" tamano={16} />
      </button>
      <div className="fs-usuario__panel" hidden={!abierto}>
        <div className="fs-usuario__cabecera">
          <Avatar nombre={nombre} foto={foto} tamano={44} />
          <div className="fs-usuario__textos">
            <p className="fs-usuario__panel-nombre">{nombre}</p>
            <p className="fs-usuario__detalle">{detalle}</p>
          </div>
        </div>
        <ul
          ref={lista}
          id={`${id}-menu`}
          role="menu"
          aria-label={`Cuenta de ${nombre}`}
          className="fs-usuario__menu"
          onKeyDown={alTeclaMenu}
        >
          <li role="none">
            <Enlace
              href={rutaPerfil}
              role="menuitem"
              tabIndex={-1}
              className="fs-usuario__opcion"
              onClick={() => {
                setAbierto(false);
              }}
            >
              <Icono nombre="perfil" />
              <span>Mi perfil</span>
            </Enlace>
          </li>
          {alCerrarSesion ? (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="fs-usuario__opcion fs-usuario__opcion--salir"
                onClick={() => {
                  setAbierto(false);
                  alCerrarSesion();
                }}
              >
                <Icono nombre="salir" />
                <span>Cerrar sesión</span>
              </button>
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
