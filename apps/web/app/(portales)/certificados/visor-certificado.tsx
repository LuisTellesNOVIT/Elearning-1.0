'use client';
/**
 * «Ver certificado» (pedido de NOVIT, 20/12/2026): muestra el PDF emitido (GET /certificados/{id}/pdf)
 * dentro del portal y permite exportarlo. La verificación pública /verificar/{codigo} queda para quien
 * escanea el QR o recibe el enlace. PDF.js se carga recién al abrir la ventana.
 */
import { Alerta, Boton } from '@novit/ui';
import { useEffect, useRef, useState } from 'react';
import { type CertificadoPropio, guardarPdf, obtenerPdf } from '../../../lib/certificados';
import { fechaCorta } from '../../../lib/cursos';
import { cargarPdfJs } from '../../../lib/pdf';
import estilos from './certificados.module.css';

const ERROR_VISOR =
  'No pudimos mostrar el certificado en este navegador. Puedes exportarlo a PDF para verlo.';

export function VisorCertificado({
  certificado: c,
  onCerrar,
}: {
  certificado: CertificadoPropio;
  onCerrar: () => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La ventana nativa retiene el foco, se cierra con Esc y devuelve el foco al botón.
  useEffect(() => {
    const v = ventana.current;
    if (v && !v.open) v.showModal();
  }, []);

  useEffect(() => {
    const estado = { vigente: true };
    const vigente = () => estado.vigente;
    let destruir: (() => Promise<void>) | null = null;
    void (async () => {
      const r = await obtenerPdf({ id: c.id });
      if (!vigente()) return;
      if ('error' in r) {
        setError(r.error);
        return;
      }
      setPdf(r.pdf);
      try {
        const pdfjs = await cargarPdfJs();
        const tarea = pdfjs.getDocument({ data: new Uint8Array(await r.pdf.arrayBuffer()) });
        destruir = () => tarea.destroy();
        const pagina = await (await tarea.promise).getPage(1);
        const canvas = lienzo.current;
        if (!vigente() || !canvas) return;
        const ancho = canvas.parentElement?.clientWidth ?? 800;
        // Al menos el doble de resolución: en el celular se amplía con los dedos y sigue nítido.
        const escala =
          (ancho / pagina.getViewport({ scale: 1 }).width) *
          Math.max(2, window.devicePixelRatio || 1);
        const viewport = pagina.getViewport({ scale: escala });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        await pagina.render({ canvas, viewport }).promise;
        if (vigente()) setListo(true);
      } catch {
        if (vigente()) setError(ERROR_VISOR);
      }
    })();
    return () => {
      estado.vigente = false;
      void destruir?.();
    };
  }, [c.id]);

  return (
    <dialog
      ref={ventana}
      className={estilos.visor}
      aria-labelledby="titulo-visor"
      onClose={onCerrar}
      onClick={(e) => {
        // Un clic fuera del contenido cae en la propia ventana: es el fondo.
        if (e.target === e.currentTarget) ventana.current?.close();
      }}
    >
      <div className={estilos.visorContenido}>
        <div className={estilos.visorCabecera}>
          <div className={estilos.visorTitulos}>
            <h2 id="titulo-visor" className={estilos.visorTitulo}>
              {c.curso.titulo}
            </h2>
            <p className={estilos.codigo}>{c.codigo}</p>
          </div>
          <div className={estilos.visorAcciones}>
            <Boton
              disabled={pdf === null}
              onClick={() => {
                if (pdf) guardarPdf(c.codigo, pdf);
              }}
            >
              Exportar a PDF
            </Boton>
            <Boton variante="secundario" onClick={() => ventana.current?.close()}>
              Cerrar
            </Boton>
          </div>
        </div>
        {error ? <Alerta tono="error">{error}</Alerta> : null}
        {error ? null : (
          <div className={estilos.hoja} aria-busy={!listo}>
            {listo ? null : (
              <p role="status" className={estilos.hojaCargando}>
                Abriendo tu certificado…
              </p>
            )}
            <canvas
              ref={lienzo}
              role="img"
              aria-label={`Certificado de ${c.curso.titulo}, código ${c.codigo}, nota ${c.nota.toFixed(1)}, emitido el ${fechaCorta(c.emitido_en)}${c.vence_en ? ` y vence el ${fechaCorta(c.vence_en)}` : ''}`}
            />
          </div>
        )}
      </div>
    </dialog>
  );
}
