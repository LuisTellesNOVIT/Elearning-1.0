import { Injectable } from '@nestjs/common';
import {
  anioLima,
  avanceGeneral,
  evolucionNotas,
  horasDelAnio,
  horasPorMes,
  limitesAnioLima,
  promedioNotas,
  ultimosMesesLima,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { MatriculaService } from '../matricula/matricula.service.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { RendimientoRespuesta } from './logros.dto.js';

const numero = (d: { toString(): string }): number => Number(d.toString());
const INTENTO_CALIFICADO = { in: ['enviado', 'expirado'] as ('enviado' | 'expirado')[] };

/**
 * «Mi rendimiento» (HU-T10 #88; P-134 #255; GET /me/rendimiento, 07 §6): solo datos propios, con el
 * año y los meses de Lima.
 * - Avance general: lecciones completadas ÷ lecciones de sus matrículas no cerradas.
 * - Promedio de notas: nota final (RN-EVA-08) de las matrículas cuya nota es del año.
 * - Horas del año: duracion_min de las lecciones que completó en el año.
 * - Certificados vigentes y por vencer, como Mis certificados (RN-CER-04).
 * - Evolución: las últimas 5 notas finales por fecha, con su nota mínima.
 * - Notas por curso: las tarjetas de Mis cursos (estado de RN-CER-07), con nota, intentos y fecha.
 * - Horas por mes de los últimos 6 meses.
 * - Sustento: los datos que suman los cuatro indicadores, con los mismos filtros (por curso).
 * La fecha de una nota final es el envío del último intento calificado que la dio.
 */
@Injectable()
export class RendimientoService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly matriculas: MatriculaService,
  ) {}

  async miRendimiento(
    alcance: AlcanceSolicitud,
    ahora = new Date(),
  ): Promise<RendimientoRespuesta> {
    const usuarioId = alcance.usuario_id;
    const empresa = alcance.empresa_id ?? undefined;
    const anio = limitesAnioLima(ahora);
    const primerMes = new Date(`${ultimosMesesLima(ahora, 6)[0]?.mes ?? '1970-01'}-01T05:00:00Z`);
    const desde = primerMes < anio.desde ? primerMes : anio.desde;

    const datos = await this.bd.conAlcance(alcance, async (tx) => {
      const matriculas = await tx.matricula.findMany({
        where: { usuario_id: usuarioId, empresa_id: empresa },
        select: {
          id: true,
          curso_id: true,
          estado: true,
          nota_final: true,
          nota_minima: true,
          intentos_usados: true,
          curso: { select: { titulo: true, eliminado_en: true } },
        },
      });
      const abiertas = matriculas.filter(
        (m) => m.estado !== 'cerrado' && m.curso.eliminado_en === null,
      );
      const cursos = [...new Set(abiertas.map((m) => m.curso_id))];
      const lecciones = await tx.leccion.findMany({
        where: { modulo: { curso_id: { in: cursos } } },
        select: { id: true, modulo: { select: { curso_id: true } } },
      });
      const leccionesPorCurso = new Map<string, Set<string>>();
      for (const l of lecciones) {
        const set = leccionesPorCurso.get(l.modulo.curso_id) ?? new Set<string>();
        set.add(l.id);
        leccionesPorCurso.set(l.modulo.curso_id, set);
      }
      const completadasAbiertas = await tx.progresoLeccion.findMany({
        where: { estado: 'completada', matricula_id: { in: abiertas.map((m) => m.id) } },
        select: { matricula_id: true, leccion_id: true },
      });
      let total = 0;
      let completadas = 0;
      const avance: { curso: string; completadas: number; lecciones: number }[] = [];
      for (const m of abiertas) {
        const suyas = leccionesPorCurso.get(m.curso_id) ?? new Set<string>();
        total += suyas.size;
        const hechas = completadasAbiertas.filter(
          (p) => p.matricula_id === m.id && suyas.has(p.leccion_id),
        ).length;
        completadas += hechas;
        if (suyas.size > 0) {
          avance.push({ curso: m.curso.titulo, completadas: hechas, lecciones: suyas.size });
        }
      }

      const conNota = matriculas.filter((m) => m.nota_final !== null);
      const intentos = await tx.intento.findMany({
        where: {
          matricula_id: { in: conNota.map((m) => m.id) },
          estado: INTENTO_CALIFICADO,
          nota: { not: null },
          enviado_en: { not: null },
        },
        select: { matricula_id: true, nota: true, enviado_en: true },
      });
      const fechaDeNota = new Map<string, Date>();
      for (const m of conNota) {
        const nota = numero(m.nota_final ?? 0);
        for (const i of intentos) {
          if (i.matricula_id !== m.id || i.nota === null || i.enviado_en === null) continue;
          if (numero(i.nota) !== nota) continue;
          const previa = fechaDeNota.get(m.id);
          if (previa === undefined || i.enviado_en > previa) fechaDeNota.set(m.id, i.enviado_en);
        }
      }

      const hechas = await tx.progresoLeccion.findMany({
        where: {
          estado: 'completada',
          completada_en: { gte: desde },
          matricula: { usuario_id: usuarioId, empresa_id: empresa },
        },
        select: {
          completada_en: true,
          leccion: { select: { duracion_min: true } },
          matricula: { select: { curso: { select: { titulo: true } } } },
        },
      });

      const certificados = await tx.certificado.findMany({
        where: {
          usuario_id: usuarioId,
          empresa_id: empresa,
          estado: { in: ['vigente', 'por_vencer'] },
        },
        select: {
          codigo: true,
          estado: true,
          vence_en: true,
          curso: { select: { titulo: true } },
        },
        orderBy: [{ vence_en: 'asc' }, { codigo: 'asc' }],
      });
      return { matriculas, conNota, fechaDeNota, total, completadas, avance, hechas, certificados };
    });

    const notas = datos.conNota.flatMap((m) => {
      const fecha = datos.fechaDeNota.get(m.id);
      return fecha === undefined || m.nota_final === null
        ? []
        : [
            {
              matricula_id: m.id,
              curso: m.curso.titulo,
              nota: numero(m.nota_final),
              nota_minima: numero(m.nota_minima),
              fecha,
            },
          ];
    });
    const delAnio = notas.filter((n) => n.fecha >= anio.desde && n.fecha < anio.hasta);
    const lecciones = datos.hechas.flatMap((h) =>
      h.completada_en === null
        ? []
        : [
            {
              completada_en: h.completada_en,
              duracion_min: h.leccion.duracion_min,
              curso: h.matricula.curso.titulo,
            },
          ],
    );
    const certificados = (estado: string) =>
      datos.certificados.filter((c) => c.estado === estado).length;
    const evolucion = evolucionNotas(notas);
    const horasPorCurso = new Map<string, { lecciones: number; minutos: number }>();
    for (const l of lecciones) {
      if (l.completada_en < anio.desde || l.completada_en >= anio.hasta) continue;
      const previo = horasPorCurso.get(l.curso) ?? { lecciones: 0, minutos: 0 };
      horasPorCurso.set(l.curso, {
        lecciones: previo.lecciones + 1,
        minutos: previo.minutos + l.duracion_min,
      });
    }
    const notaVisible = (n: (typeof notas)[number]) => ({
      curso: n.curso,
      nota: n.nota,
      nota_minima: n.nota_minima,
      fecha: n.fecha.toISOString(),
    });

    // Notas por curso: las tarjetas de Mis cursos, con el mismo estado (RN-CER-07, P-96).
    const tarjetas = (await this.matriculas.misMatriculas(alcance)).datos;
    const porId = new Map(datos.matriculas.map((m) => [m.id, m]));
    const notasPorCurso = tarjetas.map((t) => {
      const m = porId.get(t.id);
      const fecha = datos.fechaDeNota.get(t.id);
      return {
        curso: { id: t.curso.id, titulo: t.curso.titulo },
        estado: t.estado_visible,
        nota_final: t.nota_final,
        intentos_usados: m?.intentos_usados ?? 0,
        fecha: fecha?.toISOString() ?? null,
      };
    });

    return {
      anio: anioLima(ahora),
      avance_general: avanceGeneral(datos.completadas, datos.total),
      promedio_notas: promedioNotas(delAnio.map((n) => n.nota)),
      evaluaciones_del_anio: delAnio.length,
      horas_anio: horasDelAnio(lecciones, ahora),
      certificados: { vigentes: certificados('vigente'), por_vencer: certificados('por_vencer') },
      evolucion: evolucion.map(notaVisible),
      nota_minima: evolucion.at(-1)?.nota_minima ?? null,
      notas_por_curso: notasPorCurso,
      horas_por_mes: horasPorMes(lecciones, ahora),
      sustento: {
        avance: datos.avance.sort((a, b) => a.curso.localeCompare(b.curso, 'es')),
        notas: [...delAnio].sort((a, b) => b.fecha.getTime() - a.fecha.getTime()).map(notaVisible),
        horas: [...horasPorCurso]
          .map(([curso, h]) => ({ curso, ...h }))
          .sort((a, b) => b.minutos - a.minutos || a.curso.localeCompare(b.curso, 'es')),
        certificados: datos.certificados.map((c) => ({
          curso: c.curso.titulo,
          codigo: c.codigo,
          estado: c.estado === 'por_vencer' ? ('por_vencer' as const) : ('vigente' as const),
          vence_en: c.vence_en.toISOString().slice(0, 10),
        })),
      },
    };
  }
}
