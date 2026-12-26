'use client';
/**
 * Repasos (T-160 #601; aprobado por NOVIT el 25/12/2026 con una muestra). La configuración general es de
 * la aseguradora y cada empresa puede ajustar la suya (RN-RPS-01, RN-RPS-02). El supervisor ve solo los
 * resultados de sus sedes (RN-RPS-07).
 */
import { Alerta, Cargando, Pestanas, type Portal, Silueta } from '@novit/ui';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { ErrorApi } from '../usuarios/api';
import { type ConfiguracionRepaso, leerConfiguracion } from './api';
import { ConfiguracionRepasos } from './configuracion-repasos';
import estilos from './repasos.module.css';
import { ResultadosRepasos } from './resultados-repasos';

export function PantallaRepasos({ portal }: { portal: Extract<Portal, 'admin' | 'consola'> }) {
  return (
    <PortalConSesion portal={portal} titulo="Repasos">
      {(perfil) => <ContenidoRepasos configura={perfil.permisos.includes('empresa.configurar')} />}
    </PortalConSesion>
  );
}

export function ContenidoRepasos({ configura }: { configura: boolean }) {
  return (
    <div className={estilos.pantalla}>
      <p className={estilos.descripcion}>
        Unas pocas preguntas cortas, días después de aprobar, para que lo aprendido no se olvide. No
        cambian la nota ni el certificado.
      </p>
      {configura ? (
        <Pestanas
          etiqueta="Repasos"
          pestanas={[
            { id: 'configuracion', etiqueta: 'Configuración', contenido: <Configuracion /> },
            { id: 'resultados', etiqueta: 'Resultados', contenido: <ResultadosRepasos /> },
          ]}
        />
      ) : (
        <ResultadosRepasos />
      )}
    </div>
  );
}

function Configuracion() {
  const [datos, setDatos] = useState<ConfiguracionRepaso | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const vista = { vigente: true };
    leerConfiguracion().then(
      (r) => {
        if (vista.vigente) setDatos(r);
      },
      (e: unknown) => {
        if (vista.vigente) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar la configuración.');
        }
      },
    );
    return () => {
      vista.vigente = false;
    };
  }, []);

  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando la configuración…">
        <Silueta forma="tarjeta" alto={420} />
      </Cargando>
    );
  }
  return <ConfiguracionRepasos inicial={datos} />;
}
