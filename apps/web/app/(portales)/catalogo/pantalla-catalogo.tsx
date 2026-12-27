'use client';
/**
 * Catálogo (HU-T03, #63; DF §4): cursos publicados visibles para la empresa del trabajador (catálogo
 * general + propios), con búsqueda sin mayúsculas ni tildes y filtro por categoría (GET /cursos).
 * «Inscribirme» en los no obligatorios sin matrícula (RN-PRO-10, #20, #154). Filtro por duración y
 * orden (Relevancia, Nombre A-Z, Obligatorios primero) en la pantalla (T-76 #421, `is.catalogo`).
 *
 * T-85 (#440; P-178 #433, puntos 8 y 9): sin búsqueda ni filtros, arriba van los «Recomendados para
 * tu puesto» (RN-RUT-05), con los datos de la misma respuesta de GET /cursos; y `?q=` de la URL es la
 * búsqueda que llega del buscador de la cabecera. T-109 (#515): los filtros en una línea y las
 * tarjetas compactas de Mis cursos (NOVIT, 22/12/2026).
 */
import { Alerta, Boton, Cargando, Etiqueta, Vacio } from '@novit/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import estilos from '../../../components/cursos.module.css';
import { useMarca, useTexto } from '../../../components/marca';
import filtros from '../../../components/filtros-cursos.module.css';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { IconoBuscar, SiluetaTarjetas, TarjetaCurso } from '../../../components/tarjeta-curso';
import tarjetas from '../../../components/tarjeta-curso.module.css';
import {
  accionMatricula,
  type Categoria,
  catalogo,
  type CursoCatalogo,
  duracion,
  inscribirme,
  MAXIMO_BUSQUEDA,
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
      {(perfil) => <Catalogo puesto={perfil.puesto ?? null} />}
    </PortalConSesion>
  );
}

/** Nivel del curso en minúsculas, para «Nivel básico». */
const NIVEL: Record<string, string> = {
  basico: 'básico',
  intermedio: 'intermedio',
  avanzado: 'avanzado',
};

/** Espera tras la última tecla antes de buscar. */
const PAUSA_BUSQUEDA_MS = 300;

function Catalogo({ puesto }: { puesto: string | null }) {
  const tx = useTexto();
  // Búsqueda de la cabecera (T-85 #440): llega en `?q=`.
  const qUrl = (useSearchParams().get('q') ?? '').trim().slice(0, MAXIMO_BUSQUEDA);
  const [qVista, setQVista] = useState(qUrl);
  const [busqueda, setBusqueda] = useState(qUrl);
  const [consulta, setConsulta] = useState(qUrl);
  const [categoria, setCategoria] = useState('');
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cursos, setCursos] = useState<CursoCatalogo[] | null>(null);
  const [recomendados, setRecomendados] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [inscribiendo, setInscribiendo] = useState<string | null>(null);
  const [duracionFiltro, setDuracionFiltro] = useState<FiltroDuracion>('');
  const [orden, setOrden] = useState<OrdenCatalogo>('relevancia');
  const deSalud = useMarca().tipo === 'iafas';
  const idBusqueda = useId();
  const idRecomendados = useId();
  const idDuracion = useId();
  const idOrden = useId();

  // Otra búsqueda de la cabecera con el catálogo ya abierto: busca en todos los cursos, sin filtros.
  if (qUrl !== qVista) {
    setQVista(qUrl);
    if (qUrl !== '') {
      setBusqueda(qUrl);
      setConsulta(qUrl);
      setCategoria('');
      setDuracionFiltro('');
    }
  }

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
      setRecomendados(r.datos.recomendados ?? []);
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

  // RN-RUT-05: en el orden de las rutas del puesto; con una búsqueda o un filtro no se muestran.
  const delPuesto = useMemo(() => {
    if (cursos === null || consulta !== '' || categoria !== '' || duracionFiltro !== '') return [];
    const porId = new Map(cursos.map((c) => [c.id, c]));
    return recomendados.flatMap((id) => porId.get(id) ?? []);
  }, [cursos, recomendados, consulta, categoria, duracionFiltro]);

  function alEscribir(texto: string) {
    setBusqueda(texto);
    // Lo escrito aquí reemplaza la búsqueda de la cabecera: la URL deja de llevarla y así la misma
    // búsqueda puede volver a llegar.
    if (window.location.search !== '') {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }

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

  const tarjeta = (c: CursoCatalogo, nivelTitulo: 2 | 3 = 2) => (
    <TarjetaCurso
      id={c.id}
      titulo={c.titulo}
      portada={c.portada_url}
      categoria={c.categoria.nombre}
      obligatorio={c.obligatorio}
      datos={[
        `${duracion(c.duracion_min)} · Nivel ${NIVEL[c.nivel] ?? c.nivel}`,
        // En un plan de salud todos los cursos son de su aseguradora: no se distingue.
        ...(deSalud ? [] : [c.propio ? tx('Curso de tu empresa') : 'Catálogo general']),
      ]}
      proximamente={c.estado === 'anunciado'}
      avance={c.mi_matricula?.avance_pct}
      estado={c.mi_matricula?.estado_visible.codigo}
      nivelTitulo={nivelTitulo}
      avisos={
        c.bloqueo.bloqueado && c.bloqueo.mensaje ? (
          <p className={tarjetas.bloqueo}>
            <span aria-hidden="true">🔒 </span>
            {c.bloqueo.mensaje}
          </p>
        ) : null
      }
    >
      <AccionCurso
        curso={c}
        inscribiendo={inscribiendo === c.id}
        onInscribirme={() => void alInscribirme(c)}
      />
    </TarjetaCurso>
  );

  return (
    <div className={filtros.pantalla}>
      <p className={estilos.introduccion}>
        {deSalud
          ? 'Cursos para ti y tu familia. Inscríbete en los que te interesen.'
          : tx('Cursos disponibles para tu empresa. Inscríbete en los que te interesen.')}
      </p>

      <div className={filtros.barra} role="search">
        <ul className={filtros.pestanas} aria-label="Categorías">
          {[{ id: '', nombre: 'Todas' }, ...categorias].map((c) => (
            <li key={c.id || 'todas'}>
              <button
                type="button"
                className={filtros.pestana}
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
        <div className={filtros.filtros}>
          <div className={filtros.busqueda}>
            <IconoBuscar />
            <label htmlFor={idBusqueda} className={filtros.oculto}>
              Buscar cursos
            </label>
            <input
              id={idBusqueda}
              type="search"
              value={busqueda}
              maxLength={MAXIMO_BUSQUEDA}
              onChange={(e) => {
                alEscribir(e.target.value);
              }}
              placeholder={deSalud ? 'Busca: presión, fiebre…' : tx('Curso o código (EPP, RCP…)')}
            />
          </div>
          <label htmlFor={idDuracion} className={filtros.oculto}>
            Duración
          </label>
          <select
            id={idDuracion}
            className={filtros.control}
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
          <label htmlFor={idOrden} className={filtros.oculto}>
            Ordenar por
          </label>
          <select
            id={idOrden}
            className={filtros.control}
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
          <Cargando texto="Cargando el catálogo…">
            <SiluetaTarjetas />
          </Cargando>
        )
      ) : (
        <>
          {delPuesto.length > 0 ? (
            <section className={estilos.recomendados} aria-labelledby={idRecomendados}>
              <div>
                <h2 id={idRecomendados} className={estilos.recomendadosTitulo}>
                  {deSalud ? 'Recomendados para ti' : tx('Recomendados para tu puesto')}
                </h2>
                {puesto && !deSalud ? (
                  <p className={estilos.introduccion}>
                    {tx('Cursos de las rutas de tu puesto: ')}
                    <strong>{puesto}</strong>.
                  </p>
                ) : null}
              </div>
              <ul
                className={tarjetas.grilla}
                aria-label={deSalud ? 'Recomendados para ti' : tx('Recomendados para tu puesto')}
              >
                {delPuesto.map((c) => (
                  <li key={c.id}>{tarjeta(c, 3)}</li>
                ))}
              </ul>
            </section>
          ) : null}
          <p className={estilos.conteo} role="status">
            <strong>{visibles.length}</strong>{' '}
            {visibles.length === 1 ? 'curso encontrado' : 'cursos encontrados'}
          </p>
          {visibles.length === 0 ? (
            <Vacio
              icono="lupa"
              texto={<strong>Sin resultados</strong>}
              detalle="Prueba con otra palabra o quita filtros."
            />
          ) : (
            <ul className={tarjetas.grilla} aria-label="Cursos del catálogo">
              {visibles.map((c) => (
                <li key={c.id}>{tarjeta(c)}</li>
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
  const t = useTexto();
  const m = curso.mi_matricula;
  // T-173 (#626): anunciado, sin contenido todavía; la ficha lo explica.
  if (curso.estado === 'anunciado') {
    return (
      <Link
        className={tarjetas.accion}
        href={`/cursos/${curso.id}`}
        aria-label={`Ver de qué trata: ${curso.titulo}`}
      >
        Ver de qué trata →
      </Link>
    );
  }
  if (curso.bloqueo.bloqueado && curso.bloqueo.mensaje) return null;
  if (m) {
    return (
      <>
        <Etiqueta tono={tonoEstado(m.estado_visible.codigo)}>{m.estado_visible.etiqueta}</Etiqueta>
        <Link
          className={tarjetas.accion}
          href={`/cursos/${curso.id}`}
          aria-label={`${accionMatricula(m)}: ${curso.titulo}`}
        >
          {accionMatricula(m)} →
        </Link>
      </>
    );
  }
  if (curso.puede_inscribirse) {
    return (
      <Boton
        variante="secundario"
        cargando={inscribiendo}
        onClick={onInscribirme}
        aria-label={`Inscribirme en ${curso.titulo}`}
      >
        Inscribirme
      </Boton>
    );
  }
  return (
    <>
      {curso.obligatorio ? (
        <span className={tarjetas.dato}>{t('Lo asigna tu empresa')}</span>
      ) : null}
      <Link
        className={tarjetas.accion}
        href={`/cursos/${curso.id}`}
        aria-label={`Ver curso: ${curso.titulo}`}
      >
        Ver curso →
      </Link>
    </>
  );
}
