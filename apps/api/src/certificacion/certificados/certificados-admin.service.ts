import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import {
  compararPorVencimiento,
  coincideBusqueda,
  type EstadoCertificado,
  esDescargable,
  ETIQUETA_ESTADO_CERTIFICADO,
  fechaCorta,
  fechaDeLima,
  MAX_REENVIOS_POR_DIA,
  MENSAJES_CERTIFICADO,
  POR_PAGINA_CERTIFICADOS,
  revocarCertificado,
  tieneCanalDeEnvio,
  validarMotivoRevocacion,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { ErrorApi } from '../../comun/error-api.js';
import { conflicto, errorDeRegla } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { filtroDeAlcance, noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type {
  CertificadoAdminRespuesta,
  ConsultaCertificadosDto,
  ListaCertificadosAdminRespuesta,
  ReenvioCertificadoRespuesta,
  RevocacionCertificadoRespuesta,
} from './certificados-admin.dto.js';
import { CertificadosService } from './certificados.service.js';

/** Acciones de registro_auditoria de HU-A09 (RN-SEG-12). */
export const ACCION_REENVIAR = 'certificado.reenviar';
export const ACCION_REVOCAR = 'certificado.revocar';

const ESTADOS: readonly EstadoCertificado[] = ['vigente', 'por_vencer', 'vencido', 'revocado'];
const DIA_MS = 86_400_000;
/** Lima es UTC−5 todo el año: su medianoche es las 05:00 UTC. */
const DESFASE_LIMA_MS = 5 * 3_600_000;

const dia = (f: Date): string => f.toISOString().slice(0, 10);

const nombreCompleto = (u: {
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
}): string => [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

/** Inicio (UTC) del día de Lima de `ahora` y segundos hasta el siguiente. */
function diaDeLima(ahora: Date): { inicio: Date; restanSegundos: number } {
  const inicio = new Date(fechaDeLima(ahora).getTime() + DESFASE_LIMA_MS);
  const restan = Math.ceil((inicio.getTime() + DIA_MS - ahora.getTime()) / 1000);
  return { inicio, restanSegundos: Math.max(1, restan) };
}

/**
 * GET /certificados y POST /certificados/{id}/reenviar son de AE (su empresa) y SA (todo), aunque el
 * trabajador también tenga `certificado.ver` (lo propio, 05 §4): con alcance «propio» responden 403
 * SIN_PERMISO (P-98, #196). El supervisor y el admin de aseguradora no tienen el permiso: el guard
 * ya responde 403.
 */
function exigirAdmin(alcance: AlcanceSolicitud): void {
  if (alcance.alcance !== 'empresa' && alcance.alcance !== 'todo') throw sinPermiso();
}

/**
 * Certificados del admin (HU-A09, #73; 07 §9): lista con chips por estado, reenvío y revocación,
 * con las respuestas de P-97 (#195) y P-98 (#196). La RLS aísla el certificado por empresa
 * (RN-SEG-08); lo ajeno responde 404.
 */
@Injectable()
export class CertificadosAdminService {
  private readonly logger = new Logger('CertificadosAdmin');

  constructor(
    private readonly bd: BaseDatos,
    private readonly certificados: CertificadosService,
    private readonly notificaciones: Notificaciones,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /**
   * GET /certificados (P-98, punto 1): del alcance, por vence_en ascendente, 50 por página. Filtros
   * estado, curso_id, sede_id y q (nombre, documento o código, sin mayúsculas ni tildes). Los chips
   * cuentan cada estado con los demás filtros.
   *
   * Sin filtros por relación en la consulta grande (rendimiento con la RLS): primero los
   * certificados por sus propias columnas y después, por id, trabajadores, cursos, sedes y empresas.
   */
  async listar(
    alcance: AlcanceSolicitud,
    consulta: ConsultaCertificadosDto,
  ): Promise<ListaCertificadosAdminRespuesta> {
    exigirAdmin(alcance);
    const filas = await this.bd.conAlcance(
      alcance,
      async (tx) => {
        if (consulta.sede_id !== undefined) {
          const sede = await tx.sede.findFirst({
            where: { id: consulta.sede_id, ...filtroDeAlcance(alcance, { campoSede: 'id' }) },
            select: { id: true },
          });
          if (sede === null) throw noEncontrado();
        }
        const certificados = await tx.certificado.findMany({
          where: {
            ...filtroDeAlcance(alcance),
            ...(consulta.curso_id !== undefined ? { curso_id: consulta.curso_id } : {}),
          },
          select: {
            id: true,
            codigo: true,
            estado: true,
            nota: true,
            emitido_en: true,
            vence_en: true,
            empresa_id: true,
            usuario_id: true,
            curso_id: true,
          },
        });
        if (certificados.length === 0)
          return { certificados, usuarios: [], cursos: [], empresas: [], sedes: [] };
        const ids = (campo: 'usuario_id' | 'curso_id' | 'empresa_id') => [
          ...new Set(certificados.map((c) => c[campo])),
        ];
        const [usuarios, cursos, empresas] = await Promise.all([
          tx.usuario.findMany({
            where: { id: { in: ids('usuario_id') } },
            select: {
              id: true,
              nombres: true,
              apellido_paterno: true,
              apellido_materno: true,
              tipo_documento: true,
              nro_documento: true,
              sede_id: true,
            },
          }),
          tx.curso.findMany({
            where: { id: { in: ids('curso_id') } },
            select: { id: true, codigo: true, titulo: true },
          }),
          tx.empresa.findMany({
            where: { id: { in: ids('empresa_id') } },
            select: { id: true, razon_social: true },
          }),
        ]);
        const sedeIds = [...new Set(usuarios.map((u) => u.sede_id).filter((s) => s !== null))];
        const sedes =
          sedeIds.length === 0
            ? []
            : await tx.sede.findMany({
                where: { id: { in: sedeIds } },
                select: { id: true, nombre: true },
              });
        return { certificados, usuarios, cursos, empresas, sedes };
      },
      { timeout: 60_000 },
    );

    const usuarioPorId = new Map(filas.usuarios.map((u) => [u.id, u]));
    const cursoPorId = new Map(filas.cursos.map((c) => [c.id, c]));
    const empresaPorId = new Map(filas.empresas.map((e) => [e.id, e]));
    const sedePorId = new Map(filas.sedes.map((s) => [s.id, s]));

    const todas: (CertificadoAdminRespuesta & { _vence: Date })[] = [];
    for (const c of filas.certificados) {
      const u = usuarioPorId.get(c.usuario_id);
      const curso = cursoPorId.get(c.curso_id);
      const empresa = empresaPorId.get(c.empresa_id);
      if (u === undefined || curso === undefined || empresa === undefined) continue;
      const sede = u.sede_id === null ? null : (sedePorId.get(u.sede_id) ?? null);
      todas.push({
        _vence: c.vence_en,
        id: c.id,
        codigo: c.codigo,
        estado: { codigo: c.estado, etiqueta: ETIQUETA_ESTADO_CERTIFICADO[c.estado] },
        trabajador: {
          id: u.id,
          nombre: nombreCompleto(u),
          tipo_documento: u.tipo_documento,
          nro_documento: u.nro_documento,
        },
        sede: sede === null ? null : { id: sede.id, nombre: sede.nombre },
        empresa: { id: empresa.id, nombre: empresa.razon_social },
        curso,
        nota: Number(c.nota.toString()),
        emitido_en: dia(c.emitido_en),
        vence_en: dia(c.vence_en),
        descargable: esDescargable(c.estado),
        enlace_verificacion: `/verificar/${c.codigo}`,
      });
    }

    const q = consulta.q ?? '';
    const conFiltros = todas.filter(
      (f) =>
        (consulta.sede_id === undefined || f.sede?.id === consulta.sede_id) &&
        coincideBusqueda(q, f.trabajador.nombre, f.trabajador.nro_documento, f.codigo),
    );
    const estados = [
      { estado: 'todos', etiqueta: 'Todos', cantidad: conFiltros.length },
      ...ESTADOS.map((e) => ({
        estado: e,
        etiqueta: ETIQUETA_ESTADO_CERTIFICADO[e],
        cantidad: conFiltros.filter((f) => f.estado.codigo === e).length,
      })),
    ];
    const elegidas = conFiltros
      .filter((f) => consulta.estado === undefined || f.estado.codigo === consulta.estado)
      .sort((a, b) =>
        compararPorVencimiento(
          { vence_en: a._vence, codigo: a.codigo },
          { vence_en: b._vence, codigo: b.codigo },
        ),
      );
    const page = consulta.page ?? 1;
    const desde = (page - 1) * POR_PAGINA_CERTIFICADOS;
    const porNombre = (a: { nombre: string }, b: { nombre: string }) =>
      a.nombre.localeCompare(b.nombre, 'es');
    return {
      datos: elegidas.slice(desde, desde + POR_PAGINA_CERTIFICADOS).map(({ _vence, ...f }) => f),
      total: elegidas.length,
      page,
      por_pagina: POR_PAGINA_CERTIFICADOS,
      estados,
      cursos: filas.cursos.map((c) => ({ id: c.id, nombre: c.titulo })).sort(porNombre),
      sedes: filas.sedes.map((s) => ({ id: s.id, nombre: s.nombre })).sort(porNombre),
    };
  }

  /**
   * POST /certificados/{id}/reenviar (P-98, punto 3; RN-CER-01): «Tu certificado de {curso}» con el
   * PDF adjunto y el enlace de verificación, por el canal de RN-NOT-01 (servicio de T-24). Revocado:
   * 409 «El certificado fue revocado.»; sin correo ni WhatsApp: 409; más de 3 reenvíos del mismo
   * certificado en el día de Lima: 429 LIMITE. Cada reenvío queda en registro_auditoria (con eso se
   * cuenta el límite, también entre instancias) y en la bitácora de envíos (envio_mensaje).
   */
  async reenviar(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
    ahora: Date = new Date(),
  ): Promise<ReenvioCertificadoRespuesta> {
    exigirAdmin(alcance);
    const c = await this.bd.conAlcance(alcance, (tx) =>
      tx.certificado.findFirst({
        where: { id, ...filtroDeAlcance(alcance) },
        select: {
          id: true,
          codigo: true,
          estado: true,
          empresa_id: true,
          usuario_id: true,
          vence_en: true,
          pdf_key: true,
          curso: { select: { titulo: true } },
        },
      }),
    );
    if (c === null) throw noEncontrado();
    if (!esDescargable(c.estado)) throw conflicto(MENSAJES_CERTIFICADO.revocado);
    const u = await this.bd.conAlcance(alcance, (tx) =>
      tx.usuario.findFirst({
        where: { id: c.usuario_id, empresa_id: c.empresa_id },
        select: {
          nombres: true,
          apellido_paterno: true,
          apellido_materno: true,
          email: true,
          correo_invalido_en: true,
          celular: true,
          acepta_whatsapp: true,
          eliminado_en: true,
        },
      }),
    );
    if (u === null || u.eliminado_en !== null || !tieneCanalDeEnvio(u)) {
      throw conflicto(MENSAJES_CERTIFICADO.sinCanal);
    }

    // El PDF tiene que existir para ir adjunto (P-103: si la cola no lo generó, se genera ahora).
    if ((await this.archivos.leer(c.pdf_key)) === null) await this.certificados.generarPdf(c.id);

    const { inicio, restanSegundos } = diaDeLima(ahora);
    const reenviosHoy = await this.bd.conAlcance(alcance, async (tx) => {
      // Bloquea la fila: dos reenvíos a la vez no pasan juntos el límite.
      await tx.$queryRaw`SELECT id FROM certificado WHERE id = ${c.id}::uuid FOR UPDATE`;
      const previos = await tx.registroAuditoria.count({
        where: {
          accion: ACCION_REENVIAR,
          entidad_id: c.id,
          creado_en: { gte: inicio },
        },
      });
      if (previos >= MAX_REENVIOS_POR_DIA) {
        throw new ErrorApi(
          'LIMITE',
          'Demasiadas solicitudes. Inténtalo más tarde.',
          HttpStatus.TOO_MANY_REQUESTS,
          undefined,
          { 'Retry-After': String(restanSegundos) },
        );
      }
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        accion: ACCION_REENVIAR,
        entidad: 'certificado',
        entidad_id: c.id,
        despues: { codigo: c.codigo, reenvio: previos + 1 },
        ip,
      });
      return previos + 1;
    });

    const web = this.config.WEB_ORIGEN.replace(/\/$/, '');
    const nombre = nombreCompleto(u);
    let envioId: string | null;
    try {
      const r = await this.notificaciones.enviar({
        plantilla: 'certificado_reenvio',
        usuario_id: c.usuario_id,
        empresa_id: c.empresa_id,
        variables: {
          nombre: u.nombres,
          curso: c.curso.titulo,
          codigo: c.codigo,
          vence_en: fechaCorta(c.vence_en),
          enlace: `${web}/verificar/${c.codigo}`,
        },
        adjuntos: [
          {
            nombre: `Certificado-${c.codigo}.pdf`,
            clave_archivo: c.pdf_key,
            tipo_contenido: 'application/pdf',
          },
        ],
        origen: 'aviso',
        audiencia: 'trabajador',
      });
      envioId = r.envio_id;
    } catch (error) {
      this.logger.error(`No se pudo reenviar el certificado ${c.codigo}.`, error);
      throw error;
    }
    return {
      certificado_id: c.id,
      envio_id: envioId,
      reenvios_hoy: reenviosHoy,
      mensaje: `Reenviamos el certificado a ${nombre}.`,
    };
  }

  /**
   * POST /certificados/{id}/revocar (RN-CER-06; P-97 #195): solo el superadmin, con motivo de 10 a
   * 500 caracteres. vigente o por_vencer → revocado (08); otro estado responde 409
   * TRANSICION_INVALIDA. La matrícula sigue en aprobado y no se crea una recertificación ni se avisa
   * al trabajador. Queda en registro_auditoria con el actor, el motivo y el antes y después
   * (RN-SEG-12).
   */
  async revocar(
    alcance: AlcanceSolicitud,
    id: string,
    motivo: unknown,
    ip: string | null,
  ): Promise<RevocacionCertificadoRespuesta> {
    const valido = validarMotivoRevocacion(motivo);
    if (!valido.ok) throw errorDeRegla(valido.error, 'motivo');
    return this.bd.conAlcance(alcance, async (tx) => {
      const [fila] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM certificado WHERE id = ${id}::uuid FOR UPDATE`;
      const c =
        fila === undefined
          ? null
          : await tx.certificado.findFirst({
              where: { id, ...filtroDeAlcance(alcance) },
              select: { id: true, codigo: true, estado: true, empresa_id: true },
            });
      if (c === null) throw noEncontrado();
      const paso = revocarCertificado(c.estado);
      if (!paso.ok) throw errorDeRegla(paso.error);
      await tx.certificado.update({ where: { id: c.id }, data: { estado: 'revocado' } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        accion: ACCION_REVOCAR,
        entidad: 'certificado',
        entidad_id: c.id,
        antes: { estado: c.estado },
        despues: { estado: 'revocado', motivo: valido.valor },
        ip,
      });
      return {
        id: c.id,
        codigo: c.codigo,
        estado: { codigo: 'revocado', etiqueta: ETIQUETA_ESTADO_CERTIFICADO.revocado },
      };
    });
  }
}
