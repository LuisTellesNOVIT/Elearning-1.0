import { Injectable } from '@nestjs/common';
import { cifrasPractica, leerPasos, pasoMasReforzado } from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { resolverAlcanceReporte } from '../reportes/alcance-reporte.js';
import { cursoReservado, politicaDe } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { configuracionesDePractica } from './configuracion-practica.service.js';
import type { ReportePracticasRespuesta } from './practicas.dto.js';
import { cargarSituaciones, type PersonaPractica } from './situaciones.js';

/** Periodo del paso que más se refuerza, como los resultados del repaso. */
export const PERIODO_PASOS_DIAS = 90;

/**
 * Reporte de las prácticas (T-170 #621, RN-PRA-09): por curso y por sede, cuántos la demostraron, cuántos
 * están por reforzar o pendientes, y el paso que más se refuerza. Sin nombres de trabajadores.
 */
@Injectable()
export class ReportePracticasService {
  constructor(private readonly bd: BaseDatos) {}

  obtener(alcance: AlcanceSolicitud, ahora = new Date()): Promise<ReportePracticasRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { empresaIds, usuarioIds } = await resolverAlcanceReporte(tx, alcance, undefined);
      const politica = await politicaDe(tx, alcance);
      const personas = (
        await cargarSituaciones(tx, await configuracionesDePractica(tx, empresaIds), {
          ahora,
          usuarioIds,
        })
      ).filter((p) => !cursoReservado(politica, p.curso.id));
      const cursos = [...new Map(personas.map((p) => [p.curso.id, p.curso])).values()];
      const empresas = new Map(
        (
          await tx.empresa.findMany({
            where: { id: { in: [...new Set(personas.map((p) => p.empresa_id))] } },
            select: { id: true, razon_social: true },
          })
        ).map((e) => [e.id, e.razon_social]),
      );
      const reforzadas = await tx.practica.findMany({
        where: {
          empresa_id: { in: [...empresas.keys()] },
          curso_id: { in: cursos.map((c) => c.id) },
          resultado: 'por_reforzar',
          creado_en: { gte: new Date(ahora.getTime() - PERIODO_PASOS_DIAS * 86_400_000) },
          ...(usuarioIds === null ? {} : { usuario_id: { in: usuarioIds } }),
        },
        select: { curso_id: true, pasos: true },
      });
      const porSede = (lista: PersonaPractica[]) => {
        const grupos = new Map<string, PersonaPractica[]>();
        for (const p of lista) {
          const k = `${p.empresa_id}|${p.usuario.sede_id ?? ''}`;
          const grupo = grupos.get(k);
          if (grupo === undefined) grupos.set(k, [p]);
          else grupo.push(p);
        }
        return [...grupos.values()].flatMap((g) => {
          const [uno] = g;
          if (uno === undefined) return [];
          return [
            {
              empresa: empresas.get(uno.empresa_id) ?? '',
              sede: uno.usuario.sede ?? 'Sin sede',
              ...cifrasPractica(g.map((p) => p.situacion)),
            },
          ];
        });
      };
      return {
        periodo_dias: PERIODO_PASOS_DIAS,
        varias_empresas: alcance.alcance === 'aseguradora' || alcance.alcance === 'todo',
        cursos: cursos
          .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))
          .map((curso) => {
            const lista = personas.filter((p) => p.curso.id === curso.id);
            return {
              curso: { codigo: curso.codigo, titulo: curso.titulo },
              ...cifrasPractica(lista.map((p) => p.situacion)),
              // Primero donde más falta demostrar.
              sedes: porSede(lista).sort(
                (a, b) =>
                  (a.demostrada_pct ?? 0) - (b.demostrada_pct ?? 0) ||
                  b.total - a.total ||
                  a.sede.localeCompare(b.sede, 'es'),
              ),
              mas_reforzado: pasoMasReforzado(
                reforzadas.filter((r) => r.curso_id === curso.id).map((r) => leerPasos(r.pasos)),
              ),
            };
          }),
      };
    });
  }
}
