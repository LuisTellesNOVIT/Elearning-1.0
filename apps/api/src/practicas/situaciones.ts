import type { TransaccionPrisma } from '@novit/db';
import {
  type ConfigConActivaciones,
  cursoConPractica,
  CURSOS_CON_LISTA,
  fechaDeLima,
  leerPasos,
  type PasoRegistrado,
  type ResultadoPractica,
  type SituacionPractica,
  situacionPractica,
} from '@novit/reglas';
import { cursosDisponibles } from './configuracion-practica.service.js';

export interface RegistroPractica {
  id: string;
  resultado: ResultadoPractica;
  pasos: PasoRegistrado[];
  nota: string | null;
  vigente_hasta: Date | null;
  proxima_en: Date | null;
  registrado_en: Date;
  registrado_por: string;
}

/** Un trabajador en un curso con práctica: su estado se calcula aquí, no se guarda (RN-PRA-04). */
export interface PersonaPractica {
  empresa_id: string;
  usuario: {
    id: string;
    nombre: string;
    puesto: string | null;
    sede_id: string | null;
    sede: string | null;
    supervisor: boolean;
  };
  curso: { id: string; codigo: string; titulo: string };
  certificado: { id: string; matricula_id: string; vence_en: Date };
  ultima: RegistroPractica | null;
  situacion: SituacionPractica;
}

const nombreDe = (u: { nombres: string; apellido_paterno: string }): string =>
  `${u.nombres} ${u.apellido_paterno}`;

/**
 * Trabajadores activos con certificado vigente o por vencer en un curso con práctica (RN-PRA-04), con su
 * último registro. Lee por listas de identificadores, no por relaciones: con la RLS por fila es lo que
 * evita las consultas lentas (ver alcance-reporte.ts).
 */
export async function cargarSituaciones(
  tx: TransaccionPrisma,
  configs: ReadonlyMap<string, ConfigConActivaciones>,
  o: { ahora: Date; usuarioIds?: readonly string[] | null; codigo?: string | undefined },
): Promise<PersonaPractica[]> {
  const activas = [...configs].filter(([, c]) =>
    CURSOS_CON_LISTA.some((codigo) => cursoConPractica(c, codigo)),
  );
  if (activas.length === 0 || o.usuarioIds?.length === 0) return [];
  const hoy = fechaDeLima(o.ahora);
  const cursos = new Map(
    (await cursosDisponibles(tx))
      .filter((c) => o.codigo === undefined || c.codigo === o.codigo)
      .map((c) => [c.id, c]),
  );
  if (cursos.size === 0) return [];
  const certificados = await tx.certificado.findMany({
    where: {
      empresa_id: { in: activas.map(([id]) => id) },
      curso_id: { in: [...cursos.keys()] },
      estado: { in: ['vigente', 'por_vencer'] },
      vence_en: { gte: hoy },
      ...(o.usuarioIds == null ? {} : { usuario_id: { in: [...o.usuarioIds] } }),
    },
    orderBy: [{ emitido_en: 'desc' }, { creado_en: 'desc' }],
    select: {
      id: true,
      empresa_id: true,
      usuario_id: true,
      curso_id: true,
      matricula_id: true,
      emitido_en: true,
      vence_en: true,
    },
  });
  // De cada trabajador y curso, el certificado más reciente.
  const uno = new Map<string, (typeof certificados)[number]>();
  for (const c of certificados) {
    const k = `${c.usuario_id}|${c.curso_id}`;
    if (!uno.has(k)) uno.set(k, c);
  }
  const ids = [...new Set(certificados.map((c) => c.usuario_id))];
  if (ids.length === 0) return [];
  const usuarios = new Map(
    (
      await tx.usuario.findMany({
        where: { id: { in: ids }, estado: 'activo', eliminado_en: null },
        select: {
          id: true,
          nombres: true,
          apellido_paterno: true,
          sede_id: true,
          sede: { select: { nombre: true } },
          puesto: { select: { nombre: true } },
          roles: { where: { rol: { clave: 'supervisor' } }, select: { sede_id: true } },
        },
      })
    ).map((u) => [u.id, u]),
  );
  const registros = await tx.practica.findMany({
    where: { usuario_id: { in: ids }, curso_id: { in: [...cursos.keys()] } },
    orderBy: [{ registrado_en: 'desc' }, { id: 'desc' }],
    distinct: ['usuario_id', 'curso_id'],
    select: {
      id: true,
      usuario_id: true,
      curso_id: true,
      resultado: true,
      pasos: true,
      nota: true,
      vigente_hasta: true,
      proxima_en: true,
      registrado_en: true,
      certificado: { select: { estado: true } },
      registrador: { select: { nombres: true, apellido_paterno: true } },
    },
  });
  const ultimas = new Map(registros.map((r) => [`${r.usuario_id}|${r.curso_id}`, r]));

  return [...uno].flatMap(([k, c]) => {
    const u = usuarios.get(c.usuario_id);
    const curso = cursos.get(c.curso_id);
    const config = configs.get(c.empresa_id);
    if (u === undefined || curso === undefined || config === undefined) return [];
    if (!cursoConPractica(config, curso.codigo)) return [];
    const r = ultimas.get(k);
    const revocado = r?.certificado.estado === 'revocado';
    return [
      {
        empresa_id: c.empresa_id,
        usuario: {
          id: u.id,
          nombre: nombreDe(u),
          puesto: u.puesto?.nombre ?? null,
          sede_id: u.sede_id,
          sede: u.sede?.nombre ?? null,
          supervisor: u.roles.some((x) => x.sede_id !== null),
        },
        curso,
        certificado: { id: c.id, matricula_id: c.matricula_id, vence_en: c.vence_en },
        ultima:
          r === undefined
            ? null
            : {
                id: r.id,
                resultado: r.resultado,
                pasos: leerPasos(r.pasos),
                nota: r.nota,
                vigente_hasta: r.vigente_hasta,
                proxima_en: r.proxima_en,
                registrado_en: r.registrado_en,
                registrado_por: nombreDe(r.registrador),
              },
        situacion: situacionPractica({
          certificado: c,
          activada: config.activaciones[curso.codigo],
          plazo_dias: config.plazo_dias,
          hoy,
          ultima:
            r === undefined
              ? null
              : {
                  resultado: r.resultado,
                  registrada: fechaDeLima(r.registrado_en),
                  vigente_hasta: r.vigente_hasta,
                  proxima_en: r.proxima_en,
                  certificado_revocado: revocado,
                },
        }),
      },
    ];
  });
}
