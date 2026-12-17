'use client';
/**
 * Control de contraseña o PIN con botón para mostrar u ocultar lo escrito (pedido de NOVIT,
 * 16/12/2026). Lo usa `CampoTexto` cuando `type="password"`; el resto del campo no cambia.
 */
import { useState } from 'react';
import type { InputHTMLAttributes } from 'react';

export type ControlClaveProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

function Ojo({ tachado }: { tachado: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {tachado ? <path d="M3 3l18 18" /> : null}
    </svg>
  );
}

export function ControlClave({ className, ...resto }: ControlClaveProps) {
  const [visible, setVisible] = useState(false);
  const accion = visible ? 'Ocultar' : 'Mostrar';
  return (
    <div className="fs-clave">
      <input {...resto} type={visible ? 'text' : 'password'} className={className} />
      <button
        type="button"
        className="fs-clave__boton"
        aria-label={`${accion} lo escrito`}
        title={`${accion} lo escrito`}
        onClick={() => {
          setVisible((v) => !v);
        }}
      >
        <Ojo tachado={visible} />
      </button>
    </div>
  );
}
