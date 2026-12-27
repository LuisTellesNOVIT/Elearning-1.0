'use client';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Casilla } from '@novit/ui';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import {
  type Area,
  enviarJson,
  ErrorApi,
  NIVELES,
  nombreCompleto,
  pedir,
  type PerfilUsuario,
  type Puesto,
  type Sede,
} from '../../api';
import estilos from '../perfil-usuario.module.css';
import { useTexto } from '../../../../../components/marca';

interface RolPedido {
  clave: string;
  sede_id?: string;
  aprueba_activacion?: boolean;
}
/** Lo que distingue a un rol de otro, venga de la API o del formulario. */
interface FirmaRol {
  clave: string;
  sede_id?: string | null;
  aprueba_activacion?: boolean;
}

const ROLES_DE_EMPRESA = [
  { clave: 'trabajador', etiqueta: 'Trabajador', ayuda: 'Lleva cursos y obtiene certificados.' },
  { clave: 'supervisor', etiqueta: 'Supervisor', ayuda: 'Ve solo la sede que elijas.' },
  { clave: 'admin_empresa', etiqueta: 'Admin empresa', ayuda: 'Gestiona toda la empresa.' },
] as const;

/** Los celulares se guardan con +51 y se escriben con 9 dígitos (RN-USR-04). */
const celularVisible = (celular: string | null) => (celular ?? '').replace(/^\+51/, '');

const texto = (datos: FormData, campo: string): string | null => {
  const valor = datos.get(campo);
  const limpio = typeof valor === 'string' ? valor.trim() : '';
  return limpio === '' ? null : limpio;
};

/**
 * «Editar usuario» (T-138 #569): datos, sede, área, puesto y roles con PATCH /usuarios/{id}. Envía
 * solo lo que cambió. El documento no se cambia. Los roles siguen RN-USR-08 (nadie cambia el propio;
 * los de aseguradora y NOVIT no se ofrecen), RN-USR-09 y RN-SEG-08 (el supervisor exige sede).
 */
export function EditarUsuario({
  perfil,
  esPropio,
  alGuardar,
  alCancelar,
}: {
  perfil: PerfilUsuario;
  esPropio: boolean;
  alGuardar: () => void;
  alCancelar: () => void;
}) {
  const tx = useTexto();
  const [catalogos, setCatalogos] = useState<{
    sedes: Sede[];
    areas: Area[];
    puestos: Puesto[];
  } | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [claves, setClaves] = useState<ReadonlySet<string>>(
    () => new Set(perfil.roles.map((r) => r.clave)),
  );
  const titulo = useRef<HTMLHeadingElement>(null);
  const supervisiones = perfil.roles.filter((r) => r.clave === 'supervisor');
  // P-154 (#316): con varias sedes el rol se conserva como está; aquí se elige una sola sede.
  const variasSedes = supervisiones.length > 1;

  useEffect(() => {
    titulo.current?.focus();
    let vigente = true;
    Promise.all([pedir<Sede[]>('/sedes'), pedir<Area[]>('/areas'), pedir<Puesto[]>('/puestos')])
      .then(([sedes, areas, puestos]) => {
        if (vigente) setCatalogos({ sedes, areas, puestos });
      })
      .catch((e: unknown) => {
        if (vigente) setError(aErrorApi(e));
      });
    return () => {
      vigente = false;
    };
  }, []);

  function cambiosDe(datos: FormData): Record<string, unknown> {
    const antes: Record<string, string | null> = {
      nombres: perfil.nombres,
      apellido_paterno: perfil.apellido_paterno,
      apellido_materno: perfil.apellido_materno,
      email: perfil.email,
      celular: celularVisible(perfil.celular) || null,
      sede_id: perfil.sede?.id ?? null,
      area_id: perfil.area?.id ?? null,
      puesto_id: perfil.puesto?.id ?? null,
    };
    const cambios: Record<string, unknown> = {};
    for (const [campo, valor] of Object.entries(antes)) {
      const nuevo = texto(datos, campo);
      if (nuevo === valor) continue;
      // Nombres y apellido vacíos llegan como texto para que la API responda con el mensaje del campo.
      cambios[campo] = nuevo ?? (['nombres', 'apellido_paterno'].includes(campo) ? '' : null);
    }
    const acepta = datos.get('acepta_whatsapp') === 'si';
    if (acepta !== perfil.acepta_whatsapp) cambios.acepta_whatsapp = acepta;
    if (!esPropio && !variasSedes) {
      const roles = ROLES_DE_EMPRESA.filter((r) => claves.has(r.clave)).map((r): RolPedido => {
        if (r.clave !== 'supervisor') return { clave: r.clave };
        const sede = texto(datos, 'sede_supervisor');
        return {
          clave: r.clave,
          ...(sede === null ? {} : { sede_id: sede }),
          aprueba_activacion: datos.get('aprueba_activacion') === 'si',
        };
      });
      const firma = (lista: readonly FirmaRol[]) =>
        lista
          .map((r) => `${r.clave}:${r.sede_id ?? ''}:${String(r.aprueba_activacion ?? false)}`)
          .sort()
          .join('|');
      if (firma(roles) !== firma(perfil.roles)) cambios.roles = roles;
    }
    return cambios;
  }

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const cambios = cambiosDe(new FormData(evento.currentTarget));
    if (Object.keys(cambios).length === 0) {
      alCancelar();
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await pedir(`/usuarios/${encodeURIComponent(perfil.id)}`, enviarJson('PATCH', cambios));
      alGuardar();
    } catch (e) {
      setError(aErrorApi(e));
      setGuardando(false);
    }
  }

  const campo = (nombre: string) => error?.campo(nombre) ?? null;

  return (
    <form
      className={`usuarios-formulario ${estilos.tarjeta}`}
      aria-labelledby="titulo-editar-usuario"
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      <h2 id="titulo-editar-usuario" className={estilos.titulo} ref={titulo} tabIndex={-1}>
        Editar a {nombreCompleto(perfil)}
      </h2>
      <p className={estilos.secundario}>
        {perfil.tipo_documento.toUpperCase()} {perfil.nro_documento} · El documento no se puede
        cambiar.
      </p>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error.campos.length > 0 ? 'Revisa los datos marcados.' : error.message}
        </Alerta>
      ) : null}
      <div className="usuarios-rejilla">
        <CampoTexto
          name="nombres"
          etiqueta="Nombres"
          defaultValue={perfil.nombres}
          autoComplete="off"
          required
          error={campo('nombres')}
        />
        <CampoTexto
          name="apellido_paterno"
          etiqueta="Apellido paterno"
          defaultValue={perfil.apellido_paterno}
          autoComplete="off"
          required
          error={campo('apellido_paterno')}
        />
        <CampoTexto
          name="apellido_materno"
          etiqueta="Apellido materno"
          defaultValue={perfil.apellido_materno ?? ''}
          autoComplete="off"
          error={campo('apellido_materno')}
        />
        <CampoTexto
          name="email"
          type="email"
          etiqueta="Correo"
          defaultValue={perfil.email ?? ''}
          autoComplete="off"
          ayuda="Si lo cambias, la persona debe verificarlo otra vez."
          error={campo('email')}
        />
        <CampoTexto
          name="celular"
          type="tel"
          etiqueta="Celular"
          defaultValue={celularVisible(perfil.celular)}
          inputMode="numeric"
          autoComplete="off"
          ayuda="9 dígitos."
          error={campo('celular')}
        />
        {catalogos !== null ? (
          <>
            <CampoSeleccion
              name="sede_id"
              etiqueta={tx('Sede')}
              marcador="Seleccionar"
              opciones={catalogos.sedes.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
              defaultValue={perfil.sede?.id ?? ''}
              required
              error={campo('sede_id')}
            />
            <CampoSeleccion
              name="area_id"
              etiqueta="Área"
              marcador="Sin área"
              opciones={catalogos.areas.map((a) => ({ valor: a.id, etiqueta: a.nombre }))}
              defaultValue={perfil.area?.id ?? ''}
              error={campo('area_id')}
            />
            <CampoSeleccion
              name="puesto_id"
              etiqueta={tx('Puesto')}
              marcador="Seleccionar"
              opciones={catalogos.puestos.map((p) => ({
                valor: p.id,
                etiqueta: `${p.nombre} (${NIVELES[p.nivel].toLowerCase()})`,
              }))}
              defaultValue={perfil.puesto?.id ?? ''}
              ayuda={tx(
                'Al cambiar la sede, el área o el puesto se asignan las rutas que le correspondan.',
              )}
              required
              error={campo('puesto_id')}
            />
          </>
        ) : null}
      </div>
      <Casilla
        name="acepta_whatsapp"
        value="si"
        etiqueta={tx('El trabajador aceptó recibir WhatsApp')}
        defaultChecked={perfil.acepta_whatsapp}
        error={campo('acepta_whatsapp')}
      />
      <fieldset className={estilos.roles} aria-describedby="error-roles">
        <legend>Roles</legend>
        {esPropio ? (
          <p className={estilos.secundario}>No puedes cambiar tu propio acceso.</p>
        ) : variasSedes ? (
          <p className={estilos.secundario}>
            Supervisa {supervisiones.length}
            {tx(' sedes. Sus roles se conservan como están.')}
          </p>
        ) : (
          <>
            {ROLES_DE_EMPRESA.map((r) => (
              <Casilla
                key={r.clave}
                etiqueta={tx(r.etiqueta)}
                ayuda={tx(r.ayuda)}
                checked={claves.has(r.clave)}
                onChange={(evento) => {
                  const nuevas = new Set(claves);
                  if (evento.target.checked) nuevas.add(r.clave);
                  else nuevas.delete(r.clave);
                  setClaves(nuevas);
                }}
              />
            ))}
            {claves.has('supervisor') && catalogos !== null ? (
              <div className={estilos.supervisor}>
                <CampoSeleccion
                  name="sede_supervisor"
                  etiqueta={tx('Sede que supervisa')}
                  marcador="Seleccionar"
                  opciones={catalogos.sedes.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
                  defaultValue={supervisiones[0]?.sede_id ?? ''}
                  required
                />
                <Casilla
                  name="aprueba_activacion"
                  value="si"
                  etiqueta={tx('Aprueba solicitudes de acceso de su sede')}
                  defaultChecked={supervisiones[0]?.aprueba_activacion ?? false}
                />
              </div>
            ) : null}
          </>
        )}
        <p id="error-roles" className={estilos.error} role={campo('roles') ? 'alert' : undefined}>
          {campo('roles')}
        </p>
      </fieldset>
      <div className="usuarios-acciones">
        <Boton type="submit" cargando={guardando} disabled={catalogos === null}>
          Guardar cambios
        </Boton>
        <Boton variante="secundario" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

const aErrorApi = (e: unknown): ErrorApi =>
  e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'Ocurrió un error. Inténtalo de nuevo.');
