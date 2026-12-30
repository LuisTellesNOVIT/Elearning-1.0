'use client';
import {
  Alerta,
  Avatar,
  BarraFiltros,
  BarraProgreso,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  CuadriculaIndicadores,
  Etiqueta,
  Icono,
  Indicador,
  type NombreIcono,
  Paginacion,
  Silueta,
  Vacio,
} from '@novit/ui';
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
import { CabeceraPantalla } from '../../../admin/comun/cabecera-pantalla';
import tabla from '../../../admin/comun/tabla.module.css';
import { useMarca, useTexto } from '../../../../components/marca';
import estilos from './clientes.module.css';

/**
 * Consola › Clientes (HU-S01 #90; DF §6.1, P-136 #257). Indicadores de uso y cumplimiento
 * (RN-REP-04), tabla de empresas con filtros, búsqueda y paginación, y «+ Crear cliente» con el
 * admin inicial invitado (RN-ORG-08). El admin de aseguradora ve sus empresas; el superadmin, todas
 * (RN-ORG-02). Sin planes, pagos, almacenamiento ni «Entrar como soporte» (decisión #45).
 */
export function PantallaClientes() {
  const tx = useTexto();
  return (
    <PortalConSesion portal="consola" titulo={tx('Clientes')}>
      {(perfil) => <ContenidoClientes perfil={perfil} />}
    </PortalConSesion>
  );
}

const TIPOS_SALUD = [
  { valor: 'plan_salud', etiqueta: 'Planes' },
  { valor: 'cliente', etiqueta: 'Empresas cliente' },
];

const mensajeDe = (e: unknown, defecto: string) => (e instanceof ErrorApi ? e.message : defecto);

function ContenidoClientes({ perfil }: { perfil: Perfil }) {
  const tx = useTexto();
  const permitido = perfil.permisos.includes('empresa.listar');
  const puedeCrear = perfil.permisos.includes('empresa.crear');
  const [filtros, setFiltros] = useState<FiltrosClientes>({ page: 1 });
  const [busqueda, setBusqueda] = useState('');
  const [lista, setLista] = useState<ListaClientes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deSalud = useMarca().tipo === 'iafas';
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
        if (vigente) setError(mensajeDe(e, tx('No pudimos cargar los clientes.')));
      },
    );
    return () => {
      vigente = false;
    };
  }, [filtros, permitido, recarga, tx]);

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
      {/* T-95 (#473): cabecera común (descripción y acción principal), indicadores de @novit/ui y
          tabla adaptable con la barra de cumplimiento (prototipo `is.saClientes`). */}
      <CabeceraPantalla
        descripcion={
          <p>
            {deSalud
              ? 'Planes de salud y empresas cliente con su uso de la plataforma y su cumplimiento de los cursos obligatorios.'
              : tx(
                  'Empresas clientes con su uso de la plataforma y su cumplimiento de los cursos obligatorios.',
                )}
          </p>
        }
        acciones={
          puedeCrear ? (
            <Boton
              onClick={() => {
                setCreando(true);
              }}
            >
              {/* Los planes de salud los carga NOVIT; aquí se crean las empresas, con RUC. */}
              {deSalud ? '+ Crear empresa cliente' : tx('+ Crear cliente')}
            </Boton>
          ) : null
        }
      />
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
      {lista !== null ? <Indicadores lista={lista} /> : null}

      <form
        role="search"
        aria-label={deSalud ? 'Buscar planes y empresas' : tx('Buscar clientes')}
        onSubmit={(evento) => {
          evento.preventDefault();
          filtrar({ q: busqueda.trim() });
        }}
      >
        <BarraFiltros className={estilos.barra}>
          <CampoTexto
            className={estilos.busqueda}
            etiqueta="Buscar"
            name="q"
            type="search"
            placeholder={deSalud ? 'Nombre o RUC' : 'Razón social o RUC'}
            value={busqueda}
            onChange={(evento) => {
              setBusqueda(evento.target.value);
            }}
          />
          {deSalud ? (
            <CampoSeleccion
              className={estilos.filtro}
              etiqueta="Tipo"
              marcador="Todos"
              opciones={TIPOS_SALUD}
              value={filtros.tipo ?? ''}
              onChange={(evento) => {
                filtrar({ tipo: evento.target.value });
              }}
            />
          ) : null}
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
          {deSalud ? null : (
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
          )}
          <CampoSeleccion
            className={estilos.filtro}
            etiqueta="Origen"
            marcador="Todos"
            opciones={deSalud ? ORIGENES.filter((o) => o.valor !== 'emifast') : ORIGENES}
            value={filtros.origen ?? ''}
            onChange={(evento) => {
              filtrar({ origen: evento.target.value });
            }}
          />
          <Boton type="submit" variante="secundario" className={estilos.buscar}>
            <Icono nombre="lupa" />
            Buscar
          </Boton>
        </BarraFiltros>
      </form>

      {lista === null && error === null ? (
        <Cargando texto={tx('Cargando clientes…')}>
          <Silueta forma="tarjeta" alto={56} />
          <Silueta lineas={5} />
        </Cargando>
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
  const tx = useTexto();
  const deSalud = useMarca().tipo === 'iafas';
  const i = lista.indicadores;
  const kpis: { titulo: string; valor: string; nota: string; icono: NombreIcono }[] = [
    {
      titulo: deSalud ? 'Planes y empresas activos' : tx('Clientes activos'),
      valor: numero(i.clientes_activos),
      nota: deSalud ? 'con acceso a la plataforma' : tx('empresas activas'),
      icono: 'clientes',
    },
    {
      titulo: 'Usuarios activos totales',
      valor: numero(i.usuarios_activos),
      nota: 'no dados de baja',
      icono: 'perfil',
    },
    {
      titulo: 'Ingresaron en 30 días',
      valor: porcentaje(i.porcentaje_ingreso_30d),
      nota: `${numero(i.usuarios_ingreso_30d)} usuario${i.usuarios_ingreso_30d === 1 ? '' : 's'}`,
      icono: 'calendario',
    },
    {
      titulo: 'Cumplimiento',
      valor: porcentaje(i.cumplimiento.porcentaje),
      nota: `${numero(i.cumplimiento.cumplen)} de ${numero(i.cumplimiento.asignados)} cursos obligatorios al día`,
      icono: 'escudo',
    },
  ];
  return (
    <section aria-labelledby="titulo-indicadores-clientes">
      <h2 id="titulo-indicadores-clientes" className={estilos.oculto}>
        Indicadores
      </h2>
      <CuadriculaIndicadores role="list">
        {kpis.map((k) => (
          <Indicador
            role="listitem"
            key={k.titulo}
            etiqueta={k.titulo}
            valor={k.valor}
            pie={k.nota}
            icono={k.icono}
            tono={k.titulo === 'Cumplimiento' ? 'exito' : 'info'}
          />
        ))}
      </CuadriculaIndicadores>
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
  const deSalud = useMarca().tipo === 'iafas';
  const tx = useTexto();
  const paginas = Math.max(1, Math.ceil(lista.total / lista.por_pagina));
  return (
    <div className={estilos.tabla}>
      {lista.datos.length === 0 ? (
        <Vacio
          texto={
            deSalud
              ? 'No hay planes ni empresas que coincidan con la búsqueda.'
              : 'No hay empresas que coincidan con la búsqueda.'
          }
          detalle="Prueba con otra razón social, otro RUC o quita filtros."
          icono="lupa"
        />
      ) : (
        <div className={`fs-tabla-contenedor ${tabla.tarjeta}`}>
          <table className={`fs-tabla ${estilos.empresas}`}>
            <caption className={estilos.oculto}>
              {deSalud ? 'Planes y empresas cliente' : 'Empresas clientes'}
            </caption>
            <thead>
              <tr>
                <th scope="col">{deSalud ? 'Plan o empresa' : 'Empresa'}</th>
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
        </div>
      )}
      <Paginacion
        etiqueta={tx('Páginas de clientes')}
        texto={`${numero(lista.total)} ${deSalud ? 'en total' : lista.total === 1 ? 'empresa' : 'empresas'} · página ${String(lista.pagina)} de ${String(paginas)}`}
        hayAnterior={lista.pagina > 1}
        haySiguiente={lista.pagina < paginas}
        alAnterior={() => {
          irAPagina(lista.pagina - 1);
        }}
        alSiguiente={() => {
          irAPagina(lista.pagina + 1);
        }}
      />
    </div>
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
  const tx = useTexto();
  const deSalud = useMarca().tipo === 'iafas';
  return (
    <tr>
      <td data-columna={deSalud ? 'Plan o empresa' : 'Empresa'}>
        <div className={estilos.celdaEmpresa}>
          <Avatar nombre={e.razon_social} className={estilos.logo} />
          <span className={estilos.textosEmpresa}>
            <Link className={estilos.empresa} href={`/consola/clientes/${e.id}`}>
              {e.razon_social}
            </Link>
            {deSalud ? (
              <span className={estilos.secundario}>
                {e.tipo === 'cliente' ? 'Empresa cliente' : 'Plan'}
              </span>
            ) : null}
            {e.ruc === null ? null : <span className={estilos.secundario}>RUC {e.ruc}</span>}
          </span>
        </div>
      </td>
      <td data-columna="Origen">{ETIQUETAS_ORIGEN[e.origen]}</td>
      <td data-columna="Estado">
        <Etiqueta tono={tonoEstado(e.estado)}>{tx(ETIQUETAS_ESTADO_EMPRESA[e.estado])}</Etiqueta>
      </td>
      <td data-columna="Usuarios activos" className={estilos.mono}>
        {numero(e.usuarios_activos)}
      </td>
      <td data-columna="Ingreso 30 días" className={estilos.mono}>
        {porcentaje(e.porcentaje_ingreso_30d)}
      </td>
      <td data-columna="Cumplimiento" className={estilos.mono}>
        {e.porcentaje_cumplimiento === null ? (
          porcentaje(e.porcentaje_cumplimiento)
        ) : (
          <BarraProgreso
            valor={e.porcentaje_cumplimiento}
            etiqueta={`Cumplimiento de ${e.razon_social}`}
            tono={e.porcentaje_cumplimiento >= 80 ? 'exito' : 'normal'}
          />
        )}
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
  const tx = useTexto();
  const [error, setError] = useState<ErrorApi | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [creado, setCreado] = useState<{ empresa: FilaCliente; email: string } | null>(null);
  const deSalud = useMarca().tipo === 'iafas';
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
      <div className={`usuarios-formulario ${estilos.formularioTarjeta}`} aria-live="polite">
        <Alerta tono="exito" titulo={deSalud ? 'Empresa cliente creada' : tx('Cliente creado')}>
          {creado.empresa.razon_social} quedó activa. Enviamos a {creado.email} el enlace para
          activar la cuenta de su admin; vence en 7 días.
        </Alerta>
        <div className="usuarios-acciones">
          <Link className={estilos.enlace} href={`/consola/clientes/${creado.empresa.id}`}>
            Ver el detalle
          </Link>
          <Boton variante="secundario" onClick={alVolver}>
            {deSalud ? 'Volver a Planes y empresas' : tx('Volver a Clientes')}
          </Boton>
        </div>
      </div>
    );
  }

  const campo = (nombre: string) => error?.campo(nombre) ?? null;
  const errorGeneral = error !== null && error.campos.length === 0 ? error.message : null;

  return (
    <form
      className={`usuarios-formulario ${estilos.formularioTarjeta}`}
      aria-labelledby="titulo-crear-cliente"
      noValidate
      onSubmit={(evento) => {
        void guardar(evento);
      }}
    >
      <h2 id="titulo-crear-cliente" className="usuarios-subtitulo">
        {deSalud ? 'Crear empresa cliente' : tx('Crear cliente')}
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
            etiqueta={tx('Aseguradora')}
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
          {deSalud ? 'Crear empresa cliente' : tx('Crear cliente')}
        </Boton>
        <Boton variante="secundario" onClick={alVolver}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}
