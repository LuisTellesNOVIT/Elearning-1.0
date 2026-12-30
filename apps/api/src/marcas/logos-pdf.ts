// Logo a color de las marcas que no son la predeterminada, para los PDF (T-172 #625). Va dibujado con
// los trazos de su SVG: se ve nítido en cualquier zoom y en la impresión. FeSeguros sigue con su PNG.
import {
  LineCapStyle,
  LineJoinStyle,
  type PDFDocument,
  type PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineJoin,
} from 'pdf-lib';
import { marcaPorClave } from '@novit/reglas';
import { LOGO_GRANDIA_PNG_BASE64 } from './logo-grandia.js';

interface TrazosLogo {
  /** viewBox del SVG: origen y medidas. */
  caja: { x: number; y: number; ancho: number; alto: number };
  color: readonly [number, number, number];
  /** `grosor` 0: figura rellena. */
  trazos: readonly { d: string; grosor: number; redondo?: boolean }[];
}

/** Por `aseguradora.clave`. Sale de `sanna-logo.svg`. */
const TRAZOS: Readonly<Record<string, TrazosLogo>> = {
  sanna: {
    caja: { x: 84, y: 76, ancho: 1174, alto: 382 },
    color: [0x35, 0xad, 0x55],
    trazos: [
      {
        d: 'M155 209H128Q105 209 105 232V300Q105 323 128 323H192Q215 323 215 346V414Q215 437 238 437H299Q322 437 322 414V324Q322 314 315 307L221 215Q214 208 214 198V120Q214 97 237 97H299Q322 97 322 120V187Q322 209 345 209H407Q430 209 430 232V300Q430 323 407 323H384',
        grosor: 29,
        redondo: true,
      },
      {
        d: 'M611 222C594 206 575 206 567 206C548 206 533 216 533 233C533 253 550 258 570 263C592 268 609 276 609 297C609 316 592 326 571 326C552 326 536 319 522 304',
        grosor: 30,
      },
      {
        d: 'M640 337L696 193H726L781 337H747L736 308H684L673 337ZM695 280H726L711 238Z',
        grosor: 0,
      },
      {
        d: 'M804 193H833L898 280V193H930V337H902L837 250V337H804Z',
        grosor: 0,
      },
      {
        d: 'M959 193H988L1053 280V193H1085V337H1057L992 250V337H959Z',
        grosor: 0,
      },
      {
        d: 'M1115 337L1171 193H1201L1256 337H1222L1211 308H1159L1148 337ZM1170 280H1201L1186 238Z',
        grosor: 0,
      },
    ],
  },
};

/** Marcas cuyo logo solo existe como imagen. */
const IMAGENES: Readonly<Record<string, string>> = { grandia: LOGO_GRANDIA_PNG_BASE64 };

/** Logo listo para dibujar en una página, con sus proporciones. */
export interface LogoPdf {
  width: number;
  height: number;
  /** `x`, `y`: esquina inferior izquierda, como `drawImage`. */
  dibujar(p: PDFPage, o: { x: number; y: number; width: number; height: number }): void;
}

/** Logo de la marca; la que no tiene trazos ni imagen propia usa el PNG de FeSeguros que ya llevaba el documento. */
export async function logoDePdf(
  doc: PDFDocument,
  marca: string | null | undefined,
  pngPredeterminado: string,
): Promise<LogoPdf> {
  const { clave } = marcaPorClave(marca);
  const logo = TRAZOS[clave];
  if (logo === undefined) {
    const imagen = await doc.embedPng(Buffer.from(IMAGENES[clave] ?? pngPredeterminado, 'base64'));
    return {
      width: imagen.width,
      height: imagen.height,
      dibujar: (p, o) => {
        p.drawImage(imagen, o);
      },
    };
  }
  const { caja, trazos } = logo;
  const [r, g, b] = logo.color;
  const color = rgb(r / 255, g / 255, b / 255);
  return {
    width: caja.ancho,
    height: caja.alto,
    dibujar: (p, o) => {
      const escala = o.height / caja.alto;
      for (const t of trazos) {
        p.pushOperators(
          pushGraphicsState(),
          setLineJoin(t.redondo === true ? LineJoinStyle.Round : LineJoinStyle.Miter),
        );
        p.drawSvgPath(t.d, {
          x: o.x - caja.x * escala,
          y: o.y + o.height + caja.y * escala,
          scale: escala,
          ...(t.grosor === 0
            ? { color }
            : {
                borderColor: color,
                borderWidth: t.grosor,
                borderLineCap: t.redondo === true ? LineCapStyle.Round : LineCapStyle.Butt,
              }),
        });
        p.pushOperators(popGraphicsState());
      }
    },
  };
}
