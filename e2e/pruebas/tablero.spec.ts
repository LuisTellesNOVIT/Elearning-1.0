import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { api, crearEmpresa, iniciarSesionEnNavegador, tokenDe } from '../casos/datos-acceso.js';
import {
  abrirTablero,
  barras,
  conCertificado,
  crearCursoReporte,
  crearSede,
  crearTrabajador,
  indicador,
  matricular,
  valorIndicador,
} from '../casos/datos-reportes.js';

// HU-A01 (#71): Tablero en escritorio y en 360 px. CP-REP-06 (aprobado en P-108 #206) está en la
// suite CP (casos/pasos/reportes.ts, T-30 #245); aquí se prueba su pantalla, con la propuesta de P-99
// (#197): el admin de aseguradora y el superadmin usan la API; la pantalla es del admin de empresa y
// del supervisor. WCAG 2.1 AA: los gráficos son barras con nombre y valor accesibles y texto visible.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const cuenta = (empresa: string, nombres: string, roles: { clave: string; sede?: string }[]) =>
  crearUsuario(empresa, {
    nombres,
    paterno: 'Prueba',
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles,
  });

interface TableroApi {
  alcance: string;
  empresa: { id: string } | null;
  cumplimiento: { asignados: number; cumplen: number; porcentaje: number | null };
  por_sede: { nombre: string; porcentaje: number | null }[];
}

test.describe('Tablero (HU-A01 #71)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-REP-06: cada rol ve el Tablero de su alcance', async ({ page }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const lima = andina.sedes.lima;
    const callao = await crearSede(empresa, 'Planta Callao');
    const sst = await crearCursoReporte(empresa, 'Seguridad y Salud en el Trabajo (SST)', {
      alto_riesgo: true,
    });
    // Planta Lima: 2 de 2. Planta Callao: 1 de 3 (uno vencido y otro sin iniciar).
    for (const nombre of ['Ana', 'Beto']) {
      await conCertificado(
        empresa,
        await crearTrabajador(empresa, lima, nombre),
        sst.id,
        'vigente',
      );
    }
    await conCertificado(
      empresa,
      await crearTrabajador(empresa, callao, 'Carla'),
      sst.id,
      'por_vencer',
    );
    await conCertificado(
      empresa,
      await crearTrabajador(empresa, callao, 'Dante'),
      sst.id,
      'vencido',
    );
    await matricular({
      empresa,
      usuario: await crearTrabajador(empresa, callao, 'Elsa'),
      curso: sst.id,
      estado: 'no_iniciado',
    });
    const supervisora = await cuenta(empresa, 'Rosa', [
      { clave: 'supervisor', sede: lima },
      { clave: 'trabajador' },
    ]);
    const trabajador = await cuenta(empresa, 'Norma', [{ clave: 'trabajador' }]);
    // Admin de la aseguradora de esta Andina (cuenta sin empresa, decisión #58).
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: empresa } });
    const adminAseguradora = await cuenta(empresa, 'Valeria', [{ clave: 'admin_aseguradora' }]);
    await bd().usuario.update({
      where: { id: adminAseguradora },
      data: { empresa_id: null, sede_id: null, aseguradora_id },
    });

    // La admin: toda su empresa (3 de 5 = 60 %) y sus 2 sedes, de mayor a menor.
    await iniciarSesionEnNavegador(page, andina.maria);
    await abrirTablero(page);
    expect(await valorIndicador(page, 'Cumplimiento general')).toBe('60 %');
    await expect(indicador(page, 'Cumplimiento general')).toContainText(
      '3 de 5 cursos obligatorios al día',
    );
    expect(await valorIndicador(page, 'Trabajadores al día')).toBe('4');
    await expect(indicador(page, 'Trabajadores al día')).toContainText(
      'de 5 con cursos obligatorios',
    );
    expect(await valorIndicador(page, 'Cursos vencidos')).toBe('1');
    expect(await valorIndicador(page, 'Por vencer')).toBe('1');
    expect(await barras(page, 'Avance por sede')).toEqual([
      { nombre: 'Planta Lima', porcentaje: 100 },
      { nombre: 'Planta Callao', porcentaje: 33 },
    ]);
    expect(await barras(page, 'Cursos críticos')).toEqual([{ nombre: sst.titulo, porcentaje: 60 }]);
    await expect(page.getByText('Alto riesgo', { exact: true })).toBeVisible();
    // Sin el botón «⬇ PDF» (lo agrega HU-A10) ni lo que DF §5.1 no pide (supuesto 2 de P-108).
    await expect(page.getByRole('button', { name: /PDF/ })).toHaveCount(0);
    await expect(page.getByText(/Horas de capacitación|Alertas proactivas/)).toHaveCount(0);
    // WCAG 1.4.3 en el indicador destacado y 360 px sin desborde horizontal.
    expect(await contrasteMinimo(indicador(page, 'Cumplimiento general'))).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(await sinDesborde(page)).toBe(true);
    // Las fórmulas, como texto (alternativa de los gráficos).
    await page.getByText('¿Cómo se calculan los indicadores?').click();
    await expect(page.getByText(/cursos obligatorios con certificado vigente o por/)).toBeVisible();

    // La supervisora: solo Planta Lima.
    await page.context().clearCookies();
    await iniciarSesionEnNavegador(page, supervisora);
    await abrirTablero(page);
    expect(await valorIndicador(page, 'Cumplimiento general')).toBe('100 %');
    expect(await barras(page, 'Avance por sede')).toEqual([
      { nombre: 'Planta Lima', porcentaje: 100 },
    ]);
    expect(await sinDesborde(page)).toBe(true);

    // El trabajador: 403 SIN_PERMISO en la API y la pantalla lo lleva a su portal.
    const r = await api('GET', '/tablero', { token: await tokenDe(trabajador) });
    expect(r.estado).toBe(403);
    expect((r.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
    await page.context().clearCookies();
    await iniciarSesionEnNavegador(page, trabajador);
    await page.goto('/admin/tablero');
    await expect(page).not.toHaveURL(/\/admin\/tablero/);

    // El admin de la aseguradora (P-99, por la API): el consolidado de sus empresas; una empresa de
    // otra aseguradora responde 404 NO_ENCONTRADO.
    const token = await tokenDe(adminAseguradora);
    const consolidado = await api('GET', '/tablero', { token });
    expect(consolidado.estado).toBe(200);
    const t = consolidado.cuerpo as unknown as TableroApi;
    expect(t.alcance).toBe('aseguradora');
    expect(t.empresa).toBeNull();
    expect(t.cumplimiento).toEqual({ asignados: 5, cumplen: 3, porcentaje: 60 });
    const otra = await api(
      'GET',
      `/tablero?empresa_id=${await crearEmpresa('Minera del Sur S.A.')}`,
      {
        token,
      },
    );
    expect(otra.estado).toBe(404);
    expect((otra.cuerpo.error as { codigo: string }).codigo).toBe('NO_ENCONTRADO');
  });

  test('CP-REP-06: con la semilla, la admin de Empresa Andina ve sus 4 sedes', async ({ page }) => {
    const semilla = await bd().empresa.findUnique({ where: { ruc: '20512345671' } });
    test.skip(semilla === null, 'La base no tiene la semilla de Empresa Andina (#54).');
    const admin = await cuenta(semilla?.id ?? '', 'Lucía', [{ clave: 'admin_empresa' }]);
    const r = await api('GET', '/tablero', { token: await tokenDe(admin) });
    expect(r.estado).toBe(200);
    const t = r.cuerpo as unknown as TableroApi;
    expect(t.empresa?.id).toBe(semilla?.id);
    expect(t.por_sede.map((s) => s.nombre).sort()).toEqual(
      ['Administración', 'Planta Lima', 'Sede Arequipa', 'Unidad Minera Sur'].sort(),
    );
    expect(t.cumplimiento.asignados).toBeGreaterThan(0);

    // La pantalla muestra lo mismo que la API.
    await iniciarSesionEnNavegador(page, admin);
    await abrirTablero(page);
    expect(await valorIndicador(page, 'Cumplimiento general')).toBe(
      `${t.cumplimiento.porcentaje} %`,
    );
    expect((await barras(page, 'Avance por sede')).map((b) => b.nombre)).toEqual(
      t.por_sede.map((s) => s.nombre),
    );
    expect(await sinDesborde(page)).toBe(true);
  });
});
