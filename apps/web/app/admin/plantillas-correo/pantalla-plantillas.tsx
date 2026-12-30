'use client';
/**
 * Plantillas de correo por rol (T-135 #562; aprobada por NOVIT el 24/12/2026 con una muestra). Está en
 * /admin (admin de empresa) y en /consola (superadmin y admin de aseguradora):
 *
 * - RN-NOT-08: el texto lo edita NOVIT; cada empresa o aseguradora activa y desactiva las suyas. Las
 *   12 de seguridad y acceso no se desactivan. Manda siempre el `puede` de cada plantilla.
 * - RN-NOT-09: los días, el umbral o la frecuencia.
 * - RN-NOT-10: modo de pruebas (solo NOVIT).
 */
import { type RolCorreo, textoDeMarca } from '@novit/reglas';
import {
  Alerta,
  Boton,
  Cargando,
  Icono,
  Pestanas,
  type Portal,
  Silueta,
  Vacio,
  Ventana,
} from '@novit/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMarca, useTexto } from '../../../components/marca';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { CabeceraPantalla } from '../comun/cabecera-pantalla';
import {
  activarRol,
  type CambiosPlantilla,
  ErrorApi,
  guardarPlantilla,
  type ListaPlantillas,
  listarPlantillas,
  mensajeDeError,
  type Plantilla,
  probarPlantilla,
  restablecerPlantilla,
} from './api';
import { BarraPruebas } from './barra-pruebas';
import {
  type Borrador,
  borradorDe,
  cambiosDe,
  type ErroresPlantilla,
  esOriginal,
  nombreDeRol,
  ROLES,
  sinTildes,
  tieneCambios,
  validar,
} from './borrador';
import { type AccionEditor, EditorPlantilla } from './editor-plantilla';
import { Historial } from './historial';
import { IconoDiseno } from './icono-diseno';
import { Interruptor } from './interruptor';
import estilos from './plantillas-correo.module.css';
import { VistaPrevia } from './vista-previa';

export function PantallaPlantillasCorreo({
  portal,
}: {
  portal: Extract<Portal, 'admin' | 'consola'>;
}) {
  return (
    <PortalConSesion portal={portal} titulo="Plantillas de correo">
      {(perfil) => <ContenidoPlantillas esNovit={perfil.roles.includes('superadmin')} />}
    </PortalConSesion>
  );
}

interface Aviso {
  tono: 'exito' | 'error';
  texto: string;
}

const DURACION_AVISO_MS = 5000;

export function ContenidoPlantillas({ esNovit }: { esNovit: boolean }) {
  const [datos, setDatos] = useState<ListaPlantillas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [clave, setClave] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [borradores, setBorradores] = useState<Readonly<Record<string, Borrador>>>({});
  const [erroresApi, setErroresApi] = useState<ErroresPlantilla>({});
  const [ocupado, setOcupado] = useState<AccionEditor | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [verHistorial, setVerHistorial] = useState(false);
  const [confirmarOriginal, setConfirmarOriginal] = useState(false);
  const trabajo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const vista = { vigente: true };
    listarPlantillas().then(
      (r) => {
        if (!vista.vigente) return;
        setDatos(r);
        setError(null);
      },
      (e: unknown) => {
        if (vista.vigente) {
          setError(mensajeDeError(e, 'No pudimos cargar las plantillas de correo.'));
        }
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, [intento]);

  useEffect(() => {
    if (aviso === null) return;
    const t = setTimeout(() => {
      setAviso(null);
    }, DURACION_AVISO_MS);
    return () => {
      clearTimeout(t);
    };
  }, [aviso]);

  const marca = useMarca();
  const tx = useTexto();
  const plantillas = useMemo(
    () =>
      (datos?.plantillas ?? []).map((p) => ({
        ...p,
        nombre: tx(p.nombre),
        cuando: tx(p.cuando),
        nota: p.nota === null ? null : tx(p.nota),
      })),
    [datos, tx],
  );
  const sinGuardar = useMemo(
    () =>
      new Set(
        plantillas
          .filter((p) => {
            const b = borradores[p.clave];
            return b !== undefined && tieneCambios(p, b);
          })
          .map((p) => p.clave),
      ),
    [plantillas, borradores],
  );

  // Al cerrar o recargar la página, el navegador pregunta si hay cambios sin guardar.
  const hayCambios = sinGuardar.size > 0;
  useEffect(() => {
    if (!hayCambios) return;
    const preguntar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', preguntar);
    return () => {
      window.removeEventListener('beforeunload', preguntar);
    };
  }, [hayCambios]);

  const avisar = useCallback((tono: Aviso['tono'], texto: string) => {
    setAviso({ tono, texto });
  }, []);

  if (error !== null) {
    return (
      <Alerta
        tono="error"
        accion={
          <Boton
            variante="secundario"
            onClick={() => {
              setError(null);
              setIntento((n) => n + 1);
            }}
          >
            Reintentar
          </Boton>
        }
      >
        {error}
      </Alerta>
    );
  }
  if (datos === null) {
    return (
      <Cargando texto="Cargando las plantillas de correo…">
        <Silueta forma="bloque" alto={84} />
        <Silueta forma="bloque" alto={48} />
        <Silueta forma="tarjeta" alto={420} />
      </Cargando>
    );
  }
  const roles = ROLES.map((r) => ({
    ...r,
    nombre: textoDeMarca(nombreDeRol(r.rol, r.nombre, marca.tipo), marca),
    plantillas: plantillas.filter((p) => p.rol === r.rol),
  })).filter((r) => r.plantillas.length > 0);
  const actual = plantillas.find((p) => p.clave === clave) ?? roles[0]?.plantillas[0];
  if (actual === undefined) {
    return <Vacio texto="No hay plantillas de correo en tu alcance." icono="correo" />;
  }
  const borrador = borradores[actual.clave] ?? borradorDe(actual);

  const olvidarBorrador = (k: string) => {
    setBorradores((bs) => Object.fromEntries(Object.entries(bs).filter(([c]) => c !== k)));
  };
  const reemplazar = (p: Plantilla) => {
    setDatos(
      (d) => d && { ...d, plantillas: d.plantillas.map((x) => (x.clave === p.clave ? p : x)) },
    );
  };

  function abrir(k: string) {
    setClave(k);
    setErroresApi({});
    // Si el editor quedó debajo de la lista (celular), se lleva a la vista.
    const nodo = trabajo.current;
    const lista = nodo?.previousElementSibling;
    if (nodo && lista instanceof HTMLElement && nodo.offsetTop > lista.offsetTop) {
      requestAnimationFrame(() => {
        nodo.scrollIntoView({ block: 'start' });
      });
    }
  }

  async function alternar(p: Plantilla) {
    setCambiando(p.clave);
    try {
      const r = await guardarPlantilla(p.clave, { activa: !p.activa });
      reemplazar(r);
      avisar(
        'exito',
        r.activa ? `«${p.nombre}» está activa.` : `«${p.nombre}» está desactivada: ya no se envía.`,
      );
    } catch (e) {
      avisar('error', mensajeDeError(e, 'No pudimos cambiar la plantilla.'));
    } finally {
      setCambiando(null);
    }
  }

  async function alternarRol(rol: RolCorreo, activa: boolean) {
    setCambiando(rol);
    try {
      setDatos(await activarRol(rol, activa));
      avisar(
        'exito',
        activa
          ? 'Plantillas de este rol activadas.'
          : 'Plantillas desactivadas. Las de seguridad siguen activas.',
      );
    } catch (e) {
      avisar('error', mensajeDeError(e, 'No pudimos cambiar las plantillas.'));
    } finally {
      setCambiando(null);
    }
  }

  async function correr(accion: AccionEditor, tarea: () => Promise<string>, falla: string) {
    setOcupado(accion);
    setErroresApi({});
    try {
      avisar('exito', await tarea());
    } catch (e) {
      const campos: ErroresPlantilla = {};
      if (e instanceof ErrorApi) {
        for (const { campo, mensaje } of e.campos) {
          // «config.valor» también es del momento de envío.
          const raiz = campo.split('.')[0];
          if (raiz === 'asunto' || raiz === 'mensaje' || raiz === 'boton' || raiz === 'config') {
            campos[raiz] ??= mensaje;
          }
        }
      }
      if (Object.keys(campos).length > 0) setErroresApi(campos);
      else avisar('error', mensajeDeError(e, falla));
    } finally {
      setOcupado(null);
    }
  }

  const guardar = (p: Plantilla, cambios: CambiosPlantilla) =>
    correr(
      'guardar',
      async () => {
        reemplazar(await guardarPlantilla(p.clave, cambios));
        olvidarBorrador(p.clave);
        return `Se guardaron los cambios de «${p.nombre}».`;
      },
      'No pudimos guardar los cambios.',
    );
  const probar = (p: Plantilla) =>
    correr(
      'probar',
      async () => (await probarPlantilla(p.clave)).mensaje,
      'No pudimos enviar la prueba.',
    );
  const restablecer = (p: Plantilla) =>
    correr(
      'restablecer',
      async () => {
        reemplazar(await restablecerPlantilla(p.clave));
        olvidarBorrador(p.clave);
        return `«${p.nombre}» volvió al texto original.`;
      },
      'No pudimos volver al original.',
    );

  const errores = { ...erroresApi, ...validar(actual, borrador) };
  const texto = sinTildes(busqueda.trim());

  const panel = (rol: RolCorreo, todas: readonly Plantilla[]) => {
    const visibles = todas.filter((p) => sinTildes(`${p.nombre} ${p.asunto}`).includes(texto));
    const conInterruptor = todas.some((p) => p.puede.activar);
    return (
      <div className={estilos.cuerpo}>
        <div className={estilos.lista}>
          <div className={estilos.buscador}>
            <Icono nombre="lupa" tamano={18} />
            <input
              type="search"
              className="fs-campo__control"
              placeholder="Buscar plantilla"
              aria-label="Buscar plantilla"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
              }}
            />
          </div>
          {conInterruptor ? (
            <div className={estilos.masivas}>
              {[true, false].map((activa) => (
                <Boton
                  key={String(activa)}
                  variante="secundario"
                  disabled={
                    cambiando !== null ||
                    todas.every((p) => !p.puede.activar || p.activa === activa)
                  }
                  onClick={() => void alternarRol(rol, activa)}
                >
                  {activa ? 'Activar todas' : 'Desactivarlas'}
                </Boton>
              ))}
            </div>
          ) : null}
          {visibles.length === 0 ? (
            <p className={estilos.sinResultados} role="status">
              No hay plantillas con ese nombre.
            </p>
          ) : (
            <ul className={estilos.items} aria-label="Plantillas">
              {visibles.map((p) => (
                <li
                  key={p.clave}
                  className={p.clave === actual.clave ? estilos.elegida : undefined}
                >
                  <button
                    type="button"
                    className={estilos.item}
                    aria-current={p.clave === actual.clave ? 'true' : undefined}
                    onClick={() => {
                      abrir(p.clave);
                    }}
                  >
                    <IconoDiseno diseno={p.diseno} />
                    <span>
                      <b>{p.nombre}</b>
                      <small>
                        {[
                          p.fija ? 'Siempre activa' : p.activa ? 'Activa' : 'Desactivada',
                          p.nueva ? 'Nueva' : null,
                          sinGuardar.has(p.clave) ? 'Sin guardar' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                  </button>
                  {p.puede.activar ? (
                    <Interruptor
                      encendido={p.activa}
                      etiqueta={`Enviar «${p.nombre}»`}
                      ocupado={cambiando === p.clave}
                      alCambiar={() => {
                        if (cambiando === null) void alternar(p);
                      }}
                    />
                  ) : (
                    <span
                      className={estilos.candado}
                      title={p.fija ? 'Siempre activa' : 'La maneja NOVIT'}
                    >
                      <Icono nombre="candado" tamano={18} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div ref={trabajo} className={estilos.trabajo}>
          <EditorPlantilla
            key={actual.clave}
            plantilla={actual}
            borrador={borrador}
            errores={errores}
            ocupado={ocupado}
            alCambiar={(cambio) => {
              setErroresApi({});
              setBorradores((bs) => ({ ...bs, [actual.clave]: { ...borrador, ...cambio } }));
            }}
            alGuardar={() => void guardar(actual, cambiosDe(actual, borrador))}
            alProbar={() => void probar(actual)}
            alRestablecer={() => {
              // Sin nada guardado que perder, basta con descartar lo escrito.
              if (esOriginal(actual)) olvidarBorrador(actual.clave);
              else setConfirmarOriginal(true);
            }}
          />
          <VistaPrevia plantilla={actual} borrador={borrador} modo={datos.modo_pruebas} />
        </div>
      </div>
    );
  };

  return (
    <div className={estilos.pantalla}>
      <CabeceraPantalla
        descripcion={
          <p>
            {esNovit
              ? 'Elige un rol, cambia el texto y mira el correo al instante.'
              : 'Elige qué avisos se envían y cuándo.'}
          </p>
        }
        acciones={
          esNovit ? (
            <Boton
              variante="secundario"
              onClick={() => {
                setVerHistorial(true);
              }}
            >
              <Icono nombre="reloj" />
              Historial de cambios
            </Boton>
          ) : null
        }
      />
      <div className={estilos.tablero}>
        {esNovit ? (
          <BarraPruebas
            modo={datos.modo_pruebas}
            avisar={avisar}
            alCambiar={(modo_pruebas) => {
              setDatos((d) => d && { ...d, modo_pruebas });
            }}
          />
        ) : null}
        <div className={estilos.roles}>
          <Pestanas
            etiqueta="Plantillas por rol"
            seleccionInicial={actual.rol}
            pestanas={roles.map((r) => ({
              id: r.rol,
              etiqueta: `${r.nombre} (${String(r.plantillas.length)})`,
              contenido: r.rol === actual.rol ? panel(r.rol, r.plantillas) : null,
            }))}
            onCambio={(rol) => {
              setBusqueda('');
              setErroresApi({});
              setClave(roles.find((r) => r.rol === rol)?.plantillas[0]?.clave ?? null);
            }}
          />
        </div>
      </div>

      <div className={estilos.avisos} aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {esNovit ? (
        <Historial
          abierto={verHistorial}
          alCerrar={() => {
            setVerHistorial(false);
          }}
        />
      ) : null}
      <Ventana
        abierta={confirmarOriginal}
        titulo="¿Volver al original?"
        descripcion={`«${actual.nombre}» recupera el texto y el momento de envío originales. Lo que cambiaste se pierde.`}
        alCerrar={() => {
          setConfirmarOriginal(false);
        }}
        acciones={
          <>
            <Boton
              variante="secundario"
              onClick={() => {
                setConfirmarOriginal(false);
              }}
            >
              Cancelar
            </Boton>
            <Boton
              onClick={() => {
                setConfirmarOriginal(false);
                void restablecer(actual);
              }}
            >
              Sí, volver al original
            </Boton>
          </>
        }
      />
    </div>
  );
}
