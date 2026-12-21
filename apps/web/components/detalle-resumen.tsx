'use client';
/**
 * Detalle de las cifras del resumen de «Mi perfil» (NOVIT, 20/12/2026): al tocar puntos, cursos o
 * certificados se abre una ventana con los datos que forman la cifra. Usa lo que el resumen ya pidió
 * (GET /me/logros, GET /me/matriculas y GET /me/certificados): no hace llamadas nuevas (T-89 #465).
 *
 * Como el detalle de Mi rendimiento: la ventana nativa (`<dialog>` con showModal) retiene el foco,
 * se cierra con Esc o con un clic en el fondo y devuelve el foco a la cifra que la abrió.
 */
import { Boton, Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import type { CertificadoPropio } from '../lib/certificados';
import {
  type CodigoEstadoVisible,
  fechaCorta,
  type MiMatricula,
  rutaCurso,
  tonoEstado,
} from '../lib/cursos';
import { cuandoFue, type Logros, miles } from '../lib/logros';
import { diasDeVigencia, textoVigencia } from '../lib/vigencia';
import estilos from './mi-perfil.module.css';

export type CifraPerfil = 'puntos' | 'cursos' | 'certificados';

export interface DatosResumen {
  logros: Logros;
  matriculas: MiMatricula[];
  /** Total de GET /me/matriculas: el número de la cifra «cursos». */
  totalCursos: number;
  /** Solo los vigentes y por vencer (lo que cuenta la cifra). */
  certificados: CertificadoPropio[];
  /** Momento en que llegaron los datos: con él se cuentan los días que quedan. */
  ahora: number;
}

const plural = (n: number, uno: string, varios: string) => `${miles(n)} ${n === 1 ? uno : varios}`;

const TITULO: Record<CifraPerfil, string> = {
  puntos: 'Tus puntos',
  cursos: 'Tus cursos',
  certificados: 'Tus certificados vigentes',
};

export function DetalleResumen({
  cifra,
  datos,
  onCerrar,
}: {
  cifra: CifraPerfil;
  datos: DatosResumen;
  onCerrar: () => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  // Se abre al montar y no se cierra en la limpieza: en StrictMode el efecto corre dos veces y
  // cerrarla ahí dispararía onClose. La cierran Esc, «Cerrar» o un clic en el fondo.
  useEffect(() => {
    const v = ventana.current;
    if (v && !v.open) v.showModal();
  }, []);

  return (
    <dialog
      ref={ventana}
      className={estilos.ventana}
      aria-labelledby="titulo-detalle-perfil"
      onClose={onCerrar}
      onClick={(e) => {
        if (e.target === e.currentTarget) ventana.current?.close();
      }}
    >
      <div className={estilos.ventanaContenido}>
        <h2 id="titulo-detalle-perfil" className={estilos.ventanaTitulo}>
          {TITULO[cifra]}
        </h2>
        {cifra === 'puntos' ? <Puntos logros={datos.logros} /> : null}
        {cifra === 'cursos' ? (
          <Cursos matriculas={datos.matriculas} total={datos.totalCursos} />
        ) : null}
        {cifra === 'certificados' ? (
          <Certificados certificados={datos.certificados} ahora={datos.ahora} />
        ) : null}
        <Boton variante="secundario" onClick={() => ventana.current?.close()}>
          Cerrar
        </Boton>
      </div>
    </dialog>
  );
}

// Sin precarga (bug #400): en 3G competiría con los datos de la pantalla.

function Puntos({ logros }: { logros: Logros }) {
  const siguiente = logros.siguiente_nivel;
  const avance =
    siguiente === null
      ? 100
      : Math.round(
          ((logros.puntos - logros.nivel.desde) / (siguiente.desde - logros.nivel.desde)) * 100,
        );
  return (
    <>
      <p className={estilos.ventanaValor}>{plural(logros.puntos, 'punto', 'puntos')}</p>
      <div className={estilos.nivel}>
        <p>
          <strong>
            Nivel {logros.nivel.numero} · {logros.nivel.nombre}
          </strong>
        </p>
        <span className={estilos.pista} aria-hidden="true">
          <span style={{ width: `${String(Math.max(0, Math.min(100, avance)))}%` }} />
        </span>
        <p className={estilos.nota}>
          {siguiente === null || logros.faltan === null
            ? 'Llegaste al nivel más alto.'
            : `Te faltan ${plural(logros.faltan, 'punto', 'puntos')} para el nivel ${String(siguiente.numero)} · ${siguiente.nombre}.`}
        </p>
      </div>
      <h3 className={estilos.ventanaSubtitulo}>De dónde salen</h3>
      {logros.movimientos.length === 0 ? (
        <p className={estilos.nota}>Aún no sumas puntos. Completa una lección para empezar.</p>
      ) : (
        <ul className={estilos.sustento} aria-label="Movimientos de puntos">
          {logros.movimientos.map((m) => (
            <li key={m.id}>
              <span className={estilos.sustentoTexto}>
                {m.descripcion}
                <span className={estilos.sustentoNota}>{cuandoFue(m.creado_en)}</span>
              </span>
              <span className={estilos.sustentoValor}>+{miles(m.puntos)}</span>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link href="/logros" prefetch={false}>
          Ver mis logros e insignias
        </Link>
      </p>
    </>
  );
}

interface ConteoEstado {
  etiqueta: string;
  codigo: CodigoEstadoVisible;
  total: number;
}

function Cursos({ matriculas, total }: { matriculas: MiMatricula[]; total: number }) {
  const porEstado = new Map<CodigoEstadoVisible, ConteoEstado>();
  for (const m of matriculas) {
    const e = porEstado.get(m.estado_visible.codigo);
    if (e) e.total += 1;
    else
      porEstado.set(m.estado_visible.codigo, {
        etiqueta: m.estado_visible.etiqueta,
        codigo: m.estado_visible.codigo,
        total: 1,
      });
  }
  return (
    <>
      <p className={estilos.ventanaValor}>{plural(total, 'curso', 'cursos')}</p>
      {porEstado.size > 0 ? (
        <ul className={estilos.conteos} aria-label="Cursos por estado">
          {[...porEstado.values()].map((e) => (
            <li key={e.codigo}>
              <Etiqueta tono={tonoEstado(e.codigo)}>
                {e.etiqueta}: {e.total}
              </Etiqueta>
            </li>
          ))}
        </ul>
      ) : null}
      {matriculas.length === 0 ? (
        <p className={estilos.nota}>
          Aún no tienes cursos. Revisa el{' '}
          <Link href="/catalogo" prefetch={false}>
            catálogo
          </Link>
          .
        </p>
      ) : (
        <ul className={estilos.sustento} aria-label="Detalle de tus cursos">
          {matriculas.map((m) => (
            <li key={m.id}>
              <span className={estilos.sustentoTexto}>
                <Link href={rutaCurso(m.curso.id)} prefetch={false}>
                  {m.curso.titulo}
                </Link>
                <span className={estilos.sustentoNota}>
                  {m.estado_visible.etiqueta}
                  {m.fecha_limite ? ` · fecha límite ${fechaCorta(m.fecha_limite)}` : ''}
                </span>
              </span>
              <span className={estilos.sustentoValor}>{m.avance_pct} %</span>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link href="/mis-cursos" prefetch={false}>
          Ir a Mis cursos
        </Link>
      </p>
    </>
  );
}

function Certificados({
  certificados,
  ahora,
}: {
  certificados: CertificadoPropio[];
  ahora: number;
}) {
  return (
    <>
      <p className={estilos.ventanaValor}>
        {plural(certificados.length, 'certificado vigente', 'certificados vigentes')}
      </p>
      <p className={estilos.nota}>Cuentan los vigentes y los que están por vencer.</p>
      {certificados.length === 0 ? (
        <p className={estilos.nota}>Aún no tienes certificados vigentes.</p>
      ) : (
        <ul className={estilos.sustento} aria-label="Detalle de tus certificados">
          {certificados.map((c) => (
            <li key={c.id}>
              <span className={estilos.sustentoTexto}>
                {c.curso.titulo}
                <span className={estilos.sustentoNota}>
                  {c.codigo}
                  {c.vence_en
                    ? ` · vence el ${fechaCorta(c.vence_en)} · ${textoVigencia(diasDeVigencia(c.vence_en, ahora))}`
                    : ''}
                </span>
              </span>
              <span className={estilos.sustentoValor}>{c.estado.etiqueta}</span>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link href="/certificados" prefetch={false}>
          Ir a Mis certificados
        </Link>
      </p>
    </>
  );
}
