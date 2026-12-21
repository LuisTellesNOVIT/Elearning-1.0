'use client';
/**
 * Portal de administración › Contenido SCORM (T-49 #340, P-161 #339). Lista de solo lectura de los
 * paquetes SCORM de las lecciones de los cursos de la empresa (el superadmin ve todos): curso,
 * lección, versión, tamaño, fecha de subida y estado del procesamiento (T-19 #184), con filtro por
 * curso y «Abrir en el editor», que lleva a la lección. Subir y reemplazar siguen en el editor del
 * curso (HU-A03, RN-CUR-10). A 360 px la tabla pasa a una tarjeta por paquete.
 */
import { Alerta, Cargando, Etiqueta, Silueta } from '@novit/ui';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import {
  ErrorApi,
  fechaSubida,
  type ListaPaquetesScorm,
  listarPaquetesScorm,
  rutaEditorLeccion,
  tamanoLegible,
  tonoPaquete,
} from './api';
import estilos from './scorm.module.css';
import tabla from '../comun/tabla.module.css';

export function PantallaContenidoScorm() {
  return (
    <PortalConSesion portal="admin" titulo="Contenido SCORM">
      {(perfil) => <ContenidoScorm perfil={perfil} />}
    </PortalConSesion>
  );
}

function ContenidoScorm({ perfil }: { perfil: Perfil }) {
  const verEmpresa = perfil.roles.includes('superadmin');
  const [cursoId, setCursoId] = useState('');
  const [lista, setLista] = useState<ListaPaquetesScorm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const consulta = useRef(0);

  const cargar = useCallback(async (curso: string) => {
    const n = ++consulta.current;
    try {
      const r = await listarPaquetesScorm(curso, 1);
      if (n !== consulta.current) return;
      setLista(r);
      setError(null);
    } catch (e) {
      if (n !== consulta.current) return;
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los paquetes SCORM.');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(cursoId), 0);
    return () => {
      window.clearTimeout(t);
    };
  }, [cargar, cursoId]);

  async function verMas() {
    if (!lista) return;
    setCargandoMas(true);
    try {
      const sig = await listarPaquetesScorm(cursoId, lista.page + 1);
      setLista({ ...sig, datos: [...lista.datos, ...sig.datos] });
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar más paquetes.');
    } finally {
      setCargandoMas(false);
    }
  }

  return (
    <div className={estilos.pantalla}>
      <p className={estilos.intro}>
        Paquetes <strong>SCORM 1.2 y 2004</strong> de las lecciones de tus cursos. Para subir o
        reemplazar un paquete, ábrelo en el editor del curso.
      </p>

      {error ? <Alerta tono="error">{error}</Alerta> : null}

      <section className={estilos.tarjeta} aria-labelledby="titulo-paquetes">
        <div className={estilos.filtros}>
          <h2 id="titulo-paquetes" className={estilos.titulo}>
            Paquetes importados
            {lista ? <span className={estilos.contador}>{lista.total}</span> : null}
          </h2>
          <label className={estilos.oculto} htmlFor="filtro-curso-scorm">
            Curso
          </label>
          <select
            id="filtro-curso-scorm"
            className={`fs-campo__control ${estilos.seleccion}`}
            value={cursoId}
            onChange={(e) => {
              setCursoId(e.target.value);
            }}
          >
            <option value="">Todos los cursos</option>
            {lista?.cursos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>

        {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
        {lista === null && error === null ? (
          <Cargando texto="Cargando paquetes SCORM…">
            <Silueta forma="bloque" alto={56} />
            <Silueta lineas={3} />
          </Cargando>
        ) : lista === null ? null : lista.total === 0 ? (
          <p className={estilos.vacio}>
            {cursoId
              ? 'Este curso no tiene paquetes SCORM.'
              : 'Aún no hay paquetes SCORM. Súbelos desde el editor del curso, en una lección de tipo SCORM.'}
          </p>
        ) : (
          <div className={`fs-tabla-contenedor ${tabla.interior}`}>
            <table className="fs-tabla">
              <caption className={estilos.oculto}>
                Paquetes SCORM ({lista.total}), ordenados por curso y lección
              </caption>
              <thead>
                <tr>
                  <th scope="col">Curso</th>
                  <th scope="col">Lección</th>
                  <th scope="col">Versión</th>
                  <th scope="col">Tamaño</th>
                  <th scope="col">Subido</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className={estilos.oculto}>Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.datos.map((p) => (
                  <tr key={p.id} data-paquete={p.id}>
                    <td data-etiqueta="Curso">
                      <strong>{p.curso.titulo}</strong>
                      <span className={estilos.secundario}>
                        Código {p.curso.codigo}
                        {verEmpresa && p.empresa ? ` · ${p.empresa}` : ''}
                      </span>
                    </td>
                    <td data-etiqueta="Lección">
                      {p.leccion.titulo}
                      <span className={estilos.secundario}>
                        Módulo {p.leccion.modulo_orden} · lección {p.leccion.orden}
                      </span>
                    </td>
                    <td data-etiqueta="Versión">
                      {p.version_scorm ? `SCORM ${p.version_scorm}` : '—'}
                    </td>
                    <td data-etiqueta="Tamaño">{tamanoLegible(p.bytes)}</td>
                    <td data-etiqueta="Subido">{fechaSubida(p.subido_en)}</td>
                    <td data-etiqueta="Estado">
                      <Etiqueta tono={tonoPaquete(p.estado.codigo)}>{p.estado.etiqueta}</Etiqueta>
                      {p.error ? <span className={estilos.motivo}>{p.error}</span> : null}
                    </td>
                    <td className={estilos.acciones}>
                      <Link
                        className={estilos.accion}
                        href={rutaEditorLeccion(p)}
                        aria-label={`Abrir en el editor la lección ${p.leccion.titulo} de ${p.curso.titulo}`}
                      >
                        Abrir en el editor
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {lista && lista.datos.length < lista.total ? (
          <button
            type="button"
            className={estilos.verMas}
            disabled={cargandoMas}
            onClick={() => void verMas()}
          >
            Ver más paquetes ({lista.datos.length} de {lista.total})
          </button>
        ) : null}
      </section>
    </div>
  );
}
