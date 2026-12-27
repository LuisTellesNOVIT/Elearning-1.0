'use client';
/** Define la contraseña nueva con el enlace de recuperación (RN-SEG-02, RN-SEG-13, RN-SEG-14). */
import { validarPassword } from '@novit/reglas';
import { Alerta, Boton, CampoTexto } from '@novit/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { useClaveMarca } from '../../../components/marca';
import { conMarca, rutaIngresar } from '../../../lib/marca';
import { llamarApi, mensajeDe } from '../../../lib/sesion';

export function FormularioRestablecer() {
  const token = useSearchParams().get('token') ?? '';
  const marca = useClaveMarca();
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errorPassword, setErrorPassword] = useState<string | null>(null);
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [cargando, setCargando] = useState(false);

  async function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    const valida = validarPassword(password);
    const errP = valida.ok ? null : valida.error.mensaje;
    const errC = password === confirmacion ? null : 'Las contraseñas no coinciden.';
    setErrorPassword(errP);
    setErrorConfirmacion(errC);
    if (errP || errC) return;
    setCargando(true);
    const r = await llamarApi('/auth/restablecer', { cuerpo: { token, password } });
    setCargando(false);
    if (r.ok) setListo(true);
    else if (r.error.fields?.some((f) => f.campo === 'password'))
      setErrorPassword(mensajeDe(r.error));
    else setError(r.error.mensaje);
  }

  if (listo) {
    return (
      <>
        <h1 className="acceso__titulo">Listo, ya tienes una contraseña nueva</h1>
        <Alerta tono="exito">Ingresa con tu correo y tu contraseña nueva.</Alerta>
        <Link href={rutaIngresar(marca)}>Ir a ingresar</Link>
      </>
    );
  }

  return (
    <>
      <h1 className="acceso__titulo">Crea una contraseña nueva</h1>
      <p className="acceso__subtitulo">
        Usa al menos 8 caracteres, con letras y números, y distinta de tu número de documento.
      </p>
      {error ? (
        <Alerta tono="error">
          {error} <Link href={conMarca('/recuperar', marca)}>Pedir un enlace nuevo</Link>
        </Alerta>
      ) : null}
      <form className="acceso__form" onSubmit={(e) => void enviar(e)} noValidate>
        <CampoTexto
          etiqueta="Contraseña nueva"
          type="password"
          autoComplete="new-password"
          value={password}
          error={errorPassword}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
          required
        />
        <CampoTexto
          etiqueta="Repite la contraseña"
          type="password"
          autoComplete="new-password"
          value={confirmacion}
          error={errorConfirmacion}
          onChange={(e) => {
            setConfirmacion(e.target.value);
          }}
          required
        />
        <Boton type="submit" bloque cargando={cargando}>
          {cargando ? 'Guardando…' : 'Guardar contraseña'}
        </Boton>
      </form>
    </>
  );
}
