'use client';
/** Pide el enlace de recuperación por correo (RN-SEG-14, decisión #115). */
import { Alerta, Boton, CampoTexto } from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useState } from 'react';
import { useClaveMarca, useTexto } from '../../../components/marca';
import { rutaIngresar } from '../../../lib/marca';
import { llamarApi, mensajeDe } from '../../../lib/sesion';

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function FormularioRecuperar() {
  const marca = useClaveMarca();
  const t = useTexto();
  const [correo, setCorreo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!CORREO.test(correo.trim())) {
      setError('Ingresa un correo válido.');
      return;
    }
    setError(null);
    setCargando(true);
    const r = await llamarApi<{ mensaje: string }>('/auth/recuperar', {
      cuerpo: { correo: correo.trim(), ...(marca !== null ? { marca } : {}) },
    });
    setCargando(false);
    if (r.ok) setEnviado(r.datos.mensaje);
    else setError(mensajeDe(r.error));
  }

  return (
    <>
      <h1 className="acceso__titulo">Recupera tu contraseña</h1>
      <p className="acceso__subtitulo">
        {t(
          'Escribe el correo con el que ingresas y te enviaremos un enlace para crear una contraseña nueva. Si ingresas con tu DNI y PIN, pide ayuda a tu supervisor.',
        )}
      </p>
      {enviado ? (
        <Alerta tono="exito">{enviado}</Alerta>
      ) : (
        <form className="acceso__form" onSubmit={(e) => void enviar(e)} noValidate>
          <CampoTexto
            etiqueta="Correo"
            type="email"
            autoComplete="email"
            value={correo}
            error={error}
            onChange={(e) => {
              setCorreo(e.target.value);
              setError(null);
            }}
            required
          />
          <Boton type="submit" bloque cargando={cargando}>
            {cargando ? 'Enviando…' : 'Enviar enlace'}
          </Boton>
        </form>
      )}
      <Link href={rutaIngresar(marca)}>Volver a ingresar</Link>
    </>
  );
}
