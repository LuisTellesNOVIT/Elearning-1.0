'use client';
/**
 * Activación por DNI (HU-T14, #77; RN-ACT-02 a RN-ACT-10), según el prototipo «Activación por DNI»:
 * DNI → «¿Eres tú?» y segundo apellido → correo → código → PIN. También las pantallas de cuenta ya
 * activa, aprobado por solicitud, solicitud de acceso y activación bloqueada. Los pasos 4 y 5 usan la
 * cookie httpOnly que deja la API al validar el apellido. Los códigos llegan solo por correo.
 */
import {
  Alerta,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Casilla,
  LogoAseguradora,
  PieOperador,
} from '@novit/ui';
import {
  correoAyudaDe,
  normalizarCorreo,
  normalizarDocumento,
  POLITICA_PRIVACIDAD,
  validarPin,
} from '@novit/reglas';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useEffect, useState } from 'react';
import { useClaveMarca, useMarca, useMarcaDe, useTexto } from '../../components/marca';
import { aseguradoraDe, conMarca, rutaIngresar } from '../../lib/marca';
import { guardarTokens, llamarApi, mensajeDe, type ErrorApi, type Tokens } from '../../lib/sesion';
import { rutaEnlaceEmpresa, rutaEnlacePersonal } from './rutas-activacion';
import estilos from './activacion.module.css';

type TipoDocumento = 'dni' | 'ce' | 'pasaporte';

interface Enlace {
  codigo: string;
  empresa: string;
  nombre_portal: string | null;
  logo_url: string | null;
  /** Nulo en un plan de salud (T-172 #625). */
  poliza_numero: string | null;
  /** Marca de la empresa o del plan (T-173 #626). */
  marca?: string;
  canal_origen: string;
  sedes: { id: string; nombre: string }[];
}

type Paso =
  | 'cargando'
  | 'sin-enlace'
  | 'dni'
  | 'confirma'
  | 'apellido'
  | 'correo'
  | 'codigo'
  | 'pin'
  | 'listo'
  | 'ya-activo'
  | 'aprobado'
  | 'fuera'
  | 'enviada'
  | 'bloqueada';

/** Etiqueta y segmento de la barra de progreso de cada paso (prototipo). */
const PROGRESO: Partial<Record<Paso, [number, string]>> = {
  dni: [0, 'Paso 1 de 5 · Tu documento'],
  confirma: [1, 'Paso 2 de 5 · Confirma tu nombre'],
  apellido: [1, 'Paso 2 de 5 · Confirma tu identidad'],
  correo: [2, 'Paso 3 de 5 · Tu correo'],
  codigo: [3, 'Paso 4 de 5 · Código de verificación'],
  pin: [4, 'Paso 5 de 5 · Tu PIN'],
};

const TIPOS: { valor: TipoDocumento; etiqueta: string }[] = [
  { valor: 'dni', etiqueta: 'DNI' },
  { valor: 'ce', etiqueta: 'Carné de extranjería' },
  { valor: 'pasaporte', etiqueta: 'Pasaporte' },
];

const CARGOS = ['Operario', 'Ayudante', 'Oficial', 'Capataz', 'Supervisor', 'Jefe / gerente'];

/** Texto provisional de la política (RN-ACT-08): lo entrega NOVIT; no puede publicarse así. */
const textoPrivacidad = (nombre: string, ayuda: string | null) =>
  `[BORRADOR] Política de privacidad de la Escuela de Prevención. ${nombre} y NOVIT Learning ` +
  'tratan tu documento, nombres, correo y avance en los cursos solo para darte la capacitación ' +
  'en seguridad y salud en el trabajo que contrató tu empresa, emitir tus certificados e informar ' +
  'a tu empresa de tu avance, según la Ley 29733. Puedes pedir el acceso, la rectificación o la ' +
  `cancelación de tus datos ${ayuda === null ? 'a través de tu empresa' : `escribiendo a ${ayuda}`}. ` +
  'Este texto es un borrador y será reemplazado por el que entregue NOVIT.';

/** El mismo borrador, para los afiliados de un plan de salud (T-173 #626). */
const privacidadDeSalud = (portal: string, nombre: string) =>
  `[BORRADOR] Política de privacidad de la ${portal}. ${nombre} y NOVIT Learning tratan tu documento, ` +
  'nombres, correo y avance en los cursos solo para darte los cursos de salud de tu plan y emitir tus ' +
  'certificados, según la Ley 29733. No se guardan diagnósticos ni resultados médicos. Este texto es un ' +
  'borrador y será reemplazado por el que entregue NOVIT.';

const MENSAJE_BLOQUEO =
  'Superaste los 3 intentos para confirmar tu identidad. Por seguridad, bloqueamos la activación de este documento por 30 minutos.';

function documentoVisible(tipo: TipoDocumento, numero: string): string {
  const prefijo = tipo === 'dni' ? 'DNI' : tipo === 'ce' ? 'CE' : 'Pasaporte';
  const n = numero.trim().toUpperCase();
  return `${prefijo} ${n.length > 4 ? `${n.slice(0, 2)}••••${n.slice(-2)}` : n}`;
}

function inicialesDe(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join('')
    .toUpperCase();
}

interface PropsActivacion {
  /** Código del enlace de la empresa (/a/{codigo}). */
  codigo?: string;
  /** Canal de origen (o=, RN-ACT-08). */
  origen?: string;
  /** Enlace personal del aprobado por solicitud (/a/enlace/{token}, decisión #111). */
  token?: string;
}

export function Activacion({ codigo, origen, token }: PropsActivacion) {
  const router = useRouter();
  const t = useTexto();
  const marca = useMarca();
  const claveMarca = useClaveMarca();
  const ingresar = rutaIngresar(claveMarca);
  const deSalud = marca.tipo === 'iafas';
  const ayuda = correoAyudaDe(marca.clave);
  const [paso, setPaso] = useState<Paso>('cargando');
  const [enlace, setEnlace] = useState<Enlace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const [tipo, setTipo] = useState<TipoDocumento>('dni');
  const [numero, setNumero] = useState('');
  const [desafio, setDesafio] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [intentos, setIntentos] = useState(3);
  const [correo, setCorreo] = useState('');
  const [destino, setDestino] = useState('');
  const [codigoOtp, setCodigoOtp] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [errorCampo, setErrorCampo] = useState<Record<string, string>>({});
  const [primer, setPrimer] = useState<{ curso_id: string; titulo: string } | null>(null);
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [bloqueo, setBloqueo] = useState(MENSAJE_BLOQUEO);

  // Solicitud de acceso (RN-ACT-09).
  const [sol, setSol] = useState({ nombres: '', paterno: '', materno: '', cargo: '', sede: '' });
  const [verificacion, setVerificacion] = useState<string | null>(null);

  const consulta = origen ? `?o=${encodeURIComponent(origen)}` : '';

  useEffect(() => {
    let vigente = true;
    async function cargar() {
      if (token) {
        const r = await llamarApi<{ desafio_id: string; nombre_enmascarado: string }>(
          rutaEnlacePersonal(token),
          { metodo: 'GET' },
        );
        if (!vigente) return;
        if (!r.ok) {
          setError(r.error.mensaje);
          setPaso('sin-enlace');
          return;
        }
        setDesafio(r.datos.desafio_id);
        setNombre(r.datos.nombre_enmascarado);
        setPaso('pin');
        return;
      }
      const r = await llamarApi<Enlace>(rutaEnlaceEmpresa(codigo ?? '', origen), {
        metodo: 'GET',
      });
      if (!vigente) return;
      if (!r.ok) {
        setError(r.error.mensaje);
        setPaso('sin-enlace');
        return;
      }
      setEnlace(r.datos);
      setPaso('dni');
    }
    void cargar();
    return () => {
      vigente = false;
    };
  }, [codigo, origen, token]);

  function ir(siguiente: Paso) {
    setError(null);
    setErrorCampo({});
    setAviso(null);
    setPaso(siguiente);
  }

  /** Errores comunes de cualquier paso: bloqueo, paso fuera de orden y enlace vencido. */
  function manejar(e: ErrorApi, estado: number): void {
    if (estado === 423) {
      setBloqueo(e.mensaje);
      ir('bloqueada');
      return;
    }
    if (e.codigo === 'TRANSICION_INVALIDA') {
      ir(token ? 'sin-enlace' : 'dni');
      setError(e.mensaje);
      return;
    }
    if (estado === 410) {
      ir('sin-enlace');
      setError(e.mensaje);
      return;
    }
    const campos: Record<string, string> = {};
    for (const f of e.fields ?? []) campos[f.campo] = f.mensaje;
    setErrorCampo(campos);
    setError(e.fields?.length ? null : e.mensaje);
  }

  async function buscar(ev: SubmitEvent<HTMLFormElement>) {
    ev.preventDefault();
    const valido = normalizarDocumento(tipo, numero);
    if (!valido.ok) {
      setErrorCampo({ nro_documento: valido.error.mensaje });
      return;
    }
    setCargando(true);
    const r = await llamarApi<{
      resultado: 'encontrado' | 'ya_activo' | 'aprobado_por_solicitud' | 'no_en_planilla';
      desafio_id?: string;
      nombre_enmascarado?: string;
    }>(`/public/activacion/${encodeURIComponent(codigo ?? '')}/buscar${consulta}`, {
      cuerpo: { tipo_documento: tipo, nro_documento: valido.valor },
    });
    setCargando(false);
    if (!r.ok) {
      manejar(r.error, r.estado);
      return;
    }
    setNumero(valido.valor);
    setNombre(r.datos.nombre_enmascarado ?? '');
    setDesafio(r.datos.desafio_id ?? null);
    const destinoPaso: Record<typeof r.datos.resultado, Paso> = {
      encontrado: 'confirma',
      ya_activo: 'ya-activo',
      aprobado_por_solicitud: 'aprobado',
      no_en_planilla: 'fuera',
    };
    ir(destinoPaso[r.datos.resultado]);
  }

  async function noSoyYo() {
    if (!desafio) return;
    setCargando(true);
    const r = await llamarApi<{ mensaje: string }>(`/public/activacion/${desafio}/no-soy-yo`);
    setCargando(false);
    if (!r.ok) {
      manejar(r.error, r.estado);
      return;
    }
    setBloqueo(r.datos.mensaje);
    ir('bloqueada');
  }

  async function validarApellido(ev: SubmitEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!apellido.trim()) {
      setErrorCampo({ segundo_apellido: 'Escribe tu segundo apellido.' });
      return;
    }
    setCargando(true);
    const r = await llamarApi<{ paso: 'correo' | 'codigo' | 'pin' }>(
      `/public/activacion/${desafio ?? ''}/identidad`,
      { cuerpo: { segundo_apellido: apellido } },
    );
    setCargando(false);
    if (!r.ok) {
      if (r.estado === 401) {
        const quedan = Number(/(\d+)/.exec(r.error.mensaje)?.[1] ?? intentos - 1);
        setIntentos(quedan);
        setErrorCampo({ segundo_apellido: r.error.mensaje });
        return;
      }
      manejar(r.error, r.estado);
      return;
    }
    ir(r.datos.paso);
  }

  async function enviarCorreo(ev?: SubmitEvent<HTMLFormElement>) {
    ev?.preventDefault();
    const valido = normalizarCorreo(correo);
    if (!valido.ok) {
      setErrorCampo({ correo: valido.error.mensaje });
      return;
    }
    setCargando(true);
    const r = await llamarApi<{ destino: string }>(`/public/activacion/${desafio ?? ''}/correo`, {
      cuerpo: { correo: valido.valor },
    });
    setCargando(false);
    if (!r.ok) {
      if (r.error.codigo === 'CORREO_LIMITE' || r.estado === 429) {
        setErrorCampo({ [paso === 'codigo' ? 'codigo' : 'correo']: r.error.mensaje });
        return;
      }
      manejar(r.error, r.estado);
      return;
    }
    setDestino(r.datos.destino);
    setCodigoOtp('');
    ir('codigo');
    if (paso === 'codigo') setAviso('Te enviamos un código nuevo. Solo vale el último.');
  }

  async function validarCodigo(ev: SubmitEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!/^\d{6}$/.test(codigoOtp)) {
      setErrorCampo({ codigo: 'Ingresa el código de 6 dígitos.' });
      return;
    }
    setCargando(true);
    const r = await llamarApi<null>(`/public/activacion/${desafio ?? ''}/codigo`, {
      cuerpo: { codigo: codigoOtp },
    });
    setCargando(false);
    if (!r.ok) {
      if (r.estado === 401) {
        setErrorCampo({ codigo: r.error.mensaje });
        return;
      }
      manejar(r.error, r.estado);
      return;
    }
    ir('pin');
  }

  async function crearPin(ev: SubmitEvent<HTMLFormElement>) {
    ev.preventDefault();
    const valido = validarPin(pin, numero);
    if (numero && !valido.ok) {
      setErrorCampo({ pin: valido.error.mensaje });
      return;
    }
    if (pin !== pin2) {
      setErrorCampo({ pin2: 'Los PIN no coinciden.' });
      return;
    }
    if (!acepta) {
      setErrorCampo({
        acepta_privacidad: 'Debes aceptar la política de privacidad para continuar.',
      });
      return;
    }
    setCargando(true);
    const r = await llamarApi<
      Tokens & { primer_curso: { curso_id: string; titulo: string } | null }
    >(`/public/activacion/${desafio ?? ''}/pin`, { cuerpo: { pin, acepta_privacidad: acepta } });
    setCargando(false);
    if (!r.ok) {
      manejar(r.error, r.estado);
      return;
    }
    guardarTokens(r.datos);
    setTokens(r.datos);
    setPrimer(r.datos.primer_curso);
    ir('listo');
  }

  async function reenviarEnlace() {
    setCargando(true);
    const r = await llamarApi<{ mensaje: string }>(
      `/public/activacion/${encodeURIComponent(codigo ?? '')}/reenviar-enlace`,
      { cuerpo: { tipo_documento: tipo, nro_documento: numero } },
    );
    setCargando(false);
    if (r.ok) {
      setError(null);
      setAviso(r.datos.mensaje);
    } else {
      setAviso(null);
      setError(r.error.mensaje);
    }
  }

  async function codigoSolicitud() {
    const valido = normalizarCorreo(correo);
    if (!valido.ok) {
      setErrorCampo({ correo: valido.error.mensaje });
      return;
    }
    setCargando(true);
    const r = await llamarApi<{ verificacion_id: string; destino: string }>(
      `/public/activacion/${encodeURIComponent(codigo ?? '')}/solicitudes/correo`,
      { cuerpo: { tipo_documento: tipo, nro_documento: numero, correo: valido.valor } },
    );
    setCargando(false);
    if (!r.ok) {
      setErrorCampo({ correo: mensajeDe(r.error) });
      return;
    }
    setErrorCampo({});
    setVerificacion(r.datos.verificacion_id);
    setDestino(r.datos.destino);
  }

  async function pedirAcceso(ev: SubmitEvent<HTMLFormElement>) {
    ev.preventDefault();
    const faltan: Record<string, string> = {};
    if (!sol.nombres.trim()) faltan.nombres = 'Escribe tus nombres.';
    if (!sol.paterno.trim()) faltan.apellido_paterno = 'Escribe tu primer apellido.';
    if (!sol.cargo) faltan.cargo = 'Elige tu cargo.';
    if (!sol.sede) faltan.sede_id = t('Elige tu sede.');
    if (!verificacion) faltan.correo = 'Verifica tu correo con el código.';
    if (Object.keys(faltan).length > 0) {
      setErrorCampo(faltan);
      return;
    }
    setCargando(true);
    const r = await llamarApi<{ id: string }>(
      `/public/activacion/${encodeURIComponent(codigo ?? '')}/solicitudes`,
      {
        cuerpo: {
          tipo_documento: tipo,
          nro_documento: numero,
          nombres: sol.nombres,
          apellido_paterno: sol.paterno,
          ...(sol.materno.trim() ? { apellido_materno: sol.materno } : {}),
          cargo: sol.cargo,
          sede_id: sol.sede,
          verificacion_id: verificacion,
          codigo: codigoOtp,
        },
      },
    );
    setCargando(false);
    if (!r.ok) {
      if (r.estado === 401) {
        setErrorCampo({ codigo: r.error.mensaje });
        return;
      }
      manejar(r.error, r.estado);
      return;
    }
    ir('enviada');
  }

  // T-173 (#626): la activación se ve con la marca del plan o de la empresa del enlace.
  useMarcaDe(enlace?.marca);

  const progreso = PROGRESO[paso];
  const empresaVisible = enlace ? enlace.nombre_portal?.trim() || enlace.empresa : '';
  const documento = documentoVisible(tipo, numero);
  const campo = (c: string) => errorCampo[c] ?? null;

  return (
    <div className={estilos.fondo}>
      <main className={estilos.pantalla} id="contenido">
        {/* T-93 (#471): encabezado azul noche con el logo blanco y la barra de 5 pasos (DF 4.14). */}
        <header className={estilos.cabecera}>
          <LogoAseguradora variante="blanco" alto={24} aseguradora={aseguradoraDe(marca)} />
          {enlace?.logo_url ? (
            // La placa blanca va en un contenedor: el logo sigue más pequeño que el de FeSeguros (P-117).
            <span className={estilos.placaLogo}>
              {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada del almacenamiento (P-117). */}
              <img
                className={estilos.logoEmpresa}
                src={enlace.logo_url}
                alt={`Logo de ${empresaVisible}`}
              />
            </span>
          ) : null}
          {enlace ? (
            <p className={estilos.empresa}>
              {empresaVisible}
              {enlace.poliza_numero !== null && !deSalud ? (
                <>
                  <br />
                  {t('Póliza SCTR ')}
                  {enlace.poliza_numero}
                </>
              ) : null}
            </p>
          ) : null}
        </header>

        {progreso ? (
          <>
            <div
              className={estilos.progreso}
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={5}
              aria-valuenow={progreso[0] + 1}
              aria-label={progreso[1]}
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={`${estilos.segmento} ${i <= progreso[0] ? estilos.segmentoHecho : ''}`}
                />
              ))}
            </div>
            <p className={estilos.etiquetaPaso}>{progreso[1]}</p>
          </>
        ) : null}

        <div className={estilos.cuerpo}>
          {aviso ? <Alerta tono="exito">{aviso}</Alerta> : null}

          {paso === 'cargando' ? <p className={estilos.texto}>Cargando…</p> : null}

          {paso === 'sin-enlace' ? (
            <>
              <h1 className={estilos.titulo}>No podemos activar tu cuenta</h1>
              <Alerta tono="error">{error}</Alerta>
              <p className={estilos.nota}>
                {ayuda === null ? (
                  'Si necesitas ayuda, pregunta a la persona encargada en tu empresa.'
                ) : (
                  <>
                    Si necesitas ayuda, escríbenos a <b>{ayuda}</b>.
                  </>
                )}
              </p>
            </>
          ) : null}

          {paso === 'dni' ? (
            <form className={estilos.formulario} onSubmit={(e) => void buscar(e)} noValidate>
              <div className={estilos.bienvenida}>
                <p className={estilos.antetitulo}>BIENVENIDO</p>
                <h1 className={estilos.tituloBienvenida}>
                  {deSalud
                    ? 'Activa tu cuenta y lleva tus cursos de salud'
                    : 'Activa tu cuenta y lleva tus cursos de seguridad'}
                </h1>
                <p>
                  {deSalud
                    ? 'Tu plan ya te inscribió.'
                    : t('Tu empresa ya te inscribió con tu SCTR.')}{' '}
                  Solo necesitas tu documento y un correo electrónico. Toma menos de un minuto.
                </p>
              </div>
              {error ? <Alerta tono="error">{error}</Alerta> : null}
              <CampoSeleccion
                etiqueta="Tipo de documento"
                value={tipo}
                opciones={TIPOS}
                onChange={(e) => {
                  setTipo(e.target.value as TipoDocumento);
                  setErrorCampo({});
                }}
              />
              <CampoTexto
                etiqueta={tipo === 'dni' ? 'Número de DNI' : 'Número de documento'}
                value={numero}
                inputMode={tipo === 'dni' ? 'numeric' : 'text'}
                maxLength={tipo === 'dni' ? 8 : 12}
                autoComplete="off"
                placeholder={tipo === 'dni' ? '8 dígitos' : ''}
                error={campo('nro_documento')}
                onChange={(e) => {
                  setNumero(e.target.value);
                  setErrorCampo({});
                }}
              />
              <Boton type="submit" bloque cargando={cargando}>
                {cargando ? 'Buscando…' : 'Continuar'}
              </Boton>
              <p className={estilos.pie}>
                ¿Ya activaste tu cuenta? <Link href={ingresar}>Ingresa con DNI + PIN</Link>
                {deSalud || ayuda === null ? null : (
                  <>
                    <br />
                    ¿Ayuda? <b>{ayuda}</b>
                  </>
                )}
              </p>
            </form>
          ) : null}

          {paso === 'confirma' ? (
            <>
              <h1 className={estilos.titulo}>¿Eres tú?</h1>
              <p className={estilos.texto}>
                {deSalud
                  ? `Encontramos este documento en ${empresaVisible}.`
                  : t(`Encontramos este documento en la planilla SCTR de ${empresaVisible}.`)}
              </p>
              <div className={estilos.tarjetaNombre}>
                <span className={estilos.iniciales} aria-hidden="true">
                  {inicialesDe(nombre)}
                </span>
                <div>
                  <p className={estilos.nombre}>{nombre}</p>
                  <p className={estilos.nota}>{documento}</p>
                </div>
              </div>
              <Boton
                type="button"
                bloque
                onClick={() => {
                  ir('apellido');
                }}
              >
                Sí, soy yo
              </Boton>
              <Boton
                type="button"
                variante="secundario"
                bloque
                cargando={cargando}
                onClick={() => void noSoyYo()}
              >
                No soy yo
              </Boton>
              <p className={estilos.nota}>Mostramos solo tus iniciales para proteger tus datos.</p>
            </>
          ) : null}

          {paso === 'apellido' ? (
            <form
              className={estilos.formulario}
              onSubmit={(e) => void validarApellido(e)}
              noValidate
            >
              <h1 className={estilos.titulo}>Confirma tu identidad</h1>
              <p className={estilos.texto}>
                Escribe tu <b>segundo apellido</b> (el de tu mamá), tal como figura en tu documento.
              </p>
              <div className={estilos.pista}>
                <span aria-hidden="true">🪪</span>
                <span>
                  En tu DNI aparece después de tu primer apellido. No te lo mostramos para proteger
                  tu cuenta.
                </span>
              </div>
              {error ? <Alerta tono="error">{error}</Alerta> : null}
              <CampoTexto
                etiqueta="Segundo apellido"
                value={apellido}
                placeholder="Ej. Mamani"
                autoComplete="off"
                error={campo('segundo_apellido')}
                onChange={(e) => {
                  setApellido(e.target.value);
                  setErrorCampo({});
                }}
              />
              <Boton type="submit" bloque cargando={cargando}>
                Continuar
              </Boton>
              <p className={estilos.pie}>
                No importan las tildes ni las mayúsculas. Tienes{' '}
                {intentos === 1 ? '1 intento' : `${intentos} intentos`}.
              </p>
            </form>
          ) : null}

          {paso === 'correo' ? (
            <form className={estilos.formulario} onSubmit={(e) => void enviarCorreo(e)} noValidate>
              <h1 className={estilos.titulo}>Tu correo</h1>
              <p className={estilos.texto}>
                Te enviaremos un código a tu correo. Usa <b>tu propio correo</b>: con él recuperas
                tu PIN y recibes avisos de tus cursos.
              </p>
              {error ? <Alerta tono="error">{error}</Alerta> : null}
              <CampoTexto
                etiqueta="Correo electrónico"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="nombre@gmail.com"
                value={correo}
                error={campo('correo')}
                onChange={(e) => {
                  setCorreo(e.target.value);
                  setErrorCampo({});
                }}
              />
              <Boton type="submit" bloque cargando={cargando}>
                {cargando ? 'Enviando…' : 'Enviarme el código'}
              </Boton>
              <p className={estilos.aviso}>
                ¿No tienes correo? Puedes crear uno gratis en Gmail u Outlook desde tu celular
                {deSalud ? (
                  '.'
                ) : (
                  <>
                    {t(', o pedir a tu supervisor que registre tu capacitación en ')}
                    <b>modo charla</b>.
                  </>
                )}
              </p>
            </form>
          ) : null}

          {paso === 'codigo' ? (
            <form className={estilos.formulario} onSubmit={(e) => void validarCodigo(e)} noValidate>
              <h1 className={estilos.titulo}>Ingresa el código</h1>
              <p className={estilos.texto}>
                Lo enviamos a <b>{destino}</b>. Si no lo ves en unos segundos, revisa la carpeta de{' '}
                <b>Spam</b> o <b>Correo no deseado</b>.
              </p>
              {error ? <Alerta tono="error">{error}</Alerta> : null}
              <CampoTexto
                etiqueta="Código de 6 dígitos"
                className={estilos.codigo}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="• • • • • •"
                value={codigoOtp}
                error={campo('codigo')}
                onChange={(e) => {
                  setCodigoOtp(e.target.value.replace(/\D/g, ''));
                  setErrorCampo({});
                }}
              />
              <Boton type="submit" bloque cargando={cargando}>
                Verificar
              </Boton>
              <div className={estilos.enlaces}>
                <button
                  type="button"
                  className={estilos.enlaceBoton}
                  onClick={() => void enviarCorreo()}
                >
                  Reenviar código
                </button>
                <button
                  type="button"
                  className={estilos.enlaceBoton}
                  onClick={() => {
                    ir('correo');
                  }}
                >
                  Cambiar correo
                </button>
              </div>
            </form>
          ) : null}

          {paso === 'pin' ? (
            <form className={estilos.formulario} onSubmit={(e) => void crearPin(e)} noValidate>
              <h1 className={estilos.titulo}>Crea tu PIN</h1>
              {token && nombre ? <p className={estilos.nota}>{nombre}</p> : null}
              <p className={estilos.texto}>
                Desde ahora entrarás con tu <b>documento + PIN</b>. Elige 6 números fáciles de
                recordar para ti, pero difíciles de adivinar.
              </p>
              {error ? <Alerta tono="error">{error}</Alerta> : null}
              <CampoTexto
                etiqueta="PIN de 6 dígitos"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pin}
                error={campo('pin')}
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, ''));
                  setErrorCampo({});
                }}
              />
              <CampoTexto
                etiqueta="Repite tu PIN"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pin2}
                error={campo('pin2')}
                onChange={(e) => {
                  setPin2(e.target.value.replace(/\D/g, ''));
                  setErrorCampo({});
                }}
              />
              <div className={estilos.privacidad} tabIndex={0} aria-label="Política de privacidad">
                {deSalud
                  ? privacidadDeSalud(marca.nombrePortal, marca.nombre)
                  : textoPrivacidad(marca.nombre, ayuda)}{' '}
                (versión {POLITICA_PRIVACIDAD.version})
              </div>
              <Casilla
                etiqueta="Acepto la política de privacidad"
                checked={acepta}
                error={campo('acepta_privacidad')}
                onChange={(e) => {
                  setAcepta(e.target.checked);
                  setErrorCampo({});
                }}
              />
              <Boton type="submit" bloque cargando={cargando}>
                Activar mi cuenta
              </Boton>
              <p className={estilos.nota}>
                No uses 123456, números repetidos ni parte de tu documento.
              </p>
            </form>
          ) : null}

          {paso === 'listo' ? (
            <>
              <span className={estilos.listo} aria-hidden="true">
                ✓
              </span>
              <h1 className={`${estilos.titulo} ${estilos.centro}`}>¡Listo!</h1>
              <p className={`${estilos.texto} ${estilos.centro}`}>
                Tu cuenta está activa.{' '}
                {primer ? 'Tu primer curso es:' : 'Revisa tus cursos en Inicio.'}
              </p>
              {primer ? <p className={estilos.curso}>{primer.titulo}</p> : null}
              <Boton
                type="button"
                bloque
                onClick={() => {
                  router.push(primer ? `/cursos/${primer.curso_id}` : '/inicio');
                }}
              >
                {primer ? 'Empezar mi primer curso' : 'Ir a Inicio'}
              </Boton>
              {tokens ? (
                <p className={estilos.nota}>
                  Para volver a entrar: <b>tu documento + tu PIN</b>.
                </p>
              ) : null}
            </>
          ) : null}

          {paso === 'ya-activo' ? (
            <>
              <h1 className={estilos.titulo}>Ya tienes tu cuenta</h1>
              <p className={estilos.texto}>
                El documento {documento} ya fue activado. Ingresa con tu documento y tu PIN.
              </p>
              <Link className="fs-boton fs-boton--primario fs-boton--bloque" href={ingresar}>
                Ingresar con DNI + PIN
              </Link>
              <Link
                className="fs-boton fs-boton--secundario fs-boton--bloque"
                href={conMarca('/olvide-mi-pin', claveMarca)}
              >
                Olvidé mi PIN
              </Link>
              <p className={estilos.nota}>
                Si olvidaste tu PIN te enviamos un código al correo que registraste.
              </p>
            </>
          ) : null}

          {paso === 'aprobado' ? (
            <>
              <h1 className={estilos.titulo}>{t('Tu empresa aprobó tu acceso')}</h1>
              <p className={estilos.texto}>
                {nombre}: te enviamos un enlace personal a tu correo para crear tu PIN. Si no lo
                encuentras o ya venció, pide uno nuevo.
              </p>
              {error ? <Alerta tono="error">{error}</Alerta> : null}
              <Boton type="button" bloque cargando={cargando} onClick={() => void reenviarEnlace()}>
                Reenviar enlace a mi correo
              </Boton>
            </>
          ) : null}

          {paso === 'fuera' ? (
            <form className={estilos.formulario} onSubmit={(e) => void pedirAcceso(e)} noValidate>
              <h1 className={estilos.titulo}>
                {deSalud ? 'No te encontramos en el plan' : 'No te encontramos en la planilla'}
              </h1>
              <p className={estilos.texto}>
                {deSalud
                  ? `El documento ${numero} no está en ${empresaVisible}. Pide acceso: tu plan lo revisa y te avisamos por correo.`
                  : t(
                      `El documento ${numero} no está en la planilla SCTR de ${empresaVisible}. Pide acceso: tu empresa lo revisa y te avisamos por correo.`,
                    )}
              </p>
              {error ? <Alerta tono="error">{error}</Alerta> : null}
              <CampoTexto
                etiqueta="Nombres"
                value={sol.nombres}
                autoComplete="given-name"
                error={campo('nombres')}
                onChange={(e) => {
                  setSol({ ...sol, nombres: e.target.value });
                }}
              />
              <div className={estilos.dosColumnas}>
                <CampoTexto
                  etiqueta="Primer apellido"
                  value={sol.paterno}
                  error={campo('apellido_paterno')}
                  onChange={(e) => {
                    setSol({ ...sol, paterno: e.target.value });
                  }}
                />
                <CampoTexto
                  etiqueta="Segundo apellido"
                  value={sol.materno}
                  error={campo('apellido_materno')}
                  onChange={(e) => {
                    setSol({ ...sol, materno: e.target.value });
                  }}
                />
              </div>
              <CampoSeleccion
                etiqueta="Cargo"
                marcador="Selecciona…"
                value={sol.cargo}
                opciones={CARGOS.map((c) => ({ valor: c, etiqueta: c }))}
                error={campo('cargo')}
                onChange={(e) => {
                  setSol({ ...sol, cargo: e.target.value });
                }}
              />
              <CampoSeleccion
                etiqueta={t('Sede')}
                marcador="Selecciona…"
                value={sol.sede}
                opciones={(enlace?.sedes ?? []).map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
                error={campo('sede_id')}
                onChange={(e) => {
                  setSol({ ...sol, sede: e.target.value });
                }}
              />
              <CampoTexto
                etiqueta="Correo electrónico"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={correo}
                error={campo('correo')}
                onChange={(e) => {
                  setCorreo(e.target.value);
                  setVerificacion(null);
                }}
              />
              {verificacion ? (
                <CampoTexto
                  etiqueta={`Código enviado a ${destino}`}
                  className={estilos.codigo}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={codigoOtp}
                  error={campo('codigo')}
                  onChange={(e) => {
                    setCodigoOtp(e.target.value.replace(/\D/g, ''));
                  }}
                />
              ) : null}
              <Boton
                type="button"
                variante="secundario"
                bloque
                cargando={cargando && !verificacion}
                onClick={() => void codigoSolicitud()}
              >
                {verificacion ? 'Reenviar código' : 'Enviarme el código'}
              </Boton>
              <Boton type="submit" bloque cargando={cargando && !!verificacion}>
                Pedir acceso
              </Boton>
              <button
                type="button"
                className={estilos.enlaceBoton}
                onClick={() => {
                  ir('dni');
                }}
              >
                Revisar mi documento
              </button>
            </form>
          ) : null}

          {paso === 'enviada' ? (
            <>
              <span className={estilos.listo} aria-hidden="true">
                ⏳
              </span>
              <h1 className={`${estilos.titulo} ${estilos.centro}`}>Solicitud enviada</h1>
              <p className={estilos.texto}>
                Tu pedido llegó a la responsable de {empresaVisible}. Cuando te apruebe, te
                enviaremos un correo para que termines de activar tu cuenta.
              </p>
              <p className={estilos.nota}>
                {t(
                  'Si no recibes respuesta en 48 horas, te avisaremos y recordaremos a tu empresa.',
                )}
              </p>
            </>
          ) : null}

          {paso === 'bloqueada' ? (
            <>
              <span className={estilos.listo} aria-hidden="true">
                🔒
              </span>
              <h1 className={`${estilos.titulo} ${estilos.centro}`}>Activación bloqueada</h1>
              <p className={estilos.texto}>{bloqueo}</p>
              <p className={estilos.nota}>
                {t(
                  'Avisamos a la responsable de tu empresa. Si eres tú, pídele ayuda a tu supervisor',
                )}
                {deSalud || ayuda === null ? (
                  '.'
                ) : (
                  <>
                    {' '}
                    o escríbenos a <b>{ayuda}</b>.
                  </>
                )}
              </p>
            </>
          ) : null}

          <div className={estilos.pie}>
            <PieOperador />
          </div>
        </div>
      </main>
    </div>
  );
}
