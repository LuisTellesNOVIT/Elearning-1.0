import { Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  ESTADOS_QUE_BLOQUEAN_ELIMINAR,
  mensajeNombreDuplicado,
  normalizarNombreEstructura,
  puedeEliminarEstructura,
  type TipoEstructura,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { empresaDestino, exigirEmpresa } from '../comun/empresa-destino.js';
import { conflicto, errorDeRegla, esViolacionUnica } from '../comun/errores-negocio.js';
import { exigirEnAlcance, noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  AreaRespuesta,
  CrearAreaDto,
  CrearPuestoDto,
  CrearSedeDto,
  EditarAreaDto,
  EditarPuestoDto,
  EditarSedeDto,
  PuestoRespuesta,
  SedeRespuesta,
} from './organizacion.dto.js';

/** Usuarios que impiden eliminar: todos salvo «inactivo» (RN-ORG-05, decisión #103). */
const usuariosQueBloquean = {
  estado: { in: [...ESTADOS_QUE_BLOQUEAN_ELIMINAR] },
  eliminado_en: null,
};

const conConteo = { _count: { select: { usuarios: { where: usuariosQueBloquean } } } } as const;

/**
 * Sedes, áreas y puestos de la empresa (HU-A02): RN-ORG-04 (nombre de 2 a 80, único en la empresa
 * sin mayúsculas ni tildes) y RN-ORG-05 (no se elimina con usuarios asignados). La lectura sigue el
 * alcance (RN-SEG-08): el supervisor ve sus sedes y todas las áreas y puestos de su empresa
 * (decisión #58).
 */
@Injectable()
export class OrganizacionService {
  constructor(private readonly bd: BaseDatos) {}

  // ── Lectura ───────────────────────────────────────────────────────────────

  listarSedes(alcance: AlcanceSolicitud, empresaId?: string): Promise<SedeRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = await tx.sede.findMany({
        where: {
          ...this.filtro(alcance, empresaId),
          ...(alcance.alcance === 'sede' ? { id: { in: alcance.sedes } } : {}),
          eliminado_en: null,
        },
        orderBy: { nombre: 'asc' },
        include: conConteo,
      });
      return filas.map((s) => ({
        id: s.id,
        empresa_id: s.empresa_id,
        nombre: s.nombre,
        region: s.region,
        direccion: s.direccion,
        activa: s.activa,
        usuarios_asignados: s._count.usuarios,
      }));
    });
  }

  listarAreas(alcance: AlcanceSolicitud, empresaId?: string): Promise<AreaRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = await tx.area.findMany({
        where: this.filtro(alcance, empresaId),
        orderBy: { nombre: 'asc' },
        include: conConteo,
      });
      return filas.map((a) => ({
        id: a.id,
        empresa_id: a.empresa_id,
        nombre: a.nombre,
        usuarios_asignados: a._count.usuarios,
      }));
    });
  }

  listarPuestos(alcance: AlcanceSolicitud, empresaId?: string): Promise<PuestoRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = await tx.puesto.findMany({
        where: this.filtro(alcance, empresaId),
        orderBy: { nombre: 'asc' },
        include: conConteo,
      });
      return filas.map((p) => ({
        id: p.id,
        empresa_id: p.empresa_id,
        nombre: p.nombre,
        nivel: p.nivel,
        alto_riesgo: p.alto_riesgo,
        usuarios_asignados: p._count.usuarios,
      }));
    });
  }

  /**
   * Empresa de la estructura según el alcance. La sede del supervisor la afina `listarSedes`; sus
   * áreas y puestos son los de toda su empresa (decisión #58).
   */
  private filtro(alcance: AlcanceSolicitud, empresaId?: string): Record<string, unknown> {
    const pedida = empresaId === undefined ? {} : { empresa_id: empresaId };
    switch (alcance.alcance) {
      case 'todo':
        return pedida;
      case 'aseguradora':
        return { ...pedida, empresa: { aseguradora_id: alcance.aseguradora_id } };
      case 'empresa':
      case 'sede':
      case 'propio':
        return { empresa_id: alcance.empresa_id };
    }
  }

  // ── Alta y edición ───────────────────────────────────────────────────────

  async crearSede(alcance: AlcanceSolicitud, dto: CrearSedeDto): Promise<SedeRespuesta> {
    const nombre = this.nombre(dto.nombre);
    const empresaId = empresaDestino(alcance, dto.empresa_id);
    return this.escribir('sede', alcance, async (tx) => {
      await exigirEmpresa(tx, empresaId);
      await this.exigirNombreLibre(tx, 'sede', empresaId, nombre);
      const s = await tx.sede.create({
        data: {
          empresa_id: empresaId,
          nombre,
          region: vacioANulo(dto.region),
          direccion: vacioANulo(dto.direccion),
        },
      });
      return { ...s, usuarios_asignados: 0 };
    }).then(sinFechas);
  }

  async editarSede(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarSedeDto,
  ): Promise<SedeRespuesta> {
    const nombre = dto.nombre === undefined ? undefined : this.nombre(dto.nombre);
    return this.escribir('sede', alcance, async (tx) => {
      const sede = await this.buscar(tx, alcance, 'sede', id);
      if (nombre !== undefined)
        await this.exigirNombreLibre(tx, 'sede', sede.empresa_id, nombre, id);
      const s = await tx.sede.update({
        where: { id },
        data: {
          ...(nombre === undefined ? {} : { nombre }),
          ...(dto.region === undefined ? {} : { region: vacioANulo(dto.region) }),
          ...(dto.direccion === undefined ? {} : { direccion: vacioANulo(dto.direccion) }),
          ...(dto.activa === undefined ? {} : { activa: dto.activa }),
        },
        include: conConteo,
      });
      return { ...s, usuarios_asignados: s._count.usuarios };
    }).then(sinFechas);
  }

  async crearArea(alcance: AlcanceSolicitud, dto: CrearAreaDto): Promise<AreaRespuesta> {
    const nombre = this.nombre(dto.nombre);
    const empresaId = empresaDestino(alcance, dto.empresa_id);
    return this.escribir('area', alcance, async (tx) => {
      await exigirEmpresa(tx, empresaId);
      await this.exigirNombreLibre(tx, 'area', empresaId, nombre);
      const a = await tx.area.create({ data: { empresa_id: empresaId, nombre } });
      return { id: a.id, empresa_id: a.empresa_id, nombre: a.nombre, usuarios_asignados: 0 };
    });
  }

  async editarArea(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarAreaDto,
  ): Promise<AreaRespuesta> {
    const nombre = this.nombre(dto.nombre);
    return this.escribir('area', alcance, async (tx) => {
      const area = await this.buscar(tx, alcance, 'area', id);
      await this.exigirNombreLibre(tx, 'area', area.empresa_id, nombre, id);
      const a = await tx.area.update({ where: { id }, data: { nombre }, include: conConteo });
      return {
        id: a.id,
        empresa_id: a.empresa_id,
        nombre: a.nombre,
        usuarios_asignados: a._count.usuarios,
      };
    });
  }

  async crearPuesto(alcance: AlcanceSolicitud, dto: CrearPuestoDto): Promise<PuestoRespuesta> {
    const nombre = this.nombre(dto.nombre);
    const empresaId = empresaDestino(alcance, dto.empresa_id);
    return this.escribir('puesto', alcance, async (tx) => {
      await exigirEmpresa(tx, empresaId);
      await this.exigirNombreLibre(tx, 'puesto', empresaId, nombre);
      const p = await tx.puesto.create({
        data: { empresa_id: empresaId, nombre, nivel: dto.nivel, alto_riesgo: dto.alto_riesgo },
      });
      return {
        id: p.id,
        empresa_id: p.empresa_id,
        nombre: p.nombre,
        nivel: p.nivel,
        alto_riesgo: p.alto_riesgo,
        usuarios_asignados: 0,
      };
    });
  }

  async editarPuesto(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarPuestoDto,
  ): Promise<PuestoRespuesta> {
    const nombre = dto.nombre === undefined ? undefined : this.nombre(dto.nombre);
    return this.escribir('puesto', alcance, async (tx) => {
      const puesto = await this.buscar(tx, alcance, 'puesto', id);
      if (nombre !== undefined)
        await this.exigirNombreLibre(tx, 'puesto', puesto.empresa_id, nombre, id);
      const p = await tx.puesto.update({
        where: { id },
        data: {
          ...(nombre === undefined ? {} : { nombre }),
          ...(dto.nivel === undefined ? {} : { nivel: dto.nivel }),
          ...(dto.alto_riesgo === undefined ? {} : { alto_riesgo: dto.alto_riesgo }),
        },
        include: conConteo,
      });
      return {
        id: p.id,
        empresa_id: p.empresa_id,
        nombre: p.nombre,
        nivel: p.nivel,
        alto_riesgo: p.alto_riesgo,
        usuarios_asignados: p._count.usuarios,
      };
    });
  }

  // ── Eliminación (RN-ORG-05) ──────────────────────────────────────────────

  /**
   * RN-ORG-05: con usuarios asignados que no están inactivos responde 409 con su número. La sede
   * tiene borrado lógico. El área y el puesto no (03): los usuarios inactivos que aún los tienen se
   * desvinculan antes de borrarlos, porque no impiden la eliminación (decisión #103). Queda auditado
   * (RN-SEG-12).
   */
  async eliminar(
    alcance: AlcanceSolicitud,
    tipo: TipoEstructura,
    id: string,
    ip: string | null,
  ): Promise<void> {
    await this.escribir(tipo, alcance, async (tx) => {
      const registro = await this.buscar(tx, alcance, tipo, id);
      const campo = `${tipo}_id` as const;
      const asignados = await tx.usuario.count({ where: { [campo]: id, ...usuariosQueBloquean } });
      const permitido = puedeEliminarEstructura(tipo, asignados);
      if (!permitido.ok) throw errorDeRegla(permitido.error);

      let desvinculados = 0;
      if (tipo === 'sede') {
        await tx.sede.update({ where: { id }, data: { eliminado_en: new Date() } });
      } else {
        desvinculados = (
          await tx.usuario.updateMany({ where: { [campo]: id }, data: { [campo]: null } })
        ).count;
        if (tipo === 'area') await tx.area.delete({ where: { id } });
        else await tx.puesto.delete({ where: { id } });
      }
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: registro.empresa_id,
        accion: `${tipo}.eliminar`,
        entidad: tipo,
        entidad_id: id,
        antes: { nombre: registro.nombre },
        despues:
          tipo === 'sede'
            ? { eliminado: true }
            : { eliminado: true, usuarios_inactivos_desvinculados: desvinculados },
        ip,
      });
    });
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  private nombre(texto: string): string {
    const r = normalizarNombreEstructura(texto);
    if (!r.ok) throw errorDeRegla(r.error, 'nombre');
    return r.valor;
  }

  /** Busca el registro y exige que esté en el alcance; si no, 404 (decisión #9). */
  private async buscar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    tipo: TipoEstructura,
    id: string,
  ): Promise<{ empresa_id: string; nombre: string }> {
    const incluir = { empresa: { select: { aseguradora_id: true } } } as const;
    const fila =
      tipo === 'sede'
        ? await tx.sede.findFirst({ where: { id, eliminado_en: null }, include: incluir })
        : tipo === 'area'
          ? await tx.area.findFirst({ where: { id }, include: incluir })
          : await tx.puesto.findFirst({ where: { id }, include: incluir });
    if (fila === null) throw noEncontrado();
    return exigirEnAlcance(alcance, {
      empresa_id: fila.empresa_id,
      aseguradora_id: fila.empresa.aseguradora_id,
      nombre: fila.nombre,
    });
  }

  /**
   * RN-ORG-04: mismo criterio que el índice único `lower(sin_tildes(nombre))` de la base. El índice
   * de la sede no excluye las eliminadas, así que tampoco se excluyen aquí.
   */
  private async exigirNombreLibre(
    tx: TransaccionPrisma,
    tipo: TipoEstructura,
    empresaId: string,
    nombre: string,
    excepto?: string,
  ): Promise<void> {
    // Una consulta parametrizada por tabla: nunca SQL armado con texto (#142).
    const id = excepto ?? null;
    const filas = await {
      sede: () => tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM sede
        WHERE empresa_id = ${empresaId}::uuid
          AND lower(public.sin_tildes(nombre)) = lower(public.sin_tildes(${nombre}))
          AND (${id}::uuid IS NULL OR id <> ${id}::uuid)`,
      area: () => tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM area
        WHERE empresa_id = ${empresaId}::uuid
          AND lower(public.sin_tildes(nombre)) = lower(public.sin_tildes(${nombre}))
          AND (${id}::uuid IS NULL OR id <> ${id}::uuid)`,
      puesto: () => tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM puesto
        WHERE empresa_id = ${empresaId}::uuid
          AND lower(public.sin_tildes(nombre)) = lower(public.sin_tildes(${nombre}))
          AND (${id}::uuid IS NULL OR id <> ${id}::uuid)`,
    }[tipo]();
    if ((filas[0]?.n ?? 0) > 0) throw conflicto(mensajeNombreDuplicado(tipo));
  }

  /** Transacción de escritura; un choque con el índice único (carrera) también es 409 RN-ORG-04. */
  private async escribir<T>(
    tipo: TipoEstructura,
    alcance: AlcanceSolicitud,
    trabajo: (tx: TransaccionPrisma) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.bd.conAlcance(alcance, trabajo);
    } catch (error) {
      if (esViolacionUnica(error)) throw conflicto(mensajeNombreDuplicado(tipo));
      throw error;
    }
  }
}

function vacioANulo(texto: string | null | undefined): string | null {
  if (texto === undefined || texto === null) return null;
  const limpio = texto.trim();
  return limpio === '' ? null : limpio;
}

function sinFechas(s: {
  id: string;
  empresa_id: string;
  nombre: string;
  region: string | null;
  direccion: string | null;
  activa: boolean;
  usuarios_asignados: number;
}): SedeRespuesta {
  return {
    id: s.id,
    empresa_id: s.empresa_id,
    nombre: s.nombre,
    region: s.region,
    direccion: s.direccion,
    activa: s.activa,
    usuarios_asignados: s.usuarios_asignados,
  };
}
