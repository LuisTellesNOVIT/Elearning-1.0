import { ApiProperty } from '@nestjs/swagger';
import { TIPOS_ASEGURADORA } from '@novit/reglas';

export class MarcaResumenRespuesta {
  @ApiProperty({ example: 'feseguros' }) clave: string;
  @ApiProperty() razon_social: string;
  @ApiProperty() nombre_portal: string;
}

export class MarcaRespuesta extends MarcaResumenRespuesta {
  @ApiProperty({ enum: TIPOS_ASEGURADORA }) tipo: string;
  @ApiProperty({ nullable: true, type: String }) whatsapp_soporte: string | null;
}

export class MarcaDeRegistroRespuesta {
  @ApiProperty({ nullable: true, type: String, example: 'feseguros' }) clave: string | null;
}
