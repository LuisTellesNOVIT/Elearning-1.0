import { HttpStatus, Injectable } from '@nestjs/common';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  type ContextoRls,
  rangoTrabajadoresBase,
  rangoTrabajadoresPrisma,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  type EstadoLead,
  enlaceWhatsappLead,
  type FilaCsvLead,
  generarCsvLeads,
  LEADS_POR_PAGINA,
  leadAbierto,
  limitesDiaLima,
  MENSAJE_ASESOR_INVALIDO,
  MENSAJE_LEAD_CERRADO,
  MENSAJE_TRANSICION_LEAD,
  NOTAS_AUTOMATICAS,
  normalizarBusqueda,
  transicionLead,
  validarMotivoDescarteLead,
  validarNotaLead,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { errorDeRegla, errorValidacion } from '../comun/errores-negocio.js';
import { ClientesService, validarAltaEmpresa } from '../organizacion/clientes.service.js';
import { contextoRls, noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  ActualizarLeadDto,
  AsesorDisponibleRespuesta,
  ConsultaLeadsDto,
  ConvertirLeadDto,
  EmpresaDelLeadRespuesta,
  LeadConvertidoRespuesta,
  LeadDetalleRespuesta,
  LeadFilaRespuesta,
  ListaLeadsRespuesta,
  NotaLeadRespuesta,
} from './leads.dto.js';

const SELECCION = {
  id: true,
  aseguradora_id: true,
  empresa_nombre: true,
  ruc: true,
  contacto_nombre: true,
  cargo: true,
  email: true,
  celular: true,
  rango_trabajadores: true,
  estado: true,
  asesor_id: true,
  empresa_id: true,
  empresa_existente_id: true,
  motivo_descarte: true,
  creado_en: true,
} as const;

type FilaLead = {
  id: string;
  aseguradora_id: string;
  empresa_nombre: string;
  ruc: string | null;
  contacto_nombre: string;
  cargo: string | null;
  email: string;
  celular: string;
  rango_trabajadores: Parameters<typeof rangoTrabajadoresBase>[0];
  estado: EstadoLead;
  asesor_id: string | null;
  empresa_id: string | null;
  empresa_existente_id: string | null;
  motivo_descarte: string | null;
  creado_en: Date;
};

/** Los campos de la fila como objeto plano (se reparten en el detalle). */
type DatosFila = { [K in keyof LeadFilaRespuesta]: LeadFilaRespuesta[K] };

interface Persona {
  id: string;
  nombre: string;
}

interface Contexto {
  personas: Map<string, Persona>;
  empresas: Map<string, { id: string; razon_social: string; aseguradora_id: string }>;
}

/**
 * Bandeja de leads de la consola (HU-S03 #92; DF §6.3, 07 §15, P-137 #258).
 *
 * - Alcance (RN-ORG-02, CP-LEA-11): el admin_aseguradora ve los leads de su aseguradora y el
 *   superadmin todos; lo demás responde 404. La RLS de `lead` lo vuelve a limitar (T-33 #262).
 * - Los nombres de los asesores y de los autores de las notas (otros admin de la aseguradora) y la
 *   empresa de «Ya es cliente» se leen con el contexto del sistema, después de autorizar el lead:
 *   la RLS de `usuario` no deja que un admin de aseguradora vea a otro.
 */
@Injectable()
export class LeadsService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly clientes: ClientesService,
  ) {}

  // ── GET /leads ────────────────────────────────────────────────────────────

  async listar(
    alcance: AlcanceSolicitud,
    consulta: ConsultaLeadsDto,
  ): Promise<ListaLeadsRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const todos = await this.leadsDelAlcance(tx, alcance);
      const filtrados = filtrar(todos, consulta);
      const pagina = consulta.page ?? 1;
      const visibles = filtrados.slice((pagina - 1) * LEADS_POR_PAGINA, pagina * LEADS_POR_PAGINA);
      const asesores = await asesoresDisponibles(tx, contextoRls(alcance), alcance);
      const ctx = await this.contexto(tx, alcance, visibles, asesores);
      return {
        indicadores: {
          recibidos: todos.length,
          sin_atender: todos.filter((l) => l.estado === 'nuevo').length,
          en_seguimiento: todos.filter((l) => l.estado === 'en_seguimiento').length,
          convertidos: todos.filter((l) => l.estado === 'convertido').length,
        },
        datos: visibles.map((l) => filaDe(l, ctx, alcance)),
        total: filtrados.length,
        pagina,
        por_pagina: LEADS_POR_PAGINA,
        asesores,
      };
    });
  }

  // ── GET /leads/exportar.csv ───────────────────────────────────────────────

  async exportar(
    alcance: AlcanceSolicitud,
    consulta: ConsultaLeadsDto,
    ip: string | null,
  ): Promise<{ contenido: Buffer; nombre: string }> {
    const csv = await this.bd.conAlcance(alcance, async (tx) => {
      const filtrados = filtrar(await this.leadsDelAlcance(tx, alcance), consulta);
      const ctx = await this.contexto(tx, alcance, filtrados, []);
      const conversiones = await fechasDeConversion(
        tx,
        filtrados.filter((l) => l.estado === 'convertido').map((l) => l.id),
      );
      const filas: FilaCsvLead[] = filtrados.map((l) => ({
        recibido_en: l.creado_en,
        empresa_nombre: l.empresa_nombre,
        ruc: l.ruc,
        contacto_nombre: l.contacto_nombre,
        cargo: l.cargo,
        email: l.email,
        celular: l.celular,
        rango_trabajadores: rangoTrabajadoresBase(l.rango_trabajadores),
        estado: l.estado,
        asesor: l.asesor_id === null ? null : (ctx.personas.get(l.asesor_id)?.nombre ?? null),
        ya_es_cliente: l.empresa_existente_id !== null,
        motivo_descarte: l.motivo_descarte,
        convertido_en: conversiones.get(l.id) ?? null,
      }));
      // La exportación queda en la auditoría (P-137 #258).
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: null,
        accion: 'lead.exportar',
        entidad: 'lead',
        entidad_id: null,
        despues: { filas: filas.length, filtros: Object.fromEntries(Object.entries(consulta)) },
        ip,
      });
      return generarCsvLeads(filas);
    });
    const hoy = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
    return { contenido: Buffer.from(csv, 'utf8'), nombre: `leads-${hoy}.csv` };
  }

  // ── GET /leads/{id} ───────────────────────────────────────────────────────

  async detalle(alcance: AlcanceSolicitud, id: string): Promise<LeadDetalleRespuesta> {
    return this.bd.conAlcance(alcance, (tx) => this.detalleEn(tx, alcance, id));
  }

  // ── PATCH /leads/{id} ─────────────────────────────────────────────────────

  async actualizar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: ActualizarLeadDto,
    ip: string | null,
  ): Promise<LeadDetalleRespuesta> {
    if (dto.estado === undefined && dto.asesor_id === undefined) {
      throw errorValidacion([
        { campo: 'estado', codigo: 'RN-LEA-03', mensaje: 'Indica el estado o el asesor.' },
      ]);
    }
    return this.bd.conAlcance(alcance, async (tx) => {
      const lead = await this.buscar(tx, id);
      const cambios: { estado?: EstadoLead; asesor_id?: string; motivo_descarte?: string } = {};
      const notas: string[] = [];

      if (dto.estado !== undefined) {
        // RN-LEA-03 · 08: «convertido» solo con POST /leads/{id}/convertir.
        const t =
          dto.estado === 'convertido'
            ? transicionLead('convertido', 'convertido')
            : transicionLead(lead.estado, dto.estado);
        if (!t.ok) throw errorDeRegla(t.error);
        cambios.estado = t.valor;
        if (t.valor === 'descartado') {
          const m = validarMotivoDescarteLead(dto.motivo_descarte);
          if (!m.ok) throw errorDeRegla(m.error, 'motivo_descarte');
          cambios.motivo_descarte = m.valor;
          notas.push(NOTAS_AUTOMATICAS.descartado(m.valor));
        }
        if (t.valor === 'en_seguimiento') {
          notas.push(NOTAS_AUTOMATICAS.enSeguimiento);
          // Decisión #46: quien lo pasa a en seguimiento queda como asesor; el superadmin no.
          if (alcance.alcance === 'aseguradora' && dto.asesor_id === undefined) {
            cambios.asesor_id = alcance.usuario_id;
          }
        }
      }

      if (dto.asesor_id !== undefined) {
        // RN-LEA-05: se reasigna con el lead abierto y solo a un admin_aseguradora activo de la
        // misma aseguradora (CP-LEA-11: si no, 422 y el asesor no cambia).
        if (!leadAbierto(cambios.estado ?? lead.estado) || cambios.estado === 'descartado') {
          throw new ErrorApi('CONFLICTO', MENSAJE_LEAD_CERRADO, HttpStatus.CONFLICT);
        }
        const valido = await esAsesorValido(
          tx,
          contextoRls(alcance),
          dto.asesor_id,
          lead.aseguradora_id,
        );
        if (!valido) {
          throw errorValidacion([
            { campo: 'asesor_id', codigo: 'RN-LEA-05', mensaje: MENSAJE_ASESOR_INVALIDO },
          ]);
        }
        cambios.asesor_id = dto.asesor_id;
      }

      const cambiaAsesor = cambios.asesor_id !== undefined && cambios.asesor_id !== lead.asesor_id;
      if (cambiaAsesor && cambios.asesor_id !== undefined) {
        const nombre = (await nombresDe(tx, contextoRls(alcance), [cambios.asesor_id])).get(
          cambios.asesor_id,
        )?.nombre;
        notas.push(NOTAS_AUTOMATICAS.asesor(nombre ?? 'sin nombre'));
      }
      if (cambios.estado === undefined && !cambiaAsesor) return this.detalleEn(tx, alcance, id);

      // La transición se escribe solo desde el estado leído: dos pedidos a la vez no pasan juntos.
      const escrito = await tx.lead.updateMany({
        where: { id, estado: lead.estado },
        data: {
          ...(cambios.estado === undefined ? {} : { estado: cambios.estado }),
          ...(cambiaAsesor ? { asesor_id: cambios.asesor_id } : {}),
          ...(cambios.motivo_descarte === undefined
            ? {}
            : { motivo_descarte: cambios.motivo_descarte }),
        },
      });
      if (escrito.count === 0) {
        throw new ErrorApi('TRANSICION_INVALIDA', MENSAJE_TRANSICION_LEAD, HttpStatus.CONFLICT);
      }
      for (const texto of notas) {
        await tx.leadNota.create({ data: { lead_id: id, usuario_id: alcance.usuario_id, texto } });
      }
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: null,
        accion: 'lead.actualizar',
        entidad: 'lead',
        entidad_id: id,
        antes: {
          estado: lead.estado,
          asesor_id: lead.asesor_id,
        },
        despues: {
          estado: cambios.estado ?? lead.estado,
          asesor_id: cambiaAsesor ? cambios.asesor_id : lead.asesor_id,
          ...(cambios.motivo_descarte === undefined
            ? {}
            : { motivo_descarte: cambios.motivo_descarte }),
        },
        ip,
      });
      return this.detalleEn(tx, alcance, id);
    });
  }

  // ── POST /leads/{id}/notas ────────────────────────────────────────────────

  async agregarNota(
    alcance: AlcanceSolicitud,
    id: string,
    texto: unknown,
  ): Promise<NotaLeadRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      await this.buscar(tx, id);
      const n = validarNotaLead(texto);
      if (!n.ok) throw errorDeRegla(n.error, 'texto');
      const nota = await tx.leadNota.create({
        data: { lead_id: id, usuario_id: alcance.usuario_id, texto: n.valor },
        select: { id: true, texto: true, usuario_id: true, creado_en: true },
      });
      const autor = (await nombresDe(tx, contextoRls(alcance), [nota.usuario_id])).get(
        nota.usuario_id,
      );
      return {
        id: nota.id,
        texto: nota.texto,
        autor: autor ?? { id: nota.usuario_id, nombre: '' },
        creado_en: nota.creado_en.toISOString(),
      };
    });
  }

  // ── POST /leads/{id}/convertir ────────────────────────────────────────────

  /**
   * RN-LEA-04 (P-137 #258, CP-LEA-02, CP-LEA-09): solo desde en_seguimiento; el alta manual de HU-S01
   * (RN-ORG-08) con la aseguradora del lead y origen = lead. En la misma transacción: lead.empresa_id,
   * estado convertido y la nota «Convertido en empresa». Un RUC que ya es cliente responde 409 y el
   * lead sigue en seguimiento.
   */
  async convertir(
    alcance: AlcanceSolicitud,
    id: string,
    dto: ConvertirLeadDto,
    ip: string | null,
  ): Promise<LeadConvertidoRespuesta> {
    const lead = await this.bd.conAlcance(alcance, (tx) => this.buscar(tx, id));
    if (lead.estado !== 'en_seguimiento') {
      throw new ErrorApi('TRANSICION_INVALIDA', MENSAJE_TRANSICION_LEAD, HttpStatus.CONFLICT);
    }
    const datos = validarAltaEmpresa(dto, lead.aseguradora_id);
    const creado = await this.clientes.darDeAlta(alcance, { ...datos, origen: 'lead' }, ip, {
      auditoria: { lead_id: id },
      despues: async (tx, empresaId) => {
        const escrito = await tx.lead.updateMany({
          where: { id, estado: 'en_seguimiento' },
          data: { estado: 'convertido', empresa_id: empresaId },
        });
        if (escrito.count === 0) {
          throw new ErrorApi('TRANSICION_INVALIDA', MENSAJE_TRANSICION_LEAD, HttpStatus.CONFLICT);
        }
        await tx.leadNota.create({
          data: {
            lead_id: id,
            usuario_id: alcance.usuario_id,
            texto: NOTAS_AUTOMATICAS.convertido,
          },
        });
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: null,
          accion: 'lead.convertir',
          entidad: 'lead',
          entidad_id: id,
          antes: { estado: 'en_seguimiento' },
          despues: { estado: 'convertido', empresa_id: empresaId },
          ip,
        });
      },
      // #149: si no se pudo encolar la invitación, el lead vuelve a seguimiento antes de borrar la
      // empresa. Las notas no se borran: queda una que lo explica.
      deshacer: async (tx) => {
        await tx.lead.update({
          where: { id },
          data: { estado: 'en_seguimiento', empresa_id: null },
        });
        await tx.leadNota.create({
          data: {
            lead_id: id,
            usuario_id: alcance.usuario_id,
            texto: NOTAS_AUTOMATICAS.conversionDeshecha,
          },
        });
      },
    });
    return { lead_id: id, estado: 'convertido', empresa: creado.empresa, admin: creado.admin };
  }

  // ── Apoyo ─────────────────────────────────────────────────────────────────

  /** El lead del alcance; si no existe o es de otra aseguradora, 404 (RN-ORG-02, CP-LEA-11). */
  private async buscar(tx: TransaccionPrisma, id: string): Promise<FilaLead> {
    const lead = await tx.lead.findUnique({ where: { id }, select: SELECCION });
    if (lead === null) throw noEncontrado();
    return lead;
  }

  private async leadsDelAlcance(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
  ): Promise<FilaLead[]> {
    return tx.lead.findMany({
      where:
        alcance.alcance === 'aseguradora' ? { aseguradora_id: alcance.aseguradora_id ?? '' } : {},
      select: SELECCION,
      orderBy: [{ creado_en: 'desc' }, { id: 'asc' }],
    });
  }

  private async detalleEn(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<LeadDetalleRespuesta> {
    const lead = await this.buscar(tx, id);
    const extra = await tx.lead.findUniqueOrThrow({
      where: { id },
      select: { mensaje: true, utm: true },
    });
    const notas = await tx.leadNota.findMany({
      where: { lead_id: id },
      select: { id: true, texto: true, usuario_id: true, creado_en: true },
      orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    });
    const asesores = await asesoresDisponibles(tx, contextoRls(alcance), alcance);
    const ctx = await this.contexto(
      tx,
      alcance,
      [lead],
      asesores,
      notas.map((n) => n.usuario_id),
    );
    const conversion = notas.findLast((n) => n.texto === NOTAS_AUTOMATICAS.convertido);
    return {
      ...filaDe(lead, ctx, alcance),
      mensaje: extra.mensaje,
      motivo_descarte: lead.motivo_descarte,
      utm: (extra.utm ?? null) as Record<string, string> | null,
      empresa: empresaDe(lead.empresa_id, ctx, alcance),
      convertido_en:
        lead.estado === 'convertido' && conversion !== undefined
          ? conversion.creado_en.toISOString()
          : null,
      notas: notas.map((n) => ({
        id: n.id,
        texto: n.texto,
        autor: ctx.personas.get(n.usuario_id) ?? { id: n.usuario_id, nombre: '' },
        creado_en: n.creado_en.toISOString(),
      })),
      asesores: asesores.filter((a) => a.aseguradora_id === lead.aseguradora_id),
    };
  }

  /** Nombres de asesores y autores, y las empresas de los leads, con el contexto del sistema. */
  private async contexto(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    leads: readonly FilaLead[],
    asesores: readonly AsesorDisponibleRespuesta[],
    autores: readonly string[] = [],
  ): Promise<Contexto> {
    const ids = new Set<string>(autores);
    for (const l of leads) if (l.asesor_id !== null) ids.add(l.asesor_id);
    for (const a of asesores) ids.delete(a.id);
    const personas = await nombresDe(tx, contextoRls(alcance), [...ids]);
    for (const a of asesores) personas.set(a.id, { id: a.id, nombre: a.nombre });
    const empresaIds = new Set<string>();
    for (const l of leads) {
      if (l.empresa_existente_id !== null) empresaIds.add(l.empresa_existente_id);
      if (l.empresa_id !== null) empresaIds.add(l.empresa_id);
    }
    const empresas = new Map<
      string,
      { id: string; razon_social: string; aseguradora_id: string }
    >();
    if (empresaIds.size > 0) {
      await comoSistema(tx, contextoRls(alcance), async () => {
        const filas = await tx.empresa.findMany({
          where: { id: { in: [...empresaIds] } },
          select: { id: true, razon_social: true, aseguradora_id: true },
        });
        for (const e of filas) empresas.set(e.id, e);
      });
    }
    return { personas, empresas };
  }
}

// ── Funciones de apoyo ──────────────────────────────────────────────────────

/** Consulta con el contexto del sistema dentro de la transacción y vuelve al de la solicitud. */
async function comoSistema<T>(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  trabajo: () => Promise<T>,
): Promise<T> {
  await aplicarAlcance(tx, CONTEXTO_SISTEMA);
  try {
    return await trabajo();
  } finally {
    await aplicarAlcance(tx, contexto);
  }
}

const nombreDe = (u: { nombres: string; apellido_paterno: string }): string =>
  `${u.nombres} ${u.apellido_paterno}`.trim();

async function nombresDe(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  ids: readonly string[],
): Promise<Map<string, Persona>> {
  const mapa = new Map<string, Persona>();
  if (ids.length === 0) return mapa;
  await comoSistema(tx, contexto, async () => {
    const filas = await tx.usuario.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, nombres: true, apellido_paterno: true },
    });
    for (const u of filas) mapa.set(u.id, { id: u.id, nombre: nombreDe(u) });
  });
  return mapa;
}

/** Admin de aseguradora activos del alcance (filtro de asesor y reasignación, RN-LEA-05). */
async function asesoresDisponibles(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  alcance: AlcanceSolicitud,
): Promise<AsesorDisponibleRespuesta[]> {
  return comoSistema(tx, contexto, async () => {
    const filas = await tx.usuario.findMany({
      where: {
        empresa_id: null,
        eliminado_en: null,
        estado: 'activo',
        roles: { some: { rol: { clave: 'admin_aseguradora' } } },
        ...(alcance.alcance === 'aseguradora'
          ? { aseguradora_id: alcance.aseguradora_id ?? '' }
          : { aseguradora_id: alcance.marca?.id ?? { not: null } }),
      },
      select: { id: true, nombres: true, apellido_paterno: true, aseguradora_id: true },
      orderBy: [{ nombres: 'asc' }, { apellido_paterno: 'asc' }],
    });
    return filas.map((u) => ({
      id: u.id,
      nombre: nombreDe(u),
      aseguradora_id: u.aseguradora_id ?? '',
    }));
  });
}

/** RN-LEA-05: admin_aseguradora activo, no dado de baja, de la aseguradora del lead. */
async function esAsesorValido(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  usuarioId: string,
  aseguradoraId: string,
): Promise<boolean> {
  return comoSistema(tx, contexto, async () => {
    const n = await tx.usuario.count({
      where: {
        id: usuarioId,
        empresa_id: null,
        aseguradora_id: aseguradoraId,
        eliminado_en: null,
        estado: 'activo',
        roles: { some: { rol: { clave: 'admin_aseguradora' } } },
      },
    });
    return n > 0;
  });
}

/** Fecha de conversión de cada lead: la de su nota «Convertido en empresa» (comentario de #92). */
async function fechasDeConversion(
  tx: TransaccionPrisma,
  ids: readonly string[],
): Promise<Map<string, Date>> {
  const mapa = new Map<string, Date>();
  if (ids.length === 0) return mapa;
  const notas = await tx.leadNota.findMany({
    where: { lead_id: { in: [...ids] }, texto: NOTAS_AUTOMATICAS.convertido },
    select: { lead_id: true, creado_en: true },
    orderBy: { creado_en: 'asc' },
  });
  for (const n of notas) mapa.set(n.lead_id, n.creado_en);
  return mapa;
}

/** Filtros de la bandeja (07 §15, P-137): los mismos en la lista y en el CSV. */
function filtrar(leads: readonly FilaLead[], c: ConsultaLeadsDto): FilaLead[] {
  const q = normalizarBusqueda(c.q ?? '');
  const desde =
    c.desde === undefined ? null : limitesDiaLima(new Date(`${c.desde}T12:00:00-05:00`)).desde;
  const hasta =
    c.hasta === undefined ? null : limitesDiaLima(new Date(`${c.hasta}T12:00:00-05:00`)).hasta;
  const rango = c.rango === undefined ? null : rangoTrabajadoresPrisma(c.rango);
  return leads.filter(
    (l) =>
      (c.estado === undefined || l.estado === c.estado) &&
      (c.asesor === undefined ||
        (c.asesor === 'sin_asesor' ? l.asesor_id === null : l.asesor_id === c.asesor)) &&
      (rango === null || l.rango_trabajadores === rango) &&
      (c.ya_es_cliente === undefined ||
        (c.ya_es_cliente === 'si') === (l.empresa_existente_id !== null)) &&
      (desde === null || l.creado_en >= desde) &&
      (hasta === null || l.creado_en < hasta) &&
      (q === '' ||
        normalizarBusqueda(l.empresa_nombre).includes(q) ||
        normalizarBusqueda(l.contacto_nombre).includes(q) ||
        (l.ruc ?? '').includes(q)),
  );
}

function empresaDe(
  id: string | null,
  ctx: Contexto,
  alcance: AlcanceSolicitud,
): EmpresaDelLeadRespuesta | null {
  if (id === null) return null;
  const e = ctx.empresas.get(id);
  if (e === undefined) return null;
  const enAlcance =
    alcance.alcance === 'todo' ||
    (alcance.alcance === 'aseguradora' && e.aseguradora_id === alcance.aseguradora_id);
  // La empresa de otra aseguradora no se nombra: solo se dice que el RUC ya es cliente (RN-ORG-02).
  return enAlcance
    ? { id: e.id, razon_social: e.razon_social, en_alcance: true }
    : { id: null, razon_social: null, en_alcance: false };
}

function filaDe(l: FilaLead, ctx: Contexto, alcance: AlcanceSolicitud): DatosFila {
  return {
    id: l.id,
    aseguradora_id: l.aseguradora_id,
    empresa_nombre: l.empresa_nombre,
    ruc: l.ruc,
    contacto_nombre: l.contacto_nombre,
    cargo: l.cargo,
    email: l.email,
    celular: l.celular,
    whatsapp_url: enlaceWhatsappLead(l.celular),
    rango_trabajadores: rangoTrabajadoresBase(l.rango_trabajadores),
    estado: l.estado,
    asesor:
      l.asesor_id === null
        ? null
        : (ctx.personas.get(l.asesor_id) ?? { id: l.asesor_id, nombre: '' }),
    ya_es_cliente: empresaDe(l.empresa_existente_id, ctx, alcance),
    creado_en: l.creado_en.toISOString(),
  };
}
