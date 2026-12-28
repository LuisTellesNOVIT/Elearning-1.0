'use client';
/**
 * Modo de pruebas del correo (T-135 #562, RN-NOT-10): encendido, todo llega a un solo buzón; apagado,
 * a cada usuario. Solo la ve NOVIT. Sin el dominio verificado no se puede apagar.
 */
import { Boton, Icono, Ventana } from '@novit/ui';
import { type SubmitEvent, useId, useState } from 'react';
import { cambiarModoPruebas, mensajeDeError, type ModoPruebas } from './api';
import { Interruptor } from './interruptor';
import estilos from './plantillas-correo.module.css';
import { useTexto } from '../../../components/marca';

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function BarraPruebas({
  modo,
  alCambiar,
  avisar,
}: {
  modo: ModoPruebas;
  alCambiar: (m: ModoPruebas) => void;
  avisar: (tono: 'exito' | 'error', texto: string) => void;
}) {
  const tx = useTexto();
  const id = useId();
  const [correo, setCorreo] = useState(modo.correo ?? '');
  const [error, setError] = useState<string | null>(null);
  const [preguntando, setPreguntando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const cambioBuzon = correo.trim() !== (modo.correo ?? '');

  async function enviar(cambio: { activo: boolean; correo?: string }, exito: string) {
    setOcupado(true);
    setError(null);
    try {
      const m = await cambiarModoPruebas(cambio);
      alCambiar(m);
      setCorreo(m.correo ?? '');
      avisar('exito', exito);
    } catch (e) {
      const mensaje = mensajeDeError(e, 'No pudimos cambiar el modo de pruebas.');
      if (cambio.activo) setError(mensaje);
      else avisar('error', mensaje);
    } finally {
      setOcupado(false);
      setPreguntando(false);
    }
  }

  function guardarBuzon(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const nuevo = correo.trim();
    if (!CORREO.test(nuevo)) {
      setError('Escribe un correo válido.');
      return;
    }
    void enviar({ activo: true, correo: nuevo }, `Los correos de prueba llegarán a ${nuevo}.`);
  }

  function alternar() {
    if (!modo.activo) void enviar({ activo: true }, 'Modo de pruebas encendido.');
    else if (modo.se_puede_apagar) setPreguntando(true);
    else {
      avisar('error', 'Para apagar el modo de pruebas falta verificar el dominio de correo.');
    }
  }

  return (
    <section
      className={`${estilos.modo} ${modo.activo ? '' : estilos.modoApagado}`}
      aria-label="Modo de pruebas del correo"
    >
      <Interruptor
        encendido={modo.activo}
        etiqueta="Modo de pruebas"
        tono="aviso"
        ocupado={ocupado}
        bloqueado={modo.activo && !modo.se_puede_apagar}
        descritoPor={`${id}-estado`}
        alCambiar={alternar}
      />
      <div className={estilos.modoTexto} id={`${id}-estado`}>
        <strong>{modo.activo ? 'Modo de pruebas encendido' : 'Modo de pruebas apagado'}</strong>
        <span>
          {modo.activo
            ? 'Todos los correos llegan solo a este buzón. Ningún usuario los recibe.'
            : 'Cada correo llega al usuario que le corresponde.'}
        </span>
        {modo.activo && !modo.se_puede_apagar ? (
          <span className={estilos.modoBloqueo}>
            <Icono nombre="candado" tamano={15} />
            Para apagarlo falta verificar el dominio de correo.
          </span>
        ) : null}
      </div>
      {modo.activo || error !== null ? (
        <form className={estilos.buzon} onSubmit={guardarBuzon} noValidate>
          <label htmlFor={`${id}-buzon`}>Correo que recibe todo</label>
          <div className={estilos.buzonFila}>
            <input
              id={`${id}-buzon`}
              type="email"
              inputMode="email"
              autoComplete="off"
              maxLength={120}
              className="fs-campo__control"
              value={correo}
              aria-invalid={error !== null || undefined}
              aria-describedby={error !== null ? `${id}-error` : undefined}
              onChange={(e) => {
                setCorreo(e.target.value);
                setError(null);
              }}
            />
            {cambioBuzon ? (
              <Boton type="submit" cargando={ocupado}>
                Guardar
              </Boton>
            ) : null}
          </div>
          {error !== null ? (
            <p id={`${id}-error`} role="alert" className="fs-campo__error">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
      <Ventana
        abierta={preguntando}
        titulo="¿Enviar los correos a los usuarios?"
        descripcion={tx(
          'Desde ese momento, trabajadores, supervisores y admins recibirán los avisos activos.',
        )}
        alCerrar={() => {
          setPreguntando(false);
        }}
        acciones={
          <>
            <Boton
              variante="secundario"
              onClick={() => {
                setPreguntando(false);
              }}
            >
              Seguir en pruebas
            </Boton>
            <Boton
              cargando={ocupado}
              onClick={() =>
                void enviar(
                  { activo: false },
                  'Modo de pruebas apagado. Cada correo irá a su usuario.',
                )
              }
            >
              Sí, enviar a los usuarios
            </Boton>
          </>
        }
      />
    </section>
  );
}
