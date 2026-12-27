'use client';
/**
 * Preguntas por evaluación de todo el catálogo general (#565): NOVIT pasa de 5 (pruebas) a 20
 * (producción) sin abrir curso por curso. Solo el superadmin (RN-EVA-01, decisión #21).
 */
import { OPCIONES_SORTEO } from '@novit/reglas';
import { Alerta, Boton, Ventana } from '@novit/ui';
import { useEffect, useState } from 'react';
import { ErrorApi, pedir } from '../../../admin/cursos/api';
import estilos from './cantidad-preguntas.module.css';
import { useTexto } from '../../../../components/marca';

interface Cantidad {
  cursos: number;
  cantidad_sorteo: number | null;
  sin_cambio: { id: string; titulo: string; preguntas: number }[];
}

const RUTA = '/evaluaciones/cantidad-preguntas';

export function CantidadPreguntas() {
  const tx = useTexto();
  const [actual, setActual] = useState<Cantidad | null>(null);
  const [elegida, setElegida] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);

  useEffect(() => {
    let vigente = true;
    pedir<Cantidad>(RUTA).then(
      (r) => {
        if (vigente) setActual(r);
      },
      () => {
        if (vigente)
          setAviso({ tono: 'error', texto: 'No pudimos leer la cantidad de preguntas.' });
      },
    );
    return () => {
      vigente = false;
    };
  }, []);

  async function cambiar() {
    if (elegida === null) return;
    setGuardando(true);
    setAviso(null);
    try {
      const r = await pedir<Cantidad>(RUTA, {
        method: 'PUT',
        body: JSON.stringify({ cantidad_sorteo: elegida }),
      });
      setActual(r);
      const faltan = r.sin_cambio.map((c) => `${c.titulo} (${String(c.preguntas)})`).join(', ');
      setAviso({
        tono: 'exito',
        texto:
          faltan === ''
            ? `Listo: todos los cursos generales tienen ${String(elegida)} preguntas.`
            : `Listo. No cambiaron, porque su banco no alcanza: ${faltan}.`,
      });
    } catch (e) {
      setAviso({
        tono: 'error',
        texto: e instanceof ErrorApi ? e.message : 'Ocurrió un error. Inténtalo de nuevo.',
      });
    } finally {
      setGuardando(false);
      setElegida(null);
    }
  }

  if (actual === null) {
    return aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null;
  }
  if (actual.cursos === 0) return null;

  return (
    <section className={estilos.panel} aria-labelledby="cantidad-preguntas">
      <div className={estilos.texto}>
        <h2 id="cantidad-preguntas">Preguntas por evaluación</h2>
        <p>
          {actual.cantidad_sorteo === null
            ? 'Los cursos tienen cantidades distintas. Elige una para ponerla en todos.'
            : `Hoy todos los cursos generales tienen ${String(actual.cantidad_sorteo)}. También puedes cambiarla en cada curso.`}
        </p>
      </div>
      <div className={estilos.opciones} role="group" aria-labelledby="cantidad-preguntas">
        {OPCIONES_SORTEO.map((n) => (
          <button
            key={n}
            type="button"
            className={estilos.opcion}
            aria-pressed={actual.cantidad_sorteo === n}
            aria-label={`${String(n)} preguntas en todos los cursos`}
            onClick={() => {
              if (actual.cantidad_sorteo !== n) setElegida(n);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      {aviso ? (
        <div className={estilos.aviso}>
          <Alerta tono={aviso.tono}>{aviso.texto}</Alerta>
        </div>
      ) : null}
      <Ventana
        abierta={elegida !== null}
        titulo={`¿Poner ${String(elegida ?? '')} preguntas en todos los cursos?`}
        descripcion={tx(
          'Cambia la evaluación de los cursos generales para todas las empresas. Vale para los próximos intentos: quien ya empezó uno conserva sus preguntas.',
        )}
        alCerrar={() => {
          setElegida(null);
        }}
        acciones={
          <>
            <Boton
              variante="secundario"
              onClick={() => {
                setElegida(null);
              }}
            >
              Cancelar
            </Boton>
            <Boton
              cargando={guardando}
              onClick={() => {
                void cambiar();
              }}
            >
              Cambiar todos
            </Boton>
          </>
        }
      />
    </section>
  );
}
