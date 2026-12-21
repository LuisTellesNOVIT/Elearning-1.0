import { Icono, LogoAseguradora, type NombreIcono, PieOperador } from '@novit/ui';
import type { ReactNode } from 'react';
import './acceso.css';

/**
 * WhatsApp de ayuda de FeSeguros del prototipo. El dato vive en aseguradora.whatsapp_soporte; la
 * pantalla de login es pública y aún no hay un endpoint público con la marca del portal (#59).
 */
const WHATSAPP_AYUDA = { visible: '949 153 262', enlace: 'https://wa.me/51949153262' };

/** Ventajas al pie del panel de la marca (T-102 #494, muestra aprobada, sección 3). */
const VENTAJAS: readonly { icono: NombreIcono; texto: string }[] = [
  { icono: 'celular', texto: 'Desde tu celular' },
  { icono: 'certificados', texto: 'Certificado con QR' },
  { icono: 'escudo', texto: 'Datos protegidos' },
];

/** Casco y escudo con check de la muestra aprobada (docs/diseno/muestra-renovacion.html). */
function Ilustracion() {
  return (
    <svg className="acceso__ilustracion" viewBox="0 0 320 260" aria-hidden="true" focusable="false">
      <circle cx="170" cy="140" r="120" fill="rgba(255,255,255,.06)" />
      <path d="M80 150a90 90 0 0 1 180 0z" fill="#F5B82E" />
      <path d="M150 62h40v92h-40z" fill="#E9A714" />
      <rect x="60" y="150" width="220" height="22" rx="11" fill="#F5B82E" />
      <path
        d="M170 182s46-20 46-58v-34l-46-17-46 17v34c0 38 46 58 46 58z"
        fill="#fff"
        opacity=".95"
        transform="translate(70 40) scale(.55)"
      />
      <path
        d="m146 112 12 12 24-24"
        stroke="#287DA1"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(70 40) scale(.55)"
      />
    </svg>
  );
}

/**
 * Pantallas de acceso con la marca FeSeguros (HU-T01 #59). T-102 (#494): igual a la sección 3 de
 * la muestra aprobada: logo blanco arriba, lema, ilustración y ventajas a la izquierda; formulario a
 * la derecha con el pie del operador al final.
 */
export default function LayoutAcceso({ children }: { children: ReactNode }) {
  return (
    <div className="acceso">
      <section className="acceso__portada" aria-label="Escuela de Prevención FeSeguros">
        {/* En el celular la portada está oculta: el logo blanco no se descarga (bug #400). */}
        <LogoAseguradora variante="blanco" alto={36} diferido />
        <div className="acceso__mensaje">
          <p className="acceso__lema">Capacitación que te protege a ti y a tu familia</p>
          <p className="acceso__descripcion">
            Escuela de Prevención: tus cursos de seguridad y salud en el trabajo, desde tu celular.
          </p>
        </div>
        <Ilustracion />
        <ul className="acceso__ventajas">
          {VENTAJAS.map((v) => (
            <li key={v.texto}>
              <Icono nombre={v.icono} tamano={16} />
              {v.texto}
            </li>
          ))}
        </ul>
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
          <div className="acceso__operador">
            <PieOperador />
          </div>
        </div>
      </main>
    </div>
  );
}
