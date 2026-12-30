import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  ESTADOS_MIEMBRO,
  MENSAJES_COMUNIDAD,
  MENSAJES_PRIVACIDAD,
  validarImagen,
} from '@novit/reglas';
import { urlsFotos } from '../acceso/foto-perfil.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { errorValidacion, conflicto } from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
  VIGENCIA_URL_SEGUNDOS,
} from '../infraestructura/archivos/almacen-archivos.js';
import { noEncontrado } from '../seguridad/alcance.js';
import { cursoReservado, politicaDe, reservadoALaEmpresa } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  type AccesoComunidad,
  accesoA,
  comunidadVisible,
  esAdminEmpresa,
  exigirActiva,
  FAMILIAR,
  type FilaComunidad,
  nombreDe,
  SELECCION_COMUNIDAD,
  sinNombre,
  tiposPermitidos,
} from './acceso-comunidad.js';
import type {
  ComunidadRespuesta,
  CrearComunidadDto,
  EditarComunidadDto,
  FiltroComunidadesDto,
  ImagenRespuesta,
  ListaComunidadesRespuesta,
  ListaMiembrosRespuesta,
  RankingRespuesta,
} from './comunidades.dto.js';
import { MembresiaComunidades } from './membresia.service.js';
import { cursosDeLaEmpresa } from '../cursos/alcance-marca.js';

const TRANSICION_INVALIDA = (mensaje: string) => conflicto(mensaje, 'TRANSICION_INVALIDA');

/**
 * Comunidades (HU-T09 #87; 07 §11; RN-COM-09, RN-COM-10; decisiones #44, #112 y #113; P-132 #253,
 * P-158 #322): lista de la persona, ranking, administración del admin_empresa (crear, editar,
 * archivar, reactivar, miembros y moderadores) e imágenes de las publicaciones (RN-COM-01).
 */
@Injectable()
export class ComunidadesService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly membresia: MembresiaComunidades,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
  ) {}

  // ── Lectura ──────────────────────────────────────────────────────────────

  /**
   * GET /comunidades: las que la persona ve. La RLS deja al trabajador solo las activas donde es
   * miembro, al supervisor además las de tipo sede de sus sedes y al admin todas las de su empresa
   * (decisión #112). Las archivadas solo con el filtro estado y solo para el admin.
   */
  async listar(
    alcance: AlcanceSolicitud,
    filtro: FiltroComunidadesDto,
  ): Promise<ListaComunidadesRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const estado = filtro.estado ?? 'activa';
      if (estado === 'archivada' && !esAdminEmpresa(alcance)) return { datos: [] };
      const filas = await tx.comunidad.findMany({
        where: { empresa_id: alcance.empresa_id ?? undefined, estado },
        select: SELECCION_COMUNIDAD,
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      });
      const datos: ComunidadRespuesta[] = [];
      for (const c of filas) {
        const acceso = await accesoA(tx, alcance, c);
        if (!acceso.participa) continue;
        datos.push(await this.respuesta(tx, acceso, alcance));
      }
      return { datos };
    });
  }

  /** Respuesta de una comunidad con sus conteos y lo que la persona puede hacer en ella. */
  async respuesta(
    tx: TransaccionPrisma,
    acceso: AccesoComunidad,
    alcance: AlcanceSolicitud,
  ): Promise<ComunidadRespuesta> {
    const c = acceso.comunidad;
    const [miembros, sinResponder, moderadores] = await Promise.all([
      tx.miembroComunidad.count({ where: { comunidad_id: c.id } }),
      tx.publicacion.count({
        where: { comunidad_id: c.id, tipo: 'pregunta', resuelta: false, estado: 'publicada' },
      }),
      // «Moderan: …» (P-178 #433, T-84 #439): los moderadores nombrados, por nombre.
      tx.miembroComunidad.findMany({
        where: { comunidad_id: c.id, rol: 'moderador' },
        select: { usuario: { select: { id: true, nombres: true, apellido_paterno: true } } },
      }),
    ]);
    const ocultos = await sinNombre(
      tx,
      alcance,
      moderadores.map((m) => m.usuario.id),
    );
    return {
      id: c.id,
      nombre: c.nombre,
      descripcion: c.descripcion,
      tipo: c.tipo,
      sede: c.sede,
      curso: c.curso,
      abierta: c.abierta,
      estado: c.estado,
      archivada_en: c.archivada_en?.toISOString() ?? null,
      miembros,
      sin_responder: sinResponder,
      soy_miembro: acceso.rolMiembro !== null,
      modero: acceso.modera,
      moderadores: moderadores
        .filter((m) => !ocultos.has(m.usuario.id))
        .map((m) => nombreDe(m.usuario))
        .sort((a, b) => a.localeCompare(b, 'es')),
      tipos_permitidos: tiposPermitidos(acceso),
    };
  }

  /**
   * GET /comunidades/ranking (RN-COM-10, P-132): los 10 usuarios activos de la empresa con más puntos
   * de comunidad en los últimos 30 días, con la función comunidad_ranking de T-33. Otra empresa
   * responde 404 sin revelar que existe (decisión #9, CP-COM-20).
   */
  async ranking(
    alcance: AlcanceSolicitud,
    empresaId: string | undefined,
    ahora = new Date(),
  ): Promise<RankingRespuesta> {
    if (empresaId !== undefined && empresaId !== alcance.empresa_id) throw noEncontrado();
    const empresa = alcance.empresa_id;
    if (empresa === null) throw noEncontrado();
    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = await tx.$queryRaw<
        {
          posicion: number;
          usuario_id: string;
          nombres: string;
          apellido_paterno: string;
          sede: string | null;
          puntos: number;
        }[]
      >`SELECT * FROM comunidad_ranking(${empresa}::uuid, ${ahora}::timestamptz)`;
      // P-185 (#464): foto de cada persona del ranking (todas de la empresa de quien consulta).
      const conFoto = await tx.usuario.findMany({
        where: { id: { in: filas.map((f) => f.usuario_id) }, empresa_id: empresa },
        select: { id: true, foto_url: true },
      });
      const fotos = await urlsFotos(this.almacen, conFoto);
      const ocultos = await sinNombre(
        tx,
        alcance,
        filas.map((f) => f.usuario_id),
      );
      return {
        datos: filas.map((f) => ({
          posicion: f.posicion,
          nombre: ocultos.has(f.usuario_id) ? FAMILIAR : nombreDe(f),
          sede: f.sede,
          puntos: f.puntos,
          soy_yo: f.usuario_id === alcance.usuario_id,
          foto_url: ocultos.has(f.usuario_id) ? null : (fotos.get(f.usuario_id) ?? null),
        })),
      };
    });
  }

  // ── Administración (comunidad.gestionar, AE) ─────────────────────────────

  /** POST /comunidades (RN-COM-09): crea y arma sus miembros. */
  async crear(alcance: AlcanceSolicitud, dto: CrearComunidadDto): Promise<ComunidadRespuesta> {
    const empresaId = alcance.empresa_id;
    if (empresaId === null) throw noEncontrado();
    return this.bd.conAlcance(alcance, async (tx) => {
      let sedeId: string | null = null;
      let cursoId: string | null = null;
      if (dto.tipo === 'sede') {
        const sede =
          dto.sede_id === undefined
            ? null
            : await tx.sede.findFirst({
                where: { id: dto.sede_id, empresa_id: empresaId },
                select: { id: true },
              });
        if (sede === null) {
          throw errorValidacion([
            { campo: 'sede_id', codigo: 'RN-COM-09', mensaje: MENSAJES_COMUNIDAD.sedeObligatoria },
          ]);
        }
        sedeId = sede.id;
      }
      if (dto.tipo === 'curso') {
        const curso =
          dto.curso_id === undefined
            ? null
            : await tx.curso.findFirst({
                where: {
                  id: dto.curso_id,
                  estado: 'publicado',
                  eliminado_en: null,
                  ...(await cursosDeLaEmpresa(tx, empresaId)),
                },
                select: { id: true },
              });
        if (curso === null) {
          throw errorValidacion([
            {
              campo: 'curso_id',
              codigo: 'RN-COM-09',
              mensaje: MENSAJES_COMUNIDAD.cursoObligatorio,
            },
          ]);
        }
        // RN-SEG-15: su lista de miembros diría quién lleva el curso.
        if (cursoReservado(await politicaDe(tx, alcance), curso.id)) {
          throw reservadoALaEmpresa(MENSAJES_PRIVACIDAD.comunidad);
        }
        cursoId = curso.id;
      }
      // P-132: «abierta» solo vale para el tipo tema; en sede y curso se ignora.
      const abierta = dto.tipo === 'tema' ? (dto.abierta ?? true) : false;
      const creada = await tx.comunidad.create({
        data: {
          empresa_id: empresaId,
          nombre: dto.nombre,
          descripcion: dto.descripcion?.trim() || null,
          tipo: dto.tipo,
          sede_id: sedeId,
          curso_id: cursoId,
          abierta,
        },
        select: { id: true },
      });
      await this.membresia.sincronizarComunidad(tx, creada.id);
      await registrarAuditoria(tx, {
        accion: 'comunidad.crear',
        entidad: 'comunidad',
        entidad_id: creada.id,
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        despues: {
          nombre: dto.nombre,
          tipo: dto.tipo,
          sede_id: sedeId,
          curso_id: cursoId,
          abierta,
        },
      });
      return this.respuesta(tx, await this.gestionable(tx, alcance, creada.id), alcance);
    });
  }

  /**
   * PATCH /comunidades/{id}: nombre, descripción, abierta (tipo tema) y reactivar (estado = activa,
   * decisión #112). Una archivada solo se reactiva; reactivar una activa es 409 TRANSICION_INVALIDA.
   */
  async editar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarComunidadDto,
  ): Promise<ComunidadRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await this.gestionable(tx, alcance, id);
      const c = acceso.comunidad;
      const reactivar = dto.estado === 'activa';
      if (reactivar && c.estado === 'activa') {
        throw TRANSICION_INVALIDA('La comunidad ya está activa.');
      }
      if (!reactivar) exigirActiva(acceso);
      const data: {
        nombre?: string;
        descripcion?: string | null;
        abierta?: boolean;
        estado?: 'activa';
        archivada_en?: null;
      } = {};
      if (dto.nombre !== undefined) data.nombre = dto.nombre;
      if (dto.descripcion !== undefined) data.descripcion = dto.descripcion?.trim() || null;
      if (dto.abierta !== undefined && c.tipo === 'tema') data.abierta = dto.abierta;
      if (reactivar) {
        data.estado = 'activa';
        data.archivada_en = null;
      }
      await tx.comunidad.update({ where: { id: c.id }, data });
      // Al reactivarla o abrirla, sus miembros se ponen al día (RN-COM-09).
      if (reactivar || data.abierta !== undefined) {
        await this.membresia.sincronizarComunidad(tx, c.id);
      }
      await registrarAuditoria(tx, {
        accion: reactivar ? 'comunidad.reactivar' : 'comunidad.editar',
        entidad: 'comunidad',
        entidad_id: c.id,
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        antes: {
          nombre: c.nombre,
          descripcion: c.descripcion,
          abierta: c.abierta,
          estado: c.estado,
        },
        despues: data,
      });
      return this.respuesta(tx, await this.gestionable(tx, alcance, c.id), alcance);
    });
  }

  /** DELETE /comunidades/{id}: la archiva (decisión #112). Archivar una archivada es 409. */
  async archivar(alcance: AlcanceSolicitud, id: string): Promise<ComunidadRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await this.gestionable(tx, alcance, id);
      const c = acceso.comunidad;
      if (c.estado === 'archivada') throw TRANSICION_INVALIDA(MENSAJES_COMUNIDAD.archivada);
      const archivada_en = new Date();
      await tx.comunidad.update({
        where: { id: c.id },
        data: { estado: 'archivada', archivada_en },
      });
      await registrarAuditoria(tx, {
        accion: 'comunidad.archivar',
        entidad: 'comunidad',
        entidad_id: c.id,
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        antes: { estado: c.estado },
        despues: { estado: 'archivada', archivada_en },
      });
      return this.respuesta(tx, await this.gestionable(tx, alcance, c.id), alcance);
    });
  }

  /** GET /comunidades/{id}/miembros y /moderadores. */
  async miembros(
    alcance: AlcanceSolicitud,
    id: string,
    soloModeradores: boolean,
  ): Promise<ListaMiembrosRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      await this.gestionable(tx, alcance, id);
      const filas = await tx.miembroComunidad.findMany({
        where: { comunidad_id: id, ...(soloModeradores ? { rol: 'moderador' } : {}) },
        select: {
          rol: true,
          usuario: {
            select: {
              id: true,
              nombres: true,
              apellido_paterno: true,
              sede: { select: { nombre: true } },
            },
          },
        },
      });
      const ocultos = await sinNombre(
        tx,
        alcance,
        filas.map((m) => m.usuario.id),
      );
      const datos = filas
        .filter((m) => !ocultos.has(m.usuario.id))
        .map((m) => ({
          usuario_id: m.usuario.id,
          nombre: `${m.usuario.nombres} ${m.usuario.apellido_paterno}`,
          sede: m.usuario.sede?.nombre ?? null,
          rol: m.rol,
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      return { datos };
    });
  }

  /**
   * POST /comunidades/{id}/miembros: solo en las cerradas de tipo tema; las demás se arman solas
   * (decisión #44). Solo usuarios activos o bloqueados de la empresa (P-132).
   */
  async agregarMiembro(
    alcance: AlcanceSolicitud,
    id: string,
    usuarioId: string,
  ): Promise<ListaMiembrosRespuesta> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await this.gestionable(tx, alcance, id);
      exigirActiva(acceso);
      this.exigirCerradaDeTema(acceso.comunidad);
      const usuario = await tx.usuario.findFirst({
        where: { id: usuarioId, empresa_id: acceso.comunidad.empresa_id, eliminado_en: null },
        select: { id: true, estado: true },
      });
      if (usuario === null) throw noEncontrado();
      if (!(ESTADOS_MIEMBRO as readonly string[]).includes(usuario.estado)) {
        throw errorValidacion([
          { campo: 'usuario_id', codigo: 'RN-COM-09', mensaje: MENSAJES_COMUNIDAD.soloActivos },
        ]);
      }
      const r = await tx.miembroComunidad.createMany({
        data: [{ comunidad_id: id, usuario_id: usuarioId }],
        skipDuplicates: true,
      });
      if (r.count > 0) {
        await registrarAuditoria(tx, {
          accion: 'comunidad.miembro_agregar',
          entidad: 'comunidad',
          entidad_id: id,
          usuario_id: alcance.usuario_id,
          empresa_id: acceso.comunidad.empresa_id,
          despues: { usuario_id: usuarioId },
        });
      }
    });
    return this.miembros(alcance, id, false);
  }

  /** DELETE /comunidades/{id}/miembros/{usuario_id}: solo en las cerradas de tipo tema. */
  async quitarMiembro(alcance: AlcanceSolicitud, id: string, usuarioId: string): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await this.gestionable(tx, alcance, id);
      exigirActiva(acceso);
      this.exigirCerradaDeTema(acceso.comunidad);
      const r = await tx.miembroComunidad.deleteMany({
        where: { comunidad_id: id, usuario_id: usuarioId },
      });
      if (r.count === 0) throw noEncontrado();
      await registrarAuditoria(tx, {
        accion: 'comunidad.miembro_quitar',
        entidad: 'comunidad',
        entidad_id: id,
        usuario_id: alcance.usuario_id,
        empresa_id: acceso.comunidad.empresa_id,
        antes: { usuario_id: usuarioId },
      });
    });
  }

  /** POST /comunidades/{id}/moderadores: nombra moderador a un miembro (decisiones #44 y #113). */
  async nombrarModerador(
    alcance: AlcanceSolicitud,
    id: string,
    usuarioId: string,
  ): Promise<ListaMiembrosRespuesta> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await this.gestionable(tx, alcance, id);
      exigirActiva(acceso);
      const usuario = await tx.usuario.findFirst({
        where: { id: usuarioId, empresa_id: acceso.comunidad.empresa_id, eliminado_en: null },
        select: { id: true },
      });
      if (usuario === null) throw noEncontrado();
      const r = await tx.miembroComunidad.updateMany({
        where: { comunidad_id: id, usuario_id: usuarioId },
        data: { rol: 'moderador' },
      });
      if (r.count === 0) {
        throw errorValidacion([
          {
            campo: 'usuario_id',
            codigo: 'RN-COM-09',
            mensaje: MENSAJES_COMUNIDAD.moderadorNoMiembro,
          },
        ]);
      }
      await registrarAuditoria(tx, {
        accion: 'comunidad.moderador_nombrar',
        entidad: 'comunidad',
        entidad_id: id,
        usuario_id: alcance.usuario_id,
        empresa_id: acceso.comunidad.empresa_id,
        despues: { usuario_id: usuarioId },
      });
    });
    return this.miembros(alcance, id, true);
  }

  /** DELETE /comunidades/{id}/moderadores/{usuario_id}: vuelve a ser miembro. */
  async quitarModerador(alcance: AlcanceSolicitud, id: string, usuarioId: string): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const acceso = await this.gestionable(tx, alcance, id);
      exigirActiva(acceso);
      const r = await tx.miembroComunidad.updateMany({
        where: { comunidad_id: id, usuario_id: usuarioId, rol: 'moderador' },
        data: { rol: 'miembro' },
      });
      if (r.count === 0) throw noEncontrado();
      await registrarAuditoria(tx, {
        accion: 'comunidad.moderador_quitar',
        entidad: 'comunidad',
        entidad_id: id,
        usuario_id: alcance.usuario_id,
        empresa_id: acceso.comunidad.empresa_id,
        antes: { usuario_id: usuarioId },
      });
    });
  }

  // ── Imágenes (RN-COM-01, P-132) ──────────────────────────────────────────

  /**
   * POST /comunidades/{id}/imagenes: JPG o PNG de hasta 5 MB por su contenido real, al almacenamiento
   * privado. Solo quien participa en una comunidad activa; quien no la ve recibe 404.
   */
  async subirImagen(
    alcance: AlcanceSolicitud,
    id: string,
    archivo: { buffer: Buffer } | undefined,
  ): Promise<ImagenRespuesta> {
    const acceso = await this.bd.conAlcance(alcance, async (tx) => {
      const a = await comunidadVisible(tx, alcance, id);
      exigirActiva(a);
      return a;
    });
    const tipo = validarImagen(archivo?.buffer ?? new Uint8Array());
    if (!tipo.ok) {
      throw errorValidacion([
        { campo: 'archivo', codigo: 'RN-COM-01', mensaje: tipo.error.mensaje },
      ]);
    }
    const extension = tipo.valor === 'image/png' ? 'png' : 'jpg';
    const clave = `${prefijoImagenes(acceso.comunidad)}${randomUUID()}.${extension}`;
    await this.almacen.guardar(clave, archivo?.buffer ?? new Uint8Array(), tipo.valor);
    return {
      imagen_key: clave,
      imagen_url: await this.almacen.urlFirmada(clave, VIGENCIA_URL_SEGUNDOS),
    };
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  /** Comunidad de la empresa del admin (también archivada); otra empresa, 404. */
  private async gestionable(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<AccesoComunidad> {
    const c = await tx.comunidad.findUnique({ where: { id }, select: SELECCION_COMUNIDAD });
    if (c === null || c.empresa_id !== alcance.empresa_id) throw noEncontrado();
    const acceso = await accesoA(tx, alcance, c);
    if (!acceso.participa) throw noEncontrado();
    return acceso;
  }

  private exigirCerradaDeTema(c: FilaComunidad): void {
    if (c.tipo !== 'tema' || c.abierta) throw conflicto(MENSAJES_COMUNIDAD.miembrosAutomaticos);
  }
}

/** Carpeta de las imágenes de una comunidad en el almacenamiento privado. */
export const prefijoImagenes = (c: { id: string; empresa_id: string }): string =>
  `empresas/${c.empresa_id}/comunidades/${c.id}/`;
