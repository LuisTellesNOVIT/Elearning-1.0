import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { menuConsola, menuTrabajador, filtrarMenu } from '../menus.js';
import { violacionesAccesibilidad } from '../pruebas/axe.js';
import { LogoAseguradora, MarcaPortal, PieOperador } from './marca-portal.js';
import {
  CLAVE_MENU_PLEGADO,
  CONSULTA_ESCRITORIO,
  MarcoPortal,
  MenuLateral,
  type PropsEnlace,
} from './marco-portal.js';

const andina = { razon_social: 'Empresa Andina S.A.C.', nombre_portal: null, logo_url: null };

describe('RN-ORG-07 · Marca del portal', () => {
  it('RN-ORG-07, T-100: la ficha muestra las iniciales, el nombre visible en negrita y «Escuela de Prevención»', () => {
    const { container } = render(<MarcaPortal portal="trabajador" empresa={andina} />);
    const logo = screen.getByRole('img', { name: 'FeSeguros' });
    expect(logo.getAttribute('src')).toBe('/marca/feseguros-logo-pantalla.png');
    // Logo de FeSeguros de 30 px de alto, como en la muestra aprobada.
    expect(logo.getAttribute('height')).toBe('30');
    const ficha = container.querySelector('.fs-marca__ficha');
    expect(ficha?.querySelector('.fs-marca__cuadro')?.textContent).toBe('EA');
    expect(ficha?.querySelector('.fs-marca__cuadro [aria-hidden="true"]')).not.toBeNull();
    // Sin nombre visible, la razón social; arriba el nombre y debajo «Escuela de Prevención».
    expect(screen.getByText('Empresa Andina S.A.C.').className).toBe('fs-marca__titulo');
    expect(screen.getByText('Escuela de Prevención').className).toBe('fs-marca__subtitulo');
    const textos = ficha?.querySelector('.fs-marca__textos')?.textContent;
    expect(textos).toBe('Empresa Andina S.A.C.Escuela de Prevención');
    // El logo de FeSeguros va antes que la ficha.
    expect(
      logo.compareDocumentPosition(ficha as Element) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('RN-ORG-07, T-100: con logo, el de la empresa va en el cuadro de la ficha y su nombre visible al lado', () => {
    const { container } = render(
      <MarcaPortal
        portal="admin"
        empresa={{ ...andina, nombre_portal: 'Andina Segura', logo_url: '/archivos/andina.png' }}
      />,
    );
    const logos = screen.getAllByRole('img');
    expect(logos.map((l) => l.getAttribute('alt'))).toEqual(['FeSeguros', 'Logo de Andina Segura']);
    expect(logos[1]?.closest('.fs-marca__cuadro')).not.toBeNull();
    // Con logo no hay iniciales.
    expect(container.querySelector('.fs-marca__cuadro')?.textContent).toBe('');
    expect(screen.getByText('Andina Segura').className).toBe('fs-marca__titulo');
    // El nombre de la aseguradora no cambia con la personalización de la empresa.
    expect(screen.getByText('Escuela de Prevención').className).toBe('fs-marca__subtitulo');
  });

  it('RN-ORG-07, T-100: la consola de NOVIT muestra «NOVIT Learning · Consola» y no usa el logo de una empresa', () => {
    const { container } = render(
      <MarcaPortal portal="consola" empresa={{ ...andina, logo_url: '/archivos/andina.png' }} />,
    );
    expect(screen.getByText('NOVIT Learning · Consola').className).toBe('fs-marca__titulo');
    expect(screen.getByText('Portal FeSeguros').className).toBe('fs-marca__subtitulo');
    expect(container.querySelector('.fs-marca__cuadro')?.textContent).toBe('NL');
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  it('T-100: en la consola del admin de aseguradora, la ficha muestra la aseguradora', () => {
    const { container } = render(<MarcaPortal portal="consola" consola="aseguradora" />);
    expect(screen.getByText('FeSeguros').className).toBe('fs-marca__titulo');
    expect(screen.getByText('Escuela de Prevención').className).toBe('fs-marca__subtitulo');
    expect(container.querySelector('.fs-marca__cuadro')?.textContent).toBe('F');
    expect(screen.queryByText('NOVIT Learning · Consola')).toBeNull();
  });

  it('T-100: la ficha sobre el menú oscuro no tiene problemas de accesibilidad', async () => {
    const { container } = render(<MarcaPortal portal="admin" empresa={andina} tema="oscuro" />);
    expect(container.querySelector('.fs-marca--oscuro .fs-marca__ficha')).not.toBeNull();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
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

function renderMarco(
  portal: 'trabajador' | 'consola' = 'trabajador',
  extra: { foto?: string | null; alCerrarSesion?: () => void } = {},
) {
  const opciones =
    portal === 'trabajador' ? menuTrabajador : filtrarMenu('consola', ['lead.gestionar']);
  return render(
    <MarcoPortal
      portal={portal}
      opciones={opciones}
      rutaActual={portal === 'trabajador' ? '/inicio' : '/consola/leads'}
      titulo="Inicio"
      usuario={{ nombre: 'Carlos Ramos', detalle: 'Operario de planta', foto: extra.foto }}
      empresa={andina}
      Enlace={EnlaceSinNavegar}
      alCerrarSesion={extra.alCerrarSesion}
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
    // T-89 (#465): el nombre va en la cabecera (menú de la cuenta), ya no en el menú lateral.
    const lateral = screen.getByRole('complementary', { name: 'Menú del portal' });
    expect(within(lateral).queryByText('Carlos Ramos')).toBeNull();
    expect(lateral.querySelector('.fs-pie-operador')?.textContent).toBe(
      'Plataforma operada por NOVIT Learning',
    );
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Carlos Ramos' }),
    ).toBeTruthy();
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

  it('T-92 (#470): el trabajador tiene menú inferior con Inicio, Cursos, Catálogo, Certificados y «Más»', () => {
    renderMarco('trabajador');
    const inferior = screen.getByRole('navigation', { name: 'Menú inferior' });
    expect(
      within(inferior)
        .getAllByRole('link')
        .map((e) => e.textContent),
    ).toEqual(['Inicio', 'Cursos', 'Catálogo', 'Certificados']);
    expect(
      within(inferior).getByRole('link', { name: 'Inicio' }).getAttribute('aria-current'),
    ).toBe('page');
    const mas = within(inferior).getByRole('button', { name: 'Más' });
    expect(mas.getAttribute('aria-expanded')).toBe('false');
  });

  it('T-92 (#470): «Más» abre Comunidades, Logros, Rutas, Mi rendimiento y Perfil; Escape lo cierra y devuelve el foco', async () => {
    const usuario = userEvent.setup();
    renderMarco('trabajador');
    const inferior = screen.getByRole('navigation', { name: 'Menú inferior' });
    const mas = within(inferior).getByRole('button', { name: 'Más' });
    await usuario.click(mas);
    expect(mas.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(mas.getAttribute('aria-controls') ?? '');
    expect(panel).not.toBeNull();
    const enlaces = within(panel as HTMLElement).getAllByRole('link');
    expect(enlaces.map((e) => e.textContent)).toEqual([
      'Comunidades',
      'Logros',
      'Rutas',
      'Mi rendimiento',
      'Perfil',
    ]);
    expect(document.activeElement).toBe(enlaces[0]);
    await usuario.keyboard('{Escape}');
    expect(mas.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(mas);
    // Elegir una opción cierra el panel.
    await usuario.click(mas);
    await usuario.click(within(panel as HTMLElement).getByRole('link', { name: 'Logros' }));
    expect(mas.getAttribute('aria-expanded')).toBe('false');
  });

  it('T-92 (#470): «Más» se ve activo cuando la pantalla actual está dentro de él', () => {
    render(
      <MarcoPortal
        portal="trabajador"
        opciones={menuTrabajador}
        rutaActual="/logros"
        titulo="Logros"
        usuario={{ nombre: 'Carlos Ramos', detalle: 'Operario de planta' }}
      >
        <p>Contenido</p>
      </MarcoPortal>,
    );
    const inferior = screen.getByRole('navigation', { name: 'Menú inferior' });
    expect(within(inferior).getByRole('button', { name: 'Más' }).getAttribute('data-actual')).toBe(
      'true',
    );
    expect(within(inferior).queryByRole('link', { current: 'page' })).toBeNull();
  });

  it('T-92 (#470): el menú del admin muestra los grupos con su nombre y las mismas opciones', () => {
    render(
      <MenuLateral
        opciones={filtrarMenu('admin', ['tablero.ver', 'usuario.ver', 'reporte.ver'])}
        rutaActual="/admin/tablero"
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Menú principal' });
    expect(within(nav).getByRole('list', { name: 'Resumen' })).toBeTruthy();
    expect(within(nav).getByRole('list', { name: 'Personas' })).toBeTruthy();
    expect(within(nav).getByRole('list', { name: 'Seguimiento' })).toBeTruthy();
    // Sin opciones permitidas en Formación ni Empresa, esos grupos no aparecen.
    expect(within(nav).queryByText('Formación')).toBeNull();
    expect(within(nav).queryByText('Empresa')).toBeNull();
    expect(
      within(nav)
        .getAllByRole('link')
        .map((e) => e.textContent),
    ).toEqual(['Tablero', 'Usuarios', 'Prácticas', 'Repasos', 'Reportes', 'Mi perfil']);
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

  it('el menú de la cuenta tiene un solo «Cerrar sesión» y ya no hay otro suelto en la cabecera', () => {
    renderMarco('trabajador', { alCerrarSesion: () => undefined });
    expect(screen.queryAllByRole('button', { name: 'Cerrar sesión' })).toHaveLength(0);
    expect(screen.getAllByRole('menuitem', { hidden: true }).map((o) => o.textContent)).toEqual([
      'Mi perfil',
      'Cerrar sesión',
    ]);
  });
});

describe('T-89 · Menú de la cuenta en la cabecera (P-185 #464)', () => {
  it('muestra la foto y el nombre; el menú abre «Mi perfil» del portal y «Cerrar sesión»', async () => {
    const usuario = userEvent.setup();
    const alCerrarSesion = vi.fn();
    const { container } = renderMarco('trabajador', {
      foto: 'https://archivos.test/carlos.jpg',
      alCerrarSesion,
    });
    const cabecera = screen.getByRole('banner');
    const boton = within(cabecera).getByRole('button', { name: 'Carlos Ramos' });
    expect(boton.getAttribute('aria-haspopup')).toBe('menu');
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(boton.querySelector('img')?.getAttribute('src')).toBe(
      'https://archivos.test/carlos.jpg',
    );

    await usuario.click(boton);
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('menu', { name: 'Cuenta de Carlos Ramos' });
    expect(boton.getAttribute('aria-controls')).toBe(menu.id);
    const perfil = within(menu).getByRole('menuitem', { name: 'Mi perfil' });
    expect(perfil.getAttribute('href')).toBe('/perfil');
    expect(document.activeElement).toBe(perfil);
    expect(screen.getByText('Operario de planta')).toBeTruthy();
    expect(await violacionesAccesibilidad(container)).toEqual([]);

    await usuario.click(within(menu).getByRole('menuitem', { name: 'Cerrar sesión' }));
    expect(alCerrarSesion).toHaveBeenCalledTimes(1);
    expect(boton.getAttribute('aria-expanded')).toBe('false');
  });

  it('se recorre con el teclado; Escape cierra y devuelve el foco; Tab y un clic fuera cierran', async () => {
    const usuario = userEvent.setup();
    renderMarco('consola', { alCerrarSesion: () => undefined });
    const boton = screen.getByRole('button', { name: 'Carlos Ramos' });
    boton.focus();
    await usuario.keyboard('{Enter}');
    const menu = screen.getByRole('menu');
    const [perfil, salir] = within(menu).getAllByRole('menuitem');
    expect(perfil?.getAttribute('href')).toBe('/consola/perfil');
    expect(document.activeElement).toBe(perfil);
    await usuario.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(salir);
    await usuario.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(perfil);
    await usuario.keyboard('{End}');
    expect(document.activeElement).toBe(salir);
    await usuario.keyboard('{Home}');
    expect(document.activeElement).toBe(perfil);
    await usuario.keyboard('{Escape}');
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(boton);

    // Flecha arriba en el botón abre en la última opción.
    await usuario.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(salir);
    await usuario.tab();
    expect(boton.getAttribute('aria-expanded')).toBe('false');

    await usuario.click(boton);
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    await usuario.click(screen.getByRole('main'));
    expect(boton.getAttribute('aria-expanded')).toBe('false');
  });

  it('sin foto muestra las iniciales', () => {
    renderMarco('trabajador', { foto: null });
    const boton = screen.getByRole('button', { name: 'Carlos Ramos' });
    expect(boton.querySelector('img')).toBeNull();
    expect(boton.querySelector('.fs-avatar')?.textContent).toBe('CR');
  });
});

describe('T-89 · Menú lateral plegable (#465)', () => {
  it('la hamburguesa pliega el menú a íconos, cambia su nombre y lo recuerda en el navegador', async () => {
    window.localStorage.removeItem(CLAVE_MENU_PLEGADO);
    const usuario = userEvent.setup();
    const { container, unmount } = renderMarco();
    const marco = container.querySelector('.fs-marco');
    const lateral = screen.getByRole('complementary', { name: 'Menú del portal' });
    const ocultar = screen.getByRole('button', { name: 'Ocultar menú' });
    expect(ocultar.getAttribute('aria-expanded')).toBe('true');
    expect(ocultar.getAttribute('aria-controls')).toBe(lateral.id);
    expect(marco?.getAttribute('data-plegado')).toBe('false');

    await usuario.click(ocultar);
    const mostrar = screen.getByRole('button', { name: 'Mostrar menú' });
    expect(mostrar.getAttribute('aria-expanded')).toBe('false');
    expect(marco?.getAttribute('data-plegado')).toBe('true');
    expect(window.localStorage.getItem(CLAVE_MENU_PLEGADO)).toBe('si');
    // Plegado, cada opción conserva su nombre accesible (se muestra en un globo).
    const nav = within(lateral).getByRole('navigation', { name: 'Menú principal' });
    expect(within(nav).getByRole('link', { name: 'Mis cursos' })).toBeTruthy();
    // T-100 (#489): plegada, la ficha sigue con su cuadro de iniciales y el nombre accesible.
    expect(lateral.querySelector('.fs-marca__ficha .fs-marca__cuadro')?.textContent).toBe('EA');
    expect(within(lateral).getByText('Empresa Andina S.A.C.')).toBeTruthy();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
    unmount();

    // Al volver a abrir el portal sigue plegado.
    renderMarco();
    expect(screen.getByRole('button', { name: 'Mostrar menú' })).toBeTruthy();
    await usuario.click(screen.getByRole('button', { name: 'Mostrar menú' }));
    expect(window.localStorage.getItem(CLAVE_MENU_PLEGADO)).toBeNull();
  });
});
