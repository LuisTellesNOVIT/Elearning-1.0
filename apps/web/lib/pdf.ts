/**
 * PDF.js para el visor de PDF y presentaciones (HU-T05, #65). HU-T13 (#86): al descargar un curso con
 * PDF se piden también PDF.js y su worker, para que el service worker los guarde y el visor abra sin
 * conexión aunque el trabajador nunca haya abierto un PDF con señal (RN-PRO-07).
 */
export async function cargarPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  return pdfjs;
}

/** Carga PDF.js y pide su worker, así quedan en el caché del service worker. */
export async function prepararPdfSinConexion(): Promise<void> {
  const pdfjs = await cargarPdfJs();
  const r = await fetch(pdfjs.GlobalWorkerOptions.workerSrc);
  if (!r.ok) throw new Error(`No se pudo guardar el visor de PDF (${r.status}).`);
}
