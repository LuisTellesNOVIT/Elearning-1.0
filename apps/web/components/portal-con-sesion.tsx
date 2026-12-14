'use client';
/**
 * Marco de los portales con la sesión del usuario (HU-T01, #59): pide el perfil con GET /me,
 * filtra el menú por sus permisos y ofrece «Cerrar sesión». Sin sesión vuelve al login; con la
 * contraseña por cambiar, a la pantalla de cambio (primer ingreso).
 */
import { Alerta, Boton, filtrarMenu, MarcoPortal, type Portal } from '@novit/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { cerrarSesion, destinoDe, llamarApi, tokenVigente } from '../lib/sesion';
import { CampanaConSesion } from './campana-con-sesion';

export interface Perfil {
  nombres: string;
  apellido_paterno: string;
  roles: string[];
  permisos: string[];
  portal: Portal;
  debe_cambiar_password: boolean;
  empresa: {
    id: string;
    razon_social: string;
    nombre_portal: string | null;
    /** URL firmada de 15 minutos (P-117, #216). */
    logo_url: string | null;
  } | null;
}

/** Acciones del marco que una pantalla puede usar (p. ej. Personalización, HU-A13 #83). */
export interface AccionesPortal {
  /** Actualiza la marca de la empresa en la cabecera sin recargar la página. */
  actualizarEmpresa: (empresa: NonNullable<Perfil['empresa']>) => void;
}

const NOMBRE_ROL: Record<string, string> = {
  superadmin: 'Superadministrador',
  admin_aseguradora: 'Administrador de aseguradora',
  admin_empresa: 'Administrador de empresa',
  supervisor: 'Supervisor',
  trabajador: 'Trabajador',
};

const ORDEN_ROLES = [
  'superadmin',
  'admin_aseguradora',
  'admin_empresa',
  'supervisor',
  'trabajador',
];

export function PortalConSesion({
  portal,
  titulo,
  children,
}: {
  portal: Portal;
  titulo: string;
  children: (perfil: Perfil, acciones: AccionesPortal) => ReactNode;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Si el componente se desmonta antes de la respuesta, no se actualiza el estado.
    const montado = { valor: true };
    void (async () => {
      const sesion = await tokenVigente();
      if (!sesion) {
        router.replace('/ingresar');
        return;
      }
      const r = await llamarApi<Perfil>('/me', { metodo: 'GET', token: sesion.token });
      if (!montado.valor) return;
      if (!r.ok) {
        if (r.estado === 401) router.replace('/ingresar');
        else setError(r.error.mensaje);
        return;
      }
      // Cada portal es de sus roles; otro rol va a su propia entrada.
      if (r.datos.debe_cambiar_password || r.datos.portal !== portal) {
        router.replace(destinoDe(r.datos));
        return;
      }
      setPerfil(r.datos);
    })();
    return () => {
      montado.valor = false;
    };
  }, [portal, router]);

  async function salir() {
    await cerrarSesion();
    router.replace('/ingresar');
  }

  if (error) {
    return (
      <main className="contenedor">
        <Alerta tono="error">{error}</Alerta>
        <Link href="/ingresar">Volver a ingresar</Link>
      </main>
    );
  }
  if (!perfil) {
    return (
      <main className="contenedor" aria-busy="true">
        <p role="status">Cargando…</p>
      </main>
    );
  }

  const rolPrincipal = ORDEN_ROLES.find((r) => perfil.roles.includes(r)) ?? 'trabajador';
  return (
    <MarcoPortal
      portal={portal}
      opciones={filtrarMenu(portal, perfil.permisos)}
      rutaActual={ruta}
      titulo={titulo}
      usuario={{
        nombre: `${perfil.nombres} ${perfil.apellido_paterno}`,
        detalle: NOMBRE_ROL[rolPrincipal] ?? '',
      }}
      empresa={portal === 'consola' ? null : perfil.empresa}
      Enlace={Link}
      acciones={
        <>
          <CampanaConSesion />
          <Boton variante="secundario" onClick={() => void salir()}>
            Cerrar sesión
          </Boton>
        </>
      }
    >
      {children(perfil, {
        actualizarEmpresa: (empresa) => {
          setPerfil((actual) => (actual === null ? actual : { ...actual, empresa }));
        },
      })}
    </MarcoPortal>
  );
}
