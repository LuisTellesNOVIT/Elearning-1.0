'use client';
/**
 * PDF y presentación (HU-T05, #65). Se muestran página por página (diapositiva por diapositiva) con
 * PDF.js; la lección se completa al llegar a la última (RN-PRO-02, decisión #18). Una presentación
 * PPTX o PPT no se puede mostrar en el navegador: se descarga, y abrirla la completa (propuesta
 * conservadora de P-92). El texto de cada página queda disponible para lectores de pantalla.
 */
import { Alerta, Boton } from '@novit/ui';
import type { PDFDocumentProxy as Pdf } from 'pdfjs-dist';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Reproducir } from '../../../../../../lib/reproductor';
import estilos from './reproductor.module.css';

async function cargarPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  return pdfjs;
}

export function VisorPdf({
  archivo,
  esPresentacion,
  onFinal,
}: {
  archivo: NonNullable<Reproducir['archivo']>;
  esPresentacion: boolean;
  onFinal: () => void;
}) {
  const nombrePagina = esPresentacion ? 'Diapositiva' : 'Página';
  if (!archivo.visible_en_linea) {
    return (
      <div className={estilos.panel}>
        <p>
          Esta presentación no se puede mostrar en el navegador. Descárgala para verla completa.
        </p>
        <a
          className="fs-boton fs-boton--primario"
          href={archivo.url}
          download={archivo.nombre}
          onClick={onFinal}
        >
          Descargar presentación
        </a>
      </div>
    );
  }
  return <VisorPaginas archivo={archivo} nombrePagina={nombrePagina} onFinal={onFinal} />;
}

function VisorPaginas({
  archivo,
  nombrePagina,
  onFinal,
}: {
  archivo: NonNullable<Reproducir['archivo']>;
  nombrePagina: 'Página' | 'Diapositiva';
  onFinal: () => void;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<Pdf | null>(null);
  const [pagina, setPagina] = useState(1);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const final = useRef(false);
  const finalRef = useRef(onFinal);
  const id = useId();

  useEffect(() => {
    finalRef.current = onFinal;
  });

  useEffect(() => {
    const estado = { vigente: true };
    let destruir: (() => Promise<void>) | null = null;
    void (async () => {
      try {
        const pdfjs = await cargarPdfJs();
        const r = await fetch(archivo.url);
        if (!r.ok) throw new Error(String(r.status));
        const tarea = pdfjs.getDocument({ data: new Uint8Array(await r.arrayBuffer()) });
        destruir = () => tarea.destroy();
        const cargado = await tarea.promise;
        if (estado.vigente) setPdf(cargado);
      } catch {
        if (estado.vigente) {
          setError('No pudimos abrir el archivo. Revisa tu conexión e inténtalo de nuevo.');
        }
      }
    })();
    return () => {
      estado.vigente = false;
      void destruir?.();
    };
  }, [archivo.url]);

  const total = pdf?.numPages ?? 0;

  useEffect(() => {
    if (!pdf) return;
    let tarea: { cancel(): void; promise: Promise<void> } | null = null;
    const estado = { vigente: true };
    const vigente = () => estado.vigente;
    void (async () => {
      const p = await pdf.getPage(pagina);
      const canvas = lienzo.current;
      if (!vigente() || !canvas) return;
      const base = p.getViewport({ scale: 1 });
      const ancho = canvas.parentElement?.clientWidth ?? 800;
      const escala =
        Math.min(2, Math.max(0.5, ancho / base.width)) * (window.devicePixelRatio || 1);
      const viewport = p.getViewport({ scale: escala });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      tarea = p.render({ canvas, viewport });
      try {
        await tarea.promise;
      } catch {
        return;
      }
      const contenido = await p.getTextContent();
      if (!vigente()) return;
      setTexto(
        contenido.items
          .map((i) => ('str' in i ? i.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim(),
      );
      // RN-PRO-02: se completa al mostrar la última página o diapositiva.
      if (pagina === pdf.numPages && !final.current) {
        final.current = true;
        finalRef.current();
      }
    })();
    return () => {
      estado.vigente = false;
      tarea?.cancel();
    };
  }, [pdf, pagina]);

  const ir = useCallback(
    (n: number) => {
      if (total === 0) return;
      setPagina(Math.min(total, Math.max(1, n)));
    },
    [total],
  );

  if (error) return <Alerta tono="error">{error}</Alerta>;

  const minuscula = nombrePagina.toLowerCase();
  return (
    <div
      className={estilos.visor}
      role="region"
      aria-label={archivo.nombre}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'PageDown') ir(pagina + 1);
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') ir(pagina - 1);
      }}
    >
      {pdf ? null : (
        <p role="status" aria-busy="true">
          Cargando el archivo…
        </p>
      )}
      <canvas
        ref={lienzo}
        role="img"
        aria-label={total > 0 ? `${nombrePagina} ${pagina} de ${total}` : 'Cargando'}
        aria-describedby={`${id}-texto`}
      />
      <p id={`${id}-texto`} className={estilos.oculto}>
        {texto}
      </p>
      <div className={estilos.paginacion}>
        <Boton
          variante="secundario"
          disabled={pagina <= 1 || total === 0}
          onClick={() => {
            ir(pagina - 1);
          }}
        >
          ← {nombrePagina} anterior
        </Boton>
        <span className={estilos.paginaActual} role="status" aria-live="polite">
          {total > 0 ? `${nombrePagina} ${pagina} de ${total}` : ''}
        </span>
        <Boton
          variante="secundario"
          disabled={total === 0 || pagina >= total}
          onClick={() => {
            ir(pagina + 1);
          }}
        >
          {nombrePagina === 'Página' ? 'Página siguiente' : 'Diapositiva siguiente'} →
        </Boton>
        <a href={archivo.url} download={archivo.nombre} className="fs-boton fs-boton--texto">
          Descargar {minuscula === 'página' ? 'PDF' : 'presentación'}
        </a>
      </div>
    </div>
  );
}
