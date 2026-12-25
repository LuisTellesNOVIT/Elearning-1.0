import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoAseguradora, PieOperador } from '@novit/ui';
import { Cotizacion } from './cotizacion';
import estilos from './landing.module.css';

export const metadata: Metadata = {
  title: 'SCTR y Vida Ley para empresas, con capacitación · FeSeguros',
  description:
    'Cotiza el SCTR y el Vida Ley de tu empresa y capacita a tus trabajadores en la Escuela de Prevención FeSeguros.',
  // En pruebas no debe aparecer en los buscadores (T-161 #603).
  robots: { index: false, follow: false },
};

/** Sitio de FeSeguros para el seguro de sepelio, que atiende a las familias. */
const URL_SEPELIO = 'https://confiaenfeseguros.com.pe';
// Se lee aquí y no de lib/envio-lead: una constante de un módulo «use client» no llega al servidor.
const URL_PRIVACIDAD = process.env.NEXT_PUBLIC_LEADS_PRIVACIDAD_URL ?? '';
/** Número de WhatsApp de ventas, con código de país. Sin él no se muestra el botón. */
const WHATSAPP = (process.env.NEXT_PUBLIC_LANDING_WHATSAPP ?? '').replace(/\D/g, '');

const PASOS = [
  ['Contratas tu SCTR', 'La planilla del seguro sirve como lista de matrícula.'],
  ['Cada trabajador se activa solo', 'Escanea el QR de su empresa e ingresa con su DNI.'],
  ['Lleva sus cursos en el celular', 'Videos, ejercicios, casos prácticos y evaluación final.'],
  ['Descargas la evidencia', 'Certificados con QR y reportes de avance por sede y por curso.'],
] as const;

const CURSOS = [
  ['alt', 'Trabajos en altura'],
  ['loto', 'Riesgo eléctrico y bloqueo LOTO'],
  ['conf', 'Trabajos en espacios confinados'],
  ['epp', 'Uso correcto de EPP'],
  ['rcp', 'Primeros auxilios y RCP'],
  ['inc', 'Prevención y control de incendios'],
  ['matpel', 'Materiales peligrosos (MATPEL)'],
  ['mandef', 'Manejo defensivo en unidad minera'],
] as const;

const PREGUNTAS = [
  [
    '¿Qué es el SCTR?',
    'Es el Seguro Complementario de Trabajo de Riesgo. Protege a los trabajadores que realizan actividades de riesgo ante accidentes de trabajo y enfermedades profesionales. Un asesor te confirma qué cobertura corresponde a tu actividad.',
  ],
  [
    '¿Qué necesito para cotizar?',
    'El RUC de tu empresa, tu celular, tu correo y cuántos trabajadores tienes. Un asesor revisa el caso contigo y te pide lo que falte.',
  ],
  [
    '¿Cómo ingresan mis trabajadores a los cursos?',
    'La primera vez se activan con el QR o el enlace de su empresa: DNI, segundo apellido, un correo y un PIN. Después entran desde esta página con el botón «Ingresar a mis cursos».',
  ],
  [
    '¿Los certificados se pueden comprobar?',
    'Sí. Cada certificado lleva un QR que muestra si está vigente. Duran 1 año.',
  ],
] as const;

/**
 * Landing de FeSeguros (T-161 #603, pedido de NOVIT del 25/12/2026, amplía la decisión #46): vende el
 * SCTR junto con la Escuela de Prevención y lleva a la plataforma de cursos. Pública, sin sesión. La
 * cotización llega a la bandeja de Leads (RN-LEA-01). «Ver los cursos» abre el catálogo: sin sesión
 * pasa por Ingresar y vuelve ahí (T-136).
 */
export default function PaginaFeSeguros() {
  return (
    <div className={estilos.pagina}>
      <a className={estilos.saltar} href="#contenido">
        Ir al contenido
      </a>
      <header className={estilos.cabecera}>
        <div className={estilos.ancho}>
          <LogoAseguradora alto={36} />
          <nav aria-label="Secciones">
            <a href="#seguros">Seguros</a>
            <a href="#escuela">Escuela de Prevención</a>
            <a href="#cursos">Cursos</a>
            <a href="#preguntas">Preguntas</a>
          </nav>
          <Link className={estilos.ingresar} href="/ingresar">
            Ingresar<span>&nbsp;a mis cursos</span>
          </Link>
        </div>
      </header>

      <main id="contenido">
        <section className={estilos.portada}>
          <div
            className={estilos.foto}
            role="img"
            aria-label="Dos trabajadores con casco y chaleco revisan juntos una lista de seguridad"
          />
          <div className={estilos.mensaje}>
            <h1>SCTR para tu empresa, con capacitación para tus trabajadores</h1>
            <p>Empieza con tu RUC y tu celular. Un asesor te llama.</p>
            <Cotizacion />
          </div>
        </section>

        <section className={estilos.acceso} aria-label="Acceso a la plataforma de cursos">
          <div className={estilos.ancho}>
            <p>
              <strong>¿Ya eres parte de la Escuela?</strong> Continúa tus cursos y descarga tus
              certificados.
            </p>
            <Link href="/ingresar">Ingresar a la plataforma →</Link>
          </div>
        </section>

        <section className={estilos.banda} id="seguros">
          <div className={estilos.ancho}>
            <h2>¿A quién quieres proteger?</h2>
            <div className={estilos.caminos}>
              <article>
                <h3>A los trabajadores de mi empresa</h3>
                <dl>
                  <dt>SCTR Pensión</dt>
                  <dd>Para quienes realizan actividades de riesgo.</dd>
                  <dt>Vida Ley</dt>
                  <dd>El seguro de vida de los trabajadores en planilla.</dd>
                  <dt>Escuela de Prevención</dt>
                  <dd>Cursos, evaluaciones y certificados para tu equipo.</dd>
                </dl>
                <a className={estilos.boton} href="#cotizar">
                  Cotizar para mi empresa
                </a>
              </article>
              <article>
                <h3>A mi familia</h3>
                <dl>
                  <dt>Seguro de sepelio</dt>
                  <dd>Acompañamiento y respaldo para los tuyos en un momento difícil.</dd>
                </dl>
                <a className={estilos.botonClaro} href={URL_SEPELIO} rel="noopener">
                  Ver el seguro de sepelio
                </a>
              </article>
            </div>
          </div>
        </section>

        <section className={estilos.escuela} id="escuela">
          <div className={estilos.ancho}>
            <div className={estilos.titular}>
              <h2>Escuela de Prevención FeSeguros</h2>
              <p>Tus trabajadores se capacitan desde su celular y tú tienes la evidencia lista.</p>
            </div>
            <ol className={estilos.pasos}>
              {PASOS.map(([titulo, detalle]) => (
                <li key={titulo}>
                  <h3>{titulo}</h3>
                  <p>{detalle}</p>
                </li>
              ))}
            </ol>
            <div className={estilos.pantallas}>
              <figure className={estilos.celular}>
                <img
                  src="/marca/escuela-curso.jpg"
                  alt="Detalle del curso Trabajos en altura en el celular, con 60 % de avance y el botón Continuar curso"
                  width={520}
                  height={1040}
                  loading="lazy"
                />
                <figcaption>Lo que ve el trabajador</figcaption>
              </figure>
              <figure className={estilos.tablero}>
                <img
                  src="/marca/escuela-reportes.jpg"
                  alt="Reporte de avance de una empresa: cumplimiento, trabajadores al día, certificados por vencer y resultados por sede"
                  width={1100}
                  height={741}
                  loading="lazy"
                />
                <figcaption>Lo que ve la empresa. Los datos son de ejemplo.</figcaption>
              </figure>
            </div>
            <a className={estilos.boton} href="#cotizar">
              Quiero la Escuela para mi empresa
            </a>
          </div>
        </section>

        <section className={estilos.banda} id="cursos">
          <div className={estilos.ancho}>
            <div className={estilos.titular}>
              <h2>Cursos para los riesgos de tu operación</h2>
              <p>Cortos, en español y con práctica. Se pueden avanzar desde el celular.</p>
            </div>
            <ul className={estilos.cursos}>
              {CURSOS.map(([foto, titulo]) => (
                <li key={foto}>
                  <Link href="/catalogo" prefetch={false}>
                    <img
                      src={`/muestra/cursos/${foto}.jpg`}
                      alt=""
                      width={1024}
                      height={576}
                      loading="lazy"
                    />
                    <span>{titulo}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link className={estilos.botonClaro} href="/catalogo" prefetch={false}>
              Ver los cursos en la plataforma
            </Link>
            <p className={estilos.nota}>Para ver los cursos necesitas tu usuario de la Escuela.</p>
          </div>
        </section>

        <section className={estilos.preguntas} id="preguntas">
          <div className={estilos.ancho}>
            <h2>Preguntas frecuentes</h2>
            <div>
              {PREGUNTAS.map(([pregunta, respuesta]) => (
                <details key={pregunta}>
                  <summary>{pregunta}</summary>
                  <p>{respuesta}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={estilos.cierre}>
          <div className={estilos.ancho}>
            <h2>Protege a tu equipo y prepáralo para prevenir</h2>
            <div>
              <a className={estilos.boton} href="#cotizar">
                Quiero cotizar
              </a>
              <Link className={estilos.botonOscuro} href="/ingresar">
                Ingresar a mis cursos
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={estilos.pie}>
        <div className={estilos.ancho}>
          <LogoAseguradora alto={30} diferido />
          <nav aria-label="Enlaces del pie">
            <a href="#cotizar">Cotizar</a>
            <Link href="/ingresar">Plataforma de cursos</Link>
            <a href={URL_SEPELIO} rel="noopener">
              Seguro de sepelio
            </a>
            {URL_PRIVACIDAD !== '' ? <a href={URL_PRIVACIDAD}>Política de privacidad</a> : null}
          </nav>
          <PieOperador />
        </div>
      </footer>

      {WHATSAPP !== '' ? (
        <a
          className={estilos.whatsapp}
          href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hola, quiero información del SCTR para mi empresa.')}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Escríbenos por WhatsApp
        </a>
      ) : null}
    </div>
  );
}
