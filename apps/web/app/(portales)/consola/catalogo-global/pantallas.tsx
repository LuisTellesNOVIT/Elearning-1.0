'use client';
/**
 * Consola › Catálogo global (HU-S02, #91; DF §6.2; P-139 #260). Solo el superadmin (curso.gestionar,
 * decisión #120; RN-SEG-08). Lista los cursos del catálogo general en todo estado con su uso y abre
 * las mismas pantallas del editor, del banco y de la evaluación del portal del admin. No se
 * construye «Compartir un curso»: un curso general publicado lo ven todas las empresas.
 */
import {
  Alerta,
  BarraFiltros,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  Etiqueta,
  Silueta,
  Vacio,
} from '@novit/ui';
import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import { ContenidoBanco } from '../../../admin/banco-de-preguntas/pantalla-banco';
import { EditorCurso } from '../../../admin/cursos/[id]/editor-curso';
import { ContenidoEvaluacion } from '../../../admin/cursos/[id]/evaluacion/pantalla-evaluacion';
import {
  type CursoLista,
  ErrorApi,
  ESTADOS,
  type EstadoCurso,
  pedir,
} from '../../../admin/cursos/api';
import { CabeceraPantalla } from '../../../admin/comun/cabecera-pantalla';
import tabla from '../../../admin/comun/tabla.module.css';
import estilos from '../../../admin/cursos/cursos.module.css';
import { FormularioCurso } from '../../../admin/cursos/pantalla-cursos';
import { ProveedorRutasEditor, RUTAS_CONSOLA } from '../../../admin/cursos/rutas-editor';
import { CantidadPreguntas } from './cantidad-preguntas';
import { useTexto } from '../../../../components/marca';

/** Fila de «Catálogo global»: GET /gestion/cursos?catalogo=general. */
export interface CursoGlobal extends CursoLista {
  empresas_con_matriculas: number;
}

const OPCIONES_ESTADO = (Object.keys(ESTADOS) as EstadoCurso[]).map((e) => ({
  valor: e,
  etiqueta: ESTADOS[e].etiqueta,
}));

const numero = (n: number) => (n === 0 ? '—' : n.toLocaleString('es-PE'));

function EnConsola({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <PortalConSesion portal="consola" titulo={titulo}>
      {() => <ProveedorRutasEditor value={RUTAS_CONSOLA}>{children}</ProveedorRutasEditor>}
    </PortalConSesion>
  );
}

export function PantallaCatalogoGlobal() {
  return (
    <EnConsola titulo="Catálogo global">
      <ListaCatalogoGlobal />
    </EnConsola>
  );
}

export function PantallaCursoGlobal({ id }: { id: string }) {
  return (
    <EnConsola titulo="Catálogo global · Editor de curso">
      <EditorCurso id={id} />
    </EnConsola>
  );
}

export function PantallaBancoGlobal({ cursoId }: { cursoId: string }) {
  return (
    <EnConsola titulo="Catálogo global · Banco de preguntas">
      <ContenidoBanco cursoInicial={cursoId} />
    </EnConsola>
  );
}

export function PantallaEvaluacionGlobal({ cursoId }: { cursoId: string }) {
  return (
    <EnConsola titulo="Catálogo global · Editor de evaluación">
      <ContenidoEvaluacion cursoId={cursoId} />
    </EnConsola>
  );
}

function ListaCatalogoGlobal() {
  const tx = useTexto();
  const [filtros, setFiltros] = useState({ q: '', estado: '' });
  const [cursos, setCursos] = useState<CursoGlobal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);

  const cargar = useCallback(async () => {
    const parametros = new URLSearchParams({ catalogo: 'general' });
    if (filtros.q.trim() !== '') parametros.set('q', filtros.q.trim());
    if (filtros.estado !== '') parametros.set('estado', filtros.estado);
    try {
      setCursos(await pedir<CursoGlobal[]>(`/gestion/cursos?${parametros.toString()}`));
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el catálogo global.');
    }
  }, [filtros]);

  useEffect(() => {
    const temporizador = setTimeout(() => {
      void cargar();
    }, 250);
    return () => {
      clearTimeout(temporizador);
    };
  }, [cargar]);

  if (creando) {
    return (
      <FormularioCurso
        alCancelar={() => {
          setCreando(false);
        }}
      />
    );
  }

  return (
    <div className={estilos.pantalla}>
      {/* T-95 (#473, ficha D5): como la lista de Cursos de T-94: cabecera con «+ Crear curso»,
          filtros en fila y la tabla adaptable en tarjeta. */}
      <CabeceraPantalla
        descripcion={
          <p>
            {tx(
              'Cursos de NOVIT para todas las empresas. Un curso publicado aparece en el catálogo de todas; su banco de preguntas y su evaluación los edita solo NOVIT.',
            )}
          </p>
        }
        acciones={
          <Boton
            onClick={() => {
              setCreando(true);
            }}
          >
            + Crear curso
          </Boton>
        }
      />
      <CantidadPreguntas />
      <BarraFiltros>
        <CampoTexto
          type="search"
          etiqueta="Buscar"
          placeholder="Buscar por título o código…"
          value={filtros.q}
          onChange={(evento) => {
            setFiltros((f) => ({ ...f, q: evento.target.value }));
          }}
        />
        <CampoSeleccion
          etiqueta="Estado"
          marcador="Todos los estados"
          opciones={OPCIONES_ESTADO}
          value={filtros.estado}
          onChange={(evento) => {
            setFiltros((f) => ({ ...f, estado: evento.target.value }));
          }}
        />
      </BarraFiltros>

      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      {cursos === null && error === null ? (
        <Cargando texto="Cargando el catálogo global…">
          <Silueta forma="tarjeta" alto={56} />
          <Silueta lineas={5} />
        </Cargando>
      ) : null}
      {cursos !== null && cursos.length === 0 ? (
        <Vacio texto="No hay cursos generales con estos filtros." icono="cursos" />
      ) : null}

      {cursos !== null && cursos.length > 0 ? (
        <div className={`fs-tabla-contenedor ${tabla.tarjeta}`}>
          <table className="fs-tabla">
            <caption className={estilos.oculto}>Cursos del catálogo global</caption>
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Curso</th>
                <th scope="col">Estado</th>
                <th scope="col">Versión</th>
                <th scope="col">{tx('Empresas con matrículas')}</th>
                <th scope="col">Matriculados</th>
                <th scope="col">% aprobado</th>
                <th scope="col">
                  <span className={estilos.oculto}>Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {cursos.map((c) => (
                <tr key={c.id}>
                  <td data-etiqueta="Código">
                    <span className={estilos.cursoDetalle}>{c.codigo}</span>
                  </td>
                  <td data-etiqueta="Curso">
                    <span className={estilos.cursoTitulo}>{c.titulo}</span>
                  </td>
                  <td data-etiqueta="Estado">
                    <Etiqueta tono={ESTADOS[c.estado].tono}>{ESTADOS[c.estado].etiqueta}</Etiqueta>
                  </td>
                  <td data-etiqueta="Versión">{c.version}</td>
                  <td data-etiqueta={tx('Empresas con matrículas')}>
                    {numero(c.empresas_con_matriculas)}
                  </td>
                  <td data-etiqueta="Matriculados">{numero(c.matriculados)}</td>
                  <td data-etiqueta="% aprobado">
                    {c.finalizacion_pct === null ? '—' : `${String(c.finalizacion_pct)}%`}
                  </td>
                  <td>
                    <Link href={RUTAS_CONSOLA.curso(c.id)} className={estilos.enlace}>
                      Abrir
                      <span className={estilos.oculto}> {c.titulo}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
