import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { type ContextoRls, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  admiteReenvioInvitacion,
  avanceDeUsuario,
  celularLocal,
  dejaSinAdmin,
  ESTADOS_ABIERTOS,
  ETIQUETA_ESTADO_VISIBLE,
  type EstadoUsuario,
  type EstadoVisible,
  type FilaCalificaciones,
  MENSAJE_CORREO_LIMITE,
  MENSAJE_LIMITE_REENVIO,
  MENSAJE_PROPIO_ACCESO,
  MENSAJE_SOLO_INVITADOS,
  MENSAJE_SUPERVISOR_SIN_SEDE,
  type NivelPuesto,
  normalizarApellido,
  normalizarCelular,
  normalizarCorreo,
  normalizarNombres,
  ordenarFilas,
  REENVIOS_POR_HORA,
  type RolNormalizado,
  rolesIguales,
  transicionUsuario,
  validarContacto,
  validarRoles,
} from '@novit/reglas';
import { urlFotoUsuario } from '../acceso/foto-perfil.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import { CalificacionesService } from '../certificacion/calificaciones/calificaciones.service.js';
import { empresaDestino, exigirEmpresa } from '../comun/empresa-destino.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { ErrorApi, type ErrorDeCampo } from '../comun/error-api.js';
import {
  conflicto,
  errorDeRegla,
  errorValidacion,
  esViolacionUnica,
} from '../comun/errores-negocio.js';
import {
  contextoRls,
  exigirEnAlcance,
  filtroDeAlcance,
  noEncontrado,
  sinPermiso,
} from '../seguridad/alcance.js';
import { politicaDe, soloTitulares } from '../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  type AltaValidada,
  conflictoEnEmpresa,
  correoEnLimiteEnTransaccion,
  emitirInvitacion,
  type EntradaAlta,
  type InvitacionEmitida,
  esRolSinPermiso,
  MENSAJE_ELIGE_AREA,
  MENSAJE_ELIGE_PUESTO,
  MENSAJE_ELIGE_SEDE,
  validarAlta,
} from './alta.js';
import { type EventoUsuarioRuta, MatriculaRutasService } from '../rutas/matricula-rutas.service.js';
import { Invitaciones } from './invitaciones.js';
import { bloquearSuperadmins, exigirOtroSuperadmin } from './superadmins.js';
import type {
  AltaUsuarioRespuesta,
  CatalogoPermisoRespuesta,
  CatalogoRolRespuesta,
  CrearUsuarioDto,
  EditarUsuarioDto,
  FiltroUsuariosDto,
  InvitacionRespuesta,
  ListaUsuariosRespuesta,
  MatriculaDeUsuarioRespuesta,
  PerfilUsuarioRespuesta,
  ReenviarInvitacionDto,
  UsuarioRespuesta,
} from './usuarios.dto.js';
import { MembresiaComunidades } from '../comunidades/membresia.service.js';

const INCLUIR = {
  sede: { select: { id: true, nombre: true } },
  area: { select: { id: true, nombre: true } },
  puesto: { select: { id: true, nombre: true, nivel: true } },
  roles: { include: { rol: { select: { clave: true } } } },
  empresa: { select: { aseguradora_id: true } },
} as const;

/** Usuario con lo que la API devuelve y necesita para decidir (INCLUIR). */
interface UsuarioCompleto {
  id: string;
  empresa_id: string | null;
  sede_id: string | null;
  titular_id: string | null;
  tipo_documento: string;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  /** P-185 (#464): clave de la foto de perfil en el almacenamiento privado. */
  foto_url: string | null;
  estado: EstadoUsuario;
  origen: string;
  acepta_whatsapp: boolean;
  pin_hash: string | null;
  password_hash: string | null;
  correo_verificado_en: Date | null;
  ultimo_acceso: Date | null;
  creado_en: Date;
  sede: { id: string; nombre: string } | null;
  area: { id: string; nombre: string } | null;
  puesto: { id: string; nombre: string; nivel: NivelPuesto } | null;
  roles: { sede_id: string | null; aprueba_activacion: boolean; rol: { clave: string } }[];
  empresa: { aseguradora_id: string } | null;
}

/** Alta lista para guardar, con sus referencias ya comprobadas en la empresa. */
export interface AltaPreparada {
  datos: AltaValidada;
  sede_id: string;
  area_id: string | null;
  puesto_id: string;
}

const UNA_HORA_MS = 60 * 60 * 1000;

/** Usuario del reenvío, para que quien llama decida si le corresponde (HU-S06 #325). */
export interface UsuarioReenvio {
  id: string;
  estado: EstadoUsuario;
  roles: { rol: { clave: string } }[];
}

export interface OpcionesReenvio {
  /** Lanza el error (p. ej. 404) si el usuario no es de quien llama; antes del 409 y del 429. */
  exigir?: (usuario: UsuarioReenvio) => void;
  /** IP de quien reenvía, para registro_auditoria (RN-SEG-12). */
  auditar?: { ip: string | null };
}

/**
 * Usuarios de la empresa (HU-A02, 07 §3): alta (RN-USR-01 a RN-USR-05), edición y roles
 * (RN-USR-08, RN-USR-09), baja (RN-USR-06) e invitación (RN-USR-05, decisión #115). Todo en
 * transacciones con la RLS del alcance (#52) y 404 para lo que está fuera de él (decisión #9).
 */
@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly invitaciones: Invitaciones,
    private readonly rutas: MatriculaRutasService,
    private readonly membresia: MembresiaComunidades,
    private readonly calificaciones: CalificacionesService,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
  ) {}

  // ── Lectura ───────────────────────────────────────────────────────────────

  async listar(alcance: AlcanceSolicitud, f: FiltroUsuariosDto): Promise<ListaUsuariosRespuesta> {
    const page = f.page ?? 1;
    const porPagina = f.por_pagina ?? 20;
    const q = f.q?.trim() ?? '';
    const filtros = [
      filtroDeAlcance(alcance, { campoUsuario: 'id' }),
      { eliminado_en: null },
      f.empresa_id === undefined ? {} : { empresa_id: f.empresa_id },
      f.sede_id === undefined ? {} : { sede_id: f.sede_id },
      f.area_id === undefined ? {} : { area_id: f.area_id },
      f.puesto_id === undefined ? {} : { puesto_id: f.puesto_id },
      f.estado === undefined ? {} : { estado: f.estado },
      f.rol === undefined ? {} : { roles: { some: { rol: { clave: f.rol } } } },
      q === ''
        ? {}
        : {
            OR: [
              { nombres: { contains: q, mode: 'insensitive' as const } },
              { apellido_paterno: { contains: q, mode: 'insensitive' as const } },
              { apellido_materno: { contains: q, mode: 'insensitive' as const } },
              { nro_documento: { startsWith: q.toUpperCase() } },
              { email: { contains: q.toLowerCase() } },
            ],
          },
    ];
    // Las consultas de una transacción van una tras otra: comparten la conexión.
    return this.bd.conAlcance(alcance, async (tx) => {
      // RN-SEG-15: una empresa cliente no ve a los familiares de sus trabajadores.
      const { nivel } = await politicaDe(tx, alcance);
      const where = { AND: [...filtros, soloTitulares(nivel)] };
      const total = await tx.usuario.count({ where });
      const filas = await tx.usuario.findMany({
        where,
        include: INCLUIR,
        orderBy: [{ apellido_paterno: 'asc' }, { nombres: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * porPagina,
        take: porPagina,
      });
      // «Avance» (P-178 #433, punto 5): una sola lectura para toda la página, sin N+1.
      const cursos = await this.calificaciones.filas(
        tx,
        alcance,
        undefined,
        undefined,
        filas.map((u) => u.id),
      );
      const avances = new Map<string, number[]>();
      for (const c of cursos) {
        avances.set(c.usuario_id, [...(avances.get(c.usuario_id) ?? []), c.avance_pct]);
      }
      return {
        datos: filas.map((u) =>
          Object.assign(aRespuesta(u as unknown as UsuarioCompleto), {
            avance_pct: avanceDeUsuario(avances.get(u.id) ?? []),
          }),
        ),
        total,
        page,
        por_pagina: porPagina,
      };
    });
  }

  /**
   * «Ver perfil» (P-178 #433, punto 5; T-81 #436): datos, cursos y avance, solo lectura. Los cursos
   * son las filas de Calificaciones (RN-CER-07): una por curso, sin las matrículas cerradas.
   */
  perfil(alcance: AlcanceSolicitud, id: string): Promise<PerfilUsuarioRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const fila = await this.buscar(tx, alcance, id);
      const usuario = aRespuesta(fila);
      const filas = await this.calificaciones.filas(tx, alcance, undefined, undefined, [
        usuario.id,
      ]);
      return Object.assign(usuario, {
        avance_pct: avanceDeUsuario(filas.map((f) => f.avance_pct)),
        // RN-SEG-15: a una empresa cliente, cuántos cursos tiene y cuántos terminó, sin decir cuáles.
        ...((await politicaDe(tx, alcance)).nivel === 'cantidades'
          ? {
              matriculas: [],
              cursos_asignados: filas.length,
              cursos_terminados: filas.filter((f) => CUMPLE.has(f.estado)).length,
            }
          : { matriculas: ordenarFilas(filas).map(aMatricula) }),
        // P-185 (#464): la foto la ven la misma empresa y quienes la administran (RN-SEG-08).
        foto_url: await urlFotoUsuario(this.almacen, fila.foto_url, this.logger),
      });
    });
  }

  obtener(alcance: AlcanceSolicitud, id: string): Promise<UsuarioRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) =>
      aRespuesta(await this.buscar(tx, alcance, id)),
    );
  }

  // ── Alta individual (POST /usuarios) ──────────────────────────────────────

  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearUsuarioDto,
    ip: string | null,
  ): Promise<AltaUsuarioRespuesta> {
    const empresaId = empresaDestino(alcance, dto.empresa_id);
    if (esRolSinPermiso(dto.roles)) throw sinPermiso();
    const contexto = contextoRls(alcance);

    const preparada = await this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresa(tx, empresaId);
      const r = await prepararAlta(tx, empresaId, dto, dto);
      if ('errores' in r) throw errorValidacion(r.errores);
      const choque = await conflictoEnEmpresa(tx, empresaId, r.datos);
      if (choque !== null) throw conflicto(choque.mensaje);
      return r;
    });

    const { usuarioId, invitacion } = await this.insertarAlta(
      contexto,
      empresaId,
      preparada,
      alcance.usuario_id,
      'manual',
      ip,
    );
    const usuario = await this.obtener(alcance, usuarioId);
    return { usuario, invitacion: this.entregar(invitacion, preparada.datos.email) };
  }

  /**
   * Guarda el alta: CORREO_LIMITE (decisión #117, conteo en toda la plataforma), usuario «invitado»
   * (RN-USR-05), roles e invitación de 7 días. Lo usa también la importación (RN-USR-07).
   * Con correo, el job de invitación se encola después de confirmar (#149): el correo nunca lleva un
   * enlace que no llegó a guardarse. Si encolar falla, se deshace el alta (#141): no queda el usuario
   * creado sin su correo.
   */
  async insertarAlta(
    contexto: ContextoRls,
    empresaId: string,
    p: AltaPreparada,
    adminId: string,
    origen: 'manual' | 'importacion',
    ip: string | null,
  ): Promise<{ usuarioId: string; invitacion: InvitacionEmitida }> {
    const r = await this.guardarAlta(contexto, empresaId, p, adminId, origen, ip);
    const email = p.datos.email;
    if (email !== null) {
      await encolarTrasConfirmar(
        () => this.enviarInvitacion(r.usuarioId, empresaId, p.datos.nombres, r.invitacion),
        () => this.deshacerAlta(contexto, empresaId, r.usuarioId, adminId, origen, ip),
        this.logger,
        `la invitación del usuario ${r.usuarioId}`,
      );
    }
    // RN-RUT-02 (P-110, #209): se matricula en las rutas de su puesto, área o sede, sin esperar a
    // que active su cuenta.
    await this.rutas.alCambiarUsuario(r.usuarioId, 'usuario.creado');
    return r;
  }

  /** La transacción del alta: usuario, roles, invitación y auditoría, sin encolar nada (#149). */
  private async guardarAlta(
    contexto: ContextoRls,
    empresaId: string,
    p: AltaPreparada,
    adminId: string,
    origen: 'manual' | 'importacion',
    ip: string | null,
  ): Promise<{ usuarioId: string; invitacion: InvitacionEmitida }> {
    try {
      return await this.bd.conContexto(contexto, async (tx) => {
        // Decisión #117, contada en la misma transacción que el alta (#143, B7).
        if (await correoEnLimiteEnTransaccion(tx, contexto, p.datos.email)) {
          throw conflicto(MENSAJE_CORREO_LIMITE, 'CORREO_LIMITE');
        }
        const choque = await conflictoEnEmpresa(tx, empresaId, p.datos);
        if (choque !== null) throw conflicto(choque.mensaje);
        const ahora = new Date();
        const d = p.datos;
        const usuario = await tx.usuario.create({
          data: {
            empresa_id: empresaId,
            sede_id: p.sede_id,
            area_id: p.area_id,
            puesto_id: p.puesto_id,
            tipo_documento: d.tipo_documento,
            nro_documento: d.nro_documento,
            nombres: d.nombres,
            apellido_paterno: d.apellido_paterno,
            apellido_materno: d.apellido_materno,
            email: d.email,
            celular: d.celular,
            acepta_whatsapp: d.acepta_whatsapp,
            // RN-NOT-05, decisión #12: queda quién registró el consentimiento.
            fecha_aceptacion_whatsapp: d.acepta_whatsapp ? ahora : null,
            whatsapp_registrado_por: d.acepta_whatsapp ? adminId : null,
            debe_cambiar_password: false,
            estado: 'invitado',
            origen,
          },
        });
        await guardarRoles(tx, usuario.id, d.roles);
        const invitacion = await emitirInvitacion(tx, usuario, null, ahora);
        if (origen === 'manual') {
          await registrarAuditoria(tx, {
            usuario_id: adminId,
            empresa_id: empresaId,
            accion: 'usuario.crear',
            entidad: 'usuario',
            entidad_id: usuario.id,
            despues: { estado: 'invitado', origen, roles: d.roles },
            ip,
          });
        }
        return { usuarioId: usuario.id, invitacion };
      });
    } catch (error) {
      if (esViolacionUnica(error))
        throw conflicto(await this.motivoDuplicado(contexto, empresaId, p));
      throw error;
    }
  }

  /**
   * Compensación del alta (#149): si no se pudo encolar la invitación, se borra lo que guardó
   * `guardarAlta` (invitación, roles y usuario) para que la misma alta se pueda repetir. La auditoría
   * solo admite inserciones: el alta manual deja constancia de que se deshizo.
   */
  private async deshacerAlta(
    contexto: ContextoRls,
    empresaId: string,
    usuarioId: string,
    adminId: string,
    origen: 'manual' | 'importacion',
    ip: string | null,
  ): Promise<void> {
    await this.bd.conContexto(contexto, async (tx) => {
      await tx.tokenAcceso.deleteMany({ where: { usuario_id: usuarioId } });
      await tx.usuarioRol.deleteMany({ where: { usuario_id: usuarioId } });
      await tx.usuario.delete({ where: { id: usuarioId } });
      if (origen === 'manual') {
        await registrarAuditoria(tx, {
          usuario_id: adminId,
          empresa_id: empresaId,
          accion: 'usuario.crear_deshecho',
          entidad: 'usuario',
          entidad_id: usuarioId,
          antes: { estado: 'invitado', origen },
          despues: { motivo: 'No se pudo encolar el correo de invitación.' },
          ip,
        });
      }
    });
  }

  /** Carrera con otra alta: se vuelve a mirar qué chocó para dar el mensaje exacto. */
  private async motivoDuplicado(
    contexto: ContextoRls,
    empresaId: string,
    p: AltaPreparada,
  ): Promise<string> {
    const choque = await this.bd.conContexto(contexto, (tx) =>
      conflictoEnEmpresa(tx, empresaId, p.datos),
    );
    return choque?.mensaje ?? 'Ya existe un usuario con esos datos.';
  }

  /**
   * Job de invitación (RN-USR-05): encola el correo con el enlace. Se llama después de confirmar la
   * transacción que emite el enlace, dentro de `encolarTrasConfirmar` (#149).
   */
  private async enviarInvitacion(
    usuarioId: string,
    empresaId: string | null,
    nombres: string,
    invitacion: InvitacionEmitida,
  ): Promise<void> {
    await this.invitaciones.encolar({
      usuarioId,
      empresaId,
      nombres,
      token: invitacion.token,
      expiraEn: invitacion.expira_en,
    });
  }

  /**
   * RN-USR-05 y decisión #12: con correo, la invitación sale por correo (ya encolada en
   * `insertarAlta`); sin correo, el admin copia el enlace.
   */
  private entregar(
    invitacion: { token: string; expira_en: Date },
    email: string | null,
  ): InvitacionRespuesta {
    if (email !== null) {
      return { expira_en: invitacion.expira_en.toISOString(), enviada_por_correo: true };
    }
    return {
      expira_en: invitacion.expira_en.toISOString(),
      enviada_por_correo: false,
      enlace: this.invitaciones.enlace(invitacion.token),
    };
  }

  // ── Edición y roles (PATCH /usuarios/{id}) ─────────────────────────────────

  async editar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarUsuarioDto,
    ip: string | null,
  ): Promise<UsuarioRespuesta> {
    // 1. Valida sin escribir; 2. límite de 2 cuentas por correo en toda la plataforma (#117);
    // 3. aplica con el bloqueo de admins de la empresa (RN-USR-09, cambios simultáneos).
    await this.bd.conAlcance(alcance, (tx) => this.planEditar(tx, alcance, id, dto));
    // Se fija dentro de la transacción; un objeto evita que TS lo estreche a null.
    const cambio: { evento: EventoUsuarioRuta | null } = { evento: null };
    try {
      await this.bd.conAlcance(alcance, async (tx) => {
        await bloquearAdmins(tx, await empresaDe(tx, id));
        const p = await this.planEditar(tx, alcance, id, dto);
        // Decisión #117, contada en la misma transacción que el cambio de correo (#143, B7).
        if (
          p.emailCambia &&
          (await correoEnLimiteEnTransaccion(tx, contextoRls(alcance), p.email, id))
        ) {
          throw conflicto(MENSAJE_CORREO_LIMITE, 'CORREO_LIMITE');
        }
        const actual = p.actual;
        // RN-RUT-02: el cambio de puesto, área o sede matricula en las rutas que lo alcanzan.
        cambio.evento =
          dto.puesto_id !== undefined && dto.puesto_id !== (actual.puesto?.id ?? null)
            ? 'usuario.puesto_cambiado'
            : dto.area_id !== undefined && dto.area_id !== (actual.area?.id ?? null)
              ? 'usuario.area_cambiada'
              : dto.sede_id !== undefined && dto.sede_id !== actual.sede_id
                ? 'usuario.sede_cambiada'
                : null;
        if (p.rolesNuevos !== null) {
          const quedaAdmin = p.rolesNuevos.some((r) => r.clave === 'admin_empresa');
          await exigirOtroAdmin(tx, actual, quedaAdmin && actual.estado === 'activo');
        }
        const ahora = new Date();
        await tx.usuario.update({
          where: { id },
          data: {
            ...(p.nombres === undefined ? {} : { nombres: p.nombres }),
            ...(p.apellido_paterno === undefined ? {} : { apellido_paterno: p.apellido_paterno }),
            ...(p.apellido_materno === undefined ? {} : { apellido_materno: p.apellido_materno }),
            // P-104 (#202): un correo nuevo ya no está marcado como no válido.
            ...(p.emailCambia
              ? { email: p.email, correo_verificado_en: null, correo_invalido_en: null }
              : {}),
            ...(p.celular === undefined ? {} : { celular: p.celular }),
            ...(dto.sede_id === undefined ? {} : { sede_id: dto.sede_id }),
            ...(dto.area_id === undefined ? {} : { area_id: dto.area_id }),
            ...(dto.puesto_id === undefined ? {} : { puesto_id: dto.puesto_id }),
            ...(dto.acepta_whatsapp === undefined || dto.acepta_whatsapp === actual.acepta_whatsapp
              ? {}
              : {
                  acepta_whatsapp: dto.acepta_whatsapp,
                  fecha_aceptacion_whatsapp: dto.acepta_whatsapp ? ahora : null,
                  whatsapp_registrado_por: alcance.usuario_id,
                }),
          },
        });
        if (p.rolesNuevos !== null && !rolesIguales(p.rolesActuales, p.rolesNuevos)) {
          await tx.usuarioRol.deleteMany({ where: { usuario_id: id } });
          await guardarRoles(tx, id, p.rolesNuevos);
          // RN-USR-08 y RN-SEG-12: cada cambio de rol queda auditado.
          await registrarAuditoria(tx, {
            usuario_id: alcance.usuario_id,
            empresa_id: actual.empresa_id,
            accion: 'usuario.cambiar_rol',
            entidad: 'usuario',
            entidad_id: id,
            antes: { roles: p.rolesActuales },
            despues: { roles: p.rolesNuevos },
            ip,
          });
        }
      });
    } catch (error) {
      if (esViolacionUnica(error))
        throw conflicto('Ya existe un usuario con ese correo en la empresa.');
      throw error;
    }
    // Evento usuario.puesto_cambiado (RN-RUT-02), después de confirmar el cambio.
    if (cambio.evento !== null) await this.rutas.alCambiarUsuario(id, cambio.evento);
    // RN-COM-09 (HU-T09 #87, CP-COM-10): la sede o el estado mueven sus comunidades.
    await this.membresia.trasCambioDeUsuario(id);
    return this.obtener(alcance, id);
  }

  private async planEditar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
    dto: EditarUsuarioDto,
  ) {
    const actual = await this.buscar(tx, alcance, id);
    const errores: ErrorDeCampo[] = [];
    const empresaId = actual.empresa_id;
    const rolesActuales = actual.roles.map((r) => ({
      clave: r.rol.clave as RolNormalizado['clave'],
      sede_id: r.sede_id,
      aprueba_activacion: r.aprueba_activacion,
    }));

    let rolesNuevos: RolNormalizado[] | null = null;
    if (dto.roles !== undefined) {
      // RN-USR-08: nadie cambia su propio rol.
      if (id === alcance.usuario_id) {
        throw new ErrorApi('SIN_PERMISO', MENSAJE_PROPIO_ACCESO, HttpStatus.FORBIDDEN);
      }
      // Solo el superadmin asigna admin_aseguradora y superadmin, y no desde una empresa (#7, #58).
      if (esRolSinPermiso(dto.roles) || empresaId === null) throw sinPermiso();
      const r = validarRoles(dto.roles, actual.correo_verificado_en !== null);
      if (!r.ok) throw errorDeRegla(r.error, 'roles');
      for (const rol of r.valor) {
        if (rol.sede_id !== null && !(await sedeDeEmpresa(tx, empresaId, rol.sede_id))) {
          throw errorValidacion([
            { campo: 'roles', codigo: 'RN-SEG-08', mensaje: MENSAJE_SUPERVISOR_SIN_SEDE },
          ]);
        }
      }
      rolesNuevos = r.valor;
    }

    const texto = <T>(
      campo: string,
      r: { ok: true; valor: T } | { ok: false; error: { regla: string; mensaje: string } },
    ) => {
      if (r.ok) return r.valor;
      errores.push({ campo, codigo: r.error.regla, mensaje: r.error.mensaje });
      return undefined;
    };
    const nombres =
      dto.nombres === undefined ? undefined : texto('nombres', normalizarNombres(dto.nombres));
    const apellido_paterno =
      dto.apellido_paterno === undefined
        ? undefined
        : texto('apellido_paterno', normalizarApellido(dto.apellido_paterno));
    const maternoTexto =
      dto.apellido_materno === undefined ? undefined : (dto.apellido_materno ?? '').trim();
    const apellido_materno =
      maternoTexto === undefined
        ? undefined
        : maternoTexto === ''
          ? null
          : (texto('apellido_materno', normalizarApellido(maternoTexto)) ?? undefined);

    // Referencias de la empresa.
    let nivel: NivelPuesto | null = actual.puesto?.nivel ?? null;
    if (empresaId !== null) {
      if (dto.sede_id !== undefined && !(await sedeDeEmpresa(tx, empresaId, dto.sede_id))) {
        errores.push({ campo: 'sede_id', codigo: 'RN-SEG-08', mensaje: MENSAJE_ELIGE_SEDE });
      }
      if (dto.area_id !== undefined && dto.area_id !== null) {
        const area = await tx.area.findFirst({ where: { id: dto.area_id, empresa_id: empresaId } });
        if (area === null)
          errores.push({ campo: 'area_id', codigo: 'RN-SEG-08', mensaje: MENSAJE_ELIGE_AREA });
      }
      if (dto.puesto_id !== undefined) {
        const puesto = await tx.puesto.findFirst({
          where: { id: dto.puesto_id, empresa_id: empresaId },
        });
        if (puesto === null)
          errores.push({ campo: 'puesto_id', codigo: 'RN-SEG-08', mensaje: MENSAJE_ELIGE_PUESTO });
        else nivel = puesto.nivel;
      }
    } else if (
      dto.sede_id !== undefined ||
      dto.area_id !== undefined ||
      dto.puesto_id !== undefined
    ) {
      throw sinPermiso();
    }

    // RN-USR-03 y RN-USR-04: se vuelve a validar el contacto si cambia el contacto, el puesto o los roles.
    const emailPedido = dto.email === undefined ? actual.email : dto.email;
    const celularPedido = dto.celular === undefined ? celularLocal(actual.celular) : dto.celular;
    let email = actual.email;
    let celular: string | null | undefined;
    const revisar =
      dto.email !== undefined ||
      dto.celular !== undefined ||
      dto.puesto_id !== undefined ||
      dto.roles !== undefined;
    if (revisar) {
      // Los que llegan de Emifast sin contacto registran su correo al activarse (RN-USR-03, RN-USR-04).
      const exigir = actual.origen !== 'emifast' && nivel !== null;
      if (exigir) {
        const c = validarContacto({
          email: emailPedido,
          celular: celularPedido,
          nivel: nivel ?? 'operativo',
          roles: (rolesNuevos ?? rolesActuales).map((r) => r.clave),
        });
        for (const e of c.errores)
          errores.push({ campo: e.campo, codigo: e.regla, mensaje: e.mensaje });
        if (c.ok) {
          email = c.valor.email;
          celular = c.valor.celular;
        }
      } else {
        const correoTexto = (emailPedido ?? '').trim();
        const celularTexto = (celularPedido ?? '').trim();
        email = correoTexto === '' ? null : (texto('email', normalizarCorreo(correoTexto)) ?? null);
        celular =
          celularTexto === '' ? null : (texto('celular', normalizarCelular(celularTexto)) ?? null);
      }
    }
    if (errores.length > 0) throw errorValidacion(errores);

    const emailCambia = revisar && email !== actual.email;
    if (emailCambia && empresaId !== null && actual.pin_hash === null) {
      const choque = await conflictoEnEmpresa(tx, empresaId, { email }, id);
      if (choque !== null) throw conflicto(choque.mensaje);
    }
    return {
      actual,
      rolesActuales,
      rolesNuevos,
      nombres,
      apellido_paterno,
      apellido_materno,
      email,
      emailCambia,
      celular: revisar ? celular : undefined,
    };
  }

  // ── Baja (POST /usuarios/{id}/desactivar) ─────────────────────────────────

  /**
   * RN-USR-06: pasa a «inactivo» desde cualquier estado, no puede ingresar (se revocan sus sesiones)
   * y sus certificados se conservan. La invitación pendiente se anula (08, decisión #115). RN-USR-08:
   * nadie se desactiva a sí mismo. RN-USR-09: no se desactiva al último admin activo.
   * Las matrículas abiertas pasan a cerrado, sin nota (08, decisión #10; CP-USR-05), y la inclusión
   * SCTR pendiente, a descartado (RN-ACT-11), igual que la baja por Emifast.
   */
  async desactivar(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<UsuarioRespuesta> {
    await this.bd.conAlcance(alcance, async (tx) => {
      // RN-USR-08 (P-157 #321): la baja de un superadmin va en fila con las de «Equipo».
      if (await tieneRolSuperadmin(tx, id)) await bloquearSuperadmins(tx);
      await bloquearAdmins(tx, await empresaDe(tx, id));
      const actual = await this.buscar(tx, alcance, id);
      if (id === alcance.usuario_id) {
        throw new ErrorApi('SIN_PERMISO', MENSAJE_PROPIO_ACCESO, HttpStatus.FORBIDDEN);
      }
      const t = transicionUsuario(actual.estado, 'inactivo');
      if (!t.ok) throw errorDeRegla(t.error);
      await exigirOtroAdmin(tx, actual, false);
      await exigirOtroSuperadmin(tx, actual);
      const ahora = new Date();
      await tx.usuario.update({ where: { id }, data: { estado: 'inactivo' } });
      await tx.tokenAcceso.updateMany({
        where: { usuario_id: id, usado_en: null, anulado_en: null },
        data: { anulado_en: ahora },
      });
      await tx.sesionAcceso.updateMany({
        where: { usuario_id: id, revocada_en: null },
        data: { revocada_en: ahora },
      });
      // CP-USR-05 (RN-USR-06, decisión #10): las matrículas abiertas se cierran sin nota y no se
      // reabren; los certificados se conservan.
      await tx.matricula.updateMany({
        where: { usuario_id: id, estado: { in: [...ESTADOS_ABIERTOS] } },
        data: { estado: 'cerrado' },
      });
      // RN-ACT-11: la inclusión SCTR pendiente de quien se da de baja pasa a descartado.
      await tx.solicitudAcceso.updateMany({
        where: { usuario_id: id, inclusion_sctr: { in: ['pendiente', 'enviada_emifast'] } },
        data: { inclusion_sctr: 'descartado' },
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: actual.empresa_id,
        accion: 'usuario.desactivar',
        entidad: 'usuario',
        entidad_id: id,
        antes: { estado: actual.estado },
        despues: { estado: 'inactivo' },
        ip,
      });
    });
    // RN-COM-09 (HU-T09 #87): inactivo, deja de ser miembro.
    await this.membresia.trasCambioDeUsuario(id);
    return this.obtener(alcance, id);
  }

  // ── Reenvío de la invitación ──────────────────────────────────────────────

  /**
   * RN-USR-05 y decisión #115: emite un enlace nuevo de 7 días y anula el anterior. Un reenvío o
   * «Copiar enlace» por hora, contado por las filas de token_acceso que emitió un admin; el segundo
   * responde 429 LIMITE con Retry-After.
   */
  async reenviarInvitacion(
    alcance: AlcanceSolicitud,
    id: string,
    dto: ReenviarInvitacionDto,
    opciones: OpcionesReenvio = {},
  ): Promise<InvitacionRespuesta> {
    const r = await this.bd.conAlcance(alcance, async (tx) => {
      const actual = await this.buscar(tx, alcance, id);
      opciones.exigir?.(actual);
      // P-168 (#368): el admin_aseguradora reenvía desde «Clientes» solo a los admins de sus
      // empresas; a cualquier otro usuario, 404 como fuera de su alcance (decisión #9).
      if (alcance.alcance === 'aseguradora' && !esAdminEmpresa(actual)) throw noEncontrado();
      // RN-USR-05 (decisión #136, P-168): invitado, o admin_empresa activo sin contraseña.
      if (!admiteReenvio(actual)) throw conflicto(MENSAJE_SOLO_INVITADOS);
      const canal = dto.canal ?? (actual.email === null ? 'copiar' : 'correo');
      if (canal === 'correo' && actual.email === null) {
        throw errorValidacion([
          {
            campo: 'canal',
            codigo: 'RN-USR-05',
            mensaje: 'El usuario no tiene correo: copia el enlace.',
          },
        ]);
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`invitacion:${id}`}, 0))`;
      const ahora = new Date();
      const recientes = await tx.tokenAcceso.findMany({
        where: {
          usuario_id: id,
          tipo: 'invitacion',
          emitido_por: { not: null },
          creado_en: { gt: new Date(ahora.getTime() - UNA_HORA_MS) },
        },
        orderBy: { creado_en: 'asc' },
        select: { creado_en: true },
      });
      const [primero] = recientes;
      if (recientes.length >= REENVIOS_POR_HORA && primero !== undefined) {
        const segundos = Math.max(
          1,
          Math.ceil((primero.creado_en.getTime() + UNA_HORA_MS - ahora.getTime()) / 1000),
        );
        throw new ErrorApi(
          'LIMITE',
          MENSAJE_LIMITE_REENVIO,
          HttpStatus.TOO_MANY_REQUESTS,
          undefined,
          {
            'Retry-After': String(segundos),
          },
        );
      }
      const invitacion = await emitirInvitacion(tx, actual, alcance.usuario_id, ahora);
      // RN-SEG-12 (HU-S06 #325, P-168 #368): todo reenvío queda auditado con quién lo hizo.
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: actual.empresa_id,
        accion: 'usuario.reenviar_invitacion',
        entidad: 'usuario',
        entidad_id: id,
        antes: { estado: actual.estado },
        despues: { canal, expira_en: invitacion.expira_en.toISOString() },
        ip: opciones.auditar?.ip ?? null,
      });
      return {
        invitacion,
        canal,
        email: actual.email,
        nombres: actual.nombres,
        empresaId: actual.empresa_id,
      };
    });
    if (r.canal === 'correo' && r.email !== null) {
      // #149: se encola ya confirmado. Si encolar falla, se deshace el reenvío (#141): el enlace
      // anterior vuelve a quedar vigente y no se gasta el reenvío de la hora.
      await encolarTrasConfirmar(
        () => this.enviarInvitacion(id, r.empresaId, r.nombres, r.invitacion),
        () => this.deshacerReenvio(alcance, id, r.invitacion),
        this.logger,
        `el reenvío de la invitación del usuario ${id}`,
      );
      return { expira_en: r.invitacion.expira_en.toISOString(), enviada_por_correo: true };
    }
    return {
      expira_en: r.invitacion.expira_en.toISOString(),
      enviada_por_correo: false,
      enlace: this.invitaciones.enlace(r.invitacion.token),
    };
  }

  /**
   * Compensación del reenvío (#149): borra el enlace emitido (así no cuenta para el límite por hora)
   * y devuelve a vigentes los que anuló (el vencimiento se sigue comprobando al usarlos).
   */
  private async deshacerReenvio(
    alcance: AlcanceSolicitud,
    id: string,
    invitacion: InvitacionEmitida,
  ): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`invitacion:${id}`}, 0))`;
      await tx.tokenAcceso.deleteMany({ where: { id: invitacion.id, usado_en: null } });
      if (invitacion.anuladas.length > 0) {
        await tx.tokenAcceso.updateMany({
          where: { id: { in: invitacion.anuladas }, usado_en: null },
          data: { anulado_en: null },
        });
      }
    });
  }

  // ── Catálogo de roles y permisos (GET /roles · /permisos) ─────────────────

  roles(alcance: AlcanceSolicitud): Promise<CatalogoRolRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const roles = await tx.rol.findMany({
        where: { es_sistema: true },
        include: { permisos: { include: { permiso: { select: { clave: true } } } } },
      });
      const orden = [
        'trabajador',
        'supervisor',
        'admin_empresa',
        'admin_aseguradora',
        'superadmin',
      ];
      return roles
        .sort((a, b) => orden.indexOf(a.clave) - orden.indexOf(b.clave))
        .map((r) => ({
          clave: r.clave,
          nombre: r.nombre,
          permisos: r.permisos.map((p) => p.permiso.clave).sort(),
        }));
    });
  }

  permisos(alcance: AlcanceSolicitud): Promise<CatalogoPermisoRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) =>
      (await tx.permiso.findMany({ orderBy: { clave: 'asc' } })).map((p) => ({
        clave: p.clave,
        modulo: p.modulo,
        descripcion: p.descripcion,
      })),
    );
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  /** Usuario no eliminado y dentro del alcance; si no, 404 sin revelar que existe (CP-SEG-09). */
  private async buscar(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<UsuarioCompleto> {
    const fila = (await tx.usuario.findFirst({
      where: { id, eliminado_en: null },
      include: INCLUIR,
    })) as unknown as UsuarioCompleto | null;
    if (fila === null) throw noEncontrado();
    if (
      fila.titular_id !== null &&
      fila.id !== alcance.usuario_id &&
      (await politicaDe(tx, alcance)).nivel === 'cantidades'
    ) {
      throw noEncontrado();
    }
    exigirEnAlcance(alcance, {
      empresa_id: fila.empresa_id,
      aseguradora_id: fila.empresa?.aseguradora_id ?? null,
      sede_id: fila.sede_id,
      usuario_id: fila.id,
    });
    return fila;
  }
}

/**
 * Comprueba sede, área y puesto en la empresa y valida el alta (RN-USR-01 a RN-USR-04). Devuelve
 * los errores por campo (422) o el alta preparada.
 */
export async function prepararAlta(
  tx: TransaccionPrisma,
  empresaId: string,
  entrada: EntradaAlta,
  refs: { sede_id: string; area_id?: string | null; puesto_id: string },
): Promise<AltaPreparada | { errores: ErrorDeCampo[] }> {
  const errores: ErrorDeCampo[] = [];
  const sede = await sedeDeEmpresa(tx, empresaId, refs.sede_id);
  const area =
    refs.area_id === undefined || refs.area_id === null
      ? null
      : await tx.area.findFirst({
          where: { id: refs.area_id, empresa_id: empresaId },
          select: { id: true },
        });
  const puesto = await tx.puesto.findFirst({
    where: { id: refs.puesto_id, empresa_id: empresaId },
    select: { nivel: true },
  });
  if (!sede) errores.push({ campo: 'sede_id', codigo: 'RN-SEG-08', mensaje: MENSAJE_ELIGE_SEDE });
  if (refs.area_id !== undefined && refs.area_id !== null && area === null) {
    errores.push({ campo: 'area_id', codigo: 'RN-SEG-08', mensaje: MENSAJE_ELIGE_AREA });
  }
  if (puesto === null)
    errores.push({ campo: 'puesto_id', codigo: 'RN-SEG-08', mensaje: MENSAJE_ELIGE_PUESTO });
  const v = validarAlta(entrada, puesto?.nivel ?? null);
  errores.push(...v.errores);
  if (errores.length > 0 || v.datos === null) return { errores };
  return {
    datos: v.datos,
    sede_id: refs.sede_id,
    area_id: refs.area_id ?? null,
    puesto_id: refs.puesto_id,
  };
}

async function sedeDeEmpresa(
  tx: TransaccionPrisma,
  empresaId: string,
  sedeId: string,
): Promise<boolean> {
  const sede = await tx.sede.findFirst({
    where: { id: sedeId, empresa_id: empresaId, eliminado_en: null },
    select: { id: true },
  });
  return sede !== null;
}

async function guardarRoles(
  tx: TransaccionPrisma,
  usuarioId: string,
  roles: readonly RolNormalizado[],
): Promise<void> {
  const catalogo = await tx.rol.findMany({
    where: { clave: { in: roles.map((r) => r.clave) } },
    select: { id: true, clave: true },
  });
  const idDe = new Map(catalogo.map((r) => [r.clave, r.id]));
  await tx.usuarioRol.createMany({
    data: roles.map((r) => {
      const rolId = idDe.get(r.clave);
      if (rolId === undefined) throw new Error(`Falta el rol ${r.clave} en el catálogo.`);
      return {
        usuario_id: usuarioId,
        rol_id: rolId,
        sede_id: r.sede_id,
        aprueba_activacion: r.aprueba_activacion,
      };
    }),
  });
}

async function tieneRolSuperadmin(tx: TransaccionPrisma, usuarioId: string): Promise<boolean> {
  const n = await tx.usuarioRol.count({
    where: { usuario_id: usuarioId, rol: { clave: 'superadmin' } },
  });
  return n > 0;
}

async function empresaDe(tx: TransaccionPrisma, usuarioId: string): Promise<string | null> {
  const u = await tx.usuario.findFirst({ where: { id: usuarioId }, select: { empresa_id: true } });
  return u?.empresa_id ?? null;
}

/**
 * RN-USR-09 con cambios simultáneos: un bloqueo por empresa hasta el fin de la transacción hace que
 * dos cambios sobre sus admins se apliquen uno tras otro; el segundo ve el resultado del primero.
 */
async function bloquearAdmins(tx: TransaccionPrisma, empresaId: string | null): Promise<void> {
  if (empresaId === null) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`admins:${empresaId}`}, 0))`;
}

/** RN-USR-09: si hoy es admin activo y deja de serlo, debe quedar otro admin activo en la empresa. */
async function exigirOtroAdmin(
  tx: TransaccionPrisma,
  actual: UsuarioCompleto,
  seguiraSiendoAdminActivo: boolean,
): Promise<void> {
  if (actual.empresa_id === null) return;
  const esAdminActivoHoy =
    actual.estado === 'activo' && actual.roles.some((r) => r.rol.clave === 'admin_empresa');
  if (!esAdminActivoHoy || seguiraSiendoAdminActivo) return;
  const otros = await tx.usuario.count({
    where: {
      empresa_id: actual.empresa_id,
      id: { not: actual.id },
      estado: 'activo',
      eliminado_en: null,
      roles: { some: { rol: { clave: 'admin_empresa' } } },
    },
  });
  const r = dejaSinAdmin({ esAdminActivoHoy, seguiraSiendoAdminActivo, otrosAdminsActivos: otros });
  if (!r.ok) throw errorDeRegla(r.error);
}

function aRespuesta(u: UsuarioCompleto): UsuarioRespuesta {
  return {
    id: u.id,
    empresa_id: u.empresa_id,
    tipo_documento: u.tipo_documento,
    nro_documento: u.nro_documento,
    nombres: u.nombres,
    apellido_paterno: u.apellido_paterno,
    apellido_materno: u.apellido_materno,
    email: u.email,
    celular: u.celular,
    estado: u.estado,
    origen: u.origen,
    acepta_whatsapp: u.acepta_whatsapp,
    sede: u.sede,
    area: u.area,
    puesto: u.puesto,
    roles: u.roles.map((r) => ({
      clave: r.rol.clave,
      sede_id: r.sede_id,
      aprueba_activacion: r.aprueba_activacion,
    })),
    ultimo_acceso: u.ultimo_acceso?.toISOString() ?? null,
    creado_en: u.creado_en.toISOString(),
    puede_reenviar_invitacion: admiteReenvio(u),
  };
}

/** Cursos terminados y vigentes, como en RN-REP-04. */
const CUMPLE: ReadonlySet<EstadoVisible> = new Set(['aprobado', 'por_vencer']);

const fechaIso = (d: Date | null): string | null => d?.toISOString().slice(0, 10) ?? null;

const estadoDeCurso = (e: EstadoVisible) => ({ codigo: e, etiqueta: ETIQUETA_ESTADO_VISIBLE[e] });

function aMatricula(f: FilaCalificaciones): MatriculaDeUsuarioRespuesta {
  return {
    id: f.matricula_id,
    curso: { id: f.curso_id, titulo: f.curso },
    estado: estadoDeCurso(f.estado),
    obligatorio: f.obligatorio,
    avance_pct: f.avance_pct,
    nota_final: f.nota_final,
    fecha_limite: fechaIso(f.fecha_limite),
    vence_en: fechaIso(f.vence_en),
    certificado_revocado: f.certificado_revocado,
    recertificacion:
      f.recertificacion === null
        ? null
        : {
            estado: estadoDeCurso(f.recertificacion.estado),
            avance_pct: f.recertificacion.avance_pct,
          },
  };
}

/** RN-USR-05 (P-168 #368): invitado, o admin_empresa activo sin contraseña. */
const esAdminEmpresa = (u: Pick<UsuarioCompleto, 'roles'>): boolean =>
  u.roles.some((r) => r.rol.clave === 'admin_empresa');

function admiteReenvio(u: Pick<UsuarioCompleto, 'estado' | 'roles' | 'password_hash'>): boolean {
  return admiteReenvioInvitacion({
    estado: u.estado,
    roles: u.roles.map((r) => r.rol.clave),
    tiene_contrasena: u.password_hash !== null,
  });
}
