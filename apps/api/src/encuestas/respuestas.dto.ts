import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { COMENTARIO_ENCUESTA_MAX, TIPOS_RESPUESTA } from '@novit/reglas';
import { Allow } from 'class-validator';

/**
 * DTO de la encuesta del trabajador (07 §10, HU-T07 #84): GET · POST /e/{token} y
 * /me/encuestas. RN-ENC-08 la aplica @novit/reglas en el servicio con todos los errores por campo
 * (P-148 #294): aquí solo se fija la forma del cuerpo.
 */

export class ValorRespuestaDto {
  @ApiProperty({ format: 'uuid' })
  @Allow()
  pregunta_id: unknown;

  @ApiProperty({
    type: Number,
    description: 'Estrellas 1–5, caritas 1–3 (😞 😐 😀) o NPS 0–10 (RN-ENC-08).',
    example: 5,
  })
  @Allow()
  valor: unknown;
}

export class ResponderEncuestaDto {
  @ApiProperty({
    type: [ValorRespuestaDto],
    description: 'Una por cada pregunta de la encuesta; todas son obligatorias (RN-ENC-08).',
  })
  @Allow()
  respuestas: unknown;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: COMENTARIO_ENCUESTA_MAX,
    description: 'Comentario libre final, opcional (RN-ENC-03, RN-ENC-08).',
  })
  @Allow()
  comentario?: unknown;
}

export class PreguntaParaResponder {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() texto: string;
  @ApiProperty({ enum: TIPOS_RESPUESTA }) tipo_respuesta: string;
  @ApiProperty({ description: 'Categoría de evaluación (RN-ENC-01).' }) categoria: string;
}

class CursoDeEncuesta {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() titulo: string;
}

class EmpresaDeEncuesta {
  @ApiProperty() razon_social: string;
  @ApiProperty({ nullable: true, type: String }) nombre_portal: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'URL firmada de 15 minutos del logo de la empresa (RN-ORG-07, P-117).',
  })
  logo_url: string | null;
}

/** La encuesta lista para responder: nunca respuestas ni datos de otros trabajadores (RN-ENC-11). */
export class EncuestaParaResponder {
  @ApiProperty({ format: 'uuid' }) envio_id: string;
  @ApiProperty({ description: 'Primer nombre del trabajador, para el saludo.' }) nombre: string;
  @ApiProperty({ type: CursoDeEncuesta }) curso: CursoDeEncuesta;
  @ApiProperty({ type: EmpresaDeEncuesta }) empresa: EmpresaDeEncuesta;
  @ApiProperty({ example: 'feseguros', description: 'Marca con la que se muestra (RN-ORG-07).' })
  marca: string;
  @ApiProperty({ format: 'date-time' }) expira_en: string;
  @ApiProperty({ type: [PreguntaParaResponder] }) preguntas: PreguntaParaResponder[];
}

export class EncuestaRespondida {
  @ApiProperty({ format: 'uuid' }) envio_id: string;
  @ApiProperty({ enum: ['respondido'] }) estado: 'respondido';
  @ApiProperty({ enum: ['enlace', 'plataforma'] }) canal_respuesta: 'enlace' | 'plataforma';
  @ApiProperty({ format: 'date-time' }) respondido_en: string;
  @ApiProperty({
    type: CursoDeEncuesta,
    description: 'Para ofrecer la reseña pública del curso, independiente de la encuesta.',
  })
  curso: CursoDeEncuesta;
}

export class EncuestaPendiente {
  @ApiProperty({ format: 'uuid' }) envio_id: string;
  @ApiProperty({ type: CursoDeEncuesta }) curso: CursoDeEncuesta;
  @ApiProperty({ format: 'date-time' }) expira_en: string;
  @ApiProperty({ description: 'Cantidad de preguntas, para «Responde N preguntas rápidas».' })
  preguntas: number;
}

export class ListaEncuestasPendientes {
  @ApiProperty({ type: [EncuestaPendiente] }) datos: EncuestaPendiente[];
}
