/**
 * API controlada de la e2e (T-55 #374): una segunda API, sobre la misma base y las mismas carpetas
 * locales que la de la e2e, con el reloj de las notificaciones, la cola y los proveedores de mensajes
 * bajo control del escenario. La arranca el escenario que la necesita (`apiControlada` en bdd.ts)
 * con `child_process.fork` de apps/api/dist/api-controlada.js y la controla por IPC: no hay ninguna
 * ruta HTTP para mover el reloj ni hacer fallar a un proveedor, y esa API no arranca fuera de
 * APP_ENTORNO=local (CONTROLES_PRUEBA, configuracion.ts).
 *
 * Así los casos que dependen de la hora de Lima (RN-NOT-02: de 21:00 a 07:00 los avisos esperan a
 * las 07:00) o de un proveedor que falla (RN-NOT-03) corren igual a cualquier hora real y sin
 * esperas fijas: la cola entrega cuando el reloj del escenario llega a la hora de cada trabajo.
 */
import { type ChildProcess, fork } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { entornoTareas } from './datos-certificados.js';

const SCRIPT = resolve(import.meta.dirname, '../../apps/api/dist/api-controlada.js');

/** Secreto del webhook del proveedor de correo (Svix) de la API controlada. Solo para pruebas. */
export const SECRETO_WEBHOOK_CORREO_E2E = `whsec_${Buffer.from('webhook-correo-de-la-e2e-t55').toString('base64')}`;

/** Instante a partir de la fecha y la hora de Lima (UTC−5, sin horario de verano). */
export const lima = (fecha: string, hora: string): Date =>
  new Date(`${fecha}T${hora.length === 5 ? `${hora}:00` : hora}-05:00`);

export interface FallaProveedor {
  mensaje: string;
  temporal: boolean;
}

export interface IntentoProveedor {
  canal: 'correo' | 'whatsapp';
  para: string;
  de?: string;
  asunto?: string;
  plantilla?: string;
  momento: string;
  error?: string;
}

export interface TrabajoPendiente {
  tema: string;
  carga: { envio_id?: string } & Record<string, unknown>;
  vence: string;
}

/** Lo que pide un job o un servicio a Notificaciones.enviar (apps/api, SolicitudEnvio). */
export interface SolicitudEnvio {
  plantilla: string;
  usuario_id?: string;
  destino?: string;
  empresa_id: string | null;
  variables: Record<string, string>;
  origen: 'solicitud' | 'aviso';
  audiencia?: 'trabajador' | 'administracion';
  campana?: { tipo: string; titulo: string; enlace?: string };
}

export interface ResultadoEnvio {
  envio_id: string | null;
  notificacion_id: string | null;
  canal?: 'correo' | 'whatsapp';
  motivo?: string;
  respaldo?: string;
}

interface Respuesta {
  id: number;
  ok: boolean;
  resultado?: unknown;
  error?: string;
}

async function puertoLibre(): Promise<number> {
  return new Promise((listo, fallo) => {
    const s = createServer();
    s.once('error', fallo);
    s.listen(0, '127.0.0.1', () => {
      const direccion = s.address();
      const puerto = typeof direccion === 'object' && direccion !== null ? direccion.port : 0;
      s.close(() => {
        listo(puerto);
      });
    });
  });
}

export class ApiControlada {
  private siguiente = 1;
  private readonly esperando = new Map<number, (r: Respuesta) => void>();
  private salida = '';

  private constructor(
    private readonly proceso: ChildProcess,
    /** Base de la API controlada, p. ej. http://localhost:51234 (sin /v1). */
    readonly url: string,
  ) {
    proceso.on('message', (m: Respuesta) => {
      this.esperando.get(m.id)?.(m);
      this.esperando.delete(m.id);
    });
    const guardar = (d: Buffer) => {
      this.salida = (this.salida + d.toString()).slice(-20_000);
    };
    proceso.stdout?.on('data', guardar);
    proceso.stderr?.on('data', guardar);
  }

  /** `extra`: variables de entorno propias del escenario, p. ej. CORREO_PRUEBAS (CP-NOT-24). */
  static async abrir(extra: Record<string, string> = {}): Promise<ApiControlada> {
    const puerto = await puertoLibre();
    const url = `http://localhost:${String(puerto)}`;
    const proceso = fork(SCRIPT, [], {
      cwd: resolve(import.meta.dirname, '../../apps/api'),
      env: {
        ...entornoTareas(),
        CONTROLES_PRUEBA: '1',
        API_PUERTO: String(puerto),
        API_URL_PUBLICA: url,
        CORREO_WEBHOOK_SECRETO: SECRETO_WEBHOOK_CORREO_E2E,
        ...extra,
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    let salida = '';
    proceso.stderr?.on('data', (d: Buffer) => (salida += d.toString()));
    proceso.stdout?.on('data', (d: Buffer) => (salida += d.toString()));
    await new Promise<void>((listo, fallo) => {
      const limite = setTimeout(() => {
        proceso.kill();
        fallo(new Error(`La API controlada no arrancó en 60 s:\n${salida.slice(-4_000)}`));
      }, 60_000);
      proceso.on('message', (m: { lista?: boolean }) => {
        if (m.lista === true) {
          clearTimeout(limite);
          listo();
        }
      });
      proceso.once('exit', (codigo) => {
        clearTimeout(limite);
        fallo(new Error(`La API controlada terminó (${String(codigo)}):\n${salida.slice(-4_000)}`));
      });
    });
    proceso.removeAllListeners('exit');
    return new ApiControlada(proceso, url);
  }

  private async orden<T>(orden: Record<string, unknown>): Promise<T> {
    const id = this.siguiente++;
    const r = await new Promise<Respuesta>((listo, fallo) => {
      this.esperando.set(id, listo);
      this.proceso.send({ id, ...orden }, (e) => {
        if (e !== null) fallo(e);
      });
    });
    if (!r.ok) throw new Error(`La API controlada respondió con error: ${r.error ?? ''}`);
    return r.resultado as T;
  }

  /** Fija el reloj de las notificaciones y espera a que salga lo que ya venció a esa hora. */
  reloj(momento: Date): Promise<void> {
    return this.orden({ orden: 'reloj', ahora: momento.toISOString() });
  }

  fallar(canal: 'correo' | 'whatsapp', falla: FallaProveedor | null): Promise<void> {
    return this.orden({ orden: 'fallar', canal, falla });
  }

  pausar(): Promise<void> {
    return this.orden({ orden: 'pausar' });
  }

  reanudar(): Promise<void> {
    return this.orden({ orden: 'reanudar' });
  }

  enviar(solicitud: SolicitudEnvio): Promise<ResultadoEnvio> {
    return this.orden({ orden: 'enviar', solicitud });
  }

  /** Job diario de certificados limitado a esas empresas (genera los avisos de por vencer). */
  certificados(ahora: Date, empresas: string[]): Promise<Record<string, number>> {
    return this.orden({ orden: 'certificados', ahora: ahora.toISOString(), empresas });
  }

  /** RN-USR-08 cuenta solo estos superadmin (null: todos). */
  superadmins(ids: string[] | null): Promise<void> {
    return this.orden({ orden: 'superadmins', ids });
  }

  /** Espera a que la cola entregue lo que vence a la hora del reloj. */
  esperar(): Promise<void> {
    return this.orden({ orden: 'esperar' });
  }

  intentos(): Promise<IntentoProveedor[]> {
    return this.orden({ orden: 'intentos' });
  }

  pendientes(tema = 'notificaciones-envio'): Promise<TrabajoPendiente[]> {
    return this.orden({ orden: 'pendientes', tema });
  }

  async cerrar(): Promise<void> {
    if (this.proceso.exitCode !== null) return;
    const fin = new Promise<void>((listo) => {
      this.proceso.once('exit', () => {
        listo();
      });
    });
    this.proceso.send({ id: 0, orden: 'cerrar' });
    const limite = setTimeout(() => this.proceso.kill(), 10_000);
    await fin;
    clearTimeout(limite);
  }

  /** Últimas líneas de la salida de la API controlada (para diagnosticar un fallo). */
  get registro(): string {
    return this.salida;
  }
}

/** Firma Svix (Resend) de un aviso del proveedor de correo, como la valida firma-webhook.ts. */
export function firmarAvisoCorreo(id: string, sello: string, cuerpo: string): string {
  const clave = Buffer.from(SECRETO_WEBHOOK_CORREO_E2E.slice('whsec_'.length), 'base64');
  const firma = createHmac('sha256', clave).update(`${id}.${sello}.${cuerpo}`).digest('base64');
  return `v1,${firma}`;
}
