/**
 * Pasos de HU-T08 · Certificados (trabajador) (#70) en calificaciones-y-certificados.feature:
 * CP-CER-01 a 05 y 07 a 14, con las propuestas de P-96 (#194), P-97 (#195) y P-103 (#201).
 *
 * - El job diario de las 00:05 se corre a mano (`tarea-certificados`, datos-certificados.ts) con el
 *   momento del escenario y solo para su empresa.
 * - La aprobación es real (pantalla o API): el certificado se emite «hoy». Por eso CP-CER-07 y
 *   CP-CER-12, que dan fechas pasadas como ejemplo, se prueban con las mismas distancias contadas
 *   desde hoy; el corte de la fecha de Lima a las 23:30 lo cubren las pruebas de la API.
 * - CP-CER-10 lee el PDF que entrega la API con pdf.js y su QR dibujado con jsQR.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, crearAndina } from '../datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import {
  a005,
  avisosDe,
  certificarEn,
  correrTarea,
  dia,
  isoDia,
  leerPdfCertificado,
  matriculaAprobada,
  type PdfLeido,
  type ResumenTarea,
  sumarDias,
  sumarMeses,
} from '../datos-certificados.js';
import {
  matricularCompleto,
  prepararRendicion,
  type Rendicion,
  rendir,
  trabajadorDe,
} from '../datos-evaluacion.js';
import { crearCursoReporte, type CursoReporte, hoyLima } from '../datos-reportes.js';
import { guardarArchivo } from '../datos-reproductor.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature (paréntesis, llaves y barras incluidos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const CODIGO_QR = 'FS-SST-2026-7KQ2M9XA';
const URL_API_E2E = new URL(process.env.E2E_URL_API ?? 'http://localhost:4000');
const URL_WEB_E2E = process.env.E2E_URL_WEB ?? 'http://localhost:3000';
/** Base32 Crockford: sin I, L, O ni U (RN-CER-03, decisión #27). */
const SUFIJO = '[0-9A-HJKMNP-TV-Z]{8}';

interface Certificado {
  id: string;
  codigo: string;
}

interface Estado {
  andina?: Andina;
  otra?: Andina;
  usuario?: string;
  matricula?: string;
  curso?: CursoReporte;
  cert?: Certificado;
  otroCert?: Certificado;
  corridas: ResumenTarea[];
  r?: Rendicion;
  codigos: string[];
  errorRepetido?: unknown;
  // CP-CER-07
  recert?: string;
  venceAnterior?: Date;
  estadoAntesDelJob?: string;
  // CP-CER-11 y 13
  norma?: string;
  david?: string;
  certs?: Record<string, Certificado & { curso: string }>;
  descarga?: { nombre: string; inicio: string };
  ajeno?: { estado: number; codigo: string };
  bloqueDavid?: string;
  bloqueNorma?: number;
  // CP-CER-12
  envio?: Record<string, unknown>;
  // CP-CER-14
  aprobadas?: { matricula: string; usuario: string; enviado: Date }[];
}

function estado(mundo: Mundo): Estado {
  mundo.corridas ??= [];
  mundo.codigos ??= [];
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

const certificado = (id: string) => bd().certificado.findUniqueOrThrow({ where: { id } });
const matricula = (id: string) => bd().matricula.findUniqueOrThrow({ where: { id } });

async function correr(mundo: Mundo, ahora?: string, empresas?: string[]): Promise<ResumenTarea> {
  const e = estado(mundo);
  const r = await correrTarea(empresas ?? [(await andina(mundo)).empresa], ahora);
  e.corridas.push(r);
  return r;
}

/** Trabajador con cuenta, matrícula aprobada y certificado en el curso. */
async function conCertificado(
  mundo: Mundo,
  d: {
    usuario?: string;
    nombres?: string;
    curso: CursoReporte;
    estado: 'vigente' | 'por_vencer' | 'vencido';
    emitido: Date;
    vence?: Date;
  },
): Promise<{ usuario: string; matricula: string; cert: Certificado }> {
  const a = await andina(mundo);
  const usuario = d.usuario ?? (await trabajadorDe(a.empresa, d.nombres ?? 'Juan', 'Quispe'));
  const m = await matriculaAprobada({
    empresa: a.empresa,
    usuario,
    curso: d.curso.id,
    estado: d.estado === 'vencido' ? 'vencido' : 'aprobado',
  });
  const cert = await certificarEn(m, { estado: d.estado, emitido: d.emitido, vence: d.vence });
  return { usuario, matricula: m, cert };
}

const recertificacionDe = (certId: string) =>
  bd().recertificacion.findUnique({
    where: { certificado_anterior_id: certId },
    include: { matricula_nueva: true },
  });

// ── CP-CER-01 · Vigencia de 1 año (RN-CER-02, RN-CER-05) ─────────────────────

Dado(exacto('certificado emitido el 05/12/2025'), async ({ mundo }) => {
  const e = estado(mundo);
  e.curso = await crearCursoReporte(
    (await andina(mundo)).empresa,
    'Seguridad y Salud en el Trabajo',
  );
  const c = await conCertificado(mundo, {
    nombres: 'Norma',
    curso: e.curso,
    estado: 'vigente',
    emitido: dia('2025-12-05'),
  });
  Object.assign(e, { usuario: c.usuario, matricula: c.matricula, cert: c.cert });
  expect(isoDia((await certificado(c.cert.id)).vence_en)).toBe('2026-12-05');
});

Cuando(exacto('Corre el job diario el 05/11/2026'), async ({ mundo }) => {
  await correr(mundo, a005(dia('2026-11-04')));
  // Un día antes (faltan 31) sigue vigente.
  expect((await certificado(exigir(estado(mundo).cert, 'el certificado').id)).estado).toBe(
    'vigente',
  );
  await correr(mundo, a005(dia('2026-11-05')));
});

Entonces(
  exacto(
    'Pasa a por_vencer (faltan ≤ alerta_vencimiento_dias de la empresa: 30 por defecto, decisión #26)',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const empresa = await bd().empresa.findUniqueOrThrow({
      where: { id: (await andina(mundo)).empresa },
    });
    expect(empresa.alerta_vencimiento_dias).toBe(30);
    expect((await certificado(exigir(e.cert, 'el certificado').id)).estado).toBe('por_vencer');
  },
);

Entonces(
  exacto('Se crea la matrícula de recertificación y se avisa al trabajador'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const recert = await recertificacionDe(exigir(e.cert, 'el certificado').id);
    expect(recert?.matricula_nueva).toMatchObject({
      estado: 'no_iniciado',
      origen: 'recertificacion',
      usuario_id: e.usuario,
    });
    const usuario = exigir(e.usuario, 'el trabajador');
    expect(await avisosDe(usuario)).toEqual(['certificado_por_vencer']);
    const campana = await bd().notificacion.findMany({ where: { usuario_id: usuario } });
    expect(campana.map((n) => n.titulo)).toEqual([
      `Tu certificado de ${exigir(e.curso, 'el curso').titulo} vence el 05/12/2026. Ya puedes hacer la recertificación.`,
    ]);
  },
);

// ── CP-CER-02 · Certificado vencido (RN-CER-05, 08 §certificado) ──────────────

Dado(exacto('vence_en = 04/12/2026'), async ({ mundo }) => {
  const e = estado(mundo);
  e.curso = await crearCursoReporte((await andina(mundo)).empresa, 'Trabajos en altura');
  const c = await conCertificado(mundo, {
    nombres: 'Rosa',
    curso: e.curso,
    estado: 'por_vencer',
    emitido: dia('2025-12-04'),
    vence: dia('2026-12-04'),
  });
  Object.assign(e, { usuario: c.usuario, matricula: c.matricula, cert: c.cert });
});

Cuando(exacto('Corre el job el 05/12/2026 00:05'), async ({ mundo }) => {
  await correr(mundo, a005(dia('2026-12-04')));
  expect((await certificado(exigir(estado(mundo).cert, 'el certificado').id)).estado).toBe(
    'por_vencer',
  );
  await correr(mundo, '2026-12-05T05:05:00Z');
});

Entonces(exacto('Estado vencido'), async ({ mundo }) => {
  const e = estado(mundo);
  expect((await certificado(exigir(e.cert, 'el certificado').id)).estado).toBe('vencido');
  expect((await matricula(exigir(e.matricula, 'la matrícula'))).estado).toBe('vencido');
});

Entonces(exacto('Aparece en «Requieren acción»'), async ({ page, mundo }) => {
  // María Fuentes abre Calificaciones (HU-A06, #72) y filtra «Requieren acción» (RN-CER-07).
  await iniciarSesionEnNavegador(page, (await andina(mundo)).maria);
  await page.goto('/admin/calificaciones');
  await page.getByRole('button', { name: /^Requieren acción · \d+$/ }).click();
  const fila = page
    .getByRole('list', { name: 'Trabajadores' })
    .getByRole('button', { expanded: false })
    .filter({ hasText: 'Rosa Quispe' });
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText('Vencido');
});

// ── CP-CER-03 · Verificación pública por QR (RN-CER-04) ──────────────────────

Dado(exacto('un código FS-SST-2026-7KQ2M9XA (decisión #27)'), async ({ mundo, bloquear }) => {
  // El código es único en toda la base: un escenario a la vez, y se borra el de una corrida anterior.
  await bloquear('verificacion-publica');
  const anterior = await bd().certificado.findUnique({ where: { codigo: CODIGO_QR } });
  if (anterior !== null) {
    await bd().recertificacion.deleteMany({ where: { certificado_anterior_id: anterior.id } });
    await bd().certificado.delete({ where: { id: anterior.id } });
  }
  const e = estado(mundo);
  e.curso = await crearCursoReporte(
    (await andina(mundo)).empresa,
    'Seguridad y Salud en el Trabajo',
  );
  const a = await andina(mundo);
  e.usuario = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
  await bd().usuario.update({ where: { id: e.usuario }, data: { apellido_materno: 'Huamán' } });
  e.matricula = await matriculaAprobada({
    empresa: a.empresa,
    usuario: e.usuario,
    curso: e.curso.id,
  });
  e.cert = await certificarEn(e.matricula, {
    estado: 'vigente',
    emitido: dia('2026-06-10'),
    codigo: CODIGO_QR,
  });
});

Cuando(exacto('Abre /verificar/FS-SST-2026-7KQ2M9XA'), async ({ page }) => {
  await page.goto(`/verificar/${CODIGO_QR}`);
  await expect(
    page.getByRole('heading', { name: 'Verificación de certificado', level: 1 }),
  ).toBeVisible();
});

Entonces(exacto('Muestra nombre, curso, fecha y vigencia'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await expect(page.getByText('Vigente', { exact: true })).toBeVisible();
  await expect(page.getByText('Norma Quispe Huamán', { exact: true })).toBeVisible();
  await expect(page.getByText(exigir(e.curso, 'el curso').titulo, { exact: true })).toBeVisible();
  await expect(page.getByText('10/06/2026', { exact: true })).toBeVisible();
  await expect(page.getByText('Vigente hasta')).toBeVisible();
  await expect(page.getByText('10/06/2027', { exact: true })).toBeVisible();
});

Entonces(exacto('No muestra el DNI completo'), async ({ page, mundo }) => {
  const u = await bd().usuario.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).usuario, 'el trabajador') },
  });
  expect(await page.locator('body').innerText()).not.toContain(u.nro_documento);
  const r = await api('GET', `/verificar/${CODIGO_QR}`);
  expect(JSON.stringify(r.cuerpo)).not.toContain(u.nro_documento);
});

// ── CP-CER-04 · Formato y unicidad del código (RN-CER-03) ─────────────────────

Dado(exacto('un trabajador aprueba SST en 2026'), async ({ mundo }) => {
  const e = estado(mundo);
  e.r = await prepararRendicion(await andina(mundo), {
    titulo: 'Seguridad y Salud en el Trabajo',
    nombres: 'Norma',
    paterno: 'Quispe',
  });
  expect(hoyLima().getUTCFullYear()).toBe(2026);
  const visto = await rendir(e.r, 9);
  expect(visto.resultado?.aprobado).toBe(true);
});

Cuando(exacto('Se emite su certificado'), async ({ mundo }) => {
  const e = estado(mundo);
  const c = await bd().certificado.findUniqueOrThrow({
    where: { matricula_id: exigir(e.r, 'la matrícula').matricula },
  });
  e.codigos.push(c.codigo);
});

Cuando(exacto('Otro trabajador aprueba SST y se emite el suyo'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = exigir(e.r, 'la matrícula');
  const a = await andina(mundo);
  const usuario = await trabajadorDe(a.empresa, 'David', 'Pari');
  const m = await matricularCompleto(a.empresa, usuario, r.curso);
  expect((await rendir({ ...r, usuario, matricula: m }, 8)).resultado?.aprobado).toBe(true);
  e.codigos.push((await bd().certificado.findUniqueOrThrow({ where: { matricula_id: m } })).codigo);
});

Cuando(
  exacto('Se intenta guardar en la base un certificado con un código ya usado'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = exigir(e.r, 'la matrícula');
    const a = await andina(mundo);
    const m = await matriculaAprobada({
      empresa: a.empresa,
      usuario: await trabajadorDe(a.empresa, 'Rosa', 'Mamani'),
      curso: r.curso,
    });
    e.errorRepetido = await certificarEn(m, {
      estado: 'vigente',
      emitido: hoyLima(),
      codigo: exigir(e.codigos[0], 'el primer código'),
    }).then(
      () => undefined,
      (error: unknown) => error,
    );
  },
);

Entonces(
  exacto('El código cumple FS-SST-2026-<8 caracteres aleatorios>, sin I, L, O ni U'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const curso = await bd().curso.findUniqueOrThrow({
      where: { id: exigir(e.r, 'el curso').curso },
    });
    expect(e.codigos).toHaveLength(2);
    for (const codigo of e.codigos) {
      expect(codigo).toMatch(new RegExp(`^FS-${curso.codigo}-2026-${SUFIJO}$`));
    }
  },
);

Entonces(exacto('Los dos códigos son distintos y no son consecutivos'), ({ mundo }) => {
  const [uno, dos] = estado(mundo).codigos.map((c) => c.slice(-8));
  expect(uno).not.toBe(dos);
  const valor = (s: string) => {
    let n = 0n;
    for (let i = 0; i < s.length; i++) {
      n = n * 32n + BigInt('0123456789ABCDEFGHJKMNPQRSTVWXYZ'.indexOf(s.charAt(i)));
    }
    return n;
  };
  const diferencia = valor(exigir(uno, 'el código')) - valor(exigir(dos, 'el código'));
  expect(diferencia === 1n || diferencia === -1n).toBe(false);
});

Entonces(exacto('La base rechaza el código repetido'), ({ mundo }) => {
  const error = estado(mundo).errorRepetido as { code?: string } | undefined;
  expect(error?.code).toBe('P2002');
});

// ── CP-CER-05 · Recertificación al pasar a por vencer (RN-CER-05, P-103) ──────

Dado(
  exacto(
    'un certificado vigente de SST que vence en 30 días, en una empresa con la alerta en 30 días',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    e.curso = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    // El job corre el 05/11/2026: el certificado vence el 05/12/2026.
    const c = await conCertificado(mundo, {
      nombres: 'Norma',
      curso: e.curso,
      estado: 'vigente',
      emitido: dia('2025-12-05'),
    });
    Object.assign(e, { usuario: c.usuario, matricula: c.matricula, cert: c.cert });
    const empresa = await bd().empresa.findUniqueOrThrow({ where: { id: a.empresa } });
    expect(empresa.alerta_vencimiento_dias).toBe(30);
  },
);

Cuando(exacto('Corre el job diario de las 00:05'), async ({ mundo }) => {
  await correr(mundo, a005(dia('2026-11-05')));
});

Cuando(exacto('Corre otra vez al día siguiente'), async ({ mundo }) => {
  await correr(mundo, a005(dia('2026-11-06')));
});

Entonces(exacto('El certificado pasa a por_vencer'), async ({ mundo }) => {
  expect((await certificado(exigir(estado(mundo).cert, 'el certificado').id)).estado).toBe(
    'por_vencer',
  );
});

Entonces(exacto('La matrícula anterior sigue en aprobado'), async ({ mundo }) => {
  expect((await matricula(exigir(estado(mundo).matricula, 'la matrícula'))).estado).toBe(
    'aprobado',
  );
});

Entonces(
  exacto(
    'Se crea una matrícula de SST en no_iniciado, con origen recertificacion, y su registro en recertificacion',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const recert = await recertificacionDe(exigir(e.cert, 'el certificado').id);
    expect(recert?.matricula_nueva).toMatchObject({
      estado: 'no_iniciado',
      origen: 'recertificacion',
      usuario_id: e.usuario,
      curso_id: exigir(e.curso, 'el curso').id,
    });
  },
);

Entonces(exacto('El trabajador y el admin de la empresa reciben el aviso'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(await avisosDe(exigir(e.usuario, 'el trabajador'))).toEqual(['certificado_por_vencer']);
  expect(await avisosDe((await andina(mundo)).maria)).toEqual(['certificados_por_vencer_resumen']);
});

Entonces(exacto('La segunda corrida no crea otra matrícula'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.corridas[1]).toMatchObject({ por_vencer: 0, recertificaciones: 0, avisos: 0 });
  expect(
    await bd().matricula.count({
      where: { usuario_id: e.usuario, origen: 'recertificacion' },
    }),
  ).toBe(1);
  // Ni otro aviso.
  expect(await avisosDe(exigir(e.usuario, 'el trabajador'))).toHaveLength(1);
});

// ── CP-CER-07 · Aprobar la recertificación (RN-CER-02, RN-RUT-03) ─────────────

Dado(
  exacto('un certificado de SST por vencer el 05/12/2026 y su matrícula de recertificación'),
  async ({ mundo }) => {
    // La aprobación es real (hoy): el certificado anterior vence dentro de 15 días.
    const e = estado(mundo);
    const a = await andina(mundo);
    e.r = await prepararRendicion(a, {
      titulo: 'Seguridad y Salud en el Trabajo',
      nombres: 'Norma',
      paterno: 'Quispe',
    });
    await bd().matricula.update({
      where: { id: e.r.matricula },
      data: { estado: 'aprobado', nota_final: 15 },
    });
    e.venceAnterior = sumarDias(hoyLima(), 15);
    e.cert = await certificarEn(e.r.matricula, {
      estado: 'vigente',
      emitido: sumarMeses(e.venceAnterior, -12),
      vence: e.venceAnterior,
    });
    await correr(mundo);
    const recert = await recertificacionDe(e.cert.id);
    expect((await certificado(e.cert.id)).estado).toBe('por_vencer');
    e.recert = exigir(recert?.matricula_nueva_id, 'la matrícula de recertificación');
  },
);

Cuando(exacto('Aprueba la recertificación el 20/11/2026'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = exigir(e.r, 'la matrícula');
  const recert = exigir(e.recert, 'la recertificación');
  // Termina las lecciones de la recertificación (RN-PRO-05) y aprueba la evaluación.
  await bd().matricula.update({
    where: { id: recert },
    data: { estado: 'completado', avance_pct: 100 },
  });
  expect((await rendir({ ...r, matricula: recert }, 9)).resultado?.aprobado).toBe(true);
  e.estadoAntesDelJob = (await certificado(exigir(e.cert, 'el certificado').id)).estado;
});

Cuando(exacto('Corre el job diario el 06/12/2026'), async ({ mundo }) => {
  // El día siguiente al vencimiento del anterior.
  await correr(mundo, a005(sumarDias(exigir(estado(mundo).venceAnterior, 'el vencimiento'), 1)));
});

Entonces(
  exacto('El certificado nuevo vence el 20/11/2027, 12 meses desde su emisión'),
  async ({ mundo }) => {
    const nuevo = await bd().certificado.findUniqueOrThrow({
      where: { matricula_id: exigir(estado(mundo).recert, 'la recertificación') },
    });
    expect(isoDia(nuevo.emitido_en)).toBe(isoDia(hoyLima()));
    expect(isoDia(nuevo.vence_en)).toBe(isoDia(sumarMeses(hoyLima(), 12)));
    expect(nuevo.estado).toBe('vigente');
  },
);

Entonces(
  exacto('El anterior sigue hasta el 05/12/2026 y después queda vencido'),
  async ({ mundo }) => {
    const e = estado(mundo);
    expect(e.estadoAntesDelJob).toBe('por_vencer');
    const anterior = await certificado(exigir(e.cert, 'el certificado').id);
    expect(isoDia(anterior.vence_en)).toBe(isoDia(exigir(e.venceAnterior, 'el vencimiento')));
    expect(anterior.estado).toBe('vencido');
    expect((await matricula(exigir(e.r, 'la matrícula').matricula)).estado).toBe('vencido');
  },
);

Entonces(exacto('RN-RUT-03 no impide la matrícula de recertificación'), async ({ mundo }) => {
  const m = await matricula(exigir(estado(mundo).recert, 'la recertificación'));
  expect(m.origen).toBe('recertificacion');
  expect(m.estado).toBe('aprobado');
});

// ── CP-CER-08 · Días de alerta propios de la empresa (RN-CER-05) ──────────────

Dado(
  exacto(
    'una empresa con alerta_vencimiento_dias = 60 y otra con 30, cada una con un certificado que vence en 60 días',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const primera = await andina(mundo);
    await bd().empresa.update({
      where: { id: primera.empresa },
      data: { alerta_vencimiento_dias: 60 },
    });
    e.curso = await crearCursoReporte(primera.empresa, 'Seguridad y Salud en el Trabajo');
    // El job corre el 05/12/2026: vencen el 03/02/2027, a 60 días.
    const uno = await conCertificado(mundo, {
      nombres: 'Norma',
      curso: e.curso,
      estado: 'vigente',
      emitido: dia('2026-02-03'),
    });
    Object.assign(e, { usuario: uno.usuario, cert: uno.cert });
    e.otra = await crearAndina();
    const curso = await crearCursoReporte(e.otra.empresa, 'Seguridad y Salud en el Trabajo');
    const usuario = await trabajadorDe(e.otra.empresa, 'David', 'Pari');
    const m = await matriculaAprobada({ empresa: e.otra.empresa, usuario, curso: curso.id });
    e.otroCert = await certificarEn(m, { estado: 'vigente', emitido: dia('2026-02-03') });
  },
);

Cuando(exacto('Corre el job diario'), async ({ mundo }) => {
  const e = estado(mundo);
  await correr(mundo, a005(dia('2026-12-05')), [
    (await andina(mundo)).empresa,
    exigir(e.otra, 'la otra empresa').empresa,
  ]);
});

Entonces(
  exacto('El de la primera pasa a por_vencer, se crea la recertificación y sale el aviso'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const cert = exigir(e.cert, 'el certificado');
    expect((await certificado(cert.id)).estado).toBe('por_vencer');
    expect(await recertificacionDe(cert.id)).not.toBeNull();
    expect(await avisosDe(exigir(e.usuario, 'el trabajador'))).toEqual(['certificado_por_vencer']);
  },
);

Entonces(exacto('El de la segunda sigue vigente'), async ({ mundo }) => {
  const otro = exigir(estado(mundo).otroCert, 'el otro certificado');
  expect((await certificado(otro.id)).estado).toBe('vigente');
  expect(await recertificacionDe(otro.id)).toBeNull();
});

// ── CP-CER-09 · Límite de consultas de verificación (RN-CER-04) ───────────────

Dado(exacto('un certificado vigente'), async ({ mundo, bloquear }) => {
  // El límite es por IP y la web también consulta /verificar: un escenario a la vez.
  await bloquear('verificacion-publica');
  const e = estado(mundo);
  e.curso = await crearCursoReporte(
    (await andina(mundo)).empresa,
    'Seguridad y Salud en el Trabajo',
  );
  e.cert = (
    await conCertificado(mundo, { curso: e.curso, estado: 'vigente', emitido: hoyLima() })
  ).cert;
});

const verificarDesde = (host: string, codigo: string) =>
  fetch(`http://${host}:${URL_API_E2E.port}/v1/verificar/${codigo}`);

Cuando(
  exacto('Consulta /verificar/{codigo} 31 veces en un minuto desde la misma IP'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const codigo = exigir(e.cert, 'el certificado').codigo;
    const respuestas: number[] = [];
    let espera = 0;
    for (let i = 0; i < 31; i++) {
      const r = await verificarDesde('127.0.0.1', codigo);
      respuestas.push(r.status);
      if (r.status === 429) espera = Number(r.headers.get('retry-after'));
      await r.body?.cancel();
    }
    mundo.respuestas = respuestas;
    mundo.espera = espera;
  },
);

Cuando(exacto('Consulta desde otra IP'), async ({ mundo }) => {
  const r = await verificarDesde('[::1]', exigir(estado(mundo).cert, 'el certificado').codigo);
  mundo.otraIp = r.status;
  await r.body?.cancel();
});

Entonces(exacto('Las primeras 30 responden'), ({ mundo }) => {
  expect((mundo.respuestas as number[]).slice(0, 30)).toEqual(Array<number>(30).fill(200));
});

Entonces(exacto('La 31 responde 429'), ({ mundo }) => {
  expect((mundo.respuestas as number[])[30]).toBe(429);
  expect(mundo.espera).toBeGreaterThan(0);
});

Entonces(exacto('La otra IP recibe respuesta'), async ({ mundo, $testInfo }) => {
  expect(mundo.otraIp).toBe(200);
  // Antes de soltar el bloqueo espera a que se libere el límite de 127.0.0.1, que puede ser la IP
  // con la que la web consulta la API en los otros escenarios.
  $testInfo.setTimeout($testInfo.timeout + 70_000);
  await new Promise((r) => setTimeout(r, (Number(mundo.espera) + 1) * 1000));
});

// ── CP-CER-11 · Mis certificados y descarga solo del propio (RN-SEG-08) ──────

Dado(
  exacto(
    'Norma Quispe con SST aprobado (certificado vigente) y ALT vencido, y David Pari con RCP por vencer',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    e.norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
    e.david = await trabajadorDe(a.empresa, 'David', 'Pari');
    const hoy = hoyLima();
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    const alt = await crearCursoReporte(a.empresa, 'Trabajos en altura');
    const rcp = await crearCursoReporte(a.empresa, 'Primeros auxilios y RCP');
    const c = async (
      usuario: string,
      curso: CursoReporte,
      est: 'vigente' | 'por_vencer' | 'vencido',
      emitido: Date,
    ) => ({
      ...(await conCertificado(mundo, { usuario, curso, estado: est, emitido })).cert,
      curso: curso.titulo,
    });
    e.certs = {
      sst: await c(e.norma, sst, 'vigente', sumarDias(hoy, -60)),
      alt: await c(e.norma, alt, 'vencido', sumarDias(hoy, -400)),
      rcp: await c(e.david, rcp, 'por_vencer', sumarDias(hoy, -350)),
    };
  },
);

Cuando(
  exacto('Norma abre «Mis certificados» (GET /v1/me/certificados)'),
  async ({ page, mundo }) => {
    await iniciarSesionEnNavegador(page, exigir(estado(mundo).norma, 'Norma'));
    const lista = page.waitForResponse((r) => r.url().endsWith('/v1/me/certificados'));
    await page.goto('/certificados');
    expect((await lista).status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Mis certificados', level: 1 })).toBeVisible();
    await expect(
      page.getByText('Tus certificados son verificables públicamente mediante código QR.'),
    ).toBeVisible();
  },
);

const tarjeta = (page: Page, codigo: string) => page.locator(`[data-certificado="${codigo}"]`);

Cuando(exacto('Descarga el PDF de su certificado de SST'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const sst = exigir(e.certs?.sst, 'el certificado de SST');
  const descarga = page.waitForEvent('download');
  await tarjeta(page, sst.codigo)
    .getByRole('button', { name: /^Descargar PDF/ })
    .click();
  const d = await descarga;
  const ruta = await d.path();
  e.descarga = {
    nombre: d.suggestedFilename(),
    inicio: (await readFile(ruta)).subarray(0, 5).toString(),
  };
});

Cuando(
  exacto('Pide el PDF del certificado de RCP de David (GET /v1/certificados/{id}/pdf)'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = await api('GET', `/certificados/${exigir(e.certs?.rcp, 'el de David').id}/pdf`, {
      token: await tokenDe(exigir(e.norma, 'Norma')),
    });
    e.ajeno = { estado: r.estado, codigo: (r.cuerpo.error as { codigo: string }).codigo };
  },
);

Entonces(
  exacto('Ve SST «Vigente» y ALT «Vencido», con código, emisión y vencimiento'),
  async ({ page, mundo }) => {
    const e = estado(mundo);
    for (const [clave, etiqueta] of [
      ['sst', 'Vigente'],
      ['alt', 'Vencido'],
    ] as const) {
      const c = exigir(e.certs?.[clave], clave);
      const fila = await certificado(c.id);
      const t = tarjeta(page, c.codigo);
      await expect(t.getByRole('heading', { name: c.curso })).toBeVisible();
      await expect(t.getByText(etiqueta, { exact: true })).toBeVisible();
      await expect(t.getByText(`Código ${c.codigo}`)).toBeVisible();
      const f = (d: Date) => isoDia(d).split('-').reverse().join('/');
      await expect(t).toContainText(`Emitido: ${f(fila.emitido_en)} · Vence: ${f(fila.vence_en)}`);
    }
  },
);

Entonces(exacto('No ve el certificado de David'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await expect(
    page.getByRole('list', { name: 'Mis certificados' }).getByRole('listitem'),
  ).toHaveCount(2);
  await expect(tarjeta(page, exigir(e.certs?.rcp, 'el de David').codigo)).toHaveCount(0);
});

Entonces(exacto('El PDF de SST se descarga'), ({ mundo }) => {
  const e = estado(mundo);
  expect(e.descarga).toEqual({
    nombre: `Certificado-${exigir(e.certs?.sst, 'SST').codigo}.pdf`,
    inicio: '%PDF-',
  });
});

Entonces(exacto('El de David responde 404 NO_ENCONTRADO'), ({ mundo }) => {
  expect(estado(mundo).ajeno).toEqual({ estado: 404, codigo: 'NO_ENCONTRADO' });
});

Entonces(
  exacto('«Copiar enlace de verificación» copia /verificar/{codigo}'),
  async ({ page, mundo }) => {
    const codigo = exigir(estado(mundo).certs?.sst, 'SST').codigo;
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await tarjeta(page, codigo)
      .getByRole('button', { name: /^Copiar enlace de verificación/ })
      .click();
    const esperado = `${new URL(page.url()).origin}/verificar/${codigo}`;
    await expect(page.getByText(`Enlace de verificación copiado: ${esperado}`)).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(esperado);
  },
);

// ── CP-CER-12 · El certificado se emite al aprobar (P-103, decisión #156) ─────

Dado(
  exacto(
    'un trabajador de Empresa Andina (vigencia 12 meses) con EPP completado y sin certificado',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    expect(
      (await bd().empresa.findUniqueOrThrow({ where: { id: a.empresa } }))
        .vigencia_certificado_meses,
    ).toBe(12);
    e.r = await prepararRendicion(a, {
      titulo: 'Uso correcto de EPP',
      nombres: 'Norma',
      paterno: 'Quispe',
    });
    expect(await bd().certificado.count({ where: { usuario_id: e.r.usuario } })).toBe(0);
  },
);

const BUENA = 'Bloquear y etiquetar';
const MALA = 'Seguir trabajando';

Cuando(
  exacto('Aprueba la evaluación final con 16.0 el 10/12/2026 a las 23:30, hora de Lima'),
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const r = exigir(e.r, 'la matrícula');
    await iniciarSesionEnNavegador(page, r.usuario);
    await page.goto(`/cursos/${r.curso}/evaluacion`);
    await page.getByRole('button', { name: 'Comenzar evaluación' }).click();
    for (let k = 0; k < 10; k++) {
      await expect(page.getByText(`Pregunta ${k + 1} de 10`, { exact: true })).toBeVisible();
      const guardado = page.waitForResponse(
        (x) => x.url().includes('/respuestas') && x.request().method() === 'PUT',
      );
      await page.getByRole('radio', { name: k < 8 ? BUENA : MALA }).check();
      expect((await guardado).status()).toBe(200);
      if (k < 9) await page.getByRole('button', { name: 'Siguiente →' }).click();
    }
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    const envio = page.waitForResponse(
      (x) => x.url().endsWith('/enviar') && x.request().method() === 'POST',
    );
    await page.getByRole('button', { name: '¿Confirmar envío? (10/10 respondidas)' }).click();
    const respuesta = await envio;
    expect(respuesta.status()).toBe(200);
    e.envio = (await respuesta.json()) as Record<string, unknown>;
  },
);

Entonces(
  exacto('En la misma respuesta la matrícula queda aprobado y existe su certificado vigente'),
  async ({ mundo }) => {
    const e = estado(mundo);
    expect(e.envio).toMatchObject({
      resultado: { nota: 16, aprobado: true },
      matricula: { estado: 'aprobado' },
    });
    const c = await bd().certificado.findUniqueOrThrow({
      where: { matricula_id: exigir(e.r, 'la matrícula').matricula },
    });
    expect(c.estado).toBe('vigente');
    e.cert = { id: c.id, codigo: c.codigo };
  },
);

Entonces(exacto('emitido_en es 10/12/2026 y vence_en es 10/12/2027'), async ({ mundo }) => {
  const c = await certificado(exigir(estado(mundo).cert, 'el certificado').id);
  expect(isoDia(c.emitido_en)).toBe(isoDia(hoyLima()));
  expect(isoDia(c.vence_en)).toBe(isoDia(sumarMeses(hoyLima(), 12)));
});

Entonces(exacto('El código cumple FS-EPP-2026-<8 caracteres>'), async ({ mundo }) => {
  const e = estado(mundo);
  const curso = await bd().curso.findUniqueOrThrow({
    where: { id: exigir(e.r, 'el curso').curso },
  });
  expect(exigir(e.cert, 'el certificado').codigo).toMatch(
    new RegExp(`^FS-${curso.codigo}-${String(hoyLima().getUTCFullYear())}-${SUFIJO}$`),
  );
});

Entonces(
  exacto('La pantalla de resultado muestra «Ver mi certificado», que abre Mis certificados'),
  async ({ page, mundo }) => {
    await expect(page.getByRole('heading', { name: '¡Aprobaste la evaluación!' })).toBeVisible();
    await page.getByRole('link', { name: 'Ver mi certificado' }).last().click();
    await expect(page).toHaveURL(/\/certificados$/);
    await expect(page.getByRole('heading', { name: 'Mis certificados', level: 1 })).toBeVisible();
    await expect(tarjeta(page, exigir(estado(mundo).cert, 'el certificado').codigo)).toContainText(
      'Vigente',
    );
  },
);

Entonces(
  exacto('En la campana aparece «Ya tienes tu certificado de Uso correcto de EPP»'),
  async ({ page, mundo }) => {
    const curso = await bd().curso.findUniqueOrThrow({
      where: { id: exigir(estado(mundo).r, 'el curso').curso },
    });
    await page.getByRole('button', { name: /^Notificaciones/ }).click();
    await expect(page.getByText(`Ya tienes tu certificado de ${curso.titulo}`)).toBeVisible();
    expect(curso.titulo.startsWith('Uso correcto de EPP')).toBe(true);
  },
);

Entonces(
  exacto('El único correo que sale es «¡Aprobaste Uso correcto de EPP!» (RN-NOT-08)'),
  async ({ mundo }) => {
    const { usuario } = exigir(estado(mundo).r, 'el trabajador');
    // Va en cola (T-135 #562); de noche queda programado para las 07:00.
    const claves = async () =>
      (
        await bd().envioMensaje.findMany({
          where: { usuario_id: usuario },
          select: { plantilla: { select: { clave: true } } },
        })
      ).map((x) => x.plantilla.clave);
    await expect.poll(claves, { timeout: 15_000 }).toEqual(['curso_aprobado']);
  },
);

// ── CP-CER-13 · Certificados por vencer en Inicio (P-103, punto 7) ────────────

Dado(
  exacto(
    'David Pari con RCP por vencer y su matrícula de recertificación no_iniciado, y Norma Quispe sin certificados por vencer',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    e.david = await trabajadorDe(a.empresa, 'David', 'Pari');
    e.norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
    e.curso = await crearCursoReporte(a.empresa, 'Primeros auxilios y RCP');
    e.venceAnterior = sumarDias(hoyLima(), 20);
    const david = await conCertificado(mundo, {
      usuario: e.david,
      curso: e.curso,
      estado: 'vigente',
      emitido: sumarMeses(e.venceAnterior, -12),
      vence: e.venceAnterior,
    });
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    await conCertificado(mundo, {
      usuario: e.norma,
      curso: sst,
      estado: 'vigente',
      emitido: sumarDias(hoyLima(), -30),
    });
    await correr(mundo);
    e.cert = david.cert;
    expect((await certificado(david.cert.id)).estado).toBe('por_vencer');
    const recert = await recertificacionDe(david.cert.id);
    expect(recert?.matricula_nueva.estado).toBe('no_iniciado');
    e.recert = recert?.matricula_nueva_id;
  },
);

const bloquePorVencer = (page: Page) =>
  page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Certificados por vencer', level: 2 }),
  });

async function abrirInicio(page: Page, usuario: string): Promise<void> {
  await page.context().clearCookies();
  await iniciarSesionEnNavegador(page, usuario);
  await page.goto('/inicio');
  await expect(page.getByRole('heading', { name: /^Hola, / })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Continúa donde lo dejaste' })).toBeVisible();
}

Cuando(exacto('Cada uno abre Inicio'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await abrirInicio(page, exigir(e.norma, 'Norma'));
  e.bloqueNorma = await bloquePorVencer(page).count();
  await abrirInicio(page, exigir(e.david, 'David'));
  e.bloqueDavid = await bloquePorVencer(page).innerText();
});

Cuando(exacto('David pulsa «Recertificar»'), async ({ page, mundo }) => {
  const curso = exigir(estado(mundo).curso, 'el curso');
  await bloquePorVencer(page)
    .getByRole('link', { name: `Recertificar ${curso.titulo}` })
    .click();
});

Entonces(
  exacto('David ve el bloque «Certificados por vencer» con RCP y su fecha de vencimiento'),
  ({ mundo }) => {
    const e = estado(mundo);
    const fecha = isoDia(exigir(e.venceAnterior, 'el vencimiento')).split('-').reverse().join('/');
    expect(e.bloqueDavid).toContain(exigir(e.curso, 'el curso').titulo);
    expect(e.bloqueDavid).toContain(`Vence el ${fecha}`);
    expect(e.bloqueDavid).toContain('Recertificar');
  },
);

Entonces(exacto('Norma no ve el bloque'), ({ mundo }) => {
  expect(estado(mundo).bloqueNorma).toBe(0);
});

Entonces(
  exacto('«Recertificar» abre el curso de la matrícula de recertificación'),
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const curso = exigir(e.curso, 'el curso');
    await expect(page).toHaveURL(new RegExp(`/cursos/${curso.id}$`));
    await expect(page.getByRole('heading', { name: curso.titulo, level: 2 })).toBeVisible();
    const r = await api('GET', `/cursos/${curso.id}`, {
      token: await tokenDe(exigir(e.david, 'David')),
    });
    expect((r.cuerpo.mi_matricula as { id: string }).id).toBe(e.recert);
  },
);

// ── CP-CER-14 · Certificados de lo aprobado antes de la etapa 2 (P-103, punto 2) ──

Dado(
  exacto(
    'una base con la etapa 1 en la que hay tres matrículas aprobadas sin certificado, aprobadas hace 2 meses, hace 11 meses y 10 días, y hace 13 meses',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const r = await prepararRendicion(a, { titulo: 'Seguridad y Salud en el Trabajo' });
    const ahora = new Date();
    const hace = (meses: number, dias = 0) => {
      const d = new Date(ahora);
      d.setUTCMonth(d.getUTCMonth() - meses);
      d.setUTCDate(d.getUTCDate() - dias);
      return d;
    };
    e.aprobadas = [];
    for (const [k, enviado] of [hace(2), hace(11, 10), hace(13)].entries()) {
      const usuario =
        k === 0
          ? r.usuario
          : await trabajadorDe(a.empresa, ['Juan', 'Rosa', 'Luis'][k] ?? 'Juan', 'Pérez');
      const m = k === 0 ? r.matricula : await matricularCompleto(a.empresa, usuario, r.curso);
      await bd().matricula.update({
        where: { id: m },
        data: { estado: 'aprobado', nota_final: 16 },
      });
      await bd().intento.create({
        data: {
          evaluacion_id: r.evaluacion,
          matricula_id: m,
          nro: 1,
          preguntas_sorteadas: [],
          estado: 'enviado',
          iniciado_en: new Date(enviado.getTime() - 20 * 60_000),
          enviado_en: enviado,
          nota: 16,
          aprobado: true,
        },
      });
      e.aprobadas.push({ matricula: m, usuario, enviado });
    }
  },
);

Cuando(
  exacto('Se despliega la etapa 2 y corre la tarea de certificados pendientes'),
  async ({ mundo }) => {
    await correr(mundo);
  },
);

Cuando(exacto('La tarea corre otra vez'), async ({ mundo }) => {
  await correr(mundo);
});

const certificadosDe = async (mundo: Mundo) =>
  Promise.all(
    exigir(estado(mundo).aprobadas, 'las matrículas').map((a) =>
      bd().certificado.findUniqueOrThrow({
        where: { matricula_id: a.matricula },
        include: { recertificacion: true, matricula: { select: { estado: true } } },
      }),
    ),
  );

const fechaLima = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(d);

Entonces(
  exacto('Las tres tienen certificado, emitido en la fecha de su intento aprobado'),
  async ({ mundo }) => {
    const certs = await certificadosDe(mundo);
    expect(certs.map((c) => isoDia(c.emitido_en))).toEqual(
      exigir(estado(mundo).aprobadas, 'las matrículas').map((a) => fechaLima(a.enviado)),
    );
    expect(estado(mundo).corridas[0]?.emitidos).toBe(3);
  },
);

Entonces(exacto('Quedan vigente, por vencer y vencido, en ese orden'), async ({ mundo }) => {
  expect((await certificadosDe(mundo)).map((c) => c.estado)).toEqual([
    'vigente',
    'por_vencer',
    'vencido',
  ]);
});

Entonces(exacto('Las dos últimas tienen su matrícula de recertificación'), async ({ mundo }) => {
  expect((await certificadosDe(mundo)).map((c) => c.recertificacion !== null)).toEqual([
    false,
    true,
    true,
  ]);
});

Entonces(exacto('La matrícula de la vencida queda en vencido'), async ({ mundo }) => {
  expect((await certificadosDe(mundo)).map((c) => c.matricula.estado)).toEqual([
    'aprobado',
    'aprobado',
    'vencido',
  ]);
});

Entonces(exacto('No sale ningún aviso'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.corridas.map((c) => c.avisos)).toEqual([0, 0]);
  for (const a of exigir(e.aprobadas, 'las matrículas')) {
    expect(await avisosDe(a.usuario)).toEqual([]);
    expect(await bd().notificacion.count({ where: { usuario_id: a.usuario } })).toBe(0);
  }
});

Entonces(exacto('La segunda corrida no crea nada'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.corridas[1]).toEqual({
    emitidos: 0,
    por_vencer: 0,
    vencidos: 0,
    recertificaciones: 0,
    avisos: 0,
  });
  expect(
    await bd().certificado.count({ where: { empresa_id: (await andina(mundo)).empresa } }),
  ).toBe(3);
});

// ── CP-CER-10 · Contenido del certificado en PDF (RN-CER-01, decisión #28) ────

Dado(
  exacto('un trabajador aprobado de Empresa Andina, que tiene logo propio'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    // Logo propio en el almacenamiento privado (empresa.logo_url con la clave del archivo).
    const clave = `empresas/${a.empresa}/logo.png`;
    await guardarArchivo(
      clave,
      await readFile(
        resolve(import.meta.dirname, '../../../apps/web/public/marca/feseguros-logo.png'),
      ),
      'image/png',
    );
    await bd().empresa.update({ where: { id: a.empresa }, data: { logo_url: clave } });
    e.r = await prepararRendicion(a, {
      titulo: 'Uso correcto de EPP',
      nombres: 'Norma',
      paterno: 'Quispe',
    });
    await bd().curso.update({ where: { id: e.r.curso }, data: { duracion_min: 90 } });
    expect((await rendir(e.r, 8)).resultado?.aprobado).toBe(true);
  },
);

Cuando(exacto('Se emite el certificado'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = exigir(e.r, 'la matrícula');
  const c = await bd().certificado.findUniqueOrThrow({ where: { matricula_id: r.matricula } });
  e.cert = { id: c.id, codigo: c.codigo };
  const pdf = await fetch(`${URL_API_E2E.origin}/v1/certificados/${c.id}/pdf`, {
    headers: { authorization: `Bearer ${await tokenDe(r.usuario)}` },
  });
  expect(pdf.status).toBe(200);
  expect(pdf.headers.get('content-type')).toBe('application/pdf');
  mundo.pdf = new Uint8Array(await pdf.arrayBuffer());
});

Cuando(exacto('Se escanea su QR'), async ({ mundo }) => {
  mundo.leido = await leerPdfCertificado(mundo.pdf as Uint8Array);
});

const leido = (mundo: Mundo) => exigir(mundo.leido as PdfLeido | undefined, 'el PDF leído');

Entonces(
  exacto('Es A4 horizontal, con la marca FeSeguros y el logo de la empresa'),
  ({ mundo }) => {
    const pdf = leido(mundo);
    expect(pdf.ancho).toBeCloseTo(841.89, 1);
    expect(pdf.alto).toBeCloseTo(595.28, 1);
    expect(pdf.texto).toContain('Escuela de Prevención FeSeguros');
    // Logo de FeSeguros y logo de la empresa (sin logo, la razón social va en texto).
    expect(pdf.imagenes).toBe(2);
    expect(pdf.texto).not.toContain('EMPRESA ANDINA S.A.C.');
  },
);

Entonces(
  exacto(
    'Muestra nombre, documento parcialmente oculto, curso, horas, nota, emisión, vencimiento y código',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const pdf = leido(mundo);
    const c = await certificado(exigir(e.cert, 'el certificado').id);
    const u = await bd().usuario.findUniqueOrThrow({ where: { id: c.usuario_id } });
    const curso = await bd().curso.findUniqueOrThrow({ where: { id: c.curso_id } });
    const f = (d: Date) => isoDia(d).split('-').reverse().join('/');
    for (const t of [
      'Norma Quispe',
      curso.titulo,
      `DNI *****${u.nro_documento.slice(-3)} · Duración: 1.5 horas · Nota: 16.0`,
      `Emitido: ${f(c.emitido_en)} · Vence: ${f(c.vence_en)}`,
      `Código: ${c.codigo}`,
    ]) {
      expect(pdf.texto).toContain(t);
    }
    expect(pdf.texto).not.toContain(u.nro_documento);
  },
);

Entonces(exacto('Al pie dice «Plataforma operada por NOVIT Learning»'), ({ mundo }) => {
  expect(leido(mundo).texto).toContain('Plataforma operada por NOVIT Learning');
});

Entonces(
  exacto('El QR abre /verificar/{codigo} en el dominio del portal'),
  async ({ page, mundo }) => {
    const codigo = exigir(estado(mundo).cert, 'el certificado').codigo;
    const enlace = `${new URL(URL_WEB_E2E).origin}/verificar/${codigo}`;
    expect(leido(mundo).qr).toBe(enlace);
    await page.goto(enlace);
    await expect(page.getByText(`Código ${codigo}`)).toBeVisible();
    await expect(page.getByText('Vigente', { exact: true })).toBeVisible();
  },
);
