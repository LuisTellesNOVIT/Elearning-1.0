'use client';
/**
 * Detalle del curso (GET /cursos/{id}). HU-T03 (#63) muestra la portada, los datos, el estado de la
 * matrícula, «Inscribirme» y el temario; HU-T04 (#64) lo completa con «Continuar curso», el avance por
 * lección («Completada», decisión #18) y las reseñas (RN-PRO-09). Un curso que no ve (borrador, otra
 * empresa, archivado sin matrícula) da 404.
 *
 * HU-T13 (#86, P-118 #217): sin conexión muestra la copia del curso descargado; la evaluación final,
 * las reseñas y la inscripción se ven deshabilitadas con «Necesitas conexión», y el temario enlaza
 * las lecciones descargadas.
 *
 * T-74 (#419): la tarjeta «Comunidad del curso» con «Ir a la comunidad», si el curso tiene una
 * comunidad de tipo curso que el trabajador ve (RN-COM-09).
 *
 * T-80 (#435, RN-CUR-11): la ficha del curso (video de presentación, instructor, «Lo que
 * aprenderás» y habilidades), solo con dato.
 *
 * T-90 (#466, RN-PRO-07, P-118 #217): «⬇ Descargar para ver offline» está aquí, junto a «Continuar
 * curso», para quien tiene matrícula del curso (antes estaba en cada tarjeta de Mis cursos).
 */
import { leccionDescargable } from '@novit/reglas';
import { Alerta, BarraProgreso, Boton, Cargando, Etiqueta, Silueta, Tarjeta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import estilos from '../../../../components/cursos.module.css';
import { NecesitasConexion, useConexion } from '../../../../components/conexion';
import { EtiquetaClase, FichaClase, NumeroPaso } from '../../../../components/clase-leccion';
import { useTexto } from '../../../../components/marca';
import { DescargaCurso } from '../../../../components/descarga-curso';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  claseLeccion,
  esMuestra,
  pasosDelCurso,
  sinMarcaMuestra,
  tituloLimpio,
} from '../../../../lib/clase-leccion';
import { cursoDescargado, detalleDescargado } from '../../../../lib/descargas';
import {
  type CursoDetalle,
  detalleCurso,
  duracion,
  fechaLima,
  inscribirme,
  type ListaResenas,
  resenasCurso,
  rutaLeccion,
  tonoEstado,
} from '../../../../lib/cursos';
import {
  type Comunidad,
  comunidadDelCurso,
  enlaceComunidad,
  misComunidades,
} from '../../../../lib/comunidades';
import { InstructorCurso, LoQueAprenderas, PortadaCurso } from './ficha-curso';
import { ReinicioPrueba } from './reinicio-prueba';
import { ResumenResenas, SeccionResenas, VentanaResena } from './resenas-curso';

const NIVEL: Record<string, string> = {
  basico: 'Básico',
  intermedio: 'Intermedio',
  avanzado: 'Avanzado',
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function PantallaCurso({ id, abrirResena = false }: { id: string; abrirResena?: boolean }) {
  return (
    <PortalConSesion portal="trabajador" titulo="Curso">
      {(perfil) => <DetalleCurso id={id} usuarioId={perfil.id} abrirResena={abrirResena} />}
    </PortalConSesion>
  );
}

function DetalleCurso({
  id,
  usuarioId,
  abrirResena,
}: {
  id: string;
  usuarioId: string;
  abrirResena: boolean;
}) {
  const { sinConexion, soloDescargas } = useConexion();
  const t = useTexto();
  const [curso, setCurso] = useState<CursoDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [inscribiendo, setInscribiendo] = useState(false);
  const [resenas, setResenas] = useState<ListaResenas | null>(null);
  const [errorResenas, setErrorResenas] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [comunidad, setComunidad] = useState<Comunidad | null>(null);
  // Desde la encuesta (HU-T07 #84) llega con la reseña abierta, si puede reseñar.
  const [ventanaAbierta, setVentanaAbierta] = useState(abrirResena);

  // Se vuelven a pedir el curso y sus reseñas tras inscribirse o reseñar.
  const [recarga, setRecarga] = useState(0);
  // Se vuelve a leer lo descargado tras descargar o quitar el curso (T-90 #466).
  const [, setVersionDescarga] = useState(0);
  useEffect(() => {
    let vigente = true;
    if (soloDescargas) {
      void detalleDescargado(usuarioId, id).then((copia) => {
        if (!vigente) return;
        if (copia) setCurso(copia);
        else setError('Necesitas conexión para ver este curso: no está descargado en tu celular.');
      });
      return () => {
        vigente = false;
      };
    }
    void detalleCurso(id).then((r) => {
      if (!vigente) return;
      if (r.ok) setCurso(r.datos);
      else
        setError(
          r.estado === 404 ? 'Este curso no existe o no está disponible para ti.' : r.error.mensaje,
        );
    });
    // T-74 (#419): la comunidad del curso se pide aparte, sin precarga: en 3G no le quita una
    // conexión a la carga del detalle (§11, #400).
    void misComunidades().then((r) => {
      if (vigente && r.ok) setComunidad(comunidadDelCurso(r.datos.datos, id));
    });
    void resenasCurso(id).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setResenas(r.datos);
        setErrorResenas(null);
      } else setErrorResenas(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, [id, recarga, soloDescargas, usuarioId]);

  async function alVerMas() {
    if (!resenas) return;
    setCargandoMas(true);
    const r = await resenasCurso(id, resenas.page + 1);
    setCargandoMas(false);
    if (r.ok) setResenas({ ...r.datos, datos: [...resenas.datos, ...r.datos.datos] });
  }

  function alGuardarResena(creada: boolean) {
    setVentanaAbierta(false);
    setAviso({
      tono: 'exito',
      texto: creada ? '¡Gracias! Tu reseña fue publicada.' : 'Tu reseña se actualizó.',
    });
    setRecarga((n) => n + 1);
  }

  async function alInscribirme() {
    if (!curso) return;
    setInscribiendo(true);
    setAviso(null);
    const r = await inscribirme(curso.id);
    setInscribiendo(false);
    if (!r.ok) {
      setAviso({ tono: 'error', texto: r.error.mensaje });
      return;
    }
    setAviso({ tono: 'exito', texto: `Te inscribiste en ${curso.titulo}.` });
    setRecarga((n) => n + 1);
  }

  const volver = (
    <p>
      <Link href="/mis-cursos">← Mis cursos</Link> · <Link href="/catalogo">Catálogo</Link>
    </p>
  );

  if (error) {
    return (
      <div className={estilos.pantalla}>
        {volver}
        <Alerta tono="error">{error}</Alerta>
      </div>
    );
  }
  if (!curso) {
    return (
      <Cargando texto="Cargando el curso…" className={estilos.cargaDetalle}>
        <span className={`${estilos.cabecera} ${estilos.siluetaCabecera}`}>
          <Silueta forma="bloque" className={estilos.siluetaPortadaDetalle} />
          <span className={estilos.cabeceraCuerpo}>
            <Silueta ancho="70%" alto={22} />
            <Silueta lineas={2} />
            <Silueta forma="bloque" alto={48} />
          </span>
        </span>
        <Silueta forma="tarjeta" alto={72} />
        <Silueta forma="tarjeta" alto={72} />
        <Silueta forma="tarjeta" alto={72} />
      </Cargando>
    );
  }

  const m = curso.mi_matricula;
  // T-173 (#626): anunciado, sin módulos ni evaluación; no se puede iniciar.
  const anunciado = curso.estado === 'anunciado';
  // T-149: con la evaluación aprobada, el último paso también se ve terminado.
  const aprobado = m?.estado === 'aprobado';
  const descargado = cursoDescargado(usuarioId, curso.id);
  const pasos = pasosDelCurso(curso.modulos);
  const lecciones = curso.modulos.reduce((n, mod) => n + mod.lecciones.length, 0);
  // RN-PRO-07: con la matrícula vencida ya no se descarga; sin red, solo se ve lo ya descargado.
  const descargables =
    !m || m.estado === 'vencido' || sinConexion
      ? 0
      : curso.modulos.flatMap((mod) => mod.lecciones).filter(leccionDescargable).length;
  return (
    <div className={estilos.pantalla}>
      {volver}
      <section className={estilos.cabecera} aria-labelledby="titulo-curso">
        <PortadaCurso
          curso={curso}
          sinConexion={sinConexion}
          marcas={
            <div className={estilos.marcas}>
              <span className={estilos.marcaCategoria}>{curso.categoria.nombre}</span>
              {anunciado ? <span className={estilos.marcaProximamente}>Próximamente</span> : null}
              {curso.obligatorio ? (
                <span className={estilos.marcaObligatorio}>Obligatorio</span>
              ) : null}
            </div>
          }
        />
        <div className={estilos.cabeceraCuerpo}>
          <h2 id="titulo-curso">{curso.titulo}</h2>
          <p className={estilos.meta}>
            {[
              duracion(curso.duracion_min),
              ...(anunciado
                ? []
                : [
                    plural(curso.modulos.length, 'módulo', 'módulos'),
                    plural(lecciones, 'lección', 'lecciones'),
                  ]),
              `Nivel ${NIVEL[curso.nivel] ?? curso.nivel}`,
              ...(curso.estado === 'archivado' ? ['Curso archivado'] : []),
            ].join(' · ')}
          </p>
          <InstructorCurso instructor={curso.instructor} />
          {anunciado ? null : <ResumenResenas lista={resenas} />}
          {aviso ? (
            <div role="status">
              <Alerta tono={aviso.tono}>{aviso.texto}</Alerta>
            </div>
          ) : null}
          {anunciado ? (
            <div className={estilos.anunciado}>
              <p>
                <strong>Estamos preparando este curso.</strong> Todavía no se puede llevar: cuando
                se publique, aparecerá en tu catálogo con el botón «Inscribirme».
              </p>
              <Link href="/catalogo" className="fs-boton fs-boton--primario">
                Ver los cursos disponibles
              </Link>
            </div>
          ) : m ? (
            <div className={estilos.avanceCurso}>
              <BarraProgreso valor={m.avance_pct} etiqueta={`Avance de ${curso.titulo}`} />
              <div className={estilos.pieFila}>
                <Etiqueta tono={tonoEstado(m.estado_visible.codigo)}>
                  {m.estado_visible.etiqueta}
                </Etiqueta>
                {m.puede_rendir_desde ? (
                  <span className={estilos.aviso}>
                    Puede volver a rendir el {fechaLima(m.puede_rendir_desde)}
                  </span>
                ) : null}
              </div>
              {/* RN-RUT-04 (P-109 #208): con el prerrequisito de su ruta sin aprobar, el curso
                  se ve pero no se avanza ni se rinde. */}
              {curso.bloqueo.bloqueado ? (
                <p className={estilos.bloqueo}>
                  <span aria-hidden="true">🔒 </span>
                  {curso.bloqueo.mensaje}
                </p>
              ) : null}
              <div className={estilos.accionesCurso}>
                {curso.continuar_leccion_id && !curso.bloqueo.bloqueado ? (
                  <Link
                    href={rutaLeccion(curso.id, curso.continuar_leccion_id)}
                    className="fs-boton fs-boton--primario"
                  >
                    {aprobado || m.estado === 'vencido' ? 'Repasar curso' : 'Continuar curso'}
                  </Link>
                ) : null}
                {/* HU-T06 (#66): la evaluación final; la pantalla dice si aún no puede rendirla
                    (RN-PRO-05, RN-EVA-05). Sin conexión no se puede rendir (P-118). Con el
                    prerrequisito de su ruta sin aprobar, no se ofrece (RN-RUT-04). */}
                {curso.bloqueo.bloqueado ? null : sinConexion ? (
                  <span className={estilos.accionSinConexion}>
                    <Boton variante="secundario" disabled aria-describedby="evaluacion-sin-red">
                      Rendir evaluación
                    </Boton>
                    <NecesitasConexion id="evaluacion-sin-red" />
                  </span>
                ) : (
                  <Link
                    href={`/cursos/${curso.id}/evaluacion`}
                    className={`fs-boton ${
                      m.estado === 'completado' ? 'fs-boton--primario' : 'fs-boton--secundario'
                    }`}
                  >
                    {m.estado === 'aprobado' || m.estado === 'vencido'
                      ? 'Ver evaluación'
                      : 'Rendir evaluación'}
                  </Link>
                )}
                {curso.puede_resenar && !sinConexion ? (
                  <Boton
                    variante="secundario"
                    onClick={() => {
                      setVentanaAbierta(true);
                    }}
                  >
                    <span aria-hidden="true">★</span>{' '}
                    {curso.mi_resena ? 'Editar mi reseña' : 'Dejar reseña'}
                  </Boton>
                ) : null}
                {curso.puede_reiniciar && !sinConexion ? (
                  <ReinicioPrueba
                    cursoId={curso.id}
                    aprobado={aprobado}
                    onReiniciado={() => {
                      setAviso({
                        tono: 'exito',
                        texto: 'Listo: el curso empieza de nuevo en 0 %.',
                      });
                      setRecarga((n) => n + 1);
                    }}
                  />
                ) : null}
              </div>
              <DescargaCurso
                usuarioId={usuarioId}
                cursoId={curso.id}
                titulo={curso.titulo}
                descargables={descargables}
                descargado={descargado}
                onCambio={() => {
                  setVersionDescarga((v) => v + 1);
                }}
              />
              {!curso.puede_resenar ? (
                <p className={estilos.meta}>Podrás dejar tu reseña cuando avances en el curso.</p>
              ) : curso.mi_resena?.estado === 'oculta' ? (
                <p className={estilos.meta}>
                  Tu reseña no se muestra a tus compañeros porque fue ocultada por moderación.
                </p>
              ) : null}
            </div>
          ) : curso.bloqueo.bloqueado && curso.bloqueo.mensaje ? (
            <p className={estilos.aviso}>{curso.bloqueo.mensaje}</p>
          ) : curso.puede_inscribirse && !sinConexion ? (
            <div>
              <Boton cargando={inscribiendo} onClick={() => void alInscribirme()}>
                Inscribirme
              </Boton>
            </div>
          ) : curso.obligatorio ? (
            <p className={estilos.meta}>{t('Este curso lo asigna tu empresa.')}</p>
          ) : null}
          <p className={estilos.descripcion}>{sinMarcaMuestra(curso.descripcion)}</p>
        </div>
      </section>

      {/* T-93 (#471): dos columnas en escritorio (programa y reseñas; comunidad y habilidades). */}
      <div className={estilos.columnasDetalle}>
        <div className={estilos.columnaDetalle}>
          {anunciado ? null : (
            <Tarjeta titulo="Programa del curso">
              {curso.modulos.length === 0 ? (
                <p className={estilos.meta}>El curso aún no tiene módulos.</p>
              ) : (
                <>
                  <p className={estilos.meta}>
                    Sigue los pasos del 1 al {pasos.evaluacion}, en orden.
                  </p>
                  <ol className={estilos.temario}>
                    {curso.modulos.map((mod) => (
                      <li key={mod.id} className={estilos.modulo}>
                        <h3>{tituloLimpio(mod.titulo)}</h3>
                        <ol className={estilos.lecciones}>
                          {mod.lecciones.map((l) => (
                            <li
                              key={l.id}
                              className={
                                l.mi_progreso === 'completada'
                                  ? estilos.leccionCompletada
                                  : undefined
                              }
                            >
                              <NumeroPaso
                                numero={pasos.numero.get(l.id) ?? 0}
                                hecho={l.mi_progreso === 'completada'}
                              />
                              <FichaClase clase={claseLeccion(l)} />
                              <span className={estilos.leccionNombre}>
                                {sinConexion && descargado?.lecciones.includes(l.id) ? (
                                  <Link href={rutaLeccion(curso.id, l.id)}>
                                    {tituloLimpio(l.titulo)}
                                  </Link>
                                ) : (
                                  tituloLimpio(l.titulo)
                                )}
                                <span className={estilos.leccionDatos}>
                                  <EtiquetaClase clase={claseLeccion(l)} />{' '}
                                  {duracion(l.duracion_min)}
                                </span>
                              </span>
                              {sinConexion && !descargado?.lecciones.includes(l.id) ? (
                                <NecesitasConexion />
                              ) : null}
                              {l.mi_progreso === 'completada' ? (
                                <span className={estilos.marcaCompletada}>
                                  <span aria-hidden="true">✓</span> Completada
                                </span>
                              ) : l.mi_progreso === 'en_curso' ? (
                                <span className={estilos.marcaEnCurso}>En curso</span>
                              ) : null}
                            </li>
                          ))}
                        </ol>
                      </li>
                    ))}
                    <li className={`${estilos.modulo} ${estilos.moduloEvaluacion}`}>
                      <NumeroPaso numero={pasos.evaluacion} hecho={aprobado} />
                      <FichaClase clase="evaluacion" />
                      <span className={estilos.leccionNombre}>
                        <strong>Evaluación final</strong>
                        <span className={estilos.leccionDatos}>
                          {aprobado
                            ? 'Es la única que cuenta para tu nota.'
                            : 'Se habilita al completar las lecciones. Es la única que cuenta para tu nota.'}
                        </span>
                      </span>
                      {aprobado ? (
                        <span className={estilos.marcaCompletada}>
                          <span aria-hidden="true">✓</span> Aprobada
                        </span>
                      ) : null}
                    </li>
                  </ol>
                </>
              )}
              {esMuestra(curso.descripcion) ||
              curso.modulos.some((mod) => esMuestra(mod.titulo)) ? (
                <p className={estilos.meta}>Este curso tiene contenido de muestra.</p>
              ) : null}
            </Tarjeta>
          )}

          {sinConexion || anunciado ? null : (
            <SeccionResenas
              lista={resenas}
              error={errorResenas}
              cargandoMas={cargandoMas}
              onVerMas={() => void alVerMas()}
            />
          )}
        </div>
        <div className={estilos.columnaDetalle}>
          {comunidad && !sinConexion ? (
            <Tarjeta titulo="Comunidad del curso">
              <p className={estilos.comunidadNombre}>{comunidad.nombre}</p>
              <p className={estilos.meta}>
                {plural(comunidad.miembros, 'miembro', 'miembros')}
                {comunidad.sin_responder > 0
                  ? ` · ${plural(comunidad.sin_responder, 'pregunta sin responder', 'preguntas sin responder')}`
                  : ''}
              </p>
              <Link href={enlaceComunidad(comunidad.id)} className="fs-boton fs-boton--secundario">
                Ir a la comunidad
              </Link>
            </Tarjeta>
          ) : null}

          <LoQueAprenderas aprendizajes={curso.aprendizajes} habilidades={curso.habilidades} />
        </div>
      </div>

      {curso.puede_resenar ? (
        <VentanaResena
          cursoId={curso.id}
          abierta={ventanaAbierta}
          inicial={curso.mi_resena}
          onCerrar={() => {
            setVentanaAbierta(false);
          }}
          onGuardada={alGuardarResena}
        />
      ) : null}
    </div>
  );
}
