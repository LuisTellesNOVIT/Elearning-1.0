import { Inject, Injectable } from '@nestjs/common';
import { MENSAJES_PROGRESO, validarNota } from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { permiteReinicioPrueba } from '../matricula/permite-reinicio.js';
import { errorDeRegla } from '../comun/errores-negocio.js';
import type { Lector } from '../cursos/catalogo/visibilidad.js';
import { noEncontrado } from '../seguridad/alcance.js';
import { abrirLeccion } from './acceso-leccion.js';
import type { CrearNotaDto, ListaNotasRespuesta, NotaRespuesta } from './progreso.dto.js';

const SELECCION = {
  id: true,
  leccion_id: true,
  segundo: true,
  texto: true,
  creado_en: true,
} as const;

const respuesta = (n: {
  id: string;
  leccion_id: string;
  segundo: number | null;
  texto: string;
  creado_en: Date;
}): NotaRespuesta => ({ ...n, creado_en: n.creado_en.toISOString() });

/**
 * Notas personales de la lección (07 §6, RN-PRO-08): privadas, solo las ve y borra su autor (la RLS
 * de nota_personal también lo exige). El trabajador debe estar matriculado en el curso (RN-SEG-08);
 * una nota de otro responde 404 sin revelar que existe (CP-PRO-08).
 */
@Injectable()
export class NotasService {
  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  async listar(lector: Lector, leccionId: string): Promise<ListaNotasRespuesta> {
    const { alcance } = lector;
    return this.bd.conAlcance(alcance, async (tx) => {
      await abrirLeccion(tx, lector, leccionId, {
        vistaPrevia: false,
        tras_reinicio: permiteReinicioPrueba(this.config),
      });
      const notas = await tx.notaPersonal.findMany({
        where: { leccion_id: leccionId, usuario_id: alcance.usuario_id },
        // Las ancladas por minuto del video, luego las generales; las más antiguas primero.
        orderBy: [{ segundo: { sort: 'asc', nulls: 'last' } }, { creado_en: 'asc' }],
        select: SELECCION,
      });
      return { datos: notas.map(respuesta) };
    });
  }

  async crear(lector: Lector, leccionId: string, dto: CrearNotaDto): Promise<NotaRespuesta> {
    const r = validarNota(dto.texto, dto.segundo);
    if (!r.ok) {
      throw errorDeRegla(
        r.error,
        r.error.mensaje === MENSAJES_PROGRESO.segundoInvalido ? 'segundo' : 'texto',
      );
    }
    const { alcance } = lector;
    return this.bd.conAlcance(alcance, async (tx) => {
      await abrirLeccion(tx, lector, leccionId, {
        vistaPrevia: false,
        tras_reinicio: permiteReinicioPrueba(this.config),
      });
      const nota = await tx.notaPersonal.create({
        data: {
          usuario_id: alcance.usuario_id,
          leccion_id: leccionId,
          texto: r.valor.texto,
          segundo: r.valor.segundo,
        },
        select: SELECCION,
      });
      return respuesta(nota);
    });
  }

  async eliminar(lector: Lector, leccionId: string, notaId: string): Promise<void> {
    const { alcance } = lector;
    await this.bd.conAlcance(alcance, async (tx) => {
      await abrirLeccion(tx, lector, leccionId, {
        vistaPrevia: false,
        tras_reinicio: permiteReinicioPrueba(this.config),
      });
      const borradas = await tx.notaPersonal.deleteMany({
        where: { id: notaId, leccion_id: leccionId, usuario_id: alcance.usuario_id },
      });
      if (borradas.count === 0) throw noEncontrado();
    });
  }
}
