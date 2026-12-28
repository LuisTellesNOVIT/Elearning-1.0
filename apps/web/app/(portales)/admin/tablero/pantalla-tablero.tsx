'use client';
import {
  Alerta,
  BarraProgreso,
  Cargando,
  Etiqueta,
  Icono,
  type NombreIcono,
  Silueta,
  TablaAdaptable,
  Tarjeta,
  Ventana,
} from '@novit/ui';
import Link from 'next/link';
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  type CursoCritico,
  type EmpresaTablero,
  ErrorApi,
  fechaCorta,
  numero,
  obtenerTablero,
  porcentaje,
  type SedeTablero,
  type Tablero,
} from './api';
import { RUTA_IMPRIMIBLE_CONSOLIDADO, rutaImprimible } from '../../../admin/reportes/api';
import { CabeceraPantalla } from '../../../admin/comun/cabecera-pantalla';
import { ConEncabezado } from '../../../admin/comun/con-encabezado';
import { type Cifra, DetalleCifra, parte, TITULOS, VerDetalle } from './detalle-cifra';
import { useMarca, useTexto } from '../../../../components/marca';
import { AvisoPrivacidad } from '../../../admin/comun/aviso-privacidad';
import estilos from './tablero.module.css';

/**
 * Portal de administración › Tablero (HU-A01, #71; DF §5.1). Muestra solo los indicadores de
 * RN-REP-04: cumplimiento, trabajadores al día, vencidos y por vencer, avance por sede y cursos
 * críticos. El admin de empresa ve su empresa y el supervisor su sede (RN-SEG-08). «⬇ PDF» abre la
 * vista imprimible del reporte de avance (HU-A10 #74, P-101 #199, CP-REP-07).
 *
 * En la consola (T-69 #410, decisión de NOVIT en #45) es la pantalla de entrada: sin `empresaId`
 * muestra el consolidado del alcance del superadmin o del admin de aseguradora, con la tabla de
 * cumplimiento por empresa y «⬇ PDF» a la vista imprimible «Consolidado».
 */
export function PantallaTablero({
  empresaId = null,
  portal = empresaId === null ? 'admin' : 'consola',
  encabezado = null,
}: {
  /** Empresa que abre la consola de clientes (HU-S01, P-99 #197); null en el portal admin. */
  empresaId?: string | null;
  /** Portal del marco; la consola sin empresa es el consolidado (T-69 #410). */
  portal?: 'admin' | 'consola';
  /** Encabezado del cliente en la consola (T-95 #473); null en el portal admin. */
  encabezado?: ReactNode;
} = {}) {
  return (
    <PortalConSesion portal={portal} titulo="Tablero de control">
      {() => (
        <ConEncabezado encabezado={encabezado}>
          <ContenidoTablero empresaId={empresaId} portal={portal} />
        </ConEncabezado>
      )}
    </PortalConSesion>
  );
}

function ContenidoTablero({
  empresaId,
  portal,
}: {
  empresaId: string | null;
  portal: 'admin' | 'consola';
}) {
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
      <Cargando texto="Cargando indicadores…" className={estilos.cargando}>
        <span className={estilos.siluetaKpis}>
          {[0, 1, 2, 3].map((i) => (
            <Silueta key={i} forma="tarjeta" alto={120} />
          ))}
        </span>
        <span className={estilos.siluetaPaneles}>
          <Silueta forma="tarjeta" alto={220} />
          <Silueta forma="tarjeta" alto={220} />
        </span>
      </Cargando>
    );
  }
  return <Indicadores tablero={tablero} empresaId={empresaId} portal={portal} />;
}

function alcanceTexto(t: Tablero, tx: (texto: string) => string): string {
  const empresa =
    t.empresa?.razon_social ?? tx(t.alcance === 'todo' ? 'todas las empresas' : 'tus empresas');
  if (t.alcance === 'sede') {
    const sedes = t.por_sede.map((s) => s.nombre).join(', ');
    return sedes === '' ? `${tx('tu sede')} de ${empresa}` : `${sedes} · ${empresa}`;
  }
  return empresa;
}

function Indicadores({
  tablero: t,
  empresaId,
  portal,
}: {
  tablero: Tablero;
  empresaId: string | null;
  portal: 'admin' | 'consola';
}) {
  const tx = useTexto();
  const empresaCliente = useMarca().empresaCliente === true;
  const [abierta, setAbierta] = useState<Cifra | null>(null);
  const ver = (cifra: Cifra) => () => {
    setAbierta(cifra);
  };
  const sinAsignados = t.cumplimiento.asignados === 0;
  const consolidado = portal === 'consola' && empresaId === null;
  return (
    <div className={estilos.pantalla}>
      <CabeceraPantalla
        descripcion={
          <p className={estilos.intro}>
            Visión centralizada del avance de capacitación de <strong>{alcanceTexto(t, tx)}</strong>
            , con indicadores al {fechaCorta(t.fecha_corte)}.
          </p>
        }
        acciones={
          <Link
            className="fs-boton fs-boton--primario"
            href={consolidado ? RUTA_IMPRIMIBLE_CONSOLIDADO : rutaImprimible(empresaId)}
          >
            <Icono nombre="bajar" />
            PDF
          </Link>
        }
      />

      {sinAsignados ? (
        <Alerta tono="info">
          {tx('Aún no hay cursos obligatorios asignados a trabajadores activos.')}
        </Alerta>
      ) : null}

      <section aria-labelledby="titulo-usuarios" className={estilos.grupo}>
        <h2 id="titulo-usuarios" className={estilos.grupoTitulo}>
          Usuarios de la plataforma
        </h2>
        <ul className={`fs-indicadores ${estilos.kpis}`}>
          <Indicador
            icono="comunidades"
            tono="info"
            titulo="Usuarios activos"
            valor={t.usuarios.activos}
            nota={`${numero(t.usuarios.con_cuenta)} ya activaron su cuenta`}
            alVer={ver('usuarios')}
          />
          <Indicador
            icono="reloj"
            tono="exito"
            titulo="Entraron en 30 días"
            valor={t.usuarios.ingreso_30d}
            nota={`${porcentaje(parte(t.usuarios.ingreso_30d, t.usuarios.activos))} de los activos · ${numero(t.usuarios.ingreso_7d)} en los últimos 7 días`}
            alVer={ver('ingresos')}
          />
          <Indicador
            icono="celular"
            tono="advertencia"
            titulo="Por activar su cuenta"
            valor={t.usuarios.por_activar}
            nota="aún no crean su PIN o contraseña"
            alVer={ver('por_activar')}
          />
          <Indicador
            icono="certificados"
            tono="info"
            titulo="Aprobados este mes"
            valor={t.aprobaciones.mes}
            nota={`cursos · ${numero(t.aprobaciones.mes_anterior)} el mes pasado · ${numero(t.aprobaciones.horas_mes)} h de curso`}
          />
        </ul>
      </section>

      <section aria-labelledby="titulo-indicadores" className={estilos.grupo}>
        <h2 id="titulo-indicadores" className={estilos.grupoTitulo}>
          Cumplimiento de cursos obligatorios
        </h2>
        {/*
          Fila de 4 indicadores de la muestra aprobada (T-94 #472): el primero destacado con el
          anillo del cumplimiento. En cada uno el primer <span> es el nombre y el segundo la cifra
          (los e2e los leen así); los íconos son SVG decorativos.
        */}
        <ul className={`fs-indicadores fs-indicadores--destacado ${estilos.kpis}`}>
          <li className={`fs-indicador fs-indicador--destacado ${estilos.kpi}`}>
            <div className={estilos.kpiCuerpo}>
              <span className={estilos.kpiTitulo}>Cumplimiento general</span>
              <span
                className={estilos.anillo}
                style={
                  {
                    '--anillo-valor': `${Math.min(100, Math.max(0, t.cumplimiento.porcentaje ?? 0))}%`,
                  } as CSSProperties
                }
              >
                {porcentaje(t.cumplimiento.porcentaje)}
              </span>
              <span className={estilos.kpiNota}>
                {numero(t.cumplimiento.cumplen)} de {numero(t.cumplimiento.asignados)} cursos
                obligatorios al día
              </span>
            </div>
          </li>
          <li className={`fs-indicador ${estilos.kpi}`}>
            <div className={estilos.kpiCuerpo}>
              <p className={estilos.kpiEtiqueta}>
                <i className="fs-indicador__icono fs-indicador__icono--exito">
                  <Icono nombre="check" />
                </i>
                <span className={estilos.kpiTitulo}>{tx('Trabajadores al día')}</span>
              </p>
              <span className={estilos.kpiValor}>{numero(t.trabajadores.al_dia)}</span>
              <span className={estilos.kpiNota}>
                de {numero(t.trabajadores.trabajadores)} con cursos obligatorios
              </span>
              {t.trabajadores.trabajadores > 0 ? (
                <BarraProgreso
                  valor={Math.round((t.trabajadores.al_dia / t.trabajadores.trabajadores) * 100)}
                  etiqueta={tx('Trabajadores al día')}
                  tono="exito"
                  mostrarValor={false}
                />
              ) : null}
            </div>
            <VerDetalle de={tx('Trabajadores al día')} alVer={ver('al_dia')} />
          </li>
          <li className={`fs-indicador ${estilos.kpi}`}>
            <div className={estilos.kpiCuerpo}>
              <p className={estilos.kpiEtiqueta}>
                <i className="fs-indicador__icono fs-indicador__icono--error">
                  <Icono nombre="alerta" />
                </i>
                <span className={estilos.kpiTitulo}>Cursos vencidos</span>
              </p>
              <span className={`${estilos.kpiValor} ${estilos.kpiPeligro}`}>
                {numero(t.vencimientos.vencidos)}
              </span>
              <span className={estilos.kpiNota}>requieren acción</span>
            </div>
            <VerDetalle de="Cursos vencidos" alVer={ver('vencidos')} />
          </li>
          <li className={`fs-indicador ${estilos.kpi}`}>
            <div className={estilos.kpiCuerpo}>
              <p className={estilos.kpiEtiqueta}>
                <i className="fs-indicador__icono fs-indicador__icono--advertencia">
                  <Icono nombre="reloj" />
                </i>
                <span className={estilos.kpiTitulo}>Por vencer</span>
              </p>
              <span className={`${estilos.kpiValor} ${estilos.kpiAdvertencia}`}>
                {numero(t.vencimientos.por_vencer)}
              </span>
              <span className={estilos.kpiNota}>certificados por renovar</span>
            </div>
            <VerDetalle de="Por vencer" alVer={ver('por_vencer')} />
          </li>
        </ul>
      </section>

      <Ventana
        abierta={abierta !== null}
        titulo={abierta === null ? 'Detalle' : tx(TITULOS[abierta])}
        alCerrar={() => {
          setAbierta(null);
        }}
      >
        {abierta === null ? null : <DetalleCifra cifra={abierta} tablero={t} />}
      </Ventana>

      {consolidado ? <TablaEmpresas empresas={t.por_empresa} /> : null}

      <div className={estilos.paneles}>
        <Tarjeta titulo={tx('Avance por sede')} variante="panel">
          <p className={estilos.ayuda}>
            {tx('Cumplimiento de los cursos obligatorios en cada sede')}
          </p>
          <ListaSedes sedes={t.por_sede} consolidado={t.empresa === null} />
        </Tarjeta>
        {empresaCliente ? (
          <AvisoPrivacidad />
        ) : (
          <Tarjeta titulo="Cursos críticos" variante="panel">
            <p className={estilos.ayuda}>
              Los 5 cursos obligatorios con menor cumplimiento; ante empate, primero los de alto
              riesgo
            </p>
            <ListaCursos cursos={t.cursos_criticos} />
          </Tarjeta>
        )}
      </div>

      <details className={estilos.formulas}>
        <summary>¿Cómo se calculan los indicadores?</summary>
        <ul>
          <li>
            <strong>Usuarios activos:</strong>
            {tx(
              ' los que no están dados de baja, igual que en Clientes. Incluye a los que aún no activan su cuenta y a los bloqueados.',
            )}
          </li>
          <li>
            <strong>Entraron en 30 días:</strong> usuarios activos cuyo último ingreso fue en los
            últimos 30 días.
          </li>
          <li>
            <strong>Aprobados este mes:</strong> certificados emitidos en el mes, sin los revocados,
            y las horas de esos cursos.
          </li>
          <li>
            <strong>Cumplimiento general:</strong> cursos obligatorios con certificado vigente o por
            vencer ÷ cursos obligatorios asignados a {tx('trabajadores')} activos × 100. Se cuenta
            una vez por {tx('trabajador')} y curso, aunque tenga la recertificación en curso.
          </li>
          <li>
            <strong>{tx('Trabajadores al día')}:</strong> sin cursos obligatorios vencidos o
            desaprobados y sin fechas límite pasadas sin aprobar.
          </li>
          <li>
            <strong>Cursos vencidos y por vencer:</strong> {tx('trabajadores')} y cursos cuyo
            certificado más reciente está vencido o por vencer.
          </li>
          <li>
            <strong>{tx('Avance por sede y cursos críticos')}:</strong> el mismo cumplimiento,
            agrupado por
            {tx('la sede del trabajador')} o por curso.
          </li>
        </ul>
      </details>
    </div>
  );
}

function Indicador({
  icono,
  tono,
  titulo,
  valor,
  nota,
  alVer,
}: {
  icono: NombreIcono;
  tono: 'info' | 'exito' | 'advertencia';
  titulo: string;
  valor: number;
  nota: string;
  alVer?: () => void;
}) {
  return (
    <li className={`fs-indicador ${estilos.kpi}`}>
      <div className={estilos.kpiCuerpo}>
        <p className={estilos.kpiEtiqueta}>
          <i className={`fs-indicador__icono fs-indicador__icono--${tono}`}>
            <Icono nombre={icono} />
          </i>
          <span className={estilos.kpiTitulo}>{titulo}</span>
        </p>
        <span className={estilos.kpiValor}>{numero(valor)}</span>
        <span className={estilos.kpiNota}>{nota}</span>
      </div>
      {alVer ? <VerDetalle de={titulo} alVer={alVer} /> : null}
    </li>
  );
}

/** Cumplimiento por empresa del consolidado de la consola, con enlace al detalle de cada cliente. */
function TablaEmpresas({ empresas }: { empresas: EmpresaTablero[] }) {
  const tx = useTexto();
  return (
    <Tarjeta titulo={tx('Cumplimiento por empresa')} variante="panel">
      <p className={estilos.ayuda}>
        {tx('Cursos obligatorios al día en cada empresa, de mayor a menor cumplimiento')}
      </p>
      {empresas.length === 0 ? (
        <p className={estilos.vacio}>{tx('Aún no hay empresas en tu alcance.')}</p>
      ) : (
        <TablaAdaptable titulo={tx('Cumplimiento por empresa')} ocultarTitulo>
          <thead>
            <tr>
              <th scope="col">{tx('Empresa')}</th>
              <th scope="col">Usuarios activos</th>
              <th scope="col">Cumplimiento</th>
              <th scope="col">Cursos al día</th>
              <th scope="col">{tx('Trabajadores al día')}</th>
              <th scope="col">Vencidos</th>
              <th scope="col">Por vencer</th>
            </tr>
          </thead>
          <tbody>
            {empresas.map((e) => (
              <tr key={e.empresa_id}>
                <td data-columna={tx('Empresa')}>
                  <Link
                    className={estilos.nombreEmpresa}
                    href={`/consola/clientes/${encodeURIComponent(e.empresa_id)}`}
                  >
                    {e.razon_social}
                  </Link>
                </td>
                <td data-columna="Usuarios activos" className={estilos.mono}>
                  {numero(e.usuarios.activos)}
                </td>
                <td data-columna="Cumplimiento">
                  <div className={estilos.celdaBarra}>
                    <span className={estilos.mono}>{porcentaje(e.porcentaje)}</span>
                    {e.porcentaje === null ? null : (
                      <BarraProgreso
                        valor={e.porcentaje}
                        etiqueta={`Cumplimiento de ${e.razon_social}`}
                        mostrarValor={false}
                      />
                    )}
                  </div>
                </td>
                <td data-columna="Cursos al día" className={estilos.mono}>
                  {numero(e.cumplen)} de {numero(e.asignados)}
                </td>
                <td data-columna={tx('Trabajadores al día')} className={estilos.mono}>
                  {numero(e.trabajadores.al_dia)} de {numero(e.trabajadores.trabajadores)}
                </td>
                <td data-columna="Vencidos" className={estilos.mono}>
                  {numero(e.vencimientos.vencidos)}
                </td>
                <td data-columna="Por vencer" className={estilos.mono}>
                  {numero(e.vencimientos.por_vencer)}
                </td>
              </tr>
            ))}
          </tbody>
        </TablaAdaptable>
      )}
    </Tarjeta>
  );
}

/**
 * Color de la barra según el % (solo visual, no es una regla): verde desde 80 %, ámbar bajo 60 % y
 * azul en medio, como en la muestra aprobada (T-94 #472).
 */
function tonoBarra(valor: number | null): 'normal' | 'exito' | 'advertencia' {
  if (valor === null) return 'normal';
  if (valor >= 80) return 'exito';
  if (valor < 60) return 'advertencia';
  return 'normal';
}

function FilaAvance({
  nombre,
  etiqueta,
  valor,
  cumplen,
  asignados,
}: {
  nombre: ReactNode;
  etiqueta: string;
  valor: number | null;
  cumplen: number;
  asignados: number;
}) {
  return (
    <>
      <span className={estilos.nombre}>{nombre}</span>
      <span className={estilos.barra}>
        <BarraProgreso
          valor={valor ?? 0}
          etiqueta={`Cumplimiento de ${etiqueta}`}
          tono={tonoBarra(valor)}
          mostrarValor={false}
        />
      </span>
      <span className={estilos.cifra}>
        <strong>{porcentaje(valor)}</strong>
        <small>
          {numero(cumplen)} de {numero(asignados)}
        </small>
      </span>
    </>
  );
}

function ListaSedes({ sedes, consolidado }: { sedes: SedeTablero[]; consolidado: boolean }) {
  if (sedes.length === 0)
    return <p className={estilos.vacio}>Sin cursos obligatorios asignados.</p>;
  return (
    <ol className={estilos.lista}>
      {sedes.map((s) => {
        const nombre = consolidado && s.empresa !== null ? `${s.nombre} · ${s.empresa}` : s.nombre;
        return (
          <li key={`${s.empresa_id ?? ''}-${s.sede_id ?? 'sin-sede'}`} className={estilos.fila}>
            <FilaAvance
              nombre={nombre}
              etiqueta={nombre}
              valor={s.porcentaje}
              cumplen={s.cumplen}
              asignados={s.asignados}
            />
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
          <FilaAvance
            nombre={
              <>
                {c.titulo}
                {c.alto_riesgo ? (
                  <>
                    {' '}
                    <Etiqueta tono="advertencia">Alto riesgo</Etiqueta>
                  </>
                ) : null}
              </>
            }
            etiqueta={c.titulo}
            valor={c.porcentaje}
            cumplen={c.cumplen}
            asignados={c.asignados}
          />
        </li>
      ))}
    </ol>
  );
}
