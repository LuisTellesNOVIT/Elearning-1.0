'use client';
/**
 * «Cómo estoy» y «Mi ruta» de Inicio (T-159 #598, propuesta «Nuevo Inicio del alumno»). Solo datos
 * propios que ya existían: cursos sin aprobar y certificados (`GET /me/inicio`), encuestas por
 * responder (`GET /me/encuestas/pendientes`) y rutas asignadas (`GET /me/rutas`). Lo segundo se pide
 * cuando lo principal ya está en pantalla (§11, P-173) y, si falla, la pantalla sigue sin ese dato.
 */
import Link from 'next/link';
import { type ReactNode, useEffect, useState } from 'react';
import { fechaCorta } from '../../../lib/cursos';
import { inicioVisto, recordarInicio } from '../../../lib/descargas';
import { type EncuestaPendiente, encuestasPendientes } from '../../../lib/encuestas';
import { type DatosInicio, rutaDeInicio } from '../../../lib/inicio';
import { cursoAprobado, type MiRuta, misRutas } from '../../../lib/rutas';
import estilos from './inicio.module.css';

type Cifra = 'terminar' | 'vigentes' | 'vencer' | 'encuestas';

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

export function ComoEstoy({ usuarioId, datos }: { usuarioId: string; datos: DatosInicio }) {
  const [abierta, setAbierta] = useState<Cifra | null>(null);
  const [encuestas, setEncuestas] = useState(
    () => inicioVisto(usuarioId, 'encuestas') as EncuestaPendiente[] | null,
  );
  useEffect(() => {
    let vigente = true;
    void encuestasPendientes().then((r) => {
      if (!vigente || !r.ok) return;
      setEncuestas(r.datos.datos);
      recordarInicio(usuarioId, 'encuestas', r.datos.datos);
    });
    return () => {
      vigente = false;
    };
  }, [usuarioId]);

  const { por_terminar, certificados_vigentes, proximo_vencimiento } = datos.situacion;
  const porVencer = datos.certificados_por_vencer;
  const cifras: { clave: Cifra; valor: number | null; texto: string; detalle: ReactNode }[] = [
    {
      clave: 'terminar',
      valor: por_terminar.length,
      texto: plural(por_terminar.length, 'curso por terminar', 'cursos por terminar'),
      detalle:
        por_terminar.length === 0 ? (
          <p>No tienes cursos por terminar.</p>
        ) : (
          <>
            <ul>
              {por_terminar.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <Link href="/mis-cursos">Ver mis cursos</Link>
          </>
        ),
    },
    {
      clave: 'vigentes',
      valor: certificados_vigentes,
      texto: plural(certificados_vigentes, 'certificado vigente', 'certificados vigentes'),
      detalle:
        proximo_vencimiento === null ? (
          <p>Aún no tienes certificados vigentes. Obtienes uno al aprobar la evaluación final.</p>
        ) : (
          <>
            <p>El próximo vence el {fechaCorta(proximo_vencimiento)}.</p>
            <Link href="/certificados">Ver y descargar mis certificados</Link>
          </>
        ),
    },
    {
      clave: 'vencer',
      valor: porVencer.length,
      texto: 'por vencer pronto',
      detalle:
        porVencer.length === 0 ? (
          <p>Ningún certificado vence pronto.</p>
        ) : (
          <ul>
            {porVencer.map((c) => (
              <li key={c.id}>
                {c.curso.titulo}, vence el {fechaCorta(c.vence_en)}
              </li>
            ))}
          </ul>
        ),
    },
    {
      clave: 'encuestas',
      valor: encuestas?.length ?? null,
      texto: plural(encuestas?.length ?? 0, 'encuesta por responder', 'encuestas por responder'),
      detalle:
        encuestas === null || encuestas.length === 0 ? (
          <p>No tienes encuestas por responder.</p>
        ) : (
          <ul>
            {encuestas.map((p) => (
              <li key={p.envio_id}>
                <Link href={`/encuestas/${encodeURIComponent(p.envio_id)}`}>
                  Responder la encuesta de {p.curso.titulo}
                </Link>
              </li>
            ))}
          </ul>
        ),
    },
  ];
  const detalle = cifras.find((c) => c.clave === abierta);
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-como-estoy">
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-como-estoy" className={estilos.bloqueTitulo}>
          Cómo estoy
        </h2>
        <p className={estilos.tarjetaTexto}>Toca un número para ver el detalle</p>
      </div>
      <div className={estilos.cifras}>
        {cifras.map((c) => (
          <button
            key={c.clave}
            type="button"
            className={estilos.cifra}
            data-cifra={c.clave}
            data-cero={c.valor === 0 ? '' : undefined}
            aria-expanded={abierta === c.clave}
            aria-controls="detalle-como-estoy"
            onClick={() => {
              setAbierta(abierta === c.clave ? null : c.clave);
            }}
          >
            <b>{c.valor ?? '–'}</b> <span>{c.texto}</span>
          </button>
        ))}
      </div>
      <div id="detalle-como-estoy" className={estilos.detalle} hidden={!detalle} aria-live="polite">
        {detalle?.detalle}
      </div>
    </section>
  );
}

export function MiRutaInicio({ usuarioId }: { usuarioId: string }) {
  const [ruta, setRuta] = useState(() => inicioVisto(usuarioId, 'ruta') as MiRuta | null);
  useEffect(() => {
    let vigente = true;
    void misRutas().then((r) => {
      if (!vigente || !r.ok) return;
      const elegida = rutaDeInicio(r.datos.datos);
      setRuta(elegida);
      recordarInicio(usuarioId, 'ruta', elegida);
    });
    return () => {
      vigente = false;
    };
  }, [usuarioId]);
  // Sin rutas asignadas no hay nada que mostrar.
  if (ruta === null) return null;
  const sigue = ruta.cursos.find((c) => !cursoAprobado(c) && !c.bloqueo.bloqueado);
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-ruta">
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-ruta" className={estilos.bloqueTitulo}>
          Mi ruta: {ruta.nombre}
        </h2>
        <Link href="/rutas" className={estilos.verTodo}>
          Ver mis rutas
        </Link>
      </div>
      <div className={estilos.tramos} aria-hidden="true">
        {ruta.cursos.map((c) => (
          <i
            key={c.id}
            data-tramo={cursoAprobado(c) ? 'hecho' : c.avance_pct > 0 ? 'curso' : undefined}
          />
        ))}
      </div>
      <p className={estilos.tarjetaTexto}>
        {ruta.cursos_aprobados} de {ruta.cursos_total}{' '}
        {plural(ruta.cursos_total, 'curso aprobado', 'cursos aprobados')}.{' '}
        {sigue ? (
          <>
            Sigue: <Link href={`/cursos/${sigue.id}`}>{sigue.titulo}</Link>.
          </>
        ) : ruta.cursos.every(cursoAprobado) ? (
          '¡Completaste tu ruta!'
        ) : null}
      </p>
    </section>
  );
}
