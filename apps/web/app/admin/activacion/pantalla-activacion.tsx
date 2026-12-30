'use client';
/**
 * Portal de administración › Activación (HU-A14, #78; DF §5.14; prototipo «Activación»). Pestañas
 * Resumen, Trabajadores, Solicitudes de acceso, Modo charla y Kit de arranque. El supervisor ve solo
 * su sede (RN-SEG-08) y aprueba si el admin lo habilitó (decisión #58). Los avisos de la activación
 * salen solo por correo: el recordatorio y el mensaje del kit los reenvía la propia empresa desde su
 * WhatsApp (RN-ACT-06, RN-ACT-16).
 */
import {
  Alerta,
  Boton,
  Cargando,
  Etiqueta,
  Icono,
  type NombreIcono,
  Pestanas,
  Silueta,
  Vacio,
} from '@novit/ui';
import { type ReactNode, type SubmitEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import { limiteListaFirmada } from '@novit/reglas';
import {
  agregarAsistente,
  anularCharla,
  aprobarSolicitud,
  type Asistente,
  type Charla,
  cerrarCharla,
  crearCharla,
  desbloquear,
  descargar,
  ErrorApi,
  type EstadoTrabajador,
  type Kit,
  type ListaSolicitudes,
  type ListaTrabajadores,
  listarCharlas,
  listarSedesDeCharla,
  listarSolicitudes,
  listarTrabajadores,
  obtenerKit,
  obtenerResumen,
  quitarAsistente,
  rechazarSolicitud,
  reenviarEnlace,
  type Resumen,
  rutaKit,
  rutaReporte,
  subirListaFirmada,
  type TipoDocumento,
  type TrabajadorActivacion,
} from './api';
import { VistaGuia } from './guia-charla';
import { GUIAS_CHARLA, guiaPorTema } from './guias-charla';
import { useMarca, useTexto } from '../../../components/marca';
import { ConEncabezado } from '../comun/con-encabezado';
import estilos from './activacion.module.css';

export function PantallaActivacion({
  empresaId = null,
  encabezado = null,
}: {
  /**
   * Empresa que abre la consola de clientes (T-72 #413, decisión de #45): Activación en solo
   * lectura con `empresa_id` (resumen con sello, planilla, solicitudes, kit y «Reporte SUNAFIL»),
   * sin desbloquear, reenviar, aprobar ni modo charla. null en el portal admin.
   */
  empresaId?: string | null;
  /** Encabezado de la consola (volver al cliente y su razón social). */
  encabezado?: ReactNode;
} = {}) {
  const deSalud = useMarca().tipo === 'iafas';
  return (
    <PortalConSesion portal={empresaId === null ? 'admin' : 'consola'} titulo="Activación">
      {(perfil) =>
        deSalud ? (
          <ConEncabezado encabezado={encabezado}>
            <Vacio
              icono="activacion"
              texto="Los planes de salud no usan esta pantalla: el gestor crea las cuentas de sus afiliados en Usuarios."
            />
          </ConEncabezado>
        ) : (
          <ContenidoActivacion perfil={perfil} empresaId={empresaId} encabezado={encabezado} />
        )
      }
    </PortalConSesion>
  );
}

interface Aviso {
  tono: 'exito' | 'error';
  texto: string;
}

/** En Vercel la lista firmada admite 4,5 MB hasta #98 (P-150 #303; next.config.ts). */
const EN_VERCEL = process.env.NEXT_PUBLIC_EN_VERCEL === '1';

const mensajeDe = (e: unknown, defecto: string) => (e instanceof ErrorApi ? e.message : defecto);

/**
 * Enlace `wa.me` con el mensaje del kit (RN-ACT-16, P-116 #215): abre el WhatsApp del propio admin
 * para que él elija el grupo. No pasa por la API de Meta ni registra envíos (CP-ACT-16).
 */
export const enlaceWhatsapp = (mensaje: string) =>
  `https://wa.me/?text=${encodeURIComponent(mensaje)}`;

async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

function parametro(nombre: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(nombre);
}

function ContenidoActivacion({
  perfil,
  empresaId,
  encabezado,
}: {
  perfil: Perfil;
  empresaId: string | null;
  encabezado: ReactNode;
}) {
  const soloLectura = empresaId !== null;
  const empresa = empresaId ?? parametro('empresa');
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [version, setVersion] = useState(0);
  const recargar = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let vigente = true;
    obtenerResumen(empresa).then(
      (r) => {
        if (vigente) {
          setResumen(r);
          setError(null);
        }
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No pudimos cargar la activación.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [empresa, version]);

  const puede = (p: string) => perfil.permisos.includes(p);
  /** En la consola no se cambia nada de la empresa, aunque el superadmin tenga el permiso. */
  const puedeCambiar = (p: string) => !soloLectura && puede(p);
  const avisar = (a: Aviso | null) => {
    setAviso(a);
  };

  if (error) {
    return (
      <>
        {encabezado}
        <Alerta tono="error">{error}</Alerta>
      </>
    );
  }
  if (resumen === null) {
    return (
      <>
        {encabezado}
        <Cargando texto="Cargando la activación…">
          <Silueta forma="tarjeta" alto={140} />
          <Silueta lineas={4} />
        </Cargando>
      </>
    );
  }

  const pestanas = [
    {
      id: 'resumen',
      etiqueta: 'Resumen',
      contenido: (
        <PestanaResumen
          resumen={resumen}
          empresa={empresa}
          soloLectura={soloLectura}
          avisar={avisar}
        />
      ),
    },
    {
      id: 'trabajadores',
      etiqueta: `Trabajadores (${resumen.total})`,
      contenido: (
        <PestanaTrabajadores
          empresa={empresa}
          puedeDesbloquear={puedeCambiar('activacion.desbloquear')}
          puedeReenviar={puedeCambiar('activacion.reenviar_enlace')}
          avisar={avisar}
          version={version}
          alCambiar={recargar}
        />
      ),
    },
    {
      id: 'solicitudes',
      etiqueta: `Solicitudes de acceso (${resumen.solicitudes_pendientes})`,
      contenido: (
        <PestanaSolicitudes
          empresa={empresa}
          soloLectura={soloLectura}
          avisar={avisar}
          alCambiar={recargar}
        />
      ),
    },
    ...(puedeCambiar('charla.gestionar')
      ? [
          {
            id: 'charla',
            etiqueta: 'Modo charla',
            contenido: <PestanaCharla resumen={resumen} avisar={avisar} alCambiar={recargar} />,
          },
        ]
      : []),
    ...(puede('activacion.kit')
      ? [
          {
            id: 'kit',
            etiqueta: 'Kit de arranque',
            contenido: <PestanaKit empresa={empresa} soloLectura={soloLectura} avisar={avisar} />,
          },
        ]
      : []),
  ];
  const inicial = parametro('pestana');

  return (
    <div className={estilos.pantalla}>
      {encabezado}
      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      <Pestanas
        etiqueta="Activación"
        pestanas={pestanas}
        seleccionInicial={
          pestanas.some((p) => p.id === inicial) ? (inicial ?? undefined) : undefined
        }
        onCambio={() => {
          setAviso(null);
        }}
      />
    </div>
  );
}

// ── Resumen ─────────────────────────────────────────────────────────────────

function PestanaResumen({
  resumen: r,
  empresa,
  soloLectura,
  avisar,
}: {
  resumen: Resumen;
  empresa: string | null;
  soloLectura: boolean;
  avisar: (a: Aviso | null) => void;
}) {
  const otorgado = r.sello.estado === 'otorgado';
  const embudo = [
    { etiqueta: 'Pre-matriculados (Emifast)', valor: r.embudo.planilla },
    { etiqueta: 'Activados o en charla', valor: r.embudo.activados },
    { etiqueta: `${r.curso_base ?? 'Curso base'} aprobada`, valor: r.embudo.curso_base_aprobado },
    { etiqueta: 'Certificados emitidos', valor: r.embudo.certificados },
  ];
  const maximo = Math.max(1, r.embudo.planilla);

  async function reporte(formato: 'pdf' | 'xlsx') {
    const fallo = await descargar(
      rutaReporte(empresa, formato),
      `reporte-cumplimiento-sst.${formato}`,
    );
    avisar(fallo === null ? null : { tono: 'error', texto: fallo });
  }

  return (
    <div className={estilos.columna}>
      {r.solicitudes_pendientes > 0 ? (
        <a className={estilos.banner} href="?pestana=solicitudes">
          {r.solicitudes_pendientes === 1
            ? `1 solicitud de acceso ${soloLectura ? 'sin aprobar' : 'por revisar'}`
            : `${r.solicitudes_pendientes} solicitudes de acceso ${soloLectura ? 'sin aprobar' : 'por revisar'}`}
        </a>
      ) : null}
      <section className={estilos.tarjeta} aria-labelledby="activados-titulo">
        <div className={estilos.cabeceraTarjeta}>
          <div>
            <h2 id="activados-titulo" className={estilos.titulo}>
              Trabajadores activados
            </h2>
            <p className={estilos.cifra}>
              {r.activados} de {r.total}
              <span className={estilos.porcentaje}> · {r.porcentaje} %</span>
            </p>
            {r.solo_sedes ? <p className={estilos.secundario}>Solo tu sede.</p> : null}
          </div>
          <div className={estilos.botones}>
            <Boton variante="secundario" onClick={() => void reporte('pdf')}>
              Reporte SUNAFIL
            </Boton>
            <Boton variante="secundario" onClick={() => void reporte('xlsx')}>
              Excel
            </Boton>
          </div>
        </div>
        <div
          className={estilos.barra}
          role="progressbar"
          aria-label="Trabajadores activados"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={r.porcentaje}
        >
          <span className={estilos.relleno} style={{ width: `${Math.min(100, r.porcentaje)}%` }} />
          <span className={estilos.marca} aria-hidden="true">
            Sello 80 %
          </span>
        </div>
        <div className={otorgado ? estilos.selloOtorgado : estilos.sello}>
          <strong>{r.sello.texto}</strong>
          <p>
            {otorgado
              ? 'Descarga el reporte de cumplimiento con el registro de capacitaciones de la Ley 29783.'
              : soloLectura
                ? 'Al llegar al 80 % de su planilla SCTR activada, la empresa recibe el sello y el reporte para una inspección.'
                : 'Al llegar al 80 % de tu planilla SCTR activada recibes el sello y el reporte para una inspección.'}
          </p>
        </div>
      </section>

      <section className={estilos.tarjeta} aria-labelledby="embudo-titulo">
        <h2 id="embudo-titulo" className={estilos.titulo}>
          Del SCTR al certificado
        </h2>
        <ul className={estilos.embudo}>
          {embudo.map((p, i) => (
            <li key={p.etiqueta}>
              <span className={estilos.pasoEmbudo} aria-hidden="true">
                {i + 1}
              </span>
              <strong>{p.valor}</strong>
              <span>{p.etiqueta}</span>
              <span className={estilos.barraEmbudo}>
                <span style={{ width: `${(p.valor / maximo) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      {r.pendientes > 0 ? (
        <section className={estilos.tarjetaAviso} aria-labelledby="faltan-titulo">
          <h2 id="faltan-titulo" className={estilos.titulo}>
            Faltan {r.pendientes} por activar
          </h2>
          <p className={estilos.mensaje}>{r.recordatorio}</p>
          <div className={estilos.botones}>
            {soloLectura ? null : (
              <Boton
                onClick={() =>
                  void copiar(r.recordatorio).then((ok) => {
                    avisar(
                      ok
                        ? {
                            tono: 'exito',
                            texto:
                              'Recordatorio copiado. Pégalo en el grupo de WhatsApp de tu obra.',
                          }
                        : {
                            tono: 'error',
                            texto: 'No pudimos copiar el texto. Selecciónalo y cópialo.',
                          },
                    );
                  })
                }
              >
                Copiar recordatorio para WhatsApp
              </Boton>
            )}
            <a className={estilos.enlace} href="?pestana=trabajadores">
              Ver la lista de pendientes
            </a>
          </div>
        </section>
      ) : null}

      <section className={estilos.tarjeta} aria-labelledby="canales-titulo">
        <h2 id="canales-titulo" className={estilos.titulo}>
          ¿Por dónde se activaron?
        </h2>
        <ul className={estilos.canales}>
          {r.canales.map((c) => (
            <li key={c.canal}>
              <i className="fs-indicador__icono fs-indicador__icono--info">
                <Icono nombre={ICONO_CANAL[c.canal] ?? 'activacion'} />
              </i>
              <span>{c.etiqueta}</span>
              <strong>{c.cantidad}</strong>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Ícono de cada canal de «¿Por dónde se activaron?» (solo visual, T-94 #472). */
const ICONO_CANAL: Readonly<Record<string, NombreIcono | undefined>> = {
  qr_constancia: 'activacion',
  enlace_empresa: 'flecha',
  afiche: 'documento',
  charla: 'comunidades',
  directo: 'flecha',
  solicitud: 'perfil',
  cuenta_previa: 'check',
};

// ── Trabajadores ────────────────────────────────────────────────────────────

const FILTROS: { id: 'todos' | EstadoTrabajador; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' },
  { id: 'sin_activar', etiqueta: 'Sin activar' },
  { id: 'en_curso', etiqueta: 'En curso' },
  { id: 'aprobado', etiqueta: 'Aprobados' },
  { id: 'charla', etiqueta: 'Charla' },
];

const TONO: Record<EstadoTrabajador, 'neutro' | 'exito' | 'advertencia' | 'error' | 'info'> = {
  sin_activar: 'neutro',
  bloqueado: 'error',
  charla: 'info',
  en_curso: 'advertencia',
  aprobado: 'exito',
};

const CANAL: Record<string, string> = {
  qr_constancia: 'QR de la constancia',
  enlace_empresa: 'Enlace',
  afiche: 'Afiche',
  directo: 'Enlace directo',
  solicitud: 'Solicitud',
  charla: 'Charla',
  cuenta_previa: 'Ya tenía cuenta',
};

export function PestanaTrabajadores({
  empresa,
  puedeDesbloquear,
  puedeReenviar,
  avisar,
  version,
  alCambiar,
}: {
  empresa: string | null;
  puedeDesbloquear: boolean;
  puedeReenviar: boolean;
  avisar: (a: Aviso | null) => void;
  version: number;
  alCambiar: () => void;
}) {
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState<'todos' | EstadoTrabajador>('todos');
  const [lista, setLista] = useState<ListaTrabajadores | null>(null);
  // #343: el error se muestra en la alerta de la pantalla (avisar); aquí solo se quita el «Cargando…».
  const [fallo, setFallo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    const t = window.setTimeout(
      () => {
        listarTrabajadores(empresa, { q, estado }).then(
          (r) => {
            if (!vigente) return;
            setLista(r);
            setFallo(false);
          },
          (e: unknown) => {
            if (!vigente) return;
            setFallo(true);
            avisar({ tono: 'error', texto: mensajeDe(e, 'No pudimos cargar la planilla.') });
          },
        );
      },
      q ? 300 : 0,
    );
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [empresa, q, estado, version, avisar]);

  async function accion(t: TrabajadorActivacion, tipo: 'desbloquear' | 'reenviar') {
    setOcupado(`${tipo}:${t.usuario_id}`);
    try {
      if (tipo === 'desbloquear') {
        await desbloquear(t.usuario_id);
        avisar({ tono: 'exito', texto: `${t.nombre} ya puede volver a intentarlo.` });
        alCambiar();
      } else {
        const r = await reenviarEnlace(t.usuario_id);
        const copiado = await copiar(r.enlace);
        avisar({
          tono: 'exito',
          texto: r.enviado_a
            ? `Enviamos el enlace a ${r.enviado_a}.${copiado ? ' También lo copiamos para que lo compartas.' : ''}`
            : copiado
              ? 'Enlace copiado. Compártelo con el trabajador.'
              : `Comparte este enlace con el trabajador: ${r.enlace}`,
        });
      }
    } catch (e) {
      avisar({ tono: 'error', texto: mensajeDe(e, 'No pudimos completar la acción.') });
    } finally {
      setOcupado(null);
    }
  }

  const conteo = (id: 'todos' | EstadoTrabajador) =>
    id === 'sin_activar' && lista
      ? ` (${lista.conteos.sin_activar + lista.conteos.bloqueado})`
      : '';

  return (
    <section className={estilos.tarjeta} aria-label="Trabajadores de la planilla">
      <div className={estilos.filtros}>
        <label className={estilos.oculto} htmlFor="buscar-trabajador">
          Buscar por nombre o DNI
        </label>
        <input
          id="buscar-trabajador"
          type="search"
          className={`fs-campo__control ${estilos.buscar}`}
          placeholder="Buscar por nombre o DNI"
          maxLength={100}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
          }}
        />
        <div className={estilos.chips} role="group" aria-label="Estado">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={estilos.chip}
              aria-pressed={estado === f.id}
              onClick={() => {
                setEstado(f.id);
              }}
            >
              {f.etiqueta}
              {conteo(f.id)}
            </button>
          ))}
        </div>
      </div>
      {lista === null && !fallo ? (
        <Cargando texto="Cargando la planilla…">
          <Silueta forma="tarjeta" alto={140} />
          <Silueta lineas={4} />
        </Cargando>
      ) : lista === null ? null : lista.datos.length === 0 ? (
        <Vacio texto="No hay trabajadores con ese filtro." icono="filtro" />
      ) : (
        <div className="fs-tabla-contenedor">
          <table className="fs-tabla">
            <caption className={estilos.oculto}>Trabajadores ({lista.total})</caption>
            <thead>
              <tr>
                <th scope="col">Trabajador</th>
                <th scope="col">DNI</th>
                <th scope="col">Cargo</th>
                <th scope="col">Estado</th>
                <th scope="col">Activó por</th>
                <th scope="col">
                  <span className={estilos.oculto}>Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.datos.map((t) => (
                <tr key={t.usuario_id} data-documento={t.nro_documento}>
                  <td data-etiqueta="Trabajador">
                    <span className={estilos.celdaPersona}>
                      <strong>{t.nombre}</strong>
                      {t.sede ? <span className={estilos.secundario}>{t.sede}</span> : null}
                    </span>
                  </td>
                  <td data-etiqueta="DNI">{t.nro_documento}</td>
                  <td data-etiqueta="Cargo">{t.cargo ?? '—'}</td>
                  <td data-etiqueta="Estado">
                    <Etiqueta tono={TONO[t.estado]}>{t.estado_etiqueta}</Etiqueta>
                  </td>
                  <td data-etiqueta="Activó por">{t.canal ? (CANAL[t.canal] ?? t.canal) : '—'}</td>
                  <td className={estilos.acciones}>
                    {t.estado === 'bloqueado' && puedeDesbloquear ? (
                      <Boton
                        variante="secundario"
                        className={estilos.accion}
                        cargando={ocupado === `desbloquear:${t.usuario_id}`}
                        disabled={ocupado !== null}
                        aria-label={`Desbloquear a ${t.nombre}`}
                        onClick={() => void accion(t, 'desbloquear')}
                      >
                        Desbloquear
                      </Boton>
                    ) : null}
                    {(t.estado === 'sin_activar' || t.estado === 'bloqueado') && puedeReenviar ? (
                      <Boton
                        variante="secundario"
                        className={estilos.accion}
                        cargando={ocupado === `reenviar:${t.usuario_id}`}
                        disabled={ocupado !== null}
                        aria-label={`Reenviar enlace a ${t.nombre}`}
                        onClick={() => void accion(t, 'reenviar')}
                      >
                        Reenviar enlace
                      </Boton>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ── Solicitudes ─────────────────────────────────────────────────────────────

export function PestanaSolicitudes({
  empresa,
  soloLectura = false,
  avisar,
  alCambiar,
}: {
  empresa: string | null;
  /** Consola de clientes (T-72 #413): sin «Aprobar» ni «Rechazar». */
  soloLectura?: boolean;
  avisar: (a: Aviso | null) => void;
  alCambiar: () => void;
}) {
  const tx = useTexto();
  const [lista, setLista] = useState<ListaSolicitudes | null>(null);
  // #343: el error se muestra en la alerta de la pantalla (avisar); aquí solo se quita el «Cargando…».
  const [fallo, setFallo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    listarSolicitudes(empresa).then(
      (r) => {
        if (!vigente) return;
        setLista(r);
        setFallo(false);
      },
      (e: unknown) => {
        if (!vigente) return;
        setFallo(true);
        avisar({ tono: 'error', texto: mensajeDe(e, 'No pudimos cargar las solicitudes.') });
      },
    );
    return () => {
      vigente = false;
    };
  }, [empresa, version, avisar]);

  async function resolver(id: string, nombre: string, aprobar: boolean) {
    let motivo = '';
    if (!aprobar) {
      const r = window.prompt(`Motivo del rechazo de ${nombre} (opcional):`, '');
      if (r === null) return;
      motivo = r;
    }
    setOcupado(id);
    try {
      if (aprobar) await aprobarSolicitud(id);
      else await rechazarSolicitud(id, motivo);
      avisar({
        tono: 'exito',
        texto: aprobar
          ? `Aprobaste a ${nombre}. Le enviamos por correo su enlace para crear su PIN.`
          : `Rechazaste la solicitud de ${nombre}. Le avisamos por correo.`,
      });
      setVersion((v) => v + 1);
      alCambiar();
    } catch (e) {
      avisar({ tono: 'error', texto: mensajeDe(e, 'No pudimos resolver la solicitud.') });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className={estilos.columna}>
      <p className={estilos.info}>
        {soloLectura
          ? 'Personas que no están en la planilla SCTR de la empresa y pidieron acceso desde el QR. Las aprueba o rechaza la empresa desde su portal.'
          : tx(
              'Personas que no están en tu planilla SCTR y pidieron acceso desde el QR. Si apruebas, FeSeguros te ayuda a incluirlas en tu póliza.',
            )}
      </p>
      {lista === null && !fallo ? (
        <Cargando texto="Cargando solicitudes…">
          <Silueta forma="tarjeta" alto={140} />
          <Silueta lineas={4} />
        </Cargando>
      ) : lista === null ? null : lista.datos.length === 0 ? (
        <Vacio texto="No hay solicitudes de acceso." icono="perfil" />
      ) : (
        <ul className={estilos.solicitudes}>
          {lista.datos.map((s) => (
            <li key={s.id} className={estilos.tarjeta} data-solicitud={s.nro_documento}>
              <div>
                <strong>{s.nombre}</strong>
                <span className={estilos.secundario}>
                  {s.tipo_documento.toUpperCase()} {s.nro_documento} · {s.cargo} · {s.sede}
                </span>
                <span className={estilos.secundario}>{s.correo}</span>
              </div>
              {s.estado === 'pendiente' ? (
                lista.puede_resolver && !soloLectura ? (
                  <div className={estilos.botones}>
                    <Boton
                      variante="secundario"
                      disabled={ocupado !== null}
                      onClick={() => void resolver(s.id, s.nombre, false)}
                    >
                      Rechazar
                    </Boton>
                    <Boton
                      cargando={ocupado === s.id}
                      disabled={ocupado !== null}
                      onClick={() => void resolver(s.id, s.nombre, true)}
                    >
                      Aprobar
                    </Boton>
                  </div>
                ) : (
                  <Etiqueta tono="advertencia">Pendiente</Etiqueta>
                )
              ) : (
                <Etiqueta tono={s.estado === 'aprobada' ? 'exito' : 'neutro'}>
                  {s.estado === 'aprobada'
                    ? s.inclusion_sctr === 'incluido'
                      ? 'Aprobada · incluida en el SCTR'
                      : 'Aprobada · inclusión SCTR pendiente'
                    : s.estado === 'rechazada'
                      ? 'Rechazada'
                      : 'Vencida'}
                </Etiqueta>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Modo charla ─────────────────────────────────────────────────────────────

const ETIQUETA_DOCUMENTO: Readonly<Record<string, string | undefined>> = {
  dni: 'DNI',
  ce: 'CE',
  pasaporte: 'Pasaporte',
};

const DURACION_GUIA = '5';

const SIN_SEDE = 'Elige la sede de la charla.';

const etiquetaDocumento = (tipo: string) => ETIQUETA_DOCUMENTO[tipo] ?? tipo.toUpperCase();

const fechaCharla = (iso: string) =>
  new Date(iso).toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export function PestanaCharla({
  resumen,
  avisar,
  alCambiar,
}: {
  resumen: Resumen;
  avisar: (a: Aviso | null) => void;
  alCambiar: () => void;
}) {
  const tx = useTexto();
  // P-119 (#218): las charlas cerradas siguen a la vista para adjuntar o bajar la lista firmada.
  const [charlas, setCharlas] = useState<Charla[] | null>(null);
  const [documento, setDocumento] = useState('');
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>('dni');
  const [tema, setTema] = useState(resumen.curso_base ?? '');
  const [capacitador, setCapacitador] = useState('');
  const [duracion, setDuracion] = useState('45');
  const [tipo, setTipo] = useState<Charla['tipo']>('induccion');
  // T-147 (#580): guía opcional de 5 minutos. Vive solo en la pantalla: no viaja a la API.
  const [codigoGuia, setCodigoGuia] = useState('');
  const [antesDeGuia, setAntesDeGuia] = useState({ tema, duracion });
  const guia = GUIAS_CHARLA.find((g) => g.codigo === codigoGuia) ?? null;
  const [ocupado, setOcupado] = useState(false);
  const [errorDni, setErrorDni] = useState<string | null>(null);
  // P-154 (#316), RN-SEG-08: el supervisor con más de una sede elige la de la charla. El admin de
  // empresa no ve el campo: su charla puede ser de toda la empresa (RN-ACT-12).
  const [sedes, setSedes] = useState<{ id: string; nombre: string }[] | null>(
    resumen.solo_sedes ? null : [],
  );
  const [sede, setSede] = useState('');
  const [errorSede, setErrorSede] = useState<string | null>(null);
  const campoSede = useRef<HTMLSelectElement>(null);
  const eligeSede = (sedes?.length ?? 0) > 1;

  useEffect(() => {
    if (!resumen.solo_sedes) return;
    let vigente = true;
    listarSedesDeCharla().then(
      (r) => {
        if (vigente) setSedes(r);
      },
      // Sin la lista, la API decide: con una sola sede la toma; con varias responde 422.
      () => {
        if (vigente) setSedes([]);
      },
    );
    return () => {
      vigente = false;
    };
  }, [resumen.solo_sedes]);

  useEffect(() => {
    let vigente = true;
    listarCharlas().then(
      (r) => {
        if (vigente) setCharlas(r);
      },
      () => {
        if (vigente) setCharlas([]);
      },
    );
    return () => {
      vigente = false;
    };
  }, []);

  const lista = charlas ?? [];
  const charla = lista.find((c) => c.estado === 'abierta') ?? null;
  const guiaEnCurso = charla === null ? null : guiaPorTema(charla.tema);
  const anteriores = lista.filter((c) => c.estado !== 'abierta');
  const actualizar = (c: Charla) => {
    setCharlas((previas) => {
      const resto = (previas ?? []).filter((x) => x.id !== c.id);
      return [c, ...resto];
    });
  };

  /**
   * La guía llena el tema y la duración. Al cambiarla o quitarla vuelve lo que había antes, salvo lo
   * que la persona ya editó a mano, que se respeta.
   */
  function elegirGuia(codigo: string) {
    const previo = {
      tema: guia !== null && tema === guia.titulo ? antesDeGuia.tema : tema,
      duracion: guia !== null && duracion === DURACION_GUIA ? antesDeGuia.duracion : duracion,
    };
    const nueva = GUIAS_CHARLA.find((g) => g.codigo === codigo) ?? null;
    setAntesDeGuia(previo);
    setCodigoGuia(codigo);
    setTema(nueva?.titulo ?? previo.tema);
    setDuracion(nueva === null ? previo.duracion : DURACION_GUIA);
  }

  async function iniciar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (resumen.curso_base_id === null) {
      avisar({
        tono: 'error',
        texto: tx('Tu aseguradora aún no tiene curso base para la charla.'),
      });
      return;
    }
    if (eligeSede && sede === '') {
      // Mismo texto que el 422 de POST /charlas (P-154 #316).
      setErrorSede(SIN_SEDE);
      campoSede.current?.focus();
      return;
    }
    setErrorSede(null);
    setOcupado(true);
    try {
      actualizar(
        await crearCharla({
          curso_id: resumen.curso_base_id,
          ...(eligeSede ? { sede_id: sede } : {}),
          fecha: new Date().toISOString(),
          duracion_min: Number(duracion),
          tipo,
          tema,
          capacitador,
        }),
      );
      // Cada charla empieza con DNI, el documento de la mayoría de la planilla.
      setTipoDocumento('dni');
      setDocumento('');
      setErrorDni(null);
      avisar(null);
    } catch (err) {
      const enSede = err instanceof ErrorApi ? err.campo('sede_id') : null;
      if (enSede) {
        setErrorSede(enSede);
        campoSede.current?.focus();
      } else {
        avisar({ tono: 'error', texto: mensajeDe(err, 'No pudimos crear la charla.') });
      }
    } finally {
      setOcupado(false);
    }
  }

  async function agregar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!charla || documento.trim() === '') return;
    setOcupado(true);
    try {
      actualizar(await agregarAsistente(charla.id, documento, tipoDocumento));
      setDocumento('');
      setErrorDni(null);
    } catch (err) {
      setErrorDni(
        err instanceof ErrorApi
          ? (err.campo('nro_documento') ?? err.message)
          : 'No pudimos agregar al asistente.',
      );
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(c: Charla, a: Asistente) {
    setOcupado(true);
    try {
      await quitarAsistente(c.id, a);
      actualizar({ ...c, asistentes: c.asistentes.filter((x) => x.usuario_id !== a.usuario_id) });
    } catch (err) {
      avisar({ tono: 'error', texto: mensajeDe(err, 'No pudimos quitar al asistente.') });
    } finally {
      setOcupado(false);
    }
  }

  async function cerrar() {
    if (!charla) return;
    setOcupado(true);
    try {
      const r = await cerrarCharla(charla.id);
      avisar({
        tono: 'exito',
        texto: r.sello_otorgado_ahora
          ? `Asistencia guardada. ¡Llegaste al ${String(r.porcentaje)} % y obtuviste el sello «Capacitación SST al día»!`
          : `Asistencia guardada: ${String(r.charla.asistentes.length)} asistentes.${
              r.porcentaje === null ? '' : ` Activación: ${String(r.porcentaje)} %.`
            }`,
      });
      actualizar(r.charla);
      alCambiar();
    } catch (err) {
      avisar({ tono: 'error', texto: mensajeDe(err, 'No pudimos cerrar la charla.') });
    } finally {
      setOcupado(false);
    }
  }

  /** 08 · charla: abierta → anulada (POST /charlas/{id}/anular; P-150 #303). */
  async function anular() {
    if (!charla) return;
    if (!window.confirm(`¿Anular la charla «${charla.tema}»? La asistencia no se guardará.`)) {
      return;
    }
    setOcupado(true);
    try {
      actualizar(await anularCharla(charla.id));
      avisar({ tono: 'exito', texto: 'Charla anulada.' });
    } catch (err) {
      avisar({ tono: 'error', texto: mensajeDe(err, 'No pudimos anular la charla.') });
    } finally {
      setOcupado(false);
    }
  }

  async function adjuntar(c: Charla, archivo: File | undefined) {
    if (!archivo) return;
    // RN-ACT-12 (P-150 #303): en Vercel, 4,5 MB hasta #98; se avisa antes de subir.
    const limite = limiteListaFirmada(EN_VERCEL);
    if (archivo.size > limite.bytes) {
      avisar({ tono: 'error', texto: limite.mensaje });
      return;
    }
    setOcupado(true);
    try {
      actualizar(await subirListaFirmada(c.id, archivo));
      avisar({ tono: 'exito', texto: 'Lista firmada adjunta.' });
    } catch (err) {
      avisar({
        tono: 'error',
        texto:
          err instanceof ErrorApi && err.estado === 413
            ? limite.mensaje
            : mensajeDe(err, 'No pudimos adjuntar la lista.'),
      });
    } finally {
      setOcupado(false);
    }
  }

  const bajar = async (ruta: string, nombre: string) => {
    const fallo = await descargar(ruta, nombre);
    if (fallo !== null) avisar({ tono: 'error', texto: fallo });
  };

  return (
    <div className={estilos.columna}>
      <p className={estilos.info}>
        Para trabajadores sin celular o en obras sin señal: proyecta el curso y registra la
        asistencia por documento. Cuenta para la activación; el certificado sale al aprobar la
        evaluación.
      </p>
      {charlas === null || sedes === null ? (
        <Cargando texto="Cargando charlas…">
          <Silueta forma="tarjeta" alto={140} />
          <Silueta lineas={4} />
        </Cargando>
      ) : charla === null ? (
        /* T-95 (#473): «Nueva charla» pensada primero para el celular en obra: campos en una columna
           y «Empezar charla» primario a todo el ancho. */
        <div className={guia === null ? undefined : estilos.conGuia}>
          <form
            className={`${estilos.tarjeta} ${estilos.formularioCharla}`}
            aria-label="Nueva charla"
            onSubmit={(e) => void iniciar(e)}
          >
            <h2 className={estilos.titulo}>Nueva charla</h2>
            <label className={estilos.campo}>
              <span>Curso de la charla</span>
              <input
                className="fs-campo__control"
                value={resumen.curso_base ?? 'Sin curso base'}
                readOnly
              />
            </label>
            {eligeSede ? (
              <div className={estilos.campo}>
                <label htmlFor="sede-charla">Sede</label>
                <select
                  id="sede-charla"
                  ref={campoSede}
                  className="fs-campo__control"
                  aria-required="true"
                  aria-invalid={errorSede !== null}
                  aria-describedby={errorSede ? 'error-sede' : undefined}
                  value={sede}
                  onChange={(e) => {
                    setSede(e.target.value);
                    setErrorSede(null);
                  }}
                >
                  <option value="">Elige la sede</option>
                  {sedes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
                {errorSede ? (
                  <span id="error-sede" className={estilos.error} role="alert">
                    {errorSede}
                  </span>
                ) : null}
              </div>
            ) : null}
            <div className={estilos.campo}>
              <label htmlFor="guia-charla">Guía de 5 minutos</label>
              <select
                id="guia-charla"
                className="fs-campo__control"
                aria-describedby="ayuda-guia"
                value={codigoGuia}
                onChange={(e) => {
                  elegirGuia(e.target.value);
                }}
              >
                <option value="">Sin guía</option>
                {GUIAS_CHARLA.map((g) => (
                  <option key={g.codigo} value={g.codigo}>
                    {g.titulo}
                  </option>
                ))}
              </select>
              <span id="ayuda-guia" className={estilos.ayudaGuia}>
                {guia === null
                  ? 'Opcional. Te da el guion y llena el tema y la duración.'
                  : 'Llenamos el tema y la duración; puedes cambiarlos.'}
              </span>
              {guia === null ? null : (
                <a className={estilos.irAGuia} href="#guia-elegida">
                  Ir a la guía
                  <Icono nombre="abajo" tamano={18} />
                </a>
              )}
            </div>
            <label className={estilos.campo}>
              <span>Tipo</span>
              <select
                className="fs-campo__control"
                value={tipo}
                onChange={(e) => {
                  setTipo(e.target.value as Charla['tipo']);
                }}
              >
                <option value="induccion">Inducción</option>
                <option value="capacitacion">Capacitación</option>
                <option value="entrenamiento">Entrenamiento</option>
                <option value="simulacro">Simulacro</option>
              </select>
            </label>
            <label className={estilos.campo}>
              <span>Tema</span>
              <input
                className="fs-campo__control"
                required
                maxLength={200}
                value={tema}
                onChange={(e) => {
                  setTema(e.target.value);
                }}
              />
            </label>
            <label className={estilos.campo}>
              <span>Capacitador</span>
              <input
                className="fs-campo__control"
                required
                maxLength={120}
                value={capacitador}
                onChange={(e) => {
                  setCapacitador(e.target.value);
                }}
              />
            </label>
            <label className={estilos.campo}>
              <span>Duración (minutos)</span>
              <input
                className="fs-campo__control"
                type="number"
                inputMode="numeric"
                min={5}
                max={240}
                required
                value={duracion}
                onChange={(e) => {
                  setDuracion(e.target.value);
                }}
              />
            </label>
            <Boton type="submit" bloque tamano="grande" cargando={ocupado}>
              Empezar charla
            </Boton>
          </form>
          {guia === null ? null : (
            <section
              id="guia-elegida"
              className={`${estilos.tarjeta} ${estilos.guiaElegida}`}
              aria-label="Guía elegida"
            >
              <VistaGuia key={guia.codigo} guia={guia} nivel={2} />
            </section>
          )}
        </div>
      ) : (
        <section className={`${estilos.tarjeta} ${estilos.enCurso}`} aria-label="Charla en curso">
          {/* Cabecera fija (T-95 #473): el curso, el contador y la acción principal siempre a mano
              mientras se registra la asistencia en el celular. */}
          <div className={estilos.cabeceraCharla}>
            <div className={estilos.datosCharla}>
              <Etiqueta tono="info">En curso</Etiqueta>
              <strong className={estilos.cursoCharla}>{charla.curso}</strong>
              <span className={estilos.secundario}>
                {charla.tema} · {charla.horas}
              </span>
            </div>
            <p className={estilos.contadorCharla} aria-live="polite">
              <strong>{charla.asistentes.length}</strong>{' '}
              {charla.asistentes.length === 1 ? 'asistente' : 'asistentes'}
            </p>
            <Boton
              className={estilos.cerrarCharla}
              disabled={ocupado || charla.asistentes.length === 0}
              onClick={() => void cerrar()}
            >
              Cerrar charla y guardar asistencia
            </Boton>
          </div>
          {guiaEnCurso === null ? null : (
            <details className={estilos.verGuia}>
              <summary>
                <Icono nombre="libro" />
                Ver guía
                <Icono nombre="abajo" />
              </summary>
              <VistaGuia guia={guiaEnCurso} nivel={3} />
            </details>
          )}
          <form className={estilos.filaDni} onSubmit={(e) => void agregar(e)}>
            <label className={estilos.campoCorto}>
              <span>Tipo de documento</span>
              {/* Nombre explícito: dentro de la etiqueta, el nombre incluiría la opción elegida. */}
              <select
                aria-label="Tipo de documento"
                className={`fs-campo__control ${estilos.controlGrande}`}
                value={tipoDocumento}
                onChange={(e) => {
                  setTipoDocumento(e.target.value as TipoDocumento);
                }}
              >
                <option value="dni">DNI</option>
                <option value="ce">CE</option>
                <option value="pasaporte">Pasaporte</option>
              </select>
            </label>
            <div className={estilos.documentoYAgregar}>
              <label className={estilos.campo}>
                <span>Número de documento del asistente</span>
                <input
                  className={`fs-campo__control ${estilos.controlGrande}`}
                  inputMode={tipoDocumento === 'dni' ? 'numeric' : 'text'}
                  autoComplete="off"
                  maxLength={12}
                  value={documento}
                  aria-invalid={errorDni !== null}
                  aria-describedby={errorDni ? 'error-dni' : undefined}
                  onChange={(e) => {
                    setDocumento(e.target.value);
                  }}
                />
              </label>
              <Boton
                type="submit"
                tamano="grande"
                className={estilos.agregar}
                disabled={ocupado || documento.trim() === ''}
              >
                Agregar
              </Boton>
            </div>
          </form>
          {errorDni ? (
            <p id="error-dni" className={estilos.error} role="alert">
              {errorDni}
            </p>
          ) : null}
          <h3 className={estilos.subtitulo}>Asistentes ({charla.asistentes.length})</h3>
          {charla.asistentes.length === 0 ? (
            <p className={estilos.vacioCharla}>Aún no hay asistentes.</p>
          ) : (
            <ul className={estilos.asistentes}>
              {charla.asistentes.map((a) => (
                <li key={a.usuario_id}>
                  <span className={estilos.asistente}>
                    <span className={estilos.nombreAsistente}>{a.nombre}</span>
                    <span className={estilos.secundario}>
                      {etiquetaDocumento(a.tipo_documento)} {a.nro_documento}
                    </span>
                  </span>
                  <Boton
                    variante="texto"
                    disabled={ocupado}
                    aria-label={`Quitar a ${a.nombre}`}
                    onClick={() => void quitar(charla, a)}
                  >
                    Quitar
                  </Boton>
                </li>
              ))}
            </ul>
          )}
          <div className={estilos.accionesCharla}>
            <Boton
              variante="secundario"
              onClick={() =>
                void bajar(`/charlas/${charla.id}/lista-asistencia`, 'lista-asistencia.pdf')
              }
            >
              <Icono nombre="bajar" />
              Imprimir lista de asistencia
            </Boton>
            <Boton variante="peligro" disabled={ocupado} onClick={() => void anular()}>
              Anular charla
            </Boton>
          </div>
        </section>
      )}
      {anteriores.length > 0 ? (
        <section className={estilos.columna} aria-labelledby="charlas-anteriores">
          <h2 id="charlas-anteriores" className={estilos.titulo}>
            Charlas anteriores
          </h2>
          <ul className={estilos.listaCharlas}>
            {anteriores.map((c) => (
              <li
                key={c.id}
                className={`${estilos.tarjeta} ${estilos.charlaAnterior}`}
                data-charla={c.id}
              >
                <div className={estilos.cabeceraAnterior}>
                  <div>
                    <strong>{c.tema}</strong>
                    <span className={estilos.secundario}>
                      {fechaCharla(c.fecha)} · {c.asistentes.length}{' '}
                      {c.asistentes.length === 1 ? 'asistente' : 'asistentes'}
                      {c.sede ? ` · ${c.sede}` : ''}
                    </span>
                  </div>
                  {c.estado === 'anulada' ? (
                    <Etiqueta tono="neutro">Anulada</Etiqueta>
                  ) : (
                    <Etiqueta tono={c.lista_firmada ? 'exito' : 'advertencia'}>
                      {c.lista_firmada ? 'Lista firmada adjunta' : 'Sin lista firmada'}
                    </Etiqueta>
                  )}
                </div>
                {c.estado === 'anulada' ? null : (
                  <div className={estilos.botones}>
                    <label className={`fs-boton fs-boton--secundario ${estilos.adjuntar}`}>
                      <Icono nombre="documento" />
                      {c.lista_firmada ? 'Reemplazar lista firmada' : 'Adjuntar lista firmada'}
                      <input
                        type="file"
                        className={estilos.oculto}
                        accept="application/pdf,image/jpeg,image/png"
                        disabled={ocupado}
                        onChange={(e) => {
                          const archivo = e.target.files?.[0];
                          e.target.value = '';
                          void adjuntar(c, archivo);
                        }}
                      />
                    </label>
                    {c.lista_firmada ? (
                      <Boton
                        variante="texto"
                        onClick={() =>
                          void bajar(
                            `/charlas/${c.id}/lista-firmada`,
                            `lista-firmada-${c.id.slice(0, 8)}`,
                          )
                        }
                      >
                        Descargar lista firmada
                      </Boton>
                    ) : null}
                    <Boton
                      variante="texto"
                      onClick={() =>
                        void bajar(`/charlas/${c.id}/lista-asistencia`, 'lista-asistencia.pdf')
                      }
                    >
                      Imprimir lista de asistencia
                    </Boton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

// ── Kit de arranque ─────────────────────────────────────────────────────────

export function PestanaKit({
  empresa,
  soloLectura,
  avisar,
}: {
  empresa: string | null;
  soloLectura: boolean;
  avisar: (a: Aviso | null) => void;
}) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    obtenerKit(empresa).then(
      (k) => {
        if (vigente) setKit(k);
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No pudimos cargar el kit.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [empresa]);

  if (error) return <Alerta tono="error">{error}</Alerta>;
  if (!kit) {
    return (
      <Cargando texto="Cargando el kit…">
        <Silueta forma="tarjeta" alto={140} />
        <Silueta lineas={4} />
      </Cargando>
    );
  }

  const bajar = async (formato: 'afiche' | 'qr') => {
    const fallo = await descargar(
      rutaKit(empresa, formato),
      formato === 'afiche' ? 'afiche-a4.pdf' : 'qr-constancia.png',
    );
    avisar(fallo === null ? null : { tono: 'error', texto: fallo });
  };

  return (
    <div className={estilos.kit}>
      <section className={estilos.tarjeta} aria-labelledby="kit-mensaje">
        <h2 id="kit-mensaje" className={estilos.titulo}>
          Mensaje para el grupo de WhatsApp de la obra
        </h2>
        <p className={estilos.mensaje}>{kit.mensaje}</p>
        <div className={estilos.botonesKit}>
          <Boton
            onClick={() =>
              void copiar(kit.mensaje).then((ok) => {
                avisar(
                  ok
                    ? { tono: 'exito', texto: 'Mensaje copiado. Pégalo en el grupo de tu obra.' }
                    : {
                        tono: 'error',
                        texto: 'No pudimos copiar el texto. Selecciónalo y cópialo.',
                      },
                );
              })
            }
          >
            <Icono nombre="documento" />
            Copiar mensaje
          </Boton>
          {/* RN-ACT-16, P-116 (#215): se abre el WhatsApp del propio admin; la plataforma no envía nada. */}
          <a
            className="fs-boton fs-boton--secundario"
            href={enlaceWhatsapp(kit.mensaje)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir en WhatsApp
          </a>
        </div>
      </section>
      <section className={`${estilos.tarjeta} ${estilos.tarjetaQr}`} aria-labelledby="kit-qr">
        <h2 id="kit-qr" className={estilos.titulo}>
          {soloLectura ? 'QR de la empresa' : 'QR de tu empresa'}
        </h2>
        {/* SVG generado por la API a partir del enlace de la empresa. */}
        <div
          className={estilos.qr}
          role="img"
          aria-label={`QR que abre ${kit.enlace}`}
          dangerouslySetInnerHTML={{ __html: kit.qr_svg }}
        />
        <p className={estilos.secundario}>
          {soloLectura
            ? 'QR único de la empresa. También va impreso en su constancia SCTR.'
            : 'QR único de tu empresa. También va impreso en tu constancia SCTR.'}
        </p>
        <div className={estilos.botonesKit}>
          <Boton variante="secundario" onClick={() => void bajar('afiche')}>
            <Icono nombre="bajar" />
            Afiche A4
          </Boton>
          <Boton variante="secundario" onClick={() => void bajar('qr')}>
            <Icono nombre="bajar" />
            QR para la constancia SCTR
          </Boton>
        </div>
        <a className={estilos.enlace} href={kit.enlace} target="_blank" rel="noopener noreferrer">
          Ver lo que ve el trabajador
        </a>
      </section>
    </div>
  );
}
