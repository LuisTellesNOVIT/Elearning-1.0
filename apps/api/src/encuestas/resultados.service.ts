import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  calcularNps,
  claveCategoria,
  enlaceWhatsapp,
  fechaDeLima,
  nombreCorto,
  porcentajeDe,
  promediosPorCategoria,
  satisfaccionSobre5,
  tasaDeRespuesta,
  textoPeriodoEncuesta,
  textoWhatsappEncuesta,
  type ValorRespondido,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorValidacion } from '../comun/errores-negocio.js';
import { resolverAlcanceReporte } from '../reportes/alcance-reporte.js';
import {
  conMinimoDePersonas,
  type Privacidad,
  privacidadDe,
  sinOcultos,
  soloTitulares,
} from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { FiltroResultadosDto, ResultadosRespuesta } from './encuestas.dto.js';

const DIA_MS = 86_400_000;
/** Lima está a UTC−5 todo el año. */
const DESFASE_LIMA_MS = 5 * 3_600_000;
/** Comentarios recientes del dashboard y del informe. */
export const COMENTARIOS_RECIENTES = 20;

const inicioDelDia = (iso: string): Date =>
  new Date(new Date(`${iso}T00:00:00Z`).getTime() + DESFASE_LIMA_MS);

export interface FiltroResultados {
  empresa_id?: string;
  desde?: string;
  hasta?: string;
}

/**
 * Resultados de la encuesta (07 §10, HU-A11 #82): NPS (RN-ENC-10), satisfacción y promedio por
 * categoría (RN-ENC-09), tasa de respuesta, cursos y comentarios con nombre corto (RN-ENC-11), de
 * todas las versiones de la encuesta de la empresa; el periodo filtra por respondido_en (P-115). AE
 * su empresa; AA sus empresas, sin comentarios ni respuestas individuales (decisión #58, RN-REP-01);
 * SA todas. AA y SA consolidan o eligen una con empresa_id. Lo usa también el informe PDF.
 */
@Injectable()
export class ResultadosEncuestaService {
  constructor(private readonly bd: BaseDatos) {}

  obtener(
    alcance: AlcanceSolicitud,
    filtro: FiltroResultadosDto,
    ahora = new Date(),
  ): Promise<ResultadosRespuesta> {
    return this.bd.conAlcance(alcance, (tx) => calcularResultados(tx, alcance, filtro, ahora));
  }
}

export async function calcularResultados(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  filtro: FiltroResultados,
  ahora: Date,
  /** `sinRestriccion`: el informe que pidió la administradora o NOVIT (RN-SEG-15). */
  opciones: { conComentarios?: boolean; sinRestriccion?: boolean } = {},
): Promise<ResultadosRespuesta> {
  const desde = filtro.desde ?? null;
  const hasta = filtro.hasta ?? null;
  if (desde !== null && hasta !== null && desde > hasta) {
    throw errorValidacion([
      {
        campo: 'hasta',
        codigo: 'periodo',
        mensaje: 'La fecha final no puede ser anterior a la inicial.',
      },
    ]);
  }
  const ambito = await resolverAlcanceReporte(tx, alcance, filtro.empresa_id);
  // Decisión #58: el admin de aseguradora ve promedios, NPS e informe, sin comentarios.
  // RN-SEG-15: un comentario lleva nombre y curso; una empresa cliente no los ve.
  const privacidad: Privacidad =
    opciones.sinRestriccion === true
      ? { nivel: 'detalle', ocultos: [] }
      : await privacidadDe(tx, alcance);
  // Contar a los familiares permitiría deducir cuántos hay restando.
  const titulares =
    privacidad.nivel === 'cantidades' ? { usuario: soloTitulares(privacidad.nivel) } : {};
  const soloCantidades = privacidad.nivel === 'cantidades';
  const conComentarios =
    !soloCantidades && (opciones.conComentarios ?? alcance.alcance !== 'aseguradora');
  const rango = {
    ...(desde === null ? {} : { gte: inicioDelDia(desde) }),
    ...(hasta === null ? {} : { lt: new Date(inicioDelDia(hasta).getTime() + DIA_MS) }),
  };
  const conRango = desde !== null || hasta !== null;

  const encuestas = await tx.encuesta.findMany({
    where: { empresa_id: { in: ambito.empresaIds } },
    select: { id: true },
  });
  const encuestaIds = encuestas.map((e) => e.id);

  const enviosLeidos = await tx.envioEncuesta.findMany({
    where: {
      encuesta_id: { in: encuestaIds },
      ...sinOcultos(privacidad),
      ...titulares,
      ...(conRango ? { creado_en: rango } : {}),
    },
    select: { estado: true, curso_id: true },
  });
  const respuestasLeidas = await tx.respuestaEncuesta.findMany({
    where: {
      envio: { encuesta_id: { in: encuestaIds }, ...sinOcultos(privacidad), ...titulares },
      ...(conRango ? { respondido_en: rango } : {}),
    },
    orderBy: { respondido_en: 'desc' },
    select: {
      id: true,
      // Para contar los comentarios; el texto solo sale con conComentarios (decisión #58).
      comentario: true,
      respondido_en: true,
      envio: {
        select: {
          curso_id: true,
          usuario_id: true,
          curso: { select: { titulo: true } },
          // El nombre corto solo sale con los comentarios (RN-ENC-11, decisión #58).
          usuario: { select: { nombres: true, apellido_paterno: true } },
        },
      },
      items: {
        select: {
          valor: true,
          pregunta: {
            select: {
              id: true,
              tipo_respuesta: true,
              categoria: { select: { nombre: true } },
            },
          },
        },
      },
    },
  });

  // En una empresa cliente, solo los cursos que respondieron 5 personas o más.
  const conDatos = soloCantidades
    ? new Set(conMinimoDePersonas(respuestasLeidas.map((r) => r.envio)).map((e) => e.curso_id))
    : null;
  const respuestas = respuestasLeidas.filter((r) => conDatos?.has(r.envio.curso_id) ?? true);
  const envios = enviosLeidos.filter((e) => conDatos?.has(e.curso_id) ?? true);

  const valoresDe = (r: (typeof respuestas)[number]): ValorRespondido[] =>
    r.items.map((i) => ({
      pregunta_id: i.pregunta.id,
      categoria_id: claveCategoria(i.pregunta.categoria.nombre),
      tipo_respuesta: i.pregunta.tipo_respuesta,
      valor: i.valor,
    }));
  const valores = respuestas.flatMap(valoresDe);

  // Promedio por categoría (RN-ENC-09): por el nombre, así consolida varias empresas. Con una sola
  // empresa salen también sus categorías sin respuestas (CP-ENC-02).
  const nombres = new Map<string, string>();
  for (const r of respuestas) {
    for (const i of r.items) {
      const clave = claveCategoria(i.pregunta.categoria.nombre);
      if (!nombres.has(clave)) nombres.set(clave, i.pregunta.categoria.nombre);
    }
  }
  // Preguntas de la encuesta actual por categoría: una categoría aún sin respuestas muestra las
  // que tiene hoy (CP-ENC-02), no «0 preguntas».
  const enEncuestaActual = new Map<string, number>();
  if (ambito.empresa !== null) {
    const actual = await tx.encuesta.findFirst({
      where: { empresa_id: ambito.empresa.id },
      orderBy: [{ activa: 'desc' }, { creado_en: 'desc' }, { id: 'desc' }],
      select: { preguntas: { select: { categoria: { select: { nombre: true } } } } },
    });
    for (const q of actual?.preguntas ?? []) {
      const clave = claveCategoria(q.categoria.nombre);
      enEncuestaActual.set(clave, (enEncuestaActual.get(clave) ?? 0) + 1);
    }
    const propias = await tx.categoriaEvaluacion.findMany({
      where: { empresa_id: ambito.empresa.id },
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      select: { nombre: true },
    });
    for (const c of propias) {
      const clave = claveCategoria(c.nombre);
      if (!nombres.has(clave)) nombres.set(clave, c.nombre);
    }
  }
  const promedios = new Map(promediosPorCategoria(valores).map((p) => [p.categoria_id, p]));
  const categorias = [...nombres]
    .map(([clave, nombre]) => {
      const p = promedios.get(clave);
      return {
        categoria_id: clave,
        nombre,
        promedio: p?.promedio ?? null,
        preguntas: p?.preguntas ?? enEncuestaActual.get(clave) ?? 0,
        respuestas: p?.respuestas ?? 0,
        porcentaje: p === undefined ? null : Math.round((p.promedio / 5) * 100),
      };
    })
    .sort((a, b) => (b.promedio ?? -1) - (a.promedio ?? -1) || a.nombre.localeCompare(b.nombre));

  // Cursos mejor y peor evaluados: el puntaje de sus respuestas, de mayor a menor.
  const porCurso = new Map<
    string,
    { titulo: string; respuestas: number; valores: ValorRespondido[] }
  >();
  for (const r of respuestas) {
    const c = porCurso.get(r.envio.curso_id) ?? {
      titulo: r.envio.curso.titulo,
      respuestas: 0,
      valores: [],
    };
    c.respuestas += 1;
    c.valores.push(...valoresDe(r));
    porCurso.set(r.envio.curso_id, c);
  }
  const cursos = [...porCurso]
    .map(([curso_id, c]) => ({
      curso_id,
      titulo: c.titulo,
      respuestas: c.respuestas,
      puntaje: satisfaccionSobre5(c.valores) ?? 0,
    }))
    .sort((a, b) => b.puntaje - a.puntaje || b.respuestas - a.respuestas);

  const conTexto = respuestas.filter((r) => (r.comentario ?? '').trim() !== '');
  const comentarios = conComentarios
    ? conTexto.slice(0, COMENTARIOS_RECIENTES).map((r) => ({
        texto: (r.comentario ?? '').trim(),
        autor: nombreCorto(r.envio.usuario.nombres, r.envio.usuario.apellido_paterno),
        curso: r.envio.curso.titulo,
        puntaje: satisfaccionSobre5(valoresDe(r)),
        respondido_en: r.respondido_en.toISOString(),
      }))
    : null;

  const nps = calcularNps(valores);
  const respondidosDelPeriodo = envios.filter((e) => e.estado === 'respondido').length;
  const tasa = tasaDeRespuesta(conRango ? respondidosDelPeriodo : respuestas.length, envios.length);
  const satisfaccion = satisfaccionSobre5(valores);
  const periodo = { desde, hasta };
  const corte = fechaDeLima(ahora).toISOString().slice(0, 10);
  const texto = textoWhatsappEncuesta({
    empresa: ambito.empresa?.razon_social ?? 'tus empresas',
    periodo: textoPeriodoEncuesta(periodo, corte),
    nps: nps.nps,
    satisfaccion,
    tasa,
  });
  return {
    empresa:
      ambito.empresa === null
        ? null
        : {
            id: ambito.empresa.id,
            razon_social: ambito.empresa.razon_social,
            ruc: ambito.empresa.ruc,
          },
    periodo,
    envios: envios.length,
    respondidas: respuestas.length,
    tasa_respuesta: tasa,
    nps: {
      ...nps,
      pct_promotores: porcentajeDe(nps.promotores, nps.total),
      pct_pasivos: porcentajeDe(nps.pasivos, nps.total),
      pct_detractores: porcentajeDe(nps.detractores, nps.total),
    },
    satisfaccion,
    categorias,
    cursos,
    comentarios_total: conTexto.length,
    comentarios,
    whatsapp: { texto, url: enlaceWhatsapp(texto) },
  };
}
