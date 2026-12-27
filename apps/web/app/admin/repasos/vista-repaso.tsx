'use client';
import { useState } from 'react';
import type { ValoresRepaso } from './api';
import estilos from './repasos.module.css';
import { useTexto } from '../../../components/marca';

const DIA_MS = 86_400_000;
const fecha = (hoy: Date, dias: number) =>
  new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(hoy.getTime() + dias * DIA_MS));

/** Cuándo llegaría cada repaso a quien aprueba hoy. */
export function CalendarioRepasos({
  valores: v,
  hoy = new Date(),
}: {
  valores: ValoresRepaso;
  hoy?: Date;
}) {
  const tx = useTexto();
  return (
    <section aria-labelledby="calendario-repasos">
      <h2 id="calendario-repasos" className={estilos.subtitulo}>
        {tx('Si un trabajador aprueba hoy')}
      </h2>
      <ol className={estilos.calendario} aria-live="polite">
        {v.activo ? (
          <>
            <li data-hoy>
              <strong>Hoy</strong>
              Aprueba el curso y recibe su certificado
            </li>
            {v.dias.map((d, i) => (
              <li key={d}>
                <strong>Día {d}</strong>
                Repaso {i + 1} · {fecha(hoy, d)}
                <br />
                Responde hasta el {fecha(hoy, d + v.plazo_dias)}
              </li>
            ))}
          </>
        ) : (
          <li>
            <strong>Sin repasos</strong>
            {tx('El trabajador conserva su certificado y no recibe preguntas')}
          </li>
        )}
      </ol>
    </section>
  );
}

const EJEMPLO = [
  { texto: 'La alcanzo rápido y vuelvo', buena: false },
  { texto: 'Sigo en mi puesto', buena: true },
  { texto: 'Voy, pero dejo el extintor listo', buena: false },
];

/** Lo que vería el trabajador, con una pregunta de ejemplo que se puede tocar. */
export function CelularRepaso({ valores: v }: { valores: ValoresRepaso }) {
  const tx = useTexto();
  const [tocada, setTocada] = useState<number | null>(null);
  const elegida = tocada === null ? null : EJEMPLO[tocada];
  return (
    <section className={estilos.celular} aria-label={tx('Ejemplo de lo que ve el trabajador')}>
      {v.activo ? (
        <>
          <span className={estilos.paso}>Repaso · 1 de {v.preguntas}</span>
          <p className={estilos.ejemploPregunta}>
            Eres el vigía de fuego y te piden una herramienta. ¿Qué haces?
          </p>
          <div className={estilos.ejemplo}>
            {EJEMPLO.map((o, i) => (
              <button
                key={o.texto}
                type="button"
                data-estado={
                  tocada === null
                    ? undefined
                    : o.buena
                      ? 'buena'
                      : i === tocada
                        ? 'mala'
                        : undefined
                }
                onClick={() => {
                  setTocada(i);
                }}
              >
                {o.texto}
              </button>
            ))}
          </div>
          <p role="status">
            {elegida === null || elegida === undefined
              ? null
              : elegida.buena
                ? '¡Correcto! El vigía solo vigila.'
                : tx('Un fuego puede empezar en ese momento. No dejes tu puesto.')}
          </p>
          <p className={estilos.apoyo}>Trabajos en Caliente · no cambia tu nota</p>
          <p className={estilos.apoyo}>
            {v.avisar_correo
              ? 'También recibe un correo con el enlace a este repaso.'
              : 'Lo ve en Inicio y en la campana: el correo está desactivado.'}
          </p>
        </>
      ) : (
        <p className={estilos.apoyo}>El repaso está desactivado: aquí no aparece nada.</p>
      )}
    </section>
  );
}
