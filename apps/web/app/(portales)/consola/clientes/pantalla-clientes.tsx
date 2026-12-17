'use client';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Etiqueta, Tarjeta } from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useEffect, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  apiClientes,
  ErrorApi,
  ESTADOS_EMPRESA,
  ETIQUETAS_ESTADO_EMPRESA,
  ETIQUETAS_ORIGEN,
  type FiltrosClientes,
  type FilaCliente,
  fechaCorta,
  type ListaClientes,
  numero,
  ORIGENES,
  porcentaje,
  RUBROS,
  tonoEstado,
} from './api';
import { CamposAdmin, leerAdmin } from './campos-admin';
import estilos from './clientes.module.css';

/**
 * Consola › Clientes (HU-S01 #90; DF §6.1, P-136 #257). Indicadores de uso y cumplimiento
 * (RN-REP-04), tabla de empresas con filtros, búsqueda y paginación, y «+ Crear cliente» con el
 * admin inicial invitado (RN-ORG-08). El admin de aseguradora ve sus empresas; el superadmin, todas
 * (RN-ORG-02). Sin planes, pagos, almacenamiento ni «Entrar como soporte» (decisión #45).
 */
export function PantallaClientes() {
  return (
    <PortalConSesion portal="consola" titulo="Clientes">
      {(perfil) => <ContenidoClientes perfil={perfil} />}
    </PortalConSesion>
  );
}

const mensajeDe = (e: unknown, defecto: string) => (e instanceof ErrorApi ? e.message : defecto);

function ContenidoClientes({ perfil }: { perfil: Perfil }) {
  const permitido = perfil.permisos.includes('empresa.listar');
  const puedeCrear = perfil.permisos.includes('empresa.crear');
  const [filtros, setFiltros] = useState<FiltrosClientes>({ page: 1 });
  const [busqueda, setBusqueda] = useState('');
  const [lista, setLista] = useState<ListaClientes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (!permitido) return;
    let vigente = true;
    apiClientes.listar(filtros).then(
      (datos) => {
        if (vigente) {
          setLista(datos);
          setError(null);
        }
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No pudimos cargar los clientes.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [filtros, permitido, recarga]);

  if (!permitido) {
    return <Alerta tono="error">No tienes permiso para ver esta sección.</Alerta>;
  }

  if (creando) {
    return (
      <FormularioCliente
        aseguradoras={lista?.aseguradoras ?? []}
        alCrear={() => {
          setRecarga((n) => n + 1);
        }}
        alVolver={() => {
          setCreando(false);
        }}
      />
    );
  }

  const filtrar = (cambio: Partial<FiltrosClientes>) => {
    setFiltros((f) => ({ ...f, ...cambio, page: 1 }));
  };

  return (
    <div className={estilos.pantalla}>
      <p className={estilos.intro}>
        Empresas clientes con su uso de la plataforma y su cumplimiento de los cursos obligatorios.
      </p>
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
      {lista !== null ? <Indicadores lista={lista} /> : null}

      <form
        className={estilos.barra}
        role="search"
        aria-label="Buscar clientes"
        onSubmit={(evento) => {
          evento.preventDefault();
          filtrar({ q: busqueda.trim() });
        }}
      >
        <CampoTexto
          className={estilos.busqueda}
          etiqueta="Buscar"
          name="q"
          type="search"
          placeholder="Razón social o RUC"
          value={busqueda}
          onChange={(evento) => {
            setBusqueda(evento.target.value);
          }}
        />
        <CampoSeleccion
          className={estilos.filtro}
          etiqueta="Estado"
          marcador="Todos"
          opciones={ESTADOS_EMPRESA}
          value={filtros.estado ?? ''}
          onChange={(evento) => {
            filtrar({ estado: evento.target.value });
          }}
        />
        <CampoSeleccion
          className={estilos.filtro}
          etiqueta="Rubro"
          marcador="Todos"
          opciones={RUBROS}
          value={filtros.rubro ?? ''}
          onChange={(evento) => {
            filtrar({ rubro: evento.target.value });
          }}
        />
        <CampoSeleccion
          className={estilos.filtro}
          etiqueta="Origen"
          marcador="Todos"
          opciones={ORIGENES}
          value={filtros.origen ?? ''}
          onChange={(evento) => {
            filtrar({ origen: evento.target.value });
          }}
        />
        <Boton type="submit" variante="secundario">
          Buscar
        </Boton>
        {puedeCrear ? (
          <Boton
            className={estilos.crear}
            onClick={() => {
              setCreando(true);
            }}
          >
            + Crear cliente
          </Boton>
        ) : null}
      </form>

      {lista === null && error === null ? (
        <p role="status" aria-busy="true">
          Cargando clientes…
        </p>
      ) : null}
      {lista !== null ? (
        <TablaClientes
          lista={lista}
          irAPagina={(page) => {
            setFiltros((f) => ({ ...f, page }));
          }}
        />
      ) : null}
    </div>
  );
}

function Indicadores({ lista }: { lista: ListaClientes }) {
  const i = lista.indicadores;
  const kpis = [
    { titulo: 'Clientes activos', valor: numero(i.clientes_activos), nota: 'empresas activas' },
    {
      titulo: 'Usuarios activos totales',
      valor: numero(i.usuarios_activos),
      nota: 'no dados de baja',
    },
    {
      titulo: 'Ingresaron en 30 días',
      valor: porcentaje(i.porcentaje_ingreso_30d),
      nota: `${numero(i.usuarios_ingreso_30d)} usuario${i.usuarios_ingreso_30d === 1 ? '' : 's'}`,
    },
    {
      titulo: 'Cumplimiento',
      valor: porcentaje(i.cumplimiento.porcentaje),
      nota: `${numero(i.cumplimiento.cumplen)} de ${numero(i.cumplimiento.asignados)} cursos obligatorios al día`,
    },
  ];
  return (
    <section aria-labelledby="titulo-indicadores-clientes">
      <h2 id="titulo-indicadores-clientes" className={estilos.oculto}>
        Indicadores
      </h2>
      <ul className={estilos.kpis}>
        {kpis.map((k) => (
          <li key={k.titulo} className={estilos.kpi}>
            <span className={estilos.kpiTitulo}>{k.titulo}</span>
            <span className={estilos.kpiValor}>{k.valor}</span>
            <span className={estilos.kpiNota}>{k.nota}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TablaClientes({
  lista,
  irAPagina,
}: {
  lista: ListaClientes;
  irAPagina: (page: number) => void;
}) {
  const paginas = Math.max(1, Math.ceil(lista.total / lista.por_pagina));
  return (
    <Tarjeta className={estilos.tabla}>
      {lista.datos.length === 0 ? (
        <p className={estilos.vacio}>No hay empresas que coincidan con la búsqueda.</p>
      ) : (
        <table className={estilos.empresas}>
          <caption className={estilos.oculto}>Empresas clientes</caption>
          <thead>
            <tr>
              <th scope="col">Empresa</th>
              <th scope="col">Origen</th>
              <th scope="col">Estado</th>
              <th scope="col">Usuarios activos</th>
              <th scope="col">Ingreso 30 días</th>
              <th scope="col">Cumplimiento</th>
              <th scope="col">Alta</th>
              <th scope="col">Accesos</th>
            </tr>
          </thead>
          <tbody>
            {lista.datos.map((e) => (
              <Fila key={e.id} e={e} />
            ))}
          </tbody>
        </table>
      )}
      <nav className={estilos.paginacion} aria-label="Páginas de clientes">
        <span>
          {numero(lista.total)} empresa{lista.total === 1 ? '' : 's'} · página {lista.pagina} de{' '}
          {paginas}
        </span>
        <div className={estilos.paginacionBotones}>
          <Boton
            variante="secundario"
            disabled={lista.pagina <= 1}
            onClick={() => {
              irAPagina(lista.pagina - 1);
            }}
          >
            Anterior
          </Boton>
          <Boton
            variante="secundario"
            disabled={lista.pagina >= paginas}
            onClick={() => {
              irAPagina(lista.pagina + 1);
            }}
          >
            Siguiente
          </Boton>
        </div>
      </nav>
    </Tarjeta>
  );
}

/**
 * Accesos por fila (T-69 #410, decisión de NOVIT en #45): Tablero, Reportes y Calificaciones de la
 * empresa, las mismas pantallas que enlaza su detalle. La lista lleva el nombre de la empresa
 * («Accesos de …», WCAG 2.4.4 por contexto); los enlaces no lo repiten, así el nombre de la empresa
 * sigue identificando un solo enlace en la tabla.
 */
const ACCESOS_CLIENTE = [
  ['Tablero', 'tablero'],
  ['Reportes', 'reportes'],
  ['Calificaciones', 'calificaciones'],
] as const;

function AccesosCliente({ e }: { e: FilaCliente }) {
  return (
    <ul className={estilos.accesos} aria-label={`Accesos de ${e.razon_social}`}>
      {ACCESOS_CLIENTE.map(([etiqueta, ruta]) => (
        <li key={ruta}>
          <Link
            className={estilos.acceso}
            href={`/consola/clientes/${encodeURIComponent(e.id)}/${ruta}`}
          >
            {etiqueta}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Fila({ e }: { e: FilaCliente }) {
  return (
    <tr>
      <td data-columna="Empresa">
        <Link className={estilos.empresa} href={`/consola/clientes/${e.id}`}>
          {e.razon_social}
        </Link>
        <span className={estilos.secundario}>RUC {e.ruc}</span>
      </td>
      <td data-columna="Origen">{ETIQUETAS_ORIGEN[e.origen]}</td>
      <td data-columna="Estado">
        <Etiqueta tono={tonoEstado(e.estado)}>{ETIQUETAS_ESTADO_EMPRESA[e.estado]}</Etiqueta>
      </td>
      <td data-columna="Usuarios activos" className={estilos.mono}>
        {numero(e.usuarios_activos)}
      </td>
      <td data-columna="Ingreso 30 días" className={estilos.mono}>
        {porcentaje(e.porcentaje_ingreso_30d)}
      </td>
      <td data-columna="Cumplimiento" className={estilos.mono}>
        {porcentaje(e.porcentaje_cumplimiento)}
      </td>
      <td data-columna="Alta">{fechaCorta(e.creado_en)}</td>
      <td data-columna="Accesos">
        <AccesosCliente e={e} />
      </td>
    </tr>
  );
}

const texto = (valor: FormDataEntryValue | null): string =>
  typeof valor === 'string' ? valor.trim() : '';

/**
 * «+ Crear cliente» (RN-ORG-08, P-136): RUC, razón social, rubro y el admin inicial, que queda
 * invitado con el enlace de 7 días por correo. La aseguradora es la del admin de aseguradora; el
 * superadmin la elige solo si hay más de una activa.
 */
function FormularioCliente({
  aseguradoras,
  alCrear,
  alVolver,
}: {
  aseguradoras: readonly { id: string; razon_social: string }[];
  alCrear: () => void;
  alVolver: () => void;
}) {
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [creado, setCreado] = useState<{ empresa: FilaCliente; email: string } | null>(null);
  const eligeAseguradora = aseguradoras.length > 1;

  async function guardar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError(null);
    try {
      const aseguradora = texto(datos.get('aseguradora_id'));
      const r = await apiClientes.crear({
        ruc: texto(datos.get('ruc')),
        razon_social: texto(datos.get('razon_social')),
        rubro: texto(datos.get('rubro')),
        ...(aseguradora === '' ? {} : { aseguradora_id: aseguradora }),
        admin: leerAdmin(datos, 'admin_'),
      });
      setCreado({ empresa: r.empresa, email: r.admin.email });
      alCrear();
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'Ocurrió un error.'));
    } finally {
      setGuardando(false);
    }
  }

  if (creado !== null) {
    return (
      <div className="usuarios-formulario" aria-live="polite">
        <Alerta tono="exito" titulo="Cliente creado">
          {creado.empresa.razon_social} quedó activa. Enviamos a {creado.email} el enlace para
          activar la cuenta de su admin; vence en 7 días.
        </Alerta>
        <div className="usuarios-acciones">
          <Link className={estilos.enlace} href={`/consola/clientes/${creado.empresa.id}`}>
            Ver el detalle
          </Link>
          <Boton variante="secundario" onClick={alVolver}>
            Volver a Clientes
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
      aria-labelledby="titulo-crear-cliente"
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      <h2 id="titulo-crear-cliente" className="usuarios-subtitulo">
        Crear cliente
      </h2>
      {errorGeneral !== null ? (
        <Alerta tono="error" role="alert">
          {errorGeneral}
        </Alerta>
      ) : null}
      {error !== null && error.campos.length > 0 ? (
        <Alerta tono="error" role="alert">
          Revisa los datos marcados.
          {campo('admin') !== null ? ` ${campo('admin') ?? ''}` : ''}
        </Alerta>
      ) : null}
      <div className="usuarios-rejilla">
        <CampoTexto
          name="ruc"
          etiqueta="RUC"
          inputMode="numeric"
          autoComplete="off"
          maxLength={11}
          required
          error={campo('ruc')}
        />
        <CampoTexto
          name="razon_social"
          etiqueta="Razón social"
          autoComplete="organization"
          maxLength={150}
          required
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
        {eligeAseguradora ? (
          <CampoSeleccion
            name="aseguradora_id"
            etiqueta="Aseguradora"
            marcador="Seleccionar"
            opciones={aseguradoras.map((a) => ({ valor: a.id, etiqueta: a.razon_social }))}
            required
            error={campo('aseguradora_id')}
          />
        ) : null}
      </div>
      {!eligeAseguradora && campo('aseguradora_id') !== null ? (
        <Alerta tono="error">{campo('aseguradora_id')}</Alerta>
      ) : null}
      <h3 className="usuarios-subtitulo">Admin inicial</h3>
      <p className="usuarios-persona__detalle">
        Queda invitado y recibe por correo el enlace para activar su cuenta.
      </p>
      <CamposAdmin error={error} prefijo="admin_" campoApi="admin." />
      <div className="usuarios-acciones">
        <Boton type="submit" cargando={guardando}>
          Crear cliente
        </Boton>
        <Boton variante="secundario" onClick={alVolver}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
