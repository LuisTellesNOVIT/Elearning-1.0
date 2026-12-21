'use client';
/**
 * Cola de moderación del portal de gestión (T-50 #361, P-166 #351; RN-COM-07; decisión #113,
 * P-158 #322). GET /reportes-contenido trae el contenido con reportes abiertos de las comunidades que
 * la persona modera: el admin, las de su empresa; el supervisor, las de tipo sede de sus sedes.
 * «Ocultar» marca los reportes revisados (el contenido queda oculto para todos menos su autor) y
 * «Descartar reportes» los descarta (vuelve a mostrarse si no quedan otros). Nadie resuelve los
 * reportes de su propio contenido.
 */
import { ETIQUETA_MOTIVO_REPORTE } from '@novit/reglas';
import { Alerta, Boton, Cargando, Etiqueta, Silueta } from '@novit/ui';
import { useCallback, useEffect, useState } from 'react';
import { type ContenidoReportado, contenidoReportado, ErrorApi, resolverReportes } from './api';
import estilos from './comunidades.module.css';
import { fechaHora, plural } from './formato';

interface Aviso {
  tono: 'exito' | 'error';
  texto: string;
}

export function ColaModeracion() {
  const [datos, setDatos] = useState<ContenidoReportado[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos((await contenidoReportado()).datos);
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el contenido reportado.');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(), 0);
    return () => {
      window.clearTimeout(t);
    };
  }, [cargar]);

  async function resolver(c: ContenidoReportado, estado: 'revisado' | 'descartado') {
    setOcupado(`${estado}:${c.id}`);
    try {
      const r = await resolverReportes(c, estado);
      setAviso({
        tono: 'exito',
        texto:
          estado === 'revisado'
            ? 'Listo: el contenido queda oculto para todos menos su autor.'
            : r.estado_contenido === 'publicada'
              ? 'Listo: descartaste los reportes y el contenido se muestra de nuevo.'
              : 'Listo: descartaste los reportes.',
      });
      await cargar();
    } catch (e) {
      setAviso({
        tono: 'error',
        texto: e instanceof ErrorApi ? e.message : 'No pudimos resolver los reportes.',
      });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-moderacion">
      <h2 id="titulo-moderacion" className={estilos.tituloSeccion}>
        Contenido reportado
      </h2>
      <p className={estilos.intro}>
        Con <strong>3 reportes</strong> una publicación o un comentario se oculta hasta que lo
        revises. Nadie resuelve los reportes de su propio contenido.
      </p>
      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      {datos === null && error === null ? (
        <Cargando texto="Cargando contenido reportado…">
          <Silueta forma="bloque" alto={56} />
          <Silueta lineas={3} />
        </Cargando>
      ) : datos === null ? null : datos.length === 0 ? (
        <p className={estilos.vacio}>No hay contenido reportado pendiente de revisión.</p>
      ) : (
        <ul className={estilos.lista} aria-label="Contenido reportado">
          {datos.map((c) => {
            const oculto = c.estado === 'oculta';
            const tipo = c.tipo === 'publicacion' ? 'Publicación' : 'Comentario';
            return (
              <li key={c.id} className={estilos.item} data-reportado={c.id}>
                <div className={estilos.fila}>
                  <p className={estilos.datos}>
                    <strong>
                      {tipo} de {c.autor.nombre}
                    </strong>
                    <span>en {c.comunidad}</span>
                  </p>
                  <Etiqueta tono={oculto ? 'advertencia' : 'neutro'}>
                    {oculto ? 'Oculto' : 'Visible'}
                  </Etiqueta>
                </div>
                <p className={estilos.texto}>{c.texto}</p>
                <p className={estilos.secundario}>
                  {plural(c.reportes_abiertos, 'reporte abierto', 'reportes abiertos')}:{' '}
                  {c.motivos.map((m) => ETIQUETA_MOTIVO_REPORTE[m]).join(', ')} · último el{' '}
                  {fechaHora(c.ultimo_reporte_en)}
                </p>
                {c.propio ? (
                  <p className={estilos.secundario}>Es tu contenido: lo revisa otro moderador.</p>
                ) : (
                  <div className={estilos.acciones}>
                    <Boton
                      variante="secundario"
                      className={estilos.accion}
                      cargando={ocupado === `revisado:${c.id}`}
                      disabled={ocupado !== null}
                      aria-label={`${oculto ? 'Mantener oculto' : 'Ocultar'}: ${tipo.toLowerCase()} de ${c.autor.nombre}`}
                      onClick={() => void resolver(c, 'revisado')}
                    >
                      {oculto ? 'Mantener oculto' : 'Ocultar'}
                    </Boton>
                    <Boton
                      variante="texto"
                      className={estilos.accion}
                      cargando={ocupado === `descartado:${c.id}`}
                      disabled={ocupado !== null}
                      aria-label={`Descartar reportes: ${tipo.toLowerCase()} de ${c.autor.nombre}`}
                      onClick={() => void resolver(c, 'descartado')}
                    >
                      Descartar reportes
                    </Boton>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
