/**
 * Casos de Inicio con comunidades y logros (T-73 #418; DF §4.2, decisión #155; P-175 #425):
 * CP-INI-01 y CP-INI-02 de cursos-y-progreso.feature. «Ingresa a Inicio» (cursos-trabajador.ts) y
 * «La pantalla funciona en 360 px de ancho» (reportes.ts) son pasos compartidos: este archivo deja
 * en el mundo a la persona (`norma`) y su revisión de 360 px (`revisar360`).
 *
 * Los datos se crean en la base con fechas relativas al momento de la prueba; la fecha del evento se
 * compara en hora de Lima (#329, #338), nunca con el día UTC de la máquina.
 */
import { expect, type Page } from '@playwright/test';
import { crearEmpresa } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { darPuntos } from '../datos-logros.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const HORA = 3_600_000;
const DIA = 24 * HORA;

interface EscenarioInicio {
  norma: string;
  evento: { id: string; fecha: Date; texto: string };
  recientes: string[];
  antigua: string;
  minera: string;
}

const escenario = (mundo: Mundo): EscenarioInicio => {
  const e = mundo.inicioComunidades as EscenarioInicio | undefined;
  if (e === undefined) throw new Error('El escenario de Inicio no preparó sus datos.');
  return e;
};

const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

async function comunidadCon(empresa: string, nombre: string, miembros: string[]) {
  const c = await bd().comunidad.create({
    data: { empresa_id: empresa, nombre, tipo: 'tema', abierta: false },
  });
  await bd().miembroComunidad.createMany({
    data: miembros.map((usuario_id) => ({ comunidad_id: c.id, usuario_id })),
  });
  return c.id;
}

const publicacion = async (
  comunidad: string,
  autor: string,
  texto: string,
  creado_en: Date,
  tipo: 'practica' | 'pregunta' | 'anuncio' = 'practica',
) =>
  (
    await bd().publicacion.create({
      data: { comunidad_id: comunidad, autor_id: autor, tipo, texto, creado_en },
    })
  ).id;

const evento = async (
  comunidad: string,
  autor: string,
  texto: string,
  fecha: Date,
  cupos: number | null,
) =>
  (
    await bd().publicacion.create({
      data: {
        comunidad_id: comunidad,
        autor_id: autor,
        tipo: 'evento',
        texto,
        evento_fecha: fecha,
        evento_lugar: 'Planta Lima',
        evento_cupos: cupos,
        creado_en: new Date(Date.now() - 10 * DIA),
      },
    })
  ).id;

async function insignia(usuario: string, clave: string, obtenida_en: Date) {
  const i = await bd().insignia.findUniqueOrThrow({ where: { clave } });
  await bd().insigniaUsuario.create({
    data: { usuario_id: usuario, insignia_id: i.id, obtenida_en },
  });
}

/** «Jueves 24 de diciembre · 10:00» en hora de Lima, como lo muestra Inicio. */
function fechaLima(fecha: Date): string {
  const dia = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    .format(fecha)
    .replace(',', '');
  const hora = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(fecha);
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} · ${hora}`;
}

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const region = (page: Page, nombre: string) => page.getByRole('region', { name: nombre });

// ── CP-INI-01 · Inicio con el próximo evento, las novedades y los logros ──────

Dado(
  exacto(
    'Norma de Empresa Andina, miembro de «Seguridad y Salud» y «Trabajos en altura» con 4 publicaciones, un evento próximo con 20 cupos y 3 inscritos y otro ya pasado, 1,250 puntos y 4 insignias, y una comunidad de Minera del Sur con publicaciones',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const norma = await trabajador(andina.empresa, 'Norma', 'Quispe');
    const rosa = await trabajador(andina.empresa, 'Rosa', 'Delgado');
    const jorge = await trabajador(andina.empresa, 'Jorge', 'Quispe');
    const sst = await comunidadCon(andina.empresa, 'Seguridad y Salud', [norma, rosa, jorge]);
    const altura = await comunidadCon(andina.empresa, 'Trabajos en altura', [norma, jorge]);

    const ahora = Date.now();
    const recientes = [
      await publicacion(
        sst,
        rosa,
        'Recuerden la charla de 5 minutos antes del turno.',
        new Date(ahora - HORA),
        'anuncio',
      ),
      await publicacion(
        altura,
        jorge,
        '¿Cada cuánto se cambia la línea de vida?',
        new Date(ahora - 2 * HORA),
        'pregunta',
      ),
      await publicacion(sst, jorge, 'Así ordenamos la zona de carga.', new Date(ahora - 3 * HORA)),
    ];
    const antigua = await publicacion(
      altura,
      rosa,
      'Revisión de arneses del mes pasado.',
      new Date(ahora - 4 * DIA),
    );

    // El próximo: 10:00 de Lima (15:00 UTC) dentro de 5 días; otro más lejano y uno que ya pasó.
    const base = new Date(ahora + 5 * DIA);
    const fecha = new Date(
      Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 15, 0, 0),
    );
    const texto = 'Taller presencial: Uso de extintores';
    const proximo = await evento(sst, rosa, texto, fecha, 20);
    await evento(altura, rosa, 'Simulacro de rescate en altura', new Date(ahora + 25 * DIA), null);
    await evento(sst, rosa, 'Charla de orden y limpieza', new Date(ahora - 2 * DIA), null);
    const otros = [rosa, jorge, andina.maria];
    await bd().asistenciaEvento.createMany({
      data: otros.map((usuario_id) => ({ publicacion_id: proximo, usuario_id })),
    });

    await darPuntos(norma, 'leccion', 50, 25);
    await insignia(norma, 'maratonista', new Date(ahora - 40 * DIA));
    await insignia(norma, 'primer_certificado', new Date(ahora - 30 * DIA));
    await insignia(norma, 'a_la_primera', new Date(ahora - 10 * DIA));
    await insignia(norma, 'al_dia', new Date(ahora - DIA));

    // Aislamiento por empresa: lo de Minera del Sur no aparece aunque sea lo más reciente.
    const minera = await crearEmpresa('Minera del Sur S.A.');
    const ana = await trabajador(minera, 'Ana', 'Rojas');
    const deMinera = await comunidadCon(minera, 'Seguridad Minera', [ana]);
    await publicacion(
      deMinera,
      ana,
      'Publicación reservada de Minera del Sur.',
      new Date(ahora - 60_000),
    );
    await evento(deMinera, ana, 'Evento reservado de Minera del Sur', new Date(ahora + DIA), null);

    const e: EscenarioInicio = {
      norma,
      evento: { id: proximo, fecha, texto },
      recientes,
      antigua,
      minera,
    };
    Object.assign(mundo, { inicioComunidades: e, norma, revisar360: inicioCompletoEn360 });
  },
);

Cuando(
  exacto('Pulsa «Asistiré» en el próximo evento y luego «Cancelar»'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    const bloque = region(page, 'Próximo evento');
    await bloque.getByRole('button', { name: 'Asistiré' }).click();
    await expect(bloque.getByText('✓ Asistirás')).toBeVisible();
    await expect(bloque.getByText('Seguridad y Salud · 4 de 20 inscritos')).toBeVisible();
    await expect
      .poll(() =>
        bd().asistenciaEvento.count({
          where: { publicacion_id: e.evento.id, usuario_id: e.norma },
        }),
      )
      .toBe(1);
    mundo.vioAsistiras = true;
    await bloque.getByRole('button', { name: 'Cancelar' }).click();
    await expect(bloque.getByRole('button', { name: 'Asistiré' })).toBeVisible();
  },
);

Entonces(
  exacto(
    'Ve «Próximo evento» con el evento más cercano que no pasó, su día y hora de Lima, su lugar y «3 de 20 inscritos»',
  ),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    const bloque = region(page, 'Próximo evento');
    await expect(bloque.getByText(e.evento.texto)).toBeVisible();
    await expect(bloque.getByText(`${fechaLima(e.evento.fecha)} · Planta Lima`)).toBeVisible();
    await expect(bloque.getByText('Seguridad y Salud · 3 de 20 inscritos')).toBeVisible();
    await expect(bloque.getByText(/Simulacro|Charla de orden|Minera/)).toHaveCount(0);
  },
);

Entonces(
  exacto(
    '«Asistiré» la inscribe y muestra «✓ Asistirás» con «4 de 20 inscritos»; «Cancelar» retira su asistencia',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(mundo.vioAsistiras).toBe(true);
    await expect
      .poll(() =>
        bd().asistenciaEvento.count({
          where: { publicacion_id: e.evento.id, usuario_id: e.norma },
        }),
      )
      .toBe(0);
  },
);

Entonces(
  exacto(
    'Ve en «Novedades de tus comunidades» las 3 publicaciones más recientes de sus comunidades, con autor, comunidad y enlace a la publicación, sin las de Minera del Sur',
  ),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    const bloque = region(page, 'Novedades de tus comunidades');
    const items = bloque.getByRole('listitem');
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText(
      'Rosa Delgado publicó en Seguridad y Salud: «Recuerden la charla de 5 minutos antes del turno.»',
    );
    await expect(items.nth(1)).toContainText(
      'Jorge Quispe preguntó en Trabajos en altura: «¿Cada cuánto se cambia la línea de vida?»',
    );
    await expect(items.nth(2)).toContainText('Jorge Quispe publicó en Seguridad y Salud');
    for (const [i, id] of e.recientes.entries()) {
      await expect(items.nth(i).getByRole('link')).toHaveAttribute(
        'href',
        new RegExp(`publicacion=${id}$`),
      );
    }
    await expect(page.getByText(/Minera del Sur|Seguridad Minera/)).toHaveCount(0);
    await expect(bloque.getByText('Revisión de arneses')).toHaveCount(0);
    // El enlace abre la publicación en Comunidades.
    await items.nth(1).getByRole('link').click();
    await expect(page).toHaveURL(
      new RegExp(`/comunidades\\?comunidad=.+&publicacion=${e.recientes[1] ?? ''}$`),
    );
    await expect(page.getByText('¿Cada cuánto se cambia la línea de vida?').first()).toBeVisible();
    await page.goto('/inicio');
    await expect(region(page, 'Novedades de tus comunidades').getByRole('listitem')).toHaveCount(3);
  },
);

Entonces(
  exacto(
    'Ve en «Tus logros» «Nivel 4 · Prevencionista», «1,250 puntos · 350 pts para alcanzar el Nivel 5», sus 3 insignias más recientes y «Ver mis logros»',
  ),
  async ({ page }) => {
    const bloque = region(page, 'Tus logros');
    await expect(bloque.getByText('Nivel 4 · Prevencionista')).toBeVisible();
    await expect(bloque.getByText('1,250 puntos · 350 pts para alcanzar el Nivel 5')).toBeVisible();
    const insignias = bloque
      .getByRole('list', { name: 'Insignias recientes' })
      .getByRole('listitem');
    await expect(insignias).toHaveText([/Al día/, /A la primera/, /Primer certificado/]);
    await expect(bloque.getByText('Maratonista')).toHaveCount(0);
    await expect(bloque.getByRole('link', { name: 'Ver mis logros' })).toHaveAttribute(
      'href',
      '/logros',
    );
  },
);

/** Revisión de 360 px de CP-INI-01: los tres bloques, sin desborde horizontal. */
async function inicioCompletoEn360(page: Page): Promise<void> {
  const antes = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  try {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hola, Norma', level: 2 })).toBeVisible();
    await expect(
      region(page, 'Próximo evento').getByRole('button', { name: 'Asistiré' }),
    ).toBeVisible();
    await expect(region(page, 'Novedades de tus comunidades').getByRole('listitem')).toHaveCount(3);
    await expect(region(page, 'Tus logros').getByText('Nivel 4 · Prevencionista')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  } finally {
    if (antes) await page.setViewportSize(antes);
  }
}

// ── CP-INI-02 · Inicio sin comunidades ni insignias ──────────────────────────

Dado(
  exacto('un trabajador de Empresa Andina sin comunidades, sin puntos ni insignias'),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const carlos = await trabajador(andina.empresa, 'Carlos', 'Huamán');
    Object.assign(mundo, { norma: carlos, revisar360: inicioVacioEn360 });
  },
);

Entonces(exacto('No ve «Próximo evento», porque aparece solo si hay uno'), async ({ page }) => {
  await expect(page.getByText('Aún no hay novedades en tus comunidades.')).toBeVisible();
  await expect(region(page, 'Próximo evento')).toHaveCount(0);
});

Entonces(
  exacto('Ve «Aún no hay novedades en tus comunidades.» con el enlace «Ver comunidades»'),
  async ({ page }) => {
    const bloque = region(page, 'Novedades de tus comunidades');
    await expect(bloque.getByText('Aún no hay novedades en tus comunidades.')).toBeVisible();
    await expect(bloque.getByRole('link', { name: 'Ver comunidades' })).toHaveAttribute(
      'href',
      '/comunidades',
    );
  },
);

Entonces(
  exacto(
    'Ve «Nivel 1 · Aprendiz», «0 puntos · 300 pts para alcanzar el Nivel 2» y «Aún no tienes insignias.»',
  ),
  async ({ page }) => {
    const bloque = region(page, 'Tus logros');
    await expect(bloque.getByText('Nivel 1 · Aprendiz')).toBeVisible();
    await expect(bloque.getByText('0 puntos · 300 pts para alcanzar el Nivel 2')).toBeVisible();
    await expect(bloque.getByText('Aún no tienes insignias.')).toBeVisible();
  },
);

Entonces(exacto('No ve «avance general» ni «Meta semanal»'), async ({ page }) => {
  await expect(region(page, 'Tus logros')).toBeVisible();
  await expect(page.getByText(/avance general|meta semanal|meta del trimestre/i)).toHaveCount(0);
});

/** Revisión de 360 px de CP-INI-02: los vacíos y «Ver comunidades», sin desborde. */
async function inicioVacioEn360(page: Page): Promise<void> {
  const antes = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  try {
    await page.reload();
    await expect(page.getByText('Aún no hay novedades en tus comunidades.')).toBeVisible();
    await expect(page.getByText('Aún no tienes insignias.')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    await region(page, 'Novedades de tus comunidades')
      .getByRole('link', { name: 'Ver comunidades' })
      .click();
    await expect(page).toHaveURL(/\/comunidades$/);
    expect(await sinDesborde(page)).toBe(true);
  } finally {
    if (antes) await page.setViewportSize(antes);
  }
}
