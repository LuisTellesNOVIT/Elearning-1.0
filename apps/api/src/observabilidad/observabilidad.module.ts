import { Global, Inject, Module, type OnModuleInit } from '@nestjs/common';
import {
  requestIdDeTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../infraestructura/colas/servicio-colas.js';
import { ServicioAlertas } from './alertas.service.js';
import { MonitorProgramaciones } from './monitor-programaciones.js';

/**
 * Observabilidad (T-61 #380, §11): alertas por correo al equipo NOVIT (5xx, schedules, colas y
 * Emifast) y vigilancia de los schedules. Los registros JSON con request_id están en
 * comun/registro.ts y comun/contexto-solicitud.ts.
 */
@Global()
@Module({
  providers: [ServicioAlertas, MonitorProgramaciones],
  exports: [ServicioAlertas, MonitorProgramaciones],
})
export class ObservabilidadModule implements OnModuleInit {
  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly alertas: ServicioAlertas,
  ) {}

  onModuleInit(): void {
    this.colas.observar?.({
      agotado: async (metadatos, error) => {
        await this.alertas.avisar({
          tipo: 'cola_agotada',
          clave: `cola_agotada:${metadatos.tema}`,
          titulo: `Un mensaje del tema ${metadatos.tema} agotó sus reintentos`,
          detalle: {
            Tema: metadatos.tema,
            Trabajo: metadatos.id,
            request_id: requestIdDeTrabajo(metadatos.id),
            Entregas: `${metadatos.intento} de ${metadatos.entregasMaximas}`,
            Error:
              error instanceof Error
                ? `${error.name}: ${error.message}`.slice(0, 300)
                : 'desconocido',
            'Qué pasa ahora': 'El mensaje se descarta; no se vuelve a intentar.',
          },
        });
      },
    });
  }
}
