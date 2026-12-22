import { LogoAseguradora, PieOperador } from '@novit/ui';
import type { ReactNode } from 'react';
import './acceso.css';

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
            fill="#0B2A3A"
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

/**
 * Pantallas de acceso con la marca FeSeguros (HU-T01 #59). T-108 (#513), opción A aprobada por NOVIT
 * el 22/12/2026: foto de trabajadores a todo el panel, con el logo de FeSeguros arriba, la
 * plataforma en dos tarjetas, el lema y el logo de NOVIT como operador; el formulario, a la derecha.
 */
export default function LayoutAcceso({ children }: { children: ReactNode }) {
  return (
    <div className="acceso">
      <section className="acceso__portada" aria-label="Escuela de Prevención FeSeguros">
        {/* En el celular la portada está oculta: el logo blanco no se descarga (bug #400). */}
        <LogoAseguradora variante="blanco" alto={44} diferido />
        <VistaPlataforma />
        <div className="acceso__mensaje">
          <p className="acceso__lema">Capacitación que te protege a ti y a tu familia</p>
          <p className="acceso__descripcion">
            Escuela de Prevención: tus cursos de seguridad y salud en el trabajo, desde tu celular.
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
      <main className="acceso__panel" id="contenido">
        <div className="acceso__formulario">
          {/* Solo en el celular, donde no hay panel de la marca (acceso.css). */}
          <LogoAseguradora alto={46} />
          {children}
          <p className="acceso__ayuda">
            ¿Problemas para ingresar? Escríbenos por WhatsApp al{' '}
            <a href={WHATSAPP_AYUDA.enlace} target="_blank" rel="noopener noreferrer">
              {WHATSAPP_AYUDA.visible}
            </a>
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
