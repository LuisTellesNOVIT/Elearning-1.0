import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  diaDeLima,
  DIAS_SIN_ARRANQUE,
  enlaceDelCorreo,
  INCLUSIONES_ABIERTAS,
  MENSAJES_INCLUSION,
  polizaVigente,
  transicionInclusionValida,
  validarMotivoDescarte,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { ErrorApi } from '../../comun/error-api.js';
import { errorDeRegla } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import {
  claveAfiche,
  claveQr,
  guardarQrYAfiche,
} from '../../integraciones/emifast/enlace-emifast.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type {
  ActivacionAseguradoraRespuesta,
  EmpresaActivacionRespuesta,
  InclusionDescartadaRespuesta,
  InclusionRespuesta,
  KitReenviadoRespuesta,
} from './activacion-aseguradora.dto.js';
import { type ActivacionEmpresa, calcularActivacionEmpresas } from './calculo-empresas.js';
import {
  COTIZACION_INCLUSIONES,
  type CotizacionInclusiones,
  type ResultadoCotizacion,
} from './cotizacion-inclusiones.js';
import { exigirSeguros } from '../../marcas/solo-seguros.js';

/** Lecturas de toda la cartera de una aseguradora: más que los 5 s por defecto. */
const TIEMPO_LECTURA_MS = 60_000;

/** Ventana en la que un doble clic en «Reenviar kit» no duplica el correo (P-149 #295). */
const VENTANA_KIT_MS = 10 * 60_000;

/** Ruta de la consola con el filtro «Sin arranque» (campana y correo del aviso, RN-ACT-15). */
export const RUTA_SIN_ARRANQUE = '/consola/activacion?estado=sin_arranque';

const isoDia = (f: Date): string => f.toISOString().slice(0, 10);

const transicionInvalida = (mensaje: string): ErrorApi =>
  new ErrorApi('TRANSICION_INVALIDA', mensaje, HttpStatus.CONFLICT);

const conflicto = (mensaje: string): ErrorApi =>
  new ErrorApi('CONFLICTO', mensaje, HttpStatus.CONFLICT);

export interface ResumenSinArranque {
  /** Empresas con póliza vigente revisadas. */
  revisadas: number;
  /** Empresas sin arranque (RN-ACT-15). */
  sin_arranque: number;
  /** Avisos pedidos (uno por empresa y admin de aseguradora; los repetidos no salen otra vez). */
  avisos: number;
}

/**
 * «Activación por empresa» de la consola (HU-S05 #79; DF §6.6; 07 §14): indicadores, % por empresa
 * (RN-ACT-13), alerta de inclusiones SCTR (RN-ACT-11, P-120 #219), «sin arranque» (RN-ACT-15,
 * decisión #41) y «Reenviar kit» (RN-ACT-16). Permiso `activacion.aseguradora`: el admin_aseguradora
 * ve sus empresas y el superadmin todas (RN-SEG-08, decisión #58). Lo que la especificación no fijaba
 * sigue la propuesta de P-149 (#295).
 */
@Injectable()
export class ActivacionAseguradoraService {
  private readonly logger = new Logger(ActivacionAseguradoraService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(COTIZACION_INCLUSIONES) private readonly cotizacion: CotizacionInclusiones,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** Aseguradora del alcance; undefined para el superadmin (todas). */
  private aseguradoraDe(alcance: AlcanceSolicitud): string | undefined {
    if (alcance.alcance === 'todo') return undefined;
    if (alcance.alcance === 'aseguradora' && alcance.aseguradora_id !== null) {
      return alcance.aseguradora_id;
    }
    // El guard ya exige activacion.aseguradora; otro alcance sería un error de configuración.
    throw sinPermiso();
  }

  // ── GET /aseguradora/activacion ─────────────────────────────────────────────

  async resumen(
    alcance: AlcanceSolicitud,
    estado: string | undefined,
    ahora: Date = new Date(),
  ): Promise<ActivacionAseguradoraRespuesta> {
    const aseguradoraId = this.aseguradoraDe(alcance);
    const hoy = diaDeLima(ahora);
    return this.bd.conAlcance(
      alcance,
      async (tx) => {
        const empresas = await calcularActivacionEmpresas(tx, { aseguradoraId }, hoy);
        const inclusiones = await this.inclusionesAbiertas(tx, aseguradoraId);
        const total = empresas.reduce((s, e) => s + e.trabajadores_planilla, 0);
        const activados = empresas.reduce((s, e) => s + e.activados, 0);
        return {
          fecha_corte: isoDia(hoy),
          alcance: alcance.alcance,
          indicadores: {
            empresas_con_poliza: empresas.length,
            emitidas_semana: empresas.filter(
              (e) =>
                e.poliza.dias_desde_emision >= 0 && e.poliza.dias_desde_emision < DIAS_SIN_ARRANQUE,
            ).length,
            pre_matriculados: total,
            activados,
            porcentaje: total <= 0 ? 0 : Math.round((activados / total) * 100),
            empresas_con_sello: empresas.filter((e) => e.sello_otorgado).length,
          },
          inclusiones,
          empresas: empresas
            .filter((e) => estado === undefined || e.estado === estado)
            .map(respuestaEmpresa),
        };
      },
      { timeout: TIEMPO_LECTURA_MS },
    );
  }

  private async inclusionesAbiertas(
    tx: TransaccionPrisma,
    aseguradoraId: string | undefined,
  ): Promise<InclusionRespuesta[]> {
    const filas = await tx.solicitudAcceso.findMany({
      where: {
        estado: 'aprobada',
        inclusion_sctr: { in: [...INCLUSIONES_ABIERTAS] },
        empresa: {
          eliminado_en: null,
          ...(aseguradoraId === undefined ? {} : { aseguradora_id: aseguradoraId }),
        },
      },
      select: {
        id: true,
        inclusion_sctr: true,
        tipo_documento: true,
        nro_documento: true,
        nombres: true,
        apellido_paterno: true,
        apellido_materno: true,
        cargo: true,
        resuelto_en: true,
        actualizado_en: true,
        sede: { select: { nombre: true } },
        empresa: {
          select: {
            id: true,
            razon_social: true,
            ruc: true,
            aseguradora: { select: { id: true, razon_social: true } },
          },
        },
      },
      orderBy: [{ resuelto_en: 'asc' }, { creado_en: 'asc' }],
    });
    return filas.map((f) => ({
      id: f.id,
      estado: f.inclusion_sctr,
      empresa_id: f.empresa.id,
      empresa: f.empresa.razon_social,
      ruc: f.empresa.ruc ?? '',
      aseguradora: { id: f.empresa.aseguradora.id, nombre: f.empresa.aseguradora.razon_social },
      tipo_documento: f.tipo_documento,
      nro_documento: f.nro_documento,
      nombres: f.nombres,
      apellido_paterno: f.apellido_paterno,
      apellido_materno: f.apellido_materno,
      cargo: f.cargo,
      sede: f.sede.nombre,
      aprobada_en: f.resuelto_en?.toISOString() ?? null,
      // El envío es el último cambio de la fila: la conciliación o el descarte la sacan de la lista.
      enviada_en: f.inclusion_sctr === 'enviada_emifast' ? f.actualizado_en.toISOString() : null,
    }));
  }

  // ── POST /aseguradora/inclusiones/enviar-emifast (RN-ACT-11, P-120 #219) ───

  async enviarEmifast(
    alcance: AlcanceSolicitud,
    ids: readonly string[],
    ip: string | null,
    ahora: Date = new Date(),
  ): Promise<ResultadoCotizacion> {
    const aseguradoraId = this.aseguradoraDe(alcance);
    const hoy = diaDeLima(ahora);
    return this.bd.conAlcance(
      alcance,
      async (tx) => {
        if (aseguradoraId !== undefined) await exigirSeguros(tx, { aseguradoraId });
        const filas = await tx.solicitudAcceso.findMany({
          where: {
            id: { in: [...ids] },
            empresa: {
              eliminado_en: null,
              ...(aseguradoraId === undefined ? {} : { aseguradora_id: aseguradoraId }),
            },
          },
          select: {
            id: true,
            estado: true,
            inclusion_sctr: true,
            empresa_id: true,
            tipo_documento: true,
            nro_documento: true,
            nombres: true,
            apellido_paterno: true,
            apellido_materno: true,
            cargo: true,
            resuelto_en: true,
            sede: { select: { nombre: true } },
            empresa: {
              select: {
                razon_social: true,
                ruc: true,
                aseguradora: { select: { clave: true } },
                polizas: {
                  where: { estado: { not: 'anulada' } },
                  select: {
                    id: true,
                    numero: true,
                    vigencia_desde: true,
                    vigencia_hasta: true,
                    estado: true,
                  },
                },
              },
            },
          },
        });
        await exigirSeguros(tx, { empresas: filas.map((f) => f.empresa_id) });
        // RN-SEG-08: una inclusión que no existe o es de otra aseguradora responde 404.
        if (filas.length !== ids.length) throw noEncontrado();
        // 08 · Inclusión SCTR: solo una pendiente pasa a enviada_emifast; si no, ninguna se marca.
        if (
          filas.some(
            (f) =>
              f.estado !== 'aprobada' ||
              !transicionInclusionValida(f.inclusion_sctr, 'enviada_emifast'),
          )
        ) {
          throw transicionInvalida(MENSAJES_INCLUSION.noPendiente);
        }
        const marcadas = await tx.solicitudAcceso.updateMany({
          where: { id: { in: [...ids] }, inclusion_sctr: 'pendiente' },
          data: { inclusion_sctr: 'enviada_emifast' },
        });
        // Otra sesión la cambió entre la lectura y la escritura: se deshace todo.
        if (marcadas.count !== ids.length) throw transicionInvalida(MENSAJES_INCLUSION.noPendiente);
        for (const f of filas) {
          await registrarAuditoria(tx, {
            accion: 'inclusion.enviar_emifast',
            entidad: 'solicitud_acceso',
            entidad_id: f.id,
            usuario_id: alcance.usuario_id,
            empresa_id: f.empresa_id,
            antes: { inclusion_sctr: 'pendiente' },
            despues: { inclusion_sctr: 'enviada_emifast', modo: 'excel', enviada_en: ahora },
            ip,
          });
        }
        const orden = [...filas].sort(
          (a, b) =>
            a.empresa.razon_social.localeCompare(b.empresa.razon_social, 'es') ||
            a.apellido_paterno.localeCompare(b.apellido_paterno, 'es') ||
            a.nombres.localeCompare(b.nombres, 'es'),
        );
        // El libro lleva la marca de sus empresas; NOVIT trabaja con una compañía a la vez.
        const marcas = new Set(filas.map((f) => f.empresa.aseguradora.clave));
        return this.cotizacion.enviar(
          orden.map((f) => ({
            ruc: f.empresa.ruc ?? '',
            razon_social: f.empresa.razon_social,
            poliza: polizaVigente(f.empresa.polizas, hoy)?.numero ?? null,
            tipo_documento: f.tipo_documento,
            nro_documento: f.nro_documento,
            nombres: f.nombres,
            apellido_paterno: f.apellido_paterno,
            apellido_materno: f.apellido_materno,
            cargo: f.cargo,
            sede: f.sede.nombre,
            aprobada_en: f.resuelto_en,
          })),
          ahora,
          marcas.size === 1 ? [...marcas][0] : null,
        );
      },
      { timeout: TIEMPO_LECTURA_MS },
    );
  }

  // ── POST /aseguradora/inclusiones/{id}/descartar (RN-ACT-11, P-120 #219) ───

  async descartar(
    alcance: AlcanceSolicitud,
    id: string,
    motivo: string,
    ip: string | null,
  ): Promise<InclusionDescartadaRespuesta> {
    const aseguradoraId = this.aseguradoraDe(alcance);
    const error = validarMotivoDescarte(motivo);
    if (error !== null) throw errorDeRegla(error, 'motivo');
    const texto = motivo.trim();
    return this.bd.conAlcance(alcance, async (tx) => {
      const fila = await tx.solicitudAcceso.findFirst({
        where: {
          id,
          empresa: {
            eliminado_en: null,
            ...(aseguradoraId === undefined ? {} : { aseguradora_id: aseguradoraId }),
          },
        },
        select: { id: true, estado: true, inclusion_sctr: true, empresa_id: true },
      });
      if (fila === null) throw noEncontrado();
      if (
        fila.estado !== 'aprobada' ||
        !transicionInclusionValida(fila.inclusion_sctr, 'descartado')
      ) {
        throw transicionInvalida(MENSAJES_INCLUSION.noDescartable);
      }
      const r = await tx.solicitudAcceso.updateMany({
        where: { id, inclusion_sctr: fila.inclusion_sctr },
        data: { inclusion_sctr: 'descartado' },
      });
      if (r.count !== 1) throw transicionInvalida(MENSAJES_INCLUSION.noDescartable);
      await registrarAuditoria(tx, {
        accion: 'inclusion.descartar',
        entidad: 'solicitud_acceso',
        entidad_id: id,
        usuario_id: alcance.usuario_id,
        empresa_id: fila.empresa_id,
        antes: { inclusion_sctr: fila.inclusion_sctr },
        despues: { inclusion_sctr: 'descartado', motivo: texto },
        ip,
      });
      return { id, estado: 'descartado' };
    });
  }

  // ── POST /aseguradora/empresas/{empresa_id}/kit (RN-ACT-16, P-149 #295) ────

  async reenviarKit(
    alcance: AlcanceSolicitud,
    empresaId: string,
    ip: string | null,
    ahora: Date = new Date(),
  ): Promise<KitReenviadoRespuesta> {
    const aseguradoraId = this.aseguradoraDe(alcance);
    const datos = await this.bd.conAlcance(alcance, async (tx) => {
      const empresa = await tx.empresa.findFirst({
        where: {
          id: empresaId,
          eliminado_en: null,
          ...(aseguradoraId === undefined ? {} : { aseguradora_id: aseguradoraId }),
        },
        select: {
          id: true,
          razon_social: true,
          aseguradora: { select: { clave: true } },
          enlace_activacion: { select: { codigo: true, url: true } },
          usuarios: {
            where: {
              eliminado_en: null,
              estado: { in: ['activo', 'invitado'] },
              email: { not: null },
              roles: { some: { rol: { clave: 'admin_empresa' } } },
            },
            select: { id: true, nombres: true, apellido_paterno: true },
            orderBy: { creado_en: 'asc' },
          },
        },
      });
      if (empresa === null) throw noEncontrado();
      await exigirSeguros(tx, { empresas: [empresa.id] });
      if (empresa.enlace_activacion === null) {
        throw conflicto('La empresa aún no tiene enlace de activación.');
      }
      if (empresa.usuarios.length === 0) {
        throw conflicto('La empresa no tiene un admin con correo. Nombra uno desde Clientes.');
      }
      await registrarAuditoria(tx, {
        accion: 'activacion.reenviar_kit',
        entidad: 'empresa',
        entidad_id: empresa.id,
        usuario_id: alcance.usuario_id,
        empresa_id: empresa.id,
        despues: { destinatarios: empresa.usuarios.map((u) => u.id) },
        ip,
      });
      return { ...empresa, enlace: empresa.enlace_activacion };
    });

    const { codigo, url } = datos.enlace;
    // El QR y el afiche existen desde que se creó el enlace; si faltan, se regeneran (HU-E01).
    if (
      !(await this.almacen.existe(claveQr(codigo))) ||
      !(await this.almacen.existe(claveAfiche(codigo)))
    ) {
      await guardarQrYAfiche(this.almacen, {
        codigo,
        url,
        razonSocial: datos.razon_social,
        marca: datos.aseguradora.clave,
      });
    }
    const ventana = Math.floor(ahora.getTime() / VENTANA_KIT_MS);
    for (const a of datos.usuarios) {
      await this.notificaciones.enviar({
        plantilla: 'kit_arranque',
        usuario_id: a.id,
        empresa_id: datos.id,
        origen: 'aviso',
        clave_idempotencia: `kit-reenvio:${datos.id}:${ventana}:${a.id}`,
        variables: { nombre: a.nombres, empresa: datos.razon_social, enlace: url },
        adjuntos: [
          {
            nombre: 'Afiche de activación.pdf',
            clave_archivo: claveAfiche(codigo),
            tipo_contenido: 'application/pdf',
          },
          {
            nombre: `QR ${codigo}.png`,
            clave_archivo: claveQr(codigo),
            tipo_contenido: 'image/png',
          },
        ],
      });
    }
    const nombres = datos.usuarios.map((u) => `${u.nombres} ${u.apellido_paterno}`).join(', ');
    return {
      destinatarios: datos.usuarios.length,
      mensaje: `Kit de arranque reenviado por correo a ${nombres}.`,
    };
  }

  // ── Job diario: «sin arranque» (RN-ACT-15, decisión #41, CP-ACT-15, CP-ACT-24) ──

  /**
   * Revisa las empresas activas con póliza vigente y avisa a todos los admin_aseguradora de su
   * aseguradora (campana y correo) por cada empresa sin arranque. No crea tareas (decisión #41).
   * Avisa una sola vez por póliza (P-149 #295): la clave de idempotencia es la póliza y el admin.
   */
  async revisarSinArranque(
    ahora: Date = new Date(),
    empresas?: readonly string[],
  ): Promise<ResumenSinArranque> {
    const hoy = diaDeLima(ahora);
    const { revisadas, calculadas, admins } = await this.bd.conSistema(async (tx) => {
      const todas = await calcularActivacionEmpresas(
        tx,
        { empresaIds: empresas, soloActivas: true },
        hoy,
      );
      const calculadas = todas.filter((e) => e.estado === 'sin_arranque');
      const aseguradoras = [...new Set(calculadas.map((e) => e.aseguradora.id))];
      const admins =
        aseguradoras.length === 0
          ? []
          : await tx.usuario.findMany({
              where: {
                empresa_id: null,
                aseguradora_id: { in: aseguradoras },
                eliminado_en: null,
                estado: 'activo',
                roles: { some: { rol: { clave: 'admin_aseguradora' } } },
              },
              select: { id: true, nombres: true, aseguradora_id: true },
              orderBy: { creado_en: 'asc' },
            });
      return { revisadas: todas.length, calculadas, admins };
    });

    let avisos = 0;
    for (const e of calculadas) {
      for (const u of admins.filter((a) => a.aseguradora_id === e.aseguradora.id)) {
        try {
          await this.notificaciones.enviar({
            plantilla: 'activacion_sin_arranque',
            usuario_id: u.id,
            empresa_id: null,
            origen: 'aviso',
            audiencia: 'administracion',
            clave_idempotencia: `sin-arranque:${e.poliza.id}:${u.id}`,
            campana: {
              tipo: 'activacion',
              titulo: tituloCampana(e),
              enlace: RUTA_SIN_ARRANQUE,
            },
            variables: {
              nombre: u.nombres,
              empresa: e.razon_social,
              ruc: e.ruc,
              porcentaje: String(e.porcentaje),
              dias: String(e.poliza.dias_desde_emision),
              poliza: e.poliza.numero,
              activados: String(e.activados),
              total: String(e.trabajadores_planilla),
              contacto: textoContacto(e),
              enlace: enlaceDelCorreo('activacion_sin_arranque', this.config.WEB_ORIGEN, {
                empresa_id: e.empresa_id,
              }),
            },
          });
          avisos += 1;
        } catch (error) {
          // Un aviso que no se pudo pedir no detiene los demás; la corrida de mañana lo repite.
          this.logger.error(
            `No se pudo avisar que la empresa ${e.empresa_id} sigue sin arranque.`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    }
    return { revisadas, sin_arranque: calculadas.length, avisos };
  }
}

/** Campana (VARCHAR(120)): «Empresa Andina S.A.C. sigue sin arranque: 6 % activado». */
export function tituloCampana(e: Pick<ActivacionEmpresa, 'razon_social' | 'porcentaje'>): string {
  const cola = ` sigue sin arranque: ${e.porcentaje} % activado`;
  const espacio = 120 - cola.length;
  const nombre =
    e.razon_social.length > espacio ? `${e.razon_social.slice(0, espacio - 1)}…` : e.razon_social;
  return `${nombre}${cola}`;
}

function textoContacto(e: ActivacionEmpresa): string {
  if (e.contacto === null) return 'la empresa aún no tiene admin';
  return [e.contacto.nombre, e.contacto.email, e.contacto.celular]
    .filter((x): x is string => x !== null && x !== '')
    .join(' · ');
}

function respuestaEmpresa(e: ActivacionEmpresa): EmpresaActivacionRespuesta {
  return {
    empresa_id: e.empresa_id,
    razon_social: e.razon_social,
    ruc: e.ruc,
    aseguradora: e.aseguradora,
    poliza: {
      id: e.poliza.id,
      numero: e.poliza.numero,
      emitida_en: isoDia(e.poliza.emitida_en),
      dias_desde_emision: e.poliza.dias_desde_emision,
    },
    trabajadores_planilla: e.trabajadores_planilla,
    activados: e.activados,
    porcentaje: e.porcentaje,
    fuera_de_planilla: e.fuera_de_planilla,
    estado: e.estado,
    contacto: e.contacto,
    tiene_enlace: e.tiene_enlace,
  };
}
