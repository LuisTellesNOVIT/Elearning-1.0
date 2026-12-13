/**
 * Contenido de muestra (decisión #24, issue #164). Mientras NOVIT entrega el contenido final de los
 * cursos del piloto, la semilla carga portadas, lecciones y bancos marcados con «[MUESTRA]». Ese
 * contenido nunca se publica en producción: la API llama a `verificarPublicacionSinMuestra` antes de
 * publicar un curso (HU-A03) y la semilla, que tampoco corre en producción, lo comprueba al cargar.
 *
 * Variable de entorno: CONTENIDO_MUESTRA_PERMITIDO (`true` o `false`). Por defecto está permitido en
 * local y en pruebas, y prohibido en producción (APP_ENTORNO=produccion o VERCEL_ENV=production). En
 * producción no se puede activar: `true` ahí es un error de configuración.
 */

/** Marca del contenido de muestra en títulos, nombres y enunciados. */
export const MARCA_MUESTRA = '[MUESTRA]';

/** Mensaje de la API cuando se intenta publicar contenido de muestra donde no está permitido. */
export const MENSAJE_CONTENIDO_MUESTRA =
  'No se puede publicar contenido de muestra en producción: reemplaza lo marcado «[MUESTRA]».';

export class ContenidoMuestraNoPermitido extends Error {
  constructor(readonly textos: readonly string[]) {
    super(MENSAJE_CONTENIDO_MUESTRA);
    this.name = 'ContenidoMuestraNoPermitido';
  }
}

type Entorno = Readonly<Record<string, string | undefined>>;

/** true en el despliegue de producción (por APP_ENTORNO o por la plataforma de Vercel). */
export function esProduccion(entorno: Entorno): boolean {
  return entorno.APP_ENTORNO?.trim() === 'produccion' || entorno.VERCEL_ENV === 'production';
}

/**
 * ¿Se puede publicar contenido marcado «[MUESTRA]» en este entorno? Lanza si la variable tiene un
 * valor desconocido o si intenta permitirlo en producción: nunca se decide en silencio.
 */
export function contenidoMuestraPermitido(entorno: Entorno): boolean {
  const valor = entorno.CONTENIDO_MUESTRA_PERMITIDO?.trim().toLowerCase() ?? '';
  const produccion = esProduccion(entorno);
  if (valor === '') return !produccion;
  if (valor !== 'true' && valor !== 'false') {
    throw new Error(
      `CONTENIDO_MUESTRA_PERMITIDO debe ser true o false (valor actual: «${valor}»).`,
    );
  }
  if (valor === 'true' && produccion) {
    throw new Error(
      'CONTENIDO_MUESTRA_PERMITIDO=true no se admite en producción: el contenido de muestra nunca se publica ahí (#24).',
    );
  }
  return valor === 'true';
}

/** Textos que llevan la marca «[MUESTRA]» (sin distinguir mayúsculas). */
export function textosDeMuestra(textos: Iterable<string | null | undefined>): string[] {
  const marca = MARCA_MUESTRA.toLowerCase();
  return [...textos].filter(
    (t): t is string => typeof t === 'string' && t.toLowerCase().includes(marca),
  );
}

/**
 * Antes de publicar un curso: si alguno de sus textos (título, descripción, lecciones, nombres de
 * recursos, banco y enunciados) lleva «[MUESTRA]» y el entorno no lo permite, lanza
 * ContenidoMuestraNoPermitido. La API lo traduce a 422 junto con los demás requisitos de RN-CUR-02.
 */
export function verificarPublicacionSinMuestra(
  entorno: Entorno,
  textos: Iterable<string | null | undefined>,
): void {
  const marcados = textosDeMuestra(textos);
  if (marcados.length > 0 && !contenidoMuestraPermitido(entorno)) {
    throw new ContenidoMuestraNoPermitido(marcados);
  }
}
