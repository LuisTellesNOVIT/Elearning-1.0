'use client';
/**
 * «Asignar cursos» de Admin › Usuarios (T-77, #422; DF §5.5 y P-82 #160; propuesta de P-175 #424):
 * el admin marca uno o más cursos publicados de su catálogo (GET /cursos) y una fecha límite
 * opcional, y matricula a las personas elegidas con un POST /matriculas por curso (hasta 1,000,
 * decisión #104). Los omitidos llegan con el motivo de P-129 (#235): RN-PRO-01, RN-RUT-03,
 * RN-USR-06 o sin el rol trabajador. Solo AE y SA (matricula.gestionar).
 */
import { MAXIMO_LOTE_MATRICULA, MENSAJES_MATRICULA_EMPRESA } from '@novit/reglas';
import { Alerta, Boton, CampoTexto } from '@novit/ui';
import { type SubmitEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CursoCatalogo } from '../../../lib/cursos';
import { ErrorApi, pedir } from './api';
import estilos from './usuarios.module.css';
import { useTexto } from '../../../components/marca';

export interface ResultadoCurso {
  curso: string;
  creadas: number;
  omitidas: { nombre: string; motivo: string }[];
  /** Error que impidió matricular en este curso (p. ej., 404 o sin conexión). */
  error: string | null;
}

interface RespuestaMatricula {
  creadas: number;
  omitidas: { usuario_id: string; nombre: string; regla: string; motivo: string }[];
}

const sinTildes = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Matricula a las personas en cada curso, uno tras otro; un rechazo no detiene a los demás. */
export async function asignarCursos(
  cursos: readonly { id: string; titulo: string }[],
  personas: ReadonlyMap<string, string>,
  fechaLimite: string | null,
): Promise<ResultadoCurso[]> {
  const ids = [...personas.keys()];
  const resultados: ResultadoCurso[] = [];
  for (const curso of cursos) {
    try {
      const r = await pedir<RespuestaMatricula>('/matriculas', {
        method: 'POST',
        body: JSON.stringify({
          curso_id: curso.id,
          usuario_ids: ids,
          ...(fechaLimite ? { fecha_limite: fechaLimite } : {}),
        }),
      });
      resultados.push({
        curso: curso.titulo,
        creadas: r.creadas,
        omitidas: r.omitidas.map((o) => ({ nombre: o.nombre, motivo: o.motivo })),
        error: null,
      });
    } catch (e) {
      const mensaje = e instanceof ErrorApi ? e.message : 'No pudimos matricular.';
      // Con una sola persona, el 409 es su motivo de omisión (decisión #104; P-129 #235).
      if (e instanceof ErrorApi && e.estado === 409 && ids.length === 1) {
        resultados.push({
          curso: curso.titulo,
          creadas: 0,
          omitidas: [{ nombre: personas.get(ids[0] ?? '') ?? '', motivo: mensaje }],
          error: null,
        });
      } else {
        resultados.push({ curso: curso.titulo, creadas: 0, omitidas: [], error: mensaje });
      }
    }
  }
  return resultados;
}

export function AsignarCursos({
  abierto,
  personas,
  onCerrar,
  onHecho,
}: {
  abierto: boolean;
  /** Personas elegidas en la lista: id → nombre. */
  personas: ReadonlyMap<string, string>;
  onCerrar: () => void;
  onHecho: (resultados: ResultadoCurso[]) => void;
}) {
  const tx = useTexto();
  const dialogo = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [cursos, setCursos] = useState<CursoCatalogo[] | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [fechaLimite, setFechaLimite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorFecha, setErrorFecha] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) {
      setElegidos(new Set());
      setBusqueda('');
      setFechaLimite('');
      setError(null);
      setErrorFecha(null);
      setCursos(null);
      d.showModal();
      // GET /cursos: por defecto solo los publicados (generales y propios).
      pedir<{ datos: CursoCatalogo[] }>('/cursos')
        .then((r) => {
          setCursos(r.datos.filter((c) => c.estado === 'publicado'));
        })
        .catch((e: unknown) => {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los cursos.');
        });
    } else if (!abierto && d.open) {
      d.close();
    }
  }, [abierto]);

  const visibles = useMemo(() => {
    const q = sinTildes(busqueda.trim());
    if (cursos === null) return null;
    if (q === '') return cursos;
    return cursos.filter((c) => sinTildes(`${c.titulo} ${c.codigo}`).includes(q));
  }, [cursos, busqueda]);

  function alternar(cursoId: string, marcado: boolean) {
    setElegidos((actual) => {
      const nuevo = new Set(actual);
      if (marcado) nuevo.add(cursoId);
      else nuevo.delete(cursoId);
      return nuevo;
    });
  }

  async function alConfirmar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setErrorFecha(null);
    if (elegidos.size === 0) {
      setError('Elige al menos un curso.');
      return;
    }
    if (personas.size === 0) {
      setError(MENSAJES_MATRICULA_EMPRESA.sinTrabajadores);
      return;
    }
    if (personas.size > MAXIMO_LOTE_MATRICULA) {
      setError(MENSAJES_MATRICULA_EMPRESA.maximoLote);
      return;
    }
    if (fechaLimite !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(fechaLimite)) {
      setErrorFecha('Escribe una fecha válida (AAAA-MM-DD).');
      return;
    }
    setGuardando(true);
    try {
      const seleccion = (cursos ?? []).filter((c) => elegidos.has(c.id));
      onHecho(await asignarCursos(seleccion, personas, fechaLimite || null));
    } finally {
      setGuardando(false);
    }
  }

  const cantidad = elegidos.size;
  const nPersonas = personas.size;
  return (
    <dialog
      ref={dialogo}
      className={estilos.dialogo}
      aria-labelledby={`${id}-titulo`}
      onClose={onCerrar}
    >
      <form onSubmit={(e) => void alConfirmar(e)} noValidate>
        <h2 id={`${id}-titulo`}>Asignar cursos</h2>
        <p className={estilos.ayuda}>
          {nPersonas === 1
            ? 'Matricula a 1 usuario seleccionado.'
            : `Matricula a los ${nPersonas} usuarios seleccionados.`}{' '}
          {tx(
            'Quien ya tiene el curso abierto o aprobado y vigente, está de baja o no tiene el rol de trabajador se omite con su motivo.',
          )}
        </p>
        {error ? (
          <Alerta tono="error" role="alert">
            {error}
          </Alerta>
        ) : null}
        <CampoTexto
          etiqueta="Buscar curso por título o código"
          type="search"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value);
          }}
        />
        <fieldset className={estilos.listaCursos} aria-busy={cursos === null && error === null}>
          <legend className={estilos.oculto}>Cursos publicados</legend>
          {visibles === null && error === null ? (
            <p>Cargando cursos…</p>
          ) : visibles === null ? null : visibles.length === 0 ? (
            <p className={estilos.ayuda}>No hay cursos publicados que coincidan.</p>
          ) : (
            <ul>
              {visibles.map((c) => (
                <li key={c.id}>
                  <input
                    id={`${id}-${c.id}`}
                    type="checkbox"
                    className="fs-casilla__control"
                    checked={elegidos.has(c.id)}
                    onChange={(e) => {
                      alternar(c.id, e.target.checked);
                    }}
                  />
                  <label htmlFor={`${id}-${c.id}`}>
                    <strong>{c.titulo}</strong>
                    <span className={estilos.secundario}>
                      {c.codigo}
                      {c.propio ? tx(' · Curso de la empresa') : ' · Catálogo general'}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <p role="status" className={estilos.ayuda}>
          {cantidad === 1 ? '1 curso elegido' : `${cantidad} cursos elegidos`}
        </p>
        <CampoTexto
          etiqueta="Fecha límite (opcional)"
          type="date"
          value={fechaLimite}
          error={errorFecha ?? undefined}
          onChange={(e) => {
            setFechaLimite(e.target.value);
          }}
        />
        <div className={estilos.acciones}>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={guardando} disabled={cantidad === 0}>
            {cantidad > 0 ? `Asignar (${cantidad})` : 'Asignar'}
          </Boton>
        </div>
      </form>
    </dialog>
  );
}

/** Resumen de un curso: «Trabajos en altura: 3 matriculados, 1 omitido.» */
export function textoResultadoCurso(r: ResultadoCurso): string {
  if (r.error !== null) return `${r.curso}: ${r.error}`;
  const creadas = r.creadas === 1 ? '1 matriculado' : `${r.creadas} matriculados`;
  const omitidas =
    r.omitidas.length === 0
      ? ''
      : r.omitidas.length === 1
        ? ', 1 omitido'
        : `, ${r.omitidas.length} omitidos`;
  return `${r.curso}: ${creadas}${omitidas}.`;
}
