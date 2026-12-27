'use client';
/**
 * «Olvidé mi PIN» (RN-ACT-07, P-123 #222): pide un código al correo verificado con el documento y
 * crea un PIN nuevo con él. Solo por correo, nunca por WhatsApp.
 */
import { normalizarDocumento, validarPin } from '@novit/reglas';
import { Alerta, Boton, CampoSeleccion, CampoTexto } from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useState } from 'react';
import { useClaveMarca } from '../../../components/marca';
import { rutaIngresar } from '../../../lib/marca';
import { llamarApi, mensajeDe } from '../../../lib/sesion';

type TipoDocumento = 'dni' | 'ce' | 'pasaporte';

const TIPOS: { valor: TipoDocumento; etiqueta: string }[] = [
  { valor: 'dni', etiqueta: 'DNI' },
  { valor: 'ce', etiqueta: 'Carné de extranjería' },
  { valor: 'pasaporte', etiqueta: 'Pasaporte' },
];

export function FormularioOlvidePin() {
  const marca = useClaveMarca();
  const [tipo, setTipo] = useState<TipoDocumento>('dni');
  const [numero, setNumero] = useState('');
  const [codigo, setCodigo] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [enviado, setEnviado] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  function documento(): string | null {
    const r = normalizarDocumento(tipo, numero);
    if (!r.ok) {
      setErrores({ nro_documento: r.error.mensaje });
      return null;
    }
    return r.valor;
  }

  async function pedirCodigo(evento?: SubmitEvent<HTMLFormElement>) {
    evento?.preventDefault();
    const nro = documento();
    if (nro === null) return;
    setErrores({});
    setError(null);
    setCargando(true);
    const r = await llamarApi<{ mensaje: string }>('/auth/pin/recuperar', {
      cuerpo: { tipo_documento: tipo, nro_documento: nro, ...(marca !== null ? { marca } : {}) },
    });
    setCargando(false);
    if (r.ok) setEnviado(r.datos.mensaje);
    else setError(mensajeDe(r.error));
  }

  async function restablecer(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const nro = documento();
    if (nro === null) return;
    if (!/^\d{6}$/.test(codigo)) {
      setErrores({ codigo: 'Ingresa el código de 6 dígitos.' });
      return;
    }
    const valido = validarPin(pin, nro);
    if (!valido.ok) {
      setErrores({ pin: valido.error.mensaje });
      return;
    }
    if (pin !== pin2) {
      setErrores({ pin2: 'Los PIN no coinciden.' });
      return;
    }
    setErrores({});
    setError(null);
    setCargando(true);
    const r = await llamarApi<null>('/auth/pin/restablecer', {
      cuerpo: {
        tipo_documento: tipo,
        nro_documento: nro,
        codigo,
        pin,
        ...(marca !== null ? { marca } : {}),
      },
    });
    setCargando(false);
    if (r.ok) {
      setListo(true);
      return;
    }
    const campos: Record<string, string> = {};
    for (const f of r.error.fields ?? []) campos[f.campo] = f.mensaje;
    if (r.estado === 401) campos.codigo = r.error.mensaje;
    setErrores(campos);
    if (Object.keys(campos).length === 0) setError(r.error.mensaje);
  }

  if (listo) {
    return (
      <>
        <h1 className="acceso__titulo">Listo, tu PIN cambió</h1>
        <Alerta tono="exito">Ya puedes ingresar con tu documento y tu PIN nuevo.</Alerta>
        <Link className="fs-boton fs-boton--primario fs-boton--bloque" href={rutaIngresar(marca)}>
          Ingresar
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="acceso__titulo">Olvidé mi PIN</h1>
      <p className="acceso__subtitulo">
        Escribe tu documento y te enviaremos un código al correo que registraste al activar tu
        cuenta. Con él creas un PIN nuevo.
      </p>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      {enviado === null ? (
        <form className="acceso__form" onSubmit={(e) => void pedirCodigo(e)} noValidate>
          <CampoSeleccion
            etiqueta="Tipo de documento"
            value={tipo}
            opciones={TIPOS}
            onChange={(e) => {
              setTipo(e.target.value as TipoDocumento);
            }}
          />
          <CampoTexto
            etiqueta="Número de documento"
            inputMode={tipo === 'dni' ? 'numeric' : 'text'}
            autoComplete="username"
            value={numero}
            error={errores.nro_documento ?? null}
            onChange={(e) => {
              setNumero(e.target.value);
              setErrores({});
            }}
          />
          <Boton type="submit" bloque cargando={cargando}>
            {cargando ? 'Enviando…' : 'Enviarme un código'}
          </Boton>
        </form>
      ) : (
        <form className="acceso__form" onSubmit={(e) => void restablecer(e)} noValidate>
          <Alerta tono="exito">{enviado}</Alerta>
          <CampoTexto
            etiqueta="Código de 6 dígitos"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={codigo}
            error={errores.codigo ?? null}
            onChange={(e) => {
              setCodigo(e.target.value.replace(/\D/g, ''));
              setErrores({});
            }}
          />
          <CampoTexto
            etiqueta="PIN nuevo de 6 dígitos"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={pin}
            error={errores.pin ?? null}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, ''));
              setErrores({});
            }}
          />
          <CampoTexto
            etiqueta="Repite tu PIN"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={pin2}
            error={errores.pin2 ?? null}
            onChange={(e) => {
              setPin2(e.target.value.replace(/\D/g, ''));
              setErrores({});
            }}
          />
          <Boton type="submit" bloque cargando={cargando}>
            Guardar mi PIN nuevo
          </Boton>
          <Boton type="button" variante="texto" onClick={() => void pedirCodigo()}>
            Reenviar código
          </Boton>
        </form>
      )}
      <Link href={rutaIngresar(marca)}>Volver a ingresar</Link>
    </>
  );
}
