'use client';
/**
 * Reproductor de lecciones (HU-T05, #65): el contenido según el tipo, el temario con mi avance
 * («Completada», decisión #18), anterior y siguiente, materiales y notas personales. El avance se
 * guarda solo (RN-PRO-02, RN-PRO-06); «Marcar como completada» aparece solo en las de enlace.
 *
 * HU-T13 (#86, RN-PRO-07): sin conexión abre la lección descargada desde el celular y guarda el
 * avance para enviarlo al volver la señal; las no descargadas (SCORM, enlace o sin permite_offline)
 * y las notas dicen «Necesitas conexión».
 *
 * T-74 (#419): «💬 Preguntar en la comunidad» abre la comunidad del curso, si tiene una; y al llegar
 * al 100 % aparece «Rendir evaluación →» (RN-PRO-05).
 *
 * T-84 (#439): pestañas «📝 Mis notas» y «📋 Historial» (mis preguntas del curso, P-178 #433).
 */
import { MENSAJES_DESCARGA } from '@novit/reglas';
import { Alerta, BarraProgreso, Cargando, Pestanas, Silueta } from '@novit/ui';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import estilos from './reproductor.module.css';
import { CasoPractico } from './caso-practico';
import { LeccionEnlace, LeccionTexto, MaterialesLeccion } from './contenidos';
import { HistorialPreguntas } from './historial-preguntas';
import { NotasLeccion } from './notas-leccion';
import { type ControlVideo, ReproductorVideo } from './reproductor-video';
import { VisorPdf } from './visor-pdf';
import { EtiquetaClase, FichaClase, NumeroPaso } from '../../../../../../components/clase-leccion';
import {
  claseLeccion,
  ejercicioDe,
  esMuestra,
  pasosDelCurso,
  tituloLimpio,
} from '../../../../../../lib/clase-leccion';
import { VisorScorm } from '../../../../../../components/visor-scorm';
import { NecesitasConexion, useConexion } from '../../../../../../components/conexion';
import { type Perfil, PortalConSesion } from '../../../../../../components/portal-con-sesion';
import {
  cursoDescargado,
  detalleDescargado,
  leccionDescargada,
} from '../../../../../../lib/descargas';
import {
  type CursoDetalle,
  detalleCurso,
  duracion,
  rutaLeccion,
} from '../../../../../../lib/cursos';
import {
  type Comunidad,
  comunidadDelCurso,
  enlaceComunidad,
  misComunidades,
} from '../../../../../../lib/comunidades';
import {
  type AvanceEnviado,
  enviarPendientes,
  guardarAvance,
  hayPendientes,
  type ProgresoLeccion,
  type Reproducir,
  reproducir,
} from '../../../../../../lib/reproductor';

// Se carga solo en las lecciones de ejercicio (T-152 #587): no pesa en las demás.
const Ejercicio = dynamic(() => import('./ejercicios').then((m) => m.Ejercicio), {
  loading: () => <Silueta forma="bloque" className={estilos.siluetaVideo} />,
});

type EstadoGuardado = 'guardado' | 'pendiente' | null;

export function PantallaLeccion({ cursoId, leccionId }: { cursoId: string; leccionId: string }) {
  return (
    <PortalConSesion portal="trabajador" titulo="Lección">
      {(perfil) => (
        // Cada lección empieza su propio estado (avance, video, notas).
        <Leccion key={leccionId} cursoId={cursoId} leccionId={leccionId} perfil={perfil} />
      )}
    </PortalConSesion>
  );
}

function Leccion({
  cursoId,
  leccionId,
  perfil,
}: {
  cursoId: string;
  leccionId: string;
  perfil: Perfil;
}) {
  const [datos, setDatos] = useState<Reproducir | null>(null);
  const [curso, setCurso] = useState<CursoDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<ProgresoLeccion | null>(null);
  const [avance, setAvance] = useState<number | null>(null);
  const [estadoMatricula, setEstadoMatricula] = useState<string | null>(null);
  const [comunidad, setComunidad] = useState<Comunidad | null>(null);
  const [completadas, setCompletadas] = useState<Set<string>>(new Set());
  const [guardado, setGuardado] = useState<EstadoGuardado>(null);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);
  const [verHistorial, setVerHistorial] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const control = useRef<ControlVideo | null>(null);
  const segundo = useRef(0);
  const { soloDescargas: sinConexion } = useConexion();

  // Sin conexión: la lección y el temario salen de lo descargado (RN-PRO-07).
  useEffect(() => {
    if (!sinConexion) return;
    let activa = true;
    const vigente = () => activa;
    const creadas: string[] = [];
    void (async () => {
      const [r, c] = await Promise.all([
        leccionDescargada(perfil.id, cursoId, leccionId, creadas),
        detalleDescargado(perfil.id, cursoId),
      ]);
      if (!vigente()) return;
      if (c) {
        setCurso(c);
        setAvance(c.mi_matricula?.avance_pct ?? null);
        setEstadoMatricula(c.mi_matricula?.estado ?? null);
        setCompletadas(
          new Set(
            c.modulos.flatMap((m) =>
              m.lecciones.filter((l) => l.mi_progreso === 'completada').map((l) => l.id),
            ),
          ),
        );
      }
      if (!r) {
        setError(
          `${MENSAJES_DESCARGA.necesitasConexion}: esta lección no está descargada en tu celular.`,
        );
        return;
      }
      setDatos(r);
      setProgreso(r.progreso);
    })();
    return () => {
      activa = false;
      for (const u of creadas) URL.revokeObjectURL(u);
    };
  }, [sinConexion, perfil.id, cursoId, leccionId]);

  useEffect(() => {
    if (sinConexion) return;
    let activa = true;
    const vigente = () => activa;
    void (async () => {
      // RN-PRO-06: lo que quedó pendiente sin conexión se envía antes de abrir la lección.
      if (hayPendientes()) await enviarPendientes();
      const [r, c] = await Promise.all([reproducir(leccionId), detalleCurso(cursoId)]);
      if (!vigente()) return;
      if (!r.ok) {
        setError(
          r.estado === 404
            ? 'Esta lección no existe o no está disponible para ti.'
            : r.error.mensaje,
        );
        return;
      }
      setDatos(r.datos);
      setProgreso(r.datos.progreso);
      if (c.ok) {
        setCurso(c.datos);
        setAvance(c.datos.mi_matricula?.avance_pct ?? null);
        setEstadoMatricula(c.datos.mi_matricula?.estado ?? null);
        setCompletadas(
          new Set(
            c.datos.modulos.flatMap((m) =>
              m.lecciones.filter((l) => l.mi_progreso === 'completada').map((l) => l.id),
            ),
          ),
        );
      }
    })();
    return () => {
      activa = false;
    };
  }, [cursoId, leccionId, sinConexion]);

  // T-74 (#419): la comunidad del curso se pide al hidratar, sin precarga ni esperar a la lección:
  // en 3G no le quita una conexión a la carga de la pantalla (§11, #400). Sin conexión, no.
  useEffect(() => {
    if (sinConexion) return;
    let activa = true;
    void misComunidades().then((r) => {
      if (activa && r.ok) setComunidad(comunidadDelCurso(r.datos.datos, cursoId));
    });
    return () => {
      activa = false;
    };
  }, [cursoId, sinConexion]);

  // RN-PRO-06: al volver la señal se envía el avance guardado en el navegador.
  useEffect(() => {
    const alVolver = () => {
      void enviarPendientes().then(() => {
        if (!hayPendientes()) setGuardado('guardado');
      });
    };
    window.addEventListener('online', alVolver);
    return () => {
      window.removeEventListener('online', alVolver);
    };
  }, []);

  const matriculaId = datos?.matricula_id ?? null;

  const registrar = useCallback(
    async (avanceEnviado: AvanceEnviado, alSalir = false): Promise<boolean> => {
      if (matriculaId === null) return false;
      const r = await guardarAvance(matriculaId, leccionId, avanceEnviado, { alSalir });
      if (alSalir) return true;
      if (r === null) {
        setGuardado('pendiente');
        return false;
      }
      if (!r.ok) {
        setGuardado(null);
        setErrorGuardado(r.error.mensaje);
        return false;
      }
      setErrorGuardado(null);
      setGuardado('guardado');
      const { matricula, estado, posicion_seg, pct_visto, completada_en, enlace_abierto } = r.datos;
      const nuevo = { estado, posicion_seg, pct_visto, completada_en, enlace_abierto };
      setProgreso(nuevo);
      setAvance(matricula.avance_pct);
      setEstadoMatricula(matricula.estado);
      if (nuevo.estado === 'completada') {
        setCompletadas((c) => (c.has(leccionId) ? c : new Set([...c, leccionId])));
      }
      if (hayPendientes()) void enviarPendientes();
      return true;
    },
    [matriculaId, leccionId],
  );

  // 08: abrir la lección la deja en curso (y la matrícula, si es la primera).
  useEffect(() => {
    // Se envía fuera del cuerpo del efecto: registrar actualiza el estado de la pantalla.
    if (matriculaId !== null) void Promise.resolve().then(() => registrar({}));
  }, [matriculaId, registrar]);

  const alFinal = useCallback(() => {
    void registrar({ al_final: true });
  }, [registrar]);
  const alAvanceVideo = useCallback(
    (a: AvanceEnviado, alSalir?: boolean) => {
      void registrar(a, alSalir);
    },
    [registrar],
  );
  // Devuelve la promesa: la cola del visor SCORM espera a que termine (T-21 #189, B6 de #94).
  const alAvanceScorm = useCallback(
    (a: AvanceEnviado, alSalir?: boolean) => registrar(a, alSalir),
    [registrar],
  );
  const segundoActual = useCallback(() => control.current?.tiempo() ?? segundo.current, []);

  const volver = (
    <p>
      <Link href={`/cursos/${encodeURIComponent(cursoId)}`}>← Detalle del curso</Link>
    </p>
  );

  if (error) {
    return (
      <div className={estilos.principal}>
        {volver}
        <Alerta tono="error">{error}</Alerta>
      </div>
    );
  }
  if (!datos) {
    return (
      <Cargando texto="Cargando la lección…" className={estilos.carga}>
        <Silueta ancho="60%" alto={22} />
        <Silueta forma="bloque" className={estilos.siluetaVideo} />
        <Silueta lineas={2} />
      </Cargando>
    );
  }

  const l = datos.leccion;
  const clase = claseLeccion(l);
  const ejercicio = ejercicioDe(l);
  const pasos = pasosDelCurso(curso?.modulos ?? []);
  const paso = pasos.numero.get(l.id);
  const descargadas = new Set(cursoDescargado(perfil.id, cursoId)?.lecciones ?? []);
  const completada = progreso?.estado === 'completada';
  const puedeGuardar = matriculaId !== null;
  // RN-PRO-05: la evaluación final se habilita con el 100 %. Aprobado o vencido ya la rindió (el
  // detalle del curso ofrece «Ver evaluación»); con el prerrequisito de su ruta sin aprobar
  // (RN-RUT-04) o sin conexión (P-118), no se ofrece.
  const puedeRendir =
    puedeGuardar &&
    avance === 100 &&
    estadoMatricula !== null &&
    estadoMatricula !== 'aprobado' &&
    estadoMatricula !== 'vencido' &&
    curso?.bloqueo.bloqueado !== true &&
    !sinConexion;
  // cmi.learner_id: la matrícula, sin datos personales; cmi.learner_name: «Apellido, Nombres».
  const alumno = {
    id: matriculaId ?? '',
    nombre: `${perfil.apellido_paterno}, ${perfil.nombres}`,
  };

  return (
    <div className={estilos.reproductor}>
      <nav className={estilos.temario} aria-label="Temario del curso">
        <Link href={`/cursos/${encodeURIComponent(datos.curso.id)}`}>← Detalle del curso</Link>
        <h2>{datos.curso.titulo}</h2>
        {avance !== null ? (
          <BarraProgreso valor={avance} etiqueta={`Avance de ${datos.curso.titulo}`} />
        ) : null}
        {curso?.modulos.map((m) => (
          <div key={m.id}>
            <h3 className={estilos.temarioModulo}>{tituloLimpio(m.titulo)}</h3>
            <ol className={estilos.temarioLista}>
              {m.lecciones.map((x) => {
                const hecha = completadas.has(x.id);
                return (
                  <li key={x.id}>
                    <Link
                      href={rutaLeccion(datos.curso.id, x.id)}
                      className={estilos.temarioLeccion}
                      aria-current={x.id === l.id ? 'page' : undefined}
                    >
                      <NumeroPaso numero={pasos.numero.get(x.id) ?? 0} hecho={hecha} />
                      <FichaClase clase={claseLeccion(x)} hecha={hecha} />
                      <span className={estilos.temarioTexto}>
                        <span>{tituloLimpio(x.titulo)}</span>
                        <span className={estilos.temarioTipo}>
                          <EtiquetaClase clase={claseLeccion(x)} /> {duracion(x.duracion_min)}
                          {hecha ? ' · Completada' : ''}
                          {sinConexion && !descargadas.has(x.id)
                            ? ` · ${MENSAJES_DESCARGA.necesitasConexion}`
                            : ''}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        {curso && puedeGuardar && !sinConexion ? (
          <Link
            href={`/cursos/${encodeURIComponent(datos.curso.id)}/evaluacion`}
            className={`${estilos.temarioLeccion} ${estilos.temarioEvaluacion}`}
          >
            <NumeroPaso numero={pasos.evaluacion} />
            <FichaClase clase="evaluacion" />
            <span className={estilos.temarioTexto}>
              <span>Evaluación final</span>
              <span className={estilos.temarioTipo}>
                {avance === 100
                  ? 'La única que cuenta para tu nota'
                  : 'Se habilita al completar las lecciones'}
              </span>
            </span>
          </Link>
        ) : null}
      </nav>

      {/* Barra superior delgada del celular (T-93 #471): en escritorio lo muestra el temario. */}
      <div className={estilos.barraSuperior}>
        <Link href={`/cursos/${encodeURIComponent(datos.curso.id)}`}>← Detalle del curso</Link>
        <p className={estilos.barraCurso}>{datos.curso.titulo}</p>
        {avance !== null ? (
          <span className={estilos.barraAvance} aria-hidden="true">
            {avance} %
          </span>
        ) : null}
      </div>

      <div className={estilos.principal}>
        <div className={estilos.cabecera}>
          <h2>{tituloLimpio(l.titulo)}</h2>
          <p className={estilos.meta}>
            {paso ? <strong>{`Paso ${paso} de ${pasos.evaluacion} · `}</strong> : null}
            <EtiquetaClase clase={clase} /> {duracion(l.duracion_min)}
            {esMuestra(l.titulo) ? ' · Contenido de muestra' : ''}
          </p>
        </div>
        {!puedeGuardar ? (
          <Alerta tono="info">Vista previa: tu avance no se guarda en esta lección.</Alerta>
        ) : null}

        {l.tipo === 'video' && datos.video ? (
          <ReproductorVideo
            video={datos.video}
            titulo={tituloLimpio(l.titulo)}
            posicionInicial={datos.progreso?.posicion_seg ?? 0}
            completada={completada}
            onAvance={alAvanceVideo}
            onTiempo={(s) => {
              segundo.current = s;
            }}
            control={control}
          />
        ) : null}
        {(l.tipo === 'pdf' || l.tipo === 'presentacion') && datos.archivo ? (
          <VisorPdf
            archivo={datos.archivo}
            esPresentacion={l.tipo === 'presentacion'}
            onFinal={alFinal}
          />
        ) : null}
        {l.tipo === 'texto' && l.contenido_texto !== null ? (
          ejercicio !== null ? (
            <Ejercicio
              codigo={datos.curso.codigo ?? ''}
              ejercicio={ejercicio}
              html={l.contenido_texto}
              onFinal={alFinal}
            />
          ) : clase === 'caso' ? (
            <CasoPractico html={l.contenido_texto} onFinal={alFinal} />
          ) : (
            <LeccionTexto html={l.contenido_texto} onFinal={alFinal} />
          )
        ) : null}
        {l.tipo === 'enlace' && l.url !== null ? (
          <LeccionEnlace
            url={l.url}
            abierto={progreso?.enlace_abierto === true}
            completada={completada}
            guardando={marcando}
            puedeGuardar={puedeGuardar}
            onAbrir={() => {
              void registrar({ enlace_abierto: true });
            }}
            onMarcar={() => {
              setMarcando(true);
              void registrar({ marcar_completada: true }).finally(() => {
                setMarcando(false);
              });
            }}
          />
        ) : null}
        {l.tipo === 'scorm' ? (
          datos.scorm ? (
            <VisorScorm
              scorm={datos.scorm}
              titulo={tituloLimpio(l.titulo)}
              alumno={alumno}
              onAvance={alAvanceScorm}
            />
          ) : (
            <Alerta tono="advertencia">El contenido de esta lección aún no está disponible.</Alerta>
          )
        ) : null}
        {(l.tipo === 'video' && !datos.video) ||
        ((l.tipo === 'pdf' || l.tipo === 'presentacion') && !datos.archivo) ? (
          <Alerta tono="advertencia">El contenido de esta lección aún no está disponible.</Alerta>
        ) : null}

        <div className={estilos.acciones}>
          {datos.anterior_id ? (
            <Link
              href={rutaLeccion(datos.curso.id, datos.anterior_id)}
              className="fs-boton fs-boton--secundario"
            >
              ← Anterior
            </Link>
          ) : null}
          {completada ? (
            <span className={estilos.marcaCompletada}>
              <span aria-hidden="true">✓</span> Completada
            </span>
          ) : null}
          {datos.siguiente_id ? (
            <Link
              href={rutaLeccion(datos.curso.id, datos.siguiente_id)}
              className="fs-boton fs-boton--secundario"
            >
              Siguiente →
            </Link>
          ) : null}
          {puedeRendir ? (
            <Link
              href={`/cursos/${encodeURIComponent(datos.curso.id)}/evaluacion`}
              className={`fs-boton fs-boton--primario ${estilos.rendir}`}
            >
              Rendir evaluación →
            </Link>
          ) : null}
          {puedeGuardar ? (
            <span className={estilos.estadoGuardado} role="status" aria-live="polite">
              {guardado === 'guardado'
                ? 'Avance guardado'
                : guardado === 'pendiente'
                  ? 'Sin conexión: guardaremos tu avance cuando vuelva la señal.'
                  : ''}
            </span>
          ) : null}
        </div>
        {errorGuardado ? <Alerta tono="error">{errorGuardado}</Alerta> : null}

        <div className={estilos.complementos}>
          <MaterialesLeccion
            materiales={datos.materiales}
            comunidadHref={comunidad && !sinConexion ? enlaceComunidad(comunidad.id) : null}
          />
          {puedeGuardar && sinConexion ? (
            <p className={estilos.meta}>
              Notas: <NecesitasConexion />
            </p>
          ) : puedeGuardar ? (
            <div className={estilos.panel}>
              <Pestanas
                etiqueta="Notas e historial"
                onCambio={(pestana) => {
                  setVerHistorial(pestana === 'historial');
                }}
                pestanas={[
                  {
                    id: 'notas',
                    etiqueta: '📝 Mis notas',
                    contenido: (
                      <NotasLeccion
                        leccionId={l.id}
                        esVideo={l.tipo === 'video'}
                        segundoActual={segundoActual}
                        onIr={(s) => control.current?.ir(s)}
                      />
                    ),
                  },
                  {
                    id: 'historial',
                    etiqueta: '📋 Historial',
                    contenido: verHistorial ? <HistorialPreguntas cursoId={cursoId} /> : null,
                  },
                ]}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
