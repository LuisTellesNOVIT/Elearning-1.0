/**
 * Pasos de cursos-y-progreso.feature (HU-T03, #63): CP-PRO-07 y CP-PRO-11 contra la API, con
 * cuentas que ingresan con el login real (#139). Cada escenario crea su Empresa Andina y sus cursos.
 * HU-T04 (#64): CP-PRO-05 y CP-PRO-06 en la pantalla del curso, con «Dejar reseña» (RN-PRO-09).
 *
 * CP-PRO-07 (actor: admin de empresa) matricula con POST /v1/matriculas, la matrícula por la empresa
 * (T-26, #233; propuesta de P-82, #160); CP-PRO-12 matricula a 200 trabajadores en un solo envío con
 * «Matricular trabajadores» de la pestaña Matriculados.
 */
import { expect, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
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
  admin: string;
  trabajador: string;
  otro: string;
  cerrada: string;
  general: CursoE2e;
  borrador: CursoE2e;
  otraEmpresa: CursoE2e;
  sst: CursoE2e;
  respuestas: RespuestaApi[];
  ventanaAbierta: boolean;
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

/** Trabajador de la empresa con correo y clave para ingresar con el login real. */
const trabajador = (empresa: string, nombres: string, paterno: string, puesto?: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    puesto: puesto ?? null,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

const inscribir = async (usuario: string, curso: string): Promise<RespuestaApi> =>
  api('POST', '/me/matriculas', { token: await tokenDe(usuario), cuerpo: { curso_id: curso } });

/** La admin de la empresa matricula a una persona (POST /matriculas, T-26 #233). */
const matricularComoAdmin = async (
  admin: string,
  usuario: string,
  curso: string,
): Promise<RespuestaApi> =>
  api('POST', '/matriculas', {
    token: await tokenDe(admin),
    cuerpo: { curso_id: curso, usuario_ids: [usuario] },
  });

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
  mundo.admin = andina.maria;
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
  leer(mundo, 'respuestas').push(
    await matricularComoAdmin(
      leer(mundo, 'admin'),
      leer(mundo, 'trabajador'),
      leer(mundo, 'sst').id,
    ),
  );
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
    leer(mundo, 'respuestas').push(
      await matricularComoAdmin(leer(mundo, 'admin'), leer(mundo, 'otro'), sst),
    );
  },
);

Entonces(
  exacto('La primera responde 409 y sigue habiendo una sola matrícula'),
  async ({ mundo }) => {
    const r = respuesta(mundo, 0);
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Ya está matriculado en este curso.',
    });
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

// ── CP-PRO-05 y CP-PRO-06 · Reseña desde el detalle del curso (RN-PRO-09, HU-T04 #64) ─────────

/** Norma (Soldador) con el curso EPP en avance 40 %, en la pantalla del curso. */
async function cursoConAvance(page: Page, mundo: Mundo): Promise<void> {
  const andina = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  mundo.empresa = andina.empresa;
  mundo.trabajador = await trabajador(andina.empresa, 'Norma', 'Quispe', andina.puestos.soldador);
  mundo.general = await crearCurso({
    titulo: `Uso correcto de EPP ${categoria.nombre}`,
    categoria: categoria.id,
    empresa: andina.empresa,
    lecciones: 5,
  });
  await crearMatricula({
    empresa: andina.empresa,
    usuario: leer(mundo, 'trabajador'),
    curso: leer(mundo, 'general').id,
    estado: 'en_curso',
    avance: 40,
  });
  await iniciarSesionEnNavegador(page, leer(mundo, 'trabajador'));
  await page.goto(`/cursos/${leer(mundo, 'general').id}`);
  await expect(page.getByRole('heading', { name: leer(mundo, 'general').titulo })).toBeVisible();
}

const ventana = (page: Page) => page.getByRole('dialog', { name: 'Deja tu reseña' });

const estrellasDe = (page: Page, n: number) =>
  ventana(page).getByRole('radio', { name: `${n} ${n === 1 ? 'estrella' : 'estrellas'}` });

/** Reseñas del curso guardadas en la base. */
const resenasDe = (curso: string) =>
  bd().resenaCurso.findMany({
    where: { curso_id: curso },
    select: { usuario_id: true, estrellas: true, comentario: true, estado: true },
  });

Dado(exacto('un curso con avance 40 %'), async ({ page, mundo }) => {
  await cursoConAvance(page, mundo);
});

Cuando(exacto('Pulsa «Dejar reseña»'), async ({ page, mundo }) => {
  await page.getByRole('button', { name: 'Dejar reseña' }).click();
  await expect(ventana(page)).toBeVisible();
  mundo.ventanaAbierta = true;
});

Cuando(exacto('Elige 4 estrellas, escribe un comentario y publica'), async ({ page }) => {
  await estrellasDe(page, 4).check();
  await ventana(page)
    .getByLabel('Comentario (opcional)')
    .fill('Muy claro y práctico. Lo aplico en obra.');
  await ventana(page).getByRole('button', { name: 'Publicar reseña' }).click();
  await expect(ventana(page)).toBeHidden();
  await expect(page.getByText('¡Gracias! Tu reseña fue publicada.')).toBeVisible();
});

Entonces(exacto('Se abre la ventana de reseña'), ({ mundo }) => {
  expect(leer(mundo, 'ventanaAbierta')).toBe(true);
});

Entonces(exacto('La reseña aparece en el curso con nombre y cargo'), async ({ page, mundo }) => {
  const seccion = page.getByRole('region', { name: 'Reseñas y valoraciones' });
  const resena = seccion.getByRole('listitem').filter({ hasText: 'Norma Quispe' });
  await expect(resena).toBeVisible();
  await expect(resena.getByText(/^Soldador · /)).toBeVisible();
  await expect(resena.getByRole('img', { name: '4 de 5 estrellas' })).toBeVisible();
  await expect(resena.getByText('Muy claro y práctico. Lo aplico en obra.')).toBeVisible();
  expect(await resenasDe(leer(mundo, 'general').id)).toEqual([
    {
      usuario_id: leer(mundo, 'trabajador'),
      estrellas: 4,
      comentario: 'Muy claro y práctico. Lo aplico en obra.',
      estado: 'publicada',
    },
  ]);
});

Entonces(exacto('Un segundo intento edita la misma reseña'), async ({ page, mundo }) => {
  await page.getByRole('button', { name: 'Editar mi reseña' }).click();
  // La ventana trae la reseña guardada.
  await expect(estrellasDe(page, 4)).toBeChecked();
  await estrellasDe(page, 5).check();
  await ventana(page).getByLabel('Comentario (opcional)').fill('Lo recomiendo a mi cuadrilla.');
  await ventana(page).getByRole('button', { name: 'Publicar reseña' }).click();
  await expect(page.getByText('Tu reseña se actualizó.')).toBeVisible();
  const seccion = page.getByRole('region', { name: 'Reseñas y valoraciones' });
  await expect(seccion.getByRole('listitem').filter({ hasText: 'Norma Quispe' })).toHaveCount(1);
  await expect(seccion.getByText('Lo recomiendo a mi cuadrilla.')).toBeVisible();
  expect(await resenasDe(leer(mundo, 'general').id)).toEqual([
    {
      usuario_id: leer(mundo, 'trabajador'),
      estrellas: 5,
      comentario: 'Lo recomiendo a mi cuadrilla.',
      estado: 'publicada',
    },
  ]);
});

Dado(exacto('la ventana de reseña abierta'), async ({ page, mundo }) => {
  await cursoConAvance(page, mundo);
  await page.getByRole('button', { name: 'Dejar reseña' }).click();
  await expect(ventana(page)).toBeVisible();
});

Cuando(exacto('Pulsa «Publicar reseña» sin elegir estrellas'), async ({ page }) => {
  await ventana(page).getByLabel('Comentario (opcional)').fill('Sin estrellas.');
  await ventana(page).getByRole('button', { name: 'Publicar reseña' }).click();
});

Entonces(exacto('Muestra «Elige de 1 a 5 estrellas.»'), async ({ page, mundo }) => {
  await expect(ventana(page).getByText('Elige de 1 a 5 estrellas.')).toBeVisible();
  await expect(ventana(page).getByRole('group', { name: 'Calificación' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(await resenasDe(leer(mundo, 'general').id)).toEqual([]);
  // La API aplica la misma regla (RN-PRO-09): 422 con el mismo mensaje.
  const r = await api('PUT', `/cursos/${leer(mundo, 'general').id}/resena`, {
    token: await tokenDe(leer(mundo, 'trabajador')),
    cuerpo: { comentario: 'Sin estrellas.' },
  });
  expect(r.estado).toBe(422);
  expect((r.cuerpo.error as { fields?: unknown }).fields).toEqual([
    expect.objectContaining({ campo: 'estrellas', mensaje: 'Elige de 1 a 5 estrellas.' }),
  ]);
});
