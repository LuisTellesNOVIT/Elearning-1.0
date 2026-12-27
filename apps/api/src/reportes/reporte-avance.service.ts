import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  detallePorTrabajador,
  ETIQUETA_ESTADO_REPORTE,
  type FrecuenciaReporte,
  fechaDeLima,
  indicadoresAvance,
  indicadoresCumplimiento,
  notaPromedioPares,
  type ParReporte,
  periodoReporte,
  porGrupo,
  type TrabajadorDelReporte,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import {
  cifrasPrivadas,
  esDePlataforma,
  politicaDe,
  type PoliticaPrivacidad,
  restringir,
  SIN_RESTRICCION,
} from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { type AlcanceReporte, resolverAlcanceReporte } from './alcance-reporte.js';
import { cargarCumplimiento } from './pares-cumplimiento.js';
import type {
  CursoReporteRespuesta,
  GrupoReporteRespuesta,
  ReporteAvanceRespuesta,
  TrabajadorReporteRespuesta,
} from './reporte-avance.dto.js';
import { SIN_SEDE, TIEMPO_LECTURA_REPORTES_MS } from './tablero.service.js';

export const SIN_AREA = 'Sin área';

const nombreCompleto = (u: {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
}): string => [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

const porCumplimiento = (
  a: { porcentaje: number | null; nombre: string },
  b: { porcentaje: number | null; nombre: string },
): number => (b.porcentaje ?? 0) - (a.porcentaje ?? 0) || a.nombre.localeCompare(b.nombre, 'es');

/**
 * Reporte de avance (HU-A10, #74; DF §5.10): los indicadores de P-100 (#198) con la misma función
 * de RN-REP-04 que el Tablero (CP-REP-03, CP-REP-05, CP-REP-08), en el alcance de RN-REP-01. Lo
 * usan GET /reportes/avance (y la vista imprimible), el PDF y el Excel en el servidor y los envíos
 * programados.
 */
@Injectable()
export class ReporteAvanceService {
  constructor(private readonly bd: BaseDatos) {}

  /** GET /reportes/avance: el alcance de la sesión (P-99: AA y SA consolidan sin empresa_id). */
  obtener(
    alcance: AlcanceSolicitud,
    empresaId: string | undefined,
    ahora: Date = new Date(),
  ): Promise<ReporteAvanceRespuesta> {
    return this.bd.conAlcance(
      alcance,
      async (tx) =>
        this.armar(
          tx,
          await resolverAlcanceReporte(tx, alcance, empresaId),
          alcance.alcance,
          ahora,
          undefined,
          await politicaDe(tx, alcance),
        ),
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
  }

  /**
   * El reporte de una empresa entera, para los trabajos en cola (PDF, Excel y envíos programados):
   * con el contexto RLS de esa empresa. Quien lo pidió ya pasó por el alcance de la API; un envío
   * programado es de la empresa (P-102, punto 6). `frecuencia` da el periodo del envío programado.
   */
  async deEmpresa(
    empresaId: string,
    usuarioId: string | null,
    ahora: Date,
    frecuencia?: FrecuenciaReporte,
  ): Promise<ReporteAvanceRespuesta> {
    // RN-SEG-15: sin restricción solo si lo pidió la administradora o NOVIT. Un envío programado no
    // tiene quien lo pida: va como lo ve la empresa.
    const deLaEmpresa =
      usuarioId === null || !(await this.bd.conSistema((tx) => esDePlataforma(tx, usuarioId)));
    const alcance: AlcanceSolicitud = {
      alcance: 'empresa',
      usuario_id: usuarioId ?? '',
      empresa_id: empresaId,
      aseguradora_id: null,
      sedes: [],
    };
    return this.bd.conContexto(
      { nivel: 'empresa', empresaId, usuarioId },
      async (tx) =>
        this.armar(
          tx,
          await resolverAlcanceReporte(tx, alcance, undefined),
          'empresa',
          ahora,
          frecuencia,
          deLaEmpresa ? await politicaDe(tx, alcance) : SIN_RESTRICCION,
        ),
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
  }

  private async armar(
    tx: TransaccionPrisma,
    alcanceReporte: AlcanceReporte,
    alcance: string,
    ahora: Date,
    frecuencia: FrecuenciaReporte | undefined,
    politica: PoliticaPrivacidad,
  ): Promise<ReporteAvanceRespuesta> {
    const todo = await cargarCumplimiento(tx, alcanceReporte);
    const datos = restringir(todo, politica);
    const privados = cifrasPrivadas(todo, politica);
    // A una empresa cliente, por persona solo cantidades: ni notas ni estado.
    const soloCantidades = politica.nivel === 'cantidades';
    const nota = (n: number | null) => (soloCantidades ? null : n);
    const hoy = fechaDeLima(ahora);
    const periodo = periodoReporte(ahora, frecuencia);
    const pares = datos.pares;

    // Nombres de sedes, áreas, puestos y empresas: listas cortas, por identificador.
    const usuarios = [...datos.usuarios.values()];
    const ids = (lista: (string | null)[]) => [
      ...new Set(lista.filter((x): x is string => x !== null)),
    ];
    // Una consulta tras otra: la transacción usa una sola conexión (#95 B10).
    const sedes = await tx.sede.findMany({
      where: { id: { in: ids(usuarios.map((u) => u.sede_id)) } },
      select: { id: true, nombre: true, empresa_id: true },
    });
    const areas = await tx.area.findMany({
      where: { id: { in: ids(usuarios.map((u) => u.area_id)) } },
      select: { id: true, nombre: true },
    });
    const puestos = await tx.puesto.findMany({
      where: { id: { in: ids(usuarios.map((u) => u.puesto_id)) } },
      select: { id: true, nombre: true },
    });
    const empresas = await tx.empresa.findMany({
      where: { id: { in: [...new Set(pares.map((p) => p.empresa_id))] } },
      select: { id: true, razon_social: true },
    });
    const sedePorId = new Map(sedes.map((s) => [s.id, s]));
    const areaPorId = new Map(areas.map((a) => [a.id, a.nombre]));
    const puestoPorId = new Map(puestos.map((p) => [p.id, p.nombre]));
    const empresaPorId = new Map(empresas.map((e) => [e.id, e.razon_social]));
    const empresaDe = new Map(pares.map((p) => [p.usuario_id, p.empresa_id]));

    const trabajadores = new Map<string, TrabajadorDelReporte>(
      usuarios.map((u) => [
        u.id,
        {
          usuario_id: u.id,
          nombre: nombreCompleto(u),
          nro_documento: u.nro_documento,
          cargo: u.puesto_id === null ? null : (puestoPorId.get(u.puesto_id) ?? null),
          sede: u.sede_id === null ? null : (sedePorId.get(u.sede_id)?.nombre ?? null),
          area: u.area_id === null ? null : (areaPorId.get(u.area_id) ?? null),
        },
      ]),
    );

    const indicadores = indicadoresAvance({
      pares,
      hoy,
      periodo,
      aprobaciones: datos.aprobaciones,
      cursosActivos: datos.cursosActivos,
    });
    const consolidado = alcanceReporte.empresa === null;
    const porSede: GrupoReporteRespuesta[] = porGrupo(pares, 'sede_id')
      .map((g) => {
        const sede = g.id === null ? undefined : sedePorId.get(g.id);
        const empresaId = sede?.empresa_id ?? alcanceReporte.empresa?.id ?? null;
        return {
          ...g,
          nota_promedio: nota(g.nota_promedio),
          nombre: sede?.nombre ?? SIN_SEDE,
          empresa_id: empresaId,
          empresa: empresaId === null ? null : (empresaPorId.get(empresaId) ?? null),
        };
      })
      .sort(porCumplimiento);
    const porArea: GrupoReporteRespuesta[] = porGrupo(pares, 'area_id')
      .map((g) => ({
        ...g,
        nota_promedio: nota(g.nota_promedio),
        nombre: g.id === null ? SIN_AREA : (areaPorId.get(g.id) ?? SIN_AREA),
        empresa_id: alcanceReporte.empresa?.id ?? null,
        empresa: alcanceReporte.empresa?.razon_social ?? null,
      }))
      .sort(porCumplimiento);

    const criticos = indicadoresCumplimiento(pares, hoy).cursos_criticos;
    const notasCurso = notasPorCurso(pares);
    const cursosCriticos: CursoReporteRespuesta[] = (soloCantidades ? [] : criticos).map((c) => ({
      curso_id: c.curso_id,
      titulo: c.curso_titulo ?? datos.cursos.get(c.curso_id)?.titulo ?? '',
      alto_riesgo: c.alto_riesgo,
      inscritos: c.asignados,
      asignados: c.asignados,
      cumplen: c.cumplen,
      porcentaje: c.porcentaje,
      nota_promedio: notasCurso.get(c.curso_id) ?? null,
    }));

    const detalle: TrabajadorReporteRespuesta[] = detallePorTrabajador(
      pares,
      trabajadores,
      hoy,
    ).map((f) => {
      const empresaId = empresaDe.get(f.usuario_id);
      return {
        usuario_id: f.usuario_id,
        nombre: f.nombre,
        nro_documento: f.nro_documento,
        cargo: f.cargo,
        sede: f.sede,
        area: f.area,
        empresa:
          consolidado && empresaId !== undefined ? (empresaPorId.get(empresaId) ?? null) : null,
        avance: f.avance,
        por_vencer: soloCantidades ? null : f.por_vencer,
        nota_promedio: nota(f.nota_promedio),
        estado: soloCantidades
          ? { codigo: 'sin_detalle', etiqueta: '—' }
          : { codigo: f.estado, etiqueta: ETIQUETA_ESTADO_REPORTE[f.estado] },
      };
    });

    return {
      emitido_en: ahora.toISOString(),
      fecha_corte: hoy.toISOString().slice(0, 10),
      periodo,
      alcance,
      empresa: alcanceReporte.empresa,
      indicadores: { ...indicadores, nota_promedio: nota(indicadores.nota_promedio) },
      por_area: porArea,
      por_sede: porSede,
      cursos_criticos: cursosCriticos,
      trabajadores: detalle,
      ...(privados === undefined ? {} : { privacidad: privados }),
    };
  }
}

/** Nota promedio por curso (columna «Nota» de los cursos críticos). */
function notasPorCurso(pares: readonly ParReporte[]): Map<string, number | null> {
  const grupos = new Map<string, ParReporte[]>();
  for (const p of pares) {
    const lista = grupos.get(p.curso_id);
    if (lista === undefined) grupos.set(p.curso_id, [p]);
    else lista.push(p);
  }
  return new Map([...grupos.entries()].map(([id, lista]) => [id, notaPromedioPares(lista)]));
}
