import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FormularioIngreso } from './formulario-ingreso';

// T-102 (#494): el formulario de Ingresar igual a la muestra aprobada
// (docs/diseno/muestra-renovacion.html, sección 3) sin cambiar sus funciones (HU-T01 #59).

vi.mock('next/navigation', () => ({
  usePathname: () => '/ingresar',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const SIGUE = Node.DOCUMENT_POSITION_FOLLOWING;

describe('HU-T01 · T-102: formulario de Ingresar de la muestra', () => {
  it('T-102: título «Ingresar» y subtítulo de la muestra', () => {
    render(<FormularioIngreso />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ingresar');
    expect(screen.getByText('Escribe tus datos para continuar.')).toBeTruthy();
    expect(screen.queryByText('Bienvenido de nuevo')).toBeNull();
  });

  it('T-102: los campos mantienen sus etiquetas y llevan el ícono de persona y de escudo', () => {
    render(<FormularioIngreso />);
    const usuario = screen.getByLabelText(/^Correo o DNI/);
    const clave = screen.getByLabelText(/^Contraseña o PIN/);
    expect(usuario.closest('.fs-campo')?.classList.contains('acceso__campo--persona')).toBe(true);
    expect(clave.closest('.fs-campo')?.classList.contains('acceso__campo--escudo')).toBe(true);
    expect(clave.getAttribute('type')).toBe('password');
  });

  it('T-102: «Ingresar» lleva una flecha decorativa y su nombre accesible no cambia', () => {
    render(<FormularioIngreso />);
    const boton = screen.getByRole('button', { name: 'Ingresar' });
    const flecha = boton.querySelector('svg');
    expect(flecha?.getAttribute('aria-hidden')).toBe('true');
    expect(boton.textContent).toBe('Ingresar');
  });

  it('T-102: los enlaces de recuperación van debajo del botón, con sus textos actuales', () => {
    render(<FormularioIngreso />);
    const boton = screen.getByRole('button', { name: 'Ingresar' });
    const pin = screen.getByRole('link', { name: 'Olvidé mi PIN' });
    const contrasena = screen.getByRole('link', { name: '¿Olvidaste tu contraseña?' });
    expect(pin.getAttribute('href')).toBe('/olvide-mi-pin');
    expect(contrasena.getAttribute('href')).toBe('/recuperar');
    expect(boton.compareDocumentPosition(pin) & SIGUE).toBe(SIGUE);
    expect(boton.compareDocumentPosition(contrasena) & SIGUE).toBe(SIGUE);
  });
});
