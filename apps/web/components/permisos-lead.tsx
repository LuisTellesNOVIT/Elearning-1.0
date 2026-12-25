'use client';
import { Casilla } from '@novit/ui';
import { useId } from 'react';
import { type EnvioLead, SITIO_TURNSTILE, URL_PRIVACIDAD } from '../lib/envio-lead';
import estilos from './permisos-lead.module.css';

/** La privacidad y el captcha, obligatorios en todo formulario de leads (RN-LEA-01). */
export function PermisosLead({ campo, turnstile }: Pick<EnvioLead, 'campo' | 'turnstile'>) {
  const id = useId();
  const error = campo('captcha');
  return (
    <>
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
          {error !== null ? (
            <p className={estilos.error} id={id}>
              {error}
            </p>
          ) : null}
        </div>
      ) : (
        <Casilla name="captcha" etiqueta="No soy un robot (captcha de prueba)" error={error} />
      )}
    </>
  );
}
