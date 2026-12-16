import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { iniciarSesionEnNavegador, tokenDe, URL_API } from '../datos-acceso.js';
import { certificar } from '../datos-reportes.js';
import type JSZip from 'jszip';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

// Casos CP-CUR de HU-A03 (#67): la parte del administrador de cursos-y-progreso.feature.
// CP-CUR-05 se activó en T-20 (#185) con la autoinscripción (HU-T03) y el reproductor (HU-T05); T-26
// (#233) agrega la matrícula por la admin (POST /matriculas, P-82 #160). Quedan pendientes CP-CUR-07
// (HLS, #161) y CP-CUR-10 (el certificado es de HU-T07, etapa 2): sus pasos no se escriben aquí.
// T-53 (#372) agrega CP-CUR-14 (paquete SCORM inválido o demasiado grande) en el editor.

/** Paso con el texto exacto del .feature (trae «/», «(», «.» y «»»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Respuesta {
  estado: number;
  cuerpo: Record<string, unknown> & {
    error?: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
  };
}

interface Estado {
  andina?: Andina;
  otra?: Andina;
  curso?: string;
  modulo?: string;
  lecciones: string[];
  matricula?: string;
  publicar?: Response;
  respuestas: Record<string, Respuesta[]>;
  portadaAntes?: string;
  codigo?: string;
  matriculas?: { id: string; usuario: string; avance: number }[];
}

function estado(mundo: Mundo): Estado {
  mundo.lecciones ??= [];
  mundo.respuestas ??= {};
  return mundo as unknown as Estado;
}

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

async function andina(mundo: Mundo): Promise<Andina> {
  const e = estado(mundo);
  e.andina ??= await crearAndina();
  return e.andina;
}

function guardar(mundo: Mundo, clave: string, r: Respuesta): void {
  const e = estado(mundo);
  (e.respuestas[clave] ??= []).push(r);
}

/** Llamada a la API con el token del login real (#139). */
async function llamar(
  usuarioId: string,
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  ruta: string,
  cuerpo?: unknown,
): Promise<Respuesta> {
  const r = await fetch(`${URL_API}/v1${ruta}`, {
    method: metodo,
    headers: {
      authorization: `Bearer ${await tokenDe(usuarioId)}`,
      ...(cuerpo === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  return {
    estado: r.status,
    cuerpo: texto === '' ? {} : (JSON.parse(texto) as Respuesta['cuerpo']),
  };
}

async function categoria(): Promise<string> {
  const existente = await bd().categoria.findFirst({ orderBy: { orden: 'asc' } });
  if (existente !== null) return existente.id;
  return (
    await bd().categoria.upsert({
      where: { nombre: 'Seguridad' },
      update: {},
      create: { nombre: 'Seguridad', orden: 1 },
    })
  ).id;
}

const codigoAleatorio = (prefijo: string) =>
  `${prefijo}${Array.from({ length: 6 - prefijo.length }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(0, 31)]).join('')}`;

async function crearCurso(
  adminId: string,
  datos: { titulo?: string; codigo?: string } = {},
): Promise<Respuesta> {
  return llamar(adminId, 'POST', '/cursos', {
    codigo: datos.codigo ?? codigoAleatorio('E'),
    titulo: datos.titulo ?? `Curso e2e ${randomUUID().slice(0, 8)}`,
    categoria_id: await categoria(),
    descripcion: 'Curso de prevención para los trabajadores de planta y de obra.',
  });
}

/** Curso en borrador con un módulo y `n` lecciones de texto. */
async function cursoConLecciones(mundo: Mundo, n: number, codigo?: string): Promise<string> {
  const e = estado(mundo);
  const a = await andina(mundo);
  const curso = await crearCurso(a.maria, { codigo });
  expect(curso.estado, JSON.stringify(curso.cuerpo)).toBe(201);
  e.curso = String(curso.cuerpo.id);
  const modulo = await llamar(a.maria, 'POST', `/cursos/${e.curso}/modulos`, {
    titulo: 'Normativa y responsabilidades',
  });
  expect(modulo.estado).toBe(201);
  e.modulo = (modulo.cuerpo.modulo as { id: string }).id;
  for (let i = 1; i <= n; i++) {
    const l = await llamar(a.maria, 'POST', `/modulos/${e.modulo}/lecciones`, {
      titulo: `Lección ${String(i)}`,
      tipo: 'texto',
      duracion_min: 5,
      contenido_texto: `<p>Contenido de la lección ${String(i)}.</p>`,
    });
    expect(l.estado, JSON.stringify(l.cuerpo)).toBe(201);
    e.lecciones.push((l.cuerpo.leccion as { id: string }).id);
  }
  return e.curso;
}

/** Portada y evaluación final con banco suficiente (los cargan HU-A04/A05; aquí, en la base). */
async function completarParaPublicar(cursoId: string): Promise<void> {
  const curso = await bd().curso.update({
    where: { id: cursoId },
    data: { portada_url: '/muestra/cursos/alt.jpg' },
    include: { banco: true },
  });
  const banco = exigir(curso.banco?.id, 'el banco del curso');
  await bd().evaluacion.create({
    data: { curso_id: cursoId, banco_id: banco, cantidad_sorteo: 2, mostrar_respuestas: false },
  });
  for (let i = 1; i <= 2; i++) {
    await bd().pregunta.create({
      data: {
        banco_id: banco,
        tipo: 'verdadero_falso',
        dificultad: 'facil',
        enunciado: `¿Se usa el arnés sobre 1.8 m? (${String(i)})`,
        origen: 'manual',
      },
    });
  }
}

/** Sube un archivo con el flujo de la API: subida firmada, PUT y confirmación. */
async function subirPorApi(
  adminId: string,
  cursoId: string,
  tipo: string,
  nombre: string,
  mime: string,
  contenido: Buffer,
): Promise<{ pedido: Respuesta; confirmado: Respuesta | null }> {
  const pedido = await llamar(adminId, 'POST', '/recursos/subidas', {
    curso_id: cursoId,
    tipo,
    nombre,
    mime,
    bytes: contenido.length,
  });
  if (pedido.estado !== 201) return { pedido, confirmado: null };
  const subida = pedido.cuerpo.subida as { url: string; encabezados: Record<string, string> };
  const put = await fetch(new URL(subida.url, URL_API), {
    method: 'PUT',
    headers: subida.encabezados,
    body: new Uint8Array(contenido),
  });
  expect(put.status).toBe(204);
  const recurso = pedido.cuerpo.recurso as { id: string };
  return { pedido, confirmado: await llamar(adminId, 'POST', `/recursos/${recurso.id}/confirmar`) };
}

async function abrirEditor(page: Page, mundo: Mundo): Promise<void> {
  const e = estado(mundo);
  const a = await andina(mundo);
  await iniciarSesionEnNavegador(page, a.maria);
  await page.goto(`/admin/cursos/${exigir(e.curso, 'el curso')}`);
  await expect(page.getByRole('link', { name: '← Cursos' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Módulos y lecciones' })).toBeVisible();
}

function formularioLeccion(page: Page): Locator {
  return page.locator('form', {
    has: page.getByRole('heading', { name: /Nueva lección|Editar «/ }),
  });
}

/** Cabecera mínima de una imagen con sus dimensiones (RN-CUR-03 lee solo la cabecera). */
function imagen(tipo: 'png' | 'jpeg' | 'webp' | 'gif', ancho: number, alto: number): Buffer {
  if (tipo === 'jpeg') {
    return Buffer.from([
      0xff,
      0xd8,
      0xff,
      0xc0,
      0x00,
      0x11,
      0x08,
      alto >> 8,
      alto & 0xff,
      ancho >> 8,
      ancho & 0xff,
      0x03,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    ]);
  }
  if (tipo === 'webp') {
    const b = Buffer.alloc(30);
    b.write('RIFF', 0, 'ascii');
    b.write('WEBP', 8, 'ascii');
    b.write('VP8X', 12, 'ascii');
    b.writeUIntLE(ancho - 1, 24, 3);
    b.writeUIntLE(alto - 1, 27, 3);
    return b;
  }
  if (tipo === 'gif') return Buffer.from('GIF89a');
  const b = Buffer.alloc(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(ancho, 16);
  b.writeUInt32BE(alto, 20);
  return b;
}

// ── CP-CUR-01 · Publicar curso incompleto (RN-CUR-02) ───────────────────────

Dado(exacto('un curso sin portada ni evaluación final'), async ({ mundo }) => {
  await cursoConLecciones(mundo, 1);
});

Cuando(exacto('Pulsa «Publicar»'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await abrirEditor(page, mundo);
  const respuesta = page.waitForResponse((r) =>
    r.url().endsWith(`/v1/cursos/${exigir(e.curso, 'el curso')}/publicar`),
  );
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  e.publicar = await respuesta;
});

Entonces(
  exacto('Responde 422 «Para publicar falta: portada, evaluación final.»'),
  async ({ page, mundo }) => {
    const r = exigir(estado(mundo).publicar, 'la respuesta de publicar');
    expect(r.status()).toBe(422);
    expect(((await r.json()) as Respuesta['cuerpo']).error?.mensaje).toBe(
      'Para publicar falta: portada, evaluación final.',
    );
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: 'Para publicar falta: portada, evaluación final.' }),
    ).toBeVisible();
  },
);

Entonces(exacto('El curso sigue en borrador'), async ({ page, mundo }) => {
  const curso = await bd().curso.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).curso, 'el curso') },
  });
  expect(curso.estado).toBe('borrador');
  await expect(page.getByText('BORRADOR', { exact: true })).toBeVisible();
});

// ── CP-CUR-02 · Video demasiado grande (RN-CUR-06) ──────────────────────────

Dado(exacto('el editor de lección de video'), async ({ page, mundo }) => {
  await cursoConLecciones(mundo, 0);
  await abrirEditor(page, mundo);
  await page.getByRole('button', { name: '+ Agregar lección' }).click();
  await expect(formularioLeccion(page).getByLabel('Tipo de lección')).toHaveValue('video');
});

Cuando(exacto('Sube un MP4 de 2.5 GB'), async ({ mundo }) => {
  // La web pide la subida firmada con el tamaño del archivo; un archivo de 2.5 GB no se genera en
  // la prueba: se pide la misma subida a la API.
  const e = estado(mundo);
  const a = await andina(mundo);
  guardar(
    mundo,
    'video',
    await llamar(a.maria, 'POST', '/recursos/subidas', {
      curso_id: exigir(e.curso, 'el curso'),
      tipo: 'video',
      nombre: 'induccion-1080p.mp4',
      mime: 'video/mp4',
      bytes: Math.round(2.5 * 1024 ** 3),
    }),
  );
});

Entonces(exacto('Rechaza con «El archivo supera el máximo de 2048 MB.»'), async ({ mundo }) => {
  const [r] = exigir(estado(mundo).respuestas.video, 'la subida');
  expect(r?.estado).toBe(413);
  expect(r?.cuerpo.error).toMatchObject({
    codigo: 'ARCHIVO_GRANDE',
    mensaje: 'El archivo supera el máximo de 2048 MB.',
  });
  expect(
    await bd().recurso.count({
      where: { s3_key: { contains: `cursos/${exigir(estado(mundo).curso, 'el curso')}/` } },
    }),
  ).toBe(0);
});

// ── CP-CUR-03 · Título repetido o fuera de rango (RN-CUR-01) ────────────────

Dado(exacto('Empresa Andina tiene el curso «Trabajos en altura»'), async ({ mundo }) => {
  const a = await andina(mundo);
  expect((await crearCurso(a.maria, { titulo: 'Trabajos en altura' })).estado).toBe(201);
});

Cuando(exacto('Crea otro curso propio con el título «Trabajos en altura»'), async ({ mundo }) => {
  const a = await andina(mundo);
  guardar(mundo, 'repetido', await crearCurso(a.maria, { titulo: 'Trabajos en altura' }));
});

Cuando(exacto('Crea cursos con títulos de 4 y de 121 caracteres'), async ({ mundo }) => {
  const a = await andina(mundo);
  for (const n of [4, 121])
    guardar(mundo, 'fuera', await crearCurso(a.maria, { titulo: 'x'.repeat(n) }));
});

Cuando(exacto('Crea cursos con títulos de 5 y de 120 caracteres'), async ({ mundo }) => {
  const a = await andina(mundo);
  for (const n of [5, 120])
    guardar(mundo, 'limite', await crearCurso(a.maria, { titulo: 'y'.repeat(n) }));
});

Cuando(exacto('El admin de otra empresa crea «Trabajos en altura»'), async ({ mundo }) => {
  const e = estado(mundo);
  e.otra ??= await crearAndina();
  guardar(mundo, 'otra', await crearCurso(e.otra.maria, { titulo: 'Trabajos en altura' }));
});

Entonces(exacto('El repetido responde 409 «Ya existe un curso con ese título.»'), ({ mundo }) => {
  const [r] = exigir(estado(mundo).respuestas.repetido, 'el curso repetido');
  expect(r?.estado).toBe(409);
  expect(r?.cuerpo.error).toMatchObject({
    codigo: 'CONFLICTO',
    mensaje: 'Ya existe un curso con ese título.',
  });
});

Entonces(exacto('Con 4 y 121 responde 422 VALIDACION'), ({ mundo }) => {
  for (const r of exigir(estado(mundo).respuestas.fuera, 'los títulos fuera de rango')) {
    expect(r.estado).toBe(422);
    expect(r.cuerpo.error?.codigo).toBe('VALIDACION');
    expect(r.cuerpo.error?.fields?.[0]).toMatchObject({
      campo: 'titulo',
      mensaje: 'Ingresa un título de 5 a 120 caracteres.',
    });
  }
});

Entonces(exacto('Con 5 y 120 se crean'), ({ mundo }) => {
  const r = exigir(estado(mundo).respuestas.limite, 'los títulos límite');
  expect(r.map((x) => x.estado)).toEqual([201, 201]);
});

Entonces(exacto('La otra empresa sí puede crearlo'), ({ mundo }) => {
  const [r] = exigir(estado(mundo).respuestas.otra, 'el curso de la otra empresa');
  expect(r?.estado).toBe(201);
});

// ── CP-CUR-04 · Portada (RN-CUR-03) ─────────────────────────────────────────

Dado(exacto('un curso en borrador'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  const curso = await crearCurso(a.maria);
  expect(curso.estado).toBe(201);
  e.curso = String(curso.cuerpo.id);
  e.portadaAntes = (await bd().curso.findUniqueOrThrow({ where: { id: e.curso } })).portada_url;
});

/** Sube la imagen como portada y la asigna al curso: guarda la primera respuesta que falla. */
async function subirPortada(
  mundo: Mundo,
  nombre: string,
  mime: string,
  contenido: Buffer,
  bytesDeclarados?: number,
) {
  const e = estado(mundo);
  const a = await andina(mundo);
  const curso = exigir(e.curso, 'el curso');
  if (bytesDeclarados !== undefined) {
    const pedido = await llamar(a.maria, 'POST', '/recursos/subidas', {
      curso_id: curso,
      tipo: 'portada',
      nombre,
      mime,
      bytes: bytesDeclarados,
    });
    guardar(mundo, 'portadas', pedido);
    return;
  }
  const { pedido, confirmado } = await subirPorApi(
    a.maria,
    curso,
    'portada',
    nombre,
    mime,
    contenido,
  );
  if (confirmado === null) {
    guardar(mundo, 'portadas', pedido);
    return;
  }
  const recurso = pedido.cuerpo.recurso as { id: string };
  guardar(
    mundo,
    'portadas',
    await llamar(a.maria, 'PATCH', `/cursos/${curso}`, { portada_recurso_id: recurso.id }),
  );
}

Cuando(exacto('Sube una portada GIF'), async ({ mundo }) => {
  await subirPortada(mundo, 'portada.gif', 'image/gif', imagen('gif', 1600, 900));
});

Cuando(exacto('Sube un JPG de 1279×720'), async ({ mundo }) => {
  await subirPortada(mundo, 'portada.jpg', 'image/jpeg', imagen('jpeg', 1279, 720));
});

Cuando(exacto('Sube un PNG de 5.1 MB'), async ({ mundo }) => {
  await subirPortada(
    mundo,
    'portada.png',
    'image/png',
    imagen('png', 1600, 900),
    Math.round(5.1 * 1024 * 1024),
  );
});

Cuando(exacto('Sube un WebP de 1600×1200 y 2 MB'), async ({ mundo }) => {
  const contenido = Buffer.concat([imagen('webp', 1600, 1200), Buffer.alloc(2 * 1024 * 1024 - 64)]);
  await subirPortada(mundo, 'portada.webp', 'image/webp', contenido);
});

Entonces(exacto('Las tres primeras responden 422 y el curso no cambia de portada'), ({ mundo }) => {
  const r = exigir(estado(mundo).respuestas.portadas, 'las portadas');
  expect(r.slice(0, 3).map((x) => x.estado)).toEqual([422, 422, 422]);
  expect(r.slice(0, 3).map((x) => x.cuerpo.error?.fields?.[0]?.mensaje)).toEqual([
    'La portada debe ser una imagen JPG, PNG o WebP.',
    'La portada debe medir al menos 1280×720 píxeles.',
    'La portada no puede pesar más de 5 MB.',
  ]);
});

Entonces(exacto('La cuarta se acepta y queda recortada a 16:9'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const r = exigir(e.respuestas.portadas, 'las portadas')[3];
  expect(r?.estado).toBe(200);
  const curso = await bd().curso.findUniqueOrThrow({ where: { id: exigir(e.curso, 'el curso') } });
  expect(curso.portada_url).not.toBe(e.portadaAntes);
  expect(curso.portada_url).toMatch(/^archivo:cursos\/.+portada\.webp$/);
  // El recorte 16:9 es de presentación: la imagen de 4:3 se muestra en un marco 16:9.
  await abrirEditor(page, mundo);
  const portada = page.getByRole('img', { name: /^Portada de / });
  await expect(portada).toBeVisible();
  const caja = exigir((await portada.boundingBox()) ?? undefined, 'el tamaño de la portada');
  expect(caja.width / caja.height).toBeCloseTo(16 / 9, 1);
});

// ── CP-CUR-06 · Nueva versión conserva el avance (RN-CUR-05) ────────────────

Dado(
  exacto(
    'un curso publicado en versión 1 con 10 lecciones y un trabajador en_curso con las lecciones 1 a 4 completadas (40 %)',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const curso = await cursoConLecciones(mundo, 10);
    await completarParaPublicar(curso);
    expect((await llamar(a.maria, 'POST', `/cursos/${curso}/publicar`)).estado).toBe(200);
    const trabajador = await crearUsuario(a.empresa, {
      nombres: 'Carlos',
      paterno: 'Ramos',
      sede: a.sedes.lima,
      puesto: a.puestos.soldador,
    });
    const m = await bd().matricula.create({
      data: {
        empresa_id: a.empresa,
        usuario_id: trabajador,
        curso_id: curso,
        origen: 'admin',
        estado: 'en_curso',
        avance_pct: 40,
        nota_minima: 14,
        version_curso: 1,
      },
    });
    e.matricula = m.id;
    await bd().progresoLeccion.createMany({
      data: e.lecciones.slice(0, 4).map((leccion_id) => ({
        matricula_id: m.id,
        leccion_id,
        estado: 'completada' as const,
        pct_visto: 100,
        completada_en: new Date(),
      })),
    });
  },
);

Cuando(
  exacto('El admin cambia el contenido de la lección 4 y publica el cambio'),
  async ({ page, mundo }) => {
    await abrirEditor(page, mundo);
    await expect(page.getByText(/se crea la versión 2/)).toBeVisible();
    await page.getByRole('button', { name: 'Editar Lección 4' }).click();
    const formulario = formularioLeccion(page);
    await formulario
      .getByLabel('Texto de la lección')
      .fill('<p>Nuevo procedimiento de bloqueo y etiquetado.</p>');
    const respuesta = page.waitForResponse(
      (r) => r.request().method() === 'PATCH' && r.url().includes('/v1/lecciones/'),
    );
    await formulario.getByRole('button', { name: 'Guardar lección' }).click();
    expect((await respuesta).status()).toBe(200);
    await expect(page.getByText(/Se creó la versión 2: 1 matrícula pasó a ella\./)).toBeVisible();
  },
);

Cuando(exacto('El trabajador abre el curso'), async ({ mundo }) => {
  // La versión se aplica al guardar el cambio (P-80, #158): al abrir el curso (HU-T03/T05) el
  // trabajador ya está en ella. Aquí se lee su matrícula.
  const m = await bd().matricula.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).matricula, 'la matrícula') },
  });
  expect(m.estado).toBe('en_curso');
});

Entonces(exacto('curso.version y matricula.version_curso pasan a 2'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(
    (await bd().curso.findUniqueOrThrow({ where: { id: exigir(e.curso, 'el curso') } })).version,
  ).toBe(2);
  expect(
    (await bd().matricula.findUniqueOrThrow({ where: { id: exigir(e.matricula, 'la matrícula') } }))
      .version_curso,
  ).toBe(2);
});

async function progresoDe(mundo: Mundo, indice: number): Promise<string | undefined> {
  const e = estado(mundo);
  const p = await bd().progresoLeccion.findFirst({
    where: { matricula_id: exigir(e.matricula, 'la matrícula'), leccion_id: e.lecciones[indice] },
  });
  return p?.estado;
}

Entonces(exacto('Las lecciones 1 a 3 siguen completadas'), async ({ mundo }) => {
  for (const i of [0, 1, 2]) expect(await progresoDe(mundo, i)).toBe('completada');
});

Entonces(exacto('La lección 4 queda pendiente'), async ({ mundo }) => {
  expect(await progresoDe(mundo, 3)).toBe('pendiente');
});

Entonces(exacto('avance_pct se recalcula a 30'), async ({ mundo }) => {
  const m = await bd().matricula.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).matricula, 'la matrícula') },
  });
  expect(Number(m.avance_pct)).toBe(30);
});

// ── CP-CUR-08 · Código del curso (RN-CUR-08) ────────────────────────────────

Dado(
  exacto('el catálogo general con el curso SST y Empresa Andina con el curso propio AND1'),
  async ({ mundo }) => {
    const a = await andina(mundo);
    // La semilla trae SST en el catálogo general; si la base no la tiene, se crea igual.
    const sst = await bd().curso.findFirst({ where: { empresa_id: null, codigo: 'SST' } });
    if (sst === null) {
      await bd().curso.create({
        data: {
          codigo: 'SST',
          titulo: `Seguridad y Salud en el Trabajo ${randomUUID().slice(0, 6)}`,
          categoria_id: await categoria(),
          descripcion: 'Curso general.',
          portada_url: '',
          duracion_min: 60,
          nivel: 'basico',
          obligatorio: true,
          alto_riesgo: false,
          estado: 'publicado',
          publicado_en: new Date(),
        },
      });
    }
    expect((await crearCurso(a.maria, { codigo: 'AND1' })).estado).toBe(201);
  },
);

Cuando(exacto('Crea cursos con los códigos «S» y «SEGURID»'), async ({ mundo }) => {
  const a = await andina(mundo);
  for (const codigo of ['S', 'SEGURID'])
    guardar(mundo, 'invalidos', await crearCurso(a.maria, { codigo }));
});

Cuando(exacto('Crea un curso con el código «SST» y otro con «AND1»'), async ({ mundo }) => {
  const a = await andina(mundo);
  for (const codigo of ['SST', 'AND1'])
    guardar(mundo, 'repetidos', await crearCurso(a.maria, { codigo }));
});

Cuando(
  exacto('Crea un curso con el código «AND2», lo cambia a «AND3» en borrador y lo publica'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const curso = await cursoConLecciones(mundo, 1, 'AND2');
    guardar(
      mundo,
      'cambio',
      await llamar(a.maria, 'PATCH', `/cursos/${curso}`, { codigo: 'AND3' }),
    );
    await completarParaPublicar(curso);
    guardar(mundo, 'publicar', await llamar(a.maria, 'POST', `/cursos/${curso}/publicar`));
    e.codigo = 'AND3';
  },
);

Cuando(exacto('Intenta cambiar el código del curso publicado'), async ({ mundo }) => {
  const a = await andina(mundo);
  guardar(
    mundo,
    'fijo',
    await llamar(a.maria, 'PATCH', `/cursos/${exigir(estado(mundo).curso, 'el curso')}`, {
      codigo: 'AND4',
    }),
  );
});

Entonces(exacto('«S» y «SEGURID» responden 422 VALIDACION'), ({ mundo }) => {
  for (const r of exigir(estado(mundo).respuestas.invalidos, 'los códigos inválidos')) {
    expect(r.estado).toBe(422);
    expect(r.cuerpo.error?.codigo).toBe('VALIDACION');
    expect(r.cuerpo.error?.fields?.[0]?.campo).toBe('codigo');
  }
});

Entonces(exacto('«SST» y «AND1» responden 409 CONFLICTO'), ({ mundo }) => {
  for (const r of exigir(estado(mundo).respuestas.repetidos, 'los códigos repetidos')) {
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Ya existe un curso con ese código.',
    });
  }
});

Entonces(exacto('En borrador el código se puede cambiar'), ({ mundo }) => {
  const e = estado(mundo);
  const [cambio] = exigir(e.respuestas.cambio, 'el cambio de código');
  expect(cambio?.estado).toBe(200);
  expect(cambio?.cuerpo.codigo).toBe('AND3');
  expect(exigir(e.respuestas.publicar, 'la publicación')[0]?.estado).toBe(200);
});

Entonces(exacto('Publicado, el código no cambia'), async ({ mundo }) => {
  const e = estado(mundo);
  const [r] = exigir(e.respuestas.fijo, 'el cambio en el publicado');
  expect(r?.estado).toBe(409);
  expect(r?.cuerpo.error?.mensaje).toBe('El código no se puede cambiar en un curso publicado.');
  expect(
    (await bd().curso.findUniqueOrThrow({ where: { id: exigir(e.curso, 'el curso') } })).codigo,
  ).toBe(e.codigo);
});

// ── CP-CUR-09 · Texto, enlace y materiales (RN-CUR-09) ──────────────────────

Dado(exacto('el editor de un curso en borrador'), async ({ page, mundo }) => {
  await cursoConLecciones(mundo, 0);
  await abrirEditor(page, mundo);
});

async function nuevaLeccion(page: Page, titulo: string, tipo: string): Promise<Locator> {
  await page.getByRole('button', { name: '+ Agregar lección' }).click();
  const formulario = formularioLeccion(page);
  await formulario.getByLabel('Título de la lección').fill(titulo);
  await formulario.getByLabel('Tipo de lección').selectOption({ label: tipo });
  return formulario;
}

async function guardarLeccion(page: Page, formulario: Locator): Promise<Response> {
  const respuesta = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/v1\/modulos\/[^/]+\/lecciones$/.test(r.url()),
  );
  await formulario.getByRole('button', { name: 'Guardar lección' }).click();
  return respuesta;
}

Cuando(exacto('Guarda una lección de texto con un script incrustado'), async ({ page }) => {
  const f = await nuevaLeccion(page, 'Uso del arnés', 'Texto');
  await f
    .getByLabel('Texto de la lección')
    .fill('<p>Revise el <strong>arnés</strong>.</p><script>alert("robar")</script>');
  expect((await guardarLeccion(page, f)).status()).toBe(201);
  await expect(page.getByText('Agregamos la lección.')).toBeVisible();
});

Cuando(exacto('Guarda una lección de texto de 50,001 caracteres'), async ({ page, mundo }) => {
  const f = await nuevaLeccion(page, 'Texto muy largo', 'Texto');
  await f.getByLabel('Texto de la lección').fill('a'.repeat(50_001));
  guardar(mundo, 'largo', { estado: (await guardarLeccion(page, f)).status(), cuerpo: {} });
  await expect(
    f.getByText('El texto de la lección no puede superar 50,000 caracteres.'),
  ).toBeVisible();
  await f.getByRole('button', { name: 'Cancelar' }).click();
});

Cuando(
  exacto('Guarda una lección de enlace con una dirección http:// y otra con https://'),
  async ({ page, mundo }) => {
    const f = await nuevaLeccion(page, 'Norma SUNAFIL', 'Enlace');
    await f.getByLabel('Enlace').fill('http://www.gob.pe/sunafil');
    guardar(mundo, 'enlaces', { estado: (await guardarLeccion(page, f)).status(), cuerpo: {} });
    await expect(f.getByText('El enlace debe empezar con https://.')).toBeVisible();
    await f.getByLabel('Enlace').fill('https://www.gob.pe/sunafil');
    guardar(mundo, 'enlaces', { estado: (await guardarLeccion(page, f)).status(), cuerpo: {} });
    await expect(page.getByText('Agregamos la lección.')).toBeVisible();
  },
);

Cuando(exacto('Adjunta un PDF como material a una lección de video'), async ({ page }) => {
  const f = await nuevaLeccion(page, 'Inspección del arnés', 'Video');
  const archivos = f.locator('input[type=file]');
  await archivos.first().setInputFiles({
    name: 'arnes.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('....ftypisom video de prueba'),
  });
  await expect(f.getByText('arnes.mp4', { exact: false })).toBeVisible();
  await archivos.last().setInputFiles({
    name: 'ficha-arnes.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 ficha del arnés'),
  });
  await expect(f.getByLabel('Nombre del material 1')).toHaveValue('ficha-arnes');
  expect((await guardarLeccion(page, f)).status()).toBe(201);
  await expect(page.getByText('1 material', { exact: true })).toBeVisible();
});

async function leccionesDelCurso(mundo: Mundo) {
  return bd().leccion.findMany({
    where: { modulo: { curso_id: exigir(estado(mundo).curso, 'el curso') } },
    include: { materiales: { include: { recurso: true } } },
  });
}

Entonces(exacto('El texto se guarda sin el script'), async ({ mundo }) => {
  const texto = (await leccionesDelCurso(mundo)).find((l) => l.titulo === 'Uso del arnés');
  expect(texto?.contenido_texto).toBe('<p>Revise el <strong>arnés</strong>.</p>');
});

Entonces(exacto('La de 50,001 caracteres responde 422'), async ({ mundo }) => {
  expect(exigir(estado(mundo).respuestas.largo, 'el texto largo')[0]?.estado).toBe(422);
  expect((await leccionesDelCurso(mundo)).some((l) => l.titulo === 'Texto muy largo')).toBe(false);
});

Entonces(exacto('La de http:// responde 422 y la de https:// se guarda'), async ({ mundo }) => {
  expect(exigir(estado(mundo).respuestas.enlaces, 'los enlaces').map((r) => r.estado)).toEqual([
    422, 201,
  ]);
  const enlace = (await leccionesDelCurso(mundo)).find((l) => l.titulo === 'Norma SUNAFIL');
  expect(enlace?.url).toBe('https://www.gob.pe/sunafil');
});

Entonces(
  exacto('El PDF aparece en «Materiales» del reproductor y no cambia el avance'),
  async ({ mundo }) => {
    // La lección lleva el material y agregarlo no creó versión (RN-CUR-05: los materiales no cambian
    // el avance). El reproductor (HU-T05, #65) lo lista en «Materiales» con su URL firmada.
    const video = (await leccionesDelCurso(mundo)).find((l) => l.titulo === 'Inspección del arnés');
    expect(video?.tipo).toBe('video');
    expect(video?.materiales.map((m) => [m.nombre, m.recurso.mime])).toEqual([
      ['ficha-arnes', 'application/pdf'],
    ]);
    expect(
      (
        await bd().curso.findUniqueOrThrow({
          where: { id: exigir(estado(mundo).curso, 'el curso') },
        })
      ).version,
    ).toBe(1);
    const a = exigir(estado(mundo).andina, 'la empresa');
    const reproductor = await llamar(a.maria, 'GET', `/lecciones/${video?.id ?? ''}/reproducir`);
    expect(reproductor.estado, JSON.stringify(reproductor.cuerpo)).toBe(200);
    const materiales = reproductor.cuerpo.materiales as {
      nombre: string;
      mime: string;
      url: string;
    }[];
    expect(materiales.map((m) => [m.nombre, m.mime])).toEqual([['ficha-arnes', 'application/pdf']]);
    expect(materiales[0]?.url).toMatch(/\/v1\/archivos-locales\?/);
    expect(await bd().progresoLeccion.count({ where: { leccion_id: video?.id ?? '' } })).toBe(0);
  },
);

// ── CP-CUR-05 · Curso publicado con matrículas activas (RN-CUR-04, P-79) ─────

/** Trabajador de Empresa Andina que ingresa con el login real (#139). */
const trabajadorAndina = (a: Andina, nombres: string, paterno: string) =>
  crearUsuario(a.empresa, {
    nombres,
    paterno,
    sede: a.sedes.lima,
    puesto: a.puestos.soldador,
    email: correoUnico(`${nombres}.${paterno}`.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
  });

Dado(exacto('un curso publicado con 2 matrículas en curso'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  const curso = await cursoConLecciones(mundo, 2);
  await completarParaPublicar(curso);
  expect((await llamar(a.maria, 'POST', `/cursos/${curso}/publicar`)).estado).toBe(200);
  e.matriculas = [];
  for (const [nombres, paterno, avance] of [
    ['Carlos', 'Ramos', 50],
    ['Rosa', 'Huamán', 0],
  ] as const) {
    const usuario = await trabajadorAndina(a, nombres, paterno);
    const m = await bd().matricula.create({
      data: {
        empresa_id: a.empresa,
        usuario_id: usuario,
        curso_id: curso,
        origen: 'admin',
        estado: 'en_curso',
        avance_pct: avance,
        nota_minima: 14,
        version_curso: 1,
        iniciado_en: new Date(),
      },
    });
    if (avance > 0) {
      await bd().progresoLeccion.create({
        data: {
          matricula_id: m.id,
          leccion_id: exigir(e.lecciones[0], 'la lección 1'),
          estado: 'completada',
          pct_visto: 100,
          completada_en: new Date(),
        },
      });
    }
    e.matriculas.push({ id: m.id, usuario, avance });
  }
});

Cuando(exacto('Intenta eliminarlo'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  // La pantalla no ofrece «Eliminar» en un curso publicado: solo «Archivar» (P-79, #157).
  await abrirEditor(page, mundo);
  await expect(page.getByText('PUBLICADO', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Archivar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Eliminar', exact: true })).toHaveCount(0);
  guardar(
    mundo,
    'eliminar',
    await llamar(a.maria, 'DELETE', `/cursos/${exigir(e.curso, 'el curso')}`),
  );
});

Cuando(exacto('Lo archiva'), async ({ page, mundo }) => {
  page.once('dialog', (d) => {
    expect(d.message()).toContain('No admitirá matrículas nuevas');
    void d.accept();
  });
  const respuesta = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/archivar'),
  );
  await page.getByRole('button', { name: 'Archivar' }).click();
  const r = await respuesta;
  guardar(mundo, 'archivar', {
    estado: r.status(),
    cuerpo: (await r.json()) as Respuesta['cuerpo'],
  });
  await expect(page.getByText('El curso quedó archivado.')).toBeVisible();
});

Cuando(exacto('Intenta matricular a otro trabajador'), async ({ page, mundo }) => {
  // La admin matricula con POST /matriculas (T-26, #233; propuesta de P-82, #160): en un curso
  // archivado la pestaña Matriculados ya no ofrece «Matricular trabajadores» y la API responde 409
  // (RN-CUR-04). La autoinscripción (POST /me/matriculas, HU-T03) también se rechaza.
  const a = await andina(mundo);
  const curso = exigir(estado(mundo).curso, 'el curso');
  const otro = await trabajadorAndina(a, 'Elena', 'Ccori');
  await page.goto(`/admin/cursos/${curso}/matriculados`);
  await expect(page.getByRole('heading', { name: /^Matriculados: / })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Matricular trabajadores' })).toHaveCount(0);
  // De vuelta al editor, donde el «Entonces» comprueba el estado archivado.
  await page.goto(`/admin/cursos/${curso}`);
  await expect(page.getByRole('heading', { name: 'Módulos y lecciones' })).toBeVisible();
  guardar(
    mundo,
    'matricula',
    await llamar(a.maria, 'POST', '/matriculas', { curso_id: curso, usuario_ids: [otro] }),
  );
  guardar(mundo, 'matricula', await llamar(otro, 'POST', '/me/matriculas', { curso_id: curso }));
  expect(await bd().matricula.count({ where: { usuario_id: otro, curso_id: curso } })).toBe(0);
});

Cuando(exacto('Un trabajador ya matriculado continúa sus lecciones'), async ({ mundo }) => {
  const e = estado(mundo);
  const rosa = exigir(e.matriculas?.[1], 'la matrícula de Rosa');
  const leccion = exigir(e.lecciones[0], 'la lección 1');
  const abre = await llamar(rosa.usuario, 'GET', `/lecciones/${leccion}/reproducir`);
  expect(abre.estado, JSON.stringify(abre.cuerpo)).toBe(200);
  guardar(
    mundo,
    'progreso',
    await llamar(rosa.usuario, 'PUT', `/matriculas/${rosa.id}/lecciones/${leccion}/progreso`, {
      al_final: true,
    }),
  );
});

Entonces(exacto('Eliminar responde 409 y el curso se conserva'), async ({ mundo }) => {
  const e = estado(mundo);
  const [r] = exigir(e.respuestas.eliminar, 'la respuesta de eliminar');
  expect(r?.estado).toBe(409);
  expect(r?.cuerpo.error).toMatchObject({
    codigo: 'CONFLICTO',
    mensaje: 'El curso tiene matrículas activas. Archívalo en lugar de eliminarlo.',
  });
  const curso = await bd().curso.findUniqueOrThrow({ where: { id: exigir(e.curso, 'el curso') } });
  expect(curso.eliminado_en).toBeNull();
});

Entonces(exacto('Archivar lo deja en estado archivado'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const [r] = exigir(e.respuestas.archivar, 'la respuesta de archivar');
  expect(r?.estado).toBe(200);
  expect(r?.cuerpo.estado).toBe('archivado');
  const curso = await bd().curso.findUniqueOrThrow({ where: { id: exigir(e.curso, 'el curso') } });
  expect(curso.estado).toBe('archivado');
  await expect(page.getByText('ARCHIVADO', { exact: true })).toBeVisible();
  // Con matrículas activas tampoco se ofrece «Eliminar» en el curso archivado.
  await expect(page.getByRole('button', { name: 'Eliminar', exact: true })).toHaveCount(0);
});

Entonces(exacto('La matrícula nueva se rechaza con 409'), ({ mundo }) => {
  const respuestas = exigir(estado(mundo).respuestas.matricula, 'las respuestas de la matrícula');
  // La de la admin (POST /matriculas) y la autoinscripción (POST /me/matriculas).
  expect(respuestas).toHaveLength(2);
  for (const r of respuestas) {
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'Este curso está archivado y no admite matrículas nuevas.',
    });
  }
});

Entonces(exacto('Las 2 matrículas siguen activas y guardan avance'), async ({ mundo }) => {
  const e = estado(mundo);
  const [progreso] = exigir(e.respuestas.progreso, 'la respuesta del avance');
  expect(progreso?.estado, JSON.stringify(progreso?.cuerpo)).toBe(200);
  expect(progreso?.cuerpo).toMatchObject({ estado: 'completada', matricula: { avance_pct: 50 } });
  const filas = await bd().matricula.findMany({
    where: { id: { in: exigir(e.matriculas, 'las matrículas').map((m) => m.id) } },
    select: { estado: true, avance_pct: true },
  });
  expect(filas.map((m) => [m.estado, Number(m.avance_pct)]).sort()).toEqual([
    ['en_curso', 50],
    ['en_curso', 50],
  ]);
});

// ── CP-CUR-10 · Una nueva versión no afecta a quien ya terminó (RN-CUR-05) ────
// La parte del certificado («El certificado del aprobado no cambia») llegó con HU-T08 (#70).

interface Terminadas {
  completado: { id: string; usuario: string };
  aprobado: { id: string; usuario: string };
  desaprobado: { id: string; usuario: string };
  antes: Record<string, { estado: string; avance: number; version: number }>;
  certificado: Record<string, unknown>;
}

const terminadas = (mundo: Mundo): Terminadas =>
  exigir(mundo.terminadas as Terminadas | undefined, 'las matrículas terminadas');

async function filaCertificado(id: string): Promise<Record<string, unknown>> {
  const c = await bd().certificado.findUniqueOrThrow({ where: { id } });
  return {
    id: c.id,
    codigo: c.codigo,
    matricula_id: c.matricula_id,
    nota: Number(c.nota),
    emitido_en: c.emitido_en.toISOString(),
    vence_en: c.vence_en.toISOString(),
    estado: c.estado,
    pdf_key: c.pdf_key,
    hash_verificacion: c.hash_verificacion,
  };
}

Dado(
  exacto('un curso en versión 1 con una matrícula completado, una aprobado y una desaprobado'),
  async ({ mundo }) => {
    const a = await andina(mundo);
    const curso = await cursoConLecciones(mundo, 2);
    await completarParaPublicar(curso);
    // Las preguntas del banco con sus alternativas, para que la completada pueda rendir.
    for (const p of await bd().pregunta.findMany({ where: { banco: { curso_id: curso } } })) {
      await bd().pregunta.update({
        where: { id: p.id },
        data: {
          alternativas: {
            create: [
              { letra: 'A', texto: 'Verdadero', es_correcta: true },
              { letra: 'B', texto: 'Falso', es_correcta: false },
            ],
          },
        },
      });
    }
    expect((await llamar(a.maria, 'POST', `/cursos/${curso}/publicar`)).estado).toBe(200);
    const crear = async (nombres: string, estadoM: 'completado' | 'aprobado' | 'desaprobado') => {
      const usuario = await crearUsuario(a.empresa, {
        nombres,
        paterno: 'Ramos',
        sede: a.sedes.lima,
        email: correoUnico(nombres.toLowerCase()),
        verificado: true,
        clave: CLAVE_E2E,
      });
      const m = await bd().matricula.create({
        data: {
          empresa_id: a.empresa,
          usuario_id: usuario,
          curso_id: curso,
          origen: 'admin',
          estado: estadoM,
          avance_pct: 100,
          nota_final: estadoM === 'aprobado' ? 16 : estadoM === 'desaprobado' ? 10 : null,
          nota_minima: 14,
          version_curso: 1,
        },
      });
      return { id: m.id, usuario };
    };
    const t = {
      completado: await crear('Carlos', 'completado'),
      aprobado: await crear('Norma', 'aprobado'),
      desaprobado: await crear('Luis', 'desaprobado'),
    };
    const cert = await certificar(t.aprobado.id, 'vigente');
    const antes: Terminadas['antes'] = {};
    for (const [clave, m] of Object.entries(t)) {
      const fila = await bd().matricula.findUniqueOrThrow({ where: { id: m.id } });
      antes[clave] = {
        estado: fila.estado,
        avance: Number(fila.avance_pct),
        version: fila.version_curso,
      };
    }
    expect((await bd().curso.findUniqueOrThrow({ where: { id: curso } })).version).toBe(1);
    mundo.terminadas = { ...t, antes, certificado: await filaCertificado(cert) };
  },
);

Cuando(exacto('Cambia una lección, agrega otra y publica la versión 2'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  const cambio = await llamar(
    a.maria,
    'PATCH',
    `/lecciones/${exigir(e.lecciones[0], 'la lección')}`,
    {
      contenido_texto: '<p>Nuevo procedimiento de bloqueo y etiquetado.</p>',
    },
  );
  expect(cambio.estado, JSON.stringify(cambio.cuerpo)).toBe(200);
  const nueva = await llamar(
    a.maria,
    'POST',
    `/modulos/${exigir(e.modulo, 'el módulo')}/lecciones`,
    {
      titulo: 'Lección 3',
      tipo: 'texto',
      duracion_min: 5,
      contenido_texto: '<p>Uso del candado personal.</p>',
    },
  );
  expect(nueva.estado, JSON.stringify(nueva.cuerpo)).toBe(201);
  const curso = await bd().curso.findUniqueOrThrow({ where: { id: exigir(e.curso, 'el curso') } });
  expect(curso.version).toBeGreaterThanOrEqual(2);
});

Entonces(
  exacto('Las 3 matrículas conservan su estado, su avance y la versión 1'),
  async ({ mundo }) => {
    const t = terminadas(mundo);
    for (const clave of ['completado', 'aprobado', 'desaprobado'] as const) {
      const fila = await bd().matricula.findUniqueOrThrow({ where: { id: t[clave].id } });
      expect({
        estado: fila.estado,
        avance: Number(fila.avance_pct),
        version: fila.version_curso,
      }).toEqual(t.antes[clave]);
      expect(fila.version_curso).toBe(1);
    }
  },
);

Entonces(exacto('La completada puede rendir su evaluación'), async ({ mundo }) => {
  const t = terminadas(mundo);
  const r = await llamar(t.completado.usuario, 'POST', `/matriculas/${t.completado.id}/intentos`);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
});

Entonces(exacto('El certificado del aprobado no cambia'), async ({ mundo }) => {
  const t = terminadas(mundo);
  expect(await filaCertificado(String(t.certificado.id))).toEqual(t.certificado);
  expect(await bd().certificado.count({ where: { usuario_id: t.aprobado.usuario } })).toBe(1);
  // Y el trabajador lo sigue viendo y descargando en Mis certificados.
  const lista = await llamar(t.aprobado.usuario, 'GET', '/me/certificados');
  expect((lista.cuerpo.datos as { codigo: string; descargable: boolean }[])[0]).toMatchObject({
    codigo: t.certificado.codigo,
    descargable: true,
  });
});

// ── CP-CUR-14 · Paquete SCORM inválido o demasiado grande (RN-CUR-06, RN-CUR-10; T-53 #372) ───

/** jszip se carga al usarse (ver `excel()` en datos.ts: el cargador ESM de los pasos). */
const jszip = (): typeof JSZip => createRequire(import.meta.url)('jszip') as typeof JSZip;

async function zipDe(archivos: Record<string, string | Buffer>): Promise<Buffer> {
  const z = new (jszip())();
  for (const [nombre, contenido] of Object.entries(archivos)) {
    // Lo binario va sin comprimir, así el ZIP pesa lo que se quiere probar.
    z.file(nombre, contenido, typeof contenido === 'string' ? {} : { compression: 'STORE' });
  }
  return z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

const MANIFIESTO_SCORM_12 = `<?xml version="1.0"?>
<manifest identifier="altura" xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>
  <organizations default="org"><organization identifier="org"><title>Trabajos en altura</title>
    <item identifier="i1" identifierref="r1"><title>Inicio</title></item></organization></organizations>
  <resources><resource identifier="r1" type="webcontent" adlcp:scormtype="sco" href="contenido/index.html"/></resources>
</manifest>`;

const MENSAJE_SCORM_NO_LISTO = 'El paquete SCORM no está listo: revisa su estado en el editor.';

interface IntentoScorm {
  /** Lo que muestra el editor tras procesar el paquete. */
  estado: string;
  motivo: string | null;
  /** Error al guardar la lección con ese paquete (null si se guardó). */
  alGuardar: string | null;
  recurso: string;
}

function intentosScorm(mundo: Mundo): Record<string, IntentoScorm> {
  mundo.intentosScorm ??= {};
  return mundo.intentosScorm as Record<string, IntentoScorm>;
}

Dado(exacto('el editor de una lección SCORM en un curso en borrador'), async ({ page, mundo }) => {
  await cursoConLecciones(mundo, 0);
  await abrirEditor(page, mundo);
  await nuevaLeccion(page, 'Simulación de rescate', 'SCORM');
  await expect(
    formularioLeccion(page).getByText(
      'ZIP SCORM 1.2 o 2004 de hasta 500 MB, con imsmanifest.xml en la raíz.',
    ),
  ).toBeVisible();
});

Cuando(exacto('Sube un ZIP de 510 MB'), async ({ mundo }) => {
  // Como en CP-CUR-02: la web pide la subida firmada con el tamaño del archivo; un ZIP de 510 MB no
  // se genera en la prueba, se pide la misma subida a la API.
  const a = await andina(mundo);
  guardar(
    mundo,
    'scorm',
    await llamar(a.maria, 'POST', '/recursos/subidas', {
      curso_id: exigir(estado(mundo).curso, 'el curso'),
      tipo: 'scorm',
      nombre: 'curso-completo.zip',
      mime: 'application/zip',
      bytes: 510 * 1024 * 1024,
    }),
  );
});

/**
 * Sube el ZIP en el editor, espera a que la cola lo procese y trata de guardar la lección con él.
 * Guarda lo que mostró el editor.
 */
async function subirScorm(page: Page, mundo: Mundo, nombre: string, contenido: Buffer) {
  const f = formularioLeccion(page);
  const registrado = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/v1\/scorm$/.test(r.url()),
  );
  await f
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: nombre, mimeType: 'application/zip', buffer: contenido });
  const registro = await registrado;
  expect(registro.status()).toBe(201);
  const recurso = ((await registro.json()) as { id: string }).id;
  // La cola procesa el paquete; el editor consulta su estado hasta que termina (RN-CUR-10).
  await expect
    .poll(
      async () =>
        (await bd().paqueteScorm.findFirst({ where: { recurso_id: recurso } }))?.estado ??
        'procesando',
      { timeout: 30_000 },
    )
    .not.toBe('procesando');
  const paquete = await bd().paqueteScorm.findFirstOrThrow({ where: { recurso_id: recurso } });
  await expect(f.getByText(nombre, { exact: true })).toBeVisible();
  const estadoPaquete = f.getByRole('status').filter({
    hasText: paquete.estado === 'listo' ? /SCORM .* listo/ : 'El paquete tiene errores',
  });
  await expect(estadoPaquete).toBeVisible({ timeout: 15_000 });
  const textoEstado = (await estadoPaquete.textContent())?.replace(/^\s*·\s*/, '').trim() ?? '';
  const alerta = f.getByRole('alert').filter({ hasText: /^Motivo/ });
  if (paquete.estado === 'error') await expect(alerta).toContainText(paquete.error ?? '');
  const motivo =
    (await alerta.count()) > 0
      ? ((await alerta.textContent()) ?? '').replace(/^Motivo/, '').trim()
      : null;
  const r = await guardarLeccion(page, f);
  let alGuardar: string | null = null;
  if (r.status() !== 201) {
    await expect(f.getByText(MENSAJE_SCORM_NO_LISTO)).toBeVisible();
    alGuardar = MENSAJE_SCORM_NO_LISTO;
  } else {
    await expect(page.getByText('Agregamos la lección.')).toBeVisible();
  }
  intentosScorm(mundo)[nombre] = { estado: textoEstado, motivo, alGuardar, recurso };
}

Cuando(exacto('Sube un ZIP sin imsmanifest.xml'), async ({ page, mundo }) => {
  await subirScorm(page, mundo, 'sin-manifiesto.zip', await zipDe({ 'index.html': '<p>Hola</p>' }));
});

Cuando(
  exacto('Sube un paquete xAPI (tincan.xml, sin imsmanifest.xml)'),
  async ({ page, mundo }) => {
    await subirScorm(
      page,
      mundo,
      'xapi.zip',
      await zipDe({ 'tincan.xml': '<tincan/>', 'index.html': '<p>xAPI</p>' }),
    );
  },
);

Cuando(exacto('Sube un ZIP SCORM 1.2 válido de 20 MB'), async ({ page, mundo }) => {
  const contenido = await zipDe({
    'imsmanifest.xml': MANIFIESTO_SCORM_12,
    'contenido/index.html': '<h1>Trabajos en altura</h1>',
    // Video del paquete: bytes al azar, que no se comprimen.
    'contenido/video.bin': randomBytes(20 * 1024 * 1024 - 4096),
  });
  expect(contenido.length).toBeGreaterThan(19.9 * 1024 * 1024);
  expect(contenido.length).toBeLessThanOrEqual(20 * 1024 * 1024);
  await subirScorm(page, mundo, 'altura-scorm12.zip', contenido);
});

Entonces(
  exacto('El de 510 MB se rechaza con «El archivo supera el máximo de 500 MB.»'),
  async ({ mundo }) => {
    const [r] = exigir(estado(mundo).respuestas.scorm, 'la subida');
    expect(r?.estado).toBe(413);
    expect(r?.cuerpo.error).toMatchObject({
      codigo: 'ARCHIVO_GRANDE',
      mensaje: 'El archivo supera el máximo de 500 MB.',
    });
    expect(await bd().recurso.count({ where: { nombre: 'curso-completo.zip' } })).toBe(0);
  },
);

Entonces(
  exacto(
    'El ZIP sin manifiesto y el xAPI quedan en estado error, con el motivo visible en el editor, y no se pueden usar en la lección',
  ),
  async ({ mundo }) => {
    const intentos = intentosScorm(mundo);
    const esperado: Record<string, string> = {
      'sin-manifiesto.zip': 'El paquete no tiene imsmanifest.xml en la raíz del ZIP.',
      'xapi.zip': 'El paquete es xAPI (Tin Can) o cmi5: solo se admiten SCORM 1.2 y 2004.',
    };
    for (const [nombre, motivo] of Object.entries(esperado)) {
      const i = exigir(intentos[nombre], `el intento con ${nombre}`);
      expect(i.estado).toBe('El paquete tiene errores');
      expect(i.motivo).toBe(motivo);
      expect(i.alGuardar).toBe(MENSAJE_SCORM_NO_LISTO);
      const paquete = await bd().paqueteScorm.findFirstOrThrow({
        where: { recurso_id: i.recurso },
      });
      expect(paquete).toMatchObject({ estado: 'error', error: motivo });
      expect(await bd().leccion.count({ where: { recurso_id: i.recurso } })).toBe(0);
    }
  },
);

Entonces(
  exacto('El SCORM 1.2 queda listo, con su versión y su punto de entrada'),
  async ({ mundo }) => {
    const i = exigir(intentosScorm(mundo)['altura-scorm12.zip'], 'el SCORM 1.2');
    expect(i.estado).toBe('SCORM 1.2 listo');
    expect(i.motivo).toBeNull();
    expect(i.alGuardar).toBeNull();
    const paquete = await bd().paqueteScorm.findFirstOrThrow({ where: { recurso_id: i.recurso } });
    expect(paquete).toMatchObject({
      estado: 'listo',
      version_scorm: 'v1_2',
      punto_entrada: 'contenido/index.html',
      error: null,
    });
    const leccion = await bd().leccion.findFirstOrThrow({ where: { recurso_id: i.recurso } });
    expect(leccion).toMatchObject({ tipo: 'scorm', titulo: 'Simulación de rescate' });
  },
);
