'use client';
import {
  Alerta,
  Avatar,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  Etiqueta,
  Silueta,
  Vacio,
} from '@novit/ui';
import { type SubmitEvent, useCallback, useEffect, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../../components/portal-con-sesion';
import { ESTADOS, nombreCompleto } from '../../../admin/usuarios/api';
import {
  apiEquipo,
  type AseguradoraEquipo,
  ErrorApi,
  type ListaEquipo,
  type MiembroEquipo,
  type RolEquipo,
  ROLES_EQUIPO,
} from './api';
import { CabeceraPantalla } from '../../../admin/comun/cabecera-pantalla';
import tabla from '../../../admin/comun/tabla.module.css';
import estilos from './equipo.module.css';
import { useTexto } from '../../../../components/marca';

/**
 * Consola › Equipo (HU-S06 #325, P-157 #321; DF §6.7). Admin de aseguradora y superadmin: lista,
 * «+ Agregar» con invitación por correo (RN-USR-05), «Desactivar» (RN-USR-06, RN-USR-08) y
 * «Reenviar invitación». Solo el superadmin (`equipo.gestionar`). Sin prototipo: sigue el estilo de
 * «Usuarios» del portal del admin.
 */
export function PantallaEquipo() {
  return (
    <PortalConSesion portal="consola" titulo="Equipo">
      {(perfil) => <ContenidoEquipo perfil={perfil} />}
    </PortalConSesion>
  );
}

type Aviso = { tono: 'exito' | 'error'; texto: string };

const mensajeDe = (e: unknown, defecto: string) => (e instanceof ErrorApi ? e.message : defecto);

function ContenidoEquipo({ perfil }: { perfil: Perfil }) {
  const tx = useTexto();
  const [lista, setLista] = useState<ListaEquipo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [agregando, setAgregando] = useState(false);
  const permitido = perfil.permisos.includes('equipo.gestionar');

  const cargar = useCallback(async () => {
    try {
      setLista(await apiEquipo.listar());
      setError(null);
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos cargar el equipo.'));
    }
  }, []);

  useEffect(() => {
    if (!permitido) return;
    let vigente = true;
    apiEquipo.listar().then(
      (datos) => {
        if (vigente) setLista(datos);
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No pudimos cargar el equipo.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [permitido]);

  if (!permitido) {
    return <Alerta tono="error">No tienes permiso para ver esta sección.</Alerta>;
  }

  async function accion(m: MiembroEquipo, tipo: 'desactivar' | 'reenviar') {
    setAviso(null);
    const nombre = nombreCompleto(m);
    try {
      if (tipo === 'desactivar') {
        if (
          !window.confirm(
            `¿Desactivar a ${nombre}? Ya no podrá ingresar; su historial se conserva.`,
          )
        )
          return;
        await apiEquipo.desactivar(m.id);
        setAviso({ tono: 'exito', texto: `${nombre} quedó inactivo.` });
      } else {
        await apiEquipo.reenviar(m.id);
        setAviso({ tono: 'exito', texto: `Reenviamos la invitación a ${nombre}.` });
      }
      await cargar();
    } catch (e) {
      setAviso({ tono: 'error', texto: mensajeDe(e, 'Ocurrió un error.') });
    }
  }

  if (agregando) {
    return (
      <FormularioMiembro
        aseguradoras={lista?.aseguradoras ?? []}
        alCrear={() => {
          void cargar();
        }}
        alVolver={() => {
          setAgregando(false);
        }}
      />
    );
  }

  return (
    <div className="usuarios">
      {/* T-95 (#473, ficha D8): cabecera común con «+ Agregar», tabla adaptable con avatar y
          etiqueta de estado, vacío y silueta comunes. */}
      <CabeceraPantalla
        descripcion={
          <p>
            {tx('Admin de aseguradora y superadmin de la consola.')} Cada persona edita sus datos en
            «Mi perfil».
          </p>
        }
        acciones={
          <Boton
            onClick={() => {
              setAviso(null);
              setAgregando(true);
            }}
          >
            + Agregar
          </Boton>
        }
      />

      <div aria-live="polite">
        {aviso !== null ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}

      {lista === null && error === null ? (
        <Cargando texto="Cargando el equipo…">
          <Silueta forma="tarjeta" alto={56} />
          <Silueta lineas={4} />
        </Cargando>
      ) : null}
      {lista !== null && lista.datos.length === 0 ? (
        <Vacio texto="Todavía no hay nadie en el equipo." icono="perfil" />
      ) : null}

      {lista !== null && lista.datos.length > 0 ? (
        <div className={`fs-tabla-contenedor ${tabla.tarjeta}`}>
          <table className={`fs-tabla ${estilos.equipo}`}>
            <caption className="usuarios-oculto">Equipo de la consola</caption>
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Documento</th>
                <th scope="col">Rol</th>
                <th scope="col">{tx('Aseguradora')}</th>
                <th scope="col">Estado</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {lista.datos.map((m) => (
                <tr key={m.id}>
                  <td data-columna="Nombre">
                    <div className="usuarios-persona">
                      <Avatar nombre={nombreCompleto(m)} />
                      <div>
                        <div className="usuarios-persona__nombre">
                          {nombreCompleto(m)}
                          {m.es_propio ? ' (tú)' : ''}
                        </div>
                        <div className="usuarios-persona__detalle">{m.email ?? 'Sin correo'}</div>
                      </div>
                    </div>
                  </td>
                  <td data-columna="Documento">
                    {m.tipo_documento.toUpperCase()} {m.nro_documento}
                  </td>
                  <td data-columna="Rol">{tx(ROLES_EQUIPO[m.rol])}</td>
                  <td data-columna={tx('Aseguradora')}>{m.aseguradora?.razon_social ?? '—'}</td>
                  <td data-columna="Estado">
                    <Etiqueta tono={ESTADOS[m.estado].tono}>{ESTADOS[m.estado].etiqueta}</Etiqueta>
                  </td>
                  <td className={estilos.acciones}>
                    <div className="usuarios-fila-acciones">
                      {m.estado === 'invitado' ? (
                        <Boton
                          variante="texto"
                          aria-label={`Reenviar invitación a ${nombreCompleto(m)}`}
                          onClick={() => {
                            void accion(m, 'reenviar');
                          }}
                        >
                          Reenviar invitación
                        </Boton>
                      ) : null}
                      {m.estado !== 'inactivo' && !m.es_propio ? (
                        <Boton
                          variante="texto"
                          aria-label={`Desactivar a ${nombreCompleto(m)}`}
                          onClick={() => {
                            void accion(m, 'desactivar');
                          }}
                        >
                          Desactivar
                        </Boton>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

const TIPOS = [
  { valor: 'dni', etiqueta: 'DNI' },
  { valor: 'ce', etiqueta: 'Carné de extranjería' },
  { valor: 'pasaporte', etiqueta: 'Pasaporte' },
];

const OPCIONES_ROL = (Object.keys(ROLES_EQUIPO) as RolEquipo[]).map((r) => ({
  valor: r,
  etiqueta: ROLES_EQUIPO[r],
}));

const texto = (valor: FormDataEntryValue | null): string =>
  typeof valor === 'string' ? valor.trim() : '';
const vacioANulo = (valor: FormDataEntryValue | null): string | null => {
  const t = texto(valor);
  return t === '' ? null : t;
};

/**
 * «+ Agregar» (P-157 #321): la cuenta nace invitada y recibe el enlace de 7 días por correo. Para un
 * admin de aseguradora no hay selector mientras haya una sola aseguradora (FeSeguros).
 */
function FormularioMiembro({
  aseguradoras,
  alCrear,
  alVolver,
}: {
  aseguradoras: readonly AseguradoraEquipo[];
  alCrear: () => void;
  alVolver: () => void;
}) {
  const tx = useTexto();
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [rol, setRol] = useState<RolEquipo>('admin_aseguradora');
  const [creado, setCreado] = useState<MiembroEquipo | null>(null);
  const unica = aseguradoras.length === 1 ? aseguradoras[0] : undefined;

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError(null);
    try {
      const aseguradora = vacioANulo(datos.get('aseguradora_id'));
      const r = await apiEquipo.crear({
        tipo_documento: texto(datos.get('tipo_documento')),
        nro_documento: texto(datos.get('nro_documento')),
        nombres: texto(datos.get('nombres')),
        apellido_paterno: texto(datos.get('apellido_paterno')),
        apellido_materno: vacioANulo(datos.get('apellido_materno')),
        email: vacioANulo(datos.get('email')),
        celular: vacioANulo(datos.get('celular')),
        rol,
        ...(rol === 'admin_aseguradora' && aseguradora !== null
          ? { aseguradora_id: aseguradora }
          : {}),
      });
      setCreado(r.usuario);
      alCrear();
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'Ocurrió un error.'));
    } finally {
      setGuardando(false);
    }
  }

  if (creado !== null) {
    return (
      <div className={`usuarios-formulario ${estilos.formulario}`} aria-live="polite">
        <Alerta tono="exito" titulo="Invitación enviada">
          {nombreCompleto(creado)} quedó invitado ({tx(ROLES_EQUIPO[creado.rol])}). Le enviamos por
          correo el enlace para activar su cuenta; vence en 7 días.
        </Alerta>
        <div className="usuarios-acciones">
          <Boton
            onClick={() => {
              setCreado(null);
            }}
          >
            Agregar a otra persona
          </Boton>
          <Boton variante="secundario" onClick={alVolver}>
            Volver al equipo
          </Boton>
        </div>
      </div>
    );
  }

  const campo = (nombre: string) => error?.campo(nombre) ?? null;
  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <form
      className={`usuarios-formulario ${estilos.formulario}`}
      aria-labelledby="titulo-agregar-equipo"
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      <h2 id="titulo-agregar-equipo" className="usuarios-subtitulo">
        Agregar al equipo
      </h2>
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
      <div className="usuarios-rejilla">
        <CampoSeleccion
          name="tipo_documento"
          etiqueta="Tipo de documento"
          opciones={TIPOS}
          defaultValue="dni"
          required
          error={campo('tipo_documento')}
        />
        <CampoTexto
          name="nro_documento"
          etiqueta="Número de documento"
          autoComplete="off"
          required
          error={campo('nro_documento')}
        />
        <CampoTexto
          name="nombres"
          etiqueta="Nombres"
          autoComplete="off"
          required
          error={campo('nombres')}
        />
        <CampoTexto
          name="apellido_paterno"
          etiqueta="Apellido paterno"
          autoComplete="off"
          required
          error={campo('apellido_paterno')}
        />
        <CampoTexto
          name="apellido_materno"
          etiqueta="Apellido materno"
          autoComplete="off"
          ayuda="Opcional."
          error={campo('apellido_materno')}
        />
        <CampoTexto
          name="email"
          type="email"
          etiqueta="Correo"
          autoComplete="off"
          required
          ayuda="La invitación se envía a este correo."
          error={campo('email')}
        />
        <CampoTexto
          name="celular"
          type="tel"
          etiqueta="Celular"
          inputMode="numeric"
          autoComplete="off"
          ayuda="Opcional. 9 dígitos."
          error={campo('celular')}
        />
        <CampoSeleccion
          name="rol"
          etiqueta="Rol"
          opciones={OPCIONES_ROL.map((o) => ({ ...o, etiqueta: tx(o.etiqueta) }))}
          value={rol}
          onChange={(evento) => {
            setRol(evento.target.value as RolEquipo);
          }}
          required
          error={campo('rol')}
        />
        {rol === 'admin_aseguradora' && unica === undefined ? (
          <CampoSeleccion
            name="aseguradora_id"
            etiqueta={tx('Aseguradora')}
            marcador="Seleccionar"
            opciones={aseguradoras.map((a) => ({ valor: a.id, etiqueta: a.razon_social }))}
            required
            error={campo('aseguradora_id')}
          />
        ) : null}
      </div>
      {rol === 'admin_aseguradora' && unica !== undefined ? (
        <p className="usuarios-persona__detalle">
          {tx('Aseguradora')}: {unica.razon_social}
        </p>
      ) : null}
      {rol === 'admin_aseguradora' && unica !== undefined && campo('aseguradora_id') !== null ? (
        <Alerta tono="error">{campo('aseguradora_id')}</Alerta>
      ) : null}
      <div className="usuarios-acciones">
        <Boton type="submit" cargando={guardando}>
          Enviar invitación
        </Boton>
        <Boton variante="secundario" onClick={alVolver}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
