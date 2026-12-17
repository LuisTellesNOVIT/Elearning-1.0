import { describe, expect, it } from 'vitest';
import { cumpleDuracion, filtrarYOrdenar } from './filtro-catalogo';

// T-76 (#421): filtro por duración y orden del catálogo, con los rangos del prototipo `is.catalogo`.

const curso = (titulo: string, duracion_min: number, obligatorio = false) => ({
  titulo,
  duracion_min,
  obligatorio,
});

const lista = [
  curso('Trabajos en altura', 240),
  curso('Seguridad y Salud en el Trabajo (SST)', 90, true),
  curso('Ergonomía en oficina', 45),
  curso('Prevención y control de incendios', 120, true),
  curso('Espacios confinados', 300),
  curso('Andamios y escaleras', 241, true),
];
const titulos = (cursos: { titulo: string }[]) => cursos.map((c) => c.titulo);

describe('T-76 · CP-CUR-11 · filtro por duración del catálogo', () => {
  it('«Menos de 2 h» deja solo los de menos de 120 minutos', () => {
    expect(cumpleDuracion(119, 'menos-2h')).toBe(true);
    expect(cumpleDuracion(120, 'menos-2h')).toBe(false);
    expect(titulos(filtrarYOrdenar(lista, 'menos-2h', 'relevancia'))).toEqual([
      'Seguridad y Salud en el Trabajo (SST)',
      'Ergonomía en oficina',
    ]);
  });

  it('«2 a 4 h» incluye los extremos de 120 y 240 minutos', () => {
    expect(cumpleDuracion(119, '2-4h')).toBe(false);
    expect(cumpleDuracion(241, '2-4h')).toBe(false);
    expect(titulos(filtrarYOrdenar(lista, '2-4h', 'relevancia'))).toEqual([
      'Trabajos en altura',
      'Prevención y control de incendios',
    ]);
  });

  it('«Más de 4 h» deja solo los de más de 240 minutos', () => {
    expect(cumpleDuracion(240, 'mas-4h')).toBe(false);
    expect(titulos(filtrarYOrdenar(lista, 'mas-4h', 'relevancia'))).toEqual([
      'Espacios confinados',
      'Andamios y escaleras',
    ]);
  });

  it('«Todas» no filtra y «Relevancia» conserva el orden de la API', () => {
    expect(filtrarYOrdenar(lista, '', 'relevancia')).toEqual(lista);
  });
});

describe('T-76 · CP-CUR-11 · orden del catálogo', () => {
  it('«Nombre A-Z» ordena por título en español, sin importar tildes', () => {
    expect(titulos(filtrarYOrdenar(lista, '', 'nombre'))).toEqual([
      'Andamios y escaleras',
      'Ergonomía en oficina',
      'Espacios confinados',
      'Prevención y control de incendios',
      'Seguridad y Salud en el Trabajo (SST)',
      'Trabajos en altura',
    ]);
  });

  it('«Obligatorios primero» sube los obligatorios y respeta el orden de la API en cada grupo', () => {
    expect(titulos(filtrarYOrdenar(lista, '', 'obligatorios'))).toEqual([
      'Seguridad y Salud en el Trabajo (SST)',
      'Prevención y control de incendios',
      'Andamios y escaleras',
      'Trabajos en altura',
      'Ergonomía en oficina',
      'Espacios confinados',
    ]);
  });

  it('combina el filtro y el orden sin cambiar la lista que llega', () => {
    const copia = [...lista];
    expect(titulos(filtrarYOrdenar(lista, 'mas-4h', 'nombre'))).toEqual([
      'Andamios y escaleras',
      'Espacios confinados',
    ]);
    expect(lista).toEqual(copia);
  });
});
