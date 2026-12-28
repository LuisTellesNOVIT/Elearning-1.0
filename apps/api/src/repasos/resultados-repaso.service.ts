import { Injectable } from '@nestjs/common';
import {
  cifrasDeRepasos,
  leerRespuestasRepaso,
  leerSorteo,
  preguntasMasFalladas,
  type RepasoParaResultados,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { resolverAlcanceReporte } from '../reportes/alcance-reporte.js';
import {
  conMinimoDePersonas,
  privacidadDe,
  sinOcultos,
  soloTitulares,
} from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { ResultadosRepasoRespuesta } from './repasos.dto.js';

/** Alcanza para el repaso de los 90 días sin arrastrar lo viejo. */
export const PERIODO_RESULTADOS_DIAS = 90;

/**
 * Resultados del repaso (T-160 #601, RN-RPS-07): cuántos respondieron y qué se falla más, para reforzarlo
 * en la charla. El supervisor, solo de sus sedes; sin nombres ni respuestas de cada persona.
 */
@Injectable()
export class ResultadosRepasoService {
  constructor(private readonly bd: BaseDatos) {}

  obtener(alcance: AlcanceSolicitud, ahora = new Date()): Promise<ResultadosRepasoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { empresaIds, usuarioIds } = await resolverAlcanceReporte(tx, alcance, undefined);
      // RN-SEG-15: ni las cifras ni los totales incluyen un curso reservado o, en una empresa
      // cliente, uno con menos de 5 personas.
      const privacidad = await privacidadDe(tx, alcance);
      const todas = await tx.repaso.findMany({
        where: {
          ...sinOcultos(privacidad),
          empresa_id: { in: empresaIds },
          ...(privacidad.nivel === 'cantidades'
            ? { usuario: soloTitulares(privacidad.nivel) }
            : {}),
          ...(usuarioIds === null ? {} : { usuario_id: { in: usuarioIds } }),
          creado_en: { gte: new Date(ahora.getTime() - PERIODO_RESULTADOS_DIAS * 86_400_000) },
        },
        select: {
          usuario_id: true,
          curso_id: true,
          estado: true,
          vence_en: true,
          preguntas: true,
          respuestas: true,
        },
      });
      const filas = privacidad.nivel === 'cantidades' ? conMinimoDePersonas(todas) : todas;
      const lista: RepasoParaResultados[] = filas.map((f) => ({
        curso_id: f.curso_id,
        estado: f.estado === 'pendiente' && f.vence_en < ahora ? 'no_respondido' : f.estado,
        preguntas: leerSorteo(f.preguntas) ?? [],
        respuestas: leerRespuestasRepaso(f.respuestas),
      }));
      const ids = [...new Set(lista.map((r) => r.curso_id))];
      const titulos = new Map(
        (
          await tx.curso.findMany({
            where: { id: { in: ids } },
            select: { id: true, titulo: true },
          })
        ).map((c) => [c.id, c.titulo]),
      );
      const titulo = (id: string) => titulos.get(id) ?? 'Curso';
      return {
        periodo_dias: PERIODO_RESULTADOS_DIAS,
        resumen: cifrasDeRepasos(lista),
        cursos: ids
          .map((id) => ({
            curso: { id, titulo: titulo(id) },
            ...cifrasDeRepasos(lista.filter((r) => r.curso_id === id)),
          }))
          // Primero lo que menos recuerdan; al final, lo que aún no tiene respuestas.
          .sort(
            (a, b) =>
              (a.aciertos_pct ?? 101) - (b.aciertos_pct ?? 101) ||
              a.curso.titulo.localeCompare(b.curso.titulo, 'es'),
          ),
        mas_falladas: preguntasMasFalladas(lista).map(({ curso_id, ...p }) => ({
          ...p,
          curso: titulo(curso_id),
        })),
      };
    });
  }
}
