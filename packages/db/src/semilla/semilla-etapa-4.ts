// Carga de la semilla de la etapa 4 (issue #262, T-33). Requiere las de las etapas 0 a 3.
// Idempotente: cada fila se busca por su clave natural (empresa y nombre de la comunidad; comunidad,
// autor y texto de la publicación; publicación, autor y texto del comentario; los únicos de votos,
// reacciones, asistencias, lecturas, reportes y puntos; aseguradora y correo del lead; lead y texto de
// la nota). Las fechas de la comunidad se cuentan desde `ahora`: una segunda carga el mismo día deja
// la base igual y otro día solo corre las fechas.

import { type Prisma } from '../generado/client.js';
import { rangoTrabajadoresPrisma } from '../leads.js';
import { miembrosEsperados, cambiosDeMiembros, type PersonaParaMiembros } from '@novit/reglas';
import { ASEGURADORA, CUENTAS, EMPRESA } from './datos-etapa-0.js';
import {
  CARLOS_ASEGURADORA,
  COMUNIDADES,
  DNI,
  EMPRESA_CONVERTIDA,
  LEADS,
  PLANTILLAS_ETAPA_4,
  PLANTILLAS_HU_S01,
  PLANTILLAS_T79,
  PLANTILLAS_T135,
  PLANTILLAS_T143,
  PLANTILLAS_T160,
  PLANTILLAS_T170,
  PUBLICACIONES,
  type PublicacionSemilla,
} from './datos-etapa-4.js';
import { cargarPersona } from './semilla.js';

type Tx = Prisma.TransactionClient;
type Persona = keyof typeof DNI;

export interface ResumenSemillaEtapa4 {
  comunidades: number;
  miembros: number;
  publicaciones: number;
  comentarios: number;
  ocultas: number;
  puntos: number;
  leads: number;
  plantillas: number;
}

const DIA = 24 * 60 * 60 * 1000;

/** Inicio del día de Lima de `ahora` (05:00 UTC), base de las fechas de la semilla. */
export function inicioDiaLima(ahora: Date): Date {
  const lima = new Date(ahora.getTime() - 5 * 3_600_000);
  return new Date(Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate(), 5));
}

/** Hora del contenido: `dias` antes de hoy, a las 09:00 de Lima más `minutos`. */
const haceDias = (hoy: Date, dias: number, minutos = 0): Date =>
  new Date(hoy.getTime() - dias * DIA + (4 * 60 + minutos) * 60_000);

export async function cargarSemillaEtapa4(
  tx: Tx,
  ahora: Date = new Date(),
): Promise<ResumenSemillaEtapa4> {
  const hoy = inicioDiaLima(ahora);
  const aseguradora = await tx.aseguradora.findUniqueOrThrow({
    where: { ruc: ASEGURADORA.ruc },
    select: { id: true },
  });
  const empresa = await tx.empresa.findUniqueOrThrow({
    where: { ruc: EMPRESA.ruc },
    select: { id: true },
  });

  const usuarios = await tx.usuario.findMany({
    where: { empresa_id: empresa.id, nro_documento: { in: Object.values(DNI) } },
    select: { id: true, nro_documento: true },
  });
  const porDni = new Map(usuarios.map((u) => [u.nro_documento, u.id]));
  const id = (p: Persona): string => {
    const valor = porDni.get(DNI[p]);
    if (valor === undefined) throw new Error(`Falta en la semilla el documento ${DNI[p]} (${p}).`);
    return valor;
  };

  const comunidades = await cargarComunidades(tx, empresa.id, id);
  const contenido = await cargarContenido(tx, comunidades, id, hoy);
  // RN-LOG-07: puntos de lo ya hecho (lecciones y cursos de la semilla), idempotente. Las semillas
  // de las etapas 1 y 2 rehacen el avance y las matrículas con ids nuevos: antes se quitan los puntos
  // cuya lección o matrícula ya no existe, para que una segunda carga no los duplique.
  await tx.$executeRawUnsafe(`
    DELETE FROM registro_puntos rp
    WHERE (rp.motivo = 'leccion' AND NOT EXISTS (SELECT 1 FROM progreso_leccion pl WHERE pl.id = rp.referencia_id))
       OR (rp.motivo = 'curso_aprobado' AND NOT EXISTS (SELECT 1 FROM matricula m WHERE m.id = rp.referencia_id))`);
  await tx.$executeRawUnsafe('SELECT logros_retroactivo()');
  const puntos = await tx.registroPuntos.count({
    where: { usuario: { empresa_id: empresa.id } },
  });
  const asesores = await cargarAsesores(tx, aseguradora.id);
  const leads = await cargarLeads(tx, aseguradora.id, empresa.id, asesores, hoy);
  const plantillas = await cargarPlantillas(tx);
  const miembros = await tx.miembroComunidad.count({
    where: { comunidad_id: { in: [...comunidades.values()] } },
  });
  return {
    comunidades: comunidades.size,
    miembros,
    ...contenido,
    puntos,
    leads,
    plantillas,
  };
}

/** Las 5 comunidades con sus miembros según RN-COM-09 y la moderadora (decisión #113). */
async function cargarComunidades(
  tx: Tx,
  empresaId: string,
  id: (p: Persona) => string,
): Promise<Map<string, string>> {
  const sedes = new Map(
    (
      await tx.sede.findMany({
        where: { empresa_id: empresaId },
        select: { id: true, nombre: true },
      })
    ).map((s) => [s.nombre, s.id]),
  );
  const cursos = new Map(
    (
      await tx.curso.findMany({ where: { empresa_id: null }, select: { id: true, codigo: true } })
    ).map((c) => [c.codigo, c.id]),
  );
  const filas = await tx.usuario.findMany({
    where: { empresa_id: empresaId, eliminado_en: null },
    select: {
      id: true,
      estado: true,
      sede_id: true,
      nro_documento: true,
      roles: { select: { rol: { select: { clave: true } } } },
      matriculas: { where: { estado: { not: 'cerrado' } }, select: { curso_id: true } },
    },
    orderBy: { nro_documento: 'asc' },
  });
  const personas: PersonaParaMiembros[] = filas.map((u) => ({
    id: u.id,
    estado: u.estado,
    sede_id: u.sede_id,
    es_admin_empresa: u.roles.some((r) => r.rol.clave === 'admin_empresa'),
    cursos: u.matriculas.map((m) => m.curso_id),
  }));

  const resultado = new Map<string, string>();
  for (const c of COMUNIDADES) {
    const sede_id = c.sede === undefined ? null : (sedes.get(c.sede) ?? null);
    const curso_id = c.curso === undefined ? null : (cursos.get(c.curso) ?? null);
    if (
      (c.sede !== undefined && sede_id === null) ||
      (c.curso !== undefined && curso_id === null)
    ) {
      throw new Error(`Falta la sede o el curso de la comunidad «${c.nombre}».`);
    }
    const datos = {
      descripcion: c.descripcion,
      tipo: c.tipo,
      abierta: c.abierta,
      sede_id,
      curso_id,
      estado: 'activa' as const,
      archivada_en: null,
    };
    const existente = await tx.comunidad.findFirst({
      where: { empresa_id: empresaId, nombre: c.nombre },
      select: { id: true },
    });
    const comunidad =
      existente === null
        ? await tx.comunidad.create({
            data: { empresa_id: empresaId, nombre: c.nombre, ...datos },
            select: { id: true },
          })
        : await tx.comunidad.update({
            where: { id: existente.id },
            data: datos,
            select: { id: true },
          });
    resultado.set(c.nombre, comunidad.id);

    const esperados =
      miembrosEsperados({ ...datos, sede_id, curso_id }, personas) ??
      (c.miembros ?? []).map((p) => id(p));
    const actuales = await tx.miembroComunidad.findMany({
      where: { comunidad_id: comunidad.id },
      select: { usuario_id: true },
    });
    const { agregar, quitar } = cambiosDeMiembros(
      actuales.map((m) => m.usuario_id),
      esperados,
    );
    await tx.miembroComunidad.deleteMany({
      where: { comunidad_id: comunidad.id, usuario_id: { in: quitar } },
    });
    await tx.miembroComunidad.createMany({
      data: agregar.map((usuario_id) => ({ comunidad_id: comunidad.id, usuario_id })),
    });
    const moderadores = (c.moderadores ?? []).map((p) => id(p));
    await tx.miembroComunidad.updateMany({
      where: { comunidad_id: comunidad.id },
      data: { rol: 'miembro' },
    });
    if (moderadores.length > 0) {
      await tx.miembroComunidad.updateMany({
        where: { comunidad_id: comunidad.id, usuario_id: { in: moderadores } },
        data: { rol: 'moderador' },
      });
    }
  }
  return resultado;
}

async function cargarContenido(
  tx: Tx,
  comunidades: Map<string, string>,
  id: (p: Persona) => string,
  hoy: Date,
): Promise<{ publicaciones: number; comentarios: number; ocultas: number }> {
  let comentarios = 0;
  let ocultas = 0;
  for (const [i, p] of PUBLICACIONES.entries()) {
    const comunidadId = comunidades.get(p.comunidad);
    if (comunidadId === undefined) throw new Error(`Falta la comunidad «${p.comunidad}».`);
    const autor = p.autor === null ? await primerMiembro(tx, comunidadId) : id(p.autor);
    const publicacion = await cargarPublicacion(tx, comunidadId, autor, p, hoy, i);
    const porClave = new Map<string, string>();
    for (const [j, c] of (p.comentarios ?? []).entries()) {
      const datos = {
        estado: 'publicada' as const,
        eliminado_en: null,
        padre_id: null,
        creado_en: haceDias(hoy, c.dias, i + j + 30),
      };
      const existente = await tx.comentario.findFirst({
        where: { publicacion_id: publicacion, autor_id: id(c.autor), texto: c.texto },
        select: { id: true },
      });
      const comentario =
        existente === null
          ? await tx.comentario.create({
              data: {
                publicacion_id: publicacion,
                autor_id: id(c.autor),
                texto: c.texto,
                ...datos,
              },
              select: { id: true },
            })
          : await tx.comentario.update({
              where: { id: existente.id },
              data: datos,
              select: { id: true },
            });
      porClave.set(c.clave, comentario.id);
      await puntosDeComunidad(tx, id(c.autor), comentario.id, datos.creado_en);
      comentarios += 1;
    }
    const mejor =
      p.mejor_respuesta === undefined ? null : (porClave.get(p.mejor_respuesta) ?? null);
    await tx.publicacion.update({
      where: { id: publicacion },
      data: { resuelta: mejor !== null, mejor_respuesta_id: mejor },
    });
    await cargarInteracciones(tx, publicacion, p, id, hoy, i);
    if ((p.reportes ?? []).length > 0) ocultas += 1;
  }
  return { publicaciones: PUBLICACIONES.length, comentarios, ocultas };
}

/** Autor de la publicación de la comunidad de curso: el primer miembro por documento. */
async function primerMiembro(tx: Tx, comunidadId: string): Promise<string> {
  const m = await tx.miembroComunidad.findFirstOrThrow({
    where: { comunidad_id: comunidadId },
    orderBy: { usuario: { nro_documento: 'asc' } },
    select: { usuario_id: true },
  });
  return m.usuario_id;
}

async function cargarPublicacion(
  tx: Tx,
  comunidadId: string,
  autor: string,
  p: PublicacionSemilla,
  hoy: Date,
  orden: number,
): Promise<string> {
  const creado_en = haceDias(hoy, p.dias, orden);
  const oculta = (p.reportes ?? []).length >= 3;
  const datos = {
    tipo: p.tipo,
    imagen_key: p.imagen_key ?? null,
    opciones_encuesta: p.opciones === undefined ? undefined : [...p.opciones],
    cierra_en:
      p.cierra_en_dias === undefined
        ? null
        : new Date(hoy.getTime() + p.cierra_en_dias * DIA + 18 * 3_600_000),
    evento_fecha:
      p.evento_en_dias === undefined
        ? null
        : new Date(hoy.getTime() + p.evento_en_dias * DIA + 10 * 3_600_000),
    evento_lugar: p.evento_lugar ?? null,
    evento_cupos: p.evento_cupos ?? null,
    requiere_confirmacion: p.requiere_confirmacion ?? false,
    resuelta: false,
    mejor_respuesta_id: null,
    estado: oculta ? ('oculta' as const) : ('publicada' as const),
    eliminado_en: null,
    creado_en,
  };
  const existente = await tx.publicacion.findFirst({
    where: { comunidad_id: comunidadId, autor_id: autor, texto: p.texto },
    select: { id: true },
  });
  const fila =
    existente === null
      ? await tx.publicacion.create({
          data: { comunidad_id: comunidadId, autor_id: autor, texto: p.texto, ...datos },
          select: { id: true },
        })
      : await tx.publicacion.update({
          where: { id: existente.id },
          data: datos,
          select: { id: true },
        });
  if (!oculta) await puntosDeComunidad(tx, autor, fila.id, creado_en);
  return fila.id;
}

/** RN-LOG-02: +15 por publicación o comentario propio (no del admin de la empresa). */
export async function puntosDeComunidad(
  tx: Tx,
  usuarioId: string,
  referenciaId: string,
  creado_en: Date,
): Promise<void> {
  const admin = await tx.usuarioRol.count({
    where: { usuario_id: usuarioId, rol: { clave: 'admin_empresa' } },
  });
  if (admin > 0) return;
  const existente = await tx.registroPuntos.findFirst({
    where: { usuario_id: usuarioId, motivo: 'comunidad', referencia_id: referenciaId },
    select: { id: true },
  });
  if (existente === null) {
    await tx.registroPuntos.create({
      data: {
        usuario_id: usuarioId,
        puntos: 15,
        motivo: 'comunidad',
        referencia_id: referenciaId,
        creado_en,
      },
    });
  } else {
    await tx.registroPuntos.update({
      where: { id: existente.id },
      data: { puntos: 15, creado_en },
    });
  }
}

async function cargarInteracciones(
  tx: Tx,
  publicacion: string,
  p: PublicacionSemilla,
  id: (p: Persona) => string,
  hoy: Date,
  orden: number,
): Promise<void> {
  const cuando = (k: number) => haceDias(hoy, Math.max(0, p.dias - 1), orden + k + 60);
  for (const [k, persona] of (p.reacciones ?? []).entries()) {
    const usuario_id = id(persona);
    await tx.reaccion.upsert({
      where: { usuario_id_publicacion_id: { usuario_id, publicacion_id: publicacion } },
      create: { usuario_id, publicacion_id: publicacion, creado_en: cuando(k) },
      update: { creado_en: cuando(k) },
    });
  }
  for (const [k, [persona, opcion]] of (p.votos ?? []).entries()) {
    const usuario_id = id(persona);
    await tx.votoEncuesta.upsert({
      where: { publicacion_id_usuario_id: { publicacion_id: publicacion, usuario_id } },
      create: { usuario_id, publicacion_id: publicacion, opcion, creado_en: cuando(k) },
      update: { opcion, creado_en: cuando(k) },
    });
  }
  for (const [k, persona] of (p.asistentes ?? []).entries()) {
    const usuario_id = id(persona);
    await tx.asistenciaEvento.upsert({
      where: { publicacion_id_usuario_id: { publicacion_id: publicacion, usuario_id } },
      create: { usuario_id, publicacion_id: publicacion, creado_en: cuando(k) },
      update: { creado_en: cuando(k) },
    });
  }
  for (const [k, persona] of (p.lecturas ?? []).entries()) {
    const usuario_id = id(persona);
    await tx.lecturaAnuncio.upsert({
      where: { publicacion_id_usuario_id: { publicacion_id: publicacion, usuario_id } },
      create: {
        usuario_id,
        publicacion_id: publicacion,
        leido_en: cuando(k),
        creado_en: cuando(k),
      },
      update: { leido_en: cuando(k), creado_en: cuando(k) },
    });
  }
  for (const [k, [persona, motivo]] of (p.reportes ?? []).entries()) {
    const usuario_id = id(persona);
    const existente = await tx.reporteContenido.findFirst({
      where: { usuario_id, publicacion_id: publicacion },
      select: { id: true },
    });
    const datos = { motivo, estado: 'abierto' as const, creado_en: cuando(k) };
    if (existente === null) {
      await tx.reporteContenido.create({
        data: { usuario_id, publicacion_id: publicacion, ...datos },
      });
    } else {
      await tx.reporteContenido.update({ where: { id: existente.id }, data: datos });
    }
  }
}

/** Valeria (etapa 0) y Carlos, el segundo admin de FeSeguros (CP-LEA-07). */
async function cargarAsesores(
  tx: Tx,
  aseguradoraId: string,
): Promise<{ valeria: string; carlos: string }> {
  const c = CARLOS_ASEGURADORA;
  await cargarPersona(tx, {
    empresa_id: null,
    aseguradora_id: aseguradoraId,
    sede_id: null,
    puesto_id: null,
    nro_documento: c.nro_documento,
    nombres: c.nombres,
    apellido_paterno: c.apellido_paterno,
    apellido_materno: c.apellido_materno ?? null,
    email: c.email,
    origen: 'manual',
    rol: 'admin_aseguradora',
    sedes_del_rol: [null],
  });
  const valeria = CUENTAS.find((x) => x.rol === 'admin_aseguradora');
  const buscar = async (dni: string) =>
    (
      await tx.usuario.findFirstOrThrow({
        where: { empresa_id: null, aseguradora_id: aseguradoraId, nro_documento: dni },
        select: { id: true },
      })
    ).id;
  return {
    valeria: await buscar(valeria?.nro_documento ?? ''),
    carlos: await buscar(c.nro_documento),
  };
}

async function cargarLeads(
  tx: Tx,
  aseguradoraId: string,
  andinaId: string,
  asesores: { valeria: string; carlos: string },
  hoy: Date,
): Promise<number> {
  // RN-LEA-04: la empresa que se creó al convertir un lead, sin admin todavía (P-156, #320).
  const convertida = await tx.empresa.upsert({
    where: { ruc: EMPRESA_CONVERTIDA.ruc },
    create: {
      aseguradora_id: aseguradoraId,
      ruc: EMPRESA_CONVERTIDA.ruc,
      razon_social: EMPRESA_CONVERTIDA.razon_social,
      rubro: EMPRESA_CONVERTIDA.rubro,
      origen: 'lead',
      estado: 'activa',
    },
    update: {
      aseguradora_id: aseguradoraId,
      razon_social: EMPRESA_CONVERTIDA.razon_social,
      rubro: EMPRESA_CONVERTIDA.rubro,
      origen: 'lead',
      estado: 'activa',
      eliminado_en: null,
    },
    select: { id: true },
  });
  for (const [i, l] of LEADS.entries()) {
    const datos = {
      empresa_nombre: l.empresa_nombre,
      ruc: l.ruc,
      contacto_nombre: l.contacto_nombre,
      cargo: l.cargo,
      celular: l.celular,
      rango_trabajadores: rangoTrabajadoresPrisma(l.rango_trabajadores),
      mensaje: l.mensaje,
      acepta_privacidad: true,
      estado: l.estado,
      asesor_id: l.asesor === null ? null : asesores[l.asesor],
      empresa_id: l.convertido === true ? convertida.id : null,
      empresa_existente_id: l.ya_es_cliente === true ? andinaId : null,
      motivo_descarte: l.motivo_descarte,
      utm: l.utm ?? undefined,
      creado_en: haceDias(hoy, l.dias, i),
    };
    const existente = await tx.lead.findFirst({
      where: { aseguradora_id: aseguradoraId, email: l.email },
      select: { id: true },
    });
    const lead =
      existente === null
        ? await tx.lead.create({
            data: { aseguradora_id: aseguradoraId, email: l.email, ...datos },
            select: { id: true },
          })
        : await tx.lead.update({ where: { id: existente.id }, data: datos, select: { id: true } });
    for (const [j, n] of l.notas.entries()) {
      const usuario_id = asesores[n.autor];
      const nota = await tx.leadNota.findFirst({
        where: { lead_id: lead.id, usuario_id, texto: n.texto },
        select: { id: true },
      });
      const creado_en = haceDias(hoy, n.dias, j);
      if (nota === null) {
        await tx.leadNota.create({
          data: { lead_id: lead.id, usuario_id, texto: n.texto, creado_en },
        });
      } else {
        await tx.leadNota.update({ where: { id: nota.id }, data: { creado_en } });
      }
    }
  }
  return LEADS.length;
}

async function cargarPlantillas(tx: Tx): Promise<number> {
  const plantillas = [
    ...PLANTILLAS_ETAPA_4,
    ...PLANTILLAS_HU_S01,
    ...PLANTILLAS_T79,
    ...PLANTILLAS_T135,
    ...PLANTILLAS_T143,
    ...PLANTILLAS_T160,
    ...PLANTILLAS_T170,
  ];
  for (const p of plantillas) {
    const datos = { asunto: p.asunto, cuerpo: p.cuerpo, activa: p.activa };
    await tx.plantillaMensaje.upsert({
      where: { clave_canal: { clave: p.clave, canal: p.canal } },
      create: { clave: p.clave, canal: p.canal, ...datos, meta_template: null },
      update: datos,
    });
  }
  return plantillas.length;
}
