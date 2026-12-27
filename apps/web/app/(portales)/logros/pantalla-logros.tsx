'use client';
/**
 * Logros (HU-T10, #88; DF §4.10; RN-LOG-01 a RN-LOG-08, P-133 #254): nivel con su nombre y los puntos
 * que faltan para el siguiente, racha en semanas, las 9 insignias (obtenidas y por obtener), los
 * últimos movimientos de puntos y «Cómo ganar puntos». Solo datos propios. Del prototipo queda fuera
 * «#3 en tu planta»: los demás solo ven el ranking de comunidad (RN-LOG-08).
 */
import { COMO_GANAR_PUNTOS, PUNTOS_POR_MOTIVO } from '@novit/reglas';
import { Alerta, Anillo, BarraProgreso, Cargando, Silueta, Vacio } from '@novit/ui';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { fechaLima } from '../../../lib/cursos';
import { tituloEjercicio } from '../../../lib/clase-leccion';
import { cuandoFue, ICONO_INSIGNIA, type Logros, miles, misLogros } from '../../../lib/logros';
import estilos from './logros.module.css';

export function PantallaLogros() {
  return (
    <PortalConSesion portal="trabajador" titulo="Logros">
      {() => <MisLogros />}
    </PortalConSesion>
  );
}

function MisLogros() {
  const [datos, setDatos] = useState<Logros | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void misLogros().then((r) => {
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
      <Cargando texto="Cargando tus logros…" className={estilos.carga}>
        <Silueta forma="tarjeta" alto={140} />
        <Silueta ancho="45%" alto={20} />
        <span className={estilos.insignias}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Silueta key={i} forma="tarjeta" alto={150} />
          ))}
        </span>
      </Cargando>
    );
  }

  const { nivel, siguiente_nivel: siguiente } = datos;
  const avanceNivel =
    siguiente === null
      ? 100
      : ((datos.puntos - nivel.desde) / (siguiente.desde - nivel.desde)) * 100;

  return (
    <div className={estilos.pantalla}>
      <section className={estilos.nivel} aria-labelledby="titulo-nivel">
        {/* Anillo del nivel de la muestra: decorativo, la barra y el texto dicen lo mismo. */}
        <span className={estilos.insigniaNivel} aria-hidden="true">
          <Anillo
            valor={avanceNivel}
            etiqueta="Avance del nivel"
            centro={nivel.numero}
            tamano={88}
            tema="oscuro"
          />
        </span>
        <div className={estilos.nivelTexto}>
          <h2 id="titulo-nivel" className={estilos.nivelTitulo}>
            Nivel {nivel.numero} · {nivel.nombre}
          </h2>
          <p className={estilos.nivelPuntos} data-prueba="puntos">
            {miles(datos.puntos)} puntos
            {siguiente !== null && datos.faltan !== null
              ? ` · ${miles(datos.faltan)} pts para alcanzar el Nivel ${String(siguiente.numero)}`
              : ' · Alcanzaste el nivel más alto'}
          </p>
          <BarraProgreso
            valor={avanceNivel}
            etiqueta={
              siguiente === null
                ? 'Nivel más alto alcanzado'
                : `Avance hacia el Nivel ${String(siguiente.numero)} · ${siguiente.nombre}`
            }
            mostrarValor={false}
          />
        </div>
        <div className={estilos.racha}>
          <span className={estilos.rachaValor}>
            <span aria-hidden="true">🔥 </span>
            {datos.racha_semanas}
          </span>
          <span className={estilos.rachaEtiqueta}>
            {datos.racha_semanas === 1 ? 'semana de racha' : 'semanas de racha'}
          </span>
        </div>
      </section>

      <section aria-labelledby="titulo-insignias">
        <h2 id="titulo-insignias" className={estilos.subtitulo}>
          Insignias · {datos.insignias_obtenidas} de {datos.insignias_total} obtenidas
        </h2>
        <ul className={estilos.insignias} aria-label="Insignias">
          {datos.insignias.map((i) => (
            <li
              key={i.clave}
              className={
                i.obtenida ? estilos.insignia : `${estilos.insignia} ${estilos.porObtener}`
              }
              data-insignia={i.clave}
              data-obtenida={i.obtenida}
            >
              <span className={estilos.icono} aria-hidden="true">
                {ICONO_INSIGNIA[i.clave] ?? '🏅'}
              </span>
              <h3 className={estilos.insigniaNombre}>{i.nombre}</h3>
              <p className={estilos.insigniaDescripcion}>{i.descripcion}</p>
              <span className={i.obtenida ? estilos.chipObtenida : estilos.chipPendiente}>
                {i.obtenida && i.obtenida_en !== null
                  ? `Obtenida el ${fechaLima(i.obtenida_en)}`
                  : 'Por obtener'}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className={estilos.columnas}>
        <section className={estilos.panel} aria-labelledby="titulo-movimientos">
          <h2 id="titulo-movimientos" className={estilos.panelTitulo}>
            Puntos recientes
          </h2>
          {datos.movimientos.length === 0 ? (
            <Vacio
              icono="logros"
              texto="Aún no tienes puntos. Completa una lección para empezar a sumar."
            />
          ) : (
            <ul className={estilos.movimientos} aria-label="Puntos recientes">
              {datos.movimientos.map((m) => (
                <li key={m.id} className={estilos.movimiento}>
                  <div>
                    <p className={estilos.movimientoTexto}>{tituloEjercicio(m.descripcion)}</p>
                    <p className={estilos.movimientoFecha}>{cuandoFue(m.creado_en)}</p>
                  </div>
                  <span className={estilos.movimientoPuntos}>+{m.puntos} pts</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={estilos.comoGanar} aria-labelledby="titulo-como-ganar">
          <h2 id="titulo-como-ganar" className={estilos.comoGanarTitulo}>
            Cómo ganar puntos
          </h2>
          <ul className={estilos.reglas}>
            {COMO_GANAR_PUNTOS.map((c) => (
              <li key={c.motivo} className={estilos.regla}>
                <span>{c.texto}</span>
                <b>+{PUNTOS_POR_MOTIVO[c.motivo]}</b>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
