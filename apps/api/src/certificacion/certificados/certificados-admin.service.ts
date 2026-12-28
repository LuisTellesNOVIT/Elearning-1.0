import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import {
  enlaceDelCorreo,
  esDescargable,
  type EstadoCertificado,
  ETIQUETA_ESTADO_CERTIFICADO,
  fechaCorta,
  fechaDeLima,
  MAX_REENVIOS_POR_DIA,
  MENSAJES_CERTIFICADO,
  normalizarBusqueda,
  POR_PAGINA_CERTIFICADOS,
  revocarCertificado,
  tieneCanalDeEnvio,
  validarMotivoRevocacion,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { exigirEmpresaEnAlcance } from '../calificaciones/calificaciones.service.js';
import { ErrorApi } from '../../comun/error-api.js';
import { conflicto, errorDeRegla } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { filtroDeAlcance, noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import { cursoReservado, politicaDe } from '../../privacidad/privacidad.js';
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
   * Pagina en SQL (#95 B2): los chips y la página salen de `certificado` por sus propias columnas.
   * La sede y la búsqueda por nombre o documento se resuelven con una subconsulta independiente
   * sobre `usuario` (sus propias columnas), sin filtros por relación de Prisma, que con la RLS se
   * evalúan fila por fila. Después se leen por id solo los trabajadores, cursos, sedes y empresas de
   * la página.
   */
  async listar(
    alcance: AlcanceSolicitud,
    consulta: ConsultaCertificadosDto,
  ): Promise<ListaCertificadosAdminRespuesta> {
    exigirAdmin(alcance);
    const page = consulta.page ?? 1;
    // «empresa» filtra por su empresa; «todo» (SA) no filtra, salvo con empresa_id (consola del
    // superadmin, T-71 #412). La RLS aísla igual.
    const empresa =
      consulta.empresa_id ?? (alcance.alcance === 'empresa' ? alcance.empresa_id : null);
    const curso = consulta.curso_id ?? null;
    const sedeId = consulta.sede_id ?? null;
    const q = normalizarBusqueda(consulta.q ?? '') || null;
    const estado = consulta.estado ?? null;

    const filas = await this.bd.conAlcance(
      alcance,
      async (tx) => {
        // RN-SEG-15: ni en la lista, ni en los conteos, ni en los filtros. Una empresa cliente no ve
        // certificados: cada uno dice quién hizo qué curso y con qué nota.
        const { nivel, sensibles } = await politicaDe(tx, alcance);
        const nadie = nivel === 'cantidades';
        const ocultos = [...sensibles];
        // Una empresa fuera del alcance (otra para el admin de empresa) o inexistente: 404.
        if (consulta.empresa_id !== undefined) {
          await exigirEmpresaEnAlcance(tx, alcance, consulta.empresa_id);
        }
        if (sedeId !== null) {
          const sede = await tx.sede.findFirst({
            where: { id: sedeId, ...filtroDeAlcance(alcance, { campoSede: 'id' }) },
            select: { id: true },
          });
          if (sede === null) throw noEncontrado();
        }
        // Una consulta tras otra: la transacción usa una sola conexión (#95 B10).
        const conteos = await tx.$queryRaw<{ estado: EstadoCertificado; n: number }[]>`
          SELECT c.estado::text AS estado, count(*)::int AS n
          FROM certificado c
          WHERE NOT ${nadie}::boolean AND c.curso_id <> ALL(${ocultos}::uuid[])
            AND (${empresa}::uuid IS NULL OR c.empresa_id = ${empresa}::uuid)
            AND (${curso}::uuid IS NULL OR c.curso_id = ${curso}::uuid)
            AND (${sedeId}::uuid IS NULL OR c.usuario_id IN (
              SELECT u.id FROM usuario u WHERE u.sede_id = ${sedeId}::uuid))
            AND (${q}::text IS NULL OR strpos(lower(c.codigo), ${q}::text) > 0
              OR c.usuario_id IN (
                SELECT u.id FROM usuario u
                WHERE strpos(regexp_replace(lower(public.sin_tildes(concat_ws(' ', u.nombres,
                        u.apellido_paterno, u.apellido_materno))), '\\s+', ' ', 'g'), ${q}::text) > 0
                   OR strpos(lower(u.nro_documento), ${q}::text) > 0))
          GROUP BY c.estado`;
        const pagina = await tx.$queryRaw<{ id: string }[]>`
          SELECT c.id
          FROM certificado c
          WHERE NOT ${nadie}::boolean AND c.curso_id <> ALL(${ocultos}::uuid[])
            AND (${empresa}::uuid IS NULL OR c.empresa_id = ${empresa}::uuid)
            AND (${curso}::uuid IS NULL OR c.curso_id = ${curso}::uuid)
            AND (${estado}::text IS NULL OR c.estado::text = ${estado}::text)
            AND (${sedeId}::uuid IS NULL OR c.usuario_id IN (
              SELECT u.id FROM usuario u WHERE u.sede_id = ${sedeId}::uuid))
            AND (${q}::text IS NULL OR strpos(lower(c.codigo), ${q}::text) > 0
              OR c.usuario_id IN (
                SELECT u.id FROM usuario u
                WHERE strpos(regexp_replace(lower(public.sin_tildes(concat_ws(' ', u.nombres,
                        u.apellido_paterno, u.apellido_materno))), '\\s+', ' ', 'g'), ${q}::text) > 0
                   OR strpos(lower(u.nro_documento), ${q}::text) > 0))
          ORDER BY c.vence_en ASC, c.codigo COLLATE "C" ASC
          LIMIT ${POR_PAGINA_CERTIFICADOS} OFFSET ${(page - 1) * POR_PAGINA_CERTIFICADOS}`;
        // Las listas de los filtros: cursos de los certificados del alcance (y del curso elegido)
        // y sedes de sus trabajadores.
        const cursoIds = await tx.$queryRaw<{ id: string }[]>`
          SELECT DISTINCT c.curso_id AS id
          FROM certificado c
          WHERE NOT ${nadie}::boolean AND c.curso_id <> ALL(${ocultos}::uuid[])
            AND (${empresa}::uuid IS NULL OR c.empresa_id = ${empresa}::uuid)
            AND (${curso}::uuid IS NULL OR c.curso_id = ${curso}::uuid)`;
        const sedeIds = await tx.$queryRaw<{ id: string }[]>`
          SELECT DISTINCT u.sede_id AS id
          FROM usuario u
          WHERE u.sede_id IS NOT NULL AND u.id IN (
            SELECT c.usuario_id FROM certificado c
            WHERE NOT ${nadie}::boolean AND c.curso_id <> ALL(${ocultos}::uuid[])
              AND (${empresa}::uuid IS NULL OR c.empresa_id = ${empresa}::uuid)
              AND (${curso}::uuid IS NULL OR c.curso_id = ${curso}::uuid))`;

        const certificados =
          pagina.length === 0
            ? []
            : await tx.certificado.findMany({
                where: { id: { in: pagina.map((p) => p.id) } },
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
        const orden = new Map(pagina.map((p, i) => [p.id, i]));
        certificados.sort((a, b) => (orden.get(a.id) ?? 0) - (orden.get(b.id) ?? 0));
        const ids = (campo: 'usuario_id' | 'empresa_id') => [
          ...new Set(certificados.map((c) => c[campo])),
        ];
        const usuarios = await tx.usuario.findMany({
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
        });
        const cursos = await tx.curso.findMany({
          where: { id: { in: cursoIds.map((c) => c.id) } },
          select: { id: true, codigo: true, titulo: true },
        });
        const empresas = await tx.empresa.findMany({
          where: { id: { in: ids('empresa_id') } },
          select: { id: true, razon_social: true },
        });
        const sedes = await tx.sede.findMany({
          where: { id: { in: sedeIds.map((x) => x.id) } },
          select: { id: true, nombre: true },
        });
        return { conteos, certificados, usuarios, cursos, empresas, sedes };
      },
      { timeout: 60_000 },
    );

    const usuarioPorId = new Map(filas.usuarios.map((u) => [u.id, u]));
    const cursoPorId = new Map(filas.cursos.map((c) => [c.id, c]));
    const empresaPorId = new Map(filas.empresas.map((e) => [e.id, e]));
    const sedePorId = new Map(filas.sedes.map((s) => [s.id, s]));

    const datos: CertificadoAdminRespuesta[] = [];
    for (const c of filas.certificados) {
      const u = usuarioPorId.get(c.usuario_id);
      const curso = cursoPorId.get(c.curso_id);
      const empresa = empresaPorId.get(c.empresa_id);
      if (u === undefined || curso === undefined || empresa === undefined) continue;
      const sede = u.sede_id === null ? null : (sedePorId.get(u.sede_id) ?? null);
      datos.push({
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

    const cantidad = (e: EstadoCertificado) => filas.conteos.find((c) => c.estado === e)?.n ?? 0;
    const todos = ESTADOS.reduce((n, e) => n + cantidad(e), 0);
    const estados = [
      { estado: 'todos', etiqueta: 'Todos', cantidad: todos },
      ...ESTADOS.map((e) => ({
        estado: e,
        etiqueta: ETIQUETA_ESTADO_CERTIFICADO[e],
        cantidad: cantidad(e),
      })),
    ];
    const porNombre = (a: { nombre: string }, b: { nombre: string }) =>
      a.nombre.localeCompare(b.nombre, 'es');
    return {
      datos,
      total: estado === null ? todos : cantidad(estado),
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
    const c = await this.bd.conAlcance(alcance, async (tx) => {
      const politica = await politicaDe(tx, alcance);
      const fila = await tx.certificado.findFirst({
        where: { id, ...filtroDeAlcance(alcance) },
        select: {
          id: true,
          codigo: true,
          estado: true,
          empresa_id: true,
          usuario_id: true,
          vence_en: true,
          nota: true,
          pdf_key: true,
          curso_id: true,
          curso: { select: { titulo: true } },
        },
      });
      // RN-SEG-15: no revela que existe.
      return fila !== null && cursoReservado(politica, fila.curso_id) ? null : fila;
    });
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

    const nombre = nombreCompleto(u);
    let envioId: string | null;
    try {
      const r = await this.notificaciones.enviar({
        plantilla: 'certificado_reenvio',
        usuario_id: c.usuario_id,
        empresa_id: c.empresa_id,
        variables: {
          nombre: u.nombres,
          nombre_completo: nombre,
          nota: String(Number(c.nota)),
          curso: c.curso.titulo,
          codigo: c.codigo,
          vence_en: fechaCorta(c.vence_en),
          enlace: enlaceDelCorreo('certificado_reenvio', this.config.WEB_ORIGEN, {
            codigo: c.codigo,
          }),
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
