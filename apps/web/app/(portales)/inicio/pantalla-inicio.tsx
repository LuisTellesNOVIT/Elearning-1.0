'use client';
/**
 * Inicio del trabajador (HU-T02, #62; DF §4.2) con la fase 1 del nuevo Inicio (T-159 #598): qué me
 * toca (su siguiente lección con foto y minutos; el reproductor la retoma donde quedó, RN-PRO-06),
 * cómo estoy, qué me falta (#154, sin repetir el curso de arriba) y mi ruta. Avance entero (RN-PRO-03)
 * y estado visible (RN-CER-07) como en Mis cursos. «Certificados por vencer» con «Recertificar»
 * (HU-T08 #70; P-103 #201, punto 7) solo se ve si tiene alguno. La columna (bloques-inicio.tsx) suma
 * racha, evento, logros y comunidades. «avance general», «meta del trimestre» y «Meta semanal» no se
 * muestran («Mi plan» está fuera de alcance).
 */
import { CLASES, claseLeccion, tituloLimpio } from '../../../lib/clase-leccion';
import {
  Alerta,
  BarraProgreso,
  Cargando,
  Etiqueta,
  Icono,
  Silueta,
  type Tono,
  Vacio,
} from '@novit/ui';
import Link from 'next/link';
import { type ReactNode, useEffect, useState } from 'react';
import { useConexion } from '../../../components/conexion';
import { BloquesInicio } from './bloques-inicio';
import { ComoEstoy, MiRutaInicio } from './resumen-inicio';
import { CursosDescargados, EstadoDescargas } from '../../../components/cursos-descargados';
import { useMarca } from '../../../components/marca';
import { MiFamilia } from '../../../components/mi-familia';
import { MisPracticas } from '../../../components/mis-practicas';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import {
  duracion,
  fechaCorta,
  type MiMatricula,
  rutaLeccion,
  tonoEstado,
} from '../../../lib/cursos';
import { cursosDescargados, inicioVisto, recordarInicio } from '../../../lib/descargas';
import {
  type CertificadoPorVencer,
  type DatosInicio,
  datosInicio,
  esInicioVigente,
} from '../../../lib/inicio';
import { hastaElDia, type RepasoPendiente } from '../../../lib/repasos';
import { preguntasTexto } from '../../../lib/encuestas';
import estilos from './inicio.module.css';

export function PantallaInicio() {
  return (
    <PortalConSesion portal="trabajador" titulo="Inicio" mostrarGuardado>
      {(perfil) => <InicioSegunConexion perfil={perfil} />}
    </PortalConSesion>
  );
}

/** HU-T13 (#86, CP-PRO-21): sin conexión, Inicio muestra los cursos descargados. */
function InicioSegunConexion({ perfil }: { perfil: Perfil }) {
  const { soloDescargas } = useConexion();
  if (!soloDescargas) return <Inicio perfil={perfil} />;
  return (
    <div className={estilos.pantalla}>
      <section className={estilos.saludo} aria-labelledby="saludo-inicio">
        <h2 id="saludo-inicio" className={estilos.saludoTitulo}>
          Hola, {perfil.nombres}
        </h2>
        <p className={estilos.saludoTexto}>Sin señal puedes estudiar tus cursos descargados.</p>
      </section>
      <CursosDescargados usuarioId={perfil.id} />
    </div>
  );
}

function Inicio({ perfil }: { perfil: Perfil }) {
  const marca = useMarca();
  // T-116 (#525): lo último que vio, al instante; se reemplaza apenas responde la API.
  const [datos, setDatos] = useState<DatosInicio | null>(() => {
    const visto = inicioVisto(perfil.id, 'principal');
    return esInicioVigente(visto) ? visto : null;
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void datosInicio().then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setDatos(r.datos);
        recordarInicio(perfil.id, 'principal', r.datos);
      } else setError(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, [perfil.id]);

  const saludo = (
    <h2 id="saludo-inicio" className={estilos.saludoTitulo}>
      Hola, {perfil.nombres}
    </h2>
  );
  if (datos === null) {
    return (
      <div className={estilos.pantalla}>
        <section className={estilos.saludo} aria-labelledby="saludo-inicio">
          {saludo}
        </section>
        {error ? (
          <>
            <Alerta tono="error">{error}</Alerta>
            <EstadoDescargas cursos={cursosDescargados(perfil.id)} />
            <BloquesInicio usuarioId={perfil.id} />
          </>
        ) : (
          <Cargando texto="Cargando tu inicio…" className={estilos.carga}>
            <Silueta forma="tarjeta" alto={190} />
            <Silueta forma="tarjeta" alto={120} />
            <Silueta ancho="55%" alto={18} />
            <Silueta forma="tarjeta" alto={96} />
          </Cargando>
        )}
      </div>
    );
  }
  const { continuar } = datos;
  return (
    <div className={estilos.pantalla}>
      {continuar ? (
        <SiguientePaso saludo={saludo} continuar={continuar} />
      ) : (
        <PrimerPaso
          saludo={saludo}
          pendiente={datos.pendientes.find((m) => !m.bloqueo.bloqueado)}
        />
      )}
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <Repasos repasos={datos.repasos} />
      {/* La práctica en el puesto es de seguridad en el trabajo: no va en un plan de salud. */}
      {marca.tipo === 'iafas' ? null : <MisPracticas practicas={datos.practicas} />}
      <ComoEstoy usuarioId={perfil.id} datos={datos} />
      <div className={estilos.cuerpo}>
        <div className={estilos.principal}>
          <EstadoDescargas cursos={cursosDescargados(perfil.id)} />
          <PorVencer certificados={datos.certificados_por_vencer} />
          <Pendientes pendientes={datos.pendientes} arriba={continuar?.matricula.id ?? null} />
          <MiFamilia familia={perfil.familia} />
          <MiRutaInicio usuarioId={perfil.id} />
        </div>
        {/* §11 (P-173): la columna se pide cuando lo principal ya está en pantalla. */}
        <BloquesInicio usuarioId={perfil.id} />
      </div>
    </div>
  );
}

/** Tono de la barra según el estado visible (RN-CER-07): verde si aprobó, ámbar si urge. */
function tonoBarra(tono: Tono | 'neutro'): 'normal' | 'exito' | 'advertencia' {
  if (tono === 'exito') return 'exito';
  if (tono === 'advertencia' || tono === 'error') return 'advertencia';
  return 'normal';
}

/** «18 minutos»; desde una hora, «3 h 36 min». */
const minutos = (n: number) =>
  n >= 60 ? duracion(n) : `${String(n)} ${n === 1 ? 'minuto' : 'minutos'}`;

const TITULO_PASO = 'Tu siguiente paso: continúa donde lo dejaste';

/** Lo que sigue en el curso que lleva en curso, con un solo botón. */
function SiguientePaso({
  saludo,
  continuar,
}: {
  saludo: ReactNode;
  continuar: NonNullable<DatosInicio['continuar']>;
}) {
  const { matricula: m, leccion, resumen } = continuar;
  const destino = leccion ? rutaLeccion(m.curso.id, leccion.id) : `/cursos/${m.curso.id}`;
  const titulo = leccion ? tituloLimpio(leccion.titulo) : m.curso.titulo;
  return (
    <section className={`${estilos.saludo} ${estilos.heroe}`} aria-labelledby="titulo-continuar">
      <div className={estilos.heroeTexto}>
        {saludo}
        <h2 id="titulo-continuar" className={estilos.antetituloClaro}>
          {TITULO_PASO}
        </h2>
        <h3 className={estilos.heroeTitulo}>{titulo}</h3>
        <p className={estilos.heroeCurso}>
          {leccion ? `${CLASES[claseLeccion(leccion)].etiqueta} de ` : null}
          <Link href={`/cursos/${m.curso.id}`}>{m.curso.titulo}</Link>.
          {leccion && leccion.duracion_min > 0
            ? ` Te toma ${minutos(leccion.duracion_min)}.`
            : null}
        </p>
        <BarraProgreso
          valor={m.avance_pct}
          etiqueta={`Avance de ${m.curso.titulo}`}
          mostrarValor={false}
        />
        <p className={estilos.saludoTexto}>
          {resumen.completadas} de {resumen.lecciones}{' '}
          {resumen.lecciones === 1 ? 'lección' : 'lecciones'}.
          {resumen.minutos_faltan > 0
            ? ` Te faltan unos ${minutos(resumen.minutos_faltan)} para llegar al examen.`
            : null}
        </p>
        <Link
          href={destino}
          className={`fs-boton fs-boton--grande ${estilos.reanudar}`}
          aria-label={`Reanudar ${titulo}`}
        >
          <span aria-hidden="true">▶</span> Reanudar
        </Link>
      </div>
      <div className={estilos.heroeFoto}>
        {/* La portada es decorativa: el título ya nombra el curso. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={m.curso.portada_url} alt="" />
      </div>
    </section>
  );
}

/** Todavía no empieza ninguno: el obligatorio más urgente o el catálogo. */
function PrimerPaso({
  saludo,
  pendiente,
}: {
  saludo: ReactNode;
  pendiente: MiMatricula | undefined;
}) {
  return (
    <section className={`${estilos.saludo} ${estilos.heroe}`} aria-labelledby="titulo-continuar">
      <div className={estilos.heroeTexto}>
        {saludo}
        <h2 id="titulo-continuar" className={estilos.antetituloClaro}>
          {TITULO_PASO}
        </h2>
        <p className={estilos.heroeCurso}>
          Aún no empiezas ningún curso.
          {pendiente ? ` Te toca ${pendiente.curso.titulo}.` : null}
        </p>
        <div className={estilos.heroeBotones}>
          {pendiente ? (
            <Link
              href={`/cursos/${pendiente.curso.id}`}
              className={`fs-boton fs-boton--grande ${estilos.reanudar}`}
              aria-label={`Ir al curso ${pendiente.curso.titulo}`}
            >
              Ir al curso
            </Link>
          ) : null}
          <Link
            href="/catalogo"
            className={`fs-boton fs-boton--grande ${pendiente ? estilos.heroeSecundario : estilos.reanudar}`}
          >
            Ver catálogo
          </Link>
        </div>
      </div>
      {pendiente ? (
        <div className={estilos.heroeFoto}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pendiente.curso.portada_url} alt="" />
        </div>
      ) : null}
    </section>
  );
}

/** Repasos por responder (T-160 #601; RN-RPS-05); sin ninguno, no se muestra. */
function Repasos({ repasos }: { repasos: RepasoPendiente[] }) {
  if (repasos.length === 0) return null;
  return (
    <section className={estilos.repasos} aria-labelledby="titulo-repasos">
      <h2 id="titulo-repasos" className={estilos.bloqueTitulo}>
        ¿Te acuerdas?
      </h2>
      <ul className={estilos.lista}>
        {repasos.map((r) => (
          <li key={r.id} className={estilos.repaso}>
            <div className={estilos.repasoDatos}>
              <h3 className={estilos.repasoTitulo}>Repaso de {r.curso.titulo}</h3>
              <p>
                {r.respondidas > 0
                  ? `Te faltan ${String(r.preguntas - r.respondidas)} de ${preguntasTexto(r.preguntas)}`
                  : preguntasTexto(r.preguntas)}
                , hasta el {hastaElDia(r.vence_en)}. No cambia tu nota.
              </p>
            </div>
            <Link
              href={`/repasos/${r.id}`}
              className="fs-boton fs-boton--primario"
              aria-label={`Responder el repaso de ${r.curso.titulo}`}
            >
              Responder
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** «Lo que me falta»: los obligatorios pendientes (#154), del más urgente al menos urgente. */
function Pendientes({ pendientes, arriba }: { pendientes: MiMatricula[]; arriba: string | null }) {
  const lista = pendientes.filter((m) => m.id !== arriba);
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-pendientes">
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-pendientes" className={estilos.bloqueTitulo}>
          Lo que me falta
        </h2>
        <Link href="/mis-cursos" className={estilos.verTodo}>
          Ver mis cursos
        </Link>
      </div>
      {pendientes.length === 0 ? (
        <Vacio icono="check" texto="No tienes cursos obligatorios pendientes." />
      ) : lista.length === 0 ? (
        <Vacio icono="check" texto="Solo te falta el curso que tienes arriba." />
      ) : (
        <>
          <p id="lista-pendientes" className={estilos.tarjetaTexto}>
            Cursos obligatorios pendientes
          </p>
          <ul className={estilos.lista} aria-labelledby="lista-pendientes">
            {lista.map((m) => {
              const tono = tonoEstado(m.estado_visible.codigo);
              return (
                <li key={m.id} className={estilos.pendiente}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.curso.portada_url} alt="" loading="lazy" />
                  <div className={estilos.pendienteDatos}>
                    <div className={estilos.pendienteArriba}>
                      <h3 className={estilos.pendienteTitulo}>
                        <Link href={`/cursos/${m.curso.id}`}>{m.curso.titulo}</Link>
                      </h3>
                      <Etiqueta tono={tono}>{m.estado_visible.etiqueta}</Etiqueta>
                    </div>
                    <p className={estilos.pendienteFecha}>
                      <span>
                        {m.fecha_limite
                          ? `Fecha límite: ${fechaCorta(m.fecha_limite)}`
                          : 'Sin fecha límite'}
                      </span>
                      <span>Dura {duracion(m.curso.duracion_min)}</span>
                      <span aria-hidden="true">{m.avance_pct} %</span>
                    </p>
                    <BarraProgreso
                      valor={m.avance_pct}
                      etiqueta={`Avance de ${m.curso.titulo}`}
                      mostrarValor={false}
                      tono={tonoBarra(tono)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function PorVencer({ certificados }: { certificados: CertificadoPorVencer[] }) {
  if (certificados.length === 0) return null;
  return (
    <section className={estilos.bloque} aria-labelledby="titulo-por-vencer">
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-por-vencer" className={estilos.bloqueTitulo}>
          Certificados por vencer
        </h2>
        <Link href="/certificados" className={estilos.verTodo}>
          Ver mis certificados
        </Link>
      </div>
      <ul className={estilos.lista} aria-labelledby="titulo-por-vencer">
        {certificados.map((c) => (
          <li key={c.id} className={estilos.porVencer}>
            <span className={estilos.porVencerIcono} aria-hidden="true">
              <Icono nombre="alerta" tamano={20} />
            </span>
            <div className={estilos.porVencerDatos}>
              <h3 className={estilos.porVencerTitulo}>{c.curso.titulo}</h3>
              <p className={estilos.porVencerFecha}>
                Vence el {fechaCorta(c.vence_en)} <Etiqueta tono="advertencia">Por vencer</Etiqueta>
              </p>
            </div>
            <Link
              href={`/cursos/${c.curso.id}`}
              className={`fs-boton fs-boton--secundario ${estilos.recertificar}`}
              aria-label={`Recertificar ${c.curso.titulo}`}
            >
              Recertificar
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
