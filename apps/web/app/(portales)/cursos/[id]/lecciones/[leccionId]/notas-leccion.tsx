'use client';
/**
 * «Mis notas» de la lección (HU-T05 #65, RN-PRO-08): privadas, de hasta 1,000 caracteres, ancladas
 * a un minuto del video o generales. Van en la pestaña «📝 Mis notas», junto a «📋 Historial» (#439).
 */
import { NOTA_MAXIMO, reloj, validarNota } from '@novit/reglas';
import { Boton } from '@novit/ui';
import { useEffect, useId, useState } from 'react';
import { useMarca } from '../../../../../../components/marca';
import { borrarNota, crearNota, type Nota, notasDe } from '../../../../../../lib/reproductor';
import estilos from './reproductor.module.css';

export function NotasLeccion({
  leccionId,
  esVideo,
  segundoActual,
  onIr,
}: {
  leccionId: string;
  esVideo: boolean;
  /** Segundo actual del video para anclar la nota. */
  segundoActual: () => number;
  onIr: (segundo: number) => void;
}) {
  const id = useId();
  const [notas, setNotas] = useState<Nota[] | null>(null);
  const deSalud = useMarca().tipo === 'iafas';
  const [anclada, setAnclada] = useState('');
  const [general, setGeneral] = useState('');
  const [errores, setErrores] = useState<{ anclada?: string; general?: string; lista?: string }>(
    {},
  );
  const [guardando, setGuardando] = useState<'anclada' | 'general' | null>(null);
  const [aviso, setAviso] = useState('');
  const [reloj_, setReloj] = useState(0);

  useEffect(() => {
    let vigente = true;
    void notasDe(leccionId).then((r) => {
      if (!vigente) return;
      if (r.ok) setNotas(r.datos.datos);
      else setErrores({ lista: r.error.mensaje });
    });
    return () => {
      vigente = false;
    };
  }, [leccionId]);

  // El reloj del botón «Anclar en …» sigue al video.
  useEffect(() => {
    if (!esVideo) return;
    const t = window.setInterval(() => {
      setReloj(Math.floor(segundoActual()));
    }, 500);
    return () => {
      window.clearInterval(t);
    };
  }, [esVideo, segundoActual]);

  async function guardar(cual: 'anclada' | 'general') {
    const texto = cual === 'anclada' ? anclada : general;
    const segundo = cual === 'anclada' ? Math.floor(segundoActual()) : null;
    const local = validarNota(texto, segundo);
    if (!local.ok) {
      setErrores({ [cual]: local.error.mensaje });
      return;
    }
    setGuardando(cual);
    const r = await crearNota(leccionId, local.valor.texto, local.valor.segundo);
    setGuardando(null);
    if (!r.ok) {
      setErrores({ [cual]: r.error.fields?.[0]?.mensaje ?? r.error.mensaje });
      return;
    }
    setErrores({});
    if (cual === 'anclada') setAnclada('');
    else setGeneral('');
    setNotas((n) =>
      [...(n ?? []), r.datos].sort(
        (a, b) =>
          (a.segundo ?? Number.MAX_SAFE_INTEGER) - (b.segundo ?? Number.MAX_SAFE_INTEGER) ||
          a.creado_en.localeCompare(b.creado_en),
      ),
    );
    setAviso('Guardamos tu nota.');
  }

  async function quitar(nota: Nota) {
    const r = await borrarNota(leccionId, nota.id);
    if (!r.ok) {
      setErrores({ lista: r.error.mensaje });
      return;
    }
    setNotas((n) => (n ?? []).filter((x) => x.id !== nota.id));
    setAviso('Borramos la nota.');
  }

  const campo = (
    cual: 'anclada' | 'general',
    etiqueta: string,
    valor: string,
    cambiar: (v: string) => void,
    ejemplo: string,
  ) => {
    const error = errores[cual];
    const largo = Array.from(valor.trim()).length;
    return (
      <div className={estilos.notaForm}>
        <label htmlFor={`${id}-${cual}`}>{etiqueta}</label>
        <textarea
          id={`${id}-${cual}`}
          value={valor}
          placeholder={ejemplo}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-${cual}-contador${error ? ` ${id}-${cual}-error` : ''}`}
          onChange={(e) => {
            cambiar(e.target.value);
          }}
        />
        <span id={`${id}-${cual}-contador`} className={estilos.contador}>
          {largo.toLocaleString('es-PE')}/{NOTA_MAXIMO.toLocaleString('es-PE')} caracteres
        </span>
        {error ? (
          <p id={`${id}-${cual}-error`} className={estilos.error}>
            {error}
          </p>
        ) : null}
        <div>
          <Boton
            variante={cual === 'anclada' ? 'primario' : 'secundario'}
            cargando={guardando === cual}
            onClick={() => void guardar(cual)}
          >
            {cual === 'anclada' ? `Anclar en ${reloj(reloj_)}` : 'Guardar nota'}
          </Boton>
        </div>
      </div>
    );
  };

  return (
    <section className={estilos.notas} aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className={estilos.oculto}>
        Mis notas
      </h2>
      <p className={estilos.meta}>Solo tú ves tus notas.</p>
      {esVideo
        ? campo(
            'anclada',
            'Nota en el minuto actual del video',
            anclada,
            setAnclada,
            deSalud
              ? 'Ej.: aquí explican cómo poner el brazalete…'
              : 'Ej.: aquí explican la inspección del casco…',
          )
        : null}
      {campo(
        'general',
        'Nota general de la lección',
        general,
        setGeneral,
        'Escribe una nota personal sobre esta lección…',
      )}
      <p role="status" className={estilos.oculto}>
        {aviso}
      </p>
      {errores.lista ? <p className={estilos.error}>{errores.lista}</p> : null}
      {notas && notas.length > 0 ? (
        <ul className={estilos.listaNotas} aria-label="Notas guardadas">
          {notas.map((n) => (
            <li key={n.id} className={estilos.nota}>
              {n.segundo !== null && esVideo ? (
                <button
                  type="button"
                  className="fs-boton fs-boton--texto"
                  aria-label={`Ir al minuto ${reloj(n.segundo)} del video`}
                  onClick={() => {
                    onIr(n.segundo ?? 0);
                  }}
                >
                  ▶ {reloj(n.segundo)}
                </button>
              ) : n.segundo !== null ? (
                <span className={estilos.contador}>{reloj(n.segundo)}</span>
              ) : null}
              <p className={estilos.notaTexto}>{n.texto}</p>
              <button
                type="button"
                className="fs-boton fs-boton--texto"
                aria-label={`Borrar la nota «${n.texto.slice(0, 40)}»`}
                onClick={() => void quitar(n)}
              >
                <span aria-hidden="true">✕</span>
              </button>
            </li>
          ))}
        </ul>
      ) : notas ? (
        <p className={estilos.meta}>Aún no tienes notas en esta lección.</p>
      ) : null}
    </section>
  );
}
