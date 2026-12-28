'use client';
/**
 * Portal de administración › Cursos › Editor de evaluación (HU-A05, #69; prototipo «NOVIT
 * Learning», Admin corporativo → Editor de evaluación). Configura la evaluación final del curso:
 * cuántas preguntas sortea de su banco, la nota mínima, el tiempo límite y si se muestran las
 * respuestas al terminar (RN-EVA-01, RN-EVA-04, RN-EVA-06, RN-EVA-09). Intentos y espera son fijos
 * (RN-EVA-05, P-75 #153). Las preguntas se editan en el banco de preguntas (HU-A04, RN-BAN-01).
 */
import { validarEvaluacion } from '@novit/reglas';
import { Alerta, Boton, CampoTexto, Casilla, Etiqueta } from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useEffect, useState } from 'react';
import { PortalConSesion } from '../../../../../components/portal-con-sesion';
import { AVISO_CATALOGO_GLOBAL, useRutasEditor } from '../../rutas-editor';
import { type CuerpoEvaluacion, ErrorApi, type Evaluacion, pedir } from './api';
import estilos from './evaluacion.module.css';
import { SelectorPreguntas } from './selector-preguntas';
import { useTexto } from '../../../../../components/marca';

export function PantallaEvaluacion({ cursoId }: { cursoId: string }) {
  return (
    <PortalConSesion portal="admin" titulo="Editor de evaluación">
      {() => <ContenidoEvaluacion cursoId={cursoId} />}
    </PortalConSesion>
  );
}

const ESTADO_CURSO: Record<Evaluacion['curso']['estado'], string> = {
  borrador: 'BORRADOR',
  publicado: 'PUBLICADO',
  archivado: 'ARCHIVADO',
};

interface Formulario {
  sorteo: string;
  nota: string;
  sinLimite: boolean;
  tiempo: string;
  mostrar: boolean;
}

const aFormulario = (e: Evaluacion): Formulario => ({
  sorteo: String(e.cantidad_sorteo ?? e.cantidad_sugerida),
  nota: e.nota_minima.toFixed(1),
  sinLimite: e.tiempo_limite_min === null,
  tiempo: e.tiempo_limite_min === null ? '' : String(e.tiempo_limite_min),
  mostrar: e.mostrar_respuestas,
});

/** Texto del campo a número; vacío es nulo y un texto que no es número se manda tal cual (la regla lo rechaza). */
function numero(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.');
  if (limpio === '') return null;
  const n = Number(limpio);
  return Number.isNaN(n) ? Number.NaN : n;
}

const nota = (n: number) => n.toFixed(1);

/**
 * Contenido del editor de evaluación; lo reutiliza Consola › Catálogo global (HU-S02, #91), que
 * advierte al guardar que el cambio aplica a todas las empresas (RN-CUR-05, P-139 #260).
 */
export function ContenidoEvaluacion({ cursoId }: { cursoId: string }) {
  const tx = useTexto();
  const rutas = useRutasEditor();
  const [evaluacion, setEvaluacion] = useState<Evaluacion | null>(null);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    pedir<Evaluacion>(`/cursos/${cursoId}/evaluacion`)
      .then((e) => {
        if (!vigente) return;
        setEvaluacion(e);
        setFormulario(aFormulario(e));
      })
      .catch((e: unknown) => {
        if (vigente) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar la evaluación.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [cursoId]);

  if (error !== null && evaluacion === null) {
    return (
      <div className={estilos.pantalla}>
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
        <Link href={rutas.banco(cursoId)}>← Banco de preguntas</Link>
      </div>
    );
  }
  if (evaluacion === null || formulario === null) {
    return <p className={estilos.vacio}>Cargando la evaluación…</p>;
  }

  const cambiar = (parcial: Partial<Formulario>) => {
    setFormulario((f) => (f === null ? f : { ...f, ...parcial }));
    setExito(null);
  };

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (evaluacion === null || formulario === null || evaluacion.banco === null) return;
    const cuerpo: CuerpoEvaluacion = {
      banco_id: evaluacion.banco.id,
      cantidad_sorteo: numero(formulario.sorteo),
      nota_minima: numero(formulario.nota),
      intentos_max: evaluacion.intentos_max,
      espera_horas: evaluacion.espera_horas,
      tiempo_limite_min: formulario.sinLimite ? null : numero(formulario.tiempo),
      mostrar_respuestas: formulario.mostrar,
    };
    // Las mismas reglas que la API (RN-EVA-01, 04, 06), con las preguntas que el banco tenía al abrir.
    const local = validarEvaluacion(cuerpo, evaluacion.banco.preguntas);
    if (!local.ok) {
      setErrores(Object.fromEntries(local.errores.map((x) => [x.campo, x.mensaje])));
      setError(null);
      setExito(null);
      return;
    }
    setErrores({});
    setError(null);
    setGuardando(true);
    try {
      const guardada = await pedir<Evaluacion>(`/cursos/${cursoId}/evaluacion`, {
        method: 'PUT',
        body: JSON.stringify(cuerpo),
      });
      setEvaluacion(guardada);
      setFormulario(aFormulario(guardada));
      setExito(
        rutas.catalogoGlobal
          ? `Evaluación guardada. ${AVISO_CATALOGO_GLOBAL}`
          : 'Evaluación guardada. Los cambios valen para los próximos intentos y matrículas.',
      );
    } catch (e) {
      if (e instanceof ErrorApi && e.campos.length > 0) {
        setErrores(Object.fromEntries(e.campos.map((c) => [c.campo, c.mensaje])));
      } else {
        setError(e instanceof ErrorApi ? e.message : 'Ocurrió un error. Inténtalo de nuevo.');
      }
    } finally {
      setGuardando(false);
    }
  }

  const { curso, banco } = evaluacion;
  const errorDe = (campo: string) => errores[campo];
  const tiempoTexto =
    evaluacion.tiempo_limite_min === null ? 'sin límite' : `${evaluacion.tiempo_limite_min} min`;

  return (
    <div className={estilos.pantalla}>
      <div className={estilos.cabecera}>
        <Link href={rutas.curso(curso.id)} className={estilos.volver}>
          ← Editor del curso
        </Link>
        <p className={estilos.curso}>
          <span>{curso.titulo} · Evaluación final</span>{' '}
          <Etiqueta tono={curso.estado === 'publicado' ? 'exito' : 'neutro'}>
            {ESTADO_CURSO[curso.estado]}
          </Etiqueta>
        </p>
      </div>

      <section className={estilos.tarjeta} aria-labelledby="banco-de-la-evaluacion">
        <h2 id="banco-de-la-evaluacion" className={estilos.rotulo}>
          BANCO DE PREGUNTAS
        </h2>
        {banco === null ? (
          <Alerta tono="advertencia">
            El curso todavía no tiene banco de preguntas. Se crea junto con el curso.
          </Alerta>
        ) : (
          <>
            <p className={estilos.banco}>
              <b>{banco.nombre}</b> · {banco.preguntas} preguntas
            </p>
            <p className={estilos.nota}>
              {tx(
                'La evaluación final solo usa el banco de su curso. Cada intento sortea preguntas al azar, así cada trabajador recibe un examen distinto.',
              )}{' '}
              <Link href={rutas.banco(curso.id)}>Ver banco de preguntas</Link>
            </p>
          </>
        )}
        {evaluacion.aviso?.suficiente === true ? (
          <p className={estilos.sorteoOk}>🎲 {evaluacion.aviso.mensaje}, en orden aleatorio.</p>
        ) : null}
        {evaluacion.aviso?.suficiente === false && evaluacion.cantidad_sorteo !== null && banco ? (
          <p className={estilos.sorteoFalta} role="alert">
            ⚠ {evaluacion.aviso.mensaje} Agrega {evaluacion.cantidad_sorteo - banco.preguntas} más o
            baja la cantidad del sorteo.
          </p>
        ) : null}
      </section>

      {exito !== null ? <Alerta tono="exito">{exito}</Alerta> : null}
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}

      {banco !== null ? (
        <form
          className={estilos.tarjeta}
          aria-labelledby="configuracion-evaluacion"
          noValidate
          onSubmit={(evento) => {
            void guardar(evento);
          }}
        >
          <h2 id="configuracion-evaluacion" className={estilos.rotulo}>
            CONFIGURACIÓN DE LA EVALUACIÓN
          </h2>
          <SelectorPreguntas
            valor={formulario.sorteo}
            enBanco={banco.preguntas}
            notaMinima={numero(formulario.nota)}
            error={errorDe('cantidad_sorteo')}
            alCambiar={(sorteo) => {
              cambiar({ sorteo });
            }}
          />
          <div className={estilos.campos}>
            <CampoTexto
              etiqueta="Nota mínima (sobre 20)"
              name="nota_minima"
              inputMode="decimal"
              required
              value={formulario.nota}
              ayuda="De 11.0 a 20.0. Se copia en la matrícula al crearla: un cambio no afecta a quien ya está matriculado."
              error={errorDe('nota_minima')}
              onChange={(e) => {
                cambiar({ nota: e.target.value });
              }}
            />
          </div>

          <dl className={estilos.fijos}>
            <div>
              <dt>{tx('Intentos por trabajador')}</dt>
              <dd>{evaluacion.intentos_max}</dd>
            </div>
            <div>
              <dt>Espera entre intentos</dt>
              <dd>
                {evaluacion.espera_horas === 0
                  ? 'Sin espera (solo pruebas)'
                  : `${evaluacion.espera_horas} horas`}
              </dd>
            </div>
          </dl>
          {errorDe('intentos_max') || errorDe('espera_horas') ? (
            <p className="fs-campo__error" role="alert">
              {errorDe('intentos_max') ?? errorDe('espera_horas')}
            </p>
          ) : null}

          <fieldset className={estilos.grupo}>
            <legend className="fs-campo__etiqueta">Tiempo límite</legend>
            <Casilla
              etiqueta="Sin tiempo límite"
              checked={formulario.sinLimite}
              onChange={(e) => {
                cambiar({ sinLimite: e.target.checked });
              }}
            />
            {formulario.sinLimite ? null : (
              <CampoTexto
                etiqueta="Minutos"
                name="tiempo_limite_min"
                inputMode="numeric"
                value={formulario.tiempo}
                ayuda="De 5 a 180 minutos. Al vencer, el intento se envía con lo respondido."
                error={errorDe('tiempo_limite_min')}
                onChange={(e) => {
                  cambiar({ tiempo: e.target.value });
                }}
              />
            )}
          </fieldset>

          <Casilla
            etiqueta="Mostrar las respuestas correctas y la retroalimentación al terminar"
            ayuda={tx('Si no la marcas, el trabajador solo ve su nota y si aprobó.')}
            checked={formulario.mostrar}
            error={errorDe('mostrar_respuestas')}
            onChange={(e) => {
              cambiar({ mostrar: e.target.checked });
            }}
          />

          {rutas.catalogoGlobal ? (
            <Alerta tono="advertencia" titulo="Curso del catálogo general">
              {AVISO_CATALOGO_GLOBAL}
            </Alerta>
          ) : null}
          <div className={estilos.acciones}>
            <Boton type="submit" cargando={guardando}>
              Guardar evaluación
            </Boton>
          </div>
        </form>
      ) : null}

      <p className={estilos.resumen}>
        💡 <b>Nota mínima:</b> {nota(evaluacion.nota_minima)}/20 · <b>Intentos:</b>{' '}
        {evaluacion.intentos_max} · <b>Tiempo:</b> {tiempoTexto}
        {evaluacion.configurada ? '' : ' · Aún no se guarda la evaluación de este curso.'}
      </p>
    </div>
  );
}
