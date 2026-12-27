'use client';
/**
 * Encuesta por enlace (HU-T07, #84; CP-ENC-04, CP-ENC-05): la marca de la aseguradora con el logo de
 * la empresa, el formulario y los avisos de RN-ENC-06 («Esta encuesta ya fue respondida.» /
 * «Este enlace venció.», 410) o del enlace que no existe (404, P-148 #294).
 */
import { Alerta, LogoAseguradora, nombreVisibleEmpresa, PieOperador } from '@novit/ui';
import { useEffect, useState } from 'react';
import { useMarca, useMarcaDe } from '../../../components/marca';
import { aseguradoraDe } from '../../../lib/marca';
import { EncuestaCerrada, FormularioEncuesta } from '../../../components/encuesta';
import {
  abrirPorEnlace,
  type EncuestaParaResponder,
  responderPorEnlace,
} from '../../../lib/encuestas';
import estilos from './encuesta-por-enlace.module.css';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'ok'; encuesta: EncuestaParaResponder }
  | { tipo: 'cerrada'; mensaje: string }
  | { tipo: 'error'; mensaje: string };

export function EncuestaPorEnlace({ token }: { token: string }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });

  // T-173 (#626): con la marca de la aseguradora del curso.
  useMarcaDe(estado.tipo === 'ok' ? estado.encuesta.aseguradora?.clave : undefined);
  const m = useMarca();

  useEffect(() => {
    let vigente = true;
    void abrirPorEnlace(token).then((r) => {
      if (!vigente) return;
      if (r.ok) setEstado({ tipo: 'ok', encuesta: r.datos });
      else if (r.estado === 410) setEstado({ tipo: 'cerrada', mensaje: r.error.mensaje });
      else setEstado({ tipo: 'error', mensaje: r.error.mensaje });
    });
    return () => {
      vigente = false;
    };
  }, [token]);

  const empresa = estado.tipo === 'ok' ? estado.encuesta.empresa : null;

  return (
    <div className={estilos.fondo}>
      <main className={estilos.columna} id="contenido">
        <div className={estilos.marca}>
          <LogoAseguradora alto={40} aseguradora={aseguradoraDe(m)} />
          {empresa?.logo_url ? (
            // URL firmada de 15 minutos del almacenamiento privado (P-117): sin optimizador de imágenes.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className={estilos.logoEmpresa}
              src={empresa.logo_url}
              alt={`Logo de ${nombreVisibleEmpresa(empresa)}`}
              height={32}
            />
          ) : null}
        </div>
        {estado.tipo === 'cargando' ? (
          <p role="status" aria-busy="true">
            Abriendo la encuesta…
          </p>
        ) : null}
        {estado.tipo === 'error' ? <Alerta tono="advertencia">{estado.mensaje}</Alerta> : null}
        {estado.tipo === 'cerrada' ? <EncuestaCerrada mensaje={estado.mensaje} /> : null}
        {estado.tipo === 'ok' ? (
          <FormularioEncuesta
            encuesta={estado.encuesta}
            enviar={(cuerpo) => responderPorEnlace(token, cuerpo)}
          />
        ) : null}
        <div className={estilos.pie}>
          <PieOperador />
        </div>
      </main>
    </div>
  );
}
