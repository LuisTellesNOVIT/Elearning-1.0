'use client';
import { Alerta, BarraProgreso, Etiqueta, Tarjeta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  type CursoCritico,
  ErrorApi,
  fechaCorta,
  numero,
  obtenerTablero,
  porcentaje,
  type SedeTablero,
  type Tablero,
} from './api';
import { rutaImprimible } from '../../../admin/reportes/api';
import estilos from './tablero.module.css';

/**
 * Portal de administración › Tablero (HU-A01, #71; DF §5.1). Muestra solo los indicadores de
 * RN-REP-04: cumplimiento, trabajadores al día, vencidos y por vencer, avance por sede y cursos
 * críticos. El admin de empresa ve su empresa y el supervisor su sede (RN-SEG-08). «⬇ PDF» abre la
 * vista imprimible del reporte de avance (HU-A10 #74, P-101 #199, CP-REP-07).
 */
export function PantallaTablero({
  empresaId = null,
}: {
  /** Empresa que abre la consola de clientes (HU-S01, P-99 #197); null en el portal admin. */
  empresaId?: string | null;
} = {}) {
  return (
    <PortalConSesion portal={empresaId === null ? 'admin' : 'consola'} titulo="Tablero de control">
      {() => <ContenidoTablero empresaId={empresaId} />}
    </PortalConSesion>
  );
}

function ContenidoTablero({ empresaId }: { empresaId: string | null }) {
  const [tablero, setTablero] = useState<Tablero | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const montado = { valor: true };
    void (async () => {
      try {
        const datos = await obtenerTablero(empresaId);
        if (montado.valor) setTablero(datos);
      } catch (e) {
        if (montado.valor) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el tablero.');
        }
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, [empresaId]);

  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (tablero === null) {
    return (
      <p role="status" aria-busy="true">
        Cargando indicadores…
      </p>
    );
  }
  return <Indicadores tablero={tablero} empresaId={empresaId} />;
}

function alcanceTexto(t: Tablero): string {
  const empresa = t.empresa?.razon_social ?? 'tus empresas';
  if (t.alcance === 'sede') {
    const sedes = t.por_sede.map((s) => s.nombre).join(', ');
    return sedes === '' ? `tu sede de ${empresa}` : `${sedes} · ${empresa}`;
  }
  return empresa;
}

function Indicadores({ tablero: t, empresaId }: { tablero: Tablero; empresaId: string | null }) {
  const sinAsignados = t.cumplimiento.asignados === 0;
  return (
    <div className={estilos.pantalla}>
      <div className={estilos.cabecera}>
        <p className={estilos.intro}>
          Visión centralizada del avance de capacitación de <strong>{alcanceTexto(t)}</strong>, con
          indicadores al {fechaCorta(t.fecha_corte)}.
        </p>
        <Link className={estilos.botonPdf} href={rutaImprimible(empresaId)}>
          <span aria-hidden="true">⬇ </span>PDF
        </Link>
      </div>

      {sinAsignados ? (
        <Alerta tono="info">
          Aún no hay cursos obligatorios asignados a trabajadores activos.
        </Alerta>
      ) : null}

      <section aria-labelledby="titulo-indicadores">
        <h2 id="titulo-indicadores" className={estilos.oculto}>
          Indicadores
        </h2>
        <ul className={estilos.kpis}>
          <li className={`${estilos.kpi} ${estilos.kpiDestacado}`}>
            <span className={estilos.kpiTitulo}>Cumplimiento general</span>
            <span className={estilos.kpiValor}>{porcentaje(t.cumplimiento.porcentaje)}</span>
            <span className={estilos.kpiNota}>
              {numero(t.cumplimiento.cumplen)} de {numero(t.cumplimiento.asignados)} cursos
              obligatorios al día
            </span>
          </li>
          <li className={estilos.kpi}>
            <span className={estilos.kpiTitulo}>Trabajadores al día</span>
            <span className={estilos.kpiValor}>{numero(t.trabajadores.al_dia)}</span>
            <span className={estilos.kpiNota}>
              de {numero(t.trabajadores.trabajadores)} activos
            </span>
          </li>
          <li className={estilos.kpi}>
            <span className={estilos.kpiTitulo}>Cursos vencidos</span>
            <span className={`${estilos.kpiValor} ${estilos.kpiPeligro}`}>
              {numero(t.vencimientos.vencidos)}
            </span>
            <span className={`${estilos.kpiNota} ${estilos.kpiPeligro}`}>requieren acción</span>
          </li>
          <li className={estilos.kpi}>
            <span className={estilos.kpiTitulo}>Por vencer</span>
            <span className={`${estilos.kpiValor} ${estilos.kpiAdvertencia}`}>
              {numero(t.vencimientos.por_vencer)}
            </span>
            <span className={estilos.kpiNota}>certificados por renovar</span>
          </li>
        </ul>
      </section>

      <div className={estilos.paneles}>
        <Tarjeta titulo="Avance por sede">
          <p className={estilos.ayuda}>Cumplimiento de los cursos obligatorios en cada sede</p>
          <ListaSedes sedes={t.por_sede} consolidado={t.empresa === null} />
        </Tarjeta>
        <Tarjeta titulo="Cursos críticos">
          <p className={estilos.ayuda}>
            Los 5 cursos obligatorios con menor cumplimiento; ante empate, primero los de alto
            riesgo
          </p>
          <ListaCursos cursos={t.cursos_criticos} />
        </Tarjeta>
      </div>

      <details className={estilos.formulas}>
        <summary>¿Cómo se calculan los indicadores?</summary>
        <ul>
          <li>
            <strong>Cumplimiento general:</strong> cursos obligatorios con certificado vigente o por
            vencer ÷ cursos obligatorios asignados a trabajadores activos × 100. Se cuenta una vez
            por trabajador y curso, aunque tenga la recertificación en curso.
          </li>
          <li>
            <strong>Trabajadores al día:</strong> sin cursos obligatorios vencidos o desaprobados y
            sin fechas límite pasadas sin aprobar.
          </li>
          <li>
            <strong>Cursos vencidos y por vencer:</strong> trabajadores y cursos cuyo certificado
            más reciente está vencido o por vencer.
          </li>
          <li>
            <strong>Avance por sede y cursos críticos:</strong> el mismo cumplimiento, agrupado por
            la sede del trabajador o por curso.
          </li>
        </ul>
      </details>
    </div>
  );
}

function ListaSedes({ sedes, consolidado }: { sedes: SedeTablero[]; consolidado: boolean }) {
  if (sedes.length === 0)
    return <p className={estilos.vacio}>Sin cursos obligatorios asignados.</p>;
  return (
    <ol className={estilos.lista}>
      {sedes.map((s, i) => {
        const nombre = consolidado && s.empresa !== null ? `${s.nombre} · ${s.empresa}` : s.nombre;
        return (
          <li key={`${s.empresa_id ?? ''}-${s.sede_id ?? 'sin-sede'}`} className={estilos.fila}>
            <span className={estilos.puesto} aria-hidden="true">
              {i + 1}
            </span>
            <div className={estilos.detalle}>
              <div className={estilos.encabezadoFila}>
                <span className={estilos.nombre}>{nombre}</span>
                <span className={estilos.cifra}>
                  {numero(s.cumplen)} de {numero(s.asignados)}
                </span>
              </div>
              <BarraProgreso valor={s.porcentaje ?? 0} etiqueta={`Cumplimiento de ${nombre}`} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ListaCursos({ cursos }: { cursos: CursoCritico[] }) {
  if (cursos.length === 0)
    return <p className={estilos.vacio}>Sin cursos obligatorios asignados.</p>;
  return (
    <ol className={estilos.lista}>
      {cursos.map((c) => (
        <li key={c.curso_id} className={estilos.fila}>
          <div className={estilos.detalle}>
            <div className={estilos.encabezadoFila}>
              <span className={estilos.nombre}>
                {c.titulo}
                {c.alto_riesgo ? (
                  <>
                    {' '}
                    <Etiqueta tono="advertencia">Alto riesgo</Etiqueta>
                  </>
                ) : null}
              </span>
              <span className={estilos.cifra}>
                {numero(c.cumplen)} de {numero(c.asignados)}
              </span>
            </div>
            <BarraProgreso valor={c.porcentaje ?? 0} etiqueta={`Cumplimiento de ${c.titulo}`} />
          </div>
        </li>
      ))}
    </ol>
  );
}
