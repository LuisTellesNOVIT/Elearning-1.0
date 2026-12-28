'use client';
/**
 * Mis rutas (HU-T11, #85; DF §4.11): las rutas activas asignadas al trabajador, con su avance (cursos
 * aprobados ÷ cursos de la ruta) y sus cursos en orden con su estado (RN-CER-07) y su fecha límite.
 * Un curso con prerrequisito sin aprobar se ve con candado y «Primero aprueba X» y no se abre
 * (RN-RUT-04, P-109 #208, P-143 #276); los demás llevan a su curso. Sin rutas: estado vacío
 * (CP-RUT-13). Del prototipo quedan fuera el examen integrador, el diploma y la insignia de ruta, que
 * la especificación no tiene.
 */
import { MENSAJES_MIS_RUTAS } from '@novit/reglas';
import { Alerta, BarraProgreso, Cargando, Etiqueta, Silueta, Vacio } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import cursos from '../../../components/cursos.module.css';
import { useTexto } from '../../../components/marca';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { textoDeRuta } from '../../../lib/clase-leccion';
import { duracion, etiquetaTarjeta, fechaCorta, tonoEstado } from '../../../lib/cursos';
import {
  accionRuta,
  type CursoDeMiRuta,
  cursoAprobado,
  type MiRuta,
  misRutas,
} from '../../../lib/rutas';
import estilos from './rutas.module.css';

export function PantallaMisRutas() {
  return (
    <PortalConSesion portal="trabajador" titulo="Mis rutas">
      {() => <MisRutas />}
    </PortalConSesion>
  );
}

function MisRutas() {
  const t = useTexto();
  const [datos, setDatos] = useState<MiRuta[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void misRutas().then((r) => {
      if (!vigente) return;
      if (r.ok) setDatos(r.datos.datos);
      else setError(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, []);

  if (error) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando tus rutas…">
        <span className={estilos.grilla}>
          {[0, 1].map((i) => (
            <Silueta key={i} forma="tarjeta" alto={320} />
          ))}
        </span>
      </Cargando>
    );
  }
  if (datos.length === 0) {
    return (
      <Vacio
        icono="rutas"
        texto={MENSAJES_MIS_RUTAS.sinRutas}
        detalle={
          <>
            Revisa <Link href="/mis-cursos">Mis cursos</Link>.
          </>
        }
      />
    );
  }

  return (
    <div className={cursos.pantalla}>
      <div className={estilos.encabezado}>
        <p className={cursos.introduccion}>
          {t('Recorridos de cursos en orden que te asignó tu empresa.')}
        </p>
        <Link className={estilos.enlaceCatalogo} href="/catalogo">
          Ver catálogo →
        </Link>
      </div>
      <ul className={estilos.grilla} aria-label="Mis rutas">
        {datos.map((r) => (
          <li key={r.id}>
            <TarjetaRuta ruta={r} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function TarjetaRuta({ ruta }: { ruta: MiRuta }) {
  const accion = accionRuta(ruta);
  const cantidad = ruta.cursos_total === 1 ? '1 curso' : `${String(ruta.cursos_total)} cursos`;
  return (
    <article className={estilos.tarjeta} data-ruta={ruta.id} aria-labelledby={`ruta-${ruta.id}`}>
      <header className={estilos.cabecera}>
        <p className={estilos.marca}>Ruta</p>
        <h2 id={`ruta-${ruta.id}`} className={estilos.titulo}>
          {ruta.nombre}
        </h2>
        <p className={estilos.meta}>
          {cantidad} · {duracion(ruta.duracion_min)}
        </p>
      </header>
      <div className={estilos.cuerpo}>
        {ruta.descripcion ? (
          <p className={estilos.descripcion}>{textoDeRuta(ruta.descripcion)}</p>
        ) : null}
        <Recorrido cursos={ruta.cursos} />
        <div>
          <p className={estilos.avance}>
            <span>{ruta.avance_pct} % completado</span>
            <span>
              {ruta.cursos_aprobados} de {ruta.cursos_total} cursos
            </span>
          </p>
          <BarraProgreso
            valor={ruta.avance_pct}
            etiqueta={`Avance de la ruta ${ruta.nombre}`}
            mostrarValor={false}
          />
        </div>
        <ol className={estilos.cursos} aria-label={`Cursos de ${ruta.nombre}`}>
          {ruta.cursos.map((c) => (
            <li key={c.id}>
              <CursoDeRuta curso={c} />
            </li>
          ))}
        </ol>
        <div className={estilos.pie}>
          {accion.href === null ? (
            <span className={estilos.completada}>{accion.texto}</span>
          ) : (
            <Link
              className={estilos.boton}
              href={accion.href}
              aria-label={`${accion.texto}: ${ruta.nombre}`}
            >
              {accion.texto}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

/** Recorrido del prototipo: un punto por curso (✓ aprobado, 🔒 con candado, su número si no). */
function Recorrido({ cursos: lista }: { cursos: CursoDeMiRuta[] }) {
  return (
    <div className={estilos.recorrido} aria-hidden="true">
      <p className={estilos.recorridoTitulo}>Recorrido</p>
      <div className={estilos.nodos}>
        {lista.map((c, i) => (
          <span key={c.id} className={estilos.nodoGrupo}>
            <span
              className={estilos.nodo}
              data-estado={cursoAprobado(c) ? 'aprobado' : c.bloqueo.bloqueado ? 'bloqueado' : ''}
            >
              {cursoAprobado(c) ? '✓' : c.bloqueo.bloqueado ? '🔒' : String(i + 1)}
            </span>
            {i < lista.length - 1 ? <span className={estilos.conector} /> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

function CursoDeRuta({ curso: c }: { curso: CursoDeMiRuta }) {
  const aprobado = cursoAprobado(c);
  const bloqueado = c.bloqueo.bloqueado;
  const meta = [duracion(c.duracion_min)];
  if (c.fecha_limite) meta.push(`fecha límite ${fechaCorta(c.fecha_limite)}`);
  return (
    <div className={estilos.curso} data-curso={c.id} data-bloqueado={bloqueado ? 'si' : 'no'}>
      <span
        className={estilos.insignia}
        data-estado={aprobado ? 'aprobado' : bloqueado ? 'bloqueado' : ''}
        aria-hidden="true"
      >
        {aprobado ? '✓' : bloqueado ? '🔒' : '○'}
      </span>
      <div className={estilos.cursoTexto}>
        {bloqueado ? (
          <span className={estilos.cursoTitulo}>{c.titulo}</span>
        ) : (
          <Link className={estilos.cursoTitulo} href={`/cursos/${encodeURIComponent(c.id)}`}>
            {c.titulo}
          </Link>
        )}
        <span className={estilos.cursoMeta}>{meta.join(' · ')}</span>
        {bloqueado ? (
          <span className={cursos.bloqueo}>
            <span aria-hidden="true">🔒 </span>
            {c.bloqueo.mensaje}
          </span>
        ) : null}
      </div>
      <Etiqueta tono={tonoEstado(c.estado_visible.codigo)}>{etiquetaTarjeta(c)}</Etiqueta>
    </div>
  );
}
