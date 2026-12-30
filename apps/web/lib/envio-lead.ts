'use client';
/**
 * Envío del formulario público de leads (HU-S03 #92; RN-LEA-01, RN-LEA-02). Lo comparten el formulario
 * para insertar (/formulario-leads) y la landing de FeSeguros (T-161 #603). Con
 * `NEXT_PUBLIC_TURNSTILE_SITIO` usa el captcha de Cloudflare Turnstile; sin él (local y CI), una
 * casilla de captcha de prueba.
 */
import { CLAVES_UTM } from '@novit/reglas';
import { type RefCallback, useEffect, useRef, useState } from 'react';

export const SITIO_TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITIO ?? '';
export const URL_PRIVACIDAD = process.env.NEXT_PUBLIC_LEADS_PRIVACIDAD_URL ?? '';
/** Respuesta que acepta el captcha de prueba de la API (CAPTCHA_DRIVER=prueba). */
const TOKEN_CAPTCHA_PRUEBA = 'prueba-captcha-ok';

export interface CampoConError {
  campo: string;
  mensaje: string;
}

export type EstadoLead =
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

export interface EnvioLead {
  estado: EstadoLead;
  enviando: boolean;
  turnstile: RefCallback<HTMLDivElement>;
  enviar: (datos: FormData, mensajeExtra?: string) => Promise<void>;
  campo: (nombre: string) => string | null;
}

/** `marca`: `aseguradora.clave` que recibe la solicitud; sin ella, la predeterminada (T-179 #635). */
export function useEnvioLead(marca?: string): EnvioLead {
  const [estado, setEstado] = useState<EstadoLead>({ tipo: 'editando', mensaje: null, campos: [] });
  const [enviando, setEnviando] = useState(false);
  const [captcha, setCaptcha] = useState('');
  const [contenedor, turnstile] = useState<HTMLDivElement | null>(null);
  const idTurnstile = useRef<string | null>(null);

  // Cloudflare Turnstile, solo si hay clave del sitio.
  useEffect(() => {
    if (SITIO_TURNSTILE === '' || contenedor === null) return;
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
  }, [contenedor]);

  /** `mensajeExtra` va delante del mensaje de la persona (p. ej. qué seguros le interesan). */
  async function enviar(datos: FormData, mensajeExtra = '') {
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
          mensaje: [mensajeExtra, texto(datos.get('mensaje'))].filter(Boolean).join('\n') || null,
          acepta_privacidad: datos.get('acepta_privacidad') === 'on',
          captcha: respuestaCaptcha,
          utm: leerUtm(),
          ...(aseguradora ? { aseguradora_id: aseguradora } : marca !== undefined ? { marca } : {}),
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

  return { estado, enviando, turnstile, enviar, campo };
}
