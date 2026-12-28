'use client';
import { useTexto } from '../../../components/marca';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Casilla } from '@novit/ui';
import { type SubmitEvent, useState } from 'react';
import {
  type Area,
  enviarJson,
  ErrorApi,
  type Invitacion,
  NIVELES,
  pedir,
  type Puesto,
  type Sede,
  type Usuario,
} from './api';
import { EnlaceInvitacion } from './enlace-invitacion';

interface Props {
  sedes: readonly Sede[];
  areas: readonly Area[];
  puestos: readonly Puesto[];
  alCrear: (usuario: Usuario) => void;
  alCancelar: () => void;
}

const TIPOS = [
  { valor: 'dni', etiqueta: 'DNI' },
  { valor: 'ce', etiqueta: 'Carné de extranjería' },
  { valor: 'pasaporte', etiqueta: 'Pasaporte' },
];

const ROLES_ALTA = [
  { valor: 'trabajador', etiqueta: 'Trabajador' },
  { valor: 'admin_empresa', etiqueta: 'Admin empresa' },
];

const vacioANulo = (valor: FormDataEntryValue | null): string | null => {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  return texto === '' ? null : texto;
};

/**
 * «Nuevo usuario» (HU-A02): alta individual con las validaciones de RN-USR-01 a RN-USR-04 en la
 * API; los errores llegan por campo y se muestran bajo cada control. El supervisor se asigna
 * después, cuando el usuario tiene correo verificado (decisiones #38 y #58).
 */
export function FormularioUsuario({ sedes, areas, puestos, alCrear, alCancelar }: Props) {
  const tx = useTexto();
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [creado, setCreado] = useState<{ usuario: Usuario; invitacion: Invitacion } | null>(null);
  const [puestoId, setPuestoId] = useState('');

  const nivel = puestos.find((p) => p.id === puestoId)?.nivel;
  const correoObligatorio = nivel !== undefined && nivel !== 'operativo';

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError(null);
    try {
      const respuesta = await pedir<{ usuario: Usuario; invitacion: Invitacion }>(
        '/usuarios',
        enviarJson('POST', {
          tipo_documento: datos.get('tipo_documento'),
          nro_documento: datos.get('nro_documento'),
          nombres: datos.get('nombres'),
          apellido_paterno: datos.get('apellido_paterno'),
          apellido_materno: vacioANulo(datos.get('apellido_materno')),
          email: vacioANulo(datos.get('email')),
          celular: vacioANulo(datos.get('celular')),
          sede_id: datos.get('sede_id'),
          area_id: vacioANulo(datos.get('area_id')),
          puesto_id: datos.get('puesto_id'),
          acepta_whatsapp: datos.get('acepta_whatsapp') === 'si',
          roles: [{ clave: datos.get('rol') }],
        }),
      );
      setCreado(respuesta);
      alCrear(respuesta.usuario);
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'Ocurrió un error.'));
    } finally {
      setGuardando(false);
    }
  }

  if (creado !== null) {
    return (
      <div className="usuarios-formulario" aria-live="polite">
        <Alerta tono="exito" titulo="Usuario creado">
          {creado.usuario.nombres} {creado.usuario.apellido_paterno} quedó invitado.{' '}
          {creado.invitacion.enviada_por_correo
            ? 'Le enviamos la invitación por correo.'
            : 'Como no tiene correo, copia el enlace de activación y entrégaselo.'}
        </Alerta>
        {creado.invitacion.enlace !== undefined ? (
          <EnlaceInvitacion
            enlace={creado.invitacion.enlace}
            expiraEn={creado.invitacion.expira_en}
          />
        ) : null}
        <div className="usuarios-acciones">
          <Boton
            onClick={() => {
              setCreado(null);
              setPuestoId('');
            }}
          >
            Crear otro usuario
          </Boton>
          <Boton variante="secundario" onClick={alCancelar}>
            Volver a la lista
          </Boton>
        </div>
      </div>
    );
  }

  const campo = (nombre: string) => error?.campo(nombre) ?? null;
  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <form
      className="usuarios-formulario"
      aria-labelledby="titulo-nuevo-usuario"
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      <h2 id="titulo-nuevo-usuario" className="usuarios-subtitulo">
        Nuevo usuario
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
          inputMode="text"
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
          error={campo('apellido_materno')}
        />
        <CampoSeleccion
          name="puesto_id"
          etiqueta={tx('Puesto')}
          marcador="Seleccionar"
          opciones={puestos.map((p) => ({
            valor: p.id,
            etiqueta: `${p.nombre} (${NIVELES[p.nivel].toLowerCase()})`,
          }))}
          value={puestoId}
          onChange={(evento) => {
            setPuestoId(evento.target.value);
          }}
          required
          error={campo('puesto_id')}
        />
        <CampoTexto
          name="email"
          type="email"
          etiqueta="Correo"
          autoComplete="off"
          required={correoObligatorio}
          ayuda={
            correoObligatorio
              ? 'Obligatorio para supervisión, jefatura y gerencia.'
              : tx('Opcional para puestos operativos.')
          }
          error={campo('email')}
        />
        <CampoTexto
          name="celular"
          type="tel"
          etiqueta="Celular"
          inputMode="numeric"
          autoComplete="off"
          ayuda="9 dígitos. Obligatorio si no tiene correo."
          error={campo('celular')}
        />
        <CampoSeleccion
          name="sede_id"
          etiqueta={tx('Sede')}
          marcador="Seleccionar"
          opciones={sedes.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
          required
          error={campo('sede_id')}
        />
        <CampoSeleccion
          name="area_id"
          etiqueta="Área"
          marcador="Sin área"
          opciones={areas.map((a) => ({ valor: a.id, etiqueta: a.nombre }))}
          error={campo('area_id')}
        />
        <CampoSeleccion
          name="rol"
          etiqueta="Rol"
          opciones={ROLES_ALTA.map((r) => ({ ...r, etiqueta: tx(r.etiqueta) }))}
          defaultValue="trabajador"
          ayuda={tx(
            'El rol supervisor se asigna en «Editar», cuando el usuario verifica su correo.',
          )}
          error={campo('roles')}
        />
      </div>
      <Casilla
        name="acepta_whatsapp"
        value="si"
        etiqueta={tx('El trabajador aceptó recibir WhatsApp')}
        error={campo('acepta_whatsapp')}
      />
      <div className="usuarios-acciones">
        <Boton type="submit" cargando={guardando}>
          Guardar
        </Boton>
        <Boton variante="secundario" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
