/**
 * Pasos de «Cargar por Excel» (RN-INT-21, T-167 #614) en leads-e-integraciones.feature: CP-EMI-22 y
 * CP-EMI-25 por la pantalla, con la plantilla que se descarga; CP-EMI-24 contra la API. CP-EMI-23 y
 * CP-EMI-26 se prueban en apps/api/test/planilla-excel.integracion.test.ts.
 */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { api, tokenDe } from '../datos-acceso.js';
import { type CuentaAseguradora, tokenAseguradora } from '../datos-aseguradora.js';
import {
  abrirCargaExcel,
  aseguradoraSinEmifast,
  type ClienteExcel,
  clienteNuevo,
  comoArchivo,
  EJEMPLO,
  type Fila,
  libroNuevo,
  llenarPlantilla,
  persona,
  PLANTILLA,
  revisarEnPantalla,
  subirPlanilla,
} from '../datos-planilla-excel.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

interface EstadoPlanilla {
  aseguradora: string;
  lucia: CuentaAseguradora;
  cliente: ClienteExcel;
  usuarios: Fila[];
  archivo: Buffer;
  carga?: string;
  respuestas: { estado: number; codigo?: string }[];
}

const estado = (mundo: Mundo) => mundo.planilla as EstadoPlanilla;

async function preparar(mundo: Mundo): Promise<EstadoPlanilla> {
  const cliente = clienteNuevo();
  const usuarios: Fila[] = [
    persona('Norma', 'Quispe'),
    persona('Luis', 'Rojas', `luis.${randomUUID().slice(0, 8)}@example.com`),
    ['DNI', '4539', 'Rosa', 'Vega'],
  ];
  const s: EstadoPlanilla = {
    ...(await aseguradoraSinEmifast()),
    cliente,
    usuarios,
    archivo: await llenarPlantilla(cliente, usuarios),
    respuestas: [],
  };
  mundo.planilla = s;
  return s;
}

const empresasCon = (ruc: string) => bd().empresa.count({ where: { ruc } });
const codigoDe = (cuerpo: Record<string, unknown>) =>
  (cuerpo.error as { codigo: string } | undefined)?.codigo;

// ── CP-EMI-22 ────────────────────────────────────────────────────────────────

Dado(
  'un cliente que no existe y la aseguradora sin conexión con Emifast',
  { tags: '@CP-EMI-22' },
  async ({ mundo }) => {
    const s = await preparar(mundo);
    expect(await bd().integracion.count({ where: { aseguradora_id: s.aseguradora } })).toBe(0);
  },
);

Cuando(
  'El admin de aseguradora revisa en «Cargar por Excel» un archivo con el cliente, su admin y {int} usuarios, uno con el DNI mal escrito',
  { tags: '@CP-EMI-22' },
  async ({ mundo, page }, total: number) => {
    const s = estado(mundo);
    expect(s.usuarios).toHaveLength(total);
    await abrirCargaExcel(page, s.lucia);
    await revisarEnPantalla(page, comoArchivo(s.archivo));
    await expect(page.getByText('Todavía no se guardó nada.')).toBeVisible();
    await expect(page.getByText(s.cliente.razon)).toBeVisible();
    await expect(page.getByText('El DNI debe tener 8 dígitos.')).toBeVisible();
    await expect(page.getByText(`El admin (${s.cliente.correoAdmin}) recibirá`)).toBeVisible();
    await expect(page.locator('dl', { hasText: 'Con error' })).toHaveText(
      /En el archivo3Nuevos2Se actualizan0Con error1/,
    );
    expect(await empresasCon(s.cliente.ruc)).toBe(0);
  },
);

Cuando('Confirma la carga', { tags: '@CP-EMI-22' }, async ({ page }) => {
  await page.getByRole('button', { name: 'Confirmar y cargar' }).click();
});

Entonces(
  'Antes de confirmar ve el cliente nuevo, {int} usuarios nuevos y la fila con error, y no se guarda ni se envía nada',
  { tags: '@CP-EMI-22' },
  async ({ mundo, page }, nuevos: number) => {
    // Lo de antes de confirmar se comprobó en el paso de la revisión; aquí, el resultado.
    await expect(page.getByText(`${estado(mundo).cliente.razon}: cliente creado`)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByText(`${String(nuevos)} usuarios nuevos, 0 actualizados y 1 fila con error.`),
    ).toBeVisible();
  },
);

Entonces(
  'El cliente queda con su póliza, su enlace de activación y su admin invitado',
  { tags: '@CP-EMI-22' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const e = await bd().empresa.findUniqueOrThrow({
      where: { ruc: s.cliente.ruc },
      include: { polizas: true, enlace_activacion: true },
    });
    expect(e.aseguradora_id).toBe(s.aseguradora);
    expect(e.polizas.map((p) => p.numero)).toEqual([s.cliente.poliza]);
    expect(e.enlace_activacion?.activo).toBe(true);
    const admin = await bd().usuario.findFirstOrThrow({
      where: { empresa_id: e.id, email: s.cliente.correoAdmin },
      include: { roles: { include: { rol: true } } },
    });
    expect(admin.estado).toBe('invitado');
    expect(admin.roles.map((r) => r.rol.clave)).toEqual(['admin_empresa']);
  },
);

Entonces(
  'El usuario sin correo queda pre_matriculado y el que tiene correo queda invitado',
  { tags: '@CP-EMI-22' },
  async ({ mundo }) => {
    const { cliente, usuarios } = estado(mundo);
    const filas = await bd().usuario.findMany({
      where: { empresa: { ruc: cliente.ruc }, email: { not: cliente.correoAdmin } },
    });
    const sinCorreo = await bd().usuario.findFirstOrThrow({
      where: { empresa: { ruc: cliente.ruc }, nro_documento: usuarios[0]?.[1] },
    });
    expect(sinCorreo).toMatchObject({ estado: 'pre_matriculado', email: null });
    expect(filas.map((f) => [f.nro_documento, f.estado])).toEqual([[usuarios[1]?.[1], 'invitado']]);
  },
);

Entonces(
  'El Excel de errores trae solo la fila del DNI mal escrito',
  { tags: '@CP-EMI-22' },
  async ({ page }) => {
    const bajada = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Descargar Excel de errores' }).click();
    const libro = libroNuevo();
    await libro.xlsx.readFile(await (await bajada).path());
    const hoja = libro.getWorksheet('Usuarios');
    expect(hoja?.getCell('B2').text).toBe('4539');
    expect(hoja?.getCell('B3').text).toBe('');
  },
);

// ── CP-EMI-24 ────────────────────────────────────────────────────────────────

Dado(
  'dos aseguradoras y un cliente de la primera cargado por Excel',
  { tags: '@CP-EMI-24' },
  async ({ mundo }) => {
    const s = await preparar(mundo);
    const r = await subirPlanilla(await tokenAseguradora(s.lucia), s.archivo, randomUUID());
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(202);
    s.carga = String(r.cuerpo.id);
    // La segunda aseguradora: su admin es quien actúa en los pasos.
    s.lucia = (await aseguradoraSinEmifast()).lucia;
  },
);

Cuando(
  'El admin de empresa, el supervisor y el trabajador intentan revisar un archivo',
  { tags: '@CP-EMI-24' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const { empresa, sedes, maria } = await crearAndina();
    const cuenta = (clave: string, nombres: string) =>
      crearUsuario(empresa, {
        nombres,
        paterno: 'Ramos',
        sede: sedes.lima,
        email: correoUnico(clave),
        verificado: true,
        clave: CLAVE_E2E,
        roles: [{ clave, sede: clave === 'supervisor' ? sedes.lima : undefined }],
      });
    const usuarios = [
      maria,
      await cuenta('supervisor', 'Carlos'),
      await cuenta('trabajador', 'Julio'),
    ];
    for (const id of usuarios) {
      const r = await subirPlanilla(await tokenDe(id), s.archivo);
      s.respuestas.push({ estado: r.estado, codigo: codigoDe(r.cuerpo) });
    }
  },
);

Cuando(
  'El admin de la segunda aseguradora revisa el archivo del cliente de la primera y pide el resultado de su carga',
  { tags: '@CP-EMI-24' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const token = await tokenAseguradora(s.lucia);
    const revision = await subirPlanilla(token, s.archivo);
    const carga = await api('GET', `/aseguradora/planilla-excel/${String(s.carga)}`, { token });
    s.respuestas.push({ estado: revision.estado }, { estado: carga.estado });
  },
);

Entonces('Los tres reciben 403 SIN_PERMISO', { tags: '@CP-EMI-24' }, ({ mundo }) => {
  expect(estado(mundo).respuestas.slice(0, 3)).toEqual(
    Array.from({ length: 3 }, () => ({ estado: 403, codigo: 'SIN_PERMISO' })),
  );
});

Entonces(
  'El admin de la segunda aseguradora recibe {int} al revisar y {int} al pedir el resultado',
  { tags: '@CP-EMI-24' },
  ({ mundo }, revisar: number, resultado: number) => {
    expect(estado(mundo).respuestas.slice(3)).toEqual([{ estado: revisar }, { estado: resultado }]);
  },
);

// ── CP-EMI-25 ────────────────────────────────────────────────────────────────

Dado(
  'la plantilla y el ejemplo descargados de «Cargar por Excel»',
  { tags: '@CP-EMI-25' },
  async ({ mundo, page }) => {
    const s = await preparar(mundo);
    await abrirCargaExcel(page, s.lucia);
    for (const [nombre, archivo] of [
      ['Descargar plantilla', PLANTILLA],
      ['Descargar ejemplo lleno', EJEMPLO],
    ] as const) {
      const bajada = page.waitForEvent('download');
      await page.getByRole('link', { name: nombre }).click();
      const descargado = await readFile(await (await bajada).path());
      expect(descargado.equals(await readFile(archivo)), nombre).toBe(true);
    }
  },
);

Cuando(
  'El admin de aseguradora revisa la plantilla vacía',
  { tags: '@CP-EMI-25' },
  async ({ page }) => {
    await revisarEnPantalla(page, PLANTILLA);
    await expect(
      page.getByText('La plantilla está vacía. Completa las hojas Cliente y Usuarios.'),
    ).toBeVisible();
  },
);

Cuando('Revisa un Excel que no es la plantilla', { tags: '@CP-EMI-25' }, async ({ page }) => {
  const libro = libroNuevo();
  libro.addWorksheet('Hoja1').addRow(['Nombres', 'DNI']);
  await revisarEnPantalla(page, comoArchivo(Buffer.from(await libro.xlsx.writeBuffer())));
});

Cuando('Revisa el ejemplo lleno', { tags: '@CP-EMI-25' }, async ({ page }) => {
  await expect(
    page.getByText(
      'El archivo no usa la plantilla de cliente y usuarios. Descárgala y vuelve a intentarlo.',
    ),
  ).toBeVisible();
  await revisarEnPantalla(page, EJEMPLO);
});

Entonces(
  'La plantilla vacía y el otro Excel responden un mensaje claro',
  { tags: '@CP-EMI-25' },
  async ({ page }) => {
    // Los dos mensajes se comprobaron al aparecer; con el ejemplo ya no queda ninguno.
    await expect(page.getByText('Este archivo no se puede cargar')).toBeVisible();
    await expect(page.getByText('La plantilla está vacía.')).toHaveCount(0);
  },
);

Entonces(
  'El ejemplo se revisa sin errores, con {int} usuarios, y no se puede confirmar',
  { tags: '@CP-EMI-25' },
  async ({ page }, total: number) => {
    await expect(page.locator('dl', { hasText: 'Con error' })).toHaveText(
      `En el archivo${String(total)}Nuevos${String(total)}Se actualizan0Con error0`,
    );
    await expect(page.getByRole('button', { name: 'Confirmar y cargar' })).toBeDisabled();
  },
);

Entonces('No se guarda ningún cliente', { tags: '@CP-EMI-25' }, async ({ mundo }) => {
  const { aseguradora } = estado(mundo);
  // Solo la empresa con la que nació la aseguradora de la prueba.
  expect(await bd().empresa.count({ where: { aseguradora_id: aseguradora } })).toBe(1);
  expect(await bd().integracion.count({ where: { aseguradora_id: aseguradora } })).toBe(0);
});
