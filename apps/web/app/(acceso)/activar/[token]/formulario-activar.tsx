'use client';
/**
 * Aceptar la invitación (RN-USR-05, RN-SEG-02, RN-SEG-13; #306): la persona define su contraseña con
 * el enlace de un solo uso y entra como después del login. Si su rol pide el código 2FA
 * (RN-SEG-04), sigue en el paso del código del login (P-152, #310).
 */
import { validarPassword } from '@novit/reglas';
import { Alerta, Boton, CampoTexto } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { prepararEntrada } from '../../../../lib/entrada';
import { useClaveMarca, useTexto } from '../../../../components/marca';
import { rutaIngresar } from '../../../../lib/marca';
import { guardarTokens, llamarApi, mensajeDe, type Tokens } from '../../../../lib/sesion';
import { FormularioIngreso, type Paso } from '../../ingresar/formulario-ingreso';

interface RespuestaActivar extends Partial<Tokens> {
  requiere_2fa?: boolean;
  canal?: 'correo' | 'whatsapp' | 'app';
  desafio_id?: string;
  destino?: string;
  digitos?: number;
  vigencia_min?: number;
  registro_app?: { secreto: string; otpauth_url: string; qr_svg: string };
}

export function FormularioActivar({ token }: { token: string }) {
  const router = useRouter();
  const marca = useClaveMarca();
  const t = useTexto();
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errorPassword, setErrorPassword] = useState<string | null>(null);
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vencido, setVencido] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<Paso | null>(null);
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
    const r = await llamarApi<RespuestaActivar>('/auth/activar', { cuerpo: { token, password } });
    if (!r.ok) {
      setCargando(false);
      if (r.estado === 410) setVencido(r.error.mensaje);
      else if (r.error.fields?.some((f) => f.campo === 'password'))
        setErrorPassword(mensajeDe(r.error));
      else setError(mensajeDe(r.error));
      return;
    }
    const d = r.datos;
    if (d.requiere_2fa && d.desafio_id && d.canal) {
      setCargando(false);
      setCodigo({
        tipo: 'codigo',
        canal: d.canal,
        desafio: d.desafio_id,
        destino: d.destino,
        ...(d.digitos !== undefined ? { digitos: d.digitos } : {}),
        ...(d.vigencia_min !== undefined ? { vigencia_min: d.vigencia_min } : {}),
        registro: d.registro_app,
      });
    } else if (d.access_token) {
      guardarTokens(d as Tokens);
      router.push(prepararEntrada(d as Tokens));
    } else {
      setCargando(false);
      router.push(rutaIngresar(marca));
    }
  }

  if (codigo) {
    return (
      <>
        <Alerta tono="exito">
          Tu cuenta quedó activa. Para terminar de ingresar, verifica tu identidad.
        </Alerta>
        <FormularioIngreso inicial={codigo} />
      </>
    );
  }

  if (vencido) {
    return (
      <>
        <h1 className="acceso__titulo">El enlace ya no sirve</h1>
        <Alerta tono="error">{vencido}</Alerta>
        <p className="acceso__subtitulo">
          Si ya activaste tu cuenta, ingresa con tu correo o tu DNI.
        </p>
        <Link href={rutaIngresar(marca)}>Ir a ingresar</Link>
      </>
    );
  }

  return (
    <>
      <h1 className="acceso__titulo">Activa tu cuenta</h1>
      <p className="acceso__subtitulo">
        {t(
          'Crea tu contraseña para ingresar a la Escuela de Prevención. Usa al menos 8 caracteres, con letras y números, y distinta de tu número de documento.',
        )}
      </p>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <form className="acceso__form" onSubmit={(e) => void enviar(e)} noValidate>
        <CampoTexto
          etiqueta="Contraseña"
          type="password"
          autoComplete="new-password"
          value={password}
          error={errorPassword}
          onChange={(e) => {
            setPassword(e.target.value);
            setErrorPassword(null);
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
            setErrorConfirmacion(null);
          }}
          required
        />
        <Boton type="submit" bloque cargando={cargando}>
          {cargando ? 'Activando…' : 'Activar mi cuenta'}
        </Boton>
      </form>
      <p className="acceso__subtitulo">
        ¿Ya tienes cuenta? <Link href={rutaIngresar(marca)}>Ingresa aquí</Link>
      </p>
    </>
  );
}
