/**
 * RN-CUR-07 · Transcodificación de los videos a HLS 360p/720p (JOB). Interfaz propia, como las de
 * colas, archivos y correo (propuesta de P-83, #161). Mientras NOVIT no elija el servicio de video
 * de Vercel (#161) y el de AWS (#98, MediaConvert), solo existe la implementación de prueba, que
 * deja el MP4 original como única calidad. CP-CUR-07 queda pendiente hasta resolver #161.
 */
export interface VideoATranscodificar {
  recurso_id: string;
  clave: string;
  mime: string;
}

export interface ResultadoTranscodificacion {
  /** Calidades disponibles; la de prueba solo tiene «original» (el MP4 subido). */
  calidades: readonly string[];
  /** Clave de la lista HLS maestra, o `null` si solo hay MP4. */
  lista_hls: string | null;
}

export interface Transcodificador {
  transcodificar(video: VideoATranscodificar): Promise<ResultadoTranscodificacion>;
}

export const TRANSCODIFICADOR = Symbol('TRANSCODIFICADOR');

/** Local y CI: no transcodifica; el reproductor usa el MP4 original. */
export class TranscodificadorPrueba implements Transcodificador {
  readonly procesados: VideoATranscodificar[] = [];

  transcodificar(video: VideoATranscodificar): Promise<ResultadoTranscodificacion> {
    this.procesados.push(video);
    return Promise.resolve({ calidades: ['original'], lista_hls: null });
  }
}
