import type { TransaccionPrisma } from '@novit/db';
import {
  claveDeEmpresa,
  CLAVE_MARCA_PREDETERMINADA,
  marcaPorClave,
  textoDeMarca,
} from '@novit/reglas';
import type { Font, Workbook } from 'exceljs';
import { type RGB, rgb } from 'pdf-lib';

/**
 * Marca de los PDF y Excel (T-172 #625, RN-ORG-07). Los documentos se escriben con los textos y los
 * colores de FeSeguros; en otra marca se cambian al dibujarlos. En FeSeguros no cambia ningún byte.
 */

/** Clave de la marca con la que se escribe a una empresa (RN-ORG-10: con sus palabras). */
export async function marcaDeEmpresa(tx: TransaccionPrisma, empresaId: string): Promise<string> {
  const e = await tx.empresa.findUniqueOrThrow({
    where: { id: empresaId },
    select: { tipo: true, aseguradora: { select: { clave: true, tipo: true } } },
  });
  return claveDeEmpresa(e);
}

export const hexARgb = (color: string): RGB => {
  const n = Number.parseInt(color.slice(1), 16);
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** Colores fijos de los documentos de FeSeguros y el de la paleta que los reemplaza. */
const EQUIVALENCIAS = [
  ['#287DA1', 'primario'],
  ['#1B3A4B', 'texto'],
  ['#5A7184', 'textoSecundario'],
  ['#E6F3FB', 'velo'],
  ['#F6F8FB', 'fondoResaltado'],
  ['#E4EAF2', 'borde'],
] as const;

/** Títulos y encabezados de los Excel. */
const AZUL_LIBRO = 'FF1B3A4B';

const mismo = (a: RGB, b: RGB): boolean =>
  Math.abs(a.red - b.red) + Math.abs(a.green - b.green) + Math.abs(a.blue - b.blue) < 0.002;

/** El color del documento en la marca; los de estado (rojo, ámbar, verde) y el blanco no cambian. */
export function colorDeMarca(color: RGB, clave: string | null | undefined): RGB {
  const m = marcaPorClave(clave);
  if (m.clave === CLAVE_MARCA_PREDETERMINADA) return color;
  const par = EQUIVALENCIAS.find(([de]) => mismo(color, hexARgb(de)));
  return par === undefined ? color : hexARgb(m.colores[par[1]]);
}

/** Pasa a la marca los textos, los colores y los nombres de las hojas de un libro ya armado. */
export function libroDeMarca(libro: Workbook, clave: string | null | undefined): void {
  const m = marcaPorClave(clave);
  if (m.clave === CLAVE_MARCA_PREDETERMINADA) return;
  const color = <T extends { argb?: string }>(c: T): T =>
    c.argb === AZUL_LIBRO ? { ...c, argb: `FF${m.colores.primario.slice(1)}` } : c;
  libro.creator = textoDeMarca(libro.creator, m);
  for (const hoja of libro.worksheets) {
    hoja.name = textoDeMarca(hoja.name, m);
    hoja.eachRow((fila) => {
      // La fila guarda su propia letra, aparte de la de sus celdas (T-177 #632). Se cambia en el sitio:
      // asignar `fila.font` la copiaría a todas las celdas.
      const letra = fila.font as Partial<Font> | undefined;
      if (letra?.color !== undefined) letra.color = color(letra.color);
      fila.eachCell((celda) => {
        if (typeof celda.value === 'string') celda.value = textoDeMarca(celda.value, m);
        // Sin estilo, exceljs los deja sin definir aunque sus tipos digan otra cosa.
        const { font, fill } = celda.style;
        if (font?.color !== undefined) celda.font = { ...font, color: color(font.color) };
        if (fill?.type === 'pattern' && fill.fgColor !== undefined) {
          celda.fill = { ...fill, fgColor: color(fill.fgColor) };
        }
      });
    });
  }
}
