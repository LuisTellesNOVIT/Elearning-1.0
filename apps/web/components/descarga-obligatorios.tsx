'use client';
/**
 * «Modo offline para obra y mina» de Mis cursos con «⬇ Descargar obligatorios» (T-85 #440; P-178
 * #433, punto 10; RN-PRO-07; prototipo `is.cursos`). Muestra el tamaño total antes de confirmar y
 * baja los cursos en secuencia con la misma descarga por curso de P-118 (lib/descargas.ts). Sin
 * cursos obligatorios descargables no aparece. T-109 (#515): el panel se abre con el botón «Sin
 * señal» de los filtros; se cierra con Escape, con el mismo botón o al pulsar fuera.
 */
import { cursosObligatoriosPorDescargar, MENSAJES_DESCARGA, tamanoLegible } from '@novit/reglas';
import { Alerta, Icono } from '@novit/ui';
import { useEffect, useId, useRef, useState } from 'react';
import type { MiMatricula } from '../lib/cursos';
import {
  type CursoDescargado,
  descargarCursos,
  type DescargaPreparada,
  ErrorDescarga,
  ErrorSecuencia,
  prepararCursos,
} from '../lib/descargas';
import estilos from './cursos.module.css';
import { useTexto } from './marca';

type Paso =
  | { tipo: 'inicio' }
  | { tipo: 'preparando' }
  | { tipo: 'confirmar'; preparadas: DescargaPreparada[] }
  | { tipo: 'descargando'; numero: number; total: number; titulo: string };

const suma = (lista: readonly { bytes: number }[]) => lista.reduce((n, c) => n + c.bytes, 0);

export function DescargaObligatorios({
  usuarioId,
  matriculas,
  descargados,
  onEnMarcha,
  onCambio,
}: {
  usuarioId: string;
  matriculas: readonly MiMatricula[];
  descargados: readonly CursoDescargado[];
  /** Avisa si la descarga está en marcha (opcional; T-90 #466 sacó la descarga de las tarjetas). */
  onEnMarcha?: (enMarcha: boolean) => void;
  onCambio: () => void;
}) {
  const tx = useTexto();
  const [paso, setPaso] = useState<Paso>({ tipo: 'inicio' });
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const idTitulo = useId();
  const idPanel = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setAbierto(false);
      boton.current?.focus();
    };
    document.addEventListener('pointerdown', alPulsar);
    document.addEventListener('keydown', alTeclear);
    return () => {
      document.removeEventListener('pointerdown', alPulsar);
      document.removeEventListener('keydown', alTeclear);
    };
  }, [abierto]);

  const enCelular = descargados.map((d) => d.curso_id);
  const pendientes = cursosObligatoriosPorDescargar(matriculas, enCelular);
  const obligatorioDescargado = matriculas.some(
    (m) => m.obligatorio && enCelular.includes(m.curso.id),
  );
  // Los bloqueados no se bajan todavía (RN-RUT-04): se dice cuáles antes de confirmar.
  const bloqueados = matriculas.filter(
    (m) => m.obligatorio && m.bloqueo.bloqueado && m.curso.lecciones_descargables > 0,
  );
  if (pendientes.length === 0 && !obligatorioDescargado) return null;

  const fallo = (e: unknown) => {
    setPaso({ tipo: 'inicio' });
    setAbierto(true); // El error se ve aunque el panel se haya cerrado durante la descarga.
    const mensaje = e instanceof ErrorDescarga ? e.message : MENSAJES_DESCARGA.fallo;
    setError(e instanceof ErrorSecuencia ? `${e.titulo}: ${mensaje}` : mensaje);
  };

  async function preparar() {
    setError(null);
    setPaso({ tipo: 'preparando' });
    onEnMarcha?.(true);
    try {
      const preparadas = await prepararCursos(pendientes.map((m) => m.curso));
      setPaso({ tipo: 'confirmar', preparadas });
    } catch (e) {
      fallo(e);
      onEnMarcha?.(false);
    }
  }

  async function descargar(preparadas: DescargaPreparada[]) {
    try {
      await descargarCursos(
        usuarioId,
        preparadas,
        (numero, titulo) => {
          setPaso({ tipo: 'descargando', numero, total: preparadas.length, titulo });
        },
        onCambio,
      );
      setPaso({ tipo: 'inicio' });
    } catch (e) {
      fallo(e);
    } finally {
      onEnMarcha?.(false);
    }
  }

  return (
    <div ref={raiz} className={estilos.offlineRaiz}>
      <button
        ref={boton}
        type="button"
        className={estilos.offlineAbrir}
        aria-expanded={abierto}
        aria-controls={idPanel}
        onClick={() => {
          setAbierto((v) => !v);
        }}
      >
        <Icono nombre="bajar" tamano={16} />
        {paso.tipo === 'descargando'
          ? `Descargando ${paso.numero} de ${paso.total}…`
          : `Sin señal${descargados.length > 0 ? ` · ${descargados.length}` : ''}`}
      </button>
      <section
        id={idPanel}
        className={estilos.offline}
        aria-labelledby={idTitulo}
        hidden={!abierto}
      >
        <div className={estilos.offlineFila}>
          <div>
            <h2 id={idTitulo} className={estilos.offlineTitulo}>
              {tx('Modo offline para obra y mina')}
            </h2>
            <p>
              Descarga tus cursos y estúdialos sin señal. {descargados.length}{' '}
              {descargados.length === 1 ? 'descargado' : 'descargados'}
              {descargados.length > 0 ? ` · ${tamanoLegible(suma(descargados))}` : ''}
            </p>
            <div role="status">
              {paso.tipo === 'descargando' ? (
                <p>
                  Descargando curso {paso.numero} de {paso.total}: {paso.titulo}…
                </p>
              ) : pendientes.length === 0 && bloqueados.length === 0 ? (
                <p>{MENSAJES_DESCARGA.obligatoriosListos}</p>
              ) : null}
            </div>
          </div>
          {pendientes.length > 0 && (paso.tipo === 'inicio' || paso.tipo === 'preparando') ? (
            <button
              type="button"
              className={estilos.offlineBoton}
              disabled={paso.tipo === 'preparando'}
              onClick={() => void preparar()}
            >
              {paso.tipo === 'preparando'
                ? 'Calculando el tamaño…'
                : MENSAJES_DESCARGA.botonObligatorios}
            </button>
          ) : null}
        </div>
        {paso.tipo === 'confirmar' ? (
          <div
            className={estilos.offlineConfirmar}
            role="group"
            aria-label="Confirmar la descarga de los obligatorios"
          >
            <p>
              Se {paso.preparadas.length === 1 ? 'guardará' : 'guardarán'} en tu celular{' '}
              {paso.preparadas.length}{' '}
              {paso.preparadas.length === 1
                ? 'curso obligatorio'
                : 'cursos obligatorios, uno por uno'}{' '}
              ({tamanoLegible(suma(paso.preparadas))} en total):
            </p>
            <ul>
              {paso.preparadas.map((p) => (
                <li key={p.detalle.id}>
                  {p.detalle.titulo} · {tamanoLegible(p.bytes)}
                </li>
              ))}
            </ul>
            {bloqueados.map((m) => (
              <p key={m.id}>
                No se incluye {m.curso.titulo}: {m.bloqueo.mensaje}
              </p>
            ))}
            <div className={estilos.descargaBotones}>
              <button
                type="button"
                className="fs-boton fs-boton--primario"
                onClick={() => void descargar(paso.preparadas)}
              >
                Descargar {tamanoLegible(suma(paso.preparadas))}
              </button>
              <button
                type="button"
                className="fs-boton fs-boton--secundario"
                onClick={() => {
                  setPaso({ tipo: 'inicio' });
                  onEnMarcha?.(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : null}
        {error ? <Alerta tono="error">{error}</Alerta> : null}
      </section>
    </div>
  );
}
