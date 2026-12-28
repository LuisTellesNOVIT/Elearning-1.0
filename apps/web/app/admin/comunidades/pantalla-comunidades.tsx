'use client';
/**
 * Portal de administración › Comunidades (T-50 #361, P-166 #351 punto 11; HU-T09 #87; 07 §11).
 *
 * - Admin de empresa (comunidad.gestionar): pestaña «Comunidades» con las activas y las archivadas,
 *   su tipo, miembros, preguntas sin responder y el % de lectura del último anuncio con confirmación
 *   (RN-COM-06); «+ Nueva comunidad» crea una de tema, sede o curso (RN-COM-09). «Gestionar» abre el
 *   detalle con edición, archivado, miembros, moderadores y anuncios.
 * - Pestaña «Contenido reportado»: la cola de moderación (RN-COM-07). El supervisor (comunidad.moderar
 *   en su sede, P-158 #322) ve solo esta cola.
 */
import {
  Alerta,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  Casilla,
  Etiqueta,
  Pestanas,
  Silueta,
} from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import {
  anunciosDe,
  type Comunidad,
  crearComunidad,
  type CursoPublicado,
  cursosPublicados,
  detalleTipo,
  ErrorApi,
  type EstadoComunidad,
  listarComunidades,
  sedesDeLaEmpresa,
  type TipoComunidad,
  ultimoAnuncio,
} from './api';
import { ColaModeracion } from './cola-moderacion';
import estilos from './comunidades.module.css';
import tabla from '../comun/tabla.module.css';
import { plural } from './formato';
import { useTexto } from '../../../components/marca';

export function PantallaComunidadesAdmin() {
  return (
    <PortalConSesion portal="admin" titulo="Comunidades">
      {(perfil) => <ContenidoComunidades perfil={perfil} />}
    </PortalConSesion>
  );
}

function ContenidoComunidades({ perfil }: { perfil: Perfil }) {
  const tx = useTexto();
  const gestiona = perfil.permisos.includes('comunidad.gestionar');
  if (!gestiona) {
    return (
      <div className={estilos.pantalla}>
        <p className={estilos.intro}>
          {tx('Revisa el contenido reportado en las comunidades de las sedes que supervisas.')}
        </p>
        <ColaModeracion />
      </div>
    );
  }
  return (
    <div className={estilos.pantalla}>
      <p className={estilos.intro}>
        {tx(
          'Crea las comunidades de tu empresa, elige quién participa en las cerradas, nombra a sus moderadores y revisa lo que los trabajadores reportan.',
        )}
      </p>
      <Pestanas
        etiqueta="Secciones de comunidades"
        pestanas={[
          { id: 'comunidades', etiqueta: 'Comunidades', contenido: <ListaComunidades /> },
          { id: 'reportes', etiqueta: 'Contenido reportado', contenido: <ColaModeracion /> },
        ]}
      />
    </div>
  );
}

type Lectura = { porcentaje: number; lecturas: number; miembros: number } | null;

function ListaComunidades() {
  const tx = useTexto();
  const [estado, setEstado] = useState<EstadoComunidad>('activa');
  const [lista, setLista] = useState<Comunidad[] | null>(null);
  const [lecturas, setLecturas] = useState<Record<string, Lectura>>({});
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const consulta = useRef(0);
  // WCAG 2.4.3 (T-52 #366, B3): al cerrar el formulario el foco vuelve a «+ Nueva comunidad».
  const devolverFoco = useRef(false);

  useEffect(() => {
    if (!creando && devolverFoco.current) {
      devolverFoco.current = false;
      document.getElementById(ID_BOTON_NUEVA)?.focus();
    }
  }, [creando]);

  const cargar = useCallback(async (e: EstadoComunidad) => {
    const n = ++consulta.current;
    try {
      const r = await listarComunidades(e);
      if (n !== consulta.current) return;
      setLista(r.datos);
      setError(null);
      // RN-COM-06: % de lectura del último anuncio con confirmación de cada comunidad.
      const pares = await Promise.all(
        r.datos.map(async (c) => {
          try {
            return [c.id, ultimoAnuncio((await anunciosDe(c.id, 10)).datos)] as const;
          } catch {
            return [c.id, null] as const;
          }
        }),
      );
      if (n !== consulta.current) return;
      setLecturas(Object.fromEntries(pares));
    } catch (err) {
      if (n !== consulta.current) return;
      setError(err instanceof ErrorApi ? err.message : 'No pudimos cargar las comunidades.');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(estado), 0);
    return () => {
      window.clearTimeout(t);
    };
  }, [cargar, estado]);

  return (
    <div className={estilos.pantalla}>
      {creando ? (
        <FormularioNueva
          alCancelar={() => {
            devolverFoco.current = true;
            setCreando(false);
          }}
        />
      ) : null}
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <section className={estilos.tarjetaTabla} aria-label={tx('Comunidades de la empresa')}>
        <div className={estilos.barraTabla}>
          <div className={estilos.chips} role="group" aria-label="Estado de las comunidades">
            {(['activa', 'archivada'] as const).map((e) => (
              <button
                key={e}
                type="button"
                className={estilos.chip}
                aria-pressed={estado === e}
                onClick={() => {
                  setLista(null);
                  setEstado(e);
                }}
              >
                {e === 'activa' ? 'Activas' : 'Archivadas'}
              </button>
            ))}
          </div>
          {creando ? null : (
            <Boton
              id={ID_BOTON_NUEVA}
              onClick={() => {
                setCreando(true);
              }}
            >
              + Nueva comunidad
            </Boton>
          )}
        </div>
        {lista === null && error === null ? (
          <Cargando texto="Cargando comunidades…">
            <Silueta forma="bloque" alto={56} />
            <Silueta lineas={3} />
          </Cargando>
        ) : lista === null ? null : lista.length === 0 ? (
          <p className={estilos.vacio}>
            {estado === 'activa'
              ? 'Aún no hay comunidades. Crea la primera con «+ Nueva comunidad».'
              : 'No hay comunidades archivadas.'}
          </p>
        ) : (
          <div className={`fs-tabla-contenedor ${tabla.interior}`}>
            <table className="fs-tabla">
              <caption className={estilos.oculto}>
                Comunidades {estado === 'activa' ? 'activas' : 'archivadas'} ({lista.length})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Comunidad</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Miembros</th>
                  <th scope="col">Sin responder</th>
                  <th scope="col">Lectura del último anuncio</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className={estilos.oculto}>Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => {
                  const lectura = lecturas[c.id];
                  return (
                    <tr key={c.id} data-comunidad={c.nombre}>
                      <td data-etiqueta="Comunidad">
                        <strong>{c.nombre}</strong>
                        {c.descripcion ? (
                          <span className={estilos.secundario}>{c.descripcion}</span>
                        ) : null}
                      </td>
                      <td data-etiqueta="Tipo">{detalleTipo(c)}</td>
                      <td data-etiqueta="Miembros">{c.miembros}</td>
                      <td data-etiqueta="Sin responder">{c.sin_responder}</td>
                      <td data-etiqueta="Lectura del último anuncio">
                        {lectura === undefined ? (
                          '…'
                        ) : lectura === null ? (
                          <span className={estilos.secundario}>Sin anuncios con confirmación</span>
                        ) : (
                          <>
                            <strong>{lectura.porcentaje} %</strong>
                            <span className={estilos.secundario}>
                              {lectura.lecturas} de{' '}
                              {plural(lectura.miembros, 'miembro', 'miembros')}
                            </span>
                          </>
                        )}
                      </td>
                      <td data-etiqueta="Estado">
                        <Etiqueta tono={c.estado === 'activa' ? 'exito' : 'neutro'}>
                          {c.estado === 'activa' ? 'Activa' : 'Archivada'}
                        </Etiqueta>
                      </td>
                      <td>
                        <Link
                          href={`/admin/comunidades/${c.id}`}
                          className={estilos.enlace}
                          aria-label={`Gestionar ${c.nombre}`}
                        >
                          Gestionar
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

const TIPOS: { valor: TipoComunidad; etiqueta: string }[] = [
  { valor: 'tema', etiqueta: 'Tema' },
  { valor: 'sede', etiqueta: 'Sede' },
  { valor: 'curso', etiqueta: 'Curso' },
];

const ID_BOTON_NUEVA = 'boton-nueva-comunidad';
const ID_NOMBRE_NUEVA = 'nombre-nueva-comunidad';

/**
 * «+ Nueva comunidad» (POST /comunidades, RN-COM-09). Al crearla abre su detalle.
 * Al abrirse, el foco pasa al campo «Nombre» (WCAG 2.4.3, T-52 #366).
 */
function FormularioNueva({ alCancelar }: { alCancelar: () => void }) {
  const tx = useTexto();
  const router = useRouter();
  const [nombre, setNombre] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [tipo, setTipo] = useState<TipoComunidad>('tema');
  const [abierta, setAbierta] = useState(true);
  const [sedeId, setSedeId] = useState('');
  const [cursoId, setCursoId] = useState('');
  const [sedes, setSedes] = useState<{ id: string; nombre: string }[] | null>(null);
  const [cursos, setCursos] = useState<CursoPublicado[] | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    document.getElementById(ID_NOMBRE_NUEVA)?.focus();
  }, []);

  useEffect(() => {
    if (tipo === 'sede' && sedes === null) {
      sedesDeLaEmpresa()
        .then((s) => {
          setSedes(s.filter((x) => x.activa));
        })
        .catch((e: unknown) => {
          setSedes([]);
          if (e instanceof ErrorApi) setError(e);
        });
    }
    if (tipo === 'curso' && cursos === null) {
      cursosPublicados()
        .then(setCursos)
        .catch((e: unknown) => {
          setCursos([]);
          if (e instanceof ErrorApi) setError(e);
        });
    }
  }, [tipo, sedes, cursos]);

  async function enviar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    try {
      const c = await crearComunidad({
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || null,
        tipo,
        ...(tipo === 'sede' && sedeId ? { sede_id: sedeId } : {}),
        ...(tipo === 'curso' && cursoId ? { curso_id: cursoId } : {}),
        ...(tipo === 'tema' ? { abierta } : {}),
      });
      router.push(`/admin/comunidades/${c.id}`);
    } catch (err) {
      setError(
        err instanceof ErrorApi
          ? err
          : new ErrorApi(0, 'ERROR', 'No pudimos crear la comunidad. Inténtalo de nuevo.'),
      );
      setGuardando(false);
    }
  }

  const sinCampo = error !== null && error.campos.length === 0;
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-nueva-comunidad">
      <h2 id="titulo-nueva-comunidad" className={estilos.tituloSeccion}>
        Nueva comunidad
      </h2>
      {sinCampo ? <Alerta tono="error">{error.message}</Alerta> : null}
      <form className={estilos.formulario} onSubmit={(e) => void enviar(e)} noValidate>
        <CampoTexto
          id={ID_NOMBRE_NUEVA}
          etiqueta="Nombre"
          required
          maxLength={80}
          value={nombre}
          error={error?.campo('nombre') ?? undefined}
          onChange={(e) => {
            setNombre(e.target.value);
          }}
        />
        <div className={estilos.campoArea}>
          <label htmlFor="descripcion-nueva-comunidad">Descripción (opcional)</label>
          <textarea
            id="descripcion-nueva-comunidad"
            className={`fs-campo__control ${estilos.textarea}`}
            maxLength={300}
            value={descripcion}
            onChange={(e) => {
              setDescripcion(e.target.value);
            }}
          />
          {error?.campo('descripcion') ? (
            <p className="fs-campo__error">{error.campo('descripcion')}</p>
          ) : null}
        </div>
        <CampoSeleccion
          etiqueta="Tipo"
          required
          opciones={TIPOS.map((x) => ({ ...x, etiqueta: tx(x.etiqueta) }))}
          value={tipo}
          ayuda={
            tipo === 'tema'
              ? tx(
                  'Comunidad por tema: abierta a toda la empresa o cerrada con los miembros que elijas.',
                )
              : tipo === 'sede'
                ? tx(
                    'Sus miembros son los usuarios activos de la sede; el supervisor de la sede la modera.',
                  )
                : 'Sus miembros son quienes tienen una matrícula no cerrada en el curso.'
          }
          error={error?.campo('tipo') ?? undefined}
          onChange={(e) => {
            setTipo(e.target.value as TipoComunidad);
          }}
        />
        {tipo === 'tema' ? (
          <Casilla
            etiqueta={tx('Abierta: todos los usuarios activos de la empresa son miembros')}
            checked={abierta}
            onChange={(e) => {
              setAbierta(e.target.checked);
            }}
          />
        ) : null}
        {tipo === 'sede' ? (
          <CampoSeleccion
            etiqueta={tx('Sede')}
            required
            marcador={sedes === null ? tx('Cargando sedes…') : tx('Elige una sede')}
            opciones={(sedes ?? []).map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
            value={sedeId}
            error={error?.campo('sede_id') ?? undefined}
            onChange={(e) => {
              setSedeId(e.target.value);
            }}
          />
        ) : null}
        {tipo === 'curso' ? (
          <CampoSeleccion
            etiqueta="Curso"
            required
            marcador={cursos === null ? 'Cargando cursos…' : 'Elige un curso publicado'}
            opciones={(cursos ?? []).map((c) => ({
              valor: c.id,
              etiqueta: `${c.titulo} (${c.codigo})`,
            }))}
            value={cursoId}
            error={error?.campo('curso_id') ?? undefined}
            onChange={(e) => {
              setCursoId(e.target.value);
            }}
          />
        ) : null}
        <div className={estilos.botones}>
          <Boton type="submit" cargando={guardando}>
            Crear comunidad
          </Boton>
          <Boton type="button" variante="secundario" onClick={alCancelar}>
            Cancelar
          </Boton>
        </div>
      </form>
    </section>
  );
}
