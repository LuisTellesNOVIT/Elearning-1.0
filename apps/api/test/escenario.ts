import { randomInt, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@novit/db';
import { claveDeMarca } from './datos-acceso.js';
import { CABECERA_USUARIO_PRUEBA } from './utilidades.js';

/**
 * Datos de prueba de HU-A02 (#60), creados como dueño de las tablas (sin RLS) con identificadores
 * únicos por ejecución: varias ejecuciones pueden compartir la base sin chocar. En español de Perú.
 */
export interface Escenario {
  sufijo: string;
  feseguros: string;
  /** Clave de FeSeguros, para `X-Marca`. */
  marca: string;
  otraAseguradora: string;
  andina: string;
  arequipa: string;
  mineraSur: string;
  sedes: { lima: string; callao: string; cayma: string };
  areas: { operaciones: string };
  puestos: { soldador: string; gerente: string; jefe: string; soldadorArequipa: string };
  usuarios: {
    adminAndina: string;
    supervisorLima: string;
    rosaLima: string;
    elenaCallao: string;
    joseArequipa: string;
    adminArequipa: string;
    adminFeSeguros: string;
    adminSur: string;
    superadmin: string;
  };
  correo: (nombre: string) => string;
}

const ruc = (): string => `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`;
const dni = (): string => String(randomInt(10_000_000, 99_999_999));

export async function crearEscenario(bd: PrismaClient): Promise<Escenario> {
  const sufijo = randomUUID().slice(0, 8);
  const correo = (nombre: string) => `${nombre}.${sufijo}@prueba.pe`;
  const rol = async (clave: string) =>
    (await bd.rol.findUniqueOrThrow({ where: { clave }, select: { id: true } })).id;
  const roles = {
    trabajador: await rol('trabajador'),
    supervisor: await rol('supervisor'),
    admin_empresa: await rol('admin_empresa'),
    admin_aseguradora: await rol('admin_aseguradora'),
    superadmin: await rol('superadmin'),
  };

  const aseguradora = (razon: string) =>
    bd.aseguradora.create({
      data: {
        razon_social: razon,
        ruc: ruc(),
        nombre_portal: 'Escuela de Prevención',
        dominio: `${randomUUID()}.prueba.pe`,
        logo_url: 'https://prueba.pe/logo.png',
        color_primario: '#287DA1',
        estado: 'activa',
      },
    });
  const feseguros = (await aseguradora('FeSeguros S.A.')).id;
  const otraAseguradora = (await aseguradora('Seguros del Sur S.A.')).id;

  const empresa = async (aseguradoraId: string, razon: string) =>
    (
      await bd.empresa.create({
        data: {
          aseguradora_id: aseguradoraId,
          razon_social: razon,
          ruc: ruc(),
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      })
    ).id;
  const andina = await empresa(feseguros, 'Empresa Andina S.A.C.');
  const arequipa = await empresa(feseguros, 'Constructora Arequipa S.A.');
  const mineraSur = await empresa(otraAseguradora, 'Minera del Sur S.A.');

  const sede = async (empresaId: string, nombre: string) =>
    (await bd.sede.create({ data: { empresa_id: empresaId, nombre } })).id;
  const sedes = {
    lima: await sede(andina, 'Planta Lima'),
    callao: await sede(andina, 'Planta Callao'),
    cayma: await sede(arequipa, 'Obra Cayma'),
  };
  const areas = {
    operaciones: (await bd.area.create({ data: { empresa_id: andina, nombre: 'Operaciones' } })).id,
  };
  const puesto = async (
    empresaId: string,
    nombre: string,
    nivel: 'operativo' | 'gerencia' | 'jefatura',
  ) =>
    (
      await bd.puesto.create({
        data: { empresa_id: empresaId, nombre, nivel, alto_riesgo: nivel === 'operativo' },
      })
    ).id;
  const puestos = {
    soldador: await puesto(andina, 'Soldador', 'operativo'),
    gerente: await puesto(andina, 'Gerente General', 'gerencia'),
    jefe: await puesto(andina, 'Jefe de planta', 'jefatura'),
    soldadorArequipa: await puesto(arequipa, 'Soldador', 'operativo'),
  };

  const usuario = async (d: {
    empresa: string | null;
    aseguradora?: string | null;
    sede?: string | null;
    puesto?: string | null;
    nombres: string;
    paterno: string;
    email?: string | null;
    roles: { clave: keyof typeof roles; sede?: string }[];
  }) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: d.empresa,
        aseguradora_id: d.aseguradora ?? null,
        sede_id: d.sede ?? null,
        puesto_id: d.puesto ?? null,
        tipo_documento: 'dni',
        nro_documento: dni(),
        nombres: d.nombres,
        apellido_paterno: d.paterno,
        email: d.email ?? null,
        correo_verificado_en: d.email ? new Date() : null,
        debe_cambiar_password: false,
        estado: 'activo',
        origen: 'manual',
      },
    });
    await bd.usuarioRol.createMany({
      data: d.roles.map((r) => ({
        usuario_id: u.id,
        rol_id: roles[r.clave],
        sede_id: r.sede ?? null,
      })),
    });
    return u.id;
  };

  const usuarios = {
    adminAndina: await usuario({
      empresa: andina,
      sede: sedes.lima,
      puesto: puestos.jefe,
      nombres: 'María',
      paterno: 'Fuentes',
      email: correo('maria.fuentes'),
      roles: [{ clave: 'admin_empresa' }, { clave: 'trabajador' }],
    }),
    supervisorLima: await usuario({
      empresa: andina,
      sede: sedes.lima,
      puesto: puestos.jefe,
      nombres: 'Pedro',
      paterno: 'Salazar',
      email: correo('pedro.salazar'),
      roles: [{ clave: 'supervisor', sede: sedes.lima }, { clave: 'trabajador' }],
    }),
    rosaLima: await usuario({
      empresa: andina,
      sede: sedes.lima,
      puesto: puestos.soldador,
      nombres: 'Rosa',
      paterno: 'Quispe',
      roles: [{ clave: 'trabajador' }],
    }),
    elenaCallao: await usuario({
      empresa: andina,
      sede: sedes.callao,
      puesto: puestos.soldador,
      nombres: 'Elena',
      paterno: 'Ccori',
      roles: [{ clave: 'trabajador' }],
    }),
    joseArequipa: await usuario({
      empresa: arequipa,
      sede: sedes.cayma,
      puesto: puestos.soldadorArequipa,
      nombres: 'José',
      paterno: 'Mamani',
      roles: [{ clave: 'trabajador' }],
    }),
    adminArequipa: await usuario({
      empresa: arequipa,
      sede: sedes.cayma,
      nombres: 'Luis',
      paterno: 'Cárdenas',
      email: correo('luis.cardenas'),
      roles: [{ clave: 'admin_empresa' }],
    }),
    adminFeSeguros: await usuario({
      empresa: null,
      aseguradora: feseguros,
      nombres: 'Ana',
      paterno: 'Torres',
      email: correo('ana.torres'),
      roles: [{ clave: 'admin_aseguradora' }],
    }),
    adminSur: await usuario({
      empresa: null,
      aseguradora: otraAseguradora,
      nombres: 'Raúl',
      paterno: 'Vega',
      email: correo('raul.vega'),
      roles: [{ clave: 'admin_aseguradora' }],
    }),
    superadmin: await usuario({
      empresa: null,
      nombres: 'Jorge',
      paterno: 'Salas',
      email: correo('jorge.salas'),
      roles: [{ clave: 'superadmin' }],
    }),
  };
  return {
    sufijo,
    feseguros,
    marca: await claveDeMarca(bd, feseguros),
    otraAseguradora,
    andina,
    arequipa,
    mineraSur,
    sedes,
    areas,
    puestos,
    usuarios,
    correo,
  };
}

/** Cabeceras de quien consulta. El superadmin trabaja con una compañía a la vez (T-173 #626). */
export const cabecerasDe = (e: Escenario, usuarioId: string): Record<string, string> => ({
  [CABECERA_USUARIO_PRUEBA]: usuarioId,
  ...(usuarioId === e.usuarios.superadmin ? { 'X-Marca': e.marca } : {}),
});
