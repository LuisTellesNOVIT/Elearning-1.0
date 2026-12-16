'use client';
/**
 * Reseñas del curso (HU-T04 #64, RN-PRO-09): resumen con promedio y distribución, lista paginada con
 * nombre y cargo, y la ventana «Deja tu reseña» con estrellas y comentario de hasta 600 caracteres.
 */
import { Alerta, Avatar, Boton } from '@novit/ui';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import estilos from '../../../../components/cursos.module.css';
import {
  fechaLima,
  guardarResena,
  type ListaResenas,
  type MiResena,
  promedioTexto,
} from '../../../../lib/cursos';

/** RN-PRO-09: mensaje exacto de la especificación. */
const MENSAJE_ESTRELLAS = 'Elige de 1 a 5 estrellas.';
const COMENTARIO_MAX = 600;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const caracteres = (texto: string) => Array.from(texto.trim()).length;

/** Estrellas de solo lectura: el valor va en texto para los lectores de pantalla. */
export function Estrellas({ valor }: { valor: number }) {
  const entero = Math.round(valor);
  return (
    <span className={estilos.estrellas} role="img" aria-label={`${valor} de 5 estrellas`}>
      <span aria-hidden="true">
        {'★'.repeat(entero)}
        <span className={estilos.estrellasVacias}>{'★'.repeat(5 - entero)}</span>
      </span>
    </span>
  );
}

export function ResumenResenas({ lista }: { lista: ListaResenas | null }) {
  if (!lista || lista.promedio === null) return null;
  return (
    <a href="#resenas" className={estilos.resumenResenas}>
      <span aria-hidden="true">★</span> {promedioTexto(lista.promedio)}{' '}
      <span className={estilos.meta}>({plural(lista.total, 'reseña', 'reseñas')})</span>
    </a>
  );
}

export function SeccionResenas({
  lista,
  error = null,
  cargandoMas,
  onVerMas,
}: {
  lista: ListaResenas | null;
  /** Mensaje de la API si la primera carga de las reseñas falló (#343). */
  error?: string | null;
  cargandoMas: boolean;
  onVerMas: () => void;
}) {
  return (
    <section
      id="resenas"
      className={`fs-tarjeta ${estilos.seccionResenas}`}
      aria-labelledby="titulo-resenas"
    >
      <h2 id="titulo-resenas" className="fs-tarjeta__titulo">
        Reseñas y valoraciones
      </h2>
      {/* #343: si la primera carga falla, se muestra el error, sin «Cargando…» sin fin. */}
      {!lista && error ? (
        <Alerta tono="error">{error}</Alerta>
      ) : !lista ? (
        <p role="status">Cargando reseñas…</p>
      ) : lista.total === 0 || lista.promedio === null ? (
        <p className={estilos.meta}>Aún no hay reseñas de este curso.</p>
      ) : (
        <>
          <div className={estilos.valoracion}>
            <div className={estilos.promedio}>
              <p className={estilos.promedioNumero}>{promedioTexto(lista.promedio)}</p>
              <Estrellas valor={lista.promedio} />
              <p className={estilos.meta}>{plural(lista.total, 'reseña', 'reseñas')}</p>
            </div>
            <ul className={estilos.distribucion} aria-label="Reseñas por estrellas">
              {lista.distribucion.map((d) => {
                const pct = Math.round((d.cantidad / lista.total) * 100);
                return (
                  <li key={d.estrellas}>
                    <span>
                      {d.estrellas} <span aria-hidden="true">★</span>
                      <span className={estilos.oculto}>
                        {d.estrellas === 1 ? ' estrella' : ' estrellas'}
                      </span>
                    </span>
                    <span className={estilos.barraDistribucion} aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                    <span>{pct} %</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul className={estilos.listaResenas}>
            {lista.datos.map((r) => (
              <li key={r.id} className={estilos.resena}>
                <Avatar nombre={r.autor.nombre} />
                <div>
                  <p className={estilos.resenaAutor}>
                    <strong>{r.autor.nombre}</strong>
                    {r.propia ? <span className={estilos.meta}> (tú)</span> : null}{' '}
                    <Estrellas valor={r.estrellas} />
                  </p>
                  <p className={estilos.meta}>
                    {[r.autor.cargo, fechaLima(r.actualizado_en)].filter(Boolean).join(' · ')}
                  </p>
                  {r.comentario ? <p className={estilos.resenaTexto}>{r.comentario}</p> : null}
                </div>
              </li>
            ))}
          </ul>
          {lista.datos.length < lista.total ? (
            <div>
              <Boton variante="secundario" cargando={cargandoMas} onClick={onVerMas}>
                Ver más reseñas
              </Boton>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * Ventana «Deja tu reseña» (CP-PRO-05, CP-PRO-06). Usa <dialog> con showModal(): atrapa el foco,
 * cierra con Escape y devuelve el foco al botón que la abrió.
 */
export function VentanaResena({
  cursoId,
  abierta,
  inicial,
  onCerrar,
  onGuardada,
}: {
  cursoId: string;
  abierta: boolean;
  inicial: MiResena | null;
  onCerrar: () => void;
  onGuardada: (creada: boolean) => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [estrellas, setEstrellas] = useState(0);
  const [comentario, setComentario] = useState('');
  const [errores, setErrores] = useState<{ estrellas?: string; comentario?: string }>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierta && !d.open) {
      setEstrellas(inicial?.estrellas ?? 0);
      setComentario(inicial?.comentario ?? '');
      setErrores({});
      setErrorGeneral(null);
      d.showModal();
    } else if (!abierta && d.open) {
      d.close();
    }
  }, [abierta, inicial]);

  async function alPublicar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const nuevos: typeof errores = {};
    if (estrellas < 1 || estrellas > 5) nuevos.estrellas = MENSAJE_ESTRELLAS;
    if (caracteres(comentario) > COMENTARIO_MAX) {
      nuevos.comentario = 'El comentario admite hasta 600 caracteres.';
    }
    setErrores(nuevos);
    setErrorGeneral(null);
    if (nuevos.estrellas || nuevos.comentario) return;

    setGuardando(true);
    const r = await guardarResena(cursoId, { estrellas, comentario });
    setGuardando(false);
    if (r.ok) {
      onGuardada(r.datos.creada);
      return;
    }
    if (r.error.fields?.length) {
      const porCampo: typeof errores = {};
      for (const f of r.error.fields) {
        if (f.campo === 'estrellas' || f.campo === 'comentario') porCampo[f.campo] = f.mensaje;
      }
      setErrores(porCampo);
      if (!porCampo.estrellas && !porCampo.comentario) setErrorGeneral(r.error.mensaje);
    } else {
      setErrorGeneral(r.error.mensaje);
    }
  }

  const usados = caracteres(comentario);
  return (
    <dialog
      ref={dialogo}
      className={estilos.dialogo}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-aviso`}
      onClose={onCerrar}
    >
      <form onSubmit={(e) => void alPublicar(e)} noValidate>
        <div className={estilos.dialogoCabecera}>
          <h2 id={`${id}-titulo`}>Deja tu reseña</h2>
          <button type="button" className={estilos.cerrar} aria-label="Cerrar" onClick={onCerrar}>
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <p id={`${id}-aviso`} className={estilos.meta}>
          Tu reseña es <strong>pública</strong>: la verán tus compañeros en la ficha del curso, con
          tu nombre y cargo.
        </p>
        {errorGeneral ? <Alerta tono="error">{errorGeneral}</Alerta> : null}
        <fieldset
          className={estilos.selectorEstrellas}
          aria-describedby={errores.estrellas ? `${id}-error-estrellas` : undefined}
          aria-invalid={errores.estrellas ? true : undefined}
        >
          <legend>Calificación</legend>
          <div className={estilos.opcionesEstrellas}>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={n <= estrellas ? estilos.estrellaElegida : undefined}>
                <input
                  type="radio"
                  name={`${id}-estrellas`}
                  value={n}
                  checked={estrellas === n}
                  onChange={() => {
                    setEstrellas(n);
                  }}
                />
                <span aria-hidden="true">★</span>
                <span className={estilos.oculto}>
                  {n} {n === 1 ? 'estrella' : 'estrellas'}
                </span>
              </label>
            ))}
          </div>
          {errores.estrellas ? (
            <p id={`${id}-error-estrellas`} className="fs-campo__error">
              {errores.estrellas}
            </p>
          ) : null}
        </fieldset>
        <div className="fs-campo">
          <label htmlFor={`${id}-comentario`} className="fs-campo__etiqueta">
            Comentario (opcional)
          </label>
          <textarea
            id={`${id}-comentario`}
            className={`fs-campo__control ${estilos.comentario}`}
            rows={4}
            value={comentario}
            placeholder="Cuenta cómo te ayudó este curso en tu trabajo…"
            aria-invalid={errores.comentario ? true : undefined}
            aria-describedby={`${id}-contador${errores.comentario ? ` ${id}-error-comentario` : ''}`}
            onChange={(e) => {
              setComentario(e.target.value);
            }}
          />
          <p
            id={`${id}-contador`}
            className={usados > COMENTARIO_MAX ? 'fs-campo__error' : 'fs-campo__ayuda'}
          >
            {usados}/{COMENTARIO_MAX} caracteres
          </p>
          {errores.comentario ? (
            <p id={`${id}-error-comentario`} className="fs-campo__error">
              {errores.comentario}
            </p>
          ) : null}
        </div>
        <div className={estilos.dialogoAcciones}>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={guardando}>
            Publicar reseña
          </Boton>
        </div>
      </form>
    </dialog>
  );
}
