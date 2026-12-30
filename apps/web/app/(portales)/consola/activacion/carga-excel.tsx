'use client';
import { Alerta, Boton, CampoSeleccion, Etiqueta } from '@novit/ui';
import { type ReactNode, type SubmitEvent, useEffect, useId, useRef, useState } from 'react';
import { apiClientes, RUBROS } from '../clientes/api';
import { ErrorApi, numero } from './api';
import {
  type CargaPlanilla,
  confirmarPlanilla,
  diaMesAnio,
  EJEMPLO,
  type FilaObservada,
  obtenerCarga,
  PLANTILLA,
  type RevisionPlanilla,
  revisarPlanilla,
} from './carga-planilla';
import estilos from './carga-excel.module.css';
import { useTexto } from '../../../../components/marca';

const ESPERA_MS = 1500;
/** Diez minutos: 5,000 usuarios van en cinco lotes, uno tras otro. */
const MAXIMO_CONSULTAS = 400;

const PASOS = ['Elige el archivo', 'Revisa', 'Resultado'];

const plural = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;

const mensajesDe = (e: unknown): string[] => {
  if (!(e instanceof ErrorApi)) return ['Ocurrió un error. Inténtalo de nuevo.'];
  return e.campos.length > 0 ? e.campos.map((c) => c.mensaje) : [e.message];
};

/**
 * «Cargar por Excel» (RN-INT-21, T-167 #614): el cliente y sus usuarios cuando Emifast no funcione,
 * en tres pasos. Nada se guarda ni se envía hasta confirmar en el paso 2.
 */
export function CargaExcel({
  eligeAseguradora,
  alCerrar,
  alTerminar,
}: {
  /** El superadmin elige la aseguradora si hay más de una. */
  eligeAseguradora: boolean;
  alCerrar: () => void;
  alTerminar: () => Promise<void>;
}) {
  const tx = useTexto();
  const id = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [aseguradoras, setAseguradoras] = useState<{ id: string; razon_social: string }[]>([]);
  const [aseguradora, setAseguradora] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [revision, setRevision] = useState<{ id: string; datos: RevisionPlanilla } | null>(null);
  const [carga, setCarga] = useState<CargaPlanilla | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [errores, setErrores] = useState<string[]>([]);
  const abierta = useRef(true);

  const paso = carga !== null ? 3 : revision !== null ? 2 : 1;

  useEffect(() => {
    abierta.current = true;
    return () => {
      abierta.current = false;
    };
  }, []);

  // Cada paso empieza en su título: el lector de pantalla y el celular van al inicio del panel.
  useEffect(() => {
    titulo.current?.focus();
  }, [paso]);

  useEffect(() => {
    if (!eligeAseguradora) return;
    let vigente = true;
    apiClientes.listar({}).then(
      (l) => {
        if (vigente) setAseguradoras(l.aseguradoras);
      },
      // Si no carga, la API pide elegirla al revisar.
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [eligeAseguradora]);

  async function revisar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (aseguradoras.length > 1 && aseguradora === '') {
      setErrores([tx('Elige la aseguradora.')]);
      return;
    }
    if (archivo === null) {
      setErrores(['Elige el archivo de Excel que llenaste.']);
      return;
    }
    setOcupado(true);
    setErrores([]);
    try {
      const datos = await revisarPlanilla(archivo, aseguradora);
      if (abierta.current) setRevision({ id: crypto.randomUUID(), datos });
    } catch (e) {
      if (abierta.current) setErrores(mensajesDe(e));
    } finally {
      if (abierta.current) setOcupado(false);
    }
  }

  async function confirmar() {
    if (archivo === null || revision === null) return;
    setOcupado(true);
    setErrores([]);
    let actual: CargaPlanilla | null = null;
    try {
      // El mismo id de la revisión: repetir el clic no carga dos veces.
      actual = await confirmarPlanilla(archivo, aseguradora, revision.id);
      if (abierta.current) setCarga(actual);
      for (let i = 0; actual.estado === 'procesando' && i < MAXIMO_CONSULTAS; i++) {
        await new Promise((resolver) => setTimeout(resolver, ESPERA_MS));
        if (!abierta.current) return;
        actual = await obtenerCarga(actual.id);
        setCarga(actual);
      }
    } catch (e) {
      if (abierta.current) {
        setErrores(
          actual === null
            ? mensajesDe(e)
            : [
                'No pudimos leer el avance, pero la carga sigue. Mira la tabla de empresas en unos minutos.',
              ],
        );
      }
    } finally {
      if (abierta.current) setOcupado(false);
      if (actual !== null) await alTerminar();
    }
  }

  function volver() {
    setArchivo(null);
    setRevision(null);
    setCarga(null);
    setErrores([]);
  }

  return (
    <section className={estilos.panel} aria-labelledby={`${id}-titulo`}>
      <div className={estilos.cabecera}>
        <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1} className={estilos.titulo}>
          Cargar cliente y usuarios por Excel
        </h2>
        <Boton variante="texto" onClick={alCerrar}>
          Cerrar
        </Boton>
      </div>
      <ol className={estilos.pasos}>
        {PASOS.map((nombre, i) => (
          <li key={nombre} aria-current={paso === i + 1 ? 'step' : undefined}>
            <span className={estilos.numero} aria-hidden="true">
              {i + 1}
            </span>
            {nombre}
          </li>
        ))}
      </ol>

      {errores.length > 0 ? (
        <Alerta tono="error" titulo={errores.length > 1 ? 'Corrige estos datos' : undefined}>
          {errores.length === 1 ? (
            errores[0]
          ) : (
            <ul className={estilos.lista}>
              {errores.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </Alerta>
      ) : null}

      {paso === 1 ? (
        <form
          className={estilos.cuerpo}
          onSubmit={(evento) => {
            void revisar(evento);
          }}
        >
          <p>
            Úsalo cuando Emifast no funcione. Va un archivo por cliente: en la hoja Cliente, la
            empresa y su póliza; en la hoja Usuarios, una persona por fila (hasta 5,000). Basta con
            su documento, nombres y apellido paterno.
          </p>
          <div className={estilos.descargas}>
            <a className="fs-boton fs-boton--secundario" href={PLANTILLA} download>
              Descargar plantilla
            </a>
            <a className="fs-boton fs-boton--secundario" href={EJEMPLO} download>
              Descargar ejemplo lleno
            </a>
          </div>
          <p className="fs-campo__ayuda">
            El ejemplo muestra cómo se llena. Sus datos son inventados: puedes revisarlo, pero no
            cargarlo.
          </p>
          {aseguradoras.length > 1 ? (
            <CampoSeleccion
              etiqueta={tx('Aseguradora')}
              marcador={tx('Elige la aseguradora')}
              opciones={aseguradoras.map((a) => ({ valor: a.id, etiqueta: a.razon_social }))}
              value={aseguradora}
              onChange={(e) => {
                setAseguradora(e.currentTarget.value);
              }}
            />
          ) : null}
          <div className="fs-campo">
            <label htmlFor={`${id}-archivo`} className="fs-campo__etiqueta">
              Archivo de Excel lleno (.xlsx)
            </label>
            <input
              id={`${id}-archivo`}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="fs-campo__control"
              onChange={(e) => {
                setArchivo(e.currentTarget.files?.[0] ?? null);
                setErrores([]);
              }}
            />
          </div>
          <div className={estilos.acciones}>
            <Boton type="submit" cargando={ocupado}>
              {ocupado ? 'Revisando…' : 'Revisar archivo'}
            </Boton>
          </div>
        </form>
      ) : null}

      {paso === 2 && revision !== null ? (
        <div className={estilos.cuerpo}>
          <Revision r={revision.datos} />
          <div className={estilos.acciones}>
            <Boton
              cargando={ocupado}
              disabled={!revision.datos.puede_confirmar}
              onClick={() => {
                void confirmar();
              }}
            >
              {ocupado ? 'Cargando…' : 'Confirmar y cargar'}
            </Boton>
            <Boton variante="secundario" disabled={ocupado} onClick={volver}>
              Elegir otro archivo
            </Boton>
          </div>
        </div>
      ) : null}

      {paso === 3 && carga !== null ? (
        <div className={estilos.cuerpo}>
          <Resultado c={carga} />
          {!ocupado ? (
            <div className={estilos.acciones}>
              <Boton onClick={alCerrar}>Listo</Boton>
              <Boton variante="secundario" onClick={volver}>
                Cargar otro archivo
              </Boton>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Revision({ r }: { r: RevisionPlanilla }) {
  const { cliente, usuarios } = r;
  const { poliza } = cliente;
  const correos = [
    cliente.admin === 'se_invita'
      ? `El admin (${cliente.admin_correo ?? ''}) recibirá un correo de invitación y el Kit de arranque.`
      : null,
    usuarios.invitaciones > 0
      ? plural(
          usuarios.invitaciones,
          'usuario nuevo con correo recibirá su invitación.',
          'usuarios nuevos con correo recibirán su invitación.',
        )
      : null,
  ].filter((x) => x !== null);
  return (
    <>
      {r.motivo !== null ? (
        <Alerta tono="advertencia" titulo="Este archivo no se puede cargar">
          {r.motivo}
        </Alerta>
      ) : (
        <p>Todavía no se guardó nada. Revisa los datos y confirma.</p>
      )}
      <h3 className={estilos.subtitulo}>
        Cliente{' '}
        <Etiqueta tono={cliente.nuevo ? 'info' : 'neutro'}>
          {cliente.nuevo ? 'Nuevo' : 'Ya existe: se actualiza'}
        </Etiqueta>
      </h3>
      <dl className={estilos.datos}>
        <Dato nombre="Razón social">{cliente.razon_social}</Dato>
        <Dato nombre="RUC">{cliente.ruc}</Dato>
        <Dato nombre="Rubro">
          {RUBROS.find((x) => x.valor === cliente.rubro)?.etiqueta ?? cliente.rubro}
        </Dato>
        <Dato nombre={poliza.nueva ? 'Póliza SCTR (nueva)' : 'Póliza SCTR (ya existe)'}>
          {poliza.numero}
        </Dato>
        <Dato nombre="Vigencia">
          {diaMesAnio(poliza.vigencia_desde)} al {diaMesAnio(poliza.vigencia_hasta)}
        </Dato>
      </dl>
      {poliza.vencida ? (
        <Alerta tono="advertencia">
          La póliza está vencida: los trabajadores no podrán activarse con el QR.
        </Alerta>
      ) : null}
      {cliente.admin === 'sin_admin' ? (
        <Alerta tono="advertencia">
          El cliente quedará sin admin. Puedes invitarlo después desde Clientes.
        </Alerta>
      ) : null}
      {cliente.admin === 'ya_tiene' ? (
        <p className="fs-campo__ayuda">El cliente ya tiene admin: no se cambia.</p>
      ) : null}
      <h3 className={estilos.subtitulo}>Usuarios</h3>
      <dl className={estilos.cifras}>
        <Dato nombre="En el archivo">{numero(usuarios.total)}</Dato>
        <Dato nombre="Nuevos">{numero(usuarios.nuevos)}</Dato>
        <Dato nombre="Se actualizan">{numero(usuarios.actualizados)}</Dato>
        <Dato nombre="Con error">{numero(usuarios.con_error)}</Dato>
      </dl>
      <p className="fs-campo__ayuda">
        Quien no está en el archivo sigue igual: esta carga no da de baja a nadie.
      </p>
      {r.puede_confirmar && correos.length > 0 ? (
        <Alerta tono="info" titulo="Al confirmar se envían correos">
          <ul className={estilos.lista}>
            {correos.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Alerta>
      ) : null}
      <Filas
        titulo={`Filas con error (${numero(usuarios.con_error)}): no se cargan`}
        filas={r.errores}
        total={usuarios.con_error}
      />
      <Filas
        titulo={`Filas con aviso (${numero(usuarios.con_aviso)}): se cargan sin ese dato`}
        filas={r.avisos}
        total={r.avisos.length}
      />
    </>
  );
}

function Filas({
  titulo,
  filas,
  total,
}: {
  titulo: string;
  filas: FilaObservada[];
  total: number;
}) {
  if (filas.length === 0) return null;
  return (
    <details className={estilos.filas} open>
      <summary>{titulo}</summary>
      <ul>
        {filas.map((f, i) => (
          <li key={`${String(f.fila)}-${String(i)}`}>
            <strong>
              Fila {f.fila}
              {f.nro_documento === '' ? '' : ` (${f.nro_documento})`}:
            </strong>{' '}
            {f.mensaje}
          </li>
        ))}
      </ul>
      {total > filas.length ? <p>Se muestran las primeras {numero(filas.length)}.</p> : null}
    </details>
  );
}

function Resultado({ c }: { c: CargaPlanilla }) {
  if (c.estado === 'procesando') {
    return (
      <div role="status" className={estilos.avance}>
        <p>
          Cargando {c.razon_social}: {numero(c.procesados)} de {numero(c.total)} usuarios.
        </p>
        <progress value={c.procesados} max={c.total} aria-label="Avance de la carga" />
        <p className="fs-campo__ayuda">Puedes cerrar este panel: la carga sigue.</p>
      </div>
    );
  }
  return (
    <>
      <Alerta
        tono={c.con_error > 0 ? 'advertencia' : 'exito'}
        titulo={`${c.razon_social}: cliente ${c.cliente_nuevo ? 'creado' : 'actualizado'}`}
      >
        {plural(c.nuevos, 'usuario nuevo', 'usuarios nuevos')},{' '}
        {plural(c.actualizados, 'actualizado', 'actualizados')} y{' '}
        {plural(c.con_error, 'fila con error', 'filas con error')}.
      </Alerta>
      {c.admin_mensaje !== null ? <Alerta tono="advertencia">{c.admin_mensaje}</Alerta> : null}
      {c.url_errores !== null ? (
        <div className={estilos.errores}>
          <p>
            Descarga las filas con error, corrígelas y vuelve a subir ese mismo archivo: ya trae los
            datos del cliente.
          </p>
          <a className="fs-boton fs-boton--secundario" href={c.url_errores} download>
            Descargar Excel de errores
          </a>
        </div>
      ) : null}
      <p className="fs-campo__ayuda">
        Los usuarios sin correo se activan con el QR o el enlace de su empresa.
      </p>
    </>
  );
}
