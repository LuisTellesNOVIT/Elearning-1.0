import { Injectable } from '@nestjs/common';
import { BaseDatos } from '../base-datos/base-datos.js';
import { MatriculaService } from '../matricula/matricula.service.js';
import { MisPracticasService } from '../practicas/mis-practicas.service.js';
import { MisRepasosService } from '../repasos/mis-repasos.service.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { InicioRespuesta } from './inicio.dto.js';
import {
  matriculaParaContinuar,
  pendientesObligatorios,
  porTerminar,
  resumenDeLecciones,
  siguienteLeccion,
} from './inicio.js';

/**
 * Inicio del trabajador (HU-T02, #62) en la etapa 1, según las propuestas de #154 y #155: cursos
 * obligatorios pendientes y «Continúa donde lo dejaste». Solo lectura y solo lo propio (RN-SEG-08):
 * reutiliza Mis cursos (GET /me/matriculas, con su avance RN-PRO-03 y estado RN-CER-07) y agrega la
 * última actividad de progreso_leccion, que Mis cursos no trae.
 */
@Injectable()
export class InicioService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly matriculas: MatriculaService,
    private readonly repasos: MisRepasosService,
    private readonly practicas: MisPracticasService,
  ) {}

  async inicio(alcance: AlcanceSolicitud): Promise<InicioRespuesta> {
    const { datos } = await this.matriculas.misMatriculas(alcance);
    const pendientes = pendientesObligatorios(datos);
    // T-160 (#601) y T-170 (#621): vienen aquí para que Inicio no haga otra solicitud.
    const [certificados_por_vencer, repasos, practicas] = await Promise.all([
      this.certificadosPorVencer(alcance),
      this.repasos.pendientes(alcance),
      this.practicas.mias(alcance),
    ]);
    const base = {
      pendientes,
      certificados_por_vencer,
      repasos,
      practicas,
      situacion: {
        por_terminar: datos.filter(porTerminar).map((m) => ({
          curso_id: m.curso.id,
          titulo: m.curso.titulo,
          avance_pct: m.avance_pct,
          fecha_limite: m.fecha_limite,
        })),
        ...(await this.certificadosVigentes(alcance)),
      },
    };
    const enCurso = datos.filter((m) => m.estado === 'en_curso').map((m) => m.id);
    if (enCurso.length === 0) return { ...base, continuar: null };

    const progreso = await this.bd.conAlcance(alcance, (tx) =>
      tx.progresoLeccion.findMany({
        // Las matrículas ya son del usuario; la RLS y este filtro aíslan además por empresa.
        where: { matricula_id: { in: enCurso }, matricula: { usuario_id: alcance.usuario_id } },
        orderBy: [{ actualizado_en: 'desc' }, { id: 'asc' }],
        select: {
          matricula_id: true,
          actualizado_en: true,
          leccion_id: true,
          estado: true,
        },
      }),
    );
    const elegida = matriculaParaContinuar(datos, progreso);
    if (elegida === null) return { ...base, continuar: null };
    const propio = progreso.filter((p) => p.matricula_id === elegida.id);
    const ultima = propio[0];
    const hechas = new Set(
      propio.filter((p) => p.estado === 'completada').map((p) => p.leccion_id),
    );
    const filas = await this.bd.conAlcance(alcance, (tx) =>
      tx.leccion.findMany({
        where: { modulo: { curso_id: elegida.curso.id } },
        orderBy: [{ modulo: { orden: 'asc' } }, { orden: 'asc' }],
        select: {
          id: true,
          titulo: true,
          tipo: true,
          duracion_min: true,
          modulo: { select: { titulo: true, orden: true } },
        },
      }),
    );
    const lecciones = filas.map((l) => ({ ...l, completada: hechas.has(l.id) }));
    const sigue = ultima ? siguienteLeccion(lecciones, ultima.leccion_id) : null;
    return {
      ...base,
      continuar: {
        matricula: elegida,
        leccion: sigue && {
          id: sigue.id,
          titulo: sigue.titulo,
          tipo: sigue.tipo,
          duracion_min: sigue.duracion_min,
          modulo: sigue.modulo,
        },
        resumen: resumenDeLecciones(lecciones),
        actividad_en:
          ultima?.actualizado_en.toISOString() ?? elegida.iniciado_en ?? elegida.creado_en,
      },
    };
  }

  /** Certificados vigentes propios y cuándo vence el primero (T-159 #598; RN-SEG-08). */
  private async certificadosVigentes(
    alcance: AlcanceSolicitud,
  ): Promise<Pick<InicioRespuesta['situacion'], 'certificados_vigentes' | 'proximo_vencimiento'>> {
    if (alcance.empresa_id === null) return { certificados_vigentes: 0, proximo_vencimiento: null };
    const { _count, _min } = await this.bd.conAlcance(alcance, (tx) =>
      tx.certificado.aggregate({
        where: {
          usuario_id: alcance.usuario_id,
          empresa_id: alcance.empresa_id ?? undefined,
          estado: 'vigente',
        },
        _count: true,
        _min: { vence_en: true },
      }),
    );
    return {
      certificados_vigentes: _count,
      proximo_vencimiento: _min.vence_en?.toISOString().slice(0, 10) ?? null,
    };
  }

  /**
   * «Certificados por vencer» (#155; P-103 #201, punto 7; HU-T08 #70): solo los del trabajador de la
   * sesión (RN-SEG-08: la RLS aísla por empresa, el usuario lo filtra esta consulta).
   */
  private async certificadosPorVencer(
    alcance: AlcanceSolicitud,
  ): Promise<InicioRespuesta['certificados_por_vencer']> {
    if (alcance.empresa_id === null) return [];
    const filas = await this.bd.conAlcance(alcance, (tx) =>
      tx.certificado.findMany({
        where: {
          usuario_id: alcance.usuario_id,
          empresa_id: alcance.empresa_id ?? undefined,
          estado: 'por_vencer',
        },
        orderBy: [{ vence_en: 'asc' }, { codigo: 'asc' }],
        select: {
          id: true,
          codigo: true,
          vence_en: true,
          curso: { select: { id: true, titulo: true } },
          recertificacion: { select: { matricula_nueva: { select: { id: true, estado: true } } } },
        },
      }),
    );
    return filas.map((c) => {
      const nueva = c.recertificacion?.matricula_nueva;
      return {
        id: c.id,
        codigo: c.codigo,
        curso: c.curso,
        vence_en: c.vence_en.toISOString().slice(0, 10),
        recertificacion_matricula_id:
          nueva === undefined || nueva.estado === 'cerrado' ? null : nueva.id,
      };
    });
  }
}
