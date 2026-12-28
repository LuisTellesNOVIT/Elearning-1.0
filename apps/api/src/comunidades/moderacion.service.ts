import { Inject, Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import { debeMostrarse, type EstadoPublicacion } from '@novit/reglas';
import { urlFotoUsuario } from '../acceso/foto-perfil.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { conflicto, errorValidacion } from '../comun/errores-negocio.js';
import { noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  type AccesoComunidad,
  accesoA,
  autorVisible,
  exigirActiva,
  inicialesDe,
  nombreDe,
  SELECCION_COMUNIDAD,
  sinNombre,
  sinPermisoComunidad,
} from './acceso-comunidad.js';
import type {
  ContenidoReportadoRespuesta,
  ListaReportesRespuesta,
  ResolucionRespuesta,
  ResolverReportesDto,
} from './comunidades.dto.js';

interface Contenido {
  tipo: 'publicacion' | 'comentario';
  id: string;
  publicacion_id: string;
  comunidad_id: string;
  autor: { id: string; nombres: string; apellido_paterno: string; foto_url: string | null };
  texto: string;
  estado: EstadoPublicacion;
}

/**
 * Moderación del contenido reportado (RN-COM-07, RN-COM-09; decisiones #44 y #113; P-132 #253,
 * P-158 #322). GET · PATCH /reportes-contenido con el permiso comunidad.moderar:
 * - admin_empresa: las comunidades de su empresa;
 * - supervisor: las de tipo sede de las sedes de sus roles, aunque no sea miembro;
 * - trabajador (o supervisor) moderador: las comunidades donde lo nombraron. Un trabajador que no
 *   modera ninguna recibe 403 (CP-COM-11).
 * Nadie resuelve los reportes de su propio contenido (403). «Revisado» deja el contenido oculto;
 * «Descartado» lo vuelve a mostrar si no le queda ningún reporte abierto ni revisado. Quién resolvió
 * y cuándo queda en registro_auditoria (P-132).
 */
@Injectable()
export class ModeracionService {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
  ) {}

  async listar(alcance: AlcanceSolicitud): Promise<ListaReportesRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      await this.exigirQueModere(tx, alcance);
      // La RLS deja ver los reportes propios y los de las comunidades que se moderan.
      const reportes = await tx.reporteContenido.findMany({
        where: { estado: 'abierto' },
        select: { publicacion_id: true, comentario_id: true, motivo: true, creado_en: true },
        orderBy: { creado_en: 'desc' },
      });
      const grupos = new Map<string, { motivos: Set<string>; abiertos: number; ultimo: Date }>();
      for (const r of reportes) {
        const clave =
          r.publicacion_id !== null ? `p:${r.publicacion_id}` : `c:${r.comentario_id ?? ''}`;
        const g = grupos.get(clave) ?? { motivos: new Set(), abiertos: 0, ultimo: r.creado_en };
        g.motivos.add(r.motivo);
        g.abiertos += 1;
        if (r.creado_en > g.ultimo) g.ultimo = r.creado_en;
        grupos.set(clave, g);
      }
      const datos: ContenidoReportadoRespuesta[] = [];
      const accesos = new Map<string, AccesoComunidad | null>();
      for (const [clave, g] of grupos) {
        const [tipo, id = ''] = clave.split(':');
        const contenido = await this.contenido(
          tx,
          tipo === 'p' ? { publicacionId: id } : { comentarioId: id },
        );
        if (contenido === null || contenido.estado === 'eliminada') continue;
        if (!accesos.has(contenido.comunidad_id)) {
          accesos.set(
            contenido.comunidad_id,
            await this.acceso(tx, alcance, contenido.comunidad_id),
          );
        }
        const acceso = accesos.get(contenido.comunidad_id) ?? null;
        // Solo lo que modera en comunidades activas; lo propio no lo resuelve (decisión #113).
        if (acceso === null || !acceso.modera || acceso.comunidad.estado !== 'activa') continue;
        if (contenido.autor.id === alcance.usuario_id) continue;
        datos.push({
          tipo: contenido.tipo,
          id: contenido.id,
          publicacion_id: contenido.publicacion_id,
          comunidad_id: contenido.comunidad_id,
          comunidad: acceso.comunidad.nombre,
          autor: autorVisible(
            {
              id: contenido.autor.id,
              nombre: nombreDe(contenido.autor),
              iniciales: inicialesDe(contenido.autor),
              distintivo: null,
              foto_url: await urlFotoUsuario(this.almacen, contenido.autor.foto_url),
            },
            await sinNombre(tx, alcance, [contenido.autor.id]),
          ),
          texto: contenido.texto,
          estado: contenido.estado,
          reportes_abiertos: g.abiertos,
          motivos: [...g.motivos].sort(),
          ultimo_reporte_en: g.ultimo.toISOString(),
          propio: false,
        });
      }
      datos.sort((a, b) => b.ultimo_reporte_en.localeCompare(a.ultimo_reporte_en));
      return { datos };
    });
  }

  async resolver(
    alcance: AlcanceSolicitud,
    dto: ResolverReportesDto,
  ): Promise<ResolucionRespuesta> {
    if ((dto.publicacion_id === undefined) === (dto.comentario_id === undefined)) {
      throw errorValidacion([
        {
          campo: 'publicacion_id',
          codigo: 'RN-COM-07',
          mensaje: 'Indica la publicación o el comentario reportado.',
        },
      ]);
    }
    return this.bd.conAlcance(alcance, async (tx) => {
      await this.exigirQueModere(tx, alcance);
      const ref =
        dto.publicacion_id !== undefined
          ? { publicacionId: dto.publicacion_id }
          : { comentarioId: dto.comentario_id ?? '' };
      const contenido = await this.contenido(tx, ref);
      if (contenido === null) throw noEncontrado();
      const acceso = await this.acceso(tx, alcance, contenido.comunidad_id);
      // Fuera de lo que modera, no existe (CP-COM-13, CP-COM-15).
      if (acceso === null || !acceso.modera) throw noEncontrado();
      if (contenido.autor.id === alcance.usuario_id) {
        throw sinPermisoComunidad('No puedes resolver los reportes de tu propio contenido.');
      }
      exigirActiva(acceso);
      const where =
        contenido.tipo === 'publicacion'
          ? { publicacion_id: contenido.id }
          : { comentario_id: contenido.id };
      const r = await tx.reporteContenido.updateMany({
        where: { ...where, estado: 'abierto' },
        data: { estado: dto.estado },
      });
      if (r.count === 0) {
        throw conflicto('Este contenido no tiene reportes abiertos.', 'TRANSICION_INVALIDA');
      }
      const [abiertos, revisados] = await Promise.all([
        tx.reporteContenido.count({ where: { ...where, estado: 'abierto' } }),
        tx.reporteContenido.count({ where: { ...where, estado: 'revisado' } }),
      ]);
      let estado: EstadoPublicacion = contenido.estado;
      if (dto.estado === 'revisado' && estado === 'publicada') estado = 'oculta';
      if (dto.estado === 'descartado' && debeMostrarse(estado, { abiertos, revisados })) {
        estado = 'publicada';
      }
      if (estado !== contenido.estado) {
        if (contenido.tipo === 'publicacion') {
          await tx.publicacion.update({ where: { id: contenido.id }, data: { estado } });
        } else {
          await tx.comentario.update({ where: { id: contenido.id }, data: { estado } });
        }
      }
      await registrarAuditoria(tx, {
        accion: `reporte_contenido.${dto.estado}`,
        entidad: contenido.tipo,
        entidad_id: contenido.id,
        usuario_id: alcance.usuario_id,
        empresa_id: acceso.comunidad.empresa_id,
        antes: { estado: contenido.estado, reportes_abiertos: r.count + abiertos },
        despues: { estado, reportes: dto.estado, resueltos: r.count },
      });
      return { resueltos: r.count, estado_contenido: estado };
    });
  }

  /**
   * El trabajador tiene comunidad.moderar con alcance «comunidades que modera» (decisión #113): si no
   * modera ninguna comunidad activa, 403 SIN_PERMISO (CP-COM-11).
   */
  private async exigirQueModere(tx: TransaccionPrisma, alcance: AlcanceSolicitud): Promise<void> {
    if (alcance.alcance !== 'propio') return;
    const modera = await tx.miembroComunidad.count({
      where: {
        usuario_id: alcance.usuario_id,
        rol: 'moderador',
        comunidad: { estado: 'activa' },
      },
    });
    if (modera === 0) throw sinPermiso();
  }

  private async acceso(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    comunidadId: string,
  ): Promise<AccesoComunidad | null> {
    const c = await tx.comunidad.findUnique({
      where: { id: comunidadId },
      select: SELECCION_COMUNIDAD,
    });
    if (c === null || c.empresa_id !== alcance.empresa_id) return null;
    return accesoA(tx, alcance, c);
  }

  /** Contenido reportado a la vista (la RLS lo limita a las comunidades que la persona ve). */
  private async contenido(
    tx: TransaccionPrisma,
    ref: { publicacionId?: string; comentarioId?: string },
  ): Promise<Contenido | null> {
    const autor = {
      select: { id: true, nombres: true, apellido_paterno: true, foto_url: true },
    } as const;
    if (ref.publicacionId !== undefined) {
      const p = await tx.publicacion.findUnique({
        where: { id: ref.publicacionId },
        select: { id: true, comunidad_id: true, texto: true, estado: true, autor },
      });
      if (p === null) return null;
      return {
        tipo: 'publicacion',
        id: p.id,
        publicacion_id: p.id,
        comunidad_id: p.comunidad_id,
        autor: p.autor,
        texto: p.texto,
        estado: p.estado,
      };
    }
    const k = await tx.comentario.findUnique({
      where: { id: ref.comentarioId ?? '' },
      select: {
        id: true,
        texto: true,
        estado: true,
        publicacion_id: true,
        autor,
        publicacion: { select: { comunidad_id: true } },
      },
    });
    if (k === null) return null;
    return {
      tipo: 'comentario',
      id: k.id,
      publicacion_id: k.publicacion_id,
      comunidad_id: k.publicacion.comunidad_id,
      autor: k.autor,
      texto: k.texto,
      estado: k.estado,
    };
  }
}
