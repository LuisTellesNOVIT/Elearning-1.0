import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  diaDeLima,
  horasDeCharla,
  limiteListaFirmada,
  MENSAJES_PANEL,
  normalizarDocumento,
  polizaVigente,
  TIPOS_LISTA_FIRMADA,
  transicionCharlaValida,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { ErrorApi } from '../../comun/error-api.js';
import { conflicto, errorValidacion } from '../../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import {
  exigirEnAlcance,
  filtroDeAlcance,
  noEncontrado,
  sinPermiso,
} from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { ActivacionEmpresaService } from '../empresa/activacion-empresa.service.js';
import { nombreCompleto } from '../empresa/panel-activacion.js';
import type {
  AsistenteDto,
  AsistenteRespuesta,
  CharlaRespuesta,
  CierreCharlaRespuesta,
  CrearCharlaDto,
} from './charlas.dto.js';
import { pdfListaAsistencia } from './pdf-lista-asistencia.js';
import { exigirSeguros } from '../../marcas/solo-seguros.js';
import { cursosDeLaEmpresa } from '../../cursos/alcance-marca.js';

const transicionInvalida = (mensaje: string): ErrorApi =>
  new ErrorApi('TRANSICION_INVALIDA', mensaje, HttpStatus.CONFLICT);

const fueraDePlanilla = (): ErrorApi =>
  errorValidacion([
    { campo: 'nro_documento', codigo: 'RN-ACT-12', mensaje: MENSAJES_PANEL.fueraDePlanilla },
  ]);

const SELECCION_CHARLA = {
  id: true,
  empresa_id: true,
  sede_id: true,
  curso_id: true,
  fecha: true,
  duracion_min: true,
  tipo: true,
  tema: true,
  capacitador: true,
  estado: true,
  cerrada_en: true,
  lista_firmada_key: true,
  curso: { select: { titulo: true } },
  sede: { select: { nombre: true } },
  responsable: { select: { nombres: true, apellido_paterno: true, apellido_materno: true } },
  empresa: { select: { aseguradora_id: true } },
  asistentes: {
    select: {
      usuario_id: true,
      registrado_en: true,
      usuario: {
        select: {
          nombres: true,
          apellido_paterno: true,
          apellido_materno: true,
          tipo_documento: true,
          nro_documento: true,
          puesto: { select: { nombre: true } },
        },
      },
    },
    orderBy: { registrado_en: 'asc' },
  },
} as const;

const buscarCharla = (tx: TransaccionPrisma, where: Record<string, unknown>) =>
  tx.charla.findFirst({ where, select: SELECCION_CHARLA });
type FilaCharla = NonNullable<Awaited<ReturnType<typeof buscarCharla>>>;

/** Tipo real del archivo por sus primeros bytes (P-119 #218: PDF, JPG o PNG). */
function tipoReal(b: Buffer): (typeof TIPOS_LISTA_FIRMADA)[number] | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  return null;
}

const EXTENSION: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

/**
 * Modo charla (HU-A14 #78; RN-ACT-12, decisión #40, P-119 #218; 07 §14 y 08 · charla). El supervisor
 * crea charlas de su sede y registra a trabajadores de su sede; el admin de empresa, de toda la
 * empresa (decisión #58). Los asistentes son de la planilla vigente: fuera de ella, 422. Al cerrar, la
 * asistencia queda en el registro de capacitaciones, cuenta en el % de activación (RN-ACT-13) y puede
 * otorgar el sello en el momento (CP-ACT-14). No emite certificado.
 */
@Injectable()
export class CharlasService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly panel: ActivacionEmpresaService,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** La charla del alcance (404 si no existe o está fuera), opcionalmente bloqueada. */
  private async leer(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
    bloquear = false,
  ): Promise<FilaCharla> {
    if (bloquear) await tx.$queryRaw`SELECT id FROM charla WHERE id = ${id}::uuid FOR UPDATE`;
    const c = await buscarCharla(tx, { id, ...filtroDeAlcance(alcance) });
    return exigirEnAlcance(
      alcance,
      c === null ? null : { ...c, aseguradora_id: c.empresa.aseguradora_id },
    );
  }

  private respuesta(c: FilaCharla): CharlaRespuesta {
    return {
      id: c.id,
      curso_id: c.curso_id,
      curso: c.curso.titulo,
      sede_id: c.sede_id,
      sede: c.sede?.nombre ?? null,
      fecha: c.fecha.toISOString(),
      duracion_min: c.duracion_min,
      horas: horasDeCharla(c.duracion_min),
      tipo: c.tipo,
      tema: c.tema,
      capacitador: c.capacitador,
      responsable: [
        c.responsable.nombres,
        c.responsable.apellido_paterno,
        c.responsable.apellido_materno,
      ]
        .filter(Boolean)
        .join(' '),
      estado: c.estado,
      cerrada_en: c.cerrada_en?.toISOString() ?? null,
      lista_firmada: c.lista_firmada_key !== null,
      asistentes: c.asistentes.map((a) => asistente(a)),
    };
  }

  /**
   * RN-ACT-12: busca al trabajador por documento en la planilla vigente de la empresa. Fuera de la
   * planilla, 422 con el mensaje de 06. Un trabajador de la planilla de otra sede del supervisor
   * responde 404 (RN-SEG-08, CP-ACT-29).
   */
  private async trabajadorDePlanilla(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    empresaId: string,
    dto: AsistenteDto,
  ): Promise<string> {
    const doc = normalizarDocumento(dto.tipo_documento, dto.nro_documento);
    if (!doc.ok) {
      throw errorValidacion([
        { campo: 'nro_documento', codigo: 'RN-USR-01', mensaje: doc.error.mensaje },
      ]);
    }
    const u = await tx.usuario.findFirst({
      where: {
        empresa_id: empresaId,
        tipo_documento: dto.tipo_documento,
        nro_documento: doc.valor,
        eliminado_en: null,
      },
      select: { id: true, sede_id: true },
    });
    if (u === null) throw fueraDePlanilla();
    const polizas = await tx.polizaSctr.findMany({
      where: { empresa_id: empresaId },
      select: { id: true, vigencia_desde: true, vigencia_hasta: true, estado: true },
    });
    const vigente = polizaVigente(polizas, diaDeLima(new Date()));
    const enPlanilla =
      vigente !== null &&
      (await tx.planillaTrabajador.count({
        where: { poliza_id: vigente.id, usuario_id: u.id, baja_en: null },
      })) > 0;
    if (!enPlanilla) throw fueraDePlanilla();
    if (alcance.alcance === 'sede' && (u.sede_id === null || !alcance.sedes.includes(u.sede_id))) {
      throw noEncontrado();
    }
    return u.id;
  }

  private async agregarEnTransaccion(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    c: { id: string; empresa_id: string },
    dto: AsistenteDto,
    ahora: Date,
  ): Promise<void> {
    const usuarioId = await this.trabajadorDePlanilla(tx, alcance, c.empresa_id, dto);
    const ya = await tx.charlaAsistente.findUnique({
      where: { charla_id_usuario_id: { charla_id: c.id, usuario_id: usuarioId } },
      select: { id: true },
    });
    if (ya !== null) throw conflicto(MENSAJES_PANEL.asistenteRepetido);
    await tx.charlaAsistente.create({
      data: {
        charla_id: c.id,
        usuario_id: usuarioId,
        registrado_por: alcance.usuario_id,
        registrado_en: ahora,
      },
    });
  }

  /** POST /charlas (RN-ACT-12): crea la charla abierta, con asistentes opcionales. */
  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearCharlaDto,
    ip: string | null,
  ): Promise<CharlaRespuesta> {
    const empresaId = alcance.empresa_id;
    if (empresaId === null) throw sinPermiso();
    const ahora = new Date();
    const fecha = new Date(dto.fecha);
    const tema = dto.tema.trim().replace(/\s+/g, ' ');
    const capacitador = dto.capacitador.trim().replace(/\s+/g, ' ');
    if (tema.length < 2) {
      throw errorValidacion([
        { campo: 'tema', codigo: 'RN-ACT-12', mensaje: MENSAJES_PANEL.temaCharla },
      ]);
    }
    if (capacitador.length < 2) {
      throw errorValidacion([
        { campo: 'capacitador', codigo: 'RN-ACT-12', mensaje: MENSAJES_PANEL.capacitadorCharla },
      ]);
    }
    return this.bd.conAlcance(alcance, async (tx) => {
      // RN-ORG-09: los asistentes salen de la planilla SCTR, que no existe en un plan de salud.
      await exigirSeguros(tx, { empresas: [empresaId] });
      let sedeId = dto.sede_id?.toLowerCase() ?? null;
      if (alcance.alcance === 'sede') {
        if (sedeId === null && alcance.sedes.length === 1) sedeId = alcance.sedes[0] ?? null;
        if (sedeId === null) {
          throw errorValidacion([
            { campo: 'sede_id', codigo: 'RN-SEG-08', mensaje: 'Elige la sede de la charla.' },
          ]);
        }
        if (!alcance.sedes.includes(sedeId)) throw noEncontrado();
      }
      if (sedeId !== null) {
        const sede = await tx.sede.findFirst({
          where: { id: sedeId, empresa_id: empresaId, eliminado_en: null },
          select: { id: true },
        });
        if (sede === null) throw noEncontrado();
      }
      const curso = await tx.curso.findFirst({
        where: {
          id: dto.curso_id,
          estado: 'publicado',
          ...(await cursosDeLaEmpresa(tx, empresaId)),
        },
        select: { id: true },
      });
      if (curso === null) {
        throw errorValidacion([
          { campo: 'curso_id', codigo: 'RN-ACT-12', mensaje: 'Elige un curso publicado.' },
        ]);
      }
      const c = await tx.charla.create({
        data: {
          empresa_id: empresaId,
          sede_id: sedeId,
          curso_id: curso.id,
          responsable_id: alcance.usuario_id,
          fecha,
          duracion_min: dto.duracion_min,
          tipo: dto.tipo,
          tema,
          capacitador,
          estado: 'abierta',
        },
        select: { id: true, empresa_id: true },
      });
      for (const a of dto.asistentes ?? [])
        await this.agregarEnTransaccion(tx, alcance, c, a, ahora);
      await registrarAuditoria(tx, {
        accion: 'charla.crear',
        entidad: 'charla',
        entidad_id: c.id,
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        despues: {
          curso_id: curso.id,
          sede_id: sedeId,
          tipo: dto.tipo,
          tema,
          duracion_min: dto.duracion_min,
        },
        ip,
      });
      return this.respuesta(await this.leer(tx, alcance, c.id));
    });
  }

  /** GET /charlas: las del alcance, más recientes primero (supuesto de HU-A14, pregunta en #78). */
  async listar(alcance: AlcanceSolicitud, estado: string | undefined): Promise<CharlaRespuesta[]> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const filas = await tx.charla.findMany({
        where: {
          ...filtroDeAlcance(alcance),
          ...(estado === undefined ? {} : { estado: estado as 'abierta' | 'cerrada' | 'anulada' }),
        },
        select: SELECCION_CHARLA,
        orderBy: { fecha: 'desc' },
        take: 100,
      });
      return filas.map((c) => this.respuesta(c));
    });
  }

  async detalle(alcance: AlcanceSolicitud, id: string): Promise<CharlaRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) =>
      this.respuesta(await this.leer(tx, alcance, id)),
    );
  }

  /** POST /charlas/{id}/asistentes (RN-ACT-12): solo en una charla abierta. */
  async agregar(
    alcance: AlcanceSolicitud,
    id: string,
    dto: AsistenteDto,
  ): Promise<CharlaRespuesta> {
    const ahora = new Date();
    return this.bd.conAlcance(alcance, async (tx) => {
      const c = await this.leer(tx, alcance, id, true);
      if (c.estado !== 'abierta') throw transicionInvalida(MENSAJES_PANEL.charlaNoAbierta);
      await this.agregarEnTransaccion(tx, alcance, c, dto, ahora);
      return this.respuesta(await this.leer(tx, alcance, id));
    });
  }

  /** DELETE /charlas/{id}/asistentes (RN-ACT-12): quita a un asistente de una charla abierta. */
  async quitar(alcance: AlcanceSolicitud, id: string, dto: AsistenteDto): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const c = await this.leer(tx, alcance, id, true);
      if (c.estado !== 'abierta') throw transicionInvalida(MENSAJES_PANEL.charlaNoAbierta);
      const doc = normalizarDocumento(dto.tipo_documento, dto.nro_documento);
      const fila = doc.ok
        ? c.asistentes.find(
            (a) =>
              a.usuario.tipo_documento === dto.tipo_documento &&
              a.usuario.nro_documento === doc.valor,
          )
        : undefined;
      if (fila === undefined) throw noEncontrado();
      await tx.charlaAsistente.delete({
        where: { charla_id_usuario_id: { charla_id: c.id, usuario_id: fila.usuario_id } },
      });
    });
  }

  /**
   * POST /charlas/{id}/cerrar (08: abierta → cerrada con al menos un asistente). La lista firmada no
   * es obligatoria (P-119 #218). Recalcula el % y el sello al instante (CP-ACT-14).
   */
  async cerrar(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<CierreCharlaRespuesta> {
    const ahora = new Date();
    const charla = await this.bd.conAlcance(alcance, async (tx) => {
      const c = await this.leer(tx, alcance, id, true);
      if (!transicionCharlaValida(c.estado, 'cerrada')) {
        throw transicionInvalida(MENSAJES_PANEL.charlaNoAbierta);
      }
      if (c.asistentes.length === 0) {
        throw errorValidacion([
          { campo: 'asistentes', codigo: 'RN-ACT-12', mensaje: MENSAJES_PANEL.charlaSinAsistentes },
        ]);
      }
      await tx.charla.update({
        where: { id: c.id },
        data: { estado: 'cerrada', cerrada_en: ahora },
      });
      await registrarAuditoria(tx, {
        accion: 'charla.cerrar',
        entidad: 'charla',
        entidad_id: c.id,
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        antes: { estado: c.estado },
        despues: { estado: 'cerrada', asistentes: c.asistentes.length },
        ip,
      });
      return this.leer(tx, alcance, c.id);
    });
    const sello = await this.panel.recalcularSinFallar(charla.empresa_id);
    return {
      charla: this.respuesta(charla),
      porcentaje: sello?.porcentaje ?? null,
      sello: sello?.estado ?? null,
      sello_otorgado_ahora: sello?.transicion === 'otorgado',
    };
  }

  /** POST /charlas/{id}/anular (08: abierta → anulada; supuesto 2 de P-125 #225). */
  async anular(alcance: AlcanceSolicitud, id: string, ip: string | null): Promise<CharlaRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const c = await this.leer(tx, alcance, id, true);
      if (!transicionCharlaValida(c.estado, 'anulada')) {
        throw transicionInvalida(MENSAJES_PANEL.charlaNoAbierta);
      }
      await tx.charla.update({ where: { id: c.id }, data: { estado: 'anulada' } });
      await registrarAuditoria(tx, {
        accion: 'charla.anular',
        entidad: 'charla',
        entidad_id: c.id,
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        antes: { estado: c.estado },
        despues: { estado: 'anulada' },
        ip,
      });
      return this.respuesta(await this.leer(tx, alcance, c.id));
    });
  }

  /**
   * POST /charlas/{id}/lista-firmada (P-119 #218): PDF o foto JPG o PNG de hasta 10 MB, por su
   * contenido real, al almacenamiento privado. Reemplaza la anterior. No en una charla anulada.
   */
  async adjuntarLista(
    alcance: AlcanceSolicitud,
    id: string,
    archivo: { buffer: Buffer; size: number } | undefined,
    ip: string | null,
  ): Promise<CharlaRespuesta> {
    if (archivo === undefined || archivo.size === 0) {
      throw errorValidacion([
        { campo: 'archivo', codigo: 'RN-ACT-12', mensaje: MENSAJES_PANEL.listaFirmadaTipo },
      ]);
    }
    // RN-ACT-12 (P-150 #303): 10 MB; en Vercel, 4,5 MB hasta la subida directa a Blob (#98).
    const limite = limiteListaFirmada(this.config.VERCEL !== undefined);
    if (archivo.size > limite.bytes) {
      throw new ErrorApi('ARCHIVO_GRANDE', limite.mensaje, HttpStatus.PAYLOAD_TOO_LARGE);
    }
    const tipo = tipoReal(archivo.buffer);
    if (tipo === null) {
      throw errorValidacion([
        { campo: 'archivo', codigo: 'RN-ACT-12', mensaje: MENSAJES_PANEL.listaFirmadaTipo },
      ]);
    }
    const previa = await this.bd.conAlcance(alcance, async (tx) => this.leer(tx, alcance, id));
    if (previa.estado === 'anulada') throw transicionInvalida(MENSAJES_PANEL.charlaAnulada);
    const clave = `empresas/${previa.empresa_id}/charlas/${previa.id}/lista-firmada-${Date.now()}.${EXTENSION[tipo]}`;
    await this.almacen.guardar(clave, archivo.buffer, tipo);
    return this.bd.conAlcance(alcance, async (tx) => {
      const c = await this.leer(tx, alcance, id, true);
      if (c.estado === 'anulada') throw transicionInvalida(MENSAJES_PANEL.charlaAnulada);
      await tx.charla.update({ where: { id: c.id }, data: { lista_firmada_key: clave } });
      await registrarAuditoria(tx, {
        accion: 'charla.lista_firmada',
        entidad: 'charla',
        entidad_id: c.id,
        usuario_id: alcance.usuario_id,
        empresa_id: c.empresa_id,
        antes: { lista_firmada_key: c.lista_firmada_key },
        despues: { lista_firmada_key: clave, tipo, bytes: archivo.size },
        ip,
      });
      return this.respuesta(await this.leer(tx, alcance, c.id));
    });
  }

  /** GET /charlas/{id}/lista-firmada: descarga la lista firmada (404 si no tiene). */
  async descargarLista(
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<{ contenido: Buffer; tipo: string; nombre: string }> {
    const c = await this.bd.conAlcance(alcance, async (tx) => this.leer(tx, alcance, id));
    if (c.lista_firmada_key === null) throw noEncontrado();
    const contenido = await this.almacen.leer(c.lista_firmada_key);
    if (contenido === null) throw noEncontrado();
    const ext = c.lista_firmada_key.split('.').pop() ?? 'pdf';
    const tipo = Object.entries(EXTENSION).find(([, e]) => e === ext)?.[0] ?? 'application/pdf';
    return { contenido, tipo, nombre: `lista-firmada-${c.id.slice(0, 8)}.${ext}` };
  }

  /** GET /charlas/{id}/lista-asistencia: hoja para firmar con los datos de la charla (P-119 #218). */
  async listaAsistencia(
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<{ contenido: Buffer; nombre: string }> {
    const datos = await this.bd.conAlcance(alcance, async (tx) => {
      const c = await this.leer(tx, alcance, id);
      const empresa = await tx.empresa.findUniqueOrThrow({
        where: { id: c.empresa_id },
        select: { razon_social: true, ruc: true, aseguradora: { select: { clave: true } } },
      });
      return { c, empresa };
    });
    const r = this.respuesta(datos.c);
    const contenido = await pdfListaAsistencia({
      empresa: datos.empresa.razon_social,
      ruc: datos.empresa.ruc ?? '',
      marca: datos.empresa.aseguradora.clave,
      charla: r,
      asistentes: datos.c.asistentes.map((a) => ({
        nombre: nombreCompleto(a.usuario),
        documento: `${a.usuario.tipo_documento.toUpperCase()} ${a.usuario.nro_documento}`,
        cargo: a.usuario.puesto?.nombre ?? null,
      })),
    });
    return { contenido, nombre: `lista-asistencia-${r.id.slice(0, 8)}.pdf` };
  }
}

function asistente(a: FilaCharla['asistentes'][number]): AsistenteRespuesta {
  return {
    usuario_id: a.usuario_id,
    nombre: nombreCompleto(a.usuario),
    tipo_documento: a.usuario.tipo_documento,
    nro_documento: a.usuario.nro_documento,
    cargo: a.usuario.puesto?.nombre ?? null,
    registrado_en: a.registrado_en.toISOString(),
  };
}
