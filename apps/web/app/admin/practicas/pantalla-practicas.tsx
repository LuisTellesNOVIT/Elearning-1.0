'use client';
/**
 * Prácticas en el puesto (T-170 #621; modelo aprobado por NOVIT el 26/12/2026). El supervisor y el admin
 * de empresa registran (RN-PRA-05); los administradores configuran (RN-PRA-01) y todos ven los
 * resultados de su alcance (RN-PRA-09).
 */
import { AVISO_PRACTICA_REGISTRO } from '@novit/reglas';
import { Alerta, Cargando, Pestanas, type Portal, Silueta } from '@novit/ui';
import { useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { leerConfiguracion } from './api';
import { useCarga } from './carga';
import { ConfiguracionPracticas } from './configuracion-practicas';
import estilos from './practicas.module.css';
import { RegistrarPracticas } from './registrar-practicas';
import { ReportePracticas } from './reporte-practicas';

export function PantallaPracticas({ portal }: { portal: Extract<Portal, 'admin' | 'consola'> }) {
  return (
    <PortalConSesion portal={portal} titulo="Prácticas">
      {(perfil) => <ContenidoPracticas permisos={perfil.permisos} />}
    </PortalConSesion>
  );
}

export function ContenidoPracticas({ permisos }: { permisos: readonly string[] }) {
  // Los paneles quedan montados: al volver a Resultados se piden de nuevo.
  const [visita, setVisita] = useState(0);
  const configura = permisos.includes('empresa.configurar');
  const registra = permisos.includes('practica.registrar');
  const pestanas = [
    ...(registra
      ? [
          {
            id: 'registrar',
            etiqueta: 'Registrar',
            contenido: <RegistrarPracticas deEmpresa={configura} />,
          },
        ]
      : []),
    { id: 'resultados', etiqueta: 'Resultados', contenido: <ReportePracticas key={visita} /> },
    ...(configura
      ? [{ id: 'configuracion', etiqueta: 'Configuración', contenido: <Configuracion /> }]
      : []),
  ];
  return (
    <div className={estilos.pantalla}>
      <Pestanas
        etiqueta="Prácticas"
        pestanas={pestanas}
        onCambio={() => {
          setVisita((n) => n + 1);
        }}
      />
      <p className={estilos.apoyo}>{AVISO_PRACTICA_REGISTRO}</p>
    </div>
  );
}

function Configuracion() {
  const { datos, error } = useCarga(leerConfiguracion, 'No pudimos cargar la configuración.');
  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando la configuración…">
        <Silueta forma="tarjeta" alto={420} />
      </Cargando>
    );
  }
  return <ConfiguracionPracticas inicial={datos} />;
}
