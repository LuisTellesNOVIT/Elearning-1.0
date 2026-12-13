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
    });
    expect(valoresDelContexto({ nivel: 'aseguradora', aseguradoraId: FESEGUROS })).toMatchObject({
      nivel: 'aseguradora',
      aseguradoraId: FESEGUROS,
    });
    expect(valoresDelContexto(CONTEXTO_SISTEMA).nivel).toBe('todo');
  });

  it('no abre la transacción si el contexto es inválido', async () => {
    const cliente = crearClientePrisma('postgresql://prueba:prueba@127.0.0.1:1/prueba');
    await expect(
      ejecutarConAlcance(cliente, { nivel: 'empresa' }, () => Promise.resolve(1)),
    ).rejects.toThrow(/exige empresaId/);
    await cliente.$disconnect();
  });
});
