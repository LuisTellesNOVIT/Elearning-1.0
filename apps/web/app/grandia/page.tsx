import { marcaPorClave } from '@novit/reglas';
import { LogoAseguradora, PieOperador } from '@novit/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { metadatosDeMarca } from '../../lib/app-instalada';
import { aseguradoraDe, cssSinGuion, rutaIngresar } from '../../lib/marca';
import { Cotizacion } from '../feseguros/cotizacion';
import estilos from '../feseguros/landing.module.css';
import { PASOS, PREGUNTAS, TEMAS, TOTAL_CURSOS } from './datos';
import propios from './landing.module.css';

const MARCA = marcaPorClave('grandia');
const INGRESAR = rutaIngresar(MARCA.clave);
const CATALOGO = `/catalogo?marca=${MARCA.clave}`;

export const metadata: Metadata = {
  ...metadatosDeMarca(MARCA),
  title: `${MARCA.nombrePortal} · ${MARCA.nombre}`,
  description: 'Cursos de seguridad y salud en el trabajo para los trabajadores de tu empresa.',
  // Página de demostración: no debe aparecer en los buscadores.
  robots: { index: false, follow: false },
};

/**
 * Landing de cursos de Grandia (T-179 #635), con la base de la de FeSeguros: primero la Escuela y sus 30
 * cursos, después el SCTR Salud y los planes. Grandia es una EPS: no ofrece Vida Ley ni sepelio. Lleva a
 * su propio ingreso y las solicitudes llegan a su bandeja de Leads (RN-LEA-01).
 */
export default function PaginaGrandia() {
  const aseguradora = aseguradoraDe(MARCA);
  return (
    <div className={estilos.pagina}>
      <noscript>
        <style>{cssSinGuion(MARCA)}</style>
      </noscript>
      <a className={estilos.saltar} href="#contenido">
        Ir al contenido
      </a>
      <header className={estilos.cabecera}>
        <div className={estilos.ancho}>
          <Link href="/grandia" className={propios.logo}>
            <LogoAseguradora alto={42} aseguradora={aseguradora} />
          </Link>
          <nav aria-label="Secciones">
            <a href="#cursos">Cursos</a>
            <a href="#escuela">Cómo funciona</a>
            <a href="#planes">SCTR y planes</a>
            <a href="#preguntas">Preguntas</a>
          </nav>
          <Link className={estilos.ingresar} href={INGRESAR}>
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
            <h1>Cuidar a tu equipo empieza por prevenir</h1>
            <p>
              {TOTAL_CURSOS} cursos de seguridad y salud en el trabajo, con práctica y certificado,
              desde el celular.
            </p>
            <div className={propios.acciones}>
              <Link className={estilos.boton} href={INGRESAR}>
                Ingresar a mis cursos
              </Link>
              <a className={estilos.botonOscuro} href="#cursos">
                Ver los {TOTAL_CURSOS} cursos
              </a>
            </div>
          </div>
        </section>

        <section className={estilos.banda} id="cursos">
          <div className={estilos.ancho}>
            <div className={estilos.titular}>
              <h2>Cursos para los riesgos de tu operación</h2>
              <p>Cortos, en español y con práctica. Se pueden avanzar desde el celular.</p>
            </div>
            {TEMAS.map((tema) => (
              <section key={tema.id} className={propios.tema} aria-labelledby={`tema-${tema.id}`}>
                <h3 id={`tema-${tema.id}`}>
                  {tema.titulo} <span>{tema.cursos.length} cursos</span>
                </h3>
                <ul className={propios.cursos}>
                  {tema.cursos.map(([codigo, titulo]) => (
                    <li key={codigo}>
                      <Link href={CATALOGO} prefetch={false}>
                        <img
                          src={`/muestra/cursos/${codigo.toLowerCase()}.jpg`}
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
              </section>
            ))}
            <Link className={estilos.botonClaro} href={CATALOGO} prefetch={false}>
              Ver los cursos en la plataforma
            </Link>
            <p className={estilos.nota}>
              Para llevar los cursos necesitas tu usuario de la Escuela.
            </p>
          </div>
        </section>

        <section className={estilos.escuela} id="escuela">
          <div className={estilos.ancho}>
            <div className={estilos.titular}>
              <h2>Así funciona la Escuela de Prevención</h2>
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
                  src="/marca/grandia-curso.jpg"
                  alt="Detalle del curso Trabajos en altura en el celular, con el avance del trabajador"
                  width={520}
                  height={1040}
                  loading="lazy"
                />
                <figcaption>Lo que ve el trabajador</figcaption>
              </figure>
              <figure className={estilos.tablero}>
                <img
                  src="/marca/grandia-reportes.jpg"
                  alt="Reporte de avance de una empresa: cumplimiento, trabajadores al día y resultados por sede"
                  width={1100}
                  height={741}
                  loading="lazy"
                />
                <figcaption>Lo que ve la empresa. Los datos son de ejemplo.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className={estilos.banda} id="planes">
          <div className={`${estilos.ancho ?? ''} ${propios.planes ?? ''}`}>
            <div className={propios.oferta}>
              <h2>Lleva la Escuela a tu empresa</h2>
              <dl>
                <dt>Escuela de Prevención</dt>
                <dd>Cursos, evaluaciones y certificados para tu equipo.</dd>
                <dt>SCTR Salud</dt>
                <dd>Para quienes realizan actividades de riesgo.</dd>
                <dt>Planes de salud</dt>
                <dd>Para los trabajadores de tu empresa y sus familias.</dd>
              </dl>
              <p>Empieza con tu RUC y tu celular. Un asesor te llama.</p>
            </div>
            <Cotizacion
              marca={MARCA.clave}
              intereses={['Escuela de Prevención', 'SCTR Salud', 'Planes de salud']}
              sinMarcar={['Planes de salud']}
              accion="Quiero que me llamen"
            />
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
            <h2>Prepara a tu equipo para volver bien a casa</h2>
            <div>
              <Link className={estilos.boton} href={INGRESAR}>
                Ingresar a mis cursos
              </Link>
              <a className={estilos.botonOscuro} href="#cotizar">
                Quiero la Escuela para mi empresa
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className={estilos.pie}>
        <div className={estilos.ancho}>
          <LogoAseguradora alto={36} diferido aseguradora={aseguradora} />
          <nav aria-label="Enlaces del pie">
            <a href="#cotizar">Solicitar información</a>
            <Link href={INGRESAR}>Plataforma de cursos</Link>
          </nav>
          <PieOperador />
        </div>
      </footer>
    </div>
  );
}
