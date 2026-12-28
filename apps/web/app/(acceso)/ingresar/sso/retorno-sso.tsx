'use client';
/**
 * Pantalla a la que vuelve el navegador después de Microsoft o Google (RN-SEG-10, #139). La API
 * deja los datos del paso siguiente en el fragmento de la URL (no viaja al servidor):
 *
 * - `#desafio=…&canal=…`: el rol pide el código 2FA (RN-SEG-04, decisión #99).
 * - `#proveedor=…&empresas=…`: el correo tiene cuenta en varias empresas (decisiones #4 y #116).
 * - `#error=CODIGO`: el ingreso no procede; se muestra el mensaje de la regla.
 * - Sin fragmento: la sesión ya está en la cookie del refresh; se pide el token y se entra.
 */
import { MENSAJES_ACCESO } from '@novit/reglas';
import { Alerta } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { prepararEntrada } from '../../../../lib/entrada';
import { useClaveMarca } from '../../../../components/marca';
import { rutaIngresar } from '../../../../lib/marca';
import { refrescar } from '../../../../lib/sesion';
import { type EmpresaOpcion, FormularioIngreso, type Paso } from '../formulario-ingreso';

/** Mensajes de los errores con los que vuelve el SSO. */
export const MENSAJES_SSO: Readonly<Record<string, string>> = {
  // RN-SEG-10
  SIN_PERMISO: 'Tu cuenta no está registrada en esta empresa.',
  // RN-SEG-03 y RN-SEG-06
  BLOQUEADO: MENSAJES_ACCESO.bloqueado,
  NO_ENCONTRADO: 'El ingreso con Microsoft o Google no está disponible.',
};

export const MENSAJE_SSO_GENERICO =
  'No pudimos completar el ingreso con Microsoft o Google. Inténtalo de nuevo.';

type Vista =
  { tipo: 'cargando' } | { tipo: 'error'; mensaje: string } | { tipo: 'paso'; paso: Paso };

function leerEmpresas(texto: string | null): EmpresaOpcion[] | null {
  if (texto === null || texto === '') return null;
  try {
    const base64 = texto.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const lista: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(lista) || lista.length === 0) return null;
    const empresas = lista.filter(
      (e): e is EmpresaOpcion =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as EmpresaOpcion).id === 'string' &&
        typeof (e as EmpresaOpcion).nombre === 'string',
    );
    return empresas.length === lista.length ? empresas : null;
  } catch {
    return null;
  }
}

/** Lee el fragmento una sola vez y lo borra de la barra de direcciones. */
function leerFragmento(): URLSearchParams {
  const datos = new URLSearchParams(window.location.hash.slice(1));
  if (window.location.hash !== '') {
    window.history.replaceState(null, '', window.location.pathname);
  }
  return datos;
}

function vistaDe(datos: URLSearchParams): Vista | null {
  const error = datos.get('error');
  if (error !== null)
    return { tipo: 'error', mensaje: MENSAJES_SSO[error] ?? MENSAJE_SSO_GENERICO };
  const desafio = datos.get('desafio');
  const canal = datos.get('canal');
  if (desafio !== null && (canal === 'correo' || canal === 'whatsapp' || canal === 'app')) {
    return { tipo: 'paso', paso: { tipo: 'codigo', canal, desafio } };
  }
  const proveedor = datos.get('proveedor');
  const empresas = leerEmpresas(datos.get('empresas'));
  if (proveedor === 'microsoft' || proveedor === 'google') {
    return empresas === null
      ? { tipo: 'error', mensaje: MENSAJE_SSO_GENERICO }
      : { tipo: 'paso', paso: { tipo: 'empresa', empresas, proveedor } };
  }
  return null;
}

export function RetornoSso() {
  const router = useRouter();
  const marca = useClaveMarca();
  const [vista, setVista] = useState<Vista>({ tipo: 'cargando' });
  // En desarrollo React monta dos veces: el fragmento se lee una sola vez.
  const leido = useRef<Vista | null | undefined>(undefined);

  useEffect(() => {
    leido.current ??= vistaDe(leerFragmento());
    const inicial = leido.current;
    if (inicial !== null) {
      setVista(inicial);
      return;
    }
    let montado = true;
    void refrescar().then((tokens) => {
      if (!montado) return;
      if (tokens) router.replace(prepararEntrada(tokens));
      else setVista({ tipo: 'error', mensaje: MENSAJE_SSO_GENERICO });
    });
    return () => {
      montado = false;
    };
  }, [router]);

  if (vista.tipo === 'paso') return <FormularioIngreso inicial={vista.paso} />;

  if (vista.tipo === 'error') {
    return (
      <>
        <h1 className="acceso__titulo">No pudimos iniciar tu sesión</h1>
        <Alerta tono="error">{vista.mensaje}</Alerta>
        <p className="acceso__subtitulo">
          <Link href={rutaIngresar(marca)}>Volver a ingresar</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="acceso__titulo">Ingresando…</h1>
      <p className="acceso__subtitulo" role="status">
        Estamos iniciando tu sesión.
      </p>
    </>
  );
}
