import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { ContextoRls, TransaccionPrisma } from '@novit/db';
import {
  esCodigoCertificado,
  esDescargable,
  type EstadoCertificado,
  ETIQUETA_ESTADO_CERTIFICADO,
  MENSAJES_CERTIFICADO,
  tituloCertificadoEmitido,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { conflicto } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
  validarClave,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import { filtroDeAlcance, noEncontrado } from '../../seguridad/alcance.js';
import { cursoReservado, politicaDe } from '../../privacidad/privacidad.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type {
  CertificadoPropioRespuesta,
  ListaCertificadosPropiosRespuesta,
  VerificacionRespuesta,
} from './certificados.dto.js';
import type { CertificadoEmitido } from './emision.js';
import { componerPdfCertificado, type LogoEmpresa } from './pdf-certificado.js';

/** Tema de la cola que genera el PDF del certificado (RN-CER-01: capa JOB). */
export const TEMA_PDF_CERTIFICADO = 'certificados-pdf';

export interface CargaPdfCertificado {
  certificado_id: string;
}

/**
 * Contexto de la verificación pública: no ve ninguna fila (empresa inexistente). La consulta solo
 * llama a verificar_certificado, que corre como su dueño y devuelve los campos públicos de un código
 * exacto (T-23 #192, RN-CER-01). Así la ruta pública nunca abre la tabla certificado.
 */
export const CONTEXTO_PUBLICO: ContextoRls = Object.freeze({
  nivel: 'empresa',
  empresaId: '00000000-0000-0000-0000-000000000000',
});

const dia = (f: Date): string => f.toISOString().slice(0, 10);

const estadoVisible = (estado: EstadoCertificado) => ({
  codigo: estado,
  etiqueta: ETIQUETA_ESTADO_CERTIFICADO[estado],
});

/**
 * Certificados del trabajador (HU-T08 #70; 07 §9): Mis certificados, PDF y verificación pública.
 *
 * RN-SEG-08: la RLS aísla el certificado por empresa, no por persona. Que el trabajador vea y
 * descargue solo lo suyo lo asegura esta capa en cada consulta: filtra por el usuario de la sesión
 * (alcance «propio»), y lo ajeno, aunque sea de su empresa, responde 404.
 */
@Injectable()
export class CertificadosService implements OnModuleInit {
  private readonly logger = new Logger('Certificados');

  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<CargaPdfCertificado>(TEMA_PDF_CERTIFICADO, async (carga) => {
      await this.generarPdf(carga.certificado_id);
    });
  }

  /** GET /me/certificados: solo los del trabajador de la sesión, del más reciente al más antiguo. */
  async misCertificados(alcance: AlcanceSolicitud): Promise<ListaCertificadosPropiosRespuesta> {
    if (alcance.empresa_id === null) return { datos: [], total: 0 };
    const filas = await this.bd.conAlcance(alcance, (tx) =>
      tx.certificado.findMany({
        where: { usuario_id: alcance.usuario_id, empresa_id: alcance.empresa_id ?? undefined },
        orderBy: [{ emitido_en: 'desc' }, { codigo: 'asc' }],
        select: {
          id: true,
          codigo: true,
          estado: true,
          nota: true,
          emitido_en: true,
          vence_en: true,
          curso: { select: { id: true, codigo: true, titulo: true } },
          recertificacion: {
            select: { matricula_nueva: { select: { id: true, curso_id: true, estado: true } } },
          },
        },
      }),
    );
    const datos = filas.map((c): CertificadoPropioRespuesta => ({
      id: c.id,
      codigo: c.codigo,
      estado: estadoVisible(c.estado),
      curso: c.curso,
      nota: Number(c.nota.toString()),
      emitido_en: dia(c.emitido_en),
      // P-97, punto 6: el revocado no muestra vigencia.
      vence_en: c.estado === 'revocado' ? null : dia(c.vence_en),
      descargable: esDescargable(c.estado),
      enlace_verificacion: `/verificar/${c.codigo}`,
      recertificacion:
        c.recertificacion === null || c.recertificacion.matricula_nueva.estado === 'cerrado'
          ? null
          : {
              matricula_id: c.recertificacion.matricula_nueva.id,
              curso_id: c.recertificacion.matricula_nueva.curso_id,
              estado: c.recertificacion.matricula_nueva.estado,
            },
    }));
    return { datos, total: datos.length };
  }

  /**
   * GET /certificados/{id}/pdf (TR lo propio, AE su empresa, SA todo). Si el PDF aún no está en el
   * almacenamiento (la cola no lo generó), se genera en ese momento (P-103, punto 1). El revocado
   * responde 409 «El certificado fue revocado.» (P-97, punto 6).
   */
  async pdf(alcance: AlcanceSolicitud, id: string): Promise<{ nombre: string; bytes: Buffer }> {
    const c = await this.bd.conAlcance(alcance, async (tx) => {
      const fila = await tx.certificado.findFirst({
        where: { id, ...filtroDeAlcance(alcance) },
        select: {
          id: true,
          codigo: true,
          estado: true,
          pdf_key: true,
          curso_id: true,
          usuario_id: true,
        },
      });
      // RN-SEG-15: el de otra persona en un curso reservado responde 404. El propio, siempre.
      if (fila === null || fila.usuario_id === alcance.usuario_id) return fila;
      return cursoReservado(await politicaDe(tx, alcance), fila.curso_id) ? null : fila;
    });
    if (c === null) throw noEncontrado();
    if (!esDescargable(c.estado)) throw conflicto(MENSAJES_CERTIFICADO.revocado);
    const guardado = await this.archivos.leer(c.pdf_key);
    const bytes = guardado ?? (await this.generarPdf(c.id));
    return { nombre: `${c.codigo}.pdf`, bytes };
  }

  /**
   * GET /verificar/{codigo} (PUB): solo lo que devuelve verificar_certificado. El revocado muestra
   * nombre y curso, sin vigencia (P-97, punto 6). Un código mal formado o inexistente responde 404.
   */
  async verificar(codigo: string): Promise<VerificacionRespuesta> {
    const limpio = codigo.trim().toUpperCase();
    if (!esCodigoCertificado(limpio)) throw noEncontrado();
    const [fila] = await this.bd.conContexto(
      CONTEXTO_PUBLICO,
      (tx) => tx.$queryRaw<
        {
          codigo: string;
          estado: EstadoCertificado;
          trabajador: string;
          curso: string;
          emitido_en: Date;
          vence_en: Date;
          marca: string;
        }[]
      >`SELECT codigo, estado, trabajador, curso, emitido_en, vence_en, marca
        FROM verificar_certificado(${limpio})`,
    );
    if (fila === undefined) throw noEncontrado();
    const revocado = fila.estado === 'revocado';
    return {
      codigo: fila.codigo,
      estado: estadoVisible(fila.estado),
      trabajador: fila.trabajador,
      curso: fila.curso,
      emitido_en: dia(fila.emitido_en),
      vence_en: revocado ? null : dia(fila.vence_en),
      marca: fila.marca,
    };
  }

  /**
   * Encola el PDF de un certificado recién emitido, después de confirmar la emisión (#149). Si la
   * cola falla no se deshace la emisión: el PDF se genera al pedirlo.
   */
  async encolarPdf(certificadoId: string): Promise<void> {
    try {
      await this.colas.encolar(
        TEMA_PDF_CERTIFICADO,
        { certificado_id: certificadoId } satisfies CargaPdfCertificado,
        { claveIdempotencia: `${TEMA_PDF_CERTIFICADO}:${certificadoId}` },
      );
    } catch (error) {
      this.logger.error(`No se pudo encolar el PDF del certificado ${certificadoId}.`, error);
    }
  }

  /**
   * Después de confirmar la aprobación que emitió certificados (#149): la notificación «Ya tienes tu
   * certificado de {curso}» en la campana, sin correo (P-103, punto 5), y el PDF en cola. Va fuera de
   * la transacción porque quien aprueba puede ser el admin que consulta un intento vencido o el job
   * de cierre, y la campana es de la persona. Un fallo aquí no deshace la emisión: se registra.
   */
  async trasEmitir(emitidos: readonly CertificadoEmitido[]): Promise<void> {
    if (emitidos.length === 0) return;
    try {
      const activos = emitidos.filter((c) => c.empresa_activa);
      if (activos.length > 0) {
        await this.bd.conSistema((tx) =>
          tx.notificacion.createMany({
            data: activos.map((c) => ({
              usuario_id: c.usuario_id,
              tipo: 'certificado',
              titulo: tituloCertificadoEmitido(c.curso),
              enlace: '/certificados',
            })),
          }),
        );
      }
    } catch (error) {
      this.logger.error('No se pudo crear el aviso de certificado emitido en la campana.', error);
    }
    for (const c of emitidos) await this.encolarPdf(c.id);
  }

  /** Job de TEMA_PDF_CERTIFICADO: arma el PDF y lo guarda en pdf_key (idempotente). */
  async generarPdf(certificadoId: string): Promise<Buffer> {
    const d = await this.bd.conSistema((tx) => datosDelPdf(tx, certificadoId));
    const logo = await this.logoDeEmpresa(d.logo_url);
    const bytes = Buffer.from(
      await componerPdfCertificado({
        ...d.datos,
        logo_empresa: logo,
        url_verificacion: `${this.config.WEB_ORIGEN.replace(/\/$/, '')}/verificar/${d.datos.codigo}`,
      }),
    );
    await this.archivos.guardar(d.pdf_key, bytes, 'application/pdf');
    return bytes;
  }

  /**
   * Regenera y vuelve a guardar los PDF ya generados (#95 B12): hoy quedan con la firma «[MUESTRA]»
   * (#28) y con el QR del WEB_ORIGEN de su momento. Cuando FeSeguros entregue la firma, o si cambia
   * el dominio del portal, `pnpm --filter @novit/api tarea:regenerar-pdf` los reemplaza en su misma
   * pdf_key. Sin los revocados (su PDF no se descarga, P-97). Uno tras otro, para no saturar el
   * almacenamiento; un fallo se registra y sigue con el resto.
   */
  async regenerarPdfs(
    filtros: { empresa_ids?: readonly string[]; codigos?: readonly string[] } = {},
  ): Promise<{ regenerados: number; fallidos: string[] }> {
    const ids = await this.bd.conSistema((tx) =>
      tx.certificado.findMany({
        where: {
          estado: { not: 'revocado' },
          ...(filtros.empresa_ids?.length ? { empresa_id: { in: [...filtros.empresa_ids] } } : {}),
          ...(filtros.codigos?.length ? { codigo: { in: [...filtros.codigos] } } : {}),
        },
        orderBy: { emitido_en: 'asc' },
        select: { id: true, codigo: true },
      }),
    );
    let regenerados = 0;
    const fallidos: string[] = [];
    for (const c of ids) {
      try {
        await this.generarPdf(c.id);
        regenerados += 1;
      } catch (error) {
        this.logger.error(`No se pudo regenerar el PDF del certificado ${c.codigo}.`, error);
        fallidos.push(c.codigo);
      }
    }
    return { regenerados, fallidos };
  }

  /**
   * Logo propio de la empresa (empresa.logo_url) si es una clave del almacenamiento privado en PNG o
   * JPG. Una URL externa no se descarga desde el servidor; sin logo se escribe la razón social.
   */
  private async logoDeEmpresa(logoUrl: string | null): Promise<LogoEmpresa | null> {
    if (logoUrl === null || logoUrl.startsWith('/') || logoUrl.includes(':')) return null;
    const tipo = /\.png$/i.test(logoUrl) ? 'png' : /\.jpe?g$/i.test(logoUrl) ? 'jpg' : null;
    if (tipo === null) return null;
    try {
      validarClave(logoUrl);
      const bytes = await this.archivos.leer(logoUrl);
      return bytes === null ? null : { bytes: new Uint8Array(bytes), tipo };
    } catch {
      return null;
    }
  }
}

async function datosDelPdf(tx: TransaccionPrisma, id: string) {
  const c = await tx.certificado.findUnique({
    where: { id },
    select: {
      codigo: true,
      nota: true,
      emitido_en: true,
      vence_en: true,
      pdf_key: true,
      usuario: {
        select: {
          nombres: true,
          apellido_paterno: true,
          apellido_materno: true,
          tipo_documento: true,
          nro_documento: true,
        },
      },
      curso: { select: { titulo: true, duracion_min: true } },
      empresa: {
        select: {
          razon_social: true,
          nombre_portal: true,
          logo_url: true,
          aseguradora: { select: { clave: true } },
        },
      },
    },
  });
  if (c === null) throw noEncontrado();
  const u = c.usuario;
  return {
    pdf_key: c.pdf_key,
    logo_url: c.empresa.logo_url,
    datos: {
      codigo: c.codigo,
      trabajador: [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' '),
      tipo_documento: u.tipo_documento,
      nro_documento: u.nro_documento,
      curso: c.curso.titulo,
      duracion_min: c.curso.duracion_min,
      nota: Number(c.nota.toString()),
      emitido_en: c.emitido_en,
      vence_en: c.vence_en,
      empresa: c.empresa.razon_social,
      marca: c.empresa.aseguradora.clave,
    },
  };
}
