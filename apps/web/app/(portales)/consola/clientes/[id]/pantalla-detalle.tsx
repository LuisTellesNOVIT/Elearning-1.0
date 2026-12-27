'use client';
import {
  LIMITES_MOTIVO_SUSPENSION,
  MENSAJE_CONFIRMAR_SUSPENSION,
  MENSAJE_MOTIVO_SUSPENSION,
} from '@novit/reglas';
import {
  Alerta,
  Avatar,
  Boton,
  Cargando,
  CuadriculaIndicadores,
  Etiqueta,
  Indicador,
  Silueta,
  Tarjeta,
  Vacio,
  Ventana,
} from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useCallback, useEffect, useId, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../../../components/portal-con-sesion';
import { ESTADOS as ESTADOS_USUARIO, type Invitacion } from '../../../../admin/usuarios/api';
import { EnlaceInvitacion } from '../../../../admin/usuarios/enlace-invitacion';
import {
  type AdminEmpresa,
  type AdminNombrado,
  apiClientes,
  type DetalleCliente,
  dia,
  ErrorApi,
  ETIQUETAS_ORIGEN,
  ETIQUETAS_RUBRO,
  fechaCorta,
  numero,
  porcentaje,
} from '../api';
import { CamposAdmin, leerAdmin } from '../campos-admin';
import { CabeceraCliente } from '../encabezado-cliente';
import { useMarca, useTexto } from '../../../../../components/marca';
import estilos from '../clientes.module.css';

/**
 * Consola › Clientes › Detalle (HU-S01 #90; P-136 #257, P-99 #197): indicadores de la empresa,
 * admins con su contacto, póliza vigente, enlaces a su Tablero, Reportes y Activación,
 * «Suspender»/«Reactivar» (solo superadmin, RN-ORG-03), «Nombrar admin» cuando la empresa no
 * tiene admin activo ni invitado (P-156 #320, P-160 #330) y «Reenviar invitación» / «Copiar
 * enlace» para el admin invitado o activo sin contraseña (RN-USR-05, P-168 #368).
 */
export function PantallaDetalleCliente({ id }: { id: string }) {
  const tx = useTexto();
  return (
    <PortalConSesion portal="consola" titulo={tx('Clientes')}>
      {(perfil) => <ContenidoDetalle id={id} perfil={perfil} />}
    </PortalConSesion>
  );
}

const nombreDe = (a: Pick<AdminEmpresa, 'nombres' | 'apellido_paterno' | 'apellido_materno'>) =>
  [a.nombres, a.apellido_paterno, a.apellido_materno].filter(Boolean).join(' ');

function ContenidoDetalle({ id, perfil }: { id: string; perfil: Perfil }) {
  const tx = useTexto();
  const deSalud = useMarca().tipo === 'iafas';
  const [detalle, setDetalle] = useState<DetalleCliente | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enlace, setEnlace] = useState<{ admin: string; invitacion: Invitacion } | null>(null);
  const puedeSuspender = perfil.permisos.includes('empresa.suspender');

  const cargar = useCallback(async () => {
    try {
      setDetalle(await apiClientes.detalle(id));
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : tx('No pudimos cargar la empresa.'));
    }
  }, [id, tx]);

  // RN-USR-05 (P-168 #368): enlace nuevo de 7 días; el anterior queda anulado. Uno por hora.
  async function reenviar(a: AdminEmpresa, canal: 'correo' | 'copiar') {
    setAviso(null);
    setError(null);
    setEnlace(null);
    const nombre = nombreDe(a);
    try {
      const invitacion = await apiClientes.reenviarInvitacion(a.id, canal);
      if (invitacion.enlace !== undefined) setEnlace({ admin: nombre, invitacion });
      else setAviso(`Reenviamos la invitación a ${nombre}.`);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos reenviar la invitación.');
    }
  }

  useEffect(() => {
    let vigente = true;
    apiClientes.detalle(id).then(
      (d) => {
        if (vigente) setDetalle(d);
      },
      (e: unknown) => {
        if (vigente)
          setError(e instanceof ErrorApi ? e.message : tx('No pudimos cargar la empresa.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [id, tx]);

  const volver = (
    <Link className={estilos.volver} href="/consola/clientes">
      {tx('← Volver a Clientes')}
    </Link>
  );

  if (detalle === null) {
    return (
      <div className={estilos.pantalla}>
        {volver}
        {error !== null ? (
          <Alerta tono="error">{error}</Alerta>
        ) : (
          <Cargando texto={tx('Cargando la empresa…')}>
            <Silueta forma="linea" ancho="40%" alto={28} />
            <Silueta forma="tarjeta" alto={96} />
            <Silueta lineas={4} />
          </Cargando>
        )}
      </div>
    );
  }

  const d = detalle;
  const i = d.indicadores;
  return (
    <div className={estilos.pantalla}>
      {/* T-95 (#473, ficha D3): cabecera de detalle compartida con las subpáginas, con las secciones
          de la empresa como pestañas de navegación y «Suspender» o «Reactivar» como acción. */}
      <CabeceraCliente
        id={d.id}
        razonSocial={d.razon_social}
        estado={d.estado}
        volver={{
          ruta: '/consola/clientes',
          texto: deSalud ? '← Volver a Planes y empresas' : tx('← Volver a Clientes'),
        }}
        detalle={
          <>
            {d.ruc === null ? null : `RUC ${d.ruc} · `}
            {d.rubro === null ? null : `${ETIQUETAS_RUBRO[d.rubro]} · `}{' '}
            {ETIQUETAS_ORIGEN[d.origen]} · alta el {fechaCorta(d.creado_en)}
          </>
        }
        acciones={
          puedeSuspender && d.estado !== 'baja' ? (
            <CambioEstado
              detalle={d}
              alCambiar={(texto) => {
                setAviso(texto);
                void cargar();
              }}
            />
          ) : null
        }
        conCertificados={perfil.roles.includes('superadmin')}
      />
      <div aria-live="polite">
        {aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}
        {enlace !== null ? (
          <Alerta tono="info" titulo={`Nuevo enlace para ${enlace.admin}`}>
            <EnlaceInvitacion
              enlace={enlace.invitacion.enlace ?? ''}
              expiraEn={enlace.invitacion.expira_en}
            />
          </Alerta>
        ) : null}
      </div>
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}

      <section aria-labelledby="titulo-indicadores-empresa">
        <h3 id="titulo-indicadores-empresa" className={estilos.oculto}>
          Indicadores
        </h3>
        <CuadriculaIndicadores role="list">
          <Indicador
            role="listitem"
            etiqueta="Usuarios activos"
            valor={numero(i.usuarios_activos)}
            pie="no dados de baja"
            icono="perfil"
          />
          <Indicador
            role="listitem"
            etiqueta="Ingresaron en 30 días"
            valor={porcentaje(i.porcentaje_ingreso_30d)}
            pie={`${numero(i.usuarios_ingreso_30d)} usuario${i.usuarios_ingreso_30d === 1 ? '' : 's'}`}
            icono="calendario"
          />
          <Indicador
            role="listitem"
            etiqueta="Cumplimiento"
            valor={porcentaje(i.cumplimiento.porcentaje)}
            pie={`${numero(i.cumplimiento.cumplen)} de ${numero(i.cumplimiento.asignados)} al día`}
            icono="escudo"
            tono="exito"
          />
          {deSalud ? null : (
            <Indicador
              role="listitem"
              etiqueta={tx('Planilla SCTR')}
              valor={
                d.poliza_vigente === null ? '—' : numero(d.poliza_vigente.trabajadores_planilla)
              }
              pie={tx('trabajadores en la póliza vigente')}
              icono="documento"
              tono="neutro"
            />
          )}
        </CuadriculaIndicadores>
      </section>

      <div className={estilos.paneles}>
        <Tarjeta
          titulo={deSalud && d.ruc !== null ? 'Admins de la empresa' : tx('Admins de la empresa')}
          nivelTitulo={3}
          variante="panel"
        >
          {d.admins.length === 0 ? (
            <Vacio
              texto={
                deSalud && d.ruc === null
                  ? 'El plan aún no tiene gestor.'
                  : 'La empresa aún no tiene admin.'
              }
              icono="perfil"
            />
          ) : (
            <ul className={estilos.lista}>
              {d.admins.map((a) => (
                <li key={a.id} className={estilos.persona}>
                  <Avatar nombre={nombreDe(a)} />
                  <div className={estilos.personaTextos}>
                    <span className={estilos.personaNombre}>
                      <strong>{nombreDe(a)}</strong>
                      <Etiqueta tono={ESTADOS_USUARIO[a.estado].tono}>
                        {ESTADOS_USUARIO[a.estado].etiqueta}
                      </Etiqueta>
                    </span>
                    <span>{a.email ?? 'Sin correo'}</span>
                    {a.celular !== null ? <span>Celular {a.celular}</span> : null}
                    {a.puede_reenviar_invitacion ? (
                      <span className={estilos.accionesAdmin}>
                        {a.email !== null ? (
                          <Boton
                            variante="texto"
                            aria-label={`Reenviar invitación a ${nombreDe(a)}`}
                            onClick={() => {
                              void reenviar(a, 'correo');
                            }}
                          >
                            Reenviar invitación
                          </Boton>
                        ) : null}
                        <Boton
                          variante="texto"
                          aria-label={`Copiar enlace de ${nombreDe(a)}`}
                          onClick={() => {
                            void reenviar(a, 'copiar');
                          }}
                        >
                          Copiar enlace
                        </Boton>
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        {deSalud ? null : (
          <Tarjeta titulo={tx('Póliza SCTR vigente')} nivelTitulo={3} variante="panel">
            {d.poliza_vigente === null ? (
              <Vacio texto={tx('La empresa no tiene póliza vigente.')} icono="documento" />
            ) : (
              <dl className={estilos.datos}>
                <div>
                  <dt>Número</dt>
                  <dd>{d.poliza_vigente.numero}</dd>
                </div>
                <div>
                  <dt>Vigencia</dt>
                  <dd>
                    {dia(d.poliza_vigente.vigencia_desde)} al {dia(d.poliza_vigente.vigencia_hasta)}
                  </dd>
                </div>
                <div>
                  <dt>{tx('Trabajadores en planilla')}</dt>
                  <dd>{numero(d.poliza_vigente.trabajadores_planilla)}</dd>
                </div>
              </dl>
            )}
          </Tarjeta>
        )}
      </div>

      {d.puede_nombrar_admin ? (
        <NombrarAdmin
          empresaId={d.id}
          alNombrar={(r) => {
            setAviso(
              r.invitacion === null
                ? `Listo. ${r.email} ya tenía contraseña: le avisamos por correo que ahora es admin.`
                : `Listo. Enviamos a ${r.email} el enlace para activar su cuenta de admin; vence en 7 días.`,
            );
            void cargar();
          }}
        />
      ) : null}
    </div>
  );
}

/** «Nombrar admin» (RN-ORG-08, P-156 #320, P-160 #330): los mismos datos del admin inicial. */
function NombrarAdmin({
  empresaId,
  alNombrar,
}: {
  empresaId: string;
  alNombrar: (r: AdminNombrado) => void;
}) {
  const tx = useTexto();
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError(null);
    try {
      const r = await apiClientes.nombrarAdmin(empresaId, leerAdmin(datos));
      setAbierto(false);
      alNombrar(r);
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'Ocurrió un error.'));
    } finally {
      setGuardando(false);
    }
  }

  if (!abierto) {
    return (
      <Tarjeta titulo={tx('Admin de la empresa')} nivelTitulo={3}>
        <p className={estilos.vacio}>
          {tx(
            'La empresa no tiene admin activo ni invitado. Nombra uno para que gestione a sus trabajadores.',
          )}
        </p>
        <div className={estilos.acciones}>
          <Boton
            onClick={() => {
              setAbierto(true);
            }}
          >
            Nombrar admin
          </Boton>
        </div>
      </Tarjeta>
    );
  }

  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;
  return (
    <form
      className={`usuarios-formulario ${estilos.formularioTarjeta}`}
      aria-labelledby="titulo-nombrar-admin"
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      <h3 id="titulo-nombrar-admin" className="usuarios-subtitulo">
        Nombrar admin
      </h3>
      <p className="usuarios-persona__detalle">
        {tx(
          'Si la persona ya tiene cuenta en la empresa, recibe el rol de admin en su misma cuenta.',
        )}
      </p>
      {errorGeneral !== null ? (
        <Alerta tono="error" role="alert">
          {errorGeneral}
        </Alerta>
      ) : null}
      {error !== null && error.campos.length > 0 ? (
        <Alerta tono="error" role="alert">
          Revisa los datos marcados.
        </Alerta>
      ) : null}
      <CamposAdmin error={error} />
      <div className="usuarios-acciones">
        <Boton type="submit" cargando={guardando}>
          Nombrar admin
        </Boton>
        <Boton
          variante="secundario"
          onClick={() => {
            setAbierto(false);
            setError(null);
          }}
        >
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

/** «Suspender» y «Reactivar» (RN-ORG-03, 08 `empresa.estado`): solo el superadmin. */
function CambioEstado({
  detalle,
  alCambiar,
}: {
  detalle: DetalleCliente;
  alCambiar: (aviso: string) => void;
}) {
  const idMotivo = useId();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const suspender = detalle.estado === 'activa';
  const accion = suspender ? 'suspender' : 'reactivar';

  async function confirmar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setErrorMotivo(null);
    const texto = motivo.trim();
    if (
      suspender &&
      (texto.length < LIMITES_MOTIVO_SUSPENSION.minimo ||
        texto.length > LIMITES_MOTIVO_SUSPENSION.maximo)
    ) {
      setErrorMotivo(MENSAJE_MOTIVO_SUSPENSION);
      return;
    }
    setGuardando(true);
    try {
      await apiClientes.suspender(detalle.id, accion, texto === '' ? undefined : texto);
      setAbierto(false);
      setMotivo('');
      alCambiar(
        suspender
          ? `${detalle.razon_social} quedó suspendida.`
          : `${detalle.razon_social} quedó activa de nuevo.`,
      );
    } catch (e) {
      if (e instanceof ErrorApi && e.campo('motivo') !== null) setErrorMotivo(e.campo('motivo'));
      else setError(e instanceof ErrorApi ? e.message : 'No pudimos cambiar el estado.');
    } finally {
      setGuardando(false);
    }
  }

  const cerrar = () => {
    setAbierto(false);
    setMotivo('');
    setErrorMotivo(null);
    setError(null);
  };
  const idFormulario = `${idMotivo}-formulario`;

  // T-95 (#473): «Suspender» como botón de peligro en la cabecera, con la confirmación en una Ventana.
  return (
    <>
      <Boton
        variante={suspender ? 'peligro' : 'primario'}
        onClick={() => {
          setAbierto(true);
        }}
      >
        {suspender ? 'Suspender' : 'Reactivar'}
      </Boton>
      <Ventana
        abierta={abierto}
        variante={suspender ? 'peligro' : 'normal'}
        titulo={
          suspender ? `¿Suspender ${detalle.razon_social}?` : `¿Reactivar ${detalle.razon_social}?`
        }
        descripcion={
          suspender
            ? MENSAJE_CONFIRMAR_SUSPENSION
            : 'Sus usuarios vuelven a ingresar y a recibir mensajes.'
        }
        alCerrar={cerrar}
        acciones={
          <>
            <Boton variante="secundario" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton
              type="submit"
              form={idFormulario}
              variante={suspender ? 'peligro' : 'primario'}
              cargando={guardando}
            >
              {suspender ? 'Confirmar suspensión' : 'Confirmar reactivación'}
            </Boton>
          </>
        }
      >
        <form
          id={idFormulario}
          className={estilos.formularioMotivo}
          noValidate
          onSubmit={(evento) => {
            void confirmar(evento);
          }}
        >
          <label htmlFor={idMotivo} className={estilos.etiquetaCampo}>
            Motivo{suspender ? ' *' : ' (opcional)'}
          </label>
          <textarea
            id={idMotivo}
            className={`fs-campo__control ${estilos.textarea}`}
            maxLength={LIMITES_MOTIVO_SUSPENSION.maximo}
            value={motivo}
            aria-invalid={errorMotivo !== null ? true : undefined}
            aria-describedby={errorMotivo !== null ? `${idMotivo}-error` : undefined}
            onChange={(evento) => {
              setMotivo(evento.target.value);
            }}
          />
          {errorMotivo !== null ? (
            <p id={`${idMotivo}-error`} className={estilos.error}>
              {errorMotivo}
            </p>
          ) : null}
          {error !== null ? (
            <Alerta tono="error" role="alert">
              {error}
            </Alerta>
          ) : null}
        </form>
      </Ventana>
    </>
  );
}
