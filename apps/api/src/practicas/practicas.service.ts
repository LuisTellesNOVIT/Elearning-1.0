import { Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type ConfigConActivaciones,
  cifrasPractica,
  fechaDeLima,
  isoDia,
  listaPractica,
  MENSAJES_PRACTICA,
  motivoNoRegistra,
  type QuienPractica,
  resultadoPractica,
  validarPasos,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto, errorDeRegla, esViolacionUnica } from '../comun/errores-negocio.js';
import { resolverAlcanceReporte } from '../reportes/alcance-reporte.js';
import { noEncontrado, sinPermiso } from '../seguridad/alcance.js';
import { cursoReservado, politicaDe } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { configuracionesDePractica } from './configuracion-practica.service.js';
import type {
  FiltroPracticasDto,
  ListaPracticasRespuesta,
  PracticaParaRegistrar,
  PracticaRegistrada,
  RegistrarPracticaDto,
} from './practicas.dto.js';
import { cargarSituaciones, type PersonaPractica } from './situaciones.js';

const POR_PAGINA = 20;
const TOTAL_ORDEN = { pendiente: 0, por_reforzar: 0, demostrada: 1 } as const;

const sinTildes = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Registrar la práctica en el puesto (T-170 #621, RN-PRA-04 a RN-PRA-08): el supervisor ve los
 * trabajadores de sus sedes y el admin de empresa, los de su empresa. No toca la matrícula, el
 * certificado ni los puntos (RN-PRA-10).
 */
@Injectable()
export class PracticasService {
  constructor(private readonly bd: BaseDatos) {}

  /** Primero lo que falta, de lo más urgente a lo menos; al final, las demostradas. */
  listar(
    alcance: AlcanceSolicitud,
    f: FiltroPracticasDto,
    ahora = new Date(),
  ): Promise<ListaPracticasRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { empresaIds, usuarioIds } = await resolverAlcanceReporte(tx, alcance, undefined);
      const configs = await configuracionesDePractica(tx, empresaIds);
      const quien = await quienDe(tx, alcance);
      const politica = await politicaDe(tx, alcance);
      const todas = (await cargarSituaciones(tx, configs, { ahora, usuarioIds })).filter(
        (p) => !cursoReservado(politica, p.curso.id),
      );
      const cursos = [...new Map(todas.map((p) => [p.curso.codigo, p.curso])).values()];
      const busca = sinTildes(f.q?.trim() ?? '');
      const delCurso = todas.filter(
        (p) =>
          (f.curso === undefined || p.curso.codigo === f.curso) &&
          sinTildes(p.usuario.nombre).includes(busca),
      );
      const lista = delCurso
        .filter(
          (p) =>
            f.estado === undefined ||
            (p.situacion.estado === 'demostrada') === (f.estado === 'demostradas'),
        )
        .sort(
          (a, b) =>
            TOTAL_ORDEN[a.situacion.estado] - TOTAL_ORDEN[b.situacion.estado] ||
            (a.situacion.hasta?.getTime() ?? 0) - (b.situacion.hasta?.getTime() ?? 0) ||
            a.usuario.nombre.localeCompare(b.usuario.nombre, 'es') ||
            a.curso.titulo.localeCompare(b.curso.titulo, 'es'),
        );
      const page = f.page ?? 1;
      return {
        datos: lista
          .slice((page - 1) * POR_PAGINA, page * POR_PAGINA)
          .map((p) => ficha(p, motivo(quien, p, configs))),
        total: lista.length,
        page,
        por_pagina: POR_PAGINA,
        resumen: cifrasPractica(delCurso.map((p) => p.situacion)),
        activa: [...configs.values()].some((c) => c.activa),
        cursos: cursos
          .map(({ codigo, titulo }) => ({ codigo, titulo }))
          .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es')),
        sedes: [...new Set(todas.flatMap((p) => p.usuario.sede ?? []))].sort((a, b) =>
          a.localeCompare(b, 'es'),
        ),
      };
    });
  }

  /** La lista de pasos de un trabajador, con lo último que se registró. */
  abrir(
    alcance: AlcanceSolicitud,
    usuarioId: string,
    codigo: string,
    ahora = new Date(),
  ): Promise<PracticaParaRegistrar> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const { persona, impide } = await this.buscar(tx, alcance, usuarioId, codigo, ahora);
      if (persona === undefined) throw noEncontrado();
      const u = persona.ultima;
      return {
        ...ficha(persona, impide),
        pasos: (listaPractica(codigo)?.pasos ?? []).map((p) => ({ ...p })),
        ultima:
          u === null
            ? null
            : {
                resultado: u.resultado,
                registrado_en: u.registrado_en.toISOString(),
                registrado_por: u.registrado_por,
                nota: u.nota,
                pasos: u.pasos.map(({ id, titulo, critico, bien }) => ({
                  id,
                  titulo,
                  critico,
                  bien,
                })),
              },
      };
    });
  }

  /** Guarda la práctica. Con la misma clave devuelve la ya guardada (RN-PRA-08). */
  async registrar(
    alcance: AlcanceSolicitud,
    dto: RegistrarPracticaDto,
    ip: string | null,
    ahora = new Date(),
  ): Promise<PracticaRegistrada> {
    try {
      return await this.bd.conAlcance(alcance, async (tx) => {
        const previa = await this.guardada(tx, alcance, dto);
        if (previa !== null) return previa;
        const { persona, impide, config } = await this.buscar(
          tx,
          alcance,
          dto.usuario_id,
          dto.curso,
          ahora,
        );
        if (impide !== null) throw new ErrorApi('SIN_PERMISO', impide, 403);
        if (persona === undefined || config === undefined) {
          throw conflicto(MENSAJES_PRACTICA.noDisponible);
        }
        const pasos = validarPasos(dto.curso, dto.pasos);
        if (!pasos.ok) throw errorDeRegla(pasos.error, 'pasos');
        const r = resultadoPractica(
          pasos.valor,
          config,
          fechaDeLima(ahora),
          persona.certificado.vence_en,
        );
        const nota = r.resultado === 'por_reforzar' ? dto.nota?.trim() || null : null;
        const fila = await tx.practica.create({
          data: {
            empresa_id: persona.empresa_id,
            usuario_id: persona.usuario.id,
            curso_id: persona.curso.id,
            matricula_id: persona.certificado.matricula_id,
            certificado_id: persona.certificado.id,
            registrado_por: alcance.usuario_id,
            clave: dto.clave.toLowerCase(),
            pasos: pasos.valor.map((p) => ({ ...p })),
            nota,
            creado_en: ahora,
            ...r,
          },
          select: { id: true },
        });
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: persona.empresa_id,
          accion: 'practica.registrar',
          entidad: 'practica',
          entidad_id: fila.id,
          despues: {
            usuario_id: persona.usuario.id,
            curso: persona.curso.codigo,
            resultado: r.resultado,
          },
          ip,
        });
        return {
          id: fila.id,
          nombre: persona.usuario.nombre,
          resultado: r.resultado,
          pasos: pasos.valor.length,
          reforzar: pasos.valor.filter((p) => !p.bien).map((p) => p.titulo),
          vigente_hasta: r.vigente_hasta === null ? null : isoDia(r.vigente_hasta),
          proxima_en: r.proxima_en === null ? null : isoDia(r.proxima_en),
        };
      });
    } catch (error) {
      // Dos solicitudes a la vez con la misma clave: la otra ya la guardó.
      if (!esViolacionUnica(error)) throw error;
      const previa = await this.bd.conAlcance(alcance, (tx) => this.guardada(tx, alcance, dto));
      if (previa === null) throw error;
      return previa;
    }
  }

  private async guardada(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    dto: RegistrarPracticaDto,
  ): Promise<PracticaRegistrada | null> {
    const f = await tx.practica.findUnique({
      where: {
        registrado_por_clave: {
          registrado_por: alcance.usuario_id,
          clave: dto.clave.toLowerCase(),
        },
      },
      include: {
        usuario: { select: { nombres: true, apellido_paterno: true } },
        curso: { select: { codigo: true } },
      },
    });
    if (f === null) return null;
    const pasos = validarPasos(dto.curso, dto.pasos);
    const marcado = new Map(pasos.ok ? pasos.valor.map((p) => [p.id, p.bien]) : []);
    const guardados = f.pasos as unknown as { id: string; titulo: string; bien: boolean }[];
    const igual =
      f.usuario_id === dto.usuario_id.toLowerCase() &&
      f.curso.codigo === dto.curso &&
      guardados.every((p) => marcado.get(p.id) === p.bien);
    if (!igual) throw conflicto(MENSAJES_PRACTICA.claveUsada);
    return {
      id: f.id,
      nombre: `${f.usuario.nombres} ${f.usuario.apellido_paterno}`,
      resultado: f.resultado,
      pasos: guardados.length,
      reforzar: guardados.filter((p) => !p.bien).map((p) => p.titulo),
      vigente_hasta: f.vigente_hasta === null ? null : isoDia(f.vigente_hasta),
      proxima_en: f.proxima_en === null ? null : isoDia(f.proxima_en),
    };
  }

  /** La persona dentro del alcance y por qué no se puede registrar. Fuera de él responde 404. */
  private async buscar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    usuarioId: string,
    codigo: string,
    ahora: Date,
  ): Promise<{
    persona: PersonaPractica | undefined;
    impide: string | null;
    config: ConfigConActivaciones | undefined;
  }> {
    const id = usuarioId.toLowerCase();
    if (alcance.empresa_id === null) throw sinPermiso();
    const propia = id === alcance.usuario_id;
    const u = await tx.usuario.findFirst({
      where: {
        id,
        empresa_id: alcance.empresa_id,
        eliminado_en: null,
        ...(alcance.alcance === 'sede' && !propia ? { sede_id: { in: alcance.sedes } } : {}),
      },
      select: { id: true },
    });
    if (u === null) throw noEncontrado();
    const configs = await configuracionesDePractica(tx, [alcance.empresa_id]);
    const [persona] = await cargarSituaciones(tx, configs, { ahora, usuarioIds: [id], codigo });
    // RN-SEG-15: la ficha y el registro son de una persona en un curso.
    if (persona !== undefined && cursoReservado(await politicaDe(tx, alcance), persona.curso.id)) {
      throw noEncontrado();
    }
    const impide = propia
      ? MENSAJES_PRACTICA.propia
      : persona === undefined
        ? null
        : motivo(await quienDe(tx, alcance), persona, configs);
    return { persona, impide, config: configs.get(alcance.empresa_id) };
  }
}

const motivo = (
  quien: QuienPractica,
  p: PersonaPractica,
  configs: ReadonlyMap<string, ConfigConActivaciones>,
): string | null =>
  motivoNoRegistra(
    quien,
    p.usuario,
    configs.get(p.empresa_id)?.quien_registra ?? 'supervisor_y_admin',
  );

async function quienDe(tx: TransaccionPrisma, alcance: AlcanceSolicitud): Promise<QuienPractica> {
  const roles = await tx.usuarioRol.findMany({
    where: { usuario_id: alcance.usuario_id },
    select: { sede_id: true, rol: { select: { clave: true } } },
  });
  return {
    id: alcance.usuario_id,
    admin: roles.some((r) => r.rol.clave === 'admin_empresa'),
    sedes: roles.flatMap((r) => (r.rol.clave === 'supervisor' ? (r.sede_id ?? []) : [])),
  };
}

function ficha(p: PersonaPractica, impide: string | null) {
  const { estado, hasta, fuera_de_plazo } = p.situacion;
  return {
    usuario_id: p.usuario.id,
    nombre: p.usuario.nombre,
    puesto: p.usuario.puesto,
    sede: p.usuario.sede,
    curso: { codigo: p.curso.codigo, titulo: p.curso.titulo },
    estado,
    hasta: hasta === null ? null : isoDia(hasta),
    fuera_de_plazo,
    vigente_hasta:
      estado === 'demostrada' && p.ultima?.vigente_hasta != null
        ? isoDia(p.ultima.vigente_hasta)
        : null,
    registrada_en: p.ultima?.registrado_en.toISOString() ?? null,
    no_registra: impide,
  };
}
