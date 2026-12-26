import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { IsOptional, IsUUID } from 'class-validator';

const UUID_VALIDO = { message: 'Debe ser un identificador válido.' };

export class RevisarPlanillaDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo superadmin, si hay más de una aseguradora activa. La del admin de aseguradora sale de su sesión.',
  })
  @IsOptional()
  @IsUUID('all', UUID_VALIDO)
  aseguradora_id?: string;
}

export class ConfirmarPlanillaDto extends RevisarPlanillaDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Uno por revisión: repetir la confirmación con el mismo valor no carga dos veces.',
  })
  @IsUUID('all', UUID_VALIDO)
  confirmacion_id: string;
}

export class FilaObservadaRespuesta {
  @ApiProperty({ description: 'Número de fila en la hoja Usuarios.' }) fila: number;
  @ApiProperty() nro_documento: string;
  @ApiProperty() mensaje: string;
}

class PolizaRevisada {
  @ApiProperty() numero: string;
  @ApiProperty({ format: 'date' }) vigencia_desde: string;
  @ApiProperty({ format: 'date' }) vigencia_hasta: string;
  @ApiProperty() nueva: boolean;
  @ApiProperty() vencida: boolean;
}

class ClienteRevisado {
  @ApiProperty() ruc: string;
  @ApiProperty() razon_social: string;
  @ApiProperty() rubro: string;
  @ApiProperty() nuevo: boolean;
  @ApiProperty({ type: PolizaRevisada }) poliza: PolizaRevisada;
  @ApiProperty({
    enum: ['se_invita', 'ya_tiene', 'sin_admin'],
    description:
      'se_invita: recibe la invitación y el Kit de arranque; ya_tiene: el del archivo no se usa; sin_admin: la empresa queda sin admin.',
  })
  admin: 'se_invita' | 'ya_tiene' | 'sin_admin';
  @ApiProperty({ type: String, nullable: true, description: 'Correo del admin que se invita.' })
  admin_correo: string | null;
}

class UsuariosRevisados {
  @ApiProperty() total: number;
  @ApiProperty() nuevos: number;
  @ApiProperty() actualizados: number;
  @ApiProperty() con_error: number;
  @ApiProperty() con_aviso: number;
  @ApiProperty({ description: 'Nuevos con correo: recibirán su invitación.' }) invitaciones: number;
}

export class RevisionPlanillaRespuesta {
  @ApiProperty({ type: ClienteRevisado }) cliente: ClienteRevisado;
  @ApiProperty({ type: UsuariosRevisados }) usuarios: UsuariosRevisados;
  @ApiProperty({ type: [FilaObservadaRespuesta], description: 'Las primeras 100.' })
  errores: FilaObservadaRespuesta[];
  @ApiProperty({ type: [FilaObservadaRespuesta], description: 'Las primeras 100.' })
  avisos: FilaObservadaRespuesta[];
  @ApiProperty() puede_confirmar: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Por qué no se puede confirmar.' })
  motivo: string | null;
}

export class CargaPlanillaRespuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ['procesando', 'terminada'] }) estado: 'procesando' | 'terminada';
  @ApiProperty({ format: 'uuid' }) empresa_id: string;
  @ApiProperty() razon_social: string;
  @ApiProperty() cliente_nuevo: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Por qué quedó sin admin, si pasó.' })
  admin_mensaje: string | null;
  @ApiProperty() total: number;
  @ApiProperty() procesados: number;
  @ApiProperty() nuevos: number;
  @ApiProperty() actualizados: number;
  @ApiProperty() con_error: number;
  @ApiProperty() con_aviso: number;
  @ApiProperty({ type: String, nullable: true, description: 'URL firmada del Excel (15 min).' })
  url_errores: string | null;
}
