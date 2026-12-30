'use client';
/**
 * Panel de la marca y marco del formulario de las pantallas de acceso (HU-T01 #59, T-108 #513). Desde
 * T-173 (#626) cada aseguradora tiene el suyo: FeSeguros conserva la opción A aprobada por NOVIT el
 * 22/12/2026 y SANNA usa su verde liso con el logo blanco y su ilustración de la familia.
 */
import { CLAVE_MARCA_PREDETERMINADA } from '@novit/reglas';
import { LogoAseguradora, PieOperador } from '@novit/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { useTexto, useMarca } from '../../components/marca';
import { aseguradoraDe } from '../../lib/marca';
import { llamarApi } from '../../lib/sesion';

/**
 * WhatsApp de ayuda de FeSeguros del prototipo. El dato vive en aseguradora.whatsapp_soporte; la
 * pantalla de login es pública y aún no hay un endpoint público con la marca del portal (#59).
 */
const WHATSAPP_AYUDA = { visible: '949 153 262', enlace: 'https://wa.me/51949153262' };

/** Logo de NOVIT en blanco con su punto turquesa, para fondos oscuros (`public/marca/`). */
const LOGO_NOVIT = { url: '/marca/novit-logo-blanco.png', ancho: 80, alto: 32 };

/**
 * La plataforma de un vistazo (T-108 #513): el avance de un curso y el certificado con QR. Son un
 * dibujo, no datos de la persona: los lectores de pantalla no los anuncian.
 */
function VistaPlataforma() {
  return (
    <div className="acceso__vista" aria-hidden="true">
      <div className="acceso__tarjeta">
        <span className="acceso__tarjeta-apoyo">Trabajos en altura</span>
        <span className="acceso__tarjeta-titulo">Tu avance: 80%</span>
        <span className="acceso__barra" />
      </div>
      <div className="acceso__tarjeta acceso__tarjeta--fila">
        <svg width="54" height="54" viewBox="0 0 7 7" focusable="false">
          <path
            fill="var(--color-noche)"
            fillRule="evenodd"
            d="M0 0h3v3H0zM.5.5v2h2v-2zM4 0h3v3H4zM4.5.5v2h2v-2zM0 4h3v3H0zM.5 4.5v2h2v-2zM1 1h1v1H1zM5 1h1v1H5zM1 5h1v1H1zM4 4h1v1H4zM6 4h1v1H6zM5 5h1v1H5zM4 6h1v1H4zM6 6h1v1H6z"
          />
        </svg>
        <span>
          <span className="acceso__tarjeta-titulo">Certificado</span>
          <span className="acceso__tarjeta-apoyo">Se verifica con QR</span>
        </span>
      </div>
    </div>
  );
}

function PortadaSeguros() {
  const tx = useTexto();
  const aseguradora = aseguradoraDe(useMarca());
  return (
    <section className="acceso__portada" aria-label={tx('Escuela de Prevención FeSeguros')}>
      {/* En el celular la portada está oculta: el logo blanco no se descarga (bug #400). */}
      <LogoAseguradora variante="blanco" alto={44} diferido aseguradora={aseguradora} />
      <VistaPlataforma />
      <div className="acceso__mensaje">
        <p className="acceso__lema">Capacitación que te protege a ti y a tu familia</p>
        <p className="acceso__descripcion">
          {tx(
            'Escuela de Prevención: tus cursos de seguridad y salud en el trabajo, desde tu celular.',
          )}
        </p>
        <p className="acceso__novit">
          Plataforma operada por
          {/* PNG de 18 KB en carga diferida: no pasa por el optimizador, como el logo de FeSeguros. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={LOGO_NOVIT.url}
            alt="NOVIT Learning"
            width={LOGO_NOVIT.ancho}
            height={LOGO_NOVIT.alto}
            loading="lazy"
          />
        </p>
      </div>
    </section>
  );
}

function PortadaSanna() {
  const aseguradora = aseguradoraDe(useMarca());
  return (
    <section
      className="acceso__portada acceso__portada--sanna"
      aria-label={`${aseguradora.nombre_portal} ${aseguradora.razon_social}`}
    >
      <LogoAseguradora variante="blanco" alto={56} aseguradora={aseguradora} />
      <div className="acceso__mensaje">
        <p className="acceso__lema">Cuidarte también es algo que se aprende</p>
        <p className="acceso__descripcion">
          Escuela de Salud: cursos cortos para ti y tu familia, desde tu celular.
        </p>
      </div>
      {/* SVG propio de 11 KB: no pasa por el optimizador de imágenes. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="acceso__familia"
        src="/marca/sanna/familia.svg#svgView(viewBox(-40,0,780,580))"
        alt=""
        width={780}
        height={580}
      />
      <p className="acceso__novit">Plataforma operada por NOVIT Learning</p>
    </section>
  );
}

/** Ayuda de una marca sin número fijo en la pantalla: el WhatsApp de su aseguradora, si lo tiene. */
function AyudaDeMarca({ clave, sinNumero }: { clave: string; sinNumero: string }) {
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  useEffect(() => {
    let montado = true;
    void llamarApi<{ whatsapp_soporte?: string | null }>(`/marcas/${clave}`, {
      metodo: 'GET',
    }).then((r) => {
      if (montado && r.ok) setWhatsapp(r.datos.whatsapp_soporte ?? null);
    });
    return () => {
      montado = false;
    };
  }, [clave]);
  const numero = whatsapp?.replace(/\D/g, '') ?? '';
  if (numero === '') return <>¿Problemas para ingresar? {sinNumero}</>;
  return (
    <>
      ¿Problemas para ingresar? Escríbenos por WhatsApp al{' '}
      <a href={`https://wa.me/${numero}`} target="_blank" rel="noopener noreferrer">
        {whatsapp}
      </a>
    </>
  );
}

export function PanelAcceso({ children }: { children: ReactNode }) {
  const m = useMarca();
  const sanna = m.clave === 'sanna';
  return (
    <div className={sanna ? 'acceso acceso--sanna' : 'acceso'} data-marca-html={m.clave}>
      {sanna ? <PortadaSanna /> : <PortadaSeguros />}
      <main className="acceso__panel" id="contenido">
        <div className="acceso__formulario">
          {/* Solo en el celular, donde no hay panel de la marca (acceso.css). */}
          {sanna ? null : <LogoAseguradora alto={46} aseguradora={aseguradoraDe(m)} />}
          {children}
          <p className="acceso__ayuda">
            {m.clave !== CLAVE_MARCA_PREDETERMINADA ? (
              <AyudaDeMarca
                clave={m.clave}
                sinNumero={
                  sanna
                    ? 'Pide ayuda a tu asesor de salud.'
                    : 'Pide ayuda al administrador de tu empresa.'
                }
              />
            ) : (
              <>
                ¿Problemas para ingresar? Escríbenos por WhatsApp al{' '}
                <a href={WHATSAPP_AYUDA.enlace} target="_blank" rel="noopener noreferrer">
                  {WHATSAPP_AYUDA.visible}
                </a>
              </>
            )}
          </p>
          {/* En escritorio el operador va en el panel de la marca, con su logo. */}
          <div className="acceso__operador">
            <PieOperador />
          </div>
        </div>
      </main>
    </div>
  );
}
