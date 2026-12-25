import { Inject, Injectable } from '@nestjs/common';
import { avanceRuta, ETIQUETA_ESTADO_VISIBLE, type EstadoVisible } from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import type { MatriculaRespuesta } from '../matricula/matricula.dto.js';
import { MatriculaService } from '../matricula/matricula.service.js';
import { permiteReinicioPrueba } from '../matricula/permite-reinicio.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { CursoDeMiRutaRespuesta, ListaMisRutasRespuesta } from './mis-rutas.dto.js';
import { bloqueosDe, cursosAprobadosDe, rutasActivasDe, SIN_BLOQUEO } from './prerrequisitos.js';

/**
 * GET /me/rutas (07 §5; HU-T11, #85; DF §4.11): las rutas activas asignadas al trabajador por
 * cualquier vía, con sus cursos en orden, el estado visible de cada uno (RN-CER-07, el mismo de Mis
 * cursos), su fecha límite, el candado de RN-RUT-04 y el avance de la ruta. Las archivadas y en
 * borrador no aparecen (P-111, #210). Solo lo propio: todo sale del usuario de la sesión y corre con
 * la RLS de su empresa (RN-SEG-08).
 */
@Injectable()
export class MisRutasService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly matriculas: MatriculaService,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async misRutas(alcance: AlcanceSolicitud): Promise<ListaMisRutasRespuesta> {
    // Una tarjeta por curso, con el mismo estado y la misma matrícula que muestra Mis cursos.
    const tarjetas = new Map<string, MatriculaRespuesta>(
      (await this.matriculas.misMatriculas(alcance)).datos.map((t) => [t.curso.id, t]),
    );
    return this.bd.conAlcance(alcance, async (tx) => {
      const rutas = await rutasActivasDe(tx, alcance.usuario_id);
      if (rutas.length === 0) return { datos: [], total: 0 };
      const cursoIds = [...new Set(rutas.flatMap((r) => r.cursos.map((c) => c.curso_id)))];
      // P-147 (#293): un curso eliminado no se muestra ni cuenta en el total.
      const cursos = new Map(
        (
          await tx.curso.findMany({
            where: { id: { in: cursoIds }, eliminado_en: null },
            select: { id: true, codigo: true, titulo: true, duracion_min: true },
          })
        ).map((c) => [c.id, c]),
      );
      const aprobados = await cursosAprobadosDe(tx, alcance.usuario_id);
      const bloqueos = await bloqueosDe(tx, alcance.usuario_id, cursoIds, {
        tras_reinicio: permiteReinicioPrueba(this.config),
        leidos: { rutas, aprobados },
      });

      const datos = rutas.map((ruta) => {
        const lista: CursoDeMiRutaRespuesta[] = [];
        for (const rc of ruta.cursos) {
          const curso = cursos.get(rc.curso_id);
          if (curso === undefined) continue;
          const t = tarjetas.get(curso.id);
          const codigo: EstadoVisible =
            (t?.estado_visible.codigo as EstadoVisible | undefined) ?? 'no_iniciado';
          lista.push({
            id: curso.id,
            codigo: curso.codigo,
            titulo: curso.titulo,
            duracion_min: curso.duracion_min,
            orden: rc.orden,
            prerrequisito_curso_id: rc.prerrequisito_curso_id,
            matricula_id: t?.id ?? null,
            estado_visible: t?.estado_visible ?? {
              codigo,
              etiqueta: ETIQUETA_ESTADO_VISIBLE[codigo],
            },
            avance_pct: t?.avance_pct ?? 0,
            fecha_limite: t?.fecha_limite ?? null,
            certificado: t?.certificado ?? null,
            bloqueo: bloqueos.get(curso.id) ?? SIN_BLOQUEO,
          });
        }
        return {
          id: ruta.id,
          nombre: ruta.nombre,
          descripcion: ruta.descripcion,
          duracion_min: lista.reduce((s, c) => s + c.duracion_min, 0),
          ...avanceRuta(lista.map((c) => c.estado_visible.codigo as EstadoVisible)),
          cursos: lista,
        };
      });
      return { datos, total: datos.length };
    });
  }
}
