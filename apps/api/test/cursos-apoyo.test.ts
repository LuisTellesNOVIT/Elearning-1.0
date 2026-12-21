import { describe, expect, it } from 'vitest';
import { codigoUnico, conCodigoUnico } from './cursos-apoyo.js';

/** Códigos de curso de las pruebas sin choques por azar (#505, CP-CUR-13, RN-CUR-08). */
describe('Códigos de curso de prueba (#505)', () => {
  it('CP-CUR-13 (#505): 100 000 códigos seguidos no se repiten y cumplen 2 a 6 caracteres A-Z0-9', () => {
    const codigos = Array.from({ length: 100_000 }, codigoUnico);
    expect(new Set(codigos).size).toBe(codigos.length);
    for (const codigo of codigos) expect(codigo).toMatch(/^Q[A-Z0-9]{5}$/);
  });

  it('CP-CUR-13 (#505): si la base rechaza el código por repetido, reintenta con otro', async () => {
    const vistos: string[] = [];
    const repetido = Object.assign(new Error('Unique constraint failed on `curso_codigo_key`'), {
      code: 'P2002',
    });
    const creado = await conCodigoUnico((codigo) => {
      vistos.push(codigo);
      return vistos.length < 3 ? Promise.reject(repetido) : Promise.resolve(codigo);
    });
    expect(vistos).toHaveLength(3);
    expect(new Set(vistos).size).toBe(3);
    expect(creado).toBe(vistos[2]);
  });

  it('CP-CUR-13 (#505): otros errores no se reintentan', async () => {
    let llamadas = 0;
    const otro = Object.assign(new Error('Foreign key constraint failed'), { code: 'P2003' });
    await expect(
      conCodigoUnico(() => {
        llamadas += 1;
        return Promise.reject(otro);
      }),
    ).rejects.toBe(otro);
    expect(llamadas).toBe(1);
  });
});
