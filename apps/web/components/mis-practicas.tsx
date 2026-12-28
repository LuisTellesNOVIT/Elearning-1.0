'use client';
/**
 * «Tu práctica en el puesto» (T-170 #621, RN-PRA-09): estado, pasos por mejorar, nota y lección para
 * repasar. La usan Inicio (con los datos de GET /me/inicio) y Mi perfil.
 */
import { AVISO_PRACTICA } from '@novit/reglas';
import { Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fechaCorta, rutaLeccion } from '../lib/cursos';
import {
  diaMes,
  diaMesLima,
  ESTADOS_PRACTICA,
  type MiPractica,
  misPracticas,
} from '../lib/practicas';
import estilos from './mis-practicas.module.css';
import { useTexto } from './marca';

export function MisPracticas({ practicas }: { practicas: MiPractica[] }) {
  const tx = useTexto();
  if (practicas.length === 0) return null;
  return (
    <section className={estilos.practicas} aria-labelledby="titulo-practicas">
      <h2 id="titulo-practicas" className={estilos.titulo}>
        {practicas.length === 1 ? tx('Tu práctica en el puesto') : tx('Tus prácticas en el puesto')}
      </h2>
      <ul>
        {practicas.map((p) => (
          <Practica key={p.curso.id} p={p} />
        ))}
      </ul>
      <p className={estilos.aviso}>{AVISO_PRACTICA}</p>
    </section>
  );
}

/** En Mi perfil se piden aparte. Si fallan, el resto del perfil se ve igual. */
export function MisPracticasPerfil() {
  const [practicas, setPracticas] = useState<MiPractica[]>([]);
  useEffect(() => {
    const vista = { vigente: true };
    void misPracticas().then((r) => {
      if (vista.vigente && r.ok) setPracticas(r.datos.datos);
    });
    return () => {
      vista.vigente = false;
    };
  }, []);
  return <MisPracticas practicas={practicas} />;
}

function Practica({ p }: { p: MiPractica }) {
  const { etiqueta, tono } = ESTADOS_PRACTICA[p.estado];
  const n = p.pasos.length;
  const reforzar = p.pasos.filter((x) => x.reforzar).map((x) => x.titulo);
  const hasta = p.hasta === null ? '' : diaMes(p.hasta);
  const leccion =
    p.leccion_id === null ? `/cursos/${p.curso.id}` : rutaLeccion(p.curso.id, p.leccion_id);
  return (
    <li>
      <p className={estilos.estado}>
        <Etiqueta tono={tono}>{etiqueta}</Etiqueta>
        {p.fuera_de_plazo ? <Etiqueta tono="error">Fuera de plazo</Etiqueta> : null}
      </p>
      <h3>{p.curso.titulo}</h3>
      {p.estado === 'demostrada' ? (
        <p>
          Demostraste los {n} pasos ante {p.registrado_por}
          {p.registrado_en === null ? '' : `, el ${diaMesLima(p.registrado_en)}`}.
          {p.vigente_hasta === null ? '' : ` Vale hasta el ${fechaCorta(p.vigente_hasta)}.`}
        </p>
      ) : p.estado === 'por_reforzar' ? (
        <>
          <p>
            Vas bien. Te falta reforzar: <strong>{reforzar.join(', ')}</strong>
          </p>
          {p.nota === null ? null : (
            <p>
              {p.registrado_por} te dice: «{p.nota}»
            </p>
          )}
          <p>
            {p.fuera_de_plazo
              ? `Tu próxima práctica era el ${hasta}. Coordínala con ${quien(p)}.`
              : `Tu próxima práctica es el ${hasta}.`}
          </p>
        </>
      ) : (
        <p>
          Muéstrale a {quien(p)} cómo lo haces.{' '}
          {p.fuera_de_plazo ? `Tu plazo era el ${hasta}.` : `Tienes hasta el ${hasta}.`}
        </p>
      )}
      {p.estado === 'demostrada' ? null : (
        <>
          <Link
            href={leccion}
            className={`fs-boton fs-boton--${p.estado === 'por_reforzar' ? 'primario' : 'secundario'}`}
            aria-label={`Repasar la lección de ${p.curso.titulo}`}
          >
            Repasar la lección
          </Link>
          <details>
            <summary>Los {n} pasos</summary>
            <ol>
              {p.pasos.map((x) => (
                <li key={x.titulo}>{x.titulo}</li>
              ))}
            </ol>
          </details>
        </>
      )}
    </li>
  );
}

const quien = (p: MiPractica) =>
  p.registra === 'supervisor' ? 'tu supervisor' : 'quien administra tu empresa';
