/**
 * Entrada a la evaluación final (T-120, pedido de NOVIT del 22/12/2026): la foto del curso, en qué
 * punto está el trabajador, qué le falta (con el enlace a cada lección pendiente) y cómo es la prueba.
 * Si puede rendirla lo decide la API (RN-PRO-05, RN-EVA-05): aquí solo se muestra.
 */
import { tituloLimpio } from '../../../../../lib/clase-leccion';
import { Alerta, Boton, Icono, type NombreIcono } from '@novit/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BotonEncuestaDelCurso } from '../../../../../components/encuestas-pendientes';
import { type CursoDetalle, rutaLeccion } from '../../../../../lib/cursos';
import { type EvaluacionDeMatricula, formatoNota } from '../../../../../lib/evaluacion';
import estilos from './introduccion.module.css';

/** Lecciones pendientes que se listan; las demás se ven en el curso. */
const MAX_PENDIENTES = 3;

const ICONO_TIPO: Record<string, NombreIcono> = {
  video: 'play',
  pdf: 'documento',
  presentacion: 'documento',
  texto: 'libro',
  scorm: 'catalogo',
  enlace: 'flecha',
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export type CursoDeEvaluacion = Pick<
  CursoDetalle,
  'portada_url' | 'modulos' | 'bloqueo' | 'puede_reiniciar'
>;

/** Lecciones sin completar, en el orden del curso, con el módulo al que pertenecen. */
export function leccionesPendientes(curso: Pick<CursoDetalle, 'modulos'>) {
  return curso.modulos.flatMap((m) =>
    m.lecciones
      .filter((l) => l.mi_progreso !== 'completada')
      .map((l) => ({ ...l, modulo: m.titulo })),
  );
}

export function Introduccion({
  estado,
  curso,
  abriendo,
  aviso,
  repetir = null,
  onAbrir,
}: {
  estado: EvaluacionDeMatricula;
  curso: CursoDeEvaluacion;
  abriendo: boolean;
  aviso: string | null;
  /** «Volver a rendir (solo pruebas)» (RN-PRO-11), cuando corresponde. */
  repetir?: ReactNode;
  onAbrir: () => void;
}) {
  const { evaluacion: ev, matricula: m, intento_en_curso: abierto } = estado;
  const faltaAvance = !estado.aprobado && !abierto && estado.motivo?.regla === 'RN-PRO-05';
  const pendientes = faltaAvance ? leccionesPendientes(curso) : [];
  const situacion = estado.aprobado
    ? { clase: estilos.lista, icono: 'exito', texto: 'Aprobada' }
    : abierto
      ? { clase: estilos.pendiente, icono: 'reloj', texto: 'Tienes un intento en curso' }
      : estado.habilitada
        ? { clase: estilos.lista, icono: 'exito', texto: 'Lista para rendir' }
        : pendientes.length > 0
          ? {
              clase: estilos.pendiente,
              icono: 'candado',
              texto: `Te ${pendientes.length === 1 ? 'falta' : 'faltan'} ${plural(pendientes.length, 'lección', 'lecciones')}`,
            }
          : { clase: estilos.pendiente, icono: 'candado', texto: 'Aún no disponible' };

  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-evaluacion">
      <header className={estilos.cabecera}>
        {/* eslint-disable-next-line @next/next/no-img-element -- portada del curso, ya optimizada */}
        <img src={curso.portada_url} alt="" className={estilos.foto} />
        <div className={estilos.titular}>
          <p className={`${estilos.situacion} ${situacion.clase}`}>
            <Icono nombre={situacion.icono as NombreIcono} tamano={16} />
            {situacion.texto}
          </p>
          <h2 id="titulo-evaluacion">
            <span>Evaluación final:</span> {estado.curso.titulo}
          </h2>
          {estado.aprobado ? null : <p>Al aprobar obtienes tu certificado, válido por 1 año.</p>}
        </div>
      </header>

      {ev ? (
        <dl className={estilos.datos}>
          <Dato icono="banco" tono={estilos.azul} nombre="preguntas" valor={ev.cantidad_sorteo} />
          <Dato
            icono="reloj"
            tono={estilos.morado}
            nombre="tiempo disponible"
            valor={ev.tiempo_limite_min === null ? 'Sin límite' : `${ev.tiempo_limite_min} min`}
          />
          <Dato
            icono="automatizaciones"
            tono={estilos.oro}
            nombre={m.intentos_restantes === 1 ? 'intento disponible' : 'intentos disponibles'}
            valor={m.intentos_restantes}
          />
          <Dato
            icono="logros"
            tono={estilos.verde}
            nombre="nota mínima"
            valor={`${formatoNota(m.nota_minima)}/20`}
          />
        </dl>
      ) : null}

      <div className={estilos.cuerpo}>
        <div className={estilos.accion}>
          {aviso ? <Alerta tono="error">{aviso}</Alerta> : null}
          {m.intentos_usados > 0 || m.nota_final !== null ? (
            <p className={estilos.historial}>
              {plural(m.intentos_usados, 'intento usado', 'intentos usados')}
              {m.nota_final !== null ? ` · Mejor nota: ${formatoNota(m.nota_final)}` : ''}
            </p>
          ) : null}
          {estado.aprobado ? (
            <>
              <h3>¡Lo lograste!</h3>
              <Alerta tono="exito">
                Aprobaste esta evaluación
                {estado.mejor_nota !== null ? ` con ${formatoNota(estado.mejor_nota)}` : ''}.{' '}
                <Link href="/certificados">Ver mi certificado</Link>
              </Alerta>
              <BotonEncuestaDelCurso cursoId={estado.curso.id} />
            </>
          ) : abierto ? (
            <>
              <h3>Retoma donde te quedaste</h3>
              <p>
                Tienes un intento en curso. Puedes continuarlo aquí aunque lo hayas empezado en otro
                dispositivo.
              </p>
              <Boton cargando={abriendo} onClick={onAbrir}>
                Continuar evaluación
              </Boton>
            </>
          ) : estado.habilitada ? (
            <>
              <h3>Todo listo para empezar</h3>
              <p>
                Completaste el curso. Busca un lugar tranquilo
                {ev && ev.tiempo_limite_min !== null
                  ? ': el tiempo corre desde que comienzas.'
                  : ' y responde con calma.'}
              </p>
              <Boton cargando={abriendo} onClick={onAbrir}>
                Comenzar evaluación
              </Boton>
            </>
          ) : faltaAvance ? (
            <Pendientes
              cursoId={estado.curso.id}
              avance={m.avance_pct}
              mensaje={estado.motivo?.mensaje ?? ''}
              lecciones={curso.bloqueo.bloqueado ? [] : pendientes}
            />
          ) : estado.motivo ? (
            <Alerta tono="advertencia">{estado.motivo.mensaje}</Alerta>
          ) : null}
          {repetir}
        </div>

        {ev && !estado.aprobado ? (
          <aside className={estilos.reglas} aria-labelledby="titulo-reglas">
            <h3 id="titulo-reglas">Cómo funciona</h3>
            <ul>
              <li>
                <Icono nombre="check" tamano={18} />
                Tus respuestas se guardan solas y puedes seguir en otro dispositivo.
              </li>
              {ev.tiempo_limite_min === null ? null : (
                <li>
                  <Icono nombre="reloj" tamano={18} />
                  Si se acaba el tiempo, se envía lo que respondiste.
                </li>
              )}
              <li>
                <Icono nombre="calendario" tamano={18} />
                {ev.espera_horas > 0
                  ? `Si no apruebas y te quedan intentos, podrás volver a rendirla después de ${plural(ev.espera_horas, 'hora', 'horas')}.`
                  : 'Si no apruebas y te quedan intentos, puedes volver a rendirla.'}
              </li>
            </ul>
          </aside>
        ) : null}
      </div>
    </section>
  );
}

function Dato({
  icono,
  tono,
  nombre,
  valor,
}: {
  icono: NombreIcono;
  tono: string | undefined;
  nombre: string;
  valor: string | number;
}) {
  return (
    <div className={tono}>
      <dt>{nombre}</dt>
      <dd>{valor}</dd>
      <span className={estilos.marca} aria-hidden="true">
        <Icono nombre={icono} tamano={20} />
      </span>
    </div>
  );
}

/** RN-PRO-05: cuánto falta y las lecciones pendientes, a un toque. */
function Pendientes({
  cursoId,
  avance,
  mensaje,
  lecciones,
}: {
  cursoId: string;
  avance: number;
  mensaje: string;
  lecciones: ReturnType<typeof leccionesPendientes>;
}) {
  const [primera] = lecciones;
  const resto = lecciones.length - MAX_PENDIENTES;
  return (
    <>
      <h3>{avance >= 75 ? 'Ya casi puedes rendirla' : 'Primero completa el curso'}</h3>
      <p>{mensaje}</p>
      <div className={estilos.avance}>
        <span
          role="progressbar"
          aria-label="Avance del curso"
          aria-valuenow={avance}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <i style={{ width: `${avance}%` }} />
        </span>
        <b>{avance} %</b>
      </div>
      {primera === undefined ? null : (
        <>
          <ul className={estilos.lecciones} aria-label="Lecciones pendientes">
            {lecciones.slice(0, MAX_PENDIENTES).map((l) => (
              <li key={l.id}>
                <Link href={rutaLeccion(cursoId, l.id)}>
                  <span className={estilos.tipo} aria-hidden="true">
                    <Icono nombre={ICONO_TIPO[l.tipo] ?? 'libro'} tamano={18} />
                  </span>
                  <span className={estilos.leccion}>
                    <b>{tituloLimpio(l.titulo)}</b>
                    <small>
                      {l.modulo} · {l.duracion_min} min
                      {l.mi_progreso === 'en_curso' ? ' · Empezada' : ''}
                    </small>
                  </span>
                  <Icono nombre="derecha" tamano={18} />
                </Link>
              </li>
            ))}
          </ul>
          {resto > 0 ? (
            <Link href={`/cursos/${encodeURIComponent(cursoId)}`} className={estilos.mas}>
              Ver {plural(resto, 'lección más', 'lecciones más')}
            </Link>
          ) : null}
          <Link
            href={rutaLeccion(cursoId, primera.id)}
            className={`fs-boton fs-boton--primario ${estilos.seguir ?? ''}`}
          >
            {primera.mi_progreso === 'en_curso' ? 'Continuar la lección' : 'Ir a la lección'}
          </Link>
        </>
      )}
    </>
  );
}
