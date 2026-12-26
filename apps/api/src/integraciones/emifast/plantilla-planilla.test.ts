import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { rucValido } from '@novit/reglas';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { validarAdminInicial, validarCuerpoEmpresa } from './empresas-emifast.service.js';
import {
  CAMPOS_CLIENTE,
  COLUMNAS_USUARIOS,
  cuerpoEmpresaDe,
  fechaDePlanilla,
  filasDePlanilla,
  generarEjemploPlanilla,
  generarPlanilla,
  generarPlantillaPlanilla,
  HOJAS_PLANILLA,
  leerPlanilla,
  MAXIMO_USUARIOS,
  MENSAJES_PLANILLA,
  RUC_EJEMPLO,
} from './plantilla-planilla.js';

// T-167 (#614) · RN-INT-21: la plantilla «cliente y usuarios», su ejemplo y su lectura.

const publicado = (nombre: string) =>
  readFile(fileURLToPath(new URL(`../../../../web/public/plantillas/${nombre}`, import.meta.url)));
const libroDe = async (contenido: Uint8Array) => {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(new Uint8Array(contenido).buffer);
  return libro;
};
const persona = (n: number, extra = {}) => ({
  tipo_documento: 'DNI',
  nro_documento: String(n).padStart(8, '0'),
  nombres: 'Rosa',
  apellido_paterno: 'Prueba',
  ...extra,
});
const leida = async (usuarios: object[], datosCliente = {}) => {
  const r = await leerPlanilla(await generarPlanilla({ datosCliente, usuarios }));
  if (!r.ok) throw new Error(r.mensaje);
  return r.planilla;
};

describe('RN-INT-21 · plantilla de cliente y usuarios (T-167 #614)', () => {
  it('RN-INT-21 la plantilla publicada está vacía, con sus hojas, obligatorios y listas, y responde un mensaje claro', async () => {
    const archivo = await publicado('plantilla-cliente-y-usuarios.xlsx');
    const libro = await libroDe(archivo);
    expect(libro.worksheets.map((h) => h.name)).toEqual(Object.values(HOJAS_PLANILLA));
    const cliente = libro.getWorksheet(HOJAS_PLANILLA.empresa);
    const usuarios = libro.getWorksheet(HOJAS_PLANILLA.usuarios);
    expect(CAMPOS_CLIENTE.map((_, i) => cliente?.getCell(i + 2, 1).text)).toEqual(
      CAMPOS_CLIENTE.map((c) => `${c.etiqueta}${c.obligatorio ? ' *' : ''}`),
    );
    expect(COLUMNAS_USUARIOS.map((_, i) => usuarios?.getCell(1, i + 1).text)).toEqual(
      COLUMNAS_USUARIOS.map((c) => `${c.titulo}${c.obligatorio ? ' *' : ''}`),
    );
    // RUC, póliza y documento como texto: no pierden los ceros a la izquierda.
    expect(cliente?.getCell('B2').numFmt).toBe('@');
    expect(cliente?.getCell('B5').numFmt).toBe('@');
    expect(usuarios?.getColumn(2).numFmt).toBe('@');
    // Listas desplegables de los valores cerrados.
    expect(cliente?.getCell('B4').dataValidation.formulae).toEqual([
      '"Minería,Construcción,Industria,Servicios,Otro"',
    ]);
    expect(usuarios?.getCell('A2').dataValidation.formulae).toEqual(['"DNI,CE,Pasaporte"']);
    expect(usuarios?.getCell('J5001').dataValidation.formulae).toEqual([
      '"Operativo,Supervisión,Jefatura,Gerencia"',
    ]);
    expect(await leerPlanilla(archivo)).toEqual({ ok: false, mensaje: MENSAJES_PLANILLA.vacia });
  });

  it('RN-INT-21 el ejemplo publicado pasa la revisión sin errores ni avisos y usa datos ficticios', async () => {
    const r = await leerPlanilla(await publicado('ejemplo-cliente-y-usuarios.xlsx'));
    if (!r.ok) throw new Error(r.mensaje);
    const { ruc, cuerpo } = cuerpoEmpresaDe(r.planilla.datosCliente);
    expect(ruc).toBe(RUC_EJEMPLO);
    expect(rucValido(ruc)).toBe(true);
    expect(validarCuerpoEmpresa(cuerpo)).toMatchObject({
      rubro: 'construccion',
      sedes: ['Planta Lima', 'Obra Callao'],
    });
    expect(validarAdminInicial(cuerpo.admin).ok).toBe(true);
    const f = filasDePlanilla(r.planilla.usuarios);
    expect(f.rechazadas).toEqual([]);
    expect(f.avisos).toEqual([]);
    expect(f.validas).toHaveLength(5);
    expect(f.validas.map((v) => v.tipo_documento)).toEqual([
      'dni',
      'dni',
      'ce',
      'dni',
      'pasaporte',
    ]);
    // Solo DNI y nombres; con correo; con sede y puesto.
    expect(f.validas[0]?.cuerpo).toEqual({
      tipo_documento: 'dni',
      nro_documento: '00000011',
      nombres: 'Rosa',
      apellido_paterno: 'Prueba',
    });
    for (const u of [
      ...r.planilla.usuarios.map((x) => x.correo),
      r.planilla.datosCliente.admin_correo,
    ]) {
      if (u !== '') expect(u).toMatch(/@example\.com$/);
    }
  });

  it('RN-INT-21 los archivos publicados son los que genera el código', async () => {
    const celdas = async (contenido: Uint8Array) =>
      (await libroDe(contenido)).worksheets.map((h) => [h.name, h.getSheetValues()]);
    expect(await celdas(await publicado('plantilla-cliente-y-usuarios.xlsx'))).toEqual(
      await celdas(await generarPlantillaPlanilla()),
    );
    expect(await celdas(await publicado('ejemplo-cliente-y-usuarios.xlsx'))).toEqual(
      await celdas(await generarEjemploPlanilla()),
    );
  });

  it('RN-INT-21 rechaza otra plantilla, un archivo que no es Excel, sin usuarios o con más de 5,000', async () => {
    const no = { ok: false, mensaje: MENSAJES_PLANILLA.noEsPlantilla };
    expect(await leerPlanilla(await publicado('plantilla-usuarios.xlsx'))).toEqual(no);
    expect(await leerPlanilla(Buffer.from('no es un xlsx'))).toEqual(no);
    expect(
      await leerPlanilla(
        await generarPlanilla({ datosCliente: { ruc: RUC_EJEMPLO }, usuarios: [] }),
      ),
    ).toEqual({ ok: false, mensaje: MENSAJES_PLANILLA.sinUsuarios });
    const muchos = Array.from({ length: MAXIMO_USUARIOS + 1 }, (_, i) => persona(i + 1));
    expect(
      await leerPlanilla(await generarPlanilla({ datosCliente: {}, usuarios: muchos })),
    ).toEqual({ ok: false, mensaje: MENSAJES_PLANILLA.demasiados });
    expect((await leida(muchos.slice(0, MAXIMO_USUARIOS))).usuarios).toHaveLength(MAXIMO_USUARIOS);
  });

  it('RN-INT-15 · RN-INT-21 las filas con error dicen qué corregir y no detienen a las demás', async () => {
    const p = await leida([
      persona(11),
      persona(12, { tipo_documento: 'RUC' }),
      persona(13, { nro_documento: '123' }),
      persona(14, { apellido_paterno: '' }),
      persona(15, { nivel: 'Jefe' }),
      persona(16, { fecha_alta: '31/02/2027' }),
      persona(11),
      persona(17, { correo: 'sin-arroba', celular: '123' }),
      persona(18, { nivel: 'Supervisión', fecha_alta: '5/1/2027' }),
    ]);
    const f = filasDePlanilla(p.usuarios);
    expect(f.rechazadas.map((r) => [r.fila, r.mensaje])).toEqual([
      [3, MENSAJES_PLANILLA.tipo],
      [4, 'El DNI debe tener 8 dígitos.'],
      [5, 'Falta el apellido paterno.'],
      [6, MENSAJES_PLANILLA.nivel],
      [7, MENSAJES_PLANILLA.fecha],
      [8, MENSAJES_PLANILLA.repetido],
    ]);
    expect(f.avisos.map((a) => a.fila)).toEqual([9]);
    expect(f.validas.map((v) => v.fila)).toEqual([2, 9, 10]);
    expect(f.validas[2]?.cuerpo).toMatchObject({ nivel: 'supervision', fecha_alta: '2027-01-05' });
  });

  it('RN-INT-21 el documento guardado como número y las fechas de Excel se leen como en la plantilla de usuarios', async () => {
    const libro = await libroDe(
      await generarPlanilla({ datosCliente: {}, usuarios: [persona(1)] }),
    );
    const hoja = libro.getWorksheet(HOJAS_PLANILLA.usuarios);
    if (hoja === undefined) throw new Error('Falta la hoja.');
    hoja.getCell('B2').value = 45392423;
    hoja.getCell('K2').value = new Date('2027-01-15T00:00:00Z');
    hoja.addRow(['DNI', '00000002', 'Luz', 'Prueba']);
    hoja.getCell('K3').value = new Date('2027-02-01T00:00:00Z');
    hoja.getCell('K3').numFmt = 'dd/mm/yyyy';
    // Excel perdió el cero a la izquierda: la fila queda con error, no se adivina.
    hoja.addRow(['DNI', 1234567, 'Ana', 'Prueba']);
    const r = await leerPlanilla(Buffer.from(await libro.xlsx.writeBuffer()));
    if (!r.ok) throw new Error(r.mensaje);
    const f = filasDePlanilla(r.planilla.usuarios);
    expect(f.validas[0]?.cuerpo).toMatchObject({
      nro_documento: '45392423',
      fecha_alta: '2027-01-15',
    });
    expect(f.validas[1]?.cuerpo).toMatchObject({ fecha_alta: '2027-02-01' });
    expect(f.rechazadas).toEqual([
      { fila: 4, nro_documento: '1234567', mensaje: 'El DNI debe tener 8 dígitos.' },
    ]);
  });

  it('RN-INT-21 un valor que empieza con «=» queda como texto en el Excel de errores, nunca como fórmula', async () => {
    const malicioso = '=HYPERLINK("http://malo.example.com","clic")';
    const libro = await libroDe(
      await generarPlanilla({
        datosCliente: { razon_social: malicioso },
        usuarios: [persona(1, { nombres: malicioso })],
        errores: [{ fila: 7, motivo: malicioso }],
      }),
    );
    for (const hoja of libro.worksheets) {
      hoja.eachRow((fila) => {
        fila.eachCell((celda) => {
          expect(celda.type).not.toBe(ExcelJS.ValueType.Formula);
        });
      });
    }
    const usuarios = libro.getWorksheet(HOJAS_PLANILLA.usuarios);
    expect(usuarios?.getCell('C2').value).toBe(malicioso);
    expect([usuarios?.getCell('L1').value, usuarios?.getCell('M1').value]).toEqual([
      'Fila',
      'Motivo',
    ]);
  });

  it('RN-INT-21 acepta día/mes/año y rechaza fechas que no existen', () => {
    expect(fechaDePlanilla('15/01/2027')).toBe('2027-01-15');
    expect(fechaDePlanilla('5-1-2027')).toBe('2027-01-05');
    expect(fechaDePlanilla('2027-01-15')).toBe('2027-01-15');
    for (const t of ['01/15/2027', '31/02/2027', '15/01/27', 'enero', '']) {
      expect(fechaDePlanilla(t), t).toBeNull();
    }
  });
});
