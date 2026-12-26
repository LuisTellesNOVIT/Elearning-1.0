'use client';
/**
 * «Cómo estoy» y «Mi ruta» de Inicio (T-159 #598, propuesta «Nuevo Inicio del alumno»). Solo datos
 * propios que ya existían: cursos sin aprobar y certificados (`GET /me/inicio`), encuestas por
 * responder (`GET /me/encuestas/pendientes`) y rutas asignadas (`GET /me/rutas`). Lo segundo se pide
 * cuando lo principal ya está en pantalla (§11, P-173) y, si falla, la pantalla sigue sin ese dato.
 * T-168 (#615): cada cifra abre una ventana y cada línea lleva a su curso, certificado o encuesta.
 */
import { Alerta, Cargando, Ventana } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  type CertificadoPropio,
  misCertificados,
  rutaCertificado,
} from '../../../lib/certificados';
import { fechaCorta } from '../../../lib/cursos';
import { inicioVisto, recordarInicio } from '../../../lib/descargas';
import { type EncuestaPendiente, encuestasPendientes } from '../../../lib/encuestas';
import { type DatosInicio, rutaDeInicio } from '../../../lib/inicio';
import { cursoAprobado, type MiRuta, misRutas } from '../../../lib/rutas';
import estilos from './inicio.module.css';

type Cifra = 'terminar' | 'vigentes' | 'vencer' | 'encuestas';

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

export function ComoEstoy({ usuarioId, datos }: { usuarioId: string; datos: DatosInicio }) {
  const [abierta, setAbierta] = useState<Cifra | null>(null);
  const [encuestas, setEncuestas] = useState(
    () => inicioVisto(usuarioId, 'encuestas') as EncuestaPendiente[] | null,
  );
  useEffect(() => {
    let vigente = true;
    void encuestasPendientes().then((r) => {
      if (!vigente || !r.ok) return;
      setEncuestas(r.datos.datos);
      recordarInicio(usuarioId, 'encuestas', r.datos.datos);
    });
    return () => {
      vigente = false;
    };
  }, [usuarioId]);

  // Los certificados se piden recién al abrir su ventana: Inicio no los necesita para la cifra.
  const [certificados, setCertificados] = useState<CertificadoPropio[] | string | null>(null);
  const abrir = (clave: Cifra) => {
    setAbierta(clave);
    if (clave !== 'vigentes' || Array.isArray(certificados)) return;
    setCertificados(null);
    void misCertificados().then((r) => {
      setCertificados(
        r.ok ? r.datos.datos.filter((c) => c.estado.codigo === 'vigente') : r.error.mensaje,
      );
    });
  };

  const { por_terminar, certificados_vigentes } = datos.situacion;
  const porVencer = datos.certificados_por_vencer;
  const nEncuestas = encuestas?.length ?? 0;
  const cifras: {
    clave: Cifra;
    valor: number | null;
    texto: string;
    titulo: string;
    vacio: string;
    lineas: Linea[] | string | null;
    todos?: { href: string; texto: string };
  }[] = [
    {
      clave: 'terminar',
      valor: por_terminar.length,
      texto: plural(por_terminar.length, 'curso por terminar', 'cursos por terminar'),
      titulo: 'Cursos por terminar',
      vacio: 'No tienes cursos por terminar.',
      lineas: por_terminar.map((c) => ({
        id: c.curso_id,
        href: `/cursos/${encodeURIComponent(c.curso_id)}`,
        titulo: c.titulo,
        dato: [
          c.avance_pct > 0 ? `${String(Math.round(c.avance_pct))} % avanzado` : 'Sin empezar',
          ...(c.fecha_limite === null ? [] : [`hasta el ${fechaCorta(c.fecha_limite)}`]),
        ].join(' · '),
        accion: c.avance_pct > 0 ? 'Continuar' : 'Empezar',
      })),
      todos: { href: '/mis-cursos', texto: 'Ver todos mis cursos' },
    },
    {
      clave: 'vigentes',
      valor: certificados_vigentes,
      texto: plural(certificados_vigentes, 'certificado vigente', 'certificados vigentes'),
      titulo: 'Certificados vigentes',
      vacio: 'Aún no tienes certificados vigentes. Obtienes uno al aprobar la evaluación final.',
      lineas:
        certificados_vigentes === 0
          ? []
          : Array.isArray(certificados)
            ? certificados.map((c) => ({
                id: c.id,
                href: rutaCertificado(c.id),
                titulo: c.curso.titulo,
                dato: c.vence_en === null ? '' : `Vence el ${fechaCorta(c.vence_en)}`,
                accion: 'Ver certificado',
              }))
            : certificados,
      todos: { href: '/certificados', texto: 'Ver todos mis certificados' },
    },
    {
      clave: 'vencer',
      valor: porVencer.length,
      texto: 'por vencer pronto',
      titulo: 'Certificados por vencer pronto',
      vacio: 'Ningún certificado vence pronto.',
      // Con la recertificación abierta lleva al curso; si no, a su certificado.
      lineas: porVencer.map((c) => ({
        id: c.id,
        href:
          c.recertificacion_matricula_id === null
            ? rutaCertificado(c.id)
            : `/cursos/${encodeURIComponent(c.curso.id)}`,
        titulo: c.curso.titulo,
        dato: `Vence el ${fechaCorta(c.vence_en)}`,
        accion: c.recertificacion_matricula_id === null ? 'Ver certificado' : 'Recertificar',
      })),
    },
    {
      clave: 'encuestas',
      valor: encuestas?.length ?? null,
      texto: plural(nEncuestas, 'encuesta pendiente', 'encuestas pendientes'),
      titulo: 'Encuestas pendientes',
      vacio: 'No tienes encuestas pendientes.',
      lineas: (encuestas ?? []).map((p) => ({
        id: p.envio_id,
        href: `/encuestas/${encodeURIComponent(p.envio_id)}`,
        titulo: p.curso.titulo,
        dato: `${String(p.preguntas)} ${plural(p.preguntas, 'pregunta', 'preguntas')}`,
        accion: 'Responder',
      })),
    },
  ];
  const detalle = cifras.find((c) => c.clave === abierta);
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-como-estoy">
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-como-estoy" className={estilos.bloqueTitulo}>
          Cómo estoy
        </h2>
        <p className={estilos.tarjetaTexto}>Toca un número para ver el detalle</p>
      </div>
      <div className={estilos.cifras}>
        {cifras.map((c) => (
          <button
            key={c.clave}
            type="button"
            className={estilos.cifra}
            data-cifra={c.clave}
            data-cero={c.valor === 0 ? '' : undefined}
            aria-haspopup="dialog"
            onClick={() => {
              abrir(c.clave);
            }}
          >
            <b>{c.valor ?? '–'}</b> <span>{c.texto}</span>
          </button>
        ))}
      </div>
      <Ventana
        abierta={detalle !== undefined}
        titulo={detalle?.titulo ?? 'Cómo estoy'}
        alCerrar={() => {
          setAbierta(null);
        }}
        acciones={
          detalle?.todos && detalle.valor !== 0 ? (
            <Link href={detalle.todos.href} className="fs-boton fs-boton--secundario">
              {detalle.todos.texto}
            </Link>
          ) : undefined
        }
      >
        {detalle ? <Lineas lineas={detalle.lineas} vacio={detalle.vacio} /> : null}
      </Ventana>
    </section>
  );
}

/** Una línea del detalle: toda la línea lleva a su curso, certificado o encuesta. */
interface Linea {
  id: string;
  href: string;
  titulo: string;
  dato: string;
  accion: string;
}

/** `null`: cargando; texto: el error. */
function Lineas({ lineas, vacio }: { lineas: Linea[] | string | null; vacio: string }) {
  if (lineas === null) return <Cargando texto="Cargando el detalle…" />;
  if (typeof lineas === 'string') return <Alerta tono="error">{lineas}</Alerta>;
  if (lineas.length === 0) return <p>{vacio}</p>;
  return (
    <ul className={estilos.lineas}>
      {lineas.map((l) => (
        <li key={l.id}>
          <Link href={l.href} className={estilos.linea}>
            <span>
              <b>{l.titulo}</b>
              {l.dato === '' ? null : <small>{l.dato}</small>}
            </span>
            <span className={estilos.lineaAccion}>{l.accion}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function MiRutaInicio({ usuarioId }: { usuarioId: string }) {
  const [ruta, setRuta] = useState(() => inicioVisto(usuarioId, 'ruta') as MiRuta | null);
  useEffect(() => {
    let vigente = true;
    void misRutas().then((r) => {
      if (!vigente || !r.ok) return;
      const elegida = rutaDeInicio(r.datos.datos);
      setRuta(elegida);
      recordarInicio(usuarioId, 'ruta', elegida);
    });
    return () => {
      vigente = false;
    };
  }, [usuarioId]);
  // Sin rutas asignadas no hay nada que mostrar.
  if (ruta === null) return null;
  const sigue = ruta.cursos.find((c) => !cursoAprobado(c) && !c.bloqueo.bloqueado);
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-ruta">
      <div className={estilos.bloqueCabecera}>
        <h2 id="titulo-ruta" className={estilos.bloqueTitulo}>
          Mi ruta: {ruta.nombre}
        </h2>
        <Link href="/rutas" className={estilos.verTodo}>
          Ver mis rutas
        </Link>
      </div>
      <div className={estilos.tramos} aria-hidden="true">
        {ruta.cursos.map((c) => (
          <i
            key={c.id}
            data-tramo={cursoAprobado(c) ? 'hecho' : c.avance_pct > 0 ? 'curso' : undefined}
          />
        ))}
      </div>
      <p className={estilos.tarjetaTexto}>
        {ruta.cursos_aprobados} de {ruta.cursos_total}{' '}
        {plural(ruta.cursos_total, 'curso aprobado', 'cursos aprobados')}.{' '}
        {sigue ? (
          <>
            Sigue: <Link href={`/cursos/${sigue.id}`}>{sigue.titulo}</Link>.
          </>
        ) : ruta.cursos.every(cursoAprobado) ? (
          '¡Completaste tu ruta!'
        ) : null}
      </p>
    </section>
  );
}
