/**
 * Pasos de activacion-por-dni.feature del lado del admin de la empresa (HU-A14, #78): CP-ACT-11, 13,
 * 14, 16, 22 y 29 a 34. Las acciones del admin que el caso nombra en la pantalla («aprueba en
 * Activación → Solicitudes», «pulsa Desbloquear», «el panel muestra») van por /admin/activacion; el
 * resto, contra la API y los jobs (`dist/tarea-activacion.js` con --ahora). Cada escenario crea su
 * Empresa Andina con su póliza vigente, su enlace y su curso base.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page } from '@playwright/test';
import type ExcelJS from 'exceljs';
import {
  api,
  iniciarSesionEnNavegador,
  type RespuestaApi,
  tokenDe,
  URL_API,
} from '../datos-acceso.js';
import {
  Celular,
  crearEmpresaConEnlace,
  crearPrematriculado,
  documentoLibre,
  type EmpresaActivacion,
  enlaceAprobadoDe,
  hastaPin,
  PIN,
  type Trabajador,
} from '../datos-activacion.js';
import { entornoTareas } from '../datos-certificados.js';
import { crearCategoria, crearCurso } from '../datos-cursos.js';
import { conectarWhatsappEnBase } from '../datos-integraciones.js';
import { bd, CLAVE_E2E, correoUnico, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const FUERA_DE_PLANILLA = 'No está en tu planilla SCTR. Pídele que solicite acceso desde el QR.';
const SIN_LISTA = 'Sin lista firmada';
const TAREA = resolve(import.meta.dirname, '../../../apps/api/dist/tarea-activacion.js');

interface Estado {
  e: EmpresaActivacion;
  cursoBase: string;
  sur: string;
  juan: Trabajador;
  pendiente: Trabajador;
  rosa: string;
  otroSupervisor: string;
  solicitud: string;
  solicitudLima: string;
  solicitudLima2: string;
  solicitudSur: string;
  documentoSolicitud: string;
  correoSolicitud: string;
  charla: string;
  respuestas: Record<string, RespuestaApi>;
  trabajadorSur: Trabajador;
  trabajadorLima: Trabajador;
  cel: Celular;
  activacion: string;
  creado: Date;
  resumenAntes: Record<string, unknown>;
  pdf: Uint8Array;
  excel: ExcelJS.Workbook;
  arequipa: string;
  jorge: string;
  opcionesSede: string[];
  sinDesborde360: boolean;
  sedeDeJorge: string | null;
  sedeDeRosa: string | null;
  rosaVeSede: number;
}

function leer<K extends keyof Estado>(m: Mundo, clave: K): Estado[K] {
  if (!(clave in m)) throw new Error(`El escenario no definió «${clave}».`);
  return m[clave] as Estado[K];
}
function guardar<K extends keyof Estado>(m: Mundo, clave: K, valor: Estado[K]): void {
  m[clave] = valor;
}
function respuesta(m: Mundo, nombre: string): RespuestaApi {
  const r = (m.respuestas as Record<string, RespuestaApi> | undefined)?.[nombre];
  if (r === undefined) throw new Error(`No hay respuesta «${nombre}».`);
  return r;
}
function anotar(m: Mundo, nombre: string, r: RespuestaApi): void {
  m.respuestas = {
    ...(m.respuestas ?? {}),
    [nombre]: r,
  };
}

/** Empresa Andina con enlace y el curso base de su aseguradora (decisión #16). */
async function empresaConCursoBase(m: Mundo): Promise<EmpresaActivacion> {
  const e = await crearEmpresaConEnlace();
  const categoria = await crearCategoria('Seguridad');
  const curso = await crearCurso({
    categoria: categoria.id,
    titulo: `Inducción SST ${randomUUID().slice(0, 8)}`,
    empresa: null,
    estado: 'publicado',
  });
  await bd().aseguradora.update({
    where: { id: e.aseguradora },
    data: { curso_base_id: curso.id },
  });
  guardar(m, 'e', e);
  guardar(m, 'cursoBase', curso.id);
  return e;
}

/** Trabajador activo en la planilla (ya se activó). */
async function activo(e: EmpresaActivacion, sede = e.sede): Promise<Trabajador> {
  const t = await crearPrematriculado(e);
  await bd().usuario.update({ where: { id: t.id }, data: { estado: 'activo', sede_id: sede } });
  return t;
}

async function supervisora(e: EmpresaActivacion, sede: string, nombres = 'Rosa'): Promise<string> {
  return crearUsuario(e.empresa, {
    nombres,
    paterno: 'Díaz',
    sede,
    email: correoUnico(`${nombres.toLowerCase()}.diaz`),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'supervisor', sede }],
  });
}

async function solicitud(
  e: EmpresaActivacion,
  o: { sede?: string; creado?: Date; documento?: string; correo?: string } = {},
): Promise<string> {
  const s = await bd().solicitudAcceso.create({
    data: {
      empresa_id: e.empresa,
      enlace_id: e.enlace,
      tipo_documento: 'dni',
      nro_documento: o.documento ?? documentoLibre('7', 8),
      nombres: 'Carla',
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      cargo: 'Operario',
      sede_id: o.sede ?? e.sede,
      correo: o.correo ?? correoUnico('carla.rojas'),
      estado: 'pendiente',
      inclusion_sctr: 'no_aplica',
      creado_en: o.creado ?? new Date(),
    },
  });
  return s.id;
}

const como = async (usuario: string) => ({ token: await tokenDe(usuario) });

/** Corre el job de la activación (`--tarea=diaria|seguimiento`) en el momento dado. */
async function correrTarea(
  tarea: 'diaria' | 'seguimiento',
  empresa: string,
  ahora: Date | Date[],
): Promise<void> {
  // Varios momentos van en un solo proceso, en orden: arrancar la API una vez por día simulado
  // hacía que CP-ACT-32 pasara los 30 s con la máquina cargada (T-68 #402).
  const momentos = (Array.isArray(ahora) ? ahora : [ahora]).map(
    (m) => `--ahora=${m.toISOString()}`,
  );
  await promisify(execFile)(
    process.execPath,
    [TAREA, `--tarea=${tarea}`, `--empresa=${empresa}`, ...momentos],
    {
      cwd: resolve(import.meta.dirname, '../../../apps/api'),
      env: entornoTareas(),
      timeout: 90_000,
    },
  );
}

/** Descarga un archivo de la API con la sesión de `usuario`. */
async function archivo(usuario: string, ruta: string): Promise<Uint8Array> {
  const r = await fetch(`${URL_API}/v1${ruta}`, {
    headers: { authorization: `Bearer ${await tokenDe(usuario)}` },
  });
  expect(r.status, ruta).toBe(200);
  return new Uint8Array(await r.arrayBuffer());
}

/** Texto de todas las páginas; pdf.js se queda con el buffer, por eso lee una copia. */
async function textoPdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const partes: string[] = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const pagina = await doc.getPage(n);
    partes.push(
      (await pagina.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' '),
    );
  }
  return partes.join(' ').replace(/\s+/g, ' ');
}

async function leerExcel(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  // exceljs es CommonJS: se carga con require, como en datos.ts.
  const Excel = createRequire(import.meta.url)('exceljs') as typeof ExcelJS;
  const libro = new Excel.Workbook();
  await libro.xlsx.load(bytes.buffer as ArrayBuffer);
  return libro;
}

const filas = (libro: ExcelJS.Workbook, hoja: string): string[][] => {
  const r: string[][] = [];
  libro.getWorksheet(hoja)?.eachRow((f) => {
    const celdas: string[] = [];
    f.eachCell({ includeEmpty: true }, (c) => celdas.push(c.text));
    r.push(celdas);
  });
  return r;
};

async function abrirActivacion(page: Page, usuario: string, pestana?: string): Promise<void> {
  await iniciarSesionEnNavegador(page, usuario);
  await page.goto(`/admin/activacion${pestana ? `?pestana=${pestana}` : ''}`);
  await expect(page.getByRole('tab', { name: 'Resumen' })).toBeVisible();
}

// ── CP-ACT-11 · Aprobación y alerta de inclusión SCTR (RN-ACT-10, RN-ACT-11) ─────────────────────

Dado(exacto('una solicitud pendiente'), async ({ mundo }) => {
  const e = await empresaConCursoBase(mundo);
  await activo(e);
  const correo = correoUnico('carla.rojas');
  const documento = documentoLibre('7', 8);
  guardar(mundo, 'solicitud', await solicitud(e, { documento, correo }));
  guardar(mundo, 'documentoSolicitud', documento);
  guardar(mundo, 'correoSolicitud', correo);
  guardar(
    mundo,
    'resumenAntes',
    (await api('GET', '/activacion/resumen', await como(e.maria))).cuerpo,
  );
});

Cuando(exacto('María Fuentes aprueba en Activación → Solicitudes'), async ({ mundo, page }) => {
  const e = leer(mundo, 'e');
  await abrirActivacion(page, e.maria, 'solicitudes');
  const fila = page.locator(`[data-solicitud="${leer(mundo, 'documentoSolicitud')}"]`);
  await fila.getByRole('button', { name: 'Aprobar' }).click();
  await expect(page.getByText(/^Aprobaste a .*Carla/)).toBeVisible();
  await expect(fila.getByText('Aprobada · inclusión SCTR pendiente')).toBeVisible();
});

Entonces(
  exacto(
    'Se crea el usuario pre_matriculado (origen solicitud) con matrícula en el curso base (decisiones #16 y #36)',
  ),
  async ({ mundo }) => {
    const e = leer(mundo, 'e');
    const u = await bd().usuario.findFirstOrThrow({
      where: { empresa_id: e.empresa, nro_documento: leer(mundo, 'documentoSolicitud') },
      include: { matriculas: true, activacion: true },
    });
    expect(u).toMatchObject({ estado: 'pre_matriculado', origen: 'solicitud' });
    expect(u.correo_verificado_en).not.toBeNull();
    expect(u.matriculas.map((x) => x.curso_id)).toEqual([leer(mundo, 'cursoBase')]);
    expect(u.activacion).toMatchObject({ canal_origen: 'solicitud', paso: 'pin' });
  },
);

Entonces(
  exacto(
    'El trabajador recibe un correo con un enlace personal de un solo uso, que vence en 7 días, para crear su PIN (decisión #36)',
  ),
  async ({ mundo }) => {
    const token = await enlaceAprobadoDe(leer(mundo, 'correoSolicitud'));
    expect(token).not.toBe('');
    const fila = await bd().tokenAcceso.findFirstOrThrow({
      where: {
        tipo: 'solicitud_aprobada',
        usuario: { nro_documento: leer(mundo, 'documentoSolicitud') },
      },
    });
    expect(fila.expira_en.getTime() - fila.creado_en.getTime()).toBe(7 * 86_400_000);
    expect(fila.usado_en).toBeNull();
  },
);

Entonces(
  exacto('inclusion_sctr = pendiente y aparece en la bandeja de la aseguradora'),
  async ({ mundo }) => {
    // La bandeja de inclusiones de la aseguradora es de HU-S05 (#79): aquí, el dato que la alimenta.
    const s = await bd().solicitudAcceso.findUniqueOrThrow({
      where: { id: leer(mundo, 'solicitud') },
    });
    expect(s).toMatchObject({ estado: 'aprobada', inclusion_sctr: 'pendiente' });
  },
);

Entonces(exacto('No suma al % de activación hasta ser incluido'), async ({ mundo }) => {
  const e = leer(mundo, 'e');
  const ahora = (await api('GET', '/activacion/resumen', await como(e.maria))).cuerpo;
  const antes = leer(mundo, 'resumenAntes');
  expect({ total: ahora.total, activados: ahora.activados }).toEqual({
    total: antes.total,
    activados: antes.activados,
  });
});

// ── CP-ACT-13 · Modo charla (RN-ACT-12) ───────────────────────────────────────────────────────────

Dado(exacto('Juan pre_matriculado sin correo ni celular'), async ({ mundo }) => {
  const e = await empresaConCursoBase(mundo);
  guardar(mundo, 'juan', await crearPrematriculado(e, { documento: '45781236' }));
  guardar(mundo, 'rosa', await supervisora(e, e.sede));
});

Cuando(
  exacto('Rosa Díaz crea una charla del curso base (SST en el piloto, decisión #16)'),
  async ({ mundo }) => {
    const r = await api('POST', '/charlas', {
      ...(await como(leer(mundo, 'rosa'))),
      cuerpo: {
        curso_id: leer(mundo, 'cursoBase'),
        fecha: new Date().toISOString(),
        duracion_min: 45,
        tipo: 'induccion',
        tema: 'Inducción en Seguridad y Salud en el Trabajo',
        capacitador: 'Rosa Díaz',
      },
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    guardar(mundo, 'charla', r.cuerpo.id as string);
  },
);

Cuando(exacto('Agrega el DNI 45781236 y el DNI 11111111'), async ({ mundo }) => {
  const sesion = await como(leer(mundo, 'rosa'));
  for (const dni of ['45781236', '11111111']) {
    anotar(
      mundo,
      dni,
      await api('POST', `/charlas/${leer(mundo, 'charla')}/asistentes`, {
        ...sesion,
        cuerpo: { tipo_documento: 'dni', nro_documento: dni },
      }),
    );
  }
});

Cuando(exacto('Cierra la charla'), async ({ mundo }) => {
  const r = await api(
    'POST',
    `/charlas/${leer(mundo, 'charla')}/cerrar`,
    await como(leer(mundo, 'rosa')),
  );
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  anotar(mundo, 'cierre', r);
});

Entonces(exacto('11111111 se rechaza: no está en la planilla'), ({ mundo }) => {
  expect(respuesta(mundo, '45781236').estado).toBe(201);
  const r = respuesta(mundo, '11111111');
  expect(r.estado).toBe(422);
  const error = r.cuerpo.error as { fields?: { mensaje: string }[] };
  expect(error.fields?.[0]?.mensaje).toBe(FUERA_DE_PLANILLA);
});

Entonces(
  exacto('Juan queda registrado en charla y cuenta en el % de activación'),
  async ({ mundo }) => {
    const e = leer(mundo, 'e');
    const resumen = (await api('GET', '/activacion/resumen', await como(e.maria))).cuerpo;
    expect(resumen).toMatchObject({ activados: 1, total: 1, porcentaje: 100 });
    const lista = (await api('GET', '/activacion/trabajadores?estado=charla', await como(e.maria)))
      .cuerpo;
    expect((lista.datos as { nro_documento: string }[]).map((t) => t.nro_documento)).toEqual([
      '45781236',
    ]);
  },
);

Entonces(exacto('No se emite certificado'), async ({ mundo }) => {
  expect(await bd().certificado.count({ where: { usuario_id: leer(mundo, 'juan').id } })).toBe(0);
});

// ── CP-ACT-14 · Sello al 80 % (RN-ACT-13, RN-ACT-14) ──────────────────────────────────────────────

Dado(exacto('40 en planilla y 31 activados o en charla (78 %)'), async ({ mundo }) => {
  const e = await empresaConCursoBase(mundo);
  for (let i = 0; i < 31; i += 1) await activo(e);
  for (let i = 0; i < 8; i += 1) await crearPrematriculado(e);
  guardar(mundo, 'pendiente', await crearPrematriculado(e));
  const r = (await api('GET', '/activacion/resumen', await como(e.maria))).cuerpo;
  expect(r).toMatchObject({ activados: 31, total: 40, porcentaje: 78 });
});

Cuando(exacto('Registra a un trabajador más en una charla'), async ({ mundo }) => {
  const e = leer(mundo, 'e');
  const sesion = await como(e.maria);
  const c = await api('POST', '/charlas', {
    ...sesion,
    cuerpo: {
      curso_id: leer(mundo, 'cursoBase'),
      fecha: new Date().toISOString(),
      duracion_min: 45,
      tipo: 'induccion',
      tema: 'Inducción SST',
      capacitador: 'Rosa Díaz',
      asistentes: [{ tipo_documento: 'dni', nro_documento: leer(mundo, 'pendiente').documento }],
    },
  });
  expect(c.estado, JSON.stringify(c.cuerpo)).toBe(201);
  const cierre = await api('POST', `/charlas/${String(c.cuerpo.id)}/cerrar`, sesion);
  expect(cierre.cuerpo).toMatchObject({
    porcentaje: 80,
    sello: 'otorgado',
    sello_otorgado_ahora: true,
  });
});

Entonces(
  exacto('El panel muestra 32 de 40 (80 %) y el sello otorgado'),
  async ({ mundo, page }) => {
    await abrirActivacion(page, leer(mundo, 'e').maria);
    await expect(page.locator('p', { hasText: '32 de 40' })).toContainText('80 %');
    await expect(page.getByRole('progressbar', { name: 'Trabajadores activados' })).toHaveAttribute(
      'aria-valuenow',
      '80',
    );
    await expect(page.getByText('¡Obtuviste el sello «Capacitación SST al día»!')).toBeVisible();
  },
);

Entonces(
  exacto('El reporte de cumplimiento muestra el sello y el registro de la Ley 29783'),
  async ({ mundo }) => {
    const e = leer(mundo, 'e');
    const texto = await textoPdf(
      await archivo(e.maria, '/reportes/cumplimiento-sunafil?formato=pdf'),
    );
    expect(texto).toContain('SST AL DÍA');
    expect(texto).toContain(
      'Registro de inducción, capacitación, entrenamiento y simulacros de emergencia',
    );
    const libro = await leerExcel(
      await archivo(e.maria, '/reportes/cumplimiento-sunafil?formato=xlsx'),
    );
    expect(filas(libro, 'Resumen').find((f) => f[0]?.startsWith('Sello'))?.[1]).toBe('Otorgado');
  },
);

// ── CP-ACT-16 · La activación no usa WhatsApp (RN-ACT-06) ─────────────────────────────────────────

Dado(
  exacto('integración de WhatsApp activa en la plataforma'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await conectarWhatsappEnBase();
    const e = await empresaConCursoBase(mundo);
    guardar(mundo, 'juan', await crearPrematriculado(e));
    guardar(mundo, 'solicitud', await solicitud(e));
  },
);

Cuando(exacto('Juan completa la activación'), async ({ mundo }) => {
  const cel = new Celular();
  const correo = correoUnico('juan.quispe');
  mundo.correoJuan = correo;
  const d = await hastaPin(cel, leer(mundo, 'e'), leer(mundo, 'juan'), correo);
  expect((await cel.post(`/${d}/pin`, { pin: PIN, acepta_privacidad: true })).estado).toBe(200);
});

Cuando(exacto('María aprueba una solicitud'), async ({ mundo }) => {
  const r = await api(
    'POST',
    `/activacion/solicitudes/${leer(mundo, 'solicitud')}/aprobar`,
    await como(leer(mundo, 'e').maria),
  );
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
});

Cuando(exacto('Corre el job de recordatorios del lunes'), async ({ mundo }) => {
  await correrTarea('seguimiento', leer(mundo, 'e').empresa, new Date());
});

/**
 * Envíos de la activación del escenario: el código al correo de Juan (aún sin usuario_id), lo que
 * recibieron Juan y el aprobado por solicitud, y el seguimiento de María (sin su 2FA de ingreso).
 */
async function enviosActivacion(m: Mundo) {
  const s = await bd().solicitudAcceso.findUniqueOrThrow({ where: { id: leer(m, 'solicitud') } });
  const usuarios = [leer(m, 'juan').id, leer(m, 'e').maria, s.usuario_id].filter(
    (u): u is string => u !== null,
  );
  return bd().envioMensaje.findMany({
    where: {
      OR: [{ usuario_id: { in: usuarios } }, { destino: m.correoJuan as string }],
      plantilla: { clave: { not: 'codigo_2fa' } },
    },
    include: { plantilla: { select: { clave: true } } },
  });
}

Entonces(
  exacto('Todos los códigos y avisos de la activación salen por correo'),
  async ({ mundo }) => {
    const envios = await enviosActivacion(mundo);
    expect(envios.map((x) => x.plantilla.clave)).toEqual(
      expect.arrayContaining(['activacion_codigo', 'solicitud_aprobada', 'activacion_seguimiento']),
    );
    expect(envios.every((x) => x.canal === 'correo')).toBe(true);
  },
);

Entonces(
  exacto('No se registra ningún envío de WhatsApp para activación en el log de notificaciones'),
  async ({ mundo }) => {
    expect((await enviosActivacion(mundo)).filter((x) => x.canal === 'whatsapp')).toEqual([]);
  },
);

// ── CP-ACT-22 · Supervisor habilitado para aprobar solicitudes (RN-ACT-10, decisión #58) ──────────

Dado(
  exacto(
    'dos supervisores de Planta Lima y solicitudes pendientes de Planta Lima y de Unidad Minera Sur',
  ),
  async ({ mundo }) => {
    const e = await empresaConCursoBase(mundo);
    const sur = (
      await bd().sede.create({ data: { empresa_id: e.empresa, nombre: 'Unidad Minera Sur' } })
    ).id;
    guardar(mundo, 'sur', sur);
    guardar(mundo, 'rosa', await supervisora(e, e.sede));
    guardar(mundo, 'otroSupervisor', await supervisora(e, e.sede, 'Pedro'));
    guardar(mundo, 'solicitudLima', await solicitud(e));
    guardar(mundo, 'solicitudLima2', await solicitud(e));
    guardar(mundo, 'solicitudSur', await solicitud(e, { sede: sur }));
  },
);

Cuando(
  exacto('Un supervisor sin habilitar intenta aprobar la de Planta Lima'),
  async ({ mundo }) => {
    anotar(
      mundo,
      'sinHabilitar',
      await api(
        'POST',
        `/activacion/solicitudes/${leer(mundo, 'solicitudLima')}/aprobar`,
        await como(leer(mundo, 'rosa')),
      ),
    );
  },
);

Cuando(exacto('El admin habilita solo a ese supervisor'), async ({ mundo }) => {
  const e = leer(mundo, 'e');
  const r = await api('PATCH', `/usuarios/${leer(mundo, 'rosa')}`, {
    ...(await como(e.maria)),
    cuerpo: { roles: [{ clave: 'supervisor', sede_id: e.sede, aprueba_activacion: true }] },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});

Cuando(
  exacto('Aprueba la de Planta Lima e intenta aprobar la de Unidad Minera Sur'),
  async ({ mundo }) => {
    const sesion = await como(leer(mundo, 'rosa'));
    anotar(
      mundo,
      'lima',
      await api('POST', `/activacion/solicitudes/${leer(mundo, 'solicitudLima')}/aprobar`, sesion),
    );
    anotar(
      mundo,
      'sur',
      await api('POST', `/activacion/solicitudes/${leer(mundo, 'solicitudSur')}/aprobar`, sesion),
    );
  },
);

Cuando(exacto('El otro supervisor intenta aprobar una de Planta Lima'), async ({ mundo }) => {
  anotar(
    mundo,
    'otro',
    await api(
      'POST',
      `/activacion/solicitudes/${leer(mundo, 'solicitudLima2')}/aprobar`,
      await como(leer(mundo, 'otroSupervisor')),
    ),
  );
});

Entonces(exacto('Sin habilitar responde 403'), ({ mundo }) => {
  expect(respuesta(mundo, 'sinHabilitar').estado).toBe(403);
});

Entonces(exacto('La habilitación queda auditada'), async ({ mundo }) => {
  expect(
    await bd().registroAuditoria.count({
      where: { entidad_id: leer(mundo, 'rosa'), accion: 'usuario.cambiar_rol' },
    }),
  ).toBeGreaterThan(0);
});

Entonces(exacto('La de Planta Lima se aprueba'), ({ mundo }) => {
  const r = respuesta(mundo, 'lima');
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  expect(r.cuerpo).toMatchObject({ estado: 'aprobada' });
});

Entonces(exacto('La de la otra sede responde 404 NO_ENCONTRADO'), ({ mundo }) => {
  const r = respuesta(mundo, 'sur');
  expect(r.estado).toBe(404);
  expect((r.cuerpo.error as { codigo: string }).codigo).toBe('NO_ENCONTRADO');
});

Entonces(exacto('El otro supervisor recibe 403'), ({ mundo }) => {
  expect(respuesta(mundo, 'otro').estado).toBe(403);
});

// ── CP-ACT-29 · El supervisor ve solo su sede (RN-SEG-08) ─────────────────────────────────────────

Dado(
  exacto(
    'Rosa Díaz, supervisora de Planta Lima, y trabajadores y solicitudes de Planta Lima y de Unidad Minera Sur',
  ),
  async ({ mundo }) => {
    const e = await empresaConCursoBase(mundo);
    const sur = (
      await bd().sede.create({ data: { empresa_id: e.empresa, nombre: 'Unidad Minera Sur' } })
    ).id;
    guardar(mundo, 'sur', sur);
    guardar(mundo, 'rosa', await supervisora(e, e.sede));
    guardar(mundo, 'trabajadorLima', await crearPrematriculado(e));
    const delSur = await crearPrematriculado(e);
    await bd().usuario.update({ where: { id: delSur.id }, data: { sede_id: sur } });
    guardar(mundo, 'trabajadorSur', delSur);
    await solicitud(e);
    await solicitud(e, { sede: sur });
  },
);

Cuando(exacto('Abre Activación'), async ({ mundo }) => {
  const sesion = await como(leer(mundo, 'rosa'));
  anotar(mundo, 'resumen', await api('GET', '/activacion/resumen', sesion));
  anotar(mundo, 'planilla', await api('GET', '/activacion/trabajadores', sesion));
  anotar(mundo, 'solicitudes', await api('GET', '/activacion/solicitudes', sesion));
});

Cuando(
  exacto('Pide GET /v1/activacion/trabajadores?sede={Unidad Minera Sur}'),
  async ({ mundo }) => {
    anotar(
      mundo,
      'otraSede',
      await api(
        'GET',
        `/activacion/trabajadores?sede=${leer(mundo, 'sur')}`,
        await como(leer(mundo, 'rosa')),
      ),
    );
  },
);

Cuando(
  exacto(
    'Intenta desbloquear a un trabajador de su sede y registrar en una charla a uno de la otra sede',
  ),
  async ({ mundo }) => {
    const sesion = await como(leer(mundo, 'rosa'));
    anotar(
      mundo,
      'desbloquear',
      await api(
        'POST',
        `/activacion/trabajadores/${leer(mundo, 'trabajadorLima').id}/desbloquear`,
        sesion,
      ),
    );
    const c = await api('POST', '/charlas', {
      ...sesion,
      cuerpo: {
        curso_id: leer(mundo, 'cursoBase'),
        fecha: new Date().toISOString(),
        duracion_min: 30,
        tipo: 'induccion',
        tema: 'Inducción SST',
        capacitador: 'Rosa Díaz',
      },
    });
    expect(c.estado, JSON.stringify(c.cuerpo)).toBe(201);
    anotar(
      mundo,
      'asistenteSur',
      await api('POST', `/charlas/${String(c.cuerpo.id)}/asistentes`, {
        ...sesion,
        cuerpo: { tipo_documento: 'dni', nro_documento: leer(mundo, 'trabajadorSur').documento },
      }),
    );
  },
);

Entonces(
  exacto('El resumen, la planilla y las solicitudes muestran solo Planta Lima'),
  ({ mundo }) => {
    expect(respuesta(mundo, 'resumen').cuerpo).toMatchObject({ total: 1, solo_sedes: true });
    const planilla = respuesta(mundo, 'planilla').cuerpo.datos as {
      usuario_id: string;
      sede: string;
    }[];
    expect(planilla.map((t) => t.usuario_id)).toEqual([leer(mundo, 'trabajadorLima').id]);
    const sols = respuesta(mundo, 'solicitudes').cuerpo.datos as { sede: string }[];
    expect(sols.map((s) => s.sede)).toEqual(['Planta Lima']);
  },
);

Entonces(exacto('La consulta por la otra sede no trae a nadie'), ({ mundo }) => {
  expect(respuesta(mundo, 'otraSede').cuerpo).toMatchObject({ total: 0, datos: [] });
});

Entonces(
  exacto('Desbloquear responde 403 SIN_PERMISO y el asistente de la otra sede responde 404'),
  ({ mundo }) => {
    const d = respuesta(mundo, 'desbloquear');
    expect(d.estado).toBe(403);
    expect((d.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
    expect(respuesta(mundo, 'asistenteSur').estado).toBe(404);
  },
);

// ── CP-ACT-30 · Desbloquear la activación (RN-ACT-04) ─────────────────────────────────────────────

Dado(
  exacto('Juan Quispe con la activación bloqueada por 3 apellidos incorrectos hace 5 minutos'),
  async ({ mundo }) => {
    const e = await empresaConCursoBase(mundo);
    const juan = await crearPrematriculado(e);
    const cel = new Celular();
    const b = await cel.post(`/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: juan.documento,
    });
    expect(b.estado).toBe(200);
    const desafio = b.cuerpo.desafio_id as string;
    for (const apellido of ['Torres', 'Rojas', 'Vega']) {
      await cel.post(`/${desafio}/identidad`, { segundo_apellido: apellido });
    }
    const a = await bd().activacion.findUniqueOrThrow({ where: { usuario_id: juan.id } });
    expect(a.bloqueado_hasta?.getTime() ?? 0).toBeGreaterThan(Date.now());
    guardar(mundo, 'juan', juan);
    guardar(mundo, 'cel', cel);
    guardar(mundo, 'activacion', a.id);
  },
);

Cuando(exacto('María pulsa «Desbloquear» en la pestaña Trabajadores'), async ({ mundo, page }) => {
  const juan = leer(mundo, 'juan');
  await abrirActivacion(page, leer(mundo, 'e').maria, 'trabajadores');
  const fila = page.locator(`tr[data-documento="${juan.documento}"]`);
  await expect(fila.getByText('Bloqueado (intentos)')).toBeVisible();
  await fila.getByRole('button', { name: /Desbloquear/ }).click();
  await expect(page.getByText(/ya puede volver a intentarlo/)).toBeVisible();
});

Entonces(
  exacto('Juan puede volver a escribir su segundo apellido con 3 intentos nuevos'),
  async ({ mundo }) => {
    const a = await bd().activacion.findUniqueOrThrow({ where: { id: leer(mundo, 'activacion') } });
    expect(a).toMatchObject({ intentos_identidad: 0, bloqueado_hasta: null });
    const cel = leer(mundo, 'cel');
    const b = await cel.post(`/${leer(mundo, 'e').codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: leer(mundo, 'juan').documento,
    });
    expect(b.estado, JSON.stringify(b.cuerpo)).toBe(200);
    const i = await cel.post(`/${String(b.cuerpo.desafio_id)}/identidad`, {
      segundo_apellido: 'Mamani',
    });
    expect(i.estado, JSON.stringify(i.cuerpo)).toBe(200);
  },
);

Entonces(exacto('El desbloqueo queda en la auditoría'), async ({ mundo }) => {
  const r = await bd().registroAuditoria.findFirst({
    where: { accion: 'activacion.desbloquear', entidad_id: leer(mundo, 'activacion') },
  });
  expect(r?.usuario_id).toBe(leer(mundo, 'e').maria);
});

// ── CP-ACT-31 · Recordatorio y vencimiento de una solicitud (RN-ACT-09) ───────────────────────────

Dado(exacto('una solicitud pendiente creada el lunes a las 10:00'), async ({ mundo }) => {
  const e = await empresaConCursoBase(mundo);
  const creado = new Date();
  const documento = documentoLibre('7', 8);
  guardar(mundo, 'creado', creado);
  guardar(mundo, 'documentoSolicitud', documento);
  guardar(mundo, 'solicitud', await solicitud(e, { creado, documento }));
});

Cuando(exacto('Pasan 48 horas sin respuesta'), async ({ mundo }) => {
  const e = leer(mundo, 'e');
  const creado = leer(mundo, 'creado').getTime();
  // El job de las 02:00 de los días 3 y 4: un solo recordatorio.
  await correrTarea('diaria', e.empresa, [
    new Date(creado + 49 * 3_600_000),
    new Date(creado + 73 * 3_600_000),
  ]);
});

Cuando(exacto('Pasan 7 días sin respuesta'), async ({ mundo }) => {
  const creado = leer(mundo, 'creado').getTime();
  await correrTarea(
    'diaria',
    leer(mundo, 'e').empresa,
    new Date(creado + 7 * 86_400_000 + 3_600_000),
  );
});

Entonces(
  exacto('A las 48 horas el admin recibe un solo recordatorio por correo'),
  async ({ mundo }) => {
    const envios = await bd().envioMensaje.findMany({
      where: { usuario_id: leer(mundo, 'e').maria, plantilla: { clave: 'solicitud_recordatorio' } },
    });
    expect(envios).toHaveLength(1);
    expect(envios[0]?.canal).toBe('correo');
  },
);

Entonces(
  exacto(
    'A los 7 días la solicitud pasa a vencida y ya no se puede aprobar (409 TRANSICION_INVALIDA)',
  ),
  async ({ mundo }) => {
    const id = leer(mundo, 'solicitud');
    expect((await bd().solicitudAcceso.findUniqueOrThrow({ where: { id } })).estado).toBe(
      'vencida',
    );
    const r = await api(
      'POST',
      `/activacion/solicitudes/${id}/aprobar`,
      await como(leer(mundo, 'e').maria),
    );
    expect(r.estado).toBe(409);
    expect((r.cuerpo.error as { codigo: string }).codigo).toBe('TRANSICION_INVALIDA');
  },
);

Entonces(exacto('La persona puede enviar una solicitud nueva'), async ({ mundo }) => {
  // RN-ACT-09: solo una pendiente por empresa y documento; la vencida ya no cuenta.
  const nueva = await solicitud(leer(mundo, 'e'), { documento: leer(mundo, 'documentoSolicitud') });
  expect((await bd().solicitudAcceso.findUniqueOrThrow({ where: { id: nueva } })).estado).toBe(
    'pendiente',
  );
});

// ── CP-ACT-32 · El sello se pierde tras 7 días bajo el 80 % (RN-ACT-14) ───────────────────────────

Dado(exacto('Andina con el sello otorgado y 32 de 40 (80 %)'), async ({ mundo }) => {
  const e = await empresaConCursoBase(mundo);
  for (let i = 0; i < 32; i += 1) await activo(e);
  for (let i = 0; i < 8; i += 1) await crearPrematriculado(e);
  // El panel recalcula al instante y otorga el sello (CP-ACT-14).
  const r = (await api('GET', '/activacion/resumen', await como(e.maria))).cuerpo;
  expect(r).toMatchObject({ activados: 32, total: 40, porcentaje: 80 });
  expect((r.sello as { estado: string }).estado).toBe('otorgado');
});

Cuando(
  exacto('Emifast envía 2 trabajadores nuevos sin activar (32 de 42, 76 %)'),
  async ({ mundo }) => {
    const e = leer(mundo, 'e');
    guardar(mundo, 'pendiente', await crearPrematriculado(e));
    guardar(mundo, 'juan', await crearPrematriculado(e));
  },
);

const corridaDel = (dia: number) => new Date(Date.now() + dia * 86_400_000);

Cuando(exacto('Corre el job de las 02:00 durante 6 días y luego un séptimo'), async ({ mundo }) => {
  const e = leer(mundo, 'e');
  await correrTarea(
    'diaria',
    e.empresa,
    [1, 2, 3, 4, 5, 6].map((d) => corridaDel(d)),
  );
  const seis = await bd().selloCumplimiento.findFirstOrThrow({ where: { empresa_id: e.empresa } });
  mundo.selloSextoDia = { estado: seis.estado, dias: seis.dias_bajo_umbral };
  await correrTarea('diaria', e.empresa, corridaDel(7));
});

Entonces(exacto('Durante 6 días el sello sigue otorgado'), ({ mundo }) => {
  expect(mundo.selloSextoDia).toEqual({ estado: 'otorgado', dias: 6 });
});

Entonces(
  exacto('El séptimo día pasa a perdido y el reporte de cumplimiento deja de mostrarlo'),
  async ({ mundo }) => {
    const e = leer(mundo, 'e');
    expect(
      (await bd().selloCumplimiento.findFirstOrThrow({ where: { empresa_id: e.empresa } })).estado,
    ).toBe('perdido');
    const texto = await textoPdf(
      await archivo(e.maria, '/reportes/cumplimiento-sunafil?formato=pdf'),
    );
    expect(texto).not.toContain('SST AL DÍA');
    expect(texto).toContain('no una certificación de SUNAFIL');
  },
);

Entonces(exacto('Al volver al 80 % el sello vuelve a otorgado'), async ({ mundo }) => {
  const e = leer(mundo, 'e');
  for (const t of [leer(mundo, 'pendiente'), leer(mundo, 'juan')]) {
    await bd().usuario.update({ where: { id: t.id }, data: { estado: 'activo' } });
  }
  await correrTarea('diaria', e.empresa, corridaDel(8));
  expect(
    (await bd().selloCumplimiento.findFirstOrThrow({ where: { empresa_id: e.empresa } })).estado,
  ).toBe('otorgado');
});

// ── CP-ACT-33 · Seguimiento del lunes (RN-ACT-15) ─────────────────────────────────────────────────

Dado(exacto('Andina con 31 de 40 activados y 9 pendientes'), async ({ mundo }) => {
  const e = await empresaConCursoBase(mundo);
  for (let i = 0; i < 31; i += 1) await activo(e);
  for (let i = 0; i < 9; i += 1) await crearPrematriculado(e);
});

Cuando(exacto('Corre el job del lunes a las 08:00'), async ({ mundo }) => {
  // 08:00 de Lima (13:00 UTC) del próximo lunes: horario de día, el correo sale en el momento.
  const ahora = new Date();
  const dias = (1 - ahora.getUTCDay() + 7) % 7 || 7;
  const lunes = new Date(
    Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() + dias, 13),
  );
  await correrTarea('seguimiento', leer(mundo, 'e').empresa, lunes);
});

Entonces(
  exacto(
    'María recibe un correo desde notificaciones@novitlearning.pe con 31 de 40 (78 %) y el mensaje listo para reenviar a su equipo',
  ),
  async ({ mundo }) => {
    const maria = leer(mundo, 'e').maria;
    const envios = await bd().envioMensaje.findMany({
      where: { usuario_id: maria, plantilla: { clave: 'activacion_seguimiento' } },
    });
    expect(envios).toHaveLength(1);
    expect(envios[0]?.canal).toBe('correo');
    // El texto del correo: la plantilla con el avance y el mensaje para reenviar (RN-ACT-15).
    const plantilla = await bd().plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: 'activacion_seguimiento', canal: 'correo' } },
    });
    expect(plantilla.cuerpo).toContain('{{mensaje}}');
    const resumen = (await api('GET', '/activacion/resumen', await como(maria))).cuerpo;
    expect(resumen).toMatchObject({ activados: 31, total: 40, porcentaje: 78 });
    expect(resumen.recordatorio).toContain('todavía faltan 9 compañeros');
  },
);

Entonces(exacto('No se registra ningún WhatsApp'), async ({ mundo }) => {
  expect(
    await bd().envioMensaje.count({
      where: { empresa_id: leer(mundo, 'e').empresa, canal: 'whatsapp' },
    }),
  ).toBe(0);
});

// ── CP-ACT-34 · Registro de la charla en el reporte (RN-ACT-14, P-119) ────────────────────────────

Dado(
  exacto(
    'una charla de capacitación «Uso de arnés», con capacitador, 2 asistentes y su lista firmada adjunta, y otra charla sin lista',
  ),
  async ({ mundo }) => {
    const e = await empresaConCursoBase(mundo);
    const a = await activo(e);
    const b = await crearPrematriculado(e);
    const sesion = await como(e.maria);
    const nueva = async (tema: string) => {
      const r = await api('POST', '/charlas', {
        ...sesion,
        cuerpo: {
          curso_id: leer(mundo, 'cursoBase'),
          fecha: new Date().toISOString(),
          duracion_min: 45,
          tipo: 'capacitacion',
          tema,
          capacitador: 'Carlos Huamán',
          asistentes: [a, b].map((t) => ({ tipo_documento: 'dni', nro_documento: t.documento })),
        },
      });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
      return String(r.cuerpo.id);
    };
    const conLista = await nueva('Uso de arnés');
    const sinLista = await nueva('Orden y limpieza');
    const datos = new FormData();
    datos.set(
      'archivo',
      new Blob([Buffer.from('%PDF-1.4\n%lista firmada\n')], { type: 'application/pdf' }),
      'lista.pdf',
    );
    const subida = await fetch(`${URL_API}/v1/charlas/${conLista}/lista-firmada`, {
      method: 'POST',
      headers: { authorization: `Bearer ${sesion.token}` },
      body: datos,
    });
    expect(subida.status).toBe(201);
    for (const id of [conLista, sinLista]) {
      expect((await api('POST', `/charlas/${id}/cerrar`, sesion)).estado).toBe(201);
    }
    guardar(mundo, 'juan', a);
    guardar(mundo, 'pendiente', b);
  },
);

Cuando(exacto('María descarga el reporte SUNAFIL en PDF y en Excel'), async ({ mundo }) => {
  const maria = leer(mundo, 'e').maria;
  guardar(mundo, 'pdf', await archivo(maria, '/reportes/cumplimiento-sunafil?formato=pdf'));
  guardar(
    mundo,
    'excel',
    await leerExcel(await archivo(maria, '/reportes/cumplimiento-sunafil?formato=xlsx')),
  );
});

Entonces(
  exacto(
    'Cada charla aparece con tipo, tema, fecha, horas, capacitador, responsable y asistentes con su documento',
  ),
  async ({ mundo }) => {
    const texto = await textoPdf(leer(mundo, 'pdf'));
    const documentos = [leer(mundo, 'juan').documento, leer(mundo, 'pendiente').documento];
    for (const t of [
      'Uso de arnés',
      'Orden y limpieza',
      '[X] Capacitación',
      '0.75 h',
      'Carlos Huamán',
      'María Fuentes',
    ]) {
      expect(texto).toContain(t);
    }
    for (const d of documentos) expect(texto).toContain(d);
    const registro = filas(leer(mundo, 'excel'), 'Registro');
    const arnes = registro.filter((f) => f[2] === 'Uso de arnés');
    expect(arnes.map((f) => f[9]).sort()).toEqual([...documentos].sort());
    expect(arnes[0]).toEqual(
      expect.arrayContaining(['Capacitación', '0.75 h', 'Carlos Huamán', 'María Fuentes', 'Sí']),
    );
  },
);

Entonces(
  exacto('La charla sin lista firmada aparece marcada «Sin lista firmada»'),
  async ({ mundo }) => {
    expect(await textoPdf(leer(mundo, 'pdf'))).toContain(SIN_LISTA);
    const orden = filas(leer(mundo, 'excel'), 'Registro').filter(
      (f) => f[2] === 'Orden y limpieza',
    );
    expect(orden.length).toBe(2);
    expect(orden.every((f) => f[7] === SIN_LISTA)).toBe(true);
  },
);

Entonces(
  exacto(
    'El reporte dice que el sello es un reconocimiento de FeSeguros y no una certificación de SUNAFIL',
  ),
  async ({ mundo }) => {
    expect(await textoPdf(leer(mundo, 'pdf'))).toContain(
      'Es un reconocimiento de FeSeguros, no una certificación de SUNAFIL.',
    );
  },
);

// ── CP-ACT-38 · Supervisor con dos sedes elige la sede de la charla (RN-ACT-12, RN-SEG-08) ─────────
// T-48 (#324), P-154 (#316). Caso @propuesto: NOVIT confirma sus textos en la puerta de la etapa 4
// (#97). La pantalla «Modo charla» va por el navegador; el 422 y el 404 se comprueban contra la API,
// porque la pantalla no envía sin sede y solo ofrece las sedes del supervisor.

const SIN_SEDE = 'Elige la sede de la charla.';

const nuevaCharla = (curso: string, sede?: string) => ({
  curso_id: curso,
  ...(sede === undefined ? {} : { sede_id: sede }),
  fecha: new Date().toISOString(),
  duracion_min: 30,
  tipo: 'induccion',
  tema: 'Inducción SST',
  capacitador: 'Jorge Salazar',
});

/** Sede de la charla abierta que `responsable` creó desde la pantalla. */
async function sedeDeCharlaAbierta(responsable: string): Promise<string | null> {
  const c = await bd().charla.findFirstOrThrow({
    where: { responsable_id: responsable, estado: 'abierta' },
    select: { sede_id: true },
  });
  return c.sede_id;
}

Dado(
  exacto(
    'un supervisor de Andina con roles de supervisor en Planta Lima y en Unidad Minera Sur, y otro supervisor solo de Planta Lima',
  ),
  async ({ mundo }) => {
    const e = await empresaConCursoBase(mundo);
    const sede = (nombre: string) =>
      bd()
        .sede.create({ data: { empresa_id: e.empresa, nombre } })
        .then((s) => s.id);
    const sur = await sede('Unidad Minera Sur');
    guardar(mundo, 'sur', sur);
    guardar(mundo, 'arequipa', await sede('Sede Arequipa'));
    guardar(
      mundo,
      'jorge',
      await crearUsuario(e.empresa, {
        nombres: 'Jorge',
        paterno: 'Salazar',
        sede: e.sede,
        email: correoUnico('jorge.salazar'),
        verificado: true,
        clave: CLAVE_E2E,
        roles: [
          { clave: 'supervisor', sede: e.sede },
          { clave: 'supervisor', sede: sur },
        ],
      }),
    );
    guardar(mundo, 'rosa', await supervisora(e, e.sede));
  },
);

Cuando(exacto('El supervisor de dos sedes abre «Modo charla»'), async ({ mundo, page }) => {
  await abrirActivacion(page, leer(mundo, 'jorge'), 'charla');
  const campo = page.getByRole('combobox', { name: 'Sede', exact: true });
  await expect(campo).toBeVisible();
  await expect(campo).toHaveAttribute('aria-required', 'true');
  // La primera opción es la indicación vacía «Elige la sede».
  const opciones = await campo.locator('option:not([value=""])').allTextContents();
  guardar(mundo, 'opcionesSede', opciones);
  // A 360 px el formulario no se sale de la pantalla.
  const tamano = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(campo).toBeVisible();
  guardar(
    mundo,
    'sinDesborde360',
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  );
  if (tamano) await page.setViewportSize(tamano);
});

Cuando(exacto('Crea la charla sin elegir la sede'), async ({ mundo, page }) => {
  // En la pantalla no se envía: el aviso queda bajo el campo con el texto del 422.
  await page.getByLabel('Capacitador').fill('Jorge Salazar');
  await page.getByRole('button', { name: 'Empezar charla' }).click();
  const campo = page.getByRole('combobox', { name: 'Sede', exact: true });
  await expect(page.getByRole('alert').filter({ hasText: SIN_SEDE })).toBeVisible();
  await expect(campo).toHaveAttribute('aria-invalid', 'true');
  await expect(campo).toBeFocused();
  expect(await bd().charla.count({ where: { responsable_id: leer(mundo, 'jorge') } })).toBe(0);
  anotar(
    mundo,
    'sinSede',
    await api('POST', '/charlas', {
      ...(await como(leer(mundo, 'jorge'))),
      cuerpo: nuevaCharla(leer(mundo, 'cursoBase')),
    }),
  );
});

Cuando(exacto('La crea con una sede de Andina que no supervisa'), async ({ mundo }) => {
  anotar(
    mundo,
    'sedeAjena',
    await api('POST', '/charlas', {
      ...(await como(leer(mundo, 'jorge'))),
      cuerpo: nuevaCharla(leer(mundo, 'cursoBase'), leer(mundo, 'arequipa')),
    }),
  );
});

Cuando(exacto('La crea con Unidad Minera Sur'), async ({ mundo, page }) => {
  await page
    .getByRole('combobox', { name: 'Sede', exact: true })
    .selectOption({ label: 'Unidad Minera Sur' });
  await page.getByRole('button', { name: 'Empezar charla' }).click();
  await expect(page.getByRole('region', { name: 'Charla en curso' })).toBeVisible();
  guardar(mundo, 'sedeDeJorge', await sedeDeCharlaAbierta(leer(mundo, 'jorge')));
});

Cuando(
  exacto('El supervisor de una sola sede abre «Modo charla» y crea su charla'),
  async ({ mundo, page }) => {
    await page.context().clearCookies();
    await abrirActivacion(page, leer(mundo, 'rosa'), 'charla');
    await expect(page.getByRole('form', { name: 'Nueva charla' })).toBeVisible();
    guardar(
      mundo,
      'rosaVeSede',
      await page.getByRole('combobox', { name: 'Sede', exact: true }).count(),
    );
    await page.getByLabel('Capacitador').fill('Rosa Díaz');
    await page.getByRole('button', { name: 'Empezar charla' }).click();
    await expect(page.getByRole('region', { name: 'Charla en curso' })).toBeVisible();
    guardar(mundo, 'sedeDeRosa', await sedeDeCharlaAbierta(leer(mundo, 'rosa')));
  },
);

Entonces(
  exacto('Ve el campo obligatorio «Sede» solo con Planta Lima y Unidad Minera Sur'),
  ({ mundo }) => {
    expect([...leer(mundo, 'opcionesSede')].sort()).toEqual(['Planta Lima', 'Unidad Minera Sur']);
    expect(leer(mundo, 'sinDesborde360')).toBe(true);
  },
);

Entonces(exacto('Sin sede responde 422 VALIDACION «Elige la sede de la charla.»'), ({ mundo }) => {
  const r = respuesta(mundo, 'sinSede');
  expect(r.estado).toBe(422);
  expect(r.cuerpo).toMatchObject({
    error: {
      codigo: 'VALIDACION',
      fields: [expect.objectContaining({ campo: 'sede_id', mensaje: SIN_SEDE })],
    },
  });
});

Entonces(exacto('Con la sede que no supervisa responde 404 NO_ENCONTRADO'), ({ mundo }) => {
  const r = respuesta(mundo, 'sedeAjena');
  expect(r.estado).toBe(404);
  expect(r.cuerpo).toMatchObject({ error: { codigo: 'NO_ENCONTRADO' } });
});

Entonces(exacto('La charla queda en Unidad Minera Sur'), ({ mundo }) => {
  expect(leer(mundo, 'sedeDeJorge')).toBe(leer(mundo, 'sur'));
});

Entonces(
  exacto('El supervisor de una sola sede no ve el campo «Sede» y su charla queda en Planta Lima'),
  ({ mundo }) => {
    expect(leer(mundo, 'rosaVeSede')).toBe(0);
    expect(leer(mundo, 'sedeDeRosa')).toBe(leer(mundo, 'e').sede);
  },
);
