/**
 * Guiones en línea de la precarga (bug #400): `GuionPrecarga` va una vez en el <head> y define
 * `window.__novitPrecarga`; `PrecargaApi` pide las rutas iniciales de una pantalla mientras el
 * navegador descarga el JavaScript. Son componentes de servidor: el guion solo corre en la carga
 * completa de la página; al navegar dentro del portal, las pantallas piden sus datos como siempre.
 */
import { GUION_PRECARGA, guionPedir, type RutaPrecarga } from '../lib/precarga';

export function GuionPrecarga() {
  return <script dangerouslySetInnerHTML={{ __html: GUION_PRECARGA }} />;
}

export function PrecargaApi({
  rutas,
  conSesion = true,
}: {
  rutas: RutaPrecarga[];
  conSesion?: boolean;
}) {
  return <script dangerouslySetInnerHTML={{ __html: guionPedir(rutas, conSesion) }} />;
}
