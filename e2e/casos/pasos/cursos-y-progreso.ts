/**
 * Pasos de cursos-y-progreso.feature (HU-T03, #63): CP-PRO-07 y CP-PRO-11 contra la API, con
 * cuentas que ingresan con el login real (#139). Cada escenario crea su Empresa Andina y sus cursos.
 *
 * CP-PRO-07 matricula con POST /v1/me/matriculas (autoinscripción): POST /v1/matriculas, la matrícula
 * por la empresa, llega con HU-A03 (#67, propuesta de #160). La regla RN-PRO-01 es la misma.
 */
import { expect } from '@playwright/test';
import { api, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  crearCategoria,
  crearCurso,
  crearMatricula,
  type CursoE2e,
  matriculasDe,
} from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Estado {
  empresa: string;
  trabajador: string;
  otro: string;
  cerrada: string;
  general: CursoE2e;
  borrador: CursoE2e;
  otraEmpresa: CursoE2e;
  sst: CursoE2e;
  respuestas: RespuestaApi[];
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

/** Trabajador de la empresa con correo y clave para ingresar con el login real. */
const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

const inscribir = async (usuario: string, curso: string): Promise<RespuestaApi> =>
  api('POST', '/me/matriculas', { token: await tokenDe(usuario), cuerpo: { curso_id: curso } });

const respuesta = (mundo: Mundo, i: number): RespuestaApi => {
  const r = leer(mundo, 'respuestas')[i];
  if (r === undefined) throw new Error(`Falta la respuesta ${i + 1}.`);
  return r;
};

// ── CP-PRO-11 · Inscribirse solo en un curso (RN-PRO-10) ──────────────────────

Dado(
  exacto(
    'un trabajador, un curso general publicado no obligatorio, un curso en borrador y un curso publicado de otra empresa',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const arequipa = await crearAndina();
    const categoria = await crearCategoria('Seguridad');
    mundo.empresa = andina.empresa;
    mundo.trabajador = await trabajador(andina.empresa, 'Norma', 'Quispe');
    mundo.general = await crearCurso({
      titulo: `Manejo defensivo ${categoria.nombre}`,
      categoria: categoria.id,
      empresa: null,
    });
    mundo.borrador = await crearCurso({
      titulo: `Borrador ${categoria.nombre}`,
      categoria: categoria.id,
      empresa: null,
      estado: 'borrador',
    });
    mundo.otraEmpresa = await crearCurso({
      titulo: `Curso de otra empresa ${categoria.nombre}`,
      categoria: categoria.id,
      empresa: arequipa.empresa,
    });
    mundo.respuestas = [];
  },
);

Cuando(exacto('Se inscribe en el curso general con POST /v1/me/matriculas'), async ({ mundo }) => {
  leer(mundo, 'respuestas').push(
    await inscribir(leer(mundo, 'trabajador'), leer(mundo, 'general').id),
  );
});

Cuando(exacto('Se inscribe otra vez en el mismo curso'), async ({ mundo }) => {
  leer(mundo, 'respuestas').push(
    await inscribir(leer(mundo, 'trabajador'), leer(mundo, 'general').id),
  );
});

Cuando(
  exacto('Intenta inscribirse en el borrador y en el de la otra empresa'),
  async ({ mundo }) => {
    const usuario = leer(mundo, 'trabajador');
    leer(mundo, 'respuestas').push(await inscribir(usuario, leer(mundo, 'borrador').id));
    leer(mundo, 'respuestas').push(await inscribir(usuario, leer(mundo, 'otraEmpresa').id));
  },
);

Entonces(
  exacto('La matrícula se crea en el momento, sin aprobación y con origen autoinscripcion'),
  async ({ mundo }) => {
    const r = respuesta(mundo, 0);
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    expect(r.cuerpo).toMatchObject({ origen: 'autoinscripcion', estado: 'no_iniciado' });
    const filas = await matriculasDe(leer(mundo, 'trabajador'), leer(mundo, 'general').id);
    expect(filas).toEqual([{ id: r.cuerpo.id, estado: 'no_iniciado', origen: 'autoinscripcion' }]);
  },
);

Entonces(exacto('La segunda responde 409'), ({ mundo }) => {
  const r = respuesta(mundo, 1);
  expect(r.estado).toBe(409);
  expect(r.cuerpo.error).toMatchObject({
    codigo: 'CONFLICTO',
    mensaje: 'Ya estás matriculado en este curso.',
  });
});

Entonces(exacto('Las dos últimas se rechazan y no crean matrícula'), async ({ mundo }) => {
  // El borrador y el curso de otra empresa no se ven: 404, sin revelar que existen (RN-SEG-08).
  for (const i of [2, 3]) {
    expect(respuesta(mundo, i).estado).toBe(404);
  }
  const usuario = leer(mundo, 'trabajador');
  expect(await matriculasDe(usuario, leer(mundo, 'borrador').id)).toHaveLength(0);
  expect(await matriculasDe(usuario, leer(mundo, 'otraEmpresa').id)).toHaveLength(0);
});

// ── CP-PRO-07 · Una sola matrícula activa por curso (RN-PRO-01) ──────────────

Dado(exacto('un trabajador con matrícula en curso en SST'), async ({ mundo }) => {
  const andina = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  mundo.empresa = andina.empresa;
  mundo.sst = await crearCurso({
    titulo: 'Seguridad y Salud en el Trabajo (SST)',
    categoria: categoria.id,
    empresa: andina.empresa,
  });
  mundo.trabajador = await trabajador(andina.empresa, 'Juan', 'Pérez');
  await crearMatricula({
    empresa: andina.empresa,
    usuario: leer(mundo, 'trabajador'),
    curso: leer(mundo, 'sst').id,
    estado: 'en_curso',
    avance: 40,
  });
  mundo.respuestas = [];
});

Cuando(exacto('Matricula otra vez al trabajador en SST'), async ({ mundo }) => {
  leer(mundo, 'respuestas').push(await inscribir(leer(mundo, 'trabajador'), leer(mundo, 'sst').id));
});

Cuando(
  exacto(
    'Otro trabajador con su matrícula de SST en estado cerrado es reactivado y se matricula en SST',
  ),
  async ({ mundo }) => {
    const empresa = leer(mundo, 'empresa');
    const sst = leer(mundo, 'sst').id;
    // Ya reactivado: la cuenta está activa y su matrícula de antes de la baja sigue cerrada (#10).
    mundo.otro = await trabajador(empresa, 'Elena', 'Ccori');
    mundo.cerrada = await crearMatricula({
      empresa,
      usuario: leer(mundo, 'otro'),
      curso: sst,
      estado: 'cerrado',
      avance: 35,
    });
    leer(mundo, 'respuestas').push(await inscribir(leer(mundo, 'otro'), sst));
  },
);

Entonces(
  exacto('La primera responde 409 y sigue habiendo una sola matrícula'),
  async ({ mundo }) => {
    const r = respuesta(mundo, 0);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({ mensaje: 'Ya estás matriculado en este curso.' });
    const filas = await matriculasDe(leer(mundo, 'trabajador'), leer(mundo, 'sst').id);
    expect(filas.map((f) => f.estado)).toEqual(['en_curso']);
  },
);

Entonces(exacto('La segunda crea una matrícula nueva y conserva la cerrada'), async ({ mundo }) => {
  const r = respuesta(mundo, 1);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  const filas = await matriculasDe(leer(mundo, 'otro'), leer(mundo, 'sst').id);
  expect(filas.map((f) => [f.id === leer(mundo, 'cerrada'), f.estado])).toEqual([
    [true, 'cerrado'],
    [false, 'no_iniciado'],
  ]);
});
