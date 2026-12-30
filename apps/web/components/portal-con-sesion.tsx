'use client';
/**
 * Marco de los portales con la sesión del usuario (HU-T01, #59): pide el perfil con GET /me,
 * filtra el menú por sus permisos y ofrece «Cerrar sesión». Sin sesión vuelve al login; con la
 * contraseña por cambiar, a la pantalla de cambio (primer ingreso).
 *
 * HU-T13 (#86, P-118 #217): sin red el portal del trabajador abre con el perfil guardado y el aviso
 * «Estás sin conexión»; al volver la señal envía el avance pendiente (RN-PRO-06). Cerrar sesión borra
 * las descargas de este celular y, si queda avance sin enviar sin red, avisa que se perderá (CP-PRO-24).
 *
 * T-89 (#465; P-185 #464): la foto (o las iniciales) y el nombre van arriba a la derecha, con el menú
 * «Mi perfil» y «Cerrar sesión» del marco.
 *
 * T-110 (#517): al cambiar de pantalla el marco usa el perfil recordado en memoria; antes quedaba en
 * blanco hasta recibir otra vez GET /me y recién entonces se pedían los datos.
 */
import { MENSAJES_DESCARGA, type MarcaPortal, textoDeMarca, vocabularioDe } from '@novit/reglas';
import {
  Alerta,
  filtrarMenu,
  MarcoPortal,
  opcionOtroPortal,
  type Portal,
  puedeEntrar,
} from '@novit/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { misMatriculas } from '../lib/cursos';
import {
  anotarCierrePendiente,
  borrarDatosSinConexion,
  cursosDescargados,
  hayCierrePendiente,
  perfilSinConexion,
  recordarPerfil,
  revisarVencimientos,
  sinRed,
} from '../lib/descargas';
import { enviarPendientes, hayPendientes } from '../lib/reproductor';
import { aseguradoraDe, marcaDelPerfil, rutaIngresar } from '../lib/marca';
import {
  cerrarSesion,
  destinoDe,
  haySesionEnMemoria,
  llamarApi,
  perfilEnMemoria,
  recordarPerfilDeSesion,
  sesionSinRed,
  tokenVigente,
  usuarioDeSesion,
} from '../lib/sesion';
import { olvidarDestino, recordarDestino } from '../lib/volver';
import { BuscadorCabecera } from './buscador-cabecera';
import { CampanaConSesion } from './campana-con-sesion';
import { PasoCompania, SelectorCompania, useCompania } from './compania';
import { EnlaceMenu } from './enlace-menu';
import { completarCierrePendiente } from './cierre-pendiente';
import { ContextoConexion } from './conexion';
import { useMarca } from './marca';
import { fueraDeMarca, opcionesDeMarca } from './menu-marca';

export interface Perfil {
  id: string;
  nombres: string;
  apellido_paterno: string;
  roles: string[];
  permisos: string[];
  portal: Portal;
  debe_cambiar_password: boolean;
  /** Nombre de su puesto; un perfil guardado para ver sin conexión puede no traerlo. */
  puesto?: string | null;
  /** Foto de perfil con URL firmada de 15 minutos (P-185 #464); sin foto, null. */
  foto_url?: string | null;
  empresa: {
    id: string;
    razon_social: string;
    /** `cliente` o `plan_salud` (RN-ORG-10); un perfil guardado puede no traerlo. */
    tipo?: string;
    nombre_portal: string | null;
    /** URL firmada de 15 minutos (P-117, #216). */
    logo_url: string | null;
  } | null;
  /** Marca del usuario (T-172 #625); el superadmin no tiene, y un perfil guardado puede no traerla. */
  aseguradora?: AseguradoraPerfil | null;
  /** Titular y su familia (T-172 #625), solo en planes de salud. */
  familia?: Familia | null;
}

export interface AseguradoraPerfil {
  clave: string;
  tipo: 'seguros' | 'iafas';
  razon_social: string;
  nombre_portal: string;
}

export interface Familia {
  titular: boolean;
  integrantes: {
    id: string;
    nombre: string;
    parentesco: 'conyuge' | 'hijo' | 'padre_madre' | 'otro' | null;
    cursos_aprobados: number;
    cursos_en_curso: number;
  }[];
}

/** Acciones del marco que una pantalla puede usar (p. ej. Personalización, HU-A13 #83). */
export interface AccionesPortal {
  /** Actualiza la marca de la empresa en la cabecera sin recargar la página. */
  actualizarEmpresa: (empresa: NonNullable<Perfil['empresa']>) => void;
  /** «Cerrar sesión» del marco, con el aviso del avance sin enviar (Mi perfil, HU-T12 #89). */
  cerrarSesion: () => void;
  /** Cambia la foto de la cabecera al subirla o quitarla en Mi perfil (P-185 #464). */
  actualizarFoto: (fotoUrl: string | null) => void;
}

const NOMBRE_ROL: Record<string, string> = {
  superadmin: 'Superadministrador',
  admin_aseguradora: 'Administrador de aseguradora',
  admin_empresa: 'Administrador de empresa',
  supervisor: 'Supervisor',
  trabajador: 'Trabajador',
};

/** En una IAFAS el rol se lee como en su plan: «Afiliado», «Gestor del plan» (T-173 #626). */
function nombreDelRol(rol: string, marca: MarcaPortal): string {
  if (marca.tipo !== 'iafas') return textoDeMarca(NOMBRE_ROL[rol] ?? '', marca);
  if (rol === 'admin_aseguradora') return `Administrador ${marca.nombre}`;
  const roles: Readonly<Record<string, string | undefined>> = vocabularioDe(
    marca.tipo,
    marca.empresaCliente,
  ).roles;
  return roles[rol] ?? '';
}

const ORDEN_ROLES = [
  'superadmin',
  'admin_aseguradora',
  'admin_empresa',
  'supervisor',
  'trabajador',
];

/** El perfil recordado, si es de este portal y puede usarlo. */
function perfilRecordado(portal: Portal): Perfil | null {
  const p = perfilEnMemoria() as Perfil | null;
  return p && puedeEntrar(p, portal) && !p.debe_cambiar_password ? p : null;
}

/**
 * T-116 (#525): perfil guardado para abrir Inicio sin esperar. Si alguien acaba de ingresar, solo vale
 * si es suyo. Sus URL firmadas (foto y logo) ya vencieron: llegan con GET /me.
 */
function perfilGuardado(portal: Portal): Perfil | null {
  if (hayCierrePendiente()) return null;
  const p = perfilSinConexion() as Perfil | null;
  if (!p || !puedeEntrar(p, portal) || p.debe_cambiar_password) return null;
  if (haySesionEnMemoria() && usuarioDeSesion() !== p.id) return null;
  return { ...p, foto_url: null, empresa: p.empresa && { ...p.empresa, logo_url: null } };
}

export function PortalConSesion({
  portal,
  titulo,
  esperarPerfil = false,
  mostrarGuardado = false,
  children,
}: {
  portal: Portal;
  titulo: string;
  /** La pantalla edita el propio perfil: espera el GET /me fresco dentro del marco (Mi perfil). */
  esperarPerfil?: boolean;
  /** T-116 (#525): abre con el perfil guardado mientras se comprueba la sesión (Inicio). */
  mostrarGuardado?: boolean;
  children: (perfil: Perfil, acciones: AccionesPortal) => ReactNode;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const marca = useMarca();
  const [perfil, setPerfil] = useState<Perfil | null>(() => perfilRecordado(portal));
  const [fresco, setFresco] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Abrió sin comprobar la sesión (sin red) o el navegador perdió la conexión después.
  const [abrioSinRed, setAbrioSinRed] = useState(false);
  const [redCaida, setRedCaida] = useState(false);

  // T-173 (#626): el superadmin trabaja con una compañía a la vez.
  const superadmin = perfil?.roles.includes('superadmin') === true;
  const compania = useCompania(perfil === null ? null : superadmin && portal === 'consola', ruta);

  // T-173 (#626): los colores, el nombre y las palabras son los de la aseguradora de la persona.
  const aseguradoraPerfil = perfil?.aseguradora;
  const tipoEmpresa = perfil?.empresa?.tipo;
  // T-177 (#632): una sección que su compañía no tiene lleva a su Tablero, sin mostrarla.
  const fuera = perfil !== null && !superadmin && fueraDeMarca(ruta, aseguradoraPerfil?.tipo);
  useEffect(() => {
    if (fuera) router.replace('/consola/tablero');
  }, [fuera, router]);
  // Antes de pintar: quien entra por `/ingresar` no llega a ver los colores de otra marca.
  useLayoutEffect(() => {
    marcaDelPerfil(aseguradoraPerfil, tipoEmpresa === undefined ? null : { tipo: tipoEmpresa });
  }, [aseguradoraPerfil, tipoEmpresa]);

  useEffect(() => {
    // Si el componente se desmonta antes de la respuesta, no se actualiza el estado.
    const montado = { valor: true };
    const vigente = () => montado.valor;
    /** HU-T13: sin red, el trabajador entra con el perfil guardado para ver lo descargado. */
    const abrirSinRed = async () => {
      const guardado = perfilSinConexion() as Perfil | null;
      if (guardado && puedeEntrar(guardado, portal) && !guardado.debe_cambiar_password) {
        // Sin red solo cuentan los 30 días (RN-PRO-07).
        await revisarVencimientos(guardado.id, null);
        if (!vigente()) return;
        setPerfil(guardado);
        setFresco(true);
        setAbrioSinRed(true);
      } else {
        setError(`${MENSAJES_DESCARGA.sinConexion}. Conéctate para ingresar.`);
      }
    };
    /** T-116 (#525): en el efecto y no al crear el estado, porque el HTML del servidor no lo tiene. */
    const abrirConGuardado = () => {
      const guardado = mostrarGuardado ? perfilGuardado(portal) : null;
      if (guardado) setPerfil((actual) => actual ?? guardado);
    };
    void (async () => {
      abrirConGuardado();
      // CP-PRO-24: un cierre de sesión hecho sin red se completa al volver la señal.
      if (await completarCierrePendiente()) {
        router.replace(rutaIngresar());
        return;
      }
      const sesion = await tokenVigente();
      if (!vigente()) return;
      if (!sesion) {
        if (sesionSinRed()) {
          await abrirSinRed();
          return;
        }
        // La sesión terminó: lo descargado en este celular ya no es de nadie (CP-PRO-24).
        await borrarDatosSinConexion();
        recordarDestino();
        router.replace(rutaIngresar());
        return;
      }
      const r = await llamarApi<Perfil>('/me', { metodo: 'GET', token: sesion.token });
      if (!vigente()) return;
      if (!r.ok) {
        if (r.estado === 0) await abrirSinRed();
        else if (r.estado === 401) {
          recordarDestino();
          router.replace(rutaIngresar());
        } else setError(r.error.mensaje);
        return;
      }
      // Cada portal es de sus roles; otro rol va a su propia entrada.
      if (r.datos.debe_cambiar_password || !puedeEntrar(r.datos, portal)) {
        router.replace(destinoDe(r.datos));
        return;
      }
      if (portal === 'trabajador') {
        await recordarPerfil(r.datos);
        // RN-PRO-07 (CP-PRO-23): al abrir con conexión se borran las descargas vencidas.
        if (cursosDescargados(r.datos.id).length > 0) {
          const lista = await misMatriculas();
          if (lista.ok) await revisarVencimientos(r.datos.id, lista.datos.datos);
        }
      }
      if (!vigente()) return;
      recordarPerfilDeSesion(r.datos);
      setPerfil(r.datos);
      setFresco(true);
      // RN-PRO-06: lo que quedó pendiente sin conexión se envía al entrar con red.
      void enviarPendientes();
    })();
    return () => {
      montado.valor = false;
    };
  }, [portal, router, mostrarGuardado]);

  // RN-PRO-06: al volver la señal se envía el avance pendiente.
  useEffect(() => {
    const actualizar = () => {
      setRedCaida(sinRed());
      if (!sinRed()) void enviarPendientes();
    };
    actualizar();
    window.addEventListener('online', actualizar);
    window.addEventListener('offline', actualizar);
    return () => {
      window.removeEventListener('online', actualizar);
      window.removeEventListener('offline', actualizar);
    };
  }, []);

  const sinConexion = abrioSinRed || redCaida;
  const conexion = useMemo(
    () => ({ sinConexion, soloDescargas: abrioSinRed, usuarioId: perfil?.id ?? null }),
    [sinConexion, abrioSinRed, perfil?.id],
  );

  function actualizarPerfil(cambio: Partial<Perfil>) {
    setPerfil((actual) => (actual === null ? actual : { ...actual, ...cambio }));
    const recordado = perfilRecordado(portal);
    if (recordado) recordarPerfilDeSesion({ ...recordado, ...cambio });
  }

  async function salir() {
    // CP-PRO-24: el avance pendiente se envía antes de cerrar; si no se puede, se avisa.
    if (hayPendientes()) await enviarPendientes();
    if (hayPendientes() && !window.confirm(MENSAJES_DESCARGA.avancePendiente)) return;
    olvidarDestino();
    await borrarDatosSinConexion();
    if (sinRed()) {
      anotarCierrePendiente();
      // Sin red el router no puede pedir la página: navegación completa (la sirve el service worker).
      window.location.assign(rutaIngresar());
      return;
    }
    await cerrarSesion();
    router.replace(rutaIngresar());
  }

  if (error) {
    return (
      <main className="contenedor">
        <Alerta tono="error">{error}</Alerta>
        <Link href={rutaIngresar()}>Volver a ingresar</Link>
      </main>
    );
  }
  if (!perfil || fuera) {
    return (
      <main className="contenedor" aria-busy="true">
        <p role="status">Cargando…</p>
      </main>
    );
  }

  if (compania.fase !== 'lista' && compania.fase !== 'no-aplica') {
    return <PasoCompania estado={compania} alCerrarSesion={() => void salir()} />;
  }

  const rolPrincipal = ORDEN_ROLES.find((r) => perfil.roles.includes(r)) ?? 'trabajador';
  return (
    <MarcoPortal
      portal={portal}
      opciones={opcionesDeMarca(
        [
          ...filtrarMenu(portal, perfil.permisos, perfil.roles),
          ...opcionOtroPortal(perfil, portal),
        ],
        marca,
        superadmin,
      )}
      rutaActual={ruta}
      titulo={marca.tipo === 'iafas' && titulo === 'Clientes' ? 'Planes y empresas' : titulo}
      usuario={{
        nombre: `${perfil.nombres} ${perfil.apellido_paterno}`,
        detalle: nombreDelRol(rolPrincipal, marca),
        // Sin red la URL firmada ya venció: se ven las iniciales.
        foto: sinConexion ? null : (perfil.foto_url ?? null),
      }}
      empresa={portal === 'consola' ? null : perfil.empresa}
      aseguradora={aseguradoraDe(marca)}
      // T-100 (#489): en la consola, la ficha del admin de aseguradora muestra la aseguradora.
      consola={perfil.roles.includes('superadmin') ? 'novit' : 'aseguradora'}
      Enlace={EnlaceMenu}
      // T-85 (#440; P-178 #433, punto 9): el buscador es del trabajador y necesita conexión.
      buscador={portal === 'trabajador' && !sinConexion ? <BuscadorCabecera /> : null}
      acciones={
        <>
          {compania.fase === 'lista' ? <SelectorCompania {...compania} /> : null}
          {sinConexion ? null : <CampanaConSesion />}
        </>
      }
      alCerrarSesion={() => void salir()}
    >
      {sinConexion ? (
        <p className="aviso-red" role="status">
          <strong>{MENSAJES_DESCARGA.sinConexion}.</strong> Puedes ver tus cursos descargados; tu
          avance se sincroniza cuando vuelva la señal.
        </p>
      ) : null}
      {compania.fase === 'lista' && compania.aviso !== null ? (
        <Alerta tono="info">{compania.aviso}</Alerta>
      ) : null}
      <ContextoConexion.Provider value={conexion}>
        {esperarPerfil && !fresco ? (
          <p role="status" aria-busy="true">
            Cargando tu perfil…
          </p>
        ) : (
          children(perfil, {
            actualizarEmpresa: (empresa) => {
              actualizarPerfil({ empresa: { ...perfil.empresa, ...empresa } });
            },
            cerrarSesion: () => void salir(),
            actualizarFoto: (foto_url) => {
              actualizarPerfil({ foto_url });
            },
          })
        )}
      </ContextoConexion.Provider>
    </MarcoPortal>
  );
}
