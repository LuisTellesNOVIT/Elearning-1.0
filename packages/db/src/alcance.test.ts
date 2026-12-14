import { describe, expect, it } from 'vitest';
import { CONTEXTO_SISTEMA, ejecutarConAlcance, valoresDelContexto } from './index.js';
import { crearClientePrisma } from './index.js';

const ANDINA = '0f3b1c2a-4d5e-4f60-8a7b-9c0d1e2f3a4b';
const FESEGUROS = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

describe('Contexto de alcance para la RLS (#52, RN-SEG-08)', () => {
  it('RN-SEG-08: el nivel «empresa» exige la empresa y el nivel «aseguradora» la aseguradora', () => {
    expect(() => valoresDelContexto({ nivel: 'empresa' })).toThrow(/exige empresaId/);
    expect(() => valoresDelContexto({ nivel: 'aseguradora', empresaId: ANDINA })).toThrow(
      /exige aseguradoraId/,
    );
  });

  it('RN-SEG-08: rechaza niveles desconocidos e identificadores que no son UUID', () => {
    expect(() => valoresDelContexto({ nivel: 'sede' as never, empresaId: ANDINA })).toThrow(
      /nivel desconocido/,
    );
    expect(() => valoresDelContexto({ nivel: 'empresa', empresaId: "x'; RESET ROLE; --" })).toThrow(
      /empresaId no es un UUID/,
    );
  });

  it('convierte el contexto en los valores de app.* (vacío = sin valor)', () => {
    expect(valoresDelContexto({ nivel: 'empresa', empresaId: ANDINA })).toEqual({
      nivel: 'empresa',
      empresaId: ANDINA,
      aseguradoraId: '',
      usuarioId: '',
      sedes: '',
      propio: '',
      integracionId: '',
      camino: '',
    });
    expect(valoresDelContexto({ nivel: 'aseguradora', aseguradoraId: FESEGUROS })).toMatchObject({
      nivel: 'aseguradora',
      aseguradoraId: FESEGUROS,
    });
    expect(valoresDelContexto(CONTEXTO_SISTEMA).nivel).toBe('todo');
  });

  it('decisión #58 (#223): las sedes del supervisor van en app.sedes, solo en el nivel «empresa»', () => {
    const SEDE_A = '2b3c4d5e-6f70-4a8b-9c0d-1e2f3a4b5c6d';
    const SEDE_B = '3c4d5e6f-7081-4b9c-8d0e-1f2a3b4c5d6e';
    expect(
      valoresDelContexto({ nivel: 'empresa', empresaId: ANDINA, sedes: [SEDE_A, SEDE_B] }).sedes,
    ).toBe(`${SEDE_A},${SEDE_B}`);
    expect(() =>
      valoresDelContexto({ nivel: 'aseguradora', aseguradoraId: FESEGUROS, sedes: [SEDE_A] }),
    ).toThrow(/sedes solo valen/);
    expect(() =>
      valoresDelContexto({ nivel: 'empresa', empresaId: ANDINA, sedes: ["x'; --"] }),
    ).toThrow(/sedes no es un UUID/);
  });

  it('#223: «propio» exige usuario; Emifast, el nivel «aseguradora»; el camino público, «empresa»', () => {
    const USUARIO = '4d5e6f70-8192-4cad-9e0f-2a3b4c5d6e7f';
    expect(() => valoresDelContexto({ nivel: 'empresa', empresaId: ANDINA, propio: true })).toThrow(
      /«propio» exige/,
    );
    expect(
      valoresDelContexto({ nivel: 'empresa', empresaId: ANDINA, usuarioId: USUARIO, propio: true })
        .propio,
    ).toBe('true');
    expect(() =>
      valoresDelContexto({ nivel: 'empresa', empresaId: ANDINA, integracionId: USUARIO }),
    ).toThrow(/integracionId solo vale/);
    expect(
      valoresDelContexto({ nivel: 'aseguradora', aseguradoraId: FESEGUROS, integracionId: USUARIO })
        .integracionId,
    ).toBe(USUARIO);
    expect(() => valoresDelContexto({ ...CONTEXTO_SISTEMA, publico: true })).toThrow(
      /camino público solo vale/,
    );
    expect(valoresDelContexto({ nivel: 'empresa', empresaId: ANDINA, publico: true }).camino).toBe(
      'publico',
    );
  });

  it('no abre la transacción si el contexto es inválido', async () => {
    const cliente = crearClientePrisma('postgresql://prueba:prueba@127.0.0.1:1/prueba');
    await expect(
      ejecutarConAlcance(cliente, { nivel: 'empresa' }, () => Promise.resolve(1)),
    ).rejects.toThrow(/exige empresaId/);
    await cliente.$disconnect();
  });
});
