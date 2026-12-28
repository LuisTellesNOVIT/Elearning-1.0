'use client';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Casilla, Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useCallback, useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import {
  type Categoria,
  type CursoDeEmpresa,
  enviarJson,
  ErrorApi,
  ESTADOS,
  opcionesDeEstado,
  NIVELES,
  type NivelCurso,
  pedir,
} from './api';
import estilos from './cursos.module.css';
import tabla from '../comun/tabla.module.css';
import { useRutasEditor } from './rutas-editor';
import { useMarca, useTexto } from '../../../components/marca';

const OPCIONES_NIVEL = (Object.keys(NIVELES) as NivelCurso[]).map((n) => ({
  valor: n,
  etiqueta: NIVELES[n],
}));

/** Portal de administración › Cursos (HU-A03, #67): lista con búsqueda y estado, y «+ Crear curso». */
export function PantallaCursos() {
  return (
    <PortalConSesion portal="admin" titulo="Cursos">
      {() => <ListaCursos />}
    </PortalConSesion>
  );
}

function ListaCursos() {
  const deSalud = useMarca().tipo === 'iafas';
  const [filtros, setFiltros] = useState({ q: '', estado: '' });
  const [cursos, setCursos] = useState<CursoDeEmpresa[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);

  const cargar = useCallback(async () => {
    const parametros = new URLSearchParams();
    if (filtros.q.trim() !== '') parametros.set('q', filtros.q.trim());
    if (filtros.estado !== '') parametros.set('estado', filtros.estado);
    try {
      setCursos(await pedir<CursoDeEmpresa[]>(`/gestion/cursos?${parametros.toString()}`));
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los cursos.');
    }
  }, [filtros]);

  useEffect(() => {
    const temporizador = setTimeout(() => {
      void cargar();
    }, 250);
    return () => {
      clearTimeout(temporizador);
    };
  }, [cargar]);

  if (creando) {
    return (
      <FormularioCurso
        alCancelar={() => {
          setCreando(false);
        }}
      />
    );
  }

  return (
    <div className={estilos.pantalla}>
      <div className={estilos.barra}>
        <CampoTexto
          type="search"
          etiqueta="Buscar"
          placeholder="Buscar cursos…"
          value={filtros.q}
          onChange={(evento) => {
            setFiltros((f) => ({ ...f, q: evento.target.value }));
          }}
        />
        <CampoSeleccion
          etiqueta="Estado"
          marcador="Todos los estados"
          opciones={opcionesDeEstado(deSalud)}
          value={filtros.estado}
          onChange={(evento) => {
            setFiltros((f) => ({ ...f, estado: evento.target.value }));
          }}
        />
        <div className={estilos.barraBotones}>
          <Boton
            onClick={() => {
              setCreando(true);
            }}
          >
            + Crear curso
          </Boton>
        </div>
      </div>

      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
      {cursos !== null && cursos.length === 0 ? (
        <p className={estilos.vacio}>No hay cursos con estos filtros.</p>
      ) : null}

      {cursos !== null && cursos.length > 0 ? (
        <div className={`fs-tabla-contenedor ${tabla.tarjeta}`}>
          <table className="fs-tabla">
            <caption className={estilos.oculto}>Cursos</caption>
            <thead>
              <tr>
                <th scope="col">Curso</th>
                <th scope="col">Categoría</th>
                <th scope="col">Matriculados</th>
                <th scope="col">Finalización</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className={estilos.oculto}>Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {cursos.map((c) => (
                <tr key={c.id}>
                  <td data-etiqueta="Curso">
                    <div className={estilos.cursoCelda}>
                      {c.portada !== null ? (
                        // eslint-disable-next-line @next/next/no-img-element -- URL firmada del almacenamiento.
                        <img className={estilos.miniatura} src={c.portada} alt="" />
                      ) : (
                        <span className={estilos.miniatura} aria-hidden="true" />
                      )}
                      <span>
                        <span className={estilos.cursoTitulo}>{c.titulo}</span>
                        <span className={estilos.cursoDetalle}>
                          {c.codigo}
                          {c.empresa_id === null ? ' · Catálogo general' : ''}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td data-etiqueta="Categoría">{c.categoria.nombre}</td>
                  <td data-etiqueta="Matriculados">
                    {c.matriculados === null || c.matriculados === 0
                      ? '—'
                      : c.matriculados.toLocaleString('es-PE')}
                  </td>
                  <td data-etiqueta="Finalización">
                    {c.finalizacion_pct === null ? '—' : `${String(c.finalizacion_pct)}%`}
                  </td>
                  <td data-etiqueta="Estado">
                    <Etiqueta tono={ESTADOS[c.estado].tono}>{ESTADOS[c.estado].etiqueta}</Etiqueta>
                  </td>
                  <td>
                    <Link href={`/admin/cursos/${c.id}`} className={estilos.enlace}>
                      {c.editable ? 'Editar' : 'Ver'}
                      <span className={estilos.oculto}> {c.titulo}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Alta del curso en borrador con su código (RN-CUR-01, RN-CUR-08). En la consola el superadmin lo
 * crea sin empresa: queda en el catálogo general (HU-S02, #91).
 */
export function FormularioCurso({ alCancelar }: { alCancelar: () => void }) {
  const tx = useTexto();
  const router = useRouter();
  const rutas = useRutasEditor();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [datos, setDatos] = useState({
    codigo: '',
    titulo: '',
    categoria_id: '',
    nivel: 'basico',
    descripcion: '',
    obligatorio: false,
    alto_riesgo: false,
  });
  const [error, setError] = useState<ErrorApi | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    pedir<Categoria[]>('/gestion/categorias')
      .then(setCategorias)
      .catch(() => {
        setCategorias([]);
      });
  }, []);

  async function crear(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const curso = await pedir<{ id: string }>(
        '/cursos',
        enviarJson('POST', { ...datos, codigo: datos.codigo.trim().toUpperCase() }),
      );
      router.push(rutas.curso(curso.id));
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No se pudo crear el curso.'));
      setEnviando(false);
    }
  }

  const general = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <form className={estilos.formulario} onSubmit={(e) => void crear(e)} noValidate>
      <h2 className={estilos.subtitulo}>Nuevo curso</h2>
      {general !== null ? (
        <Alerta tono="error" role="alert">
          {general}
        </Alerta>
      ) : null}
      <div className={estilos.rejilla}>
        <CampoTexto
          etiqueta="Título"
          required
          maxLength={120}
          value={datos.titulo}
          error={error?.campo('titulo')}
          onChange={(e) => {
            setDatos({ ...datos, titulo: e.target.value });
          }}
        />
        <CampoTexto
          etiqueta="Código"
          required
          maxLength={6}
          ayuda="De 2 a 6 letras mayúsculas o números. Va en el número de certificado."
          value={datos.codigo}
          error={error?.campo('codigo')}
          onChange={(e) => {
            setDatos({ ...datos, codigo: e.target.value.toUpperCase() });
          }}
        />
        <CampoSeleccion
          etiqueta="Categoría"
          required
          marcador="Seleccionar"
          opciones={categorias.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
          value={datos.categoria_id}
          error={error?.campo('categoria_id')}
          onChange={(e) => {
            setDatos({ ...datos, categoria_id: e.target.value });
          }}
        />
        <CampoSeleccion
          etiqueta="Nivel"
          opciones={OPCIONES_NIVEL}
          value={datos.nivel}
          onChange={(e) => {
            setDatos({ ...datos, nivel: e.target.value });
          }}
        />
      </div>
      <Casilla
        etiqueta="Curso obligatorio"
        checked={datos.obligatorio}
        onChange={(e) => {
          setDatos({ ...datos, obligatorio: e.target.checked });
        }}
      />
      <Casilla
        etiqueta={tx('Para puestos de alto riesgo')}
        checked={datos.alto_riesgo}
        onChange={(e) => {
          setDatos({ ...datos, alto_riesgo: e.target.checked });
        }}
      />
      <div className={estilos.acciones}>
        <Boton type="submit" cargando={enviando}>
          Crear curso
        </Boton>
        <Boton type="button" variante="secundario" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
