'use client';
/**
 * «Mi perfil» (HU-T12 #89; DF §4.12; P-135 #256, P-142 #271, P-155 #319). Lo usan el portal del
 * trabajador (/perfil), el del admin (/admin/perfil: SU y AE) y la consola (/consola/perfil: AA y SA).
 *
 * - Mis datos: nombres, apellidos, documento, empresa, sede, área y puesto sin editar (los cambia el
 *   admin). Se editan el correo, con un código de 6 dígitos al correo nuevo, y el celular, que retira
 *   el consentimiento de WhatsApp (RN-NOT-05).
 * - Notificaciones: la pantalla de la etapa 2 (HU-S04 #75, P-106 #204), para TR, SU, AE y AA. El
 *   superadmin no recibe WhatsApp (P-135, punto 5).
 * - Seguridad: «Cambiar contraseña» solo en las cuentas con contraseña y «Cambiar PIN» solo en las
 *   cuentas con PIN (RN-ACT-07); «Cerrar sesión».
 *
 * - Resumen (T-78 #423, P-178 #431): solo con el rol trabajador, sus puntos (GET /me/logros), sus
 *   cursos (GET /me/matriculas) y sus certificados vigentes (GET /me/certificados), como el prototipo.
 *
 * T-89 (#465; P-185 #464): cabecera con el color de la marca, la foto (o las iniciales), el nombre,
 * el puesto, la sede y la empresa. En escritorio, dos columnas: «Mis datos» a la izquierda y
 * «Contacto», «Notificaciones» y «Seguridad» a la derecha; el celular aparece una sola vez (se edita
 * en Contacto). Las cifras del resumen abren su detalle (DetalleResumen) sin llamadas nuevas.
 * «Subir foto», «Cambiar foto» y «Quitar foto» (FotoPerfil).
 *
 * T-111 (opción A aprobada por NOVIT el 22/12/2026): portada con foto, nivel y su avance alrededor de
 * la foto de la persona (GET /me/logros), cifras en color, insignias y filas con ícono.
 *
 * Sin selector de idioma (decisión #47, CP-USR-16), perfil público ni LinkedIn.
 */
import {
  Alerta,
  Boton,
  CampoTexto,
  Icono,
  type NombreIcono,
  type Portal,
  Tarjeta,
} from '@novit/ui';
import Link from 'next/link';
import { type ReactNode, type SubmitEvent, useCallback, useEffect, useState } from 'react';
import { ErrorApi, pedir } from '../app/admin/usuarios/api';
import type { CertificadoPropio } from '../lib/certificados';
import { fechaLima, type MiMatricula } from '../lib/cursos';
import { type Logros, miles } from '../lib/logros';
import { type CifraPerfil, DetalleResumen, type DatosResumen } from './detalle-resumen';
import { useMarca, useTexto } from './marca';
import { MiFamilia } from './mi-familia';
import { FotoPerfil } from './foto-perfil';
import { InstalarIphone } from './instalar-iphone';
import estilos from './mi-perfil.module.css';
import { MisPracticasPerfil } from './mis-practicas';
import { type AccionesPortal, type Familia, PortalConSesion } from './portal-con-sesion';

/** «Mi perfil» dentro del marco de cada portal (trabajador, admin o consola). */
export function PantallaMiPerfil({ portal }: { portal: Portal }) {
  return (
    <PortalConSesion portal={portal} titulo="Mi perfil" esperarPerfil>
      {(perfil, acciones) => <MiPerfil acciones={acciones} inicial={datosCompletos(perfil)} />}
    </PortalConSesion>
  );
}

/**
 * El marco ya pidió GET /me: Mi perfil usa esa respuesta y no la pide otra vez, un viaje menos en
 * 3G (P-173, T-89 #465). El perfil guardado para ver sin conexión no trae «Mis datos»: entonces
 * se pide.
 */
function datosCompletos(perfil: object): MisDatos | null {
  return 'tipo_documento' in perfil && 'ingreso' in perfil ? (perfil as MisDatos) : null;
}

/** GET /me con los datos de «Mis datos». */
export interface MisDatos {
  /** Titular de un plan de salud y su familia (T-172 #625). */
  familia?: Familia | null;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  tipo_documento: string;
  nro_documento: string;
  roles: string[];
  celular: string | null;
  sede: string | null;
  area: string | null;
  puesto: string | null;
  ingreso: 'password' | 'pin';
  correo_pendiente: string | null;
  empresa: { razon_social: string } | null;
  /** Foto de perfil con URL firmada de 15 minutos; null sin foto (P-185 #464). */
  foto_url?: string | null;
}

interface PreferenciasApi {
  acepta_whatsapp: boolean;
  fecha_aceptacion_whatsapp: string | null;
  celular: string | null;
}

/** Roles que pueden recibir WhatsApp y ven «Notificaciones» (P-135 #256). */
const ROLES_CON_NOTIFICACIONES = ['trabajador', 'supervisor', 'admin_empresa', 'admin_aseguradora'];

const DOCUMENTO: Record<string, string> = { dni: 'DNI', ce: 'CE', pasaporte: 'Pasaporte' };

const mensajeDe = (e: unknown, porDefecto: string) =>
  e instanceof ErrorApi ? e.message : porDefecto;

/** Mensaje del campo si la API lo devolvió; si no, el mensaje general. */
const errorDeCampo = (e: unknown, campo: string, porDefecto: string) =>
  e instanceof ErrorApi ? (e.campo(campo) ?? e.message) : porDefecto;

export function MiPerfil({
  acciones,
  inicial = null,
}: {
  acciones: AccionesPortal;
  /** GET /me que ya pidió el marco; sin él, Mi perfil lo pide. */
  inicial?: MisDatos | null;
}) {
  const [datos, setDatos] = useState<MisDatos | null>(inicial);
  const yaCargado = inicial !== null;
  const esTrabajador = datos?.roles.includes('trabajador') ?? false;
  const resumen = useResumenTrabajador(esTrabajador);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await pedir<MisDatos>('/me'));
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos cargar tu perfil.'));
    }
  }, []);

  useEffect(() => {
    if (yaCargado) return;
    const montado = { valor: true };
    void (async () => {
      try {
        const r = await pedir<MisDatos>('/me');
        if (montado.valor) setDatos(r);
      } catch (e) {
        if (montado.valor) setError(mensajeDe(e, 'No pudimos cargar tu perfil.'));
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, [yaCargado]);

  const marca = useMarca();

  if (datos === null) {
    return error !== null ? (
      <Alerta tono="error">{error}</Alerta>
    ) : (
      <p role="status" aria-busy="true">
        Cargando tu perfil…
      </p>
    );
  }
  const nombre = [datos.nombres, datos.apellido_paterno, datos.apellido_materno]
    .filter(Boolean)
    .join(' ');
  const conNotificaciones = datos.roles.some((r) => ROLES_CON_NOTIFICACIONES.includes(r));
  const detalle = [datos.puesto, datos.sede, datos.empresa?.razon_social]
    .filter(Boolean)
    .join(' · ');
  const nombreCorto = `${datos.nombres} ${datos.apellido_paterno}`;
  const logros = resumen?.logros ?? null;
  return (
    <div className={estilos.pantalla}>
      <section className={estilos.cabecera} aria-label="Resumen del perfil">
        <FotoPerfil
          nombre={nombreCorto}
          foto={datos.foto_url ?? null}
          avance={logros === null ? null : avanceNivel(logros)}
          alCambiar={(foto_url) => {
            setDatos((actual) => (actual === null ? actual : { ...actual, foto_url }));
            acciones.actualizarFoto(foto_url);
          }}
        />
        <div className={estilos.identidad}>
          {logros === null ? null : (
            <p className={estilos.nivelActual}>
              Nivel {logros.nivel.numero} · {logros.nivel.nombre}
            </p>
          )}
          <h2 className={estilos.nombre}>{nombre}</h2>
          {detalle !== '' ? <p className={estilos.detalle}>{detalle}</p> : null}
          {logros === null ? null : <AvanceNivel logros={logros} />}
        </div>
      </section>
      {esTrabajador ? <ResumenTrabajador resumen={resumen} /> : null}
      <div className={estilos.columnas}>
        <div className={estilos.columna}>
          {logros === null ? null : <Insignias logros={logros} />}
          <MiFamilia familia={datos.familia} />
          {esTrabajador && marca.tipo !== 'iafas' ? <MisPracticasPerfil /> : null}
          <MisDatosTarjeta datos={datos} />
        </div>
        <div className={estilos.columna}>
          <Contacto datos={datos} recargar={cargar} conNotificaciones={conNotificaciones} />
          <Tarjeta titulo={conNotificaciones ? 'Avisos y seguridad' : 'Seguridad'}>
            {conNotificaciones ? <Notificaciones celular={datos.celular} /> : null}
            <Seguridad ingreso={datos.ingreso} acciones={acciones} />
          </Tarjeta>
          <InstalarIphone />
        </div>
      </div>
    </div>
  );
}

/** Avance (0 a 100) dentro del nivel actual; en el último nivel, 100. */
function avanceNivel({ puntos, nivel, siguiente_nivel }: Logros): number {
  if (siguiente_nivel === null) return 100;
  const tramo = siguiente_nivel.desde - nivel.desde;
  return Math.min(100, Math.max(0, Math.round(((puntos - nivel.desde) / tramo) * 100)));
}

function AvanceNivel({ logros }: { logros: Logros }) {
  const { siguiente_nivel: siguiente, faltan } = logros;
  return (
    <div className={estilos.avanceNivel}>
      <span className={estilos.pistaNivel} aria-hidden="true">
        <span style={{ width: `${String(avanceNivel(logros))}%` }} />
      </span>
      <span>
        {siguiente === null || faltan === null ? (
          'Llegaste al nivel más alto'
        ) : (
          <>
            <strong>{miles(faltan)} puntos</strong> para el nivel {siguiente.numero}
          </>
        )}
      </span>
    </div>
  );
}

// ── Insignias (T-111; los datos son los de Logros, RN-LOG-06) ───────────────

/** Ícono y color de cada insignia del catálogo. */
const INSIGNIA: Record<string, [NombreIcono, string | undefined]> = {
  primer_certificado: ['certificados', estilos.azul],
  racha_6_semanas: ['fuego', estilos.coral],
  maratonista: ['cursos', estilos.morado],
  a_la_primera: ['check', estilos.verde],
  puntaje_perfecto: ['logros', estilos.oro],
  mentor: ['comunidades', estilos.morado],
  ruta_completa: ['rutas', estilos.azul],
  colaborador_destacado: ['pulgar', estilos.oro],
  al_dia: ['escudo', estilos.verde],
};

/** Primero las obtenidas; en total, las que caben en una fila. */
const INSIGNIAS_VISIBLES = 6;

function Insignias({ logros }: { logros: Logros }) {
  const visibles = [...logros.insignias]
    .sort((a, b) => Number(b.obtenida) - Number(a.obtenida))
    .slice(0, INSIGNIAS_VISIBLES);
  if (visibles.length === 0) return null;
  return (
    <Tarjeta
      aria-label="Mis insignias"
      titulo={<TituloConIcono icono="logros" tono={estilos.oro} texto="Mis insignias" />}
      accion={
        <Link href="/logros" className={estilos.enlace}>
          Ver logros →
        </Link>
      }
    >
      <ul className={estilos.insignias} aria-label="Insignias">
        {visibles.map((i) => {
          const [icono, tono] = INSIGNIA[i.clave] ?? ['logros', estilos.oro];
          return (
            <li key={i.clave} title={i.descripcion} data-obtenida={i.obtenida}>
              <span className={`${estilos.medalla ?? ''} ${i.obtenida ? (tono ?? '') : ''}`}>
                <Icono nombre={icono} tamano={24} />
              </span>
              {i.nombre}
              <span className={estilos.oculto}>{i.obtenida ? ' (obtenida)' : ' (pendiente)'}</span>
            </li>
          );
        })}
      </ul>
    </Tarjeta>
  );
}

function TituloConIcono({
  icono,
  tono,
  texto,
}: {
  icono: NombreIcono;
  tono: string | undefined;
  texto: string;
}) {
  return (
    <span className={estilos.tituloIcono}>
      <span className={`${estilos.icono ?? ''} ${tono ?? ''}`}>
        <Icono nombre={icono} />
      </span>
      {texto}
    </span>
  );
}

/** Fila de Contacto y de Avisos y seguridad: ícono, dato y acción a la derecha. */
function Fila({
  icono,
  tono,
  titulo,
  idTitulo,
  detalle,
  children,
}: {
  icono: NombreIcono;
  tono: string | undefined;
  titulo: string;
  idTitulo?: string;
  detalle?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={estilos.fila}>
      <span className={`${estilos.icono ?? ''} ${tono ?? ''}`}>
        <Icono nombre={icono} />
      </span>
      <span className={estilos.filaTexto}>
        <span id={idTitulo} className={estilos.filaTitulo}>
          {titulo}
        </span>
        {detalle === undefined ? null : <span className={estilos.filaDetalle}>{detalle}</span>}
      </span>
      {children}
    </div>
  );
}

// ── Resumen del trabajador (T-78 #423, P-178 #431; detalle T-89 #465) ──────

/** Certificados que cuentan en el resumen: vigentes o por vencer (como «Mi rendimiento»). */
const CERTIFICADO_VIGENTE = new Set(['vigente', 'por_vencer']);

const CIFRAS: {
  clave: CifraPerfil;
  corta: string;
  completa: string;
  icono: NombreIcono;
  tono: string | undefined;
}[] = [
  { clave: 'puntos', corta: 'puntos', completa: 'puntos', icono: 'logros', tono: estilos.oro },
  { clave: 'cursos', corta: 'cursos', completa: 'cursos', icono: 'cursos', tono: estilos.azul },
  {
    clave: 'certificados',
    corta: 'certs.',
    completa: 'certificados vigentes',
    icono: 'certificados',
    tono: estilos.verde,
  },
];

/**
 * Datos del resumen: `undefined` mientras cargan y null si no hay (otro rol o falló una llamada). Los
 * tres endpoints son solo del rol trabajador (07 §3 y §8).
 */
export function useResumenTrabajador(activo: boolean): DatosResumen | null | undefined {
  const [datos, setDatos] = useState<DatosResumen | null | undefined>(undefined);

  useEffect(() => {
    if (!activo) return;
    let vigente = true;
    Promise.all([
      pedir<Logros>('/me/logros'),
      pedir<{ datos: MiMatricula[]; total: number }>('/me/matriculas'),
      pedir<{ datos: CertificadoPropio[] }>('/me/certificados'),
    ]).then(
      ([logros, matriculas, certificados]) => {
        if (!vigente) return;
        setDatos({
          logros,
          matriculas: matriculas.datos,
          totalCursos: matriculas.total,
          certificados: certificados.datos.filter((c) => CERTIFICADO_VIGENTE.has(c.estado.codigo)),
          ahora: Date.now(),
        });
      },
      () => {
        if (vigente) setDatos(null);
      },
    );
    return () => {
      vigente = false;
    };
  }, [activo]);

  return activo ? datos : null;
}

/**
 * Puntos, cursos y certificados vigentes del trabajador. Cada cifra abre su detalle con los mismos
 * datos (NOVIT, 20/12/2026), sin llamadas nuevas. Mientras cargan se reserva su espacio.
 */
export function ResumenTrabajador({
  resumen: datos,
}: {
  resumen: DatosResumen | null | undefined;
}) {
  const [abierta, setAbierta] = useState<CifraPerfil | null>(null);

  if (datos === null) return null;
  if (datos === undefined) {
    return (
      <div className={estilos.resumen} aria-hidden="true">
        {CIFRAS.map((c) => (
          <span key={c.clave} className={`${estilos.cifra ?? ''} ${c.tono ?? ''}`} />
        ))}
      </div>
    );
  }
  const valor: Record<CifraPerfil, number> = {
    puntos: datos.logros.puntos,
    cursos: datos.totalCursos,
    certificados: datos.certificados.length,
  };
  return (
    <>
      <ul className={estilos.resumen} aria-label="Tu resumen">
        {CIFRAS.map((c) => (
          <li key={c.clave}>
            <button
              type="button"
              className={`${estilos.cifra ?? ''} ${c.tono ?? ''}`}
              data-cifra={c.corta}
              aria-haspopup="dialog"
              onClick={() => {
                setAbierta(c.clave);
              }}
            >
              <span className={estilos.valorCifra}>{miles(valor[c.clave])}</span>{' '}
              <span className={estilos.etiquetaCifra}>
                <span className={estilos.etiquetaCorta} aria-hidden="true">
                  {c.corta}
                </span>
                <span className={estilos.etiquetaLarga}>{c.completa}</span>
              </span>
              <span className={estilos.iconoCifra} aria-hidden="true">
                <Icono nombre={c.icono} tamano={22} />
              </span>
              <span className={estilos.verDetalle} aria-hidden="true">
                Ver detalle →
              </span>
            </button>
          </li>
        ))}
      </ul>
      {abierta === null ? null : (
        <DetalleResumen
          cifra={abierta}
          datos={datos}
          onCerrar={() => {
            setAbierta(null);
          }}
        />
      )}
    </>
  );
}

// ── Mis datos ────────────────────────────────────────────────────────────────

function MisDatosTarjeta({ datos }: { datos: MisDatos }) {
  const apellidos = [datos.apellido_paterno, datos.apellido_materno].filter(Boolean).join(' ');
  const t = useTexto();
  const filas: [string, string | null][] = [
    ['Nombres', datos.nombres],
    ['Apellidos', apellidos],
    [
      'Documento',
      `${DOCUMENTO[datos.tipo_documento] ?? datos.tipo_documento} ${datos.nro_documento}`,
    ],
    [t('Empresa'), datos.empresa?.razon_social ?? null],
    [t('Sede'), datos.sede],
    ['Área', datos.area],
    [t('Puesto'), datos.puesto],
  ];
  return (
    <Tarjeta
      titulo={<TituloConIcono icono="perfil" tono={estilos.azul} texto="Mis datos" />}
      aria-label="Mis datos"
    >
      <div className={estilos.contenido}>
        <dl className={estilos.datos}>
          {filas
            .filter(([, valor]) => valor !== null)
            .map(([etiqueta, valor]) => (
              <div key={etiqueta} className={estilos.dato}>
                <dt>{t(etiqueta)}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
        </dl>
        {datos.empresa !== null ? (
          <p className={estilos.nota}>
            {t('Si alguno de estos datos no es correcto, pide a tu administrador que lo corrija.')}
          </p>
        ) : null}
      </div>
    </Tarjeta>
  );
}

// ── Contacto: correo y celular, lo único que edita la persona ──────────────

function Contacto({
  datos,
  recargar,
  conNotificaciones,
}: {
  datos: MisDatos;
  recargar: () => Promise<void>;
  conNotificaciones: boolean;
}) {
  return (
    <Tarjeta titulo="Contacto" aria-label="Contacto">
      <div className={estilos.contenido}>
        <CambioCorreo datos={datos} recargar={recargar} />
        <CambioCelular datos={datos} recargar={recargar} conNotificaciones={conNotificaciones} />
      </div>
    </Tarjeta>
  );
}

function CambioCorreo({ datos, recargar }: { datos: MisDatos; recargar: () => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const [correo, setCorreo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [pendiente, setPendiente] = useState<string | null>(datos.correo_pendiente);
  const [error, setError] = useState<{ campo: 'email' | 'codigo'; mensaje: string } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function pedirCodigo(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    setAviso(null);
    try {
      const r = await pedir<{ correo_nuevo: string } | MisDatos>('/me', {
        method: 'PATCH',
        body: JSON.stringify({ email: correo }),
      });
      if ('correo_nuevo' in r) {
        setPendiente(r.correo_nuevo);
        setCodigo('');
      } else {
        setAviso('Ese ya es tu correo.');
      }
    } catch (err) {
      setError({
        campo: 'email',
        mensaje: errorDeCampo(err, 'email', 'No pudimos enviar el código.'),
      });
    } finally {
      setEnviando(false);
    }
  }

  async function confirmar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      await pedir('/me/correo/confirmar', {
        method: 'POST',
        body: JSON.stringify({ codigo }),
      });
      setPendiente(null);
      setAbierto(false);
      setCorreo('');
      setCodigo('');
      setAviso('Listo. Tu correo cambió y te avisamos en el correo anterior.');
      await recargar();
    } catch (err) {
      setError({
        campo: 'codigo',
        mensaje: errorDeCampo(err, 'codigo', 'No pudimos confirmar el código.'),
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className={estilos.bloque}>
      <Fila
        icono="correo"
        tono={estilos.azul}
        titulo="Correo"
        detalle={datos.email ?? 'Sin correo registrado'}
      >
        {!abierto && pendiente === null ? (
          <Boton
            variante="secundario"
            aria-expanded={false}
            onClick={() => {
              setAbierto(true);
            }}
          >
            Cambiar correo
          </Boton>
        ) : null}
      </Fila>
      {aviso !== null ? (
        <Alerta tono="exito" role="status">
          {aviso}
        </Alerta>
      ) : null}
      {pendiente !== null ? (
        <form className={estilos.formulario} onSubmit={(e) => void confirmar(e)} noValidate>
          <p className={estilos.nota} role="status">
            Te enviamos un código de 6 dígitos a <strong>{pendiente}</strong>. Vence en 10 minutos.
            Revisa también Spam o Correo no deseado.
          </p>
          <CampoTexto
            etiqueta="Código"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value.replace(/\D/g, ''));
            }}
            error={error?.campo === 'codigo' ? error.mensaje : undefined}
            required
          />
          <div className={estilos.botones}>
            <Boton type="submit" cargando={enviando} disabled={codigo.length !== 6}>
              Confirmar correo
            </Boton>
            <Boton
              variante="texto"
              onClick={() => {
                setPendiente(null);
                setAbierto(true);
                setError(null);
              }}
            >
              Pedir otro código
            </Boton>
          </div>
        </form>
      ) : abierto ? (
        <form className={estilos.formulario} onSubmit={(e) => void pedirCodigo(e)} noValidate>
          <CampoTexto
            etiqueta="Correo nuevo"
            type="email"
            autoComplete="email"
            value={correo}
            onChange={(e) => {
              setCorreo(e.target.value);
            }}
            ayuda="Te enviaremos un código para confirmar que el correo es tuyo."
            error={error?.campo === 'email' ? error.mensaje : undefined}
            required
          />
          <div className={estilos.botones}>
            <Boton type="submit" cargando={enviando} disabled={correo.trim() === ''}>
              Enviar código
            </Boton>
            <Boton
              variante="texto"
              onClick={() => {
                setAbierto(false);
                setError(null);
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function CambioCelular({
  datos,
  recargar,
  conNotificaciones,
}: {
  datos: MisDatos;
  recargar: () => Promise<void>;
  conNotificaciones: boolean;
}) {
  const actual = datos.celular?.startsWith('+51') ? datos.celular.slice(3) : (datos.celular ?? '');
  const [abierto, setAbierto] = useState(false);
  const [celular, setCelular] = useState(actual);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      await pedir('/me', { method: 'PATCH', body: JSON.stringify({ celular }) });
      setAbierto(false);
      setAviso(
        conNotificaciones
          ? 'Listo. Guardamos tu celular. Para recibir WhatsApp en este número, acéptalo en Notificaciones.'
          : 'Listo. Guardamos tu celular.',
      );
      await recargar();
    } catch (err) {
      setError(errorDeCampo(err, 'celular', 'No pudimos guardar tu celular.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className={estilos.bloque}>
      <Fila
        icono="celular"
        tono={estilos.coral}
        titulo="Celular"
        detalle={datos.celular ?? 'Sin celular registrado'}
      >
        {!abierto ? (
          <Boton
            variante="secundario"
            aria-expanded={false}
            onClick={() => {
              setAbierto(true);
              setCelular(actual);
              setAviso(null);
            }}
          >
            {datos.celular === null ? 'Agregar celular' : 'Cambiar celular'}
          </Boton>
        ) : null}
      </Fila>
      {aviso !== null ? (
        <Alerta tono="exito" role="status">
          {aviso}
        </Alerta>
      ) : null}
      {abierto ? (
        <form className={estilos.formulario} onSubmit={(e) => void guardar(e)} noValidate>
          <CampoTexto
            etiqueta="Celular"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={9}
            value={celular}
            onChange={(e) => {
              setCelular(e.target.value.replace(/\D/g, ''));
            }}
            ayuda={
              conNotificaciones
                ? '9 dígitos que empiezan con 9. Si lo cambias, tendrás que volver a aceptar WhatsApp.'
                : '9 dígitos que empiezan con 9.'
            }
            error={error ?? undefined}
          />
          <div className={estilos.botones}>
            <Boton type="submit" cargando={guardando} disabled={celular === actual}>
              Guardar celular
            </Boton>
            <Boton
              variante="texto"
              onClick={() => {
                setAbierto(false);
                setError(null);
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      ) : null}
    </div>
  );
}

// ── Notificaciones (HU-S04 #75, P-106 #204) ─────────────────────────────────

function Notificaciones({ celular }: { celular: string | null }) {
  const [datos, setDatos] = useState<PreferenciasApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Se vuelve a leer cuando cambia el celular en Contacto (el consentimiento pudo retirarse).
  useEffect(() => {
    const montado = { valor: true };
    void (async () => {
      try {
        const r = await pedir<PreferenciasApi>('/me/preferencias');
        if (montado.valor) setDatos(r);
      } catch (e) {
        if (montado.valor) setError(mensajeDe(e, 'No pudimos cargar tus preferencias.'));
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, [celular]);

  async function cambiar(acepta: boolean) {
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      const r = await pedir<PreferenciasApi>('/me/preferencias', {
        method: 'PATCH',
        body: JSON.stringify({ acepta_whatsapp: acepta }),
      });
      setDatos(r);
      setAviso(
        acepta
          ? 'Listo. Te enviaremos los avisos por WhatsApp.'
          : 'Listo. Ya no te enviaremos mensajes por WhatsApp.',
      );
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos guardar tu preferencia.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className={estilos.bloque} aria-label="Notificaciones">
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
      {aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}
      {datos === null && error === null ? (
        <p role="status" aria-busy="true">
          Cargando tus preferencias…
        </p>
      ) : null}
      {datos !== null ? (
        <>
          <Fila
            icono="campana"
            tono={estilos.verde}
            titulo="Acepto recibir mensajes por WhatsApp"
            idTitulo="etiqueta-whatsapp"
            detalle={
              <>
                {datos.acepta_whatsapp
                  ? datos.fecha_aceptacion_whatsapp !== null
                    ? `Activo desde el ${fechaLima(datos.fecha_aceptacion_whatsapp)}`
                    : 'Activo'
                  : 'Inactivo'}
                {' · '}
                {/* El celular se edita en Contacto; aquí solo se muestra (T-89 #465). */}
                <span data-celular-notificaciones>{datos.celular ?? 'Sin celular registrado'}</span>
              </>
            }
          >
            <button
              type="button"
              role="switch"
              aria-checked={datos.acepta_whatsapp}
              aria-labelledby="etiqueta-whatsapp"
              disabled={guardando}
              className={
                datos.acepta_whatsapp
                  ? `${estilos.interruptor} ${estilos.encendido}`
                  : estilos.interruptor
              }
              onClick={() => void cambiar(!datos.acepta_whatsapp)}
            >
              <span className={estilos.perilla} aria-hidden="true" />
            </button>
          </Fila>
          <p className={estilos.nota}>
            {datos.celular !== null
              ? 'Te enviamos por WhatsApp los avisos de tus cursos y certificados. Para dejar de recibirlos también puedes responder «BAJA».'
              : 'Para recibir WhatsApp necesitas un celular registrado. Agrégalo en Contacto.'}
          </p>
        </>
      ) : null}
    </section>
  );
}

// ── Seguridad ────────────────────────────────────────────────────────────────

function Seguridad({
  ingreso,
  acciones,
}: {
  ingreso: 'password' | 'pin';
  acciones: AccionesPortal;
}) {
  const [abierto, setAbierto] = useState(false);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [errores, setErrores] = useState<{ actual?: string; nueva?: string; general?: string }>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const conPin = ingreso === 'pin';
  const titulo = conPin ? 'Cambiar PIN' : 'Cambiar contraseña';

  async function guardar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setErrores({});
    setAviso(null);
    try {
      if (conPin) {
        await pedir('/me/pin', {
          method: 'POST',
          body: JSON.stringify({ pin_actual: actual, pin_nuevo: nueva }),
        });
      } else {
        await pedir('/me/password', {
          method: 'POST',
          body: JSON.stringify({ password_actual: actual, password_nueva: nueva }),
        });
      }
      setAbierto(false);
      setActual('');
      setNueva('');
      setAviso(
        conPin
          ? 'Listo. Cambiamos tu PIN y cerramos tu sesión en los otros dispositivos.'
          : 'Listo. Cambiamos tu contraseña y cerramos tu sesión en los otros dispositivos.',
      );
    } catch (err) {
      if (err instanceof ErrorApi) {
        const deActual = err.campo(conPin ? 'pin_actual' : 'password_actual');
        const deNueva = err.campo(conPin ? 'pin_nuevo' : 'password_nueva');
        setErrores(
          deActual !== null || deNueva !== null
            ? { actual: deActual ?? undefined, nueva: deNueva ?? undefined }
            : { general: err.message },
        );
      } else {
        setErrores({ general: 'No pudimos guardar el cambio.' });
      }
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className={estilos.bloque} aria-label="Seguridad">
      <Fila
        icono="candado"
        tono={estilos.morado}
        titulo={conPin ? 'PIN de ingreso' : 'Contraseña'}
        detalle={conPin ? 'Solo tú lo conoces' : 'Solo tú la conoces'}
      >
        {!abierto ? (
          <Boton
            variante="secundario"
            aria-expanded={false}
            onClick={() => {
              setAbierto(true);
              setAviso(null);
            }}
          >
            {titulo}
          </Boton>
        ) : null}
      </Fila>
      {aviso !== null ? (
        <Alerta tono="exito" role="status">
          {aviso}
        </Alerta>
      ) : null}
      {abierto ? (
        <form
          className={estilos.formulario}
          onSubmit={(e) => void guardar(e)}
          aria-label={titulo}
          noValidate
        >
          {errores.general !== undefined ? <Alerta tono="error">{errores.general}</Alerta> : null}
          <CampoTexto
            etiqueta={conPin ? 'PIN actual' : 'Contraseña actual'}
            type="password"
            inputMode={conPin ? 'numeric' : undefined}
            autoComplete="current-password"
            maxLength={conPin ? 6 : 128}
            value={actual}
            onChange={(e) => {
              setActual(e.target.value);
            }}
            error={errores.actual}
            required
          />
          <CampoTexto
            etiqueta={conPin ? 'PIN nuevo' : 'Contraseña nueva'}
            type="password"
            inputMode={conPin ? 'numeric' : undefined}
            autoComplete="new-password"
            maxLength={conPin ? 6 : 128}
            value={nueva}
            onChange={(e) => {
              setNueva(e.target.value);
            }}
            ayuda={
              conPin
                ? '6 dígitos, sin repetir el mismo número, sin secuencias y sin 4 dígitos seguidos de tu documento.'
                : undefined
            }
            error={errores.nueva}
            required
          />
          <div className={estilos.botones}>
            <Boton type="submit" cargando={guardando} disabled={actual === '' || nueva === ''}>
              {conPin ? 'Guardar PIN' : 'Guardar contraseña'}
            </Boton>
            <Boton
              variante="texto"
              onClick={() => {
                setAbierto(false);
                setErrores({});
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      ) : null}
      <div className={estilos.salida}>
        <Boton
          variante="secundario"
          onClick={() => {
            acciones.cerrarSesion();
          }}
        >
          Cerrar sesión
        </Boton>
      </div>
    </section>
  );
}
