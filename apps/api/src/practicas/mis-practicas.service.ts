import { Injectable } from '@nestjs/common';
import type { TransaccionPrisma } from '@novit/db';
import { isoDia, listaPractica } from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { configuracionesDePractica } from './configuracion-practica.service.js';
import type { MiPractica } from './practicas.dto.js';
import { cargarSituaciones } from './situaciones.js';

/** «[MUESTRA] Ejercicio: Ordena los pasos» → «ordena los pasos». */
const tituloLimpio = (t: string): string =>
  t
    .replace(/^\[MUESTRA\]\s*/, '')
    .replace(/^ejercicio:\s*/i, '')
    .trim()
    .toLowerCase();

/** Lo que ve el trabajador en Inicio y en su perfil (T-170 #621, RN-PRA-09): solo lo suyo. */
@Injectable()
export class MisPracticasService {
  constructor(private readonly bd: BaseDatos) {}

  mias(alcance: AlcanceSolicitud, ahora = new Date()): Promise<MiPractica[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      if (alcance.empresa_id === null) return [];
      const personas = await cargarSituaciones(
        tx,
        await configuracionesDePractica(tx, [alcance.empresa_id]),
        { ahora, usuarioIds: [alcance.usuario_id] },
      );
      const lecciones = await leccionesDe(
        tx,
        personas.map((p) => p.curso),
      );
      return personas
        .map((p): MiPractica => {
          const { estado, hasta, fuera_de_plazo } = p.situacion;
          // Lo registrado se muestra mientras decide el estado; vencido, ya no.
          const u = estado === 'pendiente' ? null : p.ultima;
          return {
            curso: p.curso,
            estado,
            hasta: hasta === null ? null : isoDia(hasta),
            fuera_de_plazo,
            vigente_hasta: u?.vigente_hasta == null ? null : isoDia(u.vigente_hasta),
            registra: p.usuario.supervisor ? 'admin' : 'supervisor',
            pasos: (u?.pasos ?? listaPractica(p.curso.codigo)?.pasos ?? []).map((x) => ({
              titulo: x.titulo,
              reforzar: 'bien' in x && !x.bien,
            })),
            nota: u?.nota ?? null,
            registrado_en: u?.registrado_en.toISOString() ?? null,
            registrado_por: u?.registrado_por ?? null,
            leccion_id: lecciones.get(p.curso.id) ?? null,
          };
        })
        .sort((a, b) => a.curso.titulo.localeCompare(b.curso.titulo, 'es'));
    });
  }
}

/** La lección para repasar de cada curso, si existe (LISTAS_PRACTICA). */
async function leccionesDe(
  tx: TransaccionPrisma,
  cursos: readonly { id: string; codigo: string }[],
): Promise<Map<string, string>> {
  if (cursos.length === 0) return new Map();
  const filas = await tx.leccion.findMany({
    where: { modulo: { curso_id: { in: cursos.map((c) => c.id) } }, tipo: 'texto' },
    select: { id: true, titulo: true, modulo: { select: { curso_id: true } } },
  });
  return new Map(
    cursos.flatMap((c) => {
      const buscada = listaPractica(c.codigo)?.leccion.toLowerCase();
      const l = filas.find((x) => x.modulo.curso_id === c.id && tituloLimpio(x.titulo) === buscada);
      return l === undefined ? [] : [[c.id, l.id] as const];
    }),
  );
}
