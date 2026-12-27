'use client';
import { Alerta, Boton, Cargando, Silueta } from '@novit/ui';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import {
  type Categoria,
  type Encuesta,
  ErrorApi,
  type ExportacionInforme,
  listarCategorias,
  obtenerEncuesta,
  obtenerExportacion,
  obtenerResultados,
  pedirInforme,
  type Resultados,
} from './api';
import { Configuracion } from './configuracion';
import { Dashboard } from './dashboard';
import { VistaCelular } from './escala';
import estilos from './encuestas.module.css';
import { useMarca, useTexto } from '../../../components/marca';

/**
 * Portal de administración › Encuestas (HU-A11, #82; prototipo «Encuestas de satisfacción»):
 * dashboard con NPS, satisfacción y promedio por categoría (RN-ENC-09 a RN-ENC-11), configuración
 * de preguntas y envíos (RN-ENC-01 a RN-ENC-04, RN-ENC-07, RN-ENC-12), informe PDF (RN-REP-01) y
 * «Enviar por WhatsApp» desde el WhatsApp del propio admin (P-116, #215).
 */
export function PantallaEncuestas({
  empresaId = null,
  encabezado = null,
}: {
  /**
   * Empresa que abre la consola de clientes (T-70 #411, decisión de #45): solo resultados e
   * «⬇ Informe PDF» de esa empresa, sin «Configuración» ni «Enviar por WhatsApp». Los comentarios
   * los oculta la API al admin de aseguradora (RN-ENC-11, decisión #58). null en el portal admin.
   */
  empresaId?: string | null;
  /** Encabezado de la consola (volver al cliente y su razón social). */
  encabezado?: ReactNode;
} = {}) {
  return (
    <PortalConSesion portal={empresaId === null ? 'admin' : 'consola'} titulo="Encuestas">
      {(perfil) => (
        <ContenidoEncuestas perfil={perfil} empresaId={empresaId} encabezado={encabezado} />
      )}
    </PortalConSesion>
  );
}

type Pestana = 'dashboard' | 'configuracion';

interface EstadoInforme {
  exportacion: ExportacionInforme | null;
  error: string | null;
}

function ContenidoEncuestas({
  perfil,
  empresaId,
  encabezado,
}: {
  perfil: Perfil;
  empresaId: string | null;
  encabezado: ReactNode;
}) {
  const enConsola = empresaId !== null;
  const puedeVer = perfil.permisos.includes('encuesta.ver_resultados');
  const puedeConfigurar = !enConsola && perfil.permisos.includes('encuesta.configurar');
  const [pestana, setPestana] = useState<Pestana>(puedeVer ? 'dashboard' : 'configuracion');
  const [resultados, setResultados] = useState<Resultados | null>(null);
  const [encuesta, setEncuesta] = useState<Encuesta | null>(null);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [informe, setInforme] = useState<EstadoInforme | null>(null);
  const [previa, setPrevia] = useState(false);

  useEffect(() => {
    const montado = { valor: true };
    const fallo = (e: unknown, texto: string) => {
      if (montado.valor) setError(e instanceof ErrorApi ? e.message : texto);
    };
    if (puedeVer) {
      obtenerResultados(empresaId).then(
        (r) => {
          if (montado.valor) setResultados(r);
        },
        (e: unknown) => {
          fallo(e, 'No pudimos cargar los resultados de la encuesta.');
        },
      );
    }
    if (puedeConfigurar) {
      Promise.all([obtenerEncuesta(), listarCategorias()]).then(
        ([e, c]) => {
          if (!montado.valor) return;
          setEncuesta(e);
          setCategorias(c.datos);
        },
        (e: unknown) => {
          fallo(e, 'No pudimos cargar la configuración de la encuesta.');
        },
      );
    }
    return () => {
      montado.valor = false;
    };
  }, [puedeVer, puedeConfigurar, empresaId]);

  async function recargarResultados() {
    if (!puedeVer) return;
    try {
      setResultados(await obtenerResultados(empresaId));
    } catch {
      // El dashboard conserva lo último que cargó.
    }
  }

  async function pedirPdf() {
    setInforme({ exportacion: null, error: null });
    try {
      let actual = await pedirInforme(empresaId);
      setInforme({ exportacion: actual, error: null });
      for (
        let i = 0;
        i < 90 && (actual.estado === 'pendiente' || actual.estado === 'procesando');
        i++
      ) {
        await new Promise((r) => setTimeout(r, 1000));
        actual = await obtenerExportacion(actual.id);
        setInforme({ exportacion: actual, error: null });
      }
      if (actual.estado === 'lista' && actual.url !== null) {
        window.open(actual.url, '_blank', 'noopener');
      }
    } catch (e) {
      setInforme({
        exportacion: null,
        error: e instanceof ErrorApi ? e.message : 'No pudimos preparar el informe.',
      });
    }
  }

  const preparando =
    informe !== null &&
    informe.error === null &&
    (informe.exportacion === null ||
      informe.exportacion.estado === 'pendiente' ||
      informe.exportacion.estado === 'procesando');

  return (
    <div className={estilos.pantalla}>
      {encabezado}
      <div className={estilos.barra}>
        <div className={estilos.pestanas}>
          {puedeVer ? (
            <button
              type="button"
              aria-pressed={pestana === 'dashboard'}
              className={estilos.pestana}
              onClick={() => {
                setPestana('dashboard');
                void recargarResultados();
              }}
            >
              <span aria-hidden="true">📊 </span>Dashboard
            </button>
          ) : null}
          {puedeConfigurar ? (
            <button
              type="button"
              aria-pressed={pestana === 'configuracion'}
              className={estilos.pestana}
              onClick={() => {
                setPestana('configuracion');
              }}
            >
              <span aria-hidden="true">⚙️ </span>Configuración
            </button>
          ) : null}
        </div>
        {puedeVer ? (
          <div className={estilos.acciones}>
            {resultados !== null && !enConsola ? (
              <a
                className={estilos.botonWhatsapp}
                href={resultados.whatsapp.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span aria-hidden="true">💬 </span>Enviar por WhatsApp
              </a>
            ) : null}
            <Boton variante="secundario" disabled={preparando} onClick={() => void pedirPdf()}>
              <span aria-hidden="true">⬇ </span>Informe PDF
            </Boton>
            {encuesta !== null ? (
              <Boton
                variante="secundario"
                onClick={() => {
                  setPrevia(true);
                }}
              >
                <span aria-hidden="true">👁 </span>Previsualizar
              </Boton>
            ) : null}
          </div>
        ) : null}
      </div>

      <AvisoInforme estado={informe} />
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      {pestana === 'dashboard' && puedeVer ? (
        resultados === null ? (
          error ? null : (
            <Cargando texto="Cargando resultados…">
              <Silueta forma="bloque" alto={56} />
              <Silueta lineas={3} />
            </Cargando>
          )
        ) : (
          <Dashboard r={resultados} />
        )
      ) : null}

      {pestana === 'configuracion' && puedeConfigurar ? (
        encuesta === null ? (
          error ? null : (
            <Cargando texto="Cargando la encuesta…">
              <Silueta forma="bloque" alto={56} />
              <Silueta lineas={3} />
            </Cargando>
          )
        ) : (
          <Configuracion
            key={encuesta.empresa_id}
            encuesta={encuesta}
            categorias={categorias}
            onCategorias={setCategorias}
            onGuardada={(e) => {
              setEncuesta(e);
              void listarCategorias().then(
                (c) => {
                  setCategorias(c.datos);
                },
                () => undefined,
              );
            }}
          />
        )
      ) : null}

      {previa && encuesta !== null ? (
        <DialogoPrevia
          encuesta={encuesta}
          onCerrar={() => {
            setPrevia(false);
          }}
        />
      ) : null}
    </div>
  );
}

function AvisoInforme({ estado }: { estado: EstadoInforme | null }) {
  if (estado === null) return null;
  if (estado.error !== null) return <Alerta tono="error">{estado.error}</Alerta>;
  const e = estado.exportacion;
  if (e === null || e.estado === 'pendiente' || e.estado === 'procesando') {
    return <Alerta tono="info">Preparando el informe…</Alerta>;
  }
  if (e.estado === 'fallida') {
    return <Alerta tono="error">No pudimos generar el informe. Inténtalo de nuevo.</Alerta>;
  }
  return (
    <Alerta tono="exito">
      El informe está listo.{' '}
      {e.url !== null ? (
        <a href={e.url} target="_blank" rel="noopener">
          Abrir informe PDF
        </a>
      ) : null}
    </Alerta>
  );
}

/** «👁 Previsualizar»: la encuesta como la ve el trabajador. */
function DialogoPrevia({ encuesta, onCerrar }: { encuesta: Encuesta; onCerrar: () => void }) {
  const tx = useTexto();
  const deSalud = useMarca().tipo === 'iafas';
  const ref = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  useEffect(() => {
    const d = ref.current;
    if (d !== null && !d.open) d.showModal();
  }, []);
  const preguntas = [...encuesta.preguntas]
    .sort((a, b) => a.orden - b.orden)
    .map((p) => ({ clave: p.id, texto: p.texto, tipo: p.tipo_respuesta }));
  return (
    <dialog ref={ref} className={estilos.dialogo} aria-labelledby={titulo} onClose={onCerrar}>
      <div className={estilos.dialogoCabecera}>
        <h2 id={titulo} className={estilos.dialogoTitulo}>
          {tx('Así ve la encuesta el trabajador')}
        </h2>
        <button
          type="button"
          className={estilos.botonIcono}
          aria-label="Cerrar"
          onClick={() => ref.current?.close()}
        >
          ✕
        </button>
      </div>
      <VistaCelular
        preguntas={preguntas}
        {...(deSalud ? { curso: 'Presión alta: mídela y contrólala' } : {})}
      />
    </dialog>
  );
}
