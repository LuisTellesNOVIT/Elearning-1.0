// Tercera marca de las demostraciones (T-180 #636): Grandia, una EPS con los mismos cursos de FeSeguros.
// Comparte los cursos por tipo de aseguradora (T-178 #634) y copia las rutas de la empresa de demostración
// de FeSeguros. Solo agrega: lo que ya existe no se toca, así que se puede repetir. De las otras marcas
// solo cambia con quién se comparten los cursos.
//
// No genera ningún envío: escribe directo en las tablas y deja apagados los correos de la marca.
import { CLAVE_MARCA_PREDETERMINADA, urlEnlace } from '@novit/reglas';
import { EMPRESA } from './datos-etapa-0.js';
import {
  AVANCE_TRABAJADOR_DEMO,
  COMUNIDADES_GRANDIA,
  correoTrabajador,
  EMPRESAS_GRANDIA,
  type EmpresaGrandia,
  ENCUESTA_GRANDIA,
  GESTION_GRANDIA,
  GRANDIA_DEMO,
  LEADS_GRANDIA,
  RESENAS_GRANDIA,
  SOLICITUDES_GRANDIA,
  TRABAJADOR_DEMO,
  type TrabajadorGrandia,
} from './datos-demo-grandia.js';
import { CODIGOS_MARCA_DEMO } from './datos-demo-marcas.js';
import { cargarComunidadesDemo } from './semilla-demo-comunidades.js';
import { cargarEncuestaDemo } from './semilla-demo-encuestas.js';
import {
  apagarCorreos,
  asignarRuta,
  azar,
  cargarRachas,
  cargarResenas,
  type ClavesDemo,
  clavesValidas,
  diasSinEntrar,
  leerCursos,
  matricular,
  type Situacion,
} from './semilla-demo-marcas.js';
import { type ClienteTransaccion, hashClave } from './semilla.js';

const DIA = 24 * 60 * 60 * 1000;
const RUTA_DE_RESPALDO = 'Inducción operativa';

export interface ResumenDemoGrandia {
  marca: 'creada' | 'existente';
  cursos_compartidos: number;
  empresas_creadas: number;
  cuentas_creadas: number;
  rutas_creadas: number;
  rutas_asignadas: number;
  correos_apagados: number;
  matriculas: number;
  certificados: number;
  semanas_de_racha: number;
  comunidades: number;
  publicaciones: number;
  encuestas_enviadas: number;
  resenas: number;
  leads: number;
  solicitudes: number;
}

interface EmpresaCargada {
  id: string;
  nota_minima: { toString(): string };
  sedes: string[];
  puestos: string[];
  /** El área de cada puesto, en el mismo orden. */
  areas: string[];
  poliza_id: string;
  enlace_id: string;
}

/** Quien ya activó su cuenta. El trabajador que se muestra en vivo, siempre. */
export const activado = (e: EmpresaGrandia, t: TrabajadorGrandia): boolean =>
  t.dni === TRABAJADOR_DEMO.dni || azar(`${t.dni}|activado`) < e.activados;

/** El día de hace `dias`, sin hora. */
const diaHace = (hoy: Date, dias: number): Date =>
  new Date(`${new Date(hoy.getTime() - dias * DIA).toISOString().slice(0, 10)}T00:00:00Z`);

/** Debe correr dentro de una transacción, como dueño de las tablas. */
export async function cargarDemoGrandia(
  tx: ClienteTransaccion,
  hoy: Date,
  secretos: ClavesDemo,
): Promise<ResumenDemoGrandia> {
  const r: ResumenDemoGrandia = {
    marca: 'existente',
    cursos_compartidos: 0,
    empresas_creadas: 0,
    cuentas_creadas: 0,
    rutas_creadas: 0,
    rutas_asignadas: 0,
    correos_apagados: 0,
    matriculas: 0,
    certificados: 0,
    semanas_de_racha: 0,
    comunidades: 0,
    publicaciones: 0,
    encuestas_enviadas: 0,
    resenas: 0,
    leads: 0,
    solicitudes: 0,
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

  // Los cursos de prevención dejan de ser solo de FeSeguros y pasan a ser de todas las de su tipo.
  r.cursos_compartidos = (
    await tx.curso.updateMany({
      where: {
        empresa_id: null,
        aseguradora_tipo: null,
        codigo: { notIn: [...CODIGOS_MARCA_DEMO] },
        OR: [{ aseguradora_id: predeterminada.id }, { aseguradora_id: null }],
      },
      data: { aseguradora_id: null, aseguradora_tipo: GRANDIA_DEMO.tipo },
    })
  ).count;

  let marca = await tx.aseguradora.findUnique({
    where: { clave: GRANDIA_DEMO.clave },
    select: { id: true },
  });
  if (marca === null) {
    const base = await tx.curso.findFirst({
      where: { codigo: 'SST', empresa_id: null, estado: 'publicado' },
      select: { id: true },
    });
    marca = await tx.aseguradora.create({
      data: { ...GRANDIA_DEMO, estado: 'activa', curso_base_id: base?.id ?? null },
      select: { id: true },
    });
    r.marca = 'creada';
  }

  const empresas: { def: EmpresaGrandia; e: EmpresaCargada }[] = [];
  for (const def of EMPRESAS_GRANDIA) {
    const { creada, ...e } = await cargarEmpresa(tx, marca.id, def, hoy);
    if (creada) r.empresas_creadas += 1;
    empresas.push({ def, e });
    r.rutas_creadas += await copiarRutas(tx, e.id);
  }
  r.cuentas_creadas = await cargarCuentas(tx, marca.id, empresas, secretos, hoy);
  const administrador = GESTION_GRANDIA[0]?.dni ?? '';
  r.correos_apagados = await apagarCorreos(
    tx,
    marca.id,
    empresas.map((x) => x.e),
    administrador,
  );
  for (const { def, e } of empresas) await cargarAvances(tx, def, e, hoy, r);
  r.semanas_de_racha = await cargarRachas(
    tx,
    empresas.map((x) => x.e),
    hoy,
  );
  for (const { def, e } of empresas) {
    const hecho = await cargarComunidadesDemo(tx, e.id, def, hoy, COMUNIDADES_GRANDIA);
    r.comunidades += hecho.comunidades;
    r.publicaciones += hecho.publicaciones;
    r.encuestas_enviadas += (await cargarEncuestaDemo(tx, e.id, hoy, ENCUESTA_GRANDIA)).envios;
    const cursos = await tx.curso.findMany({
      where: { empresa_id: null, matriculas: { some: { empresa_id: e.id } } },
      select: { codigo: true },
    });
    r.resenas += await cargarResenas(
      tx,
      e.id,
      cursos.map((c) => c.codigo),
      RESENAS_GRANDIA,
    );
  }
  await cargarBandejas(tx, marca.id, empresas, hoy, r);
  return r;
}

async function cargarEmpresa(
  tx: ClienteTransaccion,
  aseguradoraId: string,
  def: EmpresaGrandia,
  hoy: Date,
): Promise<EmpresaCargada & { creada: boolean }> {
  const seleccion = { id: true, nota_minima: true } as const;
  const existente = await tx.empresa.findFirst({
    where: { aseguradora_id: aseguradoraId, ruc: def.ruc },
    select: seleccion,
  });
  const e =
    existente ??
    (await tx.empresa.create({
      data: {
        aseguradora_id: aseguradoraId,
        tipo: 'cliente',
        razon_social: def.razon_social,
        ruc: def.ruc,
        rubro: def.rubro,
        nro_poliza_sctr: def.poliza.numero,
        origen: 'emifast',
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
  const puestos: string[] = [];
  const areas: string[] = [];
  for (const { nombre, nivel, alto_riesgo, area } of def.puestos) {
    const deArea = { empresa_id: e.id, nombre: area };
    const a =
      (await tx.area.findFirst({ where: deArea, select: { id: true } })) ??
      (await tx.area.create({ data: deArea, select: { id: true } }));
    areas.push(a.id);
    const p =
      (await tx.puesto.findFirst({ where: { empresa_id: e.id, nombre }, select: { id: true } })) ??
      (await tx.puesto.create({
        data: { empresa_id: e.id, nombre, nivel, alto_riesgo },
        select: { id: true },
      }));
    puestos.push(p.id);
  }
  const desde = diaHace(hoy, 100);
  const poliza = await tx.polizaSctr.upsert({
    where: { numero: def.poliza.numero },
    create: {
      empresa_id: e.id,
      numero: def.poliza.numero,
      emitida_en: desde,
      vigencia_desde: desde,
      vigencia_hasta: new Date(desde.getTime() + 365 * DIA),
      estado: 'vigente',
      trabajadores_planilla: def.trabajadores.length,
    },
    update: {},
    select: { id: true },
  });
  // El QR y el afiche se generan la primera vez que alguien los pide.
  const enlace = await tx.enlaceActivacion.upsert({
    where: { empresa_id: e.id },
    create: {
      empresa_id: e.id,
      poliza_id: poliza.id,
      codigo: def.poliza.codigo,
      url: urlEnlace(def.poliza.codigo, GRANDIA_DEMO.clave),
      qr_png_key: `activacion/${def.poliza.codigo}/qr.png`,
      activo: true,
      escaneos: def.trabajadores.length + 11,
    },
    update: {},
    select: { id: true },
  });
  return {
    ...e,
    sedes,
    puestos,
    areas,
    poliza_id: poliza.id,
    enlace_id: enlace.id,
    creada: existente === null,
  };
}

/** Las mismas rutas de la empresa de demostración de FeSeguros, con su orden y sus prerrequisitos. */
async function copiarRutas(tx: ClienteTransaccion, empresaId: string): Promise<number> {
  const rutas = await tx.ruta.findMany({
    where: { empresa: { ruc: EMPRESA.ruc }, estado: 'activa' },
    orderBy: { nombre: 'asc' },
    select: {
      nombre: true,
      descripcion: true,
      cursos: {
        where: { curso: { empresa_id: null } },
        orderBy: { orden: 'asc' },
        select: { curso_id: true, orden: true, prerrequisito_curso_id: true },
      },
    },
  });
  let creadas = 0;
  for (const { nombre, descripcion, cursos } of rutas) {
    if (cursos.length === 0) continue;
    if ((await tx.ruta.count({ where: { empresa_id: empresaId, nombre } })) > 0) continue;
    await tx.ruta.create({
      data: {
        empresa_id: empresaId,
        nombre,
        descripcion,
        estado: 'activa',
        cursos: { create: cursos },
      },
    });
    creadas += 1;
  }
  return creadas;
}

async function cargarCuentas(
  tx: ClienteTransaccion,
  aseguradoraId: string,
  empresas: readonly { def: EmpresaGrandia; e: EmpresaCargada }[],
  secretos: ClavesDemo,
  hoy: Date,
): Promise<number> {
  const deTrabajadores = EMPRESAS_GRANDIA.flatMap((x) => x.trabajadores).map((t) => t.dni);
  const documentos = [...GESTION_GRANDIA.map((g) => g.dni), ...deTrabajadores];
  const filas = await tx.usuario.findMany({
    where: { nro_documento: { in: documentos } },
    select: {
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
  const existentes = new Set(filas.map((u) => u.nro_documento));
  if (documentos.every((dni) => existentes.has(dni))) return 0;

  const { clave, pin } = clavesValidas(secretos, deTrabajadores);
  const roles = new Map(
    (await tx.rol.findMany({ where: { empresa_id: null }, select: { id: true, clave: true } })).map(
      (x) => [x.clave, x.id],
    ),
  );
  const rol = (c: string): string => {
    const id = roles.get(c);
    if (id === undefined) throw new Error(`Falta el rol ${c}.`);
    return id;
  };
  const activa = {
    estado: 'activo',
    correo_verificado_en: hoy,
    privacidad_aceptada_en: hoy,
  } as const;
  let creadas = 0;
  for (const g of GESTION_GRANDIA) {
    if (existentes.has(g.dni)) continue;
    const e = g.empresa === null ? null : (empresas[g.empresa]?.e ?? null);
    const sede_id = g.sede === undefined ? null : (e?.sedes[g.sede] ?? null);
    await tx.usuario.create({
      data: {
        ...activa,
        tipo_documento: 'dni',
        origen: 'manual',
        debe_cambiar_password: false,
        empresa_id: e?.id ?? null,
        aseguradora_id: e === null ? aseguradoraId : null,
        sede_id,
        nro_documento: g.dni,
        nombres: g.nombres,
        apellido_paterno: g.paterno,
        apellido_materno: g.materno,
        email: g.email,
        password_hash: await hashClave(clave),
        roles: { create: { rol_id: rol(g.rol), sede_id } },
      },
    });
    creadas += 1;
  }
  for (const { def, e } of empresas) {
    for (const t of def.trabajadores) {
      if (existentes.has(t.dni)) continue;
      const listo = activado(def, t);
      const n = azar(`${t.dni}|canal`);
      const cuando = new Date(hoy.getTime() - (81 + (n % 14)) * DIA);
      const u = await tx.usuario.create({
        data: {
          tipo_documento: 'dni',
          origen: 'emifast',
          debe_cambiar_password: false,
          empresa_id: e.id,
          sede_id: e.sedes[t.sede] ?? null,
          area_id: e.areas[t.puesto] ?? null,
          puesto_id: e.puestos[t.puesto] ?? null,
          nro_documento: t.dni,
          nombres: t.nombres,
          apellido_paterno: t.paterno,
          apellido_materno: t.materno,
          // Quien no se activó está solo en la planilla: sin correo, PIN ni ingresos (RN-ACT-01).
          ...(listo
            ? {
                ...activa,
                email: correoTrabajador(t),
                pin_hash: await hashClave(pin),
                ultimo_acceso: new Date(hoy.getTime() - diasSinEntrar(t.dni) * DIA),
              }
            : { estado: 'pre_matriculado' as const }),
          roles: { create: { rol_id: rol('trabajador') } },
        },
        select: { id: true },
      });
      await tx.planillaTrabajador.create({
        data: {
          poliza_id: e.poliza_id,
          usuario_id: u.id,
          alta_en: diaHace(hoy, 100),
        },
      });
      if (listo) {
        await tx.activacion.create({
          data: {
            usuario_id: u.id,
            enlace_id: e.enlace_id,
            canal_origen: n < 52 ? 'qr_constancia' : n < 80 ? 'enlace_empresa' : 'afiche',
            paso: 'completada',
            completada_en: cuando,
            creado_en: cuando,
          },
        });
      }
      creadas += 1;
    }
  }
  return creadas;
}

/** Cómo va cada trabajador en cada curso de sus rutas: hay quien avanza con todo y quien se atrasa. */
function situacionDe(def: EmpresaGrandia, t: TrabajadorGrandia, curso: string): Situacion {
  if (t.dni === TRABAJADOR_DEMO.dni) return AVANCE_TRABAJADOR_DEMO[curso] ?? 'no_iniciado';
  if (!activado(def, t)) return 'no_iniciado';
  const n = azar(`${t.dni}|${curso}`);
  const constancia = azar(`${t.dni}|constancia`);
  const aprobado = def.avance.aprobado + (constancia < 25 ? -40 : constancia < 50 ? -5 : 15);
  if (n < aprobado) return 'aprobado';
  if (n < aprobado + def.avance.en_curso) return 'en_curso';
  if (n < aprobado + def.avance.en_curso + def.avance.desaprobado) return 'desaprobado';
  return 'no_iniciado';
}

async function cargarAvances(
  tx: ClienteTransaccion,
  def: EmpresaGrandia,
  e: EmpresaCargada,
  hoy: Date,
  r: ResumenDemoGrandia,
): Promise<void> {
  const rutas = await tx.ruta.findMany({
    where: { empresa_id: e.id, estado: 'activa' },
    select: { id: true, nombre: true, cursos: { select: { curso: { select: { codigo: true } } } } },
  });
  /** Las de su puesto; en una base que aún no las tiene, la de inducción. */
  const rutasDe = (puesto: number) => {
    const suyas = rutas.filter((x) => def.puestos[puesto]?.rutas.includes(x.nombre));
    return suyas.length > 0 ? suyas : rutas.filter((x) => x.nombre === RUTA_DE_RESPALDO);
  };
  for (const [i, puestoId] of e.puestos.entries()) {
    for (const ruta of rutasDe(i)) {
      r.rutas_asignadas += await asignarRuta(tx, ruta.id, 'puesto', [puestoId]);
    }
  }
  const codigos = [
    ...new Set(
      e.puestos.flatMap((_, i) => rutasDe(i).flatMap((x) => x.cursos.map((c) => c.curso.codigo))),
    ),
  ];
  const cursos = await leerCursos(tx, codigos);
  const usuarios = new Map(
    (
      await tx.usuario.findMany({
        where: { empresa_id: e.id, nro_documento: { in: def.trabajadores.map((t) => t.dni) } },
        select: { id: true, nro_documento: true, matriculas: { select: { curso_id: true } } },
      })
    ).map((u) => [u.nro_documento, u]),
  );
  for (const t of def.trabajadores) {
    const u = usuarios.get(t.dni);
    if (u === undefined) continue;
    const suyos = new Set(rutasDe(t.puesto).flatMap((x) => x.cursos.map((c) => c.curso.codigo)));
    for (const curso of cursos) {
      if (!suyos.has(curso.codigo)) continue;
      if (u.matriculas.some((m) => m.curso_id === curso.id)) continue;
      const s = situacionDe(def, t, curso.codigo);
      await matricular(tx, e, u.id, t, curso, s, true, hoy, GRANDIA_DEMO.clave);
      r.matriculas += 1;
      if (s === 'aprobado') r.certificados += 1;
    }
  }
}

/** Leads de la landing y solicitudes de acceso: las dos bandejas que atiende la marca y la empresa. */
async function cargarBandejas(
  tx: ClienteTransaccion,
  aseguradoraId: string,
  empresas: readonly { e: EmpresaCargada }[],
  hoy: Date,
  r: ResumenDemoGrandia,
): Promise<void> {
  const { id: asesor } = await tx.usuario.findFirstOrThrow({
    where: { aseguradora_id: aseguradoraId, nro_documento: GESTION_GRANDIA[0]?.dni ?? '' },
    select: { id: true },
  });
  const hace = (dias: number) => new Date(hoy.getTime() - dias * DIA);
  for (const [i, l] of LEADS_GRANDIA.entries()) {
    const email = `${l.usuario}@${GRANDIA_DEMO.dominio}`;
    if ((await tx.lead.count({ where: { aseguradora_id: aseguradoraId, email } })) > 0) continue;
    await tx.lead.create({
      data: {
        aseguradora_id: aseguradoraId,
        empresa_nombre: l.empresa_nombre,
        contacto_nombre: l.contacto_nombre,
        cargo: l.cargo,
        email,
        celular: `90000090${String(i)}`,
        rango_trabajadores: l.rango_trabajadores,
        mensaje: l.mensaje,
        acepta_privacidad: true,
        estado: l.estado,
        asesor_id: l.estado === 'nuevo' ? null : asesor,
        motivo_descarte: 'motivo' in l ? l.motivo : null,
        creado_en: hace(l.dias),
        ...('nota' in l
          ? {
              notas: { create: { usuario_id: asesor, texto: l.nota, creado_en: hace(l.dias - 1) } },
            }
          : {}),
      },
    });
    r.leads += 1;
  }
  const obra = empresas[0]?.e;
  if (obra === undefined) return;
  for (const s of SOLICITUDES_GRANDIA) {
    const donde = { empresa_id: obra.id, nro_documento: s.dni };
    if ((await tx.solicitudAcceso.count({ where: donde })) > 0) continue;
    await tx.solicitudAcceso.create({
      data: {
        ...donde,
        enlace_id: obra.enlace_id,
        tipo_documento: 'dni',
        nombres: s.nombres,
        apellido_paterno: s.paterno,
        apellido_materno: s.materno,
        cargo: 'Operario',
        sede_id: obra.sedes[0] ?? '',
        correo: `solicitud.${s.dni}@${GRANDIA_DEMO.dominio}`,
        estado: 'pendiente',
        inclusion_sctr: 'no_aplica',
        creado_en: hace(s.dias),
      },
    });
    r.solicitudes += 1;
  }
}
