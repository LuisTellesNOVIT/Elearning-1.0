import { Injectable } from '@nestjs/common';
import { BaseDatos } from '../base-datos/base-datos.js';
import { MatriculaService } from '../matricula/matricula.service.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import type { InicioRespuesta } from './inicio.dto.js';
import { matriculaParaContinuar, pendientesObligatorios } from './inicio.js';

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
  ) {}

  async inicio(alcance: AlcanceSolicitud): Promise<InicioRespuesta> {
    const { datos } = await this.matriculas.misMatriculas(alcance);
    const pendientes = pendientesObligatorios(datos);
    const enCurso = datos.filter((m) => m.estado === 'en_curso').map((m) => m.id);
    if (enCurso.length === 0) return { pendientes, continuar: null };

    const progreso = await this.bd.conAlcance(alcance, (tx) =>
      tx.progresoLeccion.findMany({
        // Las matrículas ya son del usuario; la RLS y este filtro aíslan además por empresa.
        where: { matricula_id: { in: enCurso }, matricula: { usuario_id: alcance.usuario_id } },
        orderBy: [{ actualizado_en: 'desc' }, { id: 'asc' }],
        select: {
          matricula_id: true,
          actualizado_en: true,
          leccion: {
            select: {
              id: true,
              titulo: true,
              tipo: true,
              modulo: { select: { titulo: true, orden: true } },
            },
          },
        },
      }),
    );
    const elegida = matriculaParaContinuar(datos, progreso);
    if (elegida === null) return { pendientes, continuar: null };
    const ultima = progreso.find((p) => p.matricula_id === elegida.id);
    return {
      pendientes,
      continuar: {
        matricula: elegida,
        leccion: ultima === undefined ? null : ultima.leccion,
        actividad_en:
          ultima?.actualizado_en.toISOString() ?? elegida.iniciado_en ?? elegida.creado_en,
      },
    };
  }
}
