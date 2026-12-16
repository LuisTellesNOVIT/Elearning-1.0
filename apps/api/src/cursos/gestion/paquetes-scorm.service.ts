import { Injectable } from '@nestjs/common';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type {
  ConsultaPaquetesScormDto,
  ListaPaquetesScormRespuesta,
  PaqueteScormFilaRespuesta,
} from './paquetes-scorm.dto.js';

export const POR_PAGINA_SCORM = 50;

type EstadoScorm = 'procesando' | 'listo' | 'error';

/** Etiquetas del estado del procesamiento (T-19 #184) en la lista «Contenido SCORM». */
export const ETIQUETA_ESTADO_SCORM: Record<EstadoScorm, string> = {
  procesando: 'Procesando',
  listo: 'Listo',
  error: 'Con error',
};

/** Fila leída de la base: lección SCORM con su curso, su recurso y el último paquete. */
export interface FilaLeccionScorm {
  id: string;
  titulo: string;
  orden: number;
  modulo: {
    orden: number;
    curso: {
      id: string;
      codigo: string;
      titulo: string;
      empresa: { razon_social: string } | null;
    };
  };
  recurso: {
    bytes: bigint;
    paquetes: {
      id: string;
      estado: EstadoScorm;
      version_scorm: 'v1_2' | 'v2004';
      error: string | null;
      creado_en: Date;
    }[];
  } | null;
}

/**
 * Fila de la lista (P-161 #339): la versión solo se muestra con el paquete listo, porque mientras
 * se procesa la base guarda un valor provisional (como `respuestaPaquete` del editor, T-19 #184).
 * La empresa solo la ve el superadmin. `null` si la lección no tiene paquete.
 */
export function filaPaqueteScorm(
  l: FilaLeccionScorm,
  verEmpresa: boolean,
): PaqueteScormFilaRespuesta | null {
  const p = l.recurso?.paquetes[0];
  if (l.recurso === null || p === undefined) return null;
  const c = l.modulo.curso;
  return {
    id: p.id,
    curso: { id: c.id, codigo: c.codigo, titulo: c.titulo },
    leccion: { id: l.id, titulo: l.titulo, modulo_orden: l.modulo.orden, orden: l.orden },
    version_scorm: p.estado === 'listo' ? (p.version_scorm === 'v1_2' ? '1.2' : '2004') : null,
    bytes: Number(l.recurso.bytes),
    subido_en: p.creado_en.toISOString(),
    estado: { codigo: p.estado, etiqueta: ETIQUETA_ESTADO_SCORM[p.estado] },
    error: p.estado === 'error' ? p.error : null,
    empresa: verEmpresa ? (c.empresa?.razon_social ?? 'Catálogo general') : null,
  };
}

/**
 * «Contenido SCORM» del admin (T-49 #340, P-161 #339): GET /gestion/scorm, solo lectura. Paquetes
 * de las lecciones SCORM de los cursos de la empresa (RN-CUR-10); el superadmin ve todos. Subir y
 * reemplazar siguen en el editor (HU-A03). La RLS aísla además por empresa (RN-SEG-08).
 */
@Injectable()
export class PaquetesScormService {
  constructor(private readonly bd: BaseDatos) {}

  async listar(
    alcance: AlcanceSolicitud,
    consulta: ConsultaPaquetesScormDto,
  ): Promise<ListaPaquetesScormRespuesta> {
    if (alcance.alcance !== 'empresa' && alcance.alcance !== 'todo') throw sinPermiso();
    const page = consulta.page ?? 1;
    const deCursos = {
      eliminado_en: null,
      ...(alcance.alcance === 'empresa' ? { empresa_id: alcance.empresa_id ?? '' } : {}),
    };
    const conScorm = { tipo: 'scorm' as const, recurso: { paquetes: { some: {} } } };

    return this.bd.conAlcance(alcance, async (tx) => {
      if (consulta.curso_id !== undefined) {
        const curso = await tx.curso.findFirst({
          where: { id: consulta.curso_id, ...deCursos },
          select: { id: true },
        });
        if (curso === null) throw noEncontrado();
      }
      const where = {
        ...conScorm,
        modulo: {
          curso: {
            ...deCursos,
            ...(consulta.curso_id === undefined ? {} : { id: consulta.curso_id }),
          },
        },
      };
      // Una consulta tras otra: la transacción usa una sola conexión (#95 B10).
      const total = await tx.leccion.count({ where });
      const filas = await tx.leccion.findMany({
        where,
        orderBy: [
          { modulo: { curso: { titulo: 'asc' } } },
          { modulo: { orden: 'asc' } },
          { orden: 'asc' },
        ],
        skip: (page - 1) * POR_PAGINA_SCORM,
        take: POR_PAGINA_SCORM,
        select: {
          id: true,
          titulo: true,
          orden: true,
          modulo: {
            select: {
              orden: true,
              curso: {
                select: {
                  id: true,
                  codigo: true,
                  titulo: true,
                  empresa: { select: { razon_social: true } },
                },
              },
            },
          },
          recurso: {
            select: {
              bytes: true,
              paquetes: {
                orderBy: { creado_en: 'desc' },
                take: 1,
                select: {
                  id: true,
                  estado: true,
                  version_scorm: true,
                  error: true,
                  creado_en: true,
                },
              },
            },
          },
        },
      });
      const cursos = await tx.curso.findMany({
        where: { ...deCursos, modulos: { some: { lecciones: { some: conScorm } } } },
        orderBy: { titulo: 'asc' },
        select: { id: true, titulo: true },
      });
      const verEmpresa = alcance.alcance === 'todo';
      return {
        datos: filas
          .map((f) => filaPaqueteScorm(f, verEmpresa))
          .filter((f): f is PaqueteScormFilaRespuesta => f !== null),
        total,
        page,
        por_pagina: POR_PAGINA_SCORM,
        cursos: cursos.map((c) => ({ id: c.id, nombre: c.titulo })),
      };
    });
  }
}
