'use client';
import { MENSAJES_REPORTE, MUESTRA_PDF, NOTA_CUMPLIMIENTO_LEY, PIE_NOVIT } from '@novit/reglas';
import { Alerta, Boton } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useMarca, useTexto } from '../../../../../components/marca';
import { aplicarMarcaDeSesion, aseguradoraDe, rutaIngresar } from '../../../../../lib/marca';
import { tokenVigente } from '../../../../../lib/sesion';
import {
  ErrorApi,
  fechaLarga,
  nota,
  numero,
  obtenerReporte,
  porcentaje,
  type ReporteAvance,
} from '../../api';
import { TablaPrivacidad } from '../../../comun/aviso-privacidad';
import { recordarDestino } from '../../../../../lib/volver';
import estilos from './imprimible.module.css';

/**
 * Reporte de avance con el formato de «Reporte de Avance - Cliente» (P-100 #198, P-101 #199): marca
 * FeSeguros, RUC, periodo, los 8 indicadores, área, sedes, cursos críticos, los 10 trabajadores con
 * menor cumplimiento, la nota de la Ley 29783 y «Plataforma operada por NOVIT Learning». El mismo
 * diseño que el PDF que genera el servidor (POST /reportes/avance/pdf).
 */
export function PantallaImprimible({
  empresaId = null,
  desdeConsola = false,
}: {
  empresaId?: string | null;
  /** El consolidado que abre el Tablero de la consola (T-69 #410): «Volver» regresa a él. */
  desdeConsola?: boolean;
} = {}) {
  const router = useRouter();
  const [reporte, setReporte] = useState<ReporteAvance | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const montado = { valor: true };
    void (async () => {
      const sesion = await tokenVigente();
      if (sesion === null) {
        recordarDestino();
        router.replace(rutaIngresar());
        return;
      }
      try {
        // La marca llega antes que el reporte: nunca se imprime con la de otra aseguradora.
        const [r] = await Promise.all([
          obtenerReporte(empresaId),
          aplicarMarcaDeSesion(sesion.token),
        ]);
        if (montado.valor) setReporte(r);
      } catch (e) {
        if (!montado.valor) return;
        if (e instanceof ErrorApi && e.estado === 401) {
          recordarDestino();
          router.replace(rutaIngresar());
        } else setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el reporte.');
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, [router, empresaId]);

  return (
    <main id="contenido" className={estilos.pagina}>
      <div className={estilos.barra}>
        {desdeConsola && empresaId === null ? (
          <Link href="/consola/tablero">← Volver al Tablero</Link>
        ) : (
          <Link
            href={
              empresaId === null
                ? '/admin/reportes'
                : `/consola/clientes/${encodeURIComponent(empresaId)}/reportes`
            }
          >
            ← Volver a Reportes
          </Link>
        )}
        <Boton
          disabled={reporte === null}
          onClick={() => {
            window.print();
          }}
        >
          Imprimir / Guardar como PDF
        </Boton>
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      {reporte === null && error === null ? (
        <p role="status" aria-busy="true">
          Cargando el reporte…
        </p>
      ) : null}
      {reporte !== null ? <Documento r={reporte} /> : null}
    </main>
  );
}

function Documento({ r }: { r: ReporteAvance }) {
  const i = r.indicadores;
  const marca = useMarca();
  const tx = useTexto();
  const deSalud = marca.tipo === 'iafas';
  const soloCantidades = r.privacidad?.nivel === 'cantidades';
  const ruc = r.empresa?.ruc ?? null;
  const sedes = r.por_sede.map((s) => s.nombre);
  const muestra = r.trabajadores.slice(0, MUESTRA_PDF);
  const kpis: [string, string, string][] = [
    [
      'Cumplimiento general',
      porcentaje(i.cumplimiento.porcentaje),
      `${numero(i.cumplimiento.cumplen)} de ${numero(i.cumplimiento.asignados)} cursos obligatorios`,
    ],
    [
      tx('Trabajadores al día'),
      numero(i.trabajadores.al_dia),
      `de ${numero(i.trabajadores.trabajadores)}`,
    ],
    ['Con cursos vencidos', numero(i.con_cursos_vencidos), 'requieren acción'],
    ['Cert. por vencer', numero(i.vencimientos.por_vencer), 'próximos 30 días'],
    [
      'Horas de capacitación',
      `${numero(i.horas.total)} h`,
      i.horas.por_trabajador === null
        ? tx('sin trabajadores activos')
        : tx(`${numero(i.horas.por_trabajador)} h por trabajador`),
    ],
    ['Nota promedio', nota(i.nota_promedio), 'promedio de calificaciones'],
    [
      'Cursos activos',
      numero(i.cursos_activos.total),
      `${numero(i.cursos_activos.obligatorios)} obligatorios`,
    ],
    ['Certificados vigentes', numero(i.certificados_vigentes), 'verificables por QR'],
  ];

  return (
    <article className={estilos.documento} aria-labelledby="titulo-reporte">
      <header className={estilos.encabezado}>
        {/* eslint-disable-next-line @next/next/no-img-element -- se imprime tal cual */}
        <img
          src={
            deSalud
              ? (aseguradoraDe(marca).logo_url ?? '/marca/feseguros-logo.png')
              : '/marca/feseguros-logo.png'
          }
          alt={marca.nombre}
          className={estilos.logo}
        />
        <span className={estilos.escuela}>{marca.nombrePortal}</span>
      </header>

      <div className={estilos.banda}>
        <div className={estilos.bandaTexto}>
          <p className={estilos.antetitulo}>Reporte de avance de capacitación</p>
          <h1 id="titulo-reporte" className={estilos.empresa}>
            {r.empresa?.razon_social ?? 'Consolidado'}
          </h1>
          <p className={estilos.linea}>
            Periodo: {fechaLarga(r.periodo.desde)} – {fechaLarga(r.periodo.hasta)} · Emitido:{' '}
            {fechaLarga(r.fecha_corte)}
            {ruc ? ` · RUC ${ruc}` : ''}
          </p>
        </div>
        <div className={estilos.bandaCifras}>
          <p>
            <strong className={estilos.cifraGrande}>{numero(i.trabajadores.trabajadores)}</strong>{' '}
            {tx('trabajadores')}
          </p>
          <p>
            <strong>
              {sedes.length} {tx(sedes.length === 1 ? 'sede' : 'sedes')}
            </strong>
            <span className={estilos.nombresSedes}>{sedes.slice(0, 4).join(' · ')}</span>
          </p>
        </div>
      </div>

      <section aria-labelledby="s1">
        <h2 id="s1" className={estilos.seccion}>
          1. Indicadores clave (KPIs)
        </h2>
        <ul className={estilos.kpis}>
          {kpis.map(([titulo, valor, detalle], n) => (
            <li
              key={titulo}
              className={n === 0 ? `${estilos.kpi} ${estilos.kpiPrimero}` : estilos.kpi}
            >
              <span className={estilos.kpiTitulo}>{tx(titulo)}</span>
              <span className={estilos.kpiValor}>{valor}</span>
              <span className={estilos.kpiNota}>{tx(detalle)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="s2">
        <h2 id="s2" className={estilos.seccion}>
          2. Cumplimiento por área
        </h2>
        <Tabla
          columnas={['Área', tx('Trabajadores'), 'Cumplimiento', 'Vencidos', 'Nota prom.']}
          filas={r.por_area.map((a) => [
            a.nombre,
            numero(a.trabajadores),
            porcentaje(a.porcentaje),
            numero(a.vencidos),
            nota(a.nota_promedio),
          ])}
        />
      </section>

      <section aria-labelledby="s3">
        <h2 id="s3" className={estilos.seccion}>
          {tx('3. Ranking de sedes')}
        </h2>
        <Tabla
          columnas={['#', tx('Sede'), tx('Trabajadores'), 'Cumplimiento', 'Nota prom.']}
          filas={r.por_sede.map((s, n) => [
            String(n + 1),
            s.nombre,
            numero(s.trabajadores),
            porcentaje(s.porcentaje),
            nota(s.nota_promedio),
          ])}
        />
      </section>

      <section aria-labelledby="s4">
        <h2 id="s4" className={estilos.seccion}>
          {soloCantidades ? '4. Cursos de salud' : '4. Cursos más críticos'}
        </h2>
        {r.privacidad ? <TablaPrivacidad datos={r.privacidad} /> : null}
        {soloCantidades ? null : (
          <Tabla
            columnas={['Curso', 'Inscritos', 'Completado', 'Nota']}
            filas={r.cursos_criticos.map((c) => [
              c.titulo,
              numero(c.inscritos),
              porcentaje(c.porcentaje),
              nota(c.nota_promedio),
            ])}
          />
        )}
      </section>

      <section aria-labelledby="s5">
        <h2 id="s5" className={estilos.seccion}>
          {tx('5. Detalle por trabajador (muestra)')}
        </h2>
        <Tabla
          columnas={[tx('Trabajador'), 'Cargo', tx('Sede'), 'Avance', 'Venc.', 'Nota', 'Estado']}
          filas={muestra.map((t) => [
            t.nombre,
            t.cargo ?? '—',
            t.sede ?? tx('Sin sede'),
            `${t.avance.cumplen}/${t.avance.asignados} · ${porcentaje(t.avance.porcentaje)}`,
            t.por_vencer === null ? '—' : String(t.por_vencer),
            nota(t.nota_promedio),
            t.estado.etiqueta,
          ])}
        />
        <p className={estilos.muestra}>{tx(MENSAJES_REPORTE.muestra(r.trabajadores.length))}</p>
      </section>

      {/* La Ley 29783 y SUNAFIL son de seguridad en el trabajo: no aplican a un plan de salud. */}
      {deSalud ? null : (
        <aside className={estilos.ley}>
          <strong>Nota de cumplimiento.</strong> {NOTA_CUMPLIMIENTO_LEY}
        </aside>
      )}

      <footer className={estilos.pie}>
        <div>
          <p>Documento generado automáticamente por NOVIT Learning · Confidencial</p>
          {deSalud ? null : (
            <p>{tx('Válido como evidencia para el Sistema de Gestión SST · SUNAFIL')}</p>
          )}
        </div>
        <div className={estilos.pieDerecha}>
          <p>
            {marca.nombre} · {marca.nombrePortal}
          </p>
          <p>
            <strong>{PIE_NOVIT}</strong>
          </p>
        </div>
      </footer>
    </article>
  );
}

function Tabla({ columnas, filas }: { columnas: string[]; filas: string[][] }) {
  const tx = useTexto();
  if (filas.length === 0)
    return <p className={estilos.vacio}>Sin cursos obligatorios asignados.</p>;
  return (
    <div className={estilos.desplazable}>
      <table className={estilos.tabla}>
        <thead>
          <tr>
            {columnas.map((c) => (
              <th key={c} scope="col">
                {tx(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, n) => (
            <tr key={n}>
              {f.map((celda, k) => (
                <td key={k}>{celda}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
