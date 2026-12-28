'use client';
import { Etiqueta, NavegacionPildoras, type Pildora } from '@novit/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { useMarca, useTexto } from '../../../../components/marca';
import { EnlaceMenu } from '../../../../components/enlace-menu';
import { apiClientes, type EstadoEmpresa, ETIQUETAS_ESTADO_EMPRESA, tonoEstado } from './api';
import estilos from './clientes.module.css';

/**
 * Secciones de una empresa en la consola (HU-S01 #90, T-69 a T-72, decisión de #45): las pantallas
 * del admin con `empresa_id`. «Certificados» es solo del superadmin: GET /certificados es de AE y SA
 * y el admin de aseguradora no tiene el enlace (T-71 #412).
 */
export function seccionesCliente(id: string, conCertificados: boolean): Pildora[] {
  const base = `/consola/clientes/${id}`;
  return [
    { etiqueta: 'Tablero', ruta: `${base}/tablero` },
    { etiqueta: 'Reportes', ruta: `${base}/reportes` },
    { etiqueta: 'Calificaciones', ruta: `${base}/calificaciones` },
    { etiqueta: 'Encuestas', ruta: `${base}/encuestas` },
    { etiqueta: 'Personalización', ruta: `${base}/personalizacion` },
    { etiqueta: 'Activación', ruta: `${base}/activacion` },
    ...(conCertificados ? [{ etiqueta: 'Certificados', ruta: `${base}/certificados` }] : []),
  ];
}

/**
 * Cabecera de detalle del cliente (T-95 #473, ficha D3): el enlace para volver, la razón social como
 * título con su etiqueta de estado, las acciones y las secciones de la empresa como pestañas de
 * navegación (enlaces en píldoras, no un `tablist`). La usan el detalle y sus subpáginas.
 */
export function CabeceraCliente({
  id,
  razonSocial,
  estado,
  volver,
  detalle,
  acciones,
  conCertificados,
}: {
  id: string;
  razonSocial: string;
  estado: EstadoEmpresa | null;
  volver: { ruta: string; texto: string };
  detalle?: ReactNode;
  acciones?: ReactNode;
  conCertificados: boolean;
}) {
  const ruta = usePathname();
  const tx = useTexto();
  // El panel de activación es de la planilla SCTR (T-173 #626).
  const deSalud = useMarca().tipo === 'iafas';
  return (
    <div className={estilos.encabezadoCliente}>
      <Link className={estilos.volver} href={volver.ruta}>
        {volver.texto}
      </Link>
      <div className={estilos.filaTitulo}>
        <div className={estilos.textosTitulo}>
          <div className={estilos.tituloConEstado}>
            <h2 className={estilos.titulo}>{razonSocial}</h2>
            {estado !== null ? (
              <Etiqueta tono={tonoEstado(estado)}>{tx(ETIQUETAS_ESTADO_EMPRESA[estado])}</Etiqueta>
            ) : null}
          </div>
          {detalle ? <p className={estilos.secundario}>{detalle}</p> : null}
        </div>
        {acciones ? <div className={estilos.accionesTitulo}>{acciones}</div> : null}
      </div>
      <NavegacionPildoras
        etiqueta={`Ver más de ${razonSocial}`}
        opciones={seccionesCliente(id, conCertificados).filter(
          (s) => !deSalud || !s.ruta.endsWith('/activacion'),
        )}
        rutaActual={ruta}
        Enlace={EnlaceMenu}
      />
    </div>
  );
}

/**
 * Encabezado de las pantallas de una empresa en la consola (T-70 #411; T-95 #473): «← Volver al
 * cliente», la razón social con su estado y las secciones de la empresa, para que el admin de
 * aseguradora y el superadmin sepan de qué empresa son los datos. Si el detalle no carga, queda solo
 * el enlace: la pantalla muestra su propio error.
 */
export function EncabezadoCliente({ id }: { id: string }) {
  const tx = useTexto();
  const [empresa, setEmpresa] = useState<{ razon: string; estado: EstadoEmpresa } | null>(null);
  const [superadmin, setSuperadmin] = useState(false);

  useEffect(() => {
    let vigente = true;
    apiClientes.detalle(id).then(
      (d) => {
        if (vigente) setEmpresa({ razon: d.razon_social, estado: d.estado });
      },
      () => undefined,
    );
    apiClientes.roles().then(
      (roles) => {
        if (vigente) setSuperadmin(roles.includes('superadmin'));
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [id]);

  const volver = { ruta: `/consola/clientes/${id}`, texto: tx('← Volver al cliente') };
  if (empresa === null) {
    return (
      <div className={estilos.encabezadoCliente}>
        <Link className={estilos.volver} href={volver.ruta}>
          {volver.texto}
        </Link>
      </div>
    );
  }
  return (
    <CabeceraCliente
      id={id}
      razonSocial={empresa.razon}
      estado={empresa.estado}
      volver={volver}
      conCertificados={superadmin}
    />
  );
}
