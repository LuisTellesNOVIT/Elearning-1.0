'use client';
/**
 * Mis certificados (HU-T08, #70; P-103 #201, punto 7): los certificados del trabajador con estado,
 * código, curso, emisión y vencimiento, y las acciones «Descargar PDF» y «Copiar enlace de
 * verificación». «Ver certificado» abre la verificación pública `/verificar/{codigo}` (T-76 #421,
 * prototipo `is.certificados`). El revocado se muestra «Revocado», sin descarga, sin enlace ni
 * «Ver certificado», y sin vigencia (P-97 #195). Sin
 * WhatsApp ni LinkedIn. Mientras haya una encuesta pendiente, el aviso «Cuéntanos tu experiencia»
 * (HU-T07 #84, P-114 #213); el recordatorio de la encuesta trae aquí (P-146 #284).
 */
import { Alerta, Boton, Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AvisosEncuesta } from '../../../components/encuestas-pendientes';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import {
  type CertificadoPropio,
  descargarPdf,
  misCertificados,
  tonoCertificado,
} from '../../../lib/certificados';
import { fechaCorta } from '../../../lib/cursos';
import estilos from './certificados.module.css';

export function PantallaCertificados() {
  return (
    <PortalConSesion portal="trabajador" titulo="Mis certificados">
      {() => <MisCertificados />}
    </PortalConSesion>
  );
}

function MisCertificados() {
  const [datos, setDatos] = useState<CertificadoPropio[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [descargando, setDescargando] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void misCertificados().then((r) => {
      if (!vigente) return;
      if (r.ok) setDatos(r.datos.datos);
      else setError(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, []);

  async function descargar(c: CertificadoPropio) {
    setDescargando(c.id);
    setAviso(null);
    const fallo = await descargarPdf(c);
    setDescargando(null);
    if (fallo) setAviso({ tono: 'error', texto: fallo });
  }

  async function copiar(c: CertificadoPropio) {
    const enlace = `${window.location.origin}${c.enlace_verificacion}`;
    try {
      await navigator.clipboard.writeText(enlace);
      setAviso({ tono: 'exito', texto: `Enlace de verificación copiado: ${enlace}` });
    } catch {
      setAviso({ tono: 'error', texto: `No pudimos copiar el enlace. Cópialo a mano: ${enlace}` });
    }
  }

  if (error) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <p role="status" aria-busy="true">
        Cargando tus certificados…
      </p>
    );
  }

  const porVencer = datos.filter((c) => c.estado.codigo === 'por_vencer').length;

  return (
    <div className={estilos.pantalla}>
      <p className={estilos.introduccion}>
        Tus certificados son verificables públicamente mediante código QR.
      </p>
      <AvisosEncuesta />
      {porVencer > 0 ? (
        <section className={estilos.recertificacion} aria-labelledby="titulo-recertificacion">
          <h2 id="titulo-recertificacion" className={estilos.recertificacionTitulo}>
            Recertificación anual
          </h2>
          <p>
            Las certificaciones de seguridad vencen cada 12 meses. Tienes{' '}
            <strong>
              {porVencer === 1
                ? '1 certificado por vencer'
                : `${porVencer} certificados por vencer`}
            </strong>{' '}
            — renuévalo antes de la fecha para mantener tu cumplimiento.
          </p>
        </section>
      ) : null}
      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {datos.length === 0 ? (
        <div className={estilos.vacio}>
          <p className={estilos.vacioTitulo}>Aún no tienes certificados.</p>
          <p>
            Aprueba la evaluación final de un curso para obtenerlo. Revisa{' '}
            <Link href="/mis-cursos">tus cursos</Link>.
          </p>
        </div>
      ) : (
        <ul className={estilos.grilla} aria-label="Mis certificados">
          {datos.map((c) => (
            <li key={c.id} className={estilos.tarjeta} data-certificado={c.codigo}>
              <div className={estilos.cabecera}>
                <span className={estilos.icono} aria-hidden="true">
                  🎓
                </span>
                <Etiqueta tono={tonoCertificado(c.estado.codigo)}>{c.estado.etiqueta}</Etiqueta>
              </div>
              <h2 className={estilos.curso}>{c.curso.titulo}</h2>
              <p className={estilos.fechas}>
                Emitido: {fechaCorta(c.emitido_en)}
                {c.vence_en ? ` · Vence: ${fechaCorta(c.vence_en)}` : ''}
              </p>
              <p className={estilos.codigo}>Código {c.codigo}</p>
              <div className={estilos.acciones}>
                {c.estado.codigo !== 'revocado' ? (
                  <Link
                    href={`/verificar/${encodeURIComponent(c.codigo)}`}
                    className={`fs-boton fs-boton--secundario ${estilos.recertificar}`}
                    aria-label={`Ver certificado de ${c.curso.titulo}`}
                  >
                    Ver certificado
                  </Link>
                ) : null}
                {c.descargable ? (
                  <Boton
                    cargando={descargando === c.id}
                    onClick={() => {
                      void descargar(c);
                    }}
                    aria-label={`Descargar PDF del certificado de ${c.curso.titulo}`}
                  >
                    Descargar PDF
                  </Boton>
                ) : null}
                {c.estado.codigo !== 'revocado' ? (
                  <Boton
                    variante="secundario"
                    onClick={() => {
                      void copiar(c);
                    }}
                    aria-label={`Copiar enlace de verificación del certificado de ${c.curso.titulo}`}
                  >
                    Copiar enlace de verificación
                  </Boton>
                ) : null}
                {c.estado.codigo === 'por_vencer' || c.estado.codigo === 'vencido' ? (
                  c.recertificacion ? (
                    <Link
                      href={`/cursos/${c.curso.id}`}
                      className={`fs-boton fs-boton--secundario ${estilos.recertificar}`}
                      aria-label={`Recertificar ${c.curso.titulo}`}
                    >
                      Recertificar
                    </Link>
                  ) : null
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
