import { Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  diasNormalizados,
  enmascararDestino,
  esDelCatalogo,
  ETIQUETA_EVENTO,
  EVENTOS_AUTOMATIZACION,
  EVENTOS_CON_DIAS_OBLIGATORIOS,
  type EventoAutomatizacion,
  MENSAJES_AUTOMATIZACION,
  plantillaCorreo,
  textoCuando,
  textoDelCorreo,
  validarAutomatizacion,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { errorValidacion } from '../../comun/errores-negocio.js';
import { noEncontrado } from '../../seguridad/alcance.js';
import { politicaDe } from '../../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { ajustesDePlataforma, automatizacionesVigentes } from '../plantillas/momento-correo.js';
import type {
  ActualizarAutomatizacionDto,
  AutomatizacionRespuesta,
  CatalogoEventoRespuesta,
  ConsultaEnviosDto,
  CrearAutomatizacionDto,
  ListaAutomatizacionesRespuesta,
  ListaEnviosRespuesta,
  MensajeAutomatizacionRespuesta,
} from './automatizaciones.dto.js';

/** GET /envios: 50 por página, como las demás listas del admin. */
export const POR_PAGINA_ENVIOS = 50;

const ETIQUETA_ESTADO_ENVIO: Readonly<Record<string, string>> = {
  en_cola: 'En cola',
  enviado: 'Enviado',
  entregado: 'Entregado',
  leido: 'Leído',
  rebotado: 'Rebotado',
  fallido: 'Fallido',
  cancelado: 'Cancelado',
};

const SELECCION = {
  id: true,
  empresa_id: true,
  nombre: true,
  evento: true,
  dias: true,
  plantilla_id: true,
  activa: true,
  vigente_desde: true,
  de_base: true,
  creado_en: true,
} as const;

interface AutomatizacionLeida {
  id: string;
  empresa_id: string;
  nombre: string;
  evento: EventoAutomatizacion;
  dias: number | null;
  plantilla_id: string;
  activa: boolean;
  vigente_desde: Date | null;
  de_base: boolean;
  creado_en: Date;
}

interface PlantillaCatalogo {
  id: string;
  clave: string;
  canal: 'correo' | 'whatsapp';
  asunto: string | null;
  cuerpo: string;
  activa: boolean;
  meta_template: string | null;
}

/**
 * Automatizaciones de la empresa (HU-A08 #81; 07 §12; P-112 #211 y P-113 #212): GET · POST ·
 * PATCH /automatizaciones y la bitácora GET /envios.
 *
 * - `automatizacion.gestionar`: el admin de empresa, solo la suya; el superadmin, todas (decisión
 *   #58). Otra empresa responde 404 (RN-SEG-08); el RLS por empresa de T-25 (#223) lo respalda.
 * - El admin elige el evento, los días y un mensaje del catálogo del evento, sin texto propio ni
 *   canal: el canal lo decide RN-NOT-01 en cada envío. No hay DELETE: se desactiva con PATCH.
 * - Cada empresa empieza con una por evento del catálogo (T-135 #562, RN-NOT-08). Crear, cambiar y desactivar quedan en la auditoría.
 */
@Injectable()
export class AutomatizacionesService {
  constructor(private readonly bd: BaseDatos) {}

  /** GET /automatizaciones: las de la empresa y el catálogo de mensajes por evento. */
  listar(
    alcance: AlcanceSolicitud,
    empresaPedida?: string,
  ): Promise<ListaAutomatizacionesRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const empresaId = await empresaDelFiltro(tx, alcance, empresaPedida);
      const filas = await automatizacionesVigentes(
        tx,
        await tx.automatizacion.findMany({
          where: empresaId === undefined ? {} : { empresa_id: empresaId },
          orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
          select: SELECCION,
        }),
      );
      const plantillas = await leerCatalogo(tx);
      const envios = await tx.envioMensaje.groupBy({
        by: ['automatizacion_id'],
        where: { automatizacion_id: { in: filas.map((f) => f.id) } },
        _count: { _all: true },
        _max: { creado_en: true },
      });
      const porAutomatizacion = new Map(envios.map((e) => [e.automatizacion_id, e]));
      return {
        datos: filas.map((f) => {
          const e = porAutomatizacion.get(f.id);
          return respuesta(f, plantillas, e?._count._all ?? 0, e?._max.creado_en ?? null);
        }),
        catalogo: catalogo(plantillas),
      };
    });
  }

  /** POST /automatizaciones (P-112, P-113). */
  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearAutomatizacionDto,
    ip: string | null,
  ): Promise<AutomatizacionRespuesta> {
    const empresaId = empresaDeLaSolicitud(alcance, dto.empresa_id);
    const dias = diasNormalizados(dto.evento, dto.dias);
    exigirValida({ nombre: dto.nombre, evento: dto.evento, dias: dto.dias });
    return this.bd.conAlcance(alcance, async (tx) => {
      const empresa = await tx.empresa.findFirst({
        where: { id: empresaId, eliminado_en: null },
        select: { id: true },
      });
      if (empresa === null) throw noEncontrado();
      const plantillas = await leerCatalogo(tx);
      exigirMensajeDelEvento(plantillas, dto.plantilla_id, dto.evento);
      const creada = await tx.automatizacion.create({
        data: {
          empresa_id: empresa.id,
          nombre: dto.nombre.trim(),
          evento: dto.evento,
          dias,
          plantilla_id: dto.plantilla_id,
          activa: dto.activa ?? true,
        },
        select: SELECCION,
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: creada.empresa_id,
        accion: 'automatizacion.crear',
        entidad: 'automatizacion',
        entidad_id: creada.id,
        despues: auditable(creada),
        ip,
      });
      return respuesta(creada, plantillas, 0, null);
    });
  }

  /** PATCH /automatizaciones/{id}: nombre, días, mensaje o activa (false la desactiva). */
  async actualizar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: ActualizarAutomatizacionDto,
    ip: string | null,
  ): Promise<AutomatizacionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const guardada = await tx.automatizacion.findFirst({ where: { id }, select: SELECCION });
      const [actual] = await automatizacionesVigentes(tx, guardada === null ? [] : [guardada]);
      if (actual === undefined || !enAlcance(alcance, actual.empresa_id)) throw noEncontrado();
      const nombre = dto.nombre ?? actual.nombre;
      const dias = dto.dias === undefined ? actual.dias : diasNormalizados(actual.evento, dto.dias);
      exigirValida({
        nombre,
        evento: actual.evento,
        dias: dto.dias === undefined ? actual.dias : dto.dias,
      });
      const plantillas = await leerCatalogo(tx);
      if (dto.plantilla_id !== undefined) {
        exigirMensajeDelEvento(plantillas, dto.plantilla_id, actual.evento);
      }
      // RN-NOT-09 (T-135 #562): guardar lo mismo que ya rige no hace suya una de base.
      const sigueDeBase =
        actual.de_base &&
        nombre.trim() === actual.nombre &&
        dias === actual.dias &&
        (dto.plantilla_id ?? actual.plantilla_id).toLowerCase() === actual.plantilla_id &&
        dto.activa !== false &&
        (dto.activa === undefined || actual.activa);
      const escrita = await tx.automatizacion.update({
        where: { id },
        data: {
          nombre: nombre.trim(),
          ...(sigueDeBase ? {} : { de_base: false, dias, activa: dto.activa ?? actual.corre }),
          ...(dto.plantilla_id !== undefined ? { plantilla_id: dto.plantilla_id } : {}),
          // T-135 (#562): al volver a activar una de base, no avisa por lo ocurrido mientras tanto.
          ...(dto.activa === true && !actual.corre && actual.vigente_desde !== null
            ? { vigente_desde: new Date() }
            : {}),
        },
        select: SELECCION,
      });
      const [nueva = escrita] = await automatizacionesVigentes(tx, [escrita]);
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: nueva.empresa_id,
        accion:
          dto.activa === false && actual.activa
            ? 'automatizacion.desactivar'
            : 'automatizacion.editar',
        entidad: 'automatizacion',
        entidad_id: id,
        antes: auditable(actual),
        despues: auditable(nueva),
        ip,
      });
      const envios = await tx.envioMensaje.aggregate({
        where: { automatizacion_id: id },
        _count: { _all: true },
        _max: { creado_en: true },
      });
      return respuesta(nueva, plantillas, envios._count._all, envios._max.creado_en);
    });
  }

  /**
   * GET /envios: bitácora de envíos de la empresa con su estado de entrega (RN-NOT-03), del más
   * reciente al más antiguo. El destino va enmascarado. Los avisos internos (sin empresa) no salen.
   */
  envios(alcance: AlcanceSolicitud, consulta: ConsultaEnviosDto): Promise<ListaEnviosRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const empresaId = await empresaDelFiltro(tx, alcance, consulta.empresa_id);
      // RN-SEG-15: «curso aprobado» o «sin intentos» junto a un nombre es un resultado de esa persona.
      const anonimo = (await politicaDe(tx, alcance)).nivel === 'cantidades';
      const page = consulta.page ?? 1;
      const where = {
        empresa_id: empresaId ?? { not: null },
        ...(consulta.automatizacion_id !== undefined
          ? { automatizacion_id: consulta.automatizacion_id }
          : {}),
        ...(consulta.canal !== undefined ? { canal: consulta.canal } : {}),
        ...(consulta.estado !== undefined ? { estado: consulta.estado } : {}),
      };
      const [total, filas] = await Promise.all([
        tx.envioMensaje.count({ where }),
        tx.envioMensaje.findMany({
          where,
          orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * POR_PAGINA_ENVIOS,
          take: POR_PAGINA_ENVIOS,
          select: {
            id: true,
            creado_en: true,
            actualizado_en: true,
            canal: true,
            destino: true,
            estado: true,
            intentos: true,
            error: true,
            plantilla: { select: { clave: true } },
            usuario: { select: { nombres: true, apellido_paterno: true } },
            automatizacion: { select: { id: true, nombre: true } },
          },
        }),
      ]);
      return {
        datos: filas.map((f) => ({
          id: f.id,
          creado_en: f.creado_en.toISOString(),
          actualizado_en: f.actualizado_en.toISOString(),
          destinatario:
            f.usuario === null || anonimo
              ? null
              : [f.usuario.nombres, f.usuario.apellido_paterno].filter(Boolean).join(' '),
          destino: f.destino === '' || anonimo ? '—' : enmascararDestino(f.canal, f.destino),
          canal: f.canal,
          plantilla: f.plantilla.clave,
          estado: f.estado,
          estado_etiqueta: ETIQUETA_ESTADO_ENVIO[f.estado] ?? f.estado,
          intentos: f.intentos,
          error: f.error,
          automatizacion: f.automatizacion,
        })),
        total,
        page,
        por_pagina: POR_PAGINA_ENVIOS,
      };
    });
  }
}

// ── Alcance ─────────────────────────────────────────────────────────────────

function enAlcance(alcance: AlcanceSolicitud, empresaId: string): boolean {
  return alcance.alcance === 'todo' || alcance.empresa_id === empresaId;
}

/** Empresa de un POST: la propia para el admin de empresa; la indicada, para el superadmin. */
function empresaDeLaSolicitud(alcance: AlcanceSolicitud, pedida: string | undefined): string {
  if (alcance.alcance !== 'todo') {
    if (alcance.empresa_id === null) throw noEncontrado();
    if (pedida !== undefined && pedida.toLowerCase() !== alcance.empresa_id) throw noEncontrado();
    return alcance.empresa_id;
  }
  if (pedida === undefined) {
    throw errorValidacion([
      { campo: 'empresa_id', codigo: 'requerido', mensaje: MENSAJES_AUTOMATIZACION.eligeEmpresa },
    ]);
  }
  return pedida.toLowerCase();
}

/** Filtro de empresa de una lista: la propia (AE) o, para el superadmin, la pedida o todas. */
async function empresaDelFiltro(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  pedida: string | undefined,
): Promise<string | undefined> {
  if (alcance.alcance !== 'todo') {
    if (alcance.empresa_id === null) throw noEncontrado();
    if (pedida !== undefined && pedida.toLowerCase() !== alcance.empresa_id) throw noEncontrado();
    return alcance.empresa_id;
  }
  if (pedida === undefined) return undefined;
  const empresa = await tx.empresa.findFirst({
    where: { id: pedida.toLowerCase(), eliminado_en: null },
    select: { id: true },
  });
  if (empresa === null) throw noEncontrado();
  return empresa.id;
}

// ── Catálogo (P-113 #212) ───────────────────────────────────────────────────

/** Plantillas del catálogo de las automatizaciones: claves automatizacion_<evento>, ambos canales. */
async function leerCatalogo(tx: TransaccionPrisma): Promise<PlantillaCatalogo[]> {
  const filas = await tx.plantillaMensaje.findMany({
    where: { clave: { startsWith: 'automatizacion_' } },
    orderBy: { clave: 'asc' },
    select: {
      id: true,
      clave: true,
      canal: true,
      asunto: true,
      cuerpo: true,
      activa: true,
      meta_template: true,
    },
  });
  // T-135 (#562): la vista previa del correo es el texto que se envía (RN-NOT-08).
  const ajustes = await ajustesDePlataforma(tx);
  return filas.map((f) => {
    const p = f.canal === 'correo' ? plantillaCorreo(f.clave) : undefined;
    if (p === undefined) return f;
    const t = textoDelCorreo(p, ajustes.get(p.clave) ?? null);
    return {
      ...f,
      asunto: t.asunto,
      cuerpo: [
        ...(p.saludo ? ['Hola, {{nombre}}:'] : []),
        t.mensaje,
        ...(t.boton === null ? [] : [`${t.boton}: {{enlace}}`]),
      ].join('\n\n'),
    };
  });
}

function mensaje(plantillas: readonly PlantillaCatalogo[], correo: PlantillaCatalogo) {
  const wa = plantillas.find((p) => p.clave === correo.clave && p.canal === 'whatsapp');
  return {
    plantilla_id: correo.id,
    clave: correo.clave,
    asunto: correo.asunto ?? '',
    cuerpo_correo: correo.cuerpo,
    cuerpo_whatsapp: wa?.cuerpo ?? null,
    whatsapp_aprobado: wa !== undefined && wa.activa && wa.meta_template !== null,
  } satisfies MensajeAutomatizacionRespuesta;
}

function catalogo(plantillas: readonly PlantillaCatalogo[]): CatalogoEventoRespuesta[] {
  return EVENTOS_AUTOMATIZACION.map((evento) => ({
    evento,
    etiqueta: ETIQUETA_EVENTO[evento],
    dias_obligatorios: EVENTOS_CON_DIAS_OBLIGATORIOS.has(evento),
    mensajes: plantillas
      .filter((p) => p.canal === 'correo' && p.activa && esDelCatalogo(p.clave, evento))
      .map((p) => mensaje(plantillas, p)),
  }));
}

/** El mensaje elegido es la variante de correo activa de una plantilla del catálogo del evento. */
function exigirMensajeDelEvento(
  plantillas: readonly PlantillaCatalogo[],
  plantillaId: string,
  evento: EventoAutomatizacion,
): void {
  const p = plantillas.find((x) => x.id === plantillaId.toLowerCase());
  if (p === undefined || p.canal !== 'correo' || !p.activa || !esDelCatalogo(p.clave, evento)) {
    throw errorValidacion([
      {
        campo: 'plantilla_id',
        codigo: 'P-113',
        mensaje: MENSAJES_AUTOMATIZACION.mensajeDeOtroEvento,
      },
    ]);
  }
}

function exigirValida(d: {
  nombre: string;
  evento: EventoAutomatizacion;
  dias: number | null | undefined;
}): void {
  const errores = validarAutomatizacion(d);
  if (errores.length > 0) {
    throw errorValidacion(
      errores.map((e) => ({ campo: e.campo, codigo: 'P-112', mensaje: e.mensaje })),
    );
  }
}

// ── Respuestas ──────────────────────────────────────────────────────────────

function respuesta(
  a: AutomatizacionLeida,
  plantillas: readonly PlantillaCatalogo[],
  envios: number,
  ultimo: Date | null,
): AutomatizacionRespuesta {
  const correo = plantillas.find((p) => p.id === a.plantilla_id);
  const descripcion = `Cuando ${textoCuando(a.evento, a.dias)}`;
  return {
    id: a.id,
    empresa_id: a.empresa_id,
    nombre: a.nombre,
    evento: a.evento,
    dias: a.dias,
    descripcion,
    mensaje:
      correo === undefined
        ? {
            plantilla_id: a.plantilla_id,
            clave: '',
            asunto: '',
            cuerpo_correo: '',
            cuerpo_whatsapp: null,
            whatsapp_aprobado: false,
          }
        : mensaje(plantillas, correo),
    activa: a.activa,
    envios,
    ultimo_envio: ultimo?.toISOString() ?? null,
    creado_en: a.creado_en.toISOString(),
  };
}

function auditable(a: AutomatizacionLeida) {
  return {
    nombre: a.nombre,
    evento: a.evento,
    dias: a.dias,
    plantilla_id: a.plantilla_id,
    activa: a.activa,
  };
}
