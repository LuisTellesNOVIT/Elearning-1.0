import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * RN-CUR-10 (decisión #19): paquetes SCORM 1.2 y 2004 (3.ª y 4.ª edición), sin xAPI ni cmi5. El
 * paquete es un ZIP con imsmanifest.xml en la raíz (RN-CUR-06); de él salen la versión y el punto
 * de entrada (paquete_scorm.version_scorm y punto_entrada).
 */

export type VersionScorm = '1.2' | '2004';

/** Propuestos (CP-CUR-14 pide «el motivo visible en el editor»). */
export const MENSAJES_SCORM = {
  sinManifiesto: 'El paquete no tiene imsmanifest.xml en la raíz del ZIP.',
  xapi: 'El paquete es xAPI (Tin Can) o cmi5: solo se admiten SCORM 1.2 y 2004.',
  zipInvalido: 'El archivo no es un ZIP válido.',
  version: 'El manifiesto no indica SCORM 1.2 ni SCORM 2004.',
  sinPuntoEntrada: 'El manifiesto no indica el archivo de inicio del curso.',
  puntoEntradaFalta: 'El archivo de inicio que indica el manifiesto no está en el ZIP.',
} as const;

export interface PaqueteLeido {
  version: VersionScorm;
  punto_entrada: string;
}

const falla = (mensaje: string): Resultado<never> =>
  fallo({ regla: 'RN-CUR-10', codigo: 'VALIDACION', mensaje });

/** Valor de un atributo dentro de la etiqueta de apertura `abre`. */
function atributo(abre: string, nombre: string): string | null {
  const m = new RegExp(`\\s${nombre}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(abre);
  return m === null ? null : (m[2] ?? m[3] ?? null);
}

/** Etiquetas de apertura con ese nombre local (ignora el prefijo del espacio de nombres). */
function etiquetas(xml: string, nombre: string): string[] {
  return [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${nombre}\\b[^>]*>`, 'gi'))].map((m) => m[0]);
}

/** Versión del manifiesto: por <schemaversion> o, si falta, por los espacios de nombres ADL. */
export function versionDelManifiesto(xml: string): VersionScorm | null {
  const esquema = /<(?:[\w-]+:)?schemaversion>\s*([^<]+?)\s*<\//i.exec(xml)?.[1]?.toLowerCase();
  if (esquema !== undefined) {
    if (esquema === '1.2') return '1.2';
    if (esquema.startsWith('2004') || esquema === 'cam 1.3') return '2004';
  }
  if (/adlcp_rootv1p2|imscp_rootv1p1p2/i.test(xml)) return '1.2';
  if (/adlcp_v1p3|imscp_v1p1|adlseq_v1p3/i.test(xml)) return '2004';
  return null;
}

/**
 * Punto de entrada: el recurso del primer ítem de la organización por defecto (o de la primera),
 * o el primer recurso con href. Se resuelve contra xml:base y se normaliza la ruta.
 */
export function puntoDeEntrada(xml: string): string | null {
  const recursos = etiquetas(xml, 'resource').map((r) => ({
    id: atributo(r, 'identifier'),
    href: atributo(r, 'href'),
    base: atributo(r, 'xml:base') ?? '',
  }));
  const conHref = recursos.filter((r) => r.href !== null && r.href.trim() !== '');
  const orgs = etiquetas(xml, 'organizations')[0];
  const porDefecto = orgs === undefined ? null : atributo(orgs, 'default');
  let ref: string | null = null;
  const bloquesOrg = [
    ...xml.matchAll(/<(?:[\w-]+:)?organization\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?organization>/gi),
  ];
  const elegido =
    bloquesOrg.find((b) => atributo(`<o ${b[1] ?? ''}>`, 'identifier') === porDefecto) ??
    bloquesOrg[0];
  if (elegido !== undefined) {
    for (const item of etiquetas(elegido[2] ?? '', 'item')) {
      const r = atributo(item, 'identifierref');
      if (r !== null && conHref.some((x) => x.id === r)) {
        ref = r;
        break;
      }
    }
  }
  const recurso = conHref.find((r) => r.id === ref) ?? conHref[0];
  if (recurso === undefined || recurso.href === null) return null;
  const ruta = normalizarRuta(`${recurso.base}${recurso.href}`.split(/[?#]/)[0] ?? '');
  return ruta === '' ? null : ruta;
}

/** Ruta relativa dentro del ZIP, sin «./», «..» ni barras iniciales. `''` si se sale del paquete. */
export function normalizarRuta(ruta: string): string {
  const partes: string[] = [];
  for (const p of ruta.replace(/\\/g, '/').split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') {
      if (partes.length === 0) return '';
      partes.pop();
      continue;
    }
    partes.push(p);
  }
  return partes.join('/');
}

/**
 * RN-CUR-06 y RN-CUR-10 · Valida el contenido del ZIP: `archivos` son las rutas dentro del ZIP y
 * `manifiesto` el texto de imsmanifest.xml en la raíz (`null` si no está).
 */
export function leerPaqueteScorm(
  archivos: readonly string[],
  manifiesto: string | null,
): Resultado<PaqueteLeido> {
  if (manifiesto === null) {
    const xapi = archivos.some((a) => /(^|\/)(tincan|cmi5)\.xml$/i.test(a));
    return falla(xapi ? MENSAJES_SCORM.xapi : MENSAJES_SCORM.sinManifiesto);
  }
  const version = versionDelManifiesto(manifiesto);
  if (version === null) return falla(MENSAJES_SCORM.version);
  const entrada = puntoDeEntrada(manifiesto);
  if (entrada === null) return falla(MENSAJES_SCORM.sinPuntoEntrada);
  const presentes = new Set(archivos.map((a) => normalizarRuta(a)));
  if (!presentes.has(entrada)) return falla(MENSAJES_SCORM.puntoEntradaFalta);
  return exito({ version, punto_entrada: entrada });
}
