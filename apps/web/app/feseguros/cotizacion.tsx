'use client';
/**
 * Cotización corta de la landing (T-161 #603): primero RUC y celular; al validarlos aparecen los
 * demás datos que exige RN-LEA-01. Se envía al mismo POST /public/leads del formulario para insertar,
 * con lo que le interesa a la empresa en el mensaje.
 */
import {
  ETIQUETAS_RANGO_TRABAJADORES,
  LARGOS_LEAD,
  normalizarCelularLead,
  RANGOS_TRABAJADORES,
  validarRuc,
} from '@novit/reglas';
import { Alerta, Boton, CampoSeleccion, CampoTexto } from '@novit/ui';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { PermisosLead } from '../../components/permisos-lead';
import { useEnvioLead } from '../../lib/envio-lead';
import estilos from './landing.module.css';

const RANGOS = RANGOS_TRABAJADORES.map((valor) => ({
  valor,
  etiqueta: ETIQUETAS_RANGO_TRABAJADORES[valor],
}));
const INTERESES = ['SCTR', 'Vida Ley', 'Escuela de Prevención'] as const;

/** Sin datos, la de FeSeguros; la landing de otra marca pasa los suyos (T-179 #635). */
export function Cotizacion({
  marca,
  intereses = INTERESES,
  sinMarcar = ['Vida Ley'],
  accion = 'Quiero cotizar',
}: {
  /** `aseguradora.clave` que recibe la solicitud. */
  marca?: string;
  intereses?: readonly string[];
  /** Los que empiezan sin marcar. */
  sinMarcar?: readonly string[];
  accion?: string;
}) {
  const { estado, enviando, campo, turnstile, enviar: enviarLead } = useEnvioLead(marca);
  const [completo, setCompleto] = useState(false);
  const [previos, setPrevios] = useState<{ ruc: string | null; celular: string | null }>({
    ruc: null,
    celular: null,
  });
  const resto = useRef<HTMLDivElement>(null);
  const listo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (completo) resto.current?.querySelector('input')?.focus();
  }, [completo]);
  useEffect(() => {
    if (estado.tipo === 'enviado') listo.current?.focus();
  }, [estado.tipo]);

  function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const ruc = validarRuc(datos.get('ruc'));
    const celular = normalizarCelularLead(datos.get('celular'));
    setPrevios({
      ruc: ruc.ok ? null : ruc.error.mensaje,
      celular: celular.ok ? null : celular.error.mensaje,
    });
    if (!ruc.ok || !celular.ok) return;
    if (!completo) {
      setCompleto(true);
      return;
    }
    const elegidos = intereses.filter((i) => datos.getAll('interes').includes(i)).join(', ');
    void enviarLead(datos, elegidos === '' ? '' : `Le interesa: ${elegidos}.`);
  }

  if (estado.tipo === 'enviado') {
    return (
      <div id="cotizar" className={estilos.formulario} ref={listo} tabIndex={-1}>
        <Alerta tono="exito" titulo="Solicitud enviada">
          {estado.mensaje}
        </Alerta>
      </div>
    );
  }
  return (
    <form
      id="cotizar"
      className={estilos.formulario}
      aria-label="Cotización para mi empresa"
      noValidate
      onSubmit={enviar}
    >
      {estado.mensaje !== null ? (
        <Alerta tono="error" role="alert">
          {estado.mensaje}
        </Alerta>
      ) : null}
      <div className={estilos.par}>
        <CampoTexto
          name="ruc"
          etiqueta="RUC de tu empresa"
          inputMode="numeric"
          autoComplete="off"
          maxLength={11}
          required
          error={previos.ruc ?? campo('ruc')}
        />
        <CampoTexto
          name="celular"
          type="tel"
          etiqueta="Celular"
          inputMode="tel"
          autoComplete="tel-national"
          required
          error={previos.celular ?? campo('celular')}
        />
      </div>
      <div className={estilos.resto} ref={resto} hidden={!completo}>
        <p className={estilos.casi}>Ya casi. ¿Con quién coordinamos?</p>
        <div className={estilos.par}>
          <CampoTexto
            name="empresa_nombre"
            etiqueta="Empresa"
            autoComplete="organization"
            maxLength={LARGOS_LEAD.empresa_nombre}
            required
            error={campo('empresa_nombre')}
          />
          <CampoTexto
            name="contacto_nombre"
            etiqueta="Nombre y apellido"
            autoComplete="name"
            maxLength={LARGOS_LEAD.contacto_nombre}
            required
            error={campo('contacto_nombre')}
          />
          <CampoTexto
            name="email"
            type="email"
            etiqueta="Correo"
            autoComplete="email"
            required
            error={campo('email')}
          />
          <CampoSeleccion
            name="rango_trabajadores"
            etiqueta="N.º de trabajadores"
            marcador="Seleccionar"
            opciones={RANGOS}
            required
            error={campo('rango_trabajadores')}
          />
        </div>
        <fieldset className={estilos.intereses}>
          <legend>¿Qué te interesa?</legend>
          {intereses.map((interes) => (
            <label key={interes}>
              <input
                type="checkbox"
                name="interes"
                value={interes}
                defaultChecked={!sinMarcar.includes(interes)}
              />
              {interes}
            </label>
          ))}
        </fieldset>
        <PermisosLead campo={campo} turnstile={turnstile} />
      </div>
      <Boton type="submit" bloque cargando={enviando} className={estilos.enviar}>
        {completo ? 'Enviar mi solicitud' : accion}
      </Boton>
    </form>
  );
}
