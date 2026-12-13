/**
 * CP-PRO-12 (cursos-y-progreso.feature): la admin de Empresa Andina matricula a 200 trabajadores en
 * EPP en un solo envío con «Matricular trabajadores» de la pestaña Matriculados (T-26, #233;
 * propuesta de P-82, #160; decisión #104). RN-PRO-01 y RN-RUT-03 omiten a 2 con su motivo.
 */
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { iniciarSesionEnNavegador } from '../datos-acceso.js';
import { bd, crearAndina, dniAleatorio } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula, matriculasDe } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Lote {
  admin: string;
  curso: string;
  ids: string[];
  apellido: string;
  enCurso: { usuario: string; matricula: string };
  aprobado: { usuario: string; matricula: string };
  respuesta?: {
    estado: number;
    cuerpo: {
      creadas: number;
      omitidas: { usuario_id: string; nombre: string; motivo: string }[];
    };
  };
}

const lote = (mundo: Mundo): Lote => {
  const l = mundo.lote as Lote | undefined;
  if (l === undefined) throw new Error('El escenario no preparó el lote.');
  return l;
};

const nombre = (i: number, apellido: string) =>
  `Trabajador ${String(i + 1).padStart(3, '0')} Lote ${apellido}`;

Dado(
  exacto(
    '200 trabajadores, de los que 1 tiene matrícula en curso en EPP y 1 lo tiene aprobado y vigente',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const categoria = await crearCategoria('Seguridad');
    const epp = await crearCurso({
      titulo: 'Uso correcto de EPP',
      categoria: categoria.id,
      empresa: andina.empresa,
      obligatorio: true,
    });
    const apellido = randomUUID().slice(0, 6);
    const dnis = new Set<string>();
    while (dnis.size < 200) dnis.add(dniAleatorio());
    // Soldadores de Planta Lima: el filtro por puesto los separa de María (Jefe de planta).
    const usuarios = await bd().usuario.createManyAndReturn({
      data: [...dnis].map((dni, i) => ({
        empresa_id: andina.empresa,
        sede_id: andina.sedes.lima,
        puesto_id: andina.puestos.soldador,
        tipo_documento: 'dni' as const,
        nro_documento: dni,
        nombres: `Trabajador ${String(i + 1).padStart(3, '0')}`,
        apellido_paterno: 'Lote',
        apellido_materno: apellido,
        estado: 'activo' as const,
        origen: 'importacion' as const,
        debe_cambiar_password: false,
      })),
      select: { id: true },
    });
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd().usuarioRol.createMany({
      data: usuarios.map((u) => ({ usuario_id: u.id, rol_id: rol.id })),
    });
    const ids = usuarios.map((u) => u.id);
    const enCurso = ids[10] as string;
    const aprobado = ids[20] as string;
    mundo.lote = {
      admin: andina.maria,
      curso: epp.id,
      ids,
      apellido,
      enCurso: {
        usuario: enCurso,
        matricula: await crearMatricula({
          empresa: andina.empresa,
          usuario: enCurso,
          curso: epp.id,
          estado: 'en_curso',
          avance: 30,
        }),
      },
      aprobado: {
        usuario: aprobado,
        matricula: await crearMatricula({
          empresa: andina.empresa,
          usuario: aprobado,
          curso: epp.id,
          estado: 'aprobado',
          nota_final: 18,
        }),
      },
    } satisfies Lote;
  },
);

Cuando(exacto('Matricula a los 200 en EPP en un solo envío'), async ({ page, mundo }) => {
  const l = lote(mundo);
  await iniciarSesionEnNavegador(page, l.admin);
  await page.goto(`/admin/cursos/${l.curso}/matriculados`);
  await expect(
    page.getByRole('heading', { name: 'Matriculados: Uso correcto de EPP' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Matricular trabajadores' }).click();
  const ventana = page.getByRole('dialog', { name: 'Matricular trabajadores' });
  await expect(ventana).toBeVisible();
  await ventana.getByLabel('Puesto').selectOption({ label: 'Soldador' });
  await ventana.getByRole('button', { name: 'Elegir a los 200 que coinciden' }).click();
  await expect(ventana.getByText('200 trabajadores elegidos')).toBeVisible();
  const respuesta = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/v1/matriculas'),
  );
  await ventana.getByRole('button', { name: 'Matricular (200)' }).click();
  const r = await respuesta;
  l.respuesta = {
    estado: r.status(),
    cuerpo: (await r.json()) as NonNullable<Lote['respuesta']>['cuerpo'],
  };
  await expect(ventana).toBeHidden();
});

Entonces(exacto('Se crean 198 matrículas'), async ({ mundo }) => {
  const l = lote(mundo);
  expect(l.respuesta?.estado).toBe(201);
  const nuevas = await bd().matricula.count({
    where: { curso_id: l.curso, estado: 'no_iniciado', origen: 'admin' },
  });
  expect(nuevas).toBe(198);
});

Entonces(
  exacto('La respuesta indica 198 creadas y 2 omitidas, con el nombre y el motivo de cada una'),
  async ({ page, mundo }) => {
    const l = lote(mundo);
    expect(l.respuesta?.cuerpo.creadas).toBe(198);
    expect(l.respuesta?.cuerpo.omitidas.map((o) => [o.usuario_id, o.nombre, o.motivo])).toEqual([
      [l.enCurso.usuario, nombre(10, l.apellido), 'Ya está matriculado en este curso.'],
      [l.aprobado.usuario, nombre(20, l.apellido), 'Ya aprobó este curso y sigue vigente.'],
    ]);
    // La pantalla lo dice igual.
    await expect(page.getByText('Se matricularon 198 trabajadores.')).toBeVisible();
    await expect(page.getByText('Se omitió a 2 trabajadores:')).toBeVisible();
    await expect(
      page.getByText(`${nombre(10, l.apellido)}: Ya está matriculado en este curso.`),
    ).toBeVisible();
    await expect(
      page.getByText(`${nombre(20, l.apellido)}: Ya aprobó este curso y sigue vigente.`),
    ).toBeVisible();
  },
);

Entonces(exacto('Los 2 omitidos conservan su matrícula'), async ({ mundo }) => {
  const l = lote(mundo);
  for (const o of [l.enCurso, l.aprobado]) {
    const filas = await matriculasDe(o.usuario, l.curso);
    expect(filas.map((f) => f.id)).toEqual([o.matricula]);
  }
  expect((await matriculasDe(l.enCurso.usuario, l.curso)).map((f) => f.estado)).toEqual([
    'en_curso',
  ]);
  expect((await matriculasDe(l.aprobado.usuario, l.curso)).map((f) => f.estado)).toEqual([
    'aprobado',
  ]);
});
