/**
 * Casos de comunidades.feature (HU-T09 #87): CP-COM-01 a CP-COM-21 (RN-COM-01 a RN-COM-10,
 * RN-LOG-03, P-132 #253, P-142, P-158 #322, decisiones #112 y #113). Cada escenario arma su propia
 * Empresa Andina; las comunidades se crean con la API del admin, que arma su membresía (RN-COM-09).
 * Las fechas que importan (cierre de la encuesta, fecha del evento, antigüedad de los puntos) se
 * mueven en la base, nunca con el reloj de la máquina: así no dependen del día UTC (#329, #338).
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import {
  api,
  iniciarSesionEnNavegador,
  type RespuestaApi,
  tokenDe,
  URL_API,
} from '../datos-acceso.js';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const DIA = 86_400_000;
const ARCHIVADA = 'Esta comunidad está archivada.';
const IMAGEN = 'La imagen debe ser JPG o PNG de hasta 5 MB.';

interface EscenarioComunidades {
  andina: Andina;
  /** Personas por nombre corto (norma, juan, carla…). */
  p: Record<string, string>;
  /** Comunidades por nombre corto. */
  c: Record<string, string>;
  /** Publicaciones y comentarios por nombre corto. */
  pub: Record<string, string>;
  /** Respuestas que revisan los Entonces. */
  r: Record<string, RespuestaApi>;
  /** Quien abre la lista de contenido reportado (CP-COM-11, 13, 15 y 21). */
  moderador?: string;
  otraEmpresa?: { empresa: string; admin: string; trabajador: string };
  puntosAntes?: number;
}

const escenario = (mundo: Mundo): EscenarioComunidades => {
  const e = mundo.comunidades as EscenarioComunidades | undefined;
  if (e === undefined) throw new Error('El escenario de comunidades no preparó sus datos.');
  return e;
};
const de = <T>(registro: Record<string, T>, clave: string): T => {
  const v = registro[clave];
  if (v === undefined) throw new Error(`Falta «${clave}» en el escenario.`);
  return v;
};

async function nuevoEscenario(mundo: Mundo): Promise<EscenarioComunidades> {
  const e: EscenarioComunidades = { andina: await crearAndina(), p: {}, c: {}, pub: {}, r: {} };
  e.p.admin = e.andina.maria;
  mundo.comunidades = e;
  return e;
}

/** Trabajador (o supervisor) con correo y clave para el login real. */
async function persona(
  e: EscenarioComunidades,
  clave: string,
  nombres: string,
  paterno: string,
  o: { sede?: string; roles?: { clave: string; sede?: string }[]; empresa?: string } = {},
): Promise<string> {
  const id = await crearUsuario(o.empresa ?? e.andina.empresa, {
    nombres,
    paterno,
    sede: o.sede ?? e.andina.sedes.lima,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: o.roles ?? [{ clave: 'trabajador' }],
  });
  e.p[clave] = id;
  return id;
}

async function sede(e: EscenarioComunidades, nombre: string): Promise<string> {
  return (await bd().sede.create({ data: { empresa_id: e.andina.empresa, nombre } })).id;
}

const llamar = async (
  usuario: string,
  metodo: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  ruta: string,
  cuerpo?: unknown,
) => api(metodo, ruta, { token: await tokenDe(usuario), cuerpo });

const esperar = (r: RespuestaApi, estado: number) => {
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(estado);
  return r.cuerpo;
};
const codigoDe = (r: RespuestaApi) => (r.cuerpo.error as { codigo?: string } | undefined)?.codigo;
const mensajeDe = (r: RespuestaApi) =>
  (r.cuerpo.error as { mensaje?: string; fields?: { mensaje: string }[] } | undefined)?.fields?.[0]
    ?.mensaje ?? (r.cuerpo.error as { mensaje?: string } | undefined)?.mensaje;

/** Comunidad creada por el admin de Andina (POST /comunidades). */
async function comunidad(
  e: EscenarioComunidades,
  clave: string,
  cuerpo: Record<string, unknown>,
  admin = e.andina.maria,
): Promise<string> {
  const r = await llamar(admin, 'POST', '/comunidades', { nombre: clave, ...cuerpo });
  const id = String(esperar(r, 201).id);
  e.c[clave] = id;
  return id;
}

/** Comunidad cerrada de tema con estos miembros. */
async function cerrada(e: EscenarioComunidades, clave: string, miembros: string[]) {
  const id = await comunidad(e, clave, { tipo: 'tema', abierta: false });
  for (const m of miembros) {
    esperar(
      await llamar(e.andina.maria, 'POST', `/comunidades/${id}/miembros`, { usuario_id: m }),
      201,
    );
  }
  return id;
}

async function publicar(
  usuario: string,
  comunidadId: string,
  cuerpo: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return esperar(
    await llamar(usuario, 'POST', `/comunidades/${comunidadId}/publicaciones`, cuerpo),
    201,
  );
}

const comentar = (usuario: string, publicacion: string, texto: string, padre?: string) =>
  llamar(usuario, 'POST', `/publicaciones/${publicacion}/comentarios`, {
    texto,
    ...(padre === undefined ? {} : { padre_id: padre }),
  });

const reportar = (usuario: string, objetivo: Record<string, string>, motivo = 'spam') =>
  llamar(usuario, 'POST', '/reportes-contenido', { ...objetivo, motivo });

/** Publicación de `autor` oculta por 3 reportes (RN-COM-07). */
async function ocultaPor3(autor: string, comunidadId: string, reportan: string[]) {
  const p = await publicar(autor, comunidadId, { tipo: 'practica', texto: 'Así ordené mi zona.' });
  for (const u of reportan) esperar(await reportar(u, { publicacion_id: String(p.id) }), 201);
  return String(p.id);
}

const estadoDe = async (publicacion: string) =>
  (await bd().publicacion.findUniqueOrThrow({ where: { id: publicacion } })).estado;
const miembrosDe = async (comunidadId: string) =>
  (await bd().miembroComunidad.findMany({ where: { comunidad_id: comunidadId } })).map(
    (m) => m.usuario_id,
  );
const feed = async (usuario: string, comunidadId: string, consulta = '') =>
  esperar(
    await llamar(usuario, 'GET', `/comunidades/${comunidadId}/publicaciones${consulta}`),
    200,
  ) as {
    datos: {
      id: string;
      estado: string;
      resuelta: boolean;
      comentarios: { id: string; estado: string }[];
    }[];
    total: number;
  };
const idsComunidades = async (usuario: string, consulta = '') =>
  (
    esperar(await llamar(usuario, 'GET', `/comunidades${consulta}`), 200) as {
      datos: { id: string; soy_miembro: boolean; modero: boolean }[];
    }
  ).datos;
/**
 * T-50 (#361): el admin abre «Comunidades» del portal de administración con su sesión real. Sin
 * `comunidad` abre la lista; con ella, el detalle.
 */
async function abrirAdminComunidades(page: Page, e: EscenarioComunidades, comunidadId?: string) {
  await iniciarSesionEnNavegador(page, e.andina.maria);
  await page.goto(
    comunidadId === undefined ? '/admin/comunidades' : `/admin/comunidades/${comunidadId}`,
  );
  await expect(page.getByRole('heading', { name: 'Comunidades', level: 1 })).toBeVisible();
}

const listaReportes = async (usuario: string) => llamar(usuario, 'GET', '/reportes-contenido');
const resolver = (usuario: string, publicacion: string, estado = 'descartado') =>
  llamar(usuario, 'PATCH', '/reportes-contenido', { publicacion_id: publicacion, estado });

const archivo = (contenido: Buffer, nombre: string, tipo: string) =>
  new File([new Uint8Array(contenido)], nombre, { type: tipo });
const jpg = (bytes: number) => {
  const b = Buffer.alloc(bytes);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};
const png = (bytes: number) => {
  const b = Buffer.alloc(bytes);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
};
const gif = () => Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');

/** POST /v1/comunidades/{id}/imagenes con multipart. */
async function subir(usuario: string, comunidadId: string, f: File): Promise<RespuestaApi> {
  const datos = new FormData();
  datos.set('archivo', f);
  const r = await fetch(`${URL_API}/v1/comunidades/${comunidadId}/imagenes`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await tokenDe(usuario)}` },
    body: datos,
  });
  const texto = await r.text();
  return {
    estado: r.status,
    cuerpo: texto === '' ? {} : (JSON.parse(texto) as Record<string, unknown>),
    cookies: {},
  };
}

// ── CP-COM-01 · Trabajador no publica anuncios ────────────────────────────────

Dado(exacto('el compositor de la comunidad SST'), async ({ mundo, page }) => {
  const e = await nuevoEscenario(mundo);
  const norma = await persona(e, 'norma', 'Norma', 'Quispe');
  await cerrada(e, 'SST', [norma]);
  await iniciarSesionEnNavegador(page, norma);
  await page.goto('/comunidades');
  await expect(page.getByRole('heading', { name: 'Publicar en SST como' })).toBeVisible();
});

Cuando(exacto('Busca el tipo «Anuncio»'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  const tipos = page.getByRole('group', { name: 'Tipo de publicación' });
  await expect(tipos.getByRole('button', { name: /Pregunta/ })).toBeVisible();
  await expect(tipos.getByRole('button')).toHaveCount(3);
  e.r.anuncio = await llamar(
    de(e.p, 'norma'),
    'POST',
    `/comunidades/${de(e.c, 'SST')}/publicaciones`,
    {
      tipo: 'anuncio',
      texto: 'Mañana hay simulacro.',
    },
  );
});

Entonces(
  exacto('No aparece la opción; la API responde 403 si se fuerza'),
  async ({ mundo, page }) => {
    const e = escenario(mundo);
    const tipos = page.getByRole('group', { name: 'Tipo de publicación' });
    await expect(tipos.getByRole('button', { name: /Anuncio/ })).toHaveCount(0);
    await expect(tipos.getByRole('button', { name: /Evento/ })).toHaveCount(0);
    // La nota va en el formulario, que se abre al elegir un tipo (T-107 #511).
    await tipos.getByRole('button', { name: /Pregunta/ }).click();
    await expect(
      page.getByText('Los anuncios y eventos los publican los moderadores de la comunidad.'),
    ).toBeVisible();
    const r = de(e.r, 'anuncio');
    expect(r.estado).toBe(403);
    expect(codigoDe(r)).toBe('SIN_PERMISO');
  },
);

// ── CP-COM-02 · Mejor respuesta ───────────────────────────────────────────────

Dado(exacto('una pregunta propia con 2 respuestas'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  const norma = await persona(e, 'norma', 'Norma', 'Quispe');
  const juan = await persona(e, 'juan', 'Juan', 'Pérez');
  const carla = await persona(e, 'carla', 'Carla', 'Huamán');
  const c = await cerrada(e, 'SST', [norma, juan, carla]);
  const p = await publicar(norma, c, { tipo: 'pregunta', texto: '¿Arnés o línea de vida?' });
  e.pub.pregunta = String(p.id);
  esperar(await comentar(juan, e.pub.pregunta, 'Ambos.'), 201);
  const dos = esperar(await comentar(carla, e.pub.pregunta, 'Depende de la altura.'), 201) as {
    comentarios: { id: string }[];
  };
  e.pub.mejor = dos.comentarios[1]?.id ?? '';
  expect((await feed(norma, c, '?sin_responder=true')).total).toBe(1);
});

Cuando(exacto('Marca una como mejor respuesta'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.mejor = await llamar(
    de(e.p, 'norma'),
    'POST',
    `/publicaciones/${de(e.pub, 'pregunta')}/mejor-respuesta`,
    {
      comentario_id: de(e.pub, 'mejor'),
    },
  );
});

Entonces(exacto('La pregunta queda «Resuelta» y sale de «Sin responder»'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(esperar(de(e.r, 'mejor'), 201).resuelta).toBe(true);
  expect((await feed(de(e.p, 'norma'), de(e.c, 'SST'), '?sin_responder=true')).total).toBe(0);
});

// ── CP-COM-03 · Evento sin cupos ──────────────────────────────────────────────

Dado(exacto('evento con 0 cupos libres'), async ({ mundo, page }) => {
  const e = await nuevoEscenario(mundo);
  const norma = await persona(e, 'norma', 'Norma', 'Quispe');
  const juan = await persona(e, 'juan', 'Juan', 'Pérez');
  const c = await comunidad(e, 'Planta Lima', { tipo: 'sede', sede_id: e.andina.sedes.lima });
  const ev = await publicar(e.andina.maria, c, {
    tipo: 'evento',
    texto: 'Taller de rescate en altura',
    evento_fecha: new Date(Date.now() + 2 * DIA).toISOString(),
    evento_cupos: 1,
  });
  e.pub.evento = String(ev.id);
  esperar(await llamar(juan, 'POST', `/publicaciones/${e.pub.evento}/asistencia`), 201);
  await iniciarSesionEnNavegador(page, norma);
  await page.goto('/comunidades');
});

Cuando(exacto('Pulsa «Asistiré»'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  const tarjeta = page.locator(`#publicacion-${de(e.pub, 'evento')}`);
  await expect(tarjeta).toContainText('1 de 1 inscritos');
  await tarjeta.getByRole('button', { name: 'Asistiré' }).click();
});

Entonces(exacto('Muestra «No quedan cupos.»'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  await expect(page.locator(`#publicacion-${de(e.pub, 'evento')}`).getByRole('alert')).toHaveText(
    'No quedan cupos.',
  );
  expect(
    await bd().asistenciaEvento.count({ where: { publicacion_id: de(e.pub, 'evento') } }),
  ).toBe(1);
});

// ── CP-COM-04 · Ocultar por 3 reportes ────────────────────────────────────────

Dado(exacto('una publicación con 2 reportes'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  const norma = await persona(e, 'norma', 'Norma', 'Quispe');
  const juan = await persona(e, 'juan', 'Juan', 'Pérez');
  const carla = await persona(e, 'carla', 'Carla', 'Huamán');
  const luis = await persona(e, 'luis', 'Luis', 'Rojas');
  const c = await cerrada(e, 'SST', [norma, juan, carla, luis]);
  e.pub.foto = String((await publicar(norma, c, { tipo: 'practica', texto: 'Mi zona.' })).id);
  esperar(await reportar(juan, { publicacion_id: e.pub.foto }), 201);
  esperar(await reportar(carla, { publicacion_id: e.pub.foto }, 'ofensivo'), 201);
  expect(await estadoDe(e.pub.foto)).toBe('publicada');
});

Cuando(exacto('Un tercer usuario la reporta'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(await reportar(de(e.p, 'luis'), { publicacion_id: de(e.pub, 'foto') }), 201);
});

Entonces(exacto('La publicación se oculta hasta revisión'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(await estadoDe(de(e.pub, 'foto'))).toBe('oculta');
  expect((await feed(de(e.p, 'juan'), de(e.c, 'SST'))).total).toBe(0);
  const propia = (await feed(de(e.p, 'norma'), de(e.c, 'SST'))).datos[0];
  expect(propia).toMatchObject({ id: de(e.pub, 'foto'), estado: 'oculta' });
});

// ── CP-COM-05 · Límites de una publicación ────────────────────────────────────

Dado(exacto('el compositor de una comunidad de la que es miembro'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  const norma = await persona(e, 'norma', 'Norma', 'Quispe');
  await cerrada(e, 'SST', [norma]);
});

const practica = async (e: EscenarioComunidades, clave: string, texto: string, imagen?: string) => {
  e.r[clave] = await llamar(
    de(e.p, 'norma'),
    'POST',
    `/comunidades/${de(e.c, 'SST')}/publicaciones`,
    {
      tipo: 'practica',
      texto,
      ...(imagen === undefined ? {} : { imagen_key: imagen }),
    },
  );
};

Cuando(exacto('Publica una práctica sin texto y otra con 2,001 caracteres'), async ({ mundo }) => {
  const e = escenario(mundo);
  await practica(e, 'sinTexto', '');
  await practica(e, 'largo', 'a'.repeat(2001));
});

Cuando(exacto('Publica con una imagen GIF y con un JPG de 5.1 MB'), async ({ mundo }) => {
  const e = escenario(mundo);
  const norma = de(e.p, 'norma');
  e.r.gif = await subir(norma, de(e.c, 'SST'), archivo(gif(), 'foto.gif', 'image/gif'));
  e.r.jpgGrande = await subir(
    norma,
    de(e.c, 'SST'),
    archivo(jpg(Math.round(5.1 * 1024 * 1024)), 'grande.jpg', 'image/jpeg'),
  );
});

Cuando(exacto('Publica con 1 carácter, y con 2,000 y un PNG de 5 MB'), async ({ mundo }) => {
  const e = escenario(mundo);
  await practica(e, 'uno', 'a');
  const foto = esperar(
    await subir(
      de(e.p, 'norma'),
      de(e.c, 'SST'),
      archivo(png(5 * 1024 * 1024), 'epp.png', 'image/png'),
    ),
    201,
  );
  await practica(e, 'dosMil', 'ñ'.repeat(2000), String(foto.imagen_key));
});

Entonces(exacto('Las cuatro primeras responden 422 y no se publican'), ({ mundo }) => {
  const e = escenario(mundo);
  for (const clave of ['sinTexto', 'largo', 'gif', 'jpgGrande']) {
    expect(de(e.r, clave).estado, clave).toBe(422);
  }
  expect(mensajeDe(de(e.r, 'gif'))).toBe(IMAGEN);
  expect(mensajeDe(de(e.r, 'jpgGrande'))).toBe(IMAGEN);
});

Entonces(exacto('Las dos últimas se publican'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(de(e.r, 'uno'), 201);
  expect(esperar(de(e.r, 'dosMil'), 201).imagen_url).toEqual(expect.any(String));
  expect((await feed(de(e.p, 'norma'), de(e.c, 'SST'))).total).toBe(2);
});

// ── CP-COM-06 · Encuesta rápida ───────────────────────────────────────────────

Dado(exacto('el compositor con el tipo «Encuesta»'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  const norma = await persona(e, 'norma', 'Norma', 'Quispe');
  const juan = await persona(e, 'juan', 'Juan', 'Pérez');
  await cerrada(e, 'SST', [norma, juan]);
});

const encuesta = (e: EscenarioComunidades, cuerpo: Record<string, unknown>) =>
  llamar(de(e.p, 'norma'), 'POST', `/comunidades/${de(e.c, 'SST')}/publicaciones`, {
    tipo: 'encuesta',
    texto: '¿Qué EPP te incomoda más?',
    ...cuerpo,
  });

Cuando(
  exacto('Publica con 1 opción, con 5 opciones y con una opción de 61 caracteres'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.r.una = await encuesta(e, { opciones: ['Casco'] });
    e.r.cinco = await encuesta(e, { opciones: ['A', 'B', 'C', 'D', 'E'] });
    e.r.larga = await encuesta(e, { opciones: ['Casco', 'x'.repeat(61)] });
  },
);

Cuando(
  exacto('Publica con 4 opciones de hasta 60 caracteres, sin cambiar el plazo'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.r.cuatro = await encuesta(e, { opciones: ['Casco', 'Lentes', 'Guantes', 'x'.repeat(60)] });
    e.pub.encuesta = String(esperar(e.r.cuatro, 201).id);
  },
);

const votar = (e: EscenarioComunidades, opcion: number) =>
  llamar(de(e.p, 'juan'), 'POST', `/publicaciones/${de(e.pub, 'encuesta')}/voto`, { opcion });

Cuando(exacto('Otro miembro vota la opción 1 y luego cambia a la 3'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(await votar(e, 0), 201);
  esperar(await votar(e, 2), 201);
});

Cuando(exacto('Pasan 7 días y el miembro intenta cambiar a la opción 2'), async ({ mundo }) => {
  const e = escenario(mundo);
  // El cierre se adelanta en la base: «pasan 7 días» sin tocar el reloj.
  await bd().publicacion.update({
    where: { id: de(e.pub, 'encuesta') },
    data: { cierra_en: new Date(Date.now() - 60_000) },
  });
  e.r.tarde = await votar(e, 1);
});

Cuando(exacto('Intenta publicar encuestas con plazo de 0 y de 31 días'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.cero = await encuesta(e, { opciones: ['A', 'B'], cierre_dias: 0 });
  e.r.treintaYUno = await encuesta(e, { opciones: ['A', 'B'], cierre_dias: 31 });
});

Entonces(exacto('Las tres primeras responden 422'), ({ mundo }) => {
  const e = escenario(mundo);
  for (const clave of ['una', 'cinco', 'larga']) expect(de(e.r, clave).estado, clave).toBe(422);
});

Entonces(exacto('La de 4 opciones se publica y cierra a los 7 días'), ({ mundo }) => {
  const e = escenario(mundo);
  const creada = esperar(de(e.r, 'cuatro'), 201) as {
    creado_en: string;
    encuesta: { cierra_en: string };
  };
  const plazo =
    new Date(creada.encuesta.cierra_en).getTime() - new Date(creada.creado_en).getTime();
  expect(Math.abs(plazo - 7 * DIA)).toBeLessThan(5_000);
});

Entonces(exacto('El miembro tiene un solo voto, en la opción 3'), async ({ mundo }) => {
  const e = escenario(mundo);
  const votos = await bd().votoEncuesta.findMany({
    where: { publicacion_id: de(e.pub, 'encuesta') },
  });
  expect(votos.map((v) => v.opcion)).toEqual([2]);
});

Entonces(
  exacto('Después del cierre responde 409 CONFLICTO y su voto sigue en la 3'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(de(e.r, 'tarde').estado).toBe(409);
    expect(codigoDe(de(e.r, 'tarde'))).toBe('CONFLICTO');
    const voto = await bd().votoEncuesta.findFirstOrThrow({
      where: { publicacion_id: de(e.pub, 'encuesta') },
    });
    expect(voto.opcion).toBe(2);
  },
);

Entonces(exacto('Los plazos de 0 y 31 días responden 422'), ({ mundo }) => {
  const e = escenario(mundo);
  expect(de(e.r, 'cero').estado).toBe(422);
  expect(de(e.r, 'treintaYUno').estado).toBe(422);
});

// ── CP-COM-07 · Porcentaje de lectura de un anuncio ───────────────────────────

Dado(exacto('un anuncio con confirmación en una comunidad de 10 miembros'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  const miembros: string[] = [];
  for (let i = 0; i < 10; i++)
    miembros.push(await persona(e, `m${String(i)}`, `Miembro${String(i)}`, 'Prueba'));
  const c = await cerrada(e, 'SST', miembros);
  expect(await miembrosDe(c)).toHaveLength(10);
  const a = await publicar(e.andina.maria, c, {
    tipo: 'anuncio',
    texto: 'Nuevo procedimiento de bloqueo y etiquetado.',
    requiere_confirmacion: true,
  });
  e.pub.anuncio = String(a.id);
});

const leer = async (e: EscenarioComunidades, i: number) =>
  esperar(
    await llamar(
      de(e.p, `m${String(i)}`),
      'POST',
      `/publicaciones/${de(e.pub, 'anuncio')}/lectura`,
    ),
    201,
  );

Cuando(exacto('4 miembros pulsan «Leído»'), async ({ mundo }) => {
  const e = escenario(mundo);
  for (const i of [0, 1, 2, 3]) await leer(e, i);
});

Cuando(exacto('Uno de ellos lo pulsa otra vez'), async ({ mundo }) => {
  await leer(escenario(mundo), 0);
});

Cuando(exacto('El admin abre el anuncio'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  e.r.admin = await llamar(
    e.andina.maria,
    'GET',
    `/comunidades/${de(e.c, 'SST')}/publicaciones?tipo=anuncio`,
  );
  // T-50 (#361): y en su pantalla de Comunidades › SST.
  await abrirAdminComunidades(page, e, de(e.c, 'SST'));
});

Entonces(exacto('Se guardan 4 lecturas, con su fecha'), async ({ mundo }) => {
  const e = escenario(mundo);
  const lecturas = await bd().lecturaAnuncio.findMany({
    where: { publicacion_id: de(e.pub, 'anuncio') },
  });
  expect(lecturas).toHaveLength(4);
  expect(lecturas.every((l) => l.leido_en instanceof Date)).toBe(true);
});

Entonces(exacto('El admin ve 40 % de lectura'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  const datos = (esperar(de(e.r, 'admin'), 200) as { datos: { anuncio: unknown }[] }).datos;
  expect(datos[0]?.anuncio).toMatchObject({ lecturas: 4, miembros: 10, porcentaje_lectura: 40 });
  const anuncios = page.getByRole('list', { name: 'Anuncios de la comunidad' });
  await expect(anuncios).toContainText('40 % de lectura · 4 de 10 miembros confirmaron «Leído»');
  await expect(anuncios.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  // En la lista, el % del último anuncio con confirmación.
  await page.getByRole('link', { name: '← Comunidades' }).click();
  const fila = page.getByRole('row', { name: /SST/ });
  await expect(fila).toContainText('40 %');
  await expect(fila).toContainText('4 de 10 miembros');
});

// ── CP-COM-08 · Comentarios ───────────────────────────────────────────────────

Dado(
  exacto('una publicación con un comentario y una respuesta a ese comentario'),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const norma = await persona(e, 'norma', 'Norma', 'Quispe');
    const juan = await persona(e, 'juan', 'Juan', 'Pérez');
    const c = await cerrada(e, 'SST', [norma, juan]);
    e.pub.pregunta = String(
      (await publicar(norma, c, { tipo: 'pregunta', texto: '¿Cada cuánto cambio el filtro?' })).id,
    );
    const primero = esperar(await comentar(juan, e.pub.pregunta, 'Cada mes.'), 201) as {
      comentarios: { id: string; respuestas: { id: string }[] }[];
    };
    e.pub.comentario = primero.comentarios[0]?.id ?? '';
    const conRespuesta = esperar(
      await comentar(norma, e.pub.pregunta, 'Gracias', e.pub.comentario),
      201,
    ) as {
      comentarios: { id: string; respuestas: { id: string }[] }[];
    };
    e.pub.respuesta = conRespuesta.comentarios[0]?.respuestas[0]?.id ?? '';
  },
);

Cuando(exacto('Comenta sin texto y con 1,001 caracteres'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.vacio = await comentar(de(e.p, 'juan'), de(e.pub, 'pregunta'), '');
  e.r.milUno = await comentar(de(e.p, 'juan'), de(e.pub, 'pregunta'), 'x'.repeat(1001));
});

Cuando(exacto('Comenta con 1 y con 1,000 caracteres'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.uno = await comentar(de(e.p, 'juan'), de(e.pub, 'pregunta'), 'x');
  e.r.mil = await comentar(de(e.p, 'juan'), de(e.pub, 'pregunta'), 'y'.repeat(1000));
});

Cuando(exacto('Responde al comentario'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.responde = await comentar(
    de(e.p, 'juan'),
    de(e.pub, 'pregunta'),
    'De nada',
    de(e.pub, 'comentario'),
  );
});

Cuando(exacto('Intenta responder a la respuesta'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.segundo = await comentar(
    de(e.p, 'juan'),
    de(e.pub, 'pregunta'),
    'Ok',
    de(e.pub, 'respuesta'),
  );
});

Entonces(exacto('Sin texto y con 1,001 responde 422'), ({ mundo }) => {
  const e = escenario(mundo);
  expect(de(e.r, 'vacio').estado).toBe(422);
  expect(de(e.r, 'milUno').estado).toBe(422);
});

Entonces(exacto('Con 1 y 1,000 se publica'), ({ mundo }) => {
  const e = escenario(mundo);
  esperar(de(e.r, 'uno'), 201);
  esperar(de(e.r, 'mil'), 201);
});

Entonces(exacto('La respuesta al comentario se publica'), ({ mundo }) => {
  esperar(de(escenario(mundo).r, 'responde'), 201);
});

Entonces(exacto('La respuesta de segundo nivel responde 422'), ({ mundo }) => {
  const r = de(escenario(mundo).r, 'segundo');
  expect(r.estado).toBe(422);
  expect(codigoDe(r)).toBe('VALIDACION');
});

// ── CP-COM-09 · Crear comunidades y nombrar moderadores ───────────────────────

Dado(exacto('Empresa Andina sin comunidades'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  await persona(e, 'norma', 'Norma', 'Quispe');
  await persona(e, 'juan', 'Juan', 'Pérez');
  expect(await bd().comunidad.count({ where: { empresa_id: e.andina.empresa } })).toBe(0);
});

Cuando(exacto('Crea una comunidad de tema'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  // T-50 (#361): desde la pantalla del admin, con «+ Nueva comunidad».
  await abrirAdminComunidades(page, e);
  await page.getByRole('button', { name: '+ Nueva comunidad' }).click();
  await page.getByLabel('Nombre').fill('Brigada de emergencias');
  await expect(page.getByLabel('Tipo')).toHaveValue('tema');
  await expect(page.getByLabel(/Abierta/)).toBeChecked();
  await page.getByRole('button', { name: 'Crear comunidad' }).click();
  await page.waitForURL(/\/admin\/comunidades\/[0-9a-f-]{36}$/);
  e.c['Brigada de emergencias'] = page.url().split('/').pop() ?? '';
  await expect(
    page.getByRole('heading', { name: 'Brigada de emergencias', level: 2 }),
  ).toBeVisible();
});

Cuando(exacto('Nombra moderador a un miembro'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  await page.getByRole('button', { name: 'Nombrar moderador: Norma Quispe' }).click();
  await expect(page.getByText('Norma Quispe ahora es moderador de la comunidad.')).toBeVisible();
  await expect(page.getByRole('row', { name: /Norma Quispe/ })).toContainText('Moderador');
  const norma = await bd().miembroComunidad.findUniqueOrThrow({
    where: {
      comunidad_id_usuario_id: {
        comunidad_id: de(e.c, 'Brigada de emergencias'),
        usuario_id: de(e.p, 'norma'),
      },
    },
  });
  expect(norma.rol).toBe('moderador');
});

Cuando(exacto('El moderador publica un anuncio'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.anuncio = await llamar(
    de(e.p, 'norma'),
    'POST',
    `/comunidades/${de(e.c, 'Brigada de emergencias')}/publicaciones`,
    { tipo: 'anuncio', texto: 'Simulacro el viernes a las 10:00.' },
  );
});

Cuando(exacto('Un trabajador intenta crear una comunidad'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.crear = await llamar(de(e.p, 'juan'), 'POST', '/comunidades', {
    nombre: 'Mía',
    tipo: 'tema',
  });
});

Cuando(exacto('El admin la archiva'), { tags: '@CP-COM-09' }, async ({ mundo, page }) => {
  const e = escenario(mundo);
  // T-50 (#361): «Archivar» en el detalle pide confirmación (decisión #112).
  await abrirAdminComunidades(page, e, de(e.c, 'Brigada de emergencias'));
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Archivar' }).click();
  await expect(
    page.getByText('Comunidad archivada: ya no la ven los trabajadores ni los supervisores.'),
  ).toBeVisible();
});

Entonces(exacto('La comunidad se crea'), async ({ mundo }) => {
  const e = escenario(mundo);
  const c = await bd().comunidad.findUniqueOrThrow({
    where: { id: de(e.c, 'Brigada de emergencias') },
  });
  expect(c).toMatchObject({ empresa_id: e.andina.empresa, tipo: 'tema' });
});

Entonces(exacto('El moderador puede publicar el anuncio'), ({ mundo }) => {
  expect(esperar(de(escenario(mundo).r, 'anuncio'), 201).tipo).toBe('anuncio');
});

Entonces(exacto('El trabajador recibe 403'), { tags: '@CP-COM-09 or @CP-COM-11' }, ({ mundo }) => {
  const e = escenario(mundo);
  const r = e.r.crear ?? de(e.r, 'lista');
  expect(r.estado).toBe(403);
});

Entonces(exacto('La comunidad queda archivada'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  const c = await bd().comunidad.findUniqueOrThrow({
    where: { id: de(e.c, 'Brigada de emergencias') },
  });
  expect(c.estado).toBe('archivada');
  expect(c.archivada_en).toBeInstanceOf(Date);
  // Solo de lectura: queda «Reactivar» y desaparecen la edición y los moderadores.
  await expect(page.getByRole('button', { name: 'Reactivar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /Nombrar moderador|Quitar moderador/ }),
  ).toHaveCount(0);
});

// ── CP-COM-10 · Quién pertenece a cada comunidad ──────────────────────────────

Dado(
  exacto(
    'una comunidad abierta, una de la sede Planta Lima, una del curso ALT y una cerrada de tema',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    await persona(e, 'carla', 'Carla', 'Huamán');
    await persona(e, 'juan', 'Juan', 'Pérez');
    await persona(e, 'luis', 'Luis', 'Rojas');
    await persona(e, 'norma', 'Norma', 'Quispe');
    e.c.callao = await sede(e, 'Planta Callao');
    const categoria = await crearCategoria('Comunidades');
    const alt = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: e.andina.empresa,
      lecciones: 1,
    });
    e.pub.curso = alt.id;
    await comunidad(e, 'abierta', { tipo: 'tema', abierta: true });
    await comunidad(e, 'lima', { tipo: 'sede', sede_id: e.andina.sedes.lima });
    await comunidad(e, 'ALT', { tipo: 'curso', curso_id: alt.id });
    await comunidad(e, 'cerrada', { tipo: 'tema', abierta: false });
  },
);

Cuando(exacto('Un trabajador pasa de Planta Lima a otra sede'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(await miembrosDe(de(e.c, 'lima'))).toContain(de(e.p, 'carla'));
  esperar(
    await llamar(e.andina.maria, 'PATCH', `/usuarios/${de(e.p, 'carla')}`, {
      sede_id: de(e.c, 'callao'),
    }),
    200,
  );
});

Cuando(exacto('Otro se matricula en ALT'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(
    await llamar(e.andina.maria, 'POST', '/matriculas', {
      curso_id: de(e.pub, 'curso'),
      usuario_ids: [de(e.p, 'juan')],
    }),
    201,
  );
});

Cuando(exacto('El admin agrega a un tercero a la cerrada'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(
    await llamar(e.andina.maria, 'POST', `/comunidades/${de(e.c, 'cerrada')}/miembros`, {
      usuario_id: de(e.p, 'luis'),
    }),
    201,
  );
});

Entonces(
  exacto('La abierta incluye a todos los usuarios activos de la empresa'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const activos = await bd().usuario.findMany({
      where: {
        empresa_id: e.andina.empresa,
        estado: { in: ['activo', 'bloqueado'] },
        eliminado_en: null,
        roles: { none: { rol: { clave: 'admin_empresa' } } },
      },
      select: { id: true },
    });
    expect(new Set(await miembrosDe(de(e.c, 'abierta')))).toEqual(
      new Set(activos.map((a) => a.id)),
    );
  },
);

Entonces(exacto('El primero sale de la comunidad de Planta Lima'), async ({ mundo }) => {
  const e = escenario(mundo);
  const lima = await miembrosDe(de(e.c, 'lima'));
  expect(lima).not.toContain(de(e.p, 'carla'));
  expect(lima).toContain(de(e.p, 'norma'));
});

Entonces(exacto('El segundo entra a la de ALT'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(await miembrosDe(de(e.c, 'ALT'))).toEqual([de(e.p, 'juan')]);
});

Entonces(exacto('La cerrada solo tiene a quien agregó el admin'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(await miembrosDe(de(e.c, 'cerrada'))).toEqual([de(e.p, 'luis')]);
});

// ── CP-COM-11 · Revisar contenido reportado ───────────────────────────────────

Dado(exacto('dos publicaciones ocultas, cada una por 3 reportes'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  const [norma, juan, carla, luis] = [
    await persona(e, 'norma', 'Norma', 'Quispe'),
    await persona(e, 'juan', 'Juan', 'Pérez'),
    await persona(e, 'carla', 'Carla', 'Huamán'),
    await persona(e, 'luis', 'Luis', 'Rojas'),
  ];
  const c = await cerrada(e, 'SST', [norma, juan, carla, luis]);
  e.pub.primera = await ocultaPor3(norma, c, [juan, carla, luis]);
  e.pub.segunda = await ocultaPor3(juan, c, [norma, carla, luis]);
  e.moderador = e.andina.maria;
});

Cuando(
  exacto('Abre la lista de contenido reportado'),
  { tags: 'not @CP-COM-11' },
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.r.lista = await listaReportes(e.moderador ?? e.andina.maria);
  },
);

/** CP-COM-11 (T-50 #361): el admin abre la cola de moderación en el portal de administración. */
Cuando(
  exacto('Abre la lista de contenido reportado'),
  { tags: '@CP-COM-11' },
  async ({ mundo, page }) => {
    const e = escenario(mundo);
    e.r.lista = await listaReportes(e.andina.maria);
    await abrirAdminComunidades(page, e);
    await page.getByRole('tab', { name: 'Contenido reportado' }).click();
    const lista = page.getByRole('list', { name: 'Contenido reportado' });
    await expect(lista.getByRole('listitem')).toHaveCount(2);
    await expect(lista.getByRole('listitem').first()).toContainText(
      '3 reportes abiertos: Spam o publicidad',
    );
  },
);

Cuando(exacto('Descarta los reportes de la primera'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  // T-50 (#361): «Descartar reportes» en la cola; la primera es de Norma.
  const patch = page.waitForResponse(
    (r) => r.url().endsWith('/v1/reportes-contenido') && r.request().method() === 'PATCH',
  );
  await page
    .getByRole('button', { name: 'Descartar reportes: publicación de Norma Quispe' })
    .click();
  const r = await patch;
  e.r.descartar = {
    estado: r.status(),
    cuerpo: (await r.json()) as Record<string, unknown>,
    cookies: {},
  };
  await expect(
    page.getByText('Listo: descartaste los reportes y el contenido se muestra de nuevo.'),
  ).toBeVisible();
  const lista = page.getByRole('list', { name: 'Contenido reportado' });
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('Publicación de Juan Pérez');
});

Cuando(exacto('Un trabajador que no es moderador intenta abrir esa lista'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.crear = await listaReportes(de(e.p, 'carla'));
});

Entonces(exacto('Ve las dos publicaciones y sus motivos'), ({ mundo }) => {
  const e = escenario(mundo);
  const datos = (esperar(de(e.r, 'lista'), 200) as { datos: { id: string; motivos: string[] }[] })
    .datos;
  expect(datos.map((d) => d.id).sort()).toEqual(
    [de(e.pub, 'primera'), de(e.pub, 'segunda')].sort(),
  );
  expect(datos.every((d) => d.motivos.includes('spam'))).toBe(true);
});

Entonces(
  exacto('Los reportes de la primera quedan descartados y la publicación vuelve a mostrarse'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(esperar(de(e.r, 'descartar'), 200)).toEqual({
      resueltos: 3,
      estado_contenido: 'publicada',
    });
    expect(
      await bd().reporteContenido.count({
        where: { publicacion_id: de(e.pub, 'primera'), estado: 'descartado' },
      }),
    ).toBe(3);
    expect(await estadoDe(de(e.pub, 'primera'))).toBe('publicada');
  },
);

Entonces(exacto('La segunda sigue oculta'), async ({ mundo }) => {
  expect(await estadoDe(de(escenario(mundo).pub, 'segunda'))).toBe('oculta');
});

// ── CP-COM-12 · Ranking ───────────────────────────────────────────────────────

Dado(
  exacto(
    'Norma con 45 puntos de comunidad de hace 10 días y 100 de hace 40, y Juan con 60 de hace 5 días y 200 por cursos',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const norma = await persona(e, 'norma', 'Norma', 'Quispe');
    const juan = await persona(e, 'juan', 'Juan', 'Pérez');
    const dar = (
      usuario: string,
      puntos: number,
      dias: number,
      motivo: 'comunidad' | 'curso_aprobado',
    ) =>
      bd().registroPuntos.create({
        data: {
          usuario_id: usuario,
          puntos,
          motivo,
          referencia_id: randomUUID(),
          creado_en: new Date(Date.now() - dias * DIA),
        },
      });
    await dar(norma, 45, 10, 'comunidad');
    await dar(norma, 100, 40, 'comunidad');
    await dar(juan, 60, 5, 'comunidad');
    await dar(juan, 200, 1, 'curso_aprobado');
  },
);

Cuando(exacto('Abre el ranking'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.ranking = await llamar(de(e.p, 'norma'), 'GET', '/comunidades/ranking');
});

const ranking = (e: EscenarioComunidades) =>
  (
    esperar(de(e.r, 'ranking'), 200) as {
      datos: { nombre: string; puntos: number; soy_yo: boolean }[];
    }
  ).datos;

Entonces(exacto('Juan va primero con 60 y Norma después con 45'), ({ mundo }) => {
  expect(ranking(escenario(mundo))).toEqual([
    expect.objectContaining({ nombre: 'Juan Pérez', puntos: 60, soy_yo: false }),
    expect.objectContaining({ nombre: 'Norma Quispe', puntos: 45, soy_yo: true }),
  ]);
});

Entonces(
  exacto('No cuentan los puntos de hace más de 30 días ni los de otros motivos'),
  ({ mundo }) => {
    const datos = ranking(escenario(mundo));
    expect(datos.map((d) => d.puntos)).toEqual([60, 45]);
  },
);

// ── CP-COM-13 · El supervisor modera solo en su sede ──────────────────────────

Dado(
  exacto(
    'un supervisor de Planta Lima, y una publicación oculta por 3 reportes en la comunidad de Planta Lima y otra en la de Unidad Minera Sur',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const sur = await sede(e, 'Unidad Minera Sur');
    e.moderador = await persona(e, 'pedro', 'Pedro', 'Salazar', {
      roles: [{ clave: 'supervisor', sede: e.andina.sedes.lima }, { clave: 'trabajador' }],
    });
    const lima4 = [
      await persona(e, 'norma', 'Norma', 'Quispe'),
      await persona(e, 'juan', 'Juan', 'Pérez'),
      await persona(e, 'carla', 'Carla', 'Huamán'),
      await persona(e, 'luis', 'Luis', 'Rojas'),
    ];
    const sur4 = [
      await persona(e, 'rocio', 'Rocío', 'Paz', { sede: sur }),
      await persona(e, 'rita', 'Rita', 'Paz', { sede: sur }),
      await persona(e, 'raul', 'Raúl', 'Paz', { sede: sur }),
      await persona(e, 'rosa', 'Rosa', 'Paz', { sede: sur }),
    ];
    const cLima = await comunidad(e, 'Planta Lima', { tipo: 'sede', sede_id: e.andina.sedes.lima });
    const cSur = await comunidad(e, 'Unidad Minera Sur', { tipo: 'sede', sede_id: sur });
    const [a, ...r] = lima4 as [string, ...string[]];
    e.pub.lima = await ocultaPor3(a, cLima, r);
    const [b, ...s] = sur4 as [string, ...string[]];
    e.pub.sur = await ocultaPor3(b, cSur, s);
  },
);

Cuando(exacto('Descarta los reportes de la de Planta Lima'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.lima = await resolver(de(e.p, 'pedro'), de(e.pub, 'lima'));
});

Cuando(exacto('Intenta descartar los de la de Unidad Minera Sur por su id'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.sur = await resolver(de(e.p, 'pedro'), de(e.pub, 'sur'));
});

Entonces(exacto('Solo ve la de Planta Lima'), ({ mundo }) => {
  const e = escenario(mundo);
  const datos = (esperar(de(e.r, 'lista'), 200) as { datos: { id: string }[] }).datos;
  expect(datos.map((d) => d.id)).toEqual([de(e.pub, 'lima')]);
});

Entonces(exacto('Esa publicación vuelve a mostrarse'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(de(e.r, 'lima'), 200);
  expect(await estadoDe(de(e.pub, 'lima'))).toBe('publicada');
});

Entonces(exacto('La otra responde 404 NO_ENCONTRADO y sigue oculta'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(de(e.r, 'sur').estado).toBe(404);
  expect(codigoDe(de(e.r, 'sur'))).toBe('NO_ENCONTRADO');
  expect(await estadoDe(de(e.pub, 'sur'))).toBe('oculta');
});

// ── CP-COM-14 · Archivar y reactivar ──────────────────────────────────────────

Dado(
  exacto(
    'la comunidad de la sede Planta Lima, activa y con publicaciones, y un trabajador de Planta Lima con puntos de comunidad',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const norma = await persona(e, 'norma', 'Norma', 'Quispe');
    await persona(e, 'pedro', 'Pedro', 'Salazar', {
      roles: [{ clave: 'supervisor', sede: e.andina.sedes.lima }, { clave: 'trabajador' }],
    });
    const c = await comunidad(e, 'Planta Lima', { tipo: 'sede', sede_id: e.andina.sedes.lima });
    e.pub.pregunta = String(
      (await publicar(norma, c, { tipo: 'pregunta', texto: '¿Dónde dejo el arnés?' })).id,
    );
    e.puntosAntes =
      (
        await bd().registroPuntos.aggregate({
          where: { usuario_id: norma, motivo: 'comunidad' },
          _sum: { puntos: true },
        })
      )._sum.puntos ?? 0;
    expect(e.puntosAntes).toBe(15);
  },
);

Cuando(exacto('Un supervisor de Planta Lima intenta archivarla'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.supervisor = await llamar(
    de(e.p, 'pedro'),
    'DELETE',
    `/comunidades/${de(e.c, 'Planta Lima')}`,
  );
});

Cuando(exacto('El admin la archiva'), { tags: '@CP-COM-14' }, async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.archivar = await llamar(e.andina.maria, 'DELETE', `/comunidades/${de(e.c, 'Planta Lima')}`);
});

Cuando(exacto('El trabajador y el supervisor listan sus comunidades'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.listaNorma = await llamar(de(e.p, 'norma'), 'GET', '/comunidades');
  e.r.listaPedro = await llamar(de(e.p, 'pedro'), 'GET', '/comunidades');
});

Cuando(
  exacto('El admin lista las comunidades con el filtro estado = archivada'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.r.archivadas = await llamar(e.andina.maria, 'GET', '/comunidades?estado=archivada');
    // Solo de lectura también para el admin mientras está archivada (decisión #112).
    e.r.anuncioAdmin = await llamar(
      e.andina.maria,
      'POST',
      `/comunidades/${de(e.c, 'Planta Lima')}/publicaciones`,
      { tipo: 'anuncio', texto: 'Aviso' },
    );
    e.r.feedAdmin = await llamar(
      e.andina.maria,
      'GET',
      `/comunidades/${de(e.c, 'Planta Lima')}/publicaciones`,
    );
  },
);

Cuando(exacto('El trabajador intenta publicar, comentar y reportar en ella'), async ({ mundo }) => {
  const e = escenario(mundo);
  const norma = de(e.p, 'norma');
  e.r.publicar = await llamar(
    norma,
    'POST',
    `/comunidades/${de(e.c, 'Planta Lima')}/publicaciones`,
    {
      tipo: 'pregunta',
      texto: 'Otra',
    },
  );
  e.r.comentar = await comentar(norma, de(e.pub, 'pregunta'), 'Hola');
  e.r.reportar = await reportar(norma, { publicacion_id: de(e.pub, 'pregunta') });
});

Cuando(exacto('Llega un trabajador nuevo a Planta Lima'), async ({ mundo }) => {
  const e = escenario(mundo);
  const tito = await persona(e, 'tito', 'Tito', 'Lara', { sede: await sede(e, 'Almacén') });
  // Llega por un cambio de sede: dispara la membresía (RN-COM-09).
  esperar(
    await llamar(e.andina.maria, 'PATCH', `/usuarios/${tito}`, { sede_id: e.andina.sedes.lima }),
    200,
  );
  expect(await miembrosDe(de(e.c, 'Planta Lima'))).not.toContain(tito);
});

Cuando(exacto('El admin la reactiva'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.reactivar = await llamar(e.andina.maria, 'PATCH', `/comunidades/${de(e.c, 'Planta Lima')}`, {
    estado: 'activa',
  });
});

Entonces(exacto('El supervisor recibe 403 SIN_PERMISO'), { tags: '@CP-COM-14' }, ({ mundo }) => {
  const r = de(escenario(mundo).r, 'supervisor');
  expect(r.estado).toBe(403);
  expect(codigoDe(r)).toBe('SIN_PERMISO');
});

// Los Entonces corren después de reactivarla: se revisa la respuesta del archivo, no la fila.
Entonces(exacto('La comunidad queda con estado archivada y archivada_en'), ({ mundo }) => {
  const cuerpo = esperar(de(escenario(mundo).r, 'archivar'), 200);
  expect(cuerpo.estado).toBe('archivada');
  expect(cuerpo.archivada_en).toEqual(expect.any(String));
});

Entonces(exacto('No aparece para el trabajador ni para el supervisor'), ({ mundo }) => {
  const e = escenario(mundo);
  for (const clave of ['listaNorma', 'listaPedro']) {
    const datos = (esperar(de(e.r, clave), 200) as { datos: { id: string }[] }).datos;
    expect(datos.map((d) => d.id)).not.toContain(de(e.c, 'Planta Lima'));
  }
});

// Los Entonces corren después de reactivarla: el intento de publicar se hizo mientras estaba archivada.
Entonces(exacto('El admin la ve con su contenido, solo de lectura'), ({ mundo }) => {
  const e = escenario(mundo);
  const datos = (esperar(de(e.r, 'archivadas'), 200) as { datos: { id: string }[] }).datos;
  expect(datos.map((d) => d.id)).toContain(de(e.c, 'Planta Lima'));
  expect(esperar(de(e.r, 'feedAdmin'), 200).total).toBe(1);
  const anuncio = de(e.r, 'anuncioAdmin');
  expect(anuncio.estado).toBe(409);
  expect(anuncio.cuerpo.error).toMatchObject({ codigo: 'CONFLICTO', mensaje: ARCHIVADA });
});

Entonces(
  exacto('Publicar, comentar y reportar responden 409 CONFLICTO «Esta comunidad está archivada.»'),
  ({ mundo }) => {
    const e = escenario(mundo);
    for (const clave of ['publicar', 'comentar', 'reportar']) {
      const r = de(e.r, clave);
      expect(r.estado, clave).toBe(409);
      expect(r.cuerpo.error).toMatchObject({ codigo: 'CONFLICTO', mensaje: ARCHIVADA });
    }
  },
);

Entonces(exacto('El trabajador nuevo no se agrega mientras está archivada'), ({ mundo }) => {
  const e = escenario(mundo);
  // Se comprobó al llegar; sigue fuera hasta reactivarla.
  expect(esperar(de(e.r, 'reactivar'), 200).estado).toBe('activa');
});

Entonces(exacto('El trabajador conserva sus puntos'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await bd().registroPuntos.aggregate({
    where: { usuario_id: de(e.p, 'norma'), motivo: 'comunidad' },
    _sum: { puntos: true },
  });
  expect(r._sum.puntos).toBe(e.puntosAntes);
});

Entonces(
  exacto('Al reactivarla vuelve a aparecer para el trabajador y puede publicar'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const lima = de(e.c, 'Planta Lima');
    expect((await idsComunidades(de(e.p, 'norma'))).map((c) => c.id)).toContain(lima);
    expect(await miembrosDe(lima)).toContain(de(e.p, 'tito'));
    await publicar(de(e.p, 'norma'), lima, { tipo: 'pregunta', texto: 'Ya volvió.' });
  },
);

// ── CP-COM-15 · El trabajador moderador ───────────────────────────────────────

Dado(
  exacto(
    'Norma, trabajadora nombrada moderadora de una comunidad de tema; en ella, una publicación de otro trabajador y una de Norma, ocultas por 3 reportes cada una; y una publicación oculta por 3 reportes en otra comunidad que Norma no modera',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const norma = await persona(e, 'norma', 'Norma', 'Quispe');
    const juan = await persona(e, 'juan', 'Juan', 'Pérez');
    const carla = await persona(e, 'carla', 'Carla', 'Huamán');
    const luis = await persona(e, 'luis', 'Luis', 'Rojas');
    const rosa = await persona(e, 'rosa', 'Rosa', 'Mamani');
    const suya = await cerrada(e, 'Brigada', [norma, juan, carla, luis]);
    esperar(
      await llamar(e.andina.maria, 'POST', `/comunidades/${suya}/moderadores`, {
        usuario_id: norma,
      }),
      201,
    );
    const otra = await cerrada(e, 'Mantenimiento', [juan, carla, luis, rosa]);
    e.pub.deJuan = await ocultaPor3(juan, suya, [carla, luis, norma]);
    e.pub.deNorma = await ocultaPor3(norma, suya, [juan, carla, luis]);
    e.pub.otra = await ocultaPor3(rosa, otra, [juan, carla, luis]);
    e.moderador = norma;
  },
);

Cuando(exacto('Norma abre la lista de contenido reportado'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.lista = await listaReportes(de(e.p, 'norma'));
});

Cuando(exacto('Descarta los reportes de la publicación del otro trabajador'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.deJuan = await resolver(de(e.p, 'norma'), de(e.pub, 'deJuan'));
});

Cuando(exacto('Intenta descartar los de la otra comunidad por su id'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.otra = await resolver(de(e.p, 'norma'), de(e.pub, 'otra'));
});

Cuando(exacto('Intenta descartar los reportes de su propia publicación'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.deNorma = await resolver(de(e.p, 'norma'), de(e.pub, 'deNorma'));
});

Entonces(exacto('No ve la publicación de la comunidad que no modera'), ({ mundo }) => {
  const e = escenario(mundo);
  const datos = (esperar(de(e.r, 'lista'), 200) as { datos: { id: string }[] }).datos;
  expect(datos.map((d) => d.id)).not.toContain(de(e.pub, 'otra'));
  expect(datos.map((d) => d.id)).toContain(de(e.pub, 'deJuan'));
});

Entonces(exacto('La publicación del otro trabajador vuelve a mostrarse'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(de(e.r, 'deJuan'), 200);
  expect(await estadoDe(de(e.pub, 'deJuan'))).toBe('publicada');
});

Entonces(
  exacto('La de la otra comunidad responde 404 NO_ENCONTRADO y sigue oculta'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(de(e.r, 'otra').estado).toBe(404);
    expect(codigoDe(de(e.r, 'otra'))).toBe('NO_ENCONTRADO');
    expect(await estadoDe(de(e.pub, 'otra'))).toBe('oculta');
  },
);

Entonces(
  exacto('Su propia publicación responde 403 SIN_PERMISO y sigue oculta'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(de(e.r, 'deNorma').estado).toBe(403);
    expect(codigoDe(de(e.r, 'deNorma'))).toBe('SIN_PERMISO');
    expect(await estadoDe(de(e.pub, 'deNorma'))).toBe('oculta');
  },
);

// ── CP-COM-16 · Foto de una práctica ──────────────────────────────────────────

Dado(exacto('Norma, miembro de la comunidad de Planta Lima'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  await persona(e, 'norma', 'Norma', 'Quispe');
  await persona(e, 'elena', 'Elena', 'Ccori', { sede: await sede(e, 'Planta Callao') });
  await comunidad(e, 'Planta Lima', { tipo: 'sede', sede_id: e.andina.sedes.lima });
});

Cuando(
  exacto(
    'Sube una foto JPG de 2 MB con POST /v1/comunidades/{id}/imagenes y publica una práctica con ella',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const foto = esperar(
      await subir(
        de(e.p, 'norma'),
        de(e.c, 'Planta Lima'),
        archivo(jpg(2 * 1024 * 1024), 'epp.jpg', 'image/jpeg'),
      ),
      201,
    );
    e.r.practica = await llamar(
      de(e.p, 'norma'),
      'POST',
      `/comunidades/${de(e.c, 'Planta Lima')}/publicaciones`,
      {
        tipo: 'practica',
        texto: 'Así guardamos los EPP al final del turno.',
        imagen_key: foto.imagen_key,
      },
    );
  },
);

Cuando(exacto('Sube un PNG de 5.1 MB y un archivo GIF renombrado a .jpg'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.png = await subir(
    de(e.p, 'norma'),
    de(e.c, 'Planta Lima'),
    archivo(png(Math.round(5.1 * 1024 * 1024)), 'grande.png', 'image/png'),
  );
  e.r.gif = await subir(
    de(e.p, 'norma'),
    de(e.c, 'Planta Lima'),
    archivo(gif(), 'foto.jpg', 'image/jpeg'),
  );
});

Cuando(
  exacto('Un trabajador que no es miembro intenta subir una foto a esa comunidad'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.r.ajeno = await subir(
      de(e.p, 'elena'),
      de(e.c, 'Planta Lima'),
      archivo(jpg(1000), 'x.jpg', 'image/jpeg'),
    );
  },
);

Entonces(
  exacto('La práctica se publica con su foto, que se entrega con URL firmada'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const p = esperar(de(e.r, 'practica'), 201);
    const url = String(p.imagen_url);
    const imagen = await fetch(url.startsWith('http') ? url : `${URL_API}${url}`);
    expect(imagen.status).toBe(200);
    expect(Buffer.from(await imagen.arrayBuffer()).subarray(0, 3)).toEqual(
      Buffer.from([0xff, 0xd8, 0xff]),
    );
  },
);

Entonces(
  exacto('El PNG grande y el GIF responden 422 «La imagen debe ser JPG o PNG de hasta 5 MB.»'),
  ({ mundo }) => {
    const e = escenario(mundo);
    for (const clave of ['png', 'gif']) {
      expect(de(e.r, clave).estado, clave).toBe(422);
      expect(mensajeDe(de(e.r, clave))).toBe(IMAGEN);
    }
  },
);

Entonces(exacto('El que no es miembro recibe 404 NO_ENCONTRADO'), ({ mundo }) => {
  const r = de(escenario(mundo).r, 'ajeno');
  expect(r.estado).toBe(404);
  expect(codigoDe(r)).toBe('NO_ENCONTRADO');
});

// ── CP-COM-17 · Eliminar contenido propio ─────────────────────────────────────

Dado(
  exacto(
    'una pregunta de Norma con un comentario de Juan, y 15 puntos de comunidad de cada uno por ese contenido',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const norma = await persona(e, 'norma', 'Norma', 'Quispe');
    const juan = await persona(e, 'juan', 'Juan', 'Pérez');
    const c = await cerrada(e, 'SST', [norma, juan]);
    e.pub.pregunta = String(
      (await publicar(norma, c, { tipo: 'pregunta', texto: '¿Quién revisa los extintores?' })).id,
    );
    const con = esperar(await comentar(juan, e.pub.pregunta, 'El brigadista.'), 201) as {
      comentarios: { id: string }[];
    };
    e.pub.comentario = con.comentarios[0]?.id ?? '';
    for (const [u, ref] of [
      [norma, e.pub.pregunta],
      [juan, e.pub.comentario],
    ] as const) {
      expect(
        await bd().registroPuntos.findMany({
          where: { usuario_id: u, motivo: 'comunidad', referencia_id: ref },
        }),
      ).toMatchObject([{ puntos: 15 }]);
    }
  },
);

Cuando(exacto('Juan intenta eliminar la pregunta de Norma'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.ajena = await llamar(de(e.p, 'juan'), 'DELETE', `/publicaciones/${de(e.pub, 'pregunta')}`);
});

Cuando(exacto('Juan elimina su comentario'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(await llamar(de(e.p, 'juan'), 'DELETE', `/comentarios/${de(e.pub, 'comentario')}`), 204);
});

Cuando(exacto('Norma elimina su pregunta'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(await llamar(de(e.p, 'norma'), 'DELETE', `/publicaciones/${de(e.pub, 'pregunta')}`), 204);
});

Entonces(exacto('Juan recibe 403 SIN_PERMISO'), { tags: '@CP-COM-17' }, ({ mundo }) => {
  const r = de(escenario(mundo).r, 'ajena');
  expect(r.estado).toBe(403);
  expect(codigoDe(r)).toBe('SIN_PERMISO');
});

Entonces(
  exacto('El comentario y la pregunta quedan con eliminado_en y la pregunta con estado eliminada'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const p = await bd().publicacion.findUniqueOrThrow({ where: { id: de(e.pub, 'pregunta') } });
    const k = await bd().comentario.findUniqueOrThrow({ where: { id: de(e.pub, 'comentario') } });
    expect(p.estado).toBe('eliminada');
    expect(p.eliminado_en).not.toBeNull();
    expect(k.eliminado_en).not.toBeNull();
  },
);

Entonces(exacto('Ya no aparecen en el feed'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect((await feed(de(e.p, 'juan'), de(e.c, 'SST'))).total).toBe(0);
});

Entonces(exacto('Norma y Juan conservan sus 15 puntos'), async ({ mundo }) => {
  const e = escenario(mundo);
  for (const u of [de(e.p, 'norma'), de(e.p, 'juan')]) {
    const r = await bd().registroPuntos.aggregate({
      where: { usuario_id: u },
      _sum: { puntos: true },
    });
    expect(r._sum.puntos).toBe(15);
  }
});

// ── CP-COM-18 · Un comentario se oculta con 3 reportes ────────────────────────

Dado(exacto('un comentario de Juan con 2 reportes abiertos'), async ({ mundo }) => {
  const e = await nuevoEscenario(mundo);
  const norma = await persona(e, 'norma', 'Norma', 'Quispe');
  const juan = await persona(e, 'juan', 'Juan', 'Pérez');
  const carla = await persona(e, 'carla', 'Carla', 'Huamán');
  await persona(e, 'luis', 'Luis', 'Rojas');
  const c = await cerrada(e, 'SST', [norma, juan, carla, de(e.p, 'luis')]);
  e.pub.pregunta = String(
    (await publicar(norma, c, { tipo: 'pregunta', texto: '¿Botas dieléctricas?' })).id,
  );
  const con = esperar(await comentar(juan, e.pub.pregunta, 'Compra en mi tienda.'), 201) as {
    comentarios: { id: string }[];
  };
  e.pub.comentario = con.comentarios[0]?.id ?? '';
  esperar(await reportar(norma, { comentario_id: e.pub.comentario }), 201);
  esperar(await reportar(carla, { comentario_id: e.pub.comentario }), 201);
});

Cuando(exacto('Un tercer miembro lo reporta'), async ({ mundo }) => {
  const e = escenario(mundo);
  esperar(await reportar(de(e.p, 'luis'), { comentario_id: de(e.pub, 'comentario') }), 201);
});

Cuando(exacto('El segundo que lo reportó intenta reportarlo de nuevo'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.repetido = await reportar(
    de(e.p, 'carla'),
    { comentario_id: de(e.pub, 'comentario') },
    'ofensivo',
  );
});

Cuando(exacto('Juan intenta reportar su propio comentario'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.ajena = await reportar(de(e.p, 'juan'), { comentario_id: de(e.pub, 'comentario') });
});

Entonces(
  exacto(
    'El comentario queda con estado oculta y sale del feed, salvo para Juan, que ve «Oculto por moderación»',
  ),
  async ({ mundo, page }) => {
    const e = escenario(mundo);
    const k = await bd().comentario.findUniqueOrThrow({ where: { id: de(e.pub, 'comentario') } });
    expect(k.estado).toBe('oculta');
    expect((await feed(de(e.p, 'norma'), de(e.c, 'SST'))).datos[0]?.comentarios).toHaveLength(0);
    await iniciarSesionEnNavegador(page, de(e.p, 'juan'));
    await page.goto('/comunidades');
    await expect(page.locator(`#publicacion-${de(e.pub, 'pregunta')}`)).toContainText(
      'Oculto por moderación',
    );
  },
);

Entonces(
  exacto('El reporte repetido responde 409 «Ya reportaste este contenido.»'),
  ({ mundo }) => {
    const r = de(escenario(mundo).r, 'repetido');
    expect(r.estado).toBe(409);
    expect(mensajeDe(r)).toBe('Ya reportaste este contenido.');
  },
);

Entonces(exacto('Juan recibe 403 SIN_PERMISO'), { tags: '@CP-COM-18' }, ({ mundo }) => {
  const r = de(escenario(mundo).r, 'ajena');
  expect(r.estado).toBe(403);
  expect(codigoDe(r)).toBe('SIN_PERMISO');
});

// ── CP-COM-19 · Fecha del evento y retiro de la asistencia ────────────────────

Dado(
  exacto('el admin de Empresa Andina en el compositor de la comunidad de Planta Lima'),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    await persona(e, 'norma', 'Norma', 'Quispe');
    await comunidad(e, 'Planta Lima', { tipo: 'sede', sede_id: e.andina.sedes.lima });
  },
);

const evento = (e: EscenarioComunidades, fecha: Date) =>
  llamar(e.andina.maria, 'POST', `/comunidades/${de(e.c, 'Planta Lima')}/publicaciones`, {
    tipo: 'evento',
    texto: 'Charla de EPP',
    evento_fecha: fecha.toISOString(),
  });

Cuando(exacto('Publica un evento con fecha de ayer'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.ayer = await evento(e, new Date(Date.now() - DIA));
});

Cuando(exacto('Publica un evento para mañana sin cupos'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.manana = await evento(e, new Date(Date.now() + DIA));
  e.pub.evento = String(esperar(e.r.manana, 201).id);
});

Cuando(exacto('Norma marca «Asistiré» y luego lo retira'), async ({ mundo }) => {
  const e = escenario(mundo);
  const ruta = `/publicaciones/${de(e.pub, 'evento')}/asistencia`;
  esperar(await llamar(de(e.p, 'norma'), 'POST', ruta), 201);
  expect(
    await bd().asistenciaEvento.count({ where: { publicacion_id: de(e.pub, 'evento') } }),
  ).toBe(1);
  esperar(await llamar(de(e.p, 'norma'), 'DELETE', ruta), 200);
});

Cuando(exacto('Pasa la fecha del evento y Norma intenta marcar «Asistiré»'), async ({ mundo }) => {
  const e = escenario(mundo);
  await bd().publicacion.update({
    where: { id: de(e.pub, 'evento') },
    data: { evento_fecha: new Date(Date.now() - 60_000) },
  });
  e.r.paso = await llamar(
    de(e.p, 'norma'),
    'POST',
    `/publicaciones/${de(e.pub, 'evento')}/asistencia`,
  );
});

Entonces(
  exacto('El evento de ayer responde 422 «La fecha del evento debe ser futura.»'),
  ({ mundo }) => {
    const r = de(escenario(mundo).r, 'ayer');
    expect(r.estado).toBe(422);
    expect(mensajeDe(r)).toBe('La fecha del evento debe ser futura.');
  },
);

Entonces(exacto('El de mañana se publica sin límite de cupos'), ({ mundo }) => {
  const cuerpo = esperar(de(escenario(mundo).r, 'manana'), 201) as {
    evento: { cupos: number | null };
  };
  expect(cuerpo.evento.cupos).toBeNull();
});

Entonces(exacto('Al retirarlo, Norma deja de contar en la asistencia'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(
    await bd().asistenciaEvento.count({ where: { publicacion_id: de(e.pub, 'evento') } }),
  ).toBe(0);
});

Entonces(exacto('Después de la fecha responde 409 «El evento ya pasó.»'), ({ mundo }) => {
  const r = de(escenario(mundo).r, 'paso');
  expect(r.estado).toBe(409);
  expect(mensajeDe(r)).toBe('El evento ya pasó.');
});

// ── CP-COM-20 · Aislamiento entre empresas ────────────────────────────────────

Dado(
  exacto(
    'Empresa Andina y otra empresa de FeSeguros, cada una con una comunidad abierta y una publicación',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const juan = await persona(e, 'juan', 'Juan', 'Pérez');
    const otra = await crearAndina();
    const jose = await persona(e, 'jose', 'José', 'Mamani', {
      empresa: otra.empresa,
      sede: otra.sedes.lima,
    });
    e.otraEmpresa = { empresa: otra.empresa, admin: otra.maria, trabajador: jose };
    const propia = await comunidad(e, 'andina', { tipo: 'tema', abierta: true });
    await publicar(juan, propia, { tipo: 'pregunta', texto: '¿Casco blanco o amarillo?' });
    const ajena = await comunidad(e, 'ajena', { tipo: 'tema', abierta: true }, otra.maria);
    e.pub.ajena = String((await publicar(jose, ajena, { tipo: 'pregunta', texto: '¿Botas?' })).id);
    await bd().registroPuntos.create({
      data: { usuario_id: jose, puntos: 999, motivo: 'comunidad', referencia_id: randomUUID() },
    });
  },
);

Cuando(
  exacto(
    'Un trabajador de Andina pide la comunidad, la publicación y el ranking de la otra empresa por su id',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const juan = de(e.p, 'juan');
    const otra = e.otraEmpresa?.empresa ?? '';
    e.r.feed = await llamar(juan, 'GET', `/comunidades/${de(e.c, 'ajena')}/publicaciones`);
    e.r.publicar = await llamar(juan, 'POST', `/comunidades/${de(e.c, 'ajena')}/publicaciones`, {
      tipo: 'pregunta',
      texto: 'x',
    });
    e.r.comentar = await comentar(juan, de(e.pub, 'ajena'), 'x');
    e.r.reaccion = await llamar(juan, 'POST', `/publicaciones/${de(e.pub, 'ajena')}/reaccion`);
    e.r.reportar = await reportar(juan, { publicacion_id: de(e.pub, 'ajena') });
    e.r.ranking = await llamar(juan, 'GET', `/comunidades/ranking?empresa_id=${otra}`);
  },
);

Cuando(
  exacto('Un admin de Andina intenta nombrar moderador en la comunidad de la otra empresa'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.r.moderador = await llamar(
      e.andina.maria,
      'POST',
      `/comunidades/${de(e.c, 'ajena')}/moderadores`,
      {
        usuario_id: e.otraEmpresa?.trabajador,
      },
    );
  },
);

Entonces(exacto('Todas las peticiones responden 404 NO_ENCONTRADO'), ({ mundo }) => {
  const e = escenario(mundo);
  for (const clave of [
    'feed',
    'publicar',
    'comentar',
    'reaccion',
    'reportar',
    'ranking',
    'moderador',
  ]) {
    const r = de(e.r, clave);
    expect(r.estado, clave).toBe(404);
    expect(codigoDe(r), clave).toBe('NO_ENCONTRADO');
  }
});

Entonces(
  exacto('GET /v1/comunidades y GET /v1/comunidades/ranking solo traen datos de Andina'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const ids = (await idsComunidades(de(e.p, 'juan'))).map((c) => c.id);
    expect(ids).toEqual([de(e.c, 'andina')]);
    const r = esperar(await llamar(de(e.p, 'juan'), 'GET', '/comunidades/ranking'), 200) as {
      datos: { nombre: string }[];
    };
    expect(r.datos.map((d) => d.nombre)).toEqual(['Juan Pérez']);
  },
);

// ── CP-COM-21 · El supervisor modera la sede que supervisa (P-158) ────────────

Dado(
  exacto(
    'una supervisora de Andina que trabaja en Planta Lima (usuario.sede_id) y supervisa Unidad Minera Sur (usuario_rol.sede_id), y una publicación oculta por 3 reportes en la comunidad de Unidad Minera Sur',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const sur = await sede(e, 'Unidad Minera Sur');
    e.moderador = await persona(e, 'sofia', 'Sofía', 'Vargas', {
      roles: [{ clave: 'supervisor', sede: sur }, { clave: 'trabajador' }],
    });
    const sur4 = [
      await persona(e, 'rocio', 'Rocío', 'Paz', { sede: sur }),
      await persona(e, 'rita', 'Rita', 'Paz', { sede: sur }),
      await persona(e, 'raul', 'Raúl', 'Paz', { sede: sur }),
      await persona(e, 'rosa', 'Rosa', 'Paz', { sede: sur }),
    ];
    await comunidad(e, 'Planta Lima', { tipo: 'sede', sede_id: e.andina.sedes.lima });
    const cSur = await comunidad(e, 'Unidad Minera Sur', { tipo: 'sede', sede_id: sur });
    const [a, ...r] = sur4 as [string, ...string[]];
    e.pub.oculta = await ocultaPor3(a, cSur, r);
    e.pub.pregunta = String(
      (await publicar(de(e.p, 'rita'), cSur, { tipo: 'pregunta', texto: '¿Dónde pido guantes?' }))
        .id,
    );
    const con = esperar(await comentar(de(e.p, 'raul'), e.pub.pregunta, 'En almacén.'), 201) as {
      comentarios: { id: string }[];
    };
    e.pub.respuesta = con.comentarios[0]?.id ?? '';
  },
);

Cuando(exacto('Abre Comunidades'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.lista = await llamar(de(e.p, 'sofia'), 'GET', '/comunidades');
});

Cuando(
  exacto(
    'En la comunidad de Unidad Minera Sur publica un anuncio y elige la mejor respuesta de una pregunta',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const sofia = de(e.p, 'sofia');
    e.r.anuncio = await llamar(
      sofia,
      'POST',
      `/comunidades/${de(e.c, 'Unidad Minera Sur')}/publicaciones`,
      {
        tipo: 'anuncio',
        texto: 'Revisión de EPP el lunes.',
      },
    );
    e.r.mejor = await llamar(
      sofia,
      'POST',
      `/publicaciones/${de(e.pub, 'pregunta')}/mejor-respuesta`,
      {
        comentario_id: de(e.pub, 'respuesta'),
      },
    );
  },
);

Cuando(
  exacto('Abre la lista de contenido reportado y descarta los reportes de la publicación oculta'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.r.reportes = await listaReportes(de(e.p, 'sofia'));
    e.r.descartar = await resolver(de(e.p, 'sofia'), de(e.pub, 'oculta'));
  },
);

Cuando(exacto('En la comunidad de Planta Lima intenta publicar un anuncio'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.r.lima = await llamar(
    de(e.p, 'sofia'),
    'POST',
    `/comunidades/${de(e.c, 'Planta Lima')}/publicaciones`,
    {
      tipo: 'anuncio',
      texto: 'Aviso',
    },
  );
});

Entonces(
  exacto(
    'Ve la comunidad de Unidad Minera Sur aunque no es miembro, y la de Planta Lima como miembro',
  ),
  ({ mundo }) => {
    const e = escenario(mundo);
    const datos = (
      esperar(de(e.r, 'lista'), 200) as {
        datos: { id: string; soy_miembro: boolean; modero: boolean }[];
      }
    ).datos;
    expect(datos.find((c) => c.id === de(e.c, 'Unidad Minera Sur'))).toMatchObject({
      soy_miembro: false,
      modero: true,
    });
    expect(datos.find((c) => c.id === de(e.c, 'Planta Lima'))).toMatchObject({
      soy_miembro: true,
      modero: false,
    });
  },
);

Entonces(exacto('El anuncio se publica y la pregunta queda resuelta'), ({ mundo }) => {
  const e = escenario(mundo);
  esperar(de(e.r, 'anuncio'), 201);
  expect(esperar(de(e.r, 'mejor'), 201).resuelta).toBe(true);
});

Entonces(
  exacto('Ve el reporte de Unidad Minera Sur y la publicación vuelve a mostrarse'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const datos = (esperar(de(e.r, 'reportes'), 200) as { datos: { id: string }[] }).datos;
    expect(datos.map((d) => d.id)).toContain(de(e.pub, 'oculta'));
    esperar(de(e.r, 'descartar'), 200);
    expect(await estadoDe(de(e.pub, 'oculta'))).toBe('publicada');
  },
);

Entonces(
  exacto('En Planta Lima es un miembro más: el anuncio responde 403 SIN_PERMISO'),
  ({ mundo }) => {
    const r = de(escenario(mundo).r, 'lima');
    expect(r.estado).toBe(403);
    expect(codigoDe(r)).toBe('SIN_PERMISO');
  },
);

Entonces(
  exacto('No aparece como miembro de la comunidad de Unidad Minera Sur'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(await miembrosDe(de(e.c, 'Unidad Minera Sur'))).not.toContain(de(e.p, 'sofia'));
  },
);
