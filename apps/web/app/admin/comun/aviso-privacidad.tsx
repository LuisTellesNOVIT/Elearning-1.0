'use client';
/**
 * RN-SEG-15 (T-172 #625): los cursos de salud que no muestran personas, con sus cantidades. La API ya no
 * los trae en las listas; aquí se explica por qué y se dan las cifras. En FeSeguros no pide ni muestra
 * nada.
 */
import { Alerta, Tarjeta } from '@novit/ui';
import { useEffect, useState } from 'react';
import { useMarca } from '../../../components/marca';
import { pedir } from '../usuarios/api';
import estilos from './aviso-privacidad.module.css';

interface Cifra {
  valor: number | null;
  texto: string;
}

export interface CifrasPrivadas {
  nivel: 'detalle' | 'sensibles' | 'cantidades';
  mensaje: string;
  cursos: { curso_id: string; titulo: string; personas: Cifra; terminaron: Cifra }[];
  familiares: Cifra | null;
}

/** Los cursos privados de quien consulta; null mientras carga, si no le aplica o si falla. */
export function useCifrasPrivadas(activo = true): CifrasPrivadas | null {
  const deSalud = useMarca().tipo === 'iafas';
  const [datos, setDatos] = useState<CifrasPrivadas | null>(null);
  useEffect(() => {
    if (!deSalud || !activo) return;
    const montado = { valor: true };
    pedir<CifrasPrivadas>('/reportes/cursos-privados').then(
      (r) => {
        if (montado.valor) setDatos(r);
      },
      () => undefined,
    );
    return () => {
      montado.valor = false;
    };
  }, [deSalud, activo]);
  return datos === null || datos.nivel === 'detalle' ? null : datos;
}

export function TablaPrivacidad({
  datos,
  cursoId,
}: {
  datos: CifrasPrivadas;
  /** Solo la cifra de este curso. */
  cursoId?: string;
}) {
  const cursos = datos.cursos.filter((c) => cursoId === undefined || c.curso_id === cursoId);
  if (cursos.length === 0 && (cursoId !== undefined || datos.nivel !== 'cantidades')) return null;
  return (
    <Tarjeta titulo={datos.nivel === 'cantidades' ? 'Cursos de salud' : 'Cursos con privacidad'}>
      <div className={estilos.contenido}>
        <Alerta tono="info">{datos.mensaje}</Alerta>
        {cursos.length > 0 ? (
          <div className="fs-tabla-contenedor">
            <table className={`fs-tabla ${estilos.tabla}`}>
              <thead>
                <tr>
                  <th scope="col">Curso</th>
                  <th scope="col" className={estilos.cifra}>
                    Personas
                  </th>
                  <th scope="col" className={estilos.cifra}>
                    Terminaron
                  </th>
                </tr>
              </thead>
              <tbody>
                {cursos.map((c) => (
                  <tr key={c.curso_id}>
                    <th scope="row">{c.titulo}</th>
                    <td className={estilos.cifra} data-columna="Personas">
                      {c.personas.texto}
                    </td>
                    <td className={estilos.cifra} data-columna="Terminaron">
                      {c.terminaron.texto}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {datos.familiares !== null && cursoId === undefined ? (
          <p>
            Familiares que participan: <strong>{datos.familiares.texto}</strong>
          </p>
        ) : null}
      </div>
    </Tarjeta>
  );
}

export function AvisoPrivacidad({
  activo = true,
  cursoId,
}: {
  activo?: boolean;
  cursoId?: string;
}) {
  const datos = useCifrasPrivadas(activo);
  return datos === null ? null : (
    <TablaPrivacidad datos={datos} {...(cursoId === undefined ? {} : { cursoId })} />
  );
}
