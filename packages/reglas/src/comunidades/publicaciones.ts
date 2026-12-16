/**
 * Reglas de las publicaciones y comentarios de una comunidad (HU-T09 #87): RN-COM-01 a RN-COM-08,
 * con lo aprobado en P-132 (#253) y P-142 (#271). Funciones puras: la API las llama y convierte sus
 * errores en la respuesta con el código y el mensaje exactos de la especificación.
 */
import { type ErrorDeRegla, exito, fallo, type Resultado } from '../resultado.js';

export type TipoPublicacion = 'pregunta' | 'anuncio' | 'encuesta' | 'evento' | 'practica';
export type EstadoPublicacion = 'publicada' | 'oculta' | 'eliminada';
export type MotivoReporte = 'ofensivo' | 'informacion_falsa' | 'spam' | 'otro';

export const TIPOS_PUBLICACION: readonly TipoPublicacion[] = [
  'pregunta',
  'anuncio',
  'encuesta',
  'evento',
  'practica',
];

/** RN-COM-02: tipos que solo publican el admin_empresa y quienes moderan. */
export const TIPOS_DE_MODERADOR: readonly TipoPublicacion[] = ['anuncio', 'evento'];

export const MOTIVOS_REPORTE: readonly MotivoReporte[] = [
  'ofensivo',
  'informacion_falsa',
  'spam',
  'otro',
];

/** Etiqueta en pantalla de cada motivo de reporte (05: motivo_reporte). */
export const ETIQUETA_MOTIVO_REPORTE: Readonly<Record<MotivoReporte, string>> = {
  ofensivo: 'Contenido ofensivo',
  informacion_falsa: 'Información de seguridad incorrecta',
  spam: 'Spam o publicidad',
  otro: 'Otro motivo',
};

export const LIMITES_COMUNIDAD = {
  /** RN-COM-01: 1 a 2,000 caracteres. */
  textoPublicacion: 2000,
  /** RN-COM-08: 1 a 1,000 caracteres. */
  textoComentario: 1000,
  /** RN-COM-01 (P-132): JPG o PNG de hasta 5 MB. */
  imagenBytes: 5 * 1024 * 1024,
  /** RN-COM-04: 2 a 4 opciones de 1 a 60 caracteres. */
  opcionesMin: 2,
  opcionesMax: 4,
  opcion: 60,
  /** RN-COM-04 (decisión #44): cierre de 1 a 30 días, 7 por defecto. */
  cierreMinDias: 1,
  cierreMaxDias: 30,
  cierrePorDefectoDias: 7,
  /** RN-COM-07: 3 reportes abiertos ocultan el contenido. */
  reportesParaOcultar: 3,
  /** Lugar del evento (publicacion.evento_lugar, VARCHAR(120)). */
  lugar: 120,
} as const;

/** Mensajes exactos de 06-reglas-de-negocio-y-validacion.md (RN-COM-*). */
export const MENSAJES_COMUNIDAD = {
  /** RN-COM-09, decisión #112. */
  archivada: 'Esta comunidad está archivada.',
  /** RN-COM-05. */
  sinCupos: 'No quedan cupos.',
  eventoPaso: 'El evento ya pasó.',
  fechaFutura: 'La fecha del evento debe ser futura.',
  /** RN-COM-01 (P-132). */
  imagen: 'La imagen debe ser JPG o PNG de hasta 5 MB.',
  /** RN-COM-07 (P-132). */
  yaReportaste: 'Ya reportaste este contenido.',
  // Textos que la especificación no fija (pregunta-funcional de HU-T09): propuesta conservadora.
  textoPublicacion: 'El texto debe tener de 1 a 2,000 caracteres.',
  textoComentario: 'El comentario debe tener de 1 a 1,000 caracteres.',
  segundoNivel: 'Solo se puede responder a un comentario, no a una respuesta.',
  opcionesCantidad: 'La encuesta debe tener de 2 a 4 opciones.',
  opcionLargo: 'Cada opción debe tener de 1 a 60 caracteres.',
  cierreDias: 'El cierre de la encuesta debe ser de 1 a 30 días.',
  encuestaCerrada: 'La encuesta ya cerró.',
  opcionInvalida: 'Elige una de las opciones de la encuesta.',
  cuposInvalidos: 'Los cupos deben ser un número entero mayor que 0.',
  lugarLargo: 'El lugar debe tener hasta 120 caracteres.',
  fechaObligatoria: 'Indica la fecha del evento.',
  tipoDeModerador: 'Solo el admin y los moderadores publican anuncios y eventos.',
  miembrosAutomaticos:
    'Los miembros de esta comunidad se asignan solos: solo se eligen en las comunidades cerradas de tema.',
  soloActivos: 'Solo se agregan usuarios activos de la empresa.',
  moderadorNoMiembro: 'Solo un miembro de la comunidad puede ser moderador.',
  sedeObligatoria: 'Elige la sede de la comunidad.',
  cursoObligatorio: 'Elige un curso publicado del catálogo general o de tu empresa.',
  mejorRespuestaSoloPreguntas: 'Solo las preguntas tienen mejor respuesta.',
  comentarioDeOtraPublicacion: 'La mejor respuesta debe ser un comentario de esta pregunta.',
} as const;

export interface ErrorDeCampoComunidad {
  campo: string;
  regla: string;
  mensaje: string;
}

/** Largo en caracteres (puntos de código, como VARCHAR de PostgreSQL), sin los espacios de los lados. */
export const largo = (texto: string): number => Array.from(texto.trim()).length;

const enRango = (n: number, min: number, max: number) => n >= min && n <= max;

export interface EntradaPublicacion {
  tipo: TipoPublicacion;
  texto: string | undefined;
  opciones?: readonly string[] | undefined;
  /** Días hasta el cierre de la encuesta; sin valor, 7 (RN-COM-04). */
  cierre_dias?: number | undefined;
  evento_fecha?: Date | undefined;
  evento_lugar?: string | undefined;
  evento_cupos?: number | null | undefined;
}

export interface PublicacionValidada {
  texto: string;
  opciones: string[] | null;
  cierra_en: Date | null;
  evento_fecha: Date | null;
  evento_lugar: string | null;
  evento_cupos: number | null;
}

const DIA_MS = 86_400_000;

/**
 * RN-COM-01, RN-COM-04 y RN-COM-05: valida una publicación nueva. Devuelve los datos normalizados o
 * todos los errores por campo (422 VALIDACION).
 */
export function validarPublicacion(
  e: EntradaPublicacion,
  ahora: Date,
): { ok: true; valor: PublicacionValidada } | { ok: false; campos: ErrorDeCampoComunidad[] } {
  const campos: ErrorDeCampoComunidad[] = [];
  const texto = (e.texto ?? '').trim();
  if (!enRango(largo(texto), 1, LIMITES_COMUNIDAD.textoPublicacion)) {
    campos.push({
      campo: 'texto',
      regla: 'RN-COM-01',
      mensaje: MENSAJES_COMUNIDAD.textoPublicacion,
    });
  }
  let opciones: string[] | null = null;
  let cierra_en: Date | null = null;
  if (e.tipo === 'encuesta') {
    opciones = (e.opciones ?? []).map((o) => o.trim());
    if (!enRango(opciones.length, LIMITES_COMUNIDAD.opcionesMin, LIMITES_COMUNIDAD.opcionesMax)) {
      campos.push({
        campo: 'opciones',
        regla: 'RN-COM-04',
        mensaje: MENSAJES_COMUNIDAD.opcionesCantidad,
      });
    } else if (opciones.some((o) => !enRango(largo(o), 1, LIMITES_COMUNIDAD.opcion))) {
      campos.push({
        campo: 'opciones',
        regla: 'RN-COM-04',
        mensaje: MENSAJES_COMUNIDAD.opcionLargo,
      });
    }
    const dias = e.cierre_dias ?? LIMITES_COMUNIDAD.cierrePorDefectoDias;
    if (
      !Number.isInteger(dias) ||
      !enRango(dias, LIMITES_COMUNIDAD.cierreMinDias, LIMITES_COMUNIDAD.cierreMaxDias)
    ) {
      campos.push({
        campo: 'cierre_dias',
        regla: 'RN-COM-04',
        mensaje: MENSAJES_COMUNIDAD.cierreDias,
      });
    } else {
      cierra_en = new Date(ahora.getTime() + dias * DIA_MS);
    }
  }
  let evento_fecha: Date | null = null;
  let evento_lugar: string | null = null;
  let evento_cupos: number | null = null;
  if (e.tipo === 'evento') {
    if (e.evento_fecha === undefined || Number.isNaN(e.evento_fecha.getTime())) {
      campos.push({
        campo: 'evento_fecha',
        regla: 'RN-COM-05',
        mensaje: MENSAJES_COMUNIDAD.fechaObligatoria,
      });
    } else if (e.evento_fecha.getTime() <= ahora.getTime()) {
      campos.push({
        campo: 'evento_fecha',
        regla: 'RN-COM-05',
        mensaje: MENSAJES_COMUNIDAD.fechaFutura,
      });
    } else {
      evento_fecha = e.evento_fecha;
    }
    const lugar = (e.evento_lugar ?? '').trim();
    if (largo(lugar) > LIMITES_COMUNIDAD.lugar) {
      campos.push({
        campo: 'evento_lugar',
        regla: 'RN-COM-05',
        mensaje: MENSAJES_COMUNIDAD.lugarLargo,
      });
    }
    evento_lugar = lugar === '' ? null : lugar;
    // RN-COM-05 (P-132): nulo = sin límite.
    if (e.evento_cupos !== undefined && e.evento_cupos !== null) {
      if (!Number.isInteger(e.evento_cupos) || e.evento_cupos < 1) {
        campos.push({
          campo: 'evento_cupos',
          regla: 'RN-COM-05',
          mensaje: MENSAJES_COMUNIDAD.cuposInvalidos,
        });
      } else {
        evento_cupos = e.evento_cupos;
      }
    }
  }
  if (campos.length > 0) return { ok: false, campos };
  return {
    ok: true,
    valor: { texto, opciones, cierra_en, evento_fecha, evento_lugar, evento_cupos },
  };
}

/** RN-COM-08: texto de 1 a 1,000 caracteres y un solo nivel de respuesta. */
export function validarComentario(
  texto: string | undefined,
  padre: { padre_id: string | null } | null,
): ErrorDeCampoComunidad[] {
  const campos: ErrorDeCampoComunidad[] = [];
  if (!enRango(largo(texto ?? ''), 1, LIMITES_COMUNIDAD.textoComentario)) {
    campos.push({
      campo: 'texto',
      regla: 'RN-COM-08',
      mensaje: MENSAJES_COMUNIDAD.textoComentario,
    });
  }
  if (padre !== null && padre.padre_id !== null) {
    campos.push({
      campo: 'padre_id',
      regla: 'RN-COM-08',
      mensaje: MENSAJES_COMUNIDAD.segundoNivel,
    });
  }
  return campos;
}

/** RN-COM-02: ¿puede publicar este tipo? Anuncios y eventos, solo el admin y quien modera. */
export const puedePublicarTipo = (tipo: TipoPublicacion, modera: boolean): boolean =>
  modera || !TIPOS_DE_MODERADOR.includes(tipo);

/** RN-COM-04: el voto se puede cambiar hasta el cierre. */
export function puedeVotar(
  cierra_en: Date | null,
  opciones: number,
  opcion: number,
  ahora: Date,
): Resultado<number> {
  if (cierra_en !== null && ahora.getTime() >= cierra_en.getTime()) {
    return fallo({
      regla: 'RN-COM-04',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_COMUNIDAD.encuestaCerrada,
    });
  }
  if (!Number.isInteger(opcion) || opcion < 0 || opcion >= opciones) {
    return fallo({
      regla: 'RN-COM-04',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_COMUNIDAD.opcionInvalida,
    });
  }
  return exito(opcion);
}

/** RN-COM-05: marcar o retirar «Asistiré». Después de la fecha, 409; sin cupos libres, 409. */
export function puedeAsistir(
  evento_fecha: Date | null,
  ahora: Date,
  cupos: { evento_cupos: number | null; inscritos: number } | null,
): ErrorDeRegla | null {
  if (evento_fecha !== null && ahora.getTime() >= evento_fecha.getTime()) {
    return { regla: 'RN-COM-05', codigo: 'CONFLICTO', mensaje: MENSAJES_COMUNIDAD.eventoPaso };
  }
  if (cupos !== null && cupos.evento_cupos !== null && cupos.inscritos >= cupos.evento_cupos) {
    return { regla: 'RN-COM-05', codigo: 'CONFLICTO', mensaje: MENSAJES_COMUNIDAD.sinCupos };
  }
  return null;
}

/**
 * RN-COM-06 (P-132): % de lectura = lecturas ÷ miembros actuales sin contar al autor, redondeado a
 * entero. Sin miembros, 0.
 */
export const porcentajeLectura = (lecturas: number, miembrosSinAutor: number): number =>
  miembrosSinAutor <= 0
    ? 0
    : Math.round((Math.min(lecturas, miembrosSinAutor) * 100) / miembrosSinAutor);

/**
 * Máquina de publicacion.estado y comentario.estado (08, P-142 #271): publicada → oculta (3 reportes
 * abiertos), oculta → publicada (se descartan los reportes), publicada | oculta → eliminada (DELETE).
 * Cualquier otra transición responde 409 TRANSICION_INVALIDA.
 */
export const TRANSICIONES_PUBLICACION: Readonly<
  Record<EstadoPublicacion, readonly EstadoPublicacion[]>
> = {
  publicada: ['oculta', 'eliminada'],
  oculta: ['publicada', 'eliminada'],
  eliminada: [],
};

export const transicionPublicacionValida = (de: EstadoPublicacion, a: EstadoPublicacion): boolean =>
  TRANSICIONES_PUBLICACION[de].includes(a);

/** Máquina de comunidad.estado (08, decisión #112): activa ⇄ archivada. */
export const transicionComunidadValida = (
  de: 'activa' | 'archivada',
  a: 'activa' | 'archivada',
): boolean => de !== a;

/** RN-COM-07: con 3 reportes abiertos, el contenido publicado se oculta. */
export const debeOcultarse = (estado: EstadoPublicacion, abiertos: number): boolean =>
  estado === 'publicada' && abiertos >= LIMITES_COMUNIDAD.reportesParaOcultar;

/**
 * RN-COM-07: al resolver los reportes de un contenido oculto, «descartado» lo vuelve a mostrar si ya
 * no queda ningún reporte abierto ni revisado; «revisado» lo deja oculto.
 */
export const debeMostrarse = (
  estado: EstadoPublicacion,
  restantes: { abiertos: number; revisados: number },
): boolean => estado === 'oculta' && restantes.abiertos === 0 && restantes.revisados === 0;

/** Tipo real de una imagen por sus primeros bytes (RN-COM-01: JPG o PNG, no la extensión). */
export function tipoImagen(bytes: Uint8Array): 'image/jpeg' | 'image/png' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return 'image/png';
  return null;
}

/** RN-COM-01: tipo real y tamaño de la imagen. */
export function validarImagen(bytes: Uint8Array): Resultado<'image/jpeg' | 'image/png'> {
  const tipo = tipoImagen(bytes);
  if (tipo === null || bytes.length === 0 || bytes.length > LIMITES_COMUNIDAD.imagenBytes) {
    return fallo({ regla: 'RN-COM-01', codigo: 'VALIDACION', mensaje: MENSAJES_COMUNIDAD.imagen });
  }
  return exito(tipo);
}
