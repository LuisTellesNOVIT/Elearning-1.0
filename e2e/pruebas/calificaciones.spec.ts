import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';

// HU-A06 · Calificaciones (#72), en escritorio y en 360 px, sin desborde horizontal y con contraste
// AA. También la parte «Requieren acción» de CP-CER-02 (el escenario entero espera al job de
// vencimiento de HU-T08), CP-CAL-08 en pantalla y CP-CAL-09 con datos propios (su escenario del
// .feature usa la semilla y queda pendiente: ver casos/activos.ts).
test.describe('Calificaciones (HU-A06 #72)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  const DIA = 24 * 3_600_000;
  const dia = (n: number) => {
    const hoy = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
    return new Date(new Date(`${hoy}T00:00:00Z`).getTime() + n * DIA);
  };

  async function certificado(d: {
    empresa: string;
    usuario: string;
    curso: { id: string; codigo: string };
    matricula: string;
    nota: number;
    vence: number;
    estado: 'vigente' | 'por_vencer' | 'vencido';
  }): Promise<void> {
    const codigo = `FS-${d.curso.codigo.slice(0, 6)}-2026-${randomUUID().slice(0, 8).toUpperCase()}`;
    await bd().certificado.create({
      data: {
        empresa_id: d.empresa,
        matricula_id: d.matricula,
        usuario_id: d.usuario,
        curso_id: d.curso.id,
        codigo,
        nota: d.nota,
        emitido_en: dia(d.vence - 365),
        vence_en: dia(d.vence),
        estado: d.estado,
        pdf_key: `certificados/e2e/${codigo}.pdf`,
        hash_verificacion: 'a'.repeat(64),
      },
    });
  }

  /** Empresa con Elena (vencido, Callao), David (por vencer con recertificación al 40 %, Lima) y una supervisora de Lima. */
  async function escenario() {
    const andina = await crearAndina();
    const callao = (
      await bd().sede.create({ data: { empresa_id: andina.empresa, nombre: 'Almacén Callao' } })
    ).id;
    const categoria = await crearCategoria(`Calificaciones ${randomUUID().slice(0, 6)}`);
    const altura = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: andina.empresa,
      obligatorio: true,
      lecciones: 1,
    });
    const rcp = await crearCurso({
      titulo: 'Primeros auxilios y RCP',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 1,
    });
    const trabajador = (nombres: string, paterno: string, sede: string) =>
      crearUsuario(andina.empresa, {
        nombres,
        paterno,
        sede,
        email: correoUnico(nombres.toLowerCase()),
        verificado: true,
        clave: CLAVE_E2E,
      });

    // CP-CER-02 («Requieren acción»): certificado vencido ayer, en Callao.
    const elena = await trabajador('Elena', 'Ramos', callao);
    const mElena = await crearMatricula({
      empresa: andina.empresa,
      usuario: elena,
      curso: altura.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 16,
    });
    await certificado({
      empresa: andina.empresa,
      usuario: elena,
      curso: altura,
      matricula: mElena,
      nota: 16,
      vence: -1,
      estado: 'vencido',
    });
    // CP-CAL-09 (propuesto): por vencer, con la recertificación en curso al 40 %, en Lima.
    const david = await trabajador('David', 'Pari', andina.sedes.lima);
    const mDavid = await crearMatricula({
      empresa: andina.empresa,
      usuario: david,
      curso: rcp.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 15,
    });
    await bd().matricula.update({
      where: { id: mDavid },
      data: { creado_en: dia(-360), intentos_usados: 1 },
    });
    await certificado({
      empresa: andina.empresa,
      usuario: david,
      curso: rcp,
      matricula: mDavid,
      nota: 15,
      vence: 10,
      estado: 'por_vencer',
    });
    const recert = await bd().matricula.create({
      data: {
        empresa_id: andina.empresa,
        usuario_id: david,
        curso_id: rcp.id,
        origen: 'recertificacion',
        estado: 'en_curso',
        avance_pct: 40,
        nota_minima: 14,
        version_curso: 1,
      },
    });
    expect(recert.id).toBeTruthy();
    const supervisora = await crearUsuario(andina.empresa, {
      nombres: 'Carla',
      paterno: 'Núñez',
      sede: andina.sedes.lima,
      email: correoUnico('carla.nunez'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: andina.sedes.lima }],
    });

    return { andina, supervisora, david };
  }

  const sinDesborde = (page: Page) =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );

  test('dashboard y «Requieren acción» (parte de CP-CER-02)', async ({ page }) => {
    const { andina } = await escenario();
    // La admin de empresa.
    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto('/admin/calificaciones');
    await expect(page.getByRole('heading', { name: 'Calificaciones', level: 1 })).toBeVisible();
    await expect(
      page.getByText(/^Notas de todos tus trabajadores en todos los cursos/),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Distribución de notas' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText('2 trabajadores · primero los que requieren acción')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    // RN-CER-07: «Requieren acción» junta vencidos, por vencer y desaprobados.
    const requieren = page.getByRole('button', { name: 'Requieren acción · 2' });
    await requieren.click();
    await expect(requieren).toHaveAttribute('aria-pressed', 'true');
    // WCAG 1.4.3: el chip elegido conserva 4.5:1.
    await expect.poll(() => contrasteMinimo(requieren)).toBeGreaterThanOrEqual(4.5);
    await page.getByRole('button', { name: 'Vencido · 1' }).click();
    const filas = page
      .getByRole('list', { name: 'Trabajadores' })
      .getByRole('button', { expanded: false });
    await expect(filas).toHaveCount(1);
    await expect(filas.first()).toContainText('Elena Ramos');
    await expect(filas.first()).toContainText('Vencido');
    await filas.first().click();
    await expect(page.getByRole('row').filter({ hasText: 'Trabajos en altura' })).toContainText(
      'FS-',
    );
    expect(await sinDesborde(page)).toBe(true);
  });

  test(
    'CP-CAL-09: una fila por trabajador y curso con recertificación',
    { tag: '@CP-CAL-09' },
    async ({ page }) => {
      const { andina } = await escenario();
      await iniciarSesionEnNavegador(page, andina.maria);
      await page.goto('/admin/calificaciones');
      await expect(page.getByRole('heading', { name: 'Distribución de notas' })).toBeVisible({
        timeout: 20_000,
      });
      // CP-CAL-09: una sola fila con la recertificación en curso.
      await page.getByRole('button', { name: 'Detalle' }).click();
      const filaDavid = page.getByRole('row').filter({ hasText: 'David Pari' });
      await expect(filaDavid).toHaveCount(1);
      await expect(filaDavid).toContainText('Por vencer');
      await expect(filaDavid).toContainText('Recertificación: En curso · 40%');
      await expect(filaDavid.locator('td[data-etiqueta="Nota"]')).toHaveText('15.0');
      expect(await sinDesborde(page)).toBe(true);
      await expect(
        page.getByRole('button', { name: /^⬇ Exportar Excel · todas las calificaciones \(2\)$/ }),
      ).toBeVisible();
    },
  );

  test('CP-CAL-08: calificaciones según el alcance', { tag: '@CP-CAL-08' }, async ({ page }) => {
    const { supervisora, david } = await escenario();
    // CP-CAL-08: la supervisora ve solo su sede y no exporta.
    await page.context().clearCookies();
    await iniciarSesionEnNavegador(page, supervisora);
    await page.goto('/admin/calificaciones');
    await expect(page.getByText('1 trabajador · primero los que requieren acción')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByRole('list', { name: 'Trabajadores' }).getByRole('button', { expanded: false }),
    ).toContainText(['David Pari']);
    await expect(page.getByText('Elena Ramos')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Exportar/ })).toHaveCount(0);

    // Un trabajador no entra: vuelve a su portal.
    await page.context().clearCookies();
    await iniciarSesionEnNavegador(page, david);
    await page.goto('/admin/calificaciones');
    await expect(page).not.toHaveURL(/\/admin\/calificaciones/);
  });
});
