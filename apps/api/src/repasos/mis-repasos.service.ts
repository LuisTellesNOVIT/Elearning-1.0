import { HttpStatus, Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  esRespuestaCorrecta,
  leerRespuestasRepaso,
  leerSorteo,
  MENSAJES_REPASO,
  validarRespuestaRepaso,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { errorDeRegla } from '../comun/errores-negocio.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { RepasoPendiente, RepasoRespuesta, ResponderRepasoDto } from './repasos.dto.js';

const SELECCION = {
  id: true,
  dia: true,
  estado: true,
  vence_en: true,
  preguntas: true,
  respuestas: true,
  curso: { select: { id: true, titulo: true } },
} as const;

/** «Caso práctico» y «Ejercicio» también son lecciones de texto: no son lecturas (clase-leccion.ts). */
const NO_ES_LECTURA = /^(\[MUESTRA\]\s*)?(caso práctico\b|ejercicio:)/i;

/**
 * El repaso del trabajador (T-160 #601, RN-RPS-05 y RN-RPS-06): responde de una en una y ve la
 * corrección al momento. No toca la matrícula, el certificado ni los puntos.
 */
@Injectable()
export class MisRepasosService {
  constructor(private readonly bd: BaseDatos) {}

  /** Por responder, del que vence antes al que vence después: los muestra Inicio (GET /me/inicio). */
  async pendientes(alcance: AlcanceSolicitud, ahora = new Date()): Promise<RepasoPendiente[]> {
    const filas = await this.bd.conAlcance(alcance, (tx) =>
      tx.repaso.findMany({
        where: {
          usuario_id: alcance.usuario_id,
          estado: 'pendiente',
          vence_en: { gte: ahora },
          curso: { eliminado_en: null },
        },
        orderBy: [{ vence_en: 'asc' }, { id: 'asc' }],
        select: SELECCION,
      }),
    );
    return filas.map((f) => ({
      id: f.id,
      curso: f.curso,
      dia: f.dia,
      preguntas: (leerSorteo(f.preguntas) ?? []).length,
      respondidas: leerRespuestasRepaso(f.respuestas).length,
      vence_en: f.vence_en.toISOString(),
    }));
  }

  /** Abre el repaso. Terminado o vencido se puede volver a ver, con lo que respondió. */
  abrir(alcance: AlcanceSolicitud, id: string, ahora = new Date()): Promise<RepasoRespuesta> {
    return this.bd.conAlcance(alcance, (tx) => vista(tx, alcance, id, ahora));
  }

  responder(
    alcance: AlcanceSolicitud,
    id: string,
    dto: ResponderRepasoDto,
    ahora = new Date(),
  ): Promise<RepasoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      await tx.$queryRaw`SELECT id FROM repaso WHERE id = ${id}::uuid FOR UPDATE`;
      const f = await propio(tx, alcance, id);
      const preguntas = leerSorteo(f.preguntas) ?? [];
      const hechas = leerRespuestasRepaso(f.respuestas);
      const marcadas = [...new Set(dto.alternativas.map((a) => a.toLowerCase()))];
      if (f.estado === 'no_respondido' || (f.estado === 'pendiente' && f.vence_en < ahora)) {
        throw new ErrorApi('ENLACE_VENCIDO', MENSAJES_REPASO.cerrado, HttpStatus.GONE);
      }
      const r = validarRespuestaRepaso(preguntas, hechas, dto.pregunta_id.toLowerCase(), marcadas);
      if (!r.ok) throw errorDeRegla(r.error, 'alternativas');
      const respuestas = [
        ...hechas,
        {
          pregunta_id: r.valor.pregunta_id,
          marcadas,
          correcta: esRespuestaCorrecta(r.valor, marcadas),
        },
      ];
      await tx.repaso.update({
        where: { id: f.id },
        data: {
          respuestas: respuestas.map((x) => ({ ...x })),
          // 08: con la última respuesta pasa a respondido.
          ...(respuestas.length >= preguntas.length
            ? { estado: 'respondido' as const, respondido_en: ahora }
            : {}),
        },
      });
      return vista(tx, alcance, id, ahora);
    });
  }
}

async function propio(tx: TransaccionPrisma, alcance: AlcanceSolicitud, id: string) {
  const f = await tx.repaso.findFirst({
    where: { id, usuario_id: alcance.usuario_id },
    select: SELECCION,
  });
  if (f === null) throw noEncontrado();
  return f;
}

async function vista(
  tx: TransaccionPrisma,
  alcance: AlcanceSolicitud,
  id: string,
  ahora: Date,
): Promise<RepasoRespuesta> {
  const f = await propio(tx, alcance, id);
  const hechas = new Map(leerRespuestasRepaso(f.respuestas).map((r) => [r.pregunta_id, r]));
  const lecciones = await tx.leccion.findMany({
    where: { modulo: { curso_id: f.curso.id }, tipo: 'texto' },
    orderBy: [{ modulo: { orden: 'asc' } }, { orden: 'asc' }],
    select: { id: true, titulo: true },
  });
  return {
    id: f.id,
    curso: f.curso,
    dia: f.dia,
    estado: f.estado === 'pendiente' && f.vence_en < ahora ? 'no_respondido' : f.estado,
    vence_en: f.vence_en.toISOString(),
    lecturas: lecciones.filter((l) => !NO_ES_LECTURA.test(l.titulo)),
    preguntas: (leerSorteo(f.preguntas) ?? []).map((p) => {
      const r = hechas.get(p.pregunta_id);
      return {
        pregunta_id: p.pregunta_id,
        tipo: p.tipo,
        enunciado: p.enunciado,
        alternativas: p.alternativas.map((a) => ({ id: a.id, texto: a.texto })),
        // Las correctas viajan solo después de responder.
        correccion:
          r === undefined
            ? null
            : {
                correcta: r.correcta,
                marcadas: r.marcadas,
                correctas: p.alternativas.filter((a) => a.es_correcta).map((a) => a.id),
                explicacion: p.retroalimentacion,
              },
      };
    }),
  };
}
