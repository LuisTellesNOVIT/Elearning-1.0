/**
 * Datos de los casos de notificaciones que usan la API controlada (T-55 #374): CP-NOT-01, 02, 03 y
 * 09, CP-INT-05 y CP-INT-10. Cada escenario crea su Empresa Andina y sus personas; las filas de
 * integración son únicas, así que estos escenarios toman el bloqueo `integraciones` (bdd.ts) y fijan
 * el correo como lo deja la semilla.
 */
import type { ApiControlada, IntentoProveedor, SolicitudEnvio } from './api-controlada.js';
import { bd, CLAVE_E2E, correoUnico, crearUsuario } from './datos.js';
import { integracion } from './datos-integraciones.js';

/** Configuración del correo de la semilla: los remitentes de RN-NOT-06. */
export const DESDE_LA_SEMILLA = {
  remitente_trabajador: 'no-responder@{dominio_portal}',
  remitente_administrador: 'notificaciones@novitlearning.pe',
};

/** Correo conectado y activo, con los remitentes de la semilla (RN-NOT-06) y sus flujos activos. */
export async function correoConectado(): Promise<string> {
  const c = await integracion('correo');
  await bd().integracion.update({
    where: { id: c.id },
    data: { activa: true, estado: 'conectada', config: DESDE_LA_SEMILLA },
  });
  // Sin filas de flujo, todos los mensajes salen (como lo deja restaurarIntegraciones).
  await bd().integracionFlujo.deleteMany({ where: { integracion_id: c.id } });
  return c.id;
}

/** Trabajador activo con correo verificado (y clave, para ingresar si hace falta). */
export async function trabajadorConCorreo(
  empresa: string,
  nombres: string,
  paterno: string,
  email = correoUnico(
    `${nombres}.${paterno}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^a-z.]/g, ''),
  ),
): Promise<{ id: string; email: string }> {
  const id = await crearUsuario(empresa, {
    nombres,
    paterno,
    email,
    verificado: true,
    clave: CLAVE_E2E,
  });
  return { id, email };
}

/**
 * Recordatorio de un trabajador: el aviso de recertificación del curso que le vence
 * (certificado_por_vencer), el que el job diario genera. Es un `aviso`: de noche espera a las 07:00
 * (RN-NOT-02).
 */
export function recordatorio(usuario: string, empresa: string, nombre = 'Rosa'): SolicitudEnvio {
  return {
    plantilla: 'certificado_por_vencer',
    usuario_id: usuario,
    empresa_id: empresa,
    origen: 'aviso',
    variables: {
      nombre,
      curso: 'Uso correcto de EPP',
      vence_en: '14/01/2027',
      enlace: 'https://escuela.e2e.test/mis-certificados',
    },
  };
}

/** Intentos que llegaron al proveedor para un destino (correo o celular). */
export async function intentosPara(api: ApiControlada, para: string): Promise<IntentoProveedor[]> {
  return (await api.intentos()).filter((i) => i.para === para);
}

export interface FilaEnvio {
  id: string;
  canal: 'correo' | 'whatsapp';
  estado: string;
  intentos: number;
  error: string | null;
  destino: string;
  proveedor_id: string | null;
}

/** El envio_mensaje como está ahora en la base. */
export async function envio(id: string): Promise<FilaEnvio> {
  return bd().envioMensaje.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      canal: true,
      estado: true,
      intentos: true,
      error: true,
      destino: true,
      proveedor_id: true,
    },
  });
}
