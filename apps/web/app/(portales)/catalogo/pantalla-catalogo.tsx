'use client';
/**
 * Catálogo (HU-T03, #63; DF §4): cursos publicados visibles para la empresa del trabajador (catálogo
 * general + propios), con búsqueda sin mayúsculas ni tildes y filtro por categoría (GET /cursos).
 * «Inscribirme» en los no obligatorios sin matrícula (RN-PRO-10, #20, #154). Filtro por duración y
 * orden (Relevancia, Nombre A-Z, Obligatorios primero) en la pantalla (T-76 #421, `is.catalogo`).
 */
import { Alerta, Boton, Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useId, useMemo, useState } from 'react';
import estilos from '../../../components/cursos.module.css';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { IconoBuscar, TarjetaCurso } from '../../../components/tarjeta-curso';
import {
  accionMatricula,
  type Categoria,
  catalogo,
  type CursoCatalogo,
  duracion,
  inscribirme,
  tonoEstado,
} from '../../../lib/cursos';
import {
  type FiltroDuracion,
  filtrarYOrdenar,
  OPCIONES_DURACION,
  OPCIONES_ORDEN,
  type OrdenCatalogo,
} from './filtro-catalogo';

export function PantallaCatalogo() {
  return (
    <PortalConSesion portal="trabajador" titulo="Catálogo">
      {() => <Catalogo />}
    </PortalConSesion>
  );
}

/** Espera tras la última tecla antes de buscar. */
const PAUSA_BUSQUEDA_MS = 300;

function Catalogo() {
  const [busqueda, setBusqueda] = useState('');
  const [consulta, setConsulta] = useState('');
  const [categoria, setCategoria] = useState('');
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cursos, setCursos] = useState<CursoCatalogo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [inscribiendo, setInscribiendo] = useState<string | null>(null);
  const [duracionFiltro, setDuracionFiltro] = useState<FiltroDuracion>('');
  const [orden, setOrden] = useState<OrdenCatalogo>('relevancia');
  const idBusqueda = useId();
  const idDuracion = useId();
  const idOrden = useId();

  useEffect(() => {
    const espera = setTimeout(() => {
      setConsulta(busqueda);
    }, PAUSA_BUSQUEDA_MS);
    return () => {
      clearTimeout(espera);
    };
  }, [busqueda]);

  // Se vuelve a pedir el catálogo al cambiar la búsqueda o la categoría, y tras inscribirse.
  const [recarga, setRecarga] = useState(0);
  useEffect(() => {
    let vigente = true;
    void catalogo({ q: consulta, categoria_id: categoria || undefined }).then((r) => {
      if (!vigente) return;
      if (!r.ok) {
        setError(r.error.mensaje);
        return;
      }
      setError(null);
      setCursos(r.datos.datos);
      // Las categorías de los filtros salen del catálogo completo (sin búsqueda ni categoría).
      setCategorias(r.datos.categorias);
    });
    return () => {
      vigente = false;
    };
  }, [consulta, categoria, recarga]);

  const visibles = useMemo(
    () => (cursos === null ? null : filtrarYOrdenar(cursos, duracionFiltro, orden)),
    [cursos, duracionFiltro, orden],
  );

  async function alInscribirme(curso: CursoCatalogo) {
    setInscribiendo(curso.id);
    setAviso(null);
    const r = await inscribirme(curso.id);
    setInscribiendo(null);
    if (!r.ok) {
      setAviso({ tono: 'error', texto: r.error.mensaje });
      return;
    }
    setAviso({ tono: 'exito', texto: `Te inscribiste en ${curso.titulo}.` });
    setRecarga((n) => n + 1);
  }

  return (
    <div className={estilos.pantalla}>
      <p className={estilos.introduccion}>
        Cursos disponibles para tu empresa. Inscríbete en los que te interesen.
      </p>

      <div className={estilos.filtros} role="search">
        <div className={estilos.busqueda}>
          <IconoBuscar />
          <label htmlFor={idBusqueda} className={estilos.oculto}>
            Buscar cursos
          </label>
          <input
            id={idBusqueda}
            type="search"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
            }}
            placeholder="Buscar por curso o código (EPP, altura, RCP…)"
          />
        </div>
        <div className={estilos.filtrosFila}>
          <ul className={estilos.chips} aria-label="Categorías">
            {[{ id: '', nombre: 'Todas' }, ...categorias].map((c) => (
              <li key={c.id || 'todas'}>
                <button
                  type="button"
                  className={estilos.chip}
                  aria-pressed={categoria === c.id}
                  onClick={() => {
                    setCategoria(c.id);
                  }}
                >
                  {c.nombre}
                </button>
              </li>
            ))}
          </ul>
          <label htmlFor={idDuracion} className={estilos.oculto}>
            Duración
          </label>
          <select
            id={idDuracion}
            className={estilos.selector}
            value={duracionFiltro}
            onChange={(e) => {
              setDuracionFiltro(e.target.value as FiltroDuracion);
            }}
          >
            {OPCIONES_DURACION.map((o) => (
              <option key={o.valor || 'todas'} value={o.valor}>
                {o.texto}
              </option>
            ))}
          </select>
          <label htmlFor={idOrden} className={estilos.oculto}>
            Ordenar por
          </label>
          <select
            id={idOrden}
            className={estilos.selector}
            value={orden}
            onChange={(e) => {
              setOrden(e.target.value as OrdenCatalogo);
            }}
          >
            {OPCIONES_ORDEN.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.texto}
              </option>
            ))}
          </select>
        </div>
      </div>

      {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      {visibles === null ? (
        error ? null : (
          <p role="status" aria-busy="true">
            Cargando el catálogo…
          </p>
        )
      ) : (
        <>
          <p className={estilos.conteo} role="status">
            <strong>{visibles.length}</strong>{' '}
            {visibles.length === 1 ? 'curso encontrado' : 'cursos encontrados'}
          </p>
          {visibles.length === 0 ? (
            <div className={estilos.vacio}>
              <p className={estilos.vacioTitulo}>Sin resultados</p>
              <p>Prueba con otra palabra o quita filtros.</p>
            </div>
          ) : (
            <ul className={estilos.grilla} aria-label="Cursos del catálogo">
              {visibles.map((c) => (
                <li key={c.id}>
                  <TarjetaCurso
                    id={c.id}
                    titulo={c.titulo}
                    portada={c.portada_url}
                    categoria={c.categoria.nombre}
                    obligatorio={c.obligatorio}
                    meta={`${duracion(c.duracion_min)} · ${c.propio ? 'Curso de tu empresa' : 'Catálogo general'}`}
                  >
                    <AccionCurso
                      curso={c}
                      inscribiendo={inscribiendo === c.id}
                      onInscribirme={() => void alInscribirme(c)}
                    />
                  </TarjetaCurso>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function AccionCurso({
  curso,
  inscribiendo,
  onInscribirme,
}: {
  curso: CursoCatalogo;
  inscribiendo: boolean;
  onInscribirme: () => void;
}) {
  const m = curso.mi_matricula;
  if (curso.bloqueo.bloqueado && curso.bloqueo.mensaje) {
    return <p className={estilos.aviso}>{curso.bloqueo.mensaje}</p>;
  }
  if (m) {
    return (
      <div className={estilos.pieFila}>
        <Etiqueta tono={tonoEstado(m.estado_visible.codigo)}>{m.estado_visible.etiqueta}</Etiqueta>
        <Link
          className={estilos.accion}
          href={`/cursos/${curso.id}`}
          aria-label={`${accionMatricula(m)}: ${curso.titulo}`}
        >
          {accionMatricula(m)} →
        </Link>
      </div>
    );
  }
  if (curso.puede_inscribirse) {
    return (
      <Boton
        variante="primario"
        bloque
        cargando={inscribiendo}
        onClick={onInscribirme}
        aria-label={`Inscribirme en ${curso.titulo}`}
      >
        Inscribirme
      </Boton>
    );
  }
  return (
    <div className={estilos.pieFila}>
      {curso.obligatorio ? <span className={estilos.meta}>Lo asigna tu empresa</span> : <span />}
      <Link
        className={estilos.accion}
        href={`/cursos/${curso.id}`}
        aria-label={`Ver curso: ${curso.titulo}`}
      >
        Ver curso →
      </Link>
    </div>
  );
}
