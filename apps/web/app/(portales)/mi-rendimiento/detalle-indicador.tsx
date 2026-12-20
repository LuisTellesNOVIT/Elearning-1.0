'use client';
/**
 * Detalle de un indicador de Mi rendimiento (NOVIT, 20/12/2026): su valor, cómo se calcula y los datos
 * que lo forman, curso por curso. Los datos llegan con GET /me/rendimiento (`sustento`).
 */
import { Boton } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { fechaCorta, fechaLima } from '../../../lib/cursos';
import { conDecimal, type Rendimiento } from '../../../lib/logros';
import estilos from './rendimiento.module.css';

export type Indicador = 'avance' | 'promedio' | 'horas' | 'certificados';

interface Fila {
  clave: string;
  curso: string;
  nota: string;
  valor: string;
}

interface Detalle {
  titulo: string;
  valor: string;
  regla: string;
  /** La operación con sus números; null si no hay datos. */
  cuenta: string | null;
  filas: Fila[];
  vacio: string;
}

const plural = (n: number, uno: string, varios: string) => `${String(n)} ${n === 1 ? uno : varios}`;
const suma = (numeros: number[]) => numeros.reduce((a, n) => a + n, 0);

/** «45 min», «2 h» o «1 h 20 min». */
export function duracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${String(m)} min`;
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`;
}

export function detalleDe(indicador: Indicador, d: Rendimiento): Detalle {
  const { avance, notas, horas, certificados } = d.sustento;
  switch (indicador) {
    case 'avance': {
      const hechas = suma(avance.map((a) => a.completadas));
      const total = suma(avance.map((a) => a.lecciones));
      return {
        titulo: 'Avance general',
        valor: d.avance_general === null ? '—' : `${String(d.avance_general)} %`,
        regla: 'Lecciones que completaste entre todas las lecciones de tus cursos asignados.',
        cuenta:
          d.avance_general === null
            ? null
            : `${String(hechas)} de ${plural(total, 'lección', 'lecciones')} = ${String(d.avance_general)} %`,
        filas: avance.map((a, i) => ({
          clave: String(i),
          curso: a.curso,
          nota: `${String(a.completadas)} de ${plural(a.lecciones, 'lección', 'lecciones')}`,
          valor: `${String(Math.round((a.completadas / a.lecciones) * 100))} %`,
        })),
        vacio: 'Aún no tienes cursos con lecciones.',
      };
    }
    case 'promedio':
      return {
        titulo: 'Promedio de notas',
        valor: d.promedio_notas === null ? '—' : `${conDecimal(d.promedio_notas)} de 20`,
        regla: `Promedio de las notas finales que obtuviste en ${String(d.anio)}. Las de otros años no cuentan.`,
        cuenta:
          d.promedio_notas === null
            ? null
            : `${conDecimal(suma(notas.map((n) => n.nota)))} puntos ÷ ${plural(notas.length, 'evaluación', 'evaluaciones')} = ${conDecimal(d.promedio_notas)}`,
        filas: notas.map((n, i) => ({
          clave: String(i),
          curso: n.curso,
          nota: `${fechaLima(n.fecha)} · nota mínima ${conDecimal(n.nota_minima)}`,
          valor: conDecimal(n.nota),
        })),
        vacio: `Aún no tienes notas finales en ${String(d.anio)}.`,
      };
    case 'horas': {
      const minutos = suma(horas.map((h) => h.minutos));
      return {
        titulo: 'Horas del año',
        valor: `${conDecimal(d.horas_anio)} h`,
        regla: `Duración de las lecciones que completaste en ${String(d.anio)}.`,
        cuenta:
          horas.length === 0
            ? null
            : `${plural(suma(horas.map((h) => h.lecciones)), 'lección', 'lecciones')} = ${duracion(minutos)} (${conDecimal(d.horas_anio)} h)`,
        filas: horas.map((h, i) => ({
          clave: String(i),
          curso: h.curso,
          nota: plural(h.lecciones, 'lección completada', 'lecciones completadas'),
          valor: duracion(h.minutos),
        })),
        vacio: `Aún no completas lecciones en ${String(d.anio)}.`,
      };
    }
    case 'certificados':
      return {
        titulo: 'Certificados',
        valor: plural(d.certificados.vigentes, 'vigente', 'vigentes'),
        regla:
          'Certificados que siguen siendo válidos hoy. Los que están por vencer se cuentan aparte.',
        cuenta:
          certificados.length === 0
            ? null
            : `${plural(d.certificados.vigentes, 'vigente', 'vigentes')} y ${String(d.certificados.por_vencer)} por vencer`,
        filas: certificados.map((c) => ({
          clave: c.codigo,
          curso: c.curso,
          nota: `${c.codigo} · vence el ${fechaCorta(c.vence_en)}`,
          valor: c.estado === 'por_vencer' ? 'Por vencer' : 'Vigente',
        })),
        vacio: 'Aún no tienes certificados vigentes.',
      };
  }
}

export function DetalleIndicador({
  indicador,
  datos,
  onCerrar,
}: {
  indicador: Indicador;
  datos: Rendimiento;
  onCerrar: () => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  // La ventana nativa retiene el foco, se cierra con Esc y devuelve el foco al indicador.
  useEffect(() => {
    const v = ventana.current;
    if (v && !v.open) v.showModal();
  }, []);
  const d = detalleDe(indicador, datos);

  return (
    <dialog
      ref={ventana}
      className={estilos.ventana}
      aria-labelledby="titulo-detalle"
      onClose={onCerrar}
      onClick={(e) => {
        // Un clic fuera del contenido cae en la propia ventana: es el fondo.
        if (e.target === e.currentTarget) ventana.current?.close();
      }}
    >
      <div className={estilos.ventanaContenido}>
        <h2 id="titulo-detalle" className={estilos.ventanaTitulo}>
          {d.titulo}
        </h2>
        <p className={estilos.ventanaValor}>{d.valor}</p>
        <div className={estilos.calculo}>
          <p>{d.regla}</p>
          {d.cuenta === null ? null : (
            <p>
              <strong>{d.cuenta}</strong>
            </p>
          )}
        </div>
        {d.filas.length === 0 ? (
          <p className={estilos.vacio}>{d.vacio}</p>
        ) : (
          <ul className={estilos.sustento} aria-label={`Sustento de ${d.titulo}`}>
            {d.filas.map((f) => (
              <li key={f.clave}>
                <span className={estilos.sustentoCurso}>
                  {f.curso}
                  <span className={estilos.sustentoNota}>{f.nota}</span>
                </span>
                <span className={estilos.sustentoValor}>{f.valor}</span>
              </li>
            ))}
          </ul>
        )}
        {indicador === 'certificados' ? (
          <p>
            <Link href="/certificados">Ir a Mis certificados</Link>
          </p>
        ) : null}
        <Boton variante="secundario" onClick={() => ventana.current?.close()}>
          Cerrar
        </Boton>
      </div>
    </dialog>
  );
}
