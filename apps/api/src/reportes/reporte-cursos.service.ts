import { Injectable } from '@nestjs/common';
import {
  fechaDeLima,
  type NivelPrivacidad,
  reporteCertificados,
  reportePorCurso,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { cifrasPrivadas, politicaDe, restringir } from '../privacidad/privacidad.js';
import type { CifrasPrivadasRespuesta } from '../privacidad/privacidad.dto.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { resolverAlcanceReporte } from './alcance-reporte.js';
import { cargarCumplimiento, type DatosCumplimiento } from './pares-cumplimiento.js';
import type { ReporteCertificadosRespuesta, ReporteCursosRespuesta } from './reporte-avance.dto.js';
import { TIEMPO_LECTURA_REPORTES_MS } from './tablero.service.js';

/**
 * GET /reportes/cursos y GET /reportes/certificados (T-83 #438; P-178 #433, punto 4; P-183 #454):
 * las pestañas «Por curso» y «Certificados y vencimientos», con los mismos datos y el mismo alcance
 * del reporte de avance (RN-REP-01, RN-SEG-08) y sin una consulta por curso.
 */
@Injectable()
export class ReporteCursosService {
  constructor(private readonly bd: BaseDatos) {}

  async porCurso(
    alcance: AlcanceSolicitud,
    empresaId: string | undefined,
    ahora: Date = new Date(),
  ): Promise<ReporteCursosRespuesta> {
    const datos = await this.leer(alcance, empresaId);
    const cursos = datos.cursosActivos.flatMap(({ curso_id }) => {
      const c = datos.cursos.get(curso_id);
      return c === undefined
        ? []
        : [{ curso_id, titulo: c.titulo, obligatorio: c.obligatorio, alto_riesgo: c.alto_riesgo }];
    });
    // RN-SEG-15: una empresa cliente ve las cifras por curso en GET /reportes/cursos-privados.
    if (datos.nivel === 'cantidades') return { fecha_corte: diaIso(ahora), cursos: [] };
    return { fecha_corte: diaIso(ahora), cursos: reportePorCurso(datos.pares, cursos) };
  }

  async certificados(
    alcance: AlcanceSolicitud,
    empresaId: string | undefined,
    ahora: Date = new Date(),
  ): Promise<ReporteCertificadosRespuesta> {
    const datos = await this.leer(alcance, empresaId);
    return {
      fecha_corte: diaIso(ahora),
      ...reporteCertificados(datos.pares, fechaDeLima(ahora)),
    };
  }

  /** GET /reportes/cursos-privados (RN-SEG-15): cantidades de los cursos que no muestran personas. */
  privados(alcance: AlcanceSolicitud): Promise<CifrasPrivadasRespuesta> {
    return this.bd.conAlcance(
      alcance,
      async (tx) => {
        const politica = await politicaDe(tx, alcance);
        if (politica.nivel === 'detalle') {
          return { nivel: 'detalle', mensaje: '', cursos: [], familiares: null };
        }
        const datos = await cargarCumplimiento(
          tx,
          await resolverAlcanceReporte(tx, alcance, undefined),
        );
        return cifrasPrivadas(datos, politica) as CifrasPrivadasRespuesta;
      },
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
  }

  private leer(
    alcance: AlcanceSolicitud,
    empresaId: string | undefined,
  ): Promise<DatosCumplimiento & { nivel: NivelPrivacidad }> {
    return this.bd.conAlcance(
      alcance,
      async (tx) => {
        const politica = await politicaDe(tx, alcance);
        const datos = await cargarCumplimiento(
          tx,
          await resolverAlcanceReporte(tx, alcance, empresaId),
        );
        return { ...restringir(datos, politica), nivel: politica.nivel };
      },
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
  }
}

const diaIso = (ahora: Date): string => fechaDeLima(ahora).toISOString().slice(0, 10);
