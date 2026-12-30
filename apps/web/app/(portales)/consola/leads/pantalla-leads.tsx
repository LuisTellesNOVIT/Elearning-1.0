'use client';
import {
  Alerta,
  BarraFiltros,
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
import { useEffect, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  apiLeads,
  celularVisible,
  ErrorApi,
  ETIQUETAS_ESTADO_LEAD,
  ETIQUETAS_RANGO_TRABAJADORES,
  type FilaLead,
  type FiltrosLeads,
  fechaHora,
  type ListaLeads,
  OPCIONES_ESTADO,
  OPCIONES_RANGO,
  tonoLead,
} from './api';
import { CabeceraPantalla } from '../../../admin/comun/cabecera-pantalla';
import tabla from '../../../admin/comun/tabla.module.css';
import estilos from './leads.module.css';
import { useTexto } from '../../../../components/marca';

/**
 * Consola › Leads (HU-S03 #92; DF §6.3, P-137 #258). Indicadores (recibidos, sin atender, en
 * seguimiento y convertidos), filtros por estado, asesor, rango, «Ya es cliente» y fechas, búsqueda,
 * contacto por WhatsApp (RN-LEA-05) y «Exportar CSV» con los mismos filtros. El admin de aseguradora
 * ve los leads de su aseguradora; el superadmin, todos (RN-ORG-02).
 */
export function PantallaLeads() {
  return (
    <PortalConSesion portal="consola" titulo="Leads">
      {(perfil) => <ContenidoLeads perfil={perfil} />}
    </PortalConSesion>
  );
}

const mensajeDe = (e: unknown, defecto: string) => (e instanceof ErrorApi ? e.message : defecto);

function ContenidoLeads({ perfil }: { perfil: Perfil }) {
  const tx = useTexto();
  const permitido = perfil.permisos.includes('lead.gestionar');
  const [filtros, setFiltros] = useState<FiltrosLeads>({ page: 1 });
  const [busqueda, setBusqueda] = useState('');
  const [lista, setLista] = useState<ListaLeads | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [errorCsv, setErrorCsv] = useState<string | null>(null);

  useEffect(() => {
    if (!permitido) return;
    let vigente = true;
    apiLeads.listar(filtros).then(
      (datos) => {
        if (vigente) {
          setLista(datos);
          setError(null);
        }
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No pudimos cargar los leads.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [filtros, permitido]);

  if (!permitido) {
    return <Alerta tono="error">No tienes permiso para ver esta sección.</Alerta>;
  }

  const filtrar = (cambio: Partial<FiltrosLeads>) => {
    setFiltros((f) => ({ ...f, ...cambio, page: 1 }));
  };

  async function exportar() {
    setExportando(true);
    setErrorCsv(await apiLeads.exportar(filtros));
    setExportando(false);
  }

  const asesores = [
    { valor: 'sin_asesor', etiqueta: 'Sin asesor' },
    ...(lista?.asesores ?? []).map((a) => ({ valor: a.id, etiqueta: a.nombre })),
  ];

  return (
    <div className={estilos.pantalla}>
      {/* T-95 (#473, ficha D6; prototipo `is.saLeads`): indicadores, filtros con «Exportar CSV» y
          la tabla adaptable «Leads recibidos». */}
      <CabeceraPantalla
        descripcion={
          <p>
            {tx(
              'Solicitudes que llegan desde el formulario del sitio de FeSeguros. Contacta a cada empresa por WhatsApp y registra el seguimiento.',
            )}
          </p>
        }
        acciones={
          <Boton
            variante="secundario"
            cargando={exportando}
            onClick={() => {
              void exportar();
            }}
          >
            <Icono nombre="bajar" />
            Exportar CSV
          </Boton>
        }
      />
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
      {lista !== null ? <Indicadores lista={lista} /> : null}

      <form
        role="search"
        aria-label="Buscar leads"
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
            placeholder="Empresa, RUC o contacto"
            value={busqueda}
            onChange={(evento) => {
              setBusqueda(evento.target.value);
            }}
          />
          <CampoSeleccion
            className={estilos.filtro}
            etiqueta="Estado"
            marcador="Todos los estados"
            opciones={OPCIONES_ESTADO}
            value={filtros.estado ?? ''}
            onChange={(evento) => {
              filtrar({ estado: evento.target.value });
            }}
          />
          <CampoSeleccion
            className={estilos.filtro}
            etiqueta="Asesor"
            marcador="Todos"
            opciones={asesores}
            value={filtros.asesor ?? ''}
            onChange={(evento) => {
              filtrar({ asesor: evento.target.value });
            }}
          />
          <CampoSeleccion
            className={estilos.filtro}
            etiqueta="Trabajadores"
            marcador="Todos"
            opciones={OPCIONES_RANGO}
            value={filtros.rango ?? ''}
            onChange={(evento) => {
              filtrar({ rango: evento.target.value });
            }}
          />
          <CampoSeleccion
            className={estilos.filtro}
            etiqueta="Ya es cliente"
            marcador="Todos"
            opciones={[
              { valor: 'si', etiqueta: 'Sí' },
              { valor: 'no', etiqueta: 'No' },
            ]}
            value={filtros.ya_es_cliente ?? ''}
            onChange={(evento) => {
              filtrar({ ya_es_cliente: evento.target.value });
            }}
          />
          <CampoTexto
            className={estilos.fecha}
            etiqueta="Recibido desde"
            name="desde"
            type="date"
            value={filtros.desde ?? ''}
            onChange={(evento) => {
              filtrar({ desde: evento.target.value });
            }}
          />
          <CampoTexto
            className={estilos.fecha}
            etiqueta="Hasta"
            name="hasta"
            type="date"
            value={filtros.hasta ?? ''}
            onChange={(evento) => {
              filtrar({ hasta: evento.target.value });
            }}
          />
          <Boton type="submit" variante="secundario" className={estilos.buscar}>
            <Icono nombre="lupa" />
            Buscar
          </Boton>
        </BarraFiltros>
      </form>
      {errorCsv !== null ? <Alerta tono="error">{errorCsv}</Alerta> : null}

      {lista === null && error === null ? (
        <Cargando texto="Cargando leads…">
          <Silueta forma="tarjeta" alto={56} />
          <Silueta lineas={5} />
        </Cargando>
      ) : null}
      {lista !== null ? (
        <TablaLeads
          lista={lista}
          irAPagina={(page) => {
            setFiltros((f) => ({ ...f, page }));
          }}
        />
      ) : null}
    </div>
  );
}

function Indicadores({ lista }: { lista: ListaLeads }) {
  const i = lista.indicadores;
  const kpis: {
    titulo: string;
    valor: number;
    icono: NombreIcono;
    tono: 'info' | 'advertencia' | 'exito';
  }[] = [
    { titulo: 'Leads recibidos', valor: i.recibidos, icono: 'leads', tono: 'info' },
    { titulo: 'Sin atender', valor: i.sin_atender, icono: 'alerta', tono: 'advertencia' },
    { titulo: 'En seguimiento', valor: i.en_seguimiento, icono: 'reloj', tono: 'info' },
    { titulo: 'Convertidos', valor: i.convertidos, icono: 'check', tono: 'exito' },
  ];
  return (
    <section aria-labelledby="titulo-indicadores-leads">
      <h2 id="titulo-indicadores-leads" className={estilos.oculto}>
        Indicadores
      </h2>
      <CuadriculaIndicadores role="list">
        {kpis.map((k) => (
          <Indicador
            role="listitem"
            key={k.titulo}
            etiqueta={k.titulo}
            valor={k.valor.toLocaleString('es-PE')}
            icono={k.icono}
            tono={k.tono}
          />
        ))}
      </CuadriculaIndicadores>
    </section>
  );
}

function TablaLeads({
  lista,
  irAPagina,
}: {
  lista: ListaLeads;
  irAPagina: (page: number) => void;
}) {
  const tx = useTexto();
  const paginas = Math.max(1, Math.ceil(lista.total / lista.por_pagina));
  return (
    <div className={estilos.tabla}>
      {lista.datos.length === 0 ? (
        <Vacio
          icono="leads"
          texto={
            lista.indicadores.recibidos === 0
              ? tx(
                  'Aún no hay leads recibidos. Los formularios enviados desde la web de FeSeguros aparecerán aquí.',
                )
              : 'No hay leads que coincidan con la búsqueda.'
          }
        />
      ) : (
        <div className={`fs-tabla-contenedor ${tabla.tarjeta}`}>
          <table className={`fs-tabla ${estilos.leads}`}>
            <caption className={estilos.oculto}>Leads recibidos</caption>
            <thead>
              <tr>
                <th scope="col">Empresa / contacto</th>
                <th scope="col">Trabajadores</th>
                <th scope="col">Contacto</th>
                <th scope="col">Estado</th>
                <th scope="col">Asesor</th>
                <th scope="col">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {lista.datos.map((l) => (
                <Fila key={l.id} l={l} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Paginacion
        etiqueta="Páginas de leads"
        texto={`${lista.total.toLocaleString('es-PE')} lead${lista.total === 1 ? '' : 's'} · página ${String(lista.pagina)} de ${String(paginas)}`}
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

function Fila({ l }: { l: FilaLead }) {
  return (
    <tr>
      <td data-columna="Empresa">
        <Link className={estilos.empresa} href={`/consola/leads/${l.id}`}>
          {l.empresa_nombre}
        </Link>
        <span className={estilos.secundario}>
          {l.contacto_nombre}
          {l.cargo !== null ? ` · ${l.cargo}` : ''}
        </span>
        {l.ruc !== null ? <span className={estilos.secundario}>RUC {l.ruc}</span> : null}
        {l.ya_es_cliente !== null ? <Etiqueta tono="info">Ya es cliente</Etiqueta> : null}
      </td>
      <td data-columna="Trabajadores">{ETIQUETAS_RANGO_TRABAJADORES[l.rango_trabajadores]}</td>
      <td data-columna="Contacto">
        <a
          className={estilos.whatsapp}
          href={l.whatsapp_url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`WhatsApp de ${l.contacto_nombre}: ${celularVisible(l.celular)} (se abre en otra pestaña)`}
        >
          {celularVisible(l.celular)}
        </a>
        <span className={estilos.secundario}>{l.email}</span>
      </td>
      <td data-columna="Estado">
        <Etiqueta tono={tonoLead(l.estado)}>{ETIQUETAS_ESTADO_LEAD[l.estado]}</Etiqueta>
      </td>
      <td data-columna="Asesor">{l.asesor?.nombre ?? '—'}</td>
      <td data-columna="Fecha">{fechaHora(l.creado_en)}</td>
    </tr>
  );
}
