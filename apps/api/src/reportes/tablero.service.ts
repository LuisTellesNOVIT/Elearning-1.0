import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import { fechaDeLima, indicadoresCumplimiento } from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { resolverAlcanceReporte } from './alcance-reporte.js';
import { cargarCumplimiento, type ParConEmpresa } from './pares-cumplimiento.js';
import type {
  EmpresaCumplimientoRespuesta,
  SedeTableroRespuesta,
  TableroRespuesta,
} from './tablero.dto.js';

export const SIN_SEDE = 'Sin sede';

/** Lecturas de indicadores: un consolidado grande tarda más que los 5 s por defecto (#74). */
export const TIEMPO_LECTURA_REPORTES_MS = 60_000;

/**
 * Cumplimiento de cada empresa del consolidado (T-69 #410, decisión de NOVIT en #45): la misma
 * función de RN-REP-04 sobre los pares de cada empresa. Lista todas las empresas del alcance, también
 * las que no tienen cursos obligatorios asignados (porcentaje null, al final).
 */
async function cumplimientoPorEmpresa(
  tx: TransaccionPrisma,
  empresaIds: readonly string[],
  pares: readonly ParConEmpresa[],
  hoy: Date,
): Promise<EmpresaCumplimientoRespuesta[]> {
  if (empresaIds.length === 0) return [];
  const empresas = await tx.empresa.findMany({
    where: { id: { in: [...empresaIds] } },
    select: { id: true, razon_social: true },
  });
  const paresPorEmpresa = new Map<string, ParConEmpresa[]>();
  for (const p of pares) {
    const lista = paresPorEmpresa.get(p.empresa_id);
    if (lista === undefined) paresPorEmpresa.set(p.empresa_id, [p]);
    else lista.push(p);
  }
  return empresas
    .map((e) => {
      const i = indicadoresCumplimiento(paresPorEmpresa.get(e.id) ?? [], hoy);
      return {
        empresa_id: e.id,
        razon_social: e.razon_social,
        ...i.cumplimiento,
        trabajadores: i.trabajadores,
        vencimientos: i.vencimientos,
      };
    })
    .sort(
      (a, b) =>
        (a.porcentaje === null ? 1 : 0) - (b.porcentaje === null ? 1 : 0) ||
        (b.porcentaje ?? 0) - (a.porcentaje ?? 0) ||
        a.razon_social.localeCompare(b.razon_social, 'es'),
    );
}

/**
 * Tablero (HU-A01, #71; DF §5.1): los indicadores de RN-REP-04 con la función única de
 * @novit/reglas, en el alcance del usuario (RN-SEG-08). Solo lectura.
 */
@Injectable()
export class TableroService {
  constructor(private readonly bd: BaseDatos) {}

  tablero(
    alcance: AlcanceSolicitud,
    empresaId: string | undefined,
    ahora: Date = new Date(),
  ): Promise<TableroRespuesta> {
    return this.bd.conAlcance(
      alcance,
      async (tx) => {
        const alcanceReporte = await resolverAlcanceReporte(tx, alcance, empresaId);
        const { pares } = await cargarCumplimiento(tx, alcanceReporte);
        const empresa =
          alcanceReporte.empresa === null
            ? null
            : { id: alcanceReporte.empresa.id, razon_social: alcanceReporte.empresa.razon_social };
        const hoy = fechaDeLima(ahora);
        const indicadores = indicadoresCumplimiento(pares, hoy);

        const idsSede = indicadores.por_sede.flatMap((s) =>
          s.sede_id === null ? [] : [s.sede_id],
        );
        const sedes = await tx.sede.findMany({
          where: { id: { in: idsSede } },
          select: { id: true, nombre: true, empresa: { select: { id: true, razon_social: true } } },
        });
        const sedePorId = new Map(sedes.map((s) => [s.id, s]));
        const porSede: SedeTableroRespuesta[] = indicadores.por_sede
          .map((s) => {
            const sede = s.sede_id === null ? undefined : sedePorId.get(s.sede_id);
            // «Sin sede» junta a los trabajadores sin sede; en un consolidado no es de una empresa.
            const empresaSede = sede?.empresa ?? empresa;
            return {
              sede_id: s.sede_id,
              nombre: sede?.nombre ?? SIN_SEDE,
              empresa_id: empresaSede?.id ?? null,
              empresa: empresaSede?.razon_social ?? null,
              asignados: s.asignados,
              cumplen: s.cumplen,
              porcentaje: s.porcentaje,
            };
          })
          .sort(
            (a, b) =>
              (b.porcentaje ?? 0) - (a.porcentaje ?? 0) || a.nombre.localeCompare(b.nombre, 'es'),
          );

        const porEmpresa =
          alcanceReporte.empresa === null
            ? await cumplimientoPorEmpresa(tx, alcanceReporte.empresaIds, pares, hoy)
            : [];

        return {
          fecha_corte: hoy.toISOString().slice(0, 10),
          alcance: alcance.alcance,
          empresa,
          cumplimiento: indicadores.cumplimiento,
          trabajadores: indicadores.trabajadores,
          vencimientos: indicadores.vencimientos,
          por_sede: porSede,
          por_empresa: porEmpresa,
          cursos_criticos: indicadores.cursos_criticos.map((c) => ({
            curso_id: c.curso_id,
            titulo: c.curso_titulo ?? '',
            alto_riesgo: c.alto_riesgo,
            asignados: c.asignados,
            cumplen: c.cumplen,
            porcentaje: c.porcentaje,
          })),
        };
      },
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
  }
}
