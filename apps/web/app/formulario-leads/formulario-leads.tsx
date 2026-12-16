'use client';
/**
 * Formulario público de leads (HU-S03 #92; RN-LEA-01, RN-LEA-02; CP-LEA-01, CP-LEA-03, CP-LEA-08).
 * Empresa, contacto, correo, celular, rango de trabajadores y la privacidad son obligatorios; cargo,
 * RUC y mensaje, opcionales. Con `NEXT_PUBLIC_TURNSTILE_SITIO` muestra el captcha de Cloudflare
 * Turnstile; sin él (local y CI), una casilla de captcha de prueba.
 */
import {
  CLAVES_UTM,
  ETIQUETAS_RANGO_TRABAJADORES,
  LARGOS_LEAD,
  RANGOS_TRABAJADORES,
} from '@novit/reglas';
import {
  Alerta,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Casilla,
  LogoAseguradora,
  PieOperador,
} from '@novit/ui';
import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import estilos from './formulario-leads.module.css';

const SITIO_TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITIO ?? '';
const URL_PRIVACIDAD = process.env.NEXT_PUBLIC_LEADS_PRIVACIDAD_URL ?? '';
/** Respuesta que acepta el captcha de prueba de la API (CAPTCHA_DRIVER=prueba). */
const TOKEN_CAPTCHA_PRUEBA = 'prueba-captcha-ok';

const RANGOS = RANGOS_TRABAJADORES.map((valor) => ({
  valor,
  etiqueta: ETIQUETAS_RANGO_TRABAJADORES[valor],
}));

interface CampoConError {
  campo: string;
  mensaje: string;
}

type Estado =
  | { tipo: 'editando'; mensaje: string | null; campos: readonly CampoConError[] }
  | { tipo: 'enviado'; mensaje: string };

declare global {
  interface Window {
    turnstile?: {
      render: (
        elemento: HTMLElement,
        opciones: {
          sitekey: string;
          language?: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
        },
      ) => string;
      reset: (id?: string) => void;
    };
  }
}

const texto = (valor: FormDataEntryValue | null): string =>
  typeof valor === 'string' ? valor.trim() : '';
const opcional = (valor: FormDataEntryValue | null): string | null => {
  const t = texto(valor);
  return t === '' ? null : t;
};

/** Los utm de la URL de la página (y de la que la enmarca, si la pasa en la consulta). */
function leerUtm(): Record<string, string> | null {
  const p = new URLSearchParams(window.location.search);
  const utm: Record<string, string> = {};
  for (const clave of CLAVES_UTM) {
    const valor = p.get(clave)?.trim();
    if (valor) utm[clave] = valor.slice(0, 150);
  }
  return Object.keys(utm).length > 0 ? utm : null;
}

export function FormularioLeads() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'editando', mensaje: null, campos: [] });
  const [enviando, setEnviando] = useState(false);
  const [captcha, setCaptcha] = useState('');
  const turnstile = useRef<HTMLDivElement>(null);
  const idTurnstile = useRef<string | null>(null);
  const idCaptcha = useId();

  // Cloudflare Turnstile, solo si hay clave del sitio.
  useEffect(() => {
    if (SITIO_TURNSTILE === '' || turnstile.current === null) return;
    const contenedor = turnstile.current;
    const pintar = () => {
      if (window.turnstile === undefined || idTurnstile.current !== null) return;
      idTurnstile.current = window.turnstile.render(contenedor, {
        sitekey: SITIO_TURNSTILE,
        language: 'es',
        callback: setCaptcha,
        'expired-callback': () => {
          setCaptcha('');
        },
      });
    };
    if (window.turnstile !== undefined) {
      pintar();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.addEventListener('load', pintar);
    document.head.appendChild(script);
  }, []);

  async function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const aseguradora = new URLSearchParams(window.location.search).get('aseguradora');
    const respuestaCaptcha =
      SITIO_TURNSTILE === ''
        ? datos.get('captcha') === 'on'
          ? TOKEN_CAPTCHA_PRUEBA
          : ''
        : captcha;
    setEnviando(true);
    try {
      const r = await fetch('/v1/public/leads', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          empresa_nombre: texto(datos.get('empresa_nombre')),
          ruc: opcional(datos.get('ruc')),
          contacto_nombre: texto(datos.get('contacto_nombre')),
          cargo: opcional(datos.get('cargo')),
          email: texto(datos.get('email')),
          celular: texto(datos.get('celular')),
          rango_trabajadores: texto(datos.get('rango_trabajadores')),
          mensaje: opcional(datos.get('mensaje')),
          acepta_privacidad: datos.get('acepta_privacidad') === 'on',
          captcha: respuestaCaptcha,
          utm: leerUtm(),
          ...(aseguradora ? { aseguradora_id: aseguradora } : {}),
        }),
      });
      const cuerpo = (await r.json().catch(() => null)) as {
        mensaje?: string;
        error?: { mensaje?: string; fields?: CampoConError[] };
      } | null;
      if (r.ok) {
        setEstado({
          tipo: 'enviado',
          mensaje: cuerpo?.mensaje ?? '¡Gracias! Te contactaremos pronto.',
        });
        return;
      }
      setEstado({
        tipo: 'editando',
        mensaje: cuerpo?.error?.mensaje ?? 'No pudimos enviar tus datos. Inténtalo de nuevo.',
        campos: cuerpo?.error?.fields ?? [],
      });
      if (SITIO_TURNSTILE !== '' && window.turnstile !== undefined) {
        window.turnstile.reset(idTurnstile.current ?? undefined);
        setCaptcha('');
      }
    } catch {
      setEstado({
        tipo: 'editando',
        mensaje: 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.',
        campos: [],
      });
    } finally {
      setEnviando(false);
    }
  }

  const campo = (nombre: string) =>
    estado.tipo === 'editando'
      ? (estado.campos.find((c) => c.campo === nombre)?.mensaje ?? null)
      : null;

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
              void enviar(evento);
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
            <Casilla
              name="acepta_privacidad"
              etiqueta={
                URL_PRIVACIDAD !== '' ? (
                  <>
                    Acepto la{' '}
                    <a href={URL_PRIVACIDAD} target="_blank" rel="noopener noreferrer">
                      política de privacidad
                    </a>
                  </>
                ) : (
                  'Acepto la política de privacidad'
                )
              }
              error={campo('acepta_privacidad')}
            />
            {SITIO_TURNSTILE !== '' ? (
              <div>
                <div ref={turnstile} />
                {campo('captcha') !== null ? (
                  <p className={estilos.error} id={idCaptcha}>
                    {campo('captcha')}
                  </p>
                ) : null}
              </div>
            ) : (
              <Casilla
                name="captcha"
                etiqueta="No soy un robot (captcha de prueba)"
                error={campo('captcha')}
              />
            )}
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
