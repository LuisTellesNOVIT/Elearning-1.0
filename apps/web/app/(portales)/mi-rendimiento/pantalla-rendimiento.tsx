'use client';
/**
 * Mi rendimiento (HU-T10, #88; P-134 #255): avance general, promedio de notas, horas del año,
 * certificados vigentes y por vencer, evolución de las últimas 5 notas con la línea de la nota
 * mínima, notas por curso y horas por mes de los últimos 6 meses. Solo datos propios del año en curso
 * (hora de Lima). Del prototipo quedan fuera las competencias, las comparaciones con la planta, el
 * top 10 %, «#3 en tu planta», la puntualidad y las variaciones mensuales; insignias y nivel van en
 * Logros. Cada indicador abre su detalle con los datos que lo sustentan (NOVIT, 20/12/2026).
 */
import { Alerta, Cargando, Etiqueta, Icono, type NombreIcono, Silueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { fechaLima, tonoEstado } from '../../../lib/cursos';
import { conDecimal, miRendimiento, type Rendimiento } from '../../../lib/logros';
import { DetalleIndicador, type Indicador } from './detalle-indicador';
import estilos from './rendimiento.module.css';

export function PantallaRendimiento() {
  return (
    <PortalConSesion portal="trabajador" titulo="Mi rendimiento">
      {() => <MiRendimiento />}
    </PortalConSesion>
  );
}

function MiRendimiento() {
  const [datos, setDatos] = useState<Rendimiento | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<Indicador | null>(null);

  useEffect(() => {
    let vigente = true;
    void miRendimiento().then((r) => {
      if (!vigente) return;
      if (r.ok) setDatos(r.datos);
      else setError(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, []);

  if (error) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando tu rendimiento…" className={estilos.carga}>
        <Silueta forma="tarjeta" alto={150} />
        <span className={estilos.indicadores}>
          {[0, 1, 2, 3].map((i) => (
            <Silueta key={i} forma="tarjeta" alto={110} />
          ))}
        </span>
        <Silueta forma="tarjeta" alto={240} />
      </Cargando>
    );
  }

  const avance = datos.avance_general ?? 0;
  const circunferencia = 2 * Math.PI * 56;

  return (
    <div className={estilos.pantalla}>
      <section className={estilos.cabecera} aria-labelledby="titulo-rendimiento">
        <div className={estilos.anillo}>
          <svg width="132" height="132" viewBox="0 0 132 132" aria-hidden="true">
            <circle
              cx="66"
              cy="66"
              r="56"
              fill="none"
              className={estilos.anilloPista}
              strokeWidth="13"
            />
            <circle
              cx="66"
              cy="66"
              r="56"
              fill="none"
              className={estilos.anilloValor}
              strokeWidth="13"
              strokeLinecap="round"
              strokeDasharray={`${String((avance / 100) * circunferencia)} ${String(circunferencia)}`}
              transform="rotate(-90 66 66)"
            />
          </svg>
          <div className={estilos.anilloTexto}>
            <span className={estilos.anilloValorTexto} data-prueba="avance-general">
              {datos.avance_general === null ? '—' : `${String(datos.avance_general)}%`}
            </span>
            <span className={estilos.anilloEtiqueta}>avance</span>
          </div>
        </div>
        <div className={estilos.cabeceraTexto}>
          <p className={estilos.antetitulo}>Mi rendimiento · {datos.anio}</p>
          <h2 id="titulo-rendimiento" className={estilos.cabeceraTitulo}>
            {datos.avance_general === null
              ? 'Aún no tienes cursos en curso'
              : `Llevas ${String(datos.avance_general)} % de tus lecciones completadas`}
          </h2>
          <p className={estilos.cabeceraDetalle}>
            Lecciones completadas de los cursos que tienes asignados. Tus insignias y tu nivel están
            en <Link href="/logros">Logros</Link>.
          </p>
        </div>
      </section>

      <ul className={estilos.indicadores} aria-label="Indicadores del año">
        <li>
          <button
            type="button"
            className={estilos.indicador}
            aria-haspopup="dialog"
            onClick={() => {
              setAbierto('avance');
            }}
          >
            <span className={estilos.indicadorEtiqueta}>
              <IconoIndicador nombre="rendimiento" />
              Avance general
            </span>
            <span className={estilos.indicadorValor} data-indicador="avance">
              {datos.avance_general === null ? '—' : `${String(datos.avance_general)} %`}
            </span>
            <span className={estilos.verDetalle} aria-hidden="true">
              Ver detalle
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className={estilos.indicador}
            aria-haspopup="dialog"
            onClick={() => {
              setAbierto('promedio');
            }}
          >
            <span className={estilos.indicadorEtiqueta}>
              <IconoIndicador nombre="calificaciones" />
              Promedio de notas
            </span>
            <span className={estilos.indicadorValor} data-indicador="promedio">
              {datos.promedio_notas === null ? '—' : conDecimal(datos.promedio_notas)}
              <span className={estilos.unidad}> de 20</span>
            </span>
            <span className={estilos.indicadorDetalle}>
              {datos.evaluaciones_del_anio === 1
                ? '1 evaluación este año'
                : `${String(datos.evaluaciones_del_anio)} evaluaciones este año`}
            </span>
            <span className={estilos.verDetalle} aria-hidden="true">
              Ver detalle
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className={estilos.indicador}
            aria-haspopup="dialog"
            onClick={() => {
              setAbierto('horas');
            }}
          >
            <span className={estilos.indicadorEtiqueta}>
              <IconoIndicador nombre="reloj" />
              Horas del año
            </span>
            <span className={estilos.indicadorValor} data-indicador="horas">
              {conDecimal(datos.horas_anio)}
              <span className={estilos.unidad}> h</span>
            </span>
            <span className={estilos.verDetalle} aria-hidden="true">
              Ver detalle
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className={estilos.indicador}
            aria-haspopup="dialog"
            onClick={() => {
              setAbierto('certificados');
            }}
          >
            <span className={estilos.indicadorEtiqueta}>
              <IconoIndicador nombre="certificados" />
              Certificados
            </span>
            <span className={estilos.indicadorValor} data-indicador="certificados">
              {datos.certificados.vigentes}
              <span className={estilos.unidad}> vigentes</span>
            </span>
            <span className={estilos.indicadorDetalle}>
              {datos.certificados.por_vencer === 1
                ? '1 por vencer'
                : `${String(datos.certificados.por_vencer)} por vencer`}
            </span>
            <span className={estilos.verDetalle} aria-hidden="true">
              Ver detalle
            </span>
          </button>
        </li>
      </ul>

      {abierto === null ? null : (
        <DetalleIndicador
          indicador={abierto}
          datos={datos}
          onCerrar={() => {
            setAbierto(null);
          }}
        />
      )}

      <div className={estilos.columnas}>
        <section className={estilos.panel} aria-labelledby="titulo-evolucion">
          <h2 id="titulo-evolucion" className={estilos.panelTitulo}>
            Evolución de mis notas
          </h2>
          <Evolucion datos={datos} />
        </section>
        <section className={estilos.panel} aria-labelledby="titulo-horas">
          <h2 id="titulo-horas" className={estilos.panelTitulo}>
            Horas por mes
          </h2>
          <ul className={estilos.barras} aria-label="Horas por mes de los últimos 6 meses">
            {datos.horas_por_mes.map((h) => {
              const maximo = Math.max(1, ...datos.horas_por_mes.map((x) => x.horas));
              return (
                <li key={h.mes} className={estilos.barraMes}>
                  <span className={estilos.barraValor}>{conDecimal(h.horas)} h</span>
                  <span
                    className={estilos.barra}
                    style={{ height: `${String(Math.max(3, (h.horas / maximo) * 100))}%` }}
                    aria-hidden="true"
                  />
                  <span className={estilos.barraEtiqueta}>{h.etiqueta}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className={estilos.panel} aria-labelledby="titulo-notas">
        <h2 id="titulo-notas" className={estilos.panelTitulo}>
          Notas por curso
        </h2>
        {datos.notas_por_curso.length === 0 ? (
          <p className={estilos.vacio}>
            Aún no tienes cursos. Revisa el <Link href="/catalogo">catálogo</Link>.
          </p>
        ) : (
          <div
            className={estilos.tablaContenedor}
            role="region"
            aria-labelledby="titulo-notas"
            tabIndex={0}
          >
            <table className={`fs-tabla ${estilos.tabla}`}>
              <thead>
                <tr>
                  <th scope="col">Curso</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Nota</th>
                  <th scope="col">Intentos</th>
                  <th scope="col">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {datos.notas_por_curso.map((n) => (
                  <tr key={n.curso.id} data-curso={n.curso.titulo}>
                    <th scope="row" className={estilos.celdaCurso}>
                      <Link href={`/cursos/${n.curso.id}`}>{n.curso.titulo}</Link>
                    </th>
                    <td data-columna="Estado">
                      <Etiqueta tono={tonoEstado(n.estado.codigo)}>{n.estado.etiqueta}</Etiqueta>
                    </td>
                    <td data-columna="Nota">
                      {n.nota_final === null ? '—' : conDecimal(n.nota_final)}
                    </td>
                    <td data-columna="Intentos">{n.intentos_usados}</td>
                    <td data-columna="Fecha">{n.fecha === null ? '—' : fechaLima(n.fecha)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** Ícono de cada indicador (decorativo), como en el Tablero de la muestra (T-93 #471). */
function IconoIndicador({ nombre }: { nombre: NombreIcono }) {
  return (
    <span className={estilos.indicadorIcono} aria-hidden="true">
      <Icono nombre={nombre} tamano={18} />
    </span>
  );
}

/** Línea de las últimas 5 notas finales con la línea de la nota mínima (P-134). */
function Evolucion({ datos }: { datos: Rendimiento }) {
  const puntos = datos.evolucion;
  if (puntos.length === 0) {
    return (
      <p className={estilos.vacio}>
        Cuando rindas tu primera evaluación final verás aquí tus notas.
      </p>
    );
  }
  const ancho = 520;
  const alto = 200;
  const x = (i: number) => (puntos.length === 1 ? 275 : 50 + (i * 440) / (puntos.length - 1));
  const y = (nota: number) => 170 - (Math.max(0, Math.min(20, nota)) / 20) * 150;
  const linea = puntos.map((p, i) => `${String(x(i))},${String(y(p.nota))}`).join(' ');
  const minima = datos.nota_minima;
  const resumen = puntos
    .map((p) => `${p.curso}: ${conDecimal(p.nota)} el ${fechaLima(p.fecha)}`)
    .join('; ');
  return (
    <>
      <svg
        viewBox={`0 0 ${String(ancho)} ${String(alto)}`}
        className={estilos.grafico}
        role="img"
        aria-label={`Últimas ${String(puntos.length)} notas finales. ${resumen}.${minima === null ? '' : ` Nota mínima ${conDecimal(minima)}.`}`}
      >
        <line x1="40" y1="20" x2="40" y2="170" className={estilos.eje} />
        <line x1="40" y1="170" x2="510" y2="170" className={estilos.eje} />
        <text x="10" y="24" className={estilos.textoEje}>
          20
        </text>
        <text x="10" y="174" className={estilos.textoEje}>
          0
        </text>
        {minima === null ? null : (
          <>
            <line x1="40" y1={y(minima)} x2="510" y2={y(minima)} className={estilos.lineaMinima} />
            <text x="10" y={y(minima) + 4} className={estilos.textoEje}>
              {minima}
            </text>
          </>
        )}
        <polyline points={linea} className={estilos.linea} />
        {puntos.map((p, i) => {
          const aprobada = minima === null || p.nota >= p.nota_minima;
          return (
            <g key={`${p.fecha}-${String(i)}`}>
              <circle
                cx={x(i)}
                cy={y(p.nota)}
                r="4.5"
                className={aprobada ? estilos.puntoAprobado : estilos.puntoBajo}
              />
              <text x={x(i)} y={y(p.nota) - 10} textAnchor="middle" className={estilos.textoNota}>
                {conDecimal(p.nota)}
              </text>
              <text x={x(i)} y="190" textAnchor="middle" className={estilos.textoEje}>
                {fechaLima(p.fecha).slice(0, 5)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className={estilos.leyenda}>
        Promedio del año:{' '}
        <b>{datos.promedio_notas === null ? 'sin notas' : conDecimal(datos.promedio_notas)}</b>
        {minima === null ? null : <> · Línea punteada: nota mínima ({conDecimal(minima)})</>}
      </p>
    </>
  );
}
