'use client';
import { Alerta, BarraProgreso, Cargando, Etiqueta, Silueta, Tarjeta } from '@novit/ui';
import { type ReactNode, useEffect, useState } from 'react';
import {
  ErrorApi,
  mesConAnio,
  mesCorto,
  nota,
  numero,
  obtenerReporteCertificados,
  obtenerReporteCursos,
  porcentaje,
  type ReporteCertificados,
  type ReporteCursos,
} from './api';
import estilos from './reportes.module.css';
import { useTexto } from '../../../components/marca';

/**
 * Pestañas «Por curso» y «Certificados y vencimientos» de Reportes (T-83 #438; P-178 #433, punto 4;
 * P-183 #454), también en la consola por empresa. Cada una pide sus datos al abrirse. Solo lectura.
 */
function Cargar<T>({
  pedir,
  empresaId,
  children,
}: {
  /** Función del módulo api (estable entre renders). */
  pedir: (empresaId: string | null) => Promise<T>;
  empresaId: string | null;
  children: (datos: T) => ReactNode;
}) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let montado = true;
    pedir(empresaId).then(
      (d) => {
        if (montado) setDatos(d);
      },
      (e: unknown) => {
        if (montado) setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el reporte.');
      },
    );
    return () => {
      montado = false;
    };
  }, [pedir, empresaId]);
  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando el reporte…">
        <Silueta forma="bloque" alto={56} />
        <Silueta lineas={3} />
      </Cargando>
    );
  }
  return children(datos);
}

export const PorCurso = ({ empresaId }: { empresaId: string | null }) => (
  <Cargar pedir={obtenerReporteCursos} empresaId={empresaId}>
    {(r) => <TablaCursos reporte={r} />}
  </Cargar>
);

export const CertificadosYVencimientos = ({ empresaId }: { empresaId: string | null }) => (
  <Cargar pedir={obtenerReporteCertificados} empresaId={empresaId}>
    {(r) => <Certificados reporte={r} />}
  </Cargar>
);

function TablaCursos({ reporte: r }: { reporte: ReporteCursos }) {
  const tx = useTexto();
  return (
    <Tarjeta titulo={`Avance y aprobación por curso (${numero(r.cursos.length)})`}>
      <p className={estilos.ayuda}>
        {tx(
          'Avance: trabajadores con el certificado vigente entre los que tienen el curso como obligatorio. Aprobación: evaluaciones con nota aprobatoria entre las rendidas.',
        )}
      </p>
      {r.cursos.length === 0 ? (
        <p className={estilos.vacio}>{tx('Sin cursos con trabajadores matriculados.')}</p>
      ) : (
        <table className={`fs-tabla ${estilos.tabla ?? ''} ${estilos.tablaCursos ?? ''}`}>
          <thead>
            <tr>
              <th scope="col">Curso</th>
              <th scope="col">Inscritos</th>
              <th scope="col">Avance</th>
              <th scope="col">Aprobación</th>
              <th scope="col">Nota promedio</th>
            </tr>
          </thead>
          <tbody>
            {r.cursos.map((c) => (
              <tr key={c.curso_id}>
                <th scope="row">
                  <span className={estilos.nombre}>{c.titulo}</span>{' '}
                  {c.obligatorio ? null : <Etiqueta tono="neutro">Opcional</Etiqueta>}{' '}
                  {c.alto_riesgo ? <Etiqueta tono="advertencia">Alto riesgo</Etiqueta> : null}
                </th>
                <td data-columna="Inscritos">{numero(c.inscritos)}</td>
                <td data-columna="Avance">
                  {c.avance.porcentaje === null ? (
                    '—'
                  ) : (
                    <div className={estilos.avanceCurso}>
                      <span>
                        {numero(c.avance.cumplen)}/{numero(c.avance.asignados)} ·{' '}
                        {porcentaje(c.avance.porcentaje)}
                      </span>
                      <BarraProgreso
                        valor={c.avance.porcentaje}
                        etiqueta={`Avance de ${c.titulo}`}
                        mostrarValor={false}
                      />
                    </div>
                  )}
                </td>
                <td data-columna="Aprobación">{porcentaje(c.aprobacion_pct)}</td>
                <td data-columna="Nota promedio">{nota(c.nota_promedio)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Tarjeta>
  );
}

const certificados = (n: number): string =>
  `${numero(n)} ${n === 1 ? 'certificado' : 'certificados'}`;

function Certificados({ reporte: r }: { reporte: ReporteCertificados }) {
  const tx = useTexto();
  const maximo = Math.max(1, ...r.por_mes.map((m) => m.cantidad));
  const ultimo = r.por_mes.at(-1)?.mes ?? '';
  return (
    <div className={estilos.panel}>
      <Tarjeta titulo="Certificados emitidos y vencimientos">
        <ul className={estilos.resumenCertificados}>
          <li className={estilos.vigentes}>
            <strong>{numero(r.vigentes)}</strong> <span>Vigentes</span>
            <small>incluye los por vencer</small>
          </li>
          <li className={estilos.porVencer}>
            <strong>{numero(r.por_vencer)}</strong> <span>Por vencer</span>
            <small>{tx('en el plazo de alerta de la empresa')}</small>
          </li>
          <li className={estilos.vencidos}>
            <strong>{numero(r.vencidos)}</strong> <span>Vencidos</span>
            <small>requieren recertificación</small>
          </li>
        </ul>
      </Tarjeta>
      <Tarjeta titulo="Vencimientos por mes · próximos 12 meses">
        <p className={estilos.ayuda}>
          Recertificación anual: certificados que se deben renovar cada mes.
        </p>
        <ol className={estilos.meses}>
          {r.por_mes.map((m, i) => (
            <li key={m.mes} title={`${mesConAnio(m.mes)}: ${certificados(m.cantidad)}`}>
              <span className={estilos.oculto}>
                {mesConAnio(m.mes)}: {certificados(m.cantidad)}
              </span>
              <span aria-hidden="true" className={estilos.mesValor}>
                {numero(m.cantidad)}
              </span>
              <span aria-hidden="true" className={estilos.mesPista}>
                <span
                  className={estilos.mesBarra}
                  style={{ height: `${String((m.cantidad / maximo) * 100)}%` }}
                />
              </span>
              <span aria-hidden="true" className={estilos.mesNombre}>
                {mesCorto(m.mes)}
                <br />
                {i === 0 || m.mes.endsWith('-01') ? `’${m.mes.slice(2, 4)}` : '\u00a0'}
              </span>
            </li>
          ))}
        </ol>
        {r.despues > 0 ? (
          <p className={estilos.vacio}>
            {certificados(r.despues)} {r.despues === 1 ? 'vence' : 'vencen'} después de{' '}
            {mesConAnio(ultimo)}.
          </p>
        ) : null}
      </Tarjeta>
    </div>
  );
}
