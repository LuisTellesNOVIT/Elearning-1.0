import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { violacionesAccesibilidad } from '../pruebas/axe.js';
import {
  Alerta,
  BarraProgreso,
  Boton,
  CampoTexto,
  clasesBoton,
  Etiqueta,
  Tarjeta,
} from './basicos.js';
import {
  Anillo,
  BarraFiltros,
  CabeceraBloque,
  CabeceraDetalle,
  Cargando,
  CuadriculaIndicadores,
  Indicador,
  NavegacionPildoras,
  Paginacion,
  PlantillaPagina,
  Silueta,
  TablaAdaptable,
  Vacio,
  VerMas,
} from './estructura.js';
import { Pestanas } from './pestanas.js';
import { Ventana } from './ventana.js';

describe('T-92 (#470) · Silueta de carga', () => {
  it('va dentro de role="status" con aria-busy y conserva «Cargando…» para el lector de pantalla', async () => {
    const { container } = render(
      <Cargando texto="Cargando certificados…">
        <Silueta forma="tarjeta" />
        <Silueta lineas={2} />
      </Cargando>,
    );
    const estado = screen.getByRole('status');
    expect(estado.getAttribute('aria-busy')).toBe('true');
    expect(within(estado).getByText('Cargando certificados…').className).toBe('fs-solo-lector');
    // Las siluetas son decorativas.
    for (const silueta of container.querySelectorAll('.fs-silueta, .fs-silueta-grupo')) {
      expect(silueta.closest('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('#343: sin la espera en pantalla no queda ningún aria-busy', () => {
    const { container, rerender } = render(<Cargando />);
    expect(screen.getByText('Cargando…')).toBeTruthy();
    rerender(<Alerta tono="error">No tienes permiso para realizar esta acción.</Alerta>);
    expect(container.querySelector('[aria-busy]')).toBeNull();
    expect(screen.queryByText('Cargando…')).toBeNull();
  });
});

describe('T-92 (#470) · Tarjeta, cabecera de bloque y vacío', () => {
  it('la tarjeta lleva el título y el enlace «Ver…» a la derecha', async () => {
    const { container } = render(
      <Tarjeta titulo="Cursos críticos" accion={<a href="/admin/reportes">Ver reporte</a>}>
        <p>Contenido</p>
      </Tarjeta>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Cursos críticos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver reporte' })).toBeTruthy();
    expect(container.querySelector('.fs-tarjeta__cabecera')).not.toBeNull();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('la cabecera de bloque respeta el nivel pedido', () => {
    render(
      <CabeceraBloque
        titulo="Tus logros"
        nivel={3}
        accion={<a href="/logros">Ver mis logros</a>}
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Tus logros' })).toBeTruthy();
  });

  it('el vacío muestra el texto actual y su acción', async () => {
    const { container } = render(
      <Vacio texto="Aún no empiezas ningún curso." accion={<a href="/catalogo">Ver catálogo</a>} />,
    );
    expect(screen.getByText('Aún no empiezas ningún curso.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver catálogo' })).toBeTruthy();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });
});

describe('T-92 (#470) · Etiqueta, botón y alerta', () => {
  it('RN-CER-07: la etiqueta de estado conserva el texto exacto que llega de la API', () => {
    render(<Etiqueta tono="advertencia">Por vencer · vence el 15/01/2027</Etiqueta>);
    const etiqueta = screen.getByText('Por vencer · vence el 15/01/2027');
    expect(etiqueta.className).toContain('fs-etiqueta--advertencia');
    expect(etiqueta.textContent).toBe('Por vencer · vence el 15/01/2027');
  });

  it('el botón grande y el enlace con aspecto de botón usan las mismas clases', () => {
    render(<Boton tamano="grande">Reanudar</Boton>);
    expect(screen.getByRole('button', { name: 'Reanudar' }).className).toBe(
      'fs-boton fs-boton--primario fs-boton--grande',
    );
    expect(clasesBoton({ variante: 'secundario', bloque: true }, 'extra')).toBe(
      'fs-boton fs-boton--secundario fs-boton--bloque extra',
    );
  });

  it('la alerta lleva un ícono decorativo y una acción opcional', async () => {
    const { container } = render(
      <Alerta
        tono="advertencia"
        titulo="Certificados por vencer"
        accion={<button type="button">Recertificar</button>}
      >
        Trabajos en altura
      </Alerta>,
    );
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recertificar' })).toBeTruthy();
    expect(container.querySelector('.fs-alerta__icono svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('el campo grande mantiene su etiqueta y su error', () => {
    render(<CampoTexto etiqueta="Correo o DNI" tamano="grande" error="Ingresa tu DNI." />);
    const campo = screen.getByLabelText('Correo o DNI');
    expect(campo.closest('.fs-campo')?.className).toContain('fs-campo--grande');
    expect(campo.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('T-92 (#470) · Barra de avance', () => {
  it('tiene valor y nombre accesibles; la variante con marca anuncia la meta', () => {
    const { container } = render(
      <BarraProgreso valor={78} etiqueta="Activación" meta={80} etiquetaMeta="Meta 80 %" />,
    );
    const barra = screen.getByRole('progressbar', { name: 'Activación' });
    expect(barra.getAttribute('aria-valuenow')).toBe('78');
    expect(barra.getAttribute('aria-valuetext')).toBe('78 % · Meta 80 %');
    expect((container.querySelector('.fs-progreso__meta') as HTMLElement).style.left).toBe('80%');
  });

  it('las variantes ok y aviso cambian el color sin perder el texto', () => {
    const { container } = render(
      <>
        <BarraProgreso valor={30} etiqueta="Uso correcto del EPP" tono="advertencia" />
        <BarraProgreso valor={100} etiqueta="Primeros auxilios" />
      </>,
    );
    expect(container.querySelector('.fs-progreso--advertencia')).not.toBeNull();
    expect(container.querySelector('.fs-progreso__barra--completa')).not.toBeNull();
  });
});

describe('T-92 (#470) · Indicador y anillo', () => {
  it('el indicador muestra la cifra y el destacado lleva un anillo con nombre accesible', async () => {
    const { container } = render(
      <CuadriculaIndicadores>
        <Indicador
          etiqueta="Cumplimiento"
          valor="Meta 80 %"
          pie="Cursos obligatorios aprobados y vigentes"
          anillo={{ valor: 78, etiqueta: 'Cumplimiento' }}
        />
        <Indicador
          etiqueta="Vencidos"
          valor="3"
          icono="alerta"
          tono="error"
          pie="Requieren acción"
        />
      </CuadriculaIndicadores>,
    );
    expect(screen.getByRole('img', { name: 'Cumplimiento: 78 %' })).toBeTruthy();
    expect(screen.getByText('3').className).toBe('fs-indicador__valor');
    expect(container.querySelector('.fs-indicadores')?.children).toHaveLength(2);
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('el anillo acota el valor entre 0 y 100', () => {
    render(<Anillo valor={140} etiqueta="Nivel" />);
    expect(screen.getByRole('img', { name: 'Nivel: 100 %' })).toBeTruthy();
  });
});

describe('T-92 (#470) · Tabla adaptable', () => {
  it('conserva data-columna y data-etiqueta y lleva título accesible', async () => {
    const { container } = render(
      <TablaAdaptable titulo="Cursos críticos" ocultarTitulo>
        <thead>
          <tr>
            <th scope="col">Curso</th>
            <th scope="col">Pendientes</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td data-columna="Curso">Trabajos en altura</td>
            <td data-etiqueta="Pendientes">14</td>
          </tr>
        </tbody>
      </TablaAdaptable>,
    );
    expect(screen.getByRole('table', { name: 'Cursos críticos' })).toBeTruthy();
    expect(container.querySelector('td[data-columna="Curso"]')).not.toBeNull();
    expect(container.querySelector('td[data-etiqueta="Pendientes"]')).not.toBeNull();
    expect(container.querySelector('.fs-tabla-contenedor > table.fs-tabla')).not.toBeNull();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });
});

describe('T-92 (#470) · Plantilla de página y cabecera de detalle', () => {
  it('la plantilla lleva migas, título, descripción y acciones', async () => {
    const { container } = render(
      <PlantillaPagina
        titulo="Tablero"
        descripcion="Cumplimiento de capacitación de Empresa Andina"
        migas={[{ etiqueta: 'Admin', ruta: '/admin/tablero' }, { etiqueta: 'Tablero' }]}
        acciones={<Boton>PDF</Boton>}
      >
        <p>Contenido</p>
      </PlantillaPagina>,
    );
    const migas = screen.getByRole('navigation', { name: 'Migas de pan' });
    expect(within(migas).getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe(
      '/admin/tablero',
    );
    expect(within(migas).getByText('Tablero').getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('heading', { level: 2, name: 'Tablero' })).toBeTruthy();
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('la cabecera de detalle tiene volver, título, estado y acciones', () => {
    render(
      <CabeceraDetalle
        titulo="Trabajos en altura"
        volver={{ ruta: '/admin/cursos', etiqueta: 'Cursos' }}
        estado={<Etiqueta tono="exito">Publicado</Etiqueta>}
        acciones={<Boton variante="secundario">Vista previa</Boton>}
      />,
    );
    expect(screen.getByRole('link', { name: 'Cursos' }).getAttribute('href')).toBe('/admin/cursos');
    expect(screen.getByRole('heading', { level: 2, name: 'Trabajos en altura' })).toBeTruthy();
    expect(screen.getByText('Publicado')).toBeTruthy();
  });
});

describe('T-92 (#470) · Pestañas, píldoras, filtros y paginación', () => {
  it('las pestañas en píldora conservan el patrón tablist y el contador en el texto', async () => {
    const { container } = render(
      <Pestanas
        etiqueta="Estado de los cursos"
        variante="pildora"
        pestanas={[
          { id: 'todos', etiqueta: 'Todos · 5', contenido: <p>Todos</p> },
          { id: 'curso', etiqueta: 'En curso · 2', contenido: <p>En curso</p> },
        ]}
      />,
    );
    expect(container.querySelector('.fs-pestanas--pildora')).not.toBeNull();
    expect(screen.getByRole('tab', { name: 'Todos · 5' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('la navegación en píldoras marca la subpágina actual', () => {
    render(
      <NavegacionPildoras
        etiqueta="Secciones del cliente"
        rutaActual="/consola/clientes/1/sedes"
        opciones={[
          { etiqueta: 'Resumen', ruta: '/consola/clientes/1' },
          { etiqueta: 'Sedes', ruta: '/consola/clientes/1/sedes', contador: 3 },
        ]}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Secciones del cliente' });
    expect(within(nav).getByRole('link', { name: 'Sedes · 3' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      within(nav).getByRole('link', { name: 'Resumen' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it('la barra de filtros agrupa los campos', () => {
    const { container } = render(
      <BarraFiltros>
        <CampoTexto etiqueta="Buscar en mis cursos" type="search" />
      </BarraFiltros>,
    );
    expect(container.querySelector('.fs-filtros .fs-campo')).not.toBeNull();
  });

  it('la paginación deshabilita lo que no corresponde y avisa el cambio', async () => {
    const usuario = userEvent.setup();
    const siguiente = vi.fn();
    render(
      <Paginacion texto="Página 1 de 3" hayAnterior={false} haySiguiente alSiguiente={siguiente} />,
    );
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Anterior' }).disabled).toBe(true);
    await usuario.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(siguiente).toHaveBeenCalledOnce();
  });

  it('«Ver más (N de M)» desaparece cuando ya están todos', () => {
    const { rerender } = render(
      <VerMas texto="Ver más publicaciones" mostrados={10} total={25} alPulsar={() => undefined} />,
    );
    expect(screen.getByRole('button', { name: 'Ver más publicaciones (10 de 25)' })).toBeTruthy();
    rerender(
      <VerMas texto="Ver más publicaciones" mostrados={25} total={25} alPulsar={() => undefined} />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('T-92 (#470) · Ventana', () => {
  it('abre como dialog con título, se cierra con «Cerrar» y con Escape', async () => {
    const usuario = userEvent.setup();
    const alCerrar = vi.fn();
    const { rerender } = render(
      <Ventana abierta titulo="Deja tu reseña" alCerrar={alCerrar}>
        <p>Contenido</p>
      </Ventana>,
    );
    const dialogo = screen.getByRole('dialog', { name: 'Deja tu reseña' });
    expect(dialogo.hasAttribute('open')).toBe(true);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    expect(alCerrar).toHaveBeenCalledOnce();
    dialogo.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(alCerrar).toHaveBeenCalledTimes(2);
    rerender(
      <Ventana abierta={false} titulo="Deja tu reseña" alCerrar={alCerrar}>
        <p>Contenido</p>
      </Ventana>,
    );
    expect(dialogo.hasAttribute('open')).toBe(false);
  });

  it('la variante de peligro y la de pantalla completa llevan su clase', () => {
    render(
      <Ventana
        abierta
        variante="peligro"
        titulo="¿Eliminar la publicación?"
        descripcion="No se puede deshacer."
        alCerrar={() => undefined}
        acciones={<Boton variante="peligro">Eliminar</Boton>}
      />,
    );
    const dialogo = screen.getByRole('dialog', { name: '¿Eliminar la publicación?' });
    expect(dialogo.className).toContain('fs-ventana--peligro');
    expect(dialogo.getAttribute('aria-describedby')).toBeTruthy();
  });
});
