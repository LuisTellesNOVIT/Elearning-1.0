/**
 * Cursos descargados para ver sin conexión (HU-T13 #86, RN-PRO-07; propuesta aprobada de P-118 #217).
 *
 * - «⬇ Descargar para ver offline» baja por curso las lecciones con `permite_offline` de tipo video,
 *   PDF, presentación y texto, con las URL firmadas de GET /lecciones/{id}/reproducir en ese momento.
 * - Los archivos y la copia de lo que devuelve la API quedan en el Cache Storage del navegador
 *   (CACHE_DESCARGAS); las páginas del curso, en CACHE_PAGINAS, que el service worker sirve sin red.
 * - El índice (localStorage) dice de qué usuario son: otro usuario del mismo celular no las ve, y
 *   cerrar sesión las borra (CP-PRO-24).
 * - La descarga se borra a los 30 días y cuando la matrícula pasa a vencido o cerrado (CP-PRO-23).
 */
import {
  hayEspacio,
  leccionDescargable,
  MENSAJES_DESCARGA,
  motivoVencimiento,
} from '@novit/reglas';
import { type CursoDetalle, detalleCurso, rutaLeccion } from './cursos';
import { prepararPdfSinConexion } from './pdf';
import { CLAVE_SINCRONIZACION, type Reproducir, reproducir } from './reproductor';

const CACHE_DESCARGAS = 'novit-descargas';
/** El mismo nombre que usa public/sw.js. */
const CACHE_PAGINAS = 'novit-paginas';
const CLAVE_INDICE = 'novit-descargas';
const CLAVE_PERFIL = 'novit-perfil-sin-conexion';
const CLAVE_INICIO = 'novit-inicio-visto';
const CLAVE_CIERRE = 'novit-cierre-pendiente';
const CLAVE_PENDIENTES = 'novit-avance-pendiente';
const PREFIJO = '/__descargas';

export interface CursoDescargado {
  curso_id: string;
  matricula_id: string;
  titulo: string;
  portada_url: string;
  categoria: string;
  obligatorio: boolean;
  descargada_en: string;
  bytes: number;
  lecciones_total: number;
  /** Lecciones guardadas en el celular. */
  lecciones: string[];
}

interface Indice {
  usuario_id: string;
  cursos: Record<string, CursoDescargado>;
}

export class ErrorDescarga extends Error {}

const hayNavegador = () => typeof window !== 'undefined';
const hayCaches = () => hayNavegador() && 'caches' in window;

/** Sin red según el navegador (P-118: sin conexión funciona lo descargado). */
export const sinRed = (): boolean => typeof navigator !== 'undefined' && !navigator.onLine;

// ── Índice y perfil por usuario ───────────────────────────────────────────────

function leerJson(clave: string): unknown {
  if (!hayNavegador()) return null;
  try {
    const texto = window.localStorage.getItem(clave);
    return texto ? (JSON.parse(texto) as unknown) : null;
  } catch {
    return null;
  }
}

function escribirJson(clave: string, valor: unknown): void {
  try {
    if (valor === null) window.localStorage.removeItem(clave);
    else window.localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Sin almacenamiento: la descarga no queda registrada y se puede repetir.
  }
}

function leerIndice(usuarioId: string): Indice {
  const indice = leerJson(CLAVE_INDICE) as Indice | null;
  return indice?.usuario_id === usuarioId ? indice : { usuario_id: usuarioId, cursos: {} };
}

/** Perfil guardado para abrir el portal sin red, con el id del usuario dueño de las descargas. */
export interface PerfilGuardado {
  id: string;
}

export function perfilSinConexion(): PerfilGuardado | null {
  return leerJson(CLAVE_PERFIL) as PerfilGuardado | null;
}

/**
 * Guarda el perfil al entrar con red. Si en el celular quedaron descargas de otro usuario (su sesión
 * venció sin cerrar sesión), se borran antes: nadie ve lo descargado por otro (CP-PRO-24).
 */
export async function recordarPerfil(perfil: PerfilGuardado): Promise<void> {
  const indice = leerJson(CLAVE_INDICE) as Indice | null;
  const previo = leerJson(CLAVE_PERFIL) as PerfilGuardado | null;
  if (
    (indice !== null && indice.usuario_id !== perfil.id) ||
    (previo !== null && previo.id !== perfil.id)
  ) {
    await borrarDatosSinConexion();
  }
  escribirJson(CLAVE_PERFIL, perfil);
}

/** Cursos descargados por este usuario, del más reciente al más antiguo. */
export function cursosDescargados(usuarioId: string): CursoDescargado[] {
  return Object.values(leerIndice(usuarioId).cursos).sort((a, b) =>
    b.descargada_en.localeCompare(a.descargada_en),
  );
}

export function cursoDescargado(usuarioId: string, cursoId: string): CursoDescargado | null {
  return leerIndice(usuarioId).cursos[cursoId] ?? null;
}

// ── Lo último que vio en Inicio (T-116 #525) ──────────────────────────────────

/** Pasado este plazo lo guardado no se muestra: Inicio espera los datos nuevos. */
export const VIGENCIA_INICIO_MS = 7 * 24 * 60 * 60 * 1000;

interface InicioGuardado {
  usuario_id: string;
  partes: Record<string, { guardado: number; datos: unknown } | undefined>;
}

/** Lo último que este usuario vio en una parte de Inicio; null si no hay, venció o es de otro. */
export function inicioVisto(usuarioId: string, parte: string): unknown {
  const guardado = leerJson(CLAVE_INICIO) as InicioGuardado | null;
  if (guardado?.usuario_id !== usuarioId) return null;
  const vista = guardado.partes[parte];
  return vista && Date.now() - vista.guardado <= VIGENCIA_INICIO_MS ? vista.datos : null;
}

/**
 * Guarda lo que muestra Inicio para verlo al instante la próxima vez (aprobado por NOVIT). Se borra con
 * lo demás en `borrarDatosSinConexion`; una respuesta que llega después de cerrar sesión no se guarda,
 * porque el perfil de su dueño ya no está.
 */
export function recordarInicio(usuarioId: string, parte: string, datos: unknown): void {
  if (perfilSinConexion()?.id !== usuarioId) return;
  const previo = leerJson(CLAVE_INICIO) as InicioGuardado | null;
  const partes = previo?.usuario_id === usuarioId ? previo.partes : {};
  escribirJson(CLAVE_INICIO, {
    usuario_id: usuarioId,
    partes: { ...partes, [parte]: { guardado: Date.now(), datos } },
  });
}

// ── Cierre de sesión sin red (CP-PRO-24) ──────────────────────────────────────

/**
 * Borra todo lo guardado para ver sin conexión: descargas, páginas, el perfil, el índice y el avance
 * pendiente (que ya se envió o el trabajador aceptó perder).
 */
export async function borrarDatosSinConexion(): Promise<void> {
  if (hayCaches()) {
    await Promise.all([caches.delete(CACHE_DESCARGAS), caches.delete(CACHE_PAGINAS)]);
  }
  if (!hayNavegador()) return;
  for (const clave of [
    CLAVE_INDICE,
    CLAVE_PERFIL,
    CLAVE_INICIO,
    CLAVE_SINCRONIZACION,
    CLAVE_PENDIENTES,
  ]) {
    escribirJson(clave, null);
  }
}

/** Sin red no se puede revocar la sesión en la API: se hace al volver la conexión. */
export function anotarCierrePendiente(): void {
  escribirJson(CLAVE_CIERRE, true);
}

export function hayCierrePendiente(): boolean {
  return leerJson(CLAVE_CIERRE) === true;
}

export function quitarCierrePendiente(): void {
  escribirJson(CLAVE_CIERRE, null);
}

// ── Descargar un curso ────────────────────────────────────────────────────────

const claveDetalle = (cursoId: string) => `${PREFIJO}/cursos/${cursoId}/detalle.json`;
const claveLeccion = (leccionId: string) => `${PREFIJO}/lecciones/${leccionId}/datos.json`;
const claveArchivo = (leccionId: string, nombre: string) =>
  `${PREFIJO}/lecciones/${leccionId}/${nombre}`;

export interface DescargaPreparada {
  detalle: CursoDetalle;
  matricula_id: string;
  lecciones: Reproducir[];
  total: number;
  bytes: number;
  /** Cuándo se pidieron las URL firmadas (Date.now()): vencen a los 15 minutos. */
  preparada_en: number;
}

/** Bytes de una lección: el archivo o el video, o el texto. Los subtítulos son pocos KB. */
function bytesDe(r: Reproducir): number {
  if (r.video) return r.video.bytes + r.video.subtitulos.length * 4096;
  if (r.archivo) return r.archivo.bytes;
  return new Blob([r.leccion.contenido_texto ?? '']).size;
}

/**
 * Pide el temario y las URL firmadas de las lecciones descargables para mostrar el tamaño antes de
 * confirmar (P-118, punto 6).
 */
export async function prepararDescarga(cursoId: string): Promise<DescargaPreparada> {
  const d = await detalleCurso(cursoId);
  if (!d.ok) throw new ErrorDescarga(d.estado === 0 ? MENSAJES_DESCARGA.fallo : d.error.mensaje);
  const matricula = d.datos.mi_matricula;
  if (!matricula) throw new ErrorDescarga(MENSAJES_DESCARGA.fallo);
  const todas = d.datos.modulos.flatMap((m) => m.lecciones);
  const descargables = todas.filter(leccionDescargable);
  const lecciones: Reproducir[] = [];
  for (const l of descargables) {
    const r = await reproducir(l.id);
    if (!r.ok) throw new ErrorDescarga(r.estado === 0 ? MENSAJES_DESCARGA.fallo : r.error.mensaje);
    lecciones.push(r.datos);
  }
  return {
    detalle: d.datos,
    matricula_id: matricula.id,
    lecciones,
    total: todas.length,
    bytes: lecciones.reduce((n, r) => n + bytesDe(r), 0),
    preparada_en: Date.now(),
  };
}

const esCuota = (error: unknown) =>
  error instanceof DOMException &&
  (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');

async function guardarDesde(cache: Cache, url: string, clave: string): Promise<void> {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new ErrorDescarga(MENSAJES_DESCARGA.fallo);
  await cache.put(clave, r);
}

const json = (valor: unknown) =>
  new Response(JSON.stringify(valor), { headers: { 'Content-Type': 'application/json' } });

/** Guarda la página y los archivos de `/_next/static` que pide, para abrirla sin red. */
async function guardarPagina(paginas: Cache, ruta: string): Promise<void> {
  const r = await fetch(ruta, { credentials: 'same-origin' });
  if (!r.ok) throw new ErrorDescarga(MENSAJES_DESCARGA.fallo);
  const html = await r.clone().text();
  await paginas.put(new URL(ruta, window.location.origin).href, r);
  const estaticos = new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) ?? []);
  // El service worker los guarda al pedirlos (caché primero).
  await Promise.all([...estaticos].map((u) => fetch(u).catch(() => undefined)));
}

/**
 * Descarga el curso preparado: archivos con sus URL firmadas, la copia de lo que devuelve la API y
 * las páginas del curso. Sin espacio responde «No hay espacio suficiente en tu celular para este
 * curso.» y no deja nada a medias.
 */
export async function descargarCurso(
  usuarioId: string,
  p: DescargaPreparada,
  alAvanzar: (hechas: number, total: number) => void = () => undefined,
): Promise<CursoDescargado> {
  if (!hayCaches()) throw new ErrorDescarga(MENSAJES_DESCARGA.fallo);
  const estimacion = await navigator.storage.estimate().catch(() => null);
  if (!hayEspacio(p.bytes, estimacion)) throw new ErrorDescarga(MENSAJES_DESCARGA.sinEspacio);

  const cache = await caches.open(CACHE_DESCARGAS);
  const curso = p.detalle;
  const claves: string[] = [];
  try {
    for (const [i, r] of p.lecciones.entries()) {
      const id = r.leccion.id;
      const copia: Reproducir = { ...r, materiales: [] };
      if (r.video) {
        const video = claveArchivo(id, 'video');
        await guardarDesde(cache, r.video.url, video);
        claves.push(video);
        const subtitulos = [];
        for (const s of r.video.subtitulos) {
          const clave = claveArchivo(id, `subtitulo-${s.idioma}`);
          if (typeof s.vtt === 'string') {
            await cache.put(
              clave,
              new Response(s.vtt, { headers: { 'Content-Type': 'text/vtt; charset=utf-8' } }),
            );
          } else {
            await guardarDesde(cache, s.url, clave);
          }
          claves.push(clave);
          subtitulos.push({ ...s, url: clave });
        }
        copia.video = { ...r.video, url: video, hls: null, subtitulos };
      }
      if (r.archivo) {
        const archivo = claveArchivo(id, 'archivo');
        await guardarDesde(cache, r.archivo.url, archivo);
        claves.push(archivo);
        copia.archivo = { ...r.archivo, url: archivo };
      }
      await cache.put(claveLeccion(id), json(copia));
      claves.push(claveLeccion(id));
      alAvanzar(i + 1, p.lecciones.length);
    }
    await cache.put(claveDetalle(curso.id), json(curso));
    claves.push(claveDetalle(curso.id));

    const paginas = await caches.open(CACHE_PAGINAS);
    const rutas = [
      '/inicio',
      '/mis-cursos',
      `/cursos/${curso.id}`,
      `/cursos/${curso.id}/evaluacion`,
      ...curso.modulos.flatMap((m) => m.lecciones.map((l) => rutaLeccion(curso.id, l.id))),
    ];
    for (const ruta of rutas) await guardarPagina(paginas, ruta);
    if (p.lecciones.some((r) => r.archivo?.visible_en_linea === true)) {
      await prepararPdfSinConexion();
    }
  } catch (error) {
    await Promise.all(claves.map((c) => cache.delete(c)));
    if (error instanceof ErrorDescarga) throw error;
    throw new ErrorDescarga(
      esCuota(error) ? MENSAJES_DESCARGA.sinEspacio : MENSAJES_DESCARGA.fallo,
    );
  }

  const descargado: CursoDescargado = {
    curso_id: curso.id,
    matricula_id: p.matricula_id,
    titulo: curso.titulo,
    portada_url: curso.portada_url,
    categoria: curso.categoria.nombre,
    obligatorio: curso.obligatorio,
    descargada_en: new Date().toISOString(),
    bytes: p.bytes,
    lecciones_total: p.total,
    lecciones: p.lecciones.map((r) => r.leccion.id),
  };
  const indice = leerIndice(usuarioId);
  indice.cursos[curso.id] = descargado;
  escribirJson(CLAVE_INDICE, indice);
  return descargado;
}

/** Antigüedad desde la que se piden otra vez las URL firmadas antes de bajar un curso. */
const RENOVAR_URL_MS = 5 * 60_000;

/** Un curso de la secuencia no se pudo preparar o descargar: los anteriores quedan guardados. */
export class ErrorSecuencia extends ErrorDescarga {
  constructor(
    readonly titulo: string,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

const enSecuencia = async <T>(titulo: string, tarea: () => Promise<T>): Promise<T> => {
  try {
    return await tarea();
  } catch (e) {
    throw new ErrorSecuencia(
      titulo,
      e instanceof ErrorDescarga ? e.message : MENSAJES_DESCARGA.fallo,
    );
  }
};

/**
 * «⬇ Descargar obligatorios» (T-85 #440; P-178 #433, punto 10): prepara los cursos uno por uno con
 * la misma `prepararDescarga`, para mostrar el tamaño total antes de confirmar.
 */
export async function prepararCursos(
  cursos: readonly { id: string; titulo: string }[],
): Promise<DescargaPreparada[]> {
  const preparadas: DescargaPreparada[] = [];
  for (const c of cursos) {
    preparadas.push(await enSecuencia(c.titulo, () => prepararDescarga(c.id)));
  }
  return preparadas;
}

/**
 * Descarga los cursos preparados en secuencia, cada uno con `descargarCurso`. Se detiene en el primero
 * que falla (`ErrorSecuencia`) y conserva los que ya terminaron. Si las URL firmadas de un curso se
 * pidieron hace más de 5 minutos, se piden otra vez: pueden vencer mientras bajan los anteriores.
 */
export async function descargarCursos(
  usuarioId: string,
  preparadas: readonly DescargaPreparada[],
  alEmpezar: (numero: number, titulo: string) => void,
  alTerminar: () => void,
): Promise<void> {
  for (const [i, p] of preparadas.entries()) {
    const { id, titulo } = p.detalle;
    alEmpezar(i + 1, titulo);
    await enSecuencia(titulo, async () => {
      const vigente = Date.now() - p.preparada_en > RENOVAR_URL_MS ? await prepararDescarga(id) : p;
      await descargarCurso(usuarioId, vigente);
    });
    alTerminar();
  }
}

/** Borra la descarga de un curso: sus archivos y la copia de la API. */
export async function borrarDescarga(usuarioId: string, cursoId: string): Promise<void> {
  const indice = leerIndice(usuarioId);
  const curso = indice.cursos[cursoId];
  if (hayCaches()) {
    const cache = await caches.open(CACHE_DESCARGAS);
    const claves = await cache.keys();
    const lecciones = new Set(curso?.lecciones ?? []);
    await Promise.all(
      claves
        .filter((k) => {
          const ruta = new URL(k.url).pathname;
          const partes = ruta.split('/');
          return (
            ruta === claveDetalle(cursoId) ||
            (partes[2] === 'lecciones' && lecciones.has(partes[3] ?? ''))
          );
        })
        .map((k) => cache.delete(k)),
    );
  }
  if (hayCaches()) {
    // Las páginas del curso: sin red ya no se abren (queda el aviso de que no se descargó).
    const paginas = await caches.open(CACHE_PAGINAS);
    const prefijo = `/cursos/${cursoId}`;
    await Promise.all(
      (await paginas.keys())
        .filter((k) => {
          const ruta = new URL(k.url).pathname;
          return ruta === prefijo || ruta.startsWith(`${prefijo}/`);
        })
        .map((k) => paginas.delete(k)),
    );
  }
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- índice por curso.
  delete indice.cursos[cursoId];
  escribirJson(CLAVE_INDICE, indice);
}

/**
 * RN-PRO-07 (CP-PRO-23): borra las descargas vencidas. Con red se pasa la tarjeta de cada curso de
 * Mis cursos con el estado de su matrícula (el curso que no aparece tiene la matrícula cerrada); sin
 * red solo cuentan los 30 días.
 */
export async function revisarVencimientos(
  usuarioId: string,
  matriculas: readonly { estado: string; curso: { id: string } }[] | null,
  ahora: Date = new Date(),
): Promise<CursoDescargado[]> {
  const estados =
    matriculas === null ? null : new Map(matriculas.map((m) => [m.curso.id, m.estado]));
  const vencidos = cursosDescargados(usuarioId).filter(
    (c) =>
      motivoVencimiento(
        c,
        estados === null ? undefined : (estados.get(c.curso_id) ?? null),
        ahora,
      ) !== null,
  );
  for (const c of vencidos) await borrarDescarga(usuarioId, c.curso_id);
  return vencidos;
}

// ── Leer lo descargado sin red ────────────────────────────────────────────────

async function leerCopia<T>(clave: string): Promise<T | null> {
  if (!hayCaches()) return null;
  const r = await caches.match(clave, { cacheName: CACHE_DESCARGAS });
  return r ? ((await r.json()) as T) : null;
}

/** El detalle del curso guardado al descargarlo, con lo que sabe del avance en ese momento. */
export async function detalleDescargado(
  usuarioId: string,
  cursoId: string,
): Promise<CursoDetalle | null> {
  if (cursoDescargado(usuarioId, cursoId) === null) return null;
  return leerCopia<CursoDetalle>(claveDetalle(cursoId));
}

async function urlLocal(clave: string, creadas: string[]): Promise<string> {
  const r = await caches.match(clave, { cacheName: CACHE_DESCARGAS });
  if (!r) throw new ErrorDescarga(MENSAJES_DESCARGA.necesitasConexion);
  const url = URL.createObjectURL(await r.blob());
  creadas.push(url);
  return url;
}

/**
 * La lección descargada lista para el reproductor: las URL apuntan a los archivos guardados en el
 * celular. Null si esta lección no se descargó. `creadas` junta las URL locales para liberarlas.
 */
export async function leccionDescargada(
  usuarioId: string,
  cursoId: string,
  leccionId: string,
  creadas: string[],
): Promise<Reproducir | null> {
  const curso = cursoDescargado(usuarioId, cursoId);
  if (!curso?.lecciones.includes(leccionId)) return null;
  const copia = await leerCopia<Reproducir>(claveLeccion(leccionId));
  if (!copia) return null;
  try {
    if (copia.video) {
      copia.video = {
        ...copia.video,
        url: await urlLocal(copia.video.url, creadas),
        subtitulos: await Promise.all(
          copia.video.subtitulos.map(async (s) => ({ ...s, url: await urlLocal(s.url, creadas) })),
        ),
      };
    }
    if (copia.archivo) {
      copia.archivo = { ...copia.archivo, url: await urlLocal(copia.archivo.url, creadas) };
    }
  } catch {
    return null;
  }
  return copia;
}
