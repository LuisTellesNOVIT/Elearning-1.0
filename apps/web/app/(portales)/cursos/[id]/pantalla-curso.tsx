'use client';
/**
 * Detalle del curso (GET /cursos/{id}). HU-T03 (#63) muestra la portada, los datos, el estado de la
 * matrícula, «Inscribirme» y el temario; HU-T04 (#64) lo completa con «Continuar curso», el avance por
 * lección y las reseñas. Un curso que no ve (borrador, otra empresa, archivado sin matrícula) da 404.
 */
import { Alerta, BarraProgreso, Boton, Etiqueta, Tarjeta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import estilos from '../../../../components/cursos.module.css';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  type CursoDetalle,
  detalleCurso,
  duracion,
  fechaLima,
  inscribirme,
  tonoEstado,
} from '../../../../lib/cursos';

const NIVEL: Record<string, string> = {
  basico: 'Básico',
  intermedio: 'Intermedio',
  avanzado: 'Avanzado',
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function PantallaCurso({ id }: { id: string }) {
  return (
    <PortalConSesion portal="trabajador" titulo="Curso">
      {() => <DetalleCurso id={id} />}
    </PortalConSesion>
  );
}

function DetalleCurso({ id }: { id: string }) {
  const [curso, setCurso] = useState<CursoDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [inscribiendo, setInscribiendo] = useState(false);

  // Se vuelve a pedir el curso tras inscribirse.
  const [recarga, setRecarga] = useState(0);
  useEffect(() => {
    let vigente = true;
    void detalleCurso(id).then((r) => {
      if (!vigente) return;
      if (r.ok) setCurso(r.datos);
      else
        setError(
          r.estado === 404 ? 'Este curso no existe o no está disponible para ti.' : r.error.mensaje,
        );
    });
    return () => {
      vigente = false;
    };
  }, [id, recarga]);

  async function alInscribirme() {
    if (!curso) return;
    setInscribiendo(true);
    setAviso(null);
    const r = await inscribirme(curso.id);
    setInscribiendo(false);
    if (!r.ok) {
      setAviso({ tono: 'error', texto: r.error.mensaje });
      return;
    }
    setAviso({ tono: 'exito', texto: `Te inscribiste en ${curso.titulo}.` });
    setRecarga((n) => n + 1);
  }

  const volver = (
    <p>
      <Link href="/mis-cursos">← Mis cursos</Link> · <Link href="/catalogo">Catálogo</Link>
    </p>
  );

  if (error) {
    return (
      <div className={estilos.pantalla}>
        {volver}
        <Alerta tono="error">{error}</Alerta>
      </div>
    );
  }
  if (!curso) {
    return (
      <p role="status" aria-busy="true">
        Cargando el curso…
      </p>
    );
  }

  const m = curso.mi_matricula;
  const lecciones = curso.modulos.reduce((n, mod) => n + mod.lecciones.length, 0);
  return (
    <div className={estilos.pantalla}>
      {volver}
      <section className={estilos.cabecera} aria-labelledby="titulo-curso">
        <div className={estilos.portada}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={curso.portada_url} alt="" />
          <div className={estilos.marcas}>
            <span className={estilos.marcaCategoria}>{curso.categoria.nombre}</span>
            {curso.obligatorio ? (
              <span className={estilos.marcaObligatorio}>Obligatorio</span>
            ) : null}
          </div>
        </div>
        <div className={estilos.cabeceraCuerpo}>
          <h2 id="titulo-curso">{curso.titulo}</h2>
          <p className={estilos.descripcion}>{curso.descripcion}</p>
          <p className={estilos.meta}>
            {[
              duracion(curso.duracion_min),
              plural(curso.modulos.length, 'módulo', 'módulos'),
              plural(lecciones, 'lección', 'lecciones'),
              `Nivel ${NIVEL[curso.nivel] ?? curso.nivel}`,
              ...(curso.estado === 'archivado' ? ['Curso archivado'] : []),
            ].join(' · ')}
          </p>
          {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
          {m ? (
            <>
              <BarraProgreso valor={m.avance_pct} etiqueta={`Avance de ${curso.titulo}`} />
              <div className={estilos.pieFila}>
                <Etiqueta tono={tonoEstado(m.estado_visible.codigo)}>
                  {m.estado_visible.etiqueta}
                </Etiqueta>
                {m.puede_rendir_desde ? (
                  <span className={estilos.aviso}>
                    Puede volver a rendir el {fechaLima(m.puede_rendir_desde)}
                  </span>
                ) : null}
              </div>
            </>
          ) : curso.bloqueo.bloqueado && curso.bloqueo.mensaje ? (
            <p className={estilos.aviso}>{curso.bloqueo.mensaje}</p>
          ) : curso.puede_inscribirse ? (
            <div>
              <Boton cargando={inscribiendo} onClick={() => void alInscribirme()}>
                Inscribirme
              </Boton>
            </div>
          ) : curso.obligatorio ? (
            <p className={estilos.meta}>Este curso lo asigna tu empresa.</p>
          ) : null}
        </div>
      </section>

      <Tarjeta titulo="Programa del curso">
        {curso.modulos.length === 0 ? (
          <p className={estilos.meta}>El curso aún no tiene módulos.</p>
        ) : (
          <ol className={estilos.temario}>
            {curso.modulos.map((mod) => (
              <li key={mod.id} className={estilos.modulo}>
                <h3>{mod.titulo}</h3>
                <ol className={estilos.lecciones}>
                  {mod.lecciones.map((l) => (
                    <li key={l.id}>
                      {l.titulo} · {duracion(l.duracion_min)}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        )}
      </Tarjeta>
    </div>
  );
}
