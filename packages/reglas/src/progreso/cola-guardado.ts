/**
 * Cola de guardados del visor SCORM (T-21 #189, hallazgo B6 de #94, HU-T05 #65).
 *
 * Un paquete puede llamar a Commit cientos de veces seguidas (o a propósito, para inundar la API):
 * sin límite, cada aviso «guardar» era un PUT. La cola deja un solo guardado en vuelo; los que
 * llegan mientras tanto se unen y solo se envía el último estado (el último gana). El guardado al
 * salir de la página (`alSalir`) no espera: se envía enseguida con `keepalive`, porque después ya no
 * hay página que lo envíe. No se repite un estado igual al último enviado.
 */

/**
 * Lo que hace el guardado real. Si devuelve una promesa, marca cuándo termina (con éxito o no); si
 * no, se da por terminado enseguida.
 */
export type EnviarGuardado<T> = (estado: T, alSalir: boolean) => unknown;

export interface ColaGuardado<T> {
  /** Pide guardar `estado`. Con `alSalir`, se envía ya y se descarta lo que esperaba. */
  guardar(estado: T, alSalir?: boolean): void;
  /** Hay un guardado en vuelo. */
  readonly enVuelo: boolean;
}

/** Tiempo máximo que un guardado colgado retiene la cola antes de dejar pasar el siguiente. */
export const ESPERA_MAXIMA_GUARDADO_MS = 15_000;

export function crearColaGuardado<T>(
  enviar: EnviarGuardado<T>,
  opciones: { esperaMaximaMs?: number; clave?: (estado: T) => string } = {},
): ColaGuardado<T> {
  const esperaMaxima = opciones.esperaMaximaMs ?? ESPERA_MAXIMA_GUARDADO_MS;
  const clave = opciones.clave ?? ((estado: T) => JSON.stringify(estado));
  let ultimoEnviado: string | null = null;
  let enVuelo = false;
  let siguiente: T | null = null;

  const despachar = (estado: T, texto: string, alSalir: boolean) => {
    ultimoEnviado = texto;
    let resultado: unknown;
    try {
      resultado = enviar(estado, alSalir);
    } catch {
      resultado = undefined;
    }
    if (alSalir) return;
    enVuelo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<void>((resolver) => {
      reloj = setTimeout(resolver, esperaMaxima);
    });
    void Promise.race([Promise.resolve(resultado).catch(() => undefined), limite]).then(() => {
      clearTimeout(reloj);
      enVuelo = false;
      const pendiente = siguiente;
      siguiente = null;
      if (pendiente !== null) intentar(pendiente, false);
    });
  };

  const intentar = (estado: T, alSalir: boolean) => {
    const texto = clave(estado);
    if (alSalir) {
      siguiente = null;
      if (texto !== ultimoEnviado) despachar(estado, texto, true);
      return;
    }
    if (enVuelo) {
      siguiente = estado;
      return;
    }
    if (texto === ultimoEnviado) return;
    despachar(estado, texto, false);
  };

  return {
    guardar: (estado, alSalir = false) => {
      intentar(estado, alSalir);
    },
    get enVuelo() {
      return enVuelo;
    },
  };
}
