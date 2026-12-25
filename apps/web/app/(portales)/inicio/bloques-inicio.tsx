'use client';
/**
 * Columna de Inicio con lo de la etapa 4 (T-73 #418; DF §4.2, decisión #155; prototipo `is.inicio`):
 * «Mi racha» (T-159 #598; RN-LOG-04), «Próximo evento», solo si hay uno, con «Asistiré» o «Cancelar» (RN-COM-05), «Novedades de tus comunidades» y «Tus
 * logros» (RN-LOG-05, RN-LOG-08). Cuántas novedades, qué evento y qué insignias, y los vacíos, siguen
 * la propuesta de P-175 (#425).
 *
 * Rendimiento en 3G (§11, P-173): esta columna se monta cuando lo principal de Inicio ya está en
 * pantalla, y mientras carga no dice «Cargando…»: deja su espacio con aria-busy.
 */
import { Alerta, Anillo, Boton, Vacio } from '@novit/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { asistir } from '../../../lib/comunidades';
import { inicioVisto, recordarInicio } from '../../../lib/descargas';
import {
  consejoDeRacha,
  datosComunidadesInicio,
  extracto,
  fechaProximoEvento,
  insigniasRecientes,
  type Novedad,
  semanasDeRacha,
  verboNovedad,
} from '../../../lib/inicio';
import { cuandoFue, ICONO_INSIGNIA, type Logros, miles, misLogros } from '../../../lib/logros';
import estilos from './inicio.module.css';

const NO_CARGO = 'No pudimos cargar este bloque.';

type Estado<T> =
  { fase: 'cargando' } | { fase: 'error' } | { fase: 'oculto' } | { fase: 'listo'; datos: T };

/** Día y mes del evento para la caja de fecha decorativa de la muestra (la fecha completa va al lado). */
function cajaFecha(fechaHora: string): { dia: string; mes: string } {
  const fecha = new Date(fechaHora);
  const parte = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', ...o }).format(fecha);
  return { dia: parte({ day: 'numeric' }), mes: parte({ month: 'short' }).replace('.', '') };
}

/** Avance hacia el siguiente nivel (0 a 100), como la barra de Logros. */
export function avanceDelNivel(d: Logros): number {
  const siguiente = d.siguiente_nivel;
  if (siguiente === null) return 100;
  return ((d.puntos - d.nivel.desde) / (siguiente.desde - d.nivel.desde)) * 100;
}

const enlacePublicacion = (n: Novedad) =>
  `/comunidades?${new URLSearchParams({ comunidad: n.comunidad.id, publicacion: n.publicacion.id }).toString()}`;

interface ComunidadesInicio {
  comunidades: number;
  novedades: Novedad[];
  evento: Novedad | null;
}

/** T-116 (#525): lo último que vio; un evento que ya pasó no se muestra. */
function comunidadesVistas(usuarioId: string): Estado<ComunidadesInicio> {
  const datos = inicioVisto(usuarioId, 'comunidades') as ComunidadesInicio | null;
  if (datos === null) return { fase: 'cargando' };
  const fecha = datos.evento?.publicacion.evento?.fecha;
  const vigente = fecha !== undefined && new Date(fecha).getTime() > Date.now();
  return { fase: 'listo', datos: vigente ? datos : { ...datos, evento: null } };
}

function logrosVistos(usuarioId: string): Estado<Logros> {
  const datos = inicioVisto(usuarioId, 'logros') as Logros | null;
  return datos === null ? { fase: 'cargando' } : { fase: 'listo', datos };
}

export function BloquesInicio({ usuarioId, ahora }: { usuarioId: string; ahora?: Date }) {
  const [comunidad, setComunidad] = useState(() => comunidadesVistas(usuarioId));
  const [logros, setLogros] = useState(() => logrosVistos(usuarioId));

  const cargarComunidades = useCallback(async () => {
    const r = await datosComunidadesInicio(ahora);
    setComunidad(r.ok ? { fase: 'listo', datos: r.datos } : { fase: 'error' });
    if (r.ok) recordarInicio(usuarioId, 'comunidades', r.datos);
  }, [ahora, usuarioId]);

  useEffect(() => {
    let vigente = true;
    void datosComunidadesInicio(ahora).then((r) => {
      if (!vigente) return;
      setComunidad(r.ok ? { fase: 'listo', datos: r.datos } : { fase: 'error' });
      if (r.ok) recordarInicio(usuarioId, 'comunidades', r.datos);
    });
    void misLogros().then((r) => {
      if (!vigente) return;
      // Sin el rol trabajador, GET /me/logros responde 403: el bloque no se muestra (RN-LOG-08).
      if (r.ok) {
        setLogros({ fase: 'listo', datos: r.datos });
        recordarInicio(usuarioId, 'logros', r.datos);
      } else setLogros({ fase: r.estado === 403 ? 'oculto' : 'error' });
    });
    return () => {
      vigente = false;
    };
  }, [ahora, usuarioId]);

  return (
    <>
      <div className={estilos.columna}>
        <MiRacha estado={logros} />
        <ProximoEvento estado={comunidad} recargar={cargarComunidades} />
        <TusLogros estado={logros} />
      </div>
      <div className={estilos.debajo}>
        <Novedades estado={comunidad} />
      </div>
    </>
  );
}

function ProximoEvento({
  estado,
  recargar,
}: {
  estado: Estado<{ evento: Novedad | null }>;
  recargar: () => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambiar = async (id: string, asistire: boolean) => {
    setOcupado(true);
    setError(null);
    const r = await asistir(id, asistire);
    if (!r.ok) setError(r.error.mensaje);
    await recargar();
    setOcupado(false);
  };

  const evento = estado.fase === 'listo' ? estado.datos.evento : null;
  const e = evento?.publicacion.evento ?? null;
  const lleno = e !== null && e.cupos !== null && e.inscritos >= e.cupos;
  // T-159 (#598): el bloque aparece solo si hay un evento; si no carga, ya lo avisa Novedades.
  if (evento === null || e === null) return null;
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-evento">
      <h2 id="titulo-evento" className={estilos.bloqueTitulo}>
        Próximo evento
      </h2>
      <div className={estilos.evento}>
        <span className={estilos.fecha} aria-hidden="true">
          <b>{cajaFecha(e.fecha).dia}</b>
          <small>{cajaFecha(e.fecha).mes}</small>
        </span>
        <div className={estilos.eventoDatos}>
          <p className={estilos.eventoTitulo}>{extracto(evento.publicacion.texto)}</p>
          <p className={estilos.tarjetaTexto}>
            {fechaProximoEvento(e.fecha)}
            {e.lugar ? ` · ${e.lugar}` : ''}
          </p>
          <p className={estilos.tarjetaTexto}>
            {evento.comunidad.nombre} ·{' '}
            {e.cupos === null
              ? `${String(e.inscritos)} ${e.inscritos === 1 ? 'inscrito' : 'inscritos'}`
              : `${String(e.inscritos)} de ${String(e.cupos)} inscritos`}
          </p>
        </div>
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      {e.asistire ? (
        <p className={estilos.eventoAcciones}>
          <span className={estilos.confirmado}>✓ Asistirás</span>
          <Boton
            variante="texto"
            className={estilos.eventoBoton}
            disabled={ocupado}
            onClick={() => void cambiar(evento.publicacion.id, false)}
          >
            Cancelar
          </Boton>
        </p>
      ) : lleno ? (
        <p className={estilos.tarjetaTexto}>No quedan cupos.</p>
      ) : (
        <Boton
          variante="primario"
          className={estilos.eventoBoton}
          disabled={ocupado}
          onClick={() => void cambiar(evento.publicacion.id, true)}
        >
          Asistiré
        </Boton>
      )}
    </section>
  );
}

/** T-159 (#598): la racha de RN-LOG-04 con sus semanas y qué hacer para no perderla. */
function MiRacha({ estado }: { estado: Estado<Logros> }) {
  if (estado.fase !== 'listo') return null;
  const { racha_semanas: racha } = estado.datos;
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-racha">
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-racha" className={estilos.bloqueTitulo}>
          Mi racha
        </h2>
        <p className={estilos.tarjetaTexto}>
          {racha} {racha === 1 ? 'semana' : 'semanas'}
        </p>
      </div>
      <div className={estilos.semanas} aria-hidden="true">
        {semanasDeRacha(estado.datos).map((s) => (
          <span key={s.lunes} data-hecha={s.hecha ? '' : undefined}>
            <i>{s.hecha ? '✓' : ''}</i>
            {s.lunes}
          </span>
        ))}
      </div>
      <p className={estilos.tarjetaTexto}>{consejoDeRacha(estado.datos)}</p>
    </section>
  );
}

function Novedades({ estado }: { estado: Estado<{ novedades: Novedad[] }> }) {
  return (
    <section
      className={estilos.tarjeta}
      aria-labelledby="titulo-novedades"
      aria-busy={estado.fase === 'cargando'}
    >
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-novedades" className={estilos.bloqueTitulo}>
          Novedades de tus comunidades
        </h2>
        {estado.fase === 'listo' && estado.datos.novedades.length > 0 ? (
          <Link href="/comunidades" className={estilos.verTodo}>
            Ver comunidades
          </Link>
        ) : null}
      </div>
      {estado.fase === 'error' ? <p className={estilos.tarjetaTexto}>{NO_CARGO}</p> : null}
      {estado.fase === 'listo' && estado.datos.novedades.length === 0 ? (
        <Vacio
          className={estilos.vacioCompacto}
          icono="comunidades"
          texto="Aún no hay novedades en tus comunidades."
          accion={
            <Link href="/comunidades" className="fs-boton fs-boton--secundario">
              Ver comunidades
            </Link>
          }
        />
      ) : null}
      {estado.fase === 'listo' && estado.datos.novedades.length > 0 ? (
        <ul className={estilos.novedades} aria-labelledby="titulo-novedades">
          {estado.datos.novedades.map((n) => (
            <li key={n.publicacion.id} className={estilos.novedad}>
              <span className={estilos.iniciales} aria-hidden="true">
                {n.publicacion.autor.iniciales}
              </span>
              <div className={estilos.novedadCuerpo}>
                <p className={estilos.novedadTexto}>
                  <b>{n.publicacion.autor.nombre}</b> {verboNovedad(n.publicacion)}{' '}
                  <b>{n.comunidad.nombre}</b>:{' '}
                  <Link href={enlacePublicacion(n)}>«{extracto(n.publicacion.texto)}»</Link>
                </p>
                <p className={estilos.novedadCuando}>{cuandoFue(n.publicacion.creado_en)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function TusLogros({ estado }: { estado: Estado<Logros> }) {
  if (estado.fase === 'oculto') return null;
  const datos = estado.fase === 'listo' ? estado.datos : null;
  const recientes = datos ? insigniasRecientes(datos.insignias) : [];
  return (
    <section
      className={estilos.tarjeta}
      aria-labelledby="titulo-logros"
      aria-busy={estado.fase === 'cargando'}
    >
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-logros" className={estilos.bloqueTitulo}>
          Tus logros
        </h2>
        {datos ? (
          <Link href="/logros" className={estilos.verTodo}>
            Ver mis logros
          </Link>
        ) : null}
      </div>
      {estado.fase === 'error' ? <p className={estilos.tarjetaTexto}>{NO_CARGO}</p> : null}
      {datos ? (
        <>
          <div className={estilos.nivel}>
            {/* El anillo es decorativo: el nivel y los puntos se leen al lado. */}
            <span className={estilos.nivelAnillo} aria-hidden="true">
              <Anillo
                valor={avanceDelNivel(datos)}
                etiqueta="Avance del nivel"
                centro={datos.nivel.numero}
                tamano={56}
              />
            </span>
            <div>
              <p className={estilos.nivelNombre}>
                Nivel {datos.nivel.numero} · {datos.nivel.nombre}
              </p>
              <p className={estilos.tarjetaTexto}>
                {miles(datos.puntos)} puntos
                {datos.siguiente_nivel !== null && datos.faltan !== null
                  ? ` · ${miles(datos.faltan)} pts para alcanzar el Nivel ${String(datos.siguiente_nivel.numero)}`
                  : ' · Alcanzaste el nivel más alto'}
              </p>
            </div>
          </div>
          {recientes.length === 0 ? (
            <Vacio
              className={estilos.vacioCompacto}
              icono="logros"
              texto="Aún no tienes insignias."
            />
          ) : (
            <ul className={estilos.insignias} aria-label="Insignias recientes">
              {recientes.map((i) => (
                <li key={i.clave} className={estilos.insignia}>
                  <span aria-hidden="true">{ICONO_INSIGNIA[i.clave] ?? '🏅'}</span> {i.nombre}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}
