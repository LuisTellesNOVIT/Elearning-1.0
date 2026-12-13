import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { depurarRegistroAuditoria, PLAZO_CONSERVACION_AUDITORIA_ANOS } from '@novit/db';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { CLIENTE_AUDITORIA, type ClientePrismaAuditoria } from './auditoria.service.js';

/** Tema de la cola del job diario de depuración de la auditoría (RN-SEG-12, #102). */
export const TEMA_DEPURACION_AUDITORIA = 'auditoria-depuracion';

/**
 * Hora de Lima a la que corre la depuración. Perú no tiene horario de verano: siempre UTC-5.
 * La especificación no fija la hora; se elige una de poco uso.
 */
export const HORA_DEPURACION_LIMA = 3;
const DESFASE_LIMA_HORAS = -5;

export interface CargaDepuracionAuditoria {
  /** Momento programado, en ISO 8601 (UTC). */
  programada_para: string;
}

/** Siguiente ejecución a las HORA_DEPURACION_LIMA de Lima estrictamente después de `desde`. */
export function siguienteDepuracion(desde: Date): Date {
  const horaUtc = HORA_DEPURACION_LIMA - DESFASE_LIMA_HORAS;
  const candidata = new Date(
    Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), horaUtc),
  );
  if (candidata.getTime() <= desde.getTime()) candidata.setUTCDate(candidata.getUTCDate() + 1);
  return candidata;
}

/**
 * Job diario que borra los registros de auditoría con más de 2 años (RN-SEG-12, plazo confirmado
 * por NOVIT en #102). Va detrás de la interfaz de colas propia: cada ejecución programa la del día
 * siguiente con retraso y clave de idempotencia (la fecha), así un reintento o un reinicio no la
 * duplica. Si la depuración falla, la cola la reintenta y la del día siguiente igual se programa.
 */
@Injectable()
export class DepuracionAuditoriaTarea implements OnModuleInit {
  private readonly logger = new Logger('DepuracionAuditoria');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(CLIENTE_AUDITORIA) private readonly cliente: ClientePrismaAuditoria,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaDepuracionAuditoria>(
      TEMA_DEPURACION_AUDITORIA,
      async (carga) => {
        await this.procesar(carga);
      },
    );
    await this.programarSiguiente(new Date());
  }

  /** Depura y programa la ejecución del día siguiente. */
  async procesar(carga: CargaDepuracionAuditoria): Promise<number> {
    const programada = new Date(carga.programada_para);
    const ahora = new Date();
    try {
      const eliminados = await depurarRegistroAuditoria(this.cliente);
      this.logger.log(
        `Depuración de auditoría: ${eliminados} registros con más de ${PLAZO_CONSERVACION_AUDITORIA_ANOS} años eliminados.`,
      );
      return eliminados;
    } finally {
      await this.programarSiguiente(programada > ahora ? programada : ahora);
    }
  }

  private async programarSiguiente(desde: Date): Promise<void> {
    const cuando = siguienteDepuracion(desde);
    const programada_para = cuando.toISOString();
    await this.colas.encolar(
      TEMA_DEPURACION_AUDITORIA,
      { programada_para } satisfies CargaDepuracionAuditoria,
      {
        claveIdempotencia: programada_para,
        retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      },
    );
  }
}
