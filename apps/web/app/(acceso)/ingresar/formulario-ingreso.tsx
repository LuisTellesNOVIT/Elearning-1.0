'use client';
/**
 * Login con correo o DNI y contraseña o PIN, selector de empresa, código 2FA y registro de la app
 * autenticadora (HU-T01, #59; RN-SEG-01 a RN-SEG-07; decisiones #4, #7 y #116). La pantalla de
 * retorno del SSO (#139) lo abre directamente en el paso del código o del selector de empresa.
 */
import { MENSAJES_ACCESO, validarIdentificadorWeb } from '@novit/reglas';
import { useClaveMarca, useMarca, useTexto } from '../../../components/marca';
import { InstalarIphone } from '../../../components/instalar-iphone';
import { Alerta, Boton, CampoTexto, Casilla, Icono } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { completarCierrePendiente } from '../../../components/cierre-pendiente';
import { despertarApi, prepararEntrada } from '../../../lib/entrada';
import { conMarca } from '../../../lib/marca';
import { guardarTokens, llamarApi, mensajeDe, type Tokens } from '../../../lib/sesion';

export interface EmpresaOpcion {
  id: string | null;
  nombre: string;
}

interface RespuestaLogin extends Partial<Tokens> {
  requiere_2fa?: boolean;
  canal?: 'correo' | 'whatsapp' | 'app';
  desafio_id?: string;
  destino?: string;
  /** RN-INT-07 (HU-S04 #75): dígitos y vigencia del código según el token de seguridad. */
  digitos?: number;
  vigencia_min?: number;
  registro_app?: { secreto: string; otpauth_url: string; qr_svg: string };
  requiere_empresa?: boolean;
  empresas?: EmpresaOpcion[];
}

export type ProveedorSso = 'microsoft' | 'google';

export type Paso =
  | { tipo: 'credenciales' }
  /** Con `proveedor`, la empresa se elige volviendo al SSO (decisiones #4 y #116, #139). */
  | { tipo: 'empresa'; empresas: EmpresaOpcion[]; proveedor?: ProveedorSso }
  | {
      tipo: 'codigo';
      canal: 'correo' | 'whatsapp' | 'app';
      desafio: string;
      destino?: string;
      digitos?: number;
      vigencia_min?: number;
      registro?: RespuestaLogin['registro_app'];
    }
  | { tipo: 'codigos-recuperacion'; codigos: string[]; tokens: Tokens };

const ESPERA_REENVIO = 60;

const SALUDO_BASE = { titulo: 'Ingresar', subtitulo: 'Escribe tus datos para continuar.' };
/** Saludo de cada marca (T-173 #626); sin uno propio, el de siempre. */
const SALUDO: Readonly<Record<string, typeof SALUDO_BASE | undefined>> = {
  sanna: { titulo: 'Hola, qué bueno verte', subtitulo: 'Ingresa para seguir cuidando tu salud.' },
};

export function FormularioIngreso({ inicial }: { inicial?: Paso } = {}) {
  const router = useRouter();
  const claveMarca = useClaveMarca();
  const saludo = SALUDO[useMarca().clave] ?? SALUDO_BASE;
  const t = useTexto();
  const [paso, setPaso] = useState<Paso>(inicial ?? { tipo: 'credenciales' });
  const [identificador, setIdentificador] = useState('');
  const [clave, setClave] = useState('');
  const [errorIdentificador, setErrorIdentificador] = useState<string | null>(null);
  const [errorClave, setErrorClave] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [recordar, setRecordar] = useState(false);
  const [espera, setEspera] = useState(
    inicial?.tipo === 'codigo' && inicial.canal !== 'app' ? ESPERA_REENVIO : 0,
  );

  // CP-PRO-24 (HU-T13 #86): si alguien cerró sesión sin red, su sesión se revoca antes de ingresar.
  const cierre = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    cierre.current = completarCierrePendiente();
  }, []);

  // T-115 (#523): la API despierta y la pantalla de entrada baja mientras se escribe la clave.
  useEffect(() => {
    despertarApi();
    router.prefetch('/inicio');
  }, [router]);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => {
      setEspera((s) => s - 1);
    }, 1000);
    return () => {
      clearTimeout(t);
    };
  }, [espera]);

  function entrar(tokens: Tokens) {
    guardarTokens(tokens);
    router.push(prepararEntrada(tokens));
  }

  function procesar(r: RespuestaLogin) {
    if (r.requiere_empresa && r.empresas) {
      setPaso({ tipo: 'empresa', empresas: r.empresas });
    } else if (r.requiere_2fa && r.desafio_id && r.canal) {
      setCodigo('');
      setEspera(r.canal === 'app' ? 0 : ESPERA_REENVIO);
      setPaso({
        tipo: 'codigo',
        canal: r.canal,
        desafio: r.desafio_id,
        destino: r.destino,
        ...(r.digitos !== undefined ? { digitos: r.digitos } : {}),
        ...(r.vigencia_min !== undefined ? { vigencia_min: r.vigencia_min } : {}),
        registro: r.registro_app,
      });
    } else if (r.access_token) {
      entrar(r as Tokens);
    }
  }

  async function ingresar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    // CP-SEG-02: se valida antes de llamar a la API.
    const valido = validarIdentificadorWeb(identificador);
    const errId = valido.ok ? null : valido.error.mensaje;
    const errClave = clave.length < 6 ? 'La contraseña debe tener al menos 6 caracteres.' : null;
    setErrorIdentificador(errId);
    setErrorClave(errClave);
    if (errId || errClave) return;
    await enviarLogin();
  }

  async function enviarLogin(empresaId?: string | null) {
    await cierre.current;
    setCargando(true);
    const r = await llamarApi<RespuestaLogin>('/auth/login', {
      cuerpo: {
        identificador: identificador.trim(),
        clave,
        // T-173 (#626): el login de una marca solo busca cuentas de esa aseguradora.
        ...(claveMarca !== null ? { marca: claveMarca } : {}),
        ...(empresaId !== undefined ? { empresa_id: empresaId } : {}),
      },
    });
    setCargando(false);
    if (r.ok) procesar(r.datos);
    else {
      setPaso({ tipo: 'credenciales' });
      setError(mensajeDe(r.error));
    }
  }

  async function verificar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (paso.tipo !== 'codigo') return;
    setError(null);
    setAviso(null);
    const limpio = codigo.trim();
    const digitos = paso.canal === 'app' ? 6 : (paso.digitos ?? 6);
    if (!/^(\d{6,8}|[A-Za-z0-9]{4}-?[A-Za-z0-9]{4})$/.test(limpio)) {
      setError(`Ingresa el código de ${digitos} dígitos.`);
      return;
    }
    setCargando(true);
    const r = await llamarApi<Tokens & { codigos_recuperacion?: string[] }>('/auth/2fa/verificar', {
      cuerpo: { desafio_id: paso.desafio, codigo: limpio, recordar_dispositivo: recordar },
    });
    setCargando(false);
    if (r.ok) {
      if (r.datos.codigos_recuperacion) {
        guardarTokens(r.datos);
        setPaso({
          tipo: 'codigos-recuperacion',
          codigos: r.datos.codigos_recuperacion,
          tokens: r.datos,
        });
      } else entrar(r.datos);
      return;
    }
    setCodigo('');
    if (r.estado === 423) {
      setPaso({ tipo: 'credenciales' });
      setClave('');
    }
    if (r.error.mensaje === MENSAJES_ACCESO.codigoVencido) setEspera(ESPERA_REENVIO);
    setError(r.error.mensaje);
  }

  async function reenviar() {
    if (paso.tipo !== 'codigo') return;
    setError(null);
    const r = await llamarApi<{ desafio_id: string }>('/auth/2fa/reenviar', {
      cuerpo: { desafio_id: paso.desafio },
    });
    if (r.ok) {
      setEspera(ESPERA_REENVIO);
      setAviso('Te enviamos un código nuevo.');
    } else setError(r.error.mensaje);
  }

  if (paso.tipo === 'empresa') {
    return (
      <>
        <h1 className="acceso__titulo">{t('Elige la empresa')}</h1>
        <p className="acceso__subtitulo">
          {t('Tus datos están registrados en más de una empresa. ¿A cuál quieres ingresar?')}
        </p>
        {error ? <Alerta tono="error">{error}</Alerta> : null}
        <ul className="acceso__empresas">
          {paso.empresas.map((e) => (
            <li key={e.id ?? 'sin-empresa'}>
              <Boton
                variante="secundario"
                bloque
                cargando={cargando}
                onClick={() => {
                  if (paso.proveedor === undefined) {
                    void enviarLogin(e.id);
                  } else if (e.id !== null) {
                    // SSO: vuelve al proveedor con la empresa elegida (#139). Es una ruta de
                    // la API, no una página de Next.js: navegación completa del navegador.
                    setCargando(true);
                    const ruta = `/v1/auth/sso/${paso.proveedor}?empresa_id=${encodeURIComponent(e.id)}`;
                    window.location.assign(new URL(ruta, window.location.origin).toString());
                  }
                }}
              >
                {e.nombre}
              </Boton>
            </li>
          ))}
        </ul>
        <Boton
          variante="texto"
          onClick={() => {
            setPaso({ tipo: 'credenciales' });
          }}
        >
          Volver
        </Boton>
      </>
    );
  }

  if (paso.tipo === 'codigos-recuperacion') {
    return (
      <>
        <h1 className="acceso__titulo">Guarda tus códigos de recuperación</h1>
        <p className="acceso__subtitulo">
          Si pierdes el celular con la app autenticadora, ingresa con uno de estos códigos. Cada uno
          sirve una sola vez y no los volveremos a mostrar.
        </p>
        <ul className="acceso__codigos" aria-label="Códigos de recuperación">
          {paso.codigos.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <Boton
          bloque
          onClick={() => {
            entrar(paso.tokens);
          }}
        >
          Ya los guardé, continuar
        </Boton>
      </>
    );
  }

  if (paso.tipo === 'codigo') {
    const app = paso.canal === 'app';
    const digitos = app ? 6 : (paso.digitos ?? 6);
    const vigencia = paso.vigencia_min ?? 5;
    return (
      <>
        <h1 className="acceso__titulo">Verificación en dos pasos</h1>
        {paso.registro ? (
          <>
            <p className="acceso__subtitulo">
              Es tu primer ingreso. Escanea este código QR con tu app autenticadora (Google
              Authenticator, Microsoft Authenticator u otra) y escribe el código que te muestra.
            </p>
            <div
              className="acceso__qr"
              role="img"
              aria-label="Código QR para registrar la app autenticadora"
              // SVG generado por la API con la librería qrcode a partir del secreto: no trae datos del usuario.
              dangerouslySetInnerHTML={{ __html: paso.registro.qr_svg }}
            />
            <p className="acceso__subtitulo">
              Si no puedes escanearlo, escribe esta clave en la app:{' '}
              <span className="acceso__secreto">{paso.registro.secreto}</span>
            </p>
          </>
        ) : (
          <p className="acceso__subtitulo">
            {app
              ? 'Escribe el código de 6 dígitos de tu app autenticadora o uno de tus códigos de recuperación.'
              : `Te enviamos un código de ${digitos} dígitos a ${paso.destino ?? 'tu correo'}. Vence en ${vigencia} minutos.`}
          </p>
        )}
        {error ? <Alerta tono="error">{error}</Alerta> : null}
        {aviso ? <Alerta tono="exito">{aviso}</Alerta> : null}
        <form className="acceso__form" onSubmit={(e) => void verificar(e)} noValidate>
          <CampoTexto
            etiqueta="Código de verificación"
            inputMode={app ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            maxLength={app ? 9 : digitos}
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value);
            }}
            required
          />
          <Casilla
            etiqueta="Recordar este dispositivo por 30 días"
            checked={recordar}
            onChange={(e) => {
              setRecordar(e.target.checked);
            }}
          />
          <Boton type="submit" bloque cargando={cargando}>
            {cargando ? 'Verificando…' : 'Verificar'}
          </Boton>
        </form>
        <div className="acceso__fila">
          {app ? (
            <span />
          ) : (
            <Boton variante="texto" disabled={espera > 0} onClick={() => void reenviar()}>
              {espera > 0 ? `Reenviar código en ${espera} s` : 'Reenviar código'}
            </Boton>
          )}
          <Boton
            variante="texto"
            onClick={() => {
              setError(null);
              setAviso(null);
              setPaso({ tipo: 'credenciales' });
            }}
          >
            Volver
          </Boton>
        </div>
      </>
    );
  }

  return (
    <>
      {/* T-102 (#494): título, subtítulo, campos con ícono y botón con flecha de la muestra. */}
      <h1 className="acceso__titulo">{saludo.titulo}</h1>
      <p className="acceso__subtitulo">{saludo.subtitulo}</p>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <form className="acceso__form" onSubmit={(e) => void ingresar(e)} noValidate>
        <CampoTexto
          className="acceso__campo--persona"
          etiqueta="Correo o DNI"
          autoComplete="username"
          value={identificador}
          error={errorIdentificador}
          onChange={(e) => {
            setIdentificador(e.target.value);
            setErrorIdentificador(null);
          }}
          required
        />
        <CampoTexto
          className="acceso__campo--escudo"
          etiqueta="Contraseña o PIN"
          type="password"
          autoComplete="current-password"
          value={clave}
          error={errorClave}
          onChange={(e) => {
            setClave(e.target.value);
            setErrorClave(null);
          }}
          required
        />
        <Boton type="submit" bloque cargando={cargando}>
          {cargando ? (
            'Ingresando…'
          ) : (
            <>
              Ingresar
              <Icono nombre="flecha" tamano={20} />
            </>
          )}
        </Boton>
        <div className="acceso__fila">
          {/* RN-ACT-07 (HU-T14 #77): el trabajador autoactivado recupera su PIN con su documento. */}
          <Link href={conMarca('/olvide-mi-pin', claveMarca)}>Olvidé mi PIN</Link>
          <Link href={conMarca('/recuperar', claveMarca)}>¿Olvidaste tu contraseña?</Link>
        </div>
      </form>
      <PrimeraVez />
      <InstalarIphone />
    </>
  );
}

/**
 * «¿Primera vez?» bajo el formulario (HU-T01 #59, HU-T14; P-186 #477, aprobado por NOVIT el
 * 21/12/2026): bloque informativo sin enlace ni botón, como en la muestra aprobada
 * (docs/diseno/muestra-renovacion.html, sección 3). La activación solo existe con el código de la
 * empresa (`/a/{codigo}`, RN-ACT-03), por eso aquí no se lleva a ninguna pantalla.
 */
export function PrimeraVez() {
  const deSalud = useMarca().tipo === 'iafas';
  return (
    <section className="acceso__primera-vez" aria-labelledby="acceso-primera-vez">
      <h2 className="acceso__separador" id="acceso-primera-vez">
        ¿Primera vez?
      </h2>
      <p className="acceso__activar">
        <span className="acceso__activar-icono">
          <Icono nombre={deSalud ? 'correo' : 'activacion'} tamano={20} />
        </span>
        <span>
          {deSalud
            ? 'Abre el correo de tu plan para activar tu cuenta y crear tu clave.'
            : 'Escanea el QR de tu empresa o abre su enlace para activar tu cuenta con tu DNI.'}
        </span>
      </p>
    </section>
  );
}
