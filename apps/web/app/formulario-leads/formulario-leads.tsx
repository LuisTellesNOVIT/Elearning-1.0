'use client';
/**
 * Formulario público de leads (HU-S03 #92; RN-LEA-01, RN-LEA-02; CP-LEA-01, CP-LEA-03, CP-LEA-08).
 * Empresa, contacto, correo, celular, rango de trabajadores y la privacidad son obligatorios; cargo,
 * RUC y mensaje, opcionales. El envío y el captcha están en lib/envio-lead.ts.
 */
import { ETIQUETAS_RANGO_TRABAJADORES, LARGOS_LEAD, RANGOS_TRABAJADORES } from '@novit/reglas';
import { Alerta, Boton, CampoSeleccion, CampoTexto, LogoAseguradora, PieOperador } from '@novit/ui';
import { useId } from 'react';
import { PermisosLead } from '../../components/permisos-lead';
import { useEnvioLead } from '../../lib/envio-lead';
import estilos from './formulario-leads.module.css';

const RANGOS = RANGOS_TRABAJADORES.map((valor) => ({
  valor,
  etiqueta: ETIQUETAS_RANGO_TRABAJADORES[valor],
}));

export function FormularioLeads() {
  const { estado, enviando, campo, turnstile, enviar } = useEnvioLead();

  return (
    <div className={estilos.fondo}>
      <main className={estilos.columna} id="contenido">
        <div className={estilos.marca}>
          <LogoAseguradora alto={40} />
        </div>
        <h1 className={estilos.titulo}>Capacita a tus trabajadores en prevención</h1>
        <p className={estilos.intro}>
          Déjanos tus datos y un asesor de FeSeguros te contactará para contarte cómo funciona la
          Escuela de Prevención.
        </p>
        {estado.tipo === 'enviado' ? (
          <Alerta tono="exito" titulo="Solicitud enviada">
            {estado.mensaje}
          </Alerta>
        ) : (
          <form
            className={estilos.formulario}
            aria-labelledby="titulo-formulario-leads"
            noValidate
            onSubmit={(evento) => {
              evento.preventDefault();
              void enviar(new FormData(evento.currentTarget));
            }}
          >
            <h2 id="titulo-formulario-leads" className={estilos.oculto}>
              Tus datos
            </h2>
            {estado.mensaje !== null ? (
              <Alerta tono="error" role="alert">
                {estado.mensaje}
              </Alerta>
            ) : null}
            <CampoTexto
              name="empresa_nombre"
              etiqueta="Empresa"
              autoComplete="organization"
              maxLength={LARGOS_LEAD.empresa_nombre}
              required
              error={campo('empresa_nombre')}
            />
            <CampoTexto
              name="ruc"
              etiqueta="RUC"
              inputMode="numeric"
              autoComplete="off"
              maxLength={11}
              ayuda="Opcional. 11 dígitos."
              error={campo('ruc')}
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
              name="cargo"
              etiqueta="Cargo"
              autoComplete="organization-title"
              maxLength={LARGOS_LEAD.cargo}
              ayuda="Opcional."
              error={campo('cargo')}
            />
            <CampoTexto
              name="email"
              type="email"
              etiqueta="Correo"
              autoComplete="email"
              required
              error={campo('email')}
            />
            <CampoTexto
              name="celular"
              type="tel"
              etiqueta="Celular"
              inputMode="numeric"
              autoComplete="tel-national"
              ayuda="9 dígitos."
              required
              error={campo('celular')}
            />
            <CampoSeleccion
              name="rango_trabajadores"
              etiqueta="N.º de trabajadores"
              marcador="Seleccionar"
              opciones={RANGOS}
              required
              error={campo('rango_trabajadores')}
            />
            <MensajeOpcional error={campo('mensaje')} />
            <PermisosLead campo={campo} turnstile={turnstile} />
            <Boton type="submit" bloque cargando={enviando}>
              Enviar
            </Boton>
          </form>
        )}
        <div className={estilos.pie}>
          <PieOperador />
        </div>
      </main>
    </div>
  );
}

function MensajeOpcional({ error }: { error: string | null }) {
  const id = useId();
  return (
    <div>
      <label className={estilos.etiqueta} htmlFor={id}>
        Mensaje <span className={estilos.ayuda}>(opcional)</span>
      </label>
      <textarea
        id={id}
        name="mensaje"
        className={estilos.textarea}
        maxLength={LARGOS_LEAD.mensaje}
        aria-invalid={error !== null ? true : undefined}
        aria-describedby={error !== null ? `${id}-error` : undefined}
      />
      {error !== null ? (
        <p id={`${id}-error`} className={estilos.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
