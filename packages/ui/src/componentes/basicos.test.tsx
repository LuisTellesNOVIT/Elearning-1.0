import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { violacionesAccesibilidad } from '../pruebas/axe.js';
import {
  Alerta,
  Avatar,
  BarraProgreso,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Casilla,
  EnlaceSaltar,
  Etiqueta,
  iniciales,
  Tarjeta,
} from './basicos.js';

describe('Boton', () => {
  it('es un botón accesible que se activa con Enter y con Espacio', async () => {
    const usuario = userEvent.setup();
    const alHacerClic = vi.fn();
    render(<Boton onClick={alHacerClic}>Guardar</Boton>);
    const boton = screen.getByRole('button', { name: 'Guardar' });
    expect(boton).toHaveProperty('type', 'button');

    await usuario.tab();
    expect(document.activeElement).toBe(boton);
    await usuario.keyboard('{Enter}');
    await usuario.keyboard(' ');
    expect(alHacerClic).toHaveBeenCalledTimes(2);
  });

  it('mientras carga queda deshabilitado y lo anuncia con aria-busy', async () => {
    const alHacerClic = vi.fn();
    render(
      <Boton cargando onClick={alHacerClic}>
        Enviando…
      </Boton>,
    );
    const boton = screen.getByRole('button', { name: 'Enviando…' });
    expect(boton).toHaveProperty('disabled', true);
    expect(boton.getAttribute('aria-busy')).toBe('true');
    await userEvent.setup().click(boton);
    expect(alHacerClic).not.toHaveBeenCalled();
  });

  it('aplica la variante de la marca', () => {
    render(<Boton variante="secundario">Cancelar</Boton>);
    expect(screen.getByRole('button').className).toContain('fs-boton--secundario');
  });
});

describe('Campos de formulario', () => {
  it('CampoTexto asocia la etiqueta, la ayuda y el error al control', async () => {
    const { container } = render(
      <CampoTexto
        etiqueta="Correo o DNI"
        ayuda="DNI de 8 dígitos o tu correo."
        error="Ingresa un DNI de 8 dígitos o un correo válido."
        required
      />,
    );
    const campo = screen.getByRole('textbox', { name: /Correo o DNI/ });
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo).toHaveProperty('required', true);
    const descritoPor = (campo.getAttribute('aria-describedby') ?? '').split(' ');
    const textos = descritoPor.map((id) => document.getElementById(id)?.textContent);
    expect(textos).toEqual([
      'DNI de 8 dígitos o tu correo.',
      'Ingresa un DNI de 8 dígitos o un correo válido.',
    ]);
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('CampoTexto sin error no se marca inválido y se puede escribir con el teclado', async () => {
    const usuario = userEvent.setup();
    render(<CampoTexto etiqueta="Nombres" />);
    const campo = screen.getByRole('textbox', { name: 'Nombres' });
    expect(campo.hasAttribute('aria-invalid')).toBe(false);
    expect(campo.hasAttribute('aria-describedby')).toBe(false);
    await usuario.tab();
    await usuario.keyboard('Juana');
    expect(campo).toHaveProperty('value', 'Juana');
  });

  it('CampoSeleccion muestra el marcador y sus opciones', async () => {
    const usuario = userEvent.setup();
    const { container } = render(
      <CampoSeleccion
        etiqueta="Tipo de documento"
        marcador="Seleccionar"
        opciones={[
          { valor: 'dni', etiqueta: 'DNI' },
          { valor: 'ce', etiqueta: 'Carné de extranjería' },
        ]}
      />,
    );
    const selector = screen.getByRole('combobox', { name: 'Tipo de documento' });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Seleccionar',
      'DNI',
      'Carné de extranjería',
    ]);
    await usuario.selectOptions(selector, 'ce');
    expect(selector).toHaveProperty('value', 'ce');
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });

  it('Casilla se marca con Espacio y conserva su etiqueta', async () => {
    const usuario = userEvent.setup();
    const { container } = render(<Casilla etiqueta="Recordar sesión" />);
    const casilla = screen.getByRole('checkbox', { name: 'Recordar sesión' });
    await usuario.tab();
    await usuario.keyboard(' ');
    expect(casilla).toHaveProperty('checked', true);
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });
});

describe('Mensajes y estados', () => {
  it('Alerta de error se anuncia de inmediato y las demás con cortesía', () => {
    render(
      <>
        <Alerta tono="error" titulo="No pudimos ingresar">
          Revisa tus datos.
        </Alerta>
        <Alerta tono="exito">Asistencia guardada.</Alerta>
      </>,
    );
    expect(screen.getByRole('alert').textContent).toContain('No pudimos ingresar');
    expect(screen.getByRole('status').textContent).toBe('Asistencia guardada.');
  });

  it('Etiqueta lleva el significado en el texto', () => {
    render(<Etiqueta tono="advertencia">Por vencer</Etiqueta>);
    expect(screen.getByText('Por vencer').className).toContain('fs-etiqueta--advertencia');
  });

  it('BarraProgreso expone el avance con role progressbar y lo acota de 0 a 100', async () => {
    const { container } = render(
      <>
        <BarraProgreso valor={45.4} etiqueta="Avance de Uso correcto de EPP" />
        <BarraProgreso valor={130} etiqueta="Avance de Inducción SST" />
      </>,
    );
    const [epp, induccion] = screen.getAllByRole('progressbar');
    expect(epp?.getAttribute('aria-valuenow')).toBe('45');
    expect(epp?.getAttribute('aria-valuetext')).toBe('45 %');
    expect(induccion?.getAttribute('aria-valuenow')).toBe('100');
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });
});

describe('Contenedores', () => {
  it('Tarjeta usa el nivel de encabezado indicado', () => {
    render(
      <Tarjeta titulo="Continúa aprendiendo" nivelTitulo={3}>
        Contenido
      </Tarjeta>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Continúa aprendiendo' })).toBeTruthy();
  });

  it('Avatar muestra las iniciales y queda oculto a lectores de pantalla', () => {
    const { container } = render(<Avatar nombre="Carlos Ramos" />);
    expect(container.textContent).toBe('CR');
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });

  it('P-185: Avatar con foto muestra la imagen (decorativa) y sin foto vuelve a las iniciales', () => {
    const { container, rerender } = render(
      <Avatar nombre="Carlos Ramos" foto="https://archivos.test/foto.jpg" tamano={72} />,
    );
    const avatar = container.firstElementChild as HTMLElement;
    const img = avatar.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://archivos.test/foto.jpg');
    expect(img?.getAttribute('alt')).toBe('');
    expect(avatar.className).toContain('fs-avatar--foto');
    expect(avatar.style.width).toBe('72px');
    expect(container.textContent).toBe('');
    rerender(<Avatar nombre="Carlos Ramos" foto={null} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('CR');
  });

  it('iniciales toma el primer y el último nombre', () => {
    expect(iniciales('maría  fuentes  ríos')).toBe('MR');
    expect(iniciales('Soporte')).toBe('S');
    expect(iniciales('')).toBe('');
  });

  it('EnlaceSaltar apunta al contenido principal', () => {
    render(<EnlaceSaltar />);
    expect(screen.getByRole('link', { name: 'Saltar al contenido' }).getAttribute('href')).toBe(
      '#contenido',
    );
  });
});

describe('CampoTexto de contraseña o PIN', () => {
  it('oculta lo escrito y el botón del ojo lo muestra y lo vuelve a ocultar', async () => {
    const usuario = userEvent.setup();
    render(<CampoTexto etiqueta="Contraseña o PIN" type="password" required />);
    const campo = screen.getByLabelText(/Contraseña o PIN/);
    expect(campo).toHaveProperty('type', 'password');

    const mostrar = screen.getByRole('button', { name: 'Mostrar lo escrito' });
    expect(mostrar).toHaveProperty('type', 'button');
    await usuario.click(mostrar);
    expect(campo).toHaveProperty('type', 'text');

    const ocultar = screen.getByRole('button', { name: 'Ocultar lo escrito' });
    await usuario.click(ocultar);
    expect(campo).toHaveProperty('type', 'password');
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(<CampoTexto etiqueta="PIN de 6 dígitos" type="password" />);
    expect(await violacionesAccesibilidad(container)).toEqual([]);
  });
});
