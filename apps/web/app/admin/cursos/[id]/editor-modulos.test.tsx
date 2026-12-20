import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Curso } from '../api';
import { EditorModulos } from './editor-modulos';

// P-170 (#370, T-67 #387): hasta la migración a AWS (#98) se reproduce el MP4 original, sin HLS.
// El editor recomienda subir el video en 720p como máximo, sin bloquear la subida.

const AYUDA_VIDEO =
  'MP4 de hasta 2048 MB. Recomendamos 720p como máximo para que se vea bien con conexión lenta.';

const CURSO: Curso = {
  id: '00000000-0000-4000-8000-0000000000c1',
  empresa_id: null,
  codigo: 'SST001',
  titulo: 'Trabajo en altura',
  categoria: { id: '00000000-0000-4000-8000-0000000000a1', nombre: 'Seguridad' },
  estado: 'borrador',
  version: 1,
  nivel: 'basico',
  obligatorio: true,
  alto_riesgo: true,
  duracion_min: 30,
  portada: null,
  matriculas_activas: 0,
  editable: true,
  publicado_en: null,
  descripcion: 'Uso del arnés y la línea de vida.',
  portada_url: '',
  instructor_nombre: null,
  instructor_cargo: null,
  aprendizajes: [],
  habilidades: [],
  video_presentacion: null,
  banco_id: null,
  preguntas_en_banco: 0,
  cantidad_sorteo: null,
  modulos: [
    {
      id: '00000000-0000-4000-8000-0000000000d1',
      curso_id: '00000000-0000-4000-8000-0000000000c1',
      titulo: 'Módulo 1 · Equipos de protección',
      orden: 1,
      lecciones: [],
    },
  ],
  faltantes: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function abrirLeccionNueva() {
  const espia = vi.fn(() => Promise.reject(new Error('sin red')));
  vi.stubGlobal('fetch', espia);
  render(<EditorModulos curso={CURSO} editable alCambiar={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar lección' }));
  return espia;
}

describe('Editor de cursos · ayuda de 720p al subir video (P-170, T-67 #387)', () => {
  it('la lección de video recomienda 720p como máximo, ligada al campo del archivo', () => {
    const espia = abrirLeccionNueva();
    const ayuda = screen.getByText(AYUDA_VIDEO);
    const entrada = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(entrada).not.toBeNull();
    expect(entrada?.getAttribute('aria-describedby')).toBe(ayuda.id);
    // Sin bloquear la subida: el campo sigue habilitado y acepta MP4 de cualquier resolución.
    expect(entrada?.disabled).toBe(false);
    expect(entrada?.accept).toContain('mp4');
    expect(espia).not.toHaveBeenCalled();
  });

  it('las lecciones que no son de video no muestran la recomendación de 720p', () => {
    abrirLeccionNueva();
    fireEvent.change(screen.getByLabelText('Tipo de lección'), { target: { value: 'pdf' } });
    expect(screen.queryByText(/720p/)).toBeNull();
    expect(screen.getByText('PDF de hasta 50 MB.')).toBeTruthy();
  });
});
