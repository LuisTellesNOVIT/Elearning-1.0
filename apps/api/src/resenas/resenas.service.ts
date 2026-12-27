import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  MENSAJES_RESENA,
  resumirValoraciones,
  validarDatosResena,
  validarPuedeResenar,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorDeRegla, esViolacionUnica } from '../comun/errores-negocio.js';
import { exigirCursoVisible, type Lector } from '../cursos/catalogo/visibilidad.js';
import { cursoReservado, politicaDe } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type {
  FiltroResenasDto,
  GuardarResenaDto,
  GuardarResenaRespuesta,
  ListaResenasRespuesta,
} from './resenas.dto.js';

const POR_PAGINA = 10;

/**
 * Autores cuyas reseñas ve el usuario: los de su empresa (o de las empresas de su aseguradora; todos
 * para el superadmin). Una empresa no ve el nombre ni el cargo de los trabajadores de otra, también
 * en un curso del catálogo general (propuesta conservadora de P-90 #174). La RLS de resena_curso
 * (rls_usuario_visible) ya lo aplica en la base; este filtro lo repite en la API (RN-SEG-08).
 */
function filtroAutores(alcance: AlcanceSolicitud): Record<string, unknown> {
  switch (alcance.alcance) {
    case 'todo':
      return {};
    case 'aseguradora':
      return { usuario: { empresa: { aseguradora_id: alcance.aseguradora_id } } };
    case 'empresa':
    case 'sede':
    case 'propio':
      return { usuario: { empresa_id: alcance.empresa_id } };
  }
}

/** Reseñas del curso (03 §4.4 resena_curso, 07 §6, HU-T04 #64). */
@Injectable()
export class ResenasService {
  constructor(private readonly bd: BaseDatos) {}

  /**
   * PUT /cursos/{id}/resena: crea o edita mi reseña (RN-PRO-09). Una por trabajador y curso; se crea
   * publicada y al editarla conserva su estado (una oculta sigue oculta, P-90 #174).
   */
  async guardar(
    lector: Lector,
    cursoId: string,
    dto: GuardarResenaDto,
  ): Promise<GuardarResenaRespuesta> {
    const datos = validarDatosResena(dto.estrellas, dto.comentario);
    if (!datos.ok) {
      const campo = datos.error.mensaje === MENSAJES_RESENA.estrellas ? 'estrellas' : 'comentario';
      throw errorDeRegla(datos.error, campo);
    }
    const { estrellas, comentario } = datos.valor;
    const intentar = () =>
      this.bd.conAlcance(lector.alcance, (tx) =>
        this.guardarEn(tx, lector, cursoId, estrellas, comentario),
      );
    try {
      return await intentar();
    } catch (error) {
      // Dos envíos a la vez: el segundo choca con UQ (usuario_id, curso_id) y edita la creada.
      if (!esViolacionUnica(error)) throw error;
      return await intentar();
    }
  }

  private async guardarEn(
    tx: TransaccionPrisma,
    lector: Lector,
    cursoId: string,
    estrellas: number,
    comentario: string | null,
  ): Promise<GuardarResenaRespuesta> {
    const { alcance } = lector;
    const curso = await exigirCursoVisible(tx, lector, cursoId, {});
    const matriculas =
      alcance.empresa_id === null
        ? []
        : await tx.matricula.findMany({
            where: {
              usuario_id: alcance.usuario_id,
              empresa_id: alcance.empresa_id,
              curso_id: curso.id,
            },
            select: { estado: true, avance_pct: true },
            orderBy: { creado_en: 'desc' },
          });
    const puede = validarPuedeResenar(
      matriculas.map((m) => ({ estado: m.estado, avance_pct: Number(m.avance_pct) })),
    );
    if (!puede.ok) throw errorDeRegla(puede.error);

    const clave = { usuario_id: alcance.usuario_id, curso_id: curso.id };
    const existente = await tx.resenaCurso.findUnique({
      where: { usuario_id_curso_id: clave },
      select: { id: true },
    });
    const seleccion = {
      id: true,
      curso_id: true,
      estrellas: true,
      comentario: true,
      estado: true,
      actualizado_en: true,
    } as const;
    const fila =
      existente === null
        ? await tx.resenaCurso.create({
            data: { ...clave, estrellas, comentario, estado: 'publicada' },
            select: seleccion,
          })
        : await tx.resenaCurso.update({
            where: { id: existente.id },
            data: { estrellas, comentario },
            select: seleccion,
          });
    return {
      id: fila.id,
      curso_id: fila.curso_id,
      estrellas: fila.estrellas,
      comentario: fila.comentario,
      estado: fila.estado,
      actualizado_en: fila.actualizado_en.toISOString(),
      creada: existente === null,
    };
  }

  /**
   * GET /cursos/{id}/resenas: reseñas publicadas que ve el usuario, de la más reciente a la más
   * antigua, con su promedio y distribución. Las ocultas no se muestran (HU-T04).
   */
  async listar(
    lector: Lector,
    cursoId: string,
    f: FiltroResenasDto,
  ): Promise<ListaResenasRespuesta> {
    const { alcance } = lector;
    const page = f.page ?? 1;
    const porPagina = f.por_pagina ?? POR_PAGINA;
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = await exigirCursoVisible(tx, lector, cursoId, {});
      const where = {
        curso_id: curso.id,
        estado: 'publicada' as const,
        ...filtroAutores(alcance),
        // RN-SEG-15: cada reseña lleva el nombre de quien hizo el curso; la propia sí se ve.
        ...(cursoReservado(await politicaDe(tx, alcance), curso.id)
          ? { usuario_id: alcance.usuario_id }
          : {}),
      };
      const conteo = await tx.resenaCurso.groupBy({
        by: ['estrellas'],
        where,
        _count: { _all: true },
      });
      const resumen = resumirValoraciones(
        conteo.map((c) => ({ estrellas: c.estrellas, cantidad: c._count._all })),
      );
      const filas = await tx.resenaCurso.findMany({
        where,
        orderBy: [{ creado_en: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * porPagina,
        take: porPagina,
        select: {
          id: true,
          usuario_id: true,
          estrellas: true,
          comentario: true,
          creado_en: true,
          actualizado_en: true,
          usuario: {
            select: { nombres: true, apellido_paterno: true, puesto: { select: { nombre: true } } },
          },
        },
      });
      return {
        datos: filas.map((r) => ({
          id: r.id,
          estrellas: r.estrellas,
          comentario: r.comentario,
          autor: {
            nombre: `${r.usuario.nombres} ${r.usuario.apellido_paterno}`,
            cargo: r.usuario.puesto?.nombre ?? null,
          },
          propia: r.usuario_id === alcance.usuario_id,
          creado_en: r.creado_en.toISOString(),
          actualizado_en: r.actualizado_en.toISOString(),
        })),
        total: resumen.total,
        page,
        por_pagina: porPagina,
        promedio: resumen.promedio,
        distribucion: resumen.distribucion,
      };
    });
  }
}
