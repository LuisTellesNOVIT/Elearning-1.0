'use client';
/**
 * Mis cursos (HU-T03, #63; DF §4): las matrículas del trabajador con su avance entero (RN-PRO-03),
 * el estado visible de RN-CER-07 (decisión #29) y la marca «Obligatorio» (#154). No muestra las
 * cerradas (#10). Etapa 2 (HU-T08 #70, P-96 #194): una tarjeta por curso, con «Por vencer» y la
 * fecha del certificado; la de recertificación lleva la acción de su matrícula. Búsqueda, categoría, obligatoriedad y pestañas por estado filtran en el navegador.
 * HU-T13 (#86, RN-PRO-07): «⬇ Descargar para ver offline» en cada tarjeta y, sin conexión, solo los
 * cursos descargados. T-85 (#440; P-178 #433, punto 10): «⬇ Descargar obligatorios», en secuencia.
 */
import { Alerta, BarraProgreso, Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useId, useMemo, useState } from 'react';
import estilos from '../../../components/cursos.module.css';
import { useConexion } from '../../../components/conexion';
import { CursosDescargados, EstadoDescargas } from '../../../components/cursos-descargados';
import { DescargaCurso } from '../../../components/descarga-curso';
import { DescargaObligatorios } from '../../../components/descarga-obligatorios';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { IconoBuscar, TarjetaCurso } from '../../../components/tarjeta-curso';
import {
  accionMatricula,
  type CodigoEstadoVisible,
  duracion,
  etiquetaTarjeta,
  fechaCorta,
  fechaLima,
  type MiMatricula,
  misMatriculas,
  tonoEstado,
} from '../../../lib/cursos';
import { cursosDescargados } from '../../../lib/descargas';

const PESTANAS: { id: 'todos' | CodigoEstadoVisible; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' },
  { id: 'en_curso', etiqueta: 'En curso' },
  { id: 'no_iniciado', etiqueta: 'No iniciado' },
  { id: 'desaprobado', etiqueta: 'Desaprobado' },
  { id: 'aprobado', etiqueta: 'Aprobado' },
  { id: 'por_vencer', etiqueta: 'Por vencer' },
  { id: 'vencido', etiqueta: 'Vencido' },
];

const sinTildes = (t: string) =>
  t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function PantallaMisCursos() {
  return (
    <PortalConSesion portal="trabajador" titulo="Mis cursos">
      {(perfil) => <MisCursosSegunConexion usuarioId={perfil.id} />}
    </PortalConSesion>
  );
}

function MisCursosSegunConexion({ usuarioId }: { usuarioId: string }) {
  const { soloDescargas } = useConexion();
  return soloDescargas ? (
    <CursosDescargados usuarioId={usuarioId} />
  ) : (
    <MisCursos usuarioId={usuarioId} />
  );
}

function MisCursos({ usuarioId }: { usuarioId: string }) {
  const [datos, setDatos] = useState<MiMatricula[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState('');
  const [soloObligatorios, setSoloObligatorios] = useState(false);
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number]['id']>('todos');
  const idBusqueda = useId();
  const idCategoria = useId();
  const idObligatorios = useId();
  // Se vuelve a leer lo descargado tras descargar o quitar un curso.
  const [, setVersionDescargas] = useState(0);
  const descargados = cursosDescargados(usuarioId);
  const alCambiarDescargas = () => {
    setVersionDescargas((v) => v + 1);
  };
  const [descargandoObligatorios, setDescargandoObligatorios] = useState(false);

  useEffect(() => {
    let vigente = true;
    void misMatriculas().then((r) => {
      if (!vigente) return;
      if (r.ok) setDatos(r.datos.datos);
      else setError(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, []);

  const categorias = useMemo(() => {
    const mapa = new Map((datos ?? []).map((m) => [m.curso.categoria.id, m.curso.categoria]));
    return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [datos]);

  // Búsqueda, categoría y obligatoriedad; las pestañas cuentan sobre este resultado.
  const filtrados = useMemo(() => {
    const q = sinTildes(busqueda);
    return (datos ?? []).filter(
      (m) =>
        (q === '' || sinTildes(`${m.curso.titulo} ${m.curso.codigo}`).includes(q)) &&
        (categoria === '' || m.curso.categoria.id === categoria) &&
        (!soloObligatorios || m.obligatorio),
    );
  }, [datos, busqueda, categoria, soloObligatorios]);

  const visibles = filtrados.filter(
    (m) => pestana === 'todos' || m.estado_visible.codigo === pestana,
  );

  if (error) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <p role="status" aria-busy="true">
        Cargando tus cursos…
      </p>
    );
  }
  if (datos.length === 0) {
    return (
      <div className={estilos.vacio}>
        <p className={estilos.vacioTitulo}>Aún no tienes cursos.</p>
        <p>
          Revisa el <Link href="/catalogo">catálogo</Link> para inscribirte.
        </p>
      </div>
    );
  }

  return (
    <div className={estilos.pantalla}>
      <EstadoDescargas cursos={descargados} />
      <div className={estilos.filtrosFila}>
        <div className={estilos.busqueda}>
          <IconoBuscar />
          <label htmlFor={idBusqueda} className={estilos.oculto}>
            Buscar en mis cursos
          </label>
          <input
            id={idBusqueda}
            type="search"
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
            }}
            placeholder="Buscar en mis cursos…"
          />
        </div>
        <label htmlFor={idCategoria} className={estilos.oculto}>
          Categoría
        </label>
        <select
          id={idCategoria}
          className={estilos.selector}
          value={categoria}
          onChange={(e) => {
            setCategoria(e.target.value);
          }}
        >
          <option value="">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <label htmlFor={idObligatorios} className={estilos.oculto}>
          Obligatoriedad
        </label>
        <select
          id={idObligatorios}
          className={estilos.selector}
          value={soloObligatorios ? 'si' : ''}
          onChange={(e) => {
            setSoloObligatorios(e.target.value === 'si');
          }}
        >
          <option value="">Obligatorios y opcionales</option>
          <option value="si">Solo obligatorios</option>
        </select>
      </div>

      <ul className={estilos.pestanas} aria-label="Estado de los cursos">
        {PESTANAS.map((p) => {
          const n =
            p.id === 'todos'
              ? filtrados.length
              : filtrados.filter((m) => m.estado_visible.codigo === p.id).length;
          return (
            <li key={p.id}>
              <button
                type="button"
                className={estilos.pestana}
                aria-pressed={pestana === p.id}
                onClick={() => {
                  setPestana(p.id);
                }}
              >
                {p.etiqueta} · {n}
              </button>
            </li>
          );
        })}
      </ul>

      <DescargaObligatorios
        usuarioId={usuarioId}
        matriculas={datos}
        descargados={descargados}
        onEnMarcha={setDescargandoObligatorios}
        onCambio={alCambiarDescargas}
      />

      <p className={estilos.oculto} role="status">
        {visibles.length === 1 ? '1 curso' : `${visibles.length} cursos`}
      </p>

      {visibles.length === 0 ? (
        <div className={estilos.vacio}>
          <p className={estilos.vacioTitulo}>Sin resultados</p>
          <p>Prueba con otra palabra o quita filtros.</p>
        </div>
      ) : (
        <ul className={estilos.grilla} aria-label="Mis cursos">
          {visibles.map((m) => (
            <li key={m.id}>
              <TarjetaCurso
                id={m.curso.id}
                titulo={m.curso.titulo}
                portada={m.curso.portada_url}
                categoria={m.curso.categoria.nombre}
                obligatorio={m.obligatorio}
                meta={metaDe(m)}
              >
                <BarraProgreso valor={m.avance_pct} etiqueta={`Avance de ${m.curso.titulo}`} />
                <div className={estilos.pieFila}>
                  <Etiqueta tono={tonoEstado(m.estado_visible.codigo)}>
                    {etiquetaTarjeta(m)}
                    {m.estado_visible.codigo === 'aprobado' && m.nota_final !== null
                      ? ` · Nota ${m.nota_final.toFixed(1)}`
                      : ''}
                  </Etiqueta>
                  <Link
                    className={estilos.accion}
                    href={`/cursos/${m.curso.id}`}
                    aria-label={`${accionMatricula(m)}: ${m.curso.titulo}`}
                  >
                    {accionMatricula(m)} →
                  </Link>
                </div>
                {m.bloqueo.bloqueado ? (
                  <p className={estilos.bloqueo}>
                    <span aria-hidden="true">🔒 </span>
                    {m.bloqueo.mensaje}
                  </p>
                ) : null}
                {m.puede_rendir_desde ? (
                  <p className={estilos.aviso}>
                    Puede volver a rendir el {fechaLima(m.puede_rendir_desde)}
                  </p>
                ) : null}
                <DescargaCurso
                  usuarioId={usuarioId}
                  cursoId={m.curso.id}
                  titulo={m.curso.titulo}
                  // RN-PRO-07: con la matrícula vencida ya no se descarga.
                  descargables={m.estado === 'vencido' ? 0 : m.curso.lecciones_descargables}
                  descargado={descargados.find((d) => d.curso_id === m.curso.id) ?? null}
                  ocupado={descargandoObligatorios}
                  onCambio={alCambiarDescargas}
                />
              </TarjetaCurso>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function metaDe(m: MiMatricula): string {
  const partes = [duracion(m.curso.duracion_min)];
  if (m.fecha_limite) partes.push(`fecha límite ${fechaCorta(m.fecha_limite)}`);
  return partes.join(' · ');
}
