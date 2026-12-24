'use client';
/**
 * Mis cursos (HU-T03, #63; DF §4): las matrículas del trabajador con su avance entero (RN-PRO-03),
 * el estado visible de RN-CER-07 (decisión #29) y la marca «Obligatorio» (#154). No muestra las
 * cerradas (#10). Etapa 2 (HU-T08 #70, P-96 #194): una tarjeta por curso, con «Por vencer» y la
 * fecha del certificado; la de recertificación lleva la acción de su matrícula. Búsqueda, categoría, obligatoriedad y pestañas por estado filtran en el navegador.
 * HU-T13 (#86, RN-PRO-07): sin conexión, solo los cursos descargados. T-85 (#440; P-178 #433,
 * punto 10): «⬇ Descargar obligatorios», en secuencia. T-90 (#466): «⬇ Descargar para ver offline»
 * pasó al detalle del curso y cada tarjeta se eleva y se resalta con el color de su estado al pasar
 * el mouse (el efecto de Logros y Certificados). T-109 (#515), opción A aprobada por NOVIT el
 * 22/12/2026: filtros en una línea, «Sin señal» como botón y tarjetas compactas con más datos.
 * T-133 (pedido de NOVIT del 24/12/2026): los cursos se agrupan por ruta; sin rutas, la lista de siempre.
 */
import { Alerta, Cargando, Vacio } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useId, useMemo, useState } from 'react';
import { useConexion } from '../../../components/conexion';
import { CursosDescargados, EstadoDescargas } from '../../../components/cursos-descargados';
import { DescargaObligatorios } from '../../../components/descarga-obligatorios';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import estilos from '../../../components/filtros-cursos.module.css';
import { IconoBuscar, SiluetaTarjetas } from '../../../components/tarjeta-curso';
import tarjetas from '../../../components/tarjeta-curso.module.css';
import { type CodigoEstadoVisible, type MiMatricula, misMatriculas } from '../../../lib/cursos';
import { cursosDescargados } from '../../../lib/descargas';
import { type MiRuta, misRutas } from '../../../lib/rutas';
import { agruparPorRuta, GruposPorRuta } from './grupos-por-ruta';
import { TarjetaMiCurso } from './tarjeta-mi-curso';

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

const enEstado = (lista: readonly MiMatricula[], id: (typeof PESTANAS)[number]['id']) =>
  lista.filter((m) => id === 'todos' || m.estado_visible.codigo === id);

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
  const [rutas, setRutas] = useState<MiRuta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState('');
  const [soloObligatorios, setSoloObligatorios] = useState(false);
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number]['id']>('todos');
  const idBusqueda = useId();
  const idCategoria = useId();
  // Se vuelve a leer lo descargado tras descargar los obligatorios.
  const [, setVersionDescargas] = useState(0);
  const descargados = cursosDescargados(usuarioId);
  const alCambiarDescargas = () => {
    setVersionDescargas((v) => v + 1);
  };

  useEffect(() => {
    let vigente = true;
    // Llegan juntas para que las tarjetas no cambien de lugar; si fallan las rutas, van sin agrupar.
    void Promise.all([misMatriculas(), misRutas()]).then(([r, deRutas]) => {
      if (!vigente) return;
      if (deRutas.ok) setRutas(deRutas.datos.datos);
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

  const visibles = enEstado(filtrados, pestana);
  // Los estados sin ningún curso no se muestran; con una búsqueda, los demás no cambian de lugar.
  const pestanas = PESTANAS.filter(
    (p) => p.id === 'todos' || enEstado(datos ?? [], p.id).length > 0,
  );

  if (error) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando tus cursos…">
        <SiluetaTarjetas />
      </Cargando>
    );
  }
  if (datos.length === 0) {
    return (
      <Vacio
        icono="cursos"
        texto="Aún no tienes cursos."
        detalle={
          <>
            Revisa el <Link href="/catalogo">catálogo</Link> para inscribirte.
          </>
        }
      />
    );
  }

  return (
    <div className={estilos.pantalla}>
      <EstadoDescargas cursos={descargados} />
      <div className={estilos.barra}>
        <ul className={estilos.pestanas} aria-label="Estado de los cursos">
          {pestanas.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={estilos.pestana}
                aria-pressed={pestana === p.id}
                onClick={() => {
                  setPestana(p.id);
                }}
              >
                {p.etiqueta}
                <span className={estilos.oculto}> · </span>
                <span className={estilos.cantidad}>{enEstado(filtrados, p.id).length}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className={estilos.filtros}>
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
            className={estilos.control}
            value={categoria}
            onChange={(e) => {
              setCategoria(e.target.value);
            }}
          >
            <option value="">Categoría</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={estilos.control}
            aria-pressed={soloObligatorios}
            onClick={() => {
              setSoloObligatorios((v) => !v);
            }}
          >
            Solo obligatorios
          </button>
          <DescargaObligatorios
            usuarioId={usuarioId}
            matriculas={datos}
            descargados={descargados}
            onCambio={alCambiarDescargas}
          />
        </div>
      </div>

      <p className={estilos.oculto} role="status">
        {visibles.length === 1 ? '1 curso' : `${visibles.length} cursos`}
      </p>

      {visibles.length === 0 ? (
        <Vacio
          icono="lupa"
          texto={<strong>Sin resultados</strong>}
          detalle="Prueba con otra palabra o quita filtros."
        />
      ) : rutas.length > 0 ? (
        <GruposPorRuta grupos={agruparPorRuta(visibles, rutas)} />
      ) : (
        <ul className={tarjetas.grilla} aria-label="Mis cursos">
          {visibles.map((m) => (
            <li key={m.id}>
              <TarjetaMiCurso matricula={m} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
