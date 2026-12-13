import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ejecutarConAlcance, type TransaccionPrisma } from '@novit/db';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import {
  type AlcanceSolicitud,
  contextoRls,
  exigirEnAlcance,
  filtroDeAlcance,
  noEncontrado,
} from '../seguridad/index.js';
import { registrarAuditoriaSso } from './auditoria-sso.js';
import type { ProveedorSso } from './dominio.js';
import type { ActualizarConexionSsoDto, ConexionSsoDto, CrearConexionSsoDto } from './sso.dto.js';

/** P-70 (#132): una conexión repetida (empresa, proveedor y dominio) responde 409. */
export const MENSAJE_CONEXION_REPETIDA =
  'Ya existe una conexión de ese proveedor para ese dominio.';

export const MENSAJE_EMPRESA_OBLIGATORIA = 'Elige la empresa de la conexión.';

interface FilaConexion {
  id: string;
  empresa_id: string;
  proveedor: ProveedorSso;
  dominio_permitido: string;
  activa: boolean;
  creado_en: Date;
  actualizado_en: Date;
}

const CAMPOS = {
  id: true,
  empresa_id: true,
  proveedor: true,
  dominio_permitido: true,
  activa: true,
  creado_en: true,
  actualizado_en: true,
} as const;

function aDto(fila: FilaConexion): ConexionSsoDto {
  return {
    ...fila,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
  };
}

/** Lo que se audita de una conexión: sin fechas, que no aportan al cambio. */
function paraAuditoria(fila: FilaConexion): Record<string, unknown> {
  return {
    empresa_id: fila.empresa_id,
    proveedor: fila.proveedor,
    dominio_permitido: fila.dominio_permitido,
    activa: fila.activa,
  };
}

/**
 * Conexiones SSO de la empresa (`conexion_sso`, HU-A12, decisión #8). Permiso sso.gestionar:
 * admin_empresa en su empresa y superadmin en todas (RN-SEG-08). Cada consulta corre con la RLS
 * del alcance (#52) y cada cambio queda auditado en la misma transacción (RN-SEG-12).
 */
@Injectable()
export class ConexionesSsoService {
  constructor(@Inject(BaseDatos) private readonly baseDatos: BaseDatos) {}

  private conAlcance<T>(alcance: AlcanceSolicitud, trabajo: (tx: TransaccionPrisma) => Promise<T>) {
    return ejecutarConAlcance(this.baseDatos.cliente, contextoRls(alcance), trabajo);
  }

  async listar(alcance: AlcanceSolicitud, empresaId?: string): Promise<ConexionSsoDto[]> {
    return this.conAlcance(alcance, async (tx) => {
      const filas = await tx.conexionSso.findMany({
        where: {
          AND: [filtroDeAlcance(alcance), empresaId === undefined ? {} : { empresa_id: empresaId }],
        },
        select: CAMPOS,
        orderBy: [{ proveedor: 'asc' }, { dominio_permitido: 'asc' }, { creado_en: 'asc' }],
      });
      return filas.map(aDto);
    });
  }

  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearConexionSsoDto,
    ip: string | undefined,
  ): Promise<ConexionSsoDto> {
    const empresaId = this.empresaDestino(alcance, dto.empresa_id);
    return this.conAlcance(alcance, async (tx) => {
      const empresa = await tx.empresa.findFirst({
        where: { id: empresaId, eliminado_en: null },
        select: { id: true },
      });
      exigirEnAlcance(alcance, empresa === null ? null : { empresa_id: empresa.id });
      await this.exigirSinRepetir(tx, empresaId, dto.proveedor, dto.dominio_permitido);
      const fila = await tx.conexionSso.create({
        data: {
          empresa_id: empresaId,
          proveedor: dto.proveedor,
          dominio_permitido: dto.dominio_permitido,
          activa: dto.activa ?? true,
        },
        select: CAMPOS,
      });
      await registrarAuditoriaSso(tx, {
        accion: 'sso.crear',
        entidad: 'conexion_sso',
        entidad_id: fila.id,
        usuario_id: alcance.usuario_id,
        empresa_id: fila.empresa_id,
        despues: paraAuditoria(fila),
        ip,
      });
      return aDto(fila);
    });
  }

  async actualizar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: ActualizarConexionSsoDto,
    ip: string | undefined,
  ): Promise<ConexionSsoDto> {
    return this.conAlcance(alcance, async (tx) => {
      const antes = exigirEnAlcance(alcance, await this.buscar(tx, id));
      const cambios = {
        proveedor: dto.proveedor ?? antes.proveedor,
        dominio_permitido: dto.dominio_permitido ?? antes.dominio_permitido,
        activa: dto.activa ?? antes.activa,
      };
      const cambia =
        cambios.proveedor !== antes.proveedor ||
        cambios.dominio_permitido !== antes.dominio_permitido ||
        cambios.activa !== antes.activa;
      if (!cambia) return aDto(antes);
      if (
        cambios.proveedor !== antes.proveedor ||
        cambios.dominio_permitido !== antes.dominio_permitido
      ) {
        await this.exigirSinRepetir(
          tx,
          antes.empresa_id,
          cambios.proveedor,
          cambios.dominio_permitido,
          id,
        );
      }
      const despues = await tx.conexionSso.update({ where: { id }, data: cambios, select: CAMPOS });
      await registrarAuditoriaSso(tx, {
        accion: 'sso.editar',
        entidad: 'conexion_sso',
        entidad_id: id,
        usuario_id: alcance.usuario_id,
        empresa_id: antes.empresa_id,
        antes: paraAuditoria(antes),
        despues: paraAuditoria(despues),
        ip,
      });
      return aDto(despues);
    });
  }

  async eliminar(alcance: AlcanceSolicitud, id: string, ip: string | undefined): Promise<void> {
    await this.conAlcance(alcance, async (tx) => {
      const antes = exigirEnAlcance(alcance, await this.buscar(tx, id));
      await tx.conexionSso.delete({ where: { id } });
      await registrarAuditoriaSso(tx, {
        accion: 'sso.eliminar',
        entidad: 'conexion_sso',
        entidad_id: id,
        usuario_id: alcance.usuario_id,
        empresa_id: antes.empresa_id,
        antes: paraAuditoria(antes),
        ip,
      });
    });
  }

  /**
   * El admin de empresa crea conexiones solo en su empresa; si manda otra, 404 como si no existiera
   * (decisión #9). El superadmin debe elegir la empresa.
   */
  private empresaDestino(alcance: AlcanceSolicitud, pedida: string | undefined): string {
    if (alcance.alcance === 'todo') {
      if (pedida === undefined) {
        throw new ErrorApi('VALIDACION', 'Hay campos inválidos.', HttpStatus.UNPROCESSABLE_ENTITY, [
          { campo: 'empresa_id', codigo: 'obligatorio', mensaje: MENSAJE_EMPRESA_OBLIGATORIA },
        ]);
      }
      return pedida;
    }
    const propia = alcance.empresa_id;
    if (propia === null || (pedida !== undefined && pedida !== propia)) throw noEncontrado();
    return propia;
  }

  private buscar(tx: TransaccionPrisma, id: string): Promise<FilaConexion | null> {
    return tx.conexionSso.findUnique({ where: { id }, select: CAMPOS });
  }

  private async exigirSinRepetir(
    tx: TransaccionPrisma,
    empresaId: string,
    proveedor: ProveedorSso,
    dominio: string,
    excepto?: string,
  ): Promise<void> {
    const repetida = await tx.conexionSso.findFirst({
      where: {
        empresa_id: empresaId,
        proveedor,
        dominio_permitido: dominio,
        ...(excepto === undefined ? {} : { id: { not: excepto } }),
      },
      select: { id: true },
    });
    if (repetida !== null) {
      throw new ErrorApi('CONFLICTO', MENSAJE_CONEXION_REPETIDA, HttpStatus.CONFLICT);
    }
  }
}
