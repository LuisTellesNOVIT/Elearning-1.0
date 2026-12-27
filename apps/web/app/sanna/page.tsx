import { marcaPorClave } from '@novit/reglas';
import { LogoAseguradora, PieOperador } from '@novit/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { metadatosDeMarca } from '../../lib/app-instalada';
import { aseguradoraDe, cssSinGuion, rutaIngresar } from '../../lib/marca';
import { Contacto } from './contacto';
import { CURSOS, PASOS, PREGUNTAS } from './datos';
import estilos from './landing.module.css';
import { TemasSalud } from './temas-salud';

const MARCA = marcaPorClave('sanna');

export const metadata: Metadata = {
  ...metadatosDeMarca(MARCA),
  title: `${MARCA.nombrePortal} · ${MARCA.nombre}`,
  description: 'Cursos cortos de salud para los afiliados y sus familias.',
  // Página de demostración: no debe aparecer en los buscadores.
  robots: { index: false, follow: false },
};

const INGRESAR = rutaIngresar(MARCA.clave);

/** La misma portada que el curso lleva en el catálogo (T-174 #627). */
const portadaDe = (codigo: string) => `/muestra/cursos/${codigo.toLowerCase()}.jpg`;

/**
 * Landing de la Escuela de Salud (T-173 #626): para los afiliados y sus familias. No publica cifras,
 * coberturas, sedes ni precios; nada promete ahorro ni un diagnóstico.
 */
export default function PaginaSanna() {
  const aseguradora = aseguradoraDe(MARCA);
  const disponibles = CURSOS.filter((c) => c.disponible);
  const proximos = CURSOS.filter((c) => !c.disponible);
  return (
    <div className={estilos.pagina}>
      <noscript>
        <style>{cssSinGuion(MARCA)}</style>
      </noscript>
      <a className={estilos.saltar} href="#contenido">
        Ir al contenido
      </a>
      <header className={estilos.cabecera}>
        <div className={estilos.cabeceraFila}>
          <Link href="/sanna" className={estilos.logo}>
            <LogoAseguradora alto={34} aseguradora={aseguradora} />
          </Link>
          <nav className={estilos.nav} aria-label="Secciones">
            <a href="#temas">Temas</a>
            <a href="#como-funciona">Cómo funciona</a>
            <a href="#cursos">Cursos</a>
            <a href="#preguntas">Preguntas</a>
          </nav>
          <Link className={estilos.boton} href={INGRESAR}>
            Ingresar
          </Link>
        </div>
      </header>

      <main id="contenido">
        <section className={estilos.portada} aria-labelledby="titulo-sanna">
          <div className={estilos.portadaTexto}>
            <h1 id="titulo-sanna">Cuidar a los tuyos también se aprende</h1>
            <p>
              La Escuela de Salud reúne cursos cortos y claros para ti y tu familia: qué comer, qué
              controlar y cuándo pedir ayuda.
            </p>
            <div className={estilos.acciones}>
              <Link className={estilos.boton} href={INGRESAR}>
                Ingresar a mis cursos
              </Link>
              <a className={estilos.botonBorde} href="#cursos">
                Ver los cursos
              </a>
            </div>
          </div>
          <div className={estilos.portadaImagen}>
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG propio */}
            <img
              src="/marca/sanna/familia.svg"
              alt="Una familia de tres generaciones reunida en casa"
              fetchPriority="high"
            />
          </div>
        </section>

        <section id="temas" className={estilos.seccion} aria-labelledby="titulo-temas">
          <h2 id="titulo-temas">¿Qué quieres cuidar hoy?</h2>
          <TemasSalud />
        </section>

        <section id="como-funciona" className={estilos.seccion} aria-labelledby="titulo-pasos">
          <h2 id="titulo-pasos">Así de simple</h2>
          <ol className={estilos.pasos}>
            {PASOS.map(([titulo, texto]) => (
              <li key={titulo}>
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={estilos.vistas} aria-labelledby="titulo-vistas">
          <div className={estilos.vistasInterior}>
            <div className={estilos.vistasTexto}>
              <h2 id="titulo-vistas">Tu escuela, en la pantalla que tengas a la mano</h2>
              <p>
                Empieza una lección en el celular y termínala en la computadora. Retomas justo donde
                te quedaste.
              </p>
              <p>
                Si eres titular, en «Mi familia» ves cómo avanzan en sus cursos las personas de tu
                plan.
              </p>
            </div>
            <div className={estilos.equipos}>
              {/* Capturas de la plataforma con personas ficticias. */}
              <div className={estilos.computadora}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/marca/sanna/vista-computadora.webp"
                  alt="Inicio de la Escuela de Salud en una computadora: el curso en marcha y su avance"
                  width={1280}
                  height={800}
                  loading="lazy"
                />
              </div>
              <div className={estilos.celular}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/marca/sanna/vista-celular.webp"
                  alt="Catálogo de cursos de salud en un celular"
                  width={360}
                  height={740}
                  loading="lazy"
                />
              </div>
            </div>
          </div>
        </section>

        <section id="cursos" className={estilos.seccion} aria-labelledby="titulo-cursos">
          <h2 id="titulo-cursos">Empieza por uno de estos</h2>
          <p className={estilos.bajada}>
            {disponibles.length} cursos disponibles, con video, lecciones, un caso y su evaluación.
          </p>
          <ul className={estilos.cursos}>
            {disponibles.map((c) => (
              <li key={c.codigo} data-tema={c.tema}>
                <div className={estilos.cursoEscena}>
                  {/* Decorativa: el título ya nombra el curso. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={portadaDe(c.codigo)} alt="" width={1024} height={576} loading="lazy" />
                </div>
                <h3>{c.titulo}</h3>
                <p>{c.resumen}</p>
              </li>
            ))}
          </ul>
          <div className={estilos.proximos}>
            <div className={estilos.proximosTitulo}>
              <h3>Próximamente</h3>
              <p>{proximos.length} cursos que estamos preparando.</p>
            </div>
            <ul>
              {proximos.map((c) => (
                <li key={c.codigo}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={portadaDe(c.codigo)} alt="" width={1024} height={576} loading="lazy" />
                  <div>
                    <strong>{c.titulo}</strong>
                    <span>{c.resumen}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="preguntas" className={estilos.dudas} aria-labelledby="titulo-preguntas">
          <div>
            <h2 id="titulo-preguntas">Preguntas frecuentes</h2>
            <div className={estilos.preguntas}>
              {PREGUNTAS.map(([pregunta, respuesta]) => (
                <details key={pregunta}>
                  <summary>{pregunta}</summary>
                  <p>{respuesta}</p>
                </details>
              ))}
            </div>
          </div>
          <Contacto />
        </section>
      </main>

      <footer className={estilos.pie}>
        <div className={estilos.pieInterior}>
          <LogoAseguradora variante="blanco" alto={30} aseguradora={aseguradora} />
          <p>
            Contenido de demostración. Los cursos informan y no reemplazan la consulta con tu
            médico. Ante una emergencia, busca atención de inmediato.
          </p>
          <PieOperador />
        </div>
      </footer>
    </div>
  );
}
