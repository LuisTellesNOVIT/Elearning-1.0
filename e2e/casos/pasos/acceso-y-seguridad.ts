import { ejecutarConAlcance } from '@novit/db';
import { expect } from '@playwright/test';
import { bd, crearAndina } from '../datos.js';
import { Cuando, Dado, Entonces } from './bdd.js';

// CP-SEG-09 (decisión #9, #52): aislamiento entre empresas en GET /v1/usuarios/{id} (HU-A02, #60).

const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';

interface EstadoSeg {
  admin: string;
  empresa: string;
  ajeno: string;
  estado: number;
  cuerpo: unknown;
  cuerpoInexistente: unknown;
}

Dado('admin de Empresa Andina con token válido', async ({ mundo }) => {
  const andina = await crearAndina();
  const otra = await crearAndina();
  Object.assign(mundo, { admin: andina.maria, empresa: andina.empresa, ajeno: otra.maria });
});

Cuando(
  /^Llama GET \/v1\/usuarios\/\{id\} con el id de un usuario de otra empresa$/,
  async ({ request, mundo }) => {
    const e = mundo as unknown as EstadoSeg;
    const headers = { 'x-sesion-prueba': e.admin };
    const r = await request.get(`${URL_API}/v1/usuarios/${e.ajeno}`, { headers });
    const inexistente = await request.get(
      `${URL_API}/v1/usuarios/00000000-0000-4000-8000-000000000000`,
      { headers },
    );
    Object.assign(mundo, {
      estado: r.status(),
      cuerpo: (await r.json()) as unknown,
      cuerpoInexistente: (await inexistente.json()) as unknown,
    });
  },
);

Entonces(/^Responde 404 \(no revela que existe\)$/, ({ mundo }) => {
  const e = mundo as unknown as EstadoSeg;
  expect(e.estado).toBe(404);
  expect(e.cuerpo).toEqual({
    error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
  });
  expect(e.cuerpo).toEqual(e.cuerpoInexistente);
});

Entonces(
  /^La consulta directa en BD con el rol de la app tampoco lo devuelve \(RLS\)$/,
  async ({ mundo }) => {
    const e = mundo as unknown as EstadoSeg;
    const contexto = { nivel: 'empresa', empresaId: e.empresa, usuarioId: e.admin } as const;
    const ajeno = await ejecutarConAlcance(bd(), contexto, (tx) =>
      tx.usuario.findFirst({ where: { id: e.ajeno } }),
    );
    expect(ajeno).toBeNull();
    const propio = await ejecutarConAlcance(bd(), contexto, (tx) =>
      tx.usuario.findFirst({ where: { id: e.admin } }),
    );
    expect(propio?.id).toBe(e.admin);
  },
);
