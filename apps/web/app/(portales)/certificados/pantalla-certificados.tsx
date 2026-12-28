'use client';
/**
 * Mis certificados (HU-T08, #70; P-103 #201, punto 7): los certificados del trabajador con estado,
 * código, curso, emisión y vencimiento, y las acciones «Descargar PDF» y «Copiar enlace de
 * verificación». «Ver certificado» muestra el PDF emitido y permite exportarlo (NOVIT,
 * 20/12/2026). El revocado se muestra «Revocado», sin descarga, sin enlace ni
 * «Ver certificado», y sin vigencia (P-97 #195). Sin
 * WhatsApp ni LinkedIn. Mientras haya una encuesta pendiente, el aviso «Cuéntanos tu experiencia»
 * (HU-T07 #84, P-114 #213); el recordatorio de la encuesta trae aquí (P-146 #284).
 *
 * Diseño pedido por NOVIT el 20/12/2026: un resumen con los certificados vigentes y el próximo
 * vencimiento, y cada certificado como un diploma con su sello, la vigencia que le queda y una sola
 * acción principal (recertificar si hace falta; si no, descargar).
 */
import { Alerta, Boton, Cargando, Etiqueta, Icono, Silueta, Vacio } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AvisosEncuesta } from '../../../components/encuestas-pendientes';
import { useMarca } from '../../../components/marca';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import {
  type CertificadoPropio,
  descargarPdf,
  misCertificados,
  tonoCertificado,
} from '../../../lib/certificados';
import { fechaCorta } from '../../../lib/cursos';
import { diasDeVigencia, textoVigencia, vigenciaRestante } from '../../../lib/vigencia';
import { VisorCertificado } from './visor-certificado';
import estilos from './certificados.module.css';

export function PantallaCertificados() {
  return (
    <PortalConSesion portal="trabajador" titulo="Mis certificados">
      {() => <MisCertificados />}
    </PortalConSesion>
  );
}

function MisCertificados() {
  const deSalud = useMarca().tipo === 'iafas';
  const [datos, setDatos] = useState<CertificadoPropio[] | null>(null);
  /** Certificado abierto con «Ver certificado». */
  const [visto, setVisto] = useState<CertificadoPropio | null>(null);
  /** Momento en que llegaron los datos: con él se cuentan los días de vigencia. */
  const [ahora, setAhora] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [descargando, setDescargando] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void misCertificados().then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setAhora(Date.now());
        setDatos(r.datos.datos);
        // T-168 (#615): «Cómo estoy» de Inicio trae directo a un certificado propio.
        const pedido = new URLSearchParams(window.location.search).get('ver');
        const elegido = r.datos.datos.find(
          (c) => c.id === pedido && c.estado.codigo !== 'revocado',
        );
        if (elegido) setVisto(elegido);
      } else setError(r.error.mensaje);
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
      <Cargando texto="Cargando tus certificados…" className={estilos.carga}>
        <Silueta forma="tarjeta" alto={120} />
        <span className={estilos.grilla}>
          {[0, 1, 2].map((i) => (
            <Silueta key={i} forma="tarjeta" alto={260} />
          ))}
        </span>
      </Cargando>
    );
  }

  const porVencer = datos.filter((c) => c.estado.codigo === 'por_vencer').length;

  return (
    <div className={estilos.pantalla}>
      <Resumen datos={datos} ahora={ahora} />
      <AvisosEncuesta />
      {porVencer > 0 ? (
        <section className={estilos.recertificacion} aria-labelledby="titulo-recertificacion">
          <span className={estilos.recertificacionIcono} aria-hidden="true">
            <Icono nombre="alerta" tamano={20} />
          </span>
          <div>
            <h2 id="titulo-recertificacion" className={estilos.recertificacionTitulo}>
              Recertificación anual
            </h2>
            <p>
              {deSalud
                ? 'Tus certificados vencen cada 12 meses.'
                : 'Las certificaciones de seguridad vencen cada 12 meses.'}{' '}
              Tienes{' '}
              <strong>
                {porVencer === 1
                  ? '1 certificado por vencer'
                  : `${porVencer} certificados por vencer`}
              </strong>{' '}
              — renuévalo antes de la fecha para mantener tu cumplimiento.
            </p>
          </div>
        </section>
      ) : null}
      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {datos.length === 0 ? (
        <Vacio
          icono="certificados"
          texto="Aún no tienes certificados."
          detalle={
            <>
              Aprueba la evaluación final de un curso para obtenerlo. Revisa{' '}
              <Link href="/mis-cursos">tus cursos</Link>.
            </>
          }
        />
      ) : (
        <ul className={estilos.grilla} aria-label="Mis certificados">
          {datos.map((c) => (
            <Diploma
              key={c.id}
              certificado={c}
              ahora={ahora}
              descargando={descargando === c.id}
              onVer={() => {
                setVisto(c);
              }}
              onDescargar={() => void descargar(c)}
              onCopiar={() => void copiar(c)}
            />
          ))}
        </ul>
      )}
      {visto ? (
        <VisorCertificado
          certificado={visto}
          onCerrar={() => {
            setVisto(null);
            // Al recargar no se vuelve a abrir solo.
            if (window.location.search !== '') {
              window.history.replaceState(window.history.state, '', window.location.pathname);
            }
          }}
        />
      ) : null}
    </div>
  );
}

/** Franja superior: cuántos certificados siguen vigentes y cuándo vence el próximo. */
function Resumen({ datos, ahora }: { datos: CertificadoPropio[]; ahora: number }) {
  const cuenta = (codigo: CertificadoPropio['estado']['codigo']) =>
    datos.filter((c) => c.estado.codigo === codigo).length;
  const vigentes = cuenta('vigente');
  const porVencer = cuenta('por_vencer');
  const vencidos = cuenta('vencido');
  // Los que todavía valen: un certificado por vencer sigue sirviendo hasta su fecha.
  const validos = vigentes + porVencer;
  const proximo = datos
    .filter((c) => c.estado.codigo === 'vigente' || c.estado.codigo === 'por_vencer')
    .map((c) => c.vence_en)
    .filter((v): v is string => v !== null)
    .sort()[0];

  return (
    <section className={estilos.resumen} aria-labelledby="titulo-resumen">
      <span className={estilos.resumenSello} aria-hidden="true">
        <Medalla />
      </span>
      <div className={estilos.resumenTexto}>
        <h2 id="titulo-resumen" className={estilos.resumenTitulo}>
          {validos === 0
            ? 'Tu próximo certificado te espera'
            : validos === 1
              ? 'Tienes 1 certificado que te respalda'
              : `Tienes ${validos} certificados que te respaldan`}
        </h2>
        <p>Tus certificados son verificables públicamente mediante código QR.</p>
        {proximo ? (
          <p className={estilos.resumenProximo}>
            Próximo vencimiento: <strong>{fechaCorta(proximo)}</strong> ·{' '}
            {textoVigencia(diasDeVigencia(proximo, ahora))}
          </p>
        ) : null}
      </div>
      {datos.length > 0 ? (
        <dl className={estilos.cifras}>
          <Cifra etiqueta="Vigentes" valor={vigentes} />
          <Cifra etiqueta="Por vencer" valor={porVencer} />
          <Cifra etiqueta="Vencidos" valor={vencidos} />
        </dl>
      ) : null}
    </section>
  );
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  return (
    <div className={estilos.cifra}>
      <dt>{etiqueta}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

function Diploma({
  certificado: c,
  ahora,
  descargando,
  onVer,
  onDescargar,
  onCopiar,
}: {
  certificado: CertificadoPropio;
  ahora: number;
  descargando: boolean;
  onVer: () => void;
  onDescargar: () => void;
  onCopiar: () => void;
}) {
  const revocado = c.estado.codigo === 'revocado';
  const recertificar =
    (c.estado.codigo === 'por_vencer' || c.estado.codigo === 'vencido') &&
    c.recertificacion !== null;
  const dias = revocado || c.vence_en === null ? null : diasDeVigencia(c.vence_en, ahora);

  return (
    <li className={estilos.tarjeta} data-certificado={c.codigo} data-estado={c.estado.codigo}>
      <div className={estilos.diploma}>
        <div className={estilos.cabecera}>
          <span className={estilos.sello} aria-hidden="true">
            <Medalla />
          </span>
          <Etiqueta tono={tonoCertificado(c.estado.codigo)}>{c.estado.etiqueta}</Etiqueta>
        </div>
        <h2 className={estilos.curso}>{c.curso.titulo}</h2>
        <p className={estilos.codigo}>Código {c.codigo}</p>
      </div>
      <div className={estilos.cuerpo}>
        <p className={estilos.fechas}>
          <span>Emitido: {fechaCorta(c.emitido_en)}</span>
          {c.vence_en ? <span>{` · Vence: ${fechaCorta(c.vence_en)}`}</span> : null}
        </p>
        {dias !== null && c.vence_en !== null ? (
          <div className={estilos.vigencia}>
            <span className={estilos.vigenciaTexto}>{textoVigencia(dias)}</span>
            {/* Decorativa: el texto de arriba dice lo mismo. */}
            <span className={estilos.vigenciaPista} aria-hidden="true">
              <span
                className={estilos.vigenciaBarra}
                style={{ width: `${vigenciaRestante(c.emitido_en, c.vence_en, ahora)}%` }}
              />
            </span>
          </div>
        ) : null}
        {revocado ? null : (
          <div className={estilos.acciones}>
            {recertificar ? (
              <Link
                href={`/cursos/${c.curso.id}`}
                className={`fs-boton fs-boton--primario ${estilos.principal}`}
                aria-label={`Recertificar ${c.curso.titulo}`}
              >
                Recertificar
              </Link>
            ) : null}
            {c.descargable ? (
              <Boton
                variante={recertificar ? 'secundario' : 'primario'}
                className={recertificar ? undefined : estilos.principal}
                cargando={descargando}
                onClick={onDescargar}
                aria-label={`Descargar PDF del certificado de ${c.curso.titulo}`}
              >
                Descargar PDF
              </Boton>
            ) : null}
            <Boton
              variante="secundario"
              onClick={onVer}
              aria-haspopup="dialog"
              aria-label={`Ver certificado de ${c.curso.titulo}`}
            >
              Ver certificado
            </Boton>
            <button
              type="button"
              className={estilos.copiar}
              onClick={onCopiar}
              aria-label={`Copiar enlace de verificación del certificado de ${c.curso.titulo}`}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
              </svg>
              Copiar enlace de verificación
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

/** Medalla con cinta: el sello del certificado. Toma el color del texto. */
function Medalla() {
  return (
    <svg viewBox="0 0 48 48">
      <path
        className={estilos.cinta}
        d="M16 27 11 44l7-3.2L22.5 46 25 30M32 27l5 17-7-3.2L25.5 46 23 30"
      />
      <path
        className={estilos.roseta}
        d="m24 2 4 3.3 5-1 1.8 4.8 4.8 1.8-1 5 3.4 4-3.4 4 1 5-4.8 1.8L33 35.6l-5-1-4 3.4-4-3.4-5 1-1.8-4.9-4.8-1.8 1-5-3.4-4 3.4-4-1-5 4.8-1.8L15 4.300l5 1z"
      />
      <path className={estilos.visto} d="m16.5 20.2 5.200 5.200 10-10.4" />
    </svg>
  );
}
