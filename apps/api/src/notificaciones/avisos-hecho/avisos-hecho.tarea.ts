import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { SERVICIO_COLAS, type ServicioColas } from '../../infraestructura/colas/servicio-colas.js';
import { AvisosHechoService } from './avisos-hecho.service.js';

/** Tema (nombre lógico) de los avisos por hecho (T-135 #562). Consumidor en consumidores-vercel.ts. */
export const TEMA_AVISOS_HECHO = 'avisos-hecho';

/** Personas o matrículas por mensaje: una asignación a toda una sede se reparte en varios. */
export const AVISOS_POR_MENSAJE = 100;

/** Hecho ya confirmado que avisa. Solo ids y cantidades: los datos se leen al procesar. */
export type HechoAviso =
  | { hecho: 'cuenta_activada'; usuario_id: string }
  | { hecho: 'ruta_asignada'; asignacion_id: string; usuario_ids: string[] }
  | { hecho: 'curso_aprobado'; matricula_ids: string[] }
  | { hecho: 'sin_intentos'; matricula_ids: string[] }
  | {
      hecho: 'importacion_terminada';
      importacion_id: string;
      usuario_id: string;
      correctos: number;
      errores: number;
    }
  | {
      hecho: 'importacion_fallida';
      importacion_id: string;
      usuario_id: string;
      archivo: string;
    };

const enTramos = (ids: readonly string[]): string[][] => {
  const unicos = [...new Set(ids)];
  const tramos: string[][] = [];
  for (let i = 0; i < unicos.length; i += AVISOS_POR_MENSAJE) {
    tramos.push(unicos.slice(i, i + AVISOS_POR_MENSAJE));
  }
  return tramos;
};

/**
 * Anota en la cola un hecho para avisarlo (T-135 #562). Se llama después de confirmar la transacción
 * y nunca hace fallar la acción de la persona: si la cola no responde, queda en el registro. Solo
 * avisa lo que ocurre desde que existe este código: nada recorre lo anterior.
 */
@Injectable()
export class AvisosPorHecho {
  private readonly logger = new Logger('AvisosPorHecho');

  constructor(@Inject(SERVICIO_COLAS) private readonly colas: ServicioColas) {}

  /** `bienvenida`: la persona activó su cuenta por el QR, su enlace o su invitación. */
  async cuentaActivada(usuarioId: string): Promise<void> {
    await this.encolar({ hecho: 'cuenta_activada', usuario_id: usuarioId });
  }

  /** `ruta_asignada`: a quienes una asignación les dio la ruta (MatriculaRutasService). */
  async rutaAsignada(asignacionId: string, usuarioIds: readonly string[]): Promise<void> {
    for (const usuario_ids of enTramos(usuarioIds)) {
      await this.encolar({ hecho: 'ruta_asignada', asignacion_id: asignacionId, usuario_ids });
    }
  }

  /** `curso_aprobado` y `ruta_completada`: matrículas aprobadas que ya tienen su certificado. */
  async cursosAprobados(matriculaIds: readonly string[]): Promise<void> {
    for (const matricula_ids of enTramos(matriculaIds)) {
      await this.encolar({ hecho: 'curso_aprobado', matricula_ids });
    }
  }

  /** `supervisor_sin_intentos` y `empresa_sin_intentos`: matrículas que quedaron desaprobadas. */
  async sinIntentos(matriculaIds: readonly string[]): Promise<void> {
    for (const matricula_ids of enTramos(matriculaIds)) {
      await this.encolar({ hecho: 'sin_intentos', matricula_ids });
    }
  }

  /** `importacion_lista`: a quien subió el Excel de trabajadores. */
  async importacionTerminada(d: {
    importacion_id: string;
    usuario_id: string;
    correctos: number;
    errores: number;
  }): Promise<void> {
    await this.encolar({ hecho: 'importacion_terminada', ...d });
  }

  /** `importacion_fallida` (T-143 #575): a quien subió el Excel, si la carga se detuvo por un error. */
  async importacionFallida(d: {
    importacion_id: string;
    usuario_id: string;
    archivo: string;
  }): Promise<void> {
    await this.encolar({ hecho: 'importacion_fallida', ...d });
  }

  private async encolar(carga: HechoAviso): Promise<void> {
    try {
      // Sin clave en la cola: que un aviso no se repita lo asegura su clave de idempotencia.
      await this.colas.encolar(TEMA_AVISOS_HECHO, carga, {});
    } catch (error) {
      this.logger.error(
        `No se pudo encolar el aviso de ${carga.hecho}.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

/** Consumidor del tema: lee los datos del hecho y pide sus correos y campanas. */
@Injectable()
export class AvisosHechoTarea implements OnModuleInit {
  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly avisos: AvisosHechoService,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<HechoAviso>(TEMA_AVISOS_HECHO, (carga) =>
      this.avisos.procesar(carga),
    );
  }
}
