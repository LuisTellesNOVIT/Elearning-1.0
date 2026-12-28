'use client';
import { Alerta, Boton } from '@novit/ui';
import { type TipoPregunta, TEXTOS_VERDADERO_FALSO, validarPregunta } from '@novit/reglas';
import { type SubmitEvent, useId, useState } from 'react';
import { type CuerpoPregunta, DIFICULTADES, ErrorApi, pedir, type Pregunta, TIPOS } from './api';
import estilos from './banco.module.css';
import { useTexto } from '../../../components/marca';

const LETRAS = ['A', 'B', 'C', 'D'] as const;

interface Estado {
  tipo: TipoPregunta;
  dificultad: string;
  enunciado: string;
  retroalimentacion: string;
  textos: string[];
  correctas: boolean[];
}

function inicial(p: Pregunta | null): Estado {
  if (p === null) {
    return {
      tipo: 'unica',
      dificultad: '',
      enunciado: '',
      retroalimentacion: '',
      textos: ['', '', '', ''],
      correctas: [false, false, false, false],
    };
  }
  const textos = LETRAS.map((_, i) => p.alternativas[i]?.texto ?? '');
  return {
    tipo: p.tipo,
    dificultad: p.dificultad,
    enunciado: p.enunciado,
    retroalimentacion: p.retroalimentacion ?? '',
    textos,
    correctas: LETRAS.map((_, i) => p.alternativas[i]?.es_correcta ?? false),
  };
}

/** Cuerpo para la API: A–C siempre y D solo si tiene texto; en V/F, las dos fijas (RN-BAN-03). */
function cuerpo(e: Estado): CuerpoPregunta {
  const cantidad = e.tipo === 'verdadero_falso' ? 2 : e.textos[3]?.trim() ? 4 : 3;
  return {
    tipo: e.tipo,
    dificultad: e.dificultad === '' ? null : e.dificultad,
    enunciado: e.enunciado,
    retroalimentacion: e.retroalimentacion.trim() === '' ? null : e.retroalimentacion,
    alternativas: Array.from({ length: cantidad }, (_, i) => ({
      texto: e.tipo === 'verdadero_falso' ? (TEXTOS_VERDADERO_FALSO[i] ?? '') : (e.textos[i] ?? ''),
      es_correcta: e.correctas[i] === true,
    })),
  };
}

type Errores = Record<string, string>;

/**
 * «+ Nueva pregunta» y «Editar» (HU-A04, #68): opción única, opción múltiple o verdadero/falso,
 * con las validaciones de RN-BAN-02 a RN-BAN-04 en la pantalla (las mismas reglas que la API) y el
 * 409 de RN-BAN-05 que responde la API.
 */
export function FormularioPregunta({
  bancoId,
  bancoNombre,
  pregunta,
  alGuardar,
  alCancelar,
}: {
  bancoId: string;
  bancoNombre: string;
  pregunta: Pregunta | null;
  alGuardar: (p: Pregunta) => void;
  alCancelar: () => void;
}) {
  const tx = useTexto();
  const id = useId();
  const [estado, setEstado] = useState<Estado>(() => inicial(pregunta));
  const [errores, setErrores] = useState<Errores>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cambiar = (parcial: Partial<Estado>) => {
    setEstado((e) => ({ ...e, ...parcial }));
  };

  function marcar(i: number) {
    setEstado((e) => ({
      ...e,
      correctas:
        e.tipo === 'multiple'
          ? e.correctas.map((c, j) => (j === i ? !c : c))
          : e.correctas.map((_, j) => j === i),
    }));
  }

  function elegirTipo(tipo: TipoPregunta) {
    setEstado((e) => ({ ...e, tipo, correctas: [false, false, false, false] }));
    setErrores({});
  }

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = cuerpo(estado);
    const local = validarPregunta(datos);
    if (!local.ok) {
      setErrores(Object.fromEntries(local.errores.map((x) => [x.campo, x.mensaje])));
      setGeneral(null);
      return;
    }
    setErrores({});
    setGeneral(null);
    setGuardando(true);
    try {
      const guardada =
        pregunta === null
          ? await pedir<Pregunta>(`/bancos/${bancoId}/preguntas`, {
              method: 'POST',
              body: JSON.stringify(datos),
            })
          : await pedir<Pregunta>(`/preguntas/${pregunta.id}`, {
              method: 'PATCH',
              body: JSON.stringify(datos),
            });
      alGuardar(guardada);
    } catch (e) {
      if (e instanceof ErrorApi && e.campos.length > 0) {
        setErrores(Object.fromEntries(e.campos.map((c) => [c.campo, c.mensaje])));
      } else {
        setGeneral(e instanceof ErrorApi ? e.message : 'Ocurrió un error. Inténtalo de nuevo.');
      }
    } finally {
      setGuardando(false);
    }
  }

  const titulo = pregunta === null ? `Nueva pregunta para ${bancoNombre}` : 'Editar pregunta';
  const vf = estado.tipo === 'verdadero_falso';
  const filas = vf ? 2 : 4;
  const errorDe = (campo: string) => errores[campo] ?? null;

  return (
    <form
      className={estilos.formulario}
      aria-labelledby={`${id}-titulo`}
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      <h3 id={`${id}-titulo`} className={estilos.formularioTitulo}>
        {titulo}
      </h3>
      {general !== null ? (
        <Alerta tono="error" role="alert">
          {general}
        </Alerta>
      ) : null}
      <div className={estilos.filaControles}>
        <div role="group" aria-label="Tipo de pregunta" className={estilos.tipos}>
          {(Object.keys(TIPOS) as TipoPregunta[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={estado.tipo === t}
              className={estado.tipo === t ? estilos.tipoActivo : estilos.tipo}
              onClick={() => {
                elegirTipo(t);
              }}
            >
              {TIPOS[t]}
            </button>
          ))}
        </div>
        <div className={estilos.campoCorto}>
          <label htmlFor={`${id}-dificultad`} className="fs-campo__etiqueta">
            Dificultad
          </label>
          <select
            id={`${id}-dificultad`}
            name="dificultad"
            className="fs-campo__control"
            value={estado.dificultad}
            aria-invalid={errorDe('dificultad') !== null || undefined}
            aria-describedby={errorDe('dificultad') ? `${id}-dificultad-error` : undefined}
            onChange={(e) => {
              cambiar({ dificultad: e.target.value });
            }}
          >
            <option value="">Elige</option>
            {Object.entries(DIFICULTADES).map(([valor, etiqueta]) => (
              <option key={valor} value={valor}>
                {etiqueta}
              </option>
            ))}
          </select>
          {errorDe('dificultad') ? (
            <p id={`${id}-dificultad-error`} className="fs-campo__error">
              {errorDe('dificultad')}
            </p>
          ) : null}
        </div>
      </div>

      <div className="fs-campo">
        <label htmlFor={`${id}-enunciado`} className="fs-campo__etiqueta">
          Enunciado
        </label>
        <textarea
          id={`${id}-enunciado`}
          name="enunciado"
          className="fs-campo__control"
          rows={3}
          maxLength={600}
          placeholder="Ej.: ¿Qué se debe verificar antes de intervenir un equipo bloqueado?"
          value={estado.enunciado}
          aria-invalid={errorDe('enunciado') !== null || undefined}
          aria-describedby={errorDe('enunciado') ? `${id}-enunciado-error` : undefined}
          onChange={(e) => {
            cambiar({ enunciado: e.target.value });
          }}
        />
        {errorDe('enunciado') ? (
          <p id={`${id}-enunciado-error`} className="fs-campo__error">
            {errorDe('enunciado')}
          </p>
        ) : null}
      </div>

      <fieldset className={estilos.alternativas}>
        <legend className="fs-campo__etiqueta">
          Alternativas{' '}
          <span className={estilos.ayuda}>
            · marca con el círculo la correcta
            {estado.tipo === 'multiple' ? ' (en opción múltiple, marca dos o más)' : ''}
          </span>
        </legend>
        {Array.from({ length: filas }, (_, i) => {
          const letra = LETRAS[i] ?? 'A';
          const texto = vf ? (TEXTOS_VERDADERO_FALSO[i] ?? '') : (estado.textos[i] ?? '');
          const errorTexto = errorDe(`alternativas.${i}.texto`);
          return (
            <div key={letra} className={estilos.alternativa}>
              <button
                type="button"
                role={estado.tipo === 'multiple' ? 'checkbox' : 'radio'}
                aria-checked={estado.correctas[i] === true}
                aria-label={`Marcar ${letra} como correcta`}
                className={estado.correctas[i] ? estilos.marcaActiva : estilos.marca}
                onClick={() => {
                  marcar(i);
                }}
              >
                {estado.correctas[i] ? '✓' : letra}
              </button>
              <div className={estilos.alternativaCampo}>
                <input
                  className="fs-campo__control"
                  name={`alternativa_${letra.toLowerCase()}`}
                  aria-label={`Alternativa ${letra}`}
                  placeholder={i === 3 ? `Alternativa ${letra} (opcional)` : `Alternativa ${letra}`}
                  value={texto}
                  readOnly={vf}
                  maxLength={300}
                  aria-invalid={errorTexto !== null || undefined}
                  onChange={(e) => {
                    const textos = [...estado.textos];
                    textos[i] = e.target.value;
                    cambiar({ textos });
                  }}
                />
                {errorTexto ? <p className="fs-campo__error">{errorTexto}</p> : null}
              </div>
            </div>
          );
        })}
        {errorDe('alternativas') ? (
          <p className="fs-campo__error" role="alert">
            {errorDe('alternativas')}
          </p>
        ) : null}
      </fieldset>

      <div className="fs-campo">
        <label htmlFor={`${id}-retro`} className="fs-campo__etiqueta">
          {tx('Retroalimentación (se muestra al trabajador después de enviar el examen)')}
        </label>
        <input
          id={`${id}-retro`}
          name="retroalimentacion"
          className="fs-campo__control"
          maxLength={600}
          placeholder="¿Por qué esa es la respuesta correcta?"
          value={estado.retroalimentacion}
          aria-invalid={errorDe('retroalimentacion') !== null || undefined}
          onChange={(e) => {
            cambiar({ retroalimentacion: e.target.value });
          }}
        />
        {errorDe('retroalimentacion') ? (
          <p className="fs-campo__error">{errorDe('retroalimentacion')}</p>
        ) : null}
      </div>

      <div className={estilos.acciones}>
        <Boton variante="secundario" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton type="submit" cargando={guardando}>
          Guardar pregunta
        </Boton>
      </div>
    </form>
  );
}
