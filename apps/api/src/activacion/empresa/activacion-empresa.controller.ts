import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { registrarAuditoria } from '@novit/db';
import { alcanceParaPermiso, enlaceConCanal } from '@novit/reglas';
import type { Response } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { TIPO_XLSX } from '../../certificacion/calificaciones/excel-calificaciones.js';
import { IdPipe } from '../../comun/id-pipe.js';
import { qrPng } from '../../integraciones/emifast/enlace-emifast.js';
import { AlcanceActual, RequierePermiso } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud, SolicitudConSesion } from '../../seguridad/sesion.js';
import {
  EmpresaActivacionDto,
  FiltroSolicitudesDto,
  FiltroTrabajadoresActivacionDto,
  KitDto,
  KitRespuesta,
  ListaSolicitudesRespuesta,
  ListaTrabajadoresActivacionRespuesta,
  RechazarSolicitudDto,
  ReenvioEnlaceRespuesta,
  ReporteCumplimientoDto,
  ResumenActivacionRespuesta,
  SolicitudResueltaRespuesta,
} from './activacion-empresa.dto.js';
import { ActivacionEmpresaService } from './activacion-empresa.service.js';
import { datosCumplimiento, excelCumplimiento, pdfCumplimiento } from './cumplimiento.js';
import { resolverAlcancePanel } from './panel-activacion.js';
import { pdfKitArranque } from './pdf-kit.js';
import { exigirSeguros } from '../../marcas/solo-seguros.js';

const archivo = (
  res: Response,
  contenido: Buffer,
  tipo: string,
  nombre: string,
): StreamableFile => {
  res.setHeader('Cache-Control', 'private, no-store');
  return new StreamableFile(contenido, {
    type: tipo,
    disposition: `attachment; filename="${nombre}"`,
    length: contenido.length,
  });
};

const slug = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'empresa';

/**
 * Panel «Activación» de la empresa (07 §14; HU-A14 #78). El supervisor ve su sede; el admin de
 * empresa, su empresa; AA y SA eligen la empresa con `empresa_id` (RN-SEG-08).
 */
@ApiTags('activación')
@Controller('activacion')
export class ActivacionEmpresaController {
  constructor(private readonly servicio: ActivacionEmpresaService) {}

  @Get('resumen')
  @RequierePermiso('activacion.ver')
  @ApiOperation({
    summary:
      'Resumen: % de activación (RN-ACT-13), sello (RN-ACT-14), embudo «Del SCTR al certificado», canales, solicitudes por revisar y recordatorio para copiar (RN-ACT-15).',
  })
  @ApiOkResponse({ type: ResumenActivacionRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: AA y SA deben indicar empresa_id.' })
  resumen(@AlcanceActual() alcance: AlcanceSolicitud, @Query() q: EmpresaActivacionDto) {
    return this.servicio.resumen(alcance, q.empresa_id);
  }

  @Get('trabajadores')
  @RequierePermiso('activacion.ver')
  @ApiOperation({
    summary:
      'Planilla vigente con el estado de activación de cada trabajador; buscador por nombre o documento y filtros por estado, sede y canal (RN-ACT-13, RN-SEG-08).',
  })
  @ApiOkResponse({ type: ListaTrabajadoresActivacionRespuesta })
  trabajadores(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: FiltroTrabajadoresActivacionDto,
  ) {
    return this.servicio.trabajadores(alcance, q);
  }

  @Post('trabajadores/:usuario_id/desbloquear')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('activacion.desbloquear')
  @ApiOperation({
    summary:
      'Quita el bloqueo de la activación (3 intentos fallidos, 30 minutos) y devuelve 3 intentos. Queda en la auditoría (RN-ACT-04, CP-ACT-30).',
  })
  @ApiNoContentResponse({ description: 'Desbloqueada.' })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: la activación no está bloqueada.' })
  @ApiNotFoundResponse({
    description: 'NO_ENCONTRADO: trabajador fuera del alcance o sin activación.',
  })
  async desbloquear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('usuario_id', IdPipe) id: string,
    @Req() req: SolicitudConSesion,
  ): Promise<void> {
    await this.servicio.desbloquear(alcance, id, ipDeSolicitud(req));
  }

  @Post('trabajadores/:usuario_id/reenviar-enlace')
  @RequierePermiso('activacion.reenviar_enlace')
  @ApiOperation({
    summary:
      'Devuelve el enlace de activación para copiarlo y, si el trabajador tiene correo, se lo envía por correo (nunca por WhatsApp, RN-ACT-06). Al aprobado por solicitud le envía un enlace personal nuevo de 7 días (RN-ACT-15, decisión #111).',
  })
  @ApiOkResponse({ type: ReenvioEnlaceRespuesta })
  @ApiConflictResponse({ description: 'CONFLICTO: el trabajador ya activó su cuenta.' })
  @ApiTooManyRequestsResponse({ description: 'LIMITE: más de 3 envíos en una hora.' })
  reenviar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('usuario_id', IdPipe) id: string,
    @Req() req: SolicitudConSesion,
  ) {
    return this.servicio.reenviarEnlace(alcance, id, ipDeSolicitud(req));
  }

  @Get('solicitudes')
  @RequierePermiso('activacion.ver')
  @ApiOperation({
    summary:
      'Solicitudes de acceso de personas fuera de la planilla, pendientes primero (RN-ACT-09). El supervisor ve las de su sede; `puede_resolver` dice si puede aprobarlas (decisión #58).',
  })
  @ApiOkResponse({ type: ListaSolicitudesRespuesta })
  solicitudes(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: FiltroSolicitudesDto,
    @Req() req: SolicitudConSesion,
  ) {
    const puede = alcanceParaPermiso(req.sesion?.roles ?? [], 'activacion.aprobar') !== null;
    return this.servicio.solicitudes(alcance, q, puede);
  }

  @Post('solicitudes/:id/aprobar')
  @RequierePermiso('activacion.aprobar')
  @ApiOperation({
    summary:
      'Aprueba: crea al trabajador pre-matriculado con rol trabajador, lo matricula en el curso base, marca la inclusión SCTR pendiente y le envía por correo su enlace de 7 días (RN-ACT-10, CP-ACT-11).',
  })
  @ApiOkResponse({ type: SolicitudResueltaRespuesta })
  @ApiConflictResponse({
    description:
      'TRANSICION_INVALIDA: ya resuelta o vencida (7 días, CP-ACT-31). CORREO_LIMITE: el correo ya está en 2 cuentas. CONFLICTO: el documento ya tiene cuenta.',
  })
  aprobar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: SolicitudConSesion,
  ) {
    return this.servicio.aprobar(alcance, id, ipDeSolicitud(req));
  }

  @Post('solicitudes/:id/rechazar')
  @RequierePermiso('activacion.aprobar')
  @ApiOperation({
    summary: 'Rechaza con motivo opcional y avisa a la persona por correo (RN-ACT-10).',
  })
  @ApiOkResponse({ type: SolicitudResueltaRespuesta })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: ya resuelta o vencida.' })
  rechazar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: RechazarSolicitudDto,
    @Req() req: SolicitudConSesion,
  ) {
    return this.servicio.rechazar(alcance, id, dto.motivo, ipDeSolicitud(req));
  }

  @Get('kit')
  @RequierePermiso('activacion.kit')
  @ApiOperation({
    summary:
      'Kit de arranque: mensaje para compartir, enlace y QR (json), afiche A4 con la guía (PDF) o el QR de la constancia (PNG) (RN-ACT-16).',
  })
  @ApiProduces('application/json', 'application/pdf', 'image/png')
  @ApiOkResponse({ type: KitRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: la empresa aún no tiene enlace.' })
  async kit(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: KitDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<KitRespuesta | StreamableFile> {
    const formato = q.formato ?? 'json';
    if (formato === 'json') return this.servicio.kit(alcance, q.empresa_id);
    const d = await this.servicio.datosKit(alcance, q.empresa_id);
    if (formato === 'qr') {
      const png = await qrPng(enlaceConCanal(d.enlace.url, 'qr_constancia'));
      return archivo(res, png, 'image/png', `qr-${d.enlace.codigo.toLowerCase()}.png`);
    }
    const pdf = await pdfKitArranque({
      empresa: d.empresa.nombre,
      codigo: d.enlace.codigo,
      poliza: d.poliza?.numero ?? null,
      trabajadores: d.trabajadores,
      curso: d.empresa.curso_base,
      marca: d.marca,
      enlace: enlaceConCanal(d.enlace.url, 'enlace_empresa'),
      qrPng: await qrPng(enlaceConCanal(d.enlace.url, 'afiche')),
    });
    return archivo(
      res,
      pdf.contenido,
      'application/pdf',
      `kit-arranque-${d.enlace.codigo.toLowerCase()}.pdf`,
    );
  }
}

/** GET /reportes/cumplimiento-sunafil (07 §15; RN-ACT-14, RN-REP-03; HU-A14 #78). */
@ApiTags('reportes')
@Controller('reportes')
export class CumplimientoController {
  constructor(@Inject(BaseDatos) private readonly bd: BaseDatos) {}

  @Get('cumplimiento-sunafil')
  @RequierePermiso('reporte.exportar')
  @ApiOperation({
    summary:
      'Reporte de cumplimiento SST (registro de capacitaciones de la Ley 29783) en PDF o Excel. Se descarga siempre; el sello solo si está otorgado, con la aclaración de que no es una certificación de SUNAFIL. Cada charla con tipo, tema, fecha, horas, capacitador, responsable y asistentes; sin lista firmada, marcada «Sin lista firmada» (P-119).',
  })
  @ApiProduces('application/pdf', TIPO_XLSX)
  @ApiOkResponse({ description: 'El archivo.' })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION: AA y SA deben indicar empresa_id.' })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance.' })
  async cumplimiento(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: ReporteCumplimientoDto,
    @Req() req: SolicitudConSesion,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const ahora = new Date();
    const formato = q.formato ?? 'pdf';
    const d = await this.bd.conAlcance(alcance, async (tx) => {
      const panel = await resolverAlcancePanel(tx, alcance, q.empresa_id);
      await exigirSeguros(tx, { empresas: [panel.empresaId] });
      const datos = await datosCumplimiento(tx, panel, alcance.usuario_id, ahora);
      await registrarAuditoria(tx, {
        accion: 'reporte.cumplimiento',
        entidad: 'empresa',
        entidad_id: panel.empresaId,
        usuario_id: alcance.usuario_id,
        empresa_id: panel.empresaId,
        despues: { formato },
        ip: ipDeSolicitud(req),
      });
      return datos;
    });
    const nombre = `cumplimiento-sst-${slug(d.empresa.razon_social)}`;
    if (formato === 'xlsx')
      return archivo(res, await excelCumplimiento(d), TIPO_XLSX, `${nombre}.xlsx`);
    return archivo(res, (await pdfCumplimiento(d)).contenido, 'application/pdf', `${nombre}.pdf`);
  }
}
