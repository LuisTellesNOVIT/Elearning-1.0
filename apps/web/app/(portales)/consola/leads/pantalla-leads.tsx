'use client';
import { Alerta, Boton, CampoSeleccion, CampoTexto, Etiqueta, Tarjeta } from '@novit/ui';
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
import estilos from './leads.module.css';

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
      <p className={estilos.intro}>
        Solicitudes que llegan desde el formulario del sitio de FeSeguros. Contacta a cada empresa
        por WhatsApp y registra el seguimiento.
      </p>
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}
      {lista !== null ? <Indicadores lista={lista} /> : null}

      <form
        className={estilos.barra}
        role="search"
        aria-label="Buscar leads"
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
        <Boton type="submit" variante="secundario">
          Buscar
        </Boton>
        <Boton
          className={estilos.exportar}
          variante="secundario"
          cargando={exportando}
          onClick={() => {
            void exportar();
          }}
        >
          Exportar CSV
        </Boton>
      </form>
      {errorCsv !== null ? <Alerta tono="error">{errorCsv}</Alerta> : null}

      {lista === null && error === null ? (
        <p role="status" aria-busy="true">
          Cargando leads…
        </p>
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
  const kpis = [
    { titulo: 'Leads recibidos', valor: i.recibidos },
    { titulo: 'Sin atender', valor: i.sin_atender },
    { titulo: 'En seguimiento', valor: i.en_seguimiento },
    { titulo: 'Convertidos', valor: i.convertidos },
  ];
  return (
    <section aria-labelledby="titulo-indicadores-leads">
      <h2 id="titulo-indicadores-leads" className={estilos.oculto}>
        Indicadores
      </h2>
      <ul className={estilos.kpis}>
        {kpis.map((k) => (
          <li key={k.titulo} className={estilos.kpi}>
            <span className={estilos.kpiTitulo}>{k.titulo}</span>
            <span className={estilos.kpiValor}>{k.valor.toLocaleString('es-PE')}</span>
          </li>
        ))}
      </ul>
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
  const paginas = Math.max(1, Math.ceil(lista.total / lista.por_pagina));
  return (
    <Tarjeta className={estilos.tabla}>
      {lista.datos.length === 0 ? (
        <p className={estilos.vacio}>
          {lista.indicadores.recibidos === 0
            ? 'Aún no hay leads recibidos. Los formularios enviados desde la web de FeSeguros aparecerán aquí.'
            : 'No hay leads que coincidan con la búsqueda.'}
        </p>
      ) : (
        <table className={estilos.leads}>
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
      )}
      <nav className={estilos.paginacion} aria-label="Páginas de leads">
        <span>
          {lista.total.toLocaleString('es-PE')} lead{lista.total === 1 ? '' : 's'} · página{' '}
          {lista.pagina} de {paginas}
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
