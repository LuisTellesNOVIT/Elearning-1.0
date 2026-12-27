// Segunda marca en la misma base para las demostraciones (T-172 #625): la aseguradora de salud, sus
// planes, su equipo y sus afiliados. Solo agrega: lo que ya existe no se toca, así que se puede repetir.
// Los avances y las rutas necesitan los cursos de salud (T-174): si aún no están, los omite y otra corrida
// los completa.
//
// No genera ningún envío. Escribe directo en las tablas, sin pasar por los servicios que avisan, y deja
// apagados con `plantilla_ajuste`, `automatizacion`, `repaso_config` y `practica_config` los correos que
// saldrían después por las tareas programadas. Los encienden desde la consola quienes gestionan la marca.
import {
  CATALOGO_CORREOS,
  CLAVE_MARCA_PREDETERMINADA,
  duenoDelAjuste,
  marcaPorClave,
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
  GESTION_DEMO,
  MARCA_DEMO,
  PLANES_DEMO,
} from './datos-demo-marcas.js';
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
function clavesValidas(c: ClavesDemo): { clave: string; pin: string } {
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
  const documentos = PLANES_DEMO.flatMap((x) => x.familias.flat()).map((a) => a.dni);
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
  /** Cursos completos que aún no están en la base: cárguelos y repita. */
  cursos_pendientes: string[];
}

/** Número fijo de 0 a 99 para cada dato: la demostración sale igual en cada carga. */
const azar = (clave: string): number =>
  createHash('sha256').update(`demo-marcas|${clave}`).digest().readUInt16BE(0) % 100;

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
    cursos_pendientes: [],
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

  // Cada curso general queda en su marca: si no, los de una se verían en la otra.
  const sinMarca = { empresa_id: null, aseguradora_id: null };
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
  for (const def of PLANES_DEMO) {
    const { plan, creado } = await cargarPlan(tx, marca.id, def.razon_social, def.sedes);
    planes.set(def.razon_social, plan);
    if (creado) r.planes_creados += 1;
  }

  r.cuentas_creadas = await cargarCuentas(tx, marca.id, planes, secretos, hoy);
  r.correos_apagados = await apagarCorreos(tx, marca.id, [...planes.values()]);
  await cargarAvances(tx, planes, hoy, r);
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
  razonSocial: string,
  nombresSede: readonly string[],
): Promise<{ plan: PlanCargado; creado: boolean }> {
  const seleccion = { id: true, nota_minima: true } as const;
  const existente = await tx.empresa.findFirst({
    where: { aseguradora_id: aseguradoraId, razon_social: razonSocial },
    select: seleccion,
  });
  // Un plan no tiene RUC, rubro ni póliza SCTR.
  const e =
    existente ??
    (await tx.empresa.create({
      data: {
        aseguradora_id: aseguradoraId,
        tipo: 'plan_salud',
        razon_social: razonSocial,
        origen: 'manual',
        estado: 'activa',
      },
      select: seleccion,
    }));
  const sedes: string[] = [];
  for (const nombre of nombresSede) {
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
      puestos: { titular: await puesto('Titular'), familiar: await puesto('Familiar') },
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
    ...PLANES_DEMO.flatMap((x) => x.familias.flat()).map((a) => a.dni),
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
    const sede = g.rol === 'supervisor' ? (plan?.sedes[0] ?? null) : null;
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

  for (const def of PLANES_DEMO) {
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
            pin_hash: await hashClave(pin),
            ultimo_acceso: new Date(hoy.getTime() - (azar(`${a.dni}|ingreso`) % 12) * DIA),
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
async function apagarCorreos(
  tx: ClienteTransaccion,
  aseguradoraId: string,
  planes: readonly PlanCargado[],
): Promise<number> {
  const { id: autor } = await tx.usuario.findFirstOrThrow({
    where: { aseguradora_id: aseguradoraId, nro_documento: GESTION_DEMO[0]?.dni ?? '' },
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

type Situacion = 'aprobado' | 'en_curso' | 'no_iniciado' | null;

/**
 * Cómo va cada afiliado en cada curso. Los tres primeros son fijos porque se muestran en vivo: la titular
 * con dos aprobados y uno a medias, su esposo a medias y su hija por empezar. Nulo = no inscrito.
 */
export function situacionDemo(dni: string, curso: string): Situacion {
  const fijos: Record<string, Partial<Record<string, Situacion>>> = {
    '61100001': { PRESIO: 'aprobado', CHEQ: 'aprobado', DIABET: 'en_curso', INFART: 'no_iniciado' },
    '61100002': { PRESIO: 'en_curso', DIABET: 'no_iniciado' },
    '61100003': { ANIMO: 'aprobado', PRESIO: 'no_iniciado' },
  };
  const fijo = fijos[dni];
  if (fijo !== undefined) return fijo[curso] ?? null;
  const n = azar(`${dni}|${curso}`);
  return n < 34 ? 'aprobado' : n < 54 ? 'en_curso' : n < 68 ? 'no_iniciado' : null;
}

async function cargarAvances(
  tx: ClienteTransaccion,
  planes: ReadonlyMap<string, PlanCargado>,
  hoy: Date,
  r: ResumenDemoMarcas,
): Promise<void> {
  const cursos = await tx.curso.findMany({
    where: {
      empresa_id: null,
      codigo: { in: [...CURSOS_COMPLETOS] },
      estado: 'publicado',
      eliminado_en: null,
    },
    select: {
      id: true,
      codigo: true,
      version: true,
      modulos: {
        orderBy: { orden: 'asc' },
        select: { lecciones: { orderBy: { orden: 'asc' }, select: { id: true } } },
      },
    },
  });
  r.cursos_pendientes = CURSOS_COMPLETOS.filter((c) => !cursos.some((x) => x.codigo === c));
  if (cursos.length === 0) return;

  for (const def of PLANES_DEMO) {
    const plan = planDe(planes, def.razon_social);
    const rutas = await tx.ruta.findMany({
      where: { empresa_id: plan.id, nombre: { in: [...def.rutas] }, estado: 'activa' },
      select: { id: true, cursos: { select: { curso_id: true } } },
    });
    for (const ruta of rutas) {
      for (const objetivo_id of Object.values(plan.puestos)) {
        const donde = { ruta_id: ruta.id, tipo: 'puesto', objetivo_id } as const;
        if ((await tx.rutaAsignacion.count({ where: donde })) > 0) continue;
        await tx.rutaAsignacion.create({ data: donde });
        r.rutas_asignadas += 1;
      }
    }
    const deRuta = new Set(rutas.flatMap((x) => x.cursos.map((c) => c.curso_id)));
    const afiliados = def.familias.flat();
    const usuarios = await tx.usuario.findMany({
      where: { empresa_id: plan.id, nro_documento: { in: afiliados.map((a) => a.dni) } },
      select: { id: true, nro_documento: true, matriculas: { select: { curso_id: true } } },
    });
    for (const a of afiliados) {
      const u = usuarios.find((x) => x.nro_documento === a.dni);
      if (u === undefined) continue;
      for (const curso of cursos) {
        if (u.matriculas.some((m) => m.curso_id === curso.id)) continue;
        const enRuta = deRuta.has(curso.id);
        // Quien tiene la ruta tiene todos sus cursos (RN-RUT-02).
        const s = situacionDemo(a.dni, curso.codigo) ?? (enRuta ? 'no_iniciado' : null);
        if (s === null) continue;
        const certificado = await matricular(tx, plan, u.id, a, curso, s, enRuta, hoy);
        r.matriculas += 1;
        if (certificado) r.certificados += 1;
      }
    }
  }
}

/** Matrícula sin fecha límite (no hay aviso de vencimiento) y con lo que ya avanzó. */
async function matricular(
  tx: ClienteTransaccion,
  plan: PlanCargado,
  usuarioId: string,
  a: AfiliadoDemo,
  curso: {
    id: string;
    codigo: string;
    version: number;
    modulos: { lecciones: { id: string }[] }[];
  },
  situacion: Exclude<Situacion, null>,
  enRuta: boolean,
  hoy: Date,
): Promise<boolean> {
  const clave = `${a.dni}|${curso.codigo}`;
  const hace = (dias: number) => new Date(hoy.getTime() - dias * DIA);
  // Emitidos en los últimos 60 días: ninguno está por vencer.
  const fin = 3 + (azar(`${clave}|fin`) % 57);
  const nota = 15 + (azar(`${clave}|nota`) % 6);
  const lecciones = curso.modulos.flatMap((m) => m.lecciones);
  const hechas =
    situacion === 'aprobado'
      ? lecciones.length
      : situacion === 'en_curso'
        ? Math.max(1, Math.floor(lecciones.length * (0.3 + (azar(`${clave}|avance`) % 50) / 100)))
        : 0;
  const inicio = situacion === 'aprobado' ? fin + 4 : 2 + (azar(`${clave}|inicio`) % 6);
  const aprobado = situacion === 'aprobado';
  const m = await tx.matricula.create({
    data: {
      empresa_id: plan.id,
      usuario_id: usuarioId,
      curso_id: curso.id,
      origen: enRuta ? 'ruta' : 'autoinscripcion',
      estado: situacion,
      avance_pct:
        lecciones.length === 0
          ? aprobado
            ? 100
            : 0
          : Math.round((hechas * 100) / lecciones.length),
      nota_minima: plan.nota_minima.toString(),
      version_curso: curso.version,
      creado_en: hace(inicio + 1),
      ...(situacion === 'no_iniciado' ? {} : { iniciado_en: hace(inicio) }),
      ...(aprobado ? { completado_en: hace(fin), nota_final: nota, intentos_usados: 1 } : {}),
    },
    select: { id: true },
  });
  if (hechas > 0) {
    await tx.progresoLeccion.createMany({
      data: lecciones.slice(0, hechas).map((l) => ({
        matricula_id: m.id,
        leccion_id: l.id,
        estado: 'completada' as const,
        pct_visto: 100,
        completada_en: hace(aprobado ? fin : 1),
      })),
    });
  }
  if (!aprobado) return false;
  const emitido = iso(hace(fin));
  const vence = sumarMeses(emitido, 12);
  const codigo = codigoSemilla(
    a.dni,
    curso.codigo,
    emitido.slice(0, 4),
    marcaPorClave(MARCA_DEMO.clave).prefijoCertificado,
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
      estado: 'vigente',
      pdf_key: `certificados/semilla/${codigo}.pdf`,
      hash_verificacion: createHash('sha256')
        .update(`${codigo}|${a.dni}|${curso.codigo}|${nota}|${emitido}|${vence}`)
        .digest('hex'),
    },
  });
  return true;
}
