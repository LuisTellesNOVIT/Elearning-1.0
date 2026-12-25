import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { claseLeccion, ejercicioDe, tituloLimpio } from '../../../../../../lib/clase-leccion';
import { EjercicioLoto } from './ejercicios-loto';

const tocar = (nombre: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: nombre }));
};

// jsdom no lo trae.
Element.prototype.scrollIntoView = vi.fn();

describe('T-152 · ejercicios de LOTO', () => {
  it('la lección se reconoce por su título; con otro título se ve como lectura', () => {
    const l = { tipo: 'texto', titulo: '[MUESTRA] Ejercicio: Encuentra el peligro' };
    expect(ejercicioDe(l)).toBe('peligros');
    expect(claseLeccion(l)).toBe('interactivo');
    expect(tituloLimpio(l.titulo)).toBe('Encuentra el peligro');
    const otra = { tipo: 'texto', titulo: 'Ejercicio: Otro' };
    expect(ejercicioDe(otra)).toBeNull();
    expect(claseLeccion(otra)).toBe('lectura');
  });

  it('RN-PRO-02: encontrar los 4 peligros lo completa; lo que está bien no cuenta', () => {
    const onFinal = vi.fn();
    render(<EjercicioLoto ejercicio="peligros" onFinal={onFinal} />);
    tocar('Extintor');
    expect(screen.getByRole('status').textContent).toContain('Esto no es un peligro.');
    expect(screen.queryByRole('list', { name: 'Peligros encontrados' })).toBeNull();
    tocar('Tablero eléctrico');
    tocar('Válvula de aire');
    tocar('Manómetro');
    expect(screen.getByText('3 de 4 peligros')).toBeTruthy();
    expect(onFinal).not.toHaveBeenCalled();
    tocar('Carga levantada');
    expect(screen.getByText('✓ Encontraste los 4 peligros')).toBeTruthy();
    // Los encontrados van en verde y numerados, con su explicación; lo que está bien, en gris.
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Manómetro' }).textContent).toBe('3');
    expect(screen.getByRole('button', { name: 'Extintor' }).dataset.tono).toBe('neutro');
    expect(onFinal).toHaveBeenCalledTimes(1);
    tocar('Repetir el ejercicio');
    expect(screen.getByText('0 de 4 peligros')).toBeTruthy();
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it('ordenar: un paso fuera de orden explica por qué y no avanza', () => {
    const onFinal = vi.fn();
    render(<EjercicioLoto ejercicio="pasos" onFinal={onFinal} />);
    tocar(/^Verifica/);
    expect(screen.getByRole('status').textContent).toContain('Primero identifica las energías');
    for (const p of [/^Prepárate/, /^Apaga/, /^Aísla/, /^Bloquea/, /^Libera/]) tocar(p);
    expect(onFinal).not.toHaveBeenCalled();
    tocar(/^Verifica/);
    expect(screen.getByText('✓ Lo lograste con 1 error')).toBeTruthy();
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it('decidir: muestra la consecuencia, deja volver a decidir y termina con las 2 correctas', () => {
    const onFinal = vi.fn();
    render(<EjercicioLoto ejercicio="decidir" onFinal={onFinal} />);
    tocar(/Corto el candado/);
    expect(screen.getByRole('status').textContent).toContain('Raúl estaba detrás de la faja.');
    tocar('Volver a decidir');
    tocar(/ubiquen a Raúl/);
    expect(onFinal).not.toHaveBeenCalled();
    tocar(/Siguiente decisión/);
    tocar(/Espero a que ponga el suyo/);
    expect(screen.getByText('✓ Resolviste las 2 decisiones')).toBeTruthy();
    expect(onFinal).toHaveBeenCalledTimes(1);
  });
});
