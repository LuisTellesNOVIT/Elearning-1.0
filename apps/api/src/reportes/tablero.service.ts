import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import {
  fechaDeLima,
  indicadoresCumplimiento,
  type NivelPrivacidad,
  type UsoUsuarios,
  usoDeUsuarios,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { politicaDe, restringir, soloTitulares } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { type AlcanceReporte, resolverAlcanceReporte } from './alcance-reporte.js';
import { cargarCumplimiento, type ParConEmpresa } from './pares-cumplimiento.js';
import type {
  AprobacionesTableroRespuesta,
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
  usoPorEmpresa: ReadonlyMap<string, UsoUsuarios>,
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
        usuarios: usoPorEmpresa.get(e.id) ?? usoDeUsuarios([], hoy),
      };
    })
    .sort(
      (a, b) =>
        (a.porcentaje === null ? 1 : 0) - (b.porcentaje === null ? 1 : 0) ||
        (b.porcentaje ?? 0) - (a.porcentaje ?? 0) ||
        a.razon_social.localeCompare(b.razon_social, 'es'),
    );
}

/** Usuarios del alcance, en total y por empresa (T-169 #617; P-127: los dados de baja no cuentan). */
async function usoDelAlcance(
  tx: TransaccionPrisma,
  alcance: AlcanceReporte,
  ahora: Date,
  nivel: NivelPrivacidad,
): Promise<{ total: UsoUsuarios; porEmpresa: Map<string, UsoUsuarios> }> {
  const usuarios = await tx.usuario.findMany({
    where: {
      empresa_id: { in: alcance.empresaIds },
      eliminado_en: null,
      ...soloTitulares(nivel),
      ...(alcance.usuarioIds === null ? {} : { id: { in: alcance.usuarioIds } }),
    },
    select: { empresa_id: true, estado: true, ultimo_acceso: true },
  });
  const grupos = new Map<string, typeof usuarios>();
  for (const u of usuarios) {
    const clave = u.empresa_id ?? '';
    const lista = grupos.get(clave);
    if (lista === undefined) grupos.set(clave, [u]);
    else lista.push(u);
  }
  return {
    total: usoDeUsuarios(usuarios, ahora),
    porEmpresa: new Map([...grupos].map(([id, lista]) => [id, usoDeUsuarios(lista, ahora)])),
  };
}

/** Cursos aprobados en el mes de `hoy` y en el anterior (certificado.emitido_en, sin revocados). */
export function aprobacionesDelMes(
  aprobaciones: readonly { emitido_en: Date; duracion_min: number }[],
  hoy: Date,
): AprobacionesTableroRespuesta {
  const mes = hoy.toISOString().slice(0, 7);
  const anterior = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 7);
  const de = (m: string) => aprobaciones.filter((a) => a.emitido_en.toISOString().startsWith(m));
  const minutos = de(mes).reduce((s, a) => s + a.duracion_min, 0);
  return {
    mes: de(mes).length,
    mes_anterior: de(anterior).length,
    horas_mes: Math.round(minutos / 6) / 10,
  };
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
        // RN-SEG-15: nada de lo que no se muestra entra a los totales.
        const politica = await politicaDe(tx, alcance);
        const { pares, aprobaciones } = restringir(
          await cargarCumplimiento(tx, alcanceReporte),
          politica,
        );
        const uso = await usoDelAlcance(tx, alcanceReporte, ahora, politica.nivel);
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
        const paresPorSede = new Map<string | null, ParConEmpresa[]>();
        for (const p of pares) {
          const lista = paresPorSede.get(p.sede_id);
          if (lista === undefined) paresPorSede.set(p.sede_id, [p]);
          else lista.push(p);
        }
        const sedePorId = new Map(sedes.map((s) => [s.id, s]));
        const porSede: SedeTableroRespuesta[] = indicadores.por_sede
          .map((s) => {
            const sede = s.sede_id === null ? undefined : sedePorId.get(s.sede_id);
            // «Sin sede» junta a los trabajadores sin sede; en un consolidado no es de una empresa.
            const empresaSede = sede?.empresa ?? empresa;
            const suyos = indicadoresCumplimiento(paresPorSede.get(s.sede_id) ?? [], hoy);
            return {
              sede_id: s.sede_id,
              nombre: sede?.nombre ?? SIN_SEDE,
              empresa_id: empresaSede?.id ?? null,
              empresa: empresaSede?.razon_social ?? null,
              asignados: s.asignados,
              cumplen: s.cumplen,
              porcentaje: s.porcentaje,
              trabajadores: suyos.trabajadores,
              vencimientos: suyos.vencimientos,
            };
          })
          .sort(
            (a, b) =>
              (b.porcentaje ?? 0) - (a.porcentaje ?? 0) || a.nombre.localeCompare(b.nombre, 'es'),
          );

        const porEmpresa =
          alcanceReporte.empresa === null
            ? await cumplimientoPorEmpresa(
                tx,
                alcanceReporte.empresaIds,
                pares,
                hoy,
                uso.porEmpresa,
              )
            : [];

        return {
          fecha_corte: hoy.toISOString().slice(0, 10),
          alcance: alcance.alcance,
          empresa,
          usuarios: uso.total,
          aprobaciones: aprobacionesDelMes(aprobaciones, hoy),
          cumplimiento: indicadores.cumplimiento,
          trabajadores: indicadores.trabajadores,
          vencimientos: indicadores.vencimientos,
          por_sede: porSede,
          por_empresa: porEmpresa,
          // Una empresa cliente los ve con su mínimo de personas en GET /reportes/cursos-privados.
          cursos_criticos: (politica.nivel === 'cantidades' ? [] : indicadores.cursos_criticos).map(
            (c) => ({
              curso_id: c.curso_id,
              titulo: c.curso_titulo ?? '',
              alto_riesgo: c.alto_riesgo,
              asignados: c.asignados,
              cumplen: c.cumplen,
              porcentaje: c.porcentaje,
            }),
          ),
        };
      },
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
  }
}
