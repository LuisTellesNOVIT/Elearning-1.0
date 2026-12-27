'use client';
/**
 * Portal de administración › Rutas (HU-A07, #80): el «Constructor de rutas» del prototipo. Lista de
 * las rutas de la empresa con su estado, cursos, horas de contenido (T-78 #423), avance promedio de
 * sus trabajadores (T-82 #437; P-178 #433, punto 3) y asignaciones, y «Nueva ruta». Sin el
 * tipo, el color ni la recertificación del prototipo: no están en el modelo de datos (03 §4.3); los
 * certificados duran 1 año (RN-CER-02).
 */
import { Alerta, BarraProgreso, Cargando, Etiqueta, Silueta } from '@novit/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import {
  ErrorApi,
  ESTADOS_RUTA,
  horasDeContenido,
  listarRutas,
  plural,
  type RutaDeLista,
} from './api';
import estilos from './rutas.module.css';
import '../comun/tabla-adaptable.css';
import tabla from '../comun/tabla.module.css';
import { useTexto } from '../../../components/marca';
import { textoDeRuta } from '../../../lib/clase-leccion';

export function PantallaRutas() {
  return (
    <PortalConSesion portal="admin" titulo="Constructor de rutas">
      {() => <ListaRutas />}
    </PortalConSesion>
  );
}

function ListaRutas() {
  const tx = useTexto();
  const [rutas, setRutas] = useState<RutaDeLista[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listarRutas()
      .then((r) => {
        setRutas(r.datos);
      })
      .catch((e: unknown) => {
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar las rutas.');
      });
  }, []);

  return (
    <div className={estilos.pantalla}>
      <div className={estilos.cabecera}>
        <p className={estilos.intro}>
          {tx(
            'Arma recorridos obligatorios por puesto, área, sede o persona, con prerrequisitos y plazos. Al asignar una ruta activa, sus trabajadores quedan matriculados.',
          )}
        </p>
        <Link href="/admin/rutas/nueva" className="fs-boton fs-boton--primario">
          + Nueva ruta
        </Link>
      </div>

      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}

      <section className={estilos.tarjeta} aria-labelledby="titulo-rutas">
        <div className={estilos.tarjetaCabecera}>
          <h2 id="titulo-rutas" className={estilos.tarjetaTitulo}>
            Rutas
          </h2>
          {rutas !== null ? <span className={estilos.contador}>{rutas.length}</span> : null}
        </div>
        {rutas === null && error === null ? (
          <Cargando texto="Cargando rutas…">
            <Silueta forma="bloque" alto={56} />
            <Silueta lineas={3} />
          </Cargando>
        ) : null}
        {rutas !== null && rutas.length === 0 ? (
          <div className={estilos.vacio}>
            <p className={estilos.vacioTitulo}>Aún no hay rutas</p>
            <p>Crea la primera con «Nueva ruta».</p>
          </div>
        ) : null}
        {rutas !== null && rutas.length > 0 ? (
          <div className={`fs-tabla-contenedor ${tabla.interior}`}>
            <table className={`fs-tabla ${estilos.tabla}`}>
              <caption className={estilos.oculto}>{tx('Rutas de la empresa')}</caption>
              <thead>
                <tr>
                  <th scope="col">Ruta</th>
                  <th scope="col">Contenido</th>
                  <th scope="col">Avance</th>
                  <th scope="col">Asignaciones</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className={estilos.oculto}>Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rutas.map((r) => (
                  <tr key={r.id} data-ruta={r.nombre}>
                    <td data-etiqueta="Ruta">
                      <span className={estilos.rutaNombre}>{r.nombre}</span>
                      {r.descripcion ? (
                        <span className={estilos.secundario}>{textoDeRuta(r.descripcion)}</span>
                      ) : null}
                    </td>
                    <td data-etiqueta="Contenido">
                      {plural(r.cursos.length, 'curso', 'cursos')} ·{' '}
                      {horasDeContenido(r.duracion_min)}
                    </td>
                    <td data-etiqueta="Avance" className={estilos.avance}>
                      {r.avance_pct === null ? (
                        <>
                          <span aria-hidden="true">—</span>
                          <span className={estilos.oculto}>
                            {tx('Sin trabajadores activos asignados')}
                          </span>
                        </>
                      ) : (
                        <BarraProgreso
                          valor={r.avance_pct}
                          etiqueta={`Avance promedio de ${r.nombre}`}
                        />
                      )}
                    </td>
                    <td data-etiqueta="Asignaciones">
                      {r.asignaciones === 0
                        ? 'Sin asignar'
                        : plural(r.asignaciones, 'asignación', 'asignaciones')}
                    </td>
                    <td data-etiqueta="Estado">
                      <Etiqueta tono={ESTADOS_RUTA[r.estado].tono}>
                        {ESTADOS_RUTA[r.estado].etiqueta}
                      </Etiqueta>
                    </td>
                    <td className={estilos.acciones}>
                      <Link href={`/admin/rutas/${r.id}`} className={estilos.enlace}>
                        Editar<span className={estilos.oculto}> {r.nombre}</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}
