'use client';
import { LARGOS_LEAD } from '@novit/reglas';
import {
  Alerta,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  Etiqueta,
  Icono,
  Silueta,
  Tarjeta,
} from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useEffect, useId, useState } from 'react';
import { PortalConSesion } from '../../../../../components/portal-con-sesion';
import { RUBROS } from '../../clientes/api';
import { CamposAdmin, leerAdmin } from '../../clientes/campos-admin';
import {
  apiLeads,
  celularVisible,
  type DetalleLead,
  ErrorApi,
  ETIQUETAS_ESTADO_LEAD,
  ETIQUETAS_RANGO_TRABAJADORES,
  fechaHora,
  tonoLead,
} from '../api';
import estilos from '../leads.module.css';
import { useTexto } from '../../../../../components/marca';

/**
 * Consola › Leads › Detalle (HU-S03 #92; DF §6.3, P-137 #258): datos del lead, «Contactar por
 * WhatsApp» (RN-LEA-05), estado (RN-LEA-03: en seguimiento, descartar con motivo), asesor
 * (reasignar, RN-LEA-05), notas de seguimiento sin edición y «Convertir en empresa» con el alta de
 * Clientes (RN-LEA-04, RN-ORG-08).
 */
export function PantallaDetalleLead({ id }: { id: string }) {
  return (
    <PortalConSesion portal="consola" titulo="Leads">
      {() => <ContenidoDetalle id={id} />}
    </PortalConSesion>
  );
}

const texto = (valor: FormDataEntryValue | null): string =>
  typeof valor === 'string' ? valor.trim() : '';

const comoError = (e: unknown): ErrorApi =>
  e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'Ocurrió un error. Inténtalo de nuevo.');

type Panel = 'ninguno' | 'descartar' | 'convertir';

function ContenidoDetalle({ id }: { id: string }) {
  const tx = useTexto();
  const [lead, setLead] = useState<DetalleLead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>('ninguno');

  useEffect(() => {
    let vigente = true;
    apiLeads.detalle(id).then(
      (d) => {
        if (vigente) setLead(d);
      },
      (e: unknown) => {
        if (vigente) setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el lead.');
      },
    );
    return () => {
      vigente = false;
    };
  }, [id]);

  if (lead === null) {
    return (
      <div className={estilos.pantalla}>
        <Link className={estilos.volver} href="/consola/leads">
          ← Volver a Leads
        </Link>
        {error !== null ? (
          <Alerta tono="error">{error}</Alerta>
        ) : (
          <Cargando texto="Cargando el lead…">
            <Silueta forma="linea" ancho="40%" alto={28} />
            <Silueta forma="tarjeta" alto={220} />
          </Cargando>
        )}
      </div>
    );
  }

  const alCambiar = (nuevo: DetalleLead, mensaje: string) => {
    setLead(nuevo);
    setAviso(mensaje);
    setPanel('ninguno');
  };

  return (
    <div className={estilos.pantalla}>
      <Link className={estilos.volver} href="/consola/leads">
        ← Volver a Leads
      </Link>
      {/* T-95 (#473, ficha D6): cabecera de detalle con la empresa, la etiqueta de estado y el
          contacto; las acciones del lead siguen en «Seguimiento». */}
      <div className={estilos.cabecera}>
        <div className={estilos.tituloConEstado}>
          <h2 className={estilos.titulo}>{lead.empresa_nombre}</h2>
          <Etiqueta tono={tonoLead(lead.estado)}>{ETIQUETAS_ESTADO_LEAD[lead.estado]}</Etiqueta>
        </div>
        <p className={estilos.secundario}>
          {lead.contacto_nombre}
          {lead.cargo !== null ? ` · ${lead.cargo}` : ''} · Recibido el {fechaHora(lead.creado_en)}
        </p>
      </div>
      {aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}
      {lead.ya_es_cliente !== null ? (
        <Alerta tono="info" titulo="Ya es cliente">
          {lead.ya_es_cliente.en_alcance ? (
            <>
              El RUC de este lead es de{' '}
              <Link href={`/consola/clientes/${lead.ya_es_cliente.id}`}>
                {lead.ya_es_cliente.razon_social}
              </Link>
              , que ya es cliente.
            </>
          ) : (
            'El RUC de este lead es de una empresa que ya es cliente.'
          )}
        </Alerta>
      ) : null}

      <div className={estilos.paneles}>
        <Tarjeta>
          <h3 className={estilos.subtitulo}>Datos del lead</h3>
          <dl className={estilos.datos}>
            <div>
              <dt>Nombre</dt>
              <dd>{lead.contacto_nombre}</dd>
            </div>
            <div>
              <dt>Cargo</dt>
              <dd>{lead.cargo ?? '—'}</dd>
            </div>
            <div>
              <dt>N.º de trabajadores</dt>
              <dd>{ETIQUETAS_RANGO_TRABAJADORES[lead.rango_trabajadores]}</dd>
            </div>
            <div>
              <dt>RUC</dt>
              <dd>{lead.ruc ?? '—'}</dd>
            </div>
            <div>
              <dt>Celular</dt>
              <dd>{celularVisible(lead.celular)}</dd>
            </div>
            <div>
              <dt>Correo</dt>
              <dd>
                <a href={`mailto:${lead.email}`}>{lead.email}</a>
              </dd>
            </div>
            <div>
              <dt>Recibido</dt>
              <dd>{fechaHora(lead.creado_en)}</dd>
            </div>
            <div>
              <dt>Asesor</dt>
              <dd>{lead.asesor?.nombre ?? 'Sin asesor'}</dd>
            </div>
            {lead.motivo_descarte !== null ? (
              <div>
                <dt>Motivo del descarte</dt>
                <dd>{lead.motivo_descarte}</dd>
              </div>
            ) : null}
            {lead.empresa !== null ? (
              <div>
                <dt>Empresa creada</dt>
                <dd>
                  {lead.empresa.en_alcance ? (
                    <Link href={`/consola/clientes/${lead.empresa.id}`}>
                      {lead.empresa.razon_social}
                    </Link>
                  ) : (
                    tx('Empresa de otra aseguradora')
                  )}
                  {lead.convertido_en !== null ? ` · ${fechaHora(lead.convertido_en)}` : ''}
                </dd>
              </div>
            ) : null}
            {lead.utm !== null ? (
              <div>
                <dt>Campaña</dt>
                <dd>
                  {Object.entries(lead.utm)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')}
                </dd>
              </div>
            ) : null}
          </dl>
          {lead.mensaje !== null ? (
            <>
              <h4 className={estilos.etiquetaCampo}>Mensaje</h4>
              <p className={estilos.mensaje}>{lead.mensaje}</p>
            </>
          ) : null}
          <a
            className={estilos.botonWhatsapp}
            href={lead.whatsapp_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icono nombre="celular" />
            Contactar por WhatsApp
            <span className={estilos.oculto}> (se abre en otra pestaña)</span>
          </a>
        </Tarjeta>

        <div className={estilos.columna}>
          <Seguimiento
            lead={lead}
            panel={panel}
            setPanel={setPanel}
            alCambiar={alCambiar}
            limpiarAviso={() => {
              setAviso(null);
            }}
          />
          <Notas
            lead={lead}
            alAgregar={(nuevo) => {
              setLead(nuevo);
            }}
          />
        </div>
      </div>

      {panel === 'convertir' ? (
        <FormularioConvertir
          lead={lead}
          alConvertir={async (mensaje) => {
            const nuevo = await apiLeads.detalle(lead.id);
            alCambiar(nuevo, mensaje);
          }}
          alCancelar={() => {
            setPanel('ninguno');
          }}
        />
      ) : null}
    </div>
  );
}

/** Estado y asesor (RN-LEA-03, RN-LEA-05). */
function Seguimiento({
  lead,
  panel,
  setPanel,
  alCambiar,
  limpiarAviso,
}: {
  lead: DetalleLead;
  panel: Panel;
  setPanel: (p: Panel) => void;
  alCambiar: (nuevo: DetalleLead, mensaje: string) => void;
  limpiarAviso: () => void;
}) {
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const idMotivo = useId();
  const abierto = lead.estado === 'nuevo' || lead.estado === 'en_seguimiento';

  async function cambiar(cambio: Parameters<typeof apiLeads.actualizar>[1], mensaje: string) {
    setGuardando(true);
    setError(null);
    limpiarAviso();
    try {
      alCambiar(await apiLeads.actualizar(lead.id, cambio), mensaje);
    } catch (e) {
      setError(comoError(e));
    } finally {
      setGuardando(false);
    }
  }

  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;
  const errorMotivo = error?.campo('motivo_descarte') ?? null;
  const errorAsesor = error?.campo('asesor_id') ?? null;

  return (
    <Tarjeta>
      <h3 className={estilos.subtitulo}>Seguimiento</h3>
      {errorGeneral !== null ? <Alerta tono="error">{errorGeneral}</Alerta> : null}
      {abierto ? (
        <div className={estilos.acciones}>
          {lead.estado === 'nuevo' ? (
            <Boton
              cargando={guardando}
              onClick={() => {
                void cambiar({ estado: 'en_seguimiento' }, 'El lead pasó a en seguimiento.');
              }}
            >
              Pasar a en seguimiento
            </Boton>
          ) : null}
          {lead.estado === 'en_seguimiento' ? (
            <Boton
              onClick={() => {
                setPanel('convertir');
              }}
            >
              Convertir
            </Boton>
          ) : null}
          <Boton
            variante="secundario"
            onClick={() => {
              setError(null);
              setPanel(panel === 'descartar' ? 'ninguno' : 'descartar');
            }}
          >
            Descartar
          </Boton>
        </div>
      ) : (
        <p className={estilos.secundario}>
          {lead.estado === 'convertido'
            ? 'El lead ya se convirtió en empresa.'
            : 'El lead está descartado.'}
        </p>
      )}

      {panel === 'descartar' && abierto ? (
        <form
          className={estilos.subformulario}
          noValidate
          onSubmit={(evento: SubmitEvent<HTMLFormElement>) => {
            evento.preventDefault();
            const motivo = texto(new FormData(evento.currentTarget).get('motivo_descarte'));
            void cambiar(
              { estado: 'descartado', motivo_descarte: motivo },
              'El lead quedó descartado.',
            );
          }}
        >
          <label className={estilos.etiquetaCampo} htmlFor={idMotivo}>
            Motivo del descarte
          </label>
          <textarea
            id={idMotivo}
            name="motivo_descarte"
            className={estilos.textarea}
            maxLength={LARGOS_LEAD.motivo_descarte}
            required
            aria-invalid={errorMotivo !== null ? true : undefined}
            aria-describedby={errorMotivo !== null ? `${idMotivo}-error` : undefined}
          />
          {errorMotivo !== null ? (
            <p id={`${idMotivo}-error`} className={estilos.error}>
              {errorMotivo}
            </p>
          ) : null}
          <div className={estilos.acciones}>
            <Boton type="submit" cargando={guardando}>
              Confirmar descarte
            </Boton>
            <Boton
              variante="secundario"
              onClick={() => {
                setPanel('ninguno');
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      ) : null}

      {abierto && lead.asesores.length > 0 ? (
        <form
          className={estilos.subformulario}
          noValidate
          onSubmit={(evento: SubmitEvent<HTMLFormElement>) => {
            evento.preventDefault();
            const asesor = texto(new FormData(evento.currentTarget).get('asesor_id'));
            if (asesor === '') return;
            void cambiar({ asesor_id: asesor }, 'Se actualizó el asesor.');
          }}
        >
          <CampoSeleccion
            name="asesor_id"
            etiqueta="Asesor"
            marcador="Seleccionar"
            opciones={lead.asesores.map((a) => ({ valor: a.id, etiqueta: a.nombre }))}
            defaultValue={lead.asesor?.id ?? ''}
            key={lead.asesor?.id ?? 'sin-asesor'}
            error={errorAsesor}
          />
          <Boton type="submit" variante="secundario" cargando={guardando}>
            Reasignar
          </Boton>
        </form>
      ) : null}
    </Tarjeta>
  );
}

/** Notas de seguimiento: con autor y fecha, sin edición ni borrado (P-137 #258, CP-LEA-10). */
function Notas({
  lead,
  alAgregar,
}: {
  lead: DetalleLead;
  alAgregar: (nuevo: DetalleLead) => void;
}) {
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const idNota = useId();

  async function agregar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const nota = texto(new FormData(formulario).get('texto'));
    setGuardando(true);
    setError(null);
    try {
      const creada = await apiLeads.agregarNota(lead.id, nota);
      alAgregar({ ...lead, notas: [...lead.notas, creada] });
      formulario.reset();
    } catch (e) {
      setError(comoError(e));
    } finally {
      setGuardando(false);
    }
  }

  const errorTexto = error?.campo('texto') ?? (error !== null ? error.message : null);

  return (
    <Tarjeta>
      <h3 className={estilos.subtitulo}>Notas del asesor</h3>
      {lead.notas.length === 0 ? (
        <p className={estilos.secundario}>Aún no hay notas.</p>
      ) : (
        <ol className={estilos.notas} aria-label="Notas del lead">
          {lead.notas.map((n) => (
            <li key={n.id} className={estilos.nota}>
              <p className={estilos.notaTexto}>{n.texto}</p>
              <p className={estilos.secundario}>
                {n.autor.nombre} · <time dateTime={n.creado_en}>{fechaHora(n.creado_en)}</time>
              </p>
            </li>
          ))}
        </ol>
      )}
      <form
        className={estilos.subformulario}
        noValidate
        onSubmit={(evento) => {
          void agregar(evento);
        }}
      >
        <label className={estilos.etiquetaCampo} htmlFor={idNota}>
          Nueva nota
        </label>
        <textarea
          id={idNota}
          name="texto"
          className={estilos.textarea}
          maxLength={LARGOS_LEAD.nota}
          required
          aria-invalid={errorTexto !== null ? true : undefined}
          aria-describedby={errorTexto !== null ? `${idNota}-error` : undefined}
        />
        {errorTexto !== null ? (
          <p id={`${idNota}-error`} className={estilos.error}>
            {errorTexto}
          </p>
        ) : null}
        <div className={estilos.acciones}>
          <Boton type="submit" variante="secundario" cargando={guardando}>
            Agregar nota
          </Boton>
        </div>
      </form>
    </Tarjeta>
  );
}

/**
 * «Convertir en empresa» (RN-LEA-04, CP-LEA-09): el formulario del alta de Clientes, precargado con
 * los datos del lead. Los que faltan (RUC, rubro, documento y apellidos del admin) se completan aquí.
 */
function FormularioConvertir({
  lead,
  alConvertir,
  alCancelar,
}: {
  lead: DetalleLead;
  alConvertir: (mensaje: string) => Promise<void>;
  alCancelar: () => void;
}) {
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [nombres] = lead.contacto_nombre.split(/\s+/);

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError(null);
    try {
      const r = await apiLeads.convertir(lead.id, {
        ruc: texto(datos.get('ruc')),
        razon_social: texto(datos.get('razon_social')),
        rubro: texto(datos.get('rubro')),
        admin: leerAdmin(datos, 'admin_'),
      });
      await alConvertir(
        `${r.empresa.razon_social} quedó creada. Enviamos a ${r.admin.email} el enlace para activar la cuenta de su admin; vence en 7 días.`,
      );
    } catch (e) {
      setError(comoError(e));
    } finally {
      setGuardando(false);
    }
  }

  const campo = (nombre: string) => error?.campo(nombre) ?? null;
  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <Tarjeta>
      <form
        aria-labelledby="titulo-convertir"
        noValidate
        onSubmit={(evento) => {
          void guardar(evento);
        }}
      >
        <h3 id="titulo-convertir" className={estilos.subtitulo}>
          Convertir en empresa
        </h3>
        <p className={estilos.secundario}>
          Se crea la empresa cliente y su admin queda invitado: recibe por correo el enlace para
          activar su cuenta.
        </p>
        {errorGeneral !== null ? <Alerta tono="error">{errorGeneral}</Alerta> : null}
        {error !== null && error.campos.length > 0 ? (
          <Alerta tono="error">Revisa los datos marcados.</Alerta>
        ) : null}
        <div className="usuarios-rejilla">
          <CampoTexto
            name="ruc"
            etiqueta="RUC"
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            required
            defaultValue={lead.ruc ?? ''}
            error={campo('ruc')}
          />
          <CampoTexto
            name="razon_social"
            etiqueta="Razón social"
            autoComplete="off"
            maxLength={150}
            required
            defaultValue={lead.empresa_nombre}
            error={campo('razon_social')}
          />
          <CampoSeleccion
            name="rubro"
            etiqueta="Rubro"
            marcador="Seleccionar"
            opciones={RUBROS}
            required
            error={campo('rubro')}
          />
        </div>
        <h4 className={estilos.etiquetaCampo}>Admin inicial</h4>
        <CamposAdmin
          error={error}
          prefijo="admin_"
          campoApi="admin."
          inicial={{
            nombres: nombres ?? '',
            email: lead.email,
            celular: lead.celular,
          }}
        />
        <div className={estilos.acciones}>
          <Boton type="submit" cargando={guardando}>
            Convertir en empresa
          </Boton>
          <Boton variante="secundario" onClick={alCancelar}>
            Cancelar
          </Boton>
        </div>
      </form>
    </Tarjeta>
  );
}
