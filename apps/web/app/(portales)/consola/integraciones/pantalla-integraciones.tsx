'use client';
import { Alerta, Boton, CampoTexto, Cargando, Etiqueta, Silueta } from '@novit/ui';
import { useCallback, useEffect, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  apiIntegraciones,
  type CampoIntegracion,
  ErrorApi,
  ETIQUETA_ESTADO,
  fechaHora,
  type FlujoIntegracion,
  ICONO,
  type Integracion,
  ORIGEN_SINCRONIZACION,
  type Sincronizacion,
} from './api';
import { CabeceraPantalla } from '../../../admin/comun/cabecera-pantalla';
import estilos from './integraciones.module.css';

/**
 * Consola › Integraciones (HU-S04, #75; DF §6.4; prototipo: Superadmin → Integraciones). Correo,
 * WhatsApp, Emifast y token de seguridad: estado, interruptor, configuración con las claves
 * enmascaradas («Mostrar» con 2FA reciente, RN-SEG-11; «Rotar», RN-INT-02), prueba de conexión
 * (RN-INT-03), flujos y actividad reciente. Solo el superadmin (RN-INT-01).
 */
export function PantallaIntegraciones() {
  return (
    <PortalConSesion portal="consola" titulo="Integraciones">
      {() => <ContenidoIntegraciones />}
    </PortalConSesion>
  );
}

type Aviso = { tono: 'exito' | 'error'; texto: string };

const mensajeDe = (e: unknown, defecto: string) => (e instanceof ErrorApi ? e.message : defecto);

function ContenidoIntegraciones() {
  const [lista, setLista] = useState<Integracion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // La integración elegida va en el hash (#<id>): sobrevive a recargas y sirve de enlace directo.
  const [seleccion, setSeleccion] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : window.location.hash.slice(1) || null,
  );

  const aplicar = useCallback((datos: Integracion[]) => {
    setLista(datos);
    setError(null);
    setSeleccion((actual) => actual ?? datos[0]?.id ?? null);
  }, []);

  const cargar = useCallback(async () => {
    try {
      aplicar(await apiIntegraciones.listar());
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos cargar las integraciones.'));
    }
  }, [aplicar]);

  useEffect(() => {
    let vigente = true;
    apiIntegraciones.listar().then(
      (datos) => {
        if (vigente) aplicar(datos);
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No pudimos cargar las integraciones.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [aplicar]);

  const reemplazar = (i: Integracion) => {
    setLista((actual) => (actual ?? []).map((x) => (x.id === i.id ? i : x)));
  };

  if (error !== null) {
    return (
      <Alerta tono="error">
        <span>{error}</span>{' '}
        <Boton variante="texto" onClick={() => void cargar()}>
          Reintentar
        </Boton>
      </Alerta>
    );
  }
  if (lista === null) {
    return (
      <Cargando texto="Cargando integraciones…">
        <div className={estilos.distribucion}>
          <Silueta forma="tarjeta" alto={260} />
          <Silueta forma="tarjeta" alto={260} />
        </div>
      </Cargando>
    );
  }
  const actual = lista.find((i) => i.id === seleccion) ?? lista[0];
  return (
    <div className={estilos.pantalla}>
      {/* T-95 (#473, ficha D7; prototipo `is.saInteg`): servicios a la izquierda con su etiqueta
          de estado y el detalle en tarjetas a la derecha; en 360 px, la lista arriba. */}
      <CabeceraPantalla
        descripcion={
          <p>
            Servicios externos que usa toda la plataforma. Las credenciales se guardan cifradas y
            solo el superadmin NOVIT puede verlas o cambiarlas.
          </p>
        }
      />
      <div className={estilos.distribucion}>
        <nav aria-label="Integraciones" className={estilos.lista}>
          {lista.map((i) => (
            <button
              key={i.id}
              type="button"
              className={
                i.id === actual?.id ? `${estilos.item} ${estilos.itemActivo}` : estilos.item
              }
              aria-current={i.id === actual?.id ? 'true' : undefined}
              onClick={() => {
                setSeleccion(i.id);
                window.history.replaceState(null, '', `#${i.id}`);
              }}
            >
              <span className={estilos.icono} aria-hidden="true">
                {ICONO[i.tipo]}
              </span>
              <span className={estilos.itemTexto}>
                <span className={estilos.itemNombre}>{i.nombre}</span>
                <span className={estilos.itemProveedor}>{i.proveedor}</span>
                <ChipEstado integracion={i} />
              </span>
            </button>
          ))}
        </nav>
        {actual ? <Detalle key={actual.id} integracion={actual} alCambiar={reemplazar} /> : null}
      </div>
    </div>
  );
}

function ChipEstado({ integracion: i }: { integracion: Integracion }) {
  const tono =
    i.estado === 'conectada'
      ? 'exito'
      : i.estado === 'requiere_revision'
        ? 'advertencia'
        : 'neutro';
  return <Etiqueta tono={tono}>{ETIQUETA_ESTADO[i.estado]}</Etiqueta>;
}

function Interruptor({
  activo,
  etiqueta,
  onCambiar,
  deshabilitado,
  grande = false,
}: {
  activo: boolean;
  etiqueta: string;
  onCambiar: () => void;
  deshabilitado?: boolean;
  grande?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      disabled={deshabilitado}
      onClick={onCambiar}
      className={[
        estilos.interruptor,
        grande ? estilos.interruptorGrande : '',
        activo ? estilos.encendido : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className={estilos.perilla} aria-hidden="true" />
    </button>
  );
}

type Dialogo =
  | { tipo: 'codigo'; campo: CampoIntegracion; codigo: string; error: string | null }
  | { tipo: 'rotar'; campo: CampoIntegracion; valor: string; error: string | null };

function Detalle({
  integracion: i,
  alCambiar,
}: {
  integracion: Integracion;
  alCambiar: (i: Integracion) => void;
}) {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(i.campos.filter((c) => c.editable).map((c) => [c.clave, c.valor ?? ''])),
  );
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [revelados, setRevelados] = useState<Record<string, string>>({});
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [historial, setHistorial] = useState(0);

  async function accion<T>(nombre: string, fn: () => Promise<T>): Promise<T | null> {
    setOcupado(nombre);
    setAviso(null);
    try {
      return await fn();
    } catch (e) {
      setAviso({ tono: 'error', texto: mensajeDe(e, 'No se pudo completar la acción.') });
      if (e instanceof ErrorApi) {
        const porCampo: Record<string, string> = {};
        for (const c of e.campos) porCampo[c.campo.replace(/^config\./, '')] = c.mensaje;
        setErroresCampo(porCampo);
      }
      return null;
    } finally {
      setOcupado(null);
    }
  }

  async function cambiarActiva() {
    const r = await accion('activa', () => apiIntegraciones.actualizar(i, { activa: !i.activa }));
    if (r) {
      alCambiar(r);
      setAviso({ tono: 'exito', texto: `${i.nombre} ${r.activa ? 'activado' : 'desactivado'}.` });
    } else {
      await refrescar();
    }
  }

  async function refrescar() {
    try {
      const todas = await apiIntegraciones.listar();
      const nueva = todas.find((x) => x.id === i.id);
      if (nueva) alCambiar(nueva);
    } catch {
      // El aviso de error ya está a la vista.
    }
  }

  async function guardar() {
    setErroresCampo({});
    const config: Record<string, unknown> = {};
    for (const c of i.campos.filter((x) => x.editable)) {
      const v = valores[c.clave] ?? '';
      if (v === (c.valor ?? '')) continue;
      config[c.clave] = c.tipo === 'numero' ? Number(v) : v === '' ? null : v;
    }
    if (Object.keys(config).length === 0) {
      setAviso({ tono: 'exito', texto: 'No hay cambios por guardar.' });
      return;
    }
    const r = await accion('guardar', () => apiIntegraciones.actualizar(i, { config }));
    if (r) {
      alCambiar(r);
      setAviso({ tono: 'exito', texto: `Configuración de ${i.nombre} guardada.` });
    }
  }

  async function cambiarFlujo(f: FlujoIntegracion) {
    const r = await accion(`flujo:${f.clave}`, () =>
      apiIntegraciones.actualizar(i, { flujos: [{ clave: f.clave, activo: !f.activo }] }),
    );
    if (r) alCambiar(r);
  }

  async function probar() {
    const r = await accion('probar', () => apiIntegraciones.probar(i));
    if (r) {
      setAviso({ tono: r.ok ? 'exito' : 'error', texto: r.mensaje });
      await refrescar();
    }
  }

  // RN-INT-14 (HU-E01 #76): reprocesa los errores y reenvía los retornos pendientes; 1 cada 10 min.
  async function sincronizar() {
    const r = await accion('sincronizar', () => apiIntegraciones.sincronizar(i));
    if (r) {
      setAviso({
        tono: r.estado === 'fallida' ? 'error' : 'exito',
        texto:
          r.estado === 'fallida'
            ? 'La sincronización falló. Revisa el historial.'
            : `Sincronización lista: ${String(r.certificados_enviados)} certificados enviados, ${String(r.resueltos)} registros corregidos y ${String(r.errores)} con error.`,
      });
      setHistorial((h) => h + 1);
      await refrescar();
    }
  }

  async function mostrar(campo: CampoIntegracion, codigo?: string) {
    if (revelados[campo.clave] !== undefined && codigo === undefined) {
      setRevelados(({ [campo.clave]: _, ...resto }) => resto);
      return;
    }
    setOcupado(`ver:${campo.clave}`);
    try {
      const r = await apiIntegraciones.revelar(i, campo.clave, codigo);
      setRevelados((actual) => ({ ...actual, [campo.clave]: r.valor }));
      setDialogo(null);
      await refrescar();
    } catch (e) {
      // RN-SEG-11: sin 2FA reciente pide el código de la app autenticadora.
      if (e instanceof ErrorApi && e.estado === 403) {
        setDialogo({
          tipo: 'codigo',
          campo,
          codigo: '',
          error: codigo === undefined ? null : e.message,
        });
      } else {
        // RN-SEG-06: el tercer código incorrecto bloquea 15 minutos (423); se cierra el diálogo.
        if (e instanceof ErrorApi && e.estado === 423) setDialogo(null);
        setAviso({ tono: 'error', texto: mensajeDe(e, 'No se pudo mostrar la clave.') });
      }
    } finally {
      setOcupado(null);
    }
  }

  async function rotar(campo: CampoIntegracion, valor?: string) {
    if (campo.origen === 'proveedor' && valor === undefined) {
      setDialogo({ tipo: 'rotar', campo, valor: '', error: null });
      return;
    }
    setOcupado(`rotar:${campo.clave}`);
    try {
      const r = await apiIntegraciones.rotar(i, campo.clave, valor);
      setDialogo(null);
      setRevelados(({ [campo.clave]: _, ...resto }) => resto);
      setAviso({ tono: 'exito', texto: r.mensaje });
      await refrescar();
    } catch (e) {
      const texto = mensajeDe(e, 'No se pudo rotar la clave.');
      if (dialogo?.tipo === 'rotar') setDialogo({ ...dialogo, error: texto });
      else setAviso({ tono: 'error', texto });
    } finally {
      setOcupado(null);
    }
  }

  const ultimaPrueba =
    i.ultima_prueba_en !== null
      ? `Última prueba: ${fechaHora(i.ultima_prueba_en)} · ${i.ultima_prueba_ok ? 'correcta' : 'falló'}`
      : null;

  return (
    <section className={estilos.detalle} aria-labelledby={`titulo-${i.id}`}>
      <div className={estilos.bloque}>
        <div className={estilos.cabecera}>
          <span className={estilos.iconoGrande} aria-hidden="true">
            {ICONO[i.tipo]}
          </span>
          <div className={estilos.titulos}>
            <h2 id={`titulo-${i.id}`} className={estilos.nombre}>
              {i.nombre}
            </h2>
            <p className={estilos.proveedor}>{i.proveedor}</p>
          </div>
          <ChipEstado integracion={i} />
          {i.interruptor ? (
            <Interruptor
              grande
              activo={i.activa}
              etiqueta={`Activar o desactivar ${i.nombre}`}
              deshabilitado={ocupado !== null}
              onCambiar={() => void cambiarActiva()}
            />
          ) : null}
        </div>
        <p className={estilos.descripcion}>{i.descripcion}</p>
        <ul className={estilos.chequeos} aria-label="Verificaciones">
          {i.verificaciones.map((v) => (
            <li
              key={v.etiqueta}
              className={
                v.ok === true
                  ? `${estilos.chequeo} ${estilos.chequeoOk}`
                  : v.ok === false
                    ? `${estilos.chequeo} ${estilos.chequeoAlerta}`
                    : estilos.chequeo
              }
            >
              <span aria-hidden="true">{v.ok === true ? '✓' : v.ok === false ? '⚠' : '·'}</span>{' '}
              {v.etiqueta}
              <span className={estilos.oculto}>
                {v.ok === true ? ': correcto' : v.ok === false ? ': pendiente' : ': sin verificar'}
              </span>
            </li>
          ))}
        </ul>
        {!i.activa ? (
          <p className={estilos.apagada}>
            Integración desactivada: la plataforma no enviará ni recibirá nada por este canal.
          </p>
        ) : null}
        {i.aviso !== null ? <p className={estilos.apagada}>{i.aviso}</p> : null}
      </div>

      {aviso ? (
        <Alerta tono={aviso.tono} className={estilos.aviso}>
          <span>{aviso.texto}</span>
          <Boton
            variante="texto"
            onClick={() => {
              setAviso(null);
            }}
          >
            Cerrar aviso
          </Boton>
        </Alerta>
      ) : null}

      <ul className={estilos.indicadores} aria-label="Indicadores">
        {i.indicadores.map((k) => (
          <li key={k.titulo} className={estilos.indicador}>
            <span className={estilos.indicadorTitulo}>{k.titulo}</span>
            <span className={estilos.indicadorValor}>{k.valor}</span>
          </li>
        ))}
      </ul>

      <div className={estilos.columnas}>
        <div className={estilos.bloque}>
          <h3 className={estilos.subtitulo}>Configuración</h3>
          <div className={estilos.campos}>
            {i.campos.map((c) =>
              c.secreto ? (
                <div key={c.clave} className={estilos.campo}>
                  <span className={estilos.etiquetaCampo}>{c.etiqueta}</span>
                  <div className={estilos.valorSecreto}>
                    <span className={estilos.valor}>
                      {revelados[c.clave] ?? c.valor ?? 'Sin configurar'}
                    </span>
                    {c.valor !== null ? (
                      <Boton
                        variante="texto"
                        cargando={ocupado === `ver:${c.clave}`}
                        onClick={() => void mostrar(c)}
                      >
                        {revelados[c.clave] !== undefined ? 'Ocultar' : 'Mostrar'}
                        <span className={estilos.oculto}> {c.etiqueta}</span>
                      </Boton>
                    ) : null}
                    <Boton
                      variante="texto"
                      cargando={ocupado === `rotar:${c.clave}`}
                      onClick={() => void rotar(c)}
                    >
                      Rotar<span className={estilos.oculto}> {c.etiqueta}</span>
                    </Boton>
                  </div>
                </div>
              ) : c.editable ? (
                <CampoTexto
                  key={c.clave}
                  etiqueta={c.etiqueta}
                  value={valores[c.clave] ?? ''}
                  inputMode={c.tipo === 'numero' ? 'numeric' : undefined}
                  {...(c.ayuda !== undefined ? { ayuda: c.ayuda } : {})}
                  {...(erroresCampo[c.clave] !== undefined ? { error: erroresCampo[c.clave] } : {})}
                  onChange={(e) => {
                    setValores((v) => ({ ...v, [c.clave]: e.target.value }));
                  }}
                />
              ) : (
                <div key={c.clave} className={estilos.campo}>
                  <span className={estilos.etiquetaCampo}>{c.etiqueta}</span>
                  <span className={estilos.valor}>{c.valor ?? '—'}</span>
                </div>
              ),
            )}
          </div>
          {dialogo ? (
            <DialogoClave
              dialogo={dialogo}
              ocupado={ocupado !== null}
              onCambiar={setDialogo}
              onCancelar={() => {
                setDialogo(null);
              }}
              onConfirmar={() => {
                if (dialogo.tipo === 'codigo') void mostrar(dialogo.campo, dialogo.codigo.trim());
                else void rotar(dialogo.campo, dialogo.valor.trim());
              }}
            />
          ) : null}
          {ultimaPrueba !== null ? <p className={estilos.nota}>{ultimaPrueba}</p> : null}
          <div className={estilos.acciones}>
            {i.tipo !== 'token_2fa' ? (
              <Boton
                variante="secundario"
                disabled={!i.puede_probar}
                cargando={ocupado === 'probar'}
                title={i.puede_probar ? undefined : (i.aviso ?? undefined)}
                onClick={() => void probar()}
              >
                {ocupado === 'probar' ? 'Probando…' : 'Probar conexión'}
              </Boton>
            ) : null}
            {i.tipo === 'emifast' ? (
              <Boton
                variante="secundario"
                disabled={!i.puede_sincronizar}
                cargando={ocupado === 'sincronizar'}
                title={i.puede_sincronizar ? undefined : 'Activa la integración para sincronizar.'}
                onClick={() => void sincronizar()}
              >
                {ocupado === 'sincronizar' ? 'Sincronizando…' : '⟳ Sincronizar ahora'}
              </Boton>
            ) : null}
            <Boton cargando={ocupado === 'guardar'} onClick={() => void guardar()}>
              Guardar
            </Boton>
          </div>
        </div>

        <div className={estilos.bloque}>
          <h3 className={estilos.subtitulo}>{i.titulo_flujos}</h3>
          <ul className={estilos.flujos}>
            {i.flujos.map((f) => (
              <li key={f.clave} className={estilos.flujo}>
                <span className={estilos.flujoTexto}>
                  <span className={estilos.flujoTitulo}>{f.titulo}</span>
                  <span className={estilos.flujoDetalle}>{f.detalle}</span>
                </span>
                <Interruptor
                  activo={f.activo}
                  etiqueta={f.titulo}
                  deshabilitado={!f.editable || ocupado !== null}
                  onCambiar={() => void cambiarFlujo(f)}
                />
              </li>
            ))}
          </ul>
        </div>
      </div>

      {i.tipo === 'emifast' ? <Sincronizaciones integracion={i} version={historial} /> : null}

      <div className={estilos.bloque}>
        <h3 className={estilos.subtitulo}>Actividad reciente</h3>
        {i.actividad.length === 0 ? (
          <p className={estilos.nota}>Todavía no hay actividad.</p>
        ) : (
          <ul className={estilos.actividad}>
            {i.actividad.map((a, n) => (
              <li key={`${a.fecha}-${String(n)}`} className={estilos.evento}>
                <span
                  className={a.tono === 'ok' ? estilos.marcaOk : estilos.marcaAlerta}
                  aria-hidden="true"
                >
                  {a.tono === 'ok' ? '✓' : '⚠'}
                </span>
                <span className={estilos.eventoFecha}>{fechaHora(a.fecha)}</span>
                <span className={estilos.eventoTexto}>{a.mensaje}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const ESTADO_SINCRONIZACION: Record<Sincronizacion['estado'], string> = {
  pendiente: 'pendiente',
  procesando: 'en curso',
  lista: 'lista',
  fallida: 'falló',
};

/** Historial de sincronizaciones con Emifast y sus errores (RN-INT-15). */
function Sincronizaciones({
  integracion: i,
  version,
}: {
  integracion: Integracion;
  version: number;
}) {
  const [filas, setFilas] = useState<Sincronizacion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    apiIntegraciones.sincronizaciones(i).then(
      (r) => {
        if (vigente) setFilas(r);
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No se pudo cargar el historial.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, [i, version]);
  return (
    <div className={estilos.bloque}>
      <h3 className={estilos.subtitulo}>Sincronizaciones</h3>
      {error !== null ? (
        <p className={estilos.nota}>{error}</p>
      ) : filas === null ? (
        <Cargando texto="Cargando sincronizaciones…" />
      ) : filas.length === 0 ? (
        <p className={estilos.nota}>Todavía no hay sincronizaciones.</p>
      ) : (
        <ul className={estilos.actividad} aria-label="Historial de sincronizaciones">
          {filas.map((s) => (
            <li key={s.id} className={estilos.evento}>
              <span
                className={
                  s.estado === 'lista' && s.errores === 0 ? estilos.marcaOk : estilos.marcaAlerta
                }
                aria-hidden="true"
              >
                {s.estado === 'lista' && s.errores === 0 ? '✓' : '⚠'}
              </span>
              <span className={estilos.eventoFecha}>{fechaHora(s.inicio)}</span>
              <span className={estilos.eventoTexto}>
                {ORIGEN_SINCRONIZACION[s.origen]} · {ESTADO_SINCRONIZACION[s.estado]}
                {' · '}
                {String(s.certificados_enviados)} certificados · {String(s.errores)} errores
                {(s.detalle_errores ?? [])
                  .filter((d) => !d.resuelto)
                  .slice(0, 3)
                  .map((d) => (
                    <span key={`${d.entidad}-${d.referencia}`} className={estilos.flujoDetalle}>
                      {' '}
                      {d.mensaje}
                    </span>
                  ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DialogoClave({
  dialogo,
  ocupado,
  onCambiar,
  onCancelar,
  onConfirmar,
}: {
  dialogo: Dialogo;
  ocupado: boolean;
  onCambiar: (d: Dialogo) => void;
  onCancelar: () => void;
  onConfirmar: () => void;
}) {
  const codigo = dialogo.tipo === 'codigo';
  return (
    <form
      className={estilos.dialogo}
      aria-label={codigo ? 'Confirmar código de verificación' : `Rotar ${dialogo.campo.etiqueta}`}
      onSubmit={(e) => {
        e.preventDefault();
        onConfirmar();
      }}
    >
      <p className={estilos.nota}>
        {codigo
          ? 'Para ver la clave, escribe el código de 6 dígitos de tu app autenticadora.'
          : 'Pega la clave nueva del proveedor. La probamos antes de reemplazar la anterior.'}
      </p>
      <CampoTexto
        etiqueta={
          codigo ? 'Código de verificación' : `Nueva ${dialogo.campo.etiqueta.toLowerCase()}`
        }
        autoComplete={codigo ? 'one-time-code' : 'off'}
        inputMode={codigo ? 'numeric' : undefined}
        maxLength={codigo ? 6 : 400}
        value={codigo ? dialogo.codigo : dialogo.valor}
        {...(dialogo.error !== null ? { error: dialogo.error } : {})}
        onChange={(e) => {
          onCambiar(
            dialogo.tipo === 'codigo'
              ? { ...dialogo, codigo: e.target.value }
              : { ...dialogo, valor: e.target.value },
          );
        }}
        required
      />
      <div className={estilos.acciones}>
        <Boton variante="texto" onClick={onCancelar}>
          Cancelar
        </Boton>
        <Boton type="submit" cargando={ocupado}>
          {codigo ? 'Confirmar' : 'Probar y reemplazar'}
        </Boton>
      </div>
    </form>
  );
}
