import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import {
  type MensajeCorreo,
  SERVICIO_CORREO,
} from '../src/infraestructura/correo/servicio-correo.js';
import { AvisosProgramadosService } from '../src/notificaciones/avisos-programados/avisos-programados.service.js';
import type { ClaveAviso } from '../src/notificaciones/avisos-programados/lecturas.js';
import {
  Notificaciones,
  RELOJ_NOTIFICACIONES,
} from '../src/notificaciones/notificaciones.service.js';
import { TableroService } from '../src/reportes/tablero.service.js';
import type { AlcanceSolicitud } from '../src/seguridad/sesion.js';
import { crearCategoria, crearCurso, crearMatricula, cursoLoto } from './cursos-apoyo.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { candadoIntegraciones, configuracionDePrueba, directorioTemporal } from './utilidades.js';

// T-135 (#562): los 13 avisos programados (RN-NOT-12; CP-NOT-36 a CP-NOT-43) contra PostgreSQL real, con
// la API como novit_api. Cada prueba usa su propio escenario y su propia serie de corridas, en 2031:
// los datos de otros archivos no se mezclan. Toma el candado de integraciones porque provoca caídas.

/** Cola que solo entrega lo que la prueba pide. */
class ColaManual implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  private readonly procesadores = new Map<string, Procesador<unknown>>();
  private pendientes: { tema: string; carga: unknown }[] = [];

  encolar(tema: string, carga: unknown) {
    this.pendientes.push({ tema, carga: structuredClone(carga) });
    return Promise.resolve({ id: randomUUID() });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  async entregar(): Promise<void> {
    for (let t = this.pendientes.shift(); t !== undefined; t = this.pendientes.shift()) {
      await this.procesadores.get(t.tema)?.(t.carga, { id: 'manual', tema: t.tema, intento: 1 });
    }
  }
}

const lima = (texto: string): Date => new Date(`${texto.replace(' ', 'T')}:00-05:00`);
const dia = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

const DOMINGO = '2031-03-02 09:00';
const LUNES = '2031-03-03 08:00';

let app: NestExpressApplication;
let bd: PrismaClient;
let cola: ColaManual;
let correo: CorreoLocal;
let avisos: AvisosProgramadosService;
let tablero: TableroService;
let categoria: string;
let e: Escenario;
let serie: string;
let soltar: () => Promise<void> = () => Promise.resolve();
const enviados: MensajeCorreo[] = [];
const reloj = { ahora: () => new Date() };

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  bd = clienteDuenio();
  cola = new ColaManual();
  correo = new CorreoLocal(join(directorioTemporal('avisos-programados'), 'correos'));
  const enviar = correo.enviar.bind(correo);
  correo.enviar = (m) => {
    enviados.push(m);
    return enviar(m);
  };
  const modulo = await Test.createTestingModule({
    imports: [
      AppModule.registrar(
        configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS, WEB_ORIGEN: 'https://web.prueba.pe' }),
      ),
    ],
  })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(SERVICIO_CORREO)
    .useValue(correo)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue(reloj)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  await app.init();
  avisos = app.get(AvisosProgramadosService);
  tablero = app.get(TableroService);
  categoria = await crearCategoria(bd, 'Avisos');
  await borrarFallidos();
}, 180_000);

/** Envíos de prueba que cuentan para toda la plataforma: sin borrarlos, repetir el archivo los sumaría. */
const borrarFallidos = () => bd.envioMensaje.deleteMany({ where: { destino: 'nadie@prueba.pe' } });

afterAll(async () => {
  await borrarFallidos();
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(async () => {
  e = await crearEscenario(bd);
  serie = randomUUID();
  enviados.length = 0;
});

// ── Ayudas ──────────────────────────────────────────────────────────────────

/** Una corrida en el momento dado y la entrega de sus correos. */
async function correr(cuando: string) {
  const ahora = lima(cuando);
  reloj.ahora = () => ahora;
  const r = await avisos.correr(ahora, {
    aseguradoras: [e.feseguros, e.otraAseguradora],
    superadmins: [e.usuarios.superadmin],
    serie,
  });
  await cola.entregar();
  return r;
}

const curso = (titulo: string, obligatorio = true) =>
  crearCurso(bd, { categoria, titulo: `${titulo} ${e.sufijo}`, obligatorio });

const matricular = (
  usuario: string,
  cursoId: string,
  d: { estado?: Parameters<typeof crearMatricula>[1]['estado']; limite?: string; empresa?: string },
) =>
  crearMatricula(bd, {
    empresa: d.empresa ?? e.andina,
    usuario,
    curso: cursoId,
    estado: d.estado ?? 'en_curso',
    fecha_limite: d.limite ?? null,
  });

async function certificar(
  usuario: string,
  cursoId: string,
  d: {
    emitido: string;
    vence: string;
    estado?: 'vigente' | 'por_vencer' | 'vencido' | 'revocado';
    empresa?: string;
  },
): Promise<string> {
  const estado = d.estado ?? 'vigente';
  const empresa = d.empresa ?? e.andina;
  const matricula = await matricular(usuario, cursoId, {
    estado: estado === 'vencido' ? 'vencido' : 'aprobado',
    empresa,
  });
  const codigo = `FS-AV-${d.emitido.slice(0, 4)}-${Array.from({ length: 8 }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.charAt(randomInt(32))).join('')}`;
  return (
    await bd.certificado.create({
      data: {
        empresa_id: empresa,
        matricula_id: matricula,
        usuario_id: usuario,
        curso_id: cursoId,
        codigo,
        nota: 17,
        emitido_en: dia(d.emitido),
        vence_en: dia(d.vence),
        estado,
        pdf_key: `certificados/prueba-avisos/${codigo}.pdf`,
        hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
      },
    })
  ).id;
}

/** Asuntos de los correos que salieron a una persona, en orden. */
async function asuntos(usuario: string): Promise<string[]> {
  const u = await bd.usuario.findUniqueOrThrow({ where: { id: usuario }, select: { email: true } });
  return enviados.filter((m) => m.para.includes(u.email ?? '')).map((m) => m.asunto);
}

const campana = (usuario: string) =>
  bd.notificacion.findMany({
    where: { usuario_id: usuario },
    orderBy: { creado_en: 'asc' },
    select: { titulo: true, enlace: true },
  });

async function ajustar(
  clave: ClaveAviso,
  d: { empresa?: string; aseguradora?: string; activa?: boolean; config?: object },
): Promise<void> {
  const plantilla = await bd.plantillaMensaje.findUniqueOrThrow({
    where: { clave_canal: { clave, canal: 'correo' } },
    select: { id: true },
  });
  await bd.plantillaAjuste.create({
    data: {
      plantilla_id: plantilla.id,
      empresa_id: d.empresa ?? null,
      aseguradora_id: d.aseguradora ?? null,
      activa: d.activa ?? null,
      ...(d.config === undefined ? {} : { config: d.config }),
      actualizado_por: e.usuarios.superadmin,
    },
  });
}

const alcance = (d: Partial<AlcanceSolicitud>): AlcanceSolicitud => ({
  alcance: 'todo',
  usuario_id: e.usuarios.superadmin,
  empresa_id: null,
  aseguradora_id: null,
  sedes: [],
  ...d,
});

/** Rosa (Lima) atrasada en un curso y al día en otro; Elena (Callao) al día. */
async function equipoDeAndina(limite = '2031-02-20') {
  const altura = await curso('Trabajos en altura');
  const epp = await curso('Uso de EPP');
  await matricular(e.usuarios.rosaLima, altura.id, { limite });
  await certificar(e.usuarios.rosaLima, epp.id, { emitido: '2031-02-26', vence: '2032-02-26' });
  await certificar(e.usuarios.elenaCallao, epp.id, { emitido: '2030-12-01', vence: '2031-12-01' });
  return { altura, epp };
}

// ── CP-NOT-36 ───────────────────────────────────────────────────────────────

describe('CP-NOT-36 / RN-NOT-12: resumen semanal del supervisor y del admin de empresa', () => {
  it('sale el lunes a las 08:00, una vez, con las cifras del Tablero de cada uno', async () => {
    await equipoDeAndina();
    expect(await correr(DOMINGO)).toMatchObject({ turnos: 0, pedidos: 0 });
    await correr('2031-03-03 07:45');
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([]);
    await correr(LUNES);
    await correr('2031-03-03 08:15');
    await correr('2031-03-04 08:00');

    const ahora = lima(LUNES);
    const empresa = await tablero.tablero(
      alcance({ alcance: 'empresa', empresa_id: e.andina }),
      undefined,
      ahora,
    );
    const equipo = await tablero.tablero(
      alcance({ alcance: 'sede', empresa_id: e.andina, sedes: [e.sedes.lima] }),
      undefined,
      ahora,
    );
    expect(empresa.cumplimiento.porcentaje).toBe(67);
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([
      `Empresa Andina S.A.C.: ${String(empresa.cumplimiento.porcentaje)} % de cumplimiento esta semana`,
    ]);
    const [alAdmin] = enviados.filter((m) => m.asunto.startsWith('Empresa Andina'));
    expect(alAdmin?.texto).toContain(
      `${String(empresa.trabajadores.al_dia)} de ${String(empresa.trabajadores.trabajadores)} trabajadores está al día`,
    );
    // Solo Rosa aprobó en los 7 días anteriores (26/02).
    expect(alAdmin?.texto).toContain('Se aprobó 1 curso y hay 1 trabajador atrasado.');

    // El supervisor solo ve Planta Lima: Rosa, atrasada.
    expect(equipo.trabajadores).toEqual({ trabajadores: 1, al_dia: 0 });
    expect(await asuntos(e.usuarios.supervisorLima)).toEqual(['Tu equipo esta semana: 0 % al día']);
    const [alSupervisor] = enviados.filter((m) => m.asunto.startsWith('Tu equipo'));
    expect(alSupervisor?.texto).toContain('0 de 1 trabajador de tu equipo está al día.');
    expect(alSupervisor?.texto).toContain('https://web.prueba.pe/admin/tablero');
  });

  it('empresa sin trabajadores con cursos obligatorios: no sale nada', async () => {
    await correr(DOMINGO);
    await correr(LUNES);
    expect(enviados).toEqual([]);
    expect(await campana(e.usuarios.adminAndina)).toEqual([]);
  });

  it('usa el día y la hora de la empresa; en las demás sigue el lunes', async () => {
    await equipoDeAndina();
    const norma = await curso('Norma G.050');
    await certificar(e.usuarios.joseArequipa, norma.id, {
      emitido: '2030-12-01',
      vence: '2031-12-01',
      empresa: e.arequipa,
    });
    await ajustar('empresa_resumen', {
      empresa: e.andina,
      config: { tipo: 'frecuencia', frecuencia: 'semanal', dia: 3, hora: '10:30' },
    });
    await correr(DOMINGO);
    await correr(LUNES);
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([]);
    expect(await asuntos(e.usuarios.adminArequipa)).toHaveLength(1);
    await correr('2031-03-05 10:15');
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([]);
    await correr('2031-03-05 10:30');
    await correr('2031-03-06 10:30');
    expect(await asuntos(e.usuarios.adminAndina)).toHaveLength(1);
  });

  it('desactivado por la empresa: no sale el correo y queda la campana (RN-NOT-08)', async () => {
    await equipoDeAndina();
    await ajustar('empresa_resumen', { empresa: e.andina, activa: false });
    await correr(DOMINGO);
    await correr(LUNES);
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([]);
    expect(await campana(e.usuarios.adminAndina)).toEqual([
      {
        titulo: 'Empresa Andina S.A.C.: 67 % de cumplimiento esta semana',
        enlace: '/admin/tablero',
      },
    ]);
    expect(await asuntos(e.usuarios.supervisorLima)).toHaveLength(1);
  });

  it('empresa suspendida o admin inactivo: no reciben nada (RN-ORG-03)', async () => {
    await equipoDeAndina();
    await bd.usuario.update({
      where: { id: e.usuarios.adminAndina },
      data: { estado: 'inactivo' },
    });
    await correr(DOMINGO);
    await correr(LUNES);
    expect(await campana(e.usuarios.adminAndina)).toEqual([]);
    expect(await asuntos(e.usuarios.supervisorLima)).toHaveLength(1);
    await bd.empresa.update({ where: { id: e.andina }, data: { estado: 'suspendida' } });
    await correr('2031-03-10 08:00');
    expect(await asuntos(e.usuarios.supervisorLima)).toHaveLength(1);
  });
});

// ── CP-NOT-37 ───────────────────────────────────────────────────────────────

describe('CP-NOT-37 / RN-NOT-12: trabajadores atrasados, solo con casos nuevos', () => {
  it('avisa al día siguiente de la fecha límite y no lo repite cada día', async () => {
    // Martes 04/03 vence el plazo de Rosa.
    await equipoDeAndina('2031-03-04');
    await ajustar('empresa_resumen', { empresa: e.andina, activa: false });
    await ajustar('supervisor_resumen', { empresa: e.andina, activa: false });
    await correr(DOMINGO);
    await correr('2031-03-04 08:00');
    expect(await asuntos(e.usuarios.supervisorLima)).toEqual([]);
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([]);
    await correr('2031-03-05 08:00');
    await correr('2031-03-05 08:15');
    await correr('2031-03-06 08:00');
    expect(await asuntos(e.usuarios.supervisorLima)).toEqual([
      '1 trabajador de tu equipo está atrasado',
    ]);
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([
      '1 trabajador con cursos obligatorios vencidos',
    ]);
    const t = await tablero.tablero(
      alcance({ alcance: 'empresa', empresa_id: e.andina }),
      undefined,
      lima('2031-03-05 08:00'),
    );
    expect(t.trabajadores.trabajadores - t.trabajadores.al_dia).toBe(1);
  });

  it('el atraso de otra sede no llega al supervisor de Lima (RN-SEG-08)', async () => {
    const altura = await curso('Trabajos en altura');
    await matricular(e.usuarios.elenaCallao, altura.id, { limite: '2031-03-04' });
    await correr('2031-03-04 09:00');
    await correr('2031-03-05 08:00');
    expect(await asuntos(e.usuarios.adminAndina)).toHaveLength(1);
    expect(await campana(e.usuarios.supervisorLima)).toEqual([]);
    expect(await campana(e.usuarios.adminArequipa)).toEqual([]);
  });
});

// ── CP-NOT-38 ───────────────────────────────────────────────────────────────

describe('CP-NOT-38 / RN-NOT-12: certificados vencidos y del equipo por vencer', () => {
  it('al trabajador, una vez, el día que pasa a «Vencido»; nada anterior al despliegue', async () => {
    const [altura, epp, bloqueo] = [
      await curso('Trabajos en altura'),
      await curso('Uso de EPP'),
      await curso('Bloqueo y etiquetado'),
    ];
    await bd.usuario.update({
      where: { id: e.usuarios.rosaLima },
      data: { email: e.correo('rosa') },
    });
    // Venció antes de la primera corrida: no se avisa.
    await certificar(e.usuarios.rosaLima, epp.id, {
      emitido: '2030-03-01',
      vence: '2031-03-01',
      estado: 'vencido',
    });
    await correr(DOMINGO);
    const vence = await certificar(e.usuarios.rosaLima, altura.id, {
      emitido: '2030-03-04',
      vence: '2031-03-04',
      estado: 'por_vencer',
    });
    await correr('2031-03-04 08:00');
    // El job de las 00:05 del 05/03 lo pasa a «Vencido» (RN-CER-04).
    await bd.certificado.update({ where: { id: vence }, data: { estado: 'vencido' } });
    // Otro vencido el mismo día, pero ya recertificado.
    await certificar(e.usuarios.rosaLima, bloqueo.id, {
      emitido: '2030-03-04',
      vence: '2031-03-04',
      estado: 'vencido',
    });
    await certificar(e.usuarios.rosaLima, bloqueo.id, {
      emitido: '2031-03-02',
      vence: '2032-03-02',
    });
    await correr('2031-03-05 08:00');
    await correr('2031-03-06 08:00');
    expect(await asuntos(e.usuarios.rosaLima)).toEqual([
      `Tu certificado de ${altura.titulo} venció`,
    ]);
    const [m] = enviados.filter((x) => x.asunto.startsWith('Tu certificado'));
    expect(m?.texto).toContain('venció el 04/03/2031');
    expect(m?.texto).toContain(`https://web.prueba.pe/cursos/${altura.id}`);
  });

  it('al supervisor, cuando un certificado de su sede entra en el plazo', async () => {
    const altura = await curso('Trabajos en altura');
    const emitido = '2030-04-05';
    // El 05/03 le faltan 31 días; el 06/03, 30.
    const c = await certificar(e.usuarios.rosaLima, altura.id, { emitido, vence: '2031-04-05' });
    await certificar(e.usuarios.elenaCallao, altura.id, {
      emitido,
      vence: '2031-04-05',
      estado: 'por_vencer',
    });
    await correr('2031-03-04 09:00');
    await correr('2031-03-05 08:00');
    expect(await asuntos(e.usuarios.supervisorLima)).toEqual([]);
    await bd.certificado.update({ where: { id: c }, data: { estado: 'por_vencer' } });
    await correr('2031-03-06 08:00');
    await correr('2031-03-07 08:00');
    expect(await asuntos(e.usuarios.supervisorLima)).toEqual([
      '1 certificado de tu equipo vence pronto',
    ]);
    const t = await tablero.tablero(
      alcance({ alcance: 'sede', empresa_id: e.andina, sedes: [e.sedes.lima] }),
      undefined,
      lima('2031-03-06 08:00'),
    );
    expect(t.vencimientos.por_vencer).toBe(1);
  });
});

// ── CP-NOT-39 ───────────────────────────────────────────────────────────────

describe('CP-NOT-39 / RN-NOT-12: pólizas SCTR por vencer', () => {
  const poliza = async (
    empresa: string,
    hasta: string,
    d: { desde?: string; creada?: string } = {},
  ) =>
    bd.polizaSctr.create({
      data: {
        empresa_id: empresa,
        numero: `SCTR-${String(randomInt(1e9))}`,
        vigencia_desde: dia(d.desde ?? '2030-04-01'),
        vigencia_hasta: dia(hasta),
        estado: 'vigente',
        trabajadores_planilla: 10,
        creado_en: lima(`${d.creada ?? '2030-04-01'} 09:00`),
      },
    });

  it('una vez por póliza al admin de la empresa y un correo agrupado a la aseguradora', async () => {
    const p = await poliza(e.andina, '2031-04-05');
    await poliza(e.arequipa, '2031-04-20');
    await poliza(e.mineraSur, '2031-04-05');
    await correr('2031-03-04 09:00');
    await correr('2031-03-05 08:00');
    expect(enviados).toEqual([]);
    await correr('2031-03-06 08:00');
    await correr('2031-03-07 08:00');
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([
      `Tu póliza SCTR ${p.numero} vence el 05/04/2031`,
    ]);
    expect(await asuntos(e.usuarios.adminFeSeguros)).toEqual(['1 póliza SCTR vence pronto']);
    expect(await asuntos(e.usuarios.adminSur)).toEqual(['1 póliza SCTR vence pronto']);
    // El 21/03 entra la de Arequipa: la aseguradora recibe otro con las dos.
    await correr('2031-03-21 08:00');
    expect(await asuntos(e.usuarios.adminArequipa)).toHaveLength(1);
    expect(await asuntos(e.usuarios.adminAndina)).toHaveLength(1);
    expect(await asuntos(e.usuarios.adminFeSeguros)).toEqual([
      '1 póliza SCTR vence pronto',
      '2 pólizas SCTR vencen pronto',
    ]);
  });

  it('las que ya estaban en el plazo al desplegar y las renovadas no se avisan', async () => {
    await poliza(e.andina, '2031-03-20');
    await poliza(e.arequipa, '2031-04-05');
    await poliza(e.arequipa, '2032-04-05', { desde: '2031-04-06', creada: '2031-03-01' });
    await correr('2031-03-04 09:00');
    await correr('2031-03-05 08:00');
    await correr('2031-03-06 08:00');
    expect(enviados).toEqual([]);
  });

  it('usa los días de cada quien (RN-NOT-09)', async () => {
    await poliza(e.andina, '2031-03-20');
    await ajustar('poliza_por_vencer', { empresa: e.andina, config: { tipo: 'dias', valor: 7 } });
    await ajustar('polizas_por_vencer', {
      aseguradora: e.feseguros,
      config: { tipo: 'dias', valor: 10 },
    });
    await correr('2031-03-04 09:00');
    await correr('2031-03-10 08:00');
    expect(await asuntos(e.usuarios.adminFeSeguros)).toHaveLength(1);
    expect(enviados[0]?.texto).toContain('vence en los próximos 10 días');
    await correr('2031-03-12 08:00');
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([]);
    await correr('2031-03-13 08:00');
    expect(await asuntos(e.usuarios.adminAndina)).toHaveLength(1);
  });
});

// ── CP-NOT-40 ───────────────────────────────────────────────────────────────

describe('CP-NOT-40 / RN-NOT-12: avisos del admin de aseguradora', () => {
  it('resumen el día 1 con el cumplimiento de su Tablero y solo de sus empresas', async () => {
    await equipoDeAndina();
    const norma = await curso('Norma G.050');
    await matricular(e.usuarios.joseArequipa, norma.id, { empresa: e.arequipa });
    await correr('2031-03-31 09:00');
    await correr('2031-04-01 08:00');
    await correr('2031-04-01 08:15');
    const t = await tablero.tablero(
      alcance({ alcance: 'aseguradora', aseguradora_id: e.feseguros }),
      undefined,
      lima('2031-04-01 08:00'),
    );
    expect(t.cumplimiento.porcentaje).toBe(50);
    expect(await asuntos(e.usuarios.adminFeSeguros)).toEqual([
      'Tus empresas en marzo de 2031: 50 % de cumplimiento',
    ]);
    const [m] = enviados.filter((x) => x.asunto.startsWith('Tus empresas'));
    // Arequipa, con 0 %, está en el umbral (60 %) o por debajo.
    expect(m?.texto).toContain('2 empresas activas, con 50 % de cumplimiento promedio.');
    expect(m?.texto).toContain('1 empresa necesita seguimiento.');
    expect(await asuntos(e.usuarios.adminSur)).toEqual([]);
  });

  it('bajo cumplimiento: una vez al cruzar el umbral, y otra vez solo si vuelve a cruzarlo', async () => {
    const epp = await curso('Uso de EPP');
    const c = await certificar(e.usuarios.rosaLima, epp.id, {
      emitido: '2030-12-01',
      vence: '2031-12-01',
    });
    // Arequipa empieza en 0 %: nunca bajó.
    await matricular(e.usuarios.joseArequipa, epp.id, { empresa: e.arequipa });
    await correr('2031-03-04 09:00');
    await correr('2031-03-05 08:00');
    const baja = `Empresa Andina S.A.C. bajó a 0 % de cumplimiento`;
    expect(await asuntos(e.usuarios.adminFeSeguros)).toEqual([]);
    await bd.certificado.update({ where: { id: c }, data: { estado: 'revocado' } });
    await correr('2031-03-06 08:00');
    await correr('2031-03-07 08:00');
    expect(await asuntos(e.usuarios.adminFeSeguros)).toEqual([baja]);
    expect(enviados.find((m) => m.asunto === baja)?.texto).toContain(
      `https://web.prueba.pe/consola/clientes/${e.andina}/reportes`,
    );
    const nuevo = await certificar(e.usuarios.rosaLima, epp.id, {
      emitido: '2031-03-07',
      vence: '2032-03-07',
    });
    await correr('2031-03-08 08:00');
    await bd.certificado.update({ where: { id: nuevo }, data: { estado: 'revocado' } });
    await correr('2031-03-09 08:00');
    expect(await asuntos(e.usuarios.adminFeSeguros)).toEqual([baja, baja]);
  });
});

// ── CP-NOT-41 ───────────────────────────────────────────────────────────────

describe('CP-NOT-41 / RN-NOT-12: integración caída', () => {
  const emifast = (estado: 'conectada' | 'requiere_revision') =>
    bd.integracion.create({
      data: {
        tipo: 'emifast',
        aseguradora_id: e.feseguros,
        activa: true,
        estado,
        config: {},
        secretos_cifrados: new Uint8Array(0),
      },
    });

  it('avisa una vez por caída a los superadmins, y otra si vuelve a caer', async () => {
    const i = await emifast('conectada');
    const poner = (estado: 'conectada' | 'requiere_revision') =>
      bd.integracion.update({ where: { id: i.id }, data: { estado } });
    await correr('2031-03-04 09:00');
    expect(enviados).toEqual([]);
    await poner('requiere_revision');
    await correr('2031-03-04 09:15');
    await correr('2031-03-04 09:30');
    const asunto = 'La integración de Emifast necesita revisión';
    expect(await asuntos(e.usuarios.superadmin)).toEqual([asunto]);
    expect(enviados[0]?.texto).toContain('hay registros con error por revisar.');
    expect(enviados[0]?.texto).toContain(`/consola/integraciones#${i.id}`);
    await poner('conectada');
    await correr('2031-03-04 09:45');
    await poner('requiere_revision');
    await correr('2031-03-04 10:00');
    expect(await asuntos(e.usuarios.superadmin)).toEqual([asunto, asunto]);
  });

  it('la que ya estaba caída al desplegar no se avisa; si se recupera y vuelve a caer, sí', async () => {
    const i = await emifast('requiere_revision');
    const poner = (estado: 'conectada' | 'requiere_revision') =>
      bd.integracion.update({ where: { id: i.id }, data: { estado } });
    await correr('2031-03-04 09:00');
    await correr('2031-03-04 09:15');
    expect(enviados).toEqual([]);
    expect(await campana(e.usuarios.superadmin)).toEqual([]);
    await poner('conectada');
    await correr('2031-03-04 09:30');
    await poner('requiere_revision');
    await correr('2031-03-04 09:45');
    await correr('2031-03-04 10:00');
    expect(await asuntos(e.usuarios.superadmin)).toEqual([
      'La integración de Emifast necesita revisión',
    ]);
  });

  it('si cae el correo, el aviso queda solo en la campana', async () => {
    const plantilla = await bd.plantillaMensaje.findFirstOrThrow({
      where: { clave: 'recordatorio_manual', canal: 'correo' },
    });
    const crear = (cuando: string, estado: 'fallido' | 'enviado') =>
      bd.envioMensaje.create({
        data: {
          empresa_id: e.andina,
          plantilla_id: plantilla.id,
          canal: 'correo',
          destino: 'nadie@prueba.pe',
          estado,
          intentos: 1,
          error: estado === 'fallido' ? 'El proveedor de correo respondió 503.' : null,
          actualizado_en: lima(cuando),
        },
      });
    const fallar = (cuando: string) => crear(cuando, 'fallido');
    // La fila es de la plataforma: si una corrida anterior de este archivo se cortó, cierra su episodio.
    await crear('2031-05-06 08:50', 'enviado');
    await correr('2031-05-06 09:00');
    const correoInt = await bd.integracion.findFirstOrThrow({
      where: { tipo: 'correo', aseguradora_id: null },
    });
    expect(correoInt).toMatchObject({ activa: true, estado: 'conectada' });
    await fallar('2031-05-06 09:01');
    await fallar('2031-05-06 09:02');
    await correr('2031-05-06 09:15');
    expect(await campana(e.usuarios.superadmin)).toEqual([]);
    await fallar('2031-05-06 09:16');
    await correr('2031-05-06 09:30');
    await correr('2031-05-06 09:45');
    expect(enviados).toEqual([]);
    expect(await campana(e.usuarios.superadmin)).toEqual([
      {
        titulo: 'La integración de correo necesita revisión',
        enlace: `/consola/integraciones#${correoInt.id}`,
      },
    ]);
    // Cierra el episodio para no dejar abierta la fila de la plataforma.
    await crear('2031-05-06 09:50', 'enviado');
    await correr('2031-05-06 10:00');
    expect(await campana(e.usuarios.superadmin)).toHaveLength(1);
  });
});

// ── CP-NOT-42 ───────────────────────────────────────────────────────────────

describe('CP-NOT-42 / RN-NOT-12: avisos de la plataforma al superadmin', () => {
  it('correos fallidos: los de ayer, una vez, sin contar los del propio aviso', async () => {
    const id = async (clave: string) =>
      (await bd.plantillaMensaje.findFirstOrThrow({ where: { clave, canal: 'correo' } })).id;
    const otro = await id('recordatorio_manual');
    const propio = await id('correos_fallidos');
    const crear = (plantilla_id: string, estado: 'fallido' | 'rebotado', cuando: string) =>
      bd.envioMensaje.create({
        data: {
          empresa_id: e.andina,
          plantilla_id,
          canal: 'correo',
          destino: 'nadie@prueba.pe',
          estado,
          actualizado_en: lima(cuando),
        },
      });
    await correr('2031-06-10 09:00');
    await crear(otro, 'rebotado', '2031-06-10 10:00');
    await crear(otro, 'fallido', '2031-06-10 23:59');
    await crear(otro, 'fallido', '2031-06-11 00:01');
    await crear(propio, 'fallido', '2031-06-10 08:01');
    await correr('2031-06-11 08:00');
    await correr('2031-06-11 08:15');
    expect(await asuntos(e.usuarios.superadmin)).toEqual(['2 correos no llegaron ayer']);
    await crear(propio, 'fallido', '2031-06-12 08:01');
    await correr('2031-06-12 08:00');
    await correr('2031-06-13 08:00');
    // El 12 avisa del que falló el 11 a las 00:01; el 13 no hay nada: el suyo no cuenta.
    expect(await asuntos(e.usuarios.superadmin)).toEqual([
      '2 correos no llegaron ayer',
      '1 correo no llegó ayer',
    ]);
  });

  it('resumen semanal con los trabajadores activos de los Tableros', async () => {
    await equipoDeAndina();
    const norma = await curso('Norma G.050');
    await matricular(e.usuarios.joseArequipa, norma.id, { empresa: e.arequipa });
    await correr(DOMINGO);
    await correr(LUNES);
    await correr('2031-03-03 12:00');
    const suma = await Promise.all(
      [e.feseguros, e.otraAseguradora].map((aseguradora_id) =>
        tablero.tablero(
          alcance({ alcance: 'aseguradora', aseguradora_id }),
          undefined,
          lima(LUNES),
        ),
      ),
    );
    const activos = suma.reduce((s, t) => s + t.trabajadores.trabajadores, 0);
    expect(activos).toBe(3);
    expect(await asuntos(e.usuarios.superadmin)).toEqual([
      'La plataforma esta semana: 3 trabajadores activos',
    ]);
    const [m] = enviados.filter((x) => x.asunto.startsWith('La plataforma'));
    expect(m?.texto).toContain('3 empresas, 3 trabajadores activos y 1 curso aprobado.');
  });
});

// ── CP-NOT-43 ───────────────────────────────────────────────────────────────

describe('CP-NOT-43 / RN-NOT-12: la tarea corre tarde, dos veces o falla', () => {
  it('la primera corrida no avisa nada de lo anterior', async () => {
    await equipoDeAndina();
    expect(await correr(LUNES)).toEqual({ turnos: 0, pedidos: 0, fallidos: 0 });
    expect(await campana(e.usuarios.adminAndina)).toEqual([]);
  });

  it('si corre tarde envía lo pendiente; de noche espera a las 07:00 (RN-NOT-02)', async () => {
    await equipoDeAndina();
    await correr(DOMINGO);
    expect(await correr('2031-03-03 22:00')).toEqual({ turnos: 0, pedidos: 0, fallidos: 0 });
    await correr('2031-03-04 07:00');
    expect(await asuntos(e.usuarios.adminAndina)).toHaveLength(1);
  });

  it('dos corridas a la vez no envían dos veces', async () => {
    await equipoDeAndina();
    await correr(DOMINGO);
    await Promise.all([correr(LUNES), correr(LUNES)]);
    expect(await asuntos(e.usuarios.adminAndina)).toHaveLength(1);
    expect(await campana(e.usuarios.adminAndina)).toHaveLength(1);
    expect(await asuntos(e.usuarios.supervisorLima)).toHaveLength(1);
  });

  it('un aviso que falla se reintenta en la corrida siguiente sin repetir los demás', async () => {
    await equipoDeAndina();
    await correr(DOMINGO);
    const notificaciones = app.get(Notificaciones);
    const real = notificaciones.enviar.bind(notificaciones);
    notificaciones.enviar = (s) =>
      s.plantilla === 'empresa_resumen' ? Promise.reject(new Error('sin base')) : real(s);
    try {
      expect(await correr(LUNES)).toMatchObject({ fallidos: 1 });
    } finally {
      notificaciones.enviar = real;
    }
    expect(await asuntos(e.usuarios.adminAndina)).toEqual([]);
    expect(await correr('2031-03-03 08:15')).toMatchObject({ fallidos: 0, pedidos: 1 });
    expect(await asuntos(e.usuarios.adminAndina)).toHaveLength(1);
    expect(await asuntos(e.usuarios.supervisorLima)).toHaveLength(1);
    expect(await correr('2031-03-03 08:30')).toMatchObject({ turnos: 0 });
  });
});

// ── CP-PRA-11 ───────────────────────────────────────────────────────────────

describe('CP-PRA-11 / RN-PRA-09: aviso de los lunes con las prácticas en el puesto', () => {
  const vence = '2032-02-20';
  const configurar = (d: { activa?: boolean; avisar_correo?: boolean }) =>
    bd.practicaConfig.create({
      data: {
        empresa_id: e.andina,
        activa: true,
        cursos: ['LOTO'],
        activaciones: { LOTO: '2031-01-01' },
        plazo_dias: 7,
        quien_registra: 'supervisor_y_admin',
        repeticion_dias: 7,
        vigencia: 'certificado',
        avisar_correo: true,
        ...d,
      },
    });

  it('al supervisor, las de sus sedes; al admin, las de sedes sin supervisor y las de supervisores', async () => {
    await configurar({});
    const loto = await cursoLoto(bd);
    await certificar(e.usuarios.rosaLima, loto.id, { emitido: '2031-02-20', vence });
    await certificar(e.usuarios.elenaCallao, loto.id, { emitido: '2031-02-28', vence });
    await certificar(e.usuarios.supervisorLima, loto.id, { emitido: '2031-02-28', vence });

    await correr(DOMINGO);
    await correr(LUNES);
    await correr('2031-03-03 08:15');
    await correr('2031-03-04 08:00');

    const deSupervisor = (await asuntos(e.usuarios.supervisorLima)).filter((a) =>
      a.includes('en el puesto'),
    );
    const deAdmin = (await asuntos(e.usuarios.adminAndina)).filter((a) =>
      a.includes('en el puesto'),
    );
    // El supervisor no recibe la suya.
    expect(deSupervisor).toEqual(['Tienes 1 práctica en el puesto por registrar']);
    expect(deAdmin).toEqual(['2 prácticas en el puesto esperan tu atención']);
    const texto = enviados.find((m) => m.asunto === deSupervisor[0])?.texto ?? '';
    expect(texto).toContain('Pendientes: 1. Por reforzar: 0. Fuera de plazo: 1.');
    expect(texto).not.toContain('Quispe');
    expect(
      (await campana(e.usuarios.supervisorLima)).filter((c) => c.enlace === '/admin/practicas'),
    ).toHaveLength(1);
  });

  it('CP-PRA-11: «Solo campana» no manda correo; desactivada no avisa nada', async () => {
    const loto = await cursoLoto(bd);
    await certificar(e.usuarios.rosaLima, loto.id, { emitido: '2031-02-20', vence });
    const c = await configurar({ avisar_correo: false });
    await correr(DOMINGO);
    await correr(LUNES);
    const suyas = async () =>
      (await campana(e.usuarios.supervisorLima)).filter((x) => x.enlace === '/admin/practicas');
    expect(await suyas()).toHaveLength(1);
    expect((await asuntos(e.usuarios.supervisorLima)).join()).not.toContain('en el puesto');

    await bd.practicaConfig.update({ where: { id: c.id }, data: { activa: false } });
    await correr('2031-03-10 08:00');
    expect(await suyas()).toHaveLength(1);
  });
});
