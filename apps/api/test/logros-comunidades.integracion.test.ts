import 'reflect-metadata';
import { CONTEXTO_SISTEMA, type ContextoRls, type PrismaClient } from '@novit/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import { MembresiaComunidades } from '../src/comunidades/membresia.service.js';
import type { ServicioColas } from '../src/infraestructura/colas/servicio-colas.js';
import { InsigniasService } from '../src/logros/insignias.service.js';
import { LogrosService } from '../src/logros/logros.service.js';
import { LogrosTareas } from '../src/logros/logros.tarea.js';
import { PuntosService } from '../src/logros/puntos.service.js';
import { asignarAdminInicial, empresaTieneAdmin } from '../src/organizacion/alta-empresa.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import {
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  dniAleatorio,
  URL_PRUEBAS,
} from './datos-acceso.js';
import { candadoIntegraciones, configuracionDePrueba } from './utilidades.js';

// T-33 (#262): servicios compartidos de la etapa 4 contra PostgreSQL, con la API conectada como
// novit_api y la RLS activa: libro de puntos (RN-LOG-01 a RN-LOG-04, RN-LOG-08), membresía de
// comunidades (RN-COM-09, P-158) y alta del admin inicial (RN-ORG-08, P-156). Cada caso crea su
// propia empresa.

let bd: PrismaClient;
let base: BaseDatos;
let soltar: () => Promise<void> = () => Promise.resolve();
const puntos = new PuntosService();
const membresia = new MembresiaComunidades();

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'compartido');
  bd = clienteDuenio();
  base = BaseDatos.desdeConfiguracion(configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS }));
}, 120_000);

afterAll(async () => {
  await bd.$disconnect();
  await soltar();
});

const comoTrabajador = (empresaId: string, usuarioId: string): ContextoRls => ({
  nivel: 'empresa',
  empresaId,
  usuarioId,
  propio: true,
});

describe('Libro de puntos (T-33 #262, RN-LOG-01 a RN-LOG-04)', () => {
  it('RN-LOG-01: la misma lección suma una sola vez', async () => {
    const { empresaId } = await crearEmpresa(bd);
    const juan = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    const ctx = comoTrabajador(empresaId, juan.id);
    const leccion = crypto.randomUUID();
    const primera = await base.conContexto(ctx, (tx) =>
      puntos.otorgarPuntos(tx, juan.id, { motivo: 'leccion', referenciaId: leccion }),
    );
    const segunda = await base.conContexto(ctx, (tx) =>
      puntos.otorgarPuntos(tx, juan.id, { motivo: 'leccion', referenciaId: leccion }),
    );
    expect([primera, segunda]).toEqual([
      { otorgados: true, puntos: 50 },
      { otorgados: false, puntos: 0 },
    ]);
    expect(await base.conContexto(ctx, (tx) => puntos.total(tx, juan.id))).toBe(50);
  });

  it('RN-LOG-03: solo los 5 primeros aportes de comunidad del día de Lima suman (75 puntos)', async () => {
    const { empresaId } = await crearEmpresa(bd);
    const ana = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    const ctx = comoTrabajador(empresaId, ana.id);
    const ahora = new Date('2026-12-15T15:00:00Z');
    const resultados = [];
    for (let i = 0; i < 6; i += 1) {
      resultados.push(
        await base.conContexto(ctx, (tx) =>
          puntos.otorgarPuntos(
            tx,
            ana.id,
            { motivo: 'comunidad', referenciaId: crypto.randomUUID() },
            ahora,
          ),
        ),
      );
    }
    expect(resultados.map((r) => r.otorgados)).toEqual([true, true, true, true, true, false]);
    // Al día siguiente de Lima (00:10, 05:10 UTC) vuelve a sumar.
    const manana = await base.conContexto(ctx, (tx) =>
      puntos.otorgarPuntos(
        tx,
        ana.id,
        { motivo: 'comunidad', referenciaId: crypto.randomUUID() },
        new Date('2026-12-16T05:10:00Z'),
      ),
    );
    expect(manana.otorgados).toBe(true);
    expect(await base.conContexto(ctx, (tx) => puntos.total(tx, ana.id))).toBe(90);
  });

  it('RN-LOG-08 · CP-SEG-09: una persona no suma ni lee puntos de otra; el sistema sí', async () => {
    const { empresaId } = await crearEmpresa(bd);
    const juan = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    const pedro = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    await expect(
      base.conContexto(comoTrabajador(empresaId, juan.id), (tx) =>
        puntos.otorgarPuntos(tx, pedro.id, {
          motivo: 'curso_aprobado',
          referenciaId: crypto.randomUUID(),
        }),
      ),
    ).rejects.toThrow(/row-level security|42501/i);
    await base.conSistema((tx) =>
      puntos.otorgarPuntos(tx, pedro.id, {
        motivo: 'curso_aprobado',
        referenciaId: crypto.randomUUID(),
      }),
    );
    expect(
      await base.conContexto(comoTrabajador(empresaId, juan.id), (tx) =>
        puntos.total(tx, pedro.id),
      ),
    ).toBe(0);
    expect(await base.conSistema((tx) => puntos.total(tx, pedro.id))).toBe(200);
  });

  it('RN-LOG-04: el lunes paga +100 a quien completó lecciones dos semanas seguidas, una sola vez', async () => {
    const { empresaId } = await crearEmpresa(bd);
    const luis = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    const marta = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    const categoria = await crearCategoria(bd, 'Racha T-33');
    const curso = await crearCurso(bd, { categoria, titulo: 'Racha', modulos: [3] });
    const completar = async (usuario: string, fechas: string[]) => {
      const matricula = await crearMatricula(bd, {
        empresa: empresaId,
        usuario,
        curso: curso.id,
        estado: 'en_curso',
      });
      for (const [i, f] of fechas.entries()) {
        await bd.progresoLeccion.create({
          data: {
            matricula_id: matricula,
            leccion_id: curso.lecciones[i] ?? '',
            estado: 'completada',
            pct_visto: 100,
            completada_en: new Date(f),
          },
        });
      }
    };
    // Semanas de Lima del 30/11 y del 07/12/2026; Marta solo la del 07/12.
    await completar(luis.id, ['2026-12-02T15:00:00Z', '2026-12-09T15:00:00Z']);
    await completar(marta.id, ['2026-12-10T15:00:00Z']);
    const tareas = new LogrosTareas(
      {} as ServicioColas,
      base,
      puntos,
      membresia,
      new LogrosService(base, puntos, new InsigniasService()),
    );
    const lunes = new Date('2026-12-14T05:15:00Z');
    const primera = await tareas.racha(lunes);
    await tareas.racha(lunes);
    expect(primera.semana).toBe('2026-12-07');
    const rachas = await bd.registroPuntos.findMany({
      where: { usuario_id: { in: [luis.id, marta.id] }, motivo: 'racha' },
      select: { usuario_id: true, puntos: true, semana: true },
    });
    expect(rachas).toEqual([
      { usuario_id: luis.id, puntos: 100, semana: new Date('2026-12-07T00:00:00Z') },
    ]);
  });
});

describe('Membresía de las comunidades (T-33 #262, RN-COM-09)', () => {
  it('RN-COM-09: abierta, de sede y de curso con su gente; la cerrada no se toca; quien sale pierde la membresía', async () => {
    const { empresaId, sedeId } = await crearEmpresa(bd);
    const otraSede = (
      await bd.sede.create({ data: { empresa_id: empresaId, nombre: 'Unidad Minera Sur' } })
    ).id;
    const admin = await crearCuenta(bd, { empresaId, rol: 'admin_empresa' });
    const rosa = await crearCuenta(bd, { empresaId, rol: 'supervisor', sedeId });
    const juan = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    const pedro = await crearCuenta(bd, { empresaId, rol: 'trabajador' });
    await bd.usuario.update({ where: { id: rosa.id }, data: { sede_id: sedeId } });
    await bd.usuario.update({ where: { id: juan.id }, data: { sede_id: sedeId } });
    await bd.usuario.update({ where: { id: pedro.id }, data: { sede_id: otraSede } });
    await bd.usuario.update({ where: { id: admin.id }, data: { sede_id: sedeId } });
    const pre = await bd.usuario.create({
      data: {
        empresa_id: empresaId,
        sede_id: sedeId,
        tipo_documento: 'dni',
        nro_documento: dniAleatorio(),
        nombres: 'Elsa',
        apellido_paterno: 'Ccori',
        debe_cambiar_password: false,
        estado: 'pre_matriculado',
        origen: 'emifast',
      },
    });
    const categoria = await crearCategoria(bd, 'Comunidad T-33');
    const curso = await crearCurso(bd, { categoria, titulo: 'Altura', modulos: [1] });
    await crearMatricula(bd, {
      empresa: empresaId,
      usuario: pedro.id,
      curso: curso.id,
      estado: 'en_curso',
    });
    await crearMatricula(bd, {
      empresa: empresaId,
      usuario: juan.id,
      curso: curso.id,
      estado: 'cerrado',
    });
    const crear = async (datos: {
      nombre: string;
      tipo: 'tema' | 'sede' | 'curso';
      abierta: boolean;
      sede_id?: string;
      curso_id?: string;
    }) => (await bd.comunidad.create({ data: { empresa_id: empresaId, ...datos } })).id;
    const tema = await crear({ nombre: 'Seguridad', tipo: 'tema', abierta: true });
    const lima = await crear({
      nombre: 'Planta Lima',
      tipo: 'sede',
      abierta: false,
      sede_id: sedeId,
    });
    const altura = await crear({
      nombre: 'Altura',
      tipo: 'curso',
      abierta: false,
      curso_id: curso.id,
    });
    const cerrada = await crear({ nombre: 'Comité', tipo: 'tema', abierta: false });
    await bd.miembroComunidad.create({ data: { comunidad_id: cerrada, usuario_id: juan.id } });

    const resumen = await base.conSistema((tx) => membresia.sincronizarEmpresa(tx, empresaId));
    const de = async (c: string) =>
      (
        await bd.miembroComunidad.findMany({
          where: { comunidad_id: c },
          select: { usuario_id: true, rol: true },
        })
      )
        .map((m) => m.usuario_id)
        .sort();
    expect(await de(tema)).toEqual([rosa.id, juan.id, pedro.id].sort());
    expect(await de(lima)).toEqual([rosa.id, juan.id].sort());
    expect(await de(altura)).toEqual([pedro.id]);
    expect(await de(cerrada)).toEqual([juan.id]);
    expect(resumen).toEqual({ comunidades: 3, agregados: 6, quitados: 0 });
    expect((await de(tema)).includes(pre.id) || (await de(tema)).includes(admin.id)).toBe(false);

    // Juan modera la abierta y conserva el rol; Pedro se da de baja y sale.
    await bd.miembroComunidad.updateMany({
      where: { comunidad_id: tema, usuario_id: juan.id },
      data: { rol: 'moderador' },
    });
    await bd.usuario.update({ where: { id: pedro.id }, data: { estado: 'inactivo' } });
    const segundo = await base.conSistema((tx) => membresia.sincronizarUsuario(tx, pedro.id));
    expect(segundo).toEqual({ comunidades: 3, agregados: 0, quitados: 2 });
    expect(await de(altura)).toEqual([]);
    const juanEnTema = await bd.miembroComunidad.findFirstOrThrow({
      where: { comunidad_id: tema, usuario_id: juan.id },
    });
    expect(juanEnTema.rol).toBe('moderador');
    // La admin de la empresa también puede sincronizar las suyas (RLS de gestión).
    const conAdmin = await base.conContexto(
      { nivel: 'empresa', empresaId, usuarioId: admin.id },
      (tx) => membresia.sincronizarComunidad(tx, tema),
    );
    expect(conAdmin).toEqual({ comunidades: 1, agregados: 0, quitados: 0 });
  });
});

describe('Alta del admin inicial (T-33 #262, RN-ORG-08, P-156)', () => {
  it('RN-ORG-08: crea el admin invitado o suma el rol a quien ya está en la planilla; correo repetido no', async () => {
    const { empresaId } = await crearEmpresa(bd);
    const ctx: ContextoRls = CONTEXTO_SISTEMA;
    const ahora = new Date();
    expect(await base.conSistema((tx) => empresaTieneAdmin(tx, empresaId))).toBe(false);
    const dni = dniAleatorio();
    const correo = `admin.${dni}@andina.test`;
    const nuevo = await base.conSistema((tx) =>
      asignarAdminInicial(
        tx,
        ctx,
        empresaId,
        {
          tipo_documento: 'dni',
          nro_documento: dni,
          nombres: 'María',
          apellido_paterno: 'Fuentes',
          apellido_materno: null,
          email: correo,
          celular: null,
        },
        'manual',
        ahora,
      ),
    );
    expect('invitacion' in nuevo && nuevo.invitacion?.nombres).toBe('María');
    expect(await base.conSistema((tx) => empresaTieneAdmin(tx, empresaId))).toBe(true);

    // Un trabajador pre_matriculado de la planilla: se le suma el rol a su misma cuenta y recibe
    // la invitación; sigue pre_matriculado hasta aceptarla (P-156 #320, P-160 #330).
    const dniPlanilla = dniAleatorio();
    const planilla = await bd.usuario.create({
      data: {
        empresa_id: empresaId,
        tipo_documento: 'dni',
        nro_documento: dniPlanilla,
        nombres: 'Norma',
        apellido_paterno: 'Quispe',
        debe_cambiar_password: false,
        estado: 'pre_matriculado',
        origen: 'emifast',
      },
    });
    const segundo = await base.conSistema((tx) =>
      asignarAdminInicial(
        tx,
        ctx,
        empresaId,
        {
          tipo_documento: 'dni',
          nro_documento: dniPlanilla,
          nombres: 'Norma',
          apellido_paterno: 'Quispe',
          apellido_materno: null,
          email: `norma.${dniPlanilla}@andina.test`,
          celular: null,
        },
        'manual',
        ahora,
      ),
    );
    expect('invitacion' in segundo && segundo.invitacion?.usuarioId).toBe(planilla.id);
    const norma = await bd.usuario.findUniqueOrThrow({
      where: { id: planilla.id },
      include: { roles: { include: { rol: true } } },
    });
    expect(norma.estado).toBe('pre_matriculado');
    expect(norma.roles.map((r) => r.rol.clave)).toContain('admin_empresa');

    // El correo de la primera admin no se repite en la empresa (decisión #116).
    const repetido = await base.conSistema((tx) =>
      asignarAdminInicial(
        tx,
        ctx,
        empresaId,
        {
          tipo_documento: 'dni',
          nro_documento: dniAleatorio(),
          nombres: 'Otra',
          apellido_paterno: 'Persona',
          apellido_materno: null,
          email: correo,
          celular: null,
        },
        'manual',
        ahora,
      ),
    );
    expect(repetido).toEqual({ error: 'CORREO_DUPLICADO' });
  });
});
