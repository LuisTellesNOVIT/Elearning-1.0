/**
 * Datos de los casos del Tablero (HU-A01, #71): trabajadores, cursos obligatorios, matrículas y
 * certificados creados como dueño de las tablas (sin RLS), igual que la semilla. Cada escenario usa
 * su propia Empresa Andina (`crearAndina`), así corren en paralelo. HU-A10 (#74) los reutiliza para
 * el reporte de avance.
 */
import { createHash, randomInt } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { bd, crearUsuario } from './datos.js';
import { codigoUnico, crearCategoria, type EstadoMatricula } from './datos-cursos.js';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DIA_MS = 86_400_000;

/** Hoy en Lima, a la medianoche UTC (como las columnas DATE). */
export function hoyLima(): Date {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return new Date(`${partes}T00:00:00Z`);
}

export const enDias = (n: number): Date => new Date(hoyLima().getTime() + n * DIA_MS);

export async function crearSede(empresa: string, nombre: string): Promise<string> {
  return (await bd().sede.create({ data: { empresa_id: empresa, nombre } })).id;
}

/** Trabajador sin cuenta de ingreso, con su sede. */
export async function crearTrabajador(
  empresa: string,
  sede: string | null,
  nombres: string,
  estado: 'activo' | 'inactivo' = 'activo',
): Promise<string> {
  const id = await crearUsuario(empresa, { nombres, paterno: 'Quispe', sede });
  if (estado === 'inactivo') {
    await bd().usuario.update({ where: { id }, data: { estado: 'inactivo' } });
  }
  return id;
}

export interface CursoReporte {
  id: string;
  codigo: string;
  titulo: string;
}

/** Curso del catálogo de la empresa, publicado, sin lecciones. */
export async function crearCursoReporte(
  empresa: string,
  titulo: string,
  d: { obligatorio?: boolean; alto_riesgo?: boolean } = {},
): Promise<CursoReporte> {
  const categoria = await crearCategoria('Reportes');
  const codigo = codigoUnico();
  const unico = `${titulo} ${categoria.nombre.slice(-6)}`;
  const curso = await bd().curso.create({
    data: {
      empresa_id: empresa,
      categoria_id: categoria.id,
      codigo,
      titulo: unico,
      descripcion: `Curso de prueba: ${titulo}.`,
      portada_url: '/muestra/cursos/sst.jpg',
      duracion_min: 60,
      nivel: 'basico',
      obligatorio: d.obligatorio ?? true,
      alto_riesgo: d.alto_riesgo ?? false,
      estado: 'publicado',
      publicado_en: new Date(),
    },
  });
  return { id: curso.id, codigo, titulo: unico };
}

export async function matricular(d: {
  empresa: string;
  usuario: string;
  curso: string;
  estado: EstadoMatricula;
  origen?: 'admin' | 'autoinscripcion' | 'recertificacion';
  fecha_limite?: Date | null;
}): Promise<string> {
  return (
    await bd().matricula.create({
      data: {
        empresa_id: d.empresa,
        usuario_id: d.usuario,
        curso_id: d.curso,
        origen: d.origen ?? 'admin',
        estado: d.estado,
        avance_pct: d.estado === 'aprobado' || d.estado === 'vencido' ? 100 : 0,
        nota_minima: 14,
        version_curso: 1,
        fecha_limite: d.fecha_limite ?? null,
      },
    })
  ).id;
}

export type EstadoCertificado = 'vigente' | 'por_vencer' | 'vencido' | 'revocado';

/** Certificado de la matrícula (RN-CER-03: código FS-<CURSO>-<AÑO>-<8>). */
export async function certificar(
  matricula: string,
  estado: EstadoCertificado,
  emitido: Date = new Date(hoyLima().getTime() - 340 * DIA_MS),
): Promise<string> {
  const m = await bd().matricula.findUniqueOrThrow({
    where: { id: matricula },
    include: { curso: { select: { codigo: true } } },
  });
  const sufijo = Array.from({ length: 8 }, () => CROCKFORD[randomInt(0, 32)]).join('');
  const codigo = `FS-${m.curso.codigo}-${emitido.getUTCFullYear()}-${sufijo}`;
  return (
    await bd().certificado.create({
      data: {
        empresa_id: m.empresa_id,
        matricula_id: m.id,
        usuario_id: m.usuario_id,
        curso_id: m.curso_id,
        codigo,
        nota: 16,
        emitido_en: emitido,
        vence_en: new Date(emitido.getTime() + 365 * DIA_MS),
        estado,
        pdf_key: `certificados/e2e/${codigo}.pdf`,
        hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
      },
    })
  ).id;
}

/** Matrícula aprobada (o vencida) con su certificado en ese estado. */
export async function conCertificado(
  empresa: string,
  usuario: string,
  curso: string,
  estado: Exclude<EstadoCertificado, 'revocado'>,
): Promise<string> {
  const m = await matricular({
    empresa,
    usuario,
    curso,
    estado: estado === 'vencido' ? 'vencido' : 'aprobado',
  });
  await certificar(m, estado);
  return m;
}

// ── Pantalla del Tablero ─────────────────────────────────────────────────────

/** Abre (o recarga) el Tablero y espera los indicadores. */
export async function abrirTablero(page: Page): Promise<void> {
  await page.goto('/admin/tablero');
  await expect(page.getByRole('heading', { name: 'Tablero de control', level: 1 })).toBeVisible();
  await expect(indicador(page, 'Cumplimiento general')).toBeVisible();
}

/** Tarjeta de un indicador («Cumplimiento general», «Trabajadores al día»…). */
export const indicador = (page: Page, titulo: string): Locator =>
  page.getByRole('listitem').filter({ has: page.getByText(titulo, { exact: true }) });

/** Valor grande de un indicador, p. ej. «70 %» o «2». */
export async function valorIndicador(page: Page, titulo: string): Promise<string> {
  return (await indicador(page, titulo).locator('span').nth(1).innerText()).trim();
}

/** Panel del tablero por su título («Avance por sede», «Cursos críticos»). */
export const panel = (page: Page, titulo: string): Locator =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: titulo, level: 2 }) });

/** Barras de un panel en orden: nombre accesible y porcentaje. */
export async function barras(
  page: Page,
  titulo: string,
): Promise<{ nombre: string; porcentaje: number }[]> {
  const lista = panel(page, titulo).getByRole('progressbar');
  const filas: { nombre: string; porcentaje: number }[] = [];
  for (const barra of await lista.all()) {
    filas.push({
      nombre: ((await barra.getAttribute('aria-label')) ?? '').replace(/^Cumplimiento de /, ''),
      porcentaje: Number(await barra.getAttribute('aria-valuenow')),
    });
  }
  return filas;
}

// ── Pantallas del reporte de avance (HU-A10, #74) ───────────────────────────

/** Abre (o recarga) Reportes y espera los indicadores del reporte de avance. */
export async function abrirReportes(page: Page): Promise<void> {
  await page.goto('/admin/reportes');
  await expect(
    page.getByRole('heading', { name: 'Tableros y reportes de avance', level: 2 }),
  ).toBeVisible();
  await expect(indicador(page, 'Cumplimiento general')).toBeVisible({ timeout: 20_000 });
}

/** Abre la vista imprimible del reporte de avance (P-101, #199) y espera el documento. */
export async function abrirImprimible(page: Page): Promise<void> {
  await page.goto('/admin/reportes/avance/imprimir');
  await expect(page.getByRole('heading', { name: '1. Indicadores clave (KPIs)' })).toBeVisible({
    timeout: 20_000,
  });
}
