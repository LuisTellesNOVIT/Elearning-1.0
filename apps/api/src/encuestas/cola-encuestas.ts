import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../infraestructura/colas/servicio-colas.js';
import { type CargaEncuestas, EnviosEncuestaService, TEMA_ENCUESTAS } from './envios.service.js';
import { InformeEncuestaService } from './informe.service.js';

/**
 * Procesador de TEMA_ENCUESTAS (HU-A11 #82): cada paso de un envío (RN-ENC-05, RN-ENC-07,
 * RN-ENC-12, P-114 #213) y el informe PDF (RN-REP-01). Un solo tema y un solo consumidor.
 */
@Injectable()
export class ColaEncuestas implements OnModuleInit {
  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    private readonly envios: EnviosEncuestaService,
    private readonly informe: InformeEncuestaService,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<CargaEncuestas>(TEMA_ENCUESTAS, (carga, meta) =>
      this.procesar(carga, meta),
    );
  }

  async procesar(carga: CargaEncuestas, meta: MetadatosTrabajo): Promise<void> {
    if (carga.tipo === 'informe') {
      await this.informe.procesar(carga.exportacion_id, meta);
      return;
    }
    await this.envios.procesarEnvio(carga.envio_id);
  }
}
