'use client';
/**
 * Editor de una plantilla de correo (T-135 #562). El texto lo cambia solo NOVIT (RN-NOT-08); los días,
 * el umbral o la frecuencia, quien tenga `puede.configurar` (RN-NOT-09).
 */
import { Boton, CampoTexto, Etiqueta, Icono } from '@novit/ui';
import { type ReactNode, useId, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { Frecuencia, Plantilla } from './api';
import {
  type Borrador,
  DIAS,
  type ErroresPlantilla,
  esOriginal,
  FRECUENCIAS,
  horas,
  LIMITES,
  nombreDato,
  textoMomento,
  tieneCambios,
} from './borrador';
import { IconoDiseno } from './icono-diseno';
import estilos from './plantillas-correo.module.css';

export type AccionEditor = 'guardar' | 'probar' | 'restablecer';

export function EditorPlantilla({
  plantilla: p,
  borrador: b,
  errores,
  ocupado,
  alCambiar,
  alGuardar,
  alProbar,
  alRestablecer,
}: {
  plantilla: Plantilla;
  borrador: Borrador;
  errores: ErroresPlantilla;
  ocupado: AccionEditor | null;
  alCambiar: (cambio: Partial<Borrador>) => void;
  alGuardar: () => void;
  alProbar: () => void;
  alRestablecer: () => void;
}) {
  const id = useId();
  // El dato se agrega donde se estaba escribiendo: en el asunto o, si no, en el mensaje.
  const ultimo = useRef<'asunto' | 'mensaje'>('mensaje');
  const conCambios = tieneCambios(p, b);
  const puedeGuardar = p.puede.editar_texto || p.puede.configurar;

  function agregar(variable: string) {
    const campo = ultimo.current;
    const control = document.getElementById(`${id}-${campo}`) as
      HTMLInputElement | HTMLTextAreaElement | null;
    const texto = b[campo];
    const desde = control?.selectionStart ?? texto.length;
    const hasta = control?.selectionEnd ?? desde;
    const dato = `{{${variable}}}`;
    flushSync(() => {
      alCambiar({ [campo]: texto.slice(0, desde) + dato + texto.slice(hasta) });
    });
    control?.focus();
    control?.setSelectionRange(desde + dato.length, desde + dato.length);
  }

  return (
    <form
      className={estilos.editor}
      aria-label={`Editar «${p.nombre}»`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (conCambios && Object.keys(errores).length === 0) alGuardar();
      }}
    >
      <header className={estilos.encabezado}>
        <IconoDiseno diseno={p.diseno} grande />
        <div>
          <h2>{p.nombre}</h2>
          <p className={estilos.etiquetas}>
            {p.fija ? (
              <Etiqueta tono="info">Siempre activa</Etiqueta>
            ) : (
              <Etiqueta tono={p.activa ? 'exito' : 'neutro'}>
                {p.activa ? 'Activa' : 'Desactivada'}
              </Etiqueta>
            )}
            {p.nueva ? <Etiqueta tono="info">Nueva</Etiqueta> : null}
            {conCambios ? <Etiqueta tono="advertencia">Sin guardar</Etiqueta> : null}
          </p>
        </div>
      </header>

      <div className={estilos.momento}>
        <Icono nombre="reloj" tamano={18} />
        <div>
          <h3>Cuándo se envía</h3>
          <p>{p.cuando}.</p>
          {p.config === null ? null : p.puede.configurar ? (
            <Momento plantilla={p} borrador={b} error={errores.config} alCambiar={alCambiar} />
          ) : (
            <p className={estilos.momentoFijo}>{textoMomento(p.config)}</p>
          )}
        </div>
      </div>

      {p.puede.editar_texto ? (
        <>
          <CampoTexto
            id={`${id}-asunto`}
            etiqueta="Asunto"
            value={b.asunto}
            error={errores.asunto ?? null}
            onFocus={() => {
              ultimo.current = 'asunto';
            }}
            onChange={(e) => {
              alCambiar({ asunto: e.target.value });
            }}
          />
          <div className="fs-campo">
            <label htmlFor={`${id}-mensaje`} className="fs-campo__etiqueta">
              Mensaje
            </label>
            <textarea
              id={`${id}-mensaje`}
              className={`fs-campo__control ${estilos.mensaje}`}
              value={b.mensaje}
              aria-invalid={errores.mensaje !== undefined || undefined}
              aria-describedby={errores.mensaje !== undefined ? `${id}-mensaje-error` : undefined}
              onFocus={() => {
                ultimo.current = 'mensaje';
              }}
              onChange={(e) => {
                alCambiar({ mensaje: e.target.value });
              }}
            />
            {errores.mensaje !== undefined ? (
              <p id={`${id}-mensaje-error`} className="fs-campo__error">
                {errores.mensaje}
              </p>
            ) : null}
          </div>
          {p.variables.length > 0 ? (
            <div role="group" aria-labelledby={`${id}-datos`} className={estilos.datos}>
              <h3 id={`${id}-datos`}>Agregar un dato de la persona</h3>
              <div>
                {p.variables.map((v) => (
                  <button
                    key={v}
                    type="button"
                    title={`Agrega {{${v}}} donde está el cursor`}
                    onClick={() => {
                      agregar(v);
                    }}
                  >
                    <Icono nombre="agregar" tamano={14} />
                    {nombreDato(v)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {p.original.boton !== null ? (
            <CampoTexto
              etiqueta="Texto del botón"
              maxLength={LIMITES.boton}
              value={b.boton}
              error={errores.boton ?? null}
              onChange={(e) => {
                alCambiar({ boton: e.target.value });
              }}
            />
          ) : null}
        </>
      ) : (
        <Nota icono="info" tono="info">
          El texto de los correos lo edita NOVIT. Míralo en la vista previa.
        </Nota>
      )}

      {p.fija ? (
        <Nota icono="candado">
          Es un correo de seguridad o acceso.{' '}
          {p.puede.editar_texto
            ? 'Se puede cambiar el texto, pero no desactivar'
            : 'No se desactiva'}
          : sin él, la persona no podría entrar o no sabría de un cambio en su cuenta.
        </Nota>
      ) : null}
      {p.nota !== null ? <Nota icono="info">{p.nota}</Nota> : null}

      <div className={estilos.acciones}>
        {puedeGuardar ? (
          <Boton
            type="submit"
            cargando={ocupado === 'guardar'}
            disabled={!conCambios || Object.keys(errores).length > 0 || ocupado !== null}
          >
            Guardar cambios
          </Boton>
        ) : null}
        <Boton
          variante="secundario"
          cargando={ocupado === 'probar'}
          disabled={ocupado !== null}
          onClick={alProbar}
        >
          Enviarme una prueba
        </Boton>
        {p.puede.editar_texto ? (
          <Boton
            variante="secundario"
            cargando={ocupado === 'restablecer'}
            disabled={(esOriginal(p) && !conCambios) || ocupado !== null}
            onClick={alRestablecer}
          >
            Volver al original
          </Boton>
        ) : null}
      </div>
      {conCambios ? (
        <p className={estilos.apoyo}>La prueba se envía con el último texto guardado.</p>
      ) : null}
    </form>
  );
}

function Nota({
  icono,
  tono = 'aviso',
  children,
}: {
  icono: 'candado' | 'info';
  tono?: 'aviso' | 'info';
  children: ReactNode;
}) {
  return (
    <p className={`${estilos.nota} ${tono === 'info' ? estilos.notaInfo : ''}`}>
      <Icono nombre={icono} tamano={18} />
      <span>{children}</span>
    </p>
  );
}

/** Días, porcentaje, o frecuencia con su día y su hora (RN-NOT-09). */
function Momento({
  plantilla,
  borrador: b,
  error,
  alCambiar,
}: {
  plantilla: Plantilla;
  borrador: Borrador;
  error?: string;
  alCambiar: (cambio: Partial<Borrador>) => void;
}) {
  const id = useId();
  const c = plantilla.config;
  if (c === null) return null;
  if (c.tipo !== 'frecuencia') {
    const unidad = c.etiqueta ?? (c.tipo === 'dias' ? 'días' : '%');
    return (
      <>
        <div className={estilos.controles}>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={c.tipo === 'dias' ? 90 : 100}
            className={`fs-campo__control ${estilos.numero}`}
            aria-labelledby={`${id}-unidad`}
            aria-invalid={error !== undefined || undefined}
            aria-describedby={error !== undefined ? `${id}-error` : undefined}
            value={b.valor}
            onChange={(e) => {
              alCambiar({ valor: e.target.value });
            }}
          />
          <span id={`${id}-unidad`}>{unidad}</span>
        </div>
        {error !== undefined ? (
          <p id={`${id}-error`} className="fs-campo__error">
            {error}
          </p>
        ) : null}
      </>
    );
  }
  const dias = DIAS[b.frecuencia];
  return (
    <>
      <div className={estilos.controles}>
        <select
          className="fs-campo__control"
          aria-label="Frecuencia"
          value={b.frecuencia}
          onChange={(e) => {
            alCambiar({ frecuencia: e.target.value as Frecuencia, dia: 1 });
          }}
        >
          {FRECUENCIAS.map((f) => (
            <option key={f.valor} value={f.valor}>
              {f.etiqueta}
            </option>
          ))}
        </select>
        {dias.length > 0 ? (
          <select
            className="fs-campo__control"
            aria-label="Día"
            value={b.dia}
            onChange={(e) => {
              alCambiar({ dia: Number(e.target.value) });
            }}
          >
            {dias.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.etiqueta}
              </option>
            ))}
          </select>
        ) : null}
        <select
          className="fs-campo__control"
          aria-label="Hora"
          value={b.hora}
          onChange={(e) => {
            alCambiar({ hora: e.target.value });
          }}
        >
          {horas(b.hora).map((h) => (
            <option key={h}>{h}</option>
          ))}
        </select>
      </div>
      {error !== undefined ? <p className="fs-campo__error">{error}</p> : null}
    </>
  );
}
