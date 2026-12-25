'use client';
/**
 * Guía de una charla de 5 minutos (T-147 #580, RN-ACT-12): se lee en pantalla, también en el celular
 * en obra, y «Imprimir guía» saca solo la guía en una hoja A4 con espacio para la firma.
 */
import { Boton, Icono } from '@novit/ui';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { GuiaCharla } from './guias-charla';
import estilos from './guia-charla.module.css';

/** `nivel` es el del título, para no saltar niveles donde se muestre la guía. */
export function VistaGuia({ guia, nivel }: { guia: GuiaCharla; nivel: 2 | 3 }) {
  const id = useId();
  const [imprimiendo, setImprimiendo] = useState(false);

  useEffect(
    () => () => {
      document.body.classList.remove(estilos.imprimiendo ?? '');
    },
    [],
  );

  /** La hoja va directo en <body> solo mientras se imprime: Ctrl+P sigue imprimiendo la página. */
  function imprimir() {
    const marca = estilos.imprimiendo ?? '';
    flushSync(() => {
      setImprimiendo(true);
    });
    document.body.classList.add(marca);
    window.addEventListener(
      'afterprint',
      () => {
        document.body.classList.remove(marca);
        setImprimiendo(false);
      },
      { once: true },
    );
    window.print();
  }

  return (
    <article className={estilos.guia} aria-labelledby={`${id}-titulo`}>
      <ContenidoGuia guia={guia} nivel={nivel} idTitulo={`${id}-titulo`} />
      <Boton variante="secundario" className={estilos.imprimir} onClick={imprimir}>
        <Icono nombre="documento" />
        Imprimir guía
      </Boton>
      {imprimiendo
        ? createPortal(
            <div className={estilos.hoja} data-hoja-guia={guia.codigo} aria-hidden="true">
              <ContenidoGuia guia={guia} nivel={2} idTitulo={`${id}-hoja`} />
              <div className={estilos.firmas}>
                <span>Dictada por (nombre y firma)</span>
                <span>Sede u obra</span>
                <span>Fecha</span>
              </div>
            </div>,
            document.body,
          )
        : null}
    </article>
  );
}

function ContenidoGuia({
  guia,
  nivel,
  idTitulo,
}: {
  guia: GuiaCharla;
  nivel: 2 | 3;
  idTitulo: string;
}) {
  const Titulo = nivel === 2 ? 'h2' : 'h3';
  const Seccion = nivel === 2 ? 'h3' : 'h4';
  const seccion = (texto: ReactNode) => <Seccion className={estilos.seccion}>{texto}</Seccion>;
  return (
    <>
      <header className={estilos.cabecera}>
        <p className={estilos.antetitulo}>
          <Icono nombre="reloj" tamano={16} />
          Guía de 5 minutos
        </p>
        <Titulo id={idTitulo} className={estilos.titulo}>
          {guia.titulo}
        </Titulo>
      </header>
      <div className={estilos.idea}>
        {seccion('Idea central')}
        <p>{guia.idea}</p>
      </div>
      <div className={estilos.bloque}>
        {seccion('Qué mostrar')}
        <ul className={estilos.mostrar}>
          {guia.mostrar.map((m) => (
            <li key={m}>
              <Icono nombre="check" tamano={18} />
              <span>{m}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={estilos.bloque}>
        {seccion('Guion')}
        <ol className={estilos.guion}>
          {guia.guion.map((paso) => (
            <li key={paso.minuto}>
              <span className={estilos.minuto}>{paso.minuto}</span>
              <strong className={estilos.paso}>{paso.titulo}</strong>
              {paso.decir.map((d) => (
                <p key={d}>{d}</p>
              ))}
            </li>
          ))}
        </ol>
      </div>
      <div className={estilos.bloque}>
        {seccion('Preguntas para el grupo')}
        <dl className={estilos.preguntas}>
          {guia.preguntas.map((p) => (
            <div key={p.pregunta}>
              <dt>{p.pregunta}</dt>
              <dd>{p.respuesta}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={estilos.cierre}>
        <div className={estilos.parar}>
          <Icono nombre="alerta" tamano={22} />
          <div>
            {seccion('Detén el trabajo si…')}
            <p>{guia.parar}</p>
          </div>
        </div>
        <div className={estilos.compromiso}>
          <Icono nombre="escudo" tamano={22} />
          <div>
            {seccion('Nuestro compromiso')}
            <p>{guia.compromiso}</p>
          </div>
        </div>
      </div>
    </>
  );
}
