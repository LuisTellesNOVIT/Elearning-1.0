import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Configuracion } from '../../configuracion/configuracion.js';
import { firmarCuerpo } from './token-emifast.js';

/**
 * Webhooks salientes a Emifast (RN-INT-13; RN-INT-14: «el webhook de Emifast queda detrás de una
 * interfaz» hasta que NOVIT entregue la documentación de Emifast, decisión #33). Eventos:
 * lote.procesado, certificados.emitidos y cumplimiento.actualizado, cada uno con X-Firma
 * (HMAC-SHA256 del cuerpo con el client_secret) e Idempotency-Key.
 */
export type EventoEmifast = 'lote.procesado' | 'certificados.emitidos' | 'cumplimiento.actualizado';

export interface EnvioEmifast {
  url: string;
  evento: EventoEmifast;
  /** UUID del envío: Emifast descarta un reenvío con la misma clave. */
  idempotencyKey: string;
  datos: Record<string, unknown>;
  /** client_secret vigente: firma el cuerpo. */
  secreto: string;
}

export interface RespuestaEmifast {
  ok: boolean;
  /** Código HTTP, o null si no hubo respuesta (red, tiempo agotado). */
  estado: number | null;
  detalle: string;
}

export interface ClienteEmifast {
  enviar(envio: EnvioEmifast): Promise<RespuestaEmifast>;
}

export const CLIENTE_EMIFAST = Symbol('CLIENTE_EMIFAST');

/** Cuerpo del webhook: el mismo texto que se firma. */
export function cuerpoWebhook(envio: EnvioEmifast): string {
  return JSON.stringify({ evento: envio.evento, ...envio.datos });
}

/** Webhook real: POST JSON con 10 segundos de espera. 2xx = recibido. */
export class ClienteEmifastHttp implements ClienteEmifast {
  async enviar(envio: EnvioEmifast): Promise<RespuestaEmifast> {
    const cuerpo = cuerpoWebhook(envio);
    try {
      const r = await fetch(envio.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-evento': envio.evento,
          'x-firma': firmarCuerpo(envio.secreto, cuerpo),
          'idempotency-key': envio.idempotencyKey,
        },
        body: cuerpo,
        signal: AbortSignal.timeout(10_000),
      });
      return {
        ok: r.status >= 200 && r.status < 300,
        estado: r.status,
        detalle: `Emifast respondió HTTP ${String(r.status)}.`,
      };
    } catch {
      return { ok: false, estado: null, detalle: 'No se pudo conectar con Emifast.' };
    }
  }
}

/**
 * Local, CI y e2e: no hay red. Guarda cada webhook como JSON (cabeceras y cuerpo firmado) y
 * responde 2xx. Una URL con el host «falla.emifast.test» responde 503, para probar los pendientes.
 */
export class ClienteEmifastLocal implements ClienteEmifast {
  readonly enviados: (EnvioEmifast & { firma: string; cuerpo: string })[] = [];
  private readonly directorio: string;

  constructor(directorio: string) {
    this.directorio = resolve(directorio);
  }

  async enviar(envio: EnvioEmifast): Promise<RespuestaEmifast> {
    const cuerpo = cuerpoWebhook(envio);
    const firma = firmarCuerpo(envio.secreto, cuerpo);
    let host: string;
    try {
      host = new URL(envio.url).hostname;
    } catch {
      return { ok: false, estado: null, detalle: 'La URL de retorno no es válida.' };
    }
    if (host === 'falla.emifast.test') {
      return { ok: false, estado: 503, detalle: 'Emifast respondió HTTP 503.' };
    }
    this.enviados.push({ ...envio, firma, cuerpo });
    await mkdir(this.directorio, { recursive: true });
    // El client_secret no se escribe en el archivo.
    const sinSecreto = {
      url: envio.url,
      evento: envio.evento,
      idempotencyKey: envio.idempotencyKey,
      datos: envio.datos,
    };
    await writeFile(
      join(this.directorio, `${Date.now().toString()}-${randomUUID()}.json`),
      JSON.stringify({ ...sinSecreto, firma, cuerpo }, null, 2),
    );
    return { ok: true, estado: 202, detalle: 'Emifast respondió HTTP 202 (simulado).' };
  }
}

export function crearClienteEmifast(config: Configuracion): ClienteEmifast {
  return config.EMIFAST_DRIVER === 'http'
    ? new ClienteEmifastHttp()
    : new ClienteEmifastLocal(config.EMIFAST_LOCAL_DIRECTORIO);
}
