import { LogoAseguradora, PieOperador } from '@novit/ui';
import type { ReactNode } from 'react';
import './acceso.css';

/**
 * WhatsApp de ayuda de FeSeguros del prototipo. El dato vive en aseguradora.whatsapp_soporte; la
 * pantalla de login es pública y aún no hay un endpoint público con la marca del portal (#59).
 */
const WHATSAPP_AYUDA = { visible: '949 153 262', enlace: 'https://wa.me/51949153262' };

/** Pantallas de acceso con la marca FeSeguros: foto de obra a la izquierda y formulario a la derecha. */
export default function LayoutAcceso({ children }: { children: ReactNode }) {
  return (
    <div className="acceso">
      <section className="acceso__portada" aria-label="Escuela de Prevención FeSeguros">
        {/* En el celular la portada está oculta: el logo blanco no se descarga (bug #400). */}
        <LogoAseguradora variante="blanco" alto={44} diferido />
        <p className="acceso__antetitulo">ESCUELA DE PREVENCIÓN · PORTAL DE CAPACITACIÓN</p>
        <p className="acceso__lema">Capacitación que te protege a ti y a tu familia</p>
        <p className="acceso__descripcion">
          Cursos de seguridad y salud en el trabajo, certificados y comunidades para los
          trabajadores de las empresas clientes de FeSeguros.
        </p>
        <div className="acceso__operador">
          <PieOperador />
        </div>
      </section>
      <main className="acceso__panel" id="contenido">
        <div className="acceso__formulario">
          <LogoAseguradora alto={46} />
          {children}
          <p className="acceso__ayuda">
            ¿Problemas para ingresar? Escríbenos por WhatsApp al{' '}
            <a href={WHATSAPP_AYUDA.enlace} target="_blank" rel="noopener noreferrer">
              {WHATSAPP_AYUDA.visible}
            </a>
          </p>
          {/* En el celular la portada no se muestra: el pie obligatorio va bajo el formulario. */}
          <div className="acceso__operador-movil">
            <PieOperador />
          </div>
        </div>
      </main>
    </div>
  );
}
