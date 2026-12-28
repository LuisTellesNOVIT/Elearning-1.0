'use client';
/** Cambio de contraseña obligatorio en el primer ingreso (RN-SEG-02, decisión #8). */
import { validarPassword } from '@novit/reglas';
import { Alerta, Boton, CampoTexto } from '@novit/ui';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useEffect, useState } from 'react';
import { prepararEntrada } from '../../../lib/entrada';
import { aplicarMarcaDeSesion, rutaIngresar } from '../../../lib/marca';
import { llamarApi, refrescar, tokenVigente } from '../../../lib/sesion';

export function FormularioCambio() {
  const router = useRouter();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    void tokenVigente().then((v) => {
      if (!v) {
        router.replace(rutaIngresar());
        return;
      }
      // T-173 (#626): quien entró por `/ingresar` ve aquí la marca de su cuenta.
      void aplicarMarcaDeSesion(v.token);
    });
  }, [router]);

  async function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    const valida = validarPassword(nueva);
    const nuevos = {
      password_actual: actual ? null : 'Escribe tu contraseña actual.',
      password_nueva: valida.ok ? null : valida.error.mensaje,
      confirmacion: nueva === confirmacion ? null : 'Las contraseñas no coinciden.',
    };
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) return;
    const vigente = await tokenVigente();
    if (!vigente) {
      router.replace(rutaIngresar());
      return;
    }
    setCargando(true);
    const r = await llamarApi('/me/password', {
      token: vigente.token,
      cuerpo: { password_actual: actual, password_nueva: nueva },
    });
    if (!r.ok) {
      setCargando(false);
      const campos = Object.fromEntries((r.error.fields ?? []).map((f) => [f.campo, f.mensaje]));
      if (Object.keys(campos).length > 0) setErrores(campos);
      else setError(r.error.mensaje);
      return;
    }
    const tokens = await refrescar();
    router.push(tokens ? prepararEntrada(tokens) : rutaIngresar());
  }

  return (
    <>
      <h1 className="acceso__titulo">Cambia tu contraseña</h1>
      <p className="acceso__subtitulo">
        Es tu primer ingreso. Crea una contraseña propia de al menos 8 caracteres, con letras y
        números.
      </p>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <form className="acceso__form" onSubmit={(e) => void enviar(e)} noValidate>
        <CampoTexto
          etiqueta="Contraseña actual"
          type="password"
          autoComplete="current-password"
          value={actual}
          error={errores.password_actual}
          onChange={(e) => {
            setActual(e.target.value);
          }}
          required
        />
        <CampoTexto
          etiqueta="Contraseña nueva"
          type="password"
          autoComplete="new-password"
          value={nueva}
          error={errores.password_nueva}
          onChange={(e) => {
            setNueva(e.target.value);
          }}
          required
        />
        <CampoTexto
          etiqueta="Repite la contraseña nueva"
          type="password"
          autoComplete="new-password"
          value={confirmacion}
          error={errores.confirmacion}
          onChange={(e) => {
            setConfirmacion(e.target.value);
          }}
          required
        />
        <Boton type="submit" bloque cargando={cargando}>
          {cargando ? 'Guardando…' : 'Guardar y continuar'}
        </Boton>
      </form>
    </>
  );
}
