import { ApiProperty } from '@nestjs/swagger';

const ESTADOS_CERTIFICADO = ['vigente', 'por_vencer', 'vencido', 'revocado'] as const;

export class EstadoCertificadoRespuesta {
  @ApiProperty({ enum: ESTADOS_CERTIFICADO, description: 'RN-CER-04; revocado: RN-CER-06.' })
  codigo: string;
  @ApiProperty({ example: 'Por vencer' }) etiqueta: string;
}

export class CursoDeCertificadoRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'SST' }) codigo: string;
  @ApiProperty({ example: 'Seguridad y Salud en el Trabajo (SST)' }) titulo: string;
}

export class RecertificacionDeCertificadoRespuesta {
  @ApiProperty({ format: 'uuid', description: 'Matrícula de recertificación (RN-CER-05).' })
  matricula_id: string;
  @ApiProperty({ format: 'uuid' }) curso_id: string;
  @ApiProperty({ example: 'no_iniciado' }) estado: string;
}

/** Fila de Mis certificados (P-103 #201, punto 6; P-97 #195, punto 6). */
export class CertificadoPropioRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'FS-SST-2026-7KQ2M9XA', description: 'RN-CER-03.' }) codigo: string;
  @ApiProperty({ type: EstadoCertificadoRespuesta }) estado: EstadoCertificadoRespuesta;
  @ApiProperty({ type: CursoDeCertificadoRespuesta }) curso: CursoDeCertificadoRespuesta;
  @ApiProperty({ example: 16.0 }) nota: number;
  @ApiProperty({ type: String, format: 'date', example: '2026-12-10' }) emitido_en: string;
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-12-10',
    description: 'Null si está revocado: no muestra vigencia (P-97).',
  })
  vence_en: string | null;
  @ApiProperty({ description: '«Descargar PDF»: false si está revocado (P-97).' })
  descargable: boolean;
  @ApiProperty({
    example: '/verificar/FS-SST-2026-7KQ2M9XA',
    description: 'Ruta de la verificación pública en el portal («Copiar enlace de verificación»).',
  })
  enlace_verificacion: string;
  @ApiProperty({ type: RecertificacionDeCertificadoRespuesta, nullable: true })
  recertificacion: RecertificacionDeCertificadoRespuesta | null;
}

export class ListaCertificadosPropiosRespuesta {
  @ApiProperty({ type: [CertificadoPropioRespuesta] }) datos: CertificadoPropioRespuesta[];
  @ApiProperty() total: number;
}

/**
 * Verificación pública (RN-CER-01): nombre, curso, fecha y vigencia; nunca el documento, la empresa,
 * la nota ni los ids.
 */
export class VerificacionRespuesta {
  @ApiProperty({ example: 'FS-SST-2026-7KQ2M9XA' }) codigo: string;
  @ApiProperty({ type: EstadoCertificadoRespuesta }) estado: EstadoCertificadoRespuesta;
  @ApiProperty({ example: 'Norma Quispe Huamán' }) trabajador: string;
  @ApiProperty({ example: 'Seguridad y Salud en el Trabajo (SST)' }) curso: string;
  @ApiProperty({ type: String, format: 'date', example: '2026-12-10' }) emitido_en: string;
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Null si está revocado: se muestra «Revocado» sin vigencia (P-97).',
  })
  vence_en: string | null;
  @ApiProperty({ example: 'feseguros', description: 'Marca que lo emitió (T-172).' }) marca: string;
}
