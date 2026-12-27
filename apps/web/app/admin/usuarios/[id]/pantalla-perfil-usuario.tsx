'use client';
/**
 * Portal de administración › Usuarios › Ver perfil (T-81 #436; P-178 #433, punto 5): datos, cursos
 * y avance de una persona, solo lectura. Los cursos y su estado son los de Calificaciones
 * (RN-CER-07). Fuera del alcance la API responde 404 (RN-SEG-08).
 */
import {
  Alerta,
  Avatar,
  BarraProgreso,
  Cargando,
  Etiqueta,
  Icono,
  Silueta,
  Vacio,
} from '@novit/ui';
import { MENSAJES_PRIVACIDAD } from '@novit/reglas';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import { fechaCorta } from '../../../../lib/cursos';
import {
  ErrorApi,
  ESTADOS,
  type EstadoCurso,
  type MatriculaDeUsuario,
  nombreCompleto,
  pedir,
  type PerfilUsuario,
  ROLES,
} from '../api';
import { textoUltimoAcceso } from '../ultimo-acceso';
import estilos from './perfil-usuario.module.css';
import '../../comun/tabla-adaptable.css';
import { useTexto } from '../../../../components/marca';

const TONO: Record<EstadoCurso, 'exito' | 'advertencia' | 'error' | 'info' | 'neutro'> = {
  aprobado: 'exito',
  por_vencer: 'advertencia',
  vencido: 'error',
  desaprobado: 'error',
  en_curso: 'info',
  no_iniciado: 'neutro',
};

export function PantallaPerfilUsuario({ usuarioId }: { usuarioId: string }) {
  return (
    <PortalConSesion portal="admin" titulo="Perfil del usuario">
      {() => <ContenidoPerfilUsuario usuarioId={usuarioId} />}
    </PortalConSesion>
  );
}

export function ContenidoPerfilUsuario({ usuarioId }: { usuarioId: string }) {
  const [perfil, setPerfil] = useState<PerfilUsuario | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    pedir<PerfilUsuario>(`/usuarios/${encodeURIComponent(usuarioId)}`)
      .then((p) => {
        if (vigente) setPerfil(p);
      })
      .catch((e: unknown) => {
        if (vigente) setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el perfil.');
      });
    return () => {
      vigente = false;
    };
  }, [usuarioId]);

  return (
    <div className={estilos.pantalla}>
      <p>
        <Link href="/admin/usuarios" className={`fs-detalle__volver ${estilos.enlace}`}>
          <Icono nombre="atras" tamano={16} />
          Volver a Usuarios
        </Link>
      </p>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      {perfil === null && error === null ? (
        <Cargando texto="Cargando perfil…">
          <Silueta forma="tarjeta" alto={160} />
          <Silueta forma="tarjeta" alto={220} />
        </Cargando>
      ) : null}
      {perfil !== null ? (
        <>
          <Datos perfil={perfil} />
          {perfil.cursos_asignados === undefined ? (
            <Cursos matriculas={perfil.matriculas} />
          ) : (
            <section className={estilos.tarjeta} aria-labelledby="cursos-usuario">
              <h2 id="cursos-usuario" className={estilos.titulo}>
                Cursos
              </h2>
              <Alerta tono="info">{MENSAJES_PRIVACIDAD.todos}</Alerta>
              <dl className={estilos.datos}>
                <div>
                  <dt>Asignados</dt>
                  <dd>{perfil.cursos_asignados}</dd>
                </div>
                <div>
                  <dt>Terminados</dt>
                  <dd>{perfil.cursos_terminados ?? 0}</dd>
                </div>
              </dl>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

function Datos({ perfil }: { perfil: PerfilUsuario }) {
  const tx = useTexto();
  const nombre = nombreCompleto(perfil);
  const datos: [string, string][] = [
    ['Documento', `${perfil.tipo_documento.toUpperCase()} ${perfil.nro_documento}`],
    ['Correo', perfil.email ?? 'Sin correo'],
    ['Celular', perfil.celular ?? 'Sin celular'],
    [tx('Sede'), perfil.sede?.nombre ?? tx('Sin sede')],
    ['Área', perfil.area?.nombre ?? 'Sin área'],
    [tx('Puesto'), perfil.puesto?.nombre ?? tx('Sin puesto')],
    ['Rol', perfil.roles.map((r) => tx(ROLES[r.clave] ?? r.clave)).join(', ')],
    ['Último acceso', textoUltimoAcceso(perfil.ultimo_acceso)],
  ];
  return (
    <section className={estilos.tarjeta} aria-labelledby="nombre-usuario">
      <div className={estilos.cabecera}>
        <Avatar nombre={nombre} foto={perfil.foto_url} tamano={56} />
        <h2 id="nombre-usuario" className={estilos.titulo}>
          {nombre}
        </h2>
        <Etiqueta tono={ESTADOS[perfil.estado].tono}>{ESTADOS[perfil.estado].etiqueta}</Etiqueta>
      </div>
      <dl className={estilos.datos}>
        {datos.map(([titulo, valor]) => (
          <div key={titulo}>
            <dt>{titulo}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
        <div>
          <dt>Avance</dt>
          <dd>
            {perfil.avance_pct === null ? (
              <>
                <span aria-hidden="true">—</span>
                <span className={estilos.oculto}>Sin cursos</span>
              </>
            ) : (
              <BarraProgreso valor={perfil.avance_pct} etiqueta={`Avance de ${nombre}`} />
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function Cursos({ matriculas }: { matriculas: readonly MatriculaDeUsuario[] }) {
  return (
    <section className={estilos.tarjeta} aria-labelledby="cursos-usuario">
      <h2 id="cursos-usuario" className={estilos.titulo}>
        Cursos{matriculas.length > 0 ? ` (${matriculas.length})` : ''}
      </h2>
      {matriculas.length === 0 ? (
        <Vacio texto="Aún no tiene cursos asignados." icono="cursos" />
      ) : (
        <div className="fs-tabla-contenedor">
          <table className={`fs-tabla ${estilos.tabla}`}>
            <caption className={estilos.oculto}>Cursos y avance</caption>
            <thead>
              <tr>
                <th scope="col">Curso</th>
                <th scope="col">Avance</th>
                <th scope="col">Estado</th>
                <th scope="col">Nota</th>
                <th scope="col">Fecha límite</th>
                <th scope="col">Vence</th>
              </tr>
            </thead>
            <tbody>
              {matriculas.map((m) => (
                <tr key={m.id}>
                  <td data-titulo="Curso" data-columna="Curso">
                    <strong>{m.curso.titulo}</strong>
                    {m.obligatorio ? <span className={estilos.secundario}>Obligatorio</span> : null}
                    {m.recertificacion !== null ? (
                      <span className={estilos.secundario}>
                        Recertificación: {m.recertificacion.estado.etiqueta} ·{' '}
                        {m.recertificacion.avance_pct} %
                      </span>
                    ) : null}
                  </td>
                  <td data-titulo="Avance" data-columna="Avance" className={estilos.avance}>
                    <BarraProgreso valor={m.avance_pct} etiqueta={`Avance en ${m.curso.titulo}`} />
                  </td>
                  <td data-titulo="Estado" data-columna="Estado">
                    <Etiqueta tono={TONO[m.estado.codigo]}>{m.estado.etiqueta}</Etiqueta>
                    {m.certificado_revocado ? (
                      <span className={estilos.secundario}>Revocado</span>
                    ) : null}
                  </td>
                  <td data-titulo="Nota" data-columna="Nota">
                    {m.nota_final === null ? '—' : m.nota_final.toFixed(1)}
                  </td>
                  <td data-titulo="Fecha límite" data-columna="Fecha límite">
                    {m.fecha_limite === null ? '—' : fechaCorta(m.fecha_limite)}
                  </td>
                  <td data-titulo="Vence" data-columna="Vence">
                    {m.vence_en === null ? '—' : fechaCorta(m.vence_en)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
