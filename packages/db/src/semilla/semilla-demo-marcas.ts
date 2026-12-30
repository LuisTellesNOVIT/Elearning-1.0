// Segunda marca en la misma base para las demostraciones (T-172 #625): la aseguradora de salud, sus
// planes, sus cursos y rutas (T-174), su equipo, sus afiliados con avances creíbles y sus comunidades.
// Solo agrega: lo que ya existe no se toca, así que se puede repetir. Los puntos y las insignias los pone
// el servicio de logros de la API en la misma transacción (apps/api/src/semilla-demo-marcas.ts).
//
// No genera ningún envío. Escribe directo en las tablas, sin pasar por los servicios que avisan, y deja
// apagados con `plantilla_ajuste`, `automatizacion`, `repaso_config` y `practica_config` los correos que
// saldrían después por las tareas programadas. Los encienden desde la consola quienes gestionan la marca.
import {
  CATALOGO_CORREOS,
  CLAVE_MARCA_PREDETERMINADA,
  duenoDelAjuste,
  marcaPorClave,
  PUNTOS_POR_MOTIVO,
  RACHA_MINIMA_PAGADA,
  semanaDeLima,
  semanasSeguidas,
  validarPassword,
  validarPin,
} from '@novit/reglas';
import { createHash } from 'node:crypto';
import { AUTOMATIZACIONES_BASE } from '../automatizaciones-base.js';
import {
  type AfiliadoDemo,
  CODIGOS_MARCA_DEMO,
  correoAfiliado,
  CURSOS_COMPLETOS,
  EMPRESAS_DEMO,
  ESTADOS_DEMO,
  GESTION_DEMO,
  MARCA_DEMO,
  type PlanDemo,
} from './datos-demo-marcas.js';
import { cargarComunidadesDemo } from './semilla-demo-comunidades.js';
import { armarIntentos, notasDeIntentos, type PreguntaCargada } from './semilla-etapa-1.js';
import { cargarEncuestaDemo } from './semilla-demo-encuestas.js';
import { cargarCursosSalud, cargarRutasSalud } from './semilla-salud.js';
import { type ClienteTransaccion, hashClave } from './semilla.js';
import { codigoSemilla, sumarMeses } from './semilla-etapa-2.js';

const DIA = 24 * 60 * 60 * 1000;

/** Claves de las cuentas de la demostración. Nunca van en el repositorio. */
export interface ClavesDemo {
  /** Contraseña del equipo (administrador, gestores y asesores). */
  clave: string | undefined;
  /** PIN de los afiliados. */
  pin: string | undefined;
}

export const VARIABLE_CLAVE = 'DEMO_MARCAS_CLAVE';
export const VARIABLE_PIN = 'DEMO_MARCAS_PIN';

/** Lee y valida las claves. Solo se piden si hay cuentas por crear. */
export function clavesValidas(
  c: ClavesDemo,
  documentos: readonly string[] = EMPRESAS_DEMO.flatMap((x) => x.familias.flat()).map((a) => a.dni),
): { clave: string; pin: string } {
  const faltan = [
    ...(c.clave ? [] : [`${VARIABLE_CLAVE} (contraseña del equipo)`]),
    ...(c.pin ? [] : [`${VARIABLE_PIN} (PIN de 6 dígitos de los afiliados)`]),
  ];
  if (faltan.length > 0) {
    throw new Error(
      `Faltan variables de entorno para crear las cuentas: ${faltan.join(' y ')}. No se cargó nada.`,
    );
  }
  const { clave = '', pin = '' } = c;
  if (!validarPassword(clave).ok) throw new Error(`${VARIABLE_CLAVE} no cumple RN-SEG-02.`);
  if (documentos.some((dni) => !validarPin(pin, dni).ok)) {
    throw new Error(`${VARIABLE_PIN} no cumple RN-ACT-07 para algún afiliado.`);
  }
  return { clave, pin };
}

export interface ResumenDemoMarcas {
  marca: 'creada' | 'existente';
  planes_creados: number;
  cuentas_creadas: number;
  cursos_de_la_predeterminada: number;
  cursos_de_la_marca: number;
  /** Los que siguen sin marca y se ven en todas. Debe ser 0 en una base con solo estas dos. */
  cursos_de_todas: number;
  correos_apagados: number;
  matriculas: number;
  certificados: number;
  rutas_asignadas: number;
  /** Los de salud creados en esta corrida, completos y anunciados. */
  cursos_creados: number;
  rutas_creadas: number;
  semanas_de_racha: number;
  comunidades: number;
  publicaciones: number;
  encuestas_enviadas: number;
  encuestas_respondidas: number;
  resenas: number;
}

/** Número fijo de 0 a 99 para cada dato: la demostración sale igual en cada carga. */
export const azar = (clave: string): number =>
  createHash('sha256').update(`demo-marcas|${clave}`).digest().readUInt16BE(0) % 100;

/** Casi todos entraron en los últimos días; uno de cada diez, hace más de un mes. */
export const diasSinEntrar = (dni: string): number => {
  const n = azar(`${dni}|ingreso`);
  return dni > '61100003' && n < 10 ? 35 + n : n % 12;
};

const iso = (f: Date): string => f.toISOString().slice(0, 10);

/** Debe correr dentro de una transacción, como dueño de las tablas. */
export async function cargarDemoMarcas(
  tx: ClienteTransaccion,
  hoy: Date,
  secretos: ClavesDemo,
): Promise<ResumenDemoMarcas> {
  const r: ResumenDemoMarcas = {
    marca: 'existente',
    planes_creados: 0,
    cuentas_creadas: 0,
    cursos_de_la_predeterminada: 0,
    cursos_de_la_marca: 0,
    cursos_de_todas: 0,
    correos_apagados: 0,
    matriculas: 0,
    certificados: 0,
    rutas_asignadas: 0,
    cursos_creados: 0,
    rutas_creadas: 0,
    semanas_de_racha: 0,
    comunidades: 0,
    publicaciones: 0,
    encuestas_enviadas: 0,
    encuestas_respondidas: 0,
    resenas: 0,
  };

  const predeterminada = await tx.aseguradora.findUnique({
    where: { clave: CLAVE_MARCA_PREDETERMINADA },
    select: { id: true },
  });
  if (predeterminada === null) {
    throw new Error(
      `No está la aseguradora «${CLAVE_MARCA_PREDETERMINADA}»: cargue primero la semilla.`,
    );
  }
  let marca = await tx.aseguradora.findUnique({
    where: { clave: MARCA_DEMO.clave },
    select: { id: true },
  });
  if (marca === null) {
    marca = await tx.aseguradora.create({
      data: { ...MARCA_DEMO, estado: 'activa' },
      select: { id: true },
    });
    r.marca = 'creada';
  }

  const cursos = await cargarCursosSalud(tx, MARCA_DEMO.clave);
  r.cursos_creados = cursos.filter((c) => c.curso === 'creado' || c.curso === 'anunciado').length;

  // Cada curso general queda en su marca: si no, los de una se verían en la otra.
  // Los que se comparten por tipo (T-178 #634) no se tocan: ya están fuera del alcance de la otra.
  const sinMarca = { empresa_id: null, aseguradora_id: null, aseguradora_tipo: null };
  r.cursos_de_la_marca = (
    await tx.curso.updateMany({
      where: { ...sinMarca, codigo: { in: [...CODIGOS_MARCA_DEMO] } },
      data: { aseguradora_id: marca.id },
    })
  ).count;
  // Los que ya usa una tercera aseguradora siguen siendo de todas (`curso_marca_sin_uso_ajeno`).
  const ajena = { aseguradora_id: { not: predeterminada.id } };
  const enRutaAjena = { none: { ruta: { empresa: ajena } } };
  r.cursos_de_la_predeterminada = (
    await tx.curso.updateMany({
      where: {
        ...sinMarca,
        codigo: { notIn: [...CODIGOS_MARCA_DEMO] },
        matriculas: { none: { empresa: ajena } },
        en_rutas: enRutaAjena,
        prerrequisito_de: enRutaAjena,
        aseguradoras_con_base: { none: { id: { not: predeterminada.id } } },
      },
      data: { aseguradora_id: predeterminada.id },
    })
  ).count;
  r.cursos_de_todas = await tx.curso.count({ where: sinMarca });

  const planes = new Map<string, PlanCargado>();
  for (const def of EMPRESAS_DEMO) {
    const { plan, creado } = await cargarPlan(tx, marca.id, def, planes);
    planes.set(def.razon_social, plan);
    if (creado) r.planes_creados += 1;
  }

  r.rutas_creadas = (await cargarRutasSalud(tx, MARCA_DEMO.clave)).filter(
    (x) => x.accion === 'creada',
  ).length;
  r.cuentas_creadas = await cargarCuentas(tx, marca.id, planes, secretos, hoy);
  r.correos_apagados = await apagarCorreos(tx, marca.id, [...planes.values()]);
  await cargarAvances(tx, planes, hoy, r);
  r.semanas_de_racha = await cargarRachas(tx, [...planes.values()], hoy);
  for (const def of EMPRESAS_DEMO) {
    const hecho = await cargarComunidadesDemo(tx, planDe(planes, def.razon_social).id, def, hoy);
    r.comunidades += hecho.comunidades;
    r.publicaciones += hecho.publicaciones;
    const encuesta = await cargarEncuestaDemo(tx, planDe(planes, def.razon_social).id, hoy);
    r.encuestas_enviadas += encuesta.envios;
    r.encuestas_respondidas += encuesta.respuestas;
    r.resenas += await cargarResenas(tx, planDe(planes, def.razon_social).id);
  }
  return r;
}

interface PlanCargado {
  id: string;
  nota_minima: { toString(): string };
  sedes: string[];
  puestos: { titular: string; familiar: string };
}

async function cargarPlan(
  tx: ClienteTransaccion,
  aseguradoraId: string,
  def: PlanDemo,
  planes: ReadonlyMap<string, PlanCargado>,
): Promise<{ plan: PlanCargado; creado: boolean }> {
  const seleccion = { id: true, nota_minima: true } as const;
  const existente = await tx.empresa.findFirst({
    where: { aseguradora_id: aseguradoraId, razon_social: def.razon_social },
    select: seleccion,
  });
  // Un plan no tiene RUC, rubro ni póliza SCTR. La empresa cliente sí tiene RUC y rubro.
  const e =
    existente ??
    (await tx.empresa.create({
      data: {
        aseguradora_id: aseguradoraId,
        ...(def.cliente === undefined
          ? { tipo: 'plan_salud' as const }
          : {
              tipo: 'cliente' as const,
              ruc: def.cliente.ruc,
              rubro: def.cliente.rubro,
              plan_id: planDe(planes, def.cliente.plan).id,
            }),
        razon_social: def.razon_social,
        origen: 'manual',
        estado: 'activa',
      },
      select: seleccion,
    }));
  const sedes: string[] = [];
  for (const nombre of def.sedes) {
    const s =
      (await tx.sede.findFirst({ where: { empresa_id: e.id, nombre }, select: { id: true } })) ??
      (await tx.sede.create({ data: { empresa_id: e.id, nombre }, select: { id: true } }));
    sedes.push(s.id);
  }
  const puesto = async (nombre: string) =>
    (
      (await tx.puesto.findFirst({ where: { empresa_id: e.id, nombre }, select: { id: true } })) ??
      (await tx.puesto.create({
        data: { empresa_id: e.id, nombre, nivel: 'operativo', alto_riesgo: false },
        select: { id: true },
      }))
    ).id;
  return {
    plan: {
      ...e,
      sedes,
      puestos: {
        titular: await puesto(def.cliente === undefined ? 'Titular' : 'Colaborador'),
        familiar: await puesto('Familiar'),
      },
    },
    creado: existente === null,
  };
}

const planDe = (planes: ReadonlyMap<string, PlanCargado>, nombre: string): PlanCargado => {
  const plan = planes.get(nombre);
  if (plan === undefined) throw new Error(`No está el plan ${nombre}.`);
  return plan;
};

async function cargarCuentas(
  tx: ClienteTransaccion,
  aseguradoraId: string,
  planes: ReadonlyMap<string, PlanCargado>,
  secretos: ClavesDemo,
  hoy: Date,
): Promise<number> {
  const documentos = [
    ...GESTION_DEMO.map((g) => g.dni),
    ...EMPRESAS_DEMO.flatMap((x) => x.familias.flat()).map((a) => a.dni),
  ];
  const filas = await tx.usuario.findMany({
    where: { nro_documento: { in: documentos } },
    select: {
      id: true,
      nro_documento: true,
      aseguradora_id: true,
      empresa: { select: { aseguradora_id: true } },
    },
  });
  const ajena = filas.find(
    (u) => (u.empresa?.aseguradora_id ?? u.aseguradora_id) !== aseguradoraId,
  );
  if (ajena !== undefined) {
    throw new Error(`El DNI ${ajena.nro_documento} de la demostración ya es de otra aseguradora.`);
  }
  const ids = new Map(filas.map((u) => [u.nro_documento, u.id]));
  if (documentos.every((dni) => ids.has(dni))) return 0;

  const { clave, pin } = clavesValidas(secretos);
  const roles = new Map(
    (await tx.rol.findMany({ select: { id: true, clave: true } })).map((x) => [x.clave, x.id]),
  );
  const rol = (c: string): string => {
    const id = roles.get(c);
    if (id === undefined) throw new Error(`Falta el rol ${c}.`);
    return id;
  };
  const comun = {
    tipo_documento: 'dni',
    estado: 'activo',
    origen: 'manual',
    debe_cambiar_password: false,
    correo_verificado_en: hoy,
    privacidad_aceptada_en: hoy,
  } as const;
  let creadas = 0;

  for (const g of GESTION_DEMO) {
    if (ids.has(g.dni)) continue;
    const plan = g.plan === null ? null : planDe(planes, g.plan);
    const suya =
      EMPRESAS_DEMO.find((x) => x.razon_social === g.plan)?.sedes.indexOf(g.sede ?? '') ?? 0;
    const sede = g.rol === 'supervisor' ? (plan?.sedes[Math.max(0, suya)] ?? null) : null;
    await tx.usuario.create({
      data: {
        ...comun,
        empresa_id: plan?.id ?? null,
        aseguradora_id: plan === null ? aseguradoraId : null,
        sede_id: sede,
        nro_documento: g.dni,
        nombres: g.nombres,
        apellido_paterno: g.paterno,
        apellido_materno: g.materno,
        email: g.email,
        password_hash: await hashClave(clave),
        roles: { create: { rol_id: rol(g.rol), sede_id: sede } },
      },
    });
    creadas += 1;
  }

  for (const def of EMPRESAS_DEMO) {
    const plan = planDe(planes, def.razon_social);
    for (const familia of def.familias) {
      const titularDni = familia[0]?.dni ?? '';
      // Una familia vive en la misma ciudad.
      const sede_id = plan.sedes[azar(titularDni) % plan.sedes.length] ?? null;
      for (const a of familia) {
        if (ids.has(a.dni)) continue;
        const u = await tx.usuario.create({
          data: {
            ...comun,
            empresa_id: plan.id,
            sede_id,
            puesto_id: a.parentesco === null ? plan.puestos.titular : plan.puestos.familiar,
            nro_documento: a.dni,
            nombres: a.nombres,
            apellido_paterno: a.paterno,
            apellido_materno: a.materno,
            email: correoAfiliado(a),
            ...(ESTADOS_DEMO[a.dni] === 'pre_matriculado'
              ? // Está en la lista y aún no activa su cuenta: sin correo, PIN ni ingresos.
                { email: null, correo_verificado_en: null, privacidad_aceptada_en: null }
              : {
                  pin_hash: await hashClave(pin),
                  ultimo_acceso: new Date(hoy.getTime() - diasSinEntrar(a.dni) * DIA),
                }),
            estado: ESTADOS_DEMO[a.dni] ?? 'activo',
            // Un bloqueo se levanta solo al vencer (RN-SEG-03): dura toda la semana de la demostración.
            ...(ESTADOS_DEMO[a.dni] === 'bloqueado'
              ? { bloqueado_hasta: new Date(hoy.getTime() + 15 * DIA) }
              : {}),
            ...(a.parentesco === null
              ? {}
              : { titular_id: ids.get(titularDni) ?? '', parentesco: a.parentesco }),
            roles: { create: { rol_id: rol('trabajador') } },
          },
          select: { id: true },
        });
        ids.set(a.dni, u.id);
        creadas += 1;
      }
    }
  }
  return creadas;
}

/**
 * Los correos de la marca empiezan apagados (RN-NOT-08). Los fijos (códigos de ingreso y recuperación de
 * clave) solo salen cuando la persona los pide. Lo que ya tiene un ajuste no se toca.
 */
export async function apagarCorreos(
  tx: ClienteTransaccion,
  aseguradoraId: string,
  planes: readonly { id: string }[],
  /** DNI de quien administra la marca: queda como autor de los ajustes. */
  administrador = GESTION_DEMO[0]?.dni ?? '',
): Promise<number> {
  const { id: autor } = await tx.usuario.findFirstOrThrow({
    where: { aseguradora_id: aseguradoraId, nro_documento: administrador },
    select: { id: true },
  });
  const plantillas = new Map(
    (
      await tx.plantillaMensaje.findMany({
        where: { canal: 'correo' },
        select: { id: true, clave: true },
      })
    ).map((x) => [x.clave, x.id]),
  );
  const eventos = new Map(AUTOMATIZACIONES_BASE.map((b) => [b.clave, b]));
  let apagados = 0;
  for (const correo of CATALOGO_CORREOS) {
    const plantilla_id = plantillas.get(correo.clave);
    const dueno = duenoDelAjuste(correo);
    if (plantilla_id === undefined || correo.fija || dueno === 'plataforma') continue;
    const evento = eventos.get(correo.clave);
    for (const id of dueno === 'aseguradora' ? [aseguradoraId] : planes.map((x) => x.id)) {
      if (evento !== undefined) {
        // En estos manda la automatización de cada plan. `de_base` = no: así no hereda la de NOVIT.
        const suya = await tx.automatizacion.findFirst({
          where: { empresa_id: id, evento: evento.evento },
          select: { id: true, de_base: true },
        });
        const datos = { activa: false, de_base: false };
        if (suya === null) {
          await tx.automatizacion.create({
            data: {
              ...datos,
              empresa_id: id,
              plantilla_id,
              nombre: evento.nombre,
              evento: evento.evento,
              dias: evento.dias,
            },
          });
        } else if (suya.de_base) {
          await tx.automatizacion.update({ where: { id: suya.id }, data: datos });
        } else continue;
        apagados += 1;
        continue;
      }
      const de = dueno === 'aseguradora' ? { aseguradora_id: id } : { empresa_id: id };
      if ((await tx.plantillaAjuste.count({ where: { plantilla_id, ...de } })) > 0) continue;
      await tx.plantillaAjuste.create({
        data: { plantilla_id, ...de, activa: false, actualizado_por: autor },
      });
      apagados += 1;
    }
  }
  // Ni repasos ni prácticas en el puesto: la segunda no aplica a un plan de salud.
  await tx.repasoConfig.upsert({
    where: { aseguradora_id: aseguradoraId },
    create: {
      aseguradora_id: aseguradoraId,
      activo: false,
      dias: [30],
      preguntas: 3,
      alcance: 'todos',
      plazo_dias: 7,
      avisar_correo: false,
      actualizado_por: autor,
    },
    update: {},
  });
  await tx.practicaConfig.upsert({
    where: { aseguradora_id: aseguradoraId },
    create: {
      aseguradora_id: aseguradoraId,
      activa: false,
      cursos: ['RCP'],
      activaciones: {},
      plazo_dias: 30,
      quien_registra: 'supervisor_y_admin',
      repeticion_dias: 7,
      vigencia: 'certificado',
      avisar_correo: false,
      actualizado_por: autor,
    },
    update: {},
  });
  return apagados;
}

export type Situacion = 'aprobado' | 'en_curso' | 'desaprobado' | 'no_iniciado';

/** Tres personas fijas, porque se muestran en vivo: la titular, su esposo y su hija. */
const FIJOS: Readonly<Record<string, Readonly<Partial<Record<string, Situacion>>>>> = {
  '61100001': {
    PRESIO: 'aprobado',
    INFART: 'aprobado',
    CHEQ: 'en_curso',
    DIABET: 'no_iniciado',
  },
  '61100002': {
    PRESIO: 'aprobado',
    INFART: 'en_curso',
    DIABET: 'no_iniciado',
    CHEQ: 'no_iniciado',
  },
  '61100003': { ANIMO: 'en_curso', PRESIO: 'aprobado', INFART: 'no_iniciado' },
};

/** Cómo va cada afiliado en cada curso. Nulo = no inscrito, solo fuera de sus rutas. */
export function situacionDemo(
  dni: string,
  curso: string,
  { avance, en_ruta }: { avance: PlanDemo['avance']; en_ruta: boolean },
): Situacion | null {
  const fijos = FIJOS[dni];
  if (fijos !== undefined) return fijos[curso] ?? (en_ruta ? 'no_iniciado' : null);
  const n = azar(`${dni}|${curso}`);
  if (ESTADOS_DEMO[dni] === 'pre_matriculado') return en_ruta ? 'no_iniciado' : null;
  // Un tercio lo terminó, un tercio lo lleva y otro no: con menos de 5 no se vería ninguna cifra (RN-SEG-15).
  if (curso === CURSO_SENSIBLE) {
    const turno = Number(dni) % 3;
    return turno === 0 ? 'aprobado' : turno === 1 ? 'en_curso' : en_ruta ? 'no_iniciado' : null;
  }
  if (!en_ruta) return n < 22 ? 'aprobado' : n < 34 ? 'en_curso' : null;
  // Hay quien avanza con todo y quien deja casi todo para después.
  const constancia = azar(`${dni}|constancia`);
  const aprobado = avance.aprobado + (constancia < 25 ? -40 : constancia < 50 ? -5 : 15);
  if (n < aprobado) return 'aprobado';
  if (n < aprobado + avance.en_curso) return 'en_curso';
  if (n < aprobado + avance.en_curso + avance.desaprobado) return 'desaprobado';
  return 'no_iniciado';
}

export interface CursoDemo {
  id: string;
  codigo: string;
  version: number;
  obligatorio: boolean;
  evaluacion_id: string;
  lecciones: string[];
  preguntas: PreguntaCargada[];
}

export async function leerCursos(
  tx: ClienteTransaccion,
  codigos: readonly string[] = CURSOS_COMPLETOS,
): Promise<CursoDemo[]> {
  const cursos = await tx.curso.findMany({
    where: {
      empresa_id: null,
      codigo: { in: [...codigos] },
      estado: 'publicado',
      eliminado_en: null,
    },
    orderBy: { codigo: 'asc' },
    select: {
      id: true,
      codigo: true,
      version: true,
      obligatorio: true,
      evaluacion: { select: { id: true } },
      modulos: {
        orderBy: { orden: 'asc' },
        select: { lecciones: { orderBy: { orden: 'asc' }, select: { id: true } } },
      },
      banco: {
        select: {
          preguntas: {
            where: { eliminado_en: null },
            orderBy: [{ enunciado: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              tipo: true,
              enunciado: true,
              retroalimentacion: true,
              alternativas: {
                orderBy: { letra: 'asc' },
                select: { id: true, letra: true, texto: true, es_correcta: true },
              },
            },
          },
        },
      },
    },
  });
  const faltan = codigos.filter((c) => !cursos.some((x) => x.codigo === c));
  if (faltan.length > 0) throw new Error(`No están publicados: ${faltan.join(', ')}.`);
  return cursos.map(({ evaluacion, modulos, banco, ...c }) => {
    if (evaluacion === null) throw new Error(`${c.codigo} no tiene evaluación final.`);
    return {
      ...c,
      evaluacion_id: evaluacion.id,
      lecciones: modulos.flatMap((m) => m.lecciones.map((l) => l.id)),
      preguntas: (banco?.preguntas ?? []).map(({ alternativas, ...p }) => ({
        ...p,
        alternativas: alternativas.map((a) => a.id),
        correctas: alternativas.filter((a) => a.es_correcta).map((a) => a.id),
        copia: alternativas,
      })),
    };
  });
}

/** RN-RUT-02: plazo de las rutas, y con él la fecha límite de cada matrícula. */
const PLAZO_DIAS = 60;

export async function asignarRuta(
  tx: ClienteTransaccion,
  rutaId: string,
  tipo: 'puesto' | 'usuario',
  objetivos: readonly string[],
): Promise<number> {
  let nuevas = 0;
  for (const objetivo_id of objetivos) {
    const donde = { ruta_id: rutaId, tipo, objetivo_id };
    if ((await tx.rutaAsignacion.count({ where: donde })) > 0) continue;
    await tx.rutaAsignacion.create({ data: { ...donde, plazo_dias: PLAZO_DIAS } });
    nuevas += 1;
  }
  return nuevas;
}

async function cargarAvances(
  tx: ClienteTransaccion,
  planes: ReadonlyMap<string, PlanCargado>,
  hoy: Date,
  r: ResumenDemoMarcas,
): Promise<void> {
  const cursos = await leerCursos(tx);
  for (const def of EMPRESAS_DEMO) {
    const plan = planDe(planes, def.razon_social);
    const rutas = await tx.ruta.findMany({
      where: { empresa_id: plan.id, estado: 'activa' },
      select: { id: true, nombre: true, cursos: { select: { curso_id: true } } },
    });
    const usuarios = await tx.usuario.findMany({
      where: { empresa_id: plan.id, nro_documento: { in: def.familias.flat().map((a) => a.dni) } },
      select: { id: true, nro_documento: true, matriculas: { select: { curso_id: true } } },
    });
    const usuarioDe = new Map(usuarios.map((u) => [u.nro_documento, u]));
    const cursosDe = (nombres: readonly string[]) =>
      new Set(
        rutas
          .filter((x) => nombres.includes(x.nombre))
          .flatMap((x) => x.cursos.map((c) => c.curso_id)),
      );
    const deTodos = cursosDe(def.rutas);
    const deFamilia = cursosDe([...def.rutas, RUTA_CON_NINOS]);

    for (const ruta of rutas) {
      if (def.rutas.includes(ruta.nombre)) {
        r.rutas_asignadas += await asignarRuta(tx, ruta.id, 'puesto', Object.values(plan.puestos));
      }
    }
    for (const familia of def.familias) {
      const conNinos = def.con_ninos.includes(familia[0]?.dni ?? '');
      const ids = familia.flatMap((a) => usuarioDe.get(a.dni)?.id ?? []);
      const ruta = rutas.find((x) => x.nombre === RUTA_CON_NINOS);
      if (conNinos && ruta !== undefined) {
        r.rutas_asignadas += await asignarRuta(tx, ruta.id, 'usuario', ids);
      }
      for (const a of familia) {
        const u = usuarioDe.get(a.dni);
        if (u === undefined) continue;
        for (const curso of cursos) {
          if (u.matriculas.some((m) => m.curso_id === curso.id)) continue;
          const en_ruta = (conNinos ? deFamilia : deTodos).has(curso.id);
          // Uno obligatorio no admite autoinscripción (RN-PRO-10).
          if (!en_ruta && curso.obligatorio) continue;
          const s = situacionDemo(a.dni, curso.codigo, { avance: def.avance, en_ruta });
          if (s === null) continue;
          await matricular(tx, plan, u.id, a, curso, s, en_ruta, hoy);
          r.matriculas += 1;
          if (s === 'aprobado') r.certificados += 1;
        }
      }
    }
  }
}

const RUTA_CON_NINOS = 'Mamá y bebé';

/** El de salud mental no se aprueba en los últimos días: no encabeza las listas que se muestran en vivo. */
const CURSO_SENSIBLE = 'ANIMO';
const DIAS_CURSO_SENSIBLE = 12;

/** Matrícula con sus lecciones repartidas en varias semanas, su evaluación y su certificado. */
export async function matricular(
  tx: ClienteTransaccion,
  plan: Pick<PlanCargado, 'id' | 'nota_minima'>,
  usuarioId: string,
  a: Pick<AfiliadoDemo, 'dni'>,
  curso: CursoDemo,
  situacion: Situacion,
  enRuta: boolean,
  hoy: Date,
  /** `aseguradora.clave`: pone el prefijo del certificado (RN-CER-03). */
  marca: string = MARCA_DEMO.clave,
): Promise<void> {
  const clave = `${a.dni}|${curso.codigo}`;
  const n = (dato: string) => azar(`${clave}|${dato}`);
  /** Hace `dias`, entre las 7 y las 21 h de Lima. */
  const hace = (dias: number, dato = 'hora') =>
    new Date(Date.parse(`${iso(hoy)}T12:00:00Z`) - dias * DIA + ((n(dato) % 14) * 60 + 7) * 60_000);

  const evaluado = situacion === 'aprobado' || situacion === 'desaprobado';
  const fijo = FIJOS[a.dni] !== undefined;
  // La mayoría de este mes y el anterior; unos pocos del año pasado, con el certificado por vencer.
  const porVencer = situacion === 'aprobado' && !fijo && n('antiguo') < 5;
  // Otros pocos ya vencieron y les toca repetirlo.
  const vencido =
    situacion === 'aprobado' &&
    !fijo &&
    !porVencer &&
    n('antiguo') < 9 &&
    curso.codigo !== CURSO_SENSIBLE;
  const fin =
    porVencer || vencido
      ? (vencido ? 375 : 340) + (n('fin') % 20)
      : (curso.codigo === CURSO_SENSIBLE ? DIAS_CURSO_SENSIBLE : 2) +
        Math.floor((n('fin') / 100) ** 1.4 * (fijo ? 30 : 80));
  // Días entre una lección y la siguiente.
  const paso = fijo ? 5 : 1 + (n('paso') % 3);
  const total = curso.lecciones.length;
  const hechas = evaluado
    ? total
    : situacion === 'en_curso'
      ? Math.max(1, Math.floor(total * (0.3 + (n('avance') % 50) / 100)))
      : 0;
  const ultima = evaluado ? fin + 1 : 1 + (n('inicio') % 9);
  const inicio = ultima + paso * Math.max(0, hechas - 1);
  const creado =
    situacion === 'no_iniciado'
      ? 4 + (n('creado') % (fijo ? 30 : 74))
      : inicio + 1 + (n('creado') % 6);
  const creado_en = hace(creado);

  const minima = Number(plan.nota_minima.toString());
  const intentosUsados = situacion === 'desaprobado' ? 3 : evaluado && n('intentos') < 25 ? 2 : 1;
  const nota =
    situacion === 'desaprobado'
      ? minima - 1 - (n('nota') % 3)
      : Math.min(20, minima + 1 + (n('nota') % (21 - minima)));

  const m = await tx.matricula.create({
    data: {
      empresa_id: plan.id,
      usuario_id: usuarioId,
      curso_id: curso.id,
      origen: enRuta ? 'ruta' : 'autoinscripcion',
      estado: vencido ? 'vencido' : situacion,
      avance_pct: Math.round((hechas * 100) / total),
      nota_minima: plan.nota_minima.toString(),
      version_curso: curso.version,
      creado_en,
      ...(enRuta
        ? {
            fecha_limite: new Date(
              `${iso(new Date(creado_en.getTime() + PLAZO_DIAS * DIA))}T00:00:00Z`,
            ),
          }
        : {}),
      ...(hechas === 0 ? {} : { iniciado_en: hace(inicio) }),
      ...(evaluado
        ? { completado_en: hace(ultima), nota_final: nota, intentos_usados: intentosUsados }
        : {}),
    },
    select: { id: true },
  });
  await tx.progresoLeccion.createMany({
    data: curso.lecciones.slice(0, hechas).map((leccion_id, i) => ({
      matricula_id: m.id,
      leccion_id,
      estado: 'completada' as const,
      pct_visto: 100,
      completada_en: hace(ultima + paso * (hechas - 1 - i)),
    })),
  });
  if (!evaluado) return;
  const { intentos, respuestas } = armarIntentos({
    clave,
    preguntas: curso.preguntas,
    evaluacion_id: curso.evaluacion_id,
    matricula_id: m.id,
    notas: notasDeIntentos(nota, intentosUsados),
    nota_minima: minima,
    evaluado: hace(fin),
  });
  await tx.intento.createMany({ data: intentos });
  await tx.respuestaIntento.createMany({ data: respuestas });
  if (situacion !== 'aprobado') return;

  const emitido = iso(hace(fin));
  const vence = sumarMeses(emitido, 12);
  const codigo = codigoSemilla(
    a.dni,
    curso.codigo,
    emitido.slice(0, 4),
    marcaPorClave(marca).prefijoCertificado,
  );
  await tx.certificado.create({
    data: {
      empresa_id: plan.id,
      matricula_id: m.id,
      usuario_id: usuarioId,
      curso_id: curso.id,
      codigo,
      nota,
      emitido_en: new Date(`${emitido}T00:00:00Z`),
      vence_en: new Date(`${vence}T00:00:00Z`),
      estado: vencido ? 'vencido' : porVencer ? 'por_vencer' : 'vigente',
      pdf_key: `certificados/semilla/${codigo}.pdf`,
      hash_verificacion: createHash('sha256')
        .update(`${codigo}|${a.dni}|${curso.codigo}|${nota}|${emitido}|${vence}`)
        .digest('hex'),
    },
  });
}

/** RN-LOG-04: los puntos que el trabajo de los lunes habría dado por cada semana seguida ya cerrada. */
export async function cargarRachas(
  tx: ClienteTransaccion,
  planes: readonly { id: string }[],
  hoy: Date,
): Promise<number> {
  const hechas = await tx.progresoLeccion.findMany({
    where: { estado: 'completada', matricula: { empresa_id: { in: planes.map((x) => x.id) } } },
    select: { completada_en: true, matricula: { select: { usuario_id: true } } },
  });
  const semanas = new Map<string, Set<string>>();
  for (const h of hechas) {
    if (h.completada_en === null) continue;
    const suyas = semanas.get(h.matricula.usuario_id) ?? new Set<string>();
    semanas.set(h.matricula.usuario_id, suyas.add(semanaDeLima(h.completada_en)));
  }
  const enCurso = semanaDeLima(hoy);
  const data = [...semanas].flatMap(([usuario_id, activas]) =>
    [...activas]
      .filter((s) => s < enCurso && semanasSeguidas(activas, s) >= RACHA_MINIMA_PAGADA)
      .map((s) => ({
        usuario_id,
        puntos: PUNTOS_POR_MOTIVO.racha,
        motivo: 'racha' as const,
        semana: new Date(`${s}T00:00:00Z`),
        // El lunes siguiente a las 00:15 de Lima.
        creado_en: new Date(Date.parse(`${s}T05:15:00Z`) + 7 * DIA),
      })),
  );
  return (await tx.registroPuntos.createMany({ data, skipDuplicates: true })).count;
}

/** Hablan del curso, no de la salud de quien escribe. */
const RESENAS: readonly string[] = [
  'Claro y corto. Lo terminé en dos ratos libres.',
  'Los ejemplos son de la vida diaria, por eso se entiende.',
  'Buen curso. Me gustaría que tenga un resumen para imprimir.',
  'Las preguntas del final ayudan a repasar.',
  'Lo recomendé en casa y ya lo están llevando.',
];

/** Una de cada tres personas que aprobaron deja su reseña; ninguna del curso sensible. */
export async function cargarResenas(
  tx: ClienteTransaccion,
  empresaId: string,
  codigos: readonly string[] = CURSOS_COMPLETOS.filter((c) => c !== CURSO_SENSIBLE),
  textos: readonly string[] = RESENAS,
): Promise<number> {
  const aprobados = await tx.matricula.findMany({
    where: {
      empresa_id: empresaId,
      estado: 'aprobado',
      curso: { codigo: { in: [...codigos] } },
    },
    select: {
      usuario_id: true,
      curso_id: true,
      completado_en: true,
      curso: { select: { codigo: true } },
      usuario: { select: { nro_documento: true } },
    },
  });
  const datos = aprobados.flatMap((m) => {
    const n = (dato: string) => azar(`${m.usuario.nro_documento}|${m.curso.codigo}|resena|${dato}`);
    if (m.completado_en === null || n('escribe') >= 35) return [];
    const creado_en = new Date(m.completado_en.getTime() + DIA);
    return [
      {
        usuario_id: m.usuario_id,
        curso_id: m.curso_id,
        estrellas: n('estrellas') < 60 ? 5 : n('estrellas') < 92 ? 4 : 3,
        comentario: textos[n('texto') % 8] ?? null,
        estado: 'publicada' as const,
        creado_en,
        actualizado_en: creado_en,
      },
    ];
  });
  return (await tx.resenaCurso.createMany({ data: datos, skipDuplicates: true })).count;
}
