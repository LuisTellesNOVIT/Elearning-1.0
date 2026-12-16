/**
 * Casos de logros.feature (HU-T10 #88): CP-LOG-01 a CP-LOG-08 (RN-LOG-01 a RN-LOG-08, P-133 #254,
 * P-159 #323). CP-LOG-03 (tope diario de comunidad) usa las publicaciones y los comentarios de
 * HU-T09 (#87).
 *
 * Los jobs se corren a mano con `tarea-logros`, con el momento en hora de Lima y limitados a la
 * empresa del escenario (datos-logros.ts).
 */
import { expect } from '@playwright/test';
import { api, iniciarSesionEnNavegador, tokenDe, tokenSuperadmin } from '../datos-acceso.js';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCursoConBanco, preguntasNumeradas } from '../datos-banco.js';
import { avisosDe, certificarEn, matriculaAprobada, sumarDias } from '../datos-certificados.js';
import { crearCategoria, crearCurso, crearMatricula } from '../datos-cursos.js';
import { matricularCompleto, type Rendicion, rendir, trabajadorDe } from '../datos-evaluacion.js';
import {
  campanaDe,
  correrLogros,
  darInsignia,
  darPuntos,
  insigniasDe,
  lunesLima,
  puntosDe,
  ultimas0030,
} from '../datos-logros.js';
import { hoyLima } from '../datos-reportes.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const HORA = 3_600_000;

interface EscenarioLogros {
  andina: Andina;
  norma?: string;
  juan?: string;
  admin?: string;
  curso?: { id: string; lecciones: string[] };
  matricula?: string;
  certificado?: string;
  /** Respuesta de una llamada que revisa el Entonces. */
  respuesta?: { estado: number; cuerpo: Record<string, unknown> };
  respuestaAdmin?: { estado: number; cuerpo: Record<string, unknown> };
  /** CP-LOG-04: los lunes de las corridas. */
  lunes?: Date[];
  /** CP-LOG-06 y CP-LOG-08: resultados de las corridas y fotos para comparar. */
  foto?: { puntos: number; insignias: string[]; avisos: number };
  segunda?: { puntos: number; insignias: string[]; avisos: number };
  job?: Date;
  personas?: { cumple: string; nuevo: string; destacado: string; sinPuntos: string };
  copia?: { empresa: string; cumple: string; destacado: string };
  avisosTrasJob?: Record<string, string[]>;
  aprobadoEn?: Date;
}

const escenario = (mundo: Mundo): EscenarioLogros => {
  const e = mundo.logros as EscenarioLogros | undefined;
  if (e === undefined) throw new Error('El escenario de logros no preparó sus datos.');
  return e;
};
const exigir = <T>(v: T | undefined, que: string): T => {
  if (v === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return v;
};

/** Curso propio con banco y evaluación, y la matrícula del trabajador lista para rendir. */
async function cursoParaRendir(
  andina: Andina,
  usuario: string,
  titulo: string,
  obligatorio = true,
): Promise<Rendicion> {
  const c = await crearCursoConBanco({
    empresa: andina.empresa,
    titulo: `${titulo} ${correoUnico('c').slice(0, 8)}`,
    sorteo: 10,
    preguntas: preguntasNumeradas(10, `Pregunta de ${titulo}`),
  });
  await bd().curso.update({ where: { id: c.curso }, data: { estado: 'publicado', obligatorio } });
  const evaluacion = await bd().evaluacion.findUniqueOrThrow({ where: { curso_id: c.curso } });
  const matricula = await matricularCompleto(andina.empresa, usuario, c.curso);
  return { ...c, evaluacion: evaluacion.id, usuario, matricula };
}

const logrosPorApi = async (usuario: string, consulta = '') =>
  api('GET', `/me/logros${consulta}`, { token: await tokenDe(usuario) });

// ── CP-LOG-01 · Puntos por lección ─────────────────────────────────────────────

Dado(exacto('Norma con SST en_curso y 0 puntos'), async ({ mundo }) => {
  const andina = await crearAndina();
  const norma = await trabajadorDe(andina.empresa, 'Norma', 'Quispe');
  const categoria = await crearCategoria('Logros');
  const curso = await crearCurso({
    titulo: 'Seguridad y Salud en el Trabajo (SST)',
    categoria: categoria.id,
    empresa: andina.empresa,
    obligatorio: true,
    lecciones: 3,
  });
  const matricula = await crearMatricula({
    empresa: andina.empresa,
    usuario: norma,
    curso: curso.id,
    estado: 'en_curso',
  });
  expect(await puntosDe(norma)).toBe(0);
  mundo.logros = { andina, norma, curso, matricula } satisfies EscenarioLogros;
});

const marcarLeccion = async (e: EscenarioLogros) => {
  const curso = exigir(e.curso, 'el curso');
  const r = await api(
    'PUT',
    `/matriculas/${exigir(e.matricula, 'la matrícula')}/lecciones/${curso.lecciones[0] ?? ''}/progreso`,
    { token: await tokenDe(exigir(e.norma, 'Norma')), cuerpo: { al_final: true } },
  );
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
};

Cuando(exacto('Completa la lección 1'), async ({ mundo }) => {
  await marcarLeccion(escenario(mundo));
});

Cuando(
  exacto('Vuelve a abrirla y el reproductor la marca completada otra vez'),
  async ({ mundo }) => {
    await marcarLeccion(escenario(mundo));
  },
);

Cuando(exacto('Un admin abre la misma lección en vista previa'), async ({ mundo }) => {
  const e = escenario(mundo);
  const curso = exigir(e.curso, 'el curso');
  const leccion = curso.lecciones[0] ?? '';
  e.admin = await crearUsuario(e.andina.empresa, {
    nombres: 'Lucía',
    paterno: 'Ramos',
    email: correoUnico('lucia.ramos'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
  const token = await tokenDe(e.admin);
  // La vista previa del admin abre la lección sin matrícula y no guarda progreso.
  const vista = await api('GET', `/lecciones/${leccion}/reproducir`, { token });
  expect(vista.estado, JSON.stringify(vista.cuerpo)).toBe(200);
  // Guardar progreso es solo del trabajador.
  const guardar = await api(
    'PUT',
    `/matriculas/${exigir(e.matricula, 'la matrícula')}/lecciones/${leccion}/progreso`,
    { token, cuerpo: { al_final: true } },
  );
  expect(guardar.estado).toBe(403);
});

Entonces(exacto('Norma tiene 50 puntos con un solo movimiento «leccion»'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await logrosPorApi(exigir(e.norma, 'Norma'));
  expect(r.estado).toBe(200);
  expect(r.cuerpo.puntos).toBe(50);
  expect(r.cuerpo.movimientos).toEqual([
    expect.objectContaining({ motivo: 'leccion', puntos: 50 }),
  ]);
});

Entonces(exacto('El admin no recibe puntos'), async ({ mundo }) => {
  expect(await puntosDe(exigir(escenario(mundo).admin, 'el admin'))).toBe(0);
});

// ── CP-LOG-02 · Puntos por curso aprobado ─────────────────────────────────────

Dado(
  exacto('Norma con 1,150 puntos en N3 «Practicante» y la evaluación final de SST pendiente'),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const norma = await trabajadorDe(andina.empresa, 'Norma', 'Quispe');
    await darPuntos(norma, 'curso_aprobado', 200, 5);
    await darPuntos(norma, 'leccion', 50, 3);
    const r = await cursoParaRendir(andina, norma, 'Seguridad y Salud en el Trabajo');
    const antes = await logrosPorApi(norma);
    expect(antes.cuerpo).toMatchObject({
      puntos: 1150,
      nivel: { numero: 3, nombre: 'Practicante' },
    });
    mundo.logros = { andina, norma, matricula: r.matricula } satisfies EscenarioLogros;
    mundo.rendicion = r;
  },
);

Cuando(exacto('Aprueba la evaluación final con 16'), async ({ mundo }) => {
  const r = mundo.rendicion as Rendicion;
  const resultado = await rendir(r, 8);
  expect(resultado.resultado).toMatchObject({ nota: 16, aprobado: true });
});

Cuando(exacto('Después un admin revoca su certificado'), async ({ mundo }) => {
  const e = escenario(mundo);
  const c = await bd().certificado.findUniqueOrThrow({
    where: { matricula_id: exigir(e.matricula, 'la matrícula') },
  });
  e.foto = { puntos: await puntosDe(exigir(e.norma, 'Norma')), insignias: [], avisos: 0 };
  // RN-CER-06: solo el superadmin revoca, con motivo.
  const r = await api('POST', `/certificados/${c.id}/revocar`, {
    token: await tokenSuperadmin(),
    cuerpo: { motivo: 'Emitido por error en la carga' },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});

Entonces(
  exacto('Recibe 200 puntos y queda con 1,350 en N4 «Prevencionista», con 250 para el N5'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(exigir(e.foto, 'la foto').puntos).toBe(1350);
    const r = await logrosPorApi(exigir(e.norma, 'Norma'));
    expect(r.cuerpo).toMatchObject({
      nivel: { numero: 4, nombre: 'Prevencionista' },
      siguiente_nivel: { numero: 5 },
      faltan: 250,
    });
    expect(r.cuerpo.movimientos).toEqual(
      expect.arrayContaining([expect.objectContaining({ motivo: 'curso_aprobado', puntos: 200 })]),
    );
  },
);

Entonces(exacto('Recibe en la campana el aviso de su nuevo nivel'), async ({ mundo }) => {
  expect(await campanaDe(exigir(escenario(mundo).norma, 'Norma'), 'nivel')).toEqual([
    'Subiste al nivel 4 · Prevencionista.',
  ]);
});

Entonces(exacto('Al revocar el certificado conserva sus puntos'), async ({ mundo }) => {
  const r = await logrosPorApi(exigir(escenario(mundo).norma, 'Norma'));
  expect(r.cuerpo.puntos).toBe(1350);
});

// ── CP-LOG-03 · Tope diario de puntos de comunidad (HU-T09 #87) ───────────────
//
// Los aportes van por la API de Comunidades. «A las 00:05 del día siguiente» se logra moviendo
// 24 horas atrás los puntos de Juan en la base: el tope cuenta por día de Lima (RN-LOG-03) y así
// no depende de la hora en que corre la prueba ni del día UTC (#329, #338).

interface AportesLog03 {
  comunidad: string;
  pregunta: string;
  ajenas: string[];
  encuesta: string;
  dia?: number;
}

const aportes = (mundo: Mundo): AportesLog03 => {
  const a = mundo.aportes as AportesLog03 | undefined;
  if (a === undefined) throw new Error('CP-LOG-03 no preparó su comunidad.');
  return a;
};

const comoJuan = async (e: EscenarioLogros, metodo: 'POST', ruta: string, cuerpo?: unknown) => {
  const r = await api(metodo, ruta, { token: await tokenDe(exigir(e.juan, 'Juan')), cuerpo });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  return r.cuerpo;
};

Dado(exacto('Juan sin puntos de comunidad hoy'), async ({ mundo }) => {
  const andina = await crearAndina();
  const juan = await trabajadorDe(andina.empresa, 'Juan', 'Pérez');
  const norma = await trabajadorDe(andina.empresa, 'Norma', 'Quispe');
  const token = await tokenDe(andina.maria);
  const c = await api('POST', '/comunidades', {
    token,
    cuerpo: { nombre: 'Planta Lima', tipo: 'tema', abierta: true },
  });
  expect(c.estado, JSON.stringify(c.cuerpo)).toBe(201);
  const comunidad = String(c.cuerpo.id);
  const deNorma = async (cuerpo: Record<string, unknown>) => {
    const r = await api('POST', `/comunidades/${comunidad}/publicaciones`, {
      token: await tokenDe(norma),
      cuerpo,
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    return String(r.cuerpo.id);
  };
  const ajenas = [
    await deNorma({ tipo: 'practica', texto: 'Orden y limpieza en el taller.' }),
    await deNorma({ tipo: 'practica', texto: 'Señalización del área de carga.' }),
    await deNorma({ tipo: 'pregunta', texto: '¿Quién revisa los extintores?' }),
  ];
  const encuesta = await deNorma({
    tipo: 'encuesta',
    texto: '¿Qué EPP te incomoda más?',
    opciones: ['Casco', 'Lentes'],
  });
  expect(await puntosDe(juan)).toBe(0);
  mundo.logros = { andina, juan, norma } satisfies EscenarioLogros;
  mundo.aportes = { comunidad, pregunta: '', ajenas, encuesta } satisfies AportesLog03;
});

Cuando(
  exacto('Publica 2 preguntas y escribe 4 comentarios antes de las 23:59 de Lima'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const a = aportes(mundo);
    const ruta = `/comunidades/${a.comunidad}/publicaciones`;
    const p1 = await comoJuan(e, 'POST', ruta, {
      tipo: 'pregunta',
      texto: '¿Arnés o línea de vida?',
    });
    await comoJuan(e, 'POST', ruta, { tipo: 'pregunta', texto: '¿Dónde pido guantes?' });
    a.pregunta = String(p1.id);
    for (const texto of ['Gracias.', 'Lo reviso.', 'Buen dato.', 'Confirmado.']) {
      await comoJuan(e, 'POST', `/publicaciones/${a.ajenas[0] ?? ''}/comentarios`, { texto });
    }
  },
);

Cuando(exacto('Reacciona «útil» a 3 publicaciones y vota en una encuesta'), async ({ mundo }) => {
  const e = escenario(mundo);
  const a = aportes(mundo);
  for (const p of a.ajenas) await comoJuan(e, 'POST', `/publicaciones/${p}/reaccion`);
  await comoJuan(e, 'POST', `/publicaciones/${a.encuesta}/voto`, { opcion: 1 });
  a.dia = await puntosDe(exigir(e.juan, 'Juan'));
});

Cuando(exacto('Escribe un comentario a las 00:05 del día siguiente'), async ({ mundo }) => {
  const e = escenario(mundo);
  const a = aportes(mundo);
  // Los aportes de ayer: sus puntos quedan 24 horas antes, en el día anterior de Lima.
  await bd().$executeRaw`
    UPDATE registro_puntos SET creado_en = creado_en - interval '24 hours'
    WHERE usuario_id = ${exigir(e.juan, 'Juan')}::uuid`;
  await comoJuan(e, 'POST', `/publicaciones/${a.pregunta}/comentarios`, {
    texto: 'Ya lo resolví.',
  });
});

Entonces(exacto('Recibe 75 puntos ese día, por los primeros 5 aportes'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(aportes(mundo).dia).toBe(75);
  const filas = await bd().registroPuntos.findMany({
    where: { usuario_id: exigir(e.juan, 'Juan') },
    orderBy: { creado_en: 'asc' },
  });
  expect(filas.slice(0, 5).map((f) => [f.motivo, f.puntos])).toEqual(
    Array.from({ length: 5 }, () => ['comunidad', 15]),
  );
});

Entonces(exacto('Las reacciones y el voto no suman'), async ({ mundo }) => {
  const e = escenario(mundo);
  const a = aportes(mundo);
  const refs = await bd().registroPuntos.findMany({
    where: { usuario_id: exigir(e.juan, 'Juan') },
    select: { referencia_id: true },
  });
  for (const p of [...a.ajenas, a.encuesta]) {
    expect(refs.map((r) => r.referencia_id)).not.toContain(p);
  }
});

Entonces(exacto('El comentario del día siguiente suma 15'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(await puntosDe(exigir(e.juan, 'Juan'))).toBe(90);
  const ultimo = await bd().registroPuntos.findFirstOrThrow({
    where: { usuario_id: exigir(e.juan, 'Juan') },
    orderBy: { creado_en: 'desc' },
  });
  expect(ultimo).toMatchObject({ motivo: 'comunidad', puntos: 15 });
});

// ── CP-LOG-04 · Racha semanal ─────────────────────────────────────────────────

Dado(
  exacto('Juan con lecciones completadas 3 semanas seguidas, de lunes a domingo en hora de Lima'),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const juan = await trabajadorDe(andina.empresa, 'Juan', 'Pérez');
    const categoria = await crearCategoria('Racha');
    const curso = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 3,
    });
    const matricula = await crearMatricula({
      empresa: andina.empresa,
      usuario: juan,
      curso: curso.id,
      estado: 'en_curso',
    });
    // Semanas de Lima: hace 5, 4 y 3 semanas (miércoles a las 10:00); la de hace 2, sin lecciones.
    const ahora = new Date();
    for (const [i, atras] of [-5, -4, -3].entries()) {
      await bd().progresoLeccion.create({
        data: {
          matricula_id: matricula,
          leccion_id: curso.lecciones[i] ?? '',
          estado: 'completada',
          pct_visto: 100,
          completada_en: new Date(lunesLima(ahora, atras).getTime() + 2 * 24 * HORA + 10 * HORA),
        },
      });
    }
    // Lunes a las 00:15 de Lima al cerrar cada semana: hace 4, 3, 2 y 1 semanas.
    const lunes = [-4, -3, -2, -1].map(
      (s) => new Date(lunesLima(ahora, s).getTime() + 15 * 60_000),
    );
    mundo.logros = { andina, juan, lunes } satisfies EscenarioLogros;
  },
);

Cuando(exacto('Corre el job del lunes a las 00:15 al cerrar cada semana'), async ({ mundo }) => {
  const e = escenario(mundo);
  for (const lunes of exigir(e.lunes, 'los lunes').slice(0, 3)) {
    await correrLogros('racha', [e.andina.empresa], lunes);
  }
});

Cuando(exacto('Juan no completa ninguna lección la cuarta semana'), async ({ mundo }) => {
  const e = escenario(mundo);
  const lunes = exigir(e.lunes, 'los lunes');
  await correrLogros('racha', [e.andina.empresa], exigir(lunes[3], 'el cuarto lunes'));
  // Correr otra vez el job de la tercera semana.
  await correrLogros('racha', [e.andina.empresa], exigir(lunes[2], 'el tercer lunes'));
});

Entonces(
  exacto('La primera semana no paga y la segunda y la tercera suman 100 puntos cada una'),
  async ({ mundo }) => {
    const juan = exigir(escenario(mundo).juan, 'Juan');
    const rachas = await bd().registroPuntos.findMany({
      where: { usuario_id: juan, motivo: 'racha' },
      orderBy: { semana: 'asc' },
      select: { puntos: true, semana: true },
    });
    const ahora = new Date();
    const semana = (s: number) =>
      new Date(lunesLima(ahora, s).getTime() - 5 * HORA).toISOString().slice(0, 10);
    expect(rachas.map((r) => [r.puntos, r.semana?.toISOString().slice(0, 10)])).toEqual([
      [100, semana(-4)],
      [100, semana(-3)],
    ]);
  },
);

Entonces(exacto('Al cerrar la cuarta semana su racha vuelve a 0'), async ({ mundo }) => {
  const r = await logrosPorApi(exigir(escenario(mundo).juan, 'Juan'));
  expect(r.cuerpo.racha_semanas).toBe(0);
});

Entonces(
  exacto('Correr de nuevo el job de la misma semana no duplica los puntos'),
  async ({ mundo }) => {
    const juan = exigir(escenario(mundo).juan, 'Juan');
    expect(await bd().registroPuntos.count({ where: { usuario_id: juan, motivo: 'racha' } })).toBe(
      2,
    );
    expect(await puntosDe(juan)).toBe(200);
  },
);

// ── CP-LOG-05 · Insignias una sola vez ────────────────────────────────────────

Dado(exacto('Norma sin insignias y con un curso obligatorio pendiente'), async ({ mundo }) => {
  const andina = await crearAndina();
  const norma = await trabajadorDe(andina.empresa, 'Norma', 'Quispe');
  await cursoParaRendir(andina, norma, 'Primeros auxilios');
  expect(await insigniasDe(norma)).toEqual([]);
  mundo.logros = { andina, norma } satisfies EscenarioLogros;
});

Cuando(exacto('Aprueba su primer curso en el primer intento con 20'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await cursoParaRendir(e.andina, exigir(e.norma, 'Norma'), 'Uso correcto de EPP');
  expect((await rendir(r, 10)).resultado).toMatchObject({ nota: 20, aprobado: true });
});

Cuando(exacto('Aprueba otro curso a la primera'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await cursoParaRendir(e.andina, exigir(e.norma, 'Norma'), 'Orden y limpieza', false);
  expect((await rendir(r, 10)).resultado).toMatchObject({ aprobado: true });
});

Entonces(
  exacto(
    'Recibe «Primer certificado», «A la primera» y «Puntaje perfecto», cada una una sola vez y con su fecha',
  ),
  async ({ mundo }) => {
    const norma = exigir(escenario(mundo).norma, 'Norma');
    expect(await insigniasDe(norma)).toEqual([
      'a_la_primera',
      'primer_certificado',
      'puntaje_perfecto',
    ]);
    const r = await logrosPorApi(norma);
    const insignias = r.cuerpo.insignias as { obtenida: boolean; obtenida_en: string | null }[];
    for (const i of insignias) expect(i.obtenida_en === null).toBe(!i.obtenida);
  },
);

Entonces(
  exacto('Recibe un aviso en la campana por cada una, sin correo ni WhatsApp'),
  async ({ mundo }) => {
    const norma = exigir(escenario(mundo).norma, 'Norma');
    expect((await campanaDe(norma, 'insignia')).sort()).toEqual([
      'Obtuviste la insignia «A la primera».',
      'Obtuviste la insignia «Primer certificado».',
      'Obtuviste la insignia «Puntaje perfecto».',
    ]);
    // Lo que sale por correo o WhatsApp es de la certificación (RN-CER-03) o de la encuesta; las
    // insignias y el nivel van solo a la campana.
    expect((await avisosDe(norma)).filter((clave) => /insignia|nivel|logro/.test(clave))).toEqual(
      [],
    );
  },
);

Entonces(exacto('Logros muestra 3 de 9 insignias'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, exigir(escenario(mundo).norma, 'Norma'));
  await page.goto('/logros');
  await expect(
    page.getByRole('heading', { name: 'Insignias · 3 de 9 obtenidas', level: 2 }),
  ).toBeVisible();
  const lista = page.getByRole('list', { name: 'Insignias' });
  await expect(lista.getByRole('listitem')).toHaveCount(9);
  await expect(lista.locator('[data-obtenida="true"]')).toHaveCount(3);
});

// ── CP-LOG-06 · Proceso retroactivo ───────────────────────────────────────────

Dado(
  exacto(
    'Juan con 12 lecciones completadas y 2 cursos aprobados antes del despliegue de la etapa 4',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const juan = await trabajadorDe(andina.empresa, 'Juan', 'Pérez');
    const categoria = await crearCategoria('Retroactivo');
    const hace = sumarDias(hoyLima(), -120);
    for (const titulo of ['Seguridad y Salud en el Trabajo', 'Trabajos en altura']) {
      const curso = await crearCurso({
        titulo,
        categoria: categoria.id,
        empresa: andina.empresa,
        obligatorio: true,
        lecciones: 6,
      });
      const matricula = await matriculaAprobada({
        empresa: andina.empresa,
        usuario: juan,
        curso: curso.id,
      });
      await certificarEn(matricula, { estado: 'vigente', emitido: hace });
      for (const leccion of curso.lecciones) {
        await bd().progresoLeccion.create({
          data: {
            matricula_id: matricula,
            leccion_id: leccion,
            estado: 'completada',
            pct_visto: 100,
            completada_en: new Date(hace.getTime() + 15 * HORA),
          },
        });
      }
    }
    mundo.logros = { andina, juan } satisfies EscenarioLogros;
  },
);

const foto = async (usuario: string) => ({
  puntos: await puntosDe(usuario),
  insignias: await insigniasDe(usuario),
  avisos: (await campanaDe(usuario)).length,
});

Cuando(exacto('Corre el proceso único de RN-LOG-07'), async ({ mundo }) => {
  const e = escenario(mundo);
  await correrLogros('retroactivo', [e.andina.empresa], new Date());
  e.foto = await foto(exigir(e.juan, 'Juan'));
});

Cuando(exacto('Corre otra vez por error'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await correrLogros('retroactivo', [e.andina.empresa], new Date());
  expect(r).toMatchObject({ puntos: 0, insignias: 0 });
  e.segunda = await foto(exigir(e.juan, 'Juan'));
});

Entonces(
  exacto('Juan tiene 1,000 puntos (12 × 50 + 2 × 200) y las insignias que le corresponden'),
  ({ mundo }) => {
    const f = exigir(escenario(mundo).foto, 'la primera corrida');
    expect(f.puntos).toBe(1000);
    // Dos certificados vigentes de sus dos cursos obligatorios: «Primer certificado» y «Al día».
    expect(f.insignias).toEqual(['al_dia', 'primer_certificado']);
  },
);

Entonces(exacto('No recibe avisos por ese proceso'), ({ mundo }) => {
  expect(exigir(escenario(mundo).foto, 'la primera corrida').avisos).toBe(0);
});

Entonces(exacto('La segunda corrida no cambia nada'), ({ mundo }) => {
  const e = escenario(mundo);
  expect(e.segunda).toEqual(e.foto);
});

// ── CP-LOG-07 · Solo lo propio ────────────────────────────────────────────────

Dado(exacto('Norma y Juan de Empresa Andina con puntos e insignias'), async ({ mundo }) => {
  const andina = await crearAndina();
  const norma = await trabajadorDe(andina.empresa, 'Norma', 'Quispe');
  const juan = await trabajadorDe(andina.empresa, 'Juan', 'Pérez');
  await darPuntos(norma, 'leccion', 50, 3);
  await darInsignia(norma, 'primer_certificado');
  await darPuntos(juan, 'curso_aprobado', 200, 4);
  await darInsignia(juan, 'maratonista');
  await darInsignia(juan, 'mentor');
  const admin = await crearUsuario(andina.empresa, {
    nombres: 'Lucía',
    paterno: 'Ramos',
    email: correoUnico('lucia.ramos'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
  mundo.logros = { andina, norma, juan, admin } satisfies EscenarioLogros;
});

Cuando(exacto('Norma abre Logros y Mi rendimiento'), async ({ page, mundo }) => {
  const e = escenario(mundo);
  await iniciarSesionEnNavegador(page, exigir(e.norma, 'Norma'));
  await page.goto('/logros');
  await expect(page.getByRole('heading', { name: 'Logros', level: 1 })).toBeVisible();
  await expect(page.locator('[data-prueba="puntos"]')).toContainText('150 puntos');
  await expect(
    page.getByRole('heading', { name: 'Insignias · 1 de 9 obtenidas', level: 2 }),
  ).toBeVisible();
  await page.goto('/mi-rendimiento');
  await expect(page.getByRole('heading', { name: 'Mi rendimiento', level: 1 })).toBeVisible();
  await expect(page.getByText(/^Aún no tienes cursos\. Revisa el/)).toBeVisible();
});

Cuando(exacto('Pide GET /v1/me/logros?usuario_id= con el id de Juan'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await logrosPorApi(exigir(e.norma, 'Norma'), `?usuario_id=${exigir(e.juan, 'Juan')}`);
  e.respuesta = { estado: r.estado, cuerpo: r.cuerpo };
});

Cuando(exacto('Un admin de Andina pide GET /v1/me/logros'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await logrosPorApi(exigir(e.admin, 'el admin'));
  e.respuestaAdmin = { estado: r.estado, cuerpo: r.cuerpo };
});

Entonces(
  exacto('Norma ve solo sus puntos, nivel, racha, insignias, notas y horas'),
  async ({ mundo }) => {
    const norma = exigir(escenario(mundo).norma, 'Norma');
    const logros = await logrosPorApi(norma);
    expect(logros.cuerpo).toMatchObject({ puntos: 150, insignias_obtenidas: 1, racha_semanas: 0 });
    const rendimiento = await api('GET', '/me/rendimiento', { token: await tokenDe(norma) });
    expect(rendimiento.estado).toBe(200);
    expect(rendimiento.cuerpo).toMatchObject({ notas_por_curso: [], horas_anio: 0 });
  },
);

Entonces(
  exacto('Esa petición ignora el parámetro y devuelve solo los datos de Norma'),
  ({ mundo }) => {
    const r = exigir(escenario(mundo).respuesta, 'la respuesta');
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ puntos: 150, insignias_obtenidas: 1 });
  },
);

Entonces(exacto('El admin sin rol trabajador recibe 403 SIN_PERMISO'), ({ mundo }) => {
  const r = exigir(escenario(mundo).respuestaAdmin, 'la respuesta del admin');
  expect(r.estado).toBe(403);
  expect((r.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
});

// ── CP-LOG-08 · «Al día» y «Colaborador destacado» ────────────────────────────

/** Trabajador que cumple su curso obligatorio con un certificado por vencer. */
async function queCumple(andina: Andina, nombres: string): Promise<string> {
  const u = await trabajadorDe(andina.empresa, nombres, 'Quispe');
  const r = await cursoParaRendir(andina, u, 'Seguridad y Salud en el Trabajo');
  await bd().matricula.update({
    where: { id: r.matricula },
    data: { estado: 'aprobado', nota_final: 16 },
  });
  await certificarEn(r.matricula, { estado: 'por_vencer', emitido: sumarDias(hoyLima(), -350) });
  return u;
}

Dado(
  exacto(
    'en Andina, un trabajador que cumple todos sus cursos obligatorios (certificado vigente o por vencer), otro recién activado sin cursos obligatorios, uno en el top 10 del ranking con puntos de comunidad y otro sin puntos de comunidad',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    // Las 00:30 de Lima siguientes: los datos del escenario ya existen a esa hora.
    const job = new Date(ultimas0030().getTime() + 24 * HORA);
    const cumple = await queCumple(andina, 'Norma');
    const nuevo = await trabajadorDe(andina.empresa, 'Elsa', 'Ccori');
    const destacado = await trabajadorDe(andina.empresa, 'Juan', 'Pérez');
    const sinPuntos = await trabajadorDe(andina.empresa, 'Pedro', 'Salazar');
    await darPuntos(destacado, 'comunidad', 15, 2, new Date(job.getTime() - 24 * HORA));
    mundo.logros = {
      andina,
      job,
      personas: { cumple, nuevo, destacado, sinPuntos },
    } satisfies EscenarioLogros;
  },
);

Cuando(exacto('Corre el job diario de las 00:30, hora de Lima'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await correrLogros('diaria', [e.andina.empresa], exigir(e.job, 'el job'));
  expect(r.insignias).toMatchObject({ al_dia: 1, colaborador_destacado: 1 });
  const p = exigir(e.personas, 'las personas');
  e.avisosTrasJob = {
    cumple: await campanaDe(p.cumple, 'insignia'),
    destacado: await campanaDe(p.destacado, 'insignia'),
  };
});

Cuando(exacto('El recién activado recibe un curso obligatorio y lo aprueba'), async ({ mundo }) => {
  const e = escenario(mundo);
  const p = exigir(e.personas, 'las personas');
  expect(await insigniasDe(p.nuevo)).toEqual([]);
  const r = await cursoParaRendir(e.andina, p.nuevo, 'Uso correcto de EPP');
  e.aprobadoEn = new Date();
  expect((await rendir(r, 8)).resultado).toMatchObject({ aprobado: true });
});

Cuando(exacto('Corre otra vez el job'), async ({ mundo }) => {
  const e = escenario(mundo);
  await correrLogros('diaria', [e.andina.empresa], exigir(e.job, 'el job'));
});

Cuando(
  exacto('Corre el proceso retroactivo de RN-LOG-07 con los mismos datos'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    await correrLogros('retroactivo', [e.andina.empresa], new Date());
    // Los mismos perfiles en una empresa que todavía no pasó por el job diario: el retroactivo es
    // quien les da sus insignias.
    const copia = await crearAndina();
    const cumple = await queCumple(copia, 'Rosa');
    const destacado = await trabajadorDe(copia.empresa, 'Luis', 'Cárdenas');
    await darPuntos(destacado, 'comunidad', 15, 2, new Date(Date.now() - 24 * HORA));
    await correrLogros('retroactivo', [copia.empresa], new Date());
    e.copia = { empresa: copia.empresa, cumple, destacado };
  },
);

Entonces(
  exacto(
    'El que cumple recibe «Al día» y el del top 10, «Colaborador destacado», cada uno con su aviso en la campana',
  ),
  ({ mundo }) => {
    const avisos = exigir(escenario(mundo).avisosTrasJob, 'los avisos');
    expect(avisos.cumple).toEqual(['Obtuviste la insignia «Al día».']);
    expect(avisos.destacado).toEqual(['Obtuviste la insignia «Colaborador destacado».']);
  },
);

Entonces(
  exacto(
    'El recién activado no recibe «Al día» sin cursos obligatorios; la recibe al emitirse su certificado',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const p = exigir(e.personas, 'las personas');
    const insignia = await bd().insigniaUsuario.findFirstOrThrow({
      where: { usuario_id: p.nuevo, insignia: { clave: 'al_dia' } },
    });
    // La dio la emisión del certificado, no el job (que corre con su momento de las 00:30).
    expect(insignia.obtenida_en.getTime()).toBeGreaterThanOrEqual(
      exigir(e.aprobadoEn, 'la aprobación').getTime() - 1000,
    );
    expect(await campanaDe(p.nuevo, 'insignia')).toContain('Obtuviste la insignia «Al día».');
  },
);

Entonces(
  exacto(
    'Quien no tiene puntos de comunidad no recibe «Colaborador destacado» aunque la empresa tenga menos de 10 personas con puntos',
  ),
  async ({ mundo }) => {
    const p = exigir(escenario(mundo).personas, 'las personas');
    expect(await insigniasDe(p.sinPuntos)).toEqual([]);
    expect(await insigniasDe(p.cumple)).not.toContain('colaborador_destacado');
  },
);

Entonces(exacto('Correr otra vez el job no duplica insignias ni avisos'), async ({ mundo }) => {
  const p = exigir(escenario(mundo).personas, 'las personas');
  expect(await campanaDe(p.cumple, 'insignia')).toEqual(['Obtuviste la insignia «Al día».']);
  expect(await campanaDe(p.destacado, 'insignia')).toEqual([
    'Obtuviste la insignia «Colaborador destacado».',
  ]);
  const veces = (u: string, clave: string) =>
    bd().insigniaUsuario.count({ where: { usuario_id: u, insignia: { clave } } });
  expect(await veces(p.cumple, 'al_dia')).toBe(1);
  expect(await veces(p.destacado, 'colaborador_destacado')).toBe(1);
});

Entonces(
  exacto('El proceso retroactivo otorga «Al día» sin avisos y no otorga «Colaborador destacado»'),
  async ({ mundo }) => {
    const c = exigir(escenario(mundo).copia, 'la copia');
    expect(await insigniasDe(c.cumple)).toContain('al_dia');
    expect(await campanaDe(c.cumple)).toEqual([]);
    expect(await insigniasDe(c.destacado)).toEqual([]);
    expect(await campanaDe(c.destacado)).toEqual([]);
  },
);
