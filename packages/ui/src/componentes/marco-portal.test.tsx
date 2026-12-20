import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { menuConsola, menuTrabajador, filtrarMenu } from '../menus.js';
import { violacionesAccesibilidad } from '../pruebas/axe.js';
import { LogoAseguradora, MarcaPortal, PieOperador } from './marca-portal.js';
import { CONSULTA_ESCRITORIO, MarcoPortal, MenuLateral, type PropsEnlace } from './marco-portal.js';

const andina = { razon_social: 'Empresa Andina S.A.C.', nombre_portal: null, logo_url: null };

describe('RN-ORG-07 · Marca del portal', () => {
  it('RN-ORG-07: muestra el logo de FeSeguros, «Escuela de Prevención» y la razón social si no hay nombre visible', () => {
    render(<MarcaPortal portal="trabajador" empresa={andina} />);
    const logo = screen.getByRole('img', { name: 'FeSeguros' });
    expect(logo.getAttribute('src')).toBe('/marca/feseguros-logo-pantalla.png');
    expect(screen.getByText('Escuela de Prevención')).toBeTruthy();
    expect(screen.getByText('Empresa Andina S.A.C.').className).toBe('fs-marca__subtitulo');
  });

  it('RN-ORG-07: el logo de la empresa va junto al de la aseguradora y su nombre visible como texto secundario', () => {
    render(
      <MarcaPortal
        portal="admin"
        empresa={{ ...andina, nombre_portal: 'Andina Segura', logo_url: '/archivos/andina.png' }}
      />,
    );
    const logos = screen.getAllByRole('img');
    expect(logos.map((l) => l.getAttribute('alt'))).toEqual(['FeSeguros', 'Logo de Andina Segura']);
    expect(screen.getByText('Andina Segura').className).toBe('fs-marca__subtitulo');
    // El nombre de la aseguradora no cambia con la personalización de la empresa.
    expect(screen.getByText('Escuela de Prevención').className).toBe('fs-marca__titulo');
  });

  it('RN-ORG-07: la consola muestra NOVIT Learning · Consola y no usa el logo de una empresa', () => {
    render(
      <MarcaPortal portal="consola" empresa={{ ...andina, logo_url: '/archivos/andina.png' }} />,
    );
    expect(screen.getByText('NOVIT Learning · Consola')).toBeTruthy();
    expect(screen.getByText('Portal FeSeguros')).toBeTruthy();
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('el logo blanco sirve para fondos oscuros y reserva su espacio', () => {
    render(<LogoAseguradora variante="blanco" alto={44} />);
    const logo = screen.getByRole('img', { name: 'FeSeguros' });
    expect(logo.getAttribute('src')).toBe('/marca/feseguros-logo-blanco-pantalla.png');
    expect(logo.getAttribute('height')).toBe('44');
    expect(logo.getAttribute('width')).toBe('194');
  });

  it('#400: el logo diferido no se descarga mientras está oculto (portada del login en el celular)', () => {
    render(<LogoAseguradora variante="blanco" alto={44} diferido />);
    expect(screen.getByRole('img', { name: 'FeSeguros' }).getAttribute('loading')).toBe('lazy');
  });

  it('#400: por defecto el logo se carga de inmediato', () => {
    render(<LogoAseguradora alto={46} />);
    expect(screen.getByRole('img', { name: 'FeSeguros' }).getAttribute('loading')).toBeNull();
  });

  it('el pie dice «Plataforma operada por NOVIT Learning»', () => {
    const { container } = render(<PieOperador />);
    expect(container.textContent).toBe('Plataforma operada por NOVIT Learning');
  });
});

describe('MenuLateral', () => {
  it('es una navegación con lista de enlaces y marca la página actual', async () => {
    const { container } = render(
      <MenuLateral opciones={menuTrabajador} rutaActual="/mis-cursos/42" />,
    );
    const nav = screen.getByRole('navigation', { name: 'Menú principal' });
    const enlaces = within(nav).getAllByRole('link');
    expect(enlaces).toHaveLength(menuTrabajador.length);
    const actual = within(nav).getByRole('link', { name: 'Mis cursos' });
    expect(actual.getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Inicio' }).hasAttribute('aria-current')).toBe(
      false,
    );
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('acepta el componente de enlace de la web (p. ej. next/link)', () => {
    function EnlacePropio({ children, ...resto }: PropsEnlace) {
      return (
        <a {...resto} data-propio="si">
          {children}
        </a>
      );
    }
    render(<MenuLateral opciones={menuConsola} rutaActual="/" Enlace={EnlacePropio} />);
    for (const enlace of screen.getAllByRole('link')) {
      expect(enlace.getAttribute('data-propio')).toBe('si');
    }
  });
});

/** Enlace que no navega: jsdom no implementa la navegación entre documentos. */
function EnlaceSinNavegar({ children, onClick, ...resto }: PropsEnlace) {
  return (
    <a
      {...resto}
      onClick={(evento) => {
        evento.preventDefault();
        onClick?.();
      }}
    >
      {children}
    </a>
  );
}

function renderMarco(portal: 'trabajador' | 'consola' = 'trabajador') {
  const opciones =
    portal === 'trabajador' ? menuTrabajador : filtrarMenu('consola', ['lead.gestionar']);
  return render(
    <MarcoPortal
      portal={portal}
      opciones={opciones}
      rutaActual={portal === 'trabajador' ? '/inicio' : '/consola/leads'}
      titulo="Inicio"
      usuario={{ nombre: 'Carlos Ramos', detalle: 'Operario de planta' }}
      empresa={andina}
      Enlace={EnlaceSinNavegar}
    >
      <p>Contenido de la página</p>
    </MarcoPortal>,
  );
}

describe('MarcoPortal', () => {
  it('T-85 (#440): el buscador va en la cabecera, antes de las acciones', async () => {
    const { container } = render(
      <MarcoPortal
        portal="trabajador"
        opciones={menuTrabajador}
        rutaActual="/inicio"
        titulo="Inicio"
        usuario={{ nombre: 'Carlos Ramos', detalle: 'Operario de planta' }}
        buscador={
          <form role="search">
            <input type="search" aria-label="Buscar en el catálogo" />
          </form>
        }
        acciones={<button type="button">Cerrar sesión</button>}
      >
        <p>Contenido</p>
      </MarcoPortal>,
    );
    const buscador = within(screen.getByRole('banner')).getByRole('search');
    expect(buscador.nextElementSibling?.className).toBe('fs-marco__acciones');
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('tiene los puntos de referencia, un único h1 y no tiene fallas de accesibilidad', async () => {
    const { container } = renderMarco();
    expect(screen.getByRole('main').textContent).toBe('Contenido de la página');
    expect(screen.getByRole('banner')).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Menú del portal' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([
      'Inicio',
    ]);
    expect(screen.getByText('Carlos Ramos')).toBeTruthy();
    expect(screen.getByText('Operario de planta')).toBeTruthy();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('el primer Tab lleva a «Saltar al contenido», que apunta a main', async () => {
    const usuario = userEvent.setup();
    renderMarco();
    await usuario.tab();
    const saltar = screen.getByRole('link', { name: 'Saltar al contenido' });
    expect(document.activeElement).toBe(saltar);
    expect(saltar.getAttribute('href')).toBe(`#${screen.getByRole('main').id}`);
    expect(screen.getByRole('main').getAttribute('tabindex')).toBe('-1');
  });

  it('el botón Menú abre y cierra el menú con aria-expanded y Escape devuelve el foco', async () => {
    const usuario = userEvent.setup();
    const { container } = renderMarco();
    const boton = screen.getByRole('button', { name: 'Menú' });
    const lateral = screen.getByRole('complementary', { name: 'Menú del portal' });
    expect(boton.getAttribute('aria-controls')).toBe(lateral.id);
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(lateral.getAttribute('data-abierto')).toBe('false');

    boton.focus();
    await usuario.keyboard('{Enter}');
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    expect(lateral.getAttribute('data-abierto')).toBe('true');
    expect(await violacionesAccesibilidad(container)).toEqual([]);

    // Al abrir, el foco entra al menú; Tab no sale de él y Escape lo cierra.
    const cerrar = within(lateral).getByRole('button', { name: 'Cerrar menú' });
    const inicio = within(lateral).getByRole('link', { name: 'Inicio' });
    const perfil = within(lateral).getByRole('link', { name: 'Perfil' });
    expect(document.activeElement).toBe(inicio);
    await usuario.tab();
    expect(document.activeElement).toBe(within(lateral).getByRole('link', { name: 'Mis cursos' }));
    await usuario.tab({ shift: true });
    await usuario.tab({ shift: true });
    expect(document.activeElement).toBe(cerrar);
    await usuario.tab({ shift: true });
    expect(document.activeElement).toBe(perfil);
    await usuario.tab();
    expect(document.activeElement).toBe(cerrar);
    await usuario.keyboard('{Escape}');
    expect(lateral.getAttribute('data-abierto')).toBe('false');
    expect(document.activeElement).toBe(boton);
  });

  it('con el menú abierto, el contenido de fondo queda inert', async () => {
    const usuario = userEvent.setup();
    renderMarco();
    const principal = screen.getByRole('main').parentElement;
    expect(principal?.hasAttribute('inert')).toBe(false);
    await usuario.click(screen.getByRole('button', { name: 'Menú' }));
    expect(principal?.hasAttribute('inert')).toBe(true);
    const lateral = screen.getByRole('complementary', { name: 'Menú del portal' });
    expect(lateral.closest('[inert]')).toBeNull();
    await usuario.click(within(lateral).getByRole('button', { name: 'Cerrar menú' }));
    expect(principal?.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menú' }));
  });

  it('B2: al pasar a escritorio con el menú abierto, se cierra y libera el foco', async () => {
    const oyentes = new Set<() => void>();
    const consulta = {
      matches: false,
      addEventListener: (_: string, oyente: () => void) => oyentes.add(oyente),
      removeEventListener: (_: string, oyente: () => void) => oyentes.delete(oyente),
    };
    const matchMedia = vi.fn((texto: string) => {
      expect(texto).toBe(CONSULTA_ESCRITORIO);
      return consulta;
    });
    vi.stubGlobal('matchMedia', matchMedia);
    try {
      const usuario = userEvent.setup();
      renderMarco();
      const lateral = screen.getByRole('complementary', { name: 'Menú del portal' });
      await usuario.click(screen.getByRole('button', { name: 'Menú' }));
      expect(lateral.getAttribute('data-abierto')).toBe('true');
      expect(oyentes.size).toBe(1);

      consulta.matches = true;
      act(() => {
        for (const oyente of oyentes) oyente();
      });
      expect(lateral.getAttribute('data-abierto')).toBe('false');
      expect(screen.getByRole('main').parentElement?.hasAttribute('inert')).toBe(false);
      expect(oyentes.size).toBe(0);
      // Sin atrapado: Tab sale del menú lateral.
      within(lateral).getByRole('link', { name: 'Perfil' }).focus();
      await usuario.tab();
      expect(lateral.contains(document.activeElement)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('elegir una opción cierra el menú del celular', async () => {
    const usuario = userEvent.setup();
    renderMarco();
    await usuario.click(screen.getByRole('button', { name: 'Menú' }));
    const lateral = screen.getByRole('complementary', { name: 'Menú del portal' });
    await usuario.click(within(lateral).getByRole('link', { name: 'Certificados' }));
    expect(lateral.getAttribute('data-abierto')).toBe('false');
  });

  it('el trabajador tiene menú inferior con Inicio, Cursos, Comunidad y Perfil', () => {
    renderMarco('trabajador');
    const inferior = screen.getByRole('navigation', { name: 'Menú inferior' });
    expect(
      within(inferior)
        .getAllByRole('link')
        .map((e) => e.textContent),
    ).toEqual(['Inicio', 'Cursos', 'Comunidad', 'Perfil']);
    expect(
      within(inferior).getByRole('link', { name: 'Inicio' }).getAttribute('aria-current'),
    ).toBe('page');
  });

  it('la consola no tiene menú inferior y muestra solo las opciones permitidas', () => {
    renderMarco('consola');
    expect(screen.queryByRole('navigation', { name: 'Menú inferior' })).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Menú principal' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((e) => e.textContent),
    ).toEqual(['Leads', 'Mi perfil']);
    expect(screen.getByText('NOVIT Learning · Consola')).toBeTruthy();
  });
});
