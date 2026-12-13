'use client';
import { Boton } from '@novit/ui';
import { useId, useState } from 'react';
import { fechaCorta } from './api';

/** Enlace de activación para copiar y entregar al trabajador sin correo (decisión #12). */
export function EnlaceInvitacion({ enlace, expiraEn }: { enlace: string; expiraEn: string }) {
  const id = useId();
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="usuarios-enlace">
      <label htmlFor={id} className="fs-campo__etiqueta">
        Enlace de activación (vence el {fechaCorta(expiraEn)})
      </label>
      <div className="usuarios-enlace__fila">
        <input id={id} className="fs-campo__control" value={enlace} readOnly />
        <Boton
          variante="secundario"
          onClick={() => {
            void navigator.clipboard
              .writeText(enlace)
              .then(() => {
                setCopiado(true);
              })
              .catch(() => {
                setCopiado(false);
              });
          }}
        >
          Copiar enlace
        </Boton>
      </div>
      <p className="fs-campo__ayuda" aria-live="polite">
        {copiado ? 'Enlace copiado.' : 'No lo compartas en grupos: es personal.'}
      </p>
    </div>
  );
}
