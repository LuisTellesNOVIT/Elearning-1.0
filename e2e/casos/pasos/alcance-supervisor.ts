/**
 * Pasos del alcance por sede y por aseguradora, T-54 (#373):
 * - CP-SEG-10 (RN-SEG-08, acceso-y-seguridad.feature): un supervisor de Planta Lima abre
 *   Calificaciones en la Empresa Andina de la semilla (4 sedes con calificaciones). «Abre
 *   Calificaciones» es el paso de calificaciones.ts, que entra con la cuenta guardada en `admin`.
 * - CP-ORG-12 (RN-SEG-08, RN-ORG-02, organizacion-y-empresas.feature): lectura de sedes, áreas y
 *   puestos según el alcance y 403 al crear, con datos propios del escenario.
 */
import { expect } from '@playwright/test';
import { api, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const RUC_ANDINA_SEMILLA = '20512345671';

/** Lo que guarda cada escenario en el `mundo`. */
interface Estado {
  supervisorSeg10: string;
  empresa: string;
  org12: Org12;
}

function leer<K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] {
  if (!(clave in mundo)) throw new Error(`El escenario no definió «${clave}».`);
  return mundo[clave] as Estado[K];
}

/** Cuenta con correo y clave para el login real (#139). */
const cuenta = (
  empresa: string,
  nombres: string,
  paterno: string,
  roles: { clave: string; sede?: string }[],
  sede: string | null = null,
) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    sede,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles,
  });

// ── CP-SEG-10 · Supervisor solo ve su sede (RN-SEG-08) ───────────────────────────────────────────

Dado(exacto('un supervisor con alcance Planta Lima'), async ({ mundo }) => {
  const empresa = await bd().empresa.findUnique({
    where: { ruc: RUC_ANDINA_SEMILLA },
    select: { id: true },
  });
  if (empresa === null) throw new Error('Falta la semilla de Empresa Andina (pnpm semilla).');
  const lima = await bd().sede.findFirstOrThrow({
    where: { empresa_id: empresa.id, nombre: 'Planta Lima', eliminado_en: null },
    select: { id: true },
  });
  const supervisor = await cuenta(
    empresa.id,
    'Jorge',
    'Salinas',
    [{ clave: 'supervisor', sede: lima.id }],
    lima.id,
  );
  // calificaciones.ts abre la pantalla con la cuenta de `admin` y la empresa de `empresa`.
  Object.assign(mundo, { admin: supervisor, empresa: empresa.id, supervisorSeg10: supervisor });
});

Entonces(exacto('Solo aparecen trabajadores de Planta Lima'), async ({ page, mundo }) => {
  const supervisor = leer(mundo, 'supervisorSeg10');
  const empresa = leer(mundo, 'empresa');
  const token = await tokenDe(supervisor);
  const lista = await api('GET', '/calificaciones?vista=trabajador', { token });
  expect(lista.estado).toBe(200);
  const total = Number(lista.cuerpo.total);
  // La semilla tiene trabajadores con calificaciones en Planta Lima y en otras tres sedes.
  const enOtrasSedes = await bd().matricula.count({
    where: {
      empresa_id: empresa,
      estado: { not: 'cerrado' },
      usuario: { sede: { nombre: { not: 'Planta Lima' } } },
    },
  });
  expect(enOtrasSedes).toBeGreaterThan(0);
  expect(total).toBeGreaterThan(0);
  const filas = lista.cuerpo.datos as { usuario: { sede: string | null } }[];
  expect(filas.map((f) => f.usuario.sede)).toEqual(filas.map(() => 'Planta Lima'));

  const trabajadores = page.getByRole('list', { name: 'Trabajadores' }).getByRole('listitem');
  await expect(
    page.getByText(
      `${String(total)} ${total === 1 ? 'trabajador' : 'trabajadores'} · primero los que requieren acción`,
    ),
  ).toBeVisible();
  await trabajadores.first().waitFor();
  const textos = await trabajadores.allInnerTexts();
  expect(textos.length).toBeGreaterThan(0);
  for (const texto of textos) expect(texto).toContain('· Planta Lima');
  for (const otra of ['Administración', 'Sede Arequipa', 'Unidad Minera Sur']) {
    await expect(page.getByRole('list', { name: 'Trabajadores' })).not.toContainText(otra);
  }
});

Entonces(exacto('El filtro de sede muestra solo su sede'), async ({ page }) => {
  const filtro = page.getByLabel('Sede', { exact: true });
  await expect(filtro.locator('option')).toHaveText(['Todas las sedes', 'Planta Lima']);
});

// ── CP-ORG-12 · Leer sedes, áreas y puestos según el alcance (RN-SEG-08, RN-ORG-02) ─────────────

interface Org12 {
  supervisor: string;
  feseguros: string;
  /** Sedes, áreas y puestos por empresa (nombres). */
  andina: { empresa: string; sedes: string[]; areas: string[]; puestos: string[] };
  hermana: { empresa: string; sedes: string[]; areas: string[]; puestos: string[] };
  otra: { empresa: string };
  lecturas: Record<string, Record<'sedes' | 'areas' | 'puestos', RespuestaApi>>;
  creaciones: Record<string, RespuestaApi>;
}

Dado(
  exacto('un supervisor de Planta Lima y un admin de FeSeguros con sesión iniciada'),
  async ({ mundo }) => {
    // Empresa Andina con Planta Lima, Operaciones, Soldador, Gerente y Jefe de planta, en una
    // aseguradora nueva; se le suma Planta Callao.
    const andina = await crearAndina();
    await bd().sede.create({ data: { empresa_id: andina.empresa, nombre: 'Planta Callao' } });
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: andina.empresa },
    });
    // Otra empresa de la misma aseguradora y una empresa de otra aseguradora.
    const hermana = await bd().empresa.create({
      data: {
        aseguradora_id,
        razon_social: 'Constructora Arequipa S.A.',
        ruc: `20${String(Date.now()).slice(-9)}`,
        rubro: 'construccion',
        origen: 'manual',
        estado: 'activa',
      },
    });
    await bd().sede.create({ data: { empresa_id: hermana.id, nombre: 'Sede Cayma' } });
    await bd().area.create({ data: { empresa_id: hermana.id, nombre: 'Obras' } });
    await bd().puesto.create({
      data: { empresa_id: hermana.id, nombre: 'Albañil', nivel: 'operativo', alto_riesgo: true },
    });
    const otra = await crearAndina();

    const supervisor = await cuenta(
      andina.empresa,
      'Carla',
      'Núñez',
      [{ clave: 'supervisor', sede: andina.sedes.lima }],
      andina.sedes.lima,
    );
    // Admin de la aseguradora: cuenta sin empresa, con su aseguradora (decisión #58).
    const feseguros = await cuenta(andina.empresa, 'Valeria', 'Rojas', [
      { clave: 'admin_aseguradora' },
    ]);
    await bd().usuario.update({
      where: { id: feseguros },
      data: { empresa_id: null, sede_id: null, aseguradora_id },
    });
    // Sesión iniciada con el login real (#139).
    await tokenDe(supervisor);
    await tokenDe(feseguros);

    const org12: Org12 = {
      supervisor,
      feseguros,
      andina: {
        empresa: andina.empresa,
        sedes: ['Planta Callao', 'Planta Lima'],
        areas: ['Operaciones'],
        puestos: ['Gerente', 'Jefe de planta', 'Soldador'],
      },
      hermana: {
        empresa: hermana.id,
        sedes: ['Sede Cayma'],
        areas: ['Obras'],
        puestos: ['Albañil'],
      },
      otra: { empresa: otra.empresa },
      lecturas: {},
      creaciones: {},
    };
    mundo.org12 = org12;
  },
);

Cuando(exacto('Cada uno consulta /v1/sedes, /v1/areas y /v1/puestos'), async ({ mundo }) => {
  const e = leer(mundo, 'org12');
  for (const usuario of [e.supervisor, e.feseguros]) {
    const token = await tokenDe(usuario);
    e.lecturas[usuario] = {
      sedes: await api('GET', '/sedes', { token }),
      areas: await api('GET', '/areas', { token }),
      puestos: await api('GET', '/puestos', { token }),
    };
  }
});

Cuando(exacto('Cada uno intenta crear una sede'), async ({ mundo }) => {
  const e = leer(mundo, 'org12');
  e.creaciones[e.supervisor] = await api('POST', '/sedes', {
    token: await tokenDe(e.supervisor),
    cuerpo: { nombre: 'Planta Nueva' },
  });
  e.creaciones[e.feseguros] = await api('POST', '/sedes', {
    token: await tokenDe(e.feseguros),
    cuerpo: { nombre: 'Planta Nueva', empresa_id: e.andina.empresa },
  });
});

type Fila = { nombre: string; empresa_id: string };

function filasDe(e: Org12, usuario: string, tipo: 'sedes' | 'areas' | 'puestos'): Fila[] {
  const r = e.lecturas[usuario]?.[tipo];
  if (r === undefined) throw new Error(`Falta la lectura de ${tipo}.`);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo as unknown as Fila[];
}

const nombres = (filas: Fila[]) => filas.map((f) => f.nombre).sort();

Entonces(
  exacto('El supervisor ve solo su sede, y todas las áreas y puestos de su empresa'),
  ({ mundo }) => {
    const e = leer(mundo, 'org12');
    expect(nombres(filasDe(e, e.supervisor, 'sedes'))).toEqual(['Planta Lima']);
    expect(nombres(filasDe(e, e.supervisor, 'areas'))).toEqual(e.andina.areas);
    expect(nombres(filasDe(e, e.supervisor, 'puestos'))).toEqual(e.andina.puestos);
    for (const tipo of ['sedes', 'areas', 'puestos'] as const) {
      for (const f of filasDe(e, e.supervisor, tipo)) expect(f.empresa_id).toBe(e.andina.empresa);
    }
  },
);

Entonces(
  exacto('El admin de aseguradora ve las de sus empresas y ninguna de otra aseguradora'),
  ({ mundo }) => {
    const e = leer(mundo, 'org12');
    for (const tipo of ['sedes', 'areas', 'puestos'] as const) {
      const filas = filasDe(e, e.feseguros, tipo);
      expect(nombres(filas)).toEqual([...e.andina[tipo], ...e.hermana[tipo]].sort());
      expect(new Set(filas.map((f) => f.empresa_id))).toEqual(
        new Set([e.andina.empresa, e.hermana.empresa]),
      );
      expect(filas.some((f) => f.empresa_id === e.otra.empresa)).toBe(false);
    }
  },
);

Entonces(exacto('Crear responde 403 a los dos'), async ({ mundo }) => {
  const e = leer(mundo, 'org12');
  for (const usuario of [e.supervisor, e.feseguros]) {
    const r = e.creaciones[usuario];
    expect(r?.estado, JSON.stringify(r?.cuerpo)).toBe(403);
    expect((r?.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
  }
  expect(
    await bd().sede.count({
      where: {
        empresa_id: { in: [e.andina.empresa, e.hermana.empresa] },
        nombre: 'Planta Nueva',
      },
    }),
  ).toBe(0);
});
