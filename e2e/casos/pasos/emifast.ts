/**
 * Pasos de la API de Emifast (HU-E01, #76): CP-EMI-01 a CP-EMI-13 y CP-EMI-15 a CP-EMI-21 de
 * leads-e-integraciones.feature, y CP-ACT-01, CP-ACT-02 y CP-ACT-17 de activacion-por-dni.feature.
 * Van en su propio archivo para no mezclarse con los de HU-S04 y HU-T14.
 *
 * Cada escenario crea su aseguradora con su Emifast (datos-emifast.ts) y toma el bloqueo de las
 * integraciones (fixture `integraciones`): otro escenario que las restaura no le cambia el estado.
 * CP-EMI-14 (QR o invitación) y CP-ACT-18 y 19 (renovación de la póliza) están en
 * activacion-emifast.ts.
 *
 * El tiempo que pasa en el .feature se simula: el token de «61 minutos después» se firma con su
 * emisión en el pasado (como CP-SEG-12), la segunda y la tercera pulsación de «Sincronizar ahora»
 * mueven el inicio de la primera, y «Pasan 12 horas» corre la tarea de 6 horas con `--ahora`.
 */
import { createHmac, hkdfSync, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import {
  api,
  bd,
  codigoTotp,
  crearCuenta,
  JWT_SECRETO_E2E,
  type RespuestaApi,
  tokenDe,
} from '../datos-acceso.js';
import { crearCurso } from '../datos-cursos.js';
import {
  correrTareaEmifast,
  crearAdminAseguradora,
  crearEmpresaEmifast,
  cuerpoEmpresa,
  dniAleatorio,
  type Emifast,
  type EmpresaEmifast,
  emifast,
  enviarPlanilla,
  enviosAEmifast,
  enviosDe,
  esperarLote,
  firmar,
  pedirToken,
  polizaAleatoria,
  prepararEmifast,
  rucAleatorio,
  trabajador,
  usuarioPorDni,
} from '../datos-emifast.js';
import { superadminEnNavegador } from '../datos-integraciones.js';
import { CLAVE_E2E, crearUsuario } from '../datos.js';
import { certificar, conCertificado, crearTrabajador, matricular } from '../datos-reportes.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature (el texto trae «», →, / y signos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface EstadoEmifast {
  e: Emifast;
  empresa?: EmpresaEmifast;
  respuestas: RespuestaApi[];
  lote?: string;
  /** Datos propios del escenario. */
  [clave: string]: unknown;
}

function estado(mundo: Mundo): EstadoEmifast {
  const s = mundo.emifast as EstadoEmifast | undefined;
  if (s === undefined) throw new Error('El escenario no preparó Emifast.');
  return s;
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- el escenario sabe qué guardó.
function leer<T>(s: EstadoEmifast, clave: string): T {
  if (!(clave in s)) throw new Error(`El escenario no definió «${clave}».`);
  return s[clave] as T;
}

async function iniciar(mundo: Mundo): Promise<EstadoEmifast> {
  const s: EstadoEmifast = { e: await prepararEmifast(), respuestas: [] };
  mundo.emifast = s;
  return s;
}

/** Inicia con la empresa ya creada por Emifast (Empresa Andina con su póliza vigente). */
async function iniciarConEmpresa(mundo: Mundo): Promise<EstadoEmifast> {
  const s = await iniciar(mundo);
  s.empresa = await crearEmpresaEmifast(s.e);
  return s;
}

const empresaDe = (s: EstadoEmifast): EmpresaEmifast => {
  if (s.empresa === undefined) throw new Error('El escenario no creó la empresa.');
  return s.empresa;
};

const respuesta = (s: EstadoEmifast, n: number): RespuestaApi => {
  const r = s.respuestas[n];
  if (r === undefined) throw new Error(`El escenario no tiene la respuesta ${String(n + 1)}.`);
  return r;
};

const errorDe = (r: RespuestaApi) => r.cuerpo.error as { codigo: string; mensaje: string };

const planilla = (poliza: string) =>
  bd().planillaTrabajador.findMany({ where: { poliza: { numero: poliza }, baja_en: null } });

const contarPlanilla = async (poliza: string) =>
  (await bd().polizaSctr.findUniqueOrThrow({ where: { numero: poliza } })).trabajadores_planilla;

const erroresAbiertos = (e: Emifast) =>
  bd().sincronizacionError.findMany({
    where: { resuelto: false, sincronizacion: { integracion_id: e.integracion } },
  });

// ── CP-EMI-01 · Emifast crea el cliente (RN-INT-10, RN-ORG-08) ──────────────

Dado(exacto('token client_credentials válido'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  await iniciar(mundo);
});

Cuando(
  exacto('PUT /v1/emifast/empresas/20512345671 con razón social, póliza y admin'),
  async ({ mundo }) => {
    const s = estado(mundo);
    // 20512345671 es la Empresa Andina de la semilla: el escenario usa su propio RUC.
    const ruc = rucAleatorio();
    const r = await emifast(s.e, 'PUT', `/empresas/${ruc}`, cuerpoEmpresa(polizaAleatoria()));
    s.respuestas.push(r);
    s.ruc = ruc;
  },
);

Entonces(exacto('200 con empresa_id y creada = true'), ({ mundo }) => {
  const r = respuesta(estado(mundo), 0);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  expect(r.cuerpo).toMatchObject({ empresa_id: expect.any(String), creada: true });
});

Entonces(exacto('Empresa origen = emifast; admin invitado'), async ({ mundo }) => {
  const s = estado(mundo);
  const empresa = await bd().empresa.findUniqueOrThrow({ where: { ruc: leer<string>(s, 'ruc') } });
  expect(empresa).toMatchObject({
    origen: 'emifast',
    estado: 'activa',
    aseguradora_id: s.e.aseguradora,
  });
  const admins = await bd().usuario.findMany({
    where: { empresa_id: empresa.id, roles: { some: { rol: { clave: 'admin_empresa' } } } },
  });
  expect(admins.map((a) => a.estado)).toEqual(['invitado']);
});

// ── CP-EMI-02 · Trabajadores y matrícula (RN-INT-11, RN-INT-19, RN-RUT-02) ──

Dado(
  exacto('la empresa ya existe y el puesto Electricista tiene ruta asignada'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmpresa(mundo);
    const { empresa } = empresaDe(s);
    const alt = await crearCurso({
      titulo: `Trabajo en altura ${randomUUID().slice(0, 6)}`,
      categoria: s.e.categoria,
      empresa: null,
    });
    const electrico = await crearCurso({
      titulo: `Riesgo eléctrico ${randomUUID().slice(0, 6)}`,
      categoria: s.e.categoria,
      empresa: null,
    });
    const puesto = await bd().puesto.create({
      data: { empresa_id: empresa, nombre: 'Electricista', nivel: 'operativo', alto_riesgo: true },
    });
    const ruta = await bd().ruta.create({
      data: { empresa_id: empresa, nombre: 'Electricistas', estado: 'activa' },
    });
    await bd().rutaCurso.create({ data: { ruta_id: ruta.id, curso_id: electrico.id, orden: 1 } });
    await bd().rutaAsignacion.create({
      data: { ruta_id: ruta.id, tipo: 'puesto', objetivo_id: puesto.id, plazo_dias: 30 },
    });
    Object.assign(s, { alt, electrico });
  },
);

Cuando(
  exacto(
    'POST /trabajadores con poliza_numero SCTR-2026-004512 (decisión #34) y 2 trabajadores sin correo ni celular: uno con cursos [SST, ALT] y otro sin cursos',
  ),
  async ({ mundo }) => {
    const s = estado(mundo);
    const { ruc, poliza } = empresaDe(s);
    const alt = leer<{ codigo: string }>(s, 'alt');
    const uno = trabajador({ cursos: [s.e.cursoBase.codigo, alt.codigo] });
    const dos = trabajador({ nombres: 'Luis', puesto: 'Electricista' });
    const r = await emifast(s.e, 'POST', `/empresas/${ruc}/trabajadores`, {
      poliza_numero: poliza,
      trabajadores: [uno, dos],
    });
    s.respuestas.push(r);
    s.uno = uno.nro_documento;
    s.dos = dos.nro_documento;
  },
);

Entonces(exacto('202 con lote_id'), async ({ mundo }) => {
  const s = estado(mundo);
  const r = respuesta(s, 0);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(202);
  expect(r.cuerpo).toMatchObject({ lote_id: expect.any(String), recibidos: 2 });
  await esperarLote(s.e, String(r.cuerpo.lote_id));
});

Entonces(exacto('Ambos quedan pre_matriculado y en planilla_trabajador'), async ({ mundo }) => {
  const s = estado(mundo);
  const { empresa, poliza } = empresaDe(s);
  const filas = await planilla(poliza);
  for (const dni of [leer<string>(s, 'uno'), leer<string>(s, 'dos')]) {
    const u = await usuarioPorDni(empresa, dni);
    expect(u).toMatchObject({
      estado: 'pre_matriculado',
      origen: 'emifast',
      email: null,
      celular: null,
    });
    expect(filas.some((f) => f.usuario_id === u.id)).toBe(true);
  }
});

Entonces(
  exacto(
    'El 1.º queda matriculado en SST y ALT; el 2.º en la ruta de su puesto, ambos además en el curso base',
  ),
  async ({ mundo }) => {
    const s = estado(mundo);
    const { empresa } = empresaDe(s);
    const alt = leer<{ id: string }>(s, 'alt');
    const electrico = leer<{ id: string }>(s, 'electrico');
    const uno = await usuarioPorDni(empresa, leer<string>(s, 'uno'));
    const dos = await usuarioPorDni(empresa, leer<string>(s, 'dos'));
    // SST es el curso base: el 1.º tiene una sola matrícula de SST.
    expect(uno.matriculas.map((m) => m.curso_id).sort()).toEqual([s.e.cursoBase.id, alt.id].sort());
    expect(dos.matriculas.map((m) => m.curso_id).sort()).toEqual(
      [s.e.cursoBase.id, electrico.id].sort(),
    );
    expect(dos.matriculas.find((m) => m.curso_id === electrico.id)?.origen).toBe('ruta');
  },
);

Entonces(exacto('No se envía ninguna invitación'), async ({ mundo }) => {
  const s = estado(mundo);
  const { empresa } = empresaDe(s);
  for (const dni of [leer<string>(s, 'uno'), leer<string>(s, 'dos')]) {
    expect(await enviosDe((await usuarioPorDni(empresa, dni)).id)).toEqual([]);
  }
});

// ── CP-EMI-03 · DNI inválido en el lote (RN-INT-15) ─────────────────────────

Dado(exacto('un lote con 1 DNI «4282888A»'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  const filas = [trabajador(), trabajador({ nro_documento: '4282888A' }), trabajador()];
  s.lote = await enviarPlanilla(s.e, empresaDe(s), filas);
  s.filas = filas;
});

Cuando(exacto('Consulta GET /emifast/lotes/{id}'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(await emifast(s.e, 'GET', `/lotes/${String(s.lote)}`));
});

Entonces(exacto('Estado procesado_con_errores'), ({ mundo }) => {
  const r = respuesta(estado(mundo), 0);
  expect(r.estado).toBe(200);
  expect(r.cuerpo.estado).toBe('procesado_con_errores');
});

Entonces(
  exacto('Error DOCUMENTO_INVALIDO en la fila 2; las demás filas se procesan'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const r = respuesta(s, 0);
    expect(r.cuerpo.errores).toEqual([
      {
        fila: 2,
        nro_documento: '4282888A',
        codigo: 'DOCUMENTO_INVALIDO',
        mensaje: 'El DNI debe tener 8 dígitos.',
      },
    ]);
    expect(r.cuerpo).toMatchObject({ recibidos: 3, creados: 2 });
    const filas = leer<{ nro_documento: string }[]>(s, 'filas');
    for (const f of [filas[0], filas[2]]) {
      const u = await usuarioPorDni(empresaDe(s).empresa, String(f?.nro_documento));
      expect(u.estado).toBe('pre_matriculado');
    }
  },
);

// ── CP-EMI-04 · Reenvío idempotente (RN-INT-17) ─────────────────────────────

Dado(exacto('un lote ya procesado'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  const { ruc, poliza } = empresaDe(s);
  const cuerpo = { poliza_numero: poliza, trabajadores: [trabajador(), trabajador()] };
  const clave = randomUUID();
  const r = await emifast(s.e, 'POST', `/empresas/${ruc}/trabajadores`, cuerpo, { clave });
  expect(r.estado).toBe(202);
  await esperarLote(s.e, String(r.cuerpo.lote_id));
  Object.assign(s, { cuerpo, clave, lote: String(r.cuerpo.lote_id) });
  s.antes = await contar(s);
});

async function contar(s: EstadoEmifast): Promise<{ usuarios: number; matriculas: number }> {
  const { empresa } = empresaDe(s);
  return {
    usuarios: await bd().usuario.count({ where: { empresa_id: empresa } }),
    matriculas: await bd().matricula.count({ where: { empresa_id: empresa } }),
  };
}

Cuando(exacto('Reenvía el mismo cuerpo con la misma Idempotency-Key'), async ({ mundo }) => {
  const s = estado(mundo);
  const r = await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/trabajadores`, s.cuerpo, {
    clave: leer<string>(s, 'clave'),
  });
  s.respuestas.push(r);
});

Entonces(
  exacto('Devuelve el mismo lote_id y no duplica usuarios ni matrículas'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const r = respuesta(s, 0);
    expect(r.estado).toBe(202);
    expect(r.cuerpo.lote_id).toBe(s.lote);
    await esperarLote(s.e, String(s.lote));
    expect(await contar(s)).toEqual(s.antes);
  },
);

// ── CP-EMI-05 · Firma HMAC inválida (RN-INT-17) ─────────────────────────────

Dado(exacto('un cuerpo alterado después de firmar'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  const original = { poliza_numero: empresaDe(s).poliza, trabajadores: [trabajador()] };
  s.firma = firmar(s.e.secreto, JSON.stringify(original));
  s.alterado = { ...original, trabajadores: [trabajador(), trabajador()] };
});

Cuando(exacto('Envía el lote'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/trabajadores`, s.alterado, {
      firma: leer<string>(s, 'firma'),
    }),
  );
});

Entonces(exacto('401 y lote rechazado'), async ({ mundo }) => {
  const s = estado(mundo);
  const r = respuesta(s, 0);
  expect(r.estado).toBe(401);
  expect(errorDe(r)).toEqual({
    codigo: 'NO_AUTENTICADO',
    mensaje: 'La firma X-Firma no corresponde al cuerpo enviado.',
  });
  // Rechazado antes de aceptarlo: no queda lote ni trabajador (propuesta de #76).
  expect(
    await bd().loteEmifast.count({
      where: { integracion_id: s.e.integracion, tipo: 'trabajadores' },
    }),
  ).toBe(0);
  expect(await planilla(empresaDe(s).poliza)).toHaveLength(0);
});

// ── CP-EMI-06 · Empresa inexistente (RN-INT-20) ─────────────────────────────

Dado(
  exacto('RUC 20999999990, válido pero no registrado (decisión #13)'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await iniciar(mundo);
    expect(await bd().empresa.count({ where: { ruc: '20999999990' } })).toBe(0);
  },
);

Cuando(exacto('POST /emifast/empresas/20999999990/trabajadores'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(
    await emifast(s.e, 'POST', '/empresas/20999999990/trabajadores', {
      poliza_numero: polizaAleatoria(),
      trabajadores: [trabajador()],
    }),
  );
});

Entonces(exacto('404 EMPRESA_NO_EXISTE; no se crea nada'), async ({ mundo }) => {
  const s = estado(mundo);
  const r = respuesta(s, 0);
  expect(r.estado).toBe(404);
  expect(errorDe(r).codigo).toBe('EMPRESA_NO_EXISTE');
  expect(await bd().empresa.count({ where: { ruc: '20999999990' } })).toBe(0);
  expect(await bd().loteEmifast.count({ where: { integracion_id: s.e.integracion } })).toBe(0);
});

// ── CP-EMI-07 · No duplica una matrícula aprobada (RN-INT-19) ───────────────

Dado(exacto('trabajador con SST aprobado y vigente'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  const t = trabajador();
  await enviarPlanilla(s.e, empresaDe(s), [t]);
  const u = await usuarioPorDni(empresaDe(s).empresa, String(t.nro_documento));
  const sst = u.matriculas.find((m) => m.curso_id === s.e.cursoBase.id);
  if (sst === undefined) throw new Error('Sin matrícula de SST.');
  await bd().matricula.update({
    where: { id: sst.id },
    data: { estado: 'aprobado', avance_pct: 100, nota_final: 17 },
  });
  await certificar(sst.id, 'vigente');
  s.trabajador = t;
});

Cuando(exacto('Emifast lo reenvía con cursos [SST]'), async ({ mundo }) => {
  const s = estado(mundo);
  const t = leer<Record<string, unknown>>(s, 'trabajador');
  await enviarPlanilla(s.e, empresaDe(s), [{ ...t, cursos: [s.e.cursoBase.codigo] }]);
});

Entonces(exacto('No se crea una nueva matrícula de SST'), async ({ mundo }) => {
  const s = estado(mundo);
  const t = leer<{ nro_documento: string }>(s, 'trabajador');
  const u = await usuarioPorDni(empresaDe(s).empresa, t.nro_documento);
  const sst = u.matriculas.filter((m) => m.curso_id === s.e.cursoBase.id);
  expect(sst.map((m) => m.estado)).toEqual(['aprobado']);
});

// ── CP-EMI-08 · Baja desde Emifast (RN-INT-12) ──────────────────────────────

Dado(exacto('trabajador activo'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  const t = trabajador();
  await enviarPlanilla(s.e, empresaDe(s), [t]);
  const u = await usuarioPorDni(empresaDe(s).empresa, String(t.nro_documento));
  await bd().usuario.update({ where: { id: u.id }, data: { estado: 'activo' } });
  const sst = u.matriculas.find((m) => m.curso_id === s.e.cursoBase.id);
  if (sst === undefined) throw new Error('Sin matrícula de SST.');
  await bd().matricula.update({
    where: { id: sst.id },
    data: { estado: 'aprobado', avance_pct: 100, nota_final: 16 },
  });
  s.certificado = await certificar(sst.id, 'vigente');
  s.trabajador = t;
});

Cuando(exacto('POST /bajas con su DNI'), async ({ mundo }) => {
  const s = estado(mundo);
  const t = leer<{ nro_documento: string }>(s, 'trabajador');
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/bajas`, {
      trabajadores: [{ nro_documento: t.nro_documento }],
    }),
  );
});

Entonces(exacto('Usuario inactivo; certificados conservados'), async ({ mundo }) => {
  const s = estado(mundo);
  const r = respuesta(s, 0);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  expect(r.cuerpo).toMatchObject({ tipo: 'bajas', estado: 'procesado', actualizados: 1 });
  const t = leer<{ nro_documento: string }>(s, 'trabajador');
  expect((await usuarioPorDni(empresaDe(s).empresa, t.nro_documento)).estado).toBe('inactivo');
  const c = await bd().certificado.findUniqueOrThrow({
    where: { id: leer<string>(s, 'certificado') },
  });
  expect(c.estado).toBe('vigente');
});

// ── CP-EMI-09 · Retorno diario (RN-INT-13, RN-REP-04) ───────────────────────

Dado(
  exacto(
    'hoy se emitieron 2 certificados en Empresa Andina, la integración Emifast está conectada y hay 10 pares de trabajador activo y curso obligatorio: 6 en Aprobado, 1 en Por vencer con su recertificación ya creada y 3 en No iniciado',
  ),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmpresa(mundo);
    const { empresa } = empresaDe(s);
    // Los admins invitados y los trabajadores de la planilla no cuentan: sin matrículas obligatorias.
    await bd().curso.update({ where: { id: s.e.cursoBase.id }, data: { obligatorio: true } });
    const hoy = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const hoyCertificados: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      const u = await crearTrabajador(empresa, null, `Trabajador ${String(i)}`);
      if (i < 6) {
        const m = await matricular({
          empresa,
          usuario: u,
          curso: s.e.cursoBase.id,
          estado: 'aprobado',
        });
        // Los 2 primeros se emitieron hoy; los otros 4 ya se enviaron antes.
        const c = await certificar(m, 'vigente', i < 2 ? hoy : undefined);
        if (i < 2) hoyCertificados.push(c);
        else
          await bd().certificado.update({
            where: { id: c },
            data: { emifast_enviado_en: new Date(Date.now() - 86_400_000) },
          });
      } else if (i === 6) {
        const m = await conCertificado(empresa, u, s.e.cursoBase.id, 'por_vencer');
        await bd().certificado.updateMany({
          where: { matricula_id: m },
          data: { emifast_enviado_en: new Date(Date.now() - 86_400_000) },
        });
        await matricular({
          empresa,
          usuario: u,
          curso: s.e.cursoBase.id,
          estado: 'no_iniciado',
          origen: 'recertificacion',
        });
      } else {
        await matricular({ empresa, usuario: u, curso: s.e.cursoBase.id, estado: 'no_iniciado' });
      }
    }
    s.certificados = hoyCertificados;
  },
);

Cuando(exacto('Corre el envío de las 23:59'), async ({ mundo }) => {
  const s = estado(mundo);
  s.resumen = await correrTareaEmifast(s.e, 'retorno', new Date());
});

Entonces(
  exacto('Emifast recibe los 2 certificados con código, nota, fecha y vencimiento'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const envios = (await enviosAEmifast(s.e)).filter((x) => x.evento === 'certificados.emitidos');
    expect(envios).toHaveLength(1);
    const certificados = (envios[0]?.datos.certificados ?? []) as Record<string, unknown>[];
    const esperados = await bd().certificado.findMany({
      where: { id: { in: leer<string[]>(s, 'certificados') } },
    });
    expect(certificados.map((c) => c.codigo).sort()).toEqual(esperados.map((c) => c.codigo).sort());
    for (const c of certificados) {
      expect(c).toMatchObject({
        nota: 16,
        emitido_en: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        vence_en: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      });
    }
    const enviados = await bd().certificado.count({
      where: { id: { in: leer<string[]>(s, 'certificados') }, emifast_enviado_en: { not: null } },
    });
    expect(enviados).toBe(2);
  },
);

Entonces(
  exacto('Recibe 70 % de cumplimiento SST, el mismo valor que muestra el tablero'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const envio = (await enviosAEmifast(s.e)).find((x) => x.evento === 'cumplimiento.actualizado');
    expect(envio?.datos).toMatchObject({ ruc: empresaDe(s).ruc, cumplimiento_pct: 70 });
    const admin = await crearUsuario(empresaDe(s).empresa, {
      nombres: 'Rosa',
      paterno: 'Vargas',
      email: `rosa.vargas.${randomUUID().slice(0, 8)}@andina.test`,
      clave: CLAVE_E2E,
      roles: [{ clave: 'admin_empresa' }],
    });
    const tablero = await api('GET', '/tablero', { token: await tokenDe(admin) });
    expect(tablero.estado, JSON.stringify(tablero.cuerpo)).toBe(200);
    expect((tablero.cuerpo.cumplimiento as { porcentaje: number }).porcentaje).toBe(70);
  },
);

Entonces(exacto('El envío va firmado con HMAC'), async ({ mundo }) => {
  const s = estado(mundo);
  const envios = await enviosAEmifast(s.e);
  expect(envios.length).toBeGreaterThanOrEqual(2);
  for (const x of envios) expect(x.firma).toBe(firmar(s.e.secreto, x.cuerpo));
});

// ── CP-EMI-10 y CP-EMI-11 · Sincronización (RN-INT-14, RN-INT-15) ───────────

/** Un registro con error ya corregido y un certificado pendiente de retorno. */
async function conErrorCorregidoYRetornoPendiente(s: EstadoEmifast): Promise<void> {
  // La fila pide un curso que aún no se publica: queda en sincronizacion_error (CURSO_NO_EXISTE).
  const curso = await crearCurso({
    titulo: `Trabajo en altura ${randomUUID().slice(0, 6)}`,
    categoria: s.e.categoria,
    empresa: null,
    estado: 'borrador',
  });
  const t = trabajador({ cursos: [curso.codigo] });
  await enviarPlanilla(s.e, empresaDe(s), [t]);
  expect((await erroresAbiertos(s.e)).length).toBe(1);
  // Se corrige: el curso se publica.
  await bd().curso.update({
    where: { id: curso.id },
    data: { estado: 'publicado', publicado_en: new Date() },
  });
  const u = await usuarioPorDni(empresaDe(s).empresa, String(t.nro_documento));
  const base = u.matriculas.find((m) => m.curso_id === s.e.cursoBase.id);
  if (base === undefined) throw new Error('Sin matrícula del curso base.');
  await bd().matricula.update({
    where: { id: base.id },
    data: { estado: 'aprobado', avance_pct: 100, nota_final: 16 },
  });
  s.certificado = await certificar(base.id, 'vigente');
  Object.assign(s, { corregido: { usuario: u.id, curso: curso.id } });
}

async function reprocesado(s: EstadoEmifast): Promise<void> {
  const c = leer<{ usuario: string; curso: string }>(s, 'corregido');
  expect(await bd().matricula.count({ where: { usuario_id: c.usuario, curso_id: c.curso } })).toBe(
    1,
  );
  expect(await erroresAbiertos(s.e)).toHaveLength(0);
  const cert = await bd().certificado.findUniqueOrThrow({
    where: { id: leer<string>(s, 'certificado') },
  });
  expect(cert.emifast_enviado_en).not.toBeNull();
}

Dado(
  exacto(
    'la integración Emifast conectada, sin sincronizaciones en los últimos 10 minutos, con un registro corregido en sincronizacion_error y un retorno de certificado pendiente',
  ),
  async ({ mundo, page, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmpresa(mundo);
    await conErrorCorregidoYRetornoPendiente(s);
    await superadminEnNavegador(page, s.e.aseguradora);
    await page.goto(`/consola/integraciones#${s.e.integracion}`);
    await expect(page.getByRole('button', { name: '⟳ Sincronizar ahora' })).toBeEnabled();
  },
);

const manuales = (e: Emifast) =>
  bd().sincronizacionEmifast.findMany({
    where: { integracion_id: e.integracion, origen: 'manual' },
    orderBy: { inicio: 'asc' },
  });

async function pulsar(page: Page, s: EstadoEmifast): Promise<void> {
  const avisos = (s.avisos ?? []) as string[];
  await page.getByRole('button', { name: '⟳ Sincronizar ahora' }).click();
  const aviso = page.getByText(/^(Sincronización lista|Ya se sincronizó)/);
  await expect(aviso).toBeVisible();
  avisos.push(await aviso.innerText());
  s.avisos = avisos;
  s.cantidades = [...((s.cantidades ?? []) as number[]), (await manuales(s.e)).length];
  await page.getByRole('button', { name: 'Cerrar aviso' }).click();
}

/** Mueve el inicio de la primera sincronización manual: «a los N minutos» de ella. */
async function haceMinutos(s: EstadoEmifast, minutos: number): Promise<void> {
  const [primera] = await manuales(s.e);
  if (primera === undefined) throw new Error('No hay sincronización manual.');
  await bd().sincronizacionEmifast.update({
    where: { id: primera.id },
    data: { inicio: new Date(Date.now() - minutos * 60_000) },
  });
}

Cuando(exacto('Pulsa «Sincronizar ahora»'), async ({ mundo, page }) => {
  await pulsar(page, estado(mundo));
});

Cuando(exacto('Lo pulsa otra vez a los 9 minutos'), async ({ mundo, page }) => {
  const s = estado(mundo);
  await haceMinutos(s, 9);
  await pulsar(page, s);
});

Cuando(exacto('Lo pulsa otra vez a los 11 minutos del primero'), async ({ mundo, page }) => {
  const s = estado(mundo);
  await haceMinutos(s, 11);
  await pulsar(page, s);
});

Entonces(
  exacto(
    'La primera crea una sincronización de origen manual, reprocesa el registro con error y reenvía el certificado pendiente',
  ),
  async ({ mundo }) => {
    const s = estado(mundo);
    expect(leer<number[]>(s, 'cantidades')[0]).toBe(1);
    expect(leer<string[]>(s, 'avisos')[0]).toContain(
      '1 certificados enviados, 1 registros corregidos',
    );
    await reprocesado(s);
  },
);

Entonces(exacto('La segunda responde 429 y no crea otra'), ({ mundo }) => {
  const s = estado(mundo);
  expect(leer<string[]>(s, 'avisos')[1]).toBe(
    'Ya se sincronizó en los últimos 10 minutos. Podrás hacerlo de nuevo en unos minutos.',
  );
  expect(leer<number[]>(s, 'cantidades')[1]).toBe(1);
});

Entonces(exacto('La tercera crea una nueva'), ({ mundo }) => {
  const s = estado(mundo);
  expect(leer<string[]>(s, 'avisos')[2]).toMatch(/^Sincronización lista/);
  expect(leer<number[]>(s, 'cantidades')[2]).toBe(2);
});

Dado(
  exacto(
    'la integración Emifast conectada, con un registro corregido en sincronizacion_error y un retorno pendiente',
  ),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmpresa(mundo);
    await conErrorCorregidoYRetornoPendiente(s);
  },
);

Cuando(exacto('Pasan 12 horas'), async ({ mundo }) => {
  const s = estado(mundo);
  // Las corridas de las 00:00, 06:00, 12:00 y 18:00 de Lima que caen en las próximas 12 horas.
  const ahora = Date.now();
  const seis = 6 * 3_600_000;
  const primera = Math.ceil((ahora - 5 * 3_600_000) / seis) * seis + 5 * 3_600_000;
  s.desde = new Date(primera);
  s.primera = await correrTareaEmifast(s.e, 'sincronizar', new Date(primera));
  s.segunda = await correrTareaEmifast(s.e, 'sincronizar', new Date(primera + seis));
});

Entonces(
  exacto('Hay 2 sincronizaciones de origen programada, con 6 horas entre ellas'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const filas = await bd().sincronizacionEmifast.findMany({
      where: {
        integracion_id: s.e.integracion,
        origen: 'programada',
        inicio: { gte: leer<Date>(s, 'desde') },
      },
      orderBy: { inicio: 'asc' },
    });
    expect(filas).toHaveLength(2);
    expect((filas[1]?.inicio.getTime() ?? 0) - (filas[0]?.inicio.getTime() ?? 0)).toBe(
      6 * 3_600_000,
    );
  },
);

Entonces(
  exacto('La primera reprocesa el registro con error y reenvía el retorno pendiente'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const [primera] = leer<{ certificados_enviados: number; resueltos: number }[]>(s, 'primera');
    expect(primera).toMatchObject({ certificados_enviados: 1, resueltos: 1 });
    await reprocesado(s);
    const [segunda] = leer<{ certificados_enviados: number; resueltos: number }[]>(s, 'segunda');
    expect(segunda).toMatchObject({ certificados_enviados: 0, resueltos: 0 });
  },
);

// ── CP-EMI-12 y CP-EMI-16 · Póliza obligatoria y tamaño del lote ─────────────

Dado(exacto('Empresa Andina con la póliza SCTR-2026-004512'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  await iniciarConEmpresa(mundo);
});

Cuando(exacto('Envía un lote sin poliza_numero'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/trabajadores`, {
      trabajadores: [trabajador()],
    }),
  );
});

Cuando(exacto('Envía un lote con una póliza que no existe'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/trabajadores`, {
      poliza_numero: polizaAleatoria(),
      trabajadores: [trabajador()],
    }),
  );
});

Cuando(exacto('Envía un lote con SCTR-2026-004512'), async ({ mundo }) => {
  const s = estado(mundo);
  const t = trabajador();
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/trabajadores`, {
      poliza_numero: empresaDe(s).poliza,
      trabajadores: [t],
    }),
  );
  s.trabajador = t;
});

Entonces(exacto('El primero responde 422 VALIDACION'), ({ mundo }) => {
  const r = respuesta(estado(mundo), 0);
  expect(r.estado).toBe(422);
  expect(errorDe(r).codigo).toBe('VALIDACION');
});

Entonces(exacto('El segundo responde 404 POLIZA_NO_EXISTE'), ({ mundo }) => {
  const r = respuesta(estado(mundo), 1);
  expect(r.estado).toBe(404);
  expect(errorDe(r).codigo).toBe('POLIZA_NO_EXISTE');
});

Entonces(
  exacto('El tercero responde 202 y sus trabajadores quedan en esa planilla'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const r = respuesta(s, 2);
    expect(r.estado).toBe(202);
    await esperarLote(s.e, String(r.cuerpo.lote_id));
    const u = await usuarioPorDni(
      empresaDe(s).empresa,
      leer<{ nro_documento: string }>(s, 'trabajador').nro_documento,
    );
    expect((await planilla(empresaDe(s).poliza)).map((f) => f.usuario_id)).toEqual([u.id]);
    expect(
      await bd().loteEmifast.count({
        where: { integracion_id: s.e.integracion, tipo: 'trabajadores' },
      }),
    ).toBe(1);
  },
);

Dado(
  exacto('un token válido de Emifast y Empresa Andina con la póliza SCTR-2026-004512'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await iniciarConEmpresa(mundo);
  },
);

Cuando(exacto('Envía un lote de 1,001 trabajadores'), async ({ mundo }) => {
  const s = estado(mundo);
  const filas = Array.from({ length: 1001 }, () => trabajador());
  s.filas = filas;
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/trabajadores`, {
      poliza_numero: empresaDe(s).poliza,
      trabajadores: filas,
    }),
  );
  s.usuariosTras413 = await bd().usuario.count({ where: { empresa_id: empresaDe(s).empresa } });
  s.lotesTras413 = await bd().loteEmifast.count({
    where: { integracion_id: s.e.integracion, tipo: 'trabajadores' },
  });
});

Cuando(exacto('Envía un lote de 1,000'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/trabajadores`, {
      poliza_numero: empresaDe(s).poliza,
      trabajadores: leer<unknown[]>(s, 'filas').slice(0, 1000),
    }),
  );
});

Entonces(exacto('El primero responde 413 y no crea ningún lote ni usuario'), ({ mundo }) => {
  const s = estado(mundo);
  const r = respuesta(s, 0);
  expect(r.estado).toBe(413);
  expect(errorDe(r).codigo).toBe('ARCHIVO_GRANDE');
  expect(s.lotesTras413).toBe(0);
  // Solo el admin inicial de la empresa.
  expect(s.usuariosTras413).toBe(1);
});

Entonces(exacto('El segundo responde 202 con lote_id'), ({ mundo }) => {
  const r = respuesta(estado(mundo), 1);
  expect(r.estado).toBe(202);
  expect(r.cuerpo).toMatchObject({ lote_id: expect.any(String), recibidos: 1000 });
});

// ── CP-EMI-13 · Un lote nunca da de baja por ausencia (RN-INT-11, RN-INT-12) ─

Dado(exacto('una planilla vigente con 40 trabajadores'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  const cuarenta = Array.from({ length: 40 }, () => trabajador());
  await enviarPlanilla(s.e, empresaDe(s), cuarenta);
  expect(await contarPlanilla(empresaDe(s).poliza)).toBe(40);
  s.cuarenta = cuarenta;
});

Cuando(exacto('Envía un lote con 10 de ellos y 1 nuevo'), async ({ mundo }) => {
  const s = estado(mundo);
  await enviarPlanilla(s.e, empresaDe(s), [
    ...leer<unknown[]>(s, 'cuarenta').slice(0, 10),
    trabajador(),
  ]);
  s.trasLote = await contarPlanilla(empresaDe(s).poliza);
});

Cuando(exacto('Envía la baja de 1 trabajador por su endpoint'), async ({ mundo }) => {
  const s = estado(mundo);
  const baja = leer<{ nro_documento: string }[]>(s, 'cuarenta')[39];
  const r = await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/bajas`, {
    trabajadores: [baja?.nro_documento],
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  s.trasBaja = await contarPlanilla(empresaDe(s).poliza);
});

Entonces(exacto('Los 30 que no vinieron siguen en la planilla'), async ({ mundo }) => {
  const s = estado(mundo);
  const filas = await planilla(empresaDe(s).poliza);
  const ausentes = leer<{ nro_documento: string }[]>(s, 'cuarenta').slice(10, 39);
  for (const t of ausentes) {
    const u = await usuarioPorDni(empresaDe(s).empresa, t.nro_documento);
    expect(filas.some((f) => f.usuario_id === u.id)).toBe(true);
    expect(u.estado).toBe('pre_matriculado');
  }
});

Entonces(exacto('trabajadores_planilla pasa a 41'), ({ mundo }) => {
  expect(estado(mundo).trasLote).toBe(41);
});

Entonces(exacto('Tras la baja pasa a 40'), ({ mundo }) => {
  expect(estado(mundo).trasBaja).toBe(40);
});

// ── CP-EMI-15 · Puestos nuevos sin correo (RN-INT-11, decisión #38) ─────────

Dado(exacto('dos puestos que no existen en la empresa'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  expect(await bd().puesto.count({ where: { empresa_id: empresaDe(s).empresa } })).toBe(0);
  s.personas = [];
});

Cuando(
  exacto('Envía a una persona con puesto «Supervisor SST», nivel supervision y sin correo'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const t = trabajador({ nombres: 'Carlos', puesto: 'Supervisor SST', nivel: 'supervision' });
    await enviarPlanilla(s.e, empresaDe(s), [t]);
    leer<string[]>(s, 'personas').push(String(t.nro_documento));
  },
);

Cuando(exacto('Envía a otra con puesto «Ayudante» y sin nivel'), async ({ mundo }) => {
  const s = estado(mundo);
  const t = trabajador({ nombres: 'Pedro', puesto: 'Ayudante' });
  await enviarPlanilla(s.e, empresaDe(s), [t]);
  leer<string[]>(s, 'personas').push(String(t.nro_documento));
});

Entonces(exacto('Las dos se aceptan y quedan con rol trabajador'), async ({ mundo }) => {
  const s = estado(mundo);
  for (const dni of leer<string[]>(s, 'personas')) {
    const u = await usuarioPorDni(empresaDe(s).empresa, dni);
    expect(u.estado).toBe('pre_matriculado');
    expect(u.roles.map((r) => r.rol.clave)).toEqual(['trabajador']);
  }
});

Entonces(exacto('«Supervisor SST» se crea con nivel supervision'), async ({ mundo }) => {
  const p = await bd().puesto.findFirstOrThrow({
    where: { empresa_id: empresaDe(estado(mundo)).empresa, nombre: 'Supervisor SST' },
  });
  expect(p.nivel).toBe('supervision');
});

Entonces(exacto('«Ayudante» se crea con nivel operativo'), async ({ mundo }) => {
  const p = await bd().puesto.findFirstOrThrow({
    where: { empresa_id: empresaDe(estado(mundo)).empresa, nombre: 'Ayudante' },
  });
  expect(p.nivel).toBe('operativo');
});

// ── CP-EMI-17 · Fila sin apellido paterno (RN-ACT-01, RN-INT-15) ────────────

Dado(
  exacto('un lote con 3 trabajadores, uno sin apellido_paterno'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmpresa(mundo);
    s.filas = [trabajador(), { nro_documento: dniAleatorio(), nombres: 'Pedro' }, trabajador()];
  },
);

Cuando(exacto('Se procesa el lote'), async ({ mundo }) => {
  const s = estado(mundo);
  s.lote = await enviarPlanilla(s.e, empresaDe(s), leer<unknown[]>(s, 'filas'));
});

Entonces(exacto('Los otros 2 quedan pre_matriculado y matriculados'), async ({ mundo }) => {
  const s = estado(mundo);
  const filas = leer<{ nro_documento: string }[]>(s, 'filas');
  for (const f of [filas[0], filas[2]]) {
    const u = await usuarioPorDni(empresaDe(s).empresa, String(f?.nro_documento));
    expect(u.estado).toBe('pre_matriculado');
    expect(u.matriculas.map((m) => m.curso_id)).toEqual([s.e.cursoBase.id]);
  }
});

Entonces(
  exacto(
    'GET /v1/emifast/lotes/{lote_id} muestra estado procesado_con_errores y la fila con APELLIDO_REQUERIDO',
  ),
  async ({ mundo }) => {
    const s = estado(mundo);
    const r = await emifast(s.e, 'GET', `/lotes/${String(s.lote)}`);
    expect(r.estado).toBe(200);
    expect(r.cuerpo.estado).toBe('procesado_con_errores');
    const filas = leer<{ nro_documento: string }[]>(s, 'filas');
    expect(r.cuerpo.errores).toEqual([
      {
        fila: 2,
        nro_documento: filas[1]?.nro_documento,
        codigo: 'APELLIDO_REQUERIDO',
        mensaje: 'Falta el apellido paterno.',
      },
    ]);
  },
);

Entonces(exacto('La integración Emifast queda requiere_revision'), async ({ mundo }) => {
  const s = estado(mundo);
  const i = await bd().integracion.findUniqueOrThrow({ where: { id: s.e.integracion } });
  expect(i.estado).toBe('requiere_revision');
});

// ── CP-EMI-18 · Credenciales y token (RN-INT-17) ────────────────────────────

/** Token de Emifast firmado con la clave de la API de la e2e y emitido hace `minutos`. */
function tokenEmifastDeHace(e: Emifast, minutos: number): string {
  const clave = Buffer.from(
    hkdfSync('sha256', JWT_SECRETO_E2E, Buffer.alloc(0), 'novit-learning/emifast-token/v1', 32),
  ).toString('hex');
  const iat = Math.floor(Date.now() / 1000) - minutos * 60;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const contenido = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: e.integracion,
    aseguradora_id: e.aseguradora,
    scope: 'emifast:write',
    typ: 'emifast',
    iat,
    exp: iat + 3600,
  })}`;
  return `${contenido}.${createHmac('sha256', clave).update(contenido).digest('base64url')}`;
}

Dado(exacto('el client_id de Emifast de FeSeguros'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciar(mundo);
  s.ruc = rucAleatorio();
});

Cuando(exacto('Pide POST /v1/oauth/token con un client_secret incorrecto'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(await pedirToken(s.e.clientId, 'secreto-incorrecto'));
  // Para comparar: un client_id que no existe.
  s.inexistente = await pedirToken(`no-existe-${randomUUID().slice(0, 6)}`, 'secreto-incorrecto');
});

Cuando(
  exacto('Pide un token válido y llama a PUT /v1/emifast/empresas/{ruc} 61 minutos después'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const ruc = leer<string>(s, 'ruc');
    s.respuestas.push(
      await emifast(s.e, 'PUT', `/empresas/${ruc}`, cuerpoEmpresa(polizaAleatoria()), {
        token: tokenEmifastDeHace(s.e, 61),
      }),
    );
  },
);

Cuando(
  exacto('Llama a una ruta de Emifast con el token de acceso de un superadmin'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const sa = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
    const login = await api('POST', '/auth/login', {
      cuerpo: { identificador: sa.email, clave: sa.password },
    });
    const registro = login.cuerpo.registro_app as { secreto: string } | undefined;
    const verificado = await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(registro?.secreto ?? '') },
    });
    expect(verificado.estado, JSON.stringify(verificado.cuerpo)).toBe(200);
    const ruc = leer<string>(s, 'ruc');
    s.respuestas.push(
      await emifast(s.e, 'PUT', `/empresas/${ruc}`, cuerpoEmpresa(polizaAleatoria()), {
        token: String(verificado.cuerpo.access_token),
      }),
    );
  },
);

Entonces(exacto('Las tres responden 401 y no cambian nada'), async ({ mundo }) => {
  const s = estado(mundo);
  expect(s.respuestas.map((r) => r.estado)).toEqual([401, 401, 401]);
  expect(await bd().empresa.count({ where: { ruc: leer<string>(s, 'ruc') } })).toBe(0);
  expect(await bd().loteEmifast.count({ where: { integracion_id: s.e.integracion } })).toBe(0);
});

Entonces(exacto('Ninguna respuesta revela si el client_id existe'), ({ mundo }) => {
  const s = estado(mundo);
  expect(respuesta(s, 0).cuerpo).toEqual(leer<RespuestaApi>(s, 'inexistente').cuerpo);
  expect(leer<RespuestaApi>(s, 'inexistente').estado).toBe(401);
  expect(errorDe(respuesta(s, 0)).mensaje).toBe('Las credenciales de Emifast no son válidas.');
});

// ── CP-EMI-19 · Baja del único admin (RN-INT-12, RN-USR-09) ─────────────────

Dado(
  exacto(
    'Empresa Andina con un solo admin_empresa activo, María Fuentes, que también está en la planilla',
  ),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciar(mundo);
    const dni = dniAleatorio();
    s.empresa = await crearEmpresaEmifast(s.e, {
      nro_documento: dni,
      nombres: 'María',
      apellido_paterno: 'Fuentes',
      email: `maria.fuentes.${randomUUID().slice(0, 6)}@andina.test`,
    });
    const maria = await usuarioPorDni(empresaDe(s).empresa, dni);
    await bd().usuario.update({ where: { id: maria.id }, data: { estado: 'activo' } });
    await enviarPlanilla(s.e, empresaDe(s), [
      { nro_documento: dni, nombres: 'María', apellido_paterno: 'Fuentes' },
    ]);
    // Los avisos: el admin de FeSeguros y un superadmin NOVIT, y un trabajador que ingresa.
    s.adminAseguradora = await crearAdminAseguradora(s.e.aseguradora);
    s.superadmin = (await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' })).id;
    s.trabajadorAndina = await crearCuenta('trabajador', { empresa_id: empresaDe(s).empresa });
    s.maria = maria.id;
    s.dni = dni;
  },
);

Cuando(exacto('Emifast envía la baja del documento de María'), async ({ mundo }) => {
  const s = estado(mundo);
  s.respuestas.push(
    await emifast(s.e, 'POST', `/empresas/${empresaDe(s).ruc}/bajas`, { trabajadores: [s.dni] }),
  );
});

Entonces(
  exacto('La baja se aplica: María queda inactivo y sus matrículas abiertas pasan a cerrado'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const maria = await usuarioPorDni(empresaDe(s).empresa, leer<string>(s, 'dni'));
    expect(maria.estado).toBe('inactivo');
    expect(maria.matriculas.length).toBeGreaterThan(0);
    expect(maria.matriculas.every((m) => m.estado === 'cerrado')).toBe(true);
  },
);

Entonces(exacto('Emifast recibe la respuesta normal, sin error'), ({ mundo }) => {
  const r = respuesta(estado(mundo), 0);
  expect(r.estado).toBe(200);
  expect(r.cuerpo).toMatchObject({ estado: 'procesado', actualizados: 1, errores: [] });
});

Entonces(
  exacto('Los admin de FeSeguros y NOVIT reciben un correo para nombrar un admin nuevo'),
  async ({ mundo }) => {
    const s = estado(mundo);
    for (const id of [leer<string>(s, 'adminAseguradora'), leer<string>(s, 'superadmin')]) {
      expect(await enviosDe(id)).toContainEqual({
        plantilla: 'empresa_sin_admin',
        canal: 'correo',
      });
    }
  },
);

Entonces(exacto('Los trabajadores de Andina siguen ingresando'), async ({ mundo }) => {
  const s = estado(mundo);
  const t = leer<{ email: string; password: string }>(s, 'trabajadorAndina');
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: t.email, clave: t.password },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
});

// ── CP-EMI-20 · Admin inicial y Kit de arranque (RN-ORG-08, RN-ACT-16) ──────

Dado(
  exacto('una empresa que no existe y otra que ya tiene admin activo'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciar(mundo);
    s.existente = await crearEmpresaEmifast(s.e);
    const admin = leer<EmpresaEmifast>(s, 'existente').admin;
    await bd().usuario.update({ where: { id: String(admin) }, data: { estado: 'activo' } });
    s.nueva = { ruc: rucAleatorio(), poliza: polizaAleatoria() };
  },
);

Cuando(
  exacto('Emifast envía PUT con la empresa nueva, su póliza y su admin'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const n = leer<{ ruc: string; poliza: string }>(s, 'nueva');
    const r = await emifast(s.e, 'PUT', `/empresas/${n.ruc}`, cuerpoEmpresa(n.poliza));
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    s.respuestas.push(r);
    const enlace = await bd().enlaceActivacion.findUniqueOrThrow({
      where: { empresa_id: String(r.cuerpo.empresa_id) },
    });
    s.codigo = enlace.codigo;
  },
);

Cuando(exacto('Envía PUT de la empresa existente con un admin distinto'), async ({ mundo }) => {
  const s = estado(mundo);
  const x = leer<EmpresaEmifast>(s, 'existente');
  const r = await emifast(
    s.e,
    'PUT',
    `/empresas/${x.ruc}`,
    cuerpoEmpresa(x.poliza, {
      nro_documento: dniAleatorio(),
      nombres: 'Jorge',
      apellido_paterno: 'Salas',
      email: `jorge.salas.${randomUUID().slice(0, 6)}@andina.test`,
    }),
  );
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});

Cuando(exacto('Renueva la póliza de la empresa nueva sin hueco'), async ({ mundo }) => {
  const s = estado(mundo);
  const n = leer<{ ruc: string }>(s, 'nueva');
  const r = await emifast(
    s.e,
    'PUT',
    `/empresas/${n.ruc}`,
    cuerpoEmpresa(polizaAleatoria(), null, { desde: '2027-01-01', hasta: '2027-12-31' }),
  );
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});

Entonces(
  exacto(
    'La empresa nueva queda con su admin invitado, que recibe la invitación y el Kit de arranque por correo, sin WhatsApp',
  ),
  async ({ mundo }) => {
    const s = estado(mundo);
    const empresa = String(respuesta(s, 0).cuerpo.empresa_id);
    const admin = await bd().usuario.findFirstOrThrow({
      where: { empresa_id: empresa, roles: { some: { rol: { clave: 'admin_empresa' } } } },
    });
    expect(admin.estado).toBe('invitado');
    s.adminNueva = admin.id;
    const envios = await enviosDe(admin.id);
    expect(envios).toEqual([
      { plantilla: 'invitacion', canal: 'correo' },
      { plantilla: 'kit_arranque', canal: 'correo' },
    ]);
  },
);

Entonces(exacto('La empresa existente conserva su admin y no se crea otro'), async ({ mundo }) => {
  const s = estado(mundo);
  const x = leer<EmpresaEmifast>(s, 'existente');
  const admins = await bd().usuario.findMany({
    where: { empresa_id: x.empresa, roles: { some: { rol: { clave: 'admin_empresa' } } } },
  });
  expect(admins.map((a) => a.id)).toEqual([x.admin]);
  expect(await bd().usuario.count({ where: { empresa_id: x.empresa, nombres: 'Jorge' } })).toBe(0);
});

Entonces(
  exacto('La renovación sin hueco no reenvía el Kit y el enlace no cambia'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const empresa = String(respuesta(s, 0).cuerpo.empresa_id);
    const enlace = await bd().enlaceActivacion.findUniqueOrThrow({
      where: { empresa_id: empresa },
    });
    expect(enlace.codigo).toBe(s.codigo);
    const kits = (await enviosDe(leer<string>(s, 'adminNueva'))).filter(
      (x) => x.plantilla === 'kit_arranque',
    );
    expect(kits).toHaveLength(1);
  },
);

// ── CP-EMI-21 · Aislamiento entre aseguradoras (decisión #133) ──────────────

Dado(
  exacto('dos aseguradoras con su propia integración Emifast y una empresa de cada una'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmpresa(mundo);
    const segunda = await prepararEmifast();
    const empresa = await crearEmpresaEmifast(segunda);
    const t = trabajador();
    await enviarPlanilla(segunda, empresa, [t]);
    Object.assign(s, { segunda, empresaSegunda: empresa, trabajadorSegunda: t });
    s.antesSegunda = await bd().usuario.count({ where: { empresa_id: empresa.empresa } });
  },
);

Cuando(
  exacto(
    'Emifast de la primera envía trabajadores, bajas y pide el QR de la empresa de la segunda',
  ),
  async ({ mundo }) => {
    const s = estado(mundo);
    const otra = leer<EmpresaEmifast>(s, 'empresaSegunda');
    const t = leer<{ nro_documento: string }>(s, 'trabajadorSegunda');
    s.respuestas.push(
      await emifast(s.e, 'POST', `/empresas/${otra.ruc}/trabajadores`, {
        poliza_numero: otra.poliza,
        trabajadores: [trabajador()],
      }),
      await emifast(s.e, 'POST', `/empresas/${otra.ruc}/bajas`, {
        trabajadores: [t.nro_documento],
      }),
      await emifast(s.e, 'POST', `/polizas/${otra.poliza}/activacion`, {}),
    );
  },
);

Entonces(
  exacto('Las tres responden 404 y no cambian nada en la empresa de la segunda'),
  async ({ mundo }) => {
    const s = estado(mundo);
    expect(s.respuestas.map((r) => r.estado)).toEqual([404, 404, 404]);
    const otra = leer<EmpresaEmifast>(s, 'empresaSegunda');
    expect(await bd().usuario.count({ where: { empresa_id: otra.empresa } })).toBe(s.antesSegunda);
    const t = leer<{ nro_documento: string }>(s, 'trabajadorSegunda');
    expect((await usuarioPorDni(otra.empresa, t.nro_documento)).estado).toBe('pre_matriculado');
    expect(await contarPlanilla(otra.poliza)).toBe(1);
  },
);

// ── CP-ACT-01, CP-ACT-02 y CP-ACT-17 · Pre-matrícula, enlace y curso base ──

Dado(
  exacto('la póliza SCTR-2026-004512 de Empresa Andina vigente'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmpresa(mundo);
    const p = await bd().polizaSctr.findUniqueOrThrow({ where: { numero: empresaDe(s).poliza } });
    expect(p.estado).toBe('vigente');
  },
);

Cuando(
  exacto(
    'Emifast envía la planilla con DNI 45781236, Juan Alberto, Quispe, Mamani, sin correo ni celular',
  ),
  async ({ mundo }) => {
    const s = estado(mundo);
    await enviarPlanilla(s.e, empresaDe(s), [
      {
        nro_documento: '45781236',
        nombres: 'Juan Alberto',
        apellido_paterno: 'Quispe',
        apellido_materno: 'Mamani',
      },
    ]);
  },
);

Entonces(
  exacto('El usuario queda pre_matriculado (origen emifast) y en planilla_trabajador'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const u = await usuarioPorDni(empresaDe(s).empresa, '45781236');
    expect(u).toMatchObject({
      estado: 'pre_matriculado',
      origen: 'emifast',
      nombres: 'Juan Alberto',
      apellido_paterno: 'Quispe',
      apellido_materno: 'Mamani',
      email: null,
      celular: null,
    });
    expect((await planilla(empresaDe(s).poliza)).map((f) => f.usuario_id)).toEqual([u.id]);
  },
);

Entonces(
  exacto('Tiene matrícula en el curso base de la aseguradora (SST en el piloto, decisión #16)'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const u = await usuarioPorDni(empresaDe(s).empresa, '45781236');
    expect(u.matriculas).toEqual([
      expect.objectContaining({ curso_id: s.e.cursoBase.id, origen: 'emifast' }),
    ]);
  },
);

Entonces(exacto('No se envía correo ni WhatsApp'), async ({ mundo }) => {
  const s = estado(mundo);
  const u = await usuarioPorDni(empresaDe(s).empresa, '45781236');
  expect(await enviosDe(u.id)).toEqual([]);
});

Dado(exacto('la póliza creada'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  await iniciarConEmpresa(mundo);
});

Cuando(exacto('POST /emifast/polizas/SCTR-2026-004512/activacion dos veces'), async ({ mundo }) => {
  const s = estado(mundo);
  const ruta = `/polizas/${empresaDe(s).poliza}/activacion`;
  s.respuestas.push(await emifast(s.e, 'POST', ruta, {}), await emifast(s.e, 'POST', ruta, {}));
});

Entonces(exacto('200 con codigo ANDINA, url y QR'), ({ mundo }) => {
  const r = respuesta(estado(mundo), 0);
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  // ANDINA ya es de la Empresa Andina de la semilla: esta recibe ANDINA-2, ANDINA-3…
  const codigo = String(r.cuerpo.codigo);
  expect(codigo).toMatch(/^ANDINA(-\d+)?$/);
  expect(r.cuerpo).toMatchObject({
    url: `https://escuela.fesegurosperu.com/a/${codigo}`,
    url_corta: `escuela.fesegurosperu.com/${codigo.toLowerCase()}`,
    qr_svg: expect.stringContaining('<svg'),
    vigente_hasta: '2026-12-31',
  });
  const png = Buffer.from(String(r.cuerpo.qr_png_base64), 'base64');
  expect(png.subarray(1, 4).toString()).toBe('PNG');
});

Entonces(exacto('La segunda llamada devuelve el mismo enlace'), ({ mundo }) => {
  const s = estado(mundo);
  expect(respuesta(s, 1).estado).toBe(200);
  expect(respuesta(s, 1).cuerpo).toEqual(respuesta(s, 0).cuerpo);
});

Dado(exacto('aseguradora.curso_base_id apunta a SST'), async ({ mundo, integraciones }) => {
  expect(integraciones).toBe('bloqueadas');
  const s = await iniciarConEmpresa(mundo);
  const a = await bd().aseguradora.findUniqueOrThrow({ where: { id: s.e.aseguradora } });
  expect(a.curso_base_id).toBe(s.e.cursoBase.id);
  s.alt = await crearCurso({
    titulo: `Trabajo en altura ${randomUUID().slice(0, 6)}`,
    categoria: s.e.categoria,
    empresa: null,
  });
});

Cuando(
  exacto('Emifast envía un trabajador sin correo ni celular y sin cursos, con un puesto sin ruta'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const t = trabajador({ puesto: 'Operario de planta' });
    await enviarPlanilla(s.e, empresaDe(s), [t]);
    s.primero = t.nro_documento;
  },
);

Cuando(exacto('Emifast envía otro con cursos [SST, ALT]'), async ({ mundo }) => {
  const s = estado(mundo);
  const t = trabajador({
    nombres: 'Luis',
    cursos: [s.e.cursoBase.codigo, leer<{ codigo: string }>(s, 'alt').codigo],
  });
  await enviarPlanilla(s.e, empresaDe(s), [t]);
  s.segundo = t.nro_documento;
});

Entonces(exacto('El primero queda matriculado en SST'), async ({ mundo }) => {
  const s = estado(mundo);
  const u = await usuarioPorDni(empresaDe(s).empresa, leer<string>(s, 'primero'));
  expect(u.matriculas.map((m) => m.curso_id)).toEqual([s.e.cursoBase.id]);
});

Entonces(
  exacto('El segundo queda en SST y ALT, con una sola matrícula de SST'),
  async ({ mundo }) => {
    const s = estado(mundo);
    const u = await usuarioPorDni(empresaDe(s).empresa, leer<string>(s, 'segundo'));
    const alt = leer<{ id: string }>(s, 'alt');
    expect(u.matriculas.map((m) => m.curso_id).sort()).toEqual([s.e.cursoBase.id, alt.id].sort());
  },
);
