import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Comunidad, Publicacion } from '../../../lib/comunidades';
import {
  extracto,
  fechaProximoEvento,
  insigniasRecientes,
  novedadesRecientes,
  proximoEvento,
} from '../../../lib/inicio';
import type { InsigniaLogros, Logros } from '../../../lib/logros';
import type * as Sesion from '../../../lib/sesion';
import { avanceDelNivel, BloquesInicio } from './bloques-inicio';

// T-73 (#418; DF §4.2, decisión #155; P-175 #425): novedades y próximo evento de sus comunidades y
// bloque de logros en Inicio. CP-INI-01 (bloques con datos) y CP-INI-02 (vacíos con «Ver comunidades»).

const AHORA = new Date('2026-12-17T15:00:00Z');

const comunidad = (id: string, nombre: string): Comunidad => ({
  id,
  nombre,
  descripcion: null,
  tipo: 'tema',
  sede: null,
  curso: null,
  abierta: true,
  estado: 'activa',
  archivada_en: null,
  miembros: 10,
  sin_responder: 0,
  soy_miembro: true,
  modero: false,
  moderadores: [],
  tipos_permitidos: ['pregunta', 'practica'],
});

const SST = comunidad('00000000-0000-4000-8000-0000000000c1', 'Seguridad y Salud');
const ALTURA = comunidad('00000000-0000-4000-8000-0000000000c2', 'Trabajos en altura');

let secuencia = 0;
function pub(datos: Partial<Publicacion> & Pick<Publicacion, 'tipo' | 'texto' | 'creado_en'>) {
  secuencia += 1;
  const base: Publicacion = {
    id: `00000000-0000-4000-8000-${String(secuencia).padStart(12, '0')}`,
    comunidad_id: SST.id,
    autor: { id: 'a', nombre: 'Rosa Delgado', iniciales: 'RD', distintivo: null },
    estado: 'publicada',
    imagen_url: null,
    curso: null,
    resuelta: false,
    mejor_respuesta_id: null,
    utiles: 0,
    marque_util: false,
    total_comentarios: 0,
    comentarios: [],
    encuesta: null,
    evento: null,
    anuncio: null,
    propia: false,
    puede_eliminar: false,
    puede_reportar: true,
    reportada: false,
    ...datos,
  };
  return base;
}

const evento = (
  fecha: string,
  extra: Partial<NonNullable<Publicacion['evento']>> = {},
  datos: Partial<Publicacion> = {},
) =>
  pub({
    tipo: 'evento',
    texto: `Taller presencial ${fecha}`,
    creado_en: '2026-12-10T15:00:00Z',
    evento: {
      fecha,
      lugar: 'Planta Lima',
      cupos: null,
      inscritos: 0,
      asistire: false,
      pasado: false,
      ...extra,
    },
    ...datos,
  });

const insignia = (clave: string, nombre: string, obtenida_en: string | null): InsigniaLogros => ({
  clave,
  nombre,
  descripcion: '',
  obtenida: obtenida_en !== null,
  obtenida_en,
});

const logros = (datos: Partial<Logros> = {}): Logros => ({
  puntos: 1250,
  nivel: { numero: 4, nombre: 'Prevencionista', desde: 1200 },
  siguiente_nivel: { numero: 5, nombre: 'Líder en prevención', desde: 1600 },
  faltan: 350,
  racha_semanas: 2,
  insignias: [
    insignia('primer_certificado', 'Primer certificado', '2026-11-02T15:00:00Z'),
    insignia('a_la_primera', 'A la primera', '2026-12-01T15:00:00Z'),
    insignia('mentor', 'Mentor', null),
    insignia('maratonista', 'Maratonista', '2026-10-01T15:00:00Z'),
    insignia('al_dia', 'Al día', '2026-12-10T15:00:00Z'),
  ],
  insignias_obtenidas: 4,
  insignias_total: 9,
  movimientos: [],
  ...datos,
});

const json = (estado: number, cuerpo: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), {
      status: estado,
      headers: { 'content-type': 'application/json' },
    }),
  );

const feed = (c: Comunidad, datos: Publicacion[]) => ({
  comunidad: c,
  datos,
  total: datos.length,
  page: 1,
  por_pagina: 20,
  conteos: {},
});

/** API falsa por ruta exacta (sin el prefijo /v1 y sin la consulta). */
function api(rutas: {
  comunidades: Comunidad[];
  publicaciones?: Record<string, Publicacion[]>;
  eventos?: Record<string, Publicacion[]>;
  logros?: Logros | number;
  asistencia?: (metodo: string) => [number, unknown];
}) {
  const espia = vi.fn((entrada: RequestInfo | URL, init?: RequestInit) => {
    const texto =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const url = new URL(texto, 'http://web');
    const ruta = url.pathname.replace(/^\/v1/, '');
    if (ruta === '/auth/refresh')
      return json(200, { access_token: 'x', expires_in: 900, portal: 'trabajador' });
    if (ruta === '/comunidades') return json(200, { datos: rutas.comunidades });
    const enFeed = /^\/comunidades\/([^/]+)\/publicaciones$/.exec(ruta);
    if (enFeed) {
      const c = rutas.comunidades.find((x) => x.id === enFeed[1]) ?? SST;
      const lista =
        url.searchParams.get('tipo') === 'evento'
          ? (rutas.eventos?.[c.id] ?? [])
          : (rutas.publicaciones?.[c.id] ?? []);
      return json(200, feed(c, lista));
    }
    if (ruta === '/me/logros') {
      if (typeof rutas.logros === 'number')
        return json(rutas.logros, { error: { codigo: 'SIN_PERMISO', mensaje: 'No.' } });
      return json(200, rutas.logros ?? logros());
    }
    if (/^\/publicaciones\/[^/]+\/asistencia$/.test(ruta) && rutas.asistencia) {
      const [estado, cuerpo] = rutas.asistencia(init?.method ?? 'GET');
      return json(estado, cuerpo);
    }
    return json(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No existe.' } });
  });
  vi.stubGlobal('fetch', espia);
  return espia;
}

vi.mock('../../../lib/sesion', async (original) => {
  const real = await original<typeof Sesion>();
  return { ...real, tokenVigente: () => Promise.resolve({ token: 't', tokens: {} }) };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Selección de Inicio (T-73 #418, P-175 #425)', () => {
  it('CP-INI-01: novedades: las 3 más recientes de todas sus comunidades, sin lo oculto', () => {
    const a = pub({ tipo: 'pregunta', texto: 'A', creado_en: '2026-12-17T10:00:00Z' });
    const b = pub({ tipo: 'practica', texto: 'B', creado_en: '2026-12-16T10:00:00Z' });
    const c = pub({ tipo: 'anuncio', texto: 'C', creado_en: '2026-12-17T12:00:00Z' });
    const d = pub({ tipo: 'anuncio', texto: 'D', creado_en: '2026-12-15T12:00:00Z' });
    const oculta = pub({
      tipo: 'pregunta',
      texto: 'O',
      creado_en: '2026-12-17T14:00:00Z',
      estado: 'oculta',
    });
    const r = novedadesRecientes([
      { comunidad: SST, datos: [oculta, a, b] },
      { comunidad: ALTURA, datos: [c, d] },
    ]);
    expect(r.map((n) => n.publicacion.texto)).toEqual(['C', 'A', 'B']);
    expect(r[0]?.comunidad.nombre).toBe('Trabajos en altura');
  });

  it('CP-INI-01 · RN-COM-05: el próximo evento es el no pasado más cercano de sus comunidades', () => {
    const lejano = evento('2027-01-20T15:00:00Z');
    const cercano = evento('2026-12-22T15:00:00Z');
    const pasado = evento('2026-12-10T15:00:00Z', { pasado: true });
    const vencidoHoy = evento('2026-12-17T14:00:00Z');
    const oculto = evento('2026-12-18T15:00:00Z', {}, { estado: 'oculta' });
    const r = proximoEvento(
      [
        { comunidad: SST, datos: [lejano, pasado, oculto] },
        { comunidad: ALTURA, datos: [cercano, vencidoHoy] },
      ],
      AHORA,
    );
    expect(r?.publicacion.id).toBe(cercano.id);
    expect(r?.comunidad.nombre).toBe('Trabajos en altura');
    expect(proximoEvento([{ comunidad: SST, datos: [pasado] }], AHORA)).toBeNull();
  });

  it('CP-INI-01: las 3 insignias obtenidas más recientes', () => {
    expect(insigniasRecientes(logros().insignias).map((i) => i.nombre)).toEqual([
      'Al día',
      'A la primera',
      'Primer certificado',
    ]);
  });

  it('extracto de 120 caracteres y fecha del evento en hora de Lima', () => {
    expect(extracto('  corto\n texto ')).toBe('corto texto');
    const largo = extracto('a'.repeat(200));
    expect(largo).toHaveLength(120);
    expect(largo.endsWith('…')).toBe(true);
    // 15:00 UTC es 10:00 en Lima (UTC−5).
    expect(fechaProximoEvento('2026-12-24T15:00:00Z')).toBe('Jueves 24 de diciembre · 10:00');
    // 03:00 UTC del 18 todavía es el 17 en Lima.
    expect(fechaProximoEvento('2026-12-18T03:00:00Z')).toBe('Jueves 17 de diciembre · 22:00');
  });
});

describe('Columna de Inicio (T-73 #418)', () => {
  it('CP-INI-01: muestra el próximo evento con «Asistiré», las novedades y los logros', async () => {
    const proximo = evento('2026-12-24T15:00:00Z', { cupos: 20, inscritos: 3 });
    let asistire = false;
    const espia = api({
      comunidades: [SST, ALTURA],
      publicaciones: {
        [SST.id]: [
          pub({
            tipo: 'anuncio',
            texto: 'Recuerden la charla de 5 minutos',
            creado_en: '2026-12-17T13:00:00Z',
          }),
        ],
        [ALTURA.id]: [
          pub({
            tipo: 'pregunta',
            texto: '¿Cada cuánto se cambia la línea de vida?',
            creado_en: '2026-12-17T10:00:00Z',
            autor: { id: 'j', nombre: 'Jorge Quispe', iniciales: 'JQ', distintivo: null },
          }),
        ],
      },
      eventos: { [SST.id]: [proximo] },
      asistencia: (metodo) => {
        asistire = metodo === 'POST';
        return [200, { ok: true }];
      },
    });
    render(<BloquesInicio usuarioId="u1" ahora={AHORA} />);

    const bloqueEvento = await screen.findByRole('region', { name: 'Próximo evento' });
    await within(bloqueEvento).findByText(proximo.texto);
    expect(
      within(bloqueEvento).getByText('Jueves 24 de diciembre · 10:00 · Planta Lima'),
    ).toBeTruthy();
    expect(within(bloqueEvento).getByText('Seguridad y Salud · 3 de 20 inscritos')).toBeTruthy();

    const novedades = screen.getByRole('region', { name: 'Novedades de tus comunidades' });
    const items = await within(novedades).findAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining('Rosa Delgado publicó en Seguridad y Salud: «Recuerden la charla'),
      expect.stringContaining('Jorge Quispe preguntó en Trabajos en altura: «¿Cada cuánto'),
    ]);
    const enlace = within(items[0] as HTMLElement).getByRole('link');
    expect(enlace.getAttribute('href')).toContain(`comunidad=${SST.id}`);
    expect(within(novedades).getByRole('link', { name: 'Ver comunidades' })).toBeTruthy();

    const bloqueLogros = await screen.findByRole('region', { name: 'Tus logros' });
    await within(bloqueLogros).findByText('Nivel 4 · Prevencionista');
    expect(
      within(bloqueLogros).getByText('1,250 puntos · 350 pts para alcanzar el Nivel 5'),
    ).toBeTruthy();
    const recientes = within(bloqueLogros).getByRole('list', { name: 'Insignias recientes' });
    expect(within(recientes).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(bloqueLogros).getByRole('link', { name: 'Ver mis logros' }).getAttribute('href'),
    ).toBe('/logros');

    // «Asistiré» (RN-COM-05): POST /publicaciones/{id}/asistencia y luego «✓ Asistirás» y «Cancelar».
    const datosEvento = proximo.evento;
    if (datosEvento === null) throw new Error('El evento no tiene datos.');
    proximo.evento = { ...datosEvento, asistire: true, inscritos: 4 };
    fireEvent.click(within(bloqueEvento).getByRole('button', { name: 'Asistiré' }));
    await within(bloqueEvento).findByText('✓ Asistirás');
    expect(asistire).toBe(true);
    const llamadas = espia.mock.calls.map(
      ([u, i]) =>
        `${i?.method ?? 'GET'} ${typeof u === 'string' ? u : u instanceof URL ? u.href : u.url}`,
    );
    expect(llamadas).toContain(`POST /v1/publicaciones/${proximo.id}/asistencia`);
    proximo.evento = { ...datosEvento, asistire: false, inscritos: 3 };
    fireEvent.click(within(bloqueEvento).getByRole('button', { name: 'Cancelar' }));
    await within(bloqueEvento).findByRole('button', { name: 'Asistiré' });
    expect(asistire).toBe(false);
  });

  it('CP-INI-01 · RN-COM-05: con los cupos llenos no ofrece «Asistiré» y muestra el 409 de la API', async () => {
    const lleno = evento('2026-12-24T15:00:00Z', { cupos: 2, inscritos: 2 });
    api({ comunidades: [SST], eventos: { [SST.id]: [lleno] } });
    render(<BloquesInicio usuarioId="u1" ahora={AHORA} />);
    const bloque = await screen.findByRole('region', { name: 'Próximo evento' });
    await within(bloque).findByText('No quedan cupos.');
    expect(within(bloque).queryByRole('button', { name: 'Asistiré' })).toBeNull();

    // Si otro tomó el último cupo entre la carga y el clic, se ve el mensaje de la API.
    const ultimo = evento('2026-12-24T15:00:00Z', { cupos: 2, inscritos: 1 });
    vi.unstubAllGlobals();
    api({
      comunidades: [SST],
      eventos: { [SST.id]: [ultimo] },
      asistencia: () => [409, { error: { codigo: 'CONFLICTO', mensaje: 'No quedan cupos.' } }],
    });
    render(<BloquesInicio usuarioId="u1" ahora={new Date(AHORA)} />);
    const otros = await vi.waitFor(() => {
      const bloques = screen.getAllByRole('region', { name: 'Próximo evento' });
      expect(bloques).toHaveLength(2);
      return bloques;
    });
    const segundo = otros[1] as HTMLElement;
    fireEvent.click(await within(segundo).findByRole('button', { name: 'Asistiré' }));
    await within(segundo).findByRole('alert');
    expect(within(segundo).getByRole('alert').textContent).toContain('No quedan cupos.');
  });

  it('CP-INI-02: sin comunidades ni insignias muestra los vacíos con «Ver comunidades»', async () => {
    api({
      comunidades: [],
      logros: logros({
        puntos: 0,
        nivel: { numero: 1, nombre: 'Aprendiz', desde: 0 },
        siguiente_nivel: { numero: 2, nombre: 'Observador', desde: 300 },
        faltan: 300,
        insignias: [insignia('mentor', 'Mentor', null)],
        insignias_obtenidas: 0,
      }),
    });
    render(<BloquesInicio usuarioId="u1" ahora={AHORA} />);
    await screen.findByText('Aún no hay novedades en tus comunidades.');
    // T-159 (#598): sin evento, el bloque no aparece.
    expect(screen.queryByRole('region', { name: 'Próximo evento' })).toBeNull();
    expect(screen.getByText('Aún no hay novedades en tus comunidades.')).toBeTruthy();
    const novedades = screen.getByRole('region', { name: 'Novedades de tus comunidades' });
    expect(
      within(novedades).getByRole('link', { name: 'Ver comunidades' }).getAttribute('href'),
    ).toBe('/comunidades');
    await screen.findByText('Aún no tienes insignias.');
    expect(screen.getByText('0 puntos · 300 pts para alcanzar el Nivel 2')).toBeTruthy();
  });

  it('RN-LOG-08: sin el rol trabajador (403 en /me/logros) el bloque de logros no se muestra', async () => {
    api({ comunidades: [], logros: 403 });
    render(<BloquesInicio usuarioId="u1" ahora={AHORA} />);
    await screen.findByText('Aún no hay novedades en tus comunidades.');
    await vi.waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Tus logros' })).toBeNull();
    });
  });

  it('§11 (P-173): mientras carga no dice «Cargando…» y si un bloque falla, el resto sigue', async () => {
    api({ comunidades: [], logros: 500 });
    const { container } = render(<BloquesInicio usuarioId="u1" ahora={AHORA} />);
    expect(container.textContent).not.toMatch(/Cargando/);
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBeGreaterThan(0);
    await screen.findByText('No pudimos cargar este bloque.');
    expect(screen.getByText('Aún no hay novedades en tus comunidades.')).toBeTruthy();
  });
});

describe('Inicio · renovación visual (T-93 #471)', () => {
  it('T-93: el anillo del nivel es decorativo y su avance es el de la barra de Logros', async () => {
    api({ comunidades: [], logros: logros() });
    render(<BloquesInicio usuarioId="u1" ahora={AHORA} />);
    const bloque = await screen.findByRole('region', { name: 'Tus logros' });
    await within(bloque).findByText('Nivel 4 · Prevencionista');
    // El anillo no se lee: el nivel y los puntos ya están en el texto.
    expect(within(bloque).queryByRole('img')).toBeNull();
    const anillo = bloque.querySelector('.fs-anillo');
    expect(anillo?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(avanceDelNivel(logros())).toBeCloseTo((50 / 400) * 100);
    expect(avanceDelNivel(logros({ siguiente_nivel: null, faltan: null }))).toBe(100);
  });

  it('T-93: la caja de fecha del próximo evento es decorativa; la fecha completa se lee al lado', async () => {
    api({
      comunidades: [SST],
      eventos: { [SST.id]: [evento('2026-12-22T15:00:00Z')] },
    });
    render(<BloquesInicio usuarioId="u1" ahora={AHORA} />);
    const bloque = await screen.findByRole('region', { name: 'Próximo evento' });
    await within(bloque).findByText(/Martes 22 de diciembre · 10:00/);
    const caja = bloque.querySelector('[aria-hidden="true"] b');
    expect(caja?.textContent).toBe('22');
  });
});
