'use client';
/**
 * «Matricular trabajadores» (T-26, #233; propuesta de P-82, #160): el admin elige trabajadores por
 * sede o puesto, o los marca uno a uno, con una fecha límite opcional, y los matricula con
 * POST /matriculas (hasta 1,000 por envío, decisión #104). Quien ya tiene el curso abierto o aprobado
 * se omite con su motivo (RN-PRO-01, RN-RUT-03).
 */
import { MAXIMO_LOTE_MATRICULA, MENSAJES_MATRICULA_EMPRESA } from '@novit/reglas';
import { Alerta, Boton, CampoSeleccion, CampoTexto } from '@novit/ui';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import {
  ErrorApi,
  type FiltroTrabajadores,
  listarPuestos,
  listarSedes,
  listarTrabajadores,
  matricular,
  type Puesto,
  type ResultadoMatricula,
  type Sede,
  type Usuario,
} from './api';
import estilos from './matriculados.module.css';
import { useTexto } from '../../../../../components/marca';

const nombreDe = (u: Usuario) =>
  [u.nombres, u.apellido_paterno, u.apellido_materno].filter(Boolean).join(' ');

/** Una baja no se matricula (RN-USR-06): no se ofrece. */
const matriculable = (u: Usuario) => u.estado !== 'inactivo';

const MAXIMO_PAGINAS = Math.ceil(MAXIMO_LOTE_MATRICULA / 100);

export function MatricularTrabajadores({
  cursoId,
  empresaId,
  abierto,
  onCerrar,
  onHecho,
}: {
  cursoId: string;
  /** Empresa del curso propio; null en un curso del catálogo general. */
  empresaId: string | null;
  abierto: boolean;
  onCerrar: () => void;
  onHecho: (resultado: ResultadoMatricula) => void;
}) {
  const tx = useTexto();
  const dialogo = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [puestos, setPuestos] = useState<Puesto[]>([]);
  const [filtro, setFiltro] = useState<FiltroTrabajadores>({
    empresaId,
    sedeId: '',
    puestoId: '',
    q: '',
  });
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [elegidos, setElegidos] = useState<Map<string, string>>(new Map());
  const [fechaLimite, setFechaLimite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorFecha, setErrorFecha] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) {
      setElegidos(new Map());
      setFechaLimite('');
      setError(null);
      setErrorFecha(null);
      setFiltro({ empresaId, sedeId: '', puestoId: '', q: '' });
      d.showModal();
      void Promise.all([listarSedes(empresaId), listarPuestos(empresaId)])
        .then(([s, p]) => {
          setSedes(s);
          setPuestos(p);
        })
        .catch(() => {
          setError(tx('No pudimos cargar las sedes y los puestos.'));
        });
    } else if (!abierto && d.open) {
      d.close();
    }
  }, [abierto, empresaId, tx]);

  useEffect(() => {
    if (!abierto) return;
    const t = window.setTimeout(() => {
      setCargando(true);
      listarTrabajadores(filtro, 1)
        .then((r) => {
          setLista(r.datos.filter(matriculable));
          setTotal(r.total);
          setPagina(1);
          setPaginas(Math.max(1, Math.ceil(r.total / r.por_pagina)));
        })
        .catch((e: unknown) => {
          setError(e instanceof ErrorApi ? e.message : tx('No pudimos cargar los trabajadores.'));
        })
        .finally(() => {
          setCargando(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(t);
    };
  }, [abierto, filtro, tx]);

  async function verMas() {
    setCargando(true);
    try {
      const r = await listarTrabajadores(filtro, pagina + 1);
      setLista((l) => [...(l ?? []), ...r.datos.filter(matriculable)]);
      setPagina(pagina + 1);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : tx('No pudimos cargar los trabajadores.'));
    } finally {
      setCargando(false);
    }
  }

  /** Marca a todos los que coinciden con el filtro, hasta 1,000 (decisión #104). */
  async function elegirTodos() {
    setCargando(true);
    setError(null);
    try {
      const todos: Usuario[] = [];
      for (let p = 1; p <= Math.min(paginas, MAXIMO_PAGINAS); p += 1) {
        const r = await listarTrabajadores(filtro, p);
        todos.push(...r.datos.filter(matriculable));
      }
      setElegidos((actual) => {
        const nuevo = new Map(actual);
        for (const u of todos) nuevo.set(u.id, nombreDe(u));
        return nuevo;
      });
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : tx('No pudimos cargar los trabajadores.'));
    } finally {
      setCargando(false);
    }
  }

  function alternar(u: Usuario, marcado: boolean) {
    setElegidos((actual) => {
      const nuevo = new Map(actual);
      if (marcado) nuevo.set(u.id, nombreDe(u));
      else nuevo.delete(u.id);
      return nuevo;
    });
  }

  async function alConfirmar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setErrorFecha(null);
    if (elegidos.size === 0) {
      setError(MENSAJES_MATRICULA_EMPRESA.sinTrabajadores);
      return;
    }
    if (elegidos.size > MAXIMO_LOTE_MATRICULA) {
      setError(MENSAJES_MATRICULA_EMPRESA.maximoLote);
      return;
    }
    setGuardando(true);
    try {
      const r = await matricular(cursoId, [...elegidos.keys()], fechaLimite || null);
      onHecho(r);
    } catch (e) {
      if (e instanceof ErrorApi) {
        const campo = e.campo('fecha_limite');
        if (campo) setErrorFecha(campo);
        else setError(e.campo('usuario_ids') ?? e.message);
      } else {
        setError('No pudimos matricular. Inténtalo de nuevo.');
      }
    } finally {
      setGuardando(false);
    }
  }

  const cantidad = elegidos.size;
  return (
    <dialog
      ref={dialogo}
      className={`${estilos.dialogo} ${estilos.dialogoAncho}`}
      aria-labelledby={`${id}-titulo`}
      onClose={onCerrar}
    >
      <form onSubmit={(e) => void alConfirmar(e)} noValidate>
        <h2 id={`${id}-titulo`}>{tx('Matricular trabajadores')}</h2>
        <p className={estilos.ayuda}>
          {tx(
            'Elige por sede o puesto, o márcalos uno a uno. Quien ya tiene el curso abierto o aprobado se omite. Hasta 1,000 por envío.',
          )}
        </p>
        {error ? <Alerta tono="error">{error}</Alerta> : null}
        <div className={estilos.filtros}>
          <CampoSeleccion
            etiqueta={tx('Sede')}
            marcador={tx('Todas las sedes')}
            opciones={sedes.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
            value={filtro.sedeId}
            onChange={(e) => {
              setFiltro((f) => ({ ...f, sedeId: e.target.value }));
            }}
          />
          <CampoSeleccion
            etiqueta={tx('Puesto')}
            marcador={tx('Todos los puestos')}
            opciones={puestos.map((p) => ({ valor: p.id, etiqueta: p.nombre }))}
            value={filtro.puestoId}
            onChange={(e) => {
              setFiltro((f) => ({ ...f, puestoId: e.target.value }));
            }}
          />
          <CampoTexto
            etiqueta="Buscar por nombre o DNI"
            type="search"
            value={filtro.q}
            onChange={(e) => {
              setFiltro((f) => ({ ...f, q: e.target.value }));
            }}
          />
        </div>
        <div className={estilos.barraEleccion}>
          <p role="status">
            {cantidad === 1 ? tx('1 trabajador elegido') : tx(`${cantidad} trabajadores elegidos`)}
          </p>
          <div className={estilos.dialogoAcciones}>
            <Boton
              variante="secundario"
              disabled={cargando || total === 0}
              onClick={() => void elegirTodos()}
            >
              {total === 1 ? 'Elegir al que coincide' : `Elegir a los ${total} que coinciden`}
            </Boton>
            {cantidad > 0 ? (
              <Boton
                variante="secundario"
                onClick={() => {
                  setElegidos(new Map());
                }}
              >
                Quitar elección
              </Boton>
            ) : null}
          </div>
        </div>
        <fieldset className={estilos.listaTrabajadores} aria-busy={cargando || undefined}>
          <legend className={estilos.oculto}>{tx('Trabajadores')}</legend>
          {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
          {lista === null && error === null ? (
            <p>{tx('Cargando trabajadores…')}</p>
          ) : lista === null ? null : lista.length === 0 ? (
            <p className={estilos.ayuda}>{tx('No hay trabajadores que coincidan.')}</p>
          ) : (
            <ul>
              {lista.map((u) => (
                <li key={u.id}>
                  <input
                    id={`${id}-${u.id}`}
                    type="checkbox"
                    className="fs-casilla__control"
                    checked={elegidos.has(u.id)}
                    onChange={(e) => {
                      alternar(u, e.target.checked);
                    }}
                  />
                  <label htmlFor={`${id}-${u.id}`}>
                    <strong>{nombreDe(u)}</strong>
                    <span className={estilos.secundario}>
                      DNI {u.nro_documento}
                      {u.sede ? ` · ${u.sede.nombre}` : ''}
                      {u.puesto ? ` · ${u.puesto.nombre}` : ''}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {lista !== null && pagina < paginas ? (
            <Boton variante="secundario" disabled={cargando} onClick={() => void verMas()}>
              Ver más
            </Boton>
          ) : null}
        </fieldset>
        <CampoTexto
          etiqueta="Fecha límite (opcional)"
          type="date"
          value={fechaLimite}
          error={errorFecha ?? undefined}
          onChange={(e) => {
            setFechaLimite(e.target.value);
          }}
        />
        <div className={estilos.dialogoAcciones}>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" cargando={guardando} disabled={cantidad === 0}>
            {cantidad > 0 ? `Matricular (${cantidad})` : 'Matricular'}
          </Boton>
        </div>
      </form>
    </dialog>
  );
}

/** Texto del resultado: cuántas se crearon (decisión #104). */
export function textoResultado(r: ResultadoMatricula): string {
  if (r.creadas === 0) return 'No se creó ninguna matrícula.';
  return r.creadas === 1
    ? 'Se matriculó 1 trabajador.'
    : `Se matricularon ${r.creadas} trabajadores.`;
}
