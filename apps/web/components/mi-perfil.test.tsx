import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiConError } from '../pruebas/api-falsa';
import { MiPerfil, type MisDatos } from './mi-perfil';

afterEach(() => {
  vi.unstubAllGlobals();
});

const ROSA: MisDatos = {
  nombres: 'Rosa',
  apellido_paterno: 'Huamán',
  apellido_materno: 'Quispe',
  email: 'rosa@andina.test',
  tipo_documento: 'dni',
  nro_documento: '45392421',
  roles: ['supervisor'],
  celular: '+51987003003',
  sede: 'Planta Lima',
  area: 'Operaciones',
  puesto: 'Jefa de turno',
  ingreso: 'password',
  correo_pendiente: null,
  empresa: { razon_social: 'Empresa Andina S.A.C.' },
  foto_url: 'https://archivos.test/rosa.jpg',
};

const acciones = {
  actualizarEmpresa: () => undefined,
  cerrarSesion: () => undefined,
  actualizarFoto: vi.fn(),
};

describe('T-89 · Mi perfil renovado (#465)', () => {
  it('cabecera con foto, nombre, puesto, sede y empresa; Mis datos y Contacto separados; el celular una sola vez', async () => {
    apiConError(403, {
      '/me/preferencias': {
        acepta_whatsapp: false,
        fecha_aceptacion_whatsapp: null,
        celular: '+51987003003',
      },
      '/me': ROSA,
    });
    render(<MiPerfil acciones={acciones} />);
    const cabecera = await screen.findByRole('region', { name: 'Resumen del perfil' });
    expect(within(cabecera).getByRole('heading', { name: 'Rosa Huamán Quispe' })).toBeTruthy();
    expect(cabecera.textContent).toContain('Jefa de turno');
    expect(cabecera.textContent).toContain('Planta Lima · Empresa Andina S.A.C.');
    expect(cabecera.querySelector('img')?.getAttribute('src')).toBe(
      'https://archivos.test/rosa.jpg',
    );
    expect(within(cabecera).getByRole('button', { name: 'Cambiar foto' })).toBeTruthy();
    expect(within(cabecera).getByRole('button', { name: 'Quitar foto' })).toBeTruthy();
    // Sin rol trabajador no hay resumen.
    expect(within(cabecera).queryByRole('list', { name: 'Tu resumen' })).toBeNull();

    const datos = screen.getByRole('region', { name: 'Mis datos' });
    expect(within(datos).queryByRole('textbox')).toBeNull();
    expect(within(datos).queryByRole('button')).toBeNull();
    const contacto = screen.getByRole('region', { name: 'Contacto' });
    expect(within(contacto).getByRole('button', { name: 'Cambiar correo' })).toBeTruthy();
    // T-111: el campo se abre con «Cambiar celular».
    expect(within(contacto).queryByLabelText('Celular')).toBeNull();
    fireEvent.click(within(contacto).getByRole('button', { name: 'Cambiar celular' }));
    expect(within(contacto).getByLabelText('Celular')).toBeTruthy();
    expect(within(contacto).getByRole('button', { name: 'Guardar celular' })).toBeTruthy();

    const notificaciones = await screen.findByRole('region', { name: 'Notificaciones' });
    await within(notificaciones).findByRole('switch', {
      name: 'Acepto recibir mensajes por WhatsApp',
    });
    // El celular ya no se repite como campo: solo una línea con el número.
    expect(within(notificaciones).queryByRole('textbox')).toBeNull();
    expect(notificaciones.textContent).toContain('+51987003003');
    expect(screen.getAllByLabelText('Celular')).toHaveLength(1);

    expect(screen.getByRole('region', { name: 'Seguridad' })).toBeTruthy();
  });

  it('sin foto muestra las iniciales y «Subir foto»', async () => {
    apiConError(403, { '/me': { ...ROSA, roles: ['superadmin'], foto_url: null } });
    render(<MiPerfil acciones={acciones} />);
    const cabecera = await screen.findByRole('region', { name: 'Resumen del perfil' });
    expect(cabecera.querySelector('img')).toBeNull();
    expect(cabecera.querySelector('.fs-avatar')?.textContent).toBe('RH');
    expect(within(cabecera).getByRole('button', { name: 'Subir foto' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).toBeNull();
  });

  it('P-173: usa el GET /me que ya pidió el marco y no lo pide otra vez', async () => {
    const llamadas: string[] = [];
    const real = vi.fn((url: string) => {
      llamadas.push(url);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            acepta_whatsapp: false,
            fecha_aceptacion_whatsapp: null,
            celular: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    });
    vi.stubGlobal('fetch', real);
    render(<MiPerfil acciones={acciones} inicial={ROSA} />);
    expect(
      within(screen.getByRole('region', { name: 'Resumen del perfil' })).getByRole('heading', {
        name: 'Rosa Huamán Quispe',
      }),
    ).toBeTruthy();
    await screen.findByRole('region', { name: 'Notificaciones' });
    expect(llamadas.filter((u) => u.endsWith('/v1/me'))).toEqual([]);
  });
});
